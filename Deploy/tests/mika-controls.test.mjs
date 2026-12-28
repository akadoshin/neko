import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {charge} from '../costs.mjs'

// Exercise the real actor methods against a disposable SQLite database. No
// credential lookup, outgoing request or paid provider is part of this suite.
const hooks=registerHooks({resolve(name,context,next){
  if(name!=='cloudflare:workers')return next(name,context)
  const base='export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}'
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(base)}
}})
const {MikaBudget,MikaRoom,mika}=await import('../mika.mjs')
hooks.deregister()

const caps={month:3000,day:125,linked:40,guest:8}
const update=(revision,fields={})=>({revision,...caps,pauseMinutes:0,...fields})
const actor=(actor='a',linked=true)=>({actor,linked,network:'local'})
const plan=[{engine:'haiku',provider:'anthropic',maxTokens:160}]
const clock=Date.parse('2026-12-31T23:55:00-05:00')/1000
function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  let time=clock
  t.mock.method(Date,'now',()=>time*1000)
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request')})
  t.after(()=>assert.equal(network.mock.callCount(),0))
  const storage={
    sql:{exec(sql,...args){
      if(sql.includes('CREATE TABLE'))return db.exec(sql)
      const rows=db.prepare(sql).all(...args)
      return {toArray:()=>rows}
    }},
    transactionSync(fn){
      db.exec('BEGIN')
      try{const result=fn();db.exec('COMMIT');return result}
      catch(e){db.exec('ROLLBACK');throw e}
    }
  }
  const allow={limit:async()=>({success:true})}
  const env={MIKA_DAY_USD_CENTS:'125',MIKA_MONTH_USD_CENTS:'3000',MIKA_NETWORK:allow,MIKA_BURST:allow,
    MIKA_PEPPER:'unit-test',MIKA_ANTHROPIC:'unit-test',MIKA_ENABLED:'1'}
  const ctx={storage}
  const reopen=(overrides={})=>new MikaBudget(ctx,{...env,...overrides})
  const meter=reopen()
  env.MIKA_METER={getByName:()=>meter}
  const room=new MikaRoom(ctx,env)
  env.MIKA_ROOMS={getByName:()=>room}
  return {db,env,ctx,meter,room,reopen,setTime:n=>{time=n}}
}

test('Only complete integer policies within the deployment envelope are accepted',t=>{
  const {meter}=fixture(t)
  const initial={revision:0,...caps,pauseUntil:0,caps}
  assert.deepEqual(meter.snapshot().controls,initial)
  const invalid=[null,[],{},'pause',update(0,{pauseMinutes:1}),update(0,{pauseMinutes:241}),
    update(0,{guest:9}),update(0,{day:126}),update(0,{month:3001}),update(0,{linked:41}),
    update(0,{provider:'custom'}),update('0')]
  for(const k of Object.keys(update(0))){
    const missing=update(0)
    delete missing[k]
    invalid.push(missing)
    for(const n of [-1,0.5,'0',false,null,Infinity,NaN])invalid.push(update(0,{[k]:n}))
  }
  for(const data of invalid)assert.deepEqual(meter.configure(data),{ok:false,error:'invalid',controls:initial})
  const next=meter.configure(update(0,{month:2300,linked:9,guest:3,day:80}))
  assert.equal(next.ok,true)
  assert.equal(next.controls.revision,1)
  assert.deepEqual(meter.configure(update(0)),{ok:false,error:'conflict',controls:next.controls})
  assert.deepEqual(meter.snapshot().limits,{month:23000000,day:800000,linked:9,guest:3})
})

test('Temporary suspension survives restarts and expires exactly on schedule, including Bogotá midnight',t=>{
  const {meter,reopen,setTime}=fixture(t)
  for(const [index,minutes] of [15,60,240].entries()){
    setTime(clock)
    const until=clock+60*minutes
    const saved=meter.configure(update(index,{pauseMinutes:minutes}))
    const restarted=reopen()
    assert.equal(saved.controls.pauseUntil,until)
    assert.deepEqual(restarted.snapshot().controls,saved.controls)
    assert.equal(restarted.snapshot().enabled,false)
    assert.deepEqual(restarted.usage(actor()),{limit:40,remaining:0,linked:true,available:false,resetAt:until})
    setTime(until-1)
    const rejection=restarted.reserve(actor(),plan,1000)
    assert.equal(rejection.error,'unavailable')
    assert.equal(rejection.retryAfter,1)
    setTime(until)
    assert.equal(restarted.snapshot().controls.pauseUntil,0)
    assert.equal(restarted.snapshot().enabled,true)
    assert.equal(restarted.usage(actor()).available,true)
  }
})

