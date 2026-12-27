import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import WebSocket from 'ws'
import {account,api,box,check,identity,local,send} from './api.mjs'

const room=()=>randomBytes(16).toString('hex')
const wait=(ws,name)=>once(ws,name,{signal:AbortSignal.timeout(7500)})
const next=async ws=>{
  const [data,binary]=await wait(ws,'message')
  return binary?data:data.toString()
}
const read=async ws=>JSON.parse(await next(ws))
function connect(t,path,headers){
  const ws=new WebSocket(api.replace(/^http/,'ws')+'/v1/'+path,{headers,handshakeTimeout:6000,closeTimeout:500})
  t.after(()=>{if(ws.readyState===WebSocket.OPEN)ws.terminate()})
  return ws
}
async function denied(t,path,headers,code){
  const ws=connect(t,path,headers)
  // A rejected upgrade belongs to the test once it handles this event.
  // Explicitly release the connection even on long-lived edge keep-alives.
  const [request,response]=await wait(ws,'unexpected-response')
  request.destroy()
  assert.equal(response.statusCode,code)
}
async function pair(t,id){
  const headers={'X-Neko-Room':id}
  const host=connect(t,'duo',headers)
  assert.equal(await next(host),'waiting')
  const paired=next(host)
  const guest=connect(t,'duo',headers)
  assert.deepEqual(await Promise.all([paired,next(guest)]),['paired','paired'])
  return [host,guest]
}

test('Managed rooms forward only paired binary frames and shut down together',async t=>{
  const id=room(),headers={'X-Neko-Room':id}
  await check(await send('duo',{headers}),426)
  await denied(t,'duo',{'X-Neko-Room':id.slice(1)},400)
  await denied(t,'duo',{...headers,Origin:'https://example.org'},400)
  await denied(t,'duo',{...headers,Authorization:'Bearer '+identity()},400)
  const [a,b]=await pair(t,id)
  await denied(t,'duo',headers,409)
  const left=randomBytes(12*1024),right=randomBytes(76)
  const frames=Promise.all([next(a),next(b)])
  a.send(left)
  b.send(right)
  assert.deepEqual(await frames,[right,left])
  const closed=wait(b,'close')
  a.close(1000)
  assert.equal((await closed)[0],1000)
})

test('Refuse unpaired data, text, empty, oversized and excessive frames',{skip:!local},async t=>{
  const host=connect(t,'duo',{'X-Neko-Room':room()})
  assert.equal(await next(host),'waiting')
  const ended=wait(host,'close')
  host.send(randomBytes(8))
  assert.equal((await ended)[0],1008)
  for(const payload of ['text',Buffer.alloc(0),randomBytes(12289),Array(16).fill(randomBytes(12288))]){
    const [a,b]=await pair(t,room())
    const closed=Promise.all([wait(a,'close'),wait(b,'close')])
    for(const data of Array.isArray(payload)?payload:[payload])a.send(data)
    assert.deepEqual((await closed).map(([code])=>code),[1008,1008])
  }
})

test('Household invitations support automatic delivery, conflicts, withdrawal and account revocation',async t=>{
  const key=identity(),path='duo/invite'
  const auth={Authorization:'Bearer '+key}
  const request=(method='GET',data,extra={})=>send(path,{
    method,headers:{...auth,'Content-Type':'application/json',...extra},body:data?JSON.stringify(data):undefined
  })
  const blank={id:null}
  await check(await send(path),401)
  await check(await request(),401)
  await denied(t,path,auth,401)
  await check(await account(key,'POST'),200)
  let created=true
  t.after(async()=>{if(created)await check(await account(key,'DELETE'),200)})
  await check(await request('GET',null,{'X-Neko-Profile':identity()}),400)
  await check(await request('PUT',{id:room(),box:'plain text'}),400)
  await check(await request('PUT',{id:room(),box:box(),name:'unused'}),400)
  await check(await request('DELETE',{id:room().slice(1)}),400)
  if(local)await check(await request('PUT',{id:room(),box:randomBytes(6500).toString('base64')}),413)
  const listener=connect(t,path,auth)
  assert.deepEqual(await read(listener),blank)
  const invites=[{id:room(),box:box()},{id:room(),box:box()}]
  const pushed=read(listener)
  const writes=await Promise.all(invites.map(value=>request('PUT',value)))
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
  const position=writes.findIndex(r=>r.ok)
  const value=invites[position],other=invites[1-position]
  const result=await check(writes[position],200)
  assert.equal(result.id,value.id)
  assert(Number.isInteger(result.expiresAt)&&Math.abs(result.expiresAt-Date.now()/1000-600)<15)
  const record={...value,...result}
  assert.deepEqual(await pushed,record)
  assert.deepEqual(await check(await request(),200),record)
  assert.deepEqual(await check(await request('PUT',value),200),result)
  await check(await request('PUT',{...value,box:box()}),409)
  await check(await request('DELETE',{id:other.id}),409)
  const second=connect(t,path,auth)
  assert.deepEqual(await read(second),record)
  const cleared=Promise.all([read(listener),read(second)])
  await check(await request('DELETE',{id:value.id}),200)
  assert.deepEqual(await cleared,[blank,blank])
  assert.deepEqual(await check(await request(),200),blank)
  if(local){
    for(let index=2;index<8;index++)assert.deepEqual(await read(connect(t,path,auth)),blank)
    await denied(t,path,auth,429)
  }
  const readOnly=wait(second,'close')
  second.send('unexpected')
  assert.equal((await readOnly)[0],1008)
  const notified=read(listener)
  await check(await request('PUT',other),200)
  assert.equal((await notified).id,other.id)
  const revoked=wait(listener,'close')
  await check(await account(key,'DELETE'),200)
  created=false
  assert.equal((await revoked)[0],1008)
  await check(await request(),401)
  await denied(t,path,auth,401)
  await check(await account(key,'POST'),200)
  created=true
  assert.deepEqual(await check(await request(),200),blank)
})
