const {test,beforeEach,afterEach}=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['catalog','cinema','taste','platforms'])require('../Resources/'+name+'.js')
const queue=require('../Resources/mikaWatch.js')
const item={title:'Orbit',source:'jk',slug:'orbit',year:2017,presentation:'series',number:'7',runtime:'24 min'}
const episodes=[{number:'6'},{number:'7'},{number:'8'},{number:'9'},{number:'10'}]
const partner={pair:true,peer:'first'}
const draft=fields=>queue.plan({item,episodes,minutes:45,...fields})
const numbers=plan=>plan.entries.map(e=>e.item.number)
let now
beforeEach(context=>{
  queue.clear()
  globalThis.nekoSession='a'
  globalThis.profileBook={active:'owner'}
  now=Date.UTC(2025,0,1,20)
  context.mock.method(Date,'now',()=>now)
})
afterEach(()=>{
  queue.clear()
  delete globalThis.nekoTogether
  delete globalThis.profileBook
  delete globalThis.nekoSession
})

test('A resumed episode uses only its remaining time and preserves the next offset',()=>{
  const plan=draft({seconds:9*60})
  assert.deepEqual(numbers(plan),['7','8'])
  assert.deepEqual(plan.entries.map(v=>v.seconds),[540,0])
  assert.equal(plan.estimated,true)
  assert.equal(plan.used,39)
  assert.equal(plan.reason,'')
  assert.equal(plan.missing,18)
  assert.equal(queue.start(plan),true)
  assert.equal(queue.enter(item),true)
  assert.equal(queue.allows(item,false),true)
  assert.equal(queue.next(item,'9'),null)
  assert.equal(queue.next(item,'8').jumpTime,0)
  assert.equal(queue.next(item,'8').number,'8')
  assert.equal(plan.item.next,'8')
  assert.equal(queue.allows({...item,next:'10'}),false)
  assert.equal(queue.allows(item,true,{...item,number:'8',source:'tio'}),false)
  const next={...item,number:'8'}
  assert.equal(queue.enter(next),true)
  assert.equal(queue.allows(next,true),false)
  assert.equal(queue.enter({...next,number:'9'}),false)
  assert.equal(queue.active(),false)
  assert.equal(queue.allows(next,true),true)
})
test('Only the exact observed edition is playable, without filling gaps or guessing between specials',()=>{
  assert.deepEqual(numbers(draft({minutes:100,episodes:[{number:'7'},{number:'9'}]})),['7'])
  const mixed=[{number:'8',year:2018},{number:'8',source:'av'},{number:'8',slug:'other'},{number:'7'}]
  assert.deepEqual(numbers(draft({minutes:100,episodes:mixed})),['7'])
  assert.equal(draft({episodes:[...episodes,{number:'7'}]}).reason,'missing')
  assert.equal(draft({episodes:[]}).reason,'missing')
  assert.equal(draft({episodes:[{number:'7',private:true}]}).reason,'missing')
  const special={...item,number:'7.5'}
  const rows=[...episodes,{number:'7.5'}]
  assert.deepEqual(numbers(draft({item:special,episodes:rows,minutes:99})),['7.5'])
  assert.deepEqual(numbers(draft({item:{...special,next:'8'},episodes:{items:rows},minutes:50})),['7.5','8'])
  assert.deepEqual(numbers(draft({minutes:120,count:2})),['7','8'])
  assert.deepEqual(numbers(draft({minutes:120,item:{...item,presentation:'film'}})),['7'])
})
test('Numeric metadata is in minutes and observed playback is in seconds',()=>{
  assert.equal(draft({item:{...item,runtime:'',duration:24}}).used,24)
  const exact=draft({item:{...item,duration:600,seconds:60},minutes:12})
  assert.equal(exact.used,9)
  assert.equal(exact.estimated,false)
  assert.equal(draft({item:{...item,runtime:''}}).reason,'duration')
  assert.equal(draft({seconds:1500}).reason,'checkpoint')
  assert.equal(draft({minutes:23}).missing,1)
  assert.equal(queue.start(draft({minutes:23})),false)
  assert.equal(draft({episodes:[{number:'7',durationSeconds:1501}]}).used,26)
})
test('Unsafe targets and bad budgets cannot generate playback capabilities',()=>{
  for(const bad of [{source:'official'},{source:'hl'},{source:'local'},{slug:'../other'},{title:' '},
    {private:true},{hidden:true},{offline:true},{adult:true},{privateVideo:true},{genres:['18+']}])
    assert.equal(draft({item:{...item,...bad}}),null)
  for(const bad of [{minutes:-1},{minutes:'45'},{minutes:Infinity},{count:-1},{deadline:NaN}])
    assert.equal(draft(bad),null)
  const extras={...item,stream:'secret',history:['private'],seconds:18,url:'https://example.invalid/',token:'secret',jumpTime:100}
  const offered=draft({episodes:[extras]})
  for(const key of ['seconds','url','token','history','stream','jumpTime'])assert.equal(key in offered.item,false)
})
test('Pair starts use one shared marker or a deliberate selection, never the personal resume point',()=>{
  const privateItem={...item,seconds:815}
  assert.equal(draft({item:privateItem,...partner}).reason,'checkpoint')
  assert.equal(draft({...partner,checkpoint:{number:'6',seconds:0}}).reason,'checkpoint')
  const checkpoint={number:'7',seconds:6}
  const plan=draft({item:privateItem,...partner,checkpoint})
  assert.equal(plan.entries[0].seconds,6)
  assert.equal(queue.start(plan),false)
  assert.equal(queue.start(plan,'other'),false)
  assert.equal(queue.start(plan,partner.peer),true)
  const manual=draft({item:privateItem,...partner,acknowledged:true})
  assert.equal(manual.entries[0].seconds,0)
  assert.deepEqual(queue.checkpoint(plan),checkpoint)
  assert.equal(queue.checkpoint(manual),null)
})
test('A copied, expired, consumed, superseded or cross-profile approval fails closed',()=>{
  const plan=draft(),second=draft()
  assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.entries)&&Object.isFrozen(plan.item))
  assert.equal(queue.start(JSON.parse(JSON.stringify(plan))),false)
  assert.equal(queue.start(plan),true)
  assert.equal(queue.start(plan),false)
  assert.equal(queue.start(second),false)
  const fresh=draft()
  globalThis.profileBook.active='guest'
  assert.equal(queue.start(fresh),false)
  assert.equal(queue.active(),false)
  const next=draft()
  globalThis.nekoSession='b'
  assert.equal(queue.start(next),false)
  const later=draft()
  now+=10*60*1000
  assert.equal(queue.start(later),false)
})
test('A pause consumes clock time but not the active viewing budget',()=>{
  const plan=draft({minutes:50,deadline:now+49*60000})
  assert.equal(queue.start(plan),true)
  const sample={mode:'media',duration:1440,seconds:0,speed:1,paused:false}
  queue.pulse(item,sample)
  now+=60000
  queue.pulse(item,{...sample,seconds:60,paused:true})
  assert.equal(queue.allows(item),true)
  now+=61000
  assert.equal(queue.allows(item),false)
  queue.clear()
  assert.equal(queue.start(draft({minutes:48})),true)
  queue.pulse(item,sample)
  now+=60000
  queue.pulse(item,{...sample,seconds:60,waiting:true})
  now+=3600000
  assert.equal(queue.allows(item),true)
  queue.pulse(item,{...sample,seconds:0,seeking:true})
  assert.equal(queue.allows(item),false)
})
test('An inaccurate episode duration and an expired deadline prevent an overrun',()=>{
  assert.equal(draft({deadline:now-1}).reason,'expired')
  const plan=draft({deadline:now+25*60000})
  now+=61000
  assert.equal(queue.start(plan),false)
  assert.equal(queue.start(draft({minutes:48})),true)
  queue.pulse(item,{mode:'media',seconds:20,duration:1680,paused:true})
  assert.equal(queue.allows(item),false)
  queue.pulse(item,{mode:'media',seconds:20,duration:1680,speed:1.5})
  assert.equal(queue.allows(item),true)
})
test('End after this episode is scoped to the current owner and leaves the global setting untouched',()=>{
  globalThis.nekoTogether={guest:()=>true}
  assert.equal(queue.stopAfter(item),false)
  globalThis.nekoTogether={tvMode:()=>'watch',mikaHost:()=>false}
  assert.equal(queue.stopAfter(item),false)
  globalThis.nekoTogether.mikaHost=()=>true
  assert.equal(queue.stopAfter(item),true)
  assert.equal(queue.allows(item,true),false)
  assert.equal(queue.allows({...item,number:'6'},true),true)
  assert.equal(queue.enter({...item,number:'6'}),false)
  assert.equal(queue.allows(item,true),true)
  assert.equal(queue.allows(item,false),false)
})
test('Decoder and readiness checks can pause a late start, without an infinite pause on manual replay',()=>{
  const sample={duration:1440,seconds:0}
  assert.equal(queue.start(draft({deadline:now+25*60000})),true)
  now+=90000
  assert.equal(queue.admit(item,sample),false)
  assert.equal(queue.admit(item,sample),true)
  assert.equal(queue.allows(item),false)
  assert.equal(queue.start(draft({minutes:48})),true)
  assert.equal(queue.admit(item,sample),true)
  const next={...item,number:'8'}
  assert.equal(queue.enter(next),true)
  assert.equal(queue.admit(next,{...sample,duration:1800}),false)
})

