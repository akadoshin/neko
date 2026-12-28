const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const script=new vm.Script(fs.readFileSync(require.resolve('../Resources/routing.js'),'utf8'))
const jk={source:'jk',slug:'obra',number:'17'}
const native=key=>({key,native:true,series:jk.slug})
const a=native('jk/1/a'),b=native('jk/1/b')
function setup(){
  let clock=Date.now(),saved
  const connection={addEventListener(name,listener){this[name]=listener}},document={hidden:false}
  const context=vm.createContext({URL,document,navigator:{onLine:true,connection},nekoHosts:['host.invalid','b.invalid'],
    Date:class extends Date{static now(){return clock}}})
  script.runInContext(context)
  const router=context.NekoRouting,book=router.book({},value=>{saved=value})
  const record=(name,extras={})=>book.record(name,{at:clock,play:60,wait:0,load:1.5,height:1080,fail:false,...extras},jk.slug)
  return {record,router,book,connection,document,advance:ms=>clock+=ms,snapshot:()=>saved}
}
const link=name=>({url:'https://host.invalid/embed/'+name})
const remote=(source,...links)=>({...jk,source,embeds:{SUB:links}})
test('Reject wrong videos for thirty minutes without blocking the next episode',()=>{
  const {book,advance,record}=setup()
  record(a.key);record(b.key,{height:720})
  book.reject(a.key,jk)
  for(const priority of ['smooth','auto','quality']){
    book.priority=priority
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.automatic([a],jk).length,0)
    assert.equal(book.replacement([a,b],new Set([b.key]),false,jk),undefined)
    assert.equal(book.replacement([a,b],new Set(),true,jk),b)
    assert.equal(book.automatic([a,b],{...jk,number:18})[0],a)
    assert.equal(book.rejected(a.key,{...jk,slug:'otra'}),false)
    assert.equal(book.rejected('jk/2/a',jk),false)
  }
  advance(1799999)
  assert.equal(book.rejected(a.key,jk),true)
  advance(1)
  assert.equal(book.rejected(a.key,jk),false)
  assert.equal(book.automatic([a,b],jk)[0],a)
})
test('Embed blocks follow resources across catalogs and distinguish same-host links',()=>{
  const {book,router}=setup()
  const source=remote('av',link('bad?t=original'),link('good'))
  const [bad,good]=Array.from(router.entries(source.source,'SUB',source.embeds.SUB),row=>native(row.key))
  book.reject(bad.key,source)
  assert.equal(book.automatic([bad,good],source)[0],good)
  assert.equal(book.editions([source])[0],source)
  const alias=remote('tio',link('bad?t=refresco#marca'))
  assert.equal(book.editions([alias]).length,0)
  assert.equal(book.editions([alias,jk])[0],jk)
  const reordered=remote('av',link('good'),link('bad'))
  assert.equal(book.automatic([bad,good],reordered)[0],bad)
  book.clear()
  assert.equal(book.editions([alias])[0],alias)
})
test('Retain rejected episodes only as a last resort for unmeasured JK alternatives',()=>{
  const {book,record}=setup()
  const fallback=remote('av',link('success'))
  book.reject(a.key,jk)
  assert.equal(book.editions([jk,fallback])[0],fallback)
  record(a.key)
  assert.equal(book.editions([jk,fallback])[0],fallback)
  assert.equal(book.editions([jk])[0],jk)
  record(b.key)
  assert.equal(book.editions([jk,fallback])[0],jk)
})
test('Seek timing spans request to recovery and excludes bursts and duplicate events',()=>{
  const {router}=setup()
  let t=0
  const m=router.attempt(()=>t)
  m.seek();t=1000;m.play()
  t=2000;m.seek(true);t=2500;m.seek();t=2800;m.seek(true)
  t=3500;m.seek();t=4800;m.seeked();t=4850;m.play()
  t=5400;m.seek(true);t=5500;m.waiting();t=6400;m.play()
  const s=m.sample(null)
  assert.equal(s.seeks,2)
  assert.equal(s.seekTime,3)
  assert.equal(s.cuts,0)
  assert.equal(s.wait,0)
  assert.equal(s.load,1)
})
test('Pauses and initial resume seeks do not penalize servers',()=>{
  const {router}=setup()
  let t=0
  const m=router.attempt(()=>t)
  m.seek();t=3000;m.seeked();m.play()
  t=4500;m.pause();t=5100;m.seek(true);t=10000;m.play()
  t=11000;m.seek(true);t=12000;m.pause();t=19000;m.play()
  const s=m.sample(null)
  assert.equal(s.seeks,undefined)
  assert.equal(s.seekTime,undefined)
  assert.equal(s.wait,0)
})
test('Fast seeks beat eight-second routes and prevent switching back',()=>{
  const {book,record,router,snapshot}=setup()
  record(a.key,{seeks:2,seekTime:16})
  record(b.key,{height:720,seeks:3,seekTime:.27})
  assert.equal(book.read(a.key).seek,8)
  for(const setting of ['smooth','auto','quality']){
    book.priority=setting
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.replacement([a,b],new Set([b.key]),true,jk),undefined)
    assert.equal(book.replacement([a,b],new Set([b.key]),false,jk),a)
  }
  assert.equal(router.book(snapshot()).read(a.key).seek,8)
})
test('Immediate seeks avoid penalties and preserve quality preference',()=>{
  const {book,record}=setup()
  record(a.key,{seeks:4,seekTime:1.1,load:8})
  record(b.key,{height:720})
  assert.equal(book.automatic([b,a],jk)[0],a)
  book.priority='smooth'
  assert.equal(book.automatic([b,a],jk)[0],b)
  book.priority='quality'
  assert.equal(book.automatic([b,a],jk)[0],a)
})
test('Compare opening and seeking costs before selecting recovery routes',()=>{
  const {book,record}=setup()
  record(a.key,{load:4,seeks:2,seekTime:5})
  record(b.key,{height:720,load:2,seeks:2,seekTime:1})
  const select=options=>book.replacement([a,b],new Set(),true,jk,options)
  assert.equal(select({budget:2}),undefined)
  assert.equal(select({budget:2.6}),b)
  assert.equal(select({budget:6,minHeight:1080}),undefined)
  assert.equal(select({budget:7,minHeight:1080}),a)
  for(const budget of [6,7,8,9,10]){
    for(const load of [1,2,4,6,8,11]){
      for(const seek of [.5,1.5,2.5]){
        for(const other of [null,1,3,5]){
          book.clear()
          record(a.key,{load,seeks:1,seekTime:seek})
          if(other)record(b.key,{height:720,load:other,seeks:1,seekTime:.5})
          const allowed=[]
          if(load+seek<=budget)allowed.push(a)
          if(other&&other+.5<=budget)allowed.push(b)
          const choice=select({budget})
          assert.ok(allowed.length?allowed.includes(choice):!choice,JSON.stringify({budget,load,seek,other}))
        }
      }
    }
  }
})
test('Isolated or expired pauses and seeks do not constitute repeated stalls',()=>{
  const {router}=setup()
  let clock=0
  const m=router.attempt(()=>clock)
  m.play()
  const cuts=n=>{
    for(let i=0;i<n;i++){
      clock+=1500;m.waiting();clock+=600;m.play()
    }
  }
  cuts(4)
  assert.equal(m.interruptionBudget,0)
  assert.equal(m.repeated,false)
  m.waiting();clock+=340
  assert.equal(m.interruptionBudget,0)
  clock+=60
  assert.equal(m.interruptionBudget,2.8)
  m.play();clock+=61000;m.waiting();clock+=600
  assert.equal(m.interruptionBudget,0)
  m.play();cuts(4);m.seek(true);clock+=2000;m.play();m.waiting();clock+=600
  assert.equal(m.interruptionBudget,0)
})
test('Frequent stalls and slow startup override higher nominal resolution',()=>{
  for(const fault of [{cuts:5,wait:3},{load:21},{fail:true}]){
    const {book,record}=setup()
    record(a.key,fault)
    record(b.key,{height:720})
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.replacement([a,b],new Set([b.key]),true,jk),undefined)
  }
})
test('Within a minute the latest session carries more weight',()=>{
  const {book,record}=setup()
  for(const opts of [{load:1},{load:1},{load:11}])record(a.key,opts)
  for(const opts of [{load:11},{load:1},{load:1}])record(b.key,opts)
  assert.ok(book.read(a.key).load>book.read(b.key).load)
  assert.equal(book.automatic([a,b],jk)[0],b)
})
test('Profiles omit video data and quarantine and reject malformed records',()=>{
  const {book,router,record,snapshot}=setup()
  const video=remote('av',link('clip-privado?token=uno'))
  const key='av/sub/host.invalid'
  book.reject(key,video)
  record(key,{title:'DATO PRIVADO',extra:video,url:video.embeds.SUB[0].url,position:389,seekTime:3,seeks:2})
  for(const invalid of [{seekTime:100},{seeks:1},{seeks:-1,seekTime:3},{seeks:0,seekTime:0},{seeks:1,seekTime:Infinity}]){
    record(key,invalid)
  }
  record('https://host.invalid/embed/privado')
  assert.equal(snapshot().samples[key].length,1)
  assert.doesNotMatch(JSON.stringify(snapshot()),/privado|obra|position|token|extra/i)
  assert.equal(router.book(snapshot()).rejected(key,video),false)
})
test('Discontinuous, nonfinite and discarded viewer ranges never count as buffer',()=>{
  const {router}=setup()
  const fake=(start,end)=>({currentTime:12,buffered:{length:1,start:()=>start,end:()=>end}})
  assert.equal(router.ahead(fake(13,20)),0)
  assert.equal(router.ahead(fake(0,Infinity)),0)
  assert.equal(router.ahead(fake(NaN,20)),0)
  assert.equal(router.ahead({currentTime:12,get buffered(){throw Error('Viewer removed')}}),0)
  assert.equal(router.ahead(fake(11,14)),2)
})
test('2G avoids parallel episode downloads and playback works without preload',()=>{
  const {router,connection,document}=setup()
  assert.equal(router.canPrefetch(),true)
  for(const network of ['2g','slow-2g']){
    connection.effectiveType=network
    assert.equal(router.canPrefetch(),false)
  }
  connection.effectiveType='4g'
  assert.equal(router.canPrefetch(),true)
  connection.saveData=true
  assert.equal(router.canPrefetch(),false)
  connection.saveData=false;document.hidden=true
  assert.equal(router.canPrefetch(),false)
})

