'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/shared-progress.js')
const {connect,tracker,union}=globalThis.NekoSharedProgress
const item={source:'jk',slug:'moon',number:'3',title:'Moon'}
const old={...item,duration:100,seconds:35,seenAt:1}
const receipt=(recordId,intervals)=>({recordId,item,intervals,duration:100,startedAt:Date.now()})
function viewer(history=[]){
  const state={remember:true,history}
  const save=connect({state,shelf:{reset:rows=>{state.history=rows}},
    allowed:x=>x?.source==='jk'&&!x.private,completed:x=>x?.completed===true,
    historyRecord:x=>({...x}),persist(){}})
  return {save,state,latest:()=>state.history[0]}
}
test('Joining late, repeated scenes and a jump to the credits do not fake completion',()=>{
  const v=viewer()
  assert.ok(v.save(receipt('session',[[40,60],[45,55],[90,100]])))
  assert.equal(v.state.history.length,0)
  assert.deepEqual(v.state.sharedProgress[0].intervals,[[40,60],[90,100]])
  v.save(receipt('session',[[0,40],[40,45]]))
  assert.equal(v.latest().seconds,60)
  v.save(receipt('second',[[60,90]]))
  assert.equal(v.latest().completed,true)
  assert.equal(v.latest().seconds,100)
  assert.equal(v.save({recordId:'second',undo:true}),true)
  assert.equal(v.latest().seconds,60)
  assert.equal(v.save({recordId:'session',undo:true}),true)
  assert.deepEqual(v.state.history,[])
})
test('Independent profiles on one screen, idempotent replay, private history, opt out and undo',()=>{
  const a=viewer(),b=viewer([old])
  const r=receipt('pair',[[1,25]])
  a.save(r);b.save(r);b.save(r)
  assert.equal(a.latest().seconds,25)
  assert.deepEqual(b.latest(),old)
  b.state.remember=false
  assert.equal(b.save(receipt('pair',[[1,65]])),false)
  assert.deepEqual(b.latest(),old)
  a.save(receipt('pair',[[1,65]]))
  assert.equal(a.latest().seconds,65)
  assert.equal(a.save({recordId:'pair',undo:true}),true)
  assert.equal(a.latest(),undefined)
  assert.deepEqual(b.latest(),old)
})
test('A later solo play or a different cut cannot be erased by a shared receipt',()=>{
  const v=viewer([old])
  assert.equal(v.save({...receipt('session',[[0,45]]),duration:180}),false)
  assert.equal(v.save({...receipt('session',[[0,45]]),item:{...item,private:true}}),false)
  v.save(receipt('session',[[30,53]]))
  assert.equal(v.latest().seconds,53)
  const solo={...old,seconds:69,seenAt:Date.now()+10000}
  v.state.history=[solo]
  assert.equal(v.save({recordId:'session',undo:true}),false)
  assert.equal(v.save(receipt('session',[[30,72]])),false)
  assert.deepEqual(v.latest(),solo)
})
test('A later episode keeps its place at the top and a completed episode stays complete',()=>{
  const later={...old,number:'4',seenAt:900}
  const v=viewer([later,old])
  v.save(receipt('session',[[10,55]]))
  assert.deepEqual(v.latest(),later)
  const done={...old,completed:true,seconds:100}
  const b=viewer([done])
  b.save(receipt('session',[[10,55]]))
  assert.deepEqual(b.latest(),done)
})
test('Only observed playback counts, including speed changes, gaps, buffering and seeks',()=>{
  const rows=[],t=tracker(item,r=>rows.push(r))
  let wall=0
  const pulse=(seconds,extra={})=>t.pulse({...item,mode:'media',duration:100,seconds,speed:1,...extra},wall+=1000)
  pulse(5);pulse(6);pulse(7,{waiting:true});pulse(8);pulse(37);pulse(38,{speed:2});pulse(40,{paused:true})
  pulse(43);pulse(44,{privateVideo:true});pulse(46);pulse(47);t.cut()
  pulse(48);pulse(49,{mode:'ended'})
  assert.deepEqual(rows.at(-1).intervals,[[5,7],[37,40],[46,47],[48,49]])
  assert.ok(rows.every(r=>r.recordId===t.id))
  assert.deepEqual(union([[-2,1],[0,5],[4,9],[9,12],[1,Infinity],[12,114],null],100),[[0,12]])
})

