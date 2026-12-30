import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {registerHooks} from 'node:module'
import {randomBytes} from 'node:crypto'
import {push} from '../push.mjs'
import {validBatch} from '../ops-events.mjs'

// Use the production actors and event adapter with in-memory SQLite and KV.
// The only Worker runtime import needed here is the base constructor.
const hooks=registerHooks({resolve(name,context,next){
  if(name!=='cloudflare:workers')return next(name,context)
  const base='export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}'
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(base)}
}})
const {SocialDirectory,SocialList}=await import('../social.mjs')
const {ProfileVault}=await import('../vault.mjs')
const {DevicePair}=await import('../pair.mjs')
hooks.deregister()

function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const counts={},calls=[],pending=[]
  const storage={
    kv:Object.assign(new Map(),{put:Map.prototype.set}),getAlarm:async()=>null,setAlarm:async()=>{},deleteAlarm:async()=>{},
    deleteAll:async()=>storage.kv.clear(),
    sql:{exec(sql,...args){
      const rows=db.prepare(sql).all(...args)
      return Object.assign(rows,{toArray:()=>rows})
    }},
    transactionSync(fn){
      db.exec('BEGIN')
      try{
        const value=fn()
        db.exec('COMMIT')
        return value
      }catch(error){db.exec('ROLLBACK');throw error}
    }
  }
  const ctx={storage,waitUntil:task=>pending.push(task),getWebSockets:()=>[]}
  const env={OPS:{getByName:()=>({count:(...args)=>calls.push(args)})}}
  async function check(expected){
    await Promise.all(pending.splice(0))
    for(const call of calls.splice(0)){
      assert.equal(call.length,2)
      const [key,n]=call,names=Array.isArray(key)?key:[key]
      assert.ok(validBatch(names,n))
      for(const name of names)counts[name]=(counts[name]??0)+n
    }
    assert.deepEqual(counts,expected)
  }
  return {ctx,env,check,db,drain:()=>Promise.all(pending.splice(0))}
}

test('Friend and invitation counters follow committed transitions, deduplicate retries and expire in batches',async t=>{
  const {ctx,env,check,db}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  async function user(name){
    const publicKey=randomBytes(32).toString('base64')
    const call=(op,fields={})=>dir.dispatch(name,'profile',{name,avatar:2,publicKey,op,...fields})
    const {me}=await call('state')
    return {...me,call}
  }
  const a=await user('A'),b=await user('B'),c=await user('C')
  const link=()=>a.call('friendLink',{color:1,code:a.friendCode})
  assert.equal((await link()).handle,(await link()).handle)
  const ask=()=>b.call('request',{code:a.friendCode})
  assert.equal((await ask()).status,200)
  assert.equal((await ask()).status,409)
  const times=[]
  ctx.storage.setAlarm=async at=>times.push(at)
  assert.deepEqual(await dir.reviewInvitations(),{pending:1,invitations:0,roomInvites:0,rescheduled:true})
  assert.equal(times.length,1)
  ctx.storage.getAlarm=async()=>times[0]
  assert.equal((await dir.reviewInvitations()).rescheduled,false)
  assert.equal((await ask()).status,409)
  await b.call('decline',{peer:a.id})
  await ask()
  await a.call('decline',{peer:b.id})
  await ask()
  await a.call('approve',{peer:b.id})
  const invite=()=>a.call('invite',{peer:b.id,box:'A'.repeat(40)})
  const first=await invite()
  assert.equal(first.id,(await invite()).id)
  await b.call('accept',{id:first.id})
  assert.equal((await b.call('accept',{id:first.id})).status,404)
  await a.call('dismiss',{id:(await invite()).id})
  await b.call('dismiss',{id:(await invite()).id})
  await invite()
  await c.call('request',{code:a.friendCode})
  await c.call('request',{code:b.friendCode})
  assert.deepEqual({...dir.population()},{households:3,profiles:3,friends:1,pending:2,invitations:1,
    liveRooms:0,liveMembers:0,roomInvites:0})
  db.exec('UPDATE requests SET expires=0; UPDATE letters SET expires=0')
  await dir.alarm()
  await dir.alarm()
  await check({friendLink:1,friendRequest:5,friendWithdraw:1,friendDecline:1,friendApprove:1,
    friendExpired:2,directInvite:4,directAccept:1,directDecline:1,directExpired:1})
})

