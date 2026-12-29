import {DurableObject} from 'cloudflare:workers'

// One opaque mailbox per profile or revocable guest invitation. The service
// never receives an account token, media URL, decryption key or plaintext chat.
export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.pathname === '/health') return Response.json({protocol:1})
    if (url.pathname !== '/v1' || url.search || req.method !== 'GET') return new Response(null,{status:404})
    if (req.headers.has('Origin') || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response(null,{status:403})
    const key = /^Bearer ([\da-f]{64})$/.exec(req.headers.get('Authorization') || '')?.[1]
    if (!key) return new Response(null,{status:401})
    if (!(await env.CONNECT.limit({key:req.headers.get('CF-Connecting-IP')||'local'})).success)
      return new Response(null,{status:429})
    return env.CHANNELS.getByName(key).fetch(new Request('https://remote.internal/',{headers:{Upgrade:'websocket'}}))
  }
}

export class RemoteChannel extends DurableObject {
  fetch() {
    const peers = this.ctx.getWebSockets()
    if (peers.length >= 8) return new Response(null,{status:429})
    const [client,socket] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(socket)
    socket.serializeAttachment({time:Date.now(), count:0})
    socket.send('ready')
    for (const peer of peers) if (peer.readyState === 1) peer.send('peer')
    return new Response(null,{status:101,webSocket:client})
  }
  webSocketMessage(sender, frame) {
    const state = sender.deserializeAttachment()
    const now = Date.now()
    if (now - state.time >= 2000) { state.time = now; state.count = 0 }
    if (!(frame instanceof ArrayBuffer) || frame.byteLength<29 || frame.byteLength>16384 || ++state.count>24) {
      sender.close(1008,'Invalid remote packet')
      return
    }
    sender.serializeAttachment(state)
    for (const peer of this.ctx.getWebSockets()) {
      if (peer!==sender && peer.readyState===1) peer.send(frame)
    }
  }
}
