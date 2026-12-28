import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {PresenceStore,parsePresence} from '../presence.mjs'
import {accept,parseUsage,localDay} from '../usage-wire.mjs'

const hooks=registerHooks({resolve(name,context,next){
  if(name!=='cloudflare:workers')return next(name,context)
  const base='export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}};export class WorkerEntrypoint extends DurableObject{}'
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(base)}
}})
const {PresenceLedger,InsightsStats,default:worker}=await import('../stats.mjs')
hooks.deregister()

const now=Date.parse('2026-12-30T12:00:00Z'),interval=600000
const url='https://operator.example/v1/usage'
const payload=(changes={})=>({v:1,action:'presence',token:'a'.repeat(64),state:'active',seq:1,...changes})
const req=(data,headers={},target=url)=>new Request(target,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})
const allow={limit:async()=>({success:true})}
const edge={INGEST:allow,ERASE:allow}
const beat=(presence,seq=1)=>({presence,seq})
const iso=at=>new Date(at).toISOString()
function storage(){
  const data=new Map()
  let wake=null,alarms=0,peaks=0
  const kv={
    get:key=>structuredClone(data.get(key)),
    put(key,value){
      if(key.startsWith('peak:'))peaks++
      data.set(key,structuredClone(value))
    },
    delete:key=>data.delete(key),
    list:({prefix,limit=Infinity})=>new Map([...data].filter(([k])=>k.startsWith(prefix)).slice(0,limit))
  }
  return {
    kv,peek:()=>({wake,alarms,peaks}),
    getAlarm:async()=>wake,setAlarm:async at=>{wake=at;alarms++},
    fire:async actor=>{assert.equal(wake,Date.now());wake=null;await actor.alarm()},
    transactionSync:fn=>fn()
  }
}

test('Presence uses the existing POST boundary and strips all identifying fields before RPC',async()=>{
  const ids=[]
  const apply=async(id,value)=>{
    ids.push(id)
    assert.match(id,/^[0-9a-f]{64}$/)
    assert.notEqual(id,payload().token)
    assert.deepEqual(value,ids.length===1?beat('active'):{erase:true})
    return 204
  }
  assert.equal(parseUsage(payload(),localDay(now)),undefined)
  const response=await accept(req(payload()),edge,apply,now)
  assert.equal(response.status,204)
  assert.equal(response.headers.get('Cache-Control'),'no-store')
  assert.equal(await response.text(),'')
  await accept(req({v:1,action:'delete',token:payload().token}),edge,apply,now)
  assert.equal(ids.length,2)
  assert.notEqual(ids[0],ids[1])
  const fail=()=>assert.fail('Rejected heartbeat reached storage')
  for(const header of ['Cookie','Referer','Authorization','Origin','Content-Encoding'])
    assert.equal((await accept(req(payload(),{[header]:'private'}),edge,fail)).status,400)
  assert.equal((await accept(req(payload(),{},url+'?x=1'),edge,fail)).status,400)
  assert.equal((await accept(req(payload(),{},url+'/live'),edge,fail)).status,404)
  const limited={INGEST:{limit:async()=>({success:false})}}
  assert.equal((await accept(req(payload()),limited,fail)).status,429)
})

test('Only an exact heartbeat envelope with an ordered integer sequence is accepted',async()=>{
  for(const state of ['active','playing','away'])
    assert.deepEqual(parsePresence(payload({state,seq:2147483647})),beat(state,2147483647))
  for(const key of Object.keys(payload())){
    const p=payload()
    delete p[key]
    assert.equal(parsePresence(p),undefined)
  }
  for(const field of ['platform','day','version','kind','counts','profile','account','device','title','ip','query','timestamp'])
    assert.equal((await accept(req(payload({[field]:'private'})),edge,()=>assert.fail())).status,400)
  for(const invalid of [{v:2},{action:'live'},{token:'B'.repeat(64)},{token:'a'.repeat(63)},{token:[payload().token]},
    {state:'paused'},{state:true},{state:['playing']},{seq:0},{seq:-1},{seq:1.5},{seq:'2'},{seq:2147483648}])
    assert.equal(parsePresence(payload(invalid)),undefined)
})

test('Reordering and duplicate delivery never extend a lease or revive a departed session',()=>{
  const {kv}=storage(),store=new PresenceStore(kv)
  const check=(at,active,playing)=>{
    const result=store.report(now+at)
    assert.deepEqual([result.active,result.playing,result.at,result.windowSeconds],[active,playing,iso(now+at),90])
  }
  check(0,0,0)
  store.apply('a',beat('active'),now)
  store.apply('b',beat('playing'),now+1)
  check(1,2,1)
  store.apply('b',beat('away',3),now+2)
  store.apply('b',beat('playing',2),now+3)
  check(3,1,0)
  store.apply('b',beat('active',4),now+4)
  store.apply('a',beat('playing'),now+50000)
  check(89999,2,0)
  check(90000,1,0)
  check(90004,0,0)
  assert.equal(kv.list({prefix:'live:'}).size,0)
  assert.equal(store.deadline(),now+144*interval)
})

