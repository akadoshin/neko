'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const script=readFileSync(require.resolve('../Resources/usage.js'),'utf8')
function setup(choice='on',foreground=true,live=false){
  let now=0,timer=0
  const listeners=new Map(),timers=new Map(),calls=[]
  const bindings={
    addEventListener:(type,fn)=>listeners.set(type,fn),
    removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type)}
  }
  const target={
    ...bindings,document:{...bindings,hidden:false,querySelectorAll:()=>[]},
    setInterval(fn,ms){timers.set(++timer,{fn,ms});return timer},
    clearInterval:id=>timers.delete(id),
    performance:{now:()=>now},
    profileBook:{active:'a-profile'},nekoSession:'webview',nekoAnalyticsChoice:choice,nekoUsageForeground:foreground,nekoUsageLive:live,
    webkit:{messageHandlers:{nekoUsage:{postMessage:async packet=>{
      assert.equal(packet.session,'webview')
      assert.equal(packet.profileID,'a-profile')
      calls.push(JSON.parse(JSON.stringify(packet.value)))
      return choice
    }}}}
  }
  target.window=target
  vm.runInNewContext(script,target)
  const {NekoUsage:usage}=target
  usage.init(()=>{})
  const emit=(type,detail)=>listeners.get(type)?.({isTrusted:true,detail})
  const advance=(ms=1000)=>{now+=ms}
  const frame=(seconds,options={},paired=false)=>usage.pulse({mode:'media',seconds,readyState:3,...options},paired)
  function totals(){
    emit('pagehide')
    const result={}
    for(const delta of calls)if(typeof delta==='object')for(const [key,value] of Object.entries(delta)){
      assert(Number.isSafeInteger(value)&&value>0)
      result[key]=(result[key]||0)+value
    }
    return result
  }
  const states=()=>calls.filter(v=>typeof v==='string')
  const tick=()=>{advance(20000);[...timers.values()].find(v=>v.ms===20000)?.fn()}
  return {usage,target,calls,listeners,timers,advance,emit,frame,totals,states,tick}
}

