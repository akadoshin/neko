;(() => {
  'use strict'
  const bridge=globalThis.webkit?.messageHandlers?.nekoUsage
  if(!bridge)return
  const copy=(es,en)=>globalThis.NekoLocale?.english?en:es
  const choices=new Set(['ask','off','on','deleting'])
  const actions=new Set(['saves','searches','downloads','mika'])
  const post=async value=>bridge.postMessage({
    session:globalThis.nekoSession,profileID:globalThis.profileBook?.active,value
  })

  // Only numeric deltas cross the native boundary. Profile and session fields
  // authenticate this WebView locally and are never part of those counters.
  let choice='ask',foreground=false,ready=false,pending=false,revision=0
  let batch={},sample=0,idleAt=0,movie=null,clock,poll,notify
  const active=()=>choice==='on'&&!document.hidden&&foreground
  const add=(name,n=1)=>{if(n>0)batch[name]=(batch[name]||0)+n}
  const hit=name=>{if(active()&&actions.has(name))add(name)}
  function flush(){
    if(choice!=='on')return
    const delta={}
    for(const [key,value] of Object.entries(batch)){
      const whole=Math.floor(value)
      if(whole){delta[key]=whole;batch[key]-=whole}
    }
    // Native storage owns delivery/retries. Never replay a lost acknowledgment.
    if(Object.keys(delta).length)post(delta).catch(()=>{})
  }
  function update(now){
    if(now-sample>25000){
      sample=now;idleAt=now
      resetFrame()
      if(movie)movie.measure=false
    }
    add('activeSeconds',(Math.min(idleAt,now)-sample)/1000)
    sample=now
    if(movie?.stalled!=null&&(movie.counted||now-movie.stalled>=1000)){
      if(!movie.counted)add('stalls')
      movie.counted=true
      add('stallSeconds',(now-movie.stalled)/1000)
      movie.stalled=now
    }
  }
  function checkpoint(){
    if(active())update(performance.now())
    flush()
  }
  function interaction(event){
    if(!active()||!event.isTrusted)return
    const now=performance.now()
    update(now)
    idleAt=now+60000
  }
  function visibility(){
    if(choice!=='on')return
    const now=performance.now()
    if(!active()){
      update(now)
      idleAt=0
      resetFrame()
      if(movie)movie.measure=false
      flush()
    }else{
      sample=now
      idleAt=now+60000
    }
  }
  function windowState(e){
    foreground=e.detail===true
    visibility()
  }
  function listen(on){
    clearInterval(clock)
    movie=null;batch={}
    const bind=on?'addEventListener':'removeEventListener'
    for(const type of ['pointerdown','keydown','wheel','touchstart'])
      window[bind](type,interaction,{passive:true,capture:true})
    window[bind]('neko-usage-foreground',windowState)
    document[bind]('visibilitychange',visibility)
    window[bind]('pagehide',checkpoint)
    if(on){
      foreground=globalThis.nekoUsageForeground===true
      sample=performance.now()
      idleAt=active()?sample+60000:0
      clock=setInterval(checkpoint,20000)
    }
  }

  // One viewing attempt survives automatic source recovery. No item, player
  // node, title, server, URL or identifier is needed to follow playback.
  function resetFrame(){
    if(!movie)return
    movie.previous=null
    movie.stalled=null
    movie.counted=false
  }
  function close(recovering=false){
    if(!movie)return
    if(active())update(performance.now())
    if(recovering){resetFrame();return}
    if(movie.started&&!movie.ended&&!movie.failed&&movie.watched<60)add('earlyExits')
    movie=null
    flush()
  }
  function start(recovering=false,held=false){
    if(choice!=='on')return
    close(recovering)
    if(!movie)movie={at:performance.now(),watched:0,measure:active()&&!held}
  }
  function pulse({mode,seconds,waiting,seeking,paused,speed,readyState},paired=false){
    if(!movie||!active())return
    const now=performance.now()
    update(now)
    if(mode==='ended'&&movie.started&&!movie.ended){add('completions');movie.ended=true}
    if(mode==='error'&&!movie.failed){add('errors');movie.failed=true}
    if(mode!=='media'||paused||seeking||!Number.isFinite(seconds)){
      resetFrame()
      return
    }
    if(waiting){
      if(movie.started)movie.stalled??=now
      movie.previous=null
      return
    }
    if(movie.ended||movie.failed)start()
    const previous=movie.previous
    resetFrame()
    if(readyState<2)return
    movie.previous={seconds,at:now}
    if(!previous)return
    const wall=(now-previous.at)/1000
    const movement=seconds-previous.seconds
    const rate=Math.max(.25,Math.min(3,speed||1))
    if(wall<=0||wall>5||movement<=0||movement>wall*rate+1)return
    const elapsed=Math.min(wall,movement/rate)
    if(!movie.started){
      movie.started=true
      add('plays')
      const startup=Math.round(previous.at-movie.at)
      if(movie.measure&&!paired&&startup>=0&&startup<120000){
        add('startupSamples')
        add('startupMs',startup)
      }
    }
    if(paired&&!movie.paired){add('together');movie.paired=true}
    movie.watched+=elapsed
    add('playSeconds',elapsed)
    // The first moving frame can follow a long pause or an idle timeout.
    add('activeSeconds',Math.min(elapsed,(now-idleAt)/1000))
    idleAt=now+60000
  }

  function change(value){
    if(!choices.has(value)||choice===value)return
    choice=value
    clearInterval(poll)
    listen(choice==='on')
    if(choice==='deleting')poll=setInterval(refresh,30000)
    render()
  }
  async function refresh(){
    if(pending||!ready)return
    const id=revision
    try{
      const next=await post('state')
      if(id===revision)change(next)
    }catch{}
  }
  async function choose(value,source){
    if(pending||!ready)return
    const nextFocus=source.nextElementSibling?.querySelector('button:not(:disabled)')
    const keyboard=source.contains(document.activeElement)
    pending=true
    const id=++revision
    for(const node of document.querySelectorAll('.nu-usage button'))node.disabled=true
    try{
      const next=await post(value)
      if(!choices.has(next))throw Error()
      if(id===revision)change(next)
      if(source.classList.contains('nu-invite'))notify(choice==='on'?
        copy('Estadísticas activadas. Puedes cambiarlas en Privacidad.','Analytics on. Change this anytime in Privacy.'):
        copy('No se compartirán estadísticas.','Usage statistics will stay off.'))
    }catch{
      notify(copy('No se guardó el cambio. Inténtalo de nuevo.','Could not save this change. Please try again.'))
    }finally{
      pending=false
      render()
      if(keyboard)(source.isConnected?source.querySelector('button'):nextFocus)?.focus({preventScroll:true})
    }
  }
  function render(){
    for(const node of document.querySelectorAll('.nu-usage')){
      if(node.classList.contains('nu-invite')&&choice!=='ask')node.remove()
      else node.update()
    }
  }
  function control({el,btn,icon},home=false){
    const node=el('section','nu-usage'+(home?' nu-invite':''))
    const header=el('div','nu-heading')
    const name=el(home?'h2':'h3','',home?
      copy('¿Compartir estadísticas con Neko?','Share analytics with Neko?'):
      copy('Estadísticas de la app','App analytics'))
    name.id=home?'nu-request':'nu-settings'
    node.setAttribute('aria-labelledby',name.id)
    header.append(icon(home?'mascot':'shield',home?25:20),name)
    const body=el('div','nu-body')
    const summary=el('p')
    const detail=el('details')
    const more=el('summary','',copy('Qué se comparte','What’s shared'))
    more.append(icon('down',14))
    detail.append(more,
      el('p','',copy(
        'Neko recibe recuentos diarios de sesiones, tiempos de uso y reproducción, fallos y acciones como buscar, guardar, descargar o usar Mika. También recibe la plataforma, la versión, si la instalación es nueva y un ID aleatorio de esta instalación.',
        'Neko receives daily counts of sessions, active and playback time, errors and actions like searching, saving, downloading or using Mika. It also receives the platform, app version, whether the installation is new and a random ID for this installation.')),
      el('p','',copy(
        'Se conservan hasta 90 días. Puedes desactivar el envío y borrar estos datos en Preferencias → Privacidad. Esta opción no cambia el análisis en línea de Mika.',
        'These statistics are kept for up to 90 days. Turn them off and delete the data in Preferences → Privacy. This choice does not affect Mika’s online analysis.')))
    const buttons=el('div','nu-buttons')
    const status=el('span','nu-status')
    status.setAttribute('role','status')
    header.append(status)
    body.append(header,summary,detail)
    node.append(body,buttons)
    node.update=()=>{
      const deleting=choice==='deleting'
      status.textContent=deleting?copy('Borrado pendiente','Deletion pending'):
        choice==='on'?copy('Activas','On'):choice==='off'?copy('Desactivadas','Off'):''
      node.dataset.choice=choice
      summary.textContent=deleting?copy(
        'El envío está desactivado. Neko volverá a intentar el borrado cuando haya conexión.',
        'Sharing is off. Neko will retry deletion when you’re online.'):copy(
        'Datos de uso y rendimiento de todos los perfiles de este dispositivo. Sin títulos, textos de búsqueda ni mensajes.',
        'Usage and performance data for all profiles on this device. No titles, search text or messages.')
      const action=(value,text,glyph)=>{
        const button=btn('',text,()=>choose(value,node),glyph,17)
        button.dataset.usage=value
        button.disabled=pending
        return button
      }
      buttons.replaceChildren()
      if(deleting)buttons.append(action('retry',copy('Reintentar borrado','Retry deletion'),'refresh'))
      else if(choice==='on')buttons.append(action('off',copy('Desactivar y borrar estadísticas','Turn off and delete analytics'),'clear'))
      else{
        if(choice==='ask')buttons.append(action('off',copy('No, gracias','No thanks'),'close'))
        buttons.append(action('on',choice==='ask'?copy('Compartir','Share'):copy('Activar estadísticas','Turn on analytics'),'check'))
      }
    }
    node.update()
    return node
  }
  function init(notice){
    if(ready)return
    notify=notice
    ready=true
    window.addEventListener('neko-usage-choice',event=>{revision++;change(event.detail)})
    change(globalThis.nekoAnalyticsChoice)
  }
  globalThis.NekoUsage=Object.freeze({
    init,hit,start,close,pulse,
    home(rows,ui){if(ready&&choice==='ask')rows.append(control(ui,true))},
    privacy(ui){refresh();return control(ui)}
  })
})()
