const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const load=file=>new vm.Script(fs.readFileSync(require.resolve('../Resources/'+file+'.js'),'utf8'))
const guard=load('guard'),remote=load('remote')

function frame({crossOrigin=false,main=false}={}){
  const events={},observers=[],root={},attrs=new Set()
  const document={
    addEventListener(name,handler){(events[name]??=[]).push(handler)},
    querySelectorAll(){return []}
  }
  class Style{
    data={}
    setProperty(key,value,priority=''){this.data[key]=[value,priority]}
    getPropertyValue(key){return this.data[key]?.[0]||''}
    getPropertyPriority(key){return this.data[key]?.[1]||''}
    removeProperty(key){delete this.data[key]}
  }
  class Media{
    constructor(){
      this.handlers={}
      this.ownerDocument=document
      this.style=new Style()
      this.isConnected=true
      this.readyState=2
      this.duration=1300
      this.src=this.currentSrc='https://cdn.invalid/stream/a.mp4'
      this.muted=false
      this.autoplay=true
      this.paused=false
      this.ad=false
    }
    addEventListener(name,fn){this.handlers[name]=fn}
    closest(){return this.ad?{}:null}
    getAttribute(key){return key==='src'?this.src:null}
    pause(){this.paused=true}
  }
  class Video extends Media{}
  class MutationObserver{
    constructor(handler){observers.push(handler)}
    observe(){}
  }
  const frameElement={hasAttribute:name=>attrs.has(name)}
  const window=main?root:{parent:root,get frameElement(){
    if(crossOrigin)throw Error('Cross-origin frame')
    return frameElement
  }}
  const scope={window,top:root,parent:root,document,MutationObserver,
    addEventListener:(key,handler)=>document.addEventListener(key,handler),
    queueMicrotask,URL,HTMLMediaElement:Media,HTMLVideoElement:Video,location:{protocol:'https:',hostname:'fixture.invalid'}}
  guard.runInNewContext(scope)
  remote.runInNewContext(scope)
  return {Video,Audio:Media,gate:scope.NekoFrameGate,attrs,
    dispatch:(key,target)=>events[key]?.forEach(handler=>handler({target})),
    batch:records=>observers.forEach(fn=>fn(records)),
    insert:node=>observers.forEach(fn=>fn([{type:'childList',addedNodes:[node],target:document}])),
    update:(target,attributeName)=>observers.forEach(fn=>fn([{type:'attributes',target,attributeName}]))}
}

test('A burst of DOM changes inspects each video once and catches the next source immediately',()=>{
  const f=frame(),video=new f.Video()
  let checks=0
  video.closest=()=>{checks++;return null}
  assert(f.gate.allow(video))
  checks=0
  f.batch(Array.from({length:200},()=>({type:'attributes',target:video,attributeName:'style'})))
  assert.equal(checks,1)
  video.src='https://cdn.invalid/ads/ad.mp4'
  f.update(video,'src')
  silent(video)
  assert(!f.gate.allow(video))
})

function silent(media,paused=true){
  assert.equal(media.muted,true)
  assert.equal(media.autoplay,false)
  assert.equal(media.paused,paused)
  assert.equal(media.style.getPropertyValue('opacity'),'0')
  assert.equal(media.style.getPropertyPriority('opacity'),'important')
}

test('Only embedded media is held, including origins with inaccessible frameElement',()=>{
  assert.equal(frame({main:true}).gate,undefined)
  for(const crossOrigin of [true,false]){
    const f=frame({crossOrigin}),video=new f.Video(),audio=new f.Audio()
    f.insert({nodeType:1,querySelectorAll:()=>[video,audio]})
    silent(video); silent(audio)
    assert.equal(f.gate.allow(audio),false)
    audio.paused=false
    audio.muted=false
    f.dispatch('volumechange',audio)
    silent(audio)
    audio.isConnected=false
    audio.muted=audio.paused=false
    audio.handlers.play({target:audio})
    silent(audio)
    video.style.setProperty('opacity','1','important')
    f.update(video,'style')
    silent(video)
  }
})
test('A muted metadata bootstrap is possible but standby and ad media must stay paused',()=>{
  const f=frame(),v=new f.Video()
  v.readyState=0
  f.dispatch('play',v)
  silent(v,false)
  assert(!f.gate.allow(v))
  v.readyState=1
  f.dispatch('loadedmetadata',v)
  silent(v)
  f.attrs.add('data-neko-standby')
  assert(!f.gate.allow(v))
  f.attrs.clear()
  for(const src of ['https://cdn.invalid/ads/preroll.mp4','https://cdn.invalid/sample.mp4']){
    v.src=src
    assert(!f.gate.allow(v))
    silent(v)
  }
  v.src=v.currentSrc
  v.ad=true
  assert(!f.gate.allow(v))
  assert(!f.gate.allow(new (frame().Video)()))
})
test('Only the approved element may show or play, preserving its original style and mute policy',()=>{
  const f=frame(),v=new f.Video(),other=new f.Video()
  v.style.setProperty('opacity','0.8','important')
  v.style.setProperty('transition-property','opacity')
  f.insert(v)
  assert.equal(v.style.getPropertyValue('transition-property'),'none')
  assert(f.gate.allow(v))
  assert.equal(v.style.getPropertyValue('transition-property'),'opacity')
  assert(v.muted)
  assert.equal(v.style.getPropertyValue('opacity'),'0.8')
  assert.equal(v.style.getPropertyPriority('opacity'),'important')
  v.muted=false
  v.paused=false
  for(const name of ['play','playing','volumechange','seeking','progress','pause','ended','timeupdate'])f.dispatch(name,v)
  assert(!v.paused&&!v.muted)
  other.dataset={nekoMedia:''}
  f.dispatch('playing',other)
  silent(other)
  assert(f.gate.allowed(v))
  assert(!f.gate.allowed(other))
  assert(f.gate.allow(other))
  silent(v)
  f.gate.revoke(other)
  silent(other)
  assert(!f.gate.allowed(other))
})
test('Replacement, detachment and late ad markers invalidate only the matching grant',async()=>{
  for(const mutate of [
    (f,v)=>{v.src='https://cdn.invalid/replacement.mp4';f.update(v,'src')},
    (f,v)=>{v.currentSrc='blob:replacement';f.dispatch('progress',v)},
    (f,v)=>{v.srcObject={};f.dispatch('pause',v)},
    (f,v)=>{v.readyState=0;f.dispatch('emptied',v)},
    (f,v)=>{v.isConnected=false;f.insert({nodeType:3})},
    (f,v)=>{v.ad=true;f.update({contains:child=>child===v},'data-ad-slot')},
    (f,v)=>{v.duration=Infinity;f.dispatch('durationchange',v)}
  ]){
    const f=frame(),v=new f.Video(),notified=[]
    assert(f.gate.allow(v,current=>notified.push(current)))
    mutate(f,v)
    assert(!f.gate.allowed(v))
    silent(v)
    f.dispatch('playing',v)
    await Promise.resolve()
    assert.deepEqual(notified,[v])
  }
})
test('Explicit release and page teardown never request fallback',async()=>{
  const f=frame(),v=new f.Video()
  assert(f.gate.allow(v,assert.fail))
  f.gate.revoke(v)
  silent(v)
  assert(f.gate.allow(v,assert.fail))
  f.dispatch('pagehide')
  silent(v)
  await Promise.resolve()
})
