import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {account,send,check,identity,local,box} from './api.mjs'

const socialTest=(title,run)=>test(title,{skip:!local&&process.env.NEKO_SOCIAL_LIVE!=='1'},run)
const setup=async t=>{
  const accounts=new Set()
  t.after(async()=>{
    for(const token of accounts)await check(await account(token,'DELETE',null,{'X-Neko-Household':'all'}),200)
  })
  async function create(){
    const key=identity()
    await check(await account(key,'POST'),200)
    accounts.add(key)
    return key
  }
  async function drop(token){
    await check(await account(token,'DELETE',null,{'X-Neko-Household':'all'}),200)
    accounts.delete(token)
  }
  async function profile(name,token=undefined,scope=identity()){
    if(!token)token=await create()
    const publicKey=randomBytes(32).toString('base64')
    const call=async(op='state',fields={},status=200)=>{
      const response=await send('social',{method:'POST',headers:{
        'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Neko-Profile':scope
      },body:JSON.stringify({op,name,avatar:1,publicKey,...fields})})
      const data=await response.json()
      assert.match(response.headers.get('Cache-Control'),/no-store/)
      if(status===null)return {...data,status:response.status}
      assert.equal(response.status,status,op+' returned '+response.status+' '+(data.error||''))
      if(status===200)assert.equal(data.ok,true)
      else assert.ok(data.error)
      return data
    }
    const info=await call()
    return {token,scope,publicKey,call,id:info.me.id}
  }
  async function connect(a,b){
    const {code,expiresAt}=await a.call('code')
    assert.match(code,/^[A-F0-9]{32}$/)
    assert(expiresAt>Date.now()&&expiresAt<=Date.now()+11*60_000)
    const req=await b.call('request',{code})
    assert.equal(req.requests.find(p=>p.id===a.id)?.outgoing,true)
    await a.call('approve',{peer:b.id})
  }
  return {accounts,profile,connect,drop}
}

socialTest('Social registration binds to an authenticated account and never discloses its scope',async t=>{
  const {profile,drop,accounts}=await setup(t)
  await check(await send('social'),405)
  await check(await send('social',{method:'POST'}),401)
  const sky=await profile('Sky'),ivy=await profile('Ivy',sky.token),ray=await profile('Ray',undefined,sky.scope)
  assert.notEqual(sky.id,ray.id)
  const snap=await sky.call()
  assert.equal(snap.contacts.length,1)
  assert.equal(snap.contacts[0].id,ivy.id)
  assert.equal(snap.contacts[0].household,true)
  assert(!(await ray.call()).contacts.length)
  for(const secret of [sky.token,sky.scope,ivy.scope])assert.ok(!JSON.stringify(snap).includes(secret))
  assert.equal((await sky.call('state',{version:snap.version})).unchanged,true)
  assert.equal((await sky.call('state',{avatar:23})).me.avatar,23)
  assert.equal((await ivy.call()).contacts[0].avatar,23)
  for(const avatar of [-1,24,1.5])assert.equal((await sky.call('state',{avatar},400)).error,'invalid_profile')
  await sky.call('pin',{peer:ivy.id,value:true})
  assert((await sky.call('state',{version:snap.version})).contacts[0].pinned)
  assert(!(await ivy.call()).contacts[0].pinned)
  await sky.call('remove',{peer:ivy.id},409)
  await sky.call('block',{peer:ivy.id})
  await ivy.call('list',{peer:sky.id},403)
  assert.equal((await ivy.call()).contacts.length,0)
  await sky.call('unblock',{peer:ivy.id})
  assert.equal((await ivy.call()).contacts.length,1)
  await drop(sky.token)
  await sky.call('state',{},401)
  assert.equal((await ray.call('request',{code:snap.me.friendCode},400)).error,'invalid_code')
  if(local){
    await check(await account(sky.token,'POST'),200)
    accounts.add(sky.token)
    const recreated=await sky.call()
    assert.notEqual(recreated.me.id,sky.id)
    assert.notEqual(recreated.me.friendCode,snap.me.friendCode)
    assert.equal((await ray.call('request',{code:snap.me.friendCode},400)).error,'invalid_code')
    assert.deepEqual(recreated.contacts,[])
  }
})

