'use strict'
window.nekoMacGuide = ({config,deviceIsPhone,t,localize,chooseLanguage})=>{
  const dialog=document.querySelector('#mac-guide')
  const find=s=>dialog.querySelector(s)
  const screens=[...dialog.querySelectorAll('[data-screen]')]
  const tabs=[...dialog.querySelectorAll('.mg-route button')]
  const nav=[...dialog.querySelectorAll('[data-go]')]
  const links=[...document.querySelectorAll('.mac-guide-link')]
  const hashes=new Map([['#instalar-mac','verify'],['#aviso-mac','alert']])
  const picker=find('#zip-file'), drop=find('#zip-pick'), feedback=find('#zip-status')
  const {sha256,bytes}=config.macZip||{}
  const canCheck=!!window.crypto?.subtle && /^[0-9a-f]{64}$/.test(sha256) && Number.isSafeInteger(bytes)&&bytes>0
  const states={
    idle:()=>config.files.mac,
    busy:()=>t('Calculando SHA-256…','Calculating SHA-256…'),
    match:()=>t('El ZIP coincide con el publicado.','The ZIP matches the published file.'),
    mismatch:()=>t('No coincide con esta versión. No lo abras. Comprueba la versión o descarga el ZIP oficial.','This is not the same release file. Don’t open it. Check the version or download the official ZIP.'),
    error:()=>t('No pude leerlo. Vuelve a elegir el ZIP original.','Unable to read the file. Choose the original ZIP again.'),
    manual:()=>t('Usa el enlace al SHA-256 publicado para comparar el ZIP manualmente.','Use the published SHA-256 link to compare the ZIP manually.')
  }
  let revision=0, state=canCheck?'idle':'manual', origin
  const blocked=()=>['busy','mismatch','error'].includes(state)
  function status(next){
    state=next
    feedback.dataset.state=state
    feedback.textContent=states[state]()
    syncButtons()
  }
  function syncButtons(){
    const stop=blocked()||dialog.dataset.view==='danger'
    for(const button of nav)button.disabled=stop&&button.dataset.go!=='verify'
  }
  function show(step){
    const id=blocked()?'verify':step
    const selected=screens.find(el=>el.dataset.screen===id)
    if(!selected)return
    dialog.dataset.view=id
    syncButtons()
    for(const page of screens)page.hidden=page!==selected
    const active=id==='danger'||id==='done'?'alert':id
    for(const tab of tabs){
      if(tab.dataset.go===active)tab.setAttribute('aria-current','step')
      else tab.removeAttribute('aria-current')
    }
    find('details').open=false
    if(!dialog.open){
      if(document.querySelector('dialog[open]'))return
      dialog.showModal()
    }
    dialog.scrollTop=0
    selected.querySelector('h2').focus({preventScroll:true})
  }
  function open(step,link){
    if(!dialog.open)origin=link
    show(step)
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
  for(const link of document.querySelectorAll('a[data-file="mac"][download]')){
    if(dialog.contains(link))continue
    link.addEventListener('click',e=>{
      // Keep the browser's own download flow, including Safari's file prompt.
      if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button!==0)return
      open('verify',link.closest('#options')?document.querySelector('#choose'):link)
    })
  }
  dialog.addEventListener('close',()=>{
    revision++
    picker.value=''
    if(state==='busy'||state==='match')status('idle')
    drop.classList.remove('dragging')
    if(hashes.has(location.hash)){
      try{history.replaceState(history.state,'',location.href.split('#')[0])}catch{}
    }
    const back=origin||links.find(link=>!link.hidden)
    if(back)back.focus({preventScroll:!!origin})
    origin=null
  })
  async function check(file){
    if(!file||!canCheck)return
    const id=++revision
    if(file.size!==bytes){status('mismatch');return}
    status('busy')
    try{
      const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
      if(id!==revision)return
      const value=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
      status(value===sha256?'match':'mismatch')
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
    if(dialog.dataset.view==='verify')check(e.dataTransfer.files[0])
  }
  find('#mg-language').onclick=()=>chooseLanguage(t('en','es'))
  localize(()=>{
    status(state)
    find('#mg-apple').href=t('https://support.apple.com/es-co/102445','https://support.apple.com/en-us/102445')
  })
  window.addEventListener('hashchange',deepLink)
  deepLink()
}