test('Live counts require both permissions and never reuse a daily-only opt-in',()=>{
  for(const [choice,allowed] of [['on',false],['ask',true],['off',true],['deleting',true],['on',1]]){
    const t=setup(choice,true,allowed)
    t.usage.start();t.frame(0);t.advance();t.frame(1);t.tick();t.tick()
    assert.deepEqual(t.states(),[])
  }
  const t=setup()
  t.usage.hit('searches')
  t.target.nekoUsageLive=true
  t.emit('neko-usage-choice','on')
  t.usage.start();t.frame(0);t.advance();t.frame(1)
  t.target.nekoUsageLive=false
  t.emit('neko-usage-choice','on')
  t.frame(2,{paused:true});t.tick();t.tick()
  assert.deepEqual(t.states(),['active','playing'])
  assert.equal(t.totals().searches,1)
})
test('A heartbeat follows only active windows and trusted gestures, including after sleep',()=>{
  const t=setup('on',true,true)
  t.tick()
  assert.deepEqual(t.states(),['active'])
  t.tick();t.tick();t.tick()
  assert.deepEqual(t.states(),['active','active','away'])
  t.listeners.get('pointerdown')({isTrusted:false})
  assert.equal(t.states().length,3)
  t.emit('keydown')
  t.advance(120000);t.tick()
  assert.deepEqual(t.states().slice(-2),['active','away'])
  t.emit('neko-usage-foreground',true)
  t.emit('pagehide')
  assert.deepEqual(t.states().slice(-2),['active','away'])
})
test('Only advancing playback counts as a stream, never a recovery, seek or paused frame',()=>{
  const t=setup('on',true,true)
  t.usage.start()
  t.frame(0);t.advance();t.frame(99,{title:'private',slug:'private',source:'local'})
  t.advance();t.frame(100,{seeking:true});t.advance();t.frame(101,{waiting:true})
  assert.deepEqual(t.states(),['active'])
  t.frame(102);t.advance();t.frame(103)
  for(let i=1;i<=40;i++){t.advance();t.frame(103+i)}
  assert.deepEqual(t.states(),['active','playing','playing'])
  t.frame(143,{waiting:true})
  t.frame(143);t.advance();t.frame(144)
  t.usage.close(true)
  assert.deepEqual(t.states().slice(-3),['active','playing','active'])
  t.usage.start(true);t.frame(144);t.advance();t.frame(145)
  t.tick()
  assert.deepEqual(t.states().slice(-2),['playing','active'])
  assert(!JSON.stringify(t.calls).includes('private'))
})
test('Mini player heartbeats require new movement and leave daily foreground time alone',()=>{
  const t=setup('on',true,true)
  t.usage.start()
  t.emit('neko-usage-foreground',false)
  t.frame(0)
  for(let i=1;i<=41;i++){t.advance();t.frame(i)}
  t.frame(41,{paused:true})
  assert.deepEqual(t.states(),['active','away','playing','playing','away'])
  assert.deepEqual(t.totals(),{})
  t.emit('neko-usage-choice','off')
  t.frame(41);t.advance();t.frame(42)
  assert.equal(t.states().length,5)
})
test('No sampling before a decision or after disabling, even on player callbacks',()=>{
  for(const choice of ['ask','off','deleting','bad']){
    const t=setup(choice)
    t.advance(2000);t.usage.start();t.frame(0);t.advance();t.frame(1);t.usage.hit('searches');t.usage.close()
    assert.deepEqual(t.totals(),{})
    assert.deepEqual(t.calls,[])
    assert(!t.listeners.has('keydown'))
    assert(![...t.timers.values()].some(v=>v.ms===20000))
  }
})
test('Losing permission discards unreported events and stops the observation clock',()=>{
  const t=setup()
  t.usage.hit('mika')
  t.emit('neko-usage-choice','deleting')
  t.advance(10000);t.usage.hit('saves');t.emit('neko-usage-choice','off')
  assert.deepEqual(t.totals(),{})
  assert.equal(t.timers.size,0)
  t.emit('neko-usage-choice','on')
  t.usage.hit('downloads')
  assert.deepEqual(t.totals(),{downloads:1})
})
test('Only allowlisted deltas cross the bridge, without text, identity, or title details',()=>{
  const t=setup()
  for(const action of ['searches','mika','saves','downloads','ninja','__proto__','launches','plays','sessions','activeSeconds'])t.usage.hit(action)
  t.usage.start()
  t.frame(12,{title:'private title',slug:'private-slug',source:'local'})
  t.advance()
  t.frame(13,{title:'private title',number:'4'})
  const summary=t.totals()
  assert.deepEqual(summary,{activeSeconds:1,playSeconds:1,plays:1,startupSamples:1,searches:1,mika:1,saves:1,downloads:1})
  assert.equal(t.calls.length,1)
  t.totals();assert.equal(t.calls.length,1)
})
test('Foreground time stops after one idle minute, ignores sleep and resumes on a trusted gesture',()=>{
  const t=setup()
  const tick=[...t.timers.values()].find(v=>v.ms===20000).fn
  for(let i=0;i<5;i++){t.advance(20000);tick()}
  assert.equal(t.totals().activeSeconds,60)
  t.advance(120000);tick()
  t.listeners.get('pointerdown')({isTrusted:false})
  t.advance(3000)
  assert.equal(t.totals().activeSeconds,60)
  t.emit('wheel');t.advance(2500)
  t.emit('neko-usage-foreground',false);t.advance(10000);t.emit('wheel');t.advance(5000)
  assert.equal(t.totals().activeSeconds,62)
  t.emit('neko-usage-foreground',true);t.advance(1500)
  assert.equal(t.totals().activeSeconds,64)
})
test('Spans of background video do not count toward listening, startup or watch time',()=>{
  const t=setup('on',false)
  t.usage.start()
  t.frame(0);t.advance();t.frame(1)
  t.emit('neko-usage-foreground',true)
  t.frame(1);t.advance();t.frame(2)
  t.target.document.hidden=true;t.emit('visibilitychange')
  t.advance(15000);t.frame(17)
  t.target.document.hidden=false;t.emit('visibilitychange')
  t.frame(17);t.advance();t.frame(18);t.usage.close()
  assert.deepEqual(t.totals(),{plays:1,activeSeconds:2,playSeconds:2,earlyExits:1})
})
test('A long suspension during loading invalidates startup timing',()=>{
  const t=setup()
  t.usage.start()
  t.advance(32000)
  t.frame(0);t.advance();t.frame(1)
  assert.deepEqual(t.totals(),{plays:1,playSeconds:1,activeSeconds:1})
})
test('Seeks, pauses, preroll and source recovery do not double count a play',()=>{
  const t=setup()
  t.usage.start()
  t.frame(0,{waiting:true});t.advance(950);t.frame(0)
  t.advance();t.frame(2,{speed:2})
  t.advance();t.frame(125,{seeking:true});t.advance();t.frame(125);t.advance();t.frame(126)
  t.frame(126,{paused:true});t.advance(10000);t.frame(126,{paused:true})
  t.usage.close(true);t.usage.start(true);t.frame(126);t.advance();t.frame(127)
  t.frame(127,{mode:'ended',paused:true});t.frame(127,{mode:'ended',paused:true});t.usage.close()
  assert.deepEqual(t.totals(),{activeSeconds:15,plays:1,completions:1,playSeconds:3,startupSamples:1,startupMs:950})
})
test('Stalls count once after one second and never include seeking or paused time',()=>{
  const t=setup()
  t.usage.start(false,true)
  t.frame(0);t.advance();t.frame(1,{},true)
  const waiting={waiting:true}
  t.frame(1,waiting);t.advance(810);t.frame(1)
  t.frame(1,waiting);t.advance(1300);t.frame(1,waiting);t.advance(900);t.frame(1)
  t.advance();t.frame(2,{},true);t.frame(2,{seeking:true,waiting:true});t.advance(2000)
  t.frame(150,{paused:true,waiting:true});t.advance();t.frame(150)
  t.frame(150,{mode:'error'});t.frame(150,{mode:'error'});t.usage.close()
  assert.deepEqual(t.totals(),{activeSeconds:8,plays:1,together:1,playSeconds:2,stalls:1,stallSeconds:2,errors:1})
})
test('Abandonment distinguishes early exits from completions, errors and long plays',()=>{
  const t=setup()
  t.usage.start();t.frame(0);t.usage.close()
  t.usage.start();t.frame(0);t.advance();t.frame(1);t.usage.close()
  t.usage.start();t.frame(0)
  for(let s=1;s<=75;s++){t.advance();t.frame(s)}
  t.usage.close()
  t.usage.start();t.frame(0,{mode:'error'});t.usage.close()
  assert.deepEqual(t.totals(),{activeSeconds:76,plays:2,startupSamples:2,playSeconds:76,earlyExits:1,errors:1})
})
