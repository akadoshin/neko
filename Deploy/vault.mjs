import {DurableObject} from 'cloudflare:workers'
import {json,limit,method,readJSON} from './wire.mjs'

const maximum=1_500_000

// Only a digest of the authentication capability selects an object. The
// independent key used to seal its content is never sent to this Worker.
export async function address(header){
  const match=/^Bearer ([a-zA-Z0-9_-]{42}[AEIMQUYcgkosw048])$/.exec(header||'')
  if(!match)return null
  const bytes=new TextEncoder().encode('neko/v1/profile/'+match[1])
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')
}
function valid(snapshot){
  const box=snapshot?.box
  return Number.isSafeInteger(snapshot?.revision)&&snapshot.revision>=0&&
    Object.keys(snapshot).length===2&&typeof box==='string'&&box.length>=40&&
    box.length<=maximum&&box.length%4===0&&!/[^A-Za-z0-9+/=]/.test(box)&&
    (!box.includes('=')||box.indexOf('=')===box.length-1||
      (box.indexOf('=')===box.length-2&&box.endsWith('==')))
}

export class ProfileVault extends DurableObject{
  exists(){return this.ctx.storage.kv.get('revision')!==undefined}
  async change(action,revision,box){
    const db=this.ctx.storage.kv
    const current=db.get('revision')
    if(action==='POST'){
      if(current!==undefined)return {status:409}
      db.put('revision',0)
      return {status:200,revision:0,box:null}
    }
    if(current===undefined)return {status:401}
    if(action==='GET'){
      if(current===revision)return {status:304,revision:current}
      return {status:200,revision:current,box:current===0?null:db.get('box')}
    }
    if(action==='DELETE'){
      await this.ctx.storage.deleteAll()
      return {status:200,deleted:true}
    }
    if(action!=='PUT'||current!==revision)return {status:409}
    // Both writes and the revision check run in one uninterrupted storage turn.
    db.put('box',box)
    db.put('revision',current+1)
    return {status:200,revision:current+1}
  }
}

export async function account(request,env,ip){
  const op=request.method
  if(!['GET','POST','PUT','DELETE'].includes(op))return method('GET, POST, PUT, DELETE')
  const id=await address(request.headers.get('Authorization'))
  if(!id)return json({error:'unauthorized'},401)
  if(op==='POST'&&!(await env.JOIN.limit({key:ip})).success)return limit()
  if(op!=='GET'&&!(await env.WRITES.limit({key:id})).success)return limit()
  let revision=-1,box
  if(op==='PUT'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
    let snapshot
    try{snapshot=await readJSON(request,maximum+128)}
    catch(error){return json({error:'bad_payload'},error instanceof RangeError?413:400)}
    if(!valid(snapshot))return json({error:'bad_snapshot'},400)
    revision=snapshot.revision
    box=snapshot.box
  }else if(Number(request.headers.get('Content-Length'))>0||request.headers.has('Transfer-Encoding')){
    return json({error:'unexpected_body'},400)
  }else if(op==='GET'){
    const tag=/^(?:W\/)?"([0-9]{1,15})"$/.exec(request.headers.get('If-None-Match')||'')
    if(tag)revision=Number(tag[1])
  }
  const {status,...result}=await env.PROFILES.getByName(id).change(op,revision,box)
  if(status===401)return json({error:'unauthorized'},401)
  if(status===409)return json({error:'conflict'},409)
  return json(result,status,result.revision===undefined?{}:{ETag:'"'+result.revision+'"'})
}
