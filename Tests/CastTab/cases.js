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
// PRUEBAS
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
    ok(isSecureContext&&actual==='function','API segura para archivo local')
    ok(!calls&&!live,'sin captura automática')
    ok(fit(),'ancho inicial')
    if(noAPI){
      ok($('help').open&&$('pick').hidden&&$('status').textContent,'guía de compatibilidad')
      window.dispatchEvent(new Event('pagehide'))
      ok($('pick').hidden,'respeta incompatibilidad si se retoma la página')
    }else{
      $('pick').click()
      $('pick').click()
      ok(calls===1&&$('pick').disabled,'una sola selección')
      ok(options.audio===false&&options.systemAudio==='exclude'&&options.video.displaySurface==='window','pedir imagen de una ventana')
      ok(options.monitorTypeSurfaces==='exclude'&&options.selfBrowserSurface==='exclude'&&options.surfaceSwitching==='exclude','solicitud restringida')
      pending.no(new DOMException('cancel','NotAllowedError'))
      await step()
      ok(idle()&&$('status').textContent.includes('permiso'),'cancelación')
      for(const surface of ['browser','monitor','']){
        const bad=fake(surface)
        await start(bad)
        ok(idle()&&bad.tracks[0].stops===1,'rechazo de '+surface)
      }
      const audio=fake()
      audio.tracks.push(new Track(null,'audio'))
      await start(audio)
      ok(idle()&&audio.tracks.every(t=>t.stops===1),'descartar todas las pistas')
      const video=fake()
      await start(video)
      ok(live===video&&!$('preview').hidden&&!$('picture').hidden&&$('pick').hidden,'vista previa')
      ok(fit(),'ancho de vista previa')
      $('clean').click()
      const box=$('picture').getBoundingClientRect()
      ok(box.width===innerWidth&&box.height===innerHeight,'imagen sin bordes')
      $('clean').click()
      ok(live===video&&!document.body.classList.contains('clean'),'regreso a la guía')
      $('stop').click()
      ok(idle()&&video.tracks[0].stops===1,'detención manual')
      const ended=fake()
      await start(ended)
      ended.tracks[0].readyState='ended'
      ended.tracks[0].dispatchEvent(new Event('ended'))
      ok(idle(),'el navegador pone fin a la selección')
      const next=fake()
      await start(next)
      next.tracks.push(new Track('monitor'))
      next.dispatchEvent(new Event('addtrack'))
      ok(idle()&&next.tracks.every(t=>t.stops===1),'rechazo de pista adicional')
      const keyboard=fake()
      await start(keyboard)
      $('clean').click()
      window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
      ok(idle()&&keyboard.tracks[0].stops===1,'Escape desde solo imagen')
      failPlay=true
      const broken=fake()
      await start(broken)
      ok(idle()&&broken.tracks[0].stops===1,'liberar si falla la reproducción')
      failPlay=false
      const closing=fake()
      await start(closing)
      window.dispatchEvent(new Event('pagehide'))
      ok(idle()&&closing.tracks[0].stops===1,'cierre de pestaña')
      const delayed=fake()
      $('pick').click()
      window.dispatchEvent(new Event('pagehide'))
      pending.yes(delayed)
      await step()
      ok(idle()&&delayed.tracks[0].stops===1,'respuesta atrasada')
    }
    output.textContent='OK '+n+' · '+innerWidth+' × '+innerHeight
  }catch(e){output.textContent='FALLO '+e.message}
  document.body.replaceChildren(output)
})()