test('Pause, rewind and a jump into the credits preserve each viewer’s own resume position',()=>{
  const first=viewer([{...old,seconds:12}]),second=viewer([{...old,seconds:72}])
  const save=rows=>[first,second].forEach(profile=>assert.ok(profile.save(receipt('together',rows))))
  save([[30,45]])
  save([[36,44]])
  save([[93,100]])
  assert.deepEqual([first.latest().seconds,second.latest().seconds],[45,72])
  save([[45,77]])
  assert.deepEqual([first.latest().seconds,second.latest().seconds],[45,77])
  save([[12,30]])
  assert.deepEqual([first.latest().seconds,second.latest().seconds],[77,77])
  assert.ok(first.save({recordId:'together',undo:true}))
  assert.deepEqual([first.latest().seconds,second.latest().seconds],[12,77])
  assert.equal(first.save(receipt('together',[[0,100]])),false)
  assert.equal(first.latest().seconds,12)
})
test('Canonical account flags retain undo, but a dismissed entry or new cut protects solo history',()=>{
  const r=receipt('session',[[12,51]])
  const v=viewer([{...old,source:undefined}])
  assert.ok(v.save(r))
  assert.equal(v.state.history.length,1)
  v.latest().restart=false
  v.latest().dismissed=false
  assert.ok(v.save({recordId:'session',undo:true}))
  assert.equal(v.latest().seconds,35)
  for(const patch of [{dismissed:true},{duration:177},{restart:true}]){
    const v=viewer([old])
    assert.ok(v.save(r))
    Object.assign(v.latest(),patch)
    assert.equal(v.save({recordId:'session',undo:true}),false)
    assert.equal(v.latest().seconds,51)
  }
})
test('A repeated identifier cannot splice another edition, episode or private title into a receipt',()=>{
  const v=viewer()
  assert.ok(v.save(receipt('one',[[0,24]])))
  const r=receipt('one',[[24,90]])
  for(const patch of [{duration:140},{item:{...item,number:'4'}},{item:{...item,private:true}},{item:null},
    {intervals:[]},{intervals:[[101,102]]},{intervals:[[0,Infinity]]},{duration:NaN}]){
    assert.equal(v.save({...r,...patch}),false)
    assert.equal(v.latest().seconds,24)
  }
})
test('Recovery flushes pending fragments once, and even a small seek cuts the time line',()=>{
  const rows=[],t=tracker(item,r=>rows.push(r))
  const pulse=(now,seconds,change={})=>t.pulse({...item,seconds,duration:100,mode:'media',...change},now)
  pulse(0,0,{duration:1})
  pulse(50,0);pulse(1050,1);pulse(2050,2);pulse(2120,2.05,{seeking:true})
  pulse(2150,2.2);pulse(3150,3.2);pulse(3200,3.2,{mode:'loading'})
  t.cut();t.cut()
  assert.equal(rows.length,3)
  pulse(3300,3.2);pulse(21300,4.2);pulse(22300,5.2,{waiting:true})
  pulse(23300,7.2);pulse(24300,8.2);pulse(24400,10,{duration:600})
  pulse(24500,13);pulse(25500,14,{mode:'ended'})
  t.flush()
  assert.deepEqual(rows.at(-1).intervals,[[0,2],[2.2,3.2],[4.2,5.2],[7.2,8.2],[13,14]])
  assert.deepEqual(rows[0].intervals,[[0,1]])
  assert.ok(rows.every(r=>r.duration===100))
})
test('The wall clock bounds playback at different speeds and a flush does not duplicate a pause',()=>{
  const log=[],t=tracker(item,r=>log.push(r))
  const sample=(wall,seconds,extra={})=>t.pulse({...item,mode:'media',duration:100,seconds,speed:2,...extra},wall)
  for(let i=0;i<=16;i++)sample(i*1000,i*2)
  assert.deepEqual(log.map(r=>r.seconds),[2,32])
  sample(17000,34,{paused:true});sample(18000,34,{paused:true})
  t.flush()
  assert.deepEqual(log.map(r=>r.seconds),[2,32,34])
  sample(19000,44);sample(19010,44.4);sample(20010,46.4,{paused:true})
  assert.deepEqual(log.at(-1).intervals,[[0,34],[44.4,46.4]])
})