test('An existing room cannot be converted into a solo queue by starting a pending plan',()=>{
  const plan=draft()
  for(const mode of ['watch','paired','sofa']){
    globalThis.nekoTogether={tvMode:()=>mode}
    assert.equal(queue.start(plan),false)
  }
  globalThis.nekoTogether={tvMode:()=>'solo'}
  assert.equal(queue.start(plan),true)
})

test('An explicit reminder uses elapsed playback, independent of position, playback rate and wall clock changes',context=>{
  let elapsed=0
  context.mock.method(performance,'now',()=>elapsed)
  const sample={mode:'media',seconds:0,duration:1440,speed:1,readyState:4}
  const send=(ms,extra={})=>{elapsed+=ms;queue.pulse(item,{...sample,...extra})}
  assert.equal(queue.remind(item,1),false)
  assert.ok(queue.start(draft({minutes:0,count:1})))
  assert.ok(queue.remind(item,1))
  assert.ok(queue.admit(item,sample))
  send(90000,{mode:'loading'})
  send(90000)
  send(10000,{seconds:910,seeking:true})
  now+=7200000
  send(120000,{seconds:600,speed:2})
  send(10000,{seconds:620,waiting:true})
  send(30000,{readyState:1})
  send(50000,{seconds:620})
  send(10000,{seconds:630,paused:true})
  assert.deepEqual(queue.reminder(item),{minutes:1,remaining:30})
  now-=3600000
  send(500000,{seconds:630,speed:.5})
  send(29001,{seconds:644})
  assert.equal(queue.reminder(item).remaining,1)
  send(999,{seconds:645})
  assert.equal(queue.reminder(item).remaining,0)
  assert.equal(queue.active(item),true)
  assert.equal(queue.admit(item,sample),true)
  assert.equal(queue.cancelReminder(item),true)
  assert.equal(queue.cancelReminder(item),false)
  assert.equal(queue.reminder(item),null)
})

