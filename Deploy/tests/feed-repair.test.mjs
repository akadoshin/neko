import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

const hooks=registerHooks({resolve(name,context,next){
  if(name!=='cloudflare:workers')return next(name,context)
  const base='export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}'
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(base)}
}})
const {PublicFeed,recoverFeeds,feed}=await import('../feed.mjs')
hooks.deregister()

const at=1_800_000_000
const media={id:24,title:{romaji:'Example'},format:'TV',genres:['Comedy'],isAdult:false,
  type:'ANIME',status:'RELEASING',privateField:'untrusted'}
function upstream(kind,clock=at,headers={}){
  const Page=kind==='calendar'?{airingSchedules:[{episode:1,airingAt:clock+60,media}]}:
    {media:[media,media,{...media,id:25,isAdult:true}]}
  return Response.json({data:{Page}},{headers})
}
function setup(t,configured=true){
  const stores=new Map(),actors=new Map(),requests=[]
  let time=at
  const env={NEKO_BULLETIN:configured,FEEDS:{getByName(key){
    assert.ok(/^bulletin:1:(calendar|trends)$/.test(key))
    if(!stores.has(key))stores.set(key,Object.assign(new Map(),{put:Map.prototype.set}))
    if(!actors.has(key))actors.set(key,new PublicFeed({storage:{kv:stores.get(key)}},env))
    return actors.get(key)
  }}}
  const actor=name=>env.FEEDS.getByName('bulletin:1:'+name)
  t.mock.method(Date,'now',()=>time*1000)
  const net=t.mock.method(globalThis,'fetch',async(url,init)=>{
    requests.push({url,init})
    return upstream(init.body.includes('NekoCalendar')?'calendar':'trends',time)
  })
  return {env,actor,net,requests,restart:()=>actors.clear(),advance:s=>{time+=s},
    publish:(name,age,until=60)=>actor(name).publish({fetchedAt:time-age,stale:false,
      items:[name==='calendar'?{name:'Previous',date:time+until,episode:2}:{id:1,title:'Previous'}]})}
}

test('assisted publications are projected, age-bound, selected and immediately readable on both deployments',async t=>{
  for(const mode of [true,false]){
    const {env,actor,requests,advance}=setup(t,mode)
    const calendar={fetchedAt:at,items:[{date:at+1000,name:'Upcoming',episode:2,secret:'discard'}]}
    await assert.rejects(recoverFeeds(env,'calendar',true,{calendar}))
    await assert.rejects(recoverFeeds(env,'trends',false,{calendar}))
    const run=async fields=>(await recoverFeeds(env,'calendar',false,{calendar:{...calendar,...fields}})).results[0]
    for(const patch of [{items:[]},{fetchedAt:at-121},{fetchedAt:at+16},{items:[{...calendar.items[0],name:'<script>'}]}])
      assert.equal((await run(patch)).reason,'invalid')
    assert.equal((await run({})).state,'updated')
    assert.equal((await run({})).state,'fresh')
    advance(61)
    assert.equal((await run({fetchedAt:at-1})).state,'superseded')
    const current=await actor('calendar').getBulletin('calendar')
    assert.equal(current.value.fetchedAt,at)
    assert.equal('secret' in current.value.items[0],false)
    assert.equal(requests.length,0)
  }
})

