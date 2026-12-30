import {DurableObject} from 'cloudflare:workers'
import {json,limit,method,readJSON,validBox} from './wire.mjs'
import {Invitations,invitationRequest} from './invites.mjs'
import {countEvent} from './ops-events.mjs'

const maximum=1_500_000
const directoryMax=32_768
const maxProfiles=8

// Only a digest of the authentication capability selects an object. The
// independent key used to seal its content is never sent to this Worker.
export async function address(header){
  const match=/^Bearer ([a-zA-Z0-9_-]{42}[AEIMQUYcgkosw048])$/.exec(header||'')
  if(!match)return null
  const bytes=new TextEncoder().encode('neko/v1/profile/'+match[1])
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')
}
function valid(snapshot,maximum){
  return Number.isSafeInteger(snapshot?.revision)&&snapshot.revision>=0&&
    Object.keys(snapshot).length===2&&validBox(snapshot.box,maximum)
}

export class ProfileVault extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.invites=new Invitations(ctx,env)
  }
  exists(){return this.ctx.storage.kv.get('revision')!==undefined}
  // A recreated account must never inherit its previous social identity.
  // The directory sees this random handle rather than the vault's name.
  socialHandle(){
    const db=this.ctx.storage.kv
    if(!this.exists()||db.get('deletingSocial'))return null
    const existing=db.get('socialHandle')
    if(existing)return existing
    const id=crypto.randomUUID()
    db.put('socialHandle',id)
    return id
  }
  invitation(action,data,sender){
    if(!this.exists())return {status:401,error:'unauthorized'}
    return this.invites.change(action,data,sender)
  }
  fetch(request){
    if(!this.exists())return json({error:'unauthorized'},401)
    if(request.headers.get('Upgrade')!=='websocket')return json({error:'upgrade_required'},426)
    return this.invites.subscribe()
  }
  webSocketMessage(socket){socket.close(1008)}
  webSocketClose(socket){if(socket.readyState===WebSocket.CLOSING)socket.close(1000)}
  webSocketError(socket){if(socket.readyState===WebSocket.OPEN)socket.close(1011)}
  alarm(){return this.invites.expire()}

  async change(action,revision,box,slot=null,wholeHousehold=false){
    const db=this.ctx.storage.kv
    const root=db.get('revision')
    if(action==='POST'&&!slot){
      if(root!==undefined)return {status:409}
      db.put('revision',0)
      countEvent(this.ctx,this.env,'accountCreated')
      return {status:200,revision:0,box:null}
    }
    if(root===undefined)return {status:401}
    if(db.get('deletingSocial')&&action!=='DELETE')return {status:409,error:'deleting'}
    if(action==='DELETE'&&!slot){
      // Older clients can delete their own library but cannot acknowledge
      // deleting every member. Check in the same turn as the deletion.
      if(!wholeHousehold&&(db.get('directory:revision')||db.get('profileCount')))
        return {status:409,error:'household_confirmation'}
      const handle=db.get('socialHandle')
      if(handle){
        // A failed purge is retried by the same DELETE. Do not race a
        // second request with a new account using the same bearer.
        db.put('deletingSocial',true)
        await this.env.SOCIAL_DIRECTORY.getByName('relationships:v1').forget(handle)
        if(db.get('socialHandle')!==handle)return {status:200,deleted:true}
      }
      this.invites.revoke()
      await this.ctx.storage.deleteAll()
      countEvent(this.ctx,this.env,'accountDeleted')
      return {status:200,deleted:true}
    }
    // Preserve the original root keys for existing installations. Every
    // profile and the encrypted roster have their own independent revision.
    const prefix=slot?slot+':':''
    const current=slot?db.get(prefix+'revision')??0:root
    if(action==='GET'){
      if(current===revision)return {status:304,revision:current}
      return {status:200,revision:current,box:current===0?null:db.get(prefix+'box')}
    }
    if(action!=='PUT'||current!==revision)return {status:409}
    // Reserve capacity only on the first successful write. Slot allocation,
    // revision check and both writes run in one uninterrupted storage turn.
    if(slot&&slot!=='directory'&&current===0){
      const count=db.get('profileCount')??0
      if(count>=maxProfiles)return {status:409,error:'profile_limit'}
      db.put('profileCount',count+1)
    }
    db.put(prefix+'box',box)
    db.put(prefix+'revision',current+1)
    return {status:200,revision:current+1}
  }
}

export async function invite(request,env){
  const id=await address(request.headers.get('Authorization'))
  if(!id||request.headers.has('Cookie'))return json({error:'unauthorized'},401)
  return invitationRequest(request,env,id)
}

export async function account(request,env,ip){
  const op=request.method
  if(!['GET','POST','PUT','DELETE'].includes(op))return method('GET, POST, PUT, DELETE')
  const id=await address(request.headers.get('Authorization'))
  if(!id||request.headers.has('Cookie'))return json({error:'unauthorized'},401)
  const slot=request.headers.get('X-Neko-Profile')
  if(slot!==null){
    if(slot!=='directory'&&!/^[a-zA-Z0-9_-]{43}$/.test(slot))return json({error:'invalid_profile'},400)
    if(op!=='GET'&&op!=='PUT')return method('GET, PUT')
  }
  if(op==='POST'&&!(await env.JOIN.limit({key:ip})).success)return limit()
  if(op!=='GET'&&!(await env.WRITES.limit({key:id})).success)return limit()
  let revision=-1,box
  if(op==='PUT'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
    const size=slot==='directory'?directoryMax:maximum
    let snapshot
    try{snapshot=await readJSON(request,size+128)}
    catch(error){return json({error:'bad_payload'},error instanceof RangeError?413:400)}
    if(!valid(snapshot,size))return json({error:'bad_snapshot'},400)
    revision=snapshot.revision
    box=snapshot.box
  }else if(Number(request.headers.get('Content-Length'))>0||request.headers.has('Transfer-Encoding')){
    return json({error:'unexpected_body'},400)
  }else if(op==='GET'){
    const tag=/^(?:W\/)?"([0-9]{1,15})"$/.exec(request.headers.get('If-None-Match')||'')
    if(tag)revision=Number(tag[1])
  }
  const wholeHousehold=op==='DELETE'&&request.headers.get('X-Neko-Household')==='all'
  const {status,...result}=await env.PROFILES.getByName(id).change(op,revision,box,slot,wholeHousehold)
  if(status===401)return json({error:'unauthorized'},401)
  if(status===409)return json({error:result.error||'conflict'},409)
  const headers=result.revision===undefined?{}:{ETag:'"'+result.revision+'"'}
  if(slot)headers['X-Neko-Profile']=slot
  return json(result,status,headers)
}