test('Failed transactions emit no metrics and a successful retry counts exactly once',async t=>{
  const {ctx,env,check}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  const state=name=>dir.dispatch(name,'profile',{name,op:'state',avatar:1})
  const {me}=await state('a')
  await state('b')
  const request=()=>dir.dispatch('b','profile',{op:'request',name:'b',avatar:1,code:me.friendCode})
  const original=dir.bump
  dir.bump=()=>{throw Error('rollback')}
  await assert.rejects(request(),/rollback/)
  await check({})
  dir.bump=original
  assert.ok((await request()).ok)
  await check({friendRequest:1})
})

test('Shared list counters deduplicate repeated adds and votes',async t=>{
  const {ctx,env,check}=fixture(t)
  const list=new SocialList(ctx,env)
  const add={op:'add',item:{title:'Test',source:'jk',slug:'test'}}
  const [{key}]=list.apply('a','b','a',add).items
  list.apply('a','b','b',add)
  const vote={op:'vote',value:true,key}
  for(const id of ['a','a','b','b'])list.apply('a','b',id,vote)
  await check({sharedAdd:1,sharedMatch:1})
})

test('Pending sparks emit no counters and a racing retry records a single shared match',async t=>{
  const {ctx,env,check}=fixture(t)
  const list=new SocialList(ctx,env)
  const vote=(id,value)=>list.apply('a','b',id,{op:'spark',item:{title:'Test',source:'jk',slug:'test'},value})
  for(const value of [true,true,false,false,true])vote('a',value)
  await check({})
  for(const id of ['b','b','a'])vote(id,true)
  await check({sharedAdd:1,sharedMatch:1})
  list.clear()
  assert.equal(vote('a',true).status,403)
  assert(!ctx.storage.kv.has('list'))
})

test('Public capacity and legacy metadata protect pending and existing picks',async t=>{
  const {ctx,env}=fixture(t)
  const list=new SocialList(ctx,env)
  const item=i=>({title:'Test '+i,source:'jk',slug:'test-'+i})
  const act=(id,op,data)=>list.apply('a','b',id,{op,...data})
  const spark=(id,i)=>act(id,'spark',{value:true,item:item(i)})
  spark('a',100)
  for(let i=0;i<100;i++)act('b','add',{item:item(i)})
  const full=spark('b',100)
  assert.equal(full.error,'limit')
  assert.deepEqual(spark('b',101),full)
  assert.equal(act('a','list').sparks.length,1)
  assert.equal(act('b','list').sparks.length,0)
  const [first,legacy]=ctx.storage.kv.get('list').items
  legacy.item.genres=['+18']
  assert.equal(act('a','vote',{key:legacy.key,value:true}).error,'invalid_item')
  assert.equal(spark('a',1).error,'invalid_item')
  act('b','drop',{key:first.key})
  const match=spark('b',100)
  assert.equal(match.items.length,100)
  assert(match.items.at(-1).match)
  assert.equal(act('a','list').sparks.length,0)
})

test('Retries, revocation and repeated alarms do not overcount household invitations or accounts',async t=>{
  const {ctx,env,check}=fixture(t)
  const vault=new ProfileVault(ctx,env)
  const record={id:'a'.repeat(32),box:'A'.repeat(40)}
  for(let i=0;i<2;i++)await vault.change('POST')
  for(let i=0;i<2;i++)await vault.invitation('PUT',record)
  await vault.invitation('DELETE',{id:record.id})
  await vault.alarm()
  await vault.invitation('PUT',record)
  ctx.storage.kv.get('invite').expiresAt=0
  await vault.alarm()
  await vault.alarm()
  for(let i=0;i<2;i++)await vault.change('DELETE')
  await check({accountCreated:1,householdInvite:2,householdExpired:1,accountDeleted:1})
})

test('A device handoff counts only the first envelope retrieval, never polls or cancelled transfers',async t=>{
  const {ctx,env,check}=fixture(t)
  const actor=new DevicePair(ctx,env)
  const device=op=>actor.exchange(op,null,'receiver','key','key')
  const owner=op=>actor.exchange(op,'owner','sender','other','other')
  await device('start')
  await owner('join')
  await owner('open')
  await device('open')
  await device('poll')
  await owner('approve')
  await owner('poll')
  await device('poll')
  await device('poll')
  ctx.storage.kv.get('session').expiresAt=0
  await actor.alarm()
  await device('start')
  await device('cancel')
  ctx.storage.kv.get('session').expiresAt=0
  await device('start')
  ctx.storage.kv.get('session').expiresAt=0
  await actor.alarm()
  await actor.alarm()
  await check({pairStarted:3,pairJoined:1,pairApproved:1,pairDelivered:1,pairExpired:1})
})

