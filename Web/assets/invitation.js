;(()=>{
  'use strict'
  const applePhone=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  // Browsers can require a tap or native confirmation. Only try once, on
  // a direct, visible Apple navigation, never on preview, reload or Back.
  function handoff(launch){
    const type=performance.getEntriesByType?.('navigation')[0]?.type
    if(self!==top||document.prerendering||!(/Macintosh/.test(navigator.userAgent)||applePhone)||
       /bot|crawl|spider|preview|facebookexternalhit/i.test(navigator.userAgent)||
       new URLSearchParams(location.search).has('lang')||
       (type?type!=='navigate':performance.navigation?.type>0))return
    addEventListener('pageshow',event=>{
      if(!event.persisted&&document.visibilityState==='visible')launch()
    },{once:true})
  }
  const open=document.querySelector('a#open')
  if(!open){globalThis.nekoHandoff=handoff;return}
  const note=document.querySelector('#status'),copy=document.querySelector('#copy')
  const field=document.querySelector('input[readonly]')
  const text=(es,en)=>document.documentElement.lang==='en'?en:es
  if(applePhone)document.querySelector('#get').hash='iphone'
  const help=()=>{
    note.textContent=text('Si Neko no se abre, copia el enlace y pégalo en Amigos → Añadir amigo.',
      'If Neko doesn’t open, copy the link and paste it in Friends → Add a friend.')
  }
  open.addEventListener('click',help)
  copy.hidden=false
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(field.value)
      field.hidden=true
      note.textContent=text('Enlace copiado. Pégalo en Amigos → Añadir amigo.','Link copied. Paste it in Friends → Add a friend.')
    }catch{
      field.hidden=false
      field.focus()
      field.select()
      note.textContent=text('Copia el enlace seleccionado y pégalo en Amigos.','Copy the selected link and paste it in Friends.')
    }
  }
  handoff(()=>{
    help()
    try{location.assign(open.href)}catch{}
  })
})()
