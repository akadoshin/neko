import {DurableObject} from 'cloudflare:workers'
import {json,limit,method} from './wire.mjs'
import {countEvent} from './ops-events.mjs'

const waiting=600_000
const lifetime=28_800_000
const frame=12*1024
const burst=48
const byteBurst=96*1024
export const roomPattern=/^[a-f0-9]{32}$/

// Connections carry only a random rendezvous identifier. Invitations, keys,
// video URLs and profile identities are never part of the WebSocket request.
export async function duo(request,env,ip){
  if(request.method!=='GET')return method('GET')
  const headers=request.headers
  const id=headers.get('X-Neko-Room')
  if(!roomPattern.test(id||'')||headers.has('Sec-WebSocket-Protocol')||
    headers.has('Authorization')||headers.has('Cookie')||headers.has('X-Neko-Profile')||
    headers.has('X-Neko-Scope'))return json({error:'invalid_room'},400)
  if(headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'upgrade_required'},426)
  if(!(await env.DUO_JOIN.limit({key:ip})).success)return limit()
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('neko/v1/duo/'+id))
  const room=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
  // Forward just the upgrade, not any client headers or network identifiers.
  return env.DUO_ROOMS.getByName(room).fetch('https://duo.internal/',{headers:{Upgrade:'websocket'}})
}

function close(socket,code){
  if(socket.readyState===WebSocket.OPEN||socket.readyState===WebSocket.CLOSING){
    try{socket.close(code)}catch{}
  }
}

// A separate object coordinates each room. No participant list, traffic or
// message history is written to storage. The alarm bounds a room's lifetime;
// connection attachments survive hibernation and disappear on disconnect.
export class DuoRoom extends DurableObject{
  async fetch(request){
    if(request.headers.get('Upgrade')!=='websocket')return json({error:'upgrade_required'},426)
    const now=Date.now()
    const clients=this.ctx.getWebSockets()
    const host=clients[0]
    const first=host?.deserializeAttachment()
    if(clients.length>1||host&&(host.readyState!==WebSocket.OPEN||!first||first.paired||first.expires<=now))
      return json({error:'room_unavailable'},409)
    const [client,socket]=Object.values(new WebSocketPair())
    const session=first?.session??crypto.randomUUID()
    const expires=now+(host?lifetime:waiting)
    const state={session,expires,paired:!!host,events:burst,bytes:byteBurst,at:now}
    this.ctx.acceptWebSocket(socket,[session])
    socket.serializeAttachment(state)
    if(host)host.serializeAttachment(state)
    try{
      await this.ctx.storage.setAlarm(expires)
      if(host)host.send('paired')
      socket.send(host?'paired':'waiting')
      const response=new Response(null,{status:101,webSocket:client,headers:{'Cache-Control':'private, no-store'}})
      countEvent(this.ctx,this.env,host?'duoPaired':'duoWaiting')
      return response
    }catch{
      this.end(session,1011)
      return json({error:'unavailable'},503)
    }
  }

  end(session,code){
    // A delayed close from a prior session must not affect a new pair.
    for(const ws of this.ctx.getWebSockets(session))close(ws,code)
  }

  async alarm(){
    const now=Date.now()
    let next=Infinity
    for(const socket of this.ctx.getWebSockets()){
      const state=socket.deserializeAttachment()
      if(!state||state.expires<=now){
        if(state&&!state.paired&&socket.readyState===WebSocket.OPEN)countEvent(this.ctx,this.env,'duoExpired')
        close(socket,1001)
      }
      else next=Math.min(next,state.expires)
    }
    if(next<Infinity)await this.ctx.storage.setAlarm(next)
  }

  webSocketMessage(socket,message){
    const state=socket.deserializeAttachment()
    if(!state){close(socket,1008);return}
    const now=Date.now()
    if(state.expires<=now)return this.end(state.session,1001)
    const peer=this.ctx.getWebSockets(state.session).find(ws=>ws!==socket)
    const elapsed=Math.max(0,now-state.at)/1000
    state.events=Math.min(burst,state.events+16*elapsed)-1
    state.bytes=Math.min(byteBurst,state.bytes+32*1024*elapsed)-(message.byteLength||0)
    state.at=now
    if(!state.paired||!(message instanceof ArrayBuffer)||!message.byteLength||message.byteLength>frame||
       state.events<0||state.bytes<0||peer?.readyState!==WebSocket.OPEN||peer.bufferedAmount>8*frame)
      return this.end(state.session,1008)
    socket.serializeAttachment(state)
    try{peer.send(message)}catch{this.end(state.session,1011)}
  }

  webSocketClose(socket){
    const session=socket.deserializeAttachment()?.session
    close(socket,1000)
    if(session)this.end(session,1000)
  }
  webSocketError(socket){
    const session=socket.deserializeAttachment()?.session
    close(socket,1011)
    if(session)this.end(session,1011)
  }
}