test('Reminder edits retain elapsed time. Invalid values, editions, sessions and paired viewing never receive it',context=>{
  context.mock.method(performance,'now',()=>now)
  assert.ok(queue.start(draft({minutes:48})))
  for(const n of [NaN,Infinity,-1,0,0.5,'3',1441])assert.equal(queue.remind(item,n),false)
  for(const other of [{private:true},{number:'8'},{year:2018},{source:'tio'}])
    assert.equal(queue.remind({...item,...other},1),false)
  assert.ok(queue.remind(item,1))
  const sample={mode:'media',duration:1440,seconds:0}
  queue.pulse(item,sample)
  now+=23000
  queue.pulse(item,{...sample,seconds:23})
  assert.ok(queue.remind(item,6))
  assert.equal(queue.reminder(item).remaining,337)
  assert.equal(queue.cancelReminder({...item,number:'9'}),false)
  const next={...item,number:'8'}
  assert.equal(queue.enter(next),true)
  assert.equal(queue.reminder(next),null)
  assert.ok(queue.remind(next,1))
  globalThis.nekoTogether={active:()=>true}
  queue.pulse(next,sample)
  delete globalThis.nekoTogether
  assert.equal(queue.reminder(next),null)
  assert.ok(queue.remind(next,1))
  globalThis.profileBook.active='other'
  assert.equal(queue.reminder(next),null)
  assert.ok(queue.start(draft()))
  assert.ok(queue.remind(item,3))
  globalThis.nekoSession='another'
  assert.equal(queue.reminder(item),null)
  assert.ok(queue.start(draft({...partner,acknowledged:true}),partner.peer))
  assert.equal(queue.remind(item,1),false)
  assert.ok(queue.start(draft()))
  assert.ok(queue.remind(item,2))
  queue.pulse(item,{...sample,mode:'ended'})
  assert.equal(queue.reminder(item),null)
})