// Run the production room coordinator and progress recorder together. Only the
// platform bridge, player clock and confirmation surface are supplied here.
function device(history=[],guestChoice='save'){
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
  const state={remember:true,history}
  let api,wall=0,holding=false,playing={...item,next:'4',poster:'private.jpg',url:'private.mp4'}
  const out=[],listeners={},picks=[],menus=[]
  const runtime={
    document:{addEventListener(name,fn){listeners[name]=fn},body:{classList:{toggle(){}},append(){}},createElement(){
      return {children:[],setAttribute(){},addEventListener(){},append(...rows){this.children.push(...rows)},
        close(value){this.returnValue=value;this.onclose()},remove(){},showModal(){
          const [header,,choices]=this.children
          assert.equal(header.children.find(n=>n?.autofocus)?.id,'nt-question')
          if(guestChoice==='cancel')header.children.find(n=>n?.onclick).onclick()
          else choices.children[guestChoice==='save'?0:1].onclick()
        }}
    }},
    setTimeout,clearTimeout,
    window:{addEventListener(name,fn){listeners[name]=fn},removeEventListener(name,fn){if(listeners[name]===fn)delete listeners[name]},webkit:{messageHandlers:{nekoAccount:{postMessage:async message=>{
      out.push(message.body)
      return {ok:true}
    }}}}},
    performance:{now:()=>wall},crypto:require('node:crypto').webcrypto,profileBook:{active:'owner',profiles:[{id:'guest',name:'Guest'}]},
    NekoSocial:a=>{api=a;return {start(){},open:(_,options)=>menus.push(options)}},
    NekoWatch:()=>({active:()=>false,pulse(){}})
  }
  vm.createContext(runtime)
  for(const name of ['shared-progress','checkIn','checkInUI','together'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../Resources/'+name+'.js'),'utf8'),runtime)
  const room=runtime.NekoTogether({
    state,completed:r=>!!r?.completed,allowed:r=>!!r&&r.source==='jk'&&!r.privateVideo,
    historyRecord:r=>({...r}),shelf:{reset:rows=>{state.history=rows}},persist(){},
    holding:()=>holding,playing:()=>playing,pick:x=>picks.push(x),icon(){},notice(){}
  })
  const pair=(paired=true,ready=true)=>{
    holding=paired&&ready
    room.room({kind:'room',paired,holding})
  }
  const pulse=(seconds,patch={})=>{
    wall+=1000
    room.pulse({...playing,mode:'media',duration:100,seconds,speed:1,...patch})
  }
  runtime.nekoTogether=room
  runtime.nekoIsSticker=x=>x==='heart'
  function tv(){
    const actions=[]
    const receiver=runtime.NekoTVRoom('tv',{
      pulse:s=>room.pulse({...playing,...s}),control:c=>actions.push(c),
      adjacent:x=>x.number===playing.next,change:()=>actions.push({type:'next'}),end:()=>room.stop()
    })
    return {receiver,actions,dispatch:(name,detail)=>listeners[name]?.({detail}),
      tick:(seconds,more={},ms=430)=>{
        wall+=ms
        return receiver.receive('tv','tick',{duration:100,seconds,paused:false,ahead:24,...more})
      }}
  }
  return {room,pair,pulse,out,state,api,tv,runtime,picks,menus,episode:number=>{playing={...playing,number}},
    visibility:hidden=>{runtime.document.hidden=hidden;listeners.visibilitychange()}}
}
test('An end-of-episode picker is scoped to the finished pair and cannot override an opt-out',()=>{
  const {room,picks,menus}=device()
  const end={kind:'room',paired:true,host:true,continuing:true,decisions:true,follow:true,
    ticket:'first',canPick:true,holding:true,active:true}
  const select=after=>room.room({kind:'pick',after})
  room.room(end)
  assert.equal(room.ending('4').guest,true)
  assert.equal(room.ending(null).icon,'duo')
  select()
  select('wrong')
  assert.equal(menus.length,0)
  select('first')
  assert.equal(menus.length,1)
  room.room({...end,follow:false,canPick:false,blockPick:true})
  assert.equal(room.guest(),true)
  assert.equal(room.following(),false)
  menus[0].onPick(item)
  select('first')
  assert.equal(menus.length,1)
  room.room({...end,ticket:'second'})
  menus[0].onPick(item)
  assert.equal(picks.length,0)
  select('second')
  menus[1].onPick({...item,privateVideo:true})
  assert.equal(picks.length,0)
  menus[1].onPick(item)
  assert.deepEqual(picks,[item])
  room.room({...end,decisions:false,canPick:false})
  assert.equal(room.ending('4'),undefined)
  assert.equal(room.ending(null).icon,'search')
})

test('A temporary Duo tracks two independent shelves through a late join, buffering, seek and leave',()=>{
  const host=device(),guest=device([{...old,seconds:50}])
  host.pair(true,false)
  host.pulse(0);host.pulse(1)
  assert.equal(host.state.history.length,0)
  for(const p of [host,guest]){
    p.pair()
    p.pulse(20);p.pulse(21);p.pulse(22,{waiting:true});p.pulse(23)
    p.room.control({type:'seek'})
    p.pulse(28);p.pulse(29)
    p.pair(true,false);p.pulse(30);p.pair();p.pulse(31);p.pulse(32)
    p.pair(false)
    assert.equal(p.room.tracking(),false)
    assert.equal(p.room.tracking(item,32),true)
    assert.equal(p.room.tracking(item,36),false)
    assert.deepEqual(JSON.parse(JSON.stringify(p.state.sharedProgress[0].intervals)),[[20,22],[28,29],[31,32]])
    assert.ok(!p.out.some(r=>r.op==='marker'))
  }
  assert.equal(host.state.history[0].seconds,32)
  assert.equal(guest.state.history[0].seconds,50)
})
test('Directed markers cannot leak private fields, or carry progress across a new episode or history opt-out',async()=>{
  const d=device()
  d.room.room({kind:'peer',id:'friend'})
  d.pair()
  d.pulse(1);d.pulse(2)
  d.state.remember=false
  d.pulse(3);d.pulse(4)
  d.state.remember=true
  d.pulse(6);d.pulse(7)
  d.episode('4')
  d.pulse(10);d.pulse(11)
  d.room.room({kind:'peer',id:''})
  await new Promise(resolve=>setImmediate(resolve))
  const markers=d.out.filter(r=>r.op==='marker')
  assert.deepEqual(markers.map(r=>[r.item.number,r.seconds]),[['3',2],['3',7],['4',11]])
  assert.equal(d.out.at(-1).op,'end')
  assert.equal(d.state.history.length,2)
  assert.ok(!JSON.stringify(d.out).includes('private.'))
})
test('Local guest consent saves the guest even if the host opted out and leaves private URLs behind',async()=>{
  const d=device()
  d.state.remember=false
  await d.api.sofa(item,'guest')
  d.pulse(5);d.pulse(6);d.pulse(7,{paused:true})
  d.room.stop()
  await new Promise(resolve=>setImmediate(resolve))
  const stores=d.out.filter(r=>r.op==='localStore')
  assert.equal(stores.length,2)
  assert.equal(stores.at(-1).receipt.seconds,7)
  assert.equal(stores.at(-1).receipt.item.next,'4')
  assert.equal(stores.at(-1).profile,'guest')
  assert.equal(d.state.history.length,0)
  assert.ok(!JSON.stringify(stores).includes('private.'))
})
for(const decision of ['cancel','visit']){
  test('Local guests leave no saved progress on '+decision,async()=>{
    const d=device([],decision)
    await d.api.sofa(item,'guest')
    d.pulse(5);d.pulse(6);d.pulse(7,{paused:true})
    d.room.stop()
    await new Promise(resolve=>setImmediate(resolve))
    assert(!d.out.some(r=>r.op==='localStore'))
  })
}
test('A rewind after the credits can resume inside observed footage but not at an unobserved cursor',()=>{
  const v=viewer()
  const row=receipt('pair',[[40,52],[95,100]])
  assert.ok(v.save({...row,seconds:100}))
  assert.equal(v.latest(),undefined)
  assert.ok(v.save({...row,seconds:84}))
  assert.equal(v.latest(),undefined)
  assert.ok(v.save({...row,seconds:49}))
  assert.equal(v.latest().seconds,49)
  assert.equal(v.latest().completed,false)
  assert.ok(v.save({...row,seconds:46}))
  assert.equal(v.latest().seconds,49)
})
test('New sessions save a usable resume point without waiting for the periodic flush and cut at backgrounding',()=>{
  const p=device()
  p.pair()
  p.pulse(0);p.pulse(1);p.pulse(2)
  assert.equal(p.state.history[0].seconds,2)
  p.pulse(3);p.pulse(4)
  p.visibility(true)
  assert.equal(p.state.history[0].seconds,4)
  p.visibility(false)
  p.pulse(5);p.pulse(6,{paused:true})
  assert.deepEqual(JSON.parse(JSON.stringify(p.state.sharedProgress[0].intervals)),[[0,4],[5,6]])
})

test('TV on the same sofa credits both profiles only for observed playback across repeated DLNA seconds',async()=>{
  const d=device()
  await d.api.sofa(item,'guest')
  const {tick,receiver}=d.tv()
  assert.equal(tick(0).mode,'sofa')
  for(let ms=430;ms<=12400;ms+=430)tick(Math.floor(ms/1000))
  tick(12,{paused:true})
  tick(12,{paused:true},30000)
  tick(47,{seeking:true});tick(48);tick(49);tick(49,{waiting:true},3400)
  tick(54);tick(55);tick(55,{paused:true})
  receiver.close(false)
  await new Promise(resolve=>setImmediate(resolve))
  const guest=d.out.filter(r=>r.op==='localStore').at(-1)
  assert.equal(guest.profile,'guest')
  const intervals=JSON.parse(JSON.stringify(guest.receipt.intervals))
  assert.deepEqual(intervals,[[0,12],[48,49],[54,55]])
  assert.deepEqual(JSON.parse(JSON.stringify(d.state.sharedProgress.at(-1).intervals)),intervals)
  assert.equal(tick(60),null)
})
test('A TV in a room takes commands and reactions, preserves a forced seek, and filters remote echoes',async()=>{
  const d=device();d.pair()
  const {tick,receiver,actions,dispatch}=d.tv()
  assert.equal(tick(0).mode,'paired')
  dispatch('neko-sync',{seconds:0,speed:1,paused:true,waiting:true})
  assert.equal(tick(0).paused,true)
  assert.ok(tick(0,{paused:true,commanded:true}).waiting)
  assert.equal(actions.length,0)
  dispatch('neko-duo-reaction','heart')
  dispatch('neko-sync',{seconds:40.5,paused:false,speed:1,force:true})
  const jump=tick(0,{paused:true})
  assert.equal(jump.seek,40.5)
  assert.equal(jump.sticker,'heart')
  tick(40,{commanded:true})
  assert.equal(actions.length,0)
  tick(41);tick(41,{paused:true})
  assert.equal(actions.at(-1).type,'pause')
  receiver.receive('tv','input',{type:'seek',seconds:52})
  assert.equal(actions.at(-1).seconds,52)
  assert.equal(receiver.receive('mismatch','input',{type:'play'}),null)
  assert.equal(await receiver.advance({number:'7'}),false)
  const change=receiver.advance({number:'4'})
  assert.equal(receiver.receive('tv','pending'),true)
  receiver.commit()
  assert.ok(await change)
  assert.equal(tick(0).sticker,'')
  d.runtime.profileBook.active='another'
  assert.equal(tick(35),null)
  receiver.close(false)
})
test('An unresponsive television sends a buffering signal without simulating progress',()=>{
  const d=device();d.pair()
  const {tick,receiver}=d.tv()
  tick(0);tick(1)
  for(let i=0;i<9;i++)tick(1)
  tick(5);tick(6)
  receiver.close(false)
  assert.deepEqual(JSON.parse(JSON.stringify(d.state.sharedProgress.at(-1).intervals)),[[0,1],[5,6]])
})

test('A stale play command does not rewind an advancing TV and an abandoned chapter cannot commit',async()=>{
  const d=device();d.pair()
  const {tick,receiver,dispatch}=d.tv()
  tick(46,{paused:true})
  dispatch('neko-sync',{seconds:46,paused:false,speed:1})
  assert.equal(tick(46,{paused:true}).paused,false)
  for(let i=0;i<=9;i++)assert.equal(tick(46+i,{commanded:i===0},1000).seek,undefined)
  const waiting=receiver.advance({number:'4'})
  receiver.cancel()
  assert.equal(await waiting,false)
  assert.equal(receiver.receive('tv','pending'),false)
  receiver.close(false)
})
test('A private video has no room commands or reactions, even with an unrelated active room',()=>{
  const d=device();d.pair()
  const v=d.runtime.NekoTVRoom('local',{available:false,pulse:()=>{},end:()=>{}})
  assert.equal(v.receive('local','input',{type:'room'}),false)
  assert.equal(v.receive('local','tick',{duration:1200,seconds:10,paused:false}).mode,'solo')
  assert.equal(v.receive('local','tick',{duration:1200,seconds:-1,paused:false}),null)
  v.close(false)
})

test('One sofa check-in covers both profiles, including when the TV is the active screen',async()=>{
  const d=device([],'visit')
  d.state.remember=false
  let screen
  d.runtime.NekoCheckInUI=()=>({render:next=>screen=next,destroy(){}})
  await d.api.sofa(item,'guest')
  const {tick,receiver}=d.tv()
  d.runtime.nekoTVSession=receiver
  const sample=(seconds,paused=false)=>tick(seconds,{duration:4200,paused,display:true},3000)
  const answer=(id,value)=>receiver.receive('tv','input',{type:'checkIn',id,value})
  for(let n=0;n<2700;n+=3)sample(n)
  const ask=sample(2700).display.checkIn
  assert.equal(ask.phase,'asking')
  assert.equal(ask.id,screen.id)
  assert.ok(ask.shared)
  assert.equal(answer(ask.id,'resume'),false)
  assert.ok(answer(ask.id,'pause'))
  assert.equal(answer(ask.id,'here'),false)
  assert.equal(sample(2701).paused,true)
  const paused=sample(2701,true).display.checkIn
  assert.equal(paused.phase,'paused')
  assert.ok(answer(paused.id,'resume'))
  assert.equal(sample(2701,true).paused,false)
  assert.equal(sample(2702).paused,undefined)
  assert.equal(screen,null)
  assert.equal(d.state.history.length,0)
  assert.ok(!d.out.some(x=>x?.op==='localStore'))
  receiver.close(false)
})

test('A paired TV requests the room clock once and cannot answer a previous check-in',()=>{
  const d=device()
  d.runtime.NekoCheckInUI=()=>({render(){},destroy(){}})
  d.state.remember=false
  d.pair()
  const {tick,receiver,actions}=d.tv()
  d.runtime.nekoTVSession=receiver
  let prompt
  for(let n=0;n<=2772;n+=3){
    const reply=tick(n,{duration:4200,display:true},3000)
    prompt??=reply.display.checkIn
  }
  assert.equal(prompt.shared,false)
  assert.deepEqual(actions.map(x=>x.type),['pause'])
  d.pair(false)
  assert.equal(receiver.receive('tv','input',{type:'checkIn',id:prompt.id,value:'resume'}),false)
  assert.deepEqual(actions.map(x=>x.type),['pause'])
  receiver.close(false)
})
