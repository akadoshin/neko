import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'

const {WebSocket,WebSocketServer}=createRequire(new URL('../../Deploy/package.json',import.meta.url))('ws')
const endpoint=process.env.NEKO_DUO_TEST_RELAY
if(!/^ws:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/v1\/duo$/.test(endpoint)||new URL(endpoint).port>65535)
  throw Error('Set NEKO_DUO_TEST_RELAY to the loopback Worker WebSocket URL')

// Each inbound connection sees the same bursts. Keep the order of the
// encrypted messages, even when a faster packet catches up with a slower one.
const delays=[90,98,94,96,80,110,84,79,89,150,96,115,320,88,90,89,92,550,108,126,86,84,190,80,90]
const proxy=new WebSocketServer({host:'127.0.0.1',port:0,path:'/v1/duo',maxPayload:12288})
proxy.on('connection',(client,request)=>{
  const room=request.headers['x-neko-room']
  if(request.headers.origin||!/^[a-f0-9]{32}$/.test(room))return client.terminate()
  const relay=new WebSocket(endpoint,{headers:{'X-Neko-Room':room},maxPayload:12288})
  let next=0,index=0
  relay.on('message',(bytes,binary)=>{
    const now=performance.now()
    next=Math.max(next+2,now+delays[index++%delays.length])
    setTimeout(()=>{if(client.readyState===WebSocket.OPEN)client.send(bytes,{binary})},next-now)
  })
  client.on('message',(bytes,binary)=>{
    if(relay.readyState===WebSocket.OPEN)relay.send(bytes,{binary})
  })
  for(const [a,b] of [[relay,client],[client,relay]]){
    a.on('close',()=>b.close())
    a.on('error',()=>b.terminate())
  }
})
await once(proxy,'listening')
const env={...process.env,NEKO_DUO_TEST_RELAY:'ws://127.0.0.1:'+proxy.address().port+'/v1/duo'}
try{
  for(const args of [[process.argv[3]],[]]){
    const child=spawn(process.argv[2],args,{env,stdio:'inherit'})
    const [code]=await once(child,'exit')
    if(code!==0){process.exitCode=code||1;break}
  }
}finally{
  for(const client of proxy.clients)client.terminate()
  proxy.close()
}
