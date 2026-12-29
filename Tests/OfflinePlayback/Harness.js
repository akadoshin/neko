(() => {
  const q=selector=>document.querySelector(selector)
  const uiText=globalThis.NekoLocale.text
  const player=q('#host'),host=player,icon=nekoIcon
  const usage=globalThis.NekoUsage,together=globalThis.nekoTogether
  const origin=item=>item.source
  const post=(action,value)=>events.push({action,value})
  const leavePlayer=()=>post('exit')
  const finishTimer=()=>post('finished')
  const remember=()=>true
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const failures=[],events=[]
  let closeMovie
  window.addEventListener('error',e=>failures.push(e.message))
  window.addEventListener('unhandledrejection',e=>failures.push(String(e.reason)))
  document.addEventListener('securitypolicyviolation',e=>failures.push('CSP '+e.violatedDirective))
  new MutationObserver(records=>{
    for(const record of records){
      for(const child of record.addedNodes){
        if(child.nodeName==='IFRAME'||child.querySelector?.('iframe'))failures.push('iframe')
      }
    }
  }).observe(document.body,{childList:true,subtree:true})
  const test=(value,name)=>{
    if(!value||failures.length)throw Error(name+' '+failures.join(' · '))
    passed.push(name)
  }
  async function until(fn,name){
    for(let n=0;n<90;n++){
      if(fn()){test(true,name);return}
      if(failures.length)break
      await delay(70)
    }
    test(false,name+'  (state '+q('.np-player')?.dataset.mode+', video'+q('video')?.readyState+')')
  }
  const passed=[]
  const mode=()=>q('.np-player')?.dataset.mode
  const received=action=>events.filter(entry=>entry.action===action)
  const last=action=>received(action).at(-1)?.value
  const click=cls=>q('.np-'+cls).click()
  const goto=at=>{
    const input=q('.np-progress')
    input.value=at
    input.dispatchEvent(new Event('input'))
  }
  const transport=detail=>window.dispatchEvent(new CustomEvent('neko-transport',{detail}))
  __JOURNAL__
  const mount=(url,seconds=0,kind='film',catalog=false,jumpTime=undefined)=>{
    const offline={url,id:'first',lease:'transient'},solo=kind==='film',fromStart=false
    const record={source:'local',title:'Archivo privado',slug:'local-test',number:'1',id:'first',seconds,presentation:kind,next:solo?'':'2'}
    if(catalog)Object.assign(record,{source:'jk',title:'Serie local de prueba'})
    const copies=[record,{...record,id:'second',number:'2'}]
    const playing={...record}
    const reserved=null,plan=null,recovery=null,choice={jumpTime},duoTransition='',handedOff=false,duoHolding=false,stopAfterEpisode=false
    const deskTitle=row=>({title:row.title,label:'Episodio '+row.number})
    const report=()=>{},sameShow=(a,b)=>a.slug===b.slug,resumeAt=entry=>entry.seconds
    const autoNext=()=>true
    let duoIdentity=''
    __COPY_OF__
    __BRIDGE__
    return q('video')
  }
  const close=v=>{
    test(closeMovie(true)===false,'Leaving releases local session')
    test(!q('video')&&!q('.np-player')&&v.paused&&!v.hasAttribute('src'),'Video removed and media released')
  }
  globalThis.runTest=async(operation,url)=>{
    try{
      if(operation==='journal'){
        await sceneTest(url)
      }else if(operation==='film'){
        const v=mount(url,6)
        await until(()=>mode()==='media'&&v.currentTime>6.15&&!v.paused,'Continue movie at actual position')
        await until(()=>v.getVideoPlaybackQuality().totalVideoFrames>0,'Player decodes H.264')
        test(v.currentSrc===url&&v.videoWidth===640&&v.videoHeight===360&&Math.abs(v.duration-40)<.1,'Real file dimensions and runtime')
        test(q('.np-player').dataset.source==='local'&&!q('iframe')&&!q('.np-next')&&!q('.np-prev'),'Offline movies omit frames and episodes')
        test(q('.np-quality').textContent.includes('Sin conexión')&&q('.np-details').textContent==='Descargas','Local storage and quality buttons')
        test(last('pulse')?.privateVideo===true&&last('pulse').title==='Vídeo privado','System controls receive only a neutral title')
        click('play')
        await until(()=>v.paused&&last('localProgress')?.seconds>=6,'Pause saves progress')
        const position=v.currentTime
        await delay(250)
        test(Math.abs(v.currentTime-position)<.05&&last('localProgress').id==='first'&&last('localProgress').lease==='transient','Stable position tied to copy and session')
        click('forward')
        await until(()=>!v.seeking&&v.paused&&Math.abs(v.currentTime-position-10)<.15,'Seek forward ten seconds while paused')
        click('rewind')
        await until(()=>!v.seeking&&Math.abs(v.currentTime-position)<.15,'Rewind ten seconds')
        goto(29)
        await until(()=>!v.seeking&&Math.abs(last('localProgress').seconds-29)<.15,'Timeline saves seek to second 29')
        test(q('.np-progress').getAttribute('aria-valuetext')==='0:29 de 0:40','Accessible position and duration')
        click('settings')
        test(q('.np-panel').textContent.includes('Archivo local')&&!q('.np-panel').textContent.includes('Prioridad'),'Panel excludes server selection')
        click('download')
        test(received('downloads').length===1&&!received('download').length,'Button returns to Downloads without saving again')
        transport('toggle')
        await until(()=>!v.paused&&v.currentTime>29.2,'Resume via transport controls')
        transport('pause')
        await until(()=>v.paused,'Pause via transport controls')
        click('play')
        goto(39.4)
        await until(()=>mode()==='ended'&&last('localProgress').seconds===v.duration,'Movie completion reports runtime')
        test(received('finished').length===1&&q('.np-finale').textContent.includes('Fin de la película'),'Show movie ending once')
        click('secondary')
        await until(()=>mode()==='media'&&!v.paused&&v.currentTime<3,'Replay from start')
        close(v)
        const count=events.length
        transport('toggle')
        await delay(320)
        test(events.length===count,'No active controls or messages after closing')
      }else if(operation==='series'){
        const v=mount(url,37,'series')
        await until(()=>mode()==='media'&&v.currentTime>37,'Open episode without preloading servers')
        test(!q('.np-next').hidden,'Next episode available')
        goto(39.4)
        await until(()=>last('localPlay')?.id==='second','Autoplay requests next local copy')
        test(received('localPlay').length===1&&!last('localPlay').restart,'One request with progress preserved')
        close(v)
      }else{
        const v=mount(url)
        await until(()=>mode()==='error','Show local error with permission '+operation)
        test(q('.np-message').textContent.includes('No se pudo abrir la copia')&&!v.hasAttribute('src'),'Discard invalid media without network fallback')
        click('primary')
        test(last('exit')===undefined&&received('exit').length>0,'Return from error state')
        close(v)
      }
      await delay(80)
      test(!JSON.stringify(events).includes('neko-media:')&&!failures.length&&!q('iframe'),'Messages exclude URLs, external requests and frames')
      return {passed:passed.splice(0)}
    }catch(error){
      return {passed:passed.splice(0),error:String(error)+' '+error.stack}
    }
  }
})()
