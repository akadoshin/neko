const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const script=new vm.Script(fs.readFileSync(require.resolve('../../Resources/remote.js'),'utf8'))
const origin='https://jkanime.net',nonce='dad9fb3b-7610-42ac-bc48-feede4f4d012'
const address='https://media.invalid/p.mp4?expires=231'

function fixture({gate=true}={}){
  let receive,restricted=false
  const messages=[],events={},checks=new Set()
  const parent={postMessage(data,to){
    assert.equal(to,origin)
    messages.push(data)
  }}
  class Video {
    constructor(){
      Object.assign(this,{paused:true,currentTime:12,duration:1200,currentSrc:address,readyState:4,
        isConnected:true,videoHeight:720,videoWidth:1280,buffered:{length:0}})
    }
    getAttribute(name){return name==='controlslist'&&restricted?'nodownload':''}
    setAttribute(){}
    removeAttribute(){}
    pause(){this.paused=true}
  }
  const video=new Video(),videos=[video]
  const document={
    addEventListener(name,fn){events[name]=fn},
    querySelector:q=>q==='video'?video:null,
    querySelectorAll:()=>videos,
    createElement:()=>({remove(){}}),
    head:{append(){}}
  }
  const scope={window:{name:''},parent,top:parent,document,HTMLVideoElement:Video,URL,
    NekoFrameGate:gate?{allow:()=>true,allowed:()=>true,revoke(){}}:undefined,
    nekoHosts:['fixture.invalid'],location:{hostname:'fixture.invalid',protocol:'https:'},
    setInterval(){return 1},clearInterval(){},performance:{now:()=>400},
    setTimeout(fn){checks.add(fn);return fn},clearTimeout(fn){checks.delete(fn)},
    addEventListener(name,fn){if(name==='message')receive=fn}}
  script.runInNewContext(scope)
  const cmd=(type,value,token='a',extra={},meta={})=>receive({source:parent,origin,data:{channel:'neko/control',type,token,value,...meta},...extra})
  return {video,cmd,messages,events,scope,document,deny(){restricted=true},
    insert(props={}){const next=Object.assign(new Video(),props);videos.push(next);return next},
    check(){for(const fn of [...checks]){checks.delete(fn);fn()}},
    open(meta,mode='hello'){cmd(mode,0,'a',{},meta)},
    seek(value,seekId){cmd('currentTime',value,'a',{},{seekId})},
    activate(){cmd('hello');cmd('skin','video{}')},
    ask(){cmd('download',nonce);return messages.at(-1)}}
}

test('Viewers respond only to active origins, parents, generations and requests',()=>{
  const f=fixture()
  f.cmd('download',nonce)
  f.cmd('hello')
  f.cmd('download',nonce)
  f.cmd('skin','video{}')
  f.cmd('download',nonce,'b')
  f.cmd('download',nonce,'a',{origin:'https://otro.invalid'})
  f.cmd('download',nonce,'a',{source:{}})
  f.cmd('download','')
  assert.ok(f.messages.every(m=>m.url===undefined&&m.type!=='download'))
  const m=f.ask()
  assert.deepEqual({...m},{channel:'neko/video',type:'download',nonce,token:'a',url:address,reason:'direct',height:720})
  f.cmd('hold')
  f.ask()
  assert.equal(f.messages.filter(m=>m.type==='download').length,1)
})
test('Visibility requires a gate and the same measured resource throughout approval',()=>{
  for(const scenario of ['no gate','new resource','pending source','no metadata','new object']){
    const f=fixture({gate:scenario!=='no gate'})
    if(scenario==='no metadata')f.video.readyState=0
    f.cmd('hello')
    if(scenario==='new resource')f.video.currentSrc='https://media.invalid/other.mp4'
    if(scenario==='pending source')f.video.getAttribute=key=>key==='src'?'other.mp4':''
    if(scenario==='new object')f.video.srcObject={}
    f.events.canplay({target:f.video})
    f.cmd('skin','video{}')
    f.cmd('muted',false)
    f.ask()
    assert.equal(f.messages.at(-1).type,'error',scenario)
    assert.equal(f.messages.some(m=>m.type==='screened'||m.type==='download'),false,scenario)
    assert.equal(f.video.muted,true)
    assert.equal(f.video.paused,true)
  }
})
test('Preloaded viewers withhold links even on request',()=>{
  const f=fixture()
  f.cmd('prepare',5)
  f.cmd('skin','video{}')
  f.ask()
  f.cmd('tvSource',nonce)
  assert.ok(f.messages.every(m=>m.type!=='download'&&m.url===undefined))
})
test('A TV-specific standby checks output permissions and returns the measured runtime',()=>{
  for(const disabled of [false,true]){
    const f=fixture()
    f.video.disableRemotePlayback=disabled
    f.cmd('prepareTV',0)
    f.cmd('tvSource',nonce)
    const result=f.messages.at(-1)
    assert.equal(result.type,'tvSource')
    assert.equal(result.duration,1200)
    assert.equal(result.reason,disabled?'protected':'direct')
    assert.equal(result.url,disabled?'':address)
  }
})
test('Viewer rejections omit video addresses and metadata',()=>{
  for (const [reason,configure] of [
    ['protected',f=>f.deny()],['protected',f=>{f.video.webkitKeys={}}],
    ['protected',f=>f.events.encrypted({target:f.video})],
    ['protected',f=>{f.video.controlsList={contains:name=>name==='nodownload'}}],
    ['format',f=>{f.video.currentSrc='blob:media'}],['format',f=>{f.video.currentSrc='https://media.invalid/v.m3u8'}],
    ['format',f=>{f.video.duration=Infinity}],['waiting',f=>{f.video.isConnected=false}]
  ]){
    const f=fixture()
    f.activate()
    configure(f)
    assert.deepEqual({...f.ask()},{channel:'neko/video',type:'download',nonce,token:'a',url:'',reason,height:0})
  }
})

