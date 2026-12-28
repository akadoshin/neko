import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {OperationsStore,checks} from '../ops-store.mjs'
import {countEvent,observe} from '../ops-events.mjs'
import {probe} from '../ops-probes.mjs'
import {connectivity,validateOperations} from '../../Tools/Insights/operations.mjs'

const now=Date.parse('2026-12-28T05:00:01Z'),day=86400000
function store(){
  const db=new DatabaseSync(':memory:')
  return new OperationsStore({exec(sql,...args){
    if(sql.includes('CREATE TABLE'))return db.exec(sql)
    const rows=db.prepare(sql).all(...args)
    return {toArray:()=>rows}
  }},now-60*day)
}
const samples=checks.map(name=>({name,ok:true,status:name==='usage'?405:200,ms:35}))
function context(db){
  const promises=[]
  const ctx={waitUntil:p=>promises.push(p)}
  const env={OPS:{getByName:()=>db}}
  return {ctx,env,flush:()=>Promise.all(promises)}
}
test('daily counters follow local midnight, enforce windows and never store dynamic labels',()=>{
  const db=store()
  db.count('friendRequest',2,now-2000)
  db.count('friendRequest',5,now)
  db.count('friendRequest',8,now-7*day)
  db.count('friendRequest',9,now-30*day)
  for(const event of ['fiction','__proto__','constructor','account-key',['aiReason','username'],['aiReason','aiReason']])
    db.count(event,1,now)
  for(const n of [0,100001,0.5,'1',-1])db.count('friendRequest',n,now)
  db.request('unknownToken',200,15,null,[],now)
  db.sample(samples,now)
  const r=db.report(now)
  for(const [days,expected] of [[1,5],[7,7],[30,15]]){
    assert.deepEqual(r.periods[days].events,{friendRequest:expected})
    assert.equal(r.periods[days].services.length,0)
  }
  assert.equal(db.all('SELECT count(*) AS n FROM totals')[0].n,3)
  assert.equal(validateOperations(r,now).today,'2026-12-28')
})
test('cache hits, overload, protocol upgrades and server errors remain separate',()=>{
  const db=store()
  for(const status of [101,200,304,400,401,409,429,503]){
    db.request('catalog',status,status===200?2050:4,status===200?'HIT':null,[],now)
  }
  db.request('mika',200,9800,null,['aiReason','aiAnswered','aiCached'],now)
  db.request('mika',429,10001,null,['aiIdentify','aiQuota'],now)
  const {events,services}=db.report(now).periods[1]
  assert.deepEqual({...services[0]},{name:'catalog',requests:8,ok:3,clientErrors:3,limited:1,
    errors:1,ms:2078,slow:1,hit:1,miss:0})
  assert.equal(services[1].slow,1)
  assert.deepEqual(events,{aiReason:1,aiAnswered:1,aiCached:1,aiIdentify:1,aiQuota:1})
})
test('request tags remove all credentials, identifiers, content, headers and paths',async()=>{
  const events=[]
  const {ctx,env,flush}=context({request:(...args)=>events.push(args),count:(...args)=>events.push(args)})
  const request=new Request('https://test/v1/friend/private?token=private',{headers:{Authorization:'private'}})
  const done=observe(request,env,ctx)
  const res=new Response('private',{headers:{'X-Neko-Cache':'private'}})
  done(res)
  assert.equal(await res.text(),'private')
  countEvent(ctx,env,'private')
  countEvent(ctx,env,'accountCreated',3)
  const finish=observe(new Request('https://test/v1/mika'),env,ctx)
  countEvent(ctx,env,['aiEditorial','aiAnswered'])
  finish(new Response('private'))
  assert.equal(observe(new Request('https://test/v1/health'),env,ctx),undefined)
  assert.equal(observe(new Request('https://test/v1/private'),env,ctx),undefined)
  await flush()
  assert.equal(events.length,3)
  assert.equal(events[0][0],'friend')
  assert.deepEqual(events[1],['accountCreated',3])
  assert.deepEqual(events[2].at(-1),['aiEditorial','aiAnswered'])
  assert.equal(JSON.stringify(events).includes('private'),false)
})
test('an unavailable reporting store never blocks or rejects an application response',async()=>{
  const {ctx,env,flush}=context({request(){throw Error('internal')},count(){throw Error('internal')}})
  const done=observe(new Request('https://test/v1/account'),env,ctx)
  done(new Response(null,{status:204}))
  countEvent(ctx,env,'friendRequest')
  await flush()
})
test('check slots are idempotent, bound to 24 hours and reject stale or malformed data',()=>{
  const db=store()
  db.sample(samples,now-day)
  db.sample([{...samples[0],ok:false,status:503}],now-600000)
  db.sample(samples,now)
  db.sample(samples,now)
  const s=db.report(now)
  assert.equal(s.checks[0].samples,2)
  assert.equal(s.checks[0].passed,1)
  assert.equal(s.checks[1].samples,1)
  db.sample([{name:'trends',ok:true,stale:true,status:200,ms:12,ageSeconds:13920}],now)
  const delayed=db.report(now).checks.find(row=>row.name==='trends')
  assert.equal(delayed.healthy,delayed.passed-1)
  validateOperations(s,now)
  assert.throws(()=>validateOperations(s,now+36*60000))
  s.periods[7].events['secret']=1
  assert.throws(()=>validateOperations(s,now))
})
test('a manual recovery in the same slot retains one incident and closes it for 24 hours',()=>{
  const db=store()
  const failure={name:'calendar',ok:true,status:200,stale:true,ms:15,ageSeconds:13920}
  db.sample([failure],now)
  db.sample([failure],now+1000)
  assert.equal(db.report(now+1000).incidents.length,1)
  db.sample(samples,now+2000)
  const state=db.report(now+2000)
  assert.equal(state.incidents[0].recovered,true)
  assert.equal(state.incidents[0].spanSeconds,2)
  assert.equal(state.incidents[0].stale,true)
  assert.equal(state.checks.find(r=>r.name==='calendar').healthy,1)
  assert.deepEqual(db.report(now+2000+day).incidents,[])
})
test('probes recognize restricted reads, invalid bodies, expired feeds and network errors',async()=>{
  const send=(name,response)=>probe(name,async()=>response,()=>now)
  const restricted=await send('usage',new Response(null,{status:405,headers:{Allow:'POST'}}))
  assert.equal(restricted.ok,true)
  assert.equal((await send('usage',new Response(null,{status:200}))).ok,false)
  assert.equal((await send('api',new Response('challenge'))).ok,false)
  assert.equal((await send('api',Response.json({service:'neko',version:1}))).ok,true)
  assert.equal((await send('catalog',Response.json({editions:0}))).ok,false)
  assert.equal((await send('updates',Response.json({version:'bad',build:0}))).ok,false)
  const r=await send('calendar',Response.json({items:[{name:'private'}],fetchedAt:now/1000-7000,stale:true}))
  assert.equal(r.ageSeconds,7000)
  assert.equal(r.stale,true)
  assert.equal(JSON.stringify(r).includes('private'),false)
  const error=await probe('web',async()=>{throw Error('private')})
  assert.equal(error.status,0)
  assert.equal(error.ok,false)
  await assert.rejects(()=>probe('https://unexpected'))
})
test('third-party status requests stay header-only and optional',async()=>{
  const mock=async r=>{
    assert.equal(r.redirect,'manual')
    assert.equal(r.headers.has('Authorization'),false)
    if(!r.url.includes('akadoshingames.co')){
      assert.equal(r.method,'HEAD')
      assert.equal(r.credentials,'omit')
    }
    return new Response(null,{status:403})
  }
  const r=await connectivity(true,mock)
  assert.equal(r.live.length,4)
  assert.ok(r.sources.length>=7)
  assert.ok(r.sources.every(x=>!x.ok&&x.status===403))
  assert.equal((await connectivity(false,mock)).sources.length,0)
})
