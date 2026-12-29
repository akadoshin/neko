const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')

function viewer(interval){
  let time=0,current=true,ui,options,renders=0,saves=0,episode={},at=0
  const controls=[],state={checkInInterval:interval}
  const ctx=vm.createContext({NekoCurator:{stateFrom:()=>({})},NekoCrunch:{regions:{CO:{}}},
    performance:{now:()=>time},NekoCheckInUI:actions=>{
      ui=actions
      return {render(){renders++},settings(o){options=o},destroy(){}}
    }})
  for(const src of ['shared-progress','library','checkIn']){
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../Resources/'+src+'.js'),'utf8'),ctx)
  }
  const check=ctx.NekoCheckIn.connect({state,current:()=>current,persist:()=>saves++,
    transport:(paused,tv)=>{controls.push({paused,tv});return true}})
  const pulse=(seconds=1,fields={})=>{
    time+=seconds*1000;at=fields.seconds??at+seconds*(fields.speed||1)
    check.pulse({duration:50000,seconds:at,paused:false,mode:'media',...fields},episode)
  }
  const advance=(seconds,fields)=>{while(seconds>0){pulse(Math.min(seconds,3),fields);seconds-=3}}
  const start=(session='one',sofa=false)=>{check.session(session,sofa);pulse(0)}
  return {ctx,check,start,pulse,advance,state,controls,
    setup(){check.settings();return options},
    next(){episode={};at=0;pulse(0)},
    setCurrent:value=>current=value,
    get renders(){return renders},get saves(){return saves},get ui(){return ui},get at(){return at}}
}

test('The device preference is validated, saved per profile and survives shelf serialization',()=>{
  const v=viewer()
  assert.equal(v.setup().interval,45)
  const restore=checkInInterval=>v.ctx.NekoLibrary.restoreState({checkInInterval}).checkInInterval
  for(const x of [0,15,30,45,60,90])assert.equal(restore(x),x)
  for(const x of [false,null,1,NaN,Infinity,-1,'60',{},undefined])assert.equal(restore(x),45)
  v.ui.configure('15',false)
  assert.equal(v.saves,0)
  v.ui.configure(15,false)
  assert.equal(v.saves,1)
  const shelf=v.ctx.NekoLibrary.open()
  Object.assign(shelf.state,v.state)
  assert.equal(v.ctx.NekoLibrary.restoreState(JSON.parse(shelf.encode())).checkInInterval,15)
  assert.equal(viewer().setup().interval,45)
  v.setCurrent(false)
  v.ui.configure(0,false)
  assert.equal(v.saves,1)
})
test('Solo playback, companion remotes and disabled viewers never raise checks',()=>{
  const solo=viewer(15),disabled=viewer(0)
  disabled.start()
  for(const v of [solo,disabled]){
    v.advance(3600)
    assert.equal(v.renders,0)
    assert.deepEqual(v.controls,[])
  }
})
test('The viewing clock ignores gaps, seeks, stalls, speed changes and episode boundaries',()=>{
  const v=viewer(15)
  v.start();v.pulse(0,{speed:2});v.advance(300,{speed:2})
  assert.equal(v.at,600)
  assert.equal(v.setup().remaining,600)
  v.pulse(1,{seeking:true,seconds:3000})
  v.advance(30,{paused:true});v.advance(12,{waiting:true})
  v.pulse(0);v.pulse(50);v.pulse(1,{seconds:8000})
  v.advance(60,{privateVideo:true})
  v.next()
  assert.equal(v.setup().remaining,600)
  v.advance(599,{speed:.5})
  assert.equal(v.check.status(),null)
  v.pulse(1,{speed:.5})
  assert.equal(v.check.status().seconds,60)
  assert.equal(v.renders,1)
  v.pulse(1,{waiting:true})
  assert.equal(v.check.status(),null)
  v.pulse(0);v.pulse()
  assert.equal(v.check.status().seconds,59)
})
test('The receiver clock tolerates duplicate seconds and defers a new prompt during the credits',()=>{
  const v=viewer(15)
  v.start('room',true)
  v.pulse(0,{tv:true})
  for(let n=1;n<=1800;n++)v.pulse(.5,{tv:true,seconds:Math.floor(n*.5),duration:920})
  assert.equal(v.setup().remaining,0)
  assert.equal(v.check.status(),null)
  v.next();v.pulse()
  assert.equal(v.check.status().shared,true)
  v.advance(60)
  assert.deepEqual(v.controls,[{paused:true,tv:false}])
})
test('Snooze, confirm and session mute are local and stale actions are ignored',()=>{
  const v=viewer(15)
  v.start();v.advance(900)
  const first=v.check.status().id
  assert.ok(v.check.respond(first,'later'))
  assert.equal(v.setup().remaining,600)
  v.pulse(0);v.advance(600)
  const second=v.check.status().id
  assert.equal(v.check.respond(first,'off'),false)
  assert.equal(v.check.respond(second,'resume'),false)
  assert.ok(v.check.respond(second,'here'))
  v.pulse(0);v.advance(900)
  assert.ok(v.check.respond(v.check.status().id,'off'))
  v.next();v.advance(3000)
  assert.equal(v.setup().muted,true)
  assert.equal(v.saves,0)
  v.start('second')
  assert.equal(v.setup().muted,false)
  v.advance(900)
  v.ui.configure(0,false)
  assert.equal(v.check.status(),null)
  assert.equal(v.saves,1)
  const previous=v.renders
  v.start('third');v.advance(1000)
  assert.equal(v.renders,previous)
  assert.deepEqual(v.controls,[])
})
for(const answer of ['resume','dismiss'])test('Timeout sends one pause and waits for acknowledgement before '+answer,()=>{
  const v=viewer(15)
  v.start();v.advance(959)
  const id=v.check.status().id
  assert.equal(v.check.status().seconds,1)
  v.pulse();v.pulse()
  assert.equal(v.check.status(),null)
  assert.deepEqual(v.controls,[{paused:true,tv:false}])
  v.pulse(1,{paused:true})
  const paused=v.check.status()
  assert.equal(paused.phase,'paused')
  assert.equal(v.check.respond(id,'resume'),false)
  assert.ok(v.check.respond(paused.id,answer))
  assert.equal(v.check.respond(paused.id,'resume'),false)
  assert.deepEqual(v.controls.map(r=>r.paused),answer==='resume'?[true,false]:[true])
})
test('An unrelated pause, leaving, or changing profiles never resumes a peer or answers for them',()=>{
  const v=viewer(15)
  v.start();v.advance(910)
  const id=v.check.status().id
  v.pulse(1,{paused:true})
  assert.equal(v.check.status(),null)
  assert.equal(v.check.respond(id,'resume'),false)
  v.next();v.advance(900)
  const second=v.check.status().id
  v.check.session(null)
  assert.equal(v.check.respond(second,'pause'),false)
  v.start('two');v.advance(900)
  v.setCurrent(false)
  assert.equal(v.check.respond(v.check.status().id,'pause'),false)
  v.advance(61)
  assert.deepEqual(v.controls,[])
})
