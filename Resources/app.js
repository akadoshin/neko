;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const $ = (selector, parent=document) => parent.querySelector(selector)
  const $$ = (selector, parent=document) => [...parent.querySelectorAll(selector)]
  const el = (tag, cls='', text='') => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text) node.textContent = text
    return node
  }
  const settle = node => {
    const done = () => node.classList.add('settled')
    if (document.hidden || !document.hasFocus() || reduce()) done()
    else setTimeout(done,900)
  }
  const icon = globalThis.nekoIcon
  const usage=globalThis.NekoUsage
  const CR = globalThis.NekoCrunch
  const cinema=globalThis.NekoCinema
  const standalone=item=>cinema.solo(cinema.format(item))
  const withFormat=(item,show,kind=cinema.format(show))=>{
    const row={...item,presentation:kind,type:show.type||item.type,year:show.year||item.year,total:show.total||item.total}
    const runtime=[show.runtime,show.duration,item.runtime].find(value=>typeof value==='string'&&Catalog.runtimeMinutes(value))
    if(runtime)row.runtime=runtime
    if(NekoTaste.allowed(show)){
      if(!row.genres?.length&&show.genres?.length)row.genres=show.genres
      row.studio ||= show.studio
      row.themes=NekoTaste.subjects(show)
    }
    if(cinema.solo(kind)){row.next='';row.prev=''}
    return row
  }
  const post = (action,value='') => window.webkit.messageHandlers.neko.postMessage({action,value,session:globalThis.nekoSession,profileID:globalThis.profileBook?.active})
  const btn = (cls, label, action, symbol='', size=21, visible=true) => {
    const b = el('button',cls)
    b.type='button'
    b.setAttribute('aria-label',label)
    if (symbol) b.append(icon(symbol,size))
    if (visible) b.append(el('span','',label))
    else b.title = label
    b.addEventListener('click',action)
    return b
  }
  const isHL = item => item?.source==='hl'||item?.source==='ht'
  const channel = item => item?.source==='yt'
  const labelOf=item=>isHL(item)?'Anime · +18':prettify(item.type)||'Anime'
  const official = item => item?.source==='official'
  const origin = item => official(item)?'official':['jk','av','tio','hl','ht','yt','local'].includes(item?.source)?item.source:'jk'
  const identity = item => origin(item)+':'+item?.slug
  const same = (a,b) => identity(a)===identity(b)
  const channelLanguage=new Map(), extensions=new Map()
  let showArtwork=false
  const sameShow=(a,b)=>Catalog.equivalent(a,b)||!!(a?.slug&&b?.slug&&isHL(a)===isHL(b)&&
    (!a.year||!b.year||String(a.year)===String(b.year))&&
    (a.editions?.includes(identity(b))||b.editions?.includes(identity(a))))
  const extension=(item,n)=>extensions.get(identity(item))?.find(ep=>String(ep.number)===String(n))
  const completed=h=>!!h&&(h.completed===true||h.duration>0&&!h.restart&&h.seconds>=Math.max(h.duration-12,h.duration*.85))
  const remember = item => isHL(item)?state.rememberHL:state.remember
  const pic = (src, alt='', lazy=true, fallback='') => {
    const img = el('img')
    img.alt=alt
    img.draggable=false
    img.decoding='async'
    if(lazy)img.loading='lazy'
    const assign=url=>{
      if(!url)return
      if(/^https:\/\/(?:cdn\.hentaila\.com|hentai\.tv)\//.test(url)){
        img.dataset.private=url
        if(!showArtwork)return
      }
      img.src=url
    }
    const unavailable=()=>{
      if(img.dataset.private&&!showArtwork)return
      if(fallback&&fallback!==img.getAttribute('src')&&fallback!==img.src){const target=fallback;fallback='';assign(target)}
      else {
        const holder=img.parentElement
        if(holder?.matches('.frame,.nh-jacket')&&!img.dataset.private){
          const mark=icon('mascot',44)
          mark.classList.add('art-unavailable')
          img.replaceWith(mark)
        }else img.remove()
      }
    }
    img.addEventListener('load',()=>{
      if(img.naturalWidth<3||img.naturalHeight<3)return unavailable()
      img.classList.add('shown')
    })
    img.addEventListener('error',unavailable)
    if(src||fallback)assign(src||fallback)
    else queueMicrotask(unavailable)
    return img
  }
  const main = $('#main'), overlays=$('#overlays'), bar=$('#bar'), query=$('#query')
  const {pathOK}=NekoLibrary
  let journal,account,agent,tasks,presence,premieres
  const shelf=NekoLibrary.open()
  const {state}=shelf
  let beforeSearch=null
  let route = 'home', revision = 0, undo = [], data, popup=null
  let settings=null, detail=null, player=null, closeMovie=null, playing=null, picked=null
  let stopAfterEpisode=false,pausePending=false,localLease=''
  let sceneCopy=null
  let copies=[],downloadJobs=[],preferLocal=false,hasLocalProgress=false
  // A download from an earlier version might be a trailer.
  // Keep it in Downloads for the person who chose it, without replacing the episode.
  const compatibleCopy=(file,item=file)=>file.source==='local'||!Number.isFinite(file.duration)||
    !NekoStandby.wrong({readyState:1,duration:file.duration},NekoStandby.bounds(file,item))
  const copyOf=(item,n=item?.number)=>copies.find(f=>f.source===origin(item)&&f.slug===item?.slug&&
    f.number===String(n)&&compatibleCopy(f,item))
  const localNeighbor=(item,n)=>copyOf(item,n)?.number||''
  const copyTitle=()=>copies.length?uiText('Descargas · ')+copies.length:uiText('Descargas')
  globalThis.nekoOffline=packet=>{
    if(packet?.kind==='cleanupWarning')return alertUser(globalThis.NekoLocale?.english?
      'Some downloads could not be removed. Check storage permissions and try again.':
      'Quedaron descargas sin borrar. Revisa los permisos de almacenamiento e inténtalo de nuevo.')
    if(packet?.kind==='index'&&Array.isArray(packet.items)){
      copies=packet.items.filter(i=>i?.id&&pathOK(i)&&typeof i.number==='string')
      preferLocal=packet.prefer===true
      hasLocalProgress=packet.hasProgress===true
      const clear=document.querySelector('.clear-history')
      if(clear)clear.disabled=!hasLocalProgress&&!state.history.length&&!shelf.hasProgress()
      const label=document.querySelector('.nf-downloads strong')
      if(label)label.textContent=copyTitle()
    }
    if(packet?.kind==='index'||packet?.kind==='jobs'){
      downloadJobs=Array.isArray(packet.jobs)?packet.jobs.filter(job=>pathOK(job)&&typeof job.number==='string'):[]
      detail?.syncDownloads?.()
    }
    if(packet?.kind==='play'&&packet.item?.id&&pathOK(packet.item)&&
       /^neko-media:\/\/video\/[0-9a-f-]{36}\.(mp4|mov|m4v)$/i.test(packet.url)&&
       copies.some(i=>i.id===packet.item.id&&i.slug===packet.item.slug&&i.source===packet.item.source&&i.number===packet.item.number)){
      const pickedScene=sceneCopy;sceneCopy=null
      playItem(pickedScene?.id===packet.item.id?{...packet.item,jumpTime:pickedScene.at}:packet.item,null,!!packet.restart,{id:packet.item.id,url:packet.url,lease:packet.lease})
    }
  }
  let roomItem=null
  let duoHolding=false,duoTicket='',duoIdentity='',duoLoad=0
  function deskTitle(row){
    if(!NekoPlatforms.safe(row))return {title:uiText('Vídeo privado'),label:''}
    return {title:String(row.title||'Neko').slice(0,180),label:standalone(row)?cinema.title(row):cinema.part(row,true)}
  }
  function finishTimer(){
    globalThis.nekoTogether?.ended()
    if(!stopAfterEpisode)return
    stopAfterEpisode=false
    post('sleepDone')
  }
  let featured=null, heroIndex=0, timeline=null, dismissNotice, autocomplete
  let params={}, full=false, changeSlide=null, spotlight=null
  let lastFocus=null, firstPaint=true, selecting=null
  const reserve=NekoStandby.create(overlays)
  function clearPreparations(){
    reserve.clear()
    NekoPlan.clear()
  }
  // An explicit one-episode vote never changes the profile's autoplay
  // preference. Mika's current viewing limits still apply to either path.
  const autoNext=(item,manual=false)=>{
    const normal=!standalone(item)&&(manual===true||(isHL(item)?state.autoNextHL:state.autoNext))
    return globalThis.NekoMikaWatch?.allows(item,normal)??normal
  }
  const persist = (reuse=false) => {post('persist',shelf.encode(reuse===true));account?.changed(); if(!player)syncResume()}
  const saved = item => state.saved.some(entry=>sameShow(entry,item))
  const watched = item => remember(item) && (item.number?shelf.episodes(item.number):state.history).find(h=>sameShow(h,item)&&(h.seconds>0||h.completed))
  const validProgress=h=>h.completed===true||h.duration>0&&(h.seconds>=2||h.restart===true)
  function preferred(item){
    if(!remember(item))return null
    const last=state.history.find(h=>sameShow(h,item)&&validProgress(h))
    if(!last)return null
    let current=last
    if(standalone(item)||standalone(current))return completed(last)?null:last
    while(completed(current)){
      const next=String(extension(item,+current.number+1)?.number||current.next||'')
      if(!/^\d+(\.\d+)?$/.test(next)||!(+next>+current.number))return null
      if(isHL(item)&&item.entries&&!item.entries.some(ep=>String(ep.number)===next))return null
      const verified=current.following?.number===next&&sameShow(current,current.following)?current.following:null
      current=shelf.episodes(next).find(h=>sameShow(h,item)&&validProgress(h))
      if(!current){
        const target=extension(item,next)||verified||{...pack(item),number:next,image:cover(item),next:'',prev:''}
        return {...target,advance:true}
      }
    }
    return current
  }
  function continuing(){
    const seen=[],list=[]
    for(const item of state.history){
      if(!validProgress(item)||!remember(item)||official(item))continue
      if(seen.some(old=>sameShow(old,item)))continue
      seen.push(item)
      if(item.dismissed||item.restart)continue
      const next=preferred(item)
      if(next&&!next.restart)list.push(next)
    }
    return list
  }
  const reduce = () => !state.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const syncMotion = () => {
    const quiet=reduce()
    document.documentElement.classList.toggle('still',quiet)
    if(quiet){
      stopTimeline()
      for(const animation of main.getAnimations({subtree:true})){
        if(!(animation instanceof CSSAnimation||animation instanceof CSSTransition))animation.cancel()
      }
    }
  }
  const pack = item => {
    const obj = {}
    if(item.adult||item.isAdult||!NekoPlatforms.safe(item))obj.isAdult=true
    if(official(item)){
      const url=CR.checkedURL(item.crURL)
      if(url)obj.crURL=url
      if(channelLink(item.videoURL))obj.videoURL=item.videoURL
      if(item.aliases?.length)obj.synonyms=obj.aliases=item.aliases.slice(0,2)
    }
    if(Array.isArray(item.editions))obj.editions=item.editions.slice(0,5)
    if(Array.isArray(item.genres))obj.genres=[...new Set(item.genres.slice(0,32).map(s=>NekoTaste.genre(s)||String(s).slice(0,64)))].slice(0,12)
    if(NekoTaste.allowed(item)){
      const themes=NekoTaste.subjects(item)
      if(themes.length)obj.themes=themes
      const sports=NekoTaste.sportsOf?.(item)
      if(sports?.length)obj.sports=sports
    }
    if(item.premiereDate||item.airAt)Object.assign(obj,globalThis.NekoPremieres?.fields(item))
    if(item.studio)obj.studio=String(item.studio).slice(0,120)
    if(item.runtime||typeof item.duration==='string')obj.runtime=String(item.runtime||item.duration).slice(0,60)
    for (const key of ['source','slug','number','image','poster','title','type','presentation','status','year','id','service','total','next','prev']) {
      if (item[key]) obj[key]=String(item[key]).slice(0,425)
    }
    return obj
  }
  const historyRecord=item=>{
    const current=pack(item)
    if(standalone(item)){delete current.next;delete current.prev;return current}
    const next=extension(item,+item.number+1)
    if(next&&sameShow(item,next)){
      current.next=String(next.number)
      current.following=pack(next)
    }
    return current
  }
  const cover = item => item.poster || (origin(item)!=='jk' ? '' : 'https://cdn.jkdesa.com/assets/images/animes/image/'+item.slug+'.jpg')
  const localizedFormats=new Map([['MOVIE',uiText('Película')],['TV',uiText('Serie')],['TV_SHORT',uiText('Serie corta')],['SPECIAL',uiText('Especial')]])
  const prettify = str => uiText((localizedFormats.get(str)||str||'').replace(/\bemision\b/ig,uiText('emisión')).replace(/Pelicula/ig,uiText('Película')).replace(/^Accion$/,'Acción').replace(/^Fantasia$/,'Fantasía').replace(/^Comico$/,uiText('Cómico')).replace(/^Romantico$/,uiText('Romántico')))
  const timeLeft = h => Math.max(1,Math.ceil((h.duration-h.seconds)/60))
  const waiting = () => {
    const n=el('div','busy')
    n.setAttribute('role','status')
    n.setAttribute('aria-label',uiText('Cargando'))
    n.append(icon('loading',52))
    return n
  }
  function showNotice(text,action){
    dismissNotice?.()
    const n=$('#notice')
    const duration=action?.duration??(action?6400:2350)
    let timer,started,remaining=duration,hovering=false
    const hide=()=>{
      if(dismissNotice!==hide)return
      clearTimeout(timer)
      dismissNotice=null
      n.onfocusin=n.onfocusout=n.onpointerenter=n.onpointerleave=null
      n.classList.remove('visible','paused')
      n.querySelector('button')?.remove()
    }
    dismissNotice=hide
    const clock=()=>{
      if(dismissNotice!==hide)return
      if(timer){
        clearTimeout(timer)
        remaining-=performance.now()-started
        timer=null
      }
      const paused=hovering||n.contains(document.activeElement)
      n.classList.toggle('paused',paused)
      if(!paused){
        started=performance.now()
        timer=setTimeout(hide,remaining)
      }
    }
    n.style.setProperty('--notice-duration',duration+'ms')
    n.replaceChildren(icon('mascot',25),el('span','notice-message',text))
    if(action){
      const owner=globalThis.profileBook?.active
      const button=btn('nc-now',action.label,()=>{
        if(dismissNotice!==hide)return
        hide()
        if(owner===globalThis.profileBook?.active)action.run()
      })
      n.append(button)
      n.onpointerenter=e=>{if(e.pointerType==='mouse'){hovering=true;clock()}}
      n.onpointerleave=()=>{hovering=false;clock()}
      n.onfocusin=clock
      n.onfocusout=()=>queueMicrotask(clock)
    }
    n.classList.add('visible')
    clock()
  }
  const alertUser=(text,organize)=>showNotice(text,organize?.slug&&organize.title?{
    label:globalThis.NekoLocale?.english?'Organize':'Organizar',run:()=>collections.choose(organize)
  }:null)
  let studio,returnStudio=''
  const reloadHomeRows=()=> {
    if(route!=='home'||!data)return
    const zone=$('.resumeZone')
    if(!zone)return
    const old=$('.strip',zone)
    const scroll=old?.scrollLeft||0
    old?.release()
    zone.replaceChildren()
    if (state.remember||state.rememberHL) {
      const recent=continuing()
      if (recent.length) {
        zone.append(rail(uiText('Seguir viendo'),recent,'continue'))
        const fresh=$('.strip',zone)
        fresh.scrollLeft=scroll
        fresh.updateEdges()
      }
    }
    presence?.home(zone)
    agent?.refresh()
  }
  function selectCollection(id,feedback=''){
    Object.assign(params,{collection:id,savedFilter:'all',savedText:''})
    main.scrollTop=0
    library(true,feedback)
    const focus=$(feedback?'.favorites .status button':'.nc-switcher')
    focus?.focus({preventScroll:true})
    if(feedback)focus?.scrollIntoView({block:'nearest',behavior:'instant'})
  }
  const collections=NekoCollections.connect({
    state,btn,el,icon,pack,pic,cover,sameShow,notice:alertUser,
    pool:()=>[...(state.remember?state.history.slice(0,75):[]),...(data?.recent||[]),...(data?.top||[]),
      ...(globalThis.NekoExplore?.index()||[])].filter(NekoShortlist.safe),
    commit:(id,feedback)=>{
      persist()
      syncSaved()
      if(route==='saved'){
        if(id!==undefined)selectCollection(id,feedback)
        else library()
      }else surface?.profileChanged?.()
      if(state.learning){
        if(studio?.active||detail)needsHome=true
        else refreshPersonal()
      }
    }
  })
  function syncSaved() {
    premieres?.render();void premieres?.scan()
    for(const n of $$('.ns-save'))n.update?.()
    for (const n of $$('[data-save]')) {
      if(n.refreshList){n.refreshList();continue}
      const active=saved(n.record)
      const label = active ? uiText('Quitar de Mi lista'):uiText('Añadir a Mi lista')
      n.classList.toggle('added',active)
      n.setAttribute('aria-label',label)
      n.title=label
      n.setAttribute('aria-pressed',String(active))
      n.replaceChildren(icon(active?'inList':'addList',+n.dataset.size))
    }
  }
  function resolveBookmark(item,show) {
    const index=state.saved.findIndex(row=>sameShow(row,item))
    if(index<0)return
    const existing=state.saved.find(row=>sameShow(row,show))
    const entry=existing||pack(show)
    // Preserve the source marker when moving from a saved link to an internal edition.
    const previous=Array.isArray(entry.legacyBookmarks)?entry.legacyBookmarks:[]
    entry.legacyBookmarks=[...previous,state.saved[index]]
    collections.remap([state.saved[index]],entry)
    if(existing)state.saved.splice(index,1)
    else state.saved[index]=entry
    if(same(lastFocus?.card,item))lastFocus.card=entry
    persist()
    syncSaved()
    if(route==='saved')library()
  }
  function toggle(item,confirmed=false) {
    if (!item) return
    if (saved(item)) {
      if(!confirmed)return collections.remove(item,()=>toggle(item,true))
      const removed=state.saved.filter(row=>sameShow(row,item))
      collections.remap(removed)
      state.saved = state.saved.filter(row=>!sameShow(row,item))
      alertUser(uiText('Se quitó de Mi lista'))
    } else {
      state.saved.unshift(pack(item))
      usage?.hit('saves')
      alertUser(uiText('Añadido a Mi lista'),item)
    }
    persist()
    syncSaved()
    if(route==='saved')library()
    else surface?.profileChanged?.()
    if(state.learning&&NekoTaste.allowed(item)){
      if(studio?.active||detail)needsHome=true
      else refreshPersonal()
    }
  }
  function saveButton(item, sz=23) {
    const active=saved(item)
    const b=btn('circle save'+(active?' added':''),active?uiText('Quitar de Mi lista'):uiText('Añadir a Mi lista'),()=>toggle(item),active?'inList':'addList',sz,false)
    setSource(b,item)
    b.record=item
    b.dataset.save=item.slug
    b.dataset.size=sz
    b.setAttribute('aria-pressed',String(active))
    return b
  }
  function detailSave(item){
    const b=btn('action save nc-save','',()=>collections.choose(item))
    if(!globalThis.nekoPhone)b.setAttribute('aria-haspopup','dialog')
    b.dataset.save=item.slug
    b.record=item
    b.refreshList=()=>{
      const active=saved(item)
      const label=globalThis.NekoLocale?.english?(active?'Saved':'Save'):(active?'Guardado':'Guardar')
      b.classList.toggle('added',active)
      b.setAttribute('aria-pressed',String(active))
      b.setAttribute('aria-label',label+(globalThis.NekoLocale?.english?' · Manage lists':' · Organizar listas'))
      b.replaceChildren(icon(active?'inList':'addList',19),el('span','',label),icon('down',13))
    }
    b.refreshList()
    return b
  }
  function cleanOverlays() {
    closeQuick()
    cancelPick()
    hideMenu()
    if(settings) { settings.remove(); settings=null; $('#profile').setAttribute('aria-expanded','false');surface?.schedule?.() }
  }
  function openItem(item,mode) {
    if (['wide','continue'].includes(mode) && item.number) playItem(item)
    else details(item)
  }
  function markProgress(frame,entry) {
    let progress=$('.progress',frame)
    if(!entry?.duration&&!entry?.completed){progress?.remove();return}
    if(!progress){
      progress=el('span','progress')
      progress.append(el('span'))
      frame.append(progress)
    }
    progress.firstChild.style.width=(completed(entry)?100:Math.min(100,100*entry.seconds/entry.duration))+'%'
  }
  function syncProgress(){
    $('.nk-ranking',main)?.refreshPlayback?.()
    if(route==='saved')surface?.profileChanged?.()
    for(const tile of $$('.tile',main)){
      tile.refreshMark?.()
      if(tile.progressItem)markProgress($('.frame',tile),watched(tile.progressItem))
    }
  }
  // Anchor one visible card to the cover without changing the row's virtual width.
  let quickTarget,quickSerial=0,quickDelay,hoverCandidate,restingPoint
  function cancelPreview(){
    clearTimeout(quickDelay)
    hoverCandidate=null
  }
  function closeQuick(){
    cancelPreview()
    const node=quickTarget
    if(!node)return
    quickTarget=null
    node.classList.remove('nh-show')
    $('.hit',node).setAttribute('aria-expanded','false')
    const panel=$('.nh-quick',node)
    if(panel?.hidePopover&&panel.matches(':popover-open'))panel.hidePopover()
  }
  function releasePreview(){
    const node=quickTarget
    if(node&&$('.nh-quick',node).contains(document.activeElement))$('.hit',node).focus({preventScroll:true})
    closeQuick()
  }
  function resumeHover(event){
    if(!restingPoint)return true
    if(Math.hypot(event.clientX-restingPoint.x,event.clientY-restingPoint.y)<5)return false
    restingPoint=null
    return true
  }
  // Removing a row can move another card under the same stationary pointer.
  main.addEventListener('pointerdown',event=>{
    if(route!=='home'||event.pointerType!=='mouse')return
    restingPoint={x:event.clientX,y:event.clientY}
    cancelPreview()
  },{capture:true,passive:true})
  main.addEventListener('wheel',event=>{
    if(route!=='home'||event.defaultPrevented||event.ctrlKey||event.metaKey||!(event.deltaX||event.deltaY))return
    restingPoint={x:event.clientX,y:event.clientY}
    releasePreview()
  },{passive:true,capture:true})
  // Top-layer popovers do not chain scrolling to their ancestors.
  // Forward only the gesture received on the card. Preserve native momentum elsewhere.
  function scrollPreview(event){
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||!(event.deltaX||event.deltaY))return
    const row=event.currentTarget.closest('.strip')
    const sideways=row&&(event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))
    const target=sideways?row:main
    const amount=sideways?(event.shiftKey&&Math.abs(event.deltaY)>Math.abs(event.deltaX)?event.deltaY:event.deltaX):event.deltaY
    const step=event.deltaMode===1?parseFloat(getComputedStyle(target).fontSize):
      event.deltaMode===2?(sideways?target.clientWidth:target.clientHeight):1
    if(event.cancelable)event.preventDefault()
    target.scrollBy({left:sideways?amount*step:0,top:sideways?0:amount*step,behavior:'instant'})
  }
  function quickCard(node,item,tools){
    const panel=el('div','nh-quick')
    const hit=$('.hit',node)
    panel.setAttribute('role','group')
    panel.setAttribute('aria-label',item.title)
    panel.id='quick-'+(++quickSerial)
    hit.setAttribute('aria-controls',panel.id)
    hit.setAttribute('aria-expanded','false')
    if(panel.showPopover)panel.setAttribute('popover','manual')
    const jacket=btn('nh-jacket',item.title,()=>details(item),'',0,false)
    const body=el('div','nh-quick-info')
    const head=el('div','nh-quick-meta')
    const title=btn('nh-quick-title',item.title,()=>details(item),'',0,false)
    title.textContent=item.title
    title.tabIndex=jacket.tabIndex=-1
    tools.prepend(tools.children[1])
    const tags=el('div','nh-quick-tags')
    const why=el('p')
    const more=btn('circle',uiText('Ficha de ')+item.title,()=>details(item),'info',18,false)
    const vote=(key,glyph,label)=>{
      const button=btn('circle',label+' · '+item.title,()=>{
        if(node.contains(document.activeElement))hit.focus({preventScroll:true})
        closeQuick()
        studio.vote(item,key)
        studio.flush()
        alertUser(key==='likes'?uiText('En tus favoritos'):uiText('Oculto de las recomendaciones · Puedes deshacerlo en Mis gustos'))
      },glyph,18,false)
      button.dataset.vote=key
      return button
    }
    tools.append(vote('likes','heart',uiText('Me gusta')),vote('dislikes','eyeOff',uiText('No me interesa')),more)
    body.append(head,title,tags,why,tools)
    panel.append(jacket,body)
    node.append(panel)
    let filled=false
    function hydrate(){
      filled=true
      const info=NekoHome.describe(item)
      const img=$('.frame img',hit)
      const source=img?.currentSrc||img?.src||cover(info)||info.image
      if(source){
        const art=pic(source,'',false,info.image)
        if(img?.complete&&img.naturalWidth)art.classList.add('shown')
        jacket.append(art)
        const wash=pic(source,'',false)
        wash.className='nh-wash'
        panel.prepend(wash)
      }else jacket.append(icon('mascot',48))
      const meta=[prettify(info.type)||'Anime',info.year,
        !standalone(info)&&Number(info.total)>0?info.total+(Number(info.total)===1?uiText(' episodio'):uiText(' episodios')):info.runtime].filter(Boolean)
      const score=Number(info.reception?.score)
      if(score>0&&score<=10){
        const rating=el('span','nh-note',score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','))
        rating.prepend(icon('fullStar',14))
        rating.title=info.reception.label||uiText('Valoración de referencia sobre diez')
        head.append(rating)
      }
      head.append(el('span','',meta.join(' · ')))
      tags.textContent=NekoShortlist.genres(info).slice(0,3).map(uiText).join(' · ')
      if(info.recommendationReason){
        why.textContent=info.recommendationReason
        why.prepend(icon('glint',15))
      }else if(info.summary)why.textContent=info.summary
      else why.textContent=[info.studio,...(info.themes||[]).slice(0,2)].filter(Boolean).join(' · ')
    }
    node.placeQuick=()=>{
      const rect=$('.frame',hit).getBoundingClientRect()
      const w=panel.offsetWidth,h=panel.offsetHeight
      const top=bar.offsetHeight+6
      const leftward=rect.left+w>innerWidth-12
      const x=Math.max(12,Math.min(innerWidth-w-12,leftward?rect.right-w+6:rect.left-6))
      const y=Math.max(top,Math.min(innerHeight-h-12,rect.top+(rect.height-h)*.5))
      node.classList.toggle('nh-left',leftward)
      if(!panel.showPopover){
        const origin=node.getBoundingClientRect()
        panel.style.left=x-origin.left+'px'
        panel.style.top='0'
      }else{
        panel.style.left=Math.round(x)+'px'
        panel.style.top=Math.round(y)+'px'
      }
    }
    node.hideQuick=()=>{if(quickTarget===node)releasePreview()}
    node.showQuick=()=>{
      if(!node.isConnected||main.inert||detail||player||settings||popup||selecting||studio.active||route!=='home'||quickTarget===node)return
      closeQuick()
      if(!filled)hydrate()
      quickTarget=node
      hit.setAttribute('aria-expanded','true')
      node.classList.add('nh-show')
      panel.showPopover?.()
      node.placeQuick()
    }
    panel.addEventListener('wheel',scrollPreview,{passive:false})
    const preview=event=>{
      if(event.pointerType==='touch'||event.buttons||!resumeHover(event)||quickTarget===node||hoverCandidate===node)return
      cancelPreview()
      hoverCandidate=node
      const y=main.scrollTop,left=node.parentElement.scrollLeft
      quickDelay=setTimeout(()=>{
        hoverCandidate=null
        if(!quickTarget?.contains(document.activeElement)&&main.scrollTop===y&&node.parentElement?.scrollLeft===left)node.showQuick()
      },300)
    }
    node.addEventListener('pointerenter',preview)
    node.addEventListener('pointermove',event=>{if(restingPoint)preview(event)})
    node.addEventListener('pointerleave',()=>{
      if(hoverCandidate===node)cancelPreview()
      if(quickTarget===node&&!node.matches(':has(:focus-visible)'))closeQuick()
    })
    node.addEventListener('focusin',e=>{
      if(e.target===hit&&hit.matches(':focus-visible'))node.showQuick()
    })
    node.addEventListener('focusout',e=>{
      if(quickTarget===node&&!node.contains(e.relatedTarget))closeQuick()
    })
    panel.addEventListener('keydown',e=>{
      if(!['ArrowUp','Escape'].includes(e.key))return
      e.preventDefault()
      e.stopPropagation()
      hit.focus({preventScroll:true})
      if(e.key==='Escape')closeQuick()
    })
    panel.addEventListener('click',e=>{
      if(e.target.closest('button:not(.save)'))closeQuick()
    },true)
  }
  function tile(item,mode='poster',index=0,deferImage=false) {
    const poster = ['poster','library','small'].includes(mode)
    const kind=cinema.format(item)
    const solo=cinema.solo(kind)
    const label=cinema.part(item)||cinema.title(item,kind)
    const title=item.title+(label?' · '+label:'')
    const node=el('article','tile '+mode)
    if(kind!=='series')node.dataset.presentation=kind
    const hit=btn('hit',title,()=>openItem(item,mode),'',0,false)
    hit.removeAttribute('title')
    setSource(node,item)
    if(solo||mode==='wide')node.progressItem=item
    setSource(hit,item)
    hit.dataset.slug=item.slug
    const frame=el('div','frame')
    const loadImage=()=>{
      delete node.loadImage
      const usePoster=poster||solo
      frame.prepend(pic(usePoster?cover(item)||item.image:item.image||cover(item),'',!deferImage&&index>=7,usePoster?item.image:cover(item)))
    }
    if(deferImage)node.loadImage=loadImage
    else loadImage()
    if(official(item)&&CR.checkedURL(item.crURL)){
      const flag=el('span','platform-flag roll-outside')
      flag.append(icon('external',16),el('b','','Crunchyroll'))
      frame.append(flag)
    }else if(poster&&mode!=='small'){
      const info=CR.lookup(item,state.region)
      if(info?.direct){
        const mark=el('span','roll-tag')
        mark.title=uiText('También en Crunchyroll · ')+CR.regions[state.region]+uiText(' · Temporada ')+info.season
        mark.append(icon('platforms',15),el('b','',(globalThis.NekoLocale?.english?'S':'T')+info.season))
        frame.append(mark)
        hit.setAttribute('aria-label',title+' · '+mark.title)
      }
    }
    if(route==='browse'&&mode==='poster'&&item.exploreMetric){
      const {kind,glyph,text,source}=item.exploreMetric
      const metric=el('span','ne-metric',text)
      metric.dataset.kind=kind
      if(source)metric.title=source
      metric.prepend(icon(glyph,14))
      metric.setAttribute('aria-hidden','true')
      frame.append(metric)
    }
    if(isHL(item)){
      const privateCard=el('div','private-card')
      privateCard.setAttribute('aria-hidden','true')
      privateCard.append(icon('mascot',86),el('strong','',item.title))
      frame.append(privateCard,el('span','rating','+18'))
    }
    if(poster&&kind!=='series'&&!official(item)){
      const badge=el('span','cinema-tag',cinema.title(item,kind))
      badge.prepend(icon('cinema',16))
      badge.setAttribute('aria-hidden','true')
      frame.append(badge)
      if(solo)markProgress(frame,watched(item))
    }
    if(!poster) {
      const tag=el('span','tag',kind==='series'?'Ep. '+item.number:label)
      if(solo)tag.prepend(icon('cinema',15))
      if(mode==='continue')tag.title=item.advance?uiText('Siguiente episodio'):timeLeft(item)+uiText(' min restantes')
      frame.append(tag)
      if (item.date) frame.title=item.date
      hit.dataset.number=item.number
      markProgress(frame,watched(item))
    }
    const text=el('div','tile-label')
    const name=el('span','tile-name',item.title)
    text.append(name)
    if(poster&&mode!=='small'){
      const caption=el('div','poster-caption')
      caption.setAttribute('aria-hidden','true')
      caption.append(el('strong','',item.title))
      const about=[item.year,prettify(item.type)].filter(Boolean).join(' · ')
      const why=item.recommendationReason
      if(why){
        caption.append(el('small','poster-why',why))
        hit.setAttribute('aria-description',why)
      }else if(about)caption.append(el('small','',about))
      frame.append(caption)
    }else if(!poster){
      let scrollName
      const stop=()=>{
        scrollName?.cancel()
        scrollName=null
        text.classList.remove('reading')
      }
      const reveal=()=>{
        if(scrollName)return
        const excess=name.scrollWidth-name.clientWidth
        if(excess<3)return
        hit.title=title
        if(reduce())return
        text.classList.add('reading')
        scrollName=name.animate([{transform:'translateX(0)'},{transform:'translateX(-'+(excess+1)+'px)'}],{
          duration:Math.max(1300,excess*26),delay:550,easing:'ease-in-out',fill:'forwards'
        })
      }
      node.addEventListener('pointerenter',reveal)
      node.addEventListener('pointerleave',stop)
      hit.addEventListener('focus',reveal)
      hit.addEventListener('blur',stop)
    }
    if (mode==='wide'||mode==='continue') {
      const point=el('span','cue')
      point.append(icon('play',13))
      frame.append(point)
    }
    if(mode==='continue'){
      hintResume(hit,()=>item)
      text.append(el('small','',item.advance?uiText('Siguiente · ')+label:label+' · '+timeLeft(item)+uiText(' min restantes')))
    }
    hit.append(frame,text)
    node.append(hit)
    if(mode==='library'){
      node.append(collections.organizeButton(item))
      const row=el('div','nf-mark')
      text.append(row)
      node.refreshMark=()=>{
        const next=preferred(item)
        const seen=watched(item)
        const label=next?(next.advance?uiText('Siguiente'):uiText('Continuar'))+(next.number&&!solo?' · Ep. '+next.number:''):
          seen&&completed(seen)?uiText('Visto'):(prettify(item.type)||'Anime')+(item.year?' · '+item.year:'')
        row.textContent=label
        row.classList.toggle('nf-active',!!next)
        if(next||seen&&completed(seen))row.prepend(icon(next?'history':'check',14))
        hit.setAttribute('aria-description',label)
        if(!solo)markProgress(frame,next)
      }
      node.refreshMark()
    }
    if(mode!=='small'){
      node.addEventListener('focusin',()=>spotlight=item)
      node.addEventListener('focusout',()=>{if(spotlight===item)spotlight=null})
    }
    if(mode!=='small'&&mode!=='library') {
      const tools=el('div','tile-actions')
      tools.append(saveButton(item,17))
      if(poster&&!official(item))tools.append(btn('circle',uiText('Reproducir'),()=>playItem(item),'play',16,false))
      else tools.append(btn('circle',solo?uiText('Ver ficha'):kind==='parts'?uiText('Ficha y partes'):uiText('Ficha y episodios'),()=>details(item),solo?'cinema':'episodes',17,false))
      if(mode==='continue') tools.append(btn('circle',uiText('Quitar de Seguir viendo'),()=>{
        const last=state.history.find(h=>sameShow(h,item)&&validProgress(h))
        if(!last)return
        const previousExit=last.leftAt
        last.dismissed=true
        const registered=state.learning&&remember(last)&&NekoTaste.registerExit(last,last.engaged)
        const exit=last.leftAt
        const restore=node.contains(document.activeElement)
        if(same(spotlight,item))spotlight=null
        persist()
        reloadHomeRows()
        if(restore){
          const focus=$('.resumeZone .strip')?.hitAt(index)||$('.issue-latest .hit')||$('.billboard .white')
          focus?.focus({preventScroll:true})
        }
        if(state.learning)refreshPersonal()
        releasePreview()
        showNotice(uiText('Se quitó de Seguir viendo. Tu progreso se conserva.'),{
          label:uiText('Deshacer'),run:()=>{
            if(!last.dismissed||!state.history.includes(last))return
            delete last.dismissed
            if(registered&&last.leftAt===exit){
              if(previousExit===undefined)delete last.leftAt
              else last.leftAt=previousExit
            }
            persist()
            reloadHomeRows()
            if(state.learning)refreshPersonal()
            if(restore&&route==='home'&&!detail&&!player){
              const strip=$('.resumeZone .strip'),at=strip?.indexOfCard(item)
              if(at>=0)strip.hitAt(at)?.focus({preventScroll:true})
            }
            alertUser(globalThis.NekoLocale?.english?'Restored to Continue Watching':'De vuelta en Seguir viendo')
          }
        })
      },'close',16,false))
      if(route==='home'&&poster&&!isHL(item)&&!official(item))quickCard(node,item,tools)
      else node.append(tools)
      hit.onkeydown=e=>{
        if(e.key==='Escape'&&node===quickTarget){e.preventDefault();e.stopPropagation();closeQuick();return}
        if(e.key==='ArrowDown'&&hit.closest('.grid.windowed'))return
        if(e.key!=='ArrowDown'&&e.key!=='ContextMenu')return
        e.preventDefault()
        node.showQuick?.()
        tools.firstChild.focus({preventScroll:true})
      }
      tools.onkeydown=e=>{
        if(e.key!=='Escape'&&e.key!=='ArrowUp')return
        e.preventDefault()
        e.stopPropagation()
        hit.focus({preventScroll:true})
        if(e.key==='Escape'&&node===quickTarget)closeQuick()
      }
    }
    return node
  }
  const railWindows=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(target.isConnected)target.setNear(isIntersecting)
  },{root:main,rootMargin:'150px 0px 180px'})
  const entrances = new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting||!target.isConnected)continue
      entrances.unobserve(target)
      target.setNear(true)
      if(document.hidden||!document.hasFocus()||reduce())continue
      const from=target.scrollLeft, to=from+target.clientWidth
      const cards=$$('.tile',target).filter(card=>card.offsetLeft<to&&card.offsetLeft+card.offsetWidth>from)
      for(const [i,card] of cards.entries()){
        card.animate([{opacity:.25,translate:'0 18px'},{opacity:1,translate:'0 0'}],{
          duration:480,delay:i*40,easing:'cubic-bezier(.18,.72,.25,1)',fill:'backwards'
        })
      }
    }
  },{root:main,rootMargin:'0px 0px -22px'})
  const railSizes = new ResizeObserver(entries=>{
    for(const {target} of entries)if(target.isConnected)target.updateEdges()
  })
  function releaseRows() {
    closeQuick()
    $('.nk-ranking',main)?.release()
    entrances.disconnect()
    railWindows.disconnect()
    railSizes.disconnect()
  }
  function editorialMetric(node,item,key){
    if(key==='rating'){
      const raw=Number(item.reception?.score)
      if(!raw||raw>10)return
      const score=el('span','nh-score',raw.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','))
      score.prepend(icon('fullStar',18))
      score.append(el('small','','/10'))
      score.title=item.reception?.label||uiText('Valoración de referencia')
      const label=$('.tile-label',node)
      label.prepend(score)
      label.append(el('span','nh-year',[item.year,prettify(item.type)].filter(Boolean).join(' · ')))
      const button=$('.hit',node)
      button.setAttribute('aria-label',button.getAttribute('aria-label')+' · '+score.textContent+' · '+score.title)
      return
    }
    const text=key==='short'&&item.total?item.total+' ep.':['classic','recent'].includes(key)?item.year:''
    if(!text)return
    const note=el('span','ne-metric',text)
    note.prepend(icon(key==='short'?'episodes':'year',13))
    $('.frame',node).append(note)
  }
  // One selection and one set of actions for the whole spread.
  function ranking(items,inNews=false,caption=''){
    const size=items.length, label=caption||'Top '+size
    const section=el('section',(inNews?'':'rail ')+'nk-ranking')
    const head=el('div','rail-head')
    const name=el('h2','',label)
    const emblem=el('span','nk-emblem')
    emblem.append(icon('mascot',30),icon('rank',16))
    name.prepend(emblem)
    head.append(name,el('i'))
    section.setAttribute('aria-label',label)
    const spread=el('div','nk-spread')
    const grid=el('div',(inNews?'grid':'strip')+' nk-grid')
    grid.setAttribute('role','list')
    grid.setAttribute('aria-label',uiText('Puestos de ')+label)
    const cols=size>5?Math.ceil(size/2):size
    grid.style.setProperty('--cols',Math.max(5,cols))
    if(size<=5)grid.classList.add('nk-line')
    const feature=el('div','nk-feature')
    const podium=el('div','nk-stage')
    const copy=el('div','nk-copy')
    const tools=el('div','nk-tools')
    feature.append(podium,copy)
    spread.append(grid,feature)
    section.append(head,spread)
    const buttons=[]
    const put=i=>String(i+1).padStart(2,'0')
    let current=-1,loaded=false,timer
    const pageParams=params
    const initial=Math.max(0,items.findIndex(item=>identity(item)===pageParams.rank))
    const live=el('span','nk-status')
    live.setAttribute('role','status')
    if(size>1){
      const turn=step=>{
        fill()
        select((current+step+size)%size)
        live.textContent=buttons[current].getAttribute('aria-label')
      }
      const controls=el('div','nk-turn')
      controls.append(btn('',uiText('Puesto anterior'),()=>turn(-1),'left',17,false),
        btn('',uiText('Puesto siguiente'),()=>turn(1),'right',17,false))
      head.append(controls,live)
    }
    section.addEventListener('focusin',()=>{if(current>=0)spotlight=items[current]})
    section.addEventListener('focusout',e=>{
      if(!section.contains(e.relatedTarget)&&spotlight===items[current])spotlight=null
    })
    function select(i){
      clearTimeout(timer)
      if(current===i||!items[i])return
      const item=items[i], info=NekoHome.describe(item)
      if(current>=0){
        buttons[current].removeAttribute('aria-current')
        buttons[current].tabIndex=-1
      }
      current=i
      pageParams.rank=identity(item)
      if(inNews)featured=item
      if(section.contains(document.activeElement))spotlight=item
      buttons[i].tabIndex=0
      buttons[i].setAttribute('aria-current','true')
      feature.dataset.slug=item.slug
      const art=btn('nk-print',uiText('Ver ficha de ')+item.title,()=>details(item),'',0,false)
      art.tabIndex=-1
      art.append(el('span','',item.title),pic(cover(item)||item.image,'',false,item.image))
      podium.replaceChildren(art)
      if(inNews){
        const tone=pic(cover(item)||item.image,'',false,item.image)
        tone.classList.add('nk-tone')
        $('.nk-tone',section)?.remove()
        section.prepend(tone)
      }
      const text=el('div','nk-text')
      const stamp=el('div','nk-place',uiText('Puesto ')+put(i))
      stamp.prepend(icon(i===0?'rank':'bolt',18))
      const title=el('h3','',item.title)
      title.title=item.title
      title.className=item.title.length>36?'nk-long':item.title.length>16?'nk-medium':''
      const facts=el('div','nk-facts')
      const score=Number(info.reception?.score)
      if(score>0&&score<=10){
        const rating=el('span','nk-score',score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','))
        rating.prepend(icon('fullStar',15))
        rating.title=uiText('Nota de referencia · ')+(info.reception.label||uiText('Índice de Neko'))
        facts.append(rating)
      }
      const count=!standalone(info)&&Number(info.total)>0?info.total+' ep.':info.runtime
      facts.append(el('span','',[prettify(info.type)||'Anime',info.year,count].filter(Boolean).join(' · ')))
      const genres=NekoShortlist.genres(info).slice(0,3).map(uiText)
      text.append(stamp,title,facts)
      if(genres.length)text.append(el('p','',genres.join(' · ')))
      if(inNews&&info.summary)text.append(el('p','nk-overview',info.summary))
      const open=btn('nk-info',uiText('Ver ficha de ')+item.title,()=>details(item),'info',20,false)
      const description=[...facts.children].map(n=>n.title?n.textContent+uiText(' de 10, ')+n.title:n.textContent)
      buttons[i].setAttribute('aria-description',[...description,...genres].join('. '))
      tools.replaceChildren(open,saveButton(item,20))
      section.refreshPlayback=null
      if(!official(item)){
        const start=btn('nk-start',uiText('Reproducir'),()=>playItem(preferred(item)||item),'play',17)
        hintResume(start,()=>preferred(item))
        section.refreshPlayback=()=>{
          const watch=preferred(item)
          const label=watch&&!watch.restart?(watch.advance?uiText('Siguiente'):uiText('Continuar')):uiText('Reproducir')
          $('span',start).textContent=label
          start.setAttribute('aria-label',label+' '+item.title)
        }
        section.refreshPlayback()
        tools.prepend(start)
      }
      copy.replaceChildren(text,tools)
    }
    function fill(){
      if(loaded)return
      loaded=true
      for(const [i,item] of items.entries()){
        const img=pic(cover(item)||item.image,'',false,item.image)
        buttons[i].prepend(img)
      }
      select(initial)
    }
    for(const [i,item] of items.entries()){
      const tile=setSource(el('article','tile nk-contender'),item)
      tile.dataset.railIndex=i
      tile.setAttribute('role','listitem')
      tile.setAttribute('aria-posinset',i+1)
      tile.setAttribute('aria-setsize',size)
      const button=setSource(btn('hit',uiText('Puesto ')+(i+1)+' · '+item.title,()=>{
        fill()
        select(i)
        details(item)
      },'',0,false),item)
      button.dataset.slug=item.slug
      button.tabIndex=i===initial?0:-1
      button.removeAttribute('title')
      button.append(el('span','tile-name',item.title),el('b','',put(i)))
      const hover=e=>{
        clearTimeout(timer)
        if(e.pointerType==='touch'||current===i)return
        timer=setTimeout(()=>{
          if(!section.isConnected||detail||settings||player||studio.active||feature.contains(document.activeElement))return
          fill()
          select(i)
        },125)
      }
      button.addEventListener('pointerenter',hover)
      button.addEventListener('pointermove',hover)
      button.addEventListener('pointerleave',()=>clearTimeout(timer))
      button.addEventListener('focus',()=>{fill();select(i)})
      buttons.push(button)
      tile.append(button)
      grid.append(tile)
    }
    grid.onkeydown=e=>{
      const i=buttons.indexOf(e.target)
      if(i<0||e.metaKey||e.ctrlKey||e.altKey)return
      const j=({ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-cols,ArrowDown:i<cols&&size>cols?Math.min(size-1,i+cols):i,Home:0,End:size-1})[e.key]
      if(!Number.isInteger(j))return
      e.preventDefault()
      e.stopPropagation()
      buttons[j]?.focus()
    }
    grid.setNear=near=>{if(near)fill()}
    grid.hitAt=i=>buttons[i]
    grid.indexOfCard=card=>items.findIndex(item=>same(item,card))
    if(inNews)fill()
    else railWindows.observe(grid)
    section.release=()=>{
      if(spotlight===items[current])spotlight=null
      clearTimeout(timer)
      railWindows.unobserve(grid)
    }
    return section
  }

  function rail(name,items,mode='wide',symbol='',shelf='') {
    const section=el('section','rail '+mode+'-rail')
    const key=['latest','recent','donghua','ovas','channels'].find(k=>data?.[k]===items)
    const head=el('div','rail-head')
    const label=el('h2','',name)
    label.prepend(icon(symbol||key||'history',26))
    head.append(label)
    if(key) {
      section.classList.add('issue-'+key)
      const more=btn('more-link',uiText('Ver todo'),()=>navigate('news',{section:key}))
      more.append(icon('right',14))
      head.append(more)
    }
    const strip=el('div','strip')
    strip.setAttribute('role','list')
    section.setAttribute('aria-label',name)
    if(mode==='continue'&&items.length<3)section.classList.add('compact')
    const last=items.length-1, cards=new Map()
    const reserve=el('span','rail-slot')
    reserve.setAttribute('aria-hidden','true')
    const fixed=i=>last<4||i===last||i<(key==='latest'||mode==='continue'?4:1)
    const make=i=>{
      const card=tile(items[i],mode,i,true)
      if(shelf)editorialMetric(card,items[i],shelf)
      card.dataset.railIndex=String(i)
      card.setAttribute('role','listitem')
      card.setAttribute('aria-posinset',String(i+1))
      card.setAttribute('aria-setsize',String(items.length))
      if(!showArtwork&&isHL(items[i])&&/^https:\/\/(?:cdn\.hentaila\.com|hentai\.tv)\//.test(mode==='wide'||mode==='continue'?items[i].image||cover(items[i]):cover(items[i])))card.loadImage?.()
      cards.set(i,card)
      return card
    }
    for(let i=0;i<=last;i++)strip.append(fixed(i)?make(i):reserve.cloneNode())
    function mount(i,load=true){
      if(i<0||i>last)return null
      if(!cards.has(i))strip.children[i].replaceWith(make(i))
      const card=cards.get(i)
      if(load)card.loadImage?.()
      return card
    }
    strip.hitAt=i=>last<0?null:$('.hit',mount(Math.max(0,Math.min(last,i))))
    strip.indexOfCard=item=>items.findIndex(row=>same(row,item)&&(!item.number||String(row.number)===String(item.number)))
    let near=false,step=0,pad=0,width=0,remaining=0
    function measure(){
      width=strip.clientWidth
      remaining=Math.max(0,strip.scrollWidth-width)
      pad=strip.firstElementChild?.offsetLeft||0
      step=last>0?(strip.lastElementChild.offsetLeft-pad)/last:width
    }
    function render(left,keep=false){
      if(!step||last<0)return
      const first=near?Math.max(0,Math.floor((left-pad)/step)-1):0
      const end=near?Math.min(last,Math.floor((left+width-pad)/step)+1):-1
      for(let i=first;i<=end;i++)mount(i)
      if(keep)return
      const active=document.activeElement?.closest('.tile')
      const focused=active?.parentElement===strip?Number(active.dataset.railIndex):-2
      for(const [i,card] of cards){
        if(fixed(i)||i>=first&&i<=end||Math.abs(i-focused)<=1||card.contains(lastFocus?.button||null))continue
        if(card===quickTarget)closeQuick()
        card.replaceWith(reserve.cloneNode())
        cards.delete(i)
      }
    }
    const go=left=>{
      left=Math.max(0,Math.min(remaining,left))
      const jump=reduce()||Math.abs(strip.scrollLeft-left)>width*2
      render(left,true)
      strip.scrollTo({left,behavior:jump?'instant':'smooth'})
    }
    const move=direction=>{
      if(last<1)return
      measure()
      if(step<=0)return
      const visible=Math.max(1,Math.floor((width-pad)/step))
      go((Math.round(strip.scrollLeft/step)+direction*visible)*step)
    }
    const arrows=el('div','rail-nav')
    const prev=btn('arrow rail-prev',uiText('Anteriores en ')+name,()=>move(-1),'left',18,false)
    const next=btn('arrow rail-next',uiText('Siguientes en ')+name,()=>move(1),'right',18,false)
    const meter=el('span','nf-meter')
    meter.setAttribute('aria-hidden','true')
    const marker=el('i')
    meter.append(marker)
    arrows.append(meter,prev,next)
    head.append(arrows)
    section.append(head,strip)
    const update=()=>{
      if(!width)measure()
      const left=strip.scrollLeft
      arrows.hidden=remaining<2
      prev.disabled=left<2
      next.disabled=left>=remaining-2
      if(remaining>1){
        const visible=Math.min(.8,Math.max(.14,width/(remaining+width)))
        const fraction=Math.max(0,Math.min(1,left/remaining))
        marker.style.width=(visible*100)+'%'
        marker.style.transform='translateX('+((1-visible)/visible*fraction*100)+'%)'
      }
      render(left)
      if(quickTarget?.parentNode===strip){
        if(quickTarget.contains(document.activeElement))quickTarget.placeQuick()
        else closeQuick()
      }
    }
    strip.updateEdges=()=>{measure();update()}
    strip.setNear=value=>{
      if(near===value)return
      near=value
      strip.updateEdges()
    }
    strip.release=()=>{
      if(quickTarget?.parentNode===strip)closeQuick()
      entrances.unobserve(strip)
      railWindows.unobserve(strip)
      railSizes.unobserve(strip)
    }
    strip.addEventListener('scroll',()=>{
      // A fast diagonal swipe can arrive before the vertical observer.
      // Mount the visible window in this frame, without warming hidden rows.
      if(!near&&strip.isConnected){
        const box=strip.getBoundingClientRect(),view=main.getBoundingClientRect()
        if(box.bottom>view.top&&box.top<view.bottom)return strip.setNear(true)
      }
      update()
    },{passive:true})
    strip.addEventListener('focusin',e=>{
      const card=e.target.closest('.tile')
      if(!card)return
      const i=Number(card.dataset.railIndex)
      mount(i)
      mount(i-1,false)
      mount(i+1,false)
    })
    strip.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
      const current=e.target.closest('.tile')
      if(!current)return
      const index=Number(current.dataset.railIndex)
      const i=({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:last})[e.key]
      e.preventDefault()
      if(i<0||i>last)return
      if(!width)measure()
      const item=mount(i)
      $('.hit',item).focus({preventScroll:true})
      item.showQuick?.()
      const x=item.offsetLeft-strip.scrollLeft
      if(x<pad-1||x+item.offsetWidth>width-pad+1){
        go(x<pad?item.offsetLeft-pad:item.offsetLeft+item.offsetWidth-width+pad)
      }
    })
    railSizes.observe(strip)
    railWindows.observe(strip)
    entrances.observe(strip)
    return section
  }

  function scenes(item) {
    const siblings=(data?.gallery||[]).filter(entry=>entry.image&&sameShow(entry,item))
    const wide=siblings[0]?.image||data?.featured.find(entry=>entry.image&&sameShow(entry,item))?.image
    return {color:wide,strip:siblings.find(entry=>entry.image!==wide)?.image||cover(item)}
  }
  const artFor = item => scenes(item).color
  const sceneCache=new Map()
  function paintArt(item) {
    const {color,strip}=scenes(item)
    const art=el('div','hero-art')
    const action=el('div','scene')
    const crop=el('div','cutaway')
    const key=identity(item)
    const pair=sceneCache.get(key)
    const poster=cover(item)
    const first=standalone(item)&&poster?poster:pair?.[0]||color||item.image||poster
    const img=pic(first,'',false,poster)
    if(first===poster&&!isHL(item))img.classList.add('nh-upright')
    img.addEventListener('load',()=>{if(img.naturalWidth<img.naturalHeight)img.classList.add('nh-upright')})
    img.fetchPriority='high'
    action.append(img)
    crop.append(pic(pair?.[1]||strip||item.image,'',false,poster))
    art.append(action,crop,el('i','streak'),el('i','dotscreen'))
    if(isHL(item))art.append(icon('mascot',330))
    // The gallery takes precedence. If only a cover arrived, reuse the first episode page.
    if(!pair&&!color&&!standalone(item)&&!isHL(item)&&!channel(item)&&!official(item)){
      const active=()=>art.isConnected&&!art.parentElement.inert&&!player&&!channelSession&&route==='home'
      art.completeScene=async show=>{
        if(!active()||!show||!same(show,item)||!NekoPlatforms.safe(show))return
        const source=show.image&&show.image!==poster&&show.image!==show.poster?show.image:''
        let frames=[]
        if(source)frames.push(source)
        if(!frames.length){
          const page=await Catalog.episodes(show,1)
          if(!active())return
          frames=[...new Set((page.items||[]).filter(row=>row.image&&row.image!==poster&&row.image!==show.poster&&same(row,show))
            .sort((a,b)=>Number(a.number)-Number(b.number)).map(row=>row.image))]
        }
        if(!frames.length||!active())return
        const landscape=async uri=>{
          const large=uri.replace('/video/image_thumb/','/video/image/')
          for(const url of new Set([large,uri])){
            if(!active())break
            const shot=pic(url,'',false)
            try{
              await shot.decode()
              if(shot.naturalWidth>=320&&shot.naturalWidth>shot.naturalHeight*1.26){
                shot.classList.add('shown')
                return shot
              }
            }catch{}
          }
          return null
        }
        const results=(await Promise.all(frames.slice(0,2).map(landscape))).filter(Boolean)
        if(!active()||!results.length)return
        const [wide,edge]=results
        if(sceneCache.size>=20)sceneCache.delete(sceneCache.keys().next().value)
        sceneCache.set(key,[wide.src,edge?.src||strip||poster])
        wide.classList.add('nh-still')
        action.replaceChildren(wide)
        if(edge)crop.replaceChildren(edge)
      }
    }
    return art
  }
  function setSource(node,item) {
    node.dataset.source=origin(item)
    if(isHL(item))node.style.setProperty('--tone',String([...item.slug].reduce((v,c)=>(v*7+c.charCodeAt(0))%360,0)||208))
    return node
  }
  const heading = item => {
    const h=el('h1','hero-title')
    h.setAttribute('aria-label',item.title)
    const clean=item.title.replace(/\s+/g,' ').trim()
    const m=clean.match(/^(.+?)\s*(?:: |\s+)((?:[0-9]+(?:st|nd|rd|th) Season|Season [0-9]+|Part [0-9]+)|[^:]{3,32}-hen)$/i)
    const mainTitle=m?m[1]:clean
    if (mainTitle.length>21) h.classList.add('long')
    if (mainTitle.length>44) h.classList.add('extra')
    const text=el('span','title-letters',mainTitle)
    h.append(text)
    if (m) h.append(el('small','',m[2].replace(/(\d+)(?:st|nd|rd|th) Season|Season (\d+)/i,(_,n,a)=>uiText('Temporada ')+(n||a))))
    return h
  }
  function syncTimeline() {
    if(!timeline)return
    const held=document.hidden||!document.hasFocus()||detail||settings||player||popup||selecting||studio?.active||
      main.scrollTop>50||$('.billboard :is(:focus-visible,.hero-copy:hover,.slide-controls:hover)')||query===document.activeElement
    if(held&&timeline.playState==='running')timeline.pause()
    if(!held&&timeline.playState==='paused')timeline.play()
  }
  function stopTimeline() {
    if(!timeline)return
    timeline.onfinish=null
    timeline.cancel()
    timeline=null
  }
  function newBillboard(collection) {
    const hero=el('section','billboard nh-frame')
    const stage=el('div','stage')
    const controls=el('div','slide-controls')
    const positions=el('div','positions')
    const mobileVotes=globalThis.nekoPhone?el('div','nh-ratings'):null
    const turn=el('div','turn')
    const count=el('span','scene-count')
    const prev=btn('arrow',uiText('Destacado anterior'),()=>show(heroIndex-1),'left',20,false)
    const next=btn('arrow',uiText('Siguiente destacado'),()=>show(heroIndex+1),'right',20,false)
    const pause=btn('pause-slides nh-pause',uiText('Pausar destacados'),()=>{
      state.rotate=!state.rotate
      persist()
      schedule()
    },'pause',13,false)
    collection.forEach((entry,i)=>{
      const dot=btn('dot nh-preview',entry.title,()=>show(i),'',0,false)
      dot.append(el('i'),el('b','',String(i+1)))
      if(!isHL(entry)){
        const thumb=pic(cover(entry)||entry.image,'',false,entry.image)
        thumb.fetchPriority='low'
        dot.append(thumb)
      }
      dot.removeAttribute('title')
      dot.append(el('span','nk-caption',entry.title))
      dot.setAttribute('aria-label',uiText('En portada · ')+entry.title)
      positions.append(dot)
    })
    turn.append(prev,next)
    controls.append(pause,count,positions,turn)
    hero.append(stage)
    if(mobileVotes)controls.append(mobileVotes)
    positions.hidden=collection.length<2
    if(collection.length>1||mobileVotes)hero.append(controls)
    function schedule(){
      stopTimeline()
      pause.title=state.rotate?uiText('Pausar destacados'):uiText('Reanudar destacados')
      pause.setAttribute('aria-label',pause.title)
      pause.replaceChildren(icon(state.rotate?'pause':'play',13))
      pause.hidden=reduce()||collection.length<2
      if(!state.rotate||reduce()||collection.length<2)return
      const ms=heroIndex===0?19000:15000
      const current=positions.children[heroIndex]
      timeline=current.firstChild.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:ms,fill:'forwards'})
      timeline.onfinish=()=>{
        if(!hero.isConnected)return
        show(heroIndex+1)
      }
      queueMicrotask(syncTimeline)
    }
    function show(index) {
      heroIndex=(index+collection.length)%collection.length
      const item=collection[heroIndex]
      const series={...item,number:''}
      featured=series
      const frame=el('div','slide')
      frame.dataset.slug=item.slug
      count.replaceChildren(el('strong','',String(heroIndex+1).padStart(2,'0')),el('i'),el('span','',String(collection.length).padStart(2,'0')))
      setSource(frame,item)
      const art=paintArt(item)
      const ink=isHL(item)?null:pic(cover(item)||item.image,'',false,item.image)
      if(ink){
        ink.classList.add('nh-haze')
        art.prepend(ink)
      }
      const open=btn('open-cover',uiText('Ficha de ')+series.title,()=>details(series),'',0,false)
      open.removeAttribute('title')
      open.tabIndex=-1
      const copy=el('div','hero-copy')
      const title=heading(item)
      const meta=el('div','meta')
      const season=$('small',title)
      const seasonText=season?.textContent.startsWith(uiText('Temporada '))?season.textContent:''
      if(seasonText)season.remove()
      const summary=el('p','summary',isHL(item)?'':item.summary)
      const line=el('div','credit')
      const reason=item.recommendationReason
      if(reason){
        frame.classList.add('nh-personal')
        line.classList.add('nh-why')
        const assistant=NekoAvatars.cameo(studio.profile().color,28)
        line.append(assistant,el('span','',reason))
        line.onpointerenter=e=>{if(e.pointerType==='mouse')NekoAvatars.react(assistant,'wink')}
        line.title=(item.modelPick?uiText('Mika · Apple Intelligence en este Mac'):uiText('Afinidad con tu perfil'))+' · '+reason
        line.setAttribute('aria-label',line.title)
      }else line.append(icon('fullStar',16),el('span','',labelOf(item)))
      if(seasonText)line.append(el('b','',seasonText))
      const more=btn('action dark',uiText('Ver ficha'),()=>details(series),'info',22)
      const updateMeta=info=>{
        const kind=cinema.format(info),solo=cinema.solo(kind)
        Object.assign(series,{presentation:kind,type:info.type||item.type,total:info.total,year:info.year||item.year})
        const text=solo?uiText('Ver ficha'):kind==='parts'?uiText('Partes'):uiText('Episodios')
        more.setAttribute('aria-label',text)
        more.replaceChildren(icon(solo?'cinema':'episodes',22),el('span','',text))
        if(solo&&!reason)line.replaceChildren(icon('cinema',19),el('span','',cinema.title(info,kind)))
        const episodes=solo?info.duration||item.runtime||uiText('Película'):kind==='parts'?info.total+uiText(' partes'):info.total?info.total+(Number(info.total)===1?uiText(' episodio'):uiText(' episodios')):info.type
        const categories=reason?[...new Set([...item.affinityTags,...(info.genres||[]),...(item.genres||[])].map(g=>NekoTaste.genre(g)||g))]:info.genres||[]
        const all=[info.year||item.year,episodes,isHL(item)&&!solo?info.duration||info.type:categories.slice(0,2).map(prettify).join(' · ')]
        if(!all[2]&&info.status&&!solo)all[2]=prettify(info.status)
        meta.replaceChildren(...all.map((val,i)=>{
          if(!val)return null
          const n=el('span','',val)
          n.prepend(icon(['year',solo?'clock':'episodes',isHL(item)&&!solo?'clock':'genre'][i],16))
          return n
        }).filter(Boolean))
        if(!summary.textContent&&!isHL(item))summary.textContent=info.summary||''
      }
      updateMeta({...item,total:item.total||Number(item.number)||0})
      Catalog.series(item.slug,origin(item)).then(info=>{
        if(frame.isConnected&&!frame.inert){
          updateMeta(info)
          if(featured===series)hero.refreshPlayback()
          art.completeScene?.(info).catch(()=>{})
        }
      }).catch(()=>{})
      const actions=el('div','actions')
      const play=btn('action white',uiText('Reproducir'),()=>playItem(preferred(series)||series),'play',26)
      hintResume(play,()=>preferred(series))
      hero.refreshPlayback=()=>{
        const watch=preferred(series)
        const label=cinema.action(series,watch,completed(watched(series)),true)
        $('span',play).textContent=label
        play.setAttribute('aria-label',label)
        play.title=standalone(series)?label+' · '+series.title:watch?(watch.advance||watch.restart?uiText('Ver '):uiText('Continuar '))+cinema.part(watch).toLowerCase():uiText('Reproducir ')+series.title
      }
      hero.refreshPlayback()
      if(!isHL(series)&&!channel(series)){
        let warmTimer
        const prepare=()=>{
          clearTimeout(warmTimer)
          warmTimer=setTimeout(async()=>{
            if(!play.isConnected||frame.inert||player||document.hidden||preferred(series))return
            try{
              const show=await Catalog.series(series.slug,origin(series))
              if(play.isConnected&&!frame.inert&&!player)await Catalog.episodes(show,1)
            }catch{}
          },210)
        }
        for(const event of ['focus','pointerenter'])play.addEventListener(event,prepare)
        for(const event of ['blur','pointerleave'])play.addEventListener(event,()=>clearTimeout(warmTimer))
      }
      actions.append(play,more,globalThis.nekoPhone?detailSave(series):saveButton(series,23))
      if(mobileVotes){
        mobileVotes.replaceChildren()
        controls.hidden=collection.length<2&&!reason
      }
      if(reason){
        const group=mobileVotes||actions
        for(const [key,glyph,label] of [['likes','heart',uiText('Me gusta')],['dislikes','eyeOff',uiText('No me interesa')]]){
          const button=btn('circle nh-feedback',label+' · '+series.title,()=>{
            if(frame.inert||!frame.isConnected)return
            studio.vote(series,key)
            studio.flush()
            alertUser(key==='likes'?uiText('En tus favoritos · Inicio actualizado'):uiText('Oculto de las recomendaciones · Puedes deshacerlo en Mis gustos'))
          },glyph,20,false)
          button.dataset.vote=key
          group.append(button)
        }
      }
      copy.append(line,title,meta,summary,actions)
      frame.append(art,open,copy)
      const current=$('.slide:not(.out)',stage)
      if(current) {
        current.inert=true
        current.classList.add('out')
        setTimeout(()=>current.remove(),reduce()?0:490)
      }
      stage.append(frame)
      settle(frame)
      for(const [i,n] of [...positions.children].entries())n.setAttribute('aria-current',String(i===heroIndex))
      hero.setAttribute('aria-label',uiText('Destacado · ')+item.title)
      schedule()
    }
    hero.addEventListener('keydown',event=>{
      if(collection.length<2||event.altKey||event.metaKey||event.ctrlKey)return
      const keys={ArrowLeft:heroIndex-1,ArrowRight:heroIndex+1}
      if(positions.contains(event.target))Object.assign(keys,{ArrowUp:heroIndex-1,ArrowDown:heroIndex+1,Home:0,End:collection.length-1})
      if(!Number.isInteger(keys[event.key]))return
      event.preventDefault()
      show(keys[event.key])
      positions.children[heroIndex].focus({preventScroll:true})
    })
    let swipe=0, lastMove=0, taken=false
    hero.addEventListener('wheel',event=>{
      if(event.ctrlKey||event.metaKey||collection.length<2||Math.abs(event.deltaX)<Math.abs(event.deltaY)*1.5)return
      if(event.timeStamp-lastMove>220){swipe=0;taken=false}
      lastMove=event.timeStamp
      if(taken)return
      swipe+=event.deltaX
      if(Math.abs(swipe)>74){show(heroIndex+Math.sign(swipe));taken=true}
    },{passive:true})
    changeSlide=schedule
    hero.addEventListener('pointerover',syncTimeline)
    hero.addEventListener('pointerout',()=>requestAnimationFrame(syncTimeline))
    show(heroIndex)
    return hero
  }
  let radarTimer
  function updateRadar(){
    clearTimeout(radarTimer)
    if(!studio)return
    const radar=studio.radar
    if(state.ratingsOnline){
      const until=radar.fetchedAt?(radar.fetchedAt+3601)*1000-Date.now():300000
      radarTimer=setTimeout(()=>{
        if(!document.hidden&&route==='home'&&!player&&!channelSession)radar.load()
        updateRadar()
      },Math.max(1500,until))
    }
    if(route!=='home'||!data||player)return
    const rows=$('.homepage .rows',main)
    if(!rows)return
    const old=$('.nr-trends',rows)
    if(old){$('.strip',old)?.release();old.remove()}
    const anchor=$('.issue-recent,.issue-donghua,.issue-ovas',rows)
    const items=radar.trends()
    if(items.length){
      const lane=rail(uiText('En tendencia'),items,'poster','bolt')
      lane.classList.add('nr-trends')
      const head=$('.rail-head',lane)
      const stamp=new Date(radar.fetchedAt*1000)
      const tag=el('span','nr-source','AniList · '+stamp.toLocaleTimeString(globalThis.NekoLocale?.english?'en-US':'es-CO',{hour:'2-digit',minute:'2-digit'}))
      tag.title=uiText('Actividad mundial de AniList · ')+stamp.toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO')
      head.append(tag,btn('more-link',uiText('Preguntar a Mika'),()=>studio.open('chat',uiText('¿Qué está en tendencia?')),'glint',15))
      rows.insertBefore(lane,anchor)
    }
    refreshPersonal(false)
  }
  const homePlanner=NekoHome.scheduler(async input=>window.webkit.messageHandlers.homePlan.postMessage({
    profileID:studio.profile().id,session:globalThis.nekoSession,value:input==='stop'?input:JSON.stringify(input)
  }))
  let homeScope='',edition=0,homeTimer,lastPlan,signature='',needsHome=false
  const rotations=new Map()
  const onHome=()=>route==='home'&&data&&!player&&!channelSession
  window.addEventListener('nekoCatalogReady',()=>{
    if(state.assistantAI&&state.learning&&state.ratingsOnline&&!document.hidden&&onHome()){
      refreshPersonal(false)
    }
  })
  const makeHomePlan=()=>{
    const regional=state.prioritizeCR&&!data.missing?.includes('jk')?CR.picks(state.region):[]
    const decorate=item=>{
      const card=studio.knowledge?.decorate(item)||item
      return state.ratingsOnline?studio.radar.decorate(card):card
    }
    const plan=NekoHome.prepare({state:agent?.homeState()||state,excludeItem:tasks?.reserved,home:data,regional,decorate,scope:homeScope,
      recent:state.learning?studio.knowledge?.recent.values?.():[],
      previous:rotations.get(homeScope),
      trends:state.ratingsOnline&&state.learning?studio.radar.trends():[]})
    homeScope=plan.scope
    const key=plan.input&&globalThis.companionStatus==='available'?
      JSON.stringify([studio.profile().id,plan.input]):''
    return {...plan,regional,key}
  }
  function chooseScope(value){
    homeScope=value
    heroIndex=0
    refreshPersonal()
    $('.nh-scope[aria-pressed=true]',main)?.focus({preventScroll:true})
  }
  function rotatePicks(){
    if(!lastPlan?.shown||!onHome())return
    const previous=new Set([...lastPlan.previous,...lastPlan.shown])
    rotations.set(homeScope,previous.size>=lastPlan.items.length?lastPlan.shown:previous)
    heroIndex=0
    refreshPersonal()
    $('.nh-refresh',main)?.focus({preventScroll:true})
    alertUser(homeScope?uiText('Otra selección de ')+homeScope.toLowerCase():uiText('Nuevas sugerencias para ti'))
  }
  function revealScope(tab){
    if(!tab)return
    const tabs=tab.parentElement
    if(tabs.scrollWidth<=tabs.clientWidth)return
    const r=tab.getBoundingClientRect(),viewport=tabs.getBoundingClientRect()
    const margin=8
    if(r.left<viewport.left)tabs.scrollLeft+=r.left-viewport.left-margin
    else if(r.right>viewport.right)tabs.scrollLeft+=r.right-viewport.right+margin
  }
  function genreIndex(tabs){
    if(globalThis.nekoPhone)return tabs
    const index=el('div','nh-index')
    const move=dir=>{
      const gap=tabs.clientWidth*.82
      tabs.scrollBy({left:gap*dir,behavior:reduce()?'instant':'smooth'})
    }
    const prev=btn('nh-step',uiText('Géneros anteriores'),()=>move(-1),'left',17,false)
    const next=btn('nh-step',uiText('Géneros siguientes'),()=>move(1),'right',17,false)
    index.append(prev,tabs,next)
    const update=()=>{
      const max=tabs.scrollWidth-tabs.clientWidth
      prev.disabled=tabs.scrollLeft<1
      next.disabled=tabs.scrollLeft>=max-1
      tabs.classList.toggle('has-before',!prev.disabled)
      tabs.classList.toggle('has-after',!next.disabled)
    }
    index.updateEdges=()=>{
      const overflow=tabs.scrollWidth>index.clientWidth+1
      index.classList.toggle('overflows',overflow)
      revealScope(tabs.contains(document.activeElement)?document.activeElement:$('[aria-pressed=true]',tabs))
      update()
    }
    tabs.addEventListener('scroll',update,{passive:true})
    tabs.addEventListener('focusin',event=>revealScope(event.target))
    railSizes.observe(index)
    return index
  }
  function homeControls(plan){
    const band=el('div','nh-controls')
    band.setAttribute('role','group')
    band.setAttribute('aria-label',uiText('Personalizar el inicio'))
    if(plan.personal){
      const name=studio.profile().name
      const tabs=el('div','nh-lenses')
      tabs.setAttribute('role','group')
      tabs.setAttribute('aria-label',uiText('Recomendaciones por género'))
      for(const value of ['',...plan.modes]){
        const title=uiText(value)||((globalThis.NekoLocale?.unnamed(name)??(name==='Mi perfil'))?uiText('Para ti'):uiText('Para ')+name)
        const tab=btn('nh-scope',title,()=>chooseScope(value),value?nekoGenreIcon(value):'mascot',19)
        tab.setAttribute('aria-pressed',String(value===plan.scope))
        tab.title=value?uiText('Enfocar en ')+value.toLowerCase()+uiText(' por ahora'):uiText('Combinar todos mis gustos')
        tabs.append(tab)
      }
      tabs.onkeydown=e=>{
        if(e.altKey||e.ctrlKey||e.metaKey)return
        const i=[...tabs.children].indexOf(e.target)
        const j=({ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:tabs.childElementCount-1})[e.key]
        if(!Number.isInteger(j))return
        e.preventDefault()
        const next=tabs.children[(j+tabs.childElementCount)%tabs.childElementCount]
        next.focus({preventScroll:true})
        revealScope(next)
      }
      band.append(genreIndex(tabs))
      if(plan.items.length>plan.slides.length+1){
        const rotate=btn('nh-refresh',uiText('Otra selección'),rotatePicks,'shuffle',17)
        rotate.title=uiText('Cambiar las recomendaciones sin modificar tus gustos')
        band.append(rotate)
      }
    }else{
      const tip=el('span','nh-intro',plan.available?uiText('Explora más géneros para ampliar tu selección'):uiText('Elige tus géneros y personaliza esta portada'))
      tip.prepend(icon('glint',18))
      band.append(tip)
    }
    const adjust=btn('nh-adjust',plan.personal?uiText('Mis gustos'):uiText('Elegir gustos'),()=>plan.personal?studio.open('profile'):studio.introduce(true),'filter',17)
    adjust.title=adjust.getAttribute('aria-label')
    band.append(adjust)
    return band
  }
  function mikaCollection(collection){
    const {cards,title,engine,subject,filter}=collection
    const section=el('section','nh-collection')
    section.dataset.engine=engine
    section.setAttribute('aria-label',uiText('Colección · ')+title)
    const info=el('div','nh-collection-copy')
    const label=el('div','nh-editor',engine==='apple'?uiText('Colección de Mika'):uiText('Según tus gustos'))
    const assistant=NekoAvatars.cameo(studio.profile().color,30)
    label.prepend(assistant)
    section.onpointerenter=e=>{if(e.pointerType==='mouse')NekoAvatars.react(assistant,'happy')}
    section.addEventListener('focusin',e=>{if(!section.contains(e.relatedTarget))NekoAvatars.react(assistant,'happy')})
    label.title=engine==='apple'?uiText('Selección de Mika con Apple Intelligence en este Mac'):uiText('Selección por afinidad del catálogo local')
    const heading=el('h2','nh-collection-title',title)
    heading.title=title
    const explore=btn('nh-more',uiText('Ver más'),()=>navigate('browse',{explore:{...filter,exclude:[...state.avoidGenres]}}))
    explore.setAttribute('aria-label',uiText('Ver más en Explorar · ')+subject)
    explore.append(icon('swing',18))
    info.append(label,heading)
    const extra=subject.split(' · ').filter(word=>!title.toLowerCase().includes(word.toLowerCase()))
    if(engine==='apple'&&extra.length)info.append(el('p','nh-topic',extra.join(' · ')))
    info.append(explore)
    const deck=el('div','nh-deck')
    for(const item of cards){
      const pick=btn('nh-pick',item.title,()=>details(item),'',0,false)
      pick.dataset.slug=item.slug
      setSource(pick,item)
      pick.setAttribute('aria-description',item.recommendationReason)
      const poster=el('div','nh-cover')
      poster.append(pic(cover(item)||item.image,'',true,item.image))
      pick.append(poster,el('span','',item.title))
      deck.append(pick)
    }
    deck.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return
      event.preventDefault()
      const target=event.key==='ArrowLeft'?event.target.previousElementSibling:event.target.nextElementSibling
      target?.focus({preventScroll:true})
    }
    section.append(info,deck)
    return section
  }
  function renderEdition(page,plan,force=false){
    const rows=$('.rows',page)
    if(!rows)return
    const active=document.activeElement
    const keys=plan.slides.map(r=>[identity(r),r.recommendationReason,r.modelPick,r.year,r.type,r.genres])
    const stamp=JSON.stringify([keys,plan.scope,plan.modes,studio.profile().name,plan.engine,
      plan.collection&&[plan.collection.title,plan.collection.engine,plan.collection.cards.map(identity)],
      plan.shelves.map(s=>[s.key,s.title,s.cards.map(r=>[identity(r),r.recommendationReason])])])
    page.dataset.engine=plan.engine
    if(!force&&stamp===signature)return
    signature=stamp
    const old=$('.billboard',page),tabs=$('.nh-controls',rows)
    const focusScope=tabs?.contains(active)
    const wasCollection=active?.closest('.nh-collection')
    const changedSet=lastPlan?.scope!==plan.scope||lastPlan?.previous!==plan.previous&&!!plan.previous?.size
    const ch=active?.closest('.nh-shelf')
    const focused=ch&&active.closest('.tile')?.querySelector('.hit')?.dataset
    const keep=old?.contains(active)?active.closest('button')?.classList[0]:null
    const current=lastPlan?.slides?.[heroIndex]
    const retain=lastPlan?.scope===homeScope&&current&&plan.slides.findIndex(r=>same(r,current))
    if(force&&Number.isInteger(retain))heroIndex=Math.max(0,retain)
    else if(!force&&lastPlan)heroIndex=0
    lastPlan=plan
    stopTimeline()
    changeSlide=null;featured=null
    page.classList.toggle('no-feature',!plan.slides.length)
    if(plan.slides.length){
      const card=newBillboard(plan.slides)
      if(old)old.replaceWith(card)
      else page.prepend(card)
    }else old?.remove()
    const anchor=$('template.nk-anchor',rows)
    if(anchor){
      const picks=NekoHome.localRanking(data,plan.visible)
      const key=picks.map(identity).join('|')
      if(anchor.dataset.picks!==key){
        const previous=$('.nk-ranking',rows)
        previous?.release()
        previous?.remove()
        if(picks.length)anchor.after(ranking(picks,false,uiText('Por nota · Índice local')))
        anchor.dataset.picks=key
      }
    }
    const oldIndex=tabs?.querySelector('.nh-index')
    if(oldIndex)railSizes.unobserve(oldIndex)
    const controls=homeControls(plan)
    if(tabs)tabs.replaceWith(controls)
    else rows.insertBefore(controls,$('.resumeZone',rows))
    const offsets=new Map()
    for(const n of $$('.nh-shelf,.roll-rail',rows)){
      const strip=$('.strip',n)
      offsets.set(n.dataset.shelf,strip.scrollLeft)
      strip.release()
      n.remove()
    }
    $('.nh-general',rows)?.remove()
    $('.nh-collection',rows)?.remove()
    const shelves=plan.shelves.map(({key,title,glyph,cards,filter})=>{
      const lane=rail(title,cards,'poster',glyph,key)
      lane.classList.add('nh-shelf','ns-curated')
      lane.dataset.shelf=key
      if(filter){
        const all=btn('more-link nh-all',uiText('Ver todo'),()=>navigate('browse',{explore:{...filter,exclude:[...state.avoidGenres]}}))
        all.append(icon('right',14))
        all.setAttribute('aria-label',uiText('Ver todo en Explorar · ')+title)
        $('.rail-nav',lane).before(all)
      }
      if(key==='blend'){
        const note=el('span','nh-mix',uiText('Cruce de gustos'))
        note.prepend(icon('glint',14))
        $('.rail-head h2',lane).after(note)
      }
      if(key==='picks'){
        const ask=btn('more-link',uiText('Preguntar a Mika'),()=>studio.open('chat'),'glint',15)
        $('.rail-head',lane).append(ask)
      }
      return lane
    })
    // Keep new releases in publication order. Compose the selection and its reasons separately.
    const first=$('.nprem-zone',rows)||$('.resumeZone',rows)
    const ranked=plan.personal?[...plan.slides,...(plan.collection?.cards||[]),...plan.shelves.flatMap(s=>s.cards)]:[]
    const occupied=NekoTaste.createMatcher().index(ranked)
    // Regional matches retain the internal link and prioritize relevant titles.
    const regional=plan.regional.filter(r=>!occupied.has(r)&&plan.visible(r))
    const order=NekoTaste.createMatcher().index(plan.items)
    const priority=r=>{const at=order.first(r);return at<0?Infinity:at}
    const region=regional.sort((a,b)=>priority(a)-priority(b))
    if(region.length){
      const lane=rail(uiText('También en Crunchyroll'),region,'poster','platforms')
      lane.classList.add('roll-rail')
      lane.dataset.shelf='regional'
      const label=el('span','roll-country',CR.regions[state.region])
      label.title=uiText('La temporada indicada figura en Crunchyroll. Reproducir abre el vídeo de Neko.')
      $('.rail-head h2',lane).append(label)
      first.after(lane)
    }
    if(plan.scope&&shelves.length){
      const divider=el('div','nh-general',uiText('Más en Neko'))
      divider.prepend(icon('compass',18))
      first.after(...shelves,divider)
      if(!divider.nextElementSibling)divider.remove()
    }else{
      if(shelves.length)first.after(shelves.shift())
      const latest=$('.issue-latest',rows)
      if(shelves.length)(latest||$('.roll-rail,.nh-shelf',rows)||first).after(...shelves)
    }
    if(plan.collection){
      const insert=$('.nh-shelf',rows)||first
      insert.after(mikaCollection(plan.collection))
    }
    if(wasCollection){
      const match=$$('.nh-collection button',rows).find(b=>b.dataset.slug===active.dataset.slug)
      ;(match||$('.nh-more,.nh-adjust',rows))?.focus({preventScroll:true})
    }
    for(const lane of $$('.nh-shelf,.roll-rail',rows)){
      const strip=$('.strip',lane)
      const x=offsets.get(lane.dataset.shelf)
      if(x&&!changedSet){strip.scrollLeft=x;strip.updateEdges()}
    }
    if(focusScope)$('.nh-scope[aria-pressed=true],.nh-intro + .nh-adjust',controls)?.focus({preventScroll:true})
    if(keep){
      const before=active.closest('button')
      const after=before.dataset.vote?$('.billboard .white',page):before.dataset.save?$('.billboard .save',page):
        before.matches('.white,.dark')?$('.billboard .'+(before.matches('.white')?'white':'dark'),page):$('.billboard .'+keep,page)
      ;(after||$('.nh-adjust',controls))?.focus({preventScroll:true})
    }
    if(focused){
      const strip=$$('.nh-shelf .strip',rows).find(s=>s.indexOfCard(focused)>=0)
      const neighbor=$$('.nh-shelf',rows).find(lane=>lane.dataset.shelf===ch.dataset.shelf)?.querySelector('.strip')
      const index=Number(active.closest('.tile')?.dataset.railIndex)||0
      const next=strip?strip.hitAt(strip.indexOfCard(focused)):neighbor?.hitAt(Math.min(index,neighbor.children.length-1))||$('.nh-shelf .hit',rows)||$('.nh-adjust',rows)
      next?.focus({preventScroll:true})
    }
  }
  function invalidateHome(clear=false){
    ++edition
    clearTimeout(homeTimer)
    if(clear){homePlanner.clear();rotations.clear()}
    else homePlanner.stop()
  }
  function personalize(page,force){
    const turn=++edition
    const plan=makeHomePlan()
    const cached=plan.key&&homePlanner.read(plan.key)
    const later=plan.key&&!cached
    const initial=NekoHome.compose(plan,cached)
    const current=()=>turn===edition&&page.isConnected&&onHome()
    if(!later)homePlanner.stop()
    const paint=result=>{
      if(!current())return
      const plan=NekoHome.compose(initial,result)
      const busy=main.scrollTop>35||studio.active||detail||settings||$('.billboard :is(:focus-visible,.hero-copy:hover,.slide-controls:hover),.nh-shelf :is(:hover,:focus-visible),.nh-collection:is(:hover,:focus-within)',page)||page.dataset.interacted
      if(!busy&&plan.engine==='apple')renderEdition(page,plan)
      else page.dataset.engine=initial.engine
    }
    renderEdition(page,initial,force)
    if(!later)return
    page.dataset.engine='pending'
    clearTimeout(homeTimer)
    homeTimer=setTimeout(()=>{
      if(!current()||!state.assistantAI||studio.active||detail||document.hidden){
        if(current())page.dataset.engine=initial.engine
        return
      }
      homePlanner.request(plan.key,plan.input).then(paint)
    },190)
  }
  function refreshPersonal(force=true){
    if(!onHome())return
    const page=$('.homepage',main)
    if(!page)return
    if(!force&&(main.scrollTop>35||detail||studio.active||page.dataset.interacted||page.contains(document.activeElement)))return
    needsHome=false
    if(force)delete page.dataset.interacted
    const scroll=main.scrollTop
    const anchor=scroll>35&&$$('.rows>.rail:not(.nh-shelf,.roll-rail)',page).find(n=>n.getBoundingClientRect().bottom>100)
    const top=anchor&&anchor.getBoundingClientRect().top
    personalize(page,force)
    if(anchor)main.scrollTop+=anchor.getBoundingClientRect().top-top
  }
  function home() {
    stopTimeline()
    releaseRows()
    signature='';lastPlan=null
    const rows=el('div','rows')
    rows.append(el('div','resumeZone'))
    tasks?.refresh(data.latest)
    globalThis.nekoTogether?.home(rows)
    if(data.latest.length)rows.append(rail(data.latest.some(standalone)?uiText('Últimos estrenos'):uiText('Últimos episodios'),data.latest))
    usage?.home(rows,{el,btn,icon})
    if(data.top.length)rows.append(ranking(data.top))
    else rows.append(el('template','nk-anchor'))
    if(data.recent.length)rows.append(rail(uiText('Recién añadidos'),data.recent,'poster'))
    if(data.donghua.length)rows.append(rail('Donghuas',data.donghua))
    if(data.ovas.length)rows.append(rail(uiText('OVAs y especiales'),data.ovas))
    const page=el('div','homepage appear')
    settle(page)
    if(data.localOnly){
      const note=el('div','nh-offline',uiText('Catálogo local · No se pudieron actualizar las novedades.'))
      note.prepend(icon('deck',17))
      note.append(btn('more-link',uiText('Reintentar'),()=>nekoCommand('reload'),'refresh',17))
      rows.append(note)
    }
    page.append(rows)
    page.addEventListener('pointerdown',e=>{
      if(e.target.closest('.billboard,.nh-shelf,.roll-rail,.nh-collection'))page.dataset.interacted='1'
    })
    page.addEventListener('wheel',e=>{if(e.target.closest('.billboard,.nh-shelf'))page.dataset.interacted='1'},{passive:true})
    main.replaceChildren(page)
    premieres?.render()
    reloadHomeRows()
    refreshPersonal()
    if(studio?.radar.fetchedAt)updateRadar()
    if(state.ratingsOnline&&(!globalThis.testing||globalThis.nekoTestRadar))studio?.radar.load()
  }
  function hideMenu() {
    if (!popup) return
    popup.trigger?.setAttribute('aria-expanded','false')
    popup.remove()
    popup=null
  }
  function options(title,rows,value,onSelect) {
    const current=rows.find(x=>x.value===value)
    const trigger=btn('dropdown',current?.label||title,()=>{
      if(popup?.trigger===trigger) return hideMenu()
      hideMenu()
      const menu=el('div','menu')
      menu.trigger=trigger
      menu.setAttribute('role','listbox')
      menu.setAttribute('aria-label',title)
      for(const row of rows){
        const option=btn('menu-item',row.label,()=>{
          hideMenu();trigger.focus({preventScroll:true});onSelect(row.value)
        })
        option.setAttribute('role','option')
        option.setAttribute('aria-selected',String(row.value===value))
        option.append(icon(row.value===value?'check':'right',16))
        menu.append(option)
      }
      popup=menu
      overlays.append(menu)
      const r=trigger.getBoundingClientRect()
      const spaceBelow=innerHeight-r.bottom-16,spaceAbove=r.top-16
      menu.style.minWidth=Math.min(Math.max(r.width,166),innerWidth-24)+'px'
      menu.style.maxWidth='calc(100vw - 24px)'
      menu.style.left=Math.max(12,Math.min(r.left,innerWidth-menu.offsetWidth-12))+'px'
      const up=menu.offsetHeight>spaceBelow&&spaceAbove>spaceBelow
      const room=up?spaceAbove:spaceBelow
      if(menu.offsetHeight>room)menu.style.maxHeight=Math.max(0,room)+'px'
      if(up)menu.style.bottom=innerHeight-r.top+6+'px'
      else menu.style.top=r.bottom+6+'px'
      trigger.setAttribute('aria-expanded','true')
      const selected=$('[aria-selected=true]',menu)||menu.firstChild
      selected?.focus({preventScroll:true})
      if (selected)menu.scrollTop=selected.offsetTop-80
      menu.onkeydown=e=>{
        const options=[...menu.children]
        const i=options.indexOf(document.activeElement)
        const at=({ArrowDown:i+1,ArrowUp:i-1,Home:0,End:options.length-1})[e.key]
        if(!Number.isInteger(at))return
        e.preventDefault()
        options[(at+options.length)%options.length]?.focus()
      }
    })
    trigger.setAttribute('aria-haspopup','listbox')
    trigger.setAttribute('aria-expanded','false')
    trigger.append(icon('down',16))
    return trigger
  }
  function status(text,desc,action,label=uiText('Reintentar'),symbol='refresh') {
    const card=el('div','status')
    card.append(icon(symbol,40),el('h2','',text),el('p','',desc))
    if (action) card.append(btn('action white',label,action,label.startsWith(uiText('Explorar'))?'compass':symbol,19))
    return card
  }
  function titlePage(text,sub='') {
    const page=el('section','catalog appear')
    settle(page)
    const row=el('div','section-heading')
    const title=el('h1','',text)
    title.prepend(icon(({browse:'catalog',search:'search',saved:'library',news:'news'})[route]||'film',36))
    row.append(title)
    if (sub) row.append(el('span','',sub))
    page.append(row)
    return page
  }
  let surface=null
  const snapshots=new Map()
  let version=0
  function releaseSurface(){
    surface?.destroy()
    surface=null
  }
  function attachList(page,container,mode,rows,done=true){
    const grid=el('div',mode==='wide'?'grid landscape':'grid')
    const top=btn('list-top',uiText('Volver al inicio de la lista'),()=>{
      main.scrollTo({top:0,behavior:reduce()||main.scrollTop>main.clientHeight*5?'instant':'smooth'})
      const heading=$('h1',page)
      heading.tabIndex=-1
      heading.focus({preventScroll:true})
    },'down',20,false)
    top.hidden=true
    container.append(grid,top)
    let items=rows
    const view=NekoGrid({
      root:main,grid,count:items.length,totalKnown:done,
      key:i=>items[i],
      render:i=>{
        const card=tile(items[i],mode,i)
        card.style.setProperty('--delay',Math.min(i,9)*20+'ms')
        return card
      }
    })
    const scroll=()=>{top.hidden=main.scrollTop<main.clientHeight*1.65}
    main.addEventListener('scroll',scroll,{passive:true})
    scroll()
    return {
      grid,view,
      set(next,finished=true){
        items=next
        view.update(items.length,finished)
      },
      destroy(){
        main.removeEventListener('scroll',scroll)
        top.remove()
        view.destroy()
      }
    }
  }
  function library(reset=false,feedback=''){
    const old=!reset&&surface?.view?.anchor(), offset=reset?0:main.scrollTop
    const focused=document.activeElement?.closest('.favorites .library')?.dataset.index
    releaseSurface()
    const seen=new Set(),savedItems=[]
    for(const row of state.saved){
      const id=identity(row)
      if(seen.has(id)||row.editions?.some(key=>seen.has(key)))continue
      savedItems.push(row)
      seen.add(id)
      for(const key of row.editions||[])seen.add(key)
    }
    const page=titlePage(uiText('Mi lista'))
    page.classList.add('favorites')
    const heading=$('.section-heading',page)
    const byline=el('div','nf-byline')
    const owner=el('b','',studio.profile().name)
    byline.append(owner)
    const total=el('span')
    if(savedItems.length||params.collection)byline.append(total)
    const downloads=btn('nf-downloads',globalThis.nekoPhone?uiText('Descargas'):uiText('Descargas (⌘⇧D)'),()=>post('downloads'),'download',17,false)
    downloads.append(el('strong','',copyTitle()))
    const journalButton=journal&&btn('nf-downloads nj-entry',uiText('Mi bitácora'),()=>journal.open(),'year',18)
    heading.prepend(byline)
    const drawing=el('div','nf-books')
    drawing.setAttribute('aria-hidden','true')
    drawing.append(icon('glint',27),icon('mascot',50))
    for(let i=0;i<4;i++)drawing.append(el('i'))
    heading.append(drawing)
    const selected=collections.listFor(params.collection)
    const items=collections.mount(page,savedItems,selected?.id,selectCollection,downloads,journalButton)
    const quantity=n=>n+(n===1?uiText(' título'):uiText(' títulos'))
    total.textContent=quantity(items.length)
    main.replaceChildren(page)
    if(!items.length){
      page.classList.add('no-items')
      const en=globalThis.NekoLocale?.english
      if(feedback)dismissNotice?.()
      page.append(selected?status(feedback||(en?'This list is empty':'Esta lista está vacía'),en?'Choose from My List or search the catalog.':'Elige entre tus guardados o busca en el catálogo.',
        ()=>collections.edit(selected),en?'Add titles':'Añadir títulos','addList'):
        status(uiText('Tu lista está vacía'),en?'Select Save on a series or movie to find it here.':'Pulsa Guardar en la ficha de una serie o película para encontrarla aquí.',()=>navigate('browse'),uiText('Explorar anime'),'addList'))
      if(selected){
        const commands=$('.nc-commands',page)
        $('.nc-create',commands).classList.replace('nc-primary','nc-action')
        page.append(commands)
      }
      if(feedback){
        const title=$('.status h2',page)
        title.id='nc-confirmation'
        $('.status button',page).setAttribute('aria-describedby',title.id)
      }
      if(focused!=null)$('.status button',page)?.focus()
      return
    }
    const tools=el('div','nf-tools')
    const group=el('div','nf-switch')
    group.setAttribute('role','group')
    group.setAttribute('aria-label',uiText('Mostrar en Mi lista'))
    const search=el('div','nf-search')
    const input=el('input')
    input.type='search'
    input.autocomplete='off'
    input.maxLength=120
    input.placeholder=uiText('Buscar en mi lista')
    input.setAttribute('aria-label',input.placeholder)
    input.value=params.savedText||''
    const clear=btn('nf-clear',uiText('Borrar búsqueda'),()=>{
      input.value=''
      filter()
      input.focus({preventScroll:true})
    },'close',16,false)
    search.append(icon('search',17),input,clear)
    search.onclick=e=>{if(!e.target.closest('button,input'))input.focus()}
    const results=el('div','nf-results')
    results.setAttribute('role','status')
    const empty=status(uiText('Sin coincidencias'),uiText('Prueba otro nombre o quita los filtros.'),()=>{
      input.value=''
      params.savedFilter='all'
      filter()
      input.focus()
    },uiText('Quitar filtros'),'refresh')
    empty.hidden=true
    const sort=el('div','nf-sort')
    const orders=[['default',uiText('Guardados')],['title',uiText('Título A–Z')],['year',uiText('Año de estreno')]].map(([value,label])=>({value,label}))
    const menu=()=>{
      const button=options(uiText('Orden de Mi lista'),orders,params.savedOrder||'default',value=>{
        params.savedOrder=value
        menu().focus({preventScroll:true})
        filter()
      })
      button.setAttribute('aria-label',uiText('Ordenar por · ')+button.textContent)
      button.prepend(icon('order',17))
      sort.replaceChildren(button)
      return button
    }
    menu()
    const filters=[['all',uiText('Todo'),'deck'],['continue',uiText('En curso'),'history'],['new',uiText('Sin empezar'),'bookmark'],['movies',uiText('Películas'),'cinema']]
    for(const [key,label,glyph] of filters){
      const b=btn('',label,()=>{params.savedFilter=key;filter()},glyph,17)
      b.dataset.filter=key
      group.append(b)
    }
    group.onkeydown=e=>{
      const delta=({ArrowLeft:-1,ArrowRight:1})[e.key]
      if(!delta||e.metaKey||e.ctrlKey||e.altKey)return
      e.preventDefault()
      const next=group.children[([...group.children].indexOf(e.target)+delta+filters.length)%filters.length]
      next.focus({preventScroll:true})
      next.click()
    }
    input.oninput=()=>filter()
    input.onkeydown=e=>{
      if(e.key==='Escape'){
        e.preventDefault()
        if(input.value){input.value='';filter()}
        else $('[aria-pressed=true]',group)?.focus()
      }else if(e.key==='ArrowDown'||e.key==='Enter'){
        e.preventDefault()
        $('.library .hit',page)?.focus()
      }
    }
    tools.append(group,search,sort)
    page.append(tools,results,empty)
    const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    const index=items.map(item=>({item,terms:normalize([item.title,...(item.aliases||[])].join(' '))}))
    const compare=new Intl.Collator(globalThis.NekoLocale?.english?'en-US':'es',{sensitivity:'base',numeric:true})
    function filter(initial=false){
      params.savedText=input.value
      clear.hidden=!input.value
      const terms=normalize(input.value).split(/\s+/).filter(Boolean)
      const key=params.savedFilter||'all'
      for(const btn of group.children)btn.setAttribute('aria-pressed',String(btn.dataset.filter===key))
      let rows=index.filter(({item,terms:text})=>terms.every(t=>text.includes(t))&&
        (key==='all'||key==='movies'&&['film','parts'].includes(cinema.format(item))||key==='continue'&&preferred(item)||
         key==='new'&&!watched(item))).map(r=>r.item)
      if(params.savedOrder==='title')rows.sort((a,b)=>compare.compare(a.title,b.title))
      else if(params.savedOrder==='year')rows.sort((a,b)=>(+b.year||0)-(+a.year||0))
      else if(state.prioritizeCR)rows=CR.priority(rows,state.region)
      results.textContent=quantity(rows.length)
      total.textContent=items.length===rows.length?quantity(rows.length):
        rows.length+(globalThis.NekoLocale?.english?' of ':' de ')+quantity(items.length)
      empty.hidden=!!rows.length
      if(!initial)main.scrollTop=0
      if(!surface){
        surface=attachList(page,page,'library',rows)
        surface.grid.setAttribute('aria-label',uiText('Mi lista'))
        surface.profileChanged=()=>{
          if(!page.isConnected)return
          filter(true)
          for(const node of $$('.library',page))node.refreshMark?.()
        }
      }else surface.set(rows)
      if(!initial&&!reduce()){
        for(const card of $$('.library',page).slice(0,12))card.animate([{opacity:.5,translate:'0 7px'},{opacity:1,translate:'0 0'}],{duration:230,easing:'ease-out'})
      }
      return rows.length
    }
    const count=filter(true)
    if(old)surface.view.restore(old)
    else if(offset){main.scrollTop=offset;surface.view.sync()}
    if(focused!=null){
      const next=surface.view.node(Math.min(count-1,+focused))
      ;(next?.querySelector('.hit')||input).focus({preventScroll:true})
    }
  }
  function news(){
    releaseSurface()
    const page=titlePage(uiText('Novedades'))
    page.classList.add('releases')
    const reload=btn('nl-reload',uiText('Actualizar'),()=>nekoCommand('reload'),'refresh',18)
    reload.title=uiText('Actualizar novedades (⌘R)')
    $('.section-heading',page).append(reload)
    const entries=[
      ['latest',data.latest.some(standalone)?uiText('Estrenos'):uiText('Episodios'),'latest','wide'],
      ['recent',uiText('Recién añadidos'),'recent','poster'],
      ['top','Top '+data.top.length,'rank','poster'],
      ['donghua','Donghuas','donghua','wide'],
      ['ovas',uiText('OVAs y especiales'),'ovas','wide']
    ].filter(([key])=>data[key]?.length).map(([key,title,glyph,mode])=>({key,title,glyph,mode,rows:data[key]}))
    // A partial refresh keeps all tabs. The index can fill out the selection
    // without inventing premieres or chart positions.
    let candidates=NekoHome.catalog(data).filter(NekoShortlist.safe)
    const local=!entries.length||!candidates.length
    if(local){
      const year=new Date().getFullYear()
      const archive=globalThis.NekoExplore?.index().filter(r=>+r.year>0&&+r.year<=year&&NekoShortlist.safe(r))
        .sort((a,b)=>b.year-a.year)||[]
      if(archive.length){
        const message=entries.length?uiText('Actualización parcial. Los destacados provienen del índice local.'):
          uiText('No pudimos actualizar las novedades. Estás viendo el índice local por año de estreno.')
        entries.push({key:'archive',title:uiText('Catálogo por año'),glyph:'year',mode:'poster',rows:archive})
        candidates=archive.slice(0,120)
        const notice=el('p','nl-notice',message)
        notice.prepend(icon('signal',18))
        page.append(notice)
      }else if(!entries.length){
        page.append(status(uiText('Sin novedades disponibles'),uiText('Intenta actualizar o consulta el catálogo.'),()=>navigate('browse'),uiText('Explorar anime'),'compass'))
        main.replaceChildren(page)
        return
      }
    }
    const plan=NekoHome.prepare({state,home:{directorySources:[],featured:candidates},
      decorate:r=>{
        const row=studio.knowledge?.decorate(r)||r
        return state.ratingsOnline?studio.radar.decorate(row):row
      }})
    const picks=[],families=new Set()
    for(const row of [...plan.items,...candidates]){
      if(!plan.visible(row)||!cover(row)||picks.some(p=>sameShow(p,row)))continue
      const family=NekoShortlist.family(row)
      if(families.has(family))continue
      families.add(family)
      picks.push(plan.items.includes(row)?plan.card(row):row)
      if(picks.length===3)break
    }
    function switchByArrow(e){
      const step={ArrowLeft:-1,ArrowRight:1}[e.key]
      if(!step||e.altKey||e.ctrlKey||e.metaKey)return
      const controls=[...e.currentTarget.children],at=controls.indexOf(e.target)
      if(at<0)return
      e.preventDefault()
      const target=controls[(at+step+controls.length)%controls.length]
      target.focus({preventScroll:true})
      target.click()
    }
    if(picks.length){
      const feature=el('section','nl-feature')
      const stage=el('div','nl-stage'),choices=el('div','nl-choices')
      stage.setAttribute('aria-live','polite')
      choices.setAttribute('role','group')
      choices.setAttribute('aria-label',uiText('Cambiar destacado'))
      choices.onkeydown=switchByArrow
      feature.append(stage)
      if(picks.length>1)feature.append(choices)
      const render=(row,i)=>{
        featured=row
        params.spot=identity(row)
        const affinity=row.recommendationReason
        const rank=data.top.findIndex(entry=>sameShow(entry,row))
        const fresh=data.recent.some(entry=>sameShow(entry,row))
        const episode=data.latest.find(entry=>entry.number&&sameShow(entry,row)&&!standalone(entry))
        const part=episode&&cinema.format(episode)==='parts'
        const label=local?uiText('En el índice'):fresh?uiText('Recién añadido'):rank>=0?uiText('N.º ')+(rank+1)+uiText(' del top'):
          episode?(part?uiText('Nueva parte'):uiText('Nuevo episodio')):uiText('En portada')
        feature.dataset.index=String(i)
        const sheet=el('div','nl-sheet')
        const back=pic(cover(row),'',false)
        back.className='nl-haze'
        const poster=el('div','nl-art')
        poster.append(icon('mascot',60),pic(cover(row),'',false,row.image))
        const copy=el('div','nl-copy')
        const strap=el('div','nl-strap',affinity&&!local?uiText('En tu radar')+(label===uiText('En portada')?'':'  ·  '+label):label)
        strap.prepend(icon(affinity?'glint':rank>=0?'rank':'bolt',18))
        const title=el('h2','',row.title)
        title.title=row.title
        if(row.title.length>36)title.classList.add('nl-long')
        const text=[row.year,prettify(row.type),...NekoShortlist.genres(row).slice(0,2).map(uiText)].filter(Boolean)
        const desc=el('p','nl-meta',affinity||text.join(' · ')||label)
        const actions=el('div','nl-actions')
        const open=btn('action white nl-open',uiText('Ver ficha'),()=>details(row),'info',18)
        if(episode){
          const watch=btn('action dark nl-watch',(part?uiText('Ver parte '):uiText('Ver ep. '))+episode.number,()=>playItem(episode),'playRing',18)
          actions.append(watch)
        }
        actions.append(open,saveButton(row,20))
        copy.append(strap,title)
        if(desc.textContent!==strap.textContent)copy.append(desc)
        copy.append(actions)
        sheet.append(back,poster,copy)
        stage.replaceChildren(sheet)
        for(const [j,choice] of [...choices.children].entries()){
          const selected=j===i
          if(choice.getAttribute('aria-pressed')===String(selected))continue
          choice.setAttribute('aria-pressed',String(selected))
          choice.querySelector('.glyph-right,.glyph-check')?.remove()
          choice.append(icon(selected?'check':'right',16))
        }
      }
      for(const [i,row] of picks.entries()){
        const choice=btn('nl-choice',row.title,()=>render(row,i))
        choice.prepend(el('i','',String(i+1).padStart(2,'0')),pic(cover(row),'',false))
        choices.append(choice)
      }
      const current=Math.max(0,picks.findIndex(item=>identity(item)===params.spot))
      render(picks[current],current)
      page.append(feature)
    }
    const tabs=el('div','tabs'),content=el('div','nl-feed')
    tabs.setAttribute('role','group')
    tabs.setAttribute('aria-label',uiText('Secciones de novedades'))
    tabs.onkeydown=switchByArrow
    for(const {key,title,glyph,mode,rows} of entries){
      const tab=btn('tab',title,()=>{
        if(tab.classList.contains('active'))return
        for(const n of tabs.children){
          n.classList.toggle('active',n===tab)
          n.setAttribute('aria-pressed',String(n===tab))
        }
        params.section=key
        releaseSurface()
        content.replaceChildren()
        content.dataset.section=key
        main.scrollTop=0
        const feature=$('.nl-feature',page)
        if(feature)feature.hidden=key==='top'
        if(key!=='top')featured=picks.find(item=>identity(item)===params.spot)||picks[0]
        if(key==='top'){
          const top=ranking(rows,true)
          content.append(top)
          surface={grid:top,destroy:top.release}
        }else surface=attachList(page,content,mode,rows)
        surface.grid.setAttribute('aria-label',title)
        surface.grid.classList.add('appear')
        settle(surface.grid)
      },glyph,19)
      tab.dataset.section=key
      tabs.append(tab)
    }
    const feature=$('.nl-feature',page)
    page.append(tabs)
    if(feature)page.append(feature)
    page.append(content)
    main.replaceChildren(page)
    const first=[...tabs.children].find(t=>t.dataset.section===params.section)||tabs.firstChild
    first.click()
    page.addEventListener('pointerdown',()=>page.dataset.interacted='1')
  }
  let providerFocus=null
  async function providerData(title){
    const raw=await window.webkit.messageHandlers.platforms.postMessage(title)
    return JSON.parse(raw).data.Page.media
  }
  function extendSearch(page,queryText,id){
    const action=btn('platform-search',uiText('Ampliar búsqueda'),async()=>{
      if(action.getAttribute('aria-busy')==='true')return
      action.setAttribute('aria-busy','true')
      const label=$('span',action)
      label.textContent=uiText('Buscando…')
      const live=()=>id===revision&&page.isConnected
      try{
        if(NekoTaste.privateMessage(queryText))return
        const list=await providerData(queryText)
        if(!live())return
        const extra=await NekoPlatforms.inCatalog(list,page.local,queryText,Catalog,live)
        if(!live())return
        const before=new Set(page.local.map(identity))
        const count=page.extend(extra,list)
        if(count&&document.activeElement===action&&!detail&&!player){
          const first=$$('.grid .hit',page).find(n=>!before.has(identity(n.dataset)))
          first?.focus()
        }
        label.textContent=count?count+(count===1?uiText(' título añadido'):uiText(' títulos añadidos')):uiText('Sin más coincidencias')
        action.replaceChildren(icon('check',19),label)
        action.disabled=true
        action.classList.add('complete')
      }catch{if(live()){label.textContent=uiText('Reintentar');alertUser(uiText('No se pudo ampliar la búsqueda. Vuelve a intentarlo en un minuto.'))}}
      finally{action.removeAttribute('aria-busy')}
    },'search',19)
    action.title=uiText('Buscar también por títulos alternativos')
    $('.section-heading',page).append(action)
  }
  async function listing(id,cache){
    const search=route==='search'
    const {explore:selection,filterPhrase,...current}=params
    if(filterPhrase)params=selection?{...current,explore:selection}:current
    let stream=Catalog.feed(current,'all',cache?.cursor)
    const session={destroy:()=>stream.close()}
    surface=session
    const active=()=>id===revision&&surface===session
    const suggestions=search&&!cache?autocomplete.names(current.q):[]
    const localNames=suggestions.filter(row=>row.match!=='typo'&&row.match!=='studio')
    let result=cache
    if(!result){
      try{result=await stream.next()}
      catch(error){
        if(!active())return
        if(!localNames.length&&!(selection&&Object.keys(NekoExplore.clean(selection)).length))throw error
        result={items:[],done:true,filters:{},missing:error.missing||[]}
        alertUser(uiText('Se muestran los títulos del índice de este Mac.'))
      }
    }
    if(!active())return
    missingNotice(result)
    const normalize=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]/gu,'')
    const term=search?normalize(current.q):''
    const match=it=>{const title=normalize(it.title);return title===term||it.indexType==='alias'?0:title.startsWith(term)?1:title.includes(term)?2:3}
    const prioritize=()=>state.prioritizeCR&&(search||(!current.filtro&&!current.orden))
    const sorted=list=>prioritize()?CR.priority(list,state.region,current.q):search?[...list].sort((a,b)=>match(a)-match(b)):list
    const direct=search&&result.items.some(r=>normalize(r.title)===term)
    const enriched=localNames.filter(row=>!direct||normalize(row.item.title)===term||normalize(row.label||'')===term)
    const aliases=search&&!cache?[...enriched.map(r=>r.match==='alias'?{...r.item,indexType:'alias'}:r.item),...CR.aliases(current.q,result.items)]:[]
    const additions=[...(cache?.additions||aliases)]
    const page=titlePage(search?uiText('Resultados para «')+current.q+'»':uiText('Explorar'))
    page.local=cache?result.items.slice():sorted(aliases.length?Catalog.merge([result.items,aliases]):result.items)
    page.external=[]
    if(!search)studio.knowledge?.recent.add(page.local)
    page.classList.add(search?'results':'discovery')
    let controls,filterKey='',explore,liveRows=page.local
    if(search){
      extendSearch(page,current.q,id)
      const guess=suggestions[0]
      if(!direct&&guess?.match==='typo'){
        const option=btn('na-correction',uiText('¿Buscabas «')+guess.item.title+'»?',()=>details(guess.item),'search',17)
        page.append(option)
      }
    }else{
      controls=el('div','filters')
      page.append(controls)
    }
    function showFilters(filters){
      if(!controls)return
      const signature=JSON.stringify(filters)
      if(signature===filterKey)return
      if(controls.contains(document.activeElement)||popup?.trigger&&controls.contains(popup.trigger)){
        controls.addEventListener('focusout',()=>queueMicrotask(()=>{if(active())showFilters(filters)}),{once:true})
        return
      }
      filterKey=signature
      const fragment=document.createDocumentFragment()
      const labels={letra:uiText('Inicial'),genero:uiText('Género'),tipo:uiText('Formato'),estado:uiText('Estado'),fecha:uiText('Año'),filtro:uiText('Más recientes'),orden:uiText('Descendente')}
      for(const [key,title] of Object.entries(labels)){
        if(!filters[key]?.length)continue
        const opts=filters[key].map(({value,label})=>({value,label:value?prettify(label):title}))
        const select=options(title,opts,current[key]||'',val=>{
          navigate('browse',{...current,[key]:val},false)
        })
        select.prepend(icon({letra:'letter',genero:'genre',tipo:'type',estado:'status',fecha:'year',filtro:'sort',orden:'order'}[key],17))
        if(current[key])select.classList.add('applied')
        select.setAttribute('aria-label',title+' · '+select.textContent)
        fragment.append(select)
      }
      if(Object.keys(labels).some(k=>current[k]))fragment.append(btn('reset',uiText('Limpiar filtros'),()=>navigate('browse',{},false),'close',16))
      controls.replaceChildren(fragment)
      controls.hidden=!!explore?.active||!controls.childElementCount
    }
    const meta={filters:result.filters,missing:result.missing,done:result.done}
    showFilters(meta.filters)
    main.replaceChildren(page)
    const layout=attachList(page,page,'poster',page.local,meta.done)
    const footer=el('div','feed-tail')
    footer.setAttribute('role','status')
    footer.setAttribute('aria-live','polite')
    footer.setAttribute('aria-atomic','true')
    page.append(footer)
    let loading=false,failed=false,cycles=cache?.cycles||1,media=[],timer=0
    const original=cache?.original?.slice()||[...result.items,...aliases]
    const retry=btn('feed-retry',uiText('Reintentar'),()=>{failed=false;load()},'refresh',17)
    const moreTitles=el('span','feed-loading',uiText('Cargando más títulos'))
    moreTitles.prepend(icon('loading',21))
    function finish(){
      layout.grid.setAttribute('aria-busy','false')
      footer.replaceChildren()
      if(explore?.active){
        footer.hidden=true
        if(!page.local.length&&!$('.status',page)){
          layout.grid.hidden=true
          page.append(status(uiText('No encontré coincidencias'),uiText('Prueba a quitar una condición o ampliar el intervalo. La búsqueda combinada solo incluye fichas con esos datos.'),()=>$('.ne-toggle',page).click(),uiText('Ajustar filtros'),'filter'))
        }
        return
      }
      footer.hidden=meta.done&&cycles===1
      if(meta.done&&cycles>1){
        footer.append(icon('glint',16),el('span','',uiText('Llegaste al final')))
      }
      if(!page.local.length&&!page.external.length&&meta.done&&!$('.status',page)){
        layout.grid.hidden=true
        page.append(status(uiText('Sin resultados'),search?uiText('Prueba con otro título o con menos palabras.'):uiText('Prueba una combinación de filtros diferente.'),search?focusSearch:()=>navigate('browse',{},false),search?uiText('Cambiar búsqueda'):uiText('Quitar filtros'),'search'))
      }
    }
    const draw=()=>{
      if(page.local.length||page.external.length||!meta.done&&!explore?.active){
        $('.status',page)?.remove()
        layout.grid.hidden=false
      }
      layout.set(page.external.length?[...page.local,...page.external]:page.local,!!explore?.active||meta.done)
    }
    page.rankResults=()=>{
      liveRows=sorted(original.slice())
      if(explore?.active){explore.update(liveRows);return layout.grid}
      page.local=liveRows
      explore?.update(liveRows)
      draw()
      layout.view.refresh()
      return layout.grid
    }
    page.addLocal=row=>original.push(row)
    page.extend=(extra,list)=>{
      const length=page.local.length
      media=list
      additions.push(...extra)
      const merged=Catalog.merge([original,extra])
      original.length=0
      original.push(...merged)
      page.local=original.slice()
      page.external=CR.outside(list,page.local)
      page.rankResults()
      return Math.max(0,page.local.length-length)+page.external.length
    }
    if(search&&!cache&&term.length>=3&&studio.knowledge&&!NekoTaste.privateMessage(current.q)){
      const live=()=>active()&&page.isConnected&&!player&&!channelSession
      setTimeout(async()=>{
        if(!live()||page.local.length===1&&match(page.local[0])===0)return
        const hits=await studio.knowledge.find(current.q,{intent:'search',format:'any'},[],live).catch(()=>[])
        if(!hits.length||!live())return
        const before=original.length
        const merged=await studio.knowledge.reconcile(hits,original.slice(),live)
        if(!live())return
        const anchor=layout.view.anchor()
        additions.push(...hits)
        const all=original.length>before?Catalog.merge([merged,original.slice(before)]):merged
        original.splice(0,original.length,...all)
        if(media.length)page.external=CR.outside(media,original)
        page.rankResults()
        if(anchor&&main.scrollTop>24)layout.view.restore(anchor)
        finish()
      },360)
    }
    const idle=()=>!main.inert&&!player&&!detail&&!settings&&!document.hidden
    const near=()=>footer.getBoundingClientRect().top-main.getBoundingClientRect().bottom<=margin+1
    const margin=Math.round(Math.min(1200,main.clientHeight))
    function schedule(){
      if(!active()||timer||meta.done||loading||failed||explore?.active||explore?.editing)return
      timer=requestAnimationFrame(()=>{
        timer=0
        if(active()&&idle()&&near())load()
      })
    }
    const shownSources=new Set(original.map(origin))
    function integrate(batch){
      if(!active()||!batch)return
      const anchor=layout.view.anchor()
      const before=layout.view.node(anchor?.index)
      const newItems=additions.length?batch.items.filter(row=>!additions.some(added=>Catalog.matches(row,added))):batch.items
      if(newItems.length){
        if(!search)studio.knowledge?.recent.add(newItems)
        const size=shownSources.size
        for(const item of newItems)shownSources.add(origin(item))
        original.push(...newItems)
        // The first screen may need several pages before all sources respond.
        if(shownSources.size>size&&main.scrollTop<24&&!layout.grid.contains(document.activeElement)&&idle()){
          liveRows=sorted(Catalog.weave(original.slice()))
        }else liveRows.push(...sorted(newItems))
        if(!explore?.active)page.local=liveRows
        if(media.length)page.external=CR.outside(media,page.local)
      }
      Object.assign(meta,{filters:batch.filters,missing:batch.missing,done:batch.done})
      showFilters(meta.filters)
      missingNotice(meta)
      explore?.update(liveRows)
      if(!explore?.active)draw()
      if(anchor&&before===layout.view.node(anchor.index))layout.view.restore(anchor)
      finish()
      schedule()
    }
    async function load(){
      if(!active()||loading||meta.done||failed||explore?.active||explore?.editing)return
      loading=true
      layout.grid.setAttribute('aria-busy','true')
      footer.replaceChildren()
      const source=stream
      const live=()=>active()&&source===stream
      const showLoading=setTimeout(()=>{if(live()&&loading&&!explore?.active)footer.replaceChildren(moreTitles)},140)
      try{
        const batch=await source.next()
        if(!live())return
        cycles++
        integrate(batch)
      }catch(error){
        if(!live())return
        failed=true
        if(explore?.active)return
        layout.grid.setAttribute('aria-busy','false')
        footer.replaceChildren(el('span','',uiText('No se cargaron más títulos.')),retry)
        if(error.missing)missingNotice(error)
      }finally{
        clearTimeout(showLoading)
        if(live()){loading=false;schedule()}
      }
    }
    const watcher=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting))schedule()
    },{root:main,rootMargin:'0px 0px '+margin+'px'})
    const visibility=new MutationObserver(schedule)
    visibility.observe(main,{attributes:true,attributeFilter:['inert']})
    watcher.observe(footer)
    document.addEventListener('visibilitychange',schedule)
    const receive=()=>{
      if(!active()||loading)return
      const batch=stream.drain()
      if(batch){
        failed=false
        integrate(batch)
      }
    }
    if(!search){
      explore=NekoExplore.mount({
        page,main,controls,state,current,initial:selection,meta,el,btn,icon,options,persist,autocomplete,
        profileID:studio.profile().id,
        home:()=>[...(state.learning?studio.knowledge?.recent.values?.()||[]:[]),
          ...['featured','recent','top','latest','ovas','donghua','gallery'].flatMap(k=>data?.[k]||[])],
        decorate:item=>{
          const card=studio.knowledge?.decorate(item)||item
          return state.ratingsOnline?studio.radar.decorate(card):card
        },
        open:item=>details(item),
        priority:rows=>CR.priority(rows,state.region),
        foreground:()=>active()&&!player&&!detail&&!popup&&!settings&&!studio.active,
        reset:()=>navigate('browse',{},false),
        replaceScope:row=>navigate('browse',{explore:row},false),
        resize(){layout.view.sync();schedule()},
        anchor:()=>layout.view.anchor(),
        restore:a=>layout.view.restore(a),
        display(rows,f){
          if(!active())return
          params=rows?{...current,explore:f}:{...current}
          page.local=rows||liveRows
          presence?.results(page)
          if(!rows&&failed){failed=false}
          draw()
          finish()
          schedule()
        }
      })
      explore.update(liveRows,true)
      layout.view.sync()
      if(filterPhrase)explore.applyPhrase(filterPhrase)
    }
    stream.onReady(receive)
    Object.assign(session,{
      view:layout.view,
      profileChanged:()=>explore?.profileChanged(),
      schedule,
      restart(){
        if(meta.done)return
        const cursor=stream.snapshot()
        stream.close()
        stream=Catalog.feed(current,'all',cursor)
        stream.onReady(receive)
        loading=failed=false
        finish()
        schedule()
      },
      snapshot:()=>({...meta,cycles,items:liveRows.slice(),original:original.slice(),additions:additions.slice(),cursor:stream.snapshot()}),
      destroy(){
        explore?.destroy()
        stream.close()
        watcher.disconnect()
        visibility.disconnect()
        cancelAnimationFrame(timer)
        document.removeEventListener('visibilitychange',schedule)
        layout.destroy()
      }
    })
    finish()
    schedule()
  }
  function storyResults(text,hits){
    const page=titlePage(uiText('Por la historia'))
    page.classList.add('results','na-story')
    const caption=el('div','na-summary')
    caption.append(icon('related',21),el('p','','«'+text+'»'))
    const ask=()=>studio.open('chat',text)
    if(hits.length)caption.append(btn('na-ask',uiText('Preguntar a Mika'),ask,'mascot',18))
    page.append(caption)
    main.replaceChildren(page)
    if(hits.length){
      page.local=hits
      const [lead,...other]=hits
      const stage=el('div','grid na-feature'),info=el('div','na-about')
      const poster=btn('hit',uiText('Abrir ')+lead.title,()=>details(lead),'',0,false)
      poster.dataset.slug=lead.slug
      setSource(poster,lead)
      const image=pic(cover(lead)||lead.image,'',false,lead.image)
      image.fetchPriority='high'
      poster.append(image)
      const flag=el('div','na-lead',uiText('Coincidencia principal'))
      flag.prepend(icon('glint',17))
      const metadata=el('div','na-facts'),description=el('p','na-overview')
      const fields=[lead.year,labelOf(lead),!standalone(lead)&&lead.total?lead.total+' ep.':'',lead.runtime,lead.studio]
      if(lead.reception?.score){
        const score=el('b','',lead.reception.score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','))
        score.prepend(icon('fullStar',16));score.title=lead.reception.label||uiText('Valoración sobre 10')
        metadata.append(score)
      }
      for(const part of fields.filter(Boolean))metadata.append(el('span','',part))
      const tags=el('div','na-genres')
      for(const g of (lead.genres||[]).slice(0,5))tags.append(el('span','',uiText(g)))
      const actions=el('div','actions')
      actions.append(btn('action white',uiText('Ver ficha'),()=>details(lead),'deck',19),saveButton(lead,20))
      description.textContent=lead.summary||''
      info.append(flag,el('h2','',lead.title),metadata,tags,description,actions)
      stage.append(poster,info)
      page.append(stage)
      let layout
      if(other.length){
        page.append(el('h2','na-more',uiText('Otras coincidencias')))
        layout=attachList(page,page,'poster',other)
        surface={view:layout.view,destroy:layout.destroy}
      }
      if(!lead.summary&&NekoTaste.allowed(lead)){
        Catalog.series(lead.slug,origin(lead)).then(show=>{
          if(!page.isConnected||!show?.summary||!same(lead,show)||!NekoTaste.allowed(show))return
          if(lead.year&&show.year&&String(lead.year)!==String(show.year))return
          description.textContent=show.summary
          layout?.view.sync()
        }).catch(()=>{})
      }
    }else{
      const hint=state.assistantAI?uiText('Prueba con otro detalle de la historia o consulta a Mika.'):uiText('La búsqueda por historia usa la IA local. Puedes activarla en tu perfil o buscar por nombre.')
      page.append(status(uiText('Sin coincidencias claras'),hint,state.assistantAI?ask:focusSearch,state.assistantAI?uiText('Preguntar a Mika'):uiText('Buscar título'),state.assistantAI?'mascot':'search'))
    }
  }
  function finishSplash() {
    if(!firstPaint)return
    firstPaint=false
    const n=$('#splash')
    n.classList.add('done')
    setTimeout(()=>n.remove(),420)
  }
  function expandSearch(focus=true) {
    $('#searchbox').classList.add('expanded')
    if (focus)query.focus()
  }
  function focusSearch() {
    resolving=null
    if(player) stopMovie()
    if(detail) closeDetail(false)
    cleanOverlays()
    expandSearch()
    query.select()
    if(!autocomplete.visible())globalSearch.refresh()
  }
  function endSearch() {
    autocomplete?.close()
    query.blur()
    query.value=''
    $('#searchbox').classList.remove('expanded')
    if(route==='search')restorePage(beforeSearch)
  }
  function position(){
    let saved=0
    if(surface?.snapshot&&route==='browse'){
      saved=++version
      snapshots.set(saved,surface.snapshot())
      if(snapshots.size>3)snapshots.delete(snapshots.keys().next().value)
    }
    return {route,params,scroll:main.scrollTop,slide:heroIndex,anchor:surface?.view?.anchor(),saved,
      rails:$$('.rail .strip').map(n=>n.scrollLeft)}
  }
  function restorePage(prev){
    if(!prev){navigate('home',{},false);return}
    heroIndex=prev.slide
    const pending=navigate(prev.route,prev.params,false,snapshots.get(prev.saved))
    const id=revision
    pending.then(()=>{
      if(id!==revision)return
      snapshots.delete(prev.saved)
      if(prev.anchor&&surface?.view)surface.view.restore(prev.anchor)
      else{
        main.scrollTop=prev.scroll
        surface?.view?.sync()
      }
      $$('.rail .strip').forEach((n,i)=>{n.scrollLeft=prev.rails[i]||0;n.updateEdges?.()})
    })
  }
  async function navigate(to, args={},push=true,cache=null) {
    resolving=null
    invalidateHome()
    if(to==='search'&&route!=='search')beforeSearch=position()
    else if(to!=='search')beforeSearch=null
    autocomplete?.close()
    cleanOverlays()
    if(player)stopMovie()
    if(detail)closeDetail(false)
    lastFocus=null
    if(to!=='search') {
      query.blur()
      query.value=''
      $('#searchbox').classList.remove('expanded')
    }
    if(push&&to!==route&&route!=='search'){
      undo.push(position())
      if(undo.length>20)undo.shift()
    }
    stopTimeline()
    releaseSurface()
    releaseRows()
    changeSlide=null
    featured=null
    spotlight=null
    if(to!=='home')heroIndex=0
    if(to!==route&&!reduce()&&!firstPaint){
      const order=['home','browse','news','saved','search']
      bar.classList.remove('nf-moving')
      bar.classList.toggle('nf-return',order.indexOf(to)<order.indexOf(route))
      requestAnimationFrame(()=>{if(route===to)bar.classList.add('nf-moving')})
    }
    route=to
    presence?.navigate()
    document.body.dataset.section=to
    params={...args}
    const id=++revision
    main.scrollTop=0
    for(const n of $$('nav [data-route]')) {
      if(n.dataset.route===to)n.setAttribute('aria-current','page')
      else n.removeAttribute('aria-current')
    }
    alignTab()
    bar.classList.toggle('solid',!['home','saved','browse'].includes(to))
    bar.classList.remove('scrolled')
    post('screen',to)
    const showLoading=setTimeout(()=>{if(id===revision)main.replaceChildren(waiting())},130)
    try {
      if(to==='home'||to==='news'){
        const current=data||await Catalog.home('all',{allowEmpty:true,onUpdate:next=>{
          if(id!==revision)return
          data=next
          missingNotice(next)
          if(route==='news'&&!main.scrollTop&&!studio.active&&!detail&&!settings&&!player&&!channelSession&&
            !main.contains(document.activeElement)&&!$('.releases',main)?.dataset.interacted)news()
          if(onHome()&&!main.scrollTop&&!studio.active&&!detail&&!settings&&
            !main.contains(document.activeElement)&&!$('.homepage',main)?.dataset.interacted)home()
        }})
        if(id!==revision)return
        data=current
        missingNotice(data)
        to==='news'?news():home()
        if(studio.knowledge&&to==='home'){
          const live=()=>id===revision&&route==='home'&&!player&&!channelSession
          const seeds=NekoTaste.analyze(state).seeds.filter(NekoShortlist.safe).slice(0,32)
          const rows=[...seeds,...NekoHome.catalog(current)]
          studio.knowledge.learn(rows,live).then(()=>{if(live())refreshPersonal(false)}).catch(()=>{})
        }
        if(to==='home'&&!state.onboardingDone&&(!globalThis.testing||globalThis.nekoTestWelcome)){
          setTimeout(()=>{
            if(id===revision&&route==='home'&&!studio.active&&!detail&&!settings&&!player&&!channelSession&&
              !document.querySelector('dialog[open]')&&document.activeElement!==query)studio.introduce()
          },460)
        }
      } else if(to==='search'&&Array.isArray(args.story))storyResults(args.q,args.story)
      else if (to==='saved')library()
      else await listing(id,cache)
    } catch(err) {
      if(id===revision) {
        releaseSurface()
        main.replaceChildren(status(uiText('No se pudo cargar el catálogo'),uiText('Revisa tu conexión o vuelve a intentarlo.'),()=>{clearCatalog();navigate(to,args,false)}))
      }
    } finally {
      clearTimeout(showLoading)
      if(id===revision) finishSplash()
    }
  }
  function rememberControl(button) {
    const hero=button.closest('.billboard')
    const tile=button.closest('.tile')
    const hit=tile?.querySelector('.hit')
    lastFocus={button,card:hit?.dataset,rail:tile?.classList[1],hero:hero&&
      (button.matches('.white')?'.white':'.dark')}
  }
  // Keep the poster and details card spatially connected without moving the
  // virtual row or blocking the dialog while details load.
  function linkDetailPoster(modal,origin,returning=false){
    if(reduce()||document.hidden||!origin?.isConnected)return
    const source=origin.closest('.nk-contender')?.querySelector('.hit img')||
        origin.closest('.nk-feature')?.querySelector('.nk-print img')||
        origin.closest('.tile')?.querySelector('.frame img')||origin.querySelector('.nh-cover img')||
        origin.closest('.nl-feature')?.querySelector('.nl-art img')
    const target=$('.sheet.cinema .cinema-print img,.sheet:not(.cinema) .nd-print img',modal)
    if(!source||!target||!source.naturalWidth||source.naturalWidth>=source.naturalHeight||source.src!==target.src)return
    const rect=source.getBoundingClientRect()
    if(!rect.width||rect.top<bar.offsetHeight-1||rect.bottom>innerHeight+1||rect.left<0||rect.right>innerWidth)return
    // Without the entrance transform, the target box already has its final size.
    modal.classList.add('nd-linked')
    const frame=target.getBoundingClientRect()
    if(!frame.width||frame.top<0||frame.bottom>innerHeight){
      modal.classList.remove('nd-linked')
      return
    }
    const copy=source.cloneNode()
    copy.removeAttribute('loading')
    copy.alt=''
    copy.className='nd-flight'
    copy.setAttribute('aria-hidden','true')
    function position(from,to){
      Object.assign(copy.style,{left:to.x+'px',top:to.y+'px',width:to.width+'px',height:to.height+'px'})
      const dx=from.x+from.width/2-to.x-to.width/2
      const dy=from.y+from.height/2-to.y-to.height/2
      copy.style.setProperty('--nd-from','translate('+dx+'px,'+dy+'px) scale('+(from.height/to.height)+')')
    }
    if(returning)position(frame,rect)
    else position(rect,frame)
    copy.classList.toggle('nd-return',returning)
    source.classList.add('nd-transit')
    target.parentElement.classList.add('nd-transit')
    overlays.append(copy)
    // Ratings and the movie synopsis can arrive during the transition.
    const observer=returning?null:new ResizeObserver(()=>{
      const destination=target.getBoundingClientRect()
      if(!destination.width||destination.bottom>innerHeight)finish()
      else position(rect,destination)
    })
    const finish=()=>{
      if(modal.finishFlight!==finish)return
      observer?.disconnect()
      modal.removeEventListener('scroll',finish)
      copy.remove()
      source.classList.remove('nd-transit')
      target.parentElement?.classList.remove('nd-transit')
      clearTimeout(timer)
      modal.finishFlight=null
    }
    const timer=setTimeout(finish,returning?210:405)
    observer?.observe(target.closest('.detail-art'))
    modal.addEventListener('scroll',finish,{once:true})
    copy.addEventListener('error',finish,{once:true})
    copy.addEventListener('animationend',finish,{once:true})
    copy.addEventListener('animationcancel',finish,{once:true})
    modal.finishFlight=finish
  }
  function restoreControl() {
    if(!lastFocus)return
    const {button,card,rail,hero}=lastFocus
    let target=button
    if(!target.isConnected&&hero)target=$('.billboard .actions '+hero)
    if(!target?.isConnected&&card){
      const matches=$$('.tile.'+rail+' .hit',main)
      const row=$$('.'+rail+'-rail .strip',main).find(strip=>strip.indexOfCard?.(card)>=0)
      target=row?.hitAt(row.indexOfCard(card))||matches.find(n=>same(n.dataset,card))||matches[0]||$('.issue-latest .hit')
      if(rail==='continue'&&target?.closest('.strip')){
        const strip=target.closest('.strip')
        const rect=target.getBoundingClientRect()
        if(rect.x<0||rect.right>innerWidth)strip.scrollLeft=target.parentElement.offsetLeft-parseFloat(getComputedStyle(strip).paddingLeft)
      }
    }
    lastFocus=null
    if(!target?.isConnected)return
    target.focus({preventScroll:true})
    const frame=target.closest('.tile')?.querySelector('.frame')
    if(frame&&!reduce())frame.animate([
      {outline:'2px solid transparent',outlineOffset:'7px'},
      {outline:'2px solid '+getComputedStyle(frame).getPropertyValue('--accent'),outlineOffset:'2px',offset:.32},
      {outline:'2px solid transparent',outlineOffset:'2px'}
    ],{duration:560,easing:'ease-out'})
  }
  function closeDetail(animate=true) {
    cancelPick()
    hideMenu()
    const old=detail
    if(!old)return
    old.finishFlight?.()
    if(animate&&!old.trail.length)linkDetailPoster(old,lastFocus?.button,true)
    old.detach?.()
    detail=null; picked=null
    presence?.leaveTitle()
    main.inert=false;bar.inert=false
    if(!animate||reduce())old.remove()
    else {
      old.classList.add('closing');old.inert=true
      setTimeout(()=>old.remove(),205)
    }
    if(animate)studio?.flush()
    if(animate&&needsHome)refreshPersonal()
    if(animate&&returnStudio){
      const view=returnStudio
      returnStudio=''
      studio.open(view)
    }else if(animate)restoreControl()
  }
  function offerDownload(record,source,request,fromDetail=false){
    const hidden=!NekoPlatforms.safe(record)||!NekoPlatforms.safe(source)
    if(request.automatic&&(fromDetail||hidden||request.reason!=='direct'||globalThis.nekoLimitPrefetch||!journal?.auto(record)))return
    const direct=request.reason==='direct'
    if(!request.automatic&&direct)usage?.hit('downloads')
    post(fromDetail?'detailDownload':request.automatic?'automaticDownload':'download',{
      source:origin(record),slug:record.slug,number:String(record.number??''),
      title:String(record.title||source.title||'Neko').slice(0,180),
      label:hidden?'':cinema.part(record),presentation:cinema.format(record),hidden,
      ...(direct&&Number.isFinite(request.expectedSeconds)?{expectedSeconds:request.expectedSeconds}:{}),
      url:direct?request.url:'',reason:request.reason,height:request.height||0
    })
  }
  function detailDownloads(modal,available){
    const en=globalThis.NekoLocale?.english
    const strings={
      available:[uiText('Descargar'),'download'],
      pending:[en?'Cancel':'Cancelar','loading'],
      saved:[en?'Downloaded':'Descargado','check'],
      loading:[en?'Downloading':'Descargando','download'],
      paused:[en?'Paused':'En pausa','pause'],
      queued:[en?'Queued':'En cola','clock'],
      failed:[en?'Check download':'Revisar descarga','alert']
    }
    const matches=(a,b)=>same(a,b)&&String(a.number)===String(b.number)
    const status=row=>copyOf(row)?'saved':downloadJobs.find(job=>matches(job,row))?.status||
      (pending&&matches(pending.row,row)?'pending':'available')
    let pending
    modal.syncDownloads=()=>{
      for(const button of $$('.nd-download',modal))button.updateDownload()
    }
    const checking=en?'Checking download availability…':'Comprobando la descarga…'
    const cancel=()=>{
      if(!pending)return
      pending.controller.abort()
      pending=null
      const notice=$('#notice')
      if(notice.lastChild?.textContent===checking)notice.classList.remove('visible')
    }
    async function request(row){
      const mode=status(row)
      cancel()
      modal.syncDownloads()
      if(mode==='pending')return
      if(mode!=='available')return post('downloads')
      if(navigator.onLine===false)return alertUser(en?'Connect to the internet to download this video.':'Necesitas conexión para descargar este vídeo.')
      const controller=new AbortController()
      const task=pending={row,controller}
      const timer=setTimeout(()=>controller.abort(),24000)
      modal.syncDownloads()
      alertUser(checking)
      try{
        const candidate=await NekoStandby.download(row,controller.signal)
        if(task!==pending||!available())return
        if(status(row)!=='pending')return post('downloads')
        if(controller.signal.aborted)throw Error()
        if(candidate?.reason==='direct')offerDownload(row,candidate.edition,candidate,true)
        else if(candidate?.reason==='protected')alertUser(en?'This edition doesn’t allow downloads.':'Esta edición no permite descargas.')
        else alertUser(en?'No compatible download found for this video.':'No se encontró una descarga compatible para este vídeo.')
      }catch{
        if(task===pending&&available())alertUser(en?'Couldn’t check the download. Try again.':'No se pudo comprobar la descarga. Vuelve a intentarlo.')
      }finally{
        clearTimeout(timer)
        if(pending===task){cancel();modal.syncDownloads()}
      }
    }
    function add(parent,episode,compact=false){
      if(!episode?.number||!pathOK(episode)||!['jk','av','tio','hl','ht'].includes(origin(episode)))return
      const row=withFormat(extension(episode,episode.number)||episode,episode)
      if(channel(row)||official(row))return
      const button=btn('nd-download '+(compact?'nd-episode-download':'nd-video-download'),'',()=>request(row),'',0,false)
      button.dataset.number=row.number
      button.updateDownload=()=>{
        const mode=status(row)
        if(button.dataset.status===mode)return
        button.dataset.status=mode
        const [text,symbol]=strings[mode]
        const context=cinema.part(row)
        const action=mode==='pending'?(en?'Cancel download check':'Cancelar comprobación'):
          mode==='available'?text:text+' · '+uiText('Abrir descargas')
        button.title=action+(context?' · '+context:'')
        button.setAttribute('aria-label',button.title)
        button.setAttribute('aria-busy',String(mode==='pending'))
        button.replaceChildren(icon(symbol,compact?18:20))
        if(!compact)button.append(el('span','',text))
      }
      button.updateDownload()
      parent.append(button)
    }
    return {add,cancel}
  }
  function details(item,previous=[],via='') {
    dismissNotice?.()
    closeQuick()
    autocomplete?.close()
    resolving=null
    if(!item)return
    for(const closing of $$('.backdrop.closing',overlays))closing.finishFlight?.()
    cleanOverlays()
    const fromPlayer=!!player
    if(player)stopMovie()
    const trail=detail?.trail||previous
    if(detail){
      if(via!=='back'&&!same(picked,item)){
        if(via==='saga'||detail.onRelated||detail.filmRelated){
          trail.push({...picked,returnRelated:!!detail.onRelated||!!detail.filmRelated,returnScroll:detail.scrollTop,returnSaga:via==='saga'})
        }else if(item.reroll&&picked?.surprise)trail.push(picked)
      }
      if(trail.length>24)trail.shift()
      closeDetail(false)
    } else if(!fromPlayer&&!lastFocus&&document.activeElement?.matches('button'))rememberControl(document.activeElement)
    const modal=detail=el('div','backdrop'+(item.surprise?' surprise':''))
    modal.trail=trail
    picked={...item,reroll:false}
    const sheet=setSource(el('article','sheet'),item)
    sheet.dataset.slug=item.slug
    const originCard=lastFocus?.button.closest('.tile')?.getBoundingClientRect()
    if(originCard?.width&&!trail.length&&!fromPlayer){
      sheet.style.setProperty('--card-x',Math.round((originCard.x+originCard.width/2)/innerWidth*100)+'%')
      sheet.style.setProperty('--card-y',Math.round(originCard.y+originCard.height/2)+'px')
    }
    sheet.setAttribute('role','dialog')
    sheet.setAttribute('aria-modal','true')
    sheet.setAttribute('aria-label',item.title)
    modal.onmousedown=e=>{if(e.target===modal)closeDetail()}
    modal.onscroll=hideMenu
    const close=btn('circle close-details',uiText('Cerrar'),()=>closeDetail(),'close',19,false)
    const hero=el('div','detail-art')
    const copy=el('div','detail-copy')
    const name=el('h1','',item.title)
    const meta=el('div','detail-meta')
    const buttons=el('div','actions')
    const wideArt=official(item)||standalone(item)?'':artFor(item)
    const artSource=wideArt || cover(item)
    const image=pic(artSource,'',false,wideArt?cover(item):item.image)
    image.fetchPriority='high'
    if(wideArt)hero.classList.add('still-frame')
    if(!wideArt)hero.classList.add('poster-art')
    if(isHL(item))hero.append(icon('mascot',245))
    hero.append(image,copy)
    const artPoster=cover(item)
    if(artPoster&&!isHL(item)&&!channel(item)&&!item.surprise&&!standalone(item)){
      const print=el('div','nd-print')
      print.setAttribute('aria-hidden','true')
      const jacket=pic(artPoster,'',false)
      jacket.fetchPriority='high'
      jacket.addEventListener('load',()=>{
        if(jacket.naturalWidth>jacket.naturalHeight)print.remove()
      },{once:true})
      print.append(jacket)
      hero.append(print)
    }
    copy.append(meta,name,buttons)
    if(item.surprise){
      const badge=el('div','draw-badge')
      badge.append(icon('dice',21),el('span','',item.personalPick?uiText('Sorpresa para ti'):uiText('Sorpréndeme')))
      if(item.recommendationReason)badge.title=item.recommendationReason
      hero.append(badge)
      modal.classList.toggle('rerolled',!!item.reroll)
      settle(modal)
    }
    const content=el('section','sheet-main')
    const closeArea=el('div','close-holder')
    presence?.title(closeArea,item)
    closeArea.append(close)
    sheet.append(closeArea,hero,content)
    if(trail.length){
      const prev=trail.at(-1)
      const back=btn('detail-previous',uiText('Volver a ')+prev.title,()=>{
        details(trail.pop(),trail,'back')
      },'back',18,false)
      back.append(el('span','',item.surprise?uiText('Anterior'):uiText('Volver')))
      back.title=back.getAttribute('aria-label')
      hero.append(back)
    }
    modal.append(sheet)
    overlays.append(modal)
    if(presence?.visible)sheet.setAttribute('aria-owns','mika-dock')
    close.focus({preventScroll:true})
    main.inert=true;bar.inert=true
    const start=(episode,fromStart=false)=>{
      if(!episode||detail!==modal)return
      picked={...picked,returnNumber:episode.number}
      playItem(episode,null,fromStart)
    }
    const region=state.region
    const available=()=>detail===modal&&region===state.region
    const downloads=detailDownloads(modal,available)
    let entries
    const discover=show=>entries??=item.platformMatch?Promise.resolve([item.platformMatch]):providerData(show.title)
    const reviews=NekoRatings.create({el,icon,active:available,discover,online:state.ratingsOnline,
      onChange:(show,snapshot)=>{
        if(NekoTaste.allowed(show))studio.radar.rate(show,snapshot)
        $('.ns-opinions',modal)?.reader?.refresh()
      }})
    copy.append(reviews.box)
    modal.collapseReviews=reviews.collapse
    let rollLink='',noLocal=false
    const visit=btn('action roll-open',uiText('Abrir Crunchyroll'),()=>{
      if(!available())return
      if(rollLink)post('provider',rollLink)
      else post('searchCrunchyroll',item.title)
    },'external',18)
    function offer(show,entry=null){
      if(!available()||isHL(item)||channel(item)||!NekoPlatforms.safe(show))return
      const known=CR.lookup(show,region)
      const url=known?.url||CR.link(entry)||CR.checkedURL(show.crURL)
      if(!url&&!known?.direct)return
      rollLink=url
      const label=!url?uiText('Buscar en Crunchyroll'):noLocal?uiText('Abrir Crunchyroll'):uiText('Ver en Crunchyroll')
      visit.querySelector('span').textContent=label
      visit.classList.toggle('primary-out',noLocal)
      const reason=known?.direct?uiText('Temporada ')+known.season+' · '+CR.regions[region]:uiText('Disponibilidad según tu región y cuenta')
      visit.title=uiText('Abrir Crunchyroll en el navegador · ')+reason
      visit.setAttribute('aria-label',visit.title)
      if(!buttons.contains(visit)){
        const save=$(':scope > [data-save]',buttons)
        buttons.insertBefore(visit,save||null)
      }
    }
    async function checkOffer(show,playable=false){
      if(!NekoPlatforms.safe(show)||isHL(show)||channel(show)||!available())return
      const record=CR.lookup(show,region)
      let entry=null
      if(!record?.url){
        try{
          const entries=await discover(show)
          if(!available())return
          entry=CR.candidate(show,entries)
        }catch{}
      }
      if(!available())return
      offer(show,entry)
      try{
        await CR.check(show,entry,region,playable)
        if(available())offer(show,entry)
      }catch{}
    }
    let endTimer,cinemaPoster,premiere
    const altTitle=el('div','cinema-alias')
    const meter=el('div','cinema-progress')
    buttons.before(altTitle,meter)
    modal.detach=()=>{downloads.cancel();clearTimeout(endTimer);$('.ns-opinions',modal)?.reader?.cancel();reviews.destroy()}
    function paintMeta(show,kind=cinema.format(show)){
      const film=kind==='film'||kind==='parts'
      const special=kind==='single'
      const localized=film||special?show.title:show.title.replace(/(\d+)(?:st|nd|rd|th) Season$/i,uiText('Temporada $1'))
      const chars=localized.length
      name.classList.toggle('long',chars>28)
      name.classList.toggle('extra',chars>66)
      name.textContent=localized
      name.title=show.title
      sheet.dataset.presentation=kind
      sheet.classList.toggle('cinema',film||special)
      const labels=[]
      if(isHL(show))labels.push(el('strong','source-mark','+18'))
      if(film||special){
        const format=el('strong','detail-format',cinema.title(show,kind))
        format.prepend(icon('cinema',21))
        labels.push(format)
        const alt=String(show.originalTitle||'').trim()
        altTitle.textContent=alt&&alt.toLowerCase()!==localized.toLowerCase()?alt:''
        const poster=cover(show)||cover(item)
        if(poster&&cinemaPoster!==poster&&!isHL(item)){
          cinemaPoster=poster
          const print=pic(poster,'',false)
          print.fetchPriority='high'
          const well=el('div','cinema-print')
          well.setAttribute('aria-hidden','true')
          well.append(print)
          $('.cinema-print',hero)?.remove()
          hero.append(well)
          if(image.getAttribute('src')!==poster)image.src=poster
        }
      }else{
        altTitle.textContent=''
        if(show.type)labels.push(el('strong','detail-format',prettify(show.type)))
      }
      if(show.year)labels.push(el('span','nd-year',show.year))
      if(typeof show.duration==='string'&&show.duration){
        labels.push(el('span','detail-runtime',show.duration.replace(/\s+(?:por ep(?:isodio)?\.?|cada uno)\s*$/i,'')))
      }
      if(premiere){
        const badge=el('span','nprem-badge',uiText('Por estrenar'))
        badge.prepend(icon('clock',16))
        labels.push(badge)
      }else if(show.status&&!cinema.announced(show)&&!film&&!special)labels.push(el('span','detail-status',prettify(show.status)))
      meta.replaceChildren(...labels)
    }
    function updateTiming(show,film,mark,finished){
      clearTimeout(endTimer)
      meter.replaceChildren()
      $('.cinema-end',meta)?.remove()
      if(!film)return
      const finish=el('span','cinema-end')
      const estimate=()=>{
        if(!available())return
        const data=cinema.timing(show,mark,finished,globalThis.nekoPlaybackSpeed?.())
        if(!data)return
        let runtime=$('.detail-runtime',meta)
        if(!runtime){runtime=el('span','detail-runtime');meta.append(runtime)}
        runtime.textContent=data.runtime
        finish.textContent=uiText('Termina ')+(data.tomorrow?uiText('mañana '):'')+uiText('a las ')+data.end
        finish.title=uiText('Hora aproximada a ')+String(data.speed).replace('.',globalThis.NekoLocale?.english?'.':',')+uiText('×, sin pausas')
        if(!finish.isConnected)meta.append(finish)
        endTimer=setTimeout(estimate,60000-Date.now()%60000+25)
        return data
      }
      const data=estimate()
      if(!data?.percent)return
      const track=el('span','cinema-track')
      const fill=el('span')
      fill.style.width=data.percent+'%'
      track.append(fill)
      track.setAttribute('role','progressbar')
      track.setAttribute('aria-label',uiText('Progreso'))
      track.setAttribute('aria-valuenow',String(Math.round(data.percent)))
      const unit=data.remaining==='1 h'||data.remaining==='1 min'?uiText(' restante'):uiText(' restantes')
      meter.append(track,el('span','',data.remaining+unit))
    }
    const updateButtons=(row,first,seenAction)=>{
      if(premiere){
        if(!buttons.contains(premiere.pass))buttons.replaceChildren(premiere.pass)
        offer(row)
        return
      }
      const kind=cinema.format(row),solo=cinema.solo(kind)
      const resume=item.pasted&&!solo?null:preferred(row)
      const play=solo?first:resume||first
      const mark=solo&&first?watched(first):null
      const finished=completed(mark)
      const restore=buttons.contains(document.activeElement)
      const reroll=$('.reroll',buttons)
      const wasSave=document.activeElement?.hasAttribute('data-save')
      const wasReroll=document.activeElement?.classList.contains('reroll')
      const wasLink=document.activeElement===visit
      const wasSeen=document.activeElement?.classList.contains('cinema-seen')
      const wasRestart=document.activeElement?.classList.contains('cinema-restart')
      buttons.replaceChildren()
      if(play){
        const label=item.pasted&&play.number&&!solo?uiText('Reproducir · ')+cinema.part(play,true):cinema.action(play,solo?mark:resume,finished)
        buttons.append(btn('action white',label,()=>start(play),finished?'refresh':'play',20))
        hintResume(buttons.firstChild,()=>play)
        if(solo&&mark?.seconds&&!finished){
          buttons.append(btn('circle cinema-restart',uiText('Ver desde el principio'),()=>start(play,true),'begin',21,false))
        }
      }
      if(item.surprise&&play)buttons.append(reroll||btn('action dark reroll',solo?uiText('Otro título'):uiText('Otra serie'),surprisePick,'shuffle',22))
      const save=detailSave(row)
      buttons.append(save)
      if(globalThis.nekoHandsetActive&&globalThis.nekoTogether?.canQueue?.(row)){
        const label=globalThis.NekoLocale?.english?'Queue for this TV session':'Añadir a la cola de la TV'
        const button=btn('circle',label,async()=>{
          button.disabled=true
          const ok=await globalThis.nekoTogether?.queue?.(row)
          button.disabled=false
          const en=globalThis.NekoLocale?.english
          alertUser(ok?(en?'Added to the TV queue':'En la cola de la TV'):
            (en?'Check the connection or remove a title from the queue.':'Revisa la conexión o quita un título de la cola.'))
        },'addList',21,false)
        buttons.append(button)
      }
      if(solo&&play&&seenAction&&remember(play)){
        const action=kind==='film'?(finished?uiText('Marcar como no vista'):uiText('Marcar como vista')):(finished?uiText('Marcar como no visto'):uiText('Marcar como visto'))
        const seen=btn('circle cinema-seen',action,()=>seenAction(play,!finished),finished?'check':'eye',21,false)
        seen.setAttribute('aria-pressed',String(finished))
        buttons.append(seen)
      }
      updateTiming(row,solo&&!!play&&!!seenAction,mark,finished)
      offer(row)
      if(restore){
        const focus=wasSave?save:wasLink?visit:wasReroll?$('.reroll',buttons):wasSeen?$('.cinema-seen',buttons):wasRestart?$('.cinema-restart',buttons):null
        ;(focus||buttons.firstChild)?.focus({preventScroll:true})
      }
    }
    paintMeta(item)
    if(!official(item)&&!cinema.announced(item))updateButtons(item,standalone(item)?null:{...item,number:item.pasted?item.returnNumber:''})
    if(!trail.length&&!fromPlayer&&!item.surprise)linkDetailPoster(modal,lastFocus?.button)
    const totalLabel=el('span','detail-count')
    const setTotal=n=>{totalLabel.textContent=n? String(n):''}
    if(official(item)){
      sheet.classList.add('international')
      reviews.load(item)
      buttons.append(detailSave(item))
      const external=async primary=>{
        noLocal=primary
        if(item.crURL||item.platformMatch){offer(item,item.platformMatch);return}
        try{
          const entries=await discover(item)
          if(available())offer(item,entries.find(it=>String(it.id)===String(item.id)))
        }catch{}
      }
      const resolve=async()=>{
        visit.remove()
        content.replaceChildren(waiting())
        const live=()=>detail===modal
        try{
          const rows=await NekoPlatforms.inCatalog([item],[],'',Catalog,live)
          if(!live())return
          if(rows.length===1){
            const {platformMatch,...show}=rows[0]
            resolveBookmark(item,show)
            const page=$('.results',main)
            if(page?.external?.some(row=>sameShow(row,item))){
              page.external=page.external.filter(row=>!sameShow(row,item))
              if(!page.local.some(row=>sameShow(row,show)))page.addLocal(show)
              if(same(lastFocus?.card,item))lastFocus.card=show
              page.rankResults()
            }
            details(show,trail)
            return
          }
          if(channelLink(item.videoURL)){
            content.replaceChildren()
            const watch=btn('action white',uiText('Reproducir'),()=>openChannel(item,item.videoURL),'play',20)
            buttons.prepend(watch)
            await external(false)
            return
          }
          const remote=status(standalone(item)?uiText('No encontramos esta película en Neko'):uiText('Sin episodios confirmados en Neko'),uiText('Puedes volver a buscar la edición integrada.'),resolve,uiText('Volver a buscar'),'search')
          content.replaceChildren(remote)
          await external(true)
          if(live()&&visit.isConnected){
            remote.classList.add('roll-empty')
            $('p',remote).textContent=uiText('Crunchyroll se abre en tu navegador. Allí se comprueban la disponibilidad, los idiomas y el acceso de tu cuenta.')
          }
        }catch{
          if(live()){
            content.replaceChildren(status(standalone(item)?uiText('No se pudo buscar el título'):uiText('No se pudo buscar la serie'),uiText('Comprueba la conexión e inténtalo de nuevo.'),resolve))
            await external(false)
          }
        }
      }
      resolve()
      return
    }
    async function fill() {
      content.replaceChildren(waiting())
      try {
        const show=await Catalog.openIndexed(item)
        if(detail!==modal)return
        if(origin(show)!==origin(item))return details(show)
        picked={...show,image:item.image||show.image||wideArt,surprise:!!item.surprise,
          pasted:!!item.pasted,returnNumber:item.returnNumber||''}
        if(!CR.lookup(show,region)?.url)visit.remove()
        let kind=Catalog.presentation(show)
        picked.presentation=kind
        paintMeta(show,kind)
        reviews.load(show)
        setTotal(show.total)
        const intro=el('div','description')
        if(channel(show)){
          const line=el('div','edition-strip channel-strip')
          line.append(el('strong','',uiText('Idioma')))
          let tracks=Object.keys(show.tracks)
          const choose=language=>{
            channelLanguage.set(show.slug,language)
            for(const b of $$('button[data-track]',line))b.setAttribute('aria-pressed',String(b.dataset.track===language))
            for(const ep of $$('.chapter',content)){
              const id=show.tracks[language][Number(ep.dataset.number)-1]
              ep.parentElement.hidden=!id
              const img=$('img',ep)
              if(img&&id&&!img.src.includes('/'+id+'/'))img.src='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'
            }
            setTotal(show.tracks[language].length)
            intro.trackChanged?.(language)
          }
          for(const language of tracks){
            const track=btn('edition',language,()=>choose(language),'languages',16)
            track.dataset.track=language
            line.append(track)
          }
          if(show.all){
            const all=btn('edition',show.full?uiText('Temporada completa'):show.slug==='bakuten-shoot-beyblade'?uiText('Lista en inglés'):uiText('Lista del canal'),()=>{
              openChannel(show,show.all)
            },'deck',17)
            line.append(all)
          }
          if(tracks.length>1||show.all)intro.append(line)
          intro.adjustLanguage=()=>choose(channelLanguage.get(show.slug)||tracks[0])
        }
        const synopsis=show.summary?.trim()
        const genres=(show.genres||[]).map(prettify).filter(Boolean)
        if(genres.length||show.studio){
          const facts=el('div','detail-facts')
          for(const genre of genres)facts.append(el('span','genre',genre))
          if(genres.length)facts.firstChild.dataset.label=genres.length===1?uiText('Género'):uiText('Géneros')
          if(show.studio){
            const studio=el('span','studio')
            studio.append(el('small','',uiText('Estudio')),document.createTextNode(show.studio))
            facts.append(studio)
          }
          intro.append(facts)
        }
        if(NekoCurator.general(show)){
          studio.radar.register(show)
          studio.knowledge?.recent.add([show])
          intro.append(studio.opinions(show,reviews))
        }
        if(synopsis){
          const blurb=el('p','collapsed',synopsis)
          const more=btn('read-more',uiText('Leer más'),()=>{
            const short=blurb.classList.toggle('collapsed')
            const text=short?uiText('Leer más'):uiText('Leer menos')
            more.firstChild.textContent=text
            more.setAttribute('aria-label',text)
            more.setAttribute('aria-expanded',String(!short))
            if(short&&blurb.getBoundingClientRect().top<0)blurb.scrollIntoView({block:'start',behavior:reduce()?'instant':'smooth'})
          })
          more.append(icon('down',14))
          more.setAttribute('aria-expanded','false')
          more.hidden=true
          intro.append(blurb,more)
          const observe=new ResizeObserver(()=>{
            if(blurb.classList.contains('collapsed'))more.hidden=blurb.scrollHeight<=blurb.clientHeight+1
          })
          observe.observe(blurb)
          const release=modal.detach
          modal.detach=()=>{release();observe.disconnect()}
        }
        const sections=el('div','detail-toolbar'),tabs=el('div','tabs')
        const block=el('div','episodes'), tools=el('div','ep-tools')
        const rows=el('div','ep-grid')
        rows.setAttribute('role','list')
        rows.setAttribute('aria-label',uiText('Episodios'))
        const problem=el('div','ep-problem')
        problem.setAttribute('role','status')
        problem.hidden=true
        const retry=btn('ep-retry',uiText('Reintentar carga de episodios'),()=>{
          for(const id of wanted)failed.delete(id)
          if(!focus&&table.length)focus={index:firstVisible,selector:'.chapter'}
          refresh()
        },'refresh',17)
        problem.append(retry)
        const eps=btn('tab active',uiText('Episodios'),()=>{if(modal.onRelated)switchTab(eps)})
        eps.prepend(icon('episodes',19))
        eps.append(totalLabel)
        eps.setAttribute('aria-pressed','true')
        tabs.append(eps)
        const routes=el('div','nt-routes')
        if(globalThis.nekoTogether?.allowed(show)){
          routes.append(btn('nt-share nt-start',uiText('Ver juntos'),()=>globalThis.nekoTogether.rooms(show),'duo',24))
          routes.append(btn('nt-share nt-send',globalThis.NekoLocale?.english?'Send title':'Enviar ficha',()=>globalThis.nekoTogether.share(show),'sendChat',18))
          routes.append(collections.shareButton(show))
        }
        if(journal&&!isHL(show))routes.append(btn('nj-ribbon',uiText('Ruta de saga'),()=>journal.open(show,{episodes:()=>table.map((slot,i)=>episodeAt(i)||{...pack(picked),number:slot.number,next:table[i+1]?.number||'',prev:table[i-1]?.number||''}),refresh:()=>{compose();refresh()}}),'episodes',17))
        if(globalThis.nekoPhone){
          const en=globalThis.NekoLocale?.english
          const compact=(selector,text)=>{
            const label=$(selector+' span',routes)
            if(label)label.textContent=text
          }
          compact('.nt-send',en?'Send':'Enviar')
          compact('.nc-share',en?'Shared list':'Lista común')
          compact('.nj-ribbon','Saga')
        }
        if(routes.childElementCount)intro.prepend(routes)
        let related,controller,relatedView,restoreTop=0
        let firstPage, pageSize=16, base=[], table=[], alternatives=[], extras=extensions.get(identity(show))||[]
        let language=channelLanguage.get(show.slug)||Object.keys(show.tracks||{})[0]
        let target=(fromPlayer&&item.number)||item.returnNumber||preferred(picked)?.number||''
        let selected='', focus=null, firstVisible=0, currentRange=[], wanted=new Set()
        const loaded=new Map(), pending=new Set(), failed=new Set()
        const active=()=>available()&&!modal.onRelated
        const detach=modal.detach
        modal.detach=()=>{
          detach?.()
          premiere?.destroy()
          relatedView?.destroy()
          controller?.destroy()
          controller=null
          wanted.clear()
        }
        function switchTab(tab){
          for(const n of tabs.children){
            n.classList.toggle('active',n===tab)
            n.setAttribute('aria-pressed',String(n===tab))
          }
          relatedView?.destroy()
          relatedView=null
          modal.onRelated=tab!==eps
          tools.hidden=modal.onRelated
          if(modal.onRelated){
            restoreTop=modal.scrollTop
            focus=null
            controller?.destroy()
            controller=null
            wanted.clear()
            block.removeAttribute('aria-busy')
            const relatedGrid=el('div','grid')
            relatedGrid.setAttribute('aria-label',uiText('Series relacionadas'))
            block.replaceChildren(relatedGrid)
            relatedView=NekoGrid({root:modal,grid:relatedGrid,count:show.related.length,
              render:index=>tile(show.related[index],'small',index)})
            const top=block.getBoundingClientRect().top
            if(top<sections.offsetHeight+18||top>innerHeight*.53){
              modal.scrollTo({top:modal.scrollTop+top-sections.offsetHeight-18,behavior:reduce()?'instant':'smooth'})
            }
          }else if(firstPage){
            mount()
            modal.scrollTop=restoreTop
            controller?.sync()
          }else loadFirst()
        }
        if(show.related?.length){
          related=btn('tab',uiText('Relacionados'),()=>{if(!modal.onRelated)switchTab(related)})
          related.setAttribute('aria-pressed','false')
          related.prepend(icon('related',19))
          tabs.append(related)
        }
        sections.append(tabs,tools)
        function layout(){
          if(kind==='series')content.replaceChildren(intro,sections,block)
          else{
            copy.append(intro)
            content.replaceChildren(...(cinema.solo(kind)?[block]:[sections,block]))
          }
          sections.classList.toggle('parts',kind==='parts')
          block.classList.toggle('cinema-body',cinema.solo(kind))
          block.classList.toggle('episodes',!cinema.solo(kind))
          if(kind==='parts'){
            eps.querySelector('span').textContent=uiText('Partes')
            rows.setAttribute('aria-label',uiText('Partes'))
            retry.setAttribute('aria-label',uiText('Reintentar carga de partes'))
            $('.glyph',eps).replaceWith(icon('cinema',19))
          }
        }
        layout()
        const announced=cinema.announced(show)||(!show.status&&cinema.announced(item))
        function updatePremiere(){
          const waiting=announced&&!table.length
          if(waiting===!!premiere)return
          sheet.classList.toggle('nprem-wait',waiting)
          block.classList.toggle('cinema-body',waiting||cinema.solo(kind))
          block.classList.toggle('episodes',!waiting&&!cinema.solo(kind))
          if(waiting){
            modal.refreshPremiere=()=>active()&&loadFirst(true)
            premieres?.restoreSchedule(picked)
            const view=premiere=cinema.premierePass({
              el,btn,icon,profile:studio.profile(),row:picked,alert:premieres?.action(picked),
              isSaved:()=>saved(picked),save:()=>toggle(picked),manage:()=>collections.choose(picked),
              check:()=>{if(active()&&premiere===view)return loadFirst(true)}
            })
            premieres?.updateSchedule(picked)
            if(state.ratingsOnline&&!isHL(show)&&!channel(show)&&NekoPlatforms.safe(show)){
              const live=()=>available()&&premiere===view&&state.ratingsOnline
              discover(show).then(entries=>live()&&cinema.premiereMedia(show,entries,providerData))
                .then(match=>{
                  if(!match||!live())return
                  view.update(match)
                  premieres?.updateSchedule(picked)
                }).catch(()=>{})
            }
          }else{
            modal.refreshPremiere=null
            premiere.destroy()
            premiere=null
            relatedView?.destroy()
            relatedView=null
            modal.filmRelated=false
          }
          paintMeta(show,kind)
        }
        const position=number=>number!==''&&number!=null?table.findIndex(v=>+v.number===+number):-1
        const ready=slot=>slot?.extra||loaded.get(slot?.page)?.[slot?.offset]
        function compose(){
          if(!firstPage)return
          const track=channel(show)&&show.tracks?.[language]
          if(track){
            table=track.flatMap((id,index)=>id?[{number:String(index+1),extra:{
              ...(firstPage.items[index]||firstPage.items[0]),number:String(index+1),
              image:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'
            }}]:[])
          }else{
            const all=new Map(base.map(slot=>[+slot.number,slot]))
            for(const ep of extras){
              if(!all.has(+ep.number))all.set(+ep.number,{number:String(ep.number),extra:ep})
            }
            const limit=Catalog.episodeLimit(show,alternatives)
            for(let n=1;n<=limit;n++){
              if(!all.has(n))all.set(n,{number:String(n),page:-Math.ceil(n/16)})
            }
            table=extras.length||limit?[...all.values()].sort((a,b)=>+a.number- +b.number):base
          }
          const actual=Catalog.presentation(show,table.length)
          if(kind!==actual){
            kind=actual
            picked.presentation=kind
            paintMeta(show,kind)
            layout()
          }
          if(kind!=='series')picked.total=table.length
          setTotal(table.length)
          if(table.length>16){
            if(!tools.childElementCount)renderTools()
            const edges=$$('.ep-bound',tools)
            edges[0].textContent=table[0].number
            edges[1].textContent=table.at(-1).number
          }else tools.replaceChildren()
          const direct=item.pasted&&!cinema.solo(kind)&&(!show.entries||position(item.returnNumber)>=0)
          noLocal=!table.length&&(cinema.solo(kind)||!direct&&!preferred(picked))
          const first=direct?episodeAt(position(item.returnNumber))||{...picked,number:item.returnNumber}:episodeAt(0)||firstPage.items[0]
          // Only standalone videos lack a chapter tile with its own download action.
          const previousDownload=$('.nd-video-download',routes)
          const restoreDownload=previousDownload===document.activeElement
          previousDownload?.remove()
          if(cinema.solo(kind)&&first)downloads.add(routes,withFormat(first,picked,kind))
          if(routes.childElementCount&&!routes.parentNode)intro.prepend(routes)
          if(!routes.childElementCount)routes.remove()
          const held=premiere?.pass.contains(document.activeElement)
          updatePremiere()
          updateButtons(picked,first,changeSeen)
          if(held&&!premiere)buttons.firstChild?.focus({preventScroll:true})
          if(restoreDownload)($('.nd-video-download',routes)||buttons.firstChild)?.focus({preventScroll:true})
        }
        function episodeAt(index){
          const slot=table[index],entry=ready(slot)
          if(!entry)return null
          const episode={...entry,year:entry.year||show.year,type:entry.type||show.type,editions:picked.editions}
          if(+episode.number===index+1||show.entries||extras.length){
            episode.next=table[index+1]?.number||''
            episode.prev=table[index-1]?.number||''
          }
          return withFormat(episode,picked,kind)
        }
        function focusWhenReady(){
          if(!focus||!controller||!active())return
          const node=controller.node(focus.index)?.querySelector(focus.selector)
          if(node){
            focus=null
            node.focus({preventScroll:true})
          }
        }
        function go(index,selector='.chapter',center=true){
          if(!controller||!table[index])return
          target=''
          selected=table[index].number
          focus={index,selector}
          $('.jumped',rows)?.classList.remove('jumped')
          const current=controller.node(index)?.querySelector('.chapter')
          current?.classList.add('jumped')
          const rect=current?.getBoundingClientRect()
          if(center||!rect||rect.top<sections.offsetHeight+8||rect.bottom>modal.clientHeight-8)controller.jump(index)
          focusWhenReady()
        }
        function renderTools(){
          const box=el('div','ep-finder')
          const find=el('input','ep-search')
          find.inputMode='decimal';find.type='search'
          find.placeholder=kind==='parts'?uiText('Ir a la parte'):uiText('Ir al episodio')
          find.setAttribute('aria-label',find.placeholder+uiText(' por número'))
          find.maxLength=8
          find.enterKeyHint='go'
          const error=el('div','ep-error')
          error.id='episode-input-error'
          error.setAttribute('role','alert')
          find.setAttribute('aria-describedby',error.id)
          const placeError=()=>{
            if(!error.textContent)return
            const r=box.getBoundingClientRect(),v=window.visualViewport
            const top=v?.offsetTop||0
            const below=top+(v?.height||innerHeight)-r.bottom
            error.classList.toggle('above',below<error.offsetHeight+12&&r.top-top>below)
          }
          const clearError=()=>{
            error.textContent=''
            find.removeAttribute('aria-invalid')
          }
          find.oninput=clearError
          box.onfocusout=e=>{if(!box.contains(e.relatedTarget))clearError()}
          const search=()=>{
            const value=find.value.trim().replace(',','.')
            const index=/^\d+(\.\d+)?$/.test(value)?position(value):-1
            if(index>=0){
              clearError()
              find.blur()
              go(index)
            }else{
              find.focus({preventScroll:true})
              find.select()
              find.setAttribute('aria-invalid','true')
              error.textContent=kind==='parts'?uiText('Esa parte no aparece en la película.'):uiText('Ese número de episodio no aparece en la serie.')
              placeError()
              if(globalThis.nekoPhone)setTimeout(()=>{if(box.isConnected)placeError()},360)
            }
          }
          find.onkeydown=e=>{
            if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search()}
            if(e.key==='Escape'&&(find.value||error.textContent)){e.preventDefault();find.value='';clearError()}
          }
          box.append(icon('search',15),find,btn('ep-go',find.placeholder,search,'right',15,false),error)
          const first=btn('ep-edge',kind==='parts'?uiText('Primeras'):uiText('Primeros'),()=>go(0),'prev',14)
          const last=btn('ep-edge',kind==='parts'?uiText('Últimas'):uiText('Últimos'),()=>go(table.length-1),'next',14)
          first.setAttribute('aria-label',kind==='parts'?uiText('Ver primeras partes'):uiText('Ver primeros episodios'))
          last.setAttribute('aria-label',kind==='parts'?uiText('Ver últimas partes'):uiText('Ver últimos episodios'))
          first.append(el('b','ep-bound'))
          last.prepend(el('b','ep-bound'))
          tools.append(box,first,last)
        }
        rows.onkeydown=e=>{
          if(e.metaKey||e.altKey||e.ctrlKey||e.isComposing)return
          const cell=e.target.closest('.chapter-wrap')
          if(!cell)return
          const i=Number(cell.getAttribute('aria-posinset'))-1
          const columns=getComputedStyle(rows).gridTemplateColumns.split(' ').length
          const index=({ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-columns,ArrowDown:i+columns,Home:0,End:table.length-1})[e.key]
          if(!Number.isInteger(index)||!table[index])return
          e.preventDefault()
          go(index,e.target.matches('.seen-toggle')?'.seen-toggle':e.target.matches('.nd-episode-download')?'.nd-episode-download':'.chapter',false)
        }
        function changeSeen(row,mark){
          clearPreparations()
          const old=watched(row)
          let replacement=null
          if(mark){
            replacement={...old,...historyRecord(row),completed:true,dismissed:false}
          }else if(old?.completed&&old.duration){
            const {completed,...previous}=old
            replacement=previous
          }
          shelf.replace(row,replacement,sameShow)
          persist()
          reloadHomeRows()
          $('.billboard')?.refreshPlayback?.()
          syncProgress()
          if(cinema.solo(kind)){
            compose()
            return
          }
          focus={index:position(row.number),selector:'.seen-toggle'}
          compose()
          refresh()
        }
        function key(index){
          const slot=table[index]
          const ep=ready(slot)
          if(!ep)return 'pending/'+slot.page+'/'+slot.number+'/'+failed.has(slot.page)+'/'+table.length
          const mark=watched(ep)
          return [identity(ep),ep.number,language,mark?.seconds,mark?.duration,mark?.completed,table.length,picked.editions?.join()].join('/')
        }
        function render(index){
          const episode=episodeAt(index)
          const wrap=el('div','chapter-wrap')
          if(!episode){
            const failedPage=failed.has(table[index].page)
            wrap.classList.add('ep-placeholder')
            if(failedPage)wrap.classList.add('ep-unavailable')
            wrap.setAttribute('aria-label',failedPage?(kind==='parts'?uiText('No se pudo cargar la parte'):uiText('No se pudo cargar el episodio')):(kind==='parts'?uiText('Cargando parte'):uiText('Cargando episodio')))
            wrap.append(el('div','chapter-image'),el('div','chapter-label',(kind==='parts'?uiText('Parte '):uiText('Episodio '))+table[index].number))
            return wrap
          }
          const card=btn('chapter',cinema.part(episode),()=>start(episode),'',0,false)
          card.removeAttribute('title')
          const shot=el('div','chapter-image')
          const playIcon=el('span','ep-play')
          playIcon.append(icon('play',19))
          shot.dataset.number=episode.number
          shot.append(pic(episode.image,'',index>7,episode.poster),playIcon)
          const mark=watched(episode)
          const finished=completed(mark)
          if(finished)card.classList.add('nf-seen')
          else if(mark?.duration){
            card.classList.add('nf-started')
            playIcon.append(el('b','',uiText('Continuar')))
          }
          const caption=el('div','chapter-label',cinema.part(episode))
          if(mark?.duration||finished) {
            const p=el('span','progress')
            const fill=el('span')
            fill.style.width=(finished?100:Math.min(100,mark.seconds*100/mark.duration))+'%'
            p.append(fill);shot.append(p)
            const text=finished?uiText('Visto'):timeLeft(mark)+' min'
            const badge=el('small','',text)
            if(finished)badge.prepend(icon('check',13))
            caption.append(badge)
            card.setAttribute('aria-label',cinema.part(episode)+' · '+text+(finished?'':uiText(' restantes')))
          }
          card.dataset.number=episode.number
          card.append(shot,caption)
          if(episode.number===selected)card.classList.add('jumped')
          wrap.append(card)
          downloads.add(wrap,episode,true)
          if(remember(episode)){
            const action=finished?uiText('Marcar como no visto'):uiText('Marcar como visto')
            const seen=btn('seen-toggle',action+' · '+cinema.part(episode,true),()=>changeSeen(episode,!finished),finished?'check':'eye',17,false)
            seen.dataset.number=episode.number
            seen.setAttribute('aria-pressed',String(finished))
            wrap.append(seen)
          }
          let timer
          const queue=()=>{
            clearTimeout(timer)
            if(state.prefetch)timer=setTimeout(()=>{
              if(state.prefetch&&card.isConnected&&available())NekoPlan.warm(episode)
            },240)
          }
          if(!finished&&resumeAt(episode)>0)hintResume(card,()=>episode)
          card.onpointerenter=card.onfocus=queue
          card.onpointerleave=card.onblur=()=>clearTimeout(timer)
          return wrap
        }
        async function load(id){
          pending.add(id)
          const source=alternatives
          try{
            if(id<0){
              await Catalog.extend(show,source,(-id-1)*16+1,-id*16)
              if(!available()||source!==alternatives)return
              integrate(source)
              if(table.some(slot=>slot.page===id&&!ready(slot)))throw Error()
            }else{
              const result=await Catalog.episodes(show,id)
              if(!available())return
              const offset=(id-1)*pageSize
              if(result.items.length!==Math.min(pageSize,base.length-offset))throw Error()
              for(const [i,ep] of result.items.entries()){
                if(!ep||!Number.isFinite(+ep.number)||show.entries&&+ep.number!==+base[offset+i].number)throw Error()
              }
              result.items.forEach((ep,i)=>base[offset+i].number=String(ep.number))
              loaded.set(id,result.items)
            }
          }catch{
            if(available()&&(id>0||source===alternatives))failed.add(id)
          }finally{
            pending.delete(id)
            refresh()
          }
        }
        function requestVisible(start,end,visibleStart,visibleEnd){
          if(!active()||!firstPage)return
          currentRange=[start,end,visibleStart,visibleEnd]
          firstVisible=visibleStart
          wanted.clear()
          const pages=new Set([1])
          const request=slot=>{
            if(!slot?.page)return
            pages.add(slot.page)
            if(!ready(slot))wanted.add(slot.page)
          }
          for(let i=visibleStart;i<visibleEnd;i++)request(table[i])
          for(let i=start;i<end;i++)request(table[i])
          if(focus&&(focus.index<start||focus.index>=end))focus=null
          for(const id of loaded.keys()){
            if(loaded.size<=8)break
            if(!pages.has(id))loaded.delete(id)
          }
          for(const id of wanted){
            if(pending.size>=2)break
            if(!pending.has(id)&&!failed.has(id))load(id)
          }
          problem.hidden=![...wanted].some(id=>failed.has(id))
          if([...wanted].some(id=>!failed.has(id)))rows.setAttribute('aria-busy','true')
          else rows.removeAttribute('aria-busy')
          focusWhenReady()
        }
        function refresh(){
          if(!active()||!controller)return
          controller.update(table.length)
          if(currentRange.length)requestVisible(...currentRange)
          focusWhenReady()
        }
        function followTarget(){
          if(!target||!controller)return
          const index=position(target)
          if(index<0)return
          const jump=fromPlayer||item.returnNumber||index>=pageSize
          selected=table[index].number
          target=''
          if(jump)go(index)
          else controller.node(index)?.querySelector('.chapter')?.classList.add('jumped')
        }
        function waitingPicks(){
          const related=show.related||[]
          if(!NekoTaste.allowed(show))return related.filter(row=>!cinema.announced(row))
          const genres=NekoShortlist.genres(show)
          const similar=NekoHome.suggestions().filter(row=>show.studio&&row.studio===show.studio||
            NekoShortlist.genres(row).some(genre=>genres.includes(genre))).slice(0,60)
          const candidates=[...related,...(data?.recent||[]),...(data?.top||[]),...(data?.latest||[]),...similar]
            .filter(row=>!official(row)&&!cinema.announced(row)&&NekoPlatforms.safe(row)&&!sameShow(row,picked))
          const ranked=NekoTaste.rank(candidates,state,{intent:'similar'},show,6).map(r=>r.item)
          for(const row of related){
            if(candidates.includes(row)&&!ranked.some(other=>sameShow(other,row)))ranked.push(row)
          }
          return ranked
        }
        function mountScreening(){
          relatedView?.destroy()
          relatedView=null
          block.replaceChildren()
          if(!table.length&&!premiere){
            const text=kind==='film'?uiText('Esta película todavía no tiene vídeo disponible.'):uiText('Este título todavía no tiene vídeo disponible.')
            block.append(el('p','empty',text))
          }
          const picks=premiere?waitingPicks():show.related
          modal.filmRelated=!!picks?.length
          if(!modal.filmRelated)return
          const label=el('h2','cinema-related',premiere?
            (globalThis.NekoLocale?.english?'While you wait':'Mientras esperas'):uiText('También te puede gustar'))
          label.prepend(icon(premiere?'similar':'related',21))
          const grid=el('div','grid')
          grid.setAttribute('aria-label',label.textContent)
          block.append(label,grid)
          relatedView=NekoGrid({root:modal,grid,count:picks.length,
            render:index=>tile(picks[index],'small',index)})
          if(item.returnRelated){
            modal.scrollTop=label.offsetTop
            relatedView.sync()
          }
        }
        function mount(){
          if(!active())return
          controller?.destroy()
          controller=null
          currentRange=[]
          wanted.clear()
          problem.hidden=true
          block.removeAttribute('aria-busy')
          if(premiere||cinema.solo(kind)){mountScreening();return}
          modal.filmRelated=false
          if(!table.length){
            block.replaceChildren(el('p','empty',uiText('Todavía no hay episodios disponibles.')))
            return
          }
          rows.replaceChildren()
          rows.style.removeProperty('height')
          rows.style.removeProperty('padding-top')
          block.replaceChildren(problem,rows)
          controller=NekoGrid({root:modal,grid:rows,count:table.length,render,key,range:requestVisible})
          followTarget()
        }
        intro.trackChanged=next=>{
          if(!available()||next===language)return
          language=next
          const number=table[firstVisible]?.number
          compose()
          if(!controller)mount()
          else refresh()
          if(number&&firstVisible>0)controller?.jump(Math.max(0,position(number)))
        }
        async function loadFirst(refresh=false){
          refresh=refresh===true
          block.setAttribute('aria-busy','true')
          if(!refresh)block.replaceChildren(waiting())
          try{
            const result=await Catalog.episodes(show,1,refresh)
            if(!available())return
            const count=Number(result.total)||result.items.length
            if(!Number.isSafeInteger(count)||count<0||count>1000000||count&&!result.items.length)throw Error()
            pageSize=result.items.length||16
            firstPage=result
            loaded.set(1,result.items)
            base=Array.from({length:count},(_,i)=>({
              number:String(show.entries?.[i]?.number??result.items[i]?.number??i+1),
              page:Math.floor(i/pageSize)+1,offset:i%pageSize
            }))
            compose()
            premieres?.observe(show,result)
            CR.noteEpisodes(show,result)
            checkOffer(show,table.length>0)
            if(item.focusReroll&&document.activeElement===close) $('.reroll',buttons)?.focus({preventScroll:true})
            if(kind==='series'&&!channel(item)&&(item.surprise||!wideArt)&&!$('.panels',hero)){
              const art=result.items.map(row=>row.image).filter((src,i,all)=>src&&all.indexOf(src)===i&&src!==show.poster).slice(0,3)
              const panoramas=art.length===3?[art[0],art[2],art[1]]:art
              if(panoramas.length&&(!wideArt||panoramas.length>1)){
                const panels=el('div','panels')
                for(const src of panoramas){
                  const panel=el('div','panel-art')
                  const large=src.replace('/video/image_thumb/','/video/image/')
                  const still=pic(large,'',false,src)
                  still.addEventListener('load',()=>{
                    if(detail!==modal)return
                    hero.classList.add('has-stills')
                  },{once:true})
                  panel.append(still)
                  panels.append(panel)
                }
                hero.append(panels)
              }
            }
            mount()
            intro.adjustLanguage?.()
            if(item.returnRelated&&related&&!premiere&&!cinema.solo(kind))related.click()
            if(via==='back'&&Number.isFinite(item.returnScroll)){
              modal.scrollTo({top:item.returnScroll,behavior:'instant'})
              relatedView?.sync()
              controller?.sync()
              if(item.returnSaga)$('.nj-ribbon',intro)?.focus({preventScroll:true})
            }
          }catch{
            if(!active())return
            block.removeAttribute('aria-busy')
            if(refresh&&premiere)return
            firstPage=null
            if(!buttons.querySelector('[data-save]'))buttons.append(detailSave(picked))
            checkOffer(show)
            block.replaceChildren(status(kind==='series'?uiText('No se cargaron los episodios'):uiText('No se pudo comprobar el vídeo'),uiText('Comprueba tu conexión e inténtalo de nuevo.'),loadFirst))
          }
        }
        const integrate=editions=>{
          if(!available()||!editions.length)return
          reviews.include(editions)
          const records=[show,...editions]
          const aliases=[...new Set([...records.map(identity),...(picked.editions||[])])].slice(0,5)
          picked.editions=aliases
          let changed=false
          for(const entry of [...state.saved,...state.history]){
            if(!records.some(r=>sameShow(entry,r)))continue
            if(aliases.some(key=>!entry.editions?.includes(key))){
              entry.editions=[...new Set([...aliases,...(entry.editions||[])])].slice(0,5)
              changed=true
            }
          }
          const limit=Catalog.episodeLimit(show,editions)
          const previous=Catalog.episodeLimit(show,alternatives)
          alternatives=editions
          const list=Catalog.additional(show,editions)
          const expanded=list.length!==extras.length||list.some((ep,i)=>!same(ep,extras[i])||ep.number!==extras[i]?.number)
          extras=list.map(ep=>({...ep,editions:aliases}))
          if(extras.length)extensions.set(identity(show),extras)
          else extensions.delete(identity(show))
          for(const old of state.history){
            if(!sameShow(old,show))continue
            const next=extension(show,+old.number+1)
            if(!next||same(next,old.following))continue
            old.next=String(next.number)
            old.following=pack(next)
            changed=true
          }
          if(changed){persist();syncSaved();reloadHomeRows()}
          if(!changed&&!expanded&&previous===limit)return
          if(extensions.size>64)extensions.delete(extensions.keys().next().value)
          if(!firstPage)return
          const anchor=controller?.anchor()
          const oldTop=table[anchor?.index]?.number
          const current=document.activeElement
          const card=rows.contains(current)&&current.dataset.number
          compose()
          if(!active())return
          if(cinema.solo(kind)&&modal.filmRelated&&!$('.empty',block))return
          if(!controller||!table.length)mount()
          else{
            if(card)focus={index:position(card),selector:current.matches('.seen-toggle')?'.seen-toggle':current.matches('.nd-episode-download')?'.nd-episode-download':'.chapter'}
            refresh()
            if(oldTop&&table[anchor.index]?.number!==oldTop){
              const index=position(oldTop)
              if(index>=0)controller.restore({...anchor,index})
            }
            followTarget()
          }
        }
        const first=loadFirst()
        Catalog.editions(show,integrate).then(integrate).catch(()=>{})
        await first
        if(state.prefetch&&available()&&!modal.onRelated&&firstPage&&!premiere){
          const next=standalone(picked)?episodeAt(0):preferred(picked)||episodeAt(0)
          if(next)NekoPlan.warm(next)
        }
      }catch {
        if(detail===modal)content.replaceChildren(status(uiText('No se pudo abrir la ficha'),uiText('Inténtalo de nuevo en unos instantes.'),fill))
      }
    }
    fill()
  }

  const plays=new WeakMap()
  let latestSession=null
  function report(item,seconds,duration) {
    if (!remember(item)||!Number.isFinite(duration)||duration<=0||!Number.isFinite(seconds)||seconds<0||seconds>0&&seconds<2)return
    if(seconds===0&&!watched(item))return
    const entry={...historyRecord(item),seenAt:Date.now(),seconds:Math.floor(Math.min(seconds,duration)),duration:Math.round(duration)}
    if(!seconds)entry.restart=true
    if(state.learning&&NekoTaste.allowed(item)&&seconds>0){
      const before=plays.get(item)
      const stamp=Date.now()
      const elapsed=before?(stamp-before.at)/1000:0
      const movement=before?seconds-before.position:0
      const continuous=elapsed>0&&elapsed<45&&movement>0&&movement<=elapsed*2.25+2
      const actual=(before?.watched||0)+(continuous?Math.min(movement,elapsed*2):0)
      entry.engaged=Math.floor(actual)
      entry.seenAt=stamp
      const reading={position:seconds,at:stamp,watched:actual,entry}
      plays.set(item,reading)
      latestSession=reading
    }
    persist(shelf.replace(item,entry,sameShow))
  }
  function stopMovie(restore=true,switching=false,recovering=false) {
    if(!player)return
    usage?.close(recovering)
    reserve.clear('next')
    const onTV=restore&&!switching&&!recovering&&globalThis.nekoTVControl?.('browse')===true
    if(!onTV&&!switching&&!recovering)globalThis.NekoMikaWatch?.clear()
    const kept=closeMovie?.(restore&&!onTV)
    if(!onTV){
      globalThis.nekoTogether?.stop(switching,!recovering)
      roomItem=null
    }
    if(localLease){if(!onTV)post('localClosed',localLease);localLease=''}
    closeMovie=null
    account?.resume()
    if(!kept)player.remove()
    player=null
    playing=null
    if(!onTV)duoIdentity=''
    ++duoLoad
    document.body.classList.remove('watching')
    bar.inert=false;main.inert=false
    if(!switching){
      stopAfterEpisode=false
      pausePending=false
      post('screen',route)
    }
    if(onTV)latestSession=null
    if(restore) {
      syncResume()
      const anchor=(main.scrollTop>48||lastFocus?.card)&&$('.rows>.rail',main)
      const before=anchor&&anchor.getBoundingClientRect().top
      reloadHomeRows()
      $('.billboard')?.refreshPlayback?.()
      if(anchor&&lastFocus?.rail!=='continue')main.scrollTop+=anchor.getBoundingClientRect().top-before
      syncProgress()
      if(!reduce()&&!document.hidden&&document.hasFocus()) {
        for(const layer of [main,bar])layer.animate([{opacity:.45},{opacity:1}],{duration:200,easing:'ease-out'})
      }
    }
  }
  let returnItem=null,returnTrail=[]
  function leavePlayer() {
    if(returnItem&&playing&&sameShow(returnItem,playing))returnItem.returnNumber=playing.number
    stopMovie()
    const event=latestSession
    latestSession=null
    if(state.learning&&state.remember&&event&&event.entry===state.history[0]&&NekoTaste.registerExit(event.entry,event.watched)){
      persist()
    }
    if(state.learning)refreshPersonal()
    surface?.profileChanged?.()
    if(returnItem) details(returnItem,returnTrail)
    else restoreControl()
    returnItem=null
    returnTrail=[]
  }
  function prepareEpisode(host,choice) {
    const view=el('section','np-player np-intro')
    view.dataset.mode='loading'
    const top=el('div','np-top')
    const exit=btn('np-back',uiText('Volver'),leavePlayer,'back',23,false)
    const info=el('div','np-title')
    const label=globalThis.nekoPlayerLabel(choice)
    if(label)info.append(el('span','',label))
    info.append(el('strong','',choice.title))
    const expand=btn('np-outside-mini',uiText('Volver a la ventana normal'),()=>post('mini'),'expandVideo',22,false)
    expand.classList.add('nk-mini-exit')
    top.append(exit,info,expand)
    const center=el('div','np-center')
    center.append(nekoLoader(icon,choice))
    const backdrop=standalone(choice)?cover(choice)||choice.image:artFor(choice)||choice.image||choice.poster
    if(backdrop&&!isHL(choice)){
      const still=pic(backdrop,'',false)
      still.classList.add('np-poster')
      view.append(still)
    }
    view.append(el('div','np-shade'),center,top)
    host.append(view)
    exit.focus({preventScroll:true})
  }
  const channelLink=url=>/^https:\/\/(?:www\.)?youtube\.com\/(?:watch\?v=[\w-]{11}|playlist\?list=PL[\w-]{10,70})$/.test(url||'')
  let channelSession=null
  function prepareResume(row){
    if(!state.prefetch||player||channelSession||settings||studio?.active||!reserve.canPrepare())return
    if(!row?.number||!remember(row)||channel(row)||official(row))return
    const at=resumeAt(row)
    if(at>0||row.advance&&autoNext(row))reserve.prepare(row,at,'resume')
  }
  function hintResume(button,get){
    let timer
    const prepare=()=>{
      clearTimeout(timer)
      timer=setTimeout(()=>{
        if(button.isConnected&&!button.closest('[inert]'))prepareResume(get())
      },280)
    }
    for(const name of ['pointerenter','focus'])button.addEventListener(name,prepare)
    for(const name of ['pointerleave','blur'])button.addEventListener(name,()=>clearTimeout(timer))
  }
  function resumeAt(item){
    const last=watched(item)
    return last&&!completed(last)&&last.seconds>0?last.seconds:0
  }
  function openChannel(item,url,owner=item,resume,startPaused=false,recovering=false){
    if(!channelLink(url)){alertUser(uiText('Este vídeo no está disponible.'));return}
    if(!channelSession)providerFocus=document.activeElement
    const number=item.number
    const token=Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,'0')).join('')
    const title=isHL(owner)||owner?.adult||owner?.isAdult?uiText('Vídeo privado'):item.title+(number?' · '+cinema.part(item):'')
    const tracked=!!number&&url.includes('/watch?')
    if(tracked)usage?.start(recovering,startPaused)
    channelSession={token,url,item,owner,tracked,reported:-1,ended:false,paused:tracked&&startPaused}
    post('watchProvider',{url,token,title,resume:tracked?resume??resumeAt(owner):0,startPaused:channelSession.paused})
  }
  function playChannel(item,owner=item,resume,plan=null,startPaused=false,recovering=false){
    const number=String(item.number||1)
    const language=item.language||channelLanguage.get(item.slug)
    const url=ChannelCatalog.video(item.slug,number,language)
    const total=ChannelCatalog.find(item.slug)?.tracks?.[language]?.length||ChannelCatalog.find(item.slug)?.total||0
    const row={...owner,number,prev:+number>1?String(+number-1):'',next:owner.next||(+number<total?String(+number+1):'')}
    if(standalone(owner)){row.prev='';row.next=''}
    openChannel({...item,number,language,presentation:cinema.format(owner)},url,row,resume,startPaused,recovering)
    if(channelSession&&plan)channelSession.plan=plan
  }
  globalThis.nekoChannel=event=>{
    const session=channelSession
    if(!session||session.token!==event?.token||session.url!==event.url)return
    const {type,seconds,duration}=event
    const {owner,item,tracked}=session
    if(type==='paused')session.paused=true
    if(type==='playing'||type==='progress')session.paused=false
    if(tracked&&['playing','progress','paused','ended'].includes(type)){
      usage?.pulse({mode:type==='ended'?'ended':'media',seconds,paused:session.paused,readyState:3})
    }
    if(tracked&&!session.ended&&duration>0&&(seconds>=2||type==='ended')&&
       (type!=='progress'||Math.abs(seconds-session.reported)>=5)){
      session.reported=seconds
      report(owner,type==='ended'?duration:seconds,duration)
    }
    if(type==='ended'&&!session.ended){
      session.ended=true
      if(stopAfterEpisode){finishTimer();return}
      if(tracked&&!standalone(owner)&&state.autoNext&&owner.next&&!document.hidden){
        const target=adjacent(owner,owner.next)
        if(channel(target)&&ChannelCatalog.video(item.slug,owner.next,item.language))playChannel({...target,language:item.language})
        else if(!channel(target)){
          channelSession=null
          post('closeChannel',session.token)
          playItem(target)
        }
      }
    }
    if(type==='failed'&&tracked&&!session.recovering&&!document.hidden&&navigator.onLine!==false){
      const lang=({Subtitulado:'SUB',Latino:'DUB',Español:'DUB'})[item.language||Object.keys(ChannelCatalog.find(item.slug)?.tracks||{})[0]]
      if(!lang){usage?.pulse({mode:'error'});return}
      session.recovering=true
      const plan=session.plan||NekoPlan.open(owner)
      plan.take(lang).then(next=>{
        if(channelSession!==session||!next||channel(next)||document.hidden)return
        channelSession=null
        post('closeChannel',session.token)
        playItem(owner,{plan,owner,current:next,resume:seconds||resumeAt(owner),paused:session.paused,language:lang})
      }).finally(()=>{
        session.recovering=false
        if(channelSession===session)usage?.pulse({mode:'error'})
      })
    }else if(type==='failed'&&tracked&&!session.recovering){
      usage?.pulse({mode:'error'})
    }
    if(type==='closed'){
      if(tracked)usage?.close()
      stopAfterEpisode=false
      channelSession=null
      if(tracked){
        reloadHomeRows()
        $('.billboard')?.refreshPlayback?.()
        syncResume()
        if(state.learning)refreshPersonal()
        if(detail&&picked&&sameShow(picked,owner))details({...picked,returnNumber:owner.number},detail.trail)
      }
    }
  }
  function adjacent(owner,number){
    const extra=extension(owner,number)
    if(extra)return extra
    const {next,prev,embeds,episodeId,preferredLanguage,image,seconds,duration,restart,completed,advance,jumpTime,...series}=owner
    return {...series,number:String(number)}
  }
  async function playItem(choice,recovery=null,fromStart=false,offline=null,duoTransition='',shared=false) {
    autocomplete?.close()
    resolving=null
    if(!pathOK(choice))return
    presence?.minimize()
    const together=globalThis.nekoTogether
    const remote=globalThis.nekoTVSession
    const manual=!shared&&!recovery&&!duoTransition
    const startAt=fromStart?0:recovery?.resume??(Number.isFinite(choice.jumpTime)?choice.jumpTime:undefined)
    const roomPick=manual&&!!together?.following?.()
    const roomRevision=together?.roomRevision?.()
    const nativeLoad=roomPick||!!duoTransition||!!recovery&&
      (duoHolding||together?.waiting?.()||together?.following?.()||together?.guest?.())
    const changedRoom=()=>together!==globalThis.nekoTogether||roomRevision!==together?.roomRevision?.()||
      roomPick&&!together.following()||duoTransition&&duoTransition!==duoTicket||
      manual&&!roomPick&&(together?.waiting?.()||together?.guest?.())
    if(manual&&(together?.waiting?.()||together?.guest?.())){
      if(offline)post('localClosed',offline.lease)
      return together.open()
    }
    if(manual&&together?.tvMode?.()==='watch'){
      const selected=choice.number?choice:preferred(choice)||choice
      return together.change(offline||channel(selected)||official(selected)?null:selected)
    }
    if(roomPick&&(offline||channel(choice)||official(choice)||!together.allowed(choice))){
      if(offline)post('localClosed',offline.lease)
      alertUser(globalThis.NekoLocale?.english?'Pick a shareable episode or leave the room to watch on your own.':
        'Elige un episodio compartible o sal de la sala para verlo por tu cuenta.')
      return
    }
    if(remote&&(shared||duoTransition)&&roomItem){
      if(same(roomItem,choice)&&String(roomItem.number)===String(choice.number))return
      if(!await remote.advance(choice))throw Error('TV edition unavailable')
      return
    }
    if(together&&manual&&!roomPick&&!duoTicket&&!together.active()&&
       together.reserved(choice).length&&!await together.confirmSolo(choice))return
    if(changedRoom())return
    ++duoLoad
    if(manual&&!roomPick&&!offline&&copies.length&&(preferLocal||navigator.onLine===false)){
      const wanted=choice.number?choice:preferred(choice)||choice
      const copy=copyOf(wanted,wanted.number||'1')
      if(copy){sceneCopy=Number.isFinite(choice.jumpTime)?{id:copy.id,at:choice.jumpTime}:null;post('localPlay',{id:copy.id,restart:fromStart});return}
    }
    if(official(choice)){details(choice);return}
    if(remote)remote.close(false)
    if(channel(choice)&&!recovery){
      const target=choice.number?choice:preferred(choice)||choice
      if(!channel(target)){playItem(target);return}
      reserve.clear()
      if(player)stopMovie(false)
      playChannel(target,target,startAt)
      return
    }
    cleanOverlays()
    if(!player){
      returnItem=detail?picked:null
      returnTrail=detail?.trail||[]
    }
    const target=choice.number?choice:preferred(choice)||choice
    const reserved=!offline&&!fromStart&&!recovery&&!Number.isFinite(choice.jumpTime)&&target.number?reserve.claim(target,resumeAt(target)):null
    if(!reserved)reserve.clear()
    if(detail)closeDetail(false)
    if(player)stopMovie(false,true,!!recovery)
    usage?.start(!!recovery,!!duoTransition)
    latestSession=null
    if(offline)localLease=offline.lease
    const host=player=setSource(reserved?.transport?.host||el('div','playerHost'),choice)
    // Closing a room during catalog lookup cannot turn its pending selection
    // into solo playback. Only remove the loading view owned by this request.
    const currentLoad=()=>{
      if(player!==host)return false
      if(!changedRoom())return true
      stopMovie()
      return false
    }
    host.validateRoom=currentLoad
    host.setAttribute('aria-label',uiText('Reproductor'))
    bar.inert=true;main.inert=true
    if(!host.isConnected)overlays.append(host)
    document.body.classList.add('watching')
    if((recovery||duoTransition)&&duoHolding)post('pulse',{...deskTitle(choice),mode:'loading',source:origin(choice),
      slug:choice.slug,number:String(choice.number??'')})
    else post('screen','player')
    const lookup=!offline&&!reserved&&choice.number&&!choice.presentation&&Number(choice.number)===1&&!choice.next&&
      (!choice.type||/ova|special|especial|pel[ií]cula|movie/i.test(choice.type))
    if(!offline&&!reserved?.transport)prepareEpisode(host,lookup&&!choice.type?{...choice,number:''}:choice)
    try {
      let item=target
      if(!item.number) {
        const show=await Catalog.openIndexed(item)
        if(!currentLoad())return
        const eps=await Catalog.episodes(show)
        if(!currentLoad())return
        let first=eps.items[0]
        if(!first){
          const editions=await Catalog.editions(show)
          if(!currentLoad())return
          first=Catalog.additional(show,editions)[0]
          if(!first){
            stopMovie(false)
            details(show,returnTrail)
            return
          }
          first={...first,editions:[show,...editions].map(identity)}
        }
        item=withFormat(first,show,Catalog.presentation(show,eps.total||eps.items.length||first.total))
      }
      const extra=!offline&&extension(item,item.number)
      if(extra)item=withFormat(extra,item)
      // The first video on some older cards lacks a format.
      // The plan shares the same query and is prepared in parallel.
      let timer
      const metadata=lookup?Promise.race([
        Catalog.series(item.slug,origin(item)).catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),650)})
      ]).finally(()=>clearTimeout(timer)):null
      let plan=offline?null:reserved?.plan||recovery?.plan||NekoPlan.open(item)
      const direct=!!offline||origin(item)==='jk'&&!['av','tio','yt'].some(key=>Catalog.adapters.has(key))&&!recovery
      const selection=offline?item:reserved?.current||reserved?.pending||(direct?{...item,source:'jk'}:recovery?.current||plan.take(recovery?.language))
      let [current,info]=!metadata&&!selection?.then?[selection,null]:await Promise.all([selection,metadata])
      if(!currentLoad())return
      if(!current&&reserved){
        plan=NekoPlan.open(item)
        current=await plan.take()
        if(!currentLoad())return
      }
      if(!current||(shared||nativeLoad||together?.tvMode?.()==='watch')&&
        (channel(current)||!NekoPlatforms.safe(current)||!NekoPlatforms.safe(item)))throw Error(uiText('Vídeo no disponible'))
      if(info)item=withFormat(item,info)
      const owner={...item,...recovery?.owner}
      if(!owner.type&&!owner.presentation&&current.type)owner.type=current.type
      const kind=cinema.format(owner)
      const solo=cinema.solo(kind)
      owner.presentation=kind
      const aliases=new Set([...(owner.editions||[]),...(returnItem&&sameShow(returnItem,owner)?returnItem.editions||[]:[]),identity(owner),identity(current)])
      if(aliases.size>1)owner.editions=[...aliases]
      const neighbor=!offline&&extension(owner,+owner.number+1)?.number
      const following=solo?'':offline?localNeighbor(owner,+owner.number+1):neighbor||owner.next||current.next||''
      const previous=solo?'':offline?localNeighbor(owner,+owner.number-1):owner.prev||current.prev||''
      const record={...owner,next:following,prev:previous}
      globalThis.NekoMikaWatch?.enter(record)
      if(offline)delete record.id
      const syncHistory=!offline||compatibleCopy(record)
      if(channel(current)){
        stopMovie(false,false,true)
        if(returnItem)details({...returnItem,returnNumber:item.number},returnTrail)
        playChannel(current,record,startAt,plan,recovery?.paused===true,true)
        return
      }
      playing={...withFormat(current,owner,kind),editions:owner.editions,next:following,prev:previous,image:offline?null:current.image||item.image||cover(item)}
      let warmed='',handedOff=false
      const switchCopy=(seconds=0,paused=false,language='SUB')=>{
        if(player!==host||handedOff||direct||document.hidden||navigator.onLine===false||!plan.canRetry(language))return false
        handedOff=true
        playItem(record,{plan,owner:record,resume:Math.max(0,seconds),paused:paused===true,language})
        return true
      }
      roomItem=!offline&&NekoPlatforms.safe(record)&&NekoPlatforms.safe(playing)?{...record,source:origin(record)}:null
      const duoDetails={source:origin(record),slug:record.slug,number:String(record.number??'')}
      duoIdentity=[duoDetails.source,duoDetails.slug,duoDetails.number].join('/')
      let tvRecord=record,tvPending=null,tvSearch=null,tvBridge=null,primed=null
      const remoteSafe=!offline&&!!roomItem
      const nativeFollow=remoteSafe&&roomPick
      function tvAttach(id){
        if(tvBridge||player!==host||!globalThis.NekoTVRoom)return
        tvBridge=globalThis.nekoTVSession=NekoTVRoom(id,{
          available:remoteSafe,
          pin:at=>remoteSafe&&journal?.pin(tvRecord,at),
          record:()=>remoteSafe?{slug:tvRecord.slug,source:origin(tvRecord),number:String(tvRecord.number)}:null,
          chapters:()=>!solo&&remoteSafe?{next:tvRecord.next,previous:tvRecord.prev}:null,
          adjacent:target=>remoteSafe&&target.slug===tvRecord.slug&&origin(target)===origin(tvRecord)&&
            !!tvRecord.next&&String(target.number)===String(tvRecord.next)&&NekoPlatforms.safe(target),
          change:id=>post('tvAdvance',id),
          control:info=>{
            if(remoteSafe&&!globalThis.nekoTogether?.control(info))post('duoAction',info)
          },
          pulse:info=>{
            if(!remoteSafe)return
            globalThis.NekoMikaWatch?.pulse(tvRecord,info)
            const sample={...info,...deskTitle(tvRecord),slug:tvRecord.slug,number:String(tvRecord.number),
              source:origin(tvRecord),privateVideo:false,next:!solo&&!!tvRecord.next,previous:!solo&&!!tvRecord.prev,
              duoNext:!solo&&tvRecord.next&&!stopAfterEpisode&&autoNext(tvRecord)?String(tvRecord.next):'',
              duoPlanNext:!solo&&tvRecord.next&&!stopAfterEpisode&&autoNext(tvRecord,true)?String(tvRecord.next):''}
            if(info.ahead>=24&&info.duration-info.seconds<=90&&info.duration-info.seconds>=12&&!info.waiting&&!info.seeking&&
                !info.paused&&!solo&&state.prefetch&&!stopAfterEpisode&&tvRecord.next&&autoNext(tvRecord)&&reserve.canPrepare()&&
                primed!==tvRecord){
              primed=tvRecord
              NekoPlan.warm(adjacent(tvRecord,tvRecord.next))
            }
            usage?.pulse(sample,!!duoTicket||!!globalThis.nekoTogether?.active())
            post('tvPulse',{id,sample})
            globalThis.nekoTogether?.pulse(sample)
          },
          end:resume=>{
            cancelTVSearch()
            tvBridge=null
            if(!player&&!resume){
              globalThis.nekoTogether?.stop(false)
              roomItem=null;duoIdentity=''
            }
          }
        })
      }
      function commitTV(){
        if(!tvPending)return false
        tvRecord=tvPending
        globalThis.NekoMikaWatch?.enter(tvRecord)
        if(remoteSafe){
          roomItem={...tvRecord,source:origin(tvRecord)}
          duoIdentity=[origin(tvRecord),tvRecord.slug,tvRecord.number].join('/')
        }
        cancelTVSearch()
        tvBridge?.commit()
        return true
      }
      function cancelTVSearch(){
        tvSearch?.abort()
        tvSearch=tvPending=null
      }
      async function tvChapter(direction,track,seconds){
        cancelTVSearch()
        const number=direction==='next'?tvRecord.next:tvRecord.prev
        if(!number||!track||solo||offline||!NekoPlatforms.safe(tvRecord))return null
        const search=tvSearch=new AbortController()
        const target=adjacent(tvRecord,number)
        const plan=NekoPlan.open(target)
        const selected=await plan.take(track)
        if(search.signal.aborted||!selected||String(number)!==String(selected.number))return null
        const links=await plan.tvLinks(track,search.signal)
        const meta=Catalog.episode(target.slug,target.number,origin(target)).catch(()=>null)
        const result=await NekoStandby.tvEdition(links,seconds,search.signal)
        if(!result||search.signal.aborted)return null
        const episode=await Promise.race([meta,new Promise(resolve=>setTimeout(()=>resolve(null),450))])
        if(search.signal.aborted)return null
        const info=episode&&NekoRouting.sameEpisode(target,episode)?episode:selected
        const row={...target,image:tvRecord.image,next:info.next||'',prev:info.prev||''}
        if(direction==='next')row.prev=tvRecord.number
        else row.next=tvRecord.number
        tvPending=row
        return {...result,...deskTitle(row),next:!!row.next,previous:!!row.prev,mode:'media'}
      }
      closeMovie=mountPlayer(host, playing,{
        pocket:{
          get currency(){return state.pocketCurrency},
          get region(){return state.region},
          saveCurrency(code){state.pocketCurrency=code;persist(true)}
        },
        ...(globalThis.nekoPhone ? {notice:alertUser} : {}),
        back:leavePlayer, play:target=>{
          if(!offline)return playItem(globalThis.NekoMikaWatch?.next?.(record,target.number)??adjacent(record,target.number))
          const copy=copyOf(record,target.number)
          if(copy)post('localPlay',{id:copy.id,restart:false})
          else post('downloads')
        }, art:offline?'':solo?cover(owner):artFor(playing), fullscreen:()=>post('fullscreen'),
        owner:record,journal:journal?.playback(record),
        waitForRoom:()=>together?.waitForRoom?.(),
        roomEnding:next=>together?.ending?.(next),
        sharedReplay:()=>{
          if(offline||!roomItem||!together)return false
          if(together.tvMode()==='watch'){together.change(roomItem);return true}
          if(together.following()){playItem(roomItem,null,true);return true}
          return false
        },
        offlineURL:offline?.url,
        startPaused:!offline&&(nativeLoad||together?.tvMode?.()==='watch'||recovery?.paused===true),
        download:request=>{
          if(player!==host||!playing||handedOff)return
          if(offline||request.reason==='library'){post('downloads');return}
          offerDownload(record,playing,request)
        },
        progress:(_,seconds,duration)=>{
          if(offline&&remember(record))post('localProgress',{id:offline.id,seconds,lease:offline.lease})
          if(syncHistory&&record.source!=='local'&&!globalThis.nekoTogether?.tracking(record,seconds))report(record,seconds,duration)
        },
        mini:()=>post('mini'),
        nativeCast:!globalThis.nekoPhone,
        tvIntent:()=>post('tvIntent'),
        tvLinks:plan?.tvLinks,
        tvChapter,tvAttach,tvCommit:commitTV,
        cancelTVSearch:()=>{cancelTVSearch();tvBridge?.cancel()},
        tvRelease:(id,resume)=>{if(tvBridge?.id===id)tvBridge.close(resume)},
        tvProgress:offline?null:(seconds,total)=>{
          if(syncHistory&&!globalThis.nekoTogether?.tracking(tvRecord,seconds))report(tvRecord,seconds,total)
        },
        tvClosed:id=>post('tvClosed',id),
        tvDone:(resume,seconds)=>{
          if(offline)post('localClosed',offline.lease)
          if(player||!resume||!Number.isFinite(seconds)||seconds<0)return
          if(offline){sceneCopy={id:offline.id,at:seconds};post('localPlay',{id:offline.id,restart:false})}
          else playItem({...tvRecord,jumpTime:seconds},null,false,null,"",!!globalThis.nekoTogether?.active())
        },
        cast:()=>{if(player===host&&!handedOff)post('cast')},
        airplay:(active,compatible)=>{
          if(player===host&&!handedOff)post('airplay',{active:active===true,compatible:compatible===true})
        },
        duo:()=>globalThis.nekoTogether?globalThis.nekoTogether.open():post(player===host&&!handedOff&&playing&&!offline&&!channel(record)&&NekoPlatforms.safe(record)&&NekoPlatforms.safe(playing)?'duoQuick':'duo'),
        duoAction:info=>{if(player===host&&playing&&!handedOff&&!globalThis.nekoTogether?.control(info))post('duoAction',info)},
        checkIn:remoteSafe?()=>globalThis.nekoTogether?.checkIn:null,
        protectStream:busy=>{if(player===host&&!handedOff)post('playbackBusy',busy)},
        pulse:info=>{
          if(player!==host||!playing||handedOff||tvBridge)return
          usage?.pulse(info,!!duoTicket||!!globalThis.nekoTogether?.active())
          const privateVideo=record.source==='local'||!NekoPlatforms.safe(record)||!NekoPlatforms.safe(playing)
          const description=privateVideo?{title:uiText('Vídeo privado'),label:''}:deskTitle(playing)
          const canContinue=!offline&&!privateVideo&&!solo&&playing.next&&!stopAfterEpisode&&!document.hidden
          const duoNext=canContinue&&autoNext(record)?String(playing.next):''
          const duoPlanNext=canContinue&&autoNext(record,true)?String(playing.next):''
          const canRecover=!offline&&syncHistory&&remember(record)&&!privateVideo&&!duoTicket&&!globalThis.nekoTogether?.active?.()
          const sample={...info,...description,...duoDetails,privateVideo,canRecover,duoNext,duoPlanNext,duoFollow:nativeFollow,
            next:!solo&&!!playing.next,previous:!solo&&!!playing.prev}
          post('pulse',sample)
          globalThis.nekoTogether?.pulse(sample)
        },
        finished:finishTimer,
        transport:reserved?.transport,failedPreparation:reserved?.failed,
        prepare:(number,buffer)=>{
          if(offline||!state.prefetch||player!==host||handedOff||!number||duoHolding||globalThis.nekoTogether?.active()||!autoNext(record)||!reserve.canPrepare())return false
          const target=adjacent(record,number)
          if(!buffer){
            if(warmed!==number){NekoPlan.warm(target);warmed=number}
            return reserve.ready()
          }
          warmed=number
          return reserve.prepare(target,resumeAt(target),'next')
        },
        discard:keepPlan=>keepPlan?reserve.withdraw():reserve.clear('next'),
        park:(transport,at)=>{
          if(offline||!state.prefetch||!remember(record)||!reserve.canPrepare()||Math.abs(resumeAt(record)-at)>1.5)return false
          reserve.park(record,at,current,plan,transport)
          return true
        },
        details:()=>details({...record,surprise:!!returnItem?.surprise,
          pasted:!!returnItem?.pasted,returnNumber:record.number},returnTrail),
        metadata:doc=>{
          if(player!==host)return
          const info=JKCatalog.readEpisode(current.slug,current.number,doc)
          Object.assign(playing,info,{type:owner.type||info.type||playing.type,presentation:kind,
            image:info.image||playing.image,next:solo?'':neighbor||info.next||following,prev:solo?'':info.prev||previous})
          record.next=playing.next
          record.prev=playing.prev
          if(roomItem&&same(roomItem,record))Object.assign(roomItem,{next:playing.next,prev:playing.prev})
          if(same(record,playing))record.image=playing.image
        },
        preferOther:plan?.preferOther,
        fallback:offline?undefined:switchCopy,
        resume:()=>{
          if(startAt!==undefined)return startAt
          if(!offline)return resumeAt(record)
          if(!remember(record))return 0
          if(!syncHistory||record.source==='local')return record.seconds
          const entry=state.history.find(h=>sameShow(h,record)&&h.number===String(record.number))
          return entry?resumeAt(record):record.seconds||0
        },
        autoplay:()=>!duoHolding&&!together?.guest?.()&&!together?.following?.()&&!together?.active()&&!stopAfterEpisode&&autoNext(record),icon
      })
      if(pausePending){
        pausePending=false
        window.dispatchEvent(new CustomEvent('neko-transport',{detail:'pause'}))
      }
      $('.np-player',host)?.focus({preventScroll:true})
    } catch {
      if(!currentLoad())return
      usage?.pulse({mode:'error'})
      host.inert=false
      if(duoTicket)post('pulse',{...deskTitle(choice),mode:'error'})
      if(offline){
        host.replaceChildren(status(uiText('No se pudo abrir la copia'),uiText('Vuelve a Descargas y comprueba el archivo.'),leavePlayer,uiText('Volver')))
        return
      }
      host.className='playerHost'
      host.removeAttribute('aria-hidden')
      host.replaceChildren(status(standalone(choice)?uiText('Este vídeo no está disponible'):cinema.format(choice)==='parts'?uiText('Esta parte no está disponible'):uiText('Este episodio no está disponible'),uiText('Puedes volver a la ficha o intentar cargarlo de nuevo.'),()=>playItem(choice,null,fromStart)),btn('circle quick-exit',uiText('Volver'),leavePlayer,'back',23,false))
    }finally{delete host.validateRoom}
  }
  function preferences() {
    if (settings) {cleanOverlays();$('#profile').focus();return}
    if (player) return $('.np-settings')?.click()
    if(detail)return
    presence?.minimize()
    autocomplete?.close()
    resolving=null
    cleanOverlays()
    settings=el('section','settings')
    settings.setAttribute('aria-label',uiText('Preferencias'))
    settings.setAttribute('role','dialog')
    const sidebar=el('div','nf-sidebar')
    studio.header(sidebar)
    const head=el('div','settings-head')
    head.append(icon('shield',22),el('strong','',uiText('Bloqueo de anuncios activo')))
    settings.append(head)
    const refreshPriority=()=>{
      if(route==='home'&&data)home()
      else if(route==='saved')library()
      else if(route==='browse'||route==='search')$('.catalog',main)?.rankResults?.()
    }
    let refreshAdvice
    const panel=settings
    const change=(key,value)=>{
      if(settings!==panel)return
      if(/^(?:strict|remember|autoNext|prefetch|priority)/.test(key))clearPreparations()
      if(key==='priority'){nekoRoutes.priority=value;return}
      const n=$('[data-key="'+key+'"]',panel)
      if(key==='strict'){n.disabled=true;post('filter',value);return}
      if(key==='artwork')setArtwork(value)
      else {state[key]=value;persist();syncMotion()}
      if(['remember','rememberHL','ratingsOnline'].includes(key))surface?.profileChanged?.()
      if(key==='ratingsOnline'){
        studio.radar.clear();updateRadar()
        if(value&&(!globalThis.testing||globalThis.nekoTestRadar))studio.radar.load()
      }
      n.setAttribute('aria-checked',String(value))
      if(key==='prioritizeCR')refreshPriority()
      if(key.startsWith('remember')&&data){invalidateHome(true);if(route==='home')home();else if(route==='news')news()}
      changeSlide?.()
    }
    const toggle=(key,label,on,desc='')=>{
      const n=btn('preference',label,()=>{
        change(key,n.getAttribute('aria-checked')!=='true')
        refreshAdvice?.()
      })
      if(desc){
        const hint=el('small','',desc)
        hint.id='hint-'+key
        $('span',n).append(hint)
        n.setAttribute('aria-describedby',hint.id)
      }
      n.prepend(icon({artwork:'eye',prioritizeCR:'platforms',strict:'shield',motion:'motion',rotate:'gallery',ratingsOnline:'fullStar',prefetch:'bolt',autoNext:'autoNext',autoNextHL:'autoNext',remember:'history',rememberHL:'history'}[key],19))
      n.setAttribute('role','switch')
      n.setAttribute('aria-checked',String(on))
      n.dataset.key=key
      n.append(el('i'))
      settings.append(n)
    }
    toggle('strict',uiText('Filtro estricto'),globalThis.strictMode,uiText('Limita los scripts externos.'))
    toggle('motion',uiText('Animaciones'),state.motion)
    toggle('rotate',uiText('Rotar destacados'),state.rotate)
    toggle('prefetch',uiText('Precarga de vídeo'),state.prefetch,uiText('Adelanta el siguiente episodio y la reanudación si hay margen. Se pausa en redes de coste elevado o con ahorro de datos.'))
    toggle('ratingsOnline',uiText('Valoraciones en internet'),state.ratingsOnline,uiText('AniList, tendencias, reseñas, MyAnimeList e IMDb. La primera consulta de IMDb descarga unos 15 MB.'))
    settings.append(el('h3','pref-source','Crunchyroll'))
    toggle('prioritizeCR',uiText('Priorizar en el catálogo'),state.prioritizeCR,uiText('Reproducir siempre abre Neko.'))
    const choose=el('label','roll-location nf-picker')
    choose.append(icon('catalog',19),el('span','',uiText('Región')))
    const region=el('select','roll-region')
    for(const [value,label] of Object.entries(CR.regions)){
      const opt=el('option','',label)
      opt.value=value
      region.append(opt)
    }
    region.setAttribute('aria-label',uiText('Región de Crunchyroll'))
    region.value=state.region
    const credit=el('p','roll-credit')
    credit.id='nf-region-note'
    region.setAttribute('aria-describedby',credit.id)
    const explain=()=>{
      credit.textContent=globalThis.tmdbConfigured?uiText('Ofertas por temporada según JustWatch. Tu cuenta determina el acceso.'):
        state.region==='CO'?uiText('Selección de primeras temporadas según JustWatch Colombia. Tu cuenta determina el acceso.'):
        uiText('Sin datos regionales para este país. Los enlaces oficiales siguen disponibles.')
    }
    region.onchange=()=>{
      if(!Object.hasOwn(CR.regions,region.value))return
      state.region=region.value
      persist()
      explain()
      refreshPriority()
    }
    explain()
    choose.append(region,icon('down',16))
    settings.append(choose,credit)
    if(globalThis.tmdbConfigured){
      const credits=el('div','roll-credit tmdb')
      credits.append(pic(globalThis.tmdbBrand,'TMDB',false),el('p','','This product uses the TMDB API but is not endorsed or certified by TMDB.'))
      settings.append(credits)
    }
    for(const [source,key] of [['Anime',''],[uiText('Contenido +18'),'HL']]){
      settings.append(el('h3','pref-source',source))
      if(key)toggle('artwork',uiText('Mostrar imágenes +18'),showArtwork,uiText('Solo durante esta sesión.'))
      toggle('autoNext'+key,uiText('Reproducir el siguiente'),state['autoNext'+key])
      toggle('remember'+key,uiText('Recordar el progreso'),state['remember'+key])
    }
    let confirm=false
    const clear=btn('clear-history',uiText('Borrar progreso'),()=>{
      if(!confirm) {confirm=true;$('span',clear).textContent=uiText('Confirmar borrado');clear.setAttribute('aria-label',uiText('Confirmar borrado'));return}
      clearPreparations()
      shelf.clear()
      studio.knowledge?.recent.clear()
      syncResume()
      post('clearProgress',shelf.encode())
      account?.changed()
      surface?.profileChanged?.()
      cleanOverlays();alertUser(uiText('Progreso eliminado'))
      if(route==='home'&&data)home()
      else if(route==='news'&&data)news()
    },'clear',18)
    clear.disabled=!hasLocalProgress&&!state.history.length&&!shelf.hasProgress()
    const forget=btn('clear-history',uiText('Restablecer ajustes de conexión'),()=>{
      clearPreparations()
      nekoRoutes.clear()
      cleanOverlays()
      alertUser(uiText('Mediciones de reproducción borradas'))
    },'signal',18)
    const byKey=key=>$('[data-key="'+key+'"]',settings)
    const [regionTitle,anime,adult]=$$('.pref-source',settings)
    const general=[head,byKey('motion'),byKey('rotate')]
    if(globalThis.NekoLocale){
      const picker=NekoLocale.picker(false,value=>post('language',value))
      picker.classList.add('nf-picker')
      picker.prepend(icon('languages',19))
      picker.append(icon('down',15))
      general.splice(1,0,picker)
    }
    if(account&&journal){
      const link=btn('nj-link',uiText('Cuenta y sincronización'),()=>{
        cleanOverlays();journal.open(null,null,true)
      },'linkedDevices',21)
      link.querySelector('span').append(el('small','',account.status.linked?(globalThis.NekoLocale?.english?'Connect another device or add profiles':'Conectar otro dispositivo o añadir perfiles'):uiText('Conecta este perfil con tu Mac o iPhone')))
      link.append(icon('right',17))
      general.splice(1,0,link)
      if(globalThis.nekoTogether){
        const english=globalThis.NekoLocale?.english
        const people=btn('nj-link nj-people',english?'Friends':'Amigos',()=>{
          cleanOverlays();globalThis.nekoTogether.people()
        },'duo',21)
        people.querySelector('span').append(el('small','',english?'Online status, friend ID, invites and shared lists':'Estado en línea, ID, invitaciones y listas compartidas'))
        people.append(icon('right',17))
        general.splice(2,0,people)
      }
    }
    const playback=[byKey('prefetch'),anime,byKey('autoNext'),adult,byKey('autoNextHL')]
    if(globalThis.nekoTogether?.checkIn){
      const english=globalThis.NekoLocale?.english
      const check=btn('nj-link',english?'Sleep check-ins':'Avisos de sueño',()=>globalThis.nekoTogether.checkIn.settings(),'duoSleepy',23)
      check.setAttribute('aria-haspopup','dialog')
      check.querySelector('span').append(el('small','',english?'Watch Together · Pause if you don’t respond':'Ver juntos · Pausar si no respondes'))
      check.append(icon('right',17))
      playback.splice(1,0,check)
    }
    const catalog=[byKey('ratingsOnline'),regionTitle,byKey('prioritizeCR'),choose,credit,...$$('.tmdb',settings)]
    const privacy=[byKey('strict'),byKey('remember'),byKey('rememberHL'),byKey('artwork'),clear,forget]
    if(usage)privacy.unshift(usage.privacy({el,btn,icon}))
    for(const [key,label] of [['remember',uiText('Recordar progreso de anime')],['rememberHL',uiText('Recordar progreso +18')]]){
      const n=byKey(key)
      $('span',n).textContent=label
      n.setAttribute('aria-label',label)
    }
    const sections=[
      ['General','gear',general],[uiText('Reproducción'),'playRing',playback],
      [uiText('Catálogo'),'catalog',catalog],[uiText('Privacidad'),'shield',privacy]
    ]
    const close=btn('nf-close',uiText('Cerrar preferencias'),()=>{cleanOverlays();$('#profile').focus()},'close',17,false)
    const choices=el('div','nf-categories')
    choices.setAttribute('role','tablist')
    const horizontal=!!globalThis.nekoPhone
    choices.setAttribute('aria-orientation',horizontal?'horizontal':'vertical')
    choices.setAttribute('aria-label',uiText('Preferencias'))
    const panes=el('div','nf-panes')
    const activate=index=>{
      for(const [i,n] of [...choices.children].entries()){
        n.tabIndex=i===index?0:-1
        n.setAttribute('aria-selected',String(i===index))
        panes.children[i].hidden=i!==index
      }
    }
    for(const [i,[name,glyph,list]] of sections.entries()){
      const tab=btn('',name,()=>{activate(i);tab.focus({preventScroll:true})},glyph,19)
      const section=el('section','nf-pane')
      tab.id='nf-tab-'+i
      section.id='nf-section-'+i
      tab.setAttribute('role','tab')
      tab.setAttribute('aria-controls',section.id)
      section.setAttribute('role','tabpanel')
      section.setAttribute('aria-labelledby',tab.id)
      const title=el('h2','',name)
      section.append(title,...list)
      choices.append(tab)
      panes.append(section)
    }
    choices.onkeydown=e=>{
      const i=[...choices.children].indexOf(e.target)
      const j=({[horizontal?'ArrowLeft':'ArrowUp']:i-1,[horizontal?'ArrowRight':'ArrowDown']:i+1,Home:0,End:sections.length-1})[e.key]
      if(!Number.isInteger(j)||e.metaKey||e.altKey||e.ctrlKey)return
      e.preventDefault()
      const index=(sections.length+j)%sections.length
      activate(index)
      choices.children[index].focus()
    }
    sidebar.append(choices)
    settings.replaceChildren(sidebar,panes,close)
    overlays.append(settings)
    refreshAdvice=globalThis.NekoTuning?.mount({el,btn,icon,state,panel,head,overlays,routes:nekoRoutes,change})
    activate(0)
    choices.firstChild.focus({preventScroll:true})
    $('#profile').setAttribute('aria-expanded','true')
  }
  function back() {
    if(presence?.back())return
    if(tasks?.active)return tasks.close()
    if(agent?.active)return document.querySelector('.ma-plan[open]')?.close()
    if(collections.active())return collections.close()
    const breakCancel=document.querySelector('.nwb-dialog[open] .nwb-close')
    if(breakCancel)return breakCancel.click()
    const pocket=document.querySelector('.npk-dialog[open]')
    if(pocket)return pocket.querySelector('.npk-back:not([hidden]),.npk-dismiss')?.click()
    if(globalThis.nekoTogether?.isOpen())return globalThis.nekoTogether.back()
    if(autocomplete?.visible())return autocomplete.close()
    if(studio?.active)return studio.back()
    if(resolving){resolving=null;return}
    if(selecting){cancelPick(true);return}
    if (popup) {popup.trigger?.focus();hideMenu();return}
    if (settings) {cleanOverlays();$('#profile').focus();return}
    if (player)return leavePlayer()
    if(detail&&$('.ns-opinions',detail)?.reader?.collapse())return
    if(detail?.collapseReviews?.())return
    if (detail)return closeDetail()
    if ($('#searchbox').classList.contains('expanded')||route==='search')return endSearch()
    const prev=undo.pop()
    if (prev)restorePage(prev)
    else if(route!=='home') navigate('home',{},false)
  }
  // Neko resolves the listing and video through this Mac's catalog.
  // Only an explicit action in the native panel sends the open event.
  let inviteNotice=null
  function householdNotice({id,name}){
    inviteNotice?.remove()
    inviteNotice=null
    if(!id)return
    const en=globalThis.NekoLocale?.english
    const notice=inviteNotice=el('aside','nj-invite')
    const heading=en?'Watch Together':'Ver juntos'
    notice.setAttribute('aria-label',heading)
    const text=el('div','nj-inviter')
    text.setAttribute('role','status')
    const from=String(name||'Neko').slice(0,160)
    text.append(el('small','',heading),el('strong','',from+(en?' invited you':' te invita')))
    const answer=action=>{
      if(notice!==inviteNotice)return
      notice.remove()
      inviteNotice=null
      post(action,id)
    }
    const join=btn('nj-join',en?'Join':'Unirme',()=>answer('duoAccept'),'right',16)
    const dismiss=btn('nj-dismiss',en?'Dismiss invitation':'Descartar invitación',()=>answer('duoDismiss'),'close',16,false)
    post('duoAttention')
    notice.append(icon('duo',34),text,join,dismiss)
    document.body.append(notice)
  }
  globalThis.nekoDuo=async event=>{
    const {kind,ticket}=event||{}
    if(kind==='pairCode'){
      cleanOverlays()
      journal?.open(null,null,{code:event.code})
      return
    }
    if(kind==='friendCode'){globalThis.nekoTogether?.friendCode(event.code);return}
    if(kind==='roomActivity'){globalThis.nekoTogether?.roomActivity();return}
    if(kind==='peer'||kind==='pick'){globalThis.nekoTogether?.room(event);return}
    if(kind==='invite'){householdNotice(event);return}
    if(kind==='room'){
      const paired=event.paired===true
      document.body.classList.toggle('neko-duo',paired)
      if(!paired)document.body.classList.remove('duo-unread')
      duoTicket=paired?String(ticket||''):''
      duoHolding=(paired||event.waiting===true)&&event.holding===true
      if(duoHolding)reserve.clear('next')
      globalThis.nekoTogether?.room(event)
      player?.validateRoom?.()
      return
    }
    if(kind==='read'||kind==='unread')document.body.classList.toggle('duo-unread',kind==='unread')
    if(!document.body.classList.contains('neko-duo')&&!(kind==='sync'&&duoHolding&&event.paused))return
    if(kind==='sync'&&(playing||globalThis.nekoTVSession)&&duoIdentity&&duoIdentity===event.identity&&duoHolding){
      const {seconds,paused,speed,force,waiting}=event
      window.dispatchEvent(new CustomEvent('neko-sync',{detail:{seconds,paused,speed,force,waiting}}))
    }
    if((playing||globalThis.nekoTVSession)&&duoIdentity&&duoIdentity===event.identity&&ticket&&ticket===duoTicket&&
        (kind==='reaction'&&nekoIsSticker(event.value)||kind==='chat'&&typeof event.text==='string')){
      if(globalThis.nekoTVSession&&kind==='reaction')
        window.dispatchEvent(Object.assign(new CustomEvent('neko-duo-reaction',{detail:event.value}),{combo:event.combo===true}))
      else globalThis.nekoTogether?.room(event)
    }
    if(!['open','advance'].includes(kind)||!ticket||duoTicket!==ticket)return
    const {source,slug,number}=event
    if(!['jk','av','tio'].includes(source)||typeof slug!=='string'||!pathOK({slug})||slug.length>180||
        typeof number!=='string'||!/^\d{1,6}(?:\.\d{1,3})?$/.test(number))return
    const request=++duoLoad
    try{
      const next=kind==='advance',manual=next&&event.manual===true
      if(globalThis.nekoTVSession&&roomItem){
        if(next&&(!duoHolding||event.previous!==duoIdentity||stopAfterEpisode||!autoNext(roomItem,manual)))throw Error()
        if(!(same(roomItem,event)&&String(roomItem.number)===String(number))&&!await globalThis.nekoTVSession.advance({...roomItem,source,slug,number}))throw Error()
        return
      }
      const switching=!!globalThis.nekoTogether?.joining()
      const continuing=()=>event.previous&&event.previous===duoIdentity
      const blocked=()=>event.automatic&&(!switching&&player&&!continuing()||channelSession||studio.active||studio.welcome||document.querySelector('dialog[open]'))
      if(blocked())throw Error()
      if(next&&(!duoHolding||!playing||duoIdentity!==event.previous||stopAfterEpisode||document.hidden||
          !autoNext(playing,manual)||String(playing.next)!==number||!duoIdentity.startsWith(source+'/'+slug+'/')))throw Error()
      const show=await Catalog.series(slug,source)
      if(duoTicket!==ticket||request!==duoLoad)return
      if(!show?.title||!NekoPlatforms.safe(show)||show.slug!==slug||origin(show)!==source||blocked())throw Error()
      if(event.automatic){
        const episode=await Catalog.episode(slug,number,source)
        if(duoTicket!==ticket||request!==duoLoad)return
        if(blocked()||!episode||String(episode.number)!==number||episode.slug!==slug||
            origin(episode)!==source||!NekoPlatforms.safe(episode))throw Error()
      }
      if(next&&(document.hidden||!duoHolding||!playing||!autoNext(playing,manual)||stopAfterEpisode||
          duoIdentity!==event.previous||String(playing.next)!==number))throw Error()
      await playItem({...show,source,slug,number},null,true,null,ticket)
    }catch{
      if(duoTicket===ticket&&request===duoLoad)post('duoError')
    }
  }
  globalThis.nekoCommand=key=>{
    if(key==='storageFull'){
      alertUser(uiText('Este perfil supera el límite de guardado. El último cambio no se ha guardado.'))
      return
    }
    if(key==='download'){
      if(player&&closeMovie)window.dispatchEvent(new Event('neko-download'))
      else post('downloads')
      return
    }
    if(key==='pickAirPlay'){
      if(player)window.dispatchEvent(new Event('neko-cast'))
      return
    }
    if(key==='tvOn'||key==='tvOff'){
      document.body.classList.toggle('neko-tv',key==='tvOn')
      full=key==='tvOn'
      document.body.classList.toggle('full',full)
      window.dispatchEvent(new Event('neko-full'))
      return
    }
    if(key==='pauseWhenReady'){
      if(player&&!closeMovie)pausePending=true
      else if(player)window.dispatchEvent(new CustomEvent('neko-transport',{detail:'pause'}))
      return
    }
    if(['toggle','pause','forward','rewind','next','previous'].includes(key)){
      if(player)window.dispatchEvent(new CustomEvent('neko-transport',{detail:key}))
      return
    }
    if(key==='sleepEnd'||key==='sleepOff'){
      stopAfterEpisode=key==='sleepEnd'
      if(stopAfterEpisode)reserve.clear('next')
      return
    }
    if(key==='deskResume'){
      if(studio?.welcome||channelSession||player)return
      if(studio?.active)studio.close()
      if(detail)closeDetail(false)
      cleanOverlays()
      resumeLatest()
      return
    }
    if(quickTarget&&['mika','profile','back','settings','search','resume','reload','home','news','browse','saved'].includes(key)){
      closeQuick()
      if(key==='back')return
    }
    if(studio?.welcome){
      if(key==='back')studio.welcome.close()
      return
    }
    if(key==='mika'||key==='profile'){
      if(key==='mika'&&player)return window.dispatchEvent(new Event('neko-mika-player'))
      if(player||channelSession)return
      if(key==='mika'&&presence&&!studio.active)return presence.toggle()
      if(detail)closeDetail(false)
      returnStudio=''
      studio.open(key==='mika'?'chat':'profile')
      return
    }
    if(studio?.active&&key!=='back'&&['home','browse','saved','news','reload','search','settings','resume'].includes(key))studio.close()
    if(['home','browse','saved','news','search'].includes(key))returnStudio=''
    if(key==='providerClosed'){providerFocus?.focus({preventScroll:true});providerFocus=null;return}
    if(key==='resume'){resumeLatest();return}
    if(['home','browse','saved','news'].includes(key))navigate(key)
    if(key==='back')back()
    if(key==='reload'){
      autocomplete?.reset()
      invalidateHome(true)
      studio.knowledge?.recent.clear()
      reserve.clear()
      clearCatalog()
      extensions.clear()
      if(player&&playing||detail&&picked)surface?.restart?.()
      if(localLease)post('downloads')
      else if(player&&playing)playItem(playing)
      else if(detail&&picked)details(picked)
      else {data=null;navigate(route,params,false)}
    }
    if(key==='save'&&playing?.source!=='local')toggle(channelSession?.owner||playing||picked||spotlight||featured)
    if(key==='settings')preferences()
    if(key==='search')focusSearch()
    if(key==='fullscreen'&&player)post('fullscreen')
    if(key==='entered'||key==='exited') {
      full=key==='entered'
      document.body.classList.toggle('full',full)
      window.dispatchEvent(new Event('neko-full'))
    }
    if(['strictOn','strictOff','filterError'].includes(key)){
      if(key!=='filterError')globalThis.strictMode=key==='strictOn'
      const n=$('[data-key="strict"]')
      if(n){n.disabled=false;n.setAttribute('aria-checked',String(globalThis.strictMode))}
      alertUser(key==='filterError'?uiText('No se pudo cambiar el filtro'):globalThis.strictMode?uiText('Filtro estricto activo'):uiText('Bloqueo básico activo'))
    }
  }
  syncMotion()
  const shuffle=$('#shuffle')
  shuffle.append(icon('dice',21))
  let surprise=[]
  function cancelPick(focus=false) {
    if(!selecting)return
    const {trigger,loading,label,title,originalIcon,pendingIcon}=selecting
    selecting=null
    loading?.remove()
    if(originalIcon)pendingIcon.replaceWith(originalIcon)
    trigger.removeAttribute('aria-busy')
    trigger.setAttribute('aria-label',label)
    trigger.title=title
    if(trigger!==shuffle)$('span',trigger).textContent=label
    if(focus&&trigger.isConnected)trigger.focus({preventScroll:true})
    syncTimeline()
  }
  shuffle.onclick=surprisePick
  async function surprisePick(event){
    const trigger=event.currentTarget
    if(selecting){cancelPick(true);return}
    if(player||(detail&&!detail.contains(trigger)))return
    autocomplete?.close()
    cleanOverlays()
    const draw=selecting={trigger,label:trigger.getAttribute('aria-label'),title:trigger.title}
    const live=()=>selecting===draw&&trigger.isConnected
    draw.originalIcon=trigger.querySelector('svg')
    draw.pendingIcon=trigger===shuffle?icon('close',20):icon('loading',22)
    draw.originalIcon?.replaceWith(draw.pendingIcon)
    trigger.setAttribute('aria-busy','true')
    trigger.setAttribute('aria-label',uiText('Cancelar selección'))
    trigger.title=uiText('Cancelar selección · Esc')
    if(trigger===shuffle){
      const loading=draw.loading=el('div','draw-loading')
      loading.setAttribute('role','status')
      loading.append(icon('loading',22),el('span','',uiText('Buscando algo para ti…')),el('kbd','','Esc'))
      overlays.append(loading)
      const r=trigger.getBoundingClientRect()
      loading.style.top=(r.bottom+9)+'px'
      loading.style.right=Math.max(12,innerWidth-r.right-22)+'px'
    }else $('span',trigger).textContent=uiText('Cancelar')
    syncTimeline()
    try {
      const source=data||await Catalog.home('all')
      if(!live())return
      const pool=[...source.latest,...source.donghua,...source.ovas].filter((item,i,all)=>item.number&&all.findIndex(it=>same(it,item))===i)
      if(!pool.length)pool.push(...source.featured,...source.recent)
      const ranked=NekoShortlist.surprise(studio.top(),picked,state)
      const general=pool.filter(it=>!picked||!sameShow(it,picked))
      // Keep the original random pick without preferences. Exclusions require a classified listing.
      const filtered=state.avoidGenres.length||state.dislikes.length
      const allowed=filtered?NekoShortlist.surprise(general.map(row=>studio.knowledge?.decorate(row)||row),picked,state)
        .filter(row=>!state.avoidGenres.length||NekoShortlist.genres(row).length):general
      const choices=ranked.length?ranked:allowed
      if(!choices.length){alertUser(uiText('No hay más títulos disponibles con estos gustos.'));return}
      if(choices.every(item=>surprise.includes(identity(item))))surprise=[]
      const rest=choices.filter(it=>!surprise.includes(identity(it)))
      for(let attempt=0;rest.length&&attempt<4;attempt++){
        if(!live())return
        const [pick]=rest.splice(Math.floor(Math.random()*rest.length),1)
        try{
          const show=await Catalog.series(pick.slug,origin(pick))
          if(!live())return
          if((ranked.length||filtered)&&!NekoShortlist.surprise([show],picked,state).length)continue
          const page=await Catalog.episodes(show,1)
          if(!live())return
          if(!page.items.length)continue
          surprise.push(identity(pick))
          const reroll=trigger!==shuffle
          const focused=reroll&&trigger.matches(':focus-visible')
          cancelPick()
          if(!reroll)rememberControl(shuffle)
          details({...show,number:'',surprise:true,personalPick:!!ranked.length,
            recommendationReason:pick.recommendationReason,reroll,focusReroll:focused})
          return
        }catch{}
      }
      throw new Error()
    }catch{if(live())alertUser(uiText('No se pudo elegir un título. Inténtalo de nuevo.'))}
    finally{if(selecting===draw)cancelPick()}
  }
  const quick=$('#resumeQuick')
  function syncResume(){
    const next=continuing()[0]
    quick.hidden=!next
    post('deskResume',next?{...deskTitle(next),seconds:next.seconds||0,duration:next.duration||0}:null)
    if(!next){quick.title='';quick.setAttribute('aria-label',uiText('Continuar viendo'));return}
    const message=uiText('Continuar · ')+next.title+(standalone(next)?'':' · '+cinema.part(next,true))
    quick.title=message+' (⌘⇧S)'
    quick.setAttribute('aria-label',message)
  }
  function resumeLatest(){
    if(player||detail||channelSession)return
    const next=continuing()[0]
    if(next)playItem(next)
    else alertUser(uiText('Aún no tienes títulos para continuar.'))
  }
  // WebKit can exit between history writes. Only resume on an explicit
  // gesture and resolve metadata in this profile, never from a frame URL.
  window.addEventListener('neko-recovered',({detail:point})=>{
    if(!point?.profileId||!['jk','av','tio'].includes(point.source)||!pathOK(point)||
        point.slug.length>180||typeof point.number!=='string'||!/^\d{1,6}(?:\.\d{1,3})?$/.test(point.number)||
        !Number.isFinite(point.seconds)||point.seconds<0||!Number.isFinite(point.duration)||
        point.seconds>=point.duration||point.duration>36000)return
    const available=()=>point.profileId===globalThis.profileBook?.active&&state.remember&&
      !player&&!detail&&!channelSession&&!duoTicket&&!globalThis.nekoTVSession&&!globalThis.nekoTogether?.active?.()
    if(!available())return
    const english=globalThis.NekoLocale?.english
    showNotice(english?'Playback was interrupted.':'Se interrumpió la reproducción.',{
      label:english?'Resume':'Reanudar',duration:24000,
      run:async()=>{
        if(!available())return
        const request=duoLoad
        try{
          const row=state.history.find(item=>same(item,point)&&String(item.number)===point.number)
          const show=row||await Catalog.series(point.slug,point.source)
          if(!available()||request!==duoLoad)return
          if(!show?.title||!same(show,point)||!NekoPlatforms.safe(show))throw Error()
          await playItem({...show,number:point.number,jumpTime:point.seconds})
        }catch{
          if(available())alertUser(english?'Could not resume this video.':'No se pudo reanudar el vídeo.')
        }
      }
    })
  })
  quick.replaceChildren(icon('history',22))
  quick.onclick=resumeLatest
  hintResume(quick,()=>continuing()[0])
  function missingNotice(result){
    const partial=!!result?.missing?.length
    const profile=$('#profile')
    profile.classList.toggle('partial',partial)
    profile.title=partial?uiText('Catálogo parcial · Pulsa ⌘R para actualizar'):uiText('Preferencias (⌘,)')
  }
  function setArtwork(enabled){
    showArtwork=enabled
    document.body.classList.toggle('discreet',!enabled)
    for(const image of $$('img[data-private]')){
      if(enabled)image.src=image.dataset.private
      else image.removeAttribute('src')
    }
  }
  syncResume()
  if(state.prefetch&&!quick.hidden){
    setTimeout(()=>{
      if(route!=='home'||detail||reserve.busy()||document.hidden)return
      const row=continuing()[0]
      if(row&&!isHL(row))prepareResume(row)
    },1100)
  }
  setArtwork(false)
  const urlPattern=/^(?:[a-z][\w+.-]*:\/\/|(?:www\.)?(?:hentaila\.com|jkanime\.net|animeav1\.com|tioanime\.com|hentai\.tv)\/)/i
  const pastedLink=value=>{
    try {
      const url=new URL(value)
      const source=({'hentaila.com':'hl','jkanime.net':'jk','animeav1.com':'av','tioanime.com':'tio','hentai.tv':'ht'})[url.hostname]
      if(!source||url.username||url.password||url.origin!=='https://'+url.hostname)return null
      const pattern={
        jk:/^\/([a-z0-9_.-]+)(?:\/(\d+(?:\.\d+)?|pelicula))?\/?$/i,
        av:/^\/media\/([a-z0-9_-]+)(?:\/(\d+(?:\.\d+)?))?\/?$/i,
        tio:url.pathname.startsWith('/ver/')?/^\/ver\/([a-z0-9_-]+)-(\d+(?:\.\d+)?)\/?$/i:/^\/anime\/([a-z0-9_-]+)\/?$/i,
        ht:url.pathname.startsWith('/hentai/')?/^\/hentai\/([a-z0-9_-]+)-episode-(\d+)\/?$/i:/^\/series\/([a-z0-9_-]+)\/?$/i
      }
      const match=url.pathname.match(pattern[source]||pattern.av)
      return match?{slug:match[1],number:match[2]==='pelicula'?'1':match[2]||'',source}:null
    }catch{return null}
  }
  let resolving=null
  const openLink=async value=>{
    value=value.replace(/^(?:https?:\/\/)?(?:www\.)?(hentaila\.com|jkanime\.net|animeav1\.com|tioanime\.com|hentai\.tv)\//i,'https://$1/')
    const item=pastedLink(value)
    if(!item){alertUser(uiText('Pega el enlace de una serie, película o episodio compatible.'));return}
    const attempt=resolving={}
    const now=revision
    query.blur()
    query.value=route==='search'?params.q||'':''
    query.title=searchHint
    $('#searchbox').classList.toggle('expanded',!!query.value)
    try{
      const show=await Catalog.series(item.slug,origin(item))
      if(resolving!==attempt||revision!==now||player||detail)return
      let valid=show.entries?show.entries.some(ep=>String(ep.number)===item.number):Number(item.number)>0&&(!show.total||Number(item.number)<=show.total)
      if(item.number&&!valid){
        const editions=await Catalog.editions(show)
        if(resolving!==attempt||revision!==now||player||detail)return
        const additions=await Catalog.extend(show,editions,Number(item.number),Number(item.number))
        if(resolving!==attempt||revision!==now||player||detail)return
        valid=additions.some(ep=>String(ep.number)===item.number)
        if(valid)extensions.set(identity(show),additions)
      }
      const linkNumber=item.number&&valid?item.number:''
      details({...show,number:linkNumber,returnNumber:linkNumber,pasted:!!linkNumber})
      if(item.number&&!linkNumber)alertUser(standalone(show)?uiText('El vídeo del enlace no aparece en la ficha.'):uiText('Este episodio no aparece en la ficha.'))
    }catch{
      if(now===revision&&resolving===attempt)alertUser(uiText('No se pudo abrir esa ficha.'))
    }finally{
      if(resolving===attempt)resolving=null
    }
  }
  const searchHint=uiText('Busca por nombre, estudio o trama, combina filtros o pega un enlace de Neko')
  query.placeholder=uiText('Título, trama o enlace')
  query.title=searchHint
  query.setAttribute('aria-label',searchHint)
  for(const tab of $$('nav button')){
    tab.setAttribute('aria-label',tab.textContent)
    tab.title=tab.textContent
    tab.prepend(icon({home:'home',browse:'compass',news:'news',saved:'library'}[tab.dataset.route],19))
  }
  const pendingPlans=new Map()
  async function prepareDownload(item,live,wifi){
    const en=globalThis.NekoLocale?.english
    const key=[origin(item),item.slug,item.number].join('/')
    const available=()=>live()&&navigator.onLine!==false&&(!wifi||globalThis.nekoTaskWifi===true&&!globalThis.nekoLimitPrefetch)
    const status=()=>{
      if(copyOf(item))return en?'Downloaded':'Descargado'
      const job=downloadJobs.find(j=>same(j,item)&&String(item.number)===String(j.number))
      if(job)return ({failed:en?'Failed':'Falló',paused:en?'Paused':'En pausa',loading:en?'Downloading':'Descargando'})[job.status]||(en?'Queued':'En cola')
    }
    const pending={label:en?'Awaiting confirmation':'Pendiente de confirmación',pending:true}
    const blocked=en?'Check your connection':'Revisa tu conexión'
    if(!available())return blocked
    if(status())return status()
    if(pendingPlans.has(key))return pending
    const controller=new AbortController()
    pendingPlans.set(key,controller)
    const timer=setTimeout(()=>controller.abort(),24000)
    const abort=setInterval(()=>{if(!available())controller.abort()},200)
    let sent=false
    try{
      const candidate=await NekoStandby.download(item,controller.signal)
      if(status())return status()
      if(!available()||controller.signal.aborted)return blocked
      if(candidate?.reason!=='direct'||!candidate.expectedSeconds)return en?'Download unavailable':'Descarga no disponible'
      sent=true
      offerDownload(item,candidate.edition,candidate,true)
      for(let n=0;n<80&&live()&&!status();n++)await new Promise(done=>setTimeout(done,200))
      return status()||pending
    }catch{return en?'Couldn’t verify the file':'No pude verificar el archivo'}
    finally{
      clearTimeout(timer);clearInterval(abort)
      if(!sent||status())pendingPlans.delete(key)
      else setTimeout(()=>{if(pendingPlans.get(key)===controller)pendingPlans.delete(key)},60000)
    }
  }
  function mikaScope(){
    if(!(route==='search'||route==='browse'&&params.explore))return null
    const rows=main.querySelector('.catalog')?.local
    if(!Array.isArray(rows))return null
    return {rows:rows.slice(),filters:NekoExplore.clean(params.explore||{})}
  }
  premieres=globalThis.NekoPremieres?.connect({state,el,btn,icon,pic,cover,persist,notice:alertUser,
    open:row=>details(row),busy:()=>!!(player||channelSession||settings||studio?.welcome||studio?.active),
    checking:row=>!!detail?.refreshPremiere&&sameShow(row,picked),
    available:row=>{if(detail?.refreshPremiere&&sameShow(row,picked))detail.refreshPremiere()}})
  tasks=globalThis.NekoMikaTasks?.connect({state,el,btn,icon,shelf,persist,notice:alertUser,
    linked:()=>!!account?.status?.linked,account:()=>account,enabled:()=>state.mikaAgent!==false&&state.assistantAI,
    onChange:()=>{invalidateHome(true);agent?.refresh()},open:(goal,item)=>agent?.open(goal,item)})
  agent=globalThis.NekoMikaAgent?.connect({state,tasks,el,btn,icon,pic,cover,pack,preferred,continuing,completed,sameShow,remember,
    notice:alertUser,play:item=>playItem(item),data:()=>data,details,collections,withFormat,download:prepareDownload,downloads:()=>post('downloads'),
    member:()=>account?.status?.memberID,locked:()=>!!account?.status?.locked,context:()=>detail&&picked,leave:()=>{if(studio.active)studio.close();if(detail)closeDetail(false)},
    scope:mikaScope,
    explore:g=>{
      if(studio.active)studio.close()
      if(detail)closeDetail(false)
      navigate('browse',{explore:NekoExplore.clean({...g.scope?.filters,...g,maxMinutes:g.minutes||g.scope?.filters.maxMinutes})})
    },
    suggest:(...args)=>studio.knowledge?.suggest(...args),ask:(text,row)=>studio.open('chat',text,row)})
  journal=globalThis.NekoJournal?.connect({agent,account:()=>account,el,btn,icon,state,pack,persist,pic,cover,continuing,preferred,remember,completed,sameShow,historyRecord,
    now:()=>data?.latest||[],play:row=>playItem(row),shelf,details:row=>{
      if(!detail||!same(picked,row))details(row,[],'saga')
    },notice:alertUser,
    search:submitTitle,export:content=>{if(new TextEncoder().encode(content).length<6000000)post('exportJournal',content);else alertUser(uiText('El perfil es demasiado grande para exportarlo.'))},
    refresh:()=>{clearPreparations();reloadHomeRows();syncProgress();if(route==='saved')library()},
    ask:(text,row)=>studio.open('chat',text,row)})
  studio=NekoStudio.create({agent,tasks,el,btn,icon,account:()=>account,openAccount:()=>journal.open(null,null,true),selectLanguage:value=>post('language',value),state,pack,persist,pic,cover,saved,toggle,overlays,bar,main,continuing,preferences,
    play:item=>playItem(item),data:()=>data,notice:alertUser,timeline:syncTimeline,updateRadar,busy:()=>!!(player||channelSession),
    prepare:()=>{autocomplete?.close();resolving=null;cleanOverlays();reserve.clear('resume')},
    details:(item,from)=>{returnStudio=from;details(item)},
    openGuide:destination=>{
      if(destination==='friends')return globalThis.nekoTogether?.people()
      if(destination==='rooms')return globalThis.nekoTogether?.rooms()
      if(destination==='sharedLists')return globalThis.nekoTogether?.lists()
      if(destination==='saved')navigate('saved')
    },
    similar:item=>{if(!presence)closeDetail(false);returnStudio='';studio.open('chat',uiText('Algo como ')+item.title,item)},
    changed:()=>{
      homeScope=''
      rotations.clear()
      autocomplete?.reset()
      if(!state.assistantAI||!state.learning||!state.remember)homePlanner.clear()
      surface?.profileChanged?.()
      refreshPersonal()
    }
  })
  presence=globalThis.nekoMikaPresence=globalThis.NekoMikaPresence?.connect({
    state,studio,agent,el,btn,icon,main,bar,persist,reduce,continuing,scope:mikaScope,
    context:()=>detail&&picked,locked:()=>!!account?.status?.locked,filtered:()=>route==='browse'&&!!params.explore,
    busy:()=>!!(player||channelSession||studio.welcome),prepare:()=>{autocomplete?.close();cleanOverlays()}
  })
  $('#askMika').onclick=()=>presence?presence.toggle():studio.open('chat')
  $('#profile').onclick=preferences
  $('#search').append(icon('search',23))
  $('#search').onclick=()=>$('#searchbox').classList.contains('expanded')&&!query.value?endSearch():focusSearch()
  query.onfocus=()=>{cancelPick();expandSearch(false)}
  $('#searchbox').onclick=e=>{if(e.target===$('#searchbox')||e.target.tagName==='KBD')focusSearch()}
  $('#clear').append(icon('close',18))
  $('#clear').onclick=()=>{endSearch();focusSearch()}
  for(const n of $$('[data-route]')) n.onclick=()=>navigate(n.dataset.route)
  function submitTitle(value){
    if(urlPattern.test(value)){openLink(value);return}
    if(value&&!NekoAutocomplete.safe(value)){
      alertUser(uiText('Escribe un título o una descripción sin enlaces ni datos privados, de hasta 160 caracteres.'))
      return
    }
    if(value){usage?.hit('searches');navigate('search',{q:value},false)}
    else if(route==='search')restorePage(beforeSearch)
  }
  const homeTitles=()=>['featured','top','recent','ovas','donghua','gallery','latest'].flatMap(k=>data?.[k]||[])
  autocomplete=NekoAutocomplete.create({
    el,icon,state,pic,cover,saved,format:labelOf,root:main,continueRows:continuing,
    discover:()=>homeTitles(),
    sources:text=>{
      const visible=$('.catalog',main)?.local||[]
      const recent=studio.knowledge?.recent.search(text)||[]
      return [...state.saved,...(state.remember?state.history.filter(NekoTaste.allowed).slice(0,48):[]),
        ...homeTitles(),...visible.slice(0,120),...recent.slice(0,30)]
    },
    ready:()=>!player&&!channelSession&&!detail&&!settings&&!studio.active&&!studio.welcome,
    enabled:()=>!!(state.assistantAI&&studio.knowledge?.suggest),
    suggest:(text,format)=>studio.knowledge?.suggest(text,format),
    open:(item,input)=>{usage?.hit('searches');lastFocus={button:input};details(item)},
    ask:text=>studio.open('chat',text),
    story:(text,story)=>{
      usage?.hit('searches')
      query.value=text
      expandSearch(false)
      navigate('search',{q:text,story},false)
    }
  })
  const globalSearch=autocomplete.bind(query,{
    anchor:$('#searchbox'),literal:submitTitle,
    filter:text=>{
      if(text.length>120){alertUser(uiText('Acorta la frase a 120 caracteres para combinar filtros.'));return}
      usage?.hit('searches')
      navigate('browse',{filterPhrase:text})
    }
  })
  const warm=()=>{if(!player&&!channelSession&&!document.hidden)autocomplete.prime()}
  if(window.requestIdleCallback)window.requestIdleCallback(warm,{timeout:2000})
  else setTimeout(warm,800)
  query.oninput=()=>{
    resolving=null
    query.title=urlPattern.test(query.value.trim())?uiText('Pulsa Retorno para abrir el enlace'):searchHint
  }
  query.onkeydown=e=>{
    if(!e.defaultPrevented&&e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){
      e.preventDefault();globalSearch.submit()
    }
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('button')
    if(button&&!detail&&!player&&(button.closest('.tile,.billboard,.nh-pick,.nl-actions,.nk-feature')||button===shuffle)){
      rememberControl(button.closest('.nh-quick')?$('.hit',button.closest('.tile')):button)
    }
  },true)
  document.addEventListener('pointerdown',e=>{
    const path=e.composedPath()
    if(e.target.closest?.('.nci-editor,.nci-overlay'))return
    if(quickTarget&&!path.includes(quickTarget))closeQuick()
    if(selecting&&!path.includes(selecting.trigger))cancelPick()
    if (settings&&!path.includes(settings)&&!path.includes($('#profile')))cleanOverlays()
    if (popup&&!path.includes(popup)&&!path.includes(popup.trigger))hideMenu()
    if (!path.includes($('#searchbox')) && !query.value)$('#searchbox').classList.remove('expanded')
  },true)
  window.addEventListener('keydown',e=>{
    if (document.querySelector('dialog:is(.ma-plan,.nc-dialog,.nj,.npk-dialog,.nwb-dialog,.nsx-social,.njw-prompt,.nt-confirm,.nci-editor)[open]')||e.target.closest?.('.nci-overlay')||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
    if(studio?.welcome){studio.welcome.key(e);return}
    if(studio?.active){studio.key(e);return}
    if(presence?.key(e))return
    if(e.key==='Escape') {
      e.preventDefault()
      if(e.repeat)return
      if(player&&document.body.classList.contains('mini')){post('mini');return}
      if(quickTarget){closeQuick();return}
      back()
    }
    if (player)return
    if(e.key==='Tab'&&(detail||settings||popup)){
      const scope=popup||settings||detail
      const all=$$('button,input,select,textarea,summary,a[href],[tabindex]',scope)
        .filter(n=>n.offsetWidth&&n.tabIndex>=0&&!n.disabled&&!n.closest('[inert]')&&getComputedStyle(n).visibility!=='hidden')
      const focus=document.activeElement
      if(!all.includes(focus)||focus===(e.shiftKey?all[0]:all.at(-1))){
        e.preventDefault()
        const next=e.shiftKey?all.at(-1):all[0]
        next?.focus()
      }
    }
    if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.target.isContentEditable)return
    if(!detail&&!settings&&!popup&&e.key==='/'){e.preventDefault();focusSearch()}
    if(e.key==='Backspace'){
      e.preventDefault()
      if(e.repeat)return
      const previous=detail&&!popup&&!settings&&$('.detail-previous',detail)
      if(previous)previous.click()
      else back()
    }
  })
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&state.ratingsOnline&&route==='home'&&data&&!player&&!channelSession&&(!globalThis.testing||globalThis.nekoTestRadar)){
      if(!studio.radar.fetchedAt){updateRadar();studio.radar.load()}
    }
  })
  function repositionQuick(){
    const node=quickTarget
    if(!node)return
    if($('.nh-quick',node).contains(document.activeElement)){
      const rect=node.getBoundingClientRect()
      if(rect.bottom>bar.offsetHeight&&rect.top<innerHeight&&rect.right>0&&rect.left<innerWidth){
        node.placeQuick()
        return
      }
      $('.hit',node).focus({preventScroll:true})
    }
    closeQuick()
  }
  main.onscroll=()=>{bar.classList.toggle('scrolled',main.scrollTop>42);hideMenu();syncTimeline();repositionQuick()}
  window.addEventListener('resize',()=>{
    repositionQuick()
    if(popup){
      const trigger=popup.trigger
      hideMenu()
      trigger?.focus({preventScroll:true})
    }
  })
  window.addEventListener('blur',()=>{
    restingPoint=null
    cancelPreview()
    if(!quickTarget?.contains(document.activeElement))closeQuick()
  })
  for(const type of ['focusin','focusout','visibilitychange'])document.addEventListener(type,()=>queueMicrotask(syncTimeline))
  for(const type of ['focus','blur'])window.addEventListener(type,syncTimeline)
  new MutationObserver(syncTimeline).observe(overlays,{childList:true})
  bar.addEventListener('animationend',e=>{
    if(e.animationName==='nfSweep')bar.classList.remove('nf-moving','nf-return')
  })
  function alignTab(){
    const active=$('nav [aria-current]')
    const line=$('.nav-line')
    line.style.opacity=active?'1':'0'
    if(active)line.style.transform='translateX('+(active.offsetLeft+(active.offsetWidth-20)/2)+'px)'
  }
  const navSize=new ResizeObserver(alignTab)
  navSize.observe($('nav'))
  window.onresize=()=>{hideMenu();alignTab()}
  document.addEventListener('contextmenu',e=>e.preventDefault())
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{syncMotion();changeSlide?.()})
  post('ready')
  void premieres?.wake()
  usage?.init(alertUser)
  account=globalThis.NekoAccount?.connect({state,shelf,initialMember:studio.initialMember,profilesChanged:()=>studio.brand?.(),
    busy:()=>!!(player||channelSession||detail||settings||agent?.active||tasks?.active||collections.active()||studio.active||studio.welcome||document.querySelector('.nj[open]:not(:has(.nj-account))')),
    refresh:()=>{
      homeScope=''
      rotations.clear();autocomplete?.reset();homePlanner.clear()
      if(player||channelSession)return
      syncSaved();syncResume();reloadHomeRows();syncProgress();surface?.profileChanged?.()
      void premieres?.wake();tasks?.refresh(data?.latest);agent?.refresh()
      if(route==='saved')library()
      else if(route==='home')refreshPersonal()
    }
  })
  let notifiedCleanup=false,previousMember
  account?.subscribe?.(info=>{
    if(info.locked||previousMember&&previousMember!==info.memberID){agent?.reset();presence?.reset()}
    previousMember=info.memberID
    if(info.cleanupPending&&!notifiedCleanup)alertUser(globalThis.NekoLocale?.english?
      'Old keys are locked. Review My account & devices.':'Hay claves bloqueadas. Revisa Mi cuenta y dispositivos.')
    notifiedCleanup=!!info.cleanupPending
  })
  window.addEventListener('nekoProfilesRemoved',()=>{
    if(state.sharedBookmarks?.length){
      const ids=new Set(globalThis.profileBook.profiles.map(p=>p.id))
      state.sharedBookmarks=state.sharedBookmarks.filter(mark=>ids.has(mark.profile))
    }
    account?.run('status')
  })
  const shortcuts=btn('nav-downloads',uiText('Descargas'),()=>post('downloads'),'download',21)
  shortcuts.title=globalThis.nekoPhone?uiText('Descargas'):uiText('Descargas (⌘⇧D)')
  $('#askMika').before(shortcuts)
  if(globalThis.NekoTogether){
    const label=globalThis.NekoLocale?.english?'Friends':'Amigos'
    const friends=btn('nt-open',label,()=>{
      autocomplete?.close()
      cleanOverlays()
      globalThis.nekoTogether.people()
    },'duo',30)
    friends.setAttribute('aria-label',globalThis.NekoLocale?.english?'Friends & Watch Together':'Amigos y Ver juntos')
    if(!globalThis.nekoPhone)friends.setAttribute('aria-haspopup','dialog')
    friends.dataset.socialOpen=''
    if(globalThis.nekoPhone)friends.id='phone-duo'
    $('.nav-line').before(friends)
    const allowed=item=>!!(item&&pathOK(item)&&item.slug.length<=180&&item.title&&
      ['jk','av','tio'].includes(item.source||'jk')&&!item.private&&!item.privateVideo&&!item.offline&&
      NekoPlatforms.safe(item)&&NekoTaste.allowed(item))
    globalThis.nekoOpenQueued=item=>{
      if(allowed(item)&&!player&&!channelSession)details(item)
    }
    globalThis.nekoReceiveEpisode=async item=>{
      if(!allowed(item)||player||channelSession||globalThis.nekoTVSession||
          !/^\d{1,5}(?:\.\d{1,3})?$/.test(item.number)||!Number.isFinite(item.jumpTime)||
          item.jumpTime<0||item.jumpTime>=86400)return false
      await playItem(item)
      for(let i=0;i<60;i++){
        if(player&&roomItem&&sameShow(roomItem,item)&&String(roomItem.number)===item.number)return true
        await new Promise(done=>setTimeout(done,150))
      }
      return false
    }
    globalThis.nekoTogether=NekoTogether({
      state,shelf,account,allowed,completed,historyRecord,persist,icon,en:!!globalThis.NekoLocale?.english,
      poster:cover,notice:alertUser,pick:item=>playItem(item),detail:item=>details(item),playing:()=>roomItem,holding:()=>duoHolding,
      hasPlayer:()=>!!(player||channelSession||globalThis.nekoTVSession),
      checkLoad:()=>player?.validateRoom?.(),
      settings:()=>{cleanOverlays();return journal.open(null,null,true)},
      attention:()=>post('duoAttention'),mini:()=>post('mini'),roomLink:()=>post('duoLink'),native:()=>post('duoJoin'),quick:()=>post('duoQuick'),launch:(item,jumpTime)=>playItem({...item,jumpTime},null,false,null,'',true),
      next:item=>{
        const r=roomItem
        if(!r?.next||!same(r,item))return null
        return adjacent(r,r.next)
      },
      resolve:async item=>{
        if(!allowed(item))return null
        const resume=preferred(item)
        if(resume&&allowed(resume))return resume
        const show=await Catalog.series(item.slug,origin(item))
        if(!allowed(show)||!same(item,show))return null
        const episodes=await Catalog.episodes(show)
        const first=episodes.items[0]
        return allowed(first)?withFormat(first,show):null
      },
      save:items=>{
        for(const item of items)if(allowed(item)&&!saved(item))state.saved.unshift(pack(item))
        persist();syncSaved()
        if(route==='saved')library()
      }
    })
  }
  if(shelf.needsImport)post('persist',shelf.encode())
  setTimeout(finishSplash,1750)
  navigate('home',{},false)

})()