const episode={minDuration:820,maxDuration:2100}
test('Active ads receive no controls and stay separate from episode audio',()=>{
  const f=fixture()
  Object.assign(f.video,{closest:()=>({}),paused:false,muted:false})
  const film=f.insert({currentSrc:'https://media.invalid/ep.mp4',duration:1410})
  assert.equal(f.scope.NekoMediaCheck.choose(f.document),film)
  f.open(episode)
  assert.equal(f.messages.at(-1).duration,1410)
  assert.equal(f.video.paused,true)
  assert.equal(f.video.muted,true)
  f.cmd('skin','video{}')
  f.seek(821,1)
  assert.equal(film.currentTime,821)
  assert.equal(f.video.currentTime,12)
  f.events.ended({target:f.video})
  assert.equal(f.messages.some(m=>m.type==='ended'),false)
  assert.equal(f.ask().url,film.currentSrc)
})
test('Recognizable samples and incompatible runtimes expose no links or metrics',()=>{
  for(const props of [
    {currentSrc:'https://media.invalid/Big%20Buck%20Bunny.mp4?key=private'},
    {currentSrc:'https://media.invalid/big-buck-bunny/playlist.m3u8'},
    {currentSrc:'https://media.invalid/demo_720p.mp4?auth=private'},
    {duration:240},{duration:6000}
  ])for(const mode of ['hello','prepare']){
    const f=fixture()
    Object.assign(f.video,props)
    f.open(episode,mode)
    f.events.loadedmetadata({target:f.video})
    f.events.ended({target:f.video})
    f.check()
    f.events.progress({target:f.video})
    f.cmd('skin','video{}')
    f.ask()
    f.check()
    assert.deepEqual(f.messages.map(m=>m.type),['connected','error'])
    assert.deepEqual({...f.messages.at(-1)},{channel:'neko/video',type:'error',reason:'mismatch',token:'a'})
  }
})
test('Real shorts, similar names, query parameters and unknown runtimes avoid penalties',()=>{
  for(const currentSrc of ['https://media.invalid/bunny-girl.mp4','https://media.invalid/demo-episode.mp4','https://media.invalid/play?next=/sample.mp4']){
    const f=fixture()
    Object.assign(f.video,{currentSrc,duration:30})
    f.open({minDuration:1,maxDuration:300})
    assert.equal(f.messages.at(-1).duration,30)
    assert.equal(f.messages.at(-1).url,undefined)
  }
  const f=fixture()
  Object.assign(f.video,{readyState:0,duration:240})
  f.open(episode)
  f.check()
  assert.deepEqual(f.messages.map(m=>m.type),['connected'])
  Object.assign(f.video,{readyState:1,duration:1410})
  f.events.loadedmetadata({target:f.video})
  assert.equal(f.messages.at(-1).duration,1410)
})
test('Timely sample replacement and removed viewers cause no delayed error',()=>{
  for(const mode of ['hello','prepare']){
    const f=fixture()
    f.video.duration=240
    f.open(episode,mode)
    const real=f.insert({duration:1434})
    f.events.loadedmetadata({target:real})
    f.check()
    assert.deepEqual(f.messages.map(m=>m.type),['connected','loadedmetadata'])
    assert.equal(f.messages.at(-1).duration,1434)
    const g=fixture()
    g.video.duration=240
    g.open(episode,mode)
    g.cmd('hold')
    g.check()
    assert.deepEqual(g.messages.map(m=>m.type),['connected'])
  }
})
test('Resource changes on the same tag trigger validation before completion or download',()=>{
  const f=fixture()
  f.open(episode)
  f.cmd('skin','video{}')
  Object.assign(f.video,{duration:220,ended:true})
  f.events.ended({target:f.video})
  f.ask()
  f.check()
  assert.deepEqual(f.messages.map(m=>m.type),['connected','timeupdate','screened','error'])
  assert.equal(f.messages.some(m=>m.url),false)
})
test('Seeks preserve disjoint ranges and discard stale commands without repeating frames',()=>{
  const f=fixture()
  const pieces=[[0,110],[180,279],[400,900]]
  let moves=0,position=12
  Object.defineProperty(f.video,'currentTime',{get:()=>position,set:n=>{position=n;moves++}})
  f.video.buffered={length:3,start:i=>pieces[i][0],end:i=>pieces[i][1]}
  f.activate()
  const initial=f.messages.at(-1)
  assert.deepEqual(Array.from(initial.ranges,p=>Array.from(p)),pieces)
  assert.equal(initial.buffered,110)
  f.seek(234,2)
  f.seek(186,1)
  f.events.seeked({target:f.video})
  const next=f.messages.at(-1)
  assert.deepEqual([next.seekId,next.currentTime,next.buffered],[2,234,279])
  f.seek(234,3)
  assert.equal(moves,1)
  assert.deepEqual([f.messages.at(-1).type,f.messages.at(-1).seekId],['seeked',3])
  f.seek(145,4)
  f.events.seeking({target:f.video})
  assert.equal(f.messages.at(-1).buffered,145)
  assert.deepEqual(Array.from(f.messages.at(-1).ranges,p=>Array.from(p)),pieces)
})
test('Fragmented buffers report nearby ranges and never mark gaps as ready',()=>{
  const f=fixture()
  f.video.currentTime=951
  f.video.buffered={length:100,start:i=>i*10,end:i=>i*10+4}
  f.activate()
  let state=f.messages.at(-1)
  assert.equal(state.ranges.length,12)
  assert.equal(state.buffered,954)
  assert.ok(state.ranges.some(([a,b])=>a===950&&b===954))
  f.video.buffered={length:1,start(){throw Error('Document removed')}}
  f.events.progress({target:f.video})
  state=f.messages.at(-1)
  assert.equal(state.ranges.length,0)
  assert.equal(state.buffered,951)
})
test('Seeks during reload retain the latest destination until metadata arrives',()=>{
  const f=fixture()
  f.activate()
  Object.assign(f.video,{duration:NaN,readyState:0})
  f.seek(800,1)
  f.seek(24,2)
  f.seek(600,1)
  assert.equal(f.video.currentTime,12)
  Object.assign(f.video,{duration:1440,readyState:1})
  f.events.loadedmetadata({target:f.video})
  assert.equal(f.video.currentTime,24)
  f.events.seeked({target:f.video})
  assert.equal(f.messages.at(-1).seekId,2)
})

