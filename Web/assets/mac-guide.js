'use strict'
window.nekoMacGuide = ({config,deviceIsPhone,t,localize,chooseLanguage,assets})=>{
  const dialog=document.querySelector('#mac-guide')
  const find=s=>dialog.querySelector(s)
  const screens=[...dialog.querySelectorAll('[data-screen]')]
  const tabs=[...dialog.querySelectorAll('.mg-route button')]
  const nav=[...dialog.querySelectorAll('[data-go]')]
  const links=[...document.querySelectorAll('.mac-guide-link')]
  const hashes=new Map([['#instalar-mac','verify'],['#aviso-mac','alert'],['#video-mac','video']])
  const picker=find('#zip-file'), drop=find('#zip-pick'), feedback=find('#zip-status')
  const fileName=key=>config.files?.[key]??find('[data-file="'+key+'"]')?.pathname.split('/').pop()
  const packages={zip:{name:fileName('mac'),...config.macZip}}
  const disk=fileName('dmg')
  if(disk)packages.dmg={name:disk,...config.macDmg}
  const preferred=packages.dmg?'dmg':'zip'
  let format=preferred
  const canCheck=!!window.crypto?.subtle && Object.values(packages).every(({sha256,bytes})=>
    /^[0-9a-f]{64}$/.test(sha256) && Number.isSafeInteger(bytes)&&bytes>0)
  const initial=canCheck?'idle':'manual'
  const states={
    idle:()=>packages[format].name,
    busy:()=>t('Calculando SHA-256…','Calculating SHA-256…'),
    match:()=>t('Coincide con el archivo publicado ','Matches the published file ')+packages[format].name,
    mismatch:()=>t('No coincide con esta versión. No lo abras. Descarga una copia oficial y verifícala.','This file doesn’t match the release. Don’t open it. Download and verify a fresh official copy.'),
    error:()=>t('No se pudo leer el archivo. Elige la descarga original.','Unable to read the file. Choose the original download.'),
    danger:()=>t('No abras la copia dañada. Verifica otra descarga antes de continuar.','Don’t open the damaged copy. Verify a fresh download before continuing.'),
    manual:()=>t('Compara el SHA-256 publicado para ','Compare the published SHA-256 for ')+packages[format].name
  }
  let revision=0, state=initial, origin
  const blocked=()=>['busy','mismatch','error','danger'].includes(state)
  function status(next){
    state=next
    feedback.dataset.state=state
    feedback.textContent=states[state]()
    syncButtons()
  }
  const steps=window.nekoMacSteps
  const video=find('#mg-video'),toggle=find('#mg-video-toggle')
  const zoom=document.querySelector('#mg-zoom')
  let shot=find('#mg-shot'),alternate
  const chapterButtons=steps.map(({id})=>{
    const button=document.createElement('button')
    button.type='button'
    button.dataset.chapter=id
    button.onclick=()=>{
      seek(id,true)
      if(video.getBoundingClientRect().top<0)dialog.scrollTop=0
    }
    find('#mg-chapters').append(button)
    return button
  })
  let total=0, filming=false,current='verify'
  const offsets=steps.map(({seconds})=>{const start=total; total+=seconds; return start})
  const position=id=>steps.findIndex(step=>step.id===id)
  const base=()=> assets+'mac/'+t('es','en')
  function activeChapter(index){
    if(index<0)return
    current=steps[index].id
    find('#mg-now').textContent=t(...steps[index].body)
    chapterButtons.forEach((btn,i)=>{
      if(i===index)btn.setAttribute('aria-current','step')
      else btn.removeAttribute('aria-current')
    })
  }
  function seek(id,play){
    const index=position(id)
    if(index<0)return
    const time=offsets[index]
    activeChapter(index)
    if(video.readyState>=1){if(video.currentTime!==time)video.currentTime=time}
    else video.onloadedmetadata=()=>{video.onloadedmetadata=null; if(time)video.currentTime=time}
    if(play)video.play().catch(()=>{})
  }
  function loadFilm(autoplay){
    find('#mg-failed').hidden=true
    const src=base()+'.mp4'
    video.pause()
    video.onloadedmetadata=null
    if(video.getAttribute('src')!==src){
      video.src=src
      video.load()
    }
    find('#mg-save').href=src
    find('#mg-save').download='Neko-Mac-'+t('ES','EN')+'.mp4'
    seek(current,autoplay)
  }
  video.ontimeupdate=()=>{
    if(!filming||video.seeking||video.onloadedmetadata)return
    const index=offsets.filter(s=>video.currentTime>=s).length-1
    if(index!==position(current))activeChapter(index)
  }
  video.onerror=()=>{if(filming)find('#mg-failed').hidden=false}
  function stopFilm(){
    video.pause()
    video.onloadedmetadata=null
    filming=false
    find('#mg-film').hidden=true
    toggle.setAttribute('aria-pressed','false')
  }
  function syncButtons(){
    const stop=blocked()||dialog.dataset.view==='danger'
    for(const button of nav)button.disabled=stop&&button.dataset.go!=='verify'
    toggle.disabled=stop
  }
  function updateCopy(){
    find('#mg-video-toggle span').textContent=filming?t('Pasos','Steps'):t('Ver video','Watch video')
    const i=position(current)
    if(i<0)return
    const step=current==='verify'&&packages.dmg?steps[i]:{...steps[i],...window.nekoMacInstructions[format][current]}
    const panel=find('[data-screen="'+current+'"]')
    panel.querySelector('h2').textContent=t(...step.title)
    panel.querySelector('p').textContent=t(...step.body)
    find('#mg-count').textContent=t('Paso ','Step ')+(i+1)+t(' de ',' of ')+steps.length
    find('#mg-next span').textContent=current==='launch'?t('Vi un aviso','I got a warning'):
      current==='confirm'?t('Ya se abrió','It opened'):t('Siguiente','Next')
    if(!filming){
      shot.alt=t('Ejemplo ilustrado. ','Illustrated example. ')+t(...step.title)+'. '+t(...step.body)
      const variant=format==='zip'&&i<3?'-zip':''
      shot.src=base()+variant+'-'+current+'.png'
      if(current==='verify'&&packages.dmg){
        // Load both examples up front so choosing either file stays entirely local.
        alternate=shot.cloneNode(false)
        alternate.src=base()+(format==='zip'?'':'-zip')+'-verify.png'
      }
    }
  }
  function show(step,autoplay=false,chapter='verify'){
    if(!dialog.open&&document.querySelector('dialog[open]'))return
    const id=blocked()?'verify':step
    if(id==='danger'&&canCheck)status('danger')
    const wantsFilm=id==='video'
    const selected=wantsFilm?null:screens.find(el=>el.dataset.screen===id)
    if(!wantsFilm&&!selected)return
    stopFilm()
    filming=wantsFilm
    current=filming?chapter:id
    dialog.dataset.view=id
    const index=position(current),regular=index>=0
    find('.mg-story').hidden=filming
    find('#mg-film').hidden=!filming
    toggle.setAttribute('aria-pressed',String(filming))
    find('#mg-pager').hidden=find('#mg-count').hidden=!regular
    find('#mg-back').hidden=index<=0
    find('#mg-back').dataset.go=steps[index-1]?.id||'verify'
    find('#mg-next').dataset.go=steps[index+1]?.id||'done'
    find('.mg-stop').hidden=!['launch','alert'].includes(id)
    if(!regular){
      shot.src=assets+(id==='done'?'duo-hug.svg':'duo-cry.svg')
      shot.alt=''
    }
    find('#mg-enlarge').disabled=!regular
    find('.mg-art small').hidden=!regular
    for(const page of screens)page.hidden=page!==selected
    const active=index===0?'verify':index<4?'install':'alert'
    for(const tab of tabs){
      if(!filming&&regular&&tab.dataset.go===active)tab.setAttribute('aria-current','step')
      else tab.removeAttribute('aria-current')
    }
    find('details').open=false
    syncButtons()
    updateCopy()
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
    if(filming){
      loadFilm(autoplay)
      video.focus({preventScroll:true})
    }else selected.querySelector('h2').focus({preventScroll:true})
  }
  toggle.onclick=()=>{
    if(filming)return show(current)
    show('video',true,current)
  }
  find('#mg-enlarge').onclick=()=>{
    const copy=zoom.querySelector('img')
    copy.src=shot.src
    copy.alt=shot.alt
    zoom.setAttribute('aria-label',shot.alt)
    zoom.showModal()
    const middle=(zoom.scrollWidth-zoom.clientWidth)/2
    zoom.scrollTo(current==='settings'?0:current==='allow'?middle*2:middle,0)
  }
  function open(step,link){
    if(!dialog.open)origin=link
    show(step,!!link)
  }
  function deepLink(){
    const id=hashes.get(location.hash)
    if(id)open(id)
    else if(dialog.open)dialog.close()
  }
  for(const button of nav)button.onclick=()=>show(button.dataset.go)
  for(const button of dialog.querySelectorAll('[data-end]'))button.onclick=()=>dialog.close()
  for(const link of links){
    link.hidden=deviceIsPhone&&!!link.closest('.hero')
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return
      e.preventDefault()
      open(hashes.get(link.hash),link)
    }
  }
  for(const link of document.querySelectorAll('a[data-file="mac"][download],a[data-file="dmg"][download]')){
    link.addEventListener('click',e=>{
      // Keep the browser's own download flow, including Safari's file prompt.
      if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button!==0)return
      if(!blocked()){
        format=link.dataset.file==='mac'?'zip':'dmg'
        status(initial)
      }
      open('verify',link.closest('#options')?document.querySelector('#choose'):link)
    })
  }
  // Clean up before another same-page navigation, even when the close event is queued.
  new MutationObserver(()=>{
    if(dialog.open)return
    stopFilm()
    revision++
    picker.value=''
    if(state==='busy')status('error')
    if(!blocked()){format=preferred;status(initial)}
    drop.classList.remove('dragging')
    if(hashes.has(location.hash)){
      try{history.replaceState(history.state,'',location.href.split('#')[0])}catch{}
    }
    const back=origin||links.find(link=>!link.hidden)
    if(back)back.focus({preventScroll:!!origin})
    origin=null
  }).observe(dialog,{attributes:true,attributeFilter:['open']})
  async function check(file){
    if(!file||!canCheck)return
    const id=++revision
    const type=/\.(zip|dmg)$/i.exec(file.name)?.[1].toLowerCase()
    const release=packages[type]
    if(!release||file.size!==release.bytes){status('mismatch');return}
    status('busy')
    try{
      const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
      if(id!==revision)return
      const value=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
      if(value!==release.sha256){status('mismatch');return}
      if(type!==format&&alternate){
        shot.replaceWith(alternate)
        const previous=shot
        shot=alternate
        alternate=previous
      }
      format=type
      status('match')
    }catch{if(id===revision)status('error')}
  }
  drop.hidden=!canCheck
  drop.onclick=()=>picker.click()
  picker.onchange=()=>{check(picker.files[0]);picker.value=''}
  dialog.ondragover=e=>{e.preventDefault();if(e.target.closest('#zip-pick'))drop.classList.add('dragging')}
  dialog.ondragleave=()=>drop.classList.remove('dragging')
  dialog.ondrop=e=>{
    e.preventDefault()
    drop.classList.remove('dragging')
    if(dialog.dataset.view==='verify'&&!filming)check(e.dataTransfer.files[0])
  }
  find('#mg-language').onclick=()=>chooseLanguage(t('en','es'))
  localize(()=>{
    if(!packages.dmg){
      picker.accept='.zip,application/zip'
      drop.querySelector('span').textContent=t('Elige o suelta aquí el ZIP','Choose or drop a ZIP here')
    }
    status(state)
    chapterButtons.forEach((button,i)=>{
      const time=document.createElement('time')
      time.textContent=Math.floor(offsets[i]/60)+':'+String(offsets[i]%60).padStart(2,'0')
      button.replaceChildren(time,t(...steps[i].title))
    })
    if(dialog.open){
      updateCopy()
      if(filming)loadFilm(!video.paused)
    }
    find('#mg-apple').href=t('https://support.apple.com/es-co/102445','https://support.apple.com/en-us/102445')
  })
  window.addEventListener('hashchange',deepLink)
  deepLink()
}
