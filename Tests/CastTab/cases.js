'use strict'
const actual=typeof navigator.mediaDevices?.getDisplayMedia
let pending,calls=0,options,live=null,failPlay=false
const choose=opts=>{calls++;options=opts;return new Promise((yes,no)=>pending={yes,no})}
Object.defineProperty(navigator,'mediaDevices',{value:noAPI?{}:{getDisplayMedia:choose}})
Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{get:()=>live,set:v=>{live=v}})
HTMLMediaElement.prototype.play=async function(){if(failPlay)throw Error('play')}
HTMLMediaElement.prototype.pause=()=>{}
class Track extends EventTarget{
  constructor(surface,kind='video'){super();this.surface=surface;this.kind=kind;this.readyState='live';this.stops=0}
  getSettings(){return {displaySurface:this.surface}}
  stop(){this.readyState='ended';this.stops++}
}
function fake(surface='window'){
  const s=new EventTarget()
  s.tracks=[new Track(surface)]
  s.getTracks=()=>s.tracks
  return s
}
// TESTS
;(async()=>{
  let n=0
  const output=document.createElement('output')
  output.id='testResult'
  const $=id=>document.getElementById(id)
  const ok=(b,label)=>{if(!b)throw Error(label);n++}
  const fit=()=>document.documentElement.scrollWidth<=innerWidth+1
  const step=()=>new Promise(r=>setTimeout(r,10))
  const start=async s=>{$('pick').click();pending.yes(s);await step()}
  const idle=()=>!live&&!$('pick').disabled&&!$('pick').hidden&&$('picture').hidden&&$('stop').hidden&&!document.body.classList.contains('clean')
  try{
    const lang=location.hash.slice(1)
    ok(document.documentElement.lang===lang,'active language')
    ok($('pick').textContent.trim()===(lang==='en'?'Choose window':'Elegir ventana'),'localized button')
    ok($('picture').getAttribute('aria-label').startsWith(lang==='en'?'Preview':'Vista previa'),'preview accessibility')
    ok(isSecureContext&&actual==='function','Secure API for local file')
    ok(!calls&&!live,'without automatic capture')
    ok(fit(),'initial width')
    const stepActive=id=>$(id).getAttribute('aria-current')==='step'&&document.querySelectorAll('.route [aria-current]').length===1
    ok(stepActive('windowStep')&&!$('privacy').hidden&&$('keys').hidden,'window step and privacy')
    ok(document.querySelector('#preview ol').children.length===3,'three steps to cast a tab')
    ok([...document.querySelectorAll('[data-en]')].every(el=>lang==='en'?el.textContent===el.dataset.en:el.textContent!==el.dataset.en),'localized guide')
    if(noAPI){
      ok($('help').open&&$('pick').hidden&&$('status').textContent,'compatibility guide')
      window.dispatchEvent(new Event('pagehide'))
      ok($('pick').hidden,'Respect compatibility after page resume')
    }else{
      $('pick').click()
      $('pick').click()
      ok(calls===1&&$('pick').disabled,'single selection')
      ok(options.audio===false&&options.systemAudio==='exclude'&&options.video.displaySurface==='window','Request window capture')
      ok(options.monitorTypeSurfaces==='exclude'&&options.selfBrowserSurface==='exclude'&&options.surfaceSwitching==='exclude','Request restrictions')
      pending.no(new DOMException('cancel','NotAllowedError'))
      await step()
      ok(idle()&&$('status').textContent.includes(lang==='en'?'permission':'permiso'),'cancellation')
      for(const surface of ['browser','monitor','']){
        const bad=fake(surface)
        await start(bad)
        ok(idle()&&bad.tracks[0].stops===1,'rejection of '+surface)
      }
      const audio=fake()
      audio.tracks.push(new Track(null,'audio'))
      await start(audio)
      ok(idle()&&audio.tracks.every(t=>t.stops===1),'Discard all tracks')
      const video=fake()
      await start(video)
      ok(live===video&&!$('preview').hidden&&!$('picture').hidden&&$('pick').hidden,'preview')
      ok(fit(),'preview width')
      ok(stepActive('tvStep')&&$('privacy').hidden&&!$('keys').hidden,'TV step and shortcuts')
      ok(document.activeElement===$('clean'),'focus points to video mode')
      const videoBox=$('picture').getBoundingClientRect()
      ok(Math.abs(videoBox.width*9/16-videoBox.height)<1,'widescreen preview')
      $('clean').click()
      const box=$('picture').getBoundingClientRect()
      ok(box.width===innerWidth&&box.height===innerHeight,'image without borders')
      ok($('clean').getAttribute('aria-pressed')==='true'&&$('clean').querySelector('svg'),'preserve icon and state')
      await new Promise(r=>setTimeout(r,1880))
      ok(!document.body.classList.contains('awake'),'controls sleep after inactivity')
      window.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch'}))
      ok(document.body.classList.contains('awake'),'tap restores controls')
      ok([$('clean'),$('stop')].every(b=>{
        const rect=b.getBoundingClientRect()
        return rect.width>=44&&rect.height>=44&&rect.bottom<=innerHeight&&rect.right<=innerWidth
      }),'controls stay accessible')
      $('clean').click()
      ok(live===video&&!document.body.classList.contains('clean'),'back to the guide')
      $('stop').click()
      ok(idle()&&video.tracks[0].stops===1,'Manual stop')
      ok(stepActive('windowStep')&&!$('privacy').hidden&&$('keys').hidden&&$('clean').getAttribute('aria-pressed')==='false','restore window step')
      const ended=fake()
      await start(ended)
      ended.tracks[0].readyState='ended'
      ended.tracks[0].dispatchEvent(new Event('ended'))
      ok(idle(),'the browser puts an end to selection')
      const next=fake()
      await start(next)
      next.tracks.push(new Track('monitor'))
      next.dispatchEvent(new Event('addtrack'))
      ok(idle()&&next.tracks.every(t=>t.stops===1),'additional track rejection')
      const keyboard=fake()
      await start(keyboard)
      $('clean').click()
      window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
      ok(idle()&&keyboard.tracks[0].stops===1,'Escape exits image-only mode')
      failPlay=true
      const broken=fake()
      await start(broken)
      ok(idle()&&broken.tracks[0].stops===1,'release if playback fails')
      failPlay=false
      const closing=fake()
      await start(closing)
      window.dispatchEvent(new Event('pagehide'))
      ok(idle()&&closing.tracks[0].stops===1,'tab closure')
      const delayed=fake()
      $('pick').click()
      window.dispatchEvent(new Event('pagehide'))
      pending.yes(delayed)
      await step()
      ok(idle()&&delayed.tracks[0].stops===1,'delayed response')
    }
    output.textContent='OK '+n+' · '+innerWidth+' × '+innerHeight
  }catch(e){output.textContent='FAIL '+e.message}
  document.body.replaceChildren(output)
})()
