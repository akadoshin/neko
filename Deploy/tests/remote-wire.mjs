// Run against an isolated Worker or a deployed relay with two random channels.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
const {WebSocket}=createRequire(import.meta.url)('ws')
const origin=process.env.NEKO_REMOTE_URL||'ws://127.0.0.1:8817/v1'
const id=()=>randomBytes(32).toString('hex')
const keys=[id(),id()]
const connections=[]
const connect=(key,originHeader)=>new Promise((resolve,reject)=>{
  const socket=new WebSocket(origin,{headers:{Authorization:'Bearer '+key,...(originHeader?{Origin:'https://example.net'}:{})}})
  connections.push(socket)
  socket.once('error',reject)
  socket.once('message',data=>data.toString()==='ready'?resolve(socket):reject(Error('handshake')))
})
const wait=(ws,name)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error(name+' timeout')),4000)
  ws.once(name,value=>{clearTimeout(timer);resolve(value)})
})
try {
  await assert.rejects(connect('bad'),/401/)
  await assert.rejects(connect(keys[0],true),/403/)
  const a=await connect(keys[0]), b=await connect(keys[0]), other=await connect(keys[1])
  let leaked=false
  other.on('message',()=>leaked=true)
  const payload=randomBytes(360)
  const packet=wait(a,'message')
  b.send(payload)
  assert.deepEqual(await packet,payload)
  const closed=wait(b,'close')
  b.send('unexpected')
  assert.equal(await closed,1008)
  const c=await connect(keys[0])
  const received=wait(c,'message')
  a.send(payload)
  assert.deepEqual(await received,payload)
  assert.equal(leaked,false)
  console.log('PASS auth, browser isolation, binary transport, reconnect, separate profiles')
} finally {for (const ws of connections) ws.terminate()}
