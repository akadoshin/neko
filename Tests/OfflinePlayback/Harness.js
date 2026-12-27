(() => {
  const q=selector=>document.querySelector(selector)
  const player=q('#host'),host=player,icon=nekoIcon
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
    test(false,name+' (estado '+q('.np-player')?.dataset.mode+', vídeo '+q('video')?.readyState+')')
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
    test(closeMovie(true)===false,'No se reserva la sesión local al salir')
    test(!q('video')&&!q('.np-player')&&v.paused&&!v.hasAttribute('src'),'Se retira el vídeo y se libera el medio')
  }
  globalThis.runTest=async(operation,url)=>{
    try{
      if(operation==='journal'){
        await sceneTest(url)
      }else if(operation==='film'){
        const v=mount(url,6)
        await until(()=>mode()==='media'&&v.currentTime>6.15&&!v.paused,'Continuar una película en su posición real')
        await until(()=>v.getVideoPlaybackQuality().totalVideoFrames>0,'El reproductor decodifica H.264')
        test(v.currentSrc===url&&v.videoWidth===640&&v.videoHeight===360&&Math.abs(v.duration-40)<.1,'Dimensiones y duración del fichero real')
        test(q('.np-player').dataset.source==='local'&&!q('iframe')&&!q('.np-next')&&!q('.np-prev'),'Modo local sin iframe ni episodios para películas')
        test(q('.np-quality').textContent.includes('Sin conexión')&&q('.np-details').textContent==='Descargas','Botones de almacenamiento y calidad locales')
        test(last('pulse')?.privateVideo===true&&last('pulse').title==='Vídeo privado','El control del sistema recibe solo un título neutro')
        click('play')
        await until(()=>v.paused&&last('localProgress')?.seconds>=6,'La pausa guarda el progreso')
        const position=v.currentTime
        await delay(250)
        test(Math.abs(v.currentTime-position)<.05&&last('localProgress').id==='first'&&last('localProgress').lease==='transient','Posición estable asociada a la copia y a la sesión')
        click('forward')
        await until(()=>!v.seeking&&v.paused&&Math.abs(v.currentTime-position-10)<.15,'Avanzar diez segundos en pausa')
        click('rewind')
        await until(()=>!v.seeking&&Math.abs(v.currentTime-position)<.15,'Retroceder diez segundos')
        goto(29)
        await until(()=>!v.seeking&&Math.abs(last('localProgress').seconds-29)<.15,'La barra guarda un salto al segundo 29')
        test(q('.np-progress').getAttribute('aria-valuetext')==='0:29 de 0:40','Posición y duración accesibles')
        click('settings')
        test(q('.np-panel').textContent.includes('Archivo local')&&!q('.np-panel').textContent.includes('Prioridad'),'El panel no permite elegir servidores')
        click('download')
        test(received('downloads').length===1&&!received('download').length,'El botón vuelve a Descargas sin volver a guardar')
        transport('toggle')
        await until(()=>!v.paused&&v.currentTime>29.2,'Reanudar con el control de transporte')
        transport('pause')
        await until(()=>v.paused,'Pausar desde el control de transporte')
        click('play')
        goto(39.4)
        await until(()=>mode()==='ended'&&last('localProgress').seconds===v.duration,'Completar la película y notificar su duración')
        test(received('finished').length===1&&q('.np-finale').textContent.includes('Fin de la película'),'Mostrar el final de película una sola vez')
        click('secondary')
        await until(()=>mode()==='media'&&!v.paused&&v.currentTime<3,'Volver a ver desde el principio')
        close(v)
        const count=events.length
        transport('toggle')
        await delay(320)
        test(events.length===count,'No quedan controles activos ni envíos después de cerrar')
      }else if(operation==='series'){
        const v=mount(url,37,'series')
        await until(()=>mode()==='media'&&v.currentTime>37,'Abrir episodio sin precargar servidores')
        test(!q('.np-next').hidden,'Siguiente episodio disponible')
        goto(39.4)
        await until(()=>last('localPlay')?.id==='second','La reproducción automática solicita la siguiente copia local')
        test(received('localPlay').length===1&&!last('localPlay').restart,'Se solicita una sola vez y se conserva el progreso')
        close(v)
      }else{
        const v=mount(url)
        await until(()=>mode()==='error','Mostrar un error local con un permiso '+operation)
        test(q('.np-message').textContent.includes('No se pudo abrir la copia')&&!v.hasAttribute('src'),'Descartar el medio inválido sin cambiar a la red')
        click('primary')
        test(last('exit')===undefined&&received('exit').length>0,'Volver desde el estado de error')
        close(v)
      }
      await delay(80)
      test(!JSON.stringify(events).includes('neko-media:')&&!failures.length&&!q('iframe'),'Sin URL en los mensajes, accesos externos ni marcos')
      return {passed:passed.splice(0)}
    }catch(error){
      return {passed:passed.splice(0),error:String(error)+' '+error.stack}
    }
  }
})()
