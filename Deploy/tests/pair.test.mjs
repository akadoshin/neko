import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {account,check,identity,local,send} from './api.mjs'

const random=(length=32)=>randomBytes(length).toString('base64')
const code=()=>randomBytes(4).toString('hex').toUpperCase()
function client(code,role,token){
  const ticket=random(),publicKey=random()
  const commit=createHash('sha256').update(`Neko.pair.v1/${role}/${code}/${publicKey}`).digest('base64')
  async function request(op,extra={},status=200){
    const body={op,code,ticket,...extra}
    const response=await send('pair',{method:'POST',headers:{
      'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})
    },body:JSON.stringify(body)})
    if(status===null)return {status:response.status,data:await response.json()}
    const value=await check(response,status)
    if(status!==200)assert.ok(value.error)
    for(const secret of [code,ticket,token].filter(Boolean))assert.ok(!JSON.stringify(value).includes(secret))
    return value
  }
  return {publicKey,commit,request}
}

test('Device transfer requires commitment, active account authorization and two independent tickets',{skip:!local},async t=>{
  const ownerKey=identity()
  await check(await account(ownerKey,'POST'),200)
  t.after(async()=>{await check(await account(ownerKey,'DELETE',null,{'X-Neko-Household':'all'}),200)})
  const nonce=code()
  const receiver=client(nonce,'device'),sender=client(nonce,'owner',ownerKey)
  const other=client(nonce,'device'),intruder=client(nonce,'owner',identity())
  await check(await send('pair'),405)
  await receiver.request('start',{commit:receiver.commit,extra:'secret'},400)
  const session=await receiver.request('start',{commit:receiver.commit})
  assert.ok(session.expiresAt>Date.now()&&session.expiresAt<=Date.now()+300_100)
  await other.request('poll',{},410)
  await other.request('cancel',{},410)
  await other.request('join',{commit:other.commit},401)
  await intruder.request('join',{commit:intruder.commit},401)
  const join=await sender.request('join',{commit:sender.commit})
  assert.equal(join.commit,receiver.commit)
  await sender.request('join',{commit:sender.commit},410)
  await receiver.request('open',{publicKey:receiver.publicKey},400)
  await sender.request('open',{publicKey:random()},400)
  await sender.request('open',{publicKey:sender.publicKey})
  const challenge=await receiver.request('poll')
  assert.equal(challenge.commit,sender.commit)
  assert.equal(challenge.publicKey,sender.publicKey)
  await sender.request('approve',{box:random(60)},410)
  await receiver.request('open',{publicKey:receiver.publicKey})
  assert.equal((await sender.request('poll')).publicKey,receiver.publicKey)
  const box=random(60)
  await receiver.request('approve',{box},401)
  await sender.request('approve',{box:random(65)},400)
  await sender.request('approve',{box})
  await sender.request('approve',{box},410)
  await other.request('poll',{},410)
  const answers=await Promise.all([receiver.request('poll',{},null),receiver.request('poll',{},null)])
  assert.deepEqual(answers.map(a=>a.status).sort(),[200,410])
  assert.equal(answers.find(a=>a.status===200).data.box,box)
  await other.request('start',{commit:other.commit},409)
})

test('Cancellation erases the exchange before a second poll',{skip:!local},async()=>{
  const receiver=client(code(),'device')
  await receiver.request('start',{commit:receiver.commit})
  await receiver.request('cancel')
  await receiver.request('poll',{},410)
  await receiver.request('start',{commit:receiver.commit},409)
})