test('Peak history records independent maxima, coalesces writes and bounds storage to 144 slots',()=>{
  const db=storage()
  let store=new PresenceStore(db.kv)
  store.apply('a',beat('active'),now)
  store.apply('b',beat('active'),now+1)
  store.apply('b',beat('away',2),now+2)
  store.apply('a',beat('playing',2),now+3)
  store.apply('a',beat('playing',3),now+40000)
  assert.equal(db.peek().peaks,3)
  const expected={at:iso(now),active:2,playing:1}
  store=new PresenceStore(db.kv)
  assert.deepEqual(store.report(now+50000).history,[expected])
  for(let i=1;i<=144;i++)store.apply('x',beat('playing',i),now+i*interval)
  const report=new PresenceStore(db.kv).report(now+144*interval)
  assert.equal(report.history.length,144)
  assert.equal(report.history[0].at,iso(now+interval))
  assert.equal(report.history.at(-1).at,iso(now+144*interval))
  assert.equal(db.kv.list({prefix:'peak:'}).size,144)
  store.expire(now+288*interval)
  assert.equal(db.kv.list({prefix:''}).size,0)
})

test('A bounded ledger reports no estimate while a rejected session may still be current',()=>{
  const {kv}=storage()
  let store=new PresenceStore(kv,2)
  store.apply('a',beat('active'),now)
  store.apply('b',beat('playing'),now)
  assert.equal(store.apply('c',beat('active'),now),429)
  assert.equal(store.report(now),null)
  store=new PresenceStore(kv,2)
  assert.equal(store.apply('a',beat('away',2),now+500),204)
  assert.equal(store.report(now+89999),null)
  assert.equal(store.report(now+90000).active,0)
  assert.equal(kv.get('incomplete'),undefined)
})

test('The private live report survives cold starts and idle alarms erase sessions before aggregate history',async t=>{
  t.mock.timers.enable({apis:['Date'],now})
  const db=storage(),reopen=()=>new PresenceLedger({storage:db},{})
  let actor=reopen()
  const env={...edge,PRESENCE:{getByName:()=>actor},USAGE:{getByName:()=>({current:async()=>({daily:[]})})}}
  const service=new InsightsStats({},env)
  const send=async changes=>{
    const response=await worker.fetch(req(payload(changes)),env)
    assert.equal(response.status,204)
  }
  await send({})
  t.mock.timers.tick(40000)
  await send({seq:2,state:'playing'})
  assert.deepEqual(db.peek(),{alarms:1,wake:now+90000,peaks:2})
  actor=reopen()
  const report=await service.current()
  assert.deepEqual(report,{daily:[],presence:{at:iso(now+40000),active:1,playing:1,windowSeconds:90,
    history:[{at:iso(now),active:1,playing:1}]}})
  assert.ok(!JSON.stringify([...db.kv.list({prefix:''})]).includes(payload().token))
  t.mock.timers.tick(50000)
  await db.fire(actor)
  assert.equal(db.peek().wake,now+130000)
  t.mock.timers.tick(40000)
  await db.fire(actor)
  assert.equal(db.kv.list({prefix:'live:'}).size,0)
  assert.equal((await service.current()).presence.active,0)
  t.mock.timers.tick(interval*144-130000)
  await db.fire(actor)
  assert.equal(db.kv.list({prefix:''}).size,0)
  assert.equal(db.peek().wake,null)
})

test('Presence failures do not fabricate zeros or disable the standard activity report',async()=>{
  const unavailable=async()=>{throw Error('Storage unavailable')}
  const env={...edge,PRESENCE:{getByName:()=>({ingest:unavailable,current:unavailable})},
    USAGE:{getByName:()=>({current:async()=>({daily:[{active:5}]})})}}
  const service=new InsightsStats({},env)
  const result=await worker.fetch(req(payload()),env)
  assert.equal(result.status,503)
  assert.equal(result.headers.get('Retry-After'),'60')
  assert.deepEqual(await service.current(),{daily:[{active:5}],presence:null})
  delete env.PRESENCE
  assert.deepEqual(await service.current(),{daily:[{active:5}],presence:null})
  const db=storage()
  db.setAlarm=unavailable
  const actor=new PresenceLedger({storage:db},{})
  await assert.rejects(actor.ingest('a',beat('playing')),/Storage unavailable/)
  assert.equal(db.kv.list({prefix:''}).size,0)
})