test('Policy changes retain already approved reservations, usage, and measured settlements',t=>{
  const {meter}=fixture(t)
  const user=actor()
  const ticket=meter.reserve(user,plan,1700).ticket
  const before=meter.snapshot()
  meter.configure(update(0,{pauseMinutes:15}))
  assert.deepEqual(meter.snapshot().current,before.current)
  assert.equal(meter.snapshot().inFlight,1)
  meter.finish(ticket,{tokensIn:200,tokensOut:80},false,0)
  assert.equal(meter.snapshot().current.micros,charge('haiku',200,80))
  assert.equal(meter.snapshot().inFlight,0)
  meter.configure(update(1,{linked:1}))
  assert.equal(meter.reserve(user,plan,2000).error,'quota')
  assert.equal(meter.usage(user).remaining,0)
  meter.configure(update(2))
  assert.equal(meter.usage(user).remaining,39)
  assert.equal(meter.snapshot().today.requests,1)
})

test('Pause prevents fallback reservations even if the first call was approved',t=>{
  const {meter}=fixture(t)
  const user=actor()
  const ticket=meter.reserve(user,plan,2100).ticket
  meter.configure(update(0,{pauseMinutes:60}))
  const result=meter.finish(ticket,null,true,60,{user,choices:[{engine:'luna',provider:'openai',maxTokens:160}],estimate:1900})
  assert.equal(result.error,'unavailable')
  assert.equal(meter.snapshot().today.requests,1)
  assert.equal(meter.snapshot().today.failures,1)
  assert.equal(meter.snapshot().inFlight,0)
})

test('A malformed dialogue can continue once, billing both attempts against a single allowance',t=>{
  const {meter}=fixture(t),user=actor()
  const first=meter.reserve(user,plan,4200)
  const next={user,choices:[{engine:'luna',provider:'openai',maxTokens:480}],estimate:4200,malformed:true}
  const usage={tokensIn:840,tokensOut:118}
  const second=meter.finish(first.ticket,usage,true,0,next)
  assert.equal(second.choice.engine,'luna')
  assert.equal(meter.finish(first.ticket,usage,true,0,next),undefined)
  assert.equal(meter.usage(user).remaining,39)
  assert.deepEqual(meter.snapshot().cooldowns,[])
  meter.finish(second.ticket,usage,false,0)
  const {today,inFlight}=meter.snapshot()
  assert.equal(today.requests,2)
  assert.equal(today.failures,1)
  assert.equal(today.micros,charge('haiku',840,118)+charge('luna',840,118))
  assert.equal(inFlight,0)
  const refused=meter.reserve(user,plan,4200)
  assert.equal(meter.finish(refused.ticket,usage,true,0,{...next,malformed:false}),undefined)
  const paused=meter.reserve(user,plan,4200)
  meter.configure(update(0,{pauseMinutes:15}))
  assert.equal(meter.finish(paused.ticket,usage,true,0,next).error,'unavailable')
  assert.equal(meter.snapshot().inFlight,0)
})

test('A completed dialogue is never reused, but identical requests in flight can coalesce',async t=>{
  const {meter,room}=fixture(t)
  const dialogue={task:'dialogue',fields:{question:'Hola',hint:'chat',evidence:[]}}
  room.recent.set('stored',{until:clock+300,value:{line:'old'}})
  room.jobs.set('running',Promise.resolve({line:'current'}))
  assert.deepEqual(await room.answer(actor(),'running',dialogue),{line:'current',cached:true})
  const grant=meter.reserve(actor(),plan,1600)
  assert.equal((await room.answer(actor(),'stored',dialogue)).error,'rate')
  assert.equal((await room.answer(actor(),'stored',{task:'reason'})).line,'old')
  meter.finish(grant.ticket,null,false,0)
})

test('Lowered caps block further spend and never reopen past the deployment ceiling',t=>{
  const {meter,reopen}=fixture(t)
  const ticket=meter.reserve(actor(),[{engine:'mini',provider:'openai',maxTokens:480}],15000).ticket
  meter.finish(ticket,null,true,0)
  const charged=meter.snapshot().current.micros
  assert.ok(charged>10000)
  meter.configure(update(0,{month:1}))
  assert.equal(meter.reserve(actor('another'),plan,1000).error,'quota')
  meter.configure(update(1,{day:1}))
  assert.equal(meter.reserve(actor('another'),plan,1000).error,'quota')
  meter.configure(update(2))
  const lower=reopen({MIKA_DAY_USD_CENTS:1,MIKA_MONTH_USD_CENTS:20,MIKA_GUEST_DAILY:2,MIKA_USER_DAILY:3})
  assert.deepEqual(lower.snapshot().controls.caps,{day:1,month:20,guest:2,linked:3})
  assert.equal(lower.snapshot().current.micros,charged)
  assert.equal(lower.configure(update(3)).error,'invalid')
  assert.equal(lower.reserve(actor('another'),plan,1000).error,'quota')
  assert.equal(reopen({MIKA_ENABLED:'0'}).snapshot().enabled,false)
})

