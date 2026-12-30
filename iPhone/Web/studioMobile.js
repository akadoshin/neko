;(() => {
  'use strict'
  const localized=globalThis.NekoLocale?.text??(value=>value)
  const uiText=globalThis.nekoTablet ? value=>localized(value).replaceAll('iPhone','iPad') : localized
  const host=document.getElementById('overlays')
  const panels='.ns-shade,.nw-shade,.settings[role=dialog]'
  const field='.nw-entry input,.ns-name,.ns-input'
  const textLabels=[
    '.nw-note small','.nw-status','.ns-muted','.ns-eyebrow','.ns-wait span',
    '.ns-flag small','.ns-api-session small','.ns-chat-head small','.ns-reference small',
    '.ns-route-info>span','.nr-engine small','#nt-explanation'
  ].join(',')
  const mobileMessages=new Map([
    [uiText('Los perfiles comparten esta sesión de macOS. Cualquiera que use Neko puede cambiar de perfil.'),
      uiText('Los perfiles se guardan en este iPhone. Cualquiera que use Neko puede cambiar de perfil.')],
    [uiText('Destacados en pausa. Usa las flechas de Inicio para cambiarlos.'),
      uiText('Destacados en pausa. Desliza la portada de Inicio para cambiarlos.')]
  ])
  function mobileLabel(value){
    return mobileMessages.get(value)??value.replace(/\bMac\b/g,globalThis.nekoTablet?'iPad':'iPhone')
      .replace(/\bmacOS\b/g,globalThis.nekoTablet?'iPadOS':'iOS')
  }
  function label(element){
    // Change only interface labels. Preserve titles, questions, and answers.
    for(const child of element.childNodes){
      if(child.nodeType!==Node.TEXT_NODE)continue
      const value=mobileLabel(child.data)
      if(child.data!==value)child.data=value
    }
  }
  function header(){
    const mika=document.getElementById('askMika')
    if(mika){
      mika.title=uiText('Preguntar a Mika')
      mika.setAttribute('aria-label',mika.title)
    }
    const profile=document.getElementById('profile')
    if(profile)profile.title=profile.classList.contains('partial')?uiText('Catálogo parcial'):uiText('Perfil y preferencias')
  }

  function adapt(node){
    const root=node.nodeType===Node.TEXT_NODE?node.parentElement:node
    if(!root?.isConnected||!root.matches)return
    const each=(selector,visit)=>{
      if(root.matches(selector))visit(root)
      root.querySelectorAll(selector).forEach(visit)
    }
    each(textLabels,label)
    each('.ns-speaker[title]',n=>{n.title=mobileLabel(n.title)})
    each('.nw-selected span',n=>{
      n.parentElement.dataset.count=n.textContent.match(/\d+$/)?.[0]||'0'
    })
    each('.ns-input,.nw-entry input,.ns-name',n=>{
      n.enterKeyHint=n.matches('.nw-search-input')?'search':n.matches('.ns-name')?'done':'send'
      if(n.matches('.nw-prompt'))n.placeholder=uiText('Magia y aventuras…')
      if(n.matches('.nw-search-input'))n.placeholder=uiText('Serie o película')
    })
    // Desktop focuses the input on opening chat and after each send.
    // On a phone, keeping focus there would obscure the first suggestions.
    const active=document.activeElement
    if((active?.matches('.ns-name,.ns-input')&&root.contains(active))||
       (active?.matches('.ns-input')&&root.matches('.ns-wait'))){
      document.activeElement.blur()
    }
  }
  const updates=action=>globalThis.webkit?.messageHandlers?.nekoUpdates?.postMessage({
    action,session:globalThis.nekoSession,profileID:globalThis.profileBook?.active
  })
  const search=document.getElementById('searchbox')
  function updateVisibility(){
    updates(host.childElementCount||search?.classList.contains('expanded')?'busy':'browsing')
  }
  if(search)new MutationObserver(updateVisibility).observe(search,{attributes:true,attributeFilter:['class']})
  function settings(panel){
    const general=panel.querySelector('#nf-section-0')
    if(general&&globalThis.webkit?.messageHandlers?.nekoUpdates){
      const button=document.createElement('button'),label=document.createElement('span')
      button.type='button'
      button.className='nj-link'
      label.textContent=globalThis.NekoLocale?.english?'Neko updates':'Actualizaciones de Neko'
      button.append(globalThis.nekoIcon('refresh',21),label,globalThis.nekoIcon('right',17))
      button.addEventListener('click',event=>{if(event.isTrusted)updates('preferences')})
      general.append(button)
    }
    panel.setAttribute('aria-modal','true')
    const tabs=panel.querySelector('.nf-categories')
    tabs.setAttribute('aria-orientation','horizontal')
    panel.addEventListener('keydown',event=>{
      if(event.key!=='Tab')return
      const items=[...panel.querySelectorAll('button:not(:disabled):not([tabindex="-1"]),select')].filter(n=>n.offsetWidth)
      if((event.shiftKey&&event.target===items[0])||(!event.shiftKey&&event.target===items.at(-1))){
        event.preventDefault()
        items[event.shiftKey?items.length-1:0]?.focus()
      }
    })
    tabs.addEventListener('keydown',event=>{
      const direction=({ArrowRight:1,ArrowLeft:-1})[event.key]
      if(!direction||event.metaKey||event.altKey||event.ctrlKey)return
      const items=[...tabs.children],index=items.indexOf(event.target)
      if(index<0)return
      event.preventDefault()
      event.stopPropagation()
      const next=items[(index+direction+items.length)%items.length]
      next.click()
      next.focus({preventScroll:true})
    },true)
  }

  let panel=null,observer,frame=0
  const viewport=globalThis.visualViewport
  function fit(){
    frame=0
    if(!panel?.isConnected||!viewport)return
    const height=Math.round(viewport.height),y=Math.round(viewport.offsetTop)
    const keyboard=globalThis.nekoKeyboardVisible(viewport)
    panel.toggleAttribute('data-keyboard',keyboard)
    if(keyboard){
      panel.style.setProperty('--studio-height',height+'px')
      document.body.style.setProperty('--studio-y',Math.max(0,y)+'px')
      const input=document.activeElement
      const scroll=input?.matches(field)&&input.closest('.nw-stage,.ns-pane')
      if(scroll&&!input.matches('.ns-input')){
        const rect=input.getBoundingClientRect(),bounds=scroll.getBoundingClientRect()
        if(rect.bottom>bounds.bottom-12)scroll.scrollTop+=rect.bottom-bounds.bottom+12
        else if(rect.top<bounds.top+12)scroll.scrollTop-=bounds.top-rect.top+12
      }
    }else{
      panel.style.removeProperty('--studio-height')
      document.body.style.removeProperty('--studio-y')
    }
  }
  function schedule(){
    if(panel&&!frame)frame=requestAnimationFrame(fit)
  }
  function dismissKeyboard(){
    if(document.activeElement?.matches(field))document.activeElement.blur()
  }
  function mount(){
    updateVisibility()
    const next=[...host.children].find(n=>n.matches(panels))
    if(panel===next)return
    observer?.disconnect()
    document.body.style.removeProperty('--studio-y')
    panel=next
    if(!panel)return
    header()
    if(panel.matches('.settings'))settings(panel)
    if(panel.matches('.nw-shade')){
      const done=document.createElement('button')
      done.type='button'
      done.className='nw-done'
      done.textContent=globalThis.NekoLocale?.english?'Done':uiText('Listo')
      done.setAttribute('aria-label',uiText('Ocultar teclado'))
      done.addEventListener('click',dismissKeyboard)
      panel.querySelector('.nw-head').append(done)
    }
    adapt(panel)
    observer=new MutationObserver(changes=>{
      for(const change of changes){
        for(const node of change.addedNodes)adapt(node)
      }
    })
    observer.observe(panel,{childList:true,subtree:true})
    schedule()
  }
  // Avoid iterating through the catalog or cover lists during scrolling.
  new MutationObserver(mount).observe(host,{childList:true})
  viewport?.addEventListener('resize',schedule)
  viewport?.addEventListener('scroll',schedule)
  window.addEventListener('resize',schedule)
  window.addEventListener('scroll',schedule)
  window.addEventListener('neko-insets',schedule)
  host.addEventListener('focusin',schedule)
  host.addEventListener('focusout',schedule)
  host.addEventListener('submit',event=>{
    if(event.target.matches('.nw-entry,.ns-form'))dismissKeyboard()
  },true)
  host.addEventListener('pointerdown',event=>{
    if(!panel?.contains(event.target)||event.target.closest('input,button,select,label,summary'))return
    dismissKeyboard()
  },true)
  header()
  mount()

  // Mika’s router and cards must describe the same features.
  const guide=globalThis.NekoGuide
  if(!guide)return
  const en=globalThis.NekoLocale?.english
  const paths={
    importFile:[[uiText('Descargas'),uiText('Importar de Archivos')],[uiText('Abre Descargas y toca Importar de Archivos para añadir un vídeo')]],
    exportFile:[[uiText('Descargas'),uiText('Compartir copia')],[uiText('Abre el menú de puntos junto al vídeo descargado y toca Compartir copia'),uiText('En el menú de iOS puedes elegir Guardar en Archivos')]],
    downloadFolder:[[uiText('Descargas')],[uiText('Los vídeos se guardan en Descargas dentro del perfil activo'),uiText('Para crear una copia fuera de Neko, comparte el vídeo y elige Guardar en Archivos')]],
    downloads:[[uiText('Descargas')],[en?'Tap Downloads near Mika or in My List':'Toca Descargas junto a Mika o en Mi lista',uiText('Desde allí puedes ver las copias disponibles sin conexión')]],
    download:[[uiText('Descargar')],[en?'Tap the arrow on an episode or part, or Download below Play for a standalone video. Confirm the file if available':'Toca la flecha del episodio o de la parte. En películas y especiales sin episodios, toca Descargar debajo de los controles. Confirma el archivo si está disponible',uiText('La copia aparecerá en Descargas en este perfil')]],
    mini:[[uiText('Imagen dentro de imagen')],[uiText('En los vídeos compatibles, toca el control de imagen dentro de imagen del reproductor'),uiText('Para volver, toca la ventana flotante y luego el control de pantalla completa')]],
    googleCast:[['AirPlay'],[uiText('Neko para iPhone admite AirPlay en vídeos compatibles'),uiText('Google Cast no está integrado en esta versión')]],
    cast:[['AirPlay'],[uiText('En vídeos compatibles, toca AirPlay y elige tu televisor en la misma red')]],
    createRoom:[[uiText('Crear sala')],[en?'Tap Watch Together in the player or open Watch Together and tap Create room':'Toca Ver juntos en el reproductor o abre Ver juntos y toca Crear sala',
      en?'Another profile on the same account can accept directly. For another account, share the invitation privately':'Otro perfil de la cuenta puede aceptar directamente. Si usan cuentas distintas, comparte la invitación en privado']],
    joinRoom:[[uiText('Unirme')],[en?'In Watch Together, tap Accept and watch if another profile on this account invited you':'En Ver juntos, toca Aceptar y ver juntos si te invita otro perfil de tu cuenta',
      en?'For a private code, tap Join, paste the invitation and confirm within ten minutes':'Si tienes un código privado, toca Unirme, pega la invitación y confirma antes de diez minutos']],
    resync:[[uiText('Sincronizar')],[en?'Open Friends, then Watch together':'Entra en Amigos y pulsa Ver juntos',uiText('Cuando ambos estén viendo la misma edición, toca Sincronizar')]],
    cancelTimer:[[uiText('Ajustes de reproducción'),uiText('Temporizador'),uiText('Desactivar')],
      [uiText('Abre los ajustes del reproductor, toca Temporizador y elige Desactivar')]],
    timer:[[uiText('Ajustes de reproducción'),uiText('Temporizador')],
      [uiText('Mientras ves el vídeo, abre los ajustes del reproductor y toca Temporizador'),
       uiText('Elige 15, 30, 45 o 60 minutos, o toca Al terminar para detener la reproducción al final del vídeo')]]
  }
  const sections={appLanguage:'General',autoNext:uiText('Reproducción'),prefetch:uiText('Reproducción'),remember:uiText('Privacidad'),prioritizeCR:uiText('Catálogo'),ratingsOnline:uiText('Catálogo'),motion:'General',rotate:'General'}
  const labels={friends:en?'Friends':'Amigos',sharedLists:en?'Shared lists':'Listas compartidas',saved:uiText('Mi lista'),settings:uiText('Preferencias'),profile:uiText('Mi perfil'),manage:uiText('Perfiles'),playback:uiText('Reproducción'),duo:uiText('Ver juntos')}
  const adapted=new WeakSet()
  function resolve(message){
    const original=guide.resolve(message)
    if(!original)return
    let steps=original.steps,facts=original.facts.map(mobileLabel)
    if(['duo','playback'].includes(original.destination)){
      ;[steps,facts]=paths[original.id]||[[],[uiText('Esta función no está disponible en Neko para iPhone')]]
    }else if(original.destination==='settings'){
      const section=sections[original.id]||(original.id==='region'?uiText('Catálogo'):uiText('Privacidad'))
      steps=original.key==='remember'?[section,uiText('Recordar progreso de anime')]:[section,...steps]
    }
    const row={...original,facts,steps,answer:facts.join('. ')+'.'}
    adapted.add(row)
    return row
  }
  function evidence(row,state){
    if(!adapted.has(row))return guide.evidence(row,state)
    const proof=[[labels[row.destination],...row.steps].join(' › '),row.facts.join('. ')]
    if(row.key&&typeof state?.[row.key]==='boolean')proof.push(state[row.key]?uiText('Activado'):uiText('Desactivado'))
    return proof
  }
  function render(context){
    if(context.turn.route!=='guide'||context.turn.items.length)return
    const row=resolve(context.turn.question)
    if(!row?.steps.length)return
    const {el,btn}=context
    const scene=guide.render({...context,open:destination=>{
      context.open(destination)
      if(destination==='settings'){
        const tabs=host.querySelectorAll('.nf-categories [role=tab]')
        const tab=[...tabs].find(n=>n.textContent===row.steps[0])
        tab?.click()
        tab?.focus({preventScroll:true})
      }
      if(row.key||row.id==='appLanguage'){
        const target=host.querySelector(row.id==='appLanguage'?'.neko-language select':'[data-key="'+row.key+'"]')
        target?.focus({preventScroll:true})
        target?.scrollIntoView({block:'nearest'})
      }
    }})
    if(!scene)return
    const list=[labels[row.destination],...row.steps]
    scene.querySelector('.mk-steps').replaceChildren(...list.map(name=>el('li','',name)))
    scene.setAttribute('aria-label',uiText('Cómo encontrar la función en el iPhone'))
    const note=scene.querySelector('.ns-reason')
    if(note){
      const detail=row.facts[1]
      if(detail&&!context.turn.answer?.includes(detail))note.textContent=detail+'.'
      else note.remove()
    }
    const duo=row.destination==='duo'&&document.getElementById('phone-duo')
    const downloads=['importFile','exportFile','downloadFolder','downloads'].includes(row.id)
    if(duo||downloads&&typeof globalThis.nekoCommand==='function'){
      const actions=el('div','mk-guide-actions')
      actions.append(duo?btn('ns-outline',uiText('Abrir Ver juntos'),()=>context.open('rooms'),'duo',17):
        btn('ns-outline',uiText('Abrir Descargas'),()=>globalThis.nekoCommand('download'),'download',17))
      scene.append(actions)
    }
    return scene
  }
  globalThis.NekoGuide=Object.freeze({resolve,evidence,render})
})()
