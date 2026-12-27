(() => {
  "use strict"
  const $ = (s, root = document) => root.querySelector(s)
  const all = (s, root = document) => [...root.querySelectorAll(s)]
  const storageKey = 'neko.site.language'
  const valid = code => code === 'en' || code === 'es'
  const linked = new URLSearchParams(location.search).get('lang')
  const browser = /^en(?:-|$)/i.test(navigator.language) ? 'en' : 'es'
  function savedLanguage() {
    try {return localStorage.getItem(storageKey)} catch {return null}
  }
  const preferred=savedLanguage()
  let language = valid(linked) ? linked : valid(preferred) ? preferred : browser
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
    const original = node.data
    const translated = original.replace(original.trim(),element.dataset.en)
    localize(()=>{node.data=t(original,translated)})
  }
  for (const [suffix,attribute] of [['label','aria-label'],['alt','alt'],['title','title'],['content','content']]) {
    for (const element of all('[data-en-'+suffix+']')) {
      const original = element.getAttribute(attribute)
      const translated = element.getAttribute('data-en-'+suffix)
      localize(()=>element.setAttribute(attribute,t(original,translated)))
    }
  }
  const selector = $('.language')
  const buttons = all('[data-lang]',selector)
  const pageLinks = all('a[href]').filter(a=>/^(?:index|proyecto)\.html(?:#|$)/.test(a.getAttribute('href')))
  function languageURL(href) {
    const url=new URL(href,location.href)
    url.searchParams.set('lang',language)
    return url.href
  }
  localize(()=>{
    document.documentElement.lang=t('es-CO','en')
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===language)))
    for (const link of pageLinks) {
      if (link.origin===location.origin) link.href=languageURL(link.href)
    }
  })
  function chooseLanguage(code) {
    if (!valid(code)) return
    language=code
    try {localStorage.setItem(storageKey,language)} catch {}
    // Sandboxed and file-based previews may reject history updates.
    try {history.replaceState(history.state,'',languageURL(location.href))} catch {}
    bindings.forEach(render=>render())
  }
  buttons.forEach(b=>b.onclick=()=>chooseLanguage(b.dataset.lang))
  selector.hidden=false
  addEventListener('pageshow',e=>{
    const saved=savedLanguage()
    if(e.persisted && valid(saved) && saved!==language)chooseLanguage(saved)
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
  if (deviceIsPhone) {
    const quick = $('#quick')
    quick.removeAttribute('download')
    quick.href='#iphone'
    $('use',quick).setAttribute('href','#phone')
    const version=$('#meta span').textContent.split(' ').at(-1)
    localize(()=>{
      $('span',quick).textContent=t('Neko para iPhone','Neko for iPhone')
      $('#meta').textContent=t('Versión ','Version ')+version+' · iOS 17+ · '+t('Requiere Xcode en Mac','Requires Xcode on Mac')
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
  }
  menu.onclick=()=>toggleMenu(!links.classList.contains('open'))
  choose.onclick=()=>toggleOptions(options.hidden)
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
  const nav=all('a',links)
  let queued=false
  function currentSection() {
    queued=false
    const line=$('#header').offsetHeight+Math.min(180,innerHeight*.27)
    const active=nav.filter(a=>$(a.hash).getBoundingClientRect().top<=line).at(-1)
    nav.forEach(a=>a===active ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'))
  }
  function onScroll() {if(!queued){queued=true;requestAnimationFrame(currentSection)}}
  addEventListener('scroll',onScroll,{passive:true})
  addEventListener('resize',onScroll)
  currentSection()
  const spanishFrames=[
    ['Inicio','Tu portada cambia contigo','Elige los géneros y las series que te gustan. Cada perfil tiene su propia selección, su lista y su historial.','home','ios-home'],
    ['Explorar','Afina la búsqueda','Combina género, formato, año y estado de emisión. También puedes buscar con palabras que describan la historia.','explore','ios-explore'],
    ['Mika','¿Cómo se llamaba esa serie?','Dale a Mika las pistas que recuerdas. Aquí encontró Serial Experiments Lain a partir de una niña, internet y un mundo alterno.',null,'ios-Mika'],
    ['Ver juntos','Dos pantallas, una misma pausa','Una cuenta, perfiles separados. Invita a tu pareja desde el reproductor y compartan pausas, saltos y reacciones.','together','ios-together'],
    ['Descargas','Tu lista para el viaje','Guarda vídeos de fuentes compatibles o importa tus propios archivos. Cada perfil conserva sus copias y el punto donde paraste.','downloads','ios-downloads'],
    ['Reproductor','Del portátil al televisor','Retoma el episodio, ajusta la velocidad o envía el vídeo a una pantalla con AirPlay. Las opciones dependen de la fuente y del dispositivo.','player',null],
    ['Bitácora','¿Cuánto tiempo tienes?','En Mi lista, abre la bitácora y elige los minutos que tienes libres. Neko combina episodios pendientes con títulos de tu perfil.','journal',null],
    ['Sagas','Película, serie o las dos','La ruta de saga ordena las ediciones por fecha de estreno y te deja marcar de una vez hasta dónde has visto.','saga',null]
  ]
  const englishFrames=[
    ['Home','A home screen that grows with you','Pick your favorite shows and genres. Each profile has its own recommendations, list and watch history.'],
    ['Explore','Narrow your search','Combine genres, formats, years and airing status. Or describe a story in your own words.'],
    ['Mika','What was that show called?','Tell Mika what you remember. Here, a girl, the internet and an alternate world pointed to Serial Experiments Lain.'],
    ['Watch together','Two screens. One pause.','Share an account and keep your own profile. Invite your partner from the player, then pause, skip ahead and react together.'],
    ['Downloads','Ready for the trip','Save videos from supported sources or import your own files. Each profile keeps its own copies and remembers where you stopped.'],
    ['Player','From laptop to TV','Resume an episode, change the speed or stream to a screen with AirPlay. Options depend on your source and device.'],
    ['Journal','How much time do you have?','Open the journal in My List and choose how many minutes you have. Neko pairs upcoming episodes with picks for your profile.'],
    ['Sagas','Movie, series or both?','See each installment in release order and mark everything you’ve watched so far in one go.']
  ].map((words,i)=>words.concat(spanishFrames[i].slice(3)))
  let frames=t(spanishFrames,englishFrames)
  const viewer=$('#viewer'), preview=$('.preview'), large=$('#large'), device=$('.device')
  const tabs=all('.tabs button'), auto=$('#auto'), line=$('.timer b')
  const path=name=>'assets/'+name+'.webp'
  const num=n=>String(n).padStart(2,'0')
  let index=0, phone=deviceIsPhone, timer, playing=false, animate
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
  function lightbox() {
    const [title,,,mac,ios]=frames[index]
    const isPhone=ios && (phone||!mac)
    device.hidden=!(mac && ios)
    device.textContent=isPhone?t('Ver en Mac','View on Mac'):t('Ver en iPhone','View on iPhone')
    const name=title+' · '+(isPhone?'iPhone':'Mac')
    $('#tour-name').textContent=name
    large.src=path(isPhone?ios:mac)
    large.alt='Neko · '+name
    renderTimer()
  }
  function show(n,keepPlaying=false) {
    index=(n+frames.length)%frames.length
    const [title,heading,text,mac,ios]=frames[index]
    if(!keepPlaying)playing=false
    tabs.forEach((tab,k)=>tab.setAttribute('aria-pressed',String(k===index)))
    $('#caption-title').textContent=heading
    $('#caption-text').textContent=text
    preview.dataset.scene=index
    preview.setAttribute('aria-label',t('Ampliar capturas de ','Enlarge screenshots for ')+title)
    for (const [type,file] of [['desk',mac],['mobile',ios]]) {
      const image=$('.'+type,preview)
      image.hidden=!file
      if (!file) continue
      image.removeAttribute('width')
      image.removeAttribute('height')
      image.src=path(file)
      image.alt=title+t(' en ',' on ')+(type==='desk'?'Mac':'iPhone')
      if(!reduce.matches && image.animate)image.animate([{opacity:.25,translate:'8px 0'},{opacity:1,translate:'0 0'}],{duration:300})
    }
    all('.counter').forEach(el=>el.textContent=num(index+1)+' / '+num(frames.length))
    if(viewer.open)lightbox()
  }
  localize(()=>{
    frames=t(spanishFrames,englishFrames)
    show(index,true)
    toggleMenu(links.classList.contains('open'))
    if(!viewer.open)renderTimer()
    onScroll()
  })
  function enlarge(start) {
    phone=deviceIsPhone
    playing=start && !reduce.matches
    viewer.showModal()
    lightbox()
  }
  all('[data-show]').forEach(el=>el.onclick=()=>{
    show(Number(el.dataset.show))
    if(el.matches('button'))el.scrollIntoView({block:'nearest',inline:'nearest'})
  })
  all('[data-step]').forEach(el=>el.onclick=()=>show(index+Number(el.dataset.step)))
  $('[data-tour]').onclick=e=>{e.preventDefault();show(0);enlarge(true)}
  preview.onclick=()=>enlarge(false)
  device.onclick=()=>{playing=false;phone=!phone;lightbox()}
  auto.onclick=()=>{playing=!playing;renderTimer()}
  viewer.onclose=()=>{playing=false;renderTimer()}
  document.addEventListener('visibilitychange',()=>{if(viewer.open)renderTimer()})
  viewer.addEventListener('keydown',e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1))}
  })
  for(const dialog of all('dialog')){
    $('.dismiss',dialog).onclick=()=>dialog.close()
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return
      const box=dialog.getBoundingClientRect()
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close()
    })
  }
  let startX,startY
  const frame=$('.frame')
  frame.ontouchstart=e=>{startX=e.touches[0].clientX;startY=e.touches[0].clientY}
  frame.ontouchend=e=>{
    const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY
    if(Math.abs(dx)>54 && Math.abs(dx)>1.3*Math.abs(dy))show(index+(dx<0?1:-1))
  }
  const give=$('#give')
  $('#estado-apoyo').hidden=true
  function openCoffee(destination){
    give.onclick=null
    for (const a of [give,$('.cup-link')]){
      a.href=destination
      a.target='_blank'
      a.rel='noopener noreferrer'
    }
  }
  if(coffee)openCoffee(coffee)
  else{
    give.onclick=e=>{e.preventDefault();$('#tip').showModal()}
    if(repo){
      const stars=$('#tip .button')
      stars.href=repo
      localize(()=>{stars.textContent=t('Dar una estrella en GitHub','Star Neko on GitHub')})
      stars.target='_blank'
      stars.rel='noopener noreferrer'
    }
    if(home&&repo&&new URL(home).origin===location.origin&&new URL(repo).hostname==='github.com'){
      const login=new URL(repo).pathname.split('/')[1]
      fetch('/apoyo.json',{credentials:'omit',signal:AbortSignal.timeout(5500)})
        .then(r=>r.ok?r.json():null)
        .then(data=>{if(data?.coffee==='https://github.com/sponsors/'+login)openCoffee(data.coffee)})
        .catch(()=>{})
    }
  }
  window.nekoMacGuide?.({config,deviceIsPhone,t,localize,chooseLanguage})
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
  if (location.hash==='#iphone') $('#iphone details').open=true

  const header=document.querySelector('#header'),rail=document.querySelector('.rail')
  const quiet=matchMedia('(prefers-reduced-motion:reduce)')
  if(!rail)return
  let scheduled=false
  const travel=()=>{
    scheduled=false
    header.classList.toggle('scrolled',scrollY>24)
    rail.style.setProperty('--train',quiet.matches?'0':Math.round(-Math.min(scrollY,innerHeight)*1.28)+'px')
  }
  travel()
  window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(travel)}},{passive:true})
  quiet.addEventListener('change',travel)
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting){
        e.target.classList.add('just-in')
        e.target.addEventListener('animationend',()=>e.target.classList.remove('just-in'),{once:true})
        observer.unobserve(e.target)
      }
    },{threshold:.06})
    document.querySelectorAll('.concert,.sticker-stage,.platforms article,.source>div,.coffee-copy,.gallery-copy').forEach(e=>observer.observe(e))
  }
  const shift=document.querySelector('#shift')
  function updateSceneLabel(){
    const night=document.querySelector('.hero').classList.contains('night-on')
    shift.setAttribute('aria-pressed',String(night))
    shift.title=night?t('Ver la portada de día','Switch to the day scene'):t('Ver la portada de noche','Switch to the night scene')
    shift.setAttribute('aria-label',shift.title)
  }
  localize(updateSceneLabel)
  shift.onclick=()=>{
    document.querySelector('.hero').classList.toggle('night-on')
    updateSceneLabel()
    if(!quiet.matches&&shift.animate){
      shift.animate([{rotate:'0deg'},{rotate:'360deg'}],{duration:670,easing:'cubic-bezier(.2,.84,.35,1)'})
      document.querySelector('.wind').animate([{opacity:0,strokeDashoffset:'300'},{opacity:.7,offset:.2},{opacity:0,strokeDashoffset:'-1060'}],{duration:920})
    }
  }
  const burst=document.querySelector('#burst')
  let turn=0
  for(const button of document.querySelectorAll('[data-sticker]')){
    button.onclick=()=>{
      const photo=button.querySelector('img'),cat=burst.querySelector('img')
      burst.querySelectorAll('.pop').forEach(el=>el.remove())
      const reduced=quiet.matches||!cat.animate
      if(!reduced)cat.animate([{rotate:'0deg'},{rotate:++turn%2?'6deg':'-6deg',scale:1.06},{rotate:'0deg'}],{duration:425,easing:'ease-out'})
      for(let i=0;i<(reduced?1:7);i++){
        const icon=photo.cloneNode()
        icon.className='pop'
        icon.setAttribute('aria-hidden','true')
        burst.append(icon)
        if(reduced){setTimeout(()=>icon.remove(),1250);break}
        const dx=(i-3)*96,dy=-175-(i%2)*90
        const motion=icon.animate([
          {opacity:0,transform:'scale(.25)'},{opacity:1,offset:.15},
          {transform:'translate('+dx+'%, '+dy+'%) rotate('+(i-3)*16+'deg) scale('+(i===3?1.7:1)+')',opacity:1,offset:.7},
          {transform:'translate('+dx*1.18+'%, '+(dy-50)+'%) scale(.61)',opacity:0}],
          {duration:920,delay:i*24,fill:'both',easing:'ease-out'})
        motion.onfinish=()=>icon.remove()
      }
    }
  }
})()
