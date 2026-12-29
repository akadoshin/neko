const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const script=new vm.Script(fs.readFileSync(require.resolve('../Resources/remote.js'),'utf8'))
const owner='https://jkanime.net'

function fixture({hostname='fixture.invalid',name='',initial=true}={}){
  const events={},timers=new Set(),messages=[]
  let now=400,receive,observer,kicks=0
  const parent={postMessage(data,origin){
    assert.equal(origin,owner)
    messages.push(data)
  }}
  class Video {
    constructor(){
      Object.assign(this,{paused:true,muted:false,volume:.8,autoplay:true,plays:0,pauses:0,
        currentTime:105,duration:1410,currentSrc:'media',readyState:4,isConnected:true,
        videoHeight:720,videoWidth:1280,buffered:{length:1,start:()=>0,end:()=>118}})
    }
    emit(name){events[name]({target:this})}
    play(){this.plays++;this.paused=false;this.emit('play');return Promise.resolve()}
    pause(){this.pauses++;this.paused=true;this.emit('pause')}
    setAttribute(){}
    removeAttribute(){}
  }
  const video=new Video(),videos=initial?[video]:[]
  const kickoff={click(){kicks++}}
  class MutationObserver {
    constructor(fn){this.fn=fn}
    observe(){observer=this}
    disconnect(){observer=null}
  }
  const insert=target=>{
    videos.push(target)
    observer?.fn([{type:'childList',addedNodes:[target]}])
  }
  const document={
    addEventListener(name,fn){events[name]=fn},
    querySelector:q=>q==='video'?videos[0]:kickoff,
    querySelectorAll:q=>q==='video'?videos:[],
    createElement:()=>({remove(){}}),
    head:{append(){}}
  }
  script.runInNewContext({
    window:{name},parent,top:parent,document,HTMLVideoElement:Video,MutationObserver,
    NekoFrameGate:{allow:()=>true,allowed:()=>true,revoke(){}},
    nekoHosts:[hostname],location:{hostname,protocol:'https:'},
    setInterval:fn=>{timers.add(fn);return fn},clearInterval:fn=>timers.delete(fn),
    performance:{now:()=>now},addEventListener(name,fn){if(name==='message')receive=fn;else events[name]=fn}
  })
  const cmd=(type,token='a',value,change={})=>receive({
    source:parent,origin:owner,data:{channel:'neko/control',type,token,value},...change
  })
  const tick=()=>{now+=300;for(const fn of timers)fn()}
  function active(){
    cmd('hello')
    cmd('skin','a','video{}')
    cmd('play')
    messages.length=0
  }
  return {video,videos,Video,messages,cmd,tick,active,timers,insert,kicks:()=>kicks,
    hide:persisted=>events.pagehide({persisted})}
}

test('Unloading cancels startup and ignores late controls, while a cached page can return',()=>{
  const f=fixture()
  f.cmd('hello')
  assert.equal(f.timers.size,1)
  f.hide(true)
  assert.equal(f.timers.size,1)
  f.hide(false)
  const count=f.messages.length
  f.cmd('hello','replacement')
  f.video.emit('progress')
  f.tick()
  assert.deepEqual([f.messages.length,f.timers.size,f.video.plays],[count,0,0])
})

test('Normal remote startup still works and hold cancels pending startup',()=>{
  const first=fixture()
  first.cmd('hello')
  first.tick()
  assert.equal(first.video.plays,0)
  first.cmd('skin','a','video{}')
  assert.equal(first.messages.at(-1).type,'screened')
  first.cmd('play')
  assert.equal(first.video.plays,1)
  const pending=fixture()
  pending.cmd('hello')
  pending.cmd('hold')
  pending.tick()
  assert.equal(pending.video.plays,0)
  assert.equal(pending.timers.size,0)
})

test('Standby pauses and mutes all videos and discards events and commands',()=>{
  const {video,videos,Video,messages,cmd,tick,active,timers}=fixture()
  active()
  cmd('hold')
  assert.deepEqual([video.paused,video.muted,video.volume,video.autoplay],[true,true,0,false])
  cmd('play')
  cmd('volume','a',1)
  cmd('muted','a',false)
  cmd('currentTime','a',200)
  tick()
  assert.equal(timers.size,0)
  assert.deepEqual([video.currentTime,video.plays],[105,1])
  video.muted=false
  video.volume=.9
  video.emit('volumechange')
  video.play()
  const late=new Video()
  videos.push(late)
  late.play()
  for(const media of videos){
    assert.deepEqual([media.paused,media.muted,media.volume],[true,true,0])
    for(const type of ['timeupdate','playing','ended','error'])media.emit(type)
  }
  assert.deepEqual(messages,[])
})