test('Automatic recovery skips healthy feeds, strips content from its reply, and never accepts arbitrary sources',async t=>{
  const {env,actor,requests,publish}=setup(t)
  publish('calendar',7199)
  publish('trends',7200)
  const update=await recoverFeeds(env,'both',true)
  assert.deepEqual(update,{results:[
    {name:'trends',state:'updated',before:at-7200,after:at},
    {name:'calendar',state:'fresh',before:at-7199,after:at-7199}
  ]})
  const fresh=await actor('trends').getBulletin('trends')
  assert.equal(fresh.value.items.length,1)
  assert.equal(fresh.value.items[0].title,'Example')
  assert.equal(JSON.stringify(fresh).includes('untrusted'),false)
  for(const selection of ['invalid','https://example.com/','__proto__',null,[],{}])
    await assert.rejects(recoverFeeds(env,selection,true))
  await assert.rejects(recoverFeeds(env,'calendar','yes'))
  await assert.rejects(actor('trends').recover('unknown',true))
  assert.equal(requests.length,1)
  assert.equal(requests[0].url,'https://graphql.anilist.co/')
  assert.equal(requests[0].init.redirect,'manual')
  assert.equal(requests[0].init.headers.Authorization,undefined)
})
test('Unusable schedules can recover early, manual refresh coalesces bursts and respects a recent publication',async t=>{
  const {env,publish,requests,advance,restart}=setup(t)
  publish('calendar',120,-1)
  const attempts=await Promise.all(Array.from({length:8},()=>recoverFeeds(env,'calendar',true)))
  assert.equal(requests.length,1)
  for(const {results:[r]} of attempts)assert.deepEqual(r,{name:'calendar',state:'updated',before:at-120,after:at})
  restart()
  assert.equal((await recoverFeeds(env,'calendar')).results[0].state,'fresh')
  advance(60)
  assert.equal((await recoverFeeds(env,'calendar')).results[0].state,'updated')
  assert.equal(requests.length,2)
  publish('trends',300)
  assert.equal((await recoverFeeds(env,'trends',true)).results[0].state,'fresh')
  assert.equal((await recoverFeeds(env,'trends')).results[0].state,'updated')
})
test('One failed feed preserves its timestamp and remains readable during a persistent bounded cooldown',async t=>{
  const {env,actor,publish,restart,net,advance}=setup(t)
  publish('trends',8000)
  net.mock.mockImplementationOnce(async()=>new Response('',{status:429,headers:{'Retry-After':'190.5'}}))
  const {results:[trends,calendar]}=await recoverFeeds(env)
  assert.deepEqual(trends,{name:'trends',before:at-8000,after:at-8000,state:'failed',reason:'rate',retryAfter:191})
  assert.equal(calendar.state,'updated')
  restart()
  advance(90)
  const previous=await actor('trends').getBulletin('trends')
  assert.equal(previous.value.stale,true)
  assert.equal(previous.value.fetchedAt,at-8000)
  assert.equal(previous.value.items[0].title,'Previous')
  assert.deepEqual((await recoverFeeds(env,'trends')).results[0],{...trends,state:'cooldown',retryAfter:101})
  advance(101)
  assert.equal((await recoverFeeds(env,'trends')).results[0].state,'updated')
})
test('An authenticated publisher wins a race against either a successful or failing origin request',async t=>{
  const {env,actor,publish,net,advance}=setup(t)
  for(const failed of [false,true]){
    advance(200)
    const pending=Promise.withResolvers()
    net.mock.mockImplementationOnce(()=>pending.promise)
    const request=recoverFeeds(env,'trends')
    assert.equal(publish('trends',0),true)
    pending.resolve(failed?new Response('',{status:503}):upstream('trends'))
    const {results:[r]}=await request
    assert.equal(r.state,'superseded')
    assert.ok(r.after>r.before)
    assert.equal((await actor('trends').getBulletin('trends')).value.items[0].title,'Previous')
    assert.equal(publish('trends',1),false)
  }
})
test('Invalid, blocked, empty, time-limited, or no-store responses cannot overwrite the old bulletin',async t=>{
  const {env,publish,net,actor,advance}=setup(t)
  for(const [reason,response] of [
    ['denied',async()=>new Response('',{status:403})],
    ['rate',async()=>new Response('',{status:429,headers:{'Retry-After':'300000'}})],
    ['empty',async()=>Response.json({data:{Page:{media:[]}}})],
    ['provider',async()=>new Response('private',{status:502})],
    ['storage',async()=>upstream('trends',at,{'Cache-Control':'No-store'})],
    ['invalid',async()=>new Response('broken',{headers:{'Content-Type':'application/json'}})],
    ['network',async()=>{throw Error('private')}]
  ]){
    advance(4000)
    publish('trends',3600)
    net.mock.mockImplementationOnce(response)
    const {results:[r]}=await recoverFeeds(env,'trends')
    assert.equal(r.state,'failed')
    assert.equal(r.reason,reason)
    assert.equal(r.after,r.before)
    assert.ok(r.retryAfter>=60&&r.retryAfter<=3600)
    assert.ok(!JSON.stringify(r).includes('private'))
    assert.equal((await actor('trends').getBulletin('trends')).value.items[0].title,'Previous')
  }
})
test('Private actor errors are isolated from the other bulletin, public reads cannot trigger repairs',async t=>{
  const {env,actor,requests}=setup(t)
  t.mock.method(actor('trends'),'recover',async()=>{throw Error('private')})
  const {results:[failed,ready]}=await recoverFeeds(env)
  assert.deepEqual(failed,{name:'trends',state:'failed',before:0,after:0,reason:'service'})
  assert.equal(ready.state,'updated')
  assert.equal((await actor('trends').getBulletin('trends')).reason,'refresh_pending')
  assert.equal(requests.length,1)
})
test('Direct reads and repairs share downloads without persisting transient no-store content',async t=>{
  const {env,actor,net,restart}=setup(t,false)
  net.mock.mockImplementationOnce(async()=>upstream('trends',at,{'Cache-Control':'no-store'}))
  const [view,{results:[report]}]=await Promise.all([actor('trends').getBulletin('trends'),recoverFeeds(env,'trends')])
  assert.equal(view.until,at)
  assert.equal(view.value.items[0].title,'Example')
  assert.equal(report.reason,'storage')
  assert.equal(net.mock.callCount(),1)
  restart()
  assert.equal((await recoverFeeds(env,'trends')).results[0].state,'cooldown')
  assert.equal((await actor('trends').getBulletin('trends')).value.items[0].title,'Example')
  assert.equal(net.mock.callCount(),2)
})
test('Cache lifetime shrinks on delayed feeds and cannot cross an upcoming showing',async t=>{
  const {env,publish}=setup(t)
  const prior=globalThis.caches
  t.after(()=>{globalThis.caches=prior})
  globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}}
  const ttl=async name=>(await feed(name,new Request('https://example.com/v1/'+name),env,{waitUntil(){}}))
    .headers.get('Cache-Control')
  publish('trends',7200)
  assert.equal(await ttl('trends'),'public, max-age=10')
  publish('trends',5)
  assert.equal(await ttl('trends'),'public, max-age=60')
  publish('calendar',2700,5)
  assert.equal(await ttl('calendar'),'public, max-age=5')
})