// Arrival speed here is measured in playable seconds per second, not bits.
function playback(buffer=6,speed=1){
  const env=setup(),{book,router,advance}=env
  let now=0,tail=buffer*speed
  const meter=router.attempt(()=>now,book)
  const video={videoHeight:1080,paused:false,currentTime:0,duration:1440,
    buffered:{length:1,start:()=>0,end:()=>tail}}
  function tick(delta,delivery=1,playing=true){
    now+=delta*1000
    advance(delta*1000)
    if(playing)video.currentTime+=speed*delta
    tail+=delivery*speed*delta
    return meter.observe(video,speed,a.key)
  }
  function run(seconds,delivery){
    for(let n=0;n<seconds*2;n++)tick(.5,delivery)
    return meter.delivery
  }
  meter.play()
  tick(0)
  return {...env,meter,video,tick,run}
}
test('Supply uses effective playback speed and only contiguous transferred seconds',()=>{
  for(const speed of [.5,1,1.5,2]){
    const {run}=playback(6,speed)
    const estimate=run(8,2.25)
    assert.equal(estimate.level,'fast')
    assert.equal(estimate.rate,2.25)
    assert.equal(estimate.seconds,8)
  }
  const {run,video,meter}=playback(9)
  video.buffered={length:2,start:i=>[0,60][i],end:i=>[9,800][i]}
  run(7,2.5)
  assert.equal(meter.delivery.level,'slow')
  assert.equal(meter.delivery.rate,0)
})
test('A burst, full ending or high-water pause cannot manufacture excess or poor throughput',()=>{
  const {tick,run}=playback(17)
  tick(.5,24)
  assert.equal(run(7,0).level,'unknown')
  assert.equal(run(4,0).level,'unknown')
  const full=playback(60)
  full.video.duration=60
  assert.equal(full.run(30,0).level,'unknown')
})
test('Continuous low delivery near starvation is detected before a cut',()=>{
  const {run,meter}=playback(3)
  const reading=run(4,.5)
  assert.equal(reading.level,'slow')
  assert.equal(reading.rate,.5)
  assert.equal(meter.cuts,0)
})
test('Pause, wait and seek keep the last reading briefly but restart the window',()=>{
  for(const action of ['pause','waiting','seek']){
    const {run,tick,meter}=playback()
    assert.equal(run(8,2).level,'fast')
    meter[action]()
    tick(11,0,false)
    assert.equal(meter.delivery.level,'fast')
    meter.play()
    assert.equal(run(4,0).level,'unknown')
    assert.equal(meter.delivery.rate,null)
    assert.equal(run(10,1.1).level,'steady')
  }
})
test('Transport jumps and playback rate changes never count as throughput',()=>{
  const {meter,video,tick,run}=playback()
  run(3,2)
  tick(5,12)
  assert.equal(run(3,1).level,'unknown')
  assert.equal(run(4,2.5).level,'fast')
  assert.equal(meter.observe(video,2,a.key).level,'unknown')
  assert.equal(meter.observe(video,NaN,a.key).level,'unknown')
})
test('Re-rank only the affected host, recover quickly, invalidate on a new network and keep readings out of sync',()=>{
  const {record,snapshot,connection,book,run,meter}=playback(7)
  record(a.key)
  record(b.key,{height:720})
  const saved=JSON.stringify(snapshot())
  assert.equal(book.automatic([b,a],jk)[0],a)
  assert.equal(run(8,.5).level,'slow')
  assert.equal(book.automatic([a,b],jk)[0],b)
  assert.equal(book.replacement([a,b],new Set([b.key]),true,jk),undefined)
  assert.equal(book.replacement([a,b],new Set([b.key]),false,jk),a)
  assert.equal(run(10,2).level,'fast')
  assert.equal(book.automatic([b,a],jk)[0],a)
  assert.equal(run(11,.5).level,'slow')
  assert.equal(book.automatic([a,b],jk)[0],b)
  assert.equal(JSON.stringify(snapshot()),saved)
  connection.change()
  assert.equal(meter.delivery.level,'unknown')
  assert.equal(book.automatic([b,a],jk)[0],a)
})
test('Manual quality preference and cooldowns survive live re-ranking',()=>{
  const {record,book,run,advance}=playback()
  record(a.key)
  record(b.key,{height:720})
  run(8,.5)
  book.priority='quality'
  assert.equal(book.automatic([b,a],jk)[0],a)
  book.priority='auto'
  assert.equal(book.automatic([b,a],jk)[0],b)
  advance(90000)
  assert.equal(book.automatic([b,a],jk)[0],a)
  record(a.key,{fail:true})
  run(11,2)
  assert.equal(book.automatic([a,b],jk)[0],b)
})
test('Next episode preparation starts earlier on sustained fast links and yields to a falling buffer',()=>{
  const {router}=setup(),guard=router.prefetchGuard()
  const step=(left,ahead,level,cuts=0)=>guard.update({left,ahead,ready:true,speed:1,delivery:{level},cuts})
  assert.equal(step(63,46,'fast').action,'idle')
  assert.equal(step(60,40,'steady').action,'idle')
  assert.equal(step(60,40,'fast',1).action,'idle')
  assert.equal(step(60,22,'fast').action,'links')
  assert.equal(step(58,31,'fast').action,'video')
  assert.equal(step(56,30,'steady').action,'video')
  assert.equal(step(54,27,'slow').release,true)
  assert.equal(step(39,9,'slow').action,'idle')
  assert.equal(step(34,14,'slow').action,'links')
  assert.equal(step(19,19,'slow').action,'video')
})
test('A released preload waits for sustained recovery or complete end coverage',()=>{
  const {router}=setup(),guard=router.prefetchGuard()
  const step=(left,ahead,level)=>guard.update({left,ahead,ready:true,speed:1,delivery:{level}})
  assert.equal(step(60,33,'fast').action,'video')
  assert.equal(step(57,20,'slow').release,true)
  assert.equal(step(56,20,'slow').action,'idle')
  assert.equal(step(55,29,'fast').action,'links')
  assert.equal(step(51,32,'fast').action,'links')
  assert.equal(step(49,34,'fast').action,'video')
})
test('Only recognized live delivery readings can influence route selection',()=>{
  const {book}=setup()
  for(const [level,height] of [['fast',Infinity],['fast',-1],['fast',0],['bad',1080]]){
    book.noteDelivery(a.key,{level},height)
    assert.equal(book.automatic([b,a],jk)[0],b)
  }
})