test('TV handoff uses a dedicated capability for the current HTTPS media edge',()=>{
  const f=fixture()
  f.activate()
  function request(){
    f.cmd('tvSource',nonce)
    const result=f.messages.at(-1)
    assert.equal(result.type,'tvSource')
    assert.equal(result.nonce,nonce)
    return result
  }
  f.video.currentSrc='https://a3.mp4upload.com:183/watch/episode.mp4'
  assert.equal(request().reason,'direct')
  assert.equal(f.ask().reason,'format')
  for(const url of ['file:///clip.mp4','https://edge.mp4upload.com.invalid:183/file.mp4',
    'https://edge.mp4upload.com:183/file.m3u8','https://localhost:183/file.mp4',
    'https://edge.mp4upload.com:184/file.mp4']){
    f.video.currentSrc=url
    assert.equal(request().reason,'format')
  }
  f.video.currentSrc=address
  f.video.disableRemotePlayback=true
  assert.equal(request().reason,'protected')
  f.video.disableRemotePlayback=false
  f.deny()
  assert.equal(request().reason,'protected')
})

test('An explicit download probe is paused, metadata-only and bound to a single request type',()=>{
  const f=fixture()
  f.open(episode,'prepareDownload')
  assert.equal(f.video.paused,true)
  assert.equal(f.video.muted,true)
  assert.equal(f.video.preload,'metadata')
  assert.equal(f.video.currentTime,12)
  for(const type of ['download','tvSource','play'])f.cmd(type,nonce)
  f.cmd('downloadSource','')
  f.cmd('downloadSource',nonce,'old')
  f.cmd('downloadSource',nonce,'a',{source:{}})
  assert.ok(f.messages.every(m=>m.url===undefined))
  f.cmd('downloadSource',nonce)
  assert.deepEqual({...f.messages.at(-1)},{channel:'neko/video',type:'downloadSource',token:'a',nonce,
    url:address,reason:'direct',height:720,duration:1200})
  f.cmd('hold')
  f.cmd('downloadSource',nonce)
  assert.equal(f.messages.filter(m=>m.url===address).length,1)
})
test('A catalog probe cannot use prefetch grants, switched resources or protected metadata',()=>{
  for(const type of ['hello','prepareTV','prepare']){
    const f=fixture()
    f.open(episode,type)
    f.cmd('downloadSource',nonce)
    assert.ok(f.messages.every(m=>!m.url))
  }
  for(const block of [f=>f.deny(),f=>f.events.encrypted({target:f.video}),
      f=>{f.video.currentSrc='https://media.invalid/other.mp4'},f=>{f.video.duration=210},
      f=>{f.video.srcObject={}},f=>{f.video.paused=false}]){
    const f=fixture()
    f.open(episode,'prepareDownload')
    block(f)
    f.cmd('downloadSource',nonce)
    assert.ok(f.messages.every(m=>!m.url))
  }
})
