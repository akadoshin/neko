import {roomPattern} from './duo.mjs'
import {json,limit,method,readJSON,validBox} from './wire.mjs'
import {countEvent} from './ops-events.mjs'

const seconds=()=>Math.floor(Date.now()/1000)
const ttl=600
const maxBytes=8192
const capacity=8
const empty={id:null}

function valid(data,put){
  return data&&Object.getPrototypeOf(data)===Object.prototype&&
    typeof data.id==='string'&&roomPattern.test(data.id)&&
    (put?Object.keys(data).length===2&&validBox(data.box,maxBytes):Object.keys(data).length===1)
}

export async function invitationRequest(request,env,id){
  const action=request.method
  if(!['GET','PUT','DELETE'].includes(action))return method('GET, PUT, DELETE')
  const streaming=request.headers.has('Upgrade')
  if(request.headers.has('X-Neko-Profile')||request.headers.has('X-Neko-Scope')||
     request.headers.has('Sec-WebSocket-Protocol')||
     streaming&&(action!=='GET'||request.headers.get('Upgrade').toLowerCase()!=='websocket'))
    return json({error:'invalid_request'},400)
  const bucket=streaming?env.DUO_JOIN:action==='GET'?env.DUO_READ:env.DUO_WRITE
  if(!(await bucket.limit({key:'account:'+id})).success)return limit()
  let payload
  if(action==='GET'){
    if(request.body)return json({error:'unexpected_body'},400)
  }else{
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
    try{payload=await readJSON(request,action==='PUT'?maxBytes+128:128)}
    catch(e){return json({error:'invalid_payload'},e instanceof RangeError?413:400)}
    if(!valid(payload,action==='PUT'))return json({error:'invalid_invite'},400)
  }
  const sender=request.headers.get('X-Neko-Invite-From')
  if(sender!==null&&(action!=='PUT'||!/^[a-zA-Z0-9_-]{43}$/.test(sender)))return json({error:'invalid_profile'},400)
  const vault=env.PROFILES.getByName(id)
  if(streaming)return vault.fetch('https://vault.internal/invite',{headers:{Upgrade:'websocket'}})
  const {status,...data}=await vault.invitation(action,payload,sender)
  return json(data,status)
}

// One short-lived announcement per account, independent of profile revisions.
// Profiles on the same account receive the same ciphertext. Each client
// decrypts and filters the invitation before presenting anything to a user.
export class Invitations{
  constructor(ctx,env){this.ctx=ctx;this.env=env}

  current(){
    const record=this.ctx.storage.kv.get('invite')
    return record?.expiresAt>seconds()?record:empty
  }

  broadcast(record){
    const data=JSON.stringify(record)
    for(const ws of this.ctx.getWebSockets()){
      if(ws.readyState!==WebSocket.OPEN)continue
      try{ws.send(data)}catch{ws.close(1011)}
    }
  }

  async change(action,data,sender){
    const previous=this.current()
    if(action==='GET')return {status:200,...previous}
    if(previous.id&&previous.id!==data.id)return {status:409,error:'conflict'}
    if(action==='DELETE'){
      if(previous.id){
        this.ctx.storage.kv.delete('invite')
        this.broadcast(empty)
        await this.ctx.storage.deleteAlarm()
      }
      return {status:200,deleted:true}
    }
    if(previous.id){
      if(previous.box!==data.box)return {status:409,error:'conflict'}
      return {status:200,id:previous.id,expiresAt:previous.expiresAt}
    }
    // A delayed alarm might not have removed the previous announcement yet.
    const expired=!!this.ctx.storage.kv.get('invite')
    const invitation={id:data.id,box:data.box,expiresAt:seconds()+ttl}
    this.ctx.storage.kv.put('invite',invitation)
    this.broadcast(invitation)
    await this.ctx.storage.setAlarm(invitation.expiresAt*1000)
    if(expired)countEvent(this.ctx,this.env,'householdExpired')
    // Legacy senders have no profile scope. Do not guess the sender from
    // ciphertext or notify every browser in that case.
    const household=this.ctx.storage.kv.get('socialHandle')
    if(sender&&household&&this.env.NEKO_PUSH_PRIVATE_KEY){
      const directory=this.env.SOCIAL_DIRECTORY.getByName('relationships:v1')
      this.ctx.waitUntil(directory.pushHousehold(household,sender).catch(()=>{}))
    }
    countEvent(this.ctx,this.env,'householdInvite')
    return {status:200,id:invitation.id,expiresAt:invitation.expiresAt}
  }

  async expire(){
    const record=this.ctx.storage.kv.get('invite')
    if(!record)return
    if(record.expiresAt>seconds())return this.ctx.storage.setAlarm(record.expiresAt*1000)
    this.ctx.storage.kv.delete('invite')
    this.broadcast(empty)
    countEvent(this.ctx,this.env,'householdExpired')
  }

  subscribe(){
    if(this.ctx.getWebSockets().length>=capacity)return json({error:'too_many_streams'},429,{'Retry-After':'60'})
    const [client,socket]=Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(socket)
    socket.send(JSON.stringify(this.current()))
    return new Response(null,{status:101,webSocket:client,headers:{'Cache-Control':'private, no-store'}})
  }

  revoke(){
    for(const socket of this.ctx.getWebSockets()){
      if(socket.readyState===WebSocket.OPEN)socket.close(1008)
    }
  }
}
