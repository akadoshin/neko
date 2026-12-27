;(()=>{
  'use strict'
  // Sin lecturas de historial. El perfil aporta su formato y sus controles explícitos.
  function ideas(state,context={}){
    const {offline,saveData,reduced,priority='auto',recent}=context
    const video=state.prefetch===true,series=state.preferredFormat==='series'
    const next=state.autoNext===true,progress=state.remember===true
    const canPrepare=!offline&&!saveData
    const metrics=state.learning&&progress&&canPrepare?recent?.():null
    const interrupted=metrics?.count>=3&&metrics.interrupted>=metrics.count/2
    const slow=metrics?.starts>=3&&metrics.slow>=metrics.starts/2
    const cards=[]
    const add=(id,glyph,title,detail,action,key,value,applied)=>{
      cards.push({id,glyph,title,detail,action,key,value,applied})
    }
    if(interrupted&&priority!=='smooth'){
      add('smooth','signal','Menos cortes',
        'Hubo esperas en '+metrics.interrupted+' de '+metrics.count+' reproducciones recientes. Fluidez da prioridad a la estabilidad en todo el catálogo.',
        'Priorizar fluidez','priority','smooth','Fluidez activa. Puedes volver a cambiar la prioridad en el reproductor.')
    }
    if(!video&&canPrepare&&!interrupted&&(next||progress)&&(slow||series)){
      const goal=next?'el siguiente episodio': 'los vídeos al reanudar'
      const evidence=slow?metrics.slow+' de '+metrics.starts+' arranques tardaron 8 s o más. ':''
      add('warm','bolt','Menos espera',evidence+'La precarga puede acelerar '+goal+'. Puede consumir más datos en todo el catálogo.',
        'Activar precarga','prefetch',true,'Precarga activa para todo el catálogo. Puede consumir más datos.')
    }
    if(series&&!next&&canPrepare&&!interrupted){
      add('series','autoNext','Para tus series',
        'Prefieres series. Al terminar un episodio de Anime, Neko puede abrir el siguiente automáticamente. Puede consumir más datos.',
        'Activar el siguiente','autoNext',true,'El siguiente episodio de Anime se abrirá al terminar el actual.')
    }
    if(video){
      const lead=saveData?'La red limita la precarga. ':offline?'Ahora estás sin conexión. ':next?'Conserva el avance automático. ':progress?'Conserva el progreso. ':''
      add('save','signal','Ahorra datos',lead+'Al desactivar la precarga, el vídeo se carga al reproducirlo en todo el catálogo.',
        'Desactivar precarga','prefetch',false,'Precarga desactivada. Tus ajustes de avance e historial se mantienen.')
    }
    if(next&&!(series&&canPrepare)){
      add('pause','pause','A tu ritmo','En Anime, el siguiente episodio se abre automáticamente. Puedes decidir cuándo continuar.',
        'Detener al final','autoNext',false,'El avance automático de Anime quedó desactivado.')
    }
    if(state.rotate&&state.motion&&!reduced){
      add('still','gallery','Portada en pausa','Elige cuándo cambiar de destacado en Inicio y conserva las demás animaciones.',
        'Pausar destacados','rotate',false,'Destacados en pausa. Usa las flechas de Inicio para cambiarlos.')
    }
    if(!cards.length){
      const detail=offline?'Sin conexión. La reserva de vídeo está en pausa.':
        saveData?'La reserva de vídeo está en pausa por las condiciones de la red.':
        reduced?'Neko respeta el movimiento reducido de macOS. Los destacados quedan en pausa.':
        (!next?'Tú eliges cuándo seguir. ':'El siguiente episodio se abrirá al terminar. ')+
        (progress?'Anime recuerda dónde te quedaste.':'El progreso de Anime está desactivado.')
      add('current','info','Tus ajustes',detail)
    }
    return cards
  }
  function mount({el,btn,icon,state,panel,head,overlays,routes,change}){
    const section=el('section','nt-advice')
    section.setAttribute('aria-label','Consejos de reproducción')
    const body=el('div','nt-copy')
    body.setAttribute('role','status')
    body.setAttribute('aria-atomic','true')
    const heading=el('h3'),detail=el('p')
    detail.id='nt-explanation'
    body.append(heading,detail)
    const actions=el('div','nt-actions')
    const apply=btn('nt-apply','Aplicar',accept)
    const next=btn('nt-more','Otra idea',()=>{step++;render()},'doubleRight',14)
    apply.setAttribute('aria-describedby',detail.id)
    actions.append(apply,next)
    section.append(body,actions)
    head.after(section)
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    let step=0,choice=null,undo=null
    function get(key){return key==='priority'?routes.priority:state[key]}
    function compute(){
      return ideas(state,{offline:navigator.onLine===false,saveData:navigator.connection?.saveData||globalThis.nekoLimitPrefetch,
        reduced:motion.matches,priority:routes.priority,recent:()=>routes.recentPlayback?.()})
    }
    function render(){
      const cards=compute()
      if(undo&&get(undo.key)!==undo.value)undo=null
      step=step%cards.length
      choice=undo||cards[step]
      const actionable=!!choice.action
      const label=undo?'Deshacer':choice.action||''
      section.dataset.tip=choice.id
      heading.replaceChildren(icon(undo?'check':choice.glyph,16),el('span','',undo?'Ajuste aplicado':choice.title))
      detail.textContent=undo?choice.applied:choice.detail
      apply.replaceChildren(icon(undo?'refresh':choice.glyph,14),el('span','',label))
      apply.setAttribute('aria-label',label)
      actions.hidden=!actionable
      next.hidden=!!undo||cards.length<2
    }
    function accept(){
      if(!panel.isConnected||!choice?.key)return
      const {key,value}=choice
      const before=get(key)
      if(undo){
        const original=undo.previous
        undo=null
        if(before===value)change(key,original)
      }else{
        // Revalidar el consejo antes de activar descargas si cambió la conexión.
        if(before===value||!compute().some(row=>row.id===choice.id)){render();return}
        undo={...choice,previous:before}
        change(key,value)
      }
      step=0
      render()
      if(!actions.hidden)apply.focus({preventScroll:true})
    }
    const refresh=()=>{step=0;render()}
    const events=new AbortController()
    for(const [target,event] of [[motion,'change'],[navigator.connection,'change'],[window,'online'],[window,'offline'],[window,'neko-network-policy']]){
      target?.addEventListener?.(event,refresh,{signal:events.signal})
    }
    const watch=new MutationObserver(()=>{
      if(panel.isConnected)return
      watch.disconnect()
      events.abort()
    })
    watch.observe(overlays,{childList:true})
    render()
    return refresh
  }
  globalThis.NekoTuning=Object.freeze({ideas,mount})
})()