test('Community stock counts connected household members without exposing identities or playback',async t=>{
  const {ctx,env}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  dir.register('home','one',{name:'private A',avatar:0})
  const peer=dir.register('home','two',{name:'private B',avatar:0})
  const counts={households:1,profiles:2,friends:0,pending:0,invitations:0}
  assert.deepEqual(dir.population(),{...counts,liveRooms:0,liveMembers:0,roomInvites:0})
  const {state}=await dir.dispatch('home','one',{name:'private A',avatar:0,op:'watch.start',device:crypto.randomUUID(),
    peers:[peer.id],mode:'sofa',seconds:5,item:{slug:'night',source:'jk',number:'3',title:'Night'}})
  assert.deepEqual(dir.population(),{...counts,liveRooms:0,liveMembers:0,roomInvites:1})
  await dir.dispatch('home','two',{name:'private B',avatar:0,op:'watch.join',device:crypto.randomUUID(),room:state.room})
  assert.deepEqual(dir.population(),{...counts,liveRooms:1,liveMembers:2,roomInvites:0})
})

test('Round invitations expire independently and never count as watching or sharing',async t=>{
  const {ctx,env,db,check}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  const call=(scope,op='state',fields={})=>dir.dispatch('house',scope,{name:scope,avatar:2,op,...fields})
  const a=(await call('A')).me,b=(await call('B')).me
  const fields={peer:b.id,day:Math.floor(Date.now()/86_400_000),format:'movie',round:0}
  const first=await call('A','sparkInvite',fields)
  assert.equal((await call('A','sparkInvite',fields)).id,first.id)
  await call('B','dismiss',{id:first.id})
  await call('A','sparkInvite',fields)
  assert.equal(dir.population().invitations,0)
  assert.equal(db.prepare('SELECT until FROM ties WHERE a=? OR b=?').get(a.id,a.id).until,0)
  db.exec("UPDATE letters SET expires=0 WHERE kind='sparkInvite'")
  await dir.alarm()
  assert.deepEqual((await call('A')).sent,[])
  assert.deepEqual((await call('B')).inbox,[])
  await check({})
})

async function liveDirectory(t){
  const {ctx,env,db,check}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  const call=(scope,op='state',fields={})=>dir.dispatch('private',scope,{name:scope,avatar:2,op,...fields})
  const host=(await call('Host')).me,guest=(await call('Guest')).me
  const device=crypto.randomUUID(),item={source:'jk',slug:'untold',title:'Untold',number:'12'}
  const pulse=(data={})=>call('Host','presence',{activity:{status:'watching',canAsk:true,item,device,...data}})
  const read=async(scope='Guest',fields={})=>(await call(scope,'state',fields)).presence
  const ask=token=>call('Guest','joinAsk',{peer:host.id,token})
  return {db,check,dir,ctx,env,call,host,guest,device,item,pulse,read,ask}
}

test('Renewing a device extends presence but never extends a request or restores a stale grant',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()})
  const {pulse,ask,read,device,call,item,guest,host,check}=await liveDirectory(t)
  await pulse()
  const [{token,ttl}]=(await read()).people
  assert.equal(ttl,75000)
  const id=(await ask(token)).presence.outgoing[0].id
  const grant={mode:'group',peers:[guest.id],item,seconds:0,device:crypto.randomUUID(),joinRequest:{id,device}}
  t.mock.timers.tick(60000)
  assert.equal((await read()).people[0].ttl,15000)
  await pulse()
  assert.equal((await ask(token)).presence.outgoing[0].id,id)
  t.mock.timers.tick(59000)
  const pending=(await read('Host',{device})).incoming
  assert.deepEqual(pending,[{id,from:guest.id,ttl:1000}])
  t.mock.timers.tick(1000)
  assert.deepEqual((await read('Host',{device})).incoming,[])
  assert.equal((await call('Host','watch.start',grant)).error,'room_unavailable')
  assert.equal((await ask(token)).status,404)
  const renewed=(await read()).people[0]
  assert.equal(renewed.id,host.id)
  assert.notEqual(renewed.token,token)
  await ask(renewed.token)
  t.mock.timers.tick(15000)
  assert.deepEqual(await read(),{canSelect:true,people:[],incoming:[],outgoing:[]})
  await pulse()
  assert.equal((await ask(renewed.token)).status,404)
  await check({})
})

