import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Ledger} from '../ledger.mjs'
import {periods,limits,charge,model,routes,difficult} from '../costs.mjs'
import {mikaEvents} from '../mika-events.mjs'
import {countEvent,observe,validBatch} from '../ops-events.mjs'

const now=Date.parse('2026-12-28T08:12:30Z')/1000
const person=(actor='a',linked=true,network='test')=>({actor,linked,network})
const options={day:1250000,month:30000000,linked:40,guest:8}
const plan=routes('identify',false,{openai:true,anthropic:true}).map(o=>({...o,provider:model(o.engine).provider}))
const create=(changes={})=>{
  const db=new DatabaseSync(':memory:')
  return new Ledger({exec(sql,...args){
    if(!args.length&&sql.includes('CREATE TABLE'))return db.exec(sql)
    const records=db.prepare(sql).all(...args)
    return {toArray:()=>records}
  }},{...options,...changes})
}
test('Daily and monthly periods roll over at midnight in Colombia',()=>{
  const end=Date.parse('2027-01-01T05:00:00Z')/1000
  assert.equal(periods(end-1).month,'2026-12')
  assert.equal(periods(end-1).resetAt,end)
  assert.equal(periods(end-1).monthReset,end)
  assert.equal(periods(end).month,'2027-01')
})
test('Uses integer prices with a margin and fails closed on invalid limits',()=>{
  assert.equal(charge('haiku',1000,1000),690)
  assert.equal(charge('luna',1000,1000),690)
  assert.equal(charge('mini',1000,1000),6038)
  assert.equal(limits({}).month,0)
  assert.equal(limits({MIKA_MONTH_USD_CENTS:'50000'}).month,30000000)
  assert.equal(limits({MIKA_DAY_USD_CENTS:'abc'}).day,0)
  assert.throws(()=>charge('haiku',-1,20))
})
test('Two devices on one account share a quota, one pending reservation, and one settlement',()=>{
  const l=create(),u=person()
  const g=l.reserve(u,plan,1700,now,'ticket')
  assert.equal(g.choice.engine,'haiku')
  assert.equal(l.usage(u,now).remaining,39)
  assert.equal(l.reserve(person('a',true,'other'),plan,1700,now,'race').error,'rate')
  const used={tokensIn:220,tokensOut:73}
  l.settle(g.ticket,used,false,0,now)
  l.settle(g.ticket,used,false,0,now)
  assert.equal(l.bucket('day:2026-12-28').micros,charge('haiku',220,73))
  assert.equal(l.bucket('month:2026-12').micros,l.bucket('model:2026-12:haiku').micros)
  assert.equal(l.usage(person('b'),now).remaining,40)
})
test('Unanswered reservations count against the next request and are never refunded on expiry',()=>{
  const budget=charge('haiku',1700,160)
  const l=create({month:budget,day:budget})
  assert.ok(l.reserve(person(),plan,1700,now,'lost').ticket)
  assert.equal(l.reserve(person('b'),plan,1700,now,'next').error,'quota')
  assert.equal(l.reserve(person('b'),plan,1700,now+100,'next').error,'quota')
  assert.equal(l.reserve(person('b'),plan,1700,now+86400,'next').error,'quota')
  assert.ok(l.reserve(person('b'),plan,1700,periods(now).monthReset,'new').ticket)
})
test('Changing a guest ID does not reset the network quota',()=>{
  const l=create()
  for(let i=0;i<40;i++){
    const id=String(i)
    assert.ok(l.reserve(person(id,false),plan,1800,now,id).ticket)
    l.settle(id,null,false,0,now)
  }
  assert.equal(l.reserve(person('again',false),plan,1800,now,'denied').error,'quota')
  assert.ok(l.reserve(person('other',false,'second'),plan,1800,now,'other').ticket)
})
test('Temporarily removes a failed route without releasing unconfirmed usage',()=>{
  const l=create()
  l.reserve(person(),plan,1800,now,'a')
  l.settle('a',null,true,60,now)
  assert.equal(l.bucket('month:2026-12').micros,charge('haiku',1800,160))
  assert.equal(l.reserve(person(),plan,1800,now,'b').choice.provider,'openai')
  assert.equal(l.reserve(person('b'),plan,1800,now+61,'c').choice.provider,'anthropic')
})
test('Complex questions may use mini. Heavy spending reduces quality before service stops',()=>{
  const complex=difficult({task:'reason',fields:{question:'Contrasta dos hipótesis sobre el tiempo'}})
  assert.equal(complex,true)
  const choices=routes('reason',complex,{openai:true,anthropic:true}).map(o=>({...o,provider:model(o.engine).provider}))
  const l=create()
  for(let i=0;i<3;i++){
    const g=l.reserve(person('m',false),choices,1700,now,String(i))
    assert.equal(g.choice.engine,i===2?'haiku':'mini')
    l.settle(g.ticket,{tokensIn:200,tokensOut:70},false,0,now)
  }
})
test('Applies all spending controls to concurrent reservations from separate networks',()=>{
  const l=create({day:12000})
  const tickets=[]
  for(let i=0;i<200;i++){
    const r=l.reserve(person(String(i),true,'n'+i),plan,1800,now,String(i))
    if(r.ticket)tickets.push(r.ticket)
    assert.ok(l.bucket('day:2026-12-28').micros<=12000)
  }
  assert.equal(tickets.length,12)
  for(const k of tickets)l.settle(k,null,true,0,now)
  assert.equal(l.usage(person(),now+86400).remaining,40)
})
test('The final analysis can switch providers while retaining both charges and using one slot',()=>{
  const l=create({guest:1}),u=person('last',false)
  const first=l.reserve(u,plan,1700,now,'first')
  const next={user:u,choices:[{engine:'mini',provider:'openai',maxTokens:160}],estimate:1700,ticket:'second'}
  const second=l.settle(first.ticket,null,true,60,now,next)
  assert.equal(second.choice.engine,'mini')
  assert.equal(l.settle(first.ticket,null,true,60,now,next),undefined)
  assert.equal(l.usage(u,now).remaining,0)
  assert.equal(l.bucket('2026-12-28:g:test').requests,1)
  assert.equal(l.bucket('2026-12-28:u:last').deep,1)
  assert.equal(l.bucket('month:2026-12').micros,charge('haiku',1700,160)+charge('mini',1700,160))
  l.settle(second.ticket,{tokensIn:390,tokensOut:21},false,0,now)
  assert.equal(l.reserve(u,plan,1700,now,'third').error,'quota')
})
test('Insufficient monthly funds for a reservation yield the correct reset time',()=>{
  const l=create({month:charge('haiku',1700,160)-1})
  const err=l.reserve(person(),plan,1700,now,'no')
  assert.equal(err.available,false)
  assert.equal(err.resetAt,periods(now).monthReset)
  assert.equal(err.retryAfter,err.resetAt-now)
  assert.equal(create({month:1}).usage(person(),now).available,false)
})
test('The private budget projection is read-only and omits every personal dimension',()=>{
  const l=create({omitted:'not-a-limit'})
  const u=person('private-actor',false,'private-network')
  const first=l.reserve(u,plan,1900,now,'private-first')
  const second=l.settle(first.ticket,null,true,60,now,{
    user:u,choices:plan,estimate:1900,ticket:'private-next'
  })
  const snapshot=l.snapshot(now)
  assert.equal(snapshot.inFlight,1)
  assert.deepEqual(snapshot.cooldowns,[{provider:'anthropic',until:now+60}])
  assert.deepEqual(snapshot.limits,options)
  assert.equal(snapshot.current.requests,2)
  assert.equal(snapshot.current.failures,1)
  assert.equal(snapshot.current.micros,2*charge('haiku',1900,160))
  assert.equal(snapshot.current.input,0)
  assert.deepEqual(snapshot.current,snapshot.today)
  assert.equal(snapshot.models.length,2)
  assert.doesNotMatch(JSON.stringify(snapshot),/private-|not-a-limit|:u:|:g:|:n:|ticket|network|actor/)
  assert.equal(l.snapshot(now+91).inFlight,0)
  assert.deepEqual(l.snapshot(now+60).cooldowns,[])
  assert.deepEqual(l.snapshot(now),snapshot)
  l.settle(second.ticket,{tokensIn:212,tokensOut:27},false,0,now)
  const settled=l.snapshot(now)
  assert.deepEqual(settled.models.find(m=>m.engine==='luna'),{
    engine:'luna',provider:'openai',model:model('luna').model,requests:1,failures:0,deep:0,
    input:212,output:27,micros:charge('luna',212,27)
  })
  assert.equal(settled.current.micros,charge('haiku',1900,160)+charge('luna',212,27))
  assert.equal(settled.inFlight,0)
  assert.equal(l.usage(u,now).remaining,options.guest-1)
})
test('Budget dates follow Bogotá month boundaries and include exactly 30 days',()=>{
  const l=create(),midnight=Date.parse('2027-01-01T05:00:00Z')/1000
  for(const s of [midnight-30*86400,midnight-29*86400,midnight-1,midnight]){
    const key=String(s)
    l.reserve(person(key),plan,1500,s,key)
    l.settle(key,{tokensIn:333,tokensOut:12},false,0,s)
  }
  const s=l.snapshot(midnight)
  assert.equal(s.day,'2027-01-01')
  assert.equal(s.month,'2027-01')
  assert.equal(s.previousMonth,'2026-12')
  assert.equal(s.previous.requests,3)
  assert.equal(s.current.requests,1)
  assert.equal(s.models[0].requests,1)
  assert.equal(s.daily.length,30)
  assert.equal(s.daily[0].day,'2026-12-03')
  assert.equal(s.daily[1].requests,0)
  assert.deepEqual(s.daily.at(-1),{day:s.day,...s.today})
  assert.equal(s.daily.reduce((sum,x)=>sum+x.requests,0),3)
  assert.equal(s.daily.reduce((sum,x)=>sum+x.output,0),36)
})
test('The initial testing reserve appears as budget use without invented model calls',()=>{
  const l=create()
  l.db.exec('INSERT INTO usage(bucket,expiry,micros) VALUES(?,?,?)','month:2026-12',now+86400,250000)
  const s=l.snapshot(now)
  assert.deepEqual(s.models,[])
  assert.equal(s.current.micros,250000)
  assert.equal(s.current.requests,0)
  assert.equal(s.previous.micros,0)
})
test('The snapshot keeps model totals distinct and limits names to approved engines',()=>{
  const l=create()
  for(const engine of ['mini','luna','haiku']){
    const choice={engine,provider:model(engine).provider,maxTokens:200}
    l.reserve(person(engine),[choice],1700,now,engine)
    l.settle(engine,{tokensIn:300,tokensOut:87},false,0,now)
  }
  l.db.exec('INSERT INTO usage(bucket,expiry,requests) VALUES(?,?,?)','model:2026-12:private',now+86400,120)
  l.db.exec('INSERT INTO cooldown VALUES(?,?)','private',now+60)
  const s=l.snapshot(now)
  assert.deepEqual(s.models.map(m=>m.engine),['mini','haiku','luna'])
  assert.equal(s.current.requests,3)
  assert.equal(s.current.deep,1)
  assert.equal(s.current.micros,s.models.reduce((n,m)=>n+m.micros,0))
  assert.doesNotMatch(JSON.stringify(s),/private/)
})
test('Mika outcomes classify one validated request without exposing provider or prompt fields',()=>{
  for(const [task,name] of Object.entries({
    identify:'aiIdentify',reason:'aiReason',dialogue:'aiReason',editorial:'aiEditorial',episode:'aiEpisode'
  })){
    assert.deepEqual(mikaEvents(task,{cached:true,line:'private'}),[name,'aiAnswered','aiCached'])
    assert.ok(validBatch(mikaEvents(task,{cached:true}),1))
    assert.deepEqual(mikaEvents(task,{cached:false,line:'private'}),[name,'aiAnswered'])
    assert.deepEqual(mikaEvents(task),[name,'aiUnavailable'])
    for(const [error,event] of Object.entries({
      quota:'aiQuota',rate:'aiRate',unsupported:'aiUnsupported',invalid:'aiInvalid',
      unavailable:'aiUnavailable',private:'aiUnavailable',constructor:'aiUnavailable'
    }))assert.deepEqual(mikaEvents(task,{error,cached:true}),[name,event])
  }
  assert.deepEqual(mikaEvents('constructor',{}),[])
  assert.deepEqual(mikaEvents('private',{}),[])
})
test('The API observer emits a single bounded batch for a reused Mika answer',async()=>{
  const work=[],calls=[]
  const ctx={waitUntil:promise=>work.push(promise)}
  const env={OPS:{getByName:()=>({request:(...info)=>calls.push(info)})}}
  const finish=observe(new Request('https://api.test/v1/mika',{method:'POST'}),env,ctx)
  countEvent(ctx,env,mikaEvents('identify',{cached:true,line:'private'}))
  finish(new Response(null))
  await Promise.all(work)
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0][4],['aiIdentify','aiAnswered','aiCached'])
  assert.doesNotMatch(JSON.stringify(calls),/private/)
  assert.ok(validBatch(['aiFallback'],1))
})
