(() => {
  "use strict"
  // Remove the private fragment before locale routing, sharing or analytics.
  // Keep a stable ID only in this history entry so a reload still works.
  // Never persist temporary one-use codes or forward the input URL.
  const stableFriend=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/
  function consumeFriend(){
    const raw=location.hash
    if(!/^#friend/i.test(raw))return null
    document.documentElement.dataset.friendVisit=''
    const match=/^#friend\/([ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}|[a-f0-9]{32})$/i.exec(raw)
    const id=match?match[1].toUpperCase():''
    try{history.replaceState(stableFriend.test(id)?{friend:id}:null,'',location.pathname+location.search)}catch{}
    return id
  }
  let friendCode=consumeFriend()
  if(friendCode===null&&!location.hash&&stableFriend.test(history.state?.friend)){
    friendCode=history.state.friend
    document.documentElement.dataset.friendVisit=''
  }
  const $ = (s, root = document) => root.querySelector(s)
  const all = (s, root = document) => [...root.querySelectorAll(s)]
  const sceneChoices = all('.handoff-options [data-scene]')
  for (const button of sceneChoices) {
    button.addEventListener('click',()=>{
      for (const item of sceneChoices) {
        item.setAttribute('aria-pressed',String(item===button))
        document.getElementById(item.getAttribute('aria-controls')).hidden=item!==button
      }
      $('.handoff-art').dataset.device=button.dataset.scene
    })
  }
  const storageKey = 'neko.site.language'
  const valid = code => code === 'en' || code === 'es'
  const routeLocale = document.documentElement.dataset.siteLang
  const published = valid(routeLocale)
  const assets = published?'/assets/':'assets/'
  const linked = new URLSearchParams(location.search).get('lang')
  const browser = /^en(?:-|$)/i.test(navigator.language) ? 'en' : 'es'
  function savedLanguage() {
    try {return localStorage.getItem(storageKey)} catch {return null}
  }
  const preferred=savedLanguage()
  // A public URL always renders its own language. Offline archives follow the saved preference.
  let language = valid(linked) ? linked : published ? routeLocale : valid(preferred) ? preferred : browser
  const t = (es,en) => language === 'en' ? en : es
  const bindings = []
  function localize(render) {
    bindings.push(render)
    render()
  }
  // Bind individual text nodes so translated captions keep their icons, links and focus.
  for (const element of all('[data-en]')) {
    const node = [...element.childNodes].find(n=>n.nodeType===Node.TEXT_NODE && n.data.trim())
    if (!node) continue
    const original = node.data.replace(node.data.trim(),()=>element.dataset.es??node.data.trim())
    const translated = node.data.replace(node.data.trim(),()=>element.dataset.en)
    localize(()=>{node.data=t(original,translated)})
  }
  for (const [suffix,attribute] of [['label','aria-label'],['alt','alt'],['title','title'],['content','content']]) {
    for (const element of all('[data-en-'+suffix+']')) {
      const original = element.getAttribute('data-es-'+suffix)??element.getAttribute(attribute)
      const translated = element.getAttribute('data-en-'+suffix)
      localize(()=>element.setAttribute(attribute,t(original,translated)))
    }
  }
  const selector = $('.language')
  const buttons = all('[data-lang]',selector)
  const pageLinks = published ? all('a[data-page]') : all('a[href]').filter(a=>/^(?:index|proyecto)\.html(?:#|$)/.test(a.getAttribute('href')))
  const currentPage = $('#principal')?'home':'project'
  function languageURL(href,page=currentPage) {
    const url=new URL(href,location.href)
    if(published){
      url.pathname=page==='home'?t('/','/en/'):t('/proyecto','/en/project')
      url.searchParams.delete('lang')
    }else url.searchParams.set('lang',language)
    return url.href
  }
  function syncAddress(){
    // Sandboxed and file-based previews may reject history updates.
    try {history.replaceState(history.state,'',languageURL(location.href))} catch {}
  }
  if(published&&valid(linked))syncAddress()
  localize(()=>{
    document.documentElement.lang=t('es-CO','en')
    if(published){
      const canonical=$('link[hreflang="'+language+'"]').href
      $('link[rel=canonical]').href=canonical
      $('meta[property="og:url"]').content=canonical
    }
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===language)))
    for (const link of pageLinks) {
      if (link.origin===location.origin) link.href=languageURL(link.href,link.dataset.page)
    }
  })
  function chooseLanguage(code) {
    if (!valid(code)) return
    language=code
    try {localStorage.setItem(storageKey,language)} catch {}
    syncAddress()
    bindings.forEach(render=>render())
  }
  buttons.forEach(b=>{
    b.onclick=e=>{
      if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
      e.preventDefault()
      chooseLanguage(b.dataset.lang)
    }
    if(b.matches('a'))b.onkeydown=e=>{
      if(e.key===' '){e.preventDefault();b.click()}
    }
  })
  selector.hidden=false
  addEventListener('pageshow',e=>{
    const saved=savedLanguage()
    if(!published && e.persisted && valid(saved) && saved!==language)chooseLanguage(saved)
  })
  const config = window.NEKO_SITE || {}
  function https(value) {
    try {
      const url = new URL(value)
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
    } catch {return ''}
  }
  const base = https(config.release)
  const repo = https(config.repository)
  const coffee = https(config.coffee)
  const home = https(config.website)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const deviceIsPhone = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  const stampIcons = (root) => all('[data-icon]',root).forEach(el => {
    if (window.nekoIcon) el.replaceChildren(nekoIcon(el.dataset.icon))
    el.setAttribute('aria-hidden','true')
  })
  stampIcons(document)
  // Older release configurations only have the Mac ZIP.
  if (!config.files?.dmg && config.files?.mac && $('#quick')) {
    const quick=$('#quick')
    quick.dataset.file='mac'
    all('[data-file="dmg"]').forEach(a=>a.remove())
    const only=$('#mac .mac-zip')
    only.className='button orange'
    localize(()=>{only.firstChild.data=t('Descargar ZIP ','Download ZIP ')})
  }
  all('[data-file]').forEach(a => {
    const name = config.files?.[a.dataset.file]
    if (name && /^[a-zA-Z0-9._-]+$/.test(name)) a.href = (base ? base.replace(/\/$/,'') + '/' : 'descargas/') + name
  })
  all('[data-size]').forEach(label => label.textContent=config.sizes?.[label.dataset.size] || '')
  if (repo) {
    all('[data-github]').forEach(el => {el.href=repo;el.hidden=false})
    all('[data-issues]').forEach(el => {el.href=repo.replace(/\/$/,'')+'/issues/new/choose';el.hidden=false})
    if ($('#repo')) {
      const a=$('#repo')
      a.href=repo
      a.removeAttribute('download')
      $('use',a).setAttribute('href','#github')
      localize(()=>{$('span',a).textContent=t('Ver en GitHub','View on GitHub')})
    }
  }
  if (!$('#principal')) return
  const friend=$('#friend')
  if(friend){
    const hero=friend.closest('.hero'),copy=$('.copy',hero),code=$('#friend-code')
    const status=$('#friend-status'),open=$('#friend-open')
    function showFriend(){
      const active=friendCode!==null
      copy.hidden=active
      friend.hidden=!active
      hero.setAttribute('aria-labelledby',active?'friend-title':'lema')
      status.textContent=''
      code.textContent=friendCode||''
      $('#friend-tools').hidden=!friendCode
      $('#friend-title').textContent=friendCode?t('¿Nos agregamos?','Let’s be friends.'):t('Enlace incompleto','Invalid link')
      $('#friend-note').textContent=friendCode?
        t('Envía tu solicitud desde Neko. Cuando la otra persona la acepte, podrán compartir listas y ver anime juntos.',
          'Send a friend request in Neko. Once they accept, you can share lists and watch anime together.'):
        t('Pide a tu amigo que vuelva a compartir su enlace desde Neko.','Ask your friend to share their link again from Neko.')
      $('#friend-get').href=deviceIsPhone?'#iphone':'#descargas'
    }
    localize(showFriend)
    window.addEventListener('hashchange',event=>{
      const next=consumeFriend()
      if(next===null)return
      // Other hash listeners would otherwise receive the unredacted newURL.
      event.stopImmediatePropagation()
      friendCode=next
      showFriend()
      $('#friend-title').focus()
    },true)
    open.onclick=()=>{
      if(!friendCode)return
      status.textContent=t('Si no se abre, copia el código y pégalo en Amigos.','If the app doesn’t open, copy the code and paste it in Friends.')
      try{location.assign('neko-pocket://friend/'+friendCode)}catch{}
    }
    if(friendCode)globalThis.nekoHandoff?.(()=>open.click())
    $('#friend-copy').onclick=async()=>{
      const current=friendCode
      if(!current)return
      try{
        await navigator.clipboard.writeText(current)
        if(friendCode===current)status.textContent=t('Código copiado. Pégalo en Amigos.','Code copied. Paste it in Friends.')
      }catch{
        if(friendCode!==current)return
        window.getSelection()?.selectAllChildren(code)
        status.textContent=t('Copia el código seleccionado y pégalo en Amigos.','Copy the selected code and paste it in Friends.')
      }
    }
    $('#friend-close').onclick=()=>{
      try{history.replaceState(null,'',location.pathname+location.search)}catch{}
      friendCode=null
      showFriend()
      $('#quick').focus({preventScroll:true})
    }
  }
  if (deviceIsPhone) {
    const quick = $('#quick')
    quick.removeAttribute('download')
    quick.href='#iphone'
    $('use',quick).setAttribute('href','#phone')
    const version=config.version
    localize(()=>{
      $('span',quick).textContent=t('Neko para iPhone','Neko for iPhone')
      $('#meta').textContent=(version?t('Versión ','Version ')+version+' · ':'')+'iOS 17+ · AltStore Classic / Xcode'
    })
  }
  const menu=$('.menu'), links=$('#links'), choose=$('#choose'), options=$('#options')
  function toggleMenu(open) {
    menu.setAttribute('aria-expanded',String(open))
    menu.setAttribute('aria-label',open?t('Cerrar menú','Close menu'):t('Abrir menú','Open menu'))
    links.classList.toggle('open',open)
  }
  function toggleOptions(open) {
    choose.setAttribute('aria-expanded',String(open))
    options.hidden=!open
    if(open) placeOptions()
  }
  function placeOptions(){
    if(options.hidden)return
    const rect=choose.getBoundingClientRect()
    const above=rect.top-header.offsetHeight-18
    const below=innerHeight-rect.bottom-18
    options.classList.toggle('below',above<options.scrollHeight+2 && below>above)
    options.style.maxHeight=Math.max(68,above,below)+'px'
  }
  menu.onclick=e=>{
    toggleMenu(!links.classList.contains('open'))
    if(!e.detail&&links.classList.contains('open'))nav[0].focus({preventScroll:true})
  }
  choose.onclick=e=>{
    toggleOptions(options.hidden)
    if(!options.hidden){
      options.scrollTop=0
      if(!e.detail)$('a',options).focus({preventScroll:true})
    }
  }
  document.addEventListener('click',e=>{
    if (!menu.contains(e.target)) toggleMenu(false)
    if (!choose.contains(e.target)) toggleOptions(false)
    if (e.target.closest('a[href="#iphone"]')) $('#iphone details').open=true
  })
  document.addEventListener('focusin',e=>{
    if (!e.target.closest('.get')) toggleOptions(false)
    if (!e.target.closest('#header')) toggleMenu(false)
  })
  document.addEventListener('keydown',e=>{
    if (e.key!=='Escape') return
    if (!options.hidden) {toggleOptions(false); choose.focus()}
    if (links.classList.contains('open')) {toggleMenu(false); menu.focus()}
  })
  // These examples stay on the page. Opening them never consumes an app analysis.
  function setupExamples(picker){
    if(!picker)return
    const topics=all('button',picker)
    const examples=topics.map(button=>document.getElementById(button.getAttribute('aria-controls')))
    function selectExample(index,play){
      topics.forEach((button,i)=>{
        button.setAttribute('aria-pressed',String(index===i))
        examples[i].setAttribute('aria-hidden',String(index!==i))
        if(index!==i)examples[i].classList.remove('is-playing')
      })
      if(!play||reduce.matches)return
      const scene=examples[index]
      if(scene.classList.contains('is-playing'))return
      scene.classList.add('is-playing')
      const gestures=scene.getAnimations({subtree:true})
      Promise.allSettled(gestures.map(a=>a.finished)).then(()=>{
        if(!scene.getAnimations({subtree:true}).length)scene.classList.remove('is-playing')
      })
    }
    selectExample(0,false)
    picker.hidden=false
    let entrance
    if('IntersectionObserver' in window&&!reduce.matches){
      entrance=new IntersectionObserver(entries=>{
        if(!entries.some(e=>e.isIntersecting))return
        entrance.disconnect()
        selectExample(topics.findIndex(b=>b.getAttribute('aria-pressed')==='true'),true)
      },{threshold:.4})
      entrance.observe($('.mk-scenes'))
    }
    topics.forEach((button,i)=>{
      button.onclick=()=>{
        entrance?.disconnect()
        selectExample(i,true)
      }
    })
  }
  setupExamples($('.mk-picker'))
  const nav=all('a',links)
  const header=$('#header'),rail=$('.rail')
  let queued=false
  function currentSection() {
    queued=false
    header.classList.toggle('scrolled',scrollY>24)
    if(rail)rail.style.setProperty('--train',reduce.matches?'0px':Math.round(-Math.min(scrollY,innerHeight)*1.28)+'px')
    placeOptions()
    const line=header.offsetHeight+Math.min(180,innerHeight*.27)
    const active=nav.filter(a=>$(a.hash).getBoundingClientRect().top<=line).at(-1)
    nav.forEach(a=>a===active ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'))
  }
  function onScroll() {if(!queued){queued=true;requestAnimationFrame(currentSection)}}
  addEventListener('scroll',onScroll,{passive:true})
  addEventListener('resize',onScroll)
  reduce.addEventListener('change',onScroll)
  currentSection()
  const scenes=[
    ['home',
      ['Tu portada cambia contigo','Elige tus géneros favoritos para descubrir series en Inicio. Cada perfil tiene sus propias recomendaciones, lista e historial.'],
      ['A home screen that grows with you','Pick your favorite genres to find shows on Home. Each profile has its own recommendations, list and watch history.'],'10.16.0'],
    ['explore',
      ['Afina la búsqueda','Combina géneros, formato, año y estado de emisión. También puedes buscar con palabras que describan la historia.'],
      ['Narrow your search','Combine genres, format, year and airing status. Or describe a story in your own words.']],
    ['mika',
      ['¿Cómo se llamaba esa serie?','Cuéntale a Mika lo que recuerdas. Una niña conectada a internet y un mundo alterno le dieron la pista para sugerir Serial Experiments Lain.'],
      ['What was that show called?','Tell Mika what you remember. A girl, the internet and a parallel world led Mika to suggest Serial Experiments Lain.'],'10.17.0'],
    ['together',
      ['¿Tú también viste eso?','Responde a un mensaje, edita una frase rápida o manda una reacción que flota sobre el vídeo. Toca la cita para leer el original sin mover la reproducción.'],
      ['Did you see that too?','Reply to a message, edit a quick phrase or send a reaction that floats over the video. Tap a quote to find the original without skipping back.'],'10.22.1'],
    ['downloads',
      ['Todo listo para el viaje','Guarda vídeos de fuentes compatibles o importa tus propios archivos. Cada perfil conserva sus copias y el punto donde paraste.'],
      ['Ready for the trip','Save videos from supported sources or import your own files. Each profile keeps its own copies and remembers where you stopped.']],
    ['player',
      ['Bolsillo de Neko','Convierte yenes, busca expresiones en japonés y lee números en kanji. También puedes consultar las eras de Japón, convertir la hora de Tokio o planear una maratón.'],
      ['Neko Pocket','Convert yen, look up Japanese expressions and read kanji numbers. Check Japan’s eras, convert Tokyo time or plan a marathon, all inside the player.'],'10.22.1'],
    ['journal',
      ['¿Tienes una hora libre?','Abre la bitácora en Mi lista y elige cuánto tiempo tienes. Aquí caben tres episodios de Frieren, Dungeon Meshi y Lain.'],
      ['An hour to spare?','Open the journal in My List and choose how much time you have. This lineup fits in three episodes, one each of Frieren, Dungeon Meshi and Lain.']],
    ['saga',
      ['¿Qué va después de la película?','La ruta de saga ordena películas y temporadas por fecha de estreno. Abre una edición o marca hasta dónde has visto.'],
      ['What comes after the movie?','The saga guide puts movies and seasons in release order. Open an installment or mark how far you’ve watched.']],
    ['profiles',
      ['Una cuenta, hasta ocho perfiles','Elige quién ve anime en cada dispositivo. Puedes abrir Neko con el perfil principal o el último que usaste. Cada perfil conserva su lista y su progreso.'],
      ['One account, up to eight profiles','Choose who’s watching on each device. Start Neko with the primary profile or the last one you used. Each profile keeps its own watchlist and progress.'],'10.16.0'],
    ['settings',
      ['Ahorra datos sin perder el ritmo','Desactiva la precarga y conserva el avance automático. También puedes cambiar el idioma, las animaciones y la sincronización de tu perfil.'],
      ['Save data and keep watching','Turn off preloading while keeping autoplay on. You can also adjust language, motion and profile sync.']]
  ]
  const viewer=$('#viewer'), preview=$('.preview'), large=$('#large'), device=$('.device')
  const tabs=all('.tabs button'), auto=$('#auto'), line=$('.timer b')
  const devices=all('.devices button'), screenshot=$('img',preview)
  const num=n=>String(n).padStart(2,'0')
  // Native lazy loading can request a large screenshot several screens early.
  // Keep its space reserved and start loading just before the gallery comes into view.
  if('IntersectionObserver' in window && location.hash!=='#galeria'){
    screenshot.hidden=true
    const nearby=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting))return
      screenshot.hidden=false
      nearby.disconnect()
    },{rootMargin:'64px 0px'})
    nearby.observe(preview)
  }
  const params=new URLSearchParams(location.search)
  let index=Math.max(0,scenes.findIndex(([key])=>key===params.get('view')))
  const requestedDevice=params.get('device')
  let phone=requestedDevice==='iphone'||(requestedDevice!=='mac'&&(deviceIsPhone||matchMedia('(max-width: 680px)').matches))
  let timer, playing=false, animate
  const renderTimer=()=>{
    clearTimeout(timer)
    animate?.cancel()
    const active=viewer.open && playing
    auto.setAttribute('aria-label',active?t('Pausar recorrido','Pause tour'):t('Iniciar recorrido','Start tour'))
    auto.replaceChildren(nekoIcon(active?'pause':'play'))
    if(!active || document.hidden)return
    if(!reduce.matches && line.animate)animate=line.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:5800,fill:'forwards'})
    timer=setTimeout(()=>show(index+1,true),5800)
  }
  const capture=$('#capture'),inspect=$('#inspect')
  function inspectImage(enabled){
    inspect.setAttribute('aria-pressed',String(enabled))
    capture.classList.toggle('inspecting',enabled)
    if(enabled){
      playing=false
      renderTimer()
      capture.tabIndex=0
      capture.focus({preventScroll:true})
    }else{
      capture.removeAttribute('tabindex')
    }
    capture.scrollTo(0,0)
  }
  inspect.onclick=large.onclick=()=>inspectImage(!capture.classList.contains('inspecting'))
  function renderScene(){
    const [key,es,en,edition='10.9.3']=scenes[index]
    const [heading,text]=t(es,en)
    const platform=phone?'iPhone':'Mac'
    const title=tabs[index].textContent.trim()
    const name=title+t(' en ',' on ')+platform
    const path=assets+'screens/'+edition+'/'+language+'/'+(phone?'ios-':'')+key+'.webp'
    tabs.forEach((tab,k)=>tab.setAttribute('aria-pressed',String(k===index)))
    devices.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.device===platform.toLowerCase())))
    $('#caption-title').textContent=heading
    $('#caption-text').textContent=text
    preview.dataset.scene=index
    preview.dataset.orientation=phone&&key!=='player'?'portrait':'landscape'
    preview.setAttribute('aria-label',t('Ampliar captura de ','Enlarge screenshot of ')+name)
    all('.counter').forEach(el=>el.textContent=num(index+1)+' / '+num(scenes.length))
    for(const image of viewer.open?[screenshot,large]:[screenshot]){
      image.alt='Neko · '+name
      if(image.getAttribute('src')!==path)image.src=path
    }
    if(viewer.open){
      inspectImage(false)
      device.textContent=phone?t('Ver en Mac','View on Mac'):t('Ver en iPhone','View on iPhone')
      $('#tour-name').textContent=title+' · '+platform
    }
    renderTimer()
  }
  for(const image of [screenshot,large]){
    let reveal
    reduce.addEventListener('change',()=>{if(reduce.matches)reveal?.cancel()})
    image.onload=()=>{
      reveal?.cancel()
      if(!reduce.matches && image.animate)reveal=image.animate([{opacity:.45,translate:'6px 0'},{opacity:1,translate:'0 0'}],{duration:240})
    }
  }
  function show(n,keepPlaying=false){
    screenshot.hidden=false
    index=(n+scenes.length)%scenes.length
    if(!keepPlaying)playing=false
    renderScene()
    if(location.hash==='#galeria'){
      const url=new URL(location.href)
      url.searchParams.set('view',scenes[index][0])
      url.searchParams.set('device',phone?'iphone':'mac')
      try {history.replaceState(history.state,'',url.href)} catch {}
    }
  }
  localize(()=>{
    renderScene()
    toggleMenu(links.classList.contains('open'))
    onScroll()
  })
  function enlarge(start){
    screenshot.hidden=false
    playing=start && !reduce.matches
    viewer.showModal()
    renderScene()
  }
  all('[data-show]').forEach(el=>el.onclick=()=>show(Number(el.dataset.show)))
  all('[data-step]').forEach(el=>el.onclick=()=>show(index+Number(el.dataset.step)))
  devices.forEach(el=>el.onclick=()=>{phone=el.dataset.device==='iphone';show(index)})
  $('[data-tour]').onclick=e=>{e.preventDefault();index=0;enlarge(true)}
  preview.onclick=$('.zoom').onclick=()=>enlarge(false)
  device.onclick=()=>{phone=!phone;show(index)}
  auto.onclick=()=>{inspectImage(false);playing=!playing;renderTimer()}
  viewer.onclose=()=>{playing=false;renderTimer()}
  document.addEventListener('visibilitychange',()=>{if(viewer.open)renderTimer()})
  for(const surface of [viewer,$('.gallery')]){
    surface.addEventListener('keydown',e=>{
      if(e.target===capture && capture.classList.contains('inspecting'))return
      if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.altKey||e.metaKey||e.ctrlKey)return
      e.preventDefault()
      show(index+(e.key==='ArrowLeft'?-1:1))
      if(e.target.closest('.tabs'))tabs[index].focus()
    })
  }
  for(const dialog of all('dialog')){
    $('.dismiss',dialog).onclick=()=>dialog.close()
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return
      const box=dialog.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close()
    })
  }
  for(const surface of [preview,$('.frame')]){
    let start
    surface.ontouchstart=e=>{start=!surface.classList.contains('inspecting') && e.touches.length===1?e.touches[0]:null}
    surface.ontouchcancel=()=>{start=null}
    surface.ontouchend=e=>{
      if(!start || e.touches.length)return
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
      start=null
      if(Math.abs(dx)>54 && Math.abs(dx)>1.3*Math.abs(dy))show(index+(dx<0?1:-1))
    }
  }
  const give=$('#give')
  const community=$('#community-link')
  if(repo){
    community.removeAttribute('data-page')
    community.href=repo
    community.target='_blank'
    community.rel='noopener noreferrer'
    localize(()=>{
      community.href=repo
      $('span',community).textContent=t('Dar una estrella','Star on GitHub')
    })
  }
  function setSupport(destination){
    const enabled=!!destination
    if(enabled){
      const url=new URL(destination)
      give.href=url.href
      $('#support-host bdi').textContent=url.hostname==='github.com'?'GitHub Sponsors':url.hostname
    }else give.removeAttribute('href')
    const previous=enabled?community:give
    const transferFocus=previous===document.activeElement
    for(const el of all('[data-community]'))el.hidden=enabled
    for(const el of all('[data-funding]'))el.hidden=!enabled
    if(transferFocus)(enabled?give:community).focus({preventScroll:true})
  }
  if(coffee)setSupport(coffee)
  else if(home&&repo&&new URL(home).origin===location.origin&&new URL(repo).hostname==='github.com'){
    const login=new URL(repo).pathname.split('/')[1]
    const expected='https://github.com/sponsors/'+login
    let lastCheck=0
    async function checkSupport(){
      if(Date.now()-lastCheck<60000)return
      lastCheck=Date.now()
      try{
        const response=await fetch('/apoyo.json',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5500)})
        const destination=response.ok?(await response.json()).coffee:null
        setSupport(destination===expected||destination===expected+'?frequency=one-time'?destination:null)
      }catch{setSupport(null)}
    }
    checkSupport()
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSupport()})
    $('.cup-link').addEventListener('click',checkSupport)
  }
  window.nekoMacGuide?.({config,deviceIsPhone,t,localize,chooseLanguage,assets})
  const share=$('#share'), shareTarget=home||repo||(/^https?:$/.test(location.protocol)&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)?location.href.split('#')[0]:'')
  share.hidden=!shareTarget
  localize(()=>{$('#shared').textContent=''})
  share.onclick=async()=>{
    const status=$('#shared'), url=shareTarget===repo?repo:languageURL(shareTarget)
    try{
      if(navigator.share) await navigator.share({title:'Neko',url})
      else {await navigator.clipboard.writeText(url);status.textContent=t('Enlace copiado','Link copied')}
    }catch(e){if(e.name!=='AbortError')status.textContent=url}
  }
  const setup=$('#phone-setup')
  if(setup){
    const pages=all('[data-setup-step]',setup)
    const controls=$('.setup-nav',setup)
    const [back,next]=all('button',controls)
    const skip=$('.setup-skip',setup)
    const code=$('.setup-address code',setup)
    const copy=$('.setup-address button',setup)
    const scan=$('.setup-transfer',setup)
    const deep=$('.setup-add',setup)
    const official=home==='https://neko.akadoshingames.co/'||location.hostname==='localhost'||location.hostname==='127.0.0.1'
    scan.hidden=deviceIsPhone||!official
    deep.hidden=!deviceIsPhone||!official
    if(!official)$('.setup-address',setup).hidden=true
    let step=new URLSearchParams(location.search).get('setup')==='source'?1:0
    function show(index,focus=false){
      step=Math.max(0,Math.min(pages.length-1,index))
      pages.forEach((el,i)=>{el.hidden=step!==i})
      back.disabled=step===0
      next.textContent=step===pages.length-1?t('Listo','Done'):t('Siguiente','Next')
      $('output',controls).textContent='0'+(step+1)+' / 0'+pages.length
      if(focus){
        const title=$('h4',pages[step])
        title.tabIndex=-1
        title.focus({preventScroll:true})
        if(setup.getBoundingClientRect().top<64)setup.scrollIntoView({block:'start',behavior:reduce.matches?'instant':'smooth'})
      }
    }
    controls.hidden=false
    skip.hidden=false
    back.onclick=()=>show(step-1,true)
    skip.onclick=()=>show(1,true)
    next.onclick=()=>{
      if(step+1<pages.length)return show(step+1,true)
      setup.open=false
      show(0)
      $('summary',setup).focus()
    }
    if(official)copy.hidden=false
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(code.textContent)
        copy.textContent=t('Copiado','Copied')
      }catch{
        const range=document.createRange()
        range.selectNodeContents(code)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        copy.textContent=t('Seleccionado','Selected')
      }
    }
    localize(()=>{
      $('img',scan).src=assets+'setup-'+language+'.png'
      copy.textContent=t('Copiar','Copy')
      show(step)
    })
    if(location.hash==='#iphone')setup.open=true
  }

  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting){
        if(!reduce.matches)e.target.classList.add('just-in')
        observer.unobserve(e.target)
      }
    },{threshold:.06})
    document.querySelectorAll('.concert,.sticker-stage,.platforms article,.source>div,.coffee-copy,.gallery-copy,.showcase').forEach(e=>observer.observe(e))
  }
  const shift=document.querySelector('#shift')
  function loadNight(){
    if($('.art .night'))return
    const artwork=$('.support-art').cloneNode()
    artwork.className='night'
    artwork.onload=()=>artwork.classList.add('ready')
    artwork.onerror=()=>{
      artwork.remove()
      $('.hero').classList.remove('night-on')
      updateSceneLabel()
    }
    artwork.loading='eager'
    $('.wind').before(artwork)
  }
  shift.addEventListener('pointerenter',loadNight,{once:true})
  shift.addEventListener('focus',loadNight,{once:true})
  function updateSceneLabel(){
    const night=document.querySelector('.hero').classList.contains('night-on')
    shift.setAttribute('aria-pressed',String(night))
    shift.title=night?t('Ver la portada de día','Switch to the day scene'):t('Ver la portada de noche','Switch to the night scene')
    shift.setAttribute('aria-label',shift.title)
  }
  localize(updateSceneLabel)
  shift.onclick=()=>{
    loadNight()
    document.querySelector('.hero').classList.toggle('night-on')
    updateSceneLabel()
    if(!reduce.matches&&shift.animate){
      const icon=$('svg'+(shift.getAttribute('aria-pressed')==='true'?':last-child':':first-child'),shift)
      icon.animate([{rotate:'-65deg',scale:.5},{scale:1.13,offset:.63},{rotate:'0deg',scale:1}],{duration:480,easing:'ease-out'})
      all('.sky-marks b').forEach((star,i)=>star.animate([{scale:1},{scale:.27,offset:.32},{scale:1.2,offset:.71},{scale:1}],{duration:640,delay:90*i}))
      document.querySelector('.wind').animate([{opacity:0,strokeDashoffset:'300'},{opacity:.7,offset:.2},{opacity:0,strokeDashoffset:'-1060'}],{duration:920})
    }
  }
  // Keep the preview entirely on this page, including when switching languages.
  function setupBreakPreview(panel){
    const choices=$('.break-choices',panel)
    const [first,second]=all('button',choices)
    const [tea,wave]=all('img',$('.break-art',panel))
    const scene=$('.break-scene',panel)
    let step='start'
    function render(){
      const title=$('h3',scene),copy=$('p',scene)
      const current={
        start:[
          t('¿Pausa para el té?','Tea break?'),
          t('Prueba «Ya vuelvo». Avisa en el chat y decide si pausar el vídeo para todos.','Try “Be right back”. Let the room know and decide whether to pause the video.'),
          [t('Pausar y avisar','Pause and notify'),'pause','paused'],
          [t('Que siga el vídeo','Keep playing'),'play','playing']
        ],
        paused:[
          t('¿Ya estás de vuelta?','Back with us?'),
          t('Tu aviso llegó al chat. Si nadie cambió la reproducción, pueden volver al mismo punto.','The chat got your message. If nobody changed playback, you can pick up where you left off.'),
          [t('Reanudar juntos','Resume together'),'play','resumed'],
          [t('Seguir en pausa','Stay paused'),'pause','waiting']
        ],
        playing:[
          t('El vídeo sigue','Still playing'),
          t('Tu grupo sabe que vuelves pronto. Puedes avisar cuando regreses sin interrumpir el episodio.','Your friends know you’ll be right back. Tell them when you return without interrupting the show.'),
          [t('Ya volví','I’m back'),'duo','returned']
        ],
        resumed:[t('¡Seguimos!','Back to the show!'),t('La sala recibió tu aviso y el episodio se reanudó para todos.','The room got your message and the episode resumed for everyone.')],
        waiting:[t('Todo a su tiempo','No rush'),t('Avisaste que volviste. El vídeo sigue en pausa hasta que decidan continuar.','You told the room you’re back. The video stays paused until you’re ready.')],
        returned:[t('¡De vuelta!','Welcome back!'),t('El chat recibió tu aviso y el episodio siguió sin interrupciones.','The room got your message and the episode kept playing.')]
      }[step]
      panel.dataset.step=step
      tea.hidden=step!=='start'
      wave.hidden=!tea.hidden
      if(title.textContent!==current[0])title.textContent=current[0]
      if(copy.textContent!==current[1])copy.textContent=current[1]
      function action(button,[label,icon,next]){
        $('span',button).textContent=label
        $('i',button).dataset.icon=icon
        stampIcons(button)
        button.onclick=()=>{
          step=next
          render()
          if(!reduce.matches&&wave.animate){
            const art=tea.hidden?wave:tea
            art.animate([{transform:'translateY(7px) rotate(-5deg)'},{transform:'translateY(-4px) rotate(2deg)'},{transform:'none'}],{duration:370})
          }
        }
      }
      action(first,current[2]||[t('Probar otra vez','Try again'),'refresh','start'])
      if(current[3])action(second,current[3])
      else if(second===document.activeElement)first.focus({preventScroll:true})
      second.hidden=!current[3]
    }
    choices.hidden=false
    localize(render)
  }
  setupBreakPreview($('.intermission'))
  const burst=$('#burst'),duo=$('.duo-art',burst),shout=$('.shout',burst)
  const stickers=all('[data-sticker]')
  const tones={heart:'#ff9cc6',laugh:'#ffee5f',wow:'#c1a5ff',cry:'#82c7ff',hug:'#80efd4',fire:'#ffcf50'}
  let turn=0,reactions=[]
  function clearReactions(){
    reactions.forEach(animation=>animation.cancel())
    reactions=[]
    burst.querySelectorAll('.pop').forEach(el=>el.remove())
  }
  reduce.addEventListener('change',clearReactions)
  for(const button of stickers){
    button.setAttribute('aria-pressed','false')
    button.onclick=()=>{
      clearReactions()
      const photo=$('img',button)
      stickers.forEach(item=>item.setAttribute('aria-pressed',String(item===button)))
      burst.style.setProperty('--tone',tones[button.dataset.sticker])
      $('img',shout).src=photo.src
      shout.hidden=false
      if(reduce.matches||!duo.animate)return
      const ease='cubic-bezier(.16,.87,.23,1)'
      reactions.push(
        duo.animate([{rotate:'0deg'},{rotate:++turn%2?'6deg':'-6deg',scale:1.06},{rotate:'0deg'}],{duration:425,easing:'ease-out'}),
        shout.animate([{scale:.3,rotate:'-10deg'},{scale:1.1,rotate:'16deg',offset:.5},{scale:1,rotate:'10deg'}],{duration:460,easing:ease}),
        $('.flash',burst).animate([{scale:.72,rotate:'-8deg'},{scale:1.1,offset:.52},{scale:1,rotate:'0deg'}],{duration:520,easing:ease})
      )
      for(let i=0;i<7;i++){
        const icon=photo.cloneNode()
        icon.className='pop'
        icon.setAttribute('aria-hidden','true')
        burst.append(icon)
        const dx=(i-3)*90,dy=-198-(i%2)*98
        const motion=icon.animate([
          {opacity:0,transform:'scale(.25)'},{opacity:1,offset:.15},
          {transform:'translate('+dx+'%, '+dy+'%) rotate('+(i-3)*16+'deg) scale('+(i===3?1.7:1)+')',opacity:1,offset:.7},
          {transform:'translate('+dx*1.18+'%, '+(dy-50)+'%) scale(.61)',opacity:0}],
          {duration:920,delay:i*24,fill:'both',easing:'ease-out'})
        reactions.push(motion)
        motion.onfinish=()=>{icon.remove();motion.cancel()}
      }
    }
  }
})()