test('A cold directory restores the friendship without the episode, request, device or token',async t=>{
  const {pulse,read,ask,db,ctx,env,host,device,item}=await liveDirectory(t)
  await pulse()
  const [{token}]=(await read()).people
  const [{id}]=(await ask(token)).presence.outgoing
  for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()){
    const serialized=JSON.stringify(db.prepare('SELECT * FROM "'+name+'"').all())
    for(const value of [device,item.slug,item.title,token,id])assert.equal(serialized.includes(value),false,name)
  }
  const restarted=new SocialDirectory(ctx,env)
  const snapshot=await restarted.dispatch('private','Guest',{name:'Guest',avatar:2,op:'state'})
  assert.equal(snapshot.contacts[0].id,host.id)
  assert.deepEqual(snapshot.presence,{canSelect:true,people:[],incoming:[],outgoing:[]})
})

test('Only bounded, shareable episode metadata can replace live activity',async t=>{
  const {pulse,read,call,device,item}=await liveDirectory(t)
  for(const fields of [{privateVideo:true},{private:true},{hidden:true},{blocked:true},{local:true},{offline:true},
    {adult:true},{isAdult:true},{genres:['+18']},{genres:['Hentai']},{source:'hl'},{source:'ht'},{slug:'../path'},
    {title:'https://private.invalid/'},{number:'bad'},{number:''},{number:null},{title:'test\u202evalue'}]){
    await pulse()
    assert.equal((await pulse({item:{...item,...fields}})).status,400)
    assert.deepEqual((await read()).people,[])
  }
  const sibling=crypto.randomUUID()
  assert.equal((await pulse({device:'invalid'})).status,400)
  assert.equal((await call('Host','state',{device,activity:{status:'available',device:sibling}})).status,400)
  assert.equal((await call('Host','state',{activity:{status:'unknown',device}})).status,400)
  assert.equal((await pulse({canAsk:'yes'})).status,200)
  assert.equal((await read()).people[0].canAsk,false)
  const clients=Array.from({length:4},()=>crypto.randomUUID())
  for(const other of clients.slice(0,3))assert.equal((await pulse({device:other,status:'online'})).status,200)
  assert.equal((await pulse({device:clients[3]})).status,429)
  await pulse({status:'hidden'})
  assert.equal((await pulse({device:clients[3],status:'available'})).status,200)
  const [online]=(await read()).people
  assert.equal(online.status,'available')
  assert.equal(online.item,undefined)
  assert.equal(online.canAsk,false)
})

test('Out-of-order state and presence cannot restore a hidden episode or prolong a lease',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()})
  const {pulse,read,ask,item}=await liveDirectory(t)
  for(const seq of [0,-1,1.5,'4',null,Number.MAX_SAFE_INTEGER+1])assert.equal((await pulse({seq})).status,400)
  await pulse({status:'hidden',seq:2})
  await pulse({seq:1})
  await pulse()
  assert.deepEqual((await read()).people,[])
  await pulse({seq:3})
  const [{token}]=(await read()).people
  await ask(token)
  await pulse({seq:5,item:{...item,number:'13'}})
  await pulse({seq:4})
  assert.equal((await read()).people[0].item.number,'13')
  assert.deepEqual((await read()).outgoing,[])
  await pulse({seq:6,item:{...item,privateVideo:true}})
  await pulse({seq:5})
  assert.deepEqual((await read()).people,[])
  await pulse({seq:7,status:'online'})
  t.mock.timers.tick(70000)
  await pulse({seq:7,status:'online'})
  assert.equal((await read()).people[0].ttl,5000)
  t.mock.timers.tick(5000)
  assert.deepEqual((await read()).people,[])
})