socialTest('Private friend addresses are profile-specific, reusable, revocable and require explicit approval',async t=>{
  const {profile}=await setup(t)
  const a=await profile('Sky'),b=await profile('Ivy'),other=await profile('Ray',b.token)
  const [sky,ivy,ray]=await Promise.all([a.call(),b.call(),other.call()])
  const ids=[sky,ivy,ray].map(s=>s.me.friendCode)
  assert.equal(new Set(ids).size,3)
  for(const value of ids){
    assert.match(value,/^[A-HJKMNP-Z2-9]{10}$/)
    assert.match(value,/[2-9]/)
    assert.match(value,/[A-Z]/)
  }
  assert.ok(!JSON.stringify(ivy).includes(ray.me.friendCode))
  assert.ok(!JSON.stringify(ray).includes(ivy.me.friendCode))
  const raw=sky.me.friendCode,grouped=raw.slice(0,5)+'-'+raw.slice(5)
  const legacy=(await a.call('code')).code
  assert.equal((await a.call('request',{code:raw},400)).error,'self')
  for(const code of [raw.slice(0,8),'Sky',a.id,'0I1LO-0I1LO']){
    const failure=await b.call('request',{code},400)
    assert.equal(failure.error,'invalid_code')
    assert.equal(failure.me,undefined)
  }
  const pending=await b.call('request',{code:'Sky#'+grouped.toLowerCase()})
  assert.equal(pending.requests.find(r=>r.id===a.id).outgoing,true)
  assert.equal(pending.contacts.some(c=>c.id===a.id),false)
  assert.ok(!JSON.stringify(pending).includes(raw))
  assert.ok(!JSON.stringify(await a.call()).includes(ivy.me.friendCode))
  await b.call('approve',{peer:a.id},403)
  await b.call('list',{peer:a.id},403)
  assert.equal((await b.call('request',{code:raw},409)).error,'conflict')
  const renamed=await a.call('state',{name:'Cielo'})
  assert.equal(renamed.me.friendCode,raw)
  assert.equal((await b.call('state',{version:pending.version})).requests[0].name,'Cielo')
  await a.call('approve',{peer:b.id})
  assert.ok(!JSON.stringify(await b.call()).includes(raw))
  // A standing address and an outstanding one-use invitation are independent.
  await other.call('request',{code:legacy})
  await a.call('decline',{peer:other.id})
  await other.call('request',{code:grouped})
  await a.call('approve',{peer:other.id})
  const before=await a.call()
  const attempts=await Promise.all([a.call('rotate',{code:raw},null),a.call('rotate',{code:raw},null)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
  const rotated=await a.call('state',{version:before.version})
  assert.notEqual(rotated.me.friendCode,raw)
  assert.equal(rotated.me.friendCode,attempts.find(row=>row.ok).me.friendCode)
  assert.deepEqual(rotated.contacts,before.contacts)
  await a.call('remove',{peer:b.id})
  assert.equal((await b.call('request',{code:raw},400)).error,'invalid_code')
  await b.call('request',{code:rotated.me.friendCode})
  await a.call('block',{peer:b.id})
  assert.equal((await b.call('request',{code:rotated.me.friendCode},400)).error,'invalid_code')
  assert.equal((await a.call('request',{code:ivy.me.friendCode},400)).error,'invalid_code')
  assert.ok(!JSON.stringify((await a.call()).blocked).includes(ivy.me.friendCode))
  if(local){
    // Use a separate local quota so these deliberate failures never touch production.
    let last
    for(let i=0;i<32;i++){
      last=await b.call('request',{code:'short'},null)
      if(last.status===429)break
      assert.equal(last.status,400)
    }
    assert.equal(last.status,429)
    assert.equal(last.error,'rate_limited')
    assert.equal((await other.call('request',{code:'short'},null)).status,429)
    assert.equal((await b.call()).me.friendCode,ivy.me.friendCode)
  }
})

socialTest('Only shared handles expose a revocable preview, and requests still require consent',async t=>{
  const {profile,drop}=await setup(t)
  const a=await profile('Río'),b=await profile('Ivy'),c=await profile('Ray',b.token)
  const id=(await a.call()).me.friendCode
  const legacy=(await a.call('code')).code
  const view=async(code,status=200,options={})=>{
    const response=await send('friend/'+code,options)
    assert.match(response.headers.get('X-Robots-Tag'),/noindex/)
    assert.equal(response.headers.get('Referrer-Policy'),'no-referrer')
    const body=await check(response,status)
    if(status===404)assert.deepEqual(body,{error:'not_found'})
    return body
  }
  for(const code of [id,legacy,a.id,randomBytes(16).toString('hex').toUpperCase()])await view(code,404)
  const fields={code:id,color:7,avatar:23}
  for(const color of [undefined,-1,8,1.5,true])await a.call('friendLink',{...fields,color},400)
  await b.call('friendLink',fields,409)
  const [first,second]=await Promise.all([a.call('friendLink',fields),a.call('friendLink',fields)])
  const {handle}=first
  assert.match(handle,/^[A-F0-9]{32}$/)
  assert.deepEqual(first,{ok:true,handle})
  assert.deepEqual(first,second)
  assert.notEqual(handle,legacy)
  await view(legacy,404)
  await view(id,404)
  await view(handle+'/more',404)
  await view(handle,405,{method:'POST'})
  await view(handle,400,{headers:{Authorization:'Bearer '+a.token}})
  await view(handle,400,{headers:{Cookie:'session=unused'}})
  await check(await send('friend/'+handle+'?expand=1'),400)
  await check(await send('friend/'+handle,{headers:{Origin:'https://example.com'}}),400)
  const preview={name:'Río',color:7,avatar:23}
  assert.deepEqual(await view(handle),preview)
  assert.deepEqual(await b.call('friendPreview',{code:handle}),{ok:true,...preview})
  for(const code of [legacy,id,b.id])assert.deepEqual(await b.call('friendPreview',{code},404),{ok:false,error:'not_found'})
  const privateState=await a.call('state',{name:'Updated',avatar:3})
  assert.deepEqual(privateState.requests,[])
  assert.ok(!JSON.stringify(privateState).includes(handle))
  assert.deepEqual(await view(handle),preview)
  assert.equal((await a.call('friendLink',{code:id,name:'Updated',color:0,avatar:3})).handle,handle)
  assert.deepEqual(await view(handle),{name:'Updated',avatar:3,color:0})
  assert.equal((await a.call('request',{code:handle},400)).error,'self')
  const pending=await b.call('request',{code:handle})
  assert.equal(pending.requests.find(r=>r.id===a.id)?.outgoing,true)
  assert.ok(!JSON.stringify(pending).includes(handle))
  await b.call('approve',{peer:a.id},403)
  await b.call('list',{peer:a.id},403)
  await a.call('approve',{peer:b.id})
  await b.call('list',{peer:a.id})
  await a.call('block',{peer:b.id})
  assert.equal((await b.call('friendPreview',{code:handle},404)).error,'not_found')
  assert.equal((await b.call('request',{code:handle},400)).error,'invalid_code')
  await c.call('request',{code:handle})
  await a.call('decline',{peer:c.id})
  // The long-lived handle did not consume the outstanding legacy invitation.
  await c.call('request',{code:legacy})
  await a.call('decline',{peer:c.id})
  assert.equal((await c.call('request',{code:legacy},400)).error,'invalid_code')
  const rotated=await a.call('rotate',{code:id})
  await view(handle,404)
  await a.call('friendLink',fields,409)
  assert.equal((await c.call('request',{code:handle},400)).error,'invalid_code')
  const fresh=await a.call('friendLink',{...fields,code:rotated.me.friendCode})
  assert.notEqual(fresh.handle,handle)
  assert.deepEqual(await view(fresh.handle),preview)
  await drop(a.token)
  await view(fresh.handle,404)
  assert.equal((await c.call('request',{code:fresh.handle},400)).error,'invalid_code')
  if(local){
    let status
    for(let i=0;i<24&&status!==429;i++)status=(await send('friend/'+handle)).status
    assert.equal(status,429)
  }
})

const title={source:'jk',slug:'test-story',title:'Horizon',year:'2026',presentation:'series',genres:['Adventure','Fantasy'],number:'3'}
socialTest('Single use links, mutual consent and directed encrypted room acceptance across two accounts',async t=>{
  const {profile,drop}=await setup(t)
  const a=await profile('A'),b=await profile('B'),other=await profile('Other',b.token)
  const {code}=await a.call('code')
  await b.call('request',{code})
  await other.call('request',{code},400)
  await b.call('approve',{peer:a.id},403)
  await b.call('invite',{peer:a.id,box:box()},403)
  await a.call('approve',{peer:b.id})
  assert.equal((await b.call()).contacts.find(c=>c.id===a.id).publicKey,a.publicKey)
  assert.equal((await other.call()).contacts.some(c=>c.id===a.id),false)
  await a.call('invite',{peer:b.id,box:'plaintext'},400)
  const envelope=box()
  const {id}=await a.call('invite',{peer:b.id,box:envelope})
  const incoming=await b.call()
  assert.equal(incoming.inbox[0].id,id)
  assert.ok(!JSON.stringify(incoming).includes(envelope))
  assert.deepEqual((await other.call()).inbox,[])
  await other.call('accept',{id},404)
  await a.call('accept',{id},403)
  const mark={peer:a.id,item:title,seconds:130.3,at:Date.now()}
  await b.call('marker',mark,403)
  const claims=await Promise.all([b.call('accept',{id},null),b.call('accept',{id},null)])
  assert.deepEqual(claims.map(c=>c.status).sort(),[200,404])
  const accepted=claims.find(c=>c.ok)
  assert.equal(accepted.box,envelope)
  assert.equal(accepted.publicKey,a.publicKey)
  await b.call('accept',{id},404)
  await b.call('marker',mark)
  assert.equal((await a.call()).contacts[0].marker.seconds,130.3)
  await b.call('marker',{...mark,seconds:1,at:mark.at-1})
  assert.equal((await a.call()).contacts[0].marker.seconds,130.3)
  await a.call('end',{peer:b.id})
  await b.call('marker',mark,403)
  const second=await a.call('invite',{peer:b.id,box:box()})
  await a.call('dismiss',{id:second.id})
  await b.call('accept',{id:second.id},404)
  const share=await a.call('share',{peer:b.id,item:{...title,stream:'https://example.invalid/private'}})
  assert.equal((await b.call()).inbox[0].item.stream,undefined)
  await b.call('dismiss',{id:share.id})
  await b.call('mute',{peer:a.id,value:true})
  await a.call('share',{peer:b.id,item:title},403)
  await b.call('mute',{peer:a.id,value:false})
  await a.call('schedule',{peer:b.id,item:title,at:Date.now()-1000},400)
  const at=Date.now()+2*60*60_000
  await a.call('schedule',{peer:b.id,item:title,at})
  assert.equal((await b.call()).inbox[0].at,at)
  await drop(a.token)
  const state=await b.call()
  assert.deepEqual(state.inbox,[])
  assert.ok(!state.contacts.some(c=>c.id===a.id))
})

socialTest('Collaborative list revisions protect concurrent votes, ordering, privacy and revocation',async t=>{
  const {profile,connect}=await setup(t)
  const a=await profile('A'),b=await profile('B')
  await connect(a,b)
  const left=(op,fields={},status)=>a.call(op,{peer:b.id,...fields},status)
  const right=(op,fields={},status)=>b.call(op,{peer:a.id,...fields},status)
  await left('add',{item:{...title,privateVideo:true}},400)
  await left('add',{item:{...title,adult:true}},400)
  await left('add',{item:{...title,source:'ht'}},400)
  const first=await left('add',{item:title})
  const key=first.items[0].key
  const alternate=await right('add',{item:{...title,source:'av',slug:'alternate'}})
  assert.equal(alternate.items.length,1)
  assert.equal(alternate.revision,first.revision)
  await left('vote',{key,value:true})
  const before=await right('list')
  assert.equal(before.items[0].match,false)
  assert.equal(before.items[0].vote,false)
  assert.equal(before.items[0].votes,undefined)
  await right('vote',{key,value:true})
  await left('reserve',{key,value:true})
  const pinned=await right('pin',{value:true})
  assert.equal(pinned.contacts[0].preview[0].match,true)
  assert.deepEqual(pinned.contacts[0].reserved,[{slug:title.slug,source:title.source}])
  const second=await left('add',{item:{...title,source:'av',slug:'movie',presentation:'film'}})
  assert.equal(second.items.length,2)
  const last=second.items[1].key
  await right('move',{key:last,before:key,revision:1},409)
  const change={key:last,before:key,revision:second.revision}
  const writes=await Promise.all([right('move',change,null),left('move',change,null)])
  assert.deepEqual(writes.map(c=>c.status).sort(),[200,409])
  const moved=writes.find(c=>c.ok)
  assert.equal(moved.items[0].key,last)
  const archive=await left('archive',{key:last,value:true})
  assert(archive.items[0].archived)
  await left('drop',{key})
  await right('reserve',{key,value:false},409)
  const retry=await right('add',{item:title})
  assert.notEqual(retry.items[1].key,key)
  await left('pin',{value:true})
  await left('remove')
  await right('list',{},403)
  await connect(a,b)
  assert.deepEqual((await left('list')).items,[])
  assert.deepEqual((await right('list')).items,[])
  assert.equal((await a.call()).contacts[0].pinned,false)
  assert.equal((await b.call()).contacts[0].pinned,false)
  await left('block')
  await right('list',{},403)
  await b.call('request',{code:(await a.call('code')).code},400)
  await left('unblock')
  assert.deepEqual((await a.call()).contacts,[])
})