test('Only authorized new controllers resume and immediately receive position',()=>{
  const {video,messages,cmd,tick,active}=fixture()
  active()
  cmd('hold','a',undefined,{source:{}})
  cmd('hold','a',undefined,{origin:'https://otro.invalid'})
  cmd('hold','otro')
  assert.equal(video.paused,false)
  cmd('hold')
  cmd('hello')
  cmd('hello','')
  cmd('hello','b',undefined,{source:{}})
  cmd('hello','b',undefined,{origin:'https://otro.invalid'})
  assert.deepEqual(messages,[])
  cmd('hello','b')
  assert.deepEqual(messages.map(m=>[m.type,m.token]),[['connected','b'],['timeupdate','b']])
  const snapshot=messages[1]
  assert.deepEqual([snapshot.currentTime,snapshot.paused,snapshot.muted,snapshot.volume,snapshot.buffered],[105,true,true,0,118])
  tick()
  assert.equal(video.plays,1)
  video.play()
  assert.equal(video.paused,true)
  cmd('hello','a')
  cmd('play','a')
  assert.equal(video.paused,true)
  cmd('play','b')
  cmd('muted','b',false)
  assert.equal(video.paused,true)
  assert.equal(video.muted,true)
  cmd('skin','b','video{}')
  cmd('volume','b',.65)
  cmd('muted','b',false)
  cmd('playbackRate','b',1.5)
  cmd('currentTime','b',106)
  cmd('play','b')
  assert.deepEqual([video.paused,video.volume,video.muted,video.playbackRate,video.currentTime],[false,.65,false,1.5,106])
  cmd('hold','a')
  assert.equal(video.paused,false)
  cmd('hold','b')
  cmd('hello','a')
  assert.equal(video.paused,true)
  assert.ok(messages.every(m=>m.token==='b'))
})

test('Mute the first video on creation even without named windows in supported viewers',()=>{
  for(const frame of [{name:'neko-standby'},{hostname:'www.mp4upload.com'},{hostname:'www.yourupload.com'}]){
    const {video,insert,cmd,tick,messages}=fixture({...frame,initial:false})
    insert(video)
    assert.deepEqual([video.autoplay,video.muted,video.volume],[false,true,0])
    video.play()
    assert.equal(video.paused,true)
    assert.deepEqual(messages,[])
    cmd('hello')
    tick()
    assert.equal(video.paused,true)
    cmd('skin','a','video{}')
    cmd('play')
    assert.equal(video.paused,false)
    cmd('volume','a',.8)
    cmd('muted','a',false)
    assert.deepEqual([video.muted,video.volume],[false,.8])
  }
})

test('Preload from zero without playing, report buffer and promote with a fresh token',()=>{
  const {video,cmd,messages,tick,timers}=fixture({name:'neko-standby'})
  cmd('prepare','warm',0)
  assert.equal(video.preload,'auto')
  assert.deepEqual(messages.map(m=>[m.type,m.token]),[['connected','warm'],['timeupdate','warm']])
  const state=messages.at(-1)
  assert.deepEqual([state.muted,state.paused,state.volume,state.currentTime,state.buffered],[true,true,0,0,118])
  cmd('skin','warm','video{}')
  cmd('play','warm')
  cmd('volume','warm',1)
  cmd('muted','warm',false)
  tick()
  assert.deepEqual([video.plays,video.volume,video.muted,timers.size],[0,0,true,0])
  video.emit('canplay')
  assert.equal(messages.at(-1).type,'canplay')
  video.emit('timeupdate')
  messages.length=0
  cmd('hello','warm')
  cmd('hello','b',undefined,{source:{}})
  cmd('hello','b',undefined,{origin:'http://jkanime.net'})
  assert.deepEqual(messages,[])
  cmd('hello','b')
  assert.deepEqual(messages.map(m=>[m.type,m.token]),[['connected','b'],['timeupdate','b']])
  assert.equal(messages.at(-1).currentTime,0)
  tick()
  assert.equal(video.plays,0)
  cmd('skin','b','video{}')
  cmd('play','b')
  assert.equal(video.plays,1)
  cmd('hold','warm')
  assert.equal(video.paused,false)
})

test('Early preparation defers seeking until metadata without clicking controls',()=>{
  const {video,cmd,messages,tick,kicks,insert}=fixture({initial:false})
  cmd('prepare','warm',731)
  assert.deepEqual(messages.map(m=>m.type),['connected'])
  video.readyState=0
  video.duration=NaN
  video.currentSrc=''
  video.currentTime=0
  insert(video)
  for(let i=0;i<6;i++)tick()
  assert.deepEqual([video.preload,video.currentTime,video.plays,kicks()],['auto',0,0,0])
  Object.assign(video,{readyState:1,duration:1410,currentSrc:'film'})
  video.emit('loadedmetadata')
  assert.deepEqual([video.currentTime,messages.at(-1).type,messages.at(-1).currentTime],[731,'loadedmetadata',731])
  video.currentTime=730.5
  video.emit('seeked')
  assert.equal(video.currentTime,730.5)
  video.emit('progress')
  assert.equal(messages.at(-1).type,'progress')
  video.play()
  assert.equal(video.paused,true)
  assert.equal(messages.some(m=>m.type==='play'||m.type==='playing'),false)
  cmd('hello','fresh')
  assert.equal(messages.at(-1).currentTime,730.5)
  cmd('skin','fresh','video{}')
  cmd('play','fresh')
  assert.equal(video.paused,false)
})

test('Invalid or late preload requests preserve active playback',()=>{
  const {cmd,video,messages,active}=fixture()
  cmd('prepare','fake',0,{source:{}})
  cmd('prepare','fake',0,{origin:'https://otro.invalid'})
  cmd('prepare','',0)
  for(const value of [null,'0',undefined,NaN,Infinity,-1,36001])cmd('prepare','fake',value)
  assert.deepEqual(messages,[])
  active()
  cmd('prepare','late',500)
  assert.deepEqual([video.paused,video.currentTime,video.volume],[false,105,.8])
  assert.deepEqual(messages,[])
})