test('A selected audience is a bounded, volatile set, never an implied public broadcast',async t=>{
  const {pulse,read,guest,host,db,device,call,ask}=await liveDirectory(t)
  const sibling=(await call('Sibling')).me
  const stranger=crypto.randomUUID()
  const selected=[guest.id,sibling.id,stranger]
  const result=await pulse({audience:selected})
  assert.deepEqual(result.presence,{canSelect:true,people:[],incoming:[],outgoing:[]})
  const [{token}]=(await read()).people
  const [{id}]=(await ask(token)).presence.outgoing
  await pulse({audience:[sibling.id,guest.id]})
  assert.equal((await read()).people[0].token,token)
  assert.equal((await read('Host',{device})).incoming[0].id,id)
  const full=[guest.id,...Array.from({length:54},()=>crypto.randomUUID())]
  assert.equal((await pulse({audience:full})).status,200)
  assert.equal((await read()).people[0].id,host.id)
  assert.deepEqual((await read('Sibling')).people,[])
  for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()){
    const serialized=JSON.stringify(db.prepare('SELECT * FROM "'+name+'"').all())
    assert.equal(serialized.includes('audience'),false,name)
    assert.equal(serialized.includes(stranger),false,name)
  }
  for(const audience of [[],[stranger],[host.id]]){
    assert.equal((await pulse({audience})).status,200)
    assert.deepEqual((await read()).people,[])
  }
  for(const audience of [null,'everyone',{},[null],['invalid'],[...full,stranger],[guest.id,guest.id]]){
    await pulse()
    assert.equal((await pulse({audience})).status,400)
    assert.deepEqual((await read()).people,[])
  }
  await pulse({audience:[guest.id],seq:2})
  await pulse({seq:1})
  assert.deepEqual((await read('Sibling')).people,[])
  await pulse({seq:3,status:'available',audience:[sibling.id]})
  assert.deepEqual((await read()).people,[])
  assert.equal((await read('Sibling')).people[0].status,'available')
})

async function pushFixture(t){
  const {ctx,env,db,drain}=fixture(t)
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  env.NEKO_PUSH_PRIVATE_KEY=JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey))
  const dir=new SocialDirectory(ctx,env)
  env.SOCIAL_DIRECTORY={getByName:()=>dir}
  env.SOCIAL_CALL=env.SOCIAL_LINK={limit:()=>({success:true})}
  const call=(name,op,fields={})=>dir.dispatch('house',name,{name,avatar:1,op,
    publicKey:Buffer.alloc(32,name==='A'?1:2).toString('base64'),...fields})
  const a=(await call('A','state')).me,b=(await call('B','state')).me
  const browser=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
  const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',browser.publicKey)).toString('base64url')
  const subscription={endpoint:'https://web.push.apple.com/'+randomBytes(32).toString('base64url'),
    keys:{p256dh,auth:randomBytes(16).toString('base64url')}}
  const send=async body=>(await push(new Request('https://api.example/v1/push',body?
    {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}),env,'local')).json()
  const pair=async name=>send({op:'subscribe',code:(await call(name,'pushPair')).code,subscription})
  return {dir,keys,subscription,call,pair,a,b,send,db,env,drain}
}

test('Pairing grants are single use, profile scoped and revocable on both devices',async t=>{
  const {dir,env,db,call,subscription,send,pair}=await pushFixture(t)
  assert.deepEqual(Object.keys(await send()).sort(),['ok','publicKey'])
  const old=await call('B','pushPair')
  const {code}=await call('B','pushPair')
  const body={op:'subscribe',code,subscription}
  assert.equal((await send({...body,code:old.code})).error,'expired')
  for(const endpoint of ['http://localhost/','https://web.push.apple.com@evil.test/'+code,
    'https://push.apple.com.evil.test/'+code,'https://fcm.googleapis.com/other/'+code])
    assert.equal((await send({...body,subscription:{...subscription,endpoint}})).error,'invalid_subscription')
  assert.equal((await call('B','pushStatus')).pending,true)
  const attempts=await Promise.all([send(body),send(body)])
  assert.equal(attempts.filter(r=>r.ok).length,1)
  const {token}=attempts.find(r=>r.ok)
  assert.equal((await send({op:'status',token})).active,true)
  assert.equal((await call('B','pushStatus')).pending,false)
  assert.equal((await call('B','pushStatus')).count,1)
  assert.equal((await call('A','pushStatus')).count,0)
  const next=await call('B','pushPair')
  await call('B','pushRevoke')
  assert.equal((await send({op:'status',token})).active,false)
  assert.equal((await send({...body,code:next.code})).error,'expired')
  const second=await pair('A')
  assert.ok((await send({op:'unsubscribe',token:second.token})).ok)
  assert.equal((await call('A','pushStatus')).count,0)
  await pair('A')
  db.exec('UPDATE push_screens SET expires=0')
  await dir.alarm()
  assert.equal(db.prepare('SELECT count(*) n FROM push_screens').get().n,0)
  delete env.NEKO_PUSH_PRIVATE_KEY
  assert.equal((await call('A','pushStatus')).enabled,false)
  assert.equal((await call('A','pushPair')).error,'unavailable')
})