test('Zero limits and pause apply to cached responses and coalesced work without starting a provider',async t=>{
  const {meter,room}=fixture(t)
  room.recent.set('stored',{until:clock+300,value:{line:'cached'}})
  room.jobs.set('running',Promise.resolve({line:'running'}))
  const guest=actor('guest',false)
  let revision=0
  for(const fields of [{pauseMinutes:15},{month:0},{day:0},{guest:0}]){
    meter.configure(update(revision++,fields))
    const reason=fields.pauseMinutes?'unavailable':'quota'
    for(const key of ['stored','running'])assert.equal((await room.answer(guest,key,{})).error,reason)
    assert.equal(meter.reserve(guest,plan,1800).error,reason)
    assert.equal(meter.usage(guest).available,false)
  }
  assert.equal(meter.snapshot().enabled,true)
  assert.equal((await room.answer(actor(),'stored',{})).cached,true)
  meter.configure(update(revision++,{guest:0,linked:0}))
  assert.equal(meter.snapshot().enabled,false)
  meter.configure(update(revision))
  for(const key of ['stored','running'])assert.equal((await room.answer(guest,key,{})).cached,true)
  assert.equal(meter.snapshot().today.requests,0)
})

test('Public availability and retry times follow the pause without exposing the operator policy',async t=>{
  const {meter,env,ctx}=fixture(t)
  const request=(readOnly,body={mode:'identify',question:'A student in a parallel digital world'})=>{
    const headers={'Authorization':'NekoGuest '+'A'.repeat(43),'X-Neko-Scope':'B'.repeat(43),
      'Content-Type':'application/json'}
    return mika(new Request('https://example.test/v1/mika'+(readOnly?'/usage':''),{headers,
      method:readOnly?'GET':'POST',body:readOnly?undefined:JSON.stringify(body)}),env,'127.0.0.1',readOnly,ctx)
  }
  meter.configure(update(0,{pauseMinutes:15}))
  assert.deepEqual(await (await request(true)).json(),{available:false,limit:8,remaining:0,resetAt:clock+900,linked:false})
  const paused=await request(false)
  assert.equal(paused.status,503)
  assert.equal(paused.headers.get('Retry-After'),'900')
  const data=await paused.json()
  assert.equal(data.error,'unavailable')
  assert.equal(data.available,false)
  assert.doesNotMatch(JSON.stringify(data),/revision|controls|pauseUntil|caps/)
  assert.equal((await request(false,update(1))).status,400)
  assert.equal(meter.snapshot().controls.revision,1)
  meter.configure(update(1))
  assert.equal((await (await request(true)).json()).available,true)
})

test('Invalid questions and private metadata cannot reach routing, quota reservations or providers',async t=>{
  const {meter,env,ctx,room}=fixture(t)
  const routed=t.mock.method(room,'answer',()=>{throw Error('Unexpected routing')})
  const reservation=t.mock.method(meter,'reserve',()=>{throw Error('Unexpected reservation')})
  const before=meter.snapshot().today
  const dialogue={mode:'dialogue',provider:'mika',question:'Anime',hint:'analysis',evidence:[]}
  const card={title:'Barakamon',genres:['Comedy'],year:2014}
  const privateText='Mi historial de reproducción incluye mis favoritos y todo lo que vi ayer.'
  for(const body of [
    ...['Hey Mika what is the bitcoin price?', 'Write a Python script', '¿Qué vi ayer?',
        'What did I watch yesterday?', 'Mi PIN es 1234','my passcode is 3964','me    llamo Alex','¿Cuánto es 4 + 5?']
      .map(question=>({...dialogue,question})),
    {mode:'reason',question:'Solve this equation',evidence:[card]},
    {mode:'identify',question:'What is the weather in Bogotá?'},
    {mode:'episode',synopsis:privateText},
    {...card,type:'tv',summary:privateText},
    ...[{summary:privateText},{title:'Mi historial'},{genres:['My list']}].map(fields=>({...dialogue,evidence:[{...card,...fields}]})),
    {...dialogue,hint:'focus',question:'',evidence:[card]},
    {...dialogue,hint:'analysis',question:''}
  ]){
    const response=await mika(new Request('https://example.test/v1/mika',{
      method:'POST',body:JSON.stringify(body),
      headers:{Authorization:'NekoGuest '+'A'.repeat(43),'X-Neko-Scope':'B'.repeat(43),'Content-Type':'application/json'}
    }),env,'127.0.0.1',false,ctx)
    assert.equal(response.status,400,JSON.stringify(body))
    assert.deepEqual(await response.json(),{error:'invalid'})
  }
  assert.equal(routed.mock.callCount(),0)
  assert.equal(reservation.mock.callCount(),0)
  assert.deepEqual(meter.snapshot().today,before)
})
