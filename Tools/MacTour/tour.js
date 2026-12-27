'use strict'
const el=s=>document.querySelector(s)
const en=new URLSearchParams(location.search).get('lang')==='en'
const t=(es,english)=>en?english:es
document.documentElement.lang=t('es','en')
const steps=window.nekoMacSteps
const desktop=el('#desktop')
el('#kind').textContent=t('Instalación en Mac','Mac installation')
el('#demo').textContent=t('Demostración ilustrada','Illustrated demo')
el('footer').innerHTML=steps.map(()=>'<div><b></b></div>').join('')
const progress=Array.from(document.querySelectorAll('footer b'))
const folder=t('Aplicaciones','Applications'), downloads=t('Descargas','Downloads'), privacy=t('Privacidad y seguridad','Privacy & Security')
const lights='<div class="lights line"><i></i><i></i><i></i></div>'
const glyph=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'
const app='<img class="app" src="../../Icon/Mac.svg">'
// Finder abbreviates the version. The live guide shows the full release name.
const zip=new URLSearchParams(location.search).get('format')==='zip'
const format=zip?'zip':'dmg'
const name='Neko-…-Mac.'+format
const documentIcon=target=>'<div class="document '+format+(target?' target':'')+'"><b>'+format.toUpperCase()+'</b></div>'
const ghost=app.replace('class=', 'id="ghost" class=')
const appsFolder='<svg class="target" width="136" height="136" viewBox="0 0 136 136"><defs><linearGradient id="folder" x2="0" y2="1"><stop stop-color="#9ae4ff"/><stop offset="1" stop-color="#48a9f9"/></linearGradient></defs><path fill="#2691d1" d="M5 29q0-11 11-11h29q6 0 10 4l7 7h58q11 0 11 11v63H5z"/><rect x="6" y="35" width="124" height="73" rx="9" fill="#fff"/><rect x="3" y="39" width="130" height="80" rx="11" fill="url(#folder)"/><path d="M47 99l25-44M65 55l25 44M42 88h52" stroke="#318ac4" stroke-width="7" stroke-linecap="round"/><path d="M1 119V99l7 7q8-10 22-7-11 5-13 15l7 5Z" stroke="white" stroke-width="3" stroke-linejoin="round"/></svg>'
function mountedDisk(){
  return '<div class="window mounted"><div class="line title">'+lights+'Neko</div><div class="surface">'+
    '<img class="art" src="Neko@2x.png"><div id="source" class="file">'+app+'<span class="name selected">Neko</span></div>'+
    '<div class="file">'+appsFolder+'<span class="name">'+folder+'</span></div></div></div>'+ghost
}
const files=[
  ['M3 6h7l2 2h9v12H3z',t('Escritorio','Desktop')],
  ['M5 20l10-17M10 4l9 16M2 15h20',folder],
  ['M20 22H4V2h10l6 6zM14 2v6h6',t('Documentos','Documents')],
  ['M12 2a10 10 0 1 0 .01 0M12 6v11m-4-4 4 4 4-4',downloads]
]
function finder(mode){
  const move=mode==='move',open=mode==='launch'
  const options=files.map(([icon,name])=>'<div class="row '+(name===(open?folder:downloads)?'selected':'')+(move&&name===folder?' target':'')+'">'+glyph(icon)+name+'</div>').join('')
  const file='<div class="file">'+documentIcon(!move)+'<span class="name">'+name+'</span></div>'
  const neko='<div id="source" class="file '+(open?'target':'')+'">'+app+'<span class="name selected">Neko</span></div>'
  return '<div class="window"><div class="side">'+lights+'<strong>'+t('Favoritos','Favorites')+'</strong>'+options+'</div><div class="pane"><div class="line toolbar"><span>‹ ›</span>'+(open?folder:downloads)+'</div><div class="line files">'+(open?'':file)+(move||open?neko:'')+'</div></div></div>'+(move?ghost:'')
}
function promptBox(confirm){
  const warning=t('Apple no pudo verificar que “Neko” no contenga software malicioso que pudiera dañar tu Mac o poner tu privacidad en riesgo.','Apple could not verify “Neko” is free of malware that may harm your Mac or compromise your privacy.')
  const gear='<div class="gear"><svg viewBox="0 0 64 56"><path d="M28 6q4-7 8 0l25 43q2 5-4 5H7q-6 0-4-5Z" fill="#fcbe09" stroke="#fff" stroke-width="3"/><path d="M32 19v15m0 8v1" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg></div>'
  return '<div class="prompt">'+gear+'<span class="help">?</span><h2>'+(confirm?t('¿Quieres abrir “Neko”?','Open “Neko”?'):t('No se abrió “Neko”','“Neko” Not Opened'))+'</h2><div class="message">'+warning+'</div><div class="choice primary">'+(confirm?t('Cancelar','Cancel'):t('Mover al basurero','Move to Trash'))+'</div><div class="choice target">'+(confirm?t('Abrir','Open'):t('Listo','Done'))+'</div></div>'
}
function menu(){
  return '<div class="bar"><svg><use href="#apple"/></svg><b>Finder</b>'+t('Archivo  Edición  Visualización  Ir  Ventana','File  Edit  View  Go  Window  Help')+'</div><div class="menu"><div>'+t('Acerca de esta Mac','About This Mac')+'</div><hr><div class="target">'+t('Configuración del Sistema…','System Settings…')+'</div><div>App Store…</div><hr><div>'+t('Elementos recientes','Recent Items')+'</div><hr><div>'+t('Forzar salida…','Force Quit…')+'</div><hr><div>'+t('Reposo','Sleep')+'</div><div>'+t('Reiniciar…','Restart…')+'</div><div>'+t('Apagar equipo…','Shut Down…')+'</div></div>'
}
const list=items=>items.map(s=>'<div>'+s+'</div>').join('')
const toolbar=name=>'<div class="line toolbar"><span>‹ ›</span>'+name+'</div>'
function preferences(){
  const rows=[['M12 2a10 10 0 1 0 .01 0M12 6v6l4 3','General'],['M4 4h16v16H4zM4 8h16',t('Apariencia','Appearance')],['M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M9 12l2 2 4-4',t('Accesibilidad','Accessibility')],['M5 5h14v14H5zM8 12h8',t('Pantallas','Displays')],['M8 11V8a4 4 0 0 1 8 0v3M5 11h14v10H5z',t('Pantalla bloqueada','Lock Screen')],['M12 2l9 3v6q0 7-9 11-9-4-9-11V5zM12 7v8',privacy]]
  const side=rows.map(([icon,s])=>'<div class="row '+(s===privacy?'target':s==='General'?'selected':'')+'">'+glyph(icon)+s+'</div>').join('')
  return '<div class="window prefs"><div class="side">'+lights+side+'</div><div class="pane">'+toolbar('General')+'<div class="list">'+list(t(['Información','Actualización de software','Almacenamiento','AirDrop y Handoff'],['About','Software Update','Storage','AirDrop & Handoff']))+'</div></div></div>'
}
function security(){
  const items=t(['Calendarios','Cámara','Contactos','Fotos','Micrófono','Bluetooth','Automatización'],['Calendars','Camera','Contacts','Photos','Microphone','Bluetooth','Automation'])
  return '<div class="window security">'+toolbar(privacy)+'<div class="scroll"><div class="list">'+list(items)+'<h3>'+t('Seguridad','Security')+'</h3><div class="notice">'+t('Se bloqueó “Neko” para proteger tu Mac.','“Neko” was blocked to protect your Mac.')+'<span class="target">'+t('Abrir de todos modos','Open Anyway')+'</span></div></div></div></div>'
}
const views={
  verify:()=>'<div class="window picker"><div class="side">'+lights+'<strong>'+t('Favoritos','Favorites')+'</strong><div class="row selected">'+downloads+'</div></div><div class="pane">'+toolbar(downloads)+'<div class="chosen">'+documentIcon(false)+'<span class="name selected">'+name+'</span></div><div class="pick"><span>'+t('Cancelar','Cancel')+'</span><span class="target">'+t('Abrir','Open')+'</span></div></div></div>',
  install:()=>finder('install'),move:()=>zip?finder('move'):mountedDisk(),launch:()=>finder('launch'),
  alert:()=>promptBox(false),settings:menu,privacy:preferences,allow:security,confirm:()=>promptBox(true)
}
const ramp=(u,a,b)=>Math.min(1,Math.max(0,(u-a)/(b-a)))
const ease=(u,a,b)=>{const r=ramp(u,a,b);return r*r*(3-2*r)}
const pad=i=>String(i).padStart(2,'0')
window.guideDuration=steps.reduce((sum,s)=>sum+s.seconds,0)
let showing
window.seekGuide=seconds=>{
  let i=0
  while(i<steps.length-1 && seconds>=steps[i].seconds)seconds-=steps[i++].seconds
  const {id,title,body,seconds:duration}=steps[i]
  const u=seconds/duration
  let ready
  if(showing!==id){
    showing=id
    desktop.innerHTML=views[id]()
    ready=Promise.all(Array.from(document.images,img=>img.decode()))
    el('#counter').textContent=t('Paso ','Step ')+pad(i+1)+' / '+pad(steps.length)
    el('h1').textContent=t(...title)
    el('p').textContent=t(...body)
  }
  const enter=i?ease(seconds,0,.26):1
  el('article').style.transform='translateX('+(-18*(1-enter))+'px)'
  el('article').style.opacity=.5+enter*.5
  progress.forEach((bar,n)=>bar.style.width=(n<i?100:n>i?0:u*100)+'%')
  const move=id==='move',scroll=id==='allow'
  if(scroll){
    const pos=ease(u,.08,.4)
    el('.scroll').style.setProperty('--top',(5+pos*70)+'%')
    el('.list').style.transform='translateY('+(-pos*380)+'px)'
  }
  const shot=el('#shot').getBoundingClientRect(), rect=el('.target').getBoundingClientRect()
  const x=rect.x-shot.x,y=rect.y-shot.y
  const endX=x+rect.width*.70,endY=y+rect.height*.61
  const startX=move?el('#source img').getBoundingClientRect().left-shot.x+65:id==='settings'?53:728
  const startY=move?el('#source img').getBoundingClientRect().top-shot.y+64:id==='settings'?29:420
  const at=ease(u,scroll ? .40:.13,.57)
  const px=startX+at*(endX-startX),py=startY+at*(endY-startY)-62*Math.sin(at*Math.PI)
  const pulse=ramp(u,.57,.71)
  el('#cursor').style.transform='translate('+(px-4)+'px,'+(py-4)+'px) scale('+(1-.20*Math.sin(pulse*Math.PI))+')'
  if(move)el('#ghost').style.cssText='left:'+(px-6)+'px;top:'+(py+14)+'px;opacity:'+(.85*ease(u,.1,.2))
  el('#ring').style.cssText='left:'+(x-10)+'px;top:'+(y-10)+'px;width:'+(rect.width+20)+'px;height:'+(rect.height+20)+'px;opacity:'+ease(u,scroll ? .39:.12,scroll ? .49:.28)
  el('#pulse').style.cssText='transform:translate('+(px-48)+'px,'+(py-48)+'px) scale('+(.3+.95*pulse)+');opacity:'+Math.sin(pulse*Math.PI)
  return ready
}
window.seekGuide(0)