test('Real VAPID signing, delivery cooldown, household scope, mute and dead subscription handling',async t=>{
  const {dir,db,call,subscription,send,pair,a,b,drain,keys}=await pushFixture(t)
  let status=201
  const out=[]
  t.mock.method(globalThis,'fetch',async(endpoint,options)=>{
    out.push({endpoint,...options,headers:new Headers(options.headers)})
    return new Response(null,{status})
  })
  const {token}=await pair('B')
  assert.ok((await send({op:'test',token})).ok)
  assert.equal((await send({op:'test',token})).error,'rate_limited')
  const [{endpoint,headers,redirect}]=out
  assert.equal(endpoint,subscription.endpoint)
  assert.equal(redirect,'manual')
  assert.equal(headers.get('content-encoding'),'aes128gcm')
  assert.equal(headers.get('topic'),'neko-test')
  const [h,p,sig]=headers.get('authorization').match(/^vapid t=([^,]+)/)[1].split('.')
  assert.equal(JSON.parse(Buffer.from(p,'base64url')).aud,'https://web.push.apple.com')
  assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,
    Buffer.from(sig,'base64url'),Buffer.from(h+'.'+p)))
  const invite=()=>call('A','invite',{peer:b.id,box:'A'.repeat(40)})
  assert.ok((await invite()).ok)
  await drain()
  assert.equal(out.at(-1).headers.get('topic'),'neko-invite')
  dir.pushHousehold('house','A')
  await drain()
  assert.equal(out.length,2)
  const reset=()=>db.exec('UPDATE push_screens SET lastInvite=0')
  reset()
  await invite()
  dir.pushHousehold('other','A')
  dir.pushHousehold('house','unknown')
  dir.pushHousehold('house','B')
  await drain()
  assert.equal(out.length,2)
  await call('A','watch.start',{device:crypto.randomUUID(),peers:[b.id],mode:'sofa',seconds:5,
    item:{slug:'night',source:'jk',number:'3',title:'Night'}})
  await drain()
  assert.equal(out.length,3)
  reset()
  await call('B','mute',{peer:a.id,value:true})
  dir.pushHousehold('house','A')
  await drain()
  assert.equal(out.length,3)
  await call('B','mute',{peer:a.id,value:false})
  status=410
  dir.pushHousehold('house','A')
  await drain()
  assert.equal(out.length,4)
  assert.equal((await call('B','pushStatus')).count,0)
})

test('Existing browser subscriptions survive the registration time migration and repeat startup',t=>{
  const {ctx,env,db}=fixture(t)
  db.exec(`CREATE TABLE push_screens (endpoint TEXT PRIMARY KEY,owner TEXT,token TEXT UNIQUE,keys TEXT,expires INTEGER,lastInvite INTEGER DEFAULT 0,lastTest INTEGER DEFAULT 0);
    INSERT INTO push_screens VALUES('existing','person','capability','{}',123,3,4)`)
  for(let n=0;n<2;n++){
    new SocialDirectory(ctx,env)
    const row=db.prepare('SELECT * FROM push_screens').get()
    assert.deepEqual([row.owner,row.token,row.lastInvite,row.lastTest,row.registered],['person','capability',3,4,0])
  }
})

test('Chrome registration waits only once, keeps a fresh endpoint on transient Gone and rechecks consent',async t=>{
  const {db,subscription,send,pair,call}=await pushFixture(t)
  subscription.endpoint='https://fcm.googleapis.com/fcm/send/'+randomBytes(32).toString('base64url')
  let pause,release,calls=0
  const timers=[]
  t.mock.method(globalThis,'setTimeout',(resolve,ms)=>{
    timers.push(ms)
    if(pause){release=resolve;pause()}else resolve()
  })
  t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response(null,{status:410})})
  const first=await pair('A')
  const deliver=()=>send({op:'test',token:first.token})
  assert.equal((await deliver()).error,'delivery_failed')
  assert.equal((await send({op:'status',token:first.token})).active,true)
  assert.equal(timers.length,1)
  assert.ok(timers[0]>0&&timers[0]<=6000)
  db.exec('UPDATE push_screens SET registered=registered-61000,lastTest=0')
  assert.equal((await deliver()).error,'expired')
  assert.equal((await send({op:'status',token:first.token})).active,false)
  assert.equal(timers.length,1)
  assert.equal(calls,2)
  const next=await pair('A')
  const waiting=new Promise(resolve=>{pause=resolve})
  const pending=send({op:'test',token:next.token})
  await waiting
  await call('A','pushRevoke')
  release()
  assert.equal((await pending).error,'expired')
  assert.equal(calls,2)
})
