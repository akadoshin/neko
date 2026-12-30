;(()=>{
  'use strict'
  const el=id=>document.getElementById(id)
  const key='neko.alerts.device',pref='neko.alerts.language'
  const read=k=>{try{return localStorage.getItem(k)}catch{return null}}
  let en=read(pref)?read(pref)==='en':!/^es/i.test(navigator.language)
  const t=(es,english)=>en?english:es
  const strings={
    loading:['Consultando avisos…','Checking alerts…'],
    sending:['Enviando…','Sending…'],
    sent:['Prueba enviada. Revisa tus notificaciones.','Test sent. Check your notifications.'],
    disabled:['Avisos desactivados en este dispositivo.','Alerts turned off on this device.'],
    offline:['No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.','Could not connect. Check your connection and try again.'],
    storage:['Permite guardar datos de este sitio para vincular tu dispositivo.','Allow site storage to link this device.'],
    invalid:['Escribe los 12 caracteres del código de Neko.','Enter all 12 characters of your Neko code.'],
    expired:['Código incorrecto o caducado. Crea uno nuevo en Neko.','Invalid or expired code. Create another one in Neko.'],
    revoked:['Se perdió el vínculo. Crea un código nuevo para reactivar los avisos.','This device is unlinked. Create a new code to enable alerts again.'],
    limit:['Ya hay seis dispositivos vinculados. Revisa los avisos de sala en Neko.','Six devices are already linked. Review room alerts in Neko.'],
    rate_limited:['Espera unos minutos antes de volver a intentarlo.','Wait a few minutes before trying again.'],
    blocked:['Permite las notificaciones en los ajustes de tu dispositivo o navegador y vuelve a intentarlo.','Allow notifications in your device or browser settings and try again.'],
    unsupported:['Usa Safari en macOS Ventura o posterior, o añade este sitio a la pantalla de inicio en iOS 16.4 o posterior.','Use Safari on macOS Ventura or later, or add this site to your Home Screen on iOS 16.4 or later.'],
    unavailable:['Los avisos no están disponibles en este momento. Inténtalo más tarde.','Alerts are temporarily unavailable. Try again later.'],
    delivery_failed:['No se pudo entregar la prueba. Vuelve a intentarlo más tarde.','Could not deliver the test. Try again later.'],
    invalid_subscription:['El navegador no pudo activar los avisos. Revisa los permisos y vuelve a intentarlo.','The browser could not enable alerts. Check permissions and try again.']
  }
  let registration,applicationServerKey,expiresAt,busy=false,view='',message='',problem=false
  const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
  const install=appleMobile&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches
  const supported=isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
  const texts=Array.from(document.querySelectorAll('[data-en]'),node=>[node,node.textContent,node.dataset.en])
  function translate(){
    const lang=t('es','en')
    document.documentElement.lang=lang
    for(const [node,es,english] of texts)node.textContent=t(es,english)
    el('language').textContent=t('English','Español')
    el('language').lang=t('en','es')
    document.title=el('title').textContent+' · Neko'
    if('caches' in window)caches.open('neko-alerts-ui').then(cache=>cache.put('/alerts/language',new Response(lang))).catch(()=>{})
    update()
  }
  function update(){
    for(const id of ['open','pair','install','linked'])el(id).hidden=view!==id
    el('intro').hidden=['open','linked'].includes(view)
    el('disable').hidden=!read(key)||view==='open'||view==='install'
    el('retry').hidden=view!=='retry'
    el('expiry').textContent=Number.isSafeInteger(expiresAt)?t('Vínculo válido hasta el ','Linked until ')+
      new Date(expiresAt).toLocaleDateString(t('es','en'),{dateStyle:'long'}):''
    el('status').textContent=message?t(...strings[message]):''
    el('status').classList.toggle('error',problem)
    for(const id of ['test','disable','retry','enable','code'])el(id).disabled=busy
    el('code').setAttribute('aria-invalid',String(['invalid','expired'].includes(message)))
  }
  function display(next,text='',error=false){
    view=next;message=text;problem=error;update()
  }
  function errorCode(error){
    return Object.hasOwn(strings,error.message)?error.message:'offline'
  }
  async function request(body){
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),15000)
    try{
      const response=await fetch('/v1/push',{method:body?'POST':'GET',credentials:'omit',redirect:'error',
        cache:'no-store',signal:controller.signal,referrerPolicy:'strict-origin',
        headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body)})
      const data=await response.json()
      if(!response.ok||!data.ok)throw Error(data.error||'unavailable')
      return data
    }finally{clearTimeout(timeout)}
  }
  async function run(action){
    if(busy)return
    busy=true;update()
    try{await action()}
    catch(error){display(view||'retry',errorCode(error),true)}
    finally{busy=false;update()}
  }
  async function unlink(){
    const token=read(key)
    if(token)await request({op:'unsubscribe',token})
    if(registration)await (await registration.pushManager.getSubscription())?.unsubscribe()
    localStorage.removeItem(key)
  }
  async function setup(note=''){
    if(install)return display('install')
    if(!supported)return display('','unsupported',true)
    if(Notification.permission==='denied')return display('retry','blocked',true)
    if(!read(pref))try{localStorage.setItem(pref,t('es','en'))}catch{return display('retry','storage',true)}
    display('','loading')
    const sw=await navigator.serviceWorker.register('/alerts/sw.js',{scope:'/alerts/'})
    if(!sw.active)await navigator.serviceWorker.ready
    registration=sw
    const {publicKey}=await request()
    applicationServerKey=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
    const token=read(key)
    if(token){
      const subscription=await sw.pushManager.getSubscription()
      if(subscription&&Notification.permission==='granted'){
        const status=await request({op:'status',token})
        if(status.active){
          expiresAt=status.expiresAt
          return display('linked')
        }
      }
      await unlink()
      note='revoked'
    }
    display('pair',note,note==='revoked')
  }
  async function enable(){
    const code=el('code').value.toUpperCase().replace(/[\s-]/g,'')
    if(!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/.test(code))return display('pair','invalid',true)
    if(read(key))return setup()
    display('pair','loading')
    // Subscribe in the submit gesture so Safari can show its permission prompt.
    let subscription
    try{
      subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey})
    }catch(error){
      if(Notification.permission==='denied')return display('retry','blocked',true)
      return display('pair','invalid_subscription',true)
    }
    const {token,expiresAt:expiration}=await request({op:'subscribe',code,subscription})
    if(!/^[a-zA-Z0-9_-]{43}$/.test(token))throw Error('unavailable')
    try{localStorage.setItem(key,token)}catch{
      await subscription.unsubscribe()
      await request({op:'unsubscribe',token})
      throw Error('storage')
    }
    expiresAt=expiration
    el('code').value=''
    display('linked')
  }

  el('language').onclick=()=>{
    en=!en
    try{localStorage.setItem(pref,t('es','en'))}catch{}
    translate()
  }
  el('pair').onsubmit=event=>{event.preventDefault();run(enable)}
  el('code').oninput=()=>{if(problem)display('pair')}
  el('retry').onclick=()=>run(()=>setup())
  el('test').onclick=()=>run(async()=>{
    display('linked','sending')
    try{await request({op:'test',token:read(key)});display('linked','sent')}
    catch(error){
      if(error.message!=='expired')throw error
      await unlink()
      await setup('revoked')
    }
  })
  el('disable').onclick=()=>run(async()=>{await unlink();await setup('disabled')})
  el('manage').onclick=()=>{history.replaceState(null,'','/alerts/');run(()=>setup())}
  window.addEventListener('storage',event=>{
    if(event.key===key&&view!=='open')run(()=>setup())
  })
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&view==='linked')run(()=>setup())
  })
  const opening=new URLSearchParams(location.search).get('open')==='1'
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  translate()
  if(opening)display('open')
  else run(()=>setup())
})()
