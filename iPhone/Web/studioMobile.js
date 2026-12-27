;(() => {
  'use strict'
  const host=document.getElementById('overlays')
  const panels='.ns-shade,.nw-shade,.settings[role=dialog]'
  const field='.nw-entry input,.ns-name,.ns-input'
  const textLabels=[
    '.nw-note small','.nw-status','.ns-muted','.ns-eyebrow','.ns-wait span',
    '.ns-flag small','.ns-api-session small','.ns-chat-head small','.ns-reference small',
    '.ns-route-info>span','.nr-engine small','#nt-explanation'
  ].join(',')
  function mobileLabel(value){
    return value.replace(/\bMac\b/g,'iPhone').replace(/\bmacOS\b/g,'iOS')
      .replace('Los perfiles comparten esta sesión de iOS.','Los perfiles se guardan en este iPhone.')
      .replace('Revisa el archivo o el texto.','Revisa la clave e inténtalo de nuevo.')
      .replace(' Las del entorno volverán al reiniciar Neko.','')
      .replace('Usa las flechas de Inicio para cambiarlos.','Desliza la portada de Inicio para cambiarlos.')
  }
  function label(element){
    // Sólo las etiquetas de interfaz. El título de una obra, las preguntas y las respuestas se conservan.
    for(const child of element.childNodes){
      if(child.nodeType!==Node.TEXT_NODE)continue
      const value=mobileLabel(child.data)
      if(child.data!==value)child.data=value
    }
  }
  function header(){
    const mika=document.getElementById('askMika')
    if(mika){
      mika.title='Preguntar a Mika'
      mika.setAttribute('aria-label',mika.title)
    }
    const profile=document.getElementById('profile')
    if(profile)profile.title=profile.classList.contains('partial')?'Catálogo parcial':'Perfil y preferencias'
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
      if(n.matches('.nw-prompt'))n.placeholder='Magia y aventuras…'
      if(n.matches('.nw-search-input'))n.placeholder='Serie o película'
    })
    // El escritorio enfoca la caja al abrir el chat y tras cada envío.
    // En el teléfono dejar esa caja enfocada taparía las primeras sugerencias.
    const active=document.activeElement
    if((active?.matches('.ns-name,.ns-input')&&root.contains(active))||
       (active?.matches('.ns-input')&&root.matches('.ns-wait'))){
      document.activeElement.blur()
    }
  }
  function settings(panel){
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
    const keyboard=viewport.scale===1&&window.innerHeight-height>80
    panel.toggleAttribute('data-keyboard',keyboard)
    if(keyboard){
      panel.style.setProperty('--studio-height',height+'px')
      panel.style.setProperty('--studio-y',y+'px')
      const input=document.activeElement
      const scroll=input?.matches(field)&&input.closest('.nw-stage,.ns-pane')
      if(scroll&&!input.matches('.ns-input')){
        const rect=input.getBoundingClientRect(),bounds=scroll.getBoundingClientRect()
        if(rect.bottom>bounds.bottom-12)scroll.scrollTop+=rect.bottom-bounds.bottom+12
        else if(rect.top<bounds.top+12)scroll.scrollTop-=bounds.top-rect.top+12
      }
    }else{
      panel.style.removeProperty('--studio-height')
      panel.style.removeProperty('--studio-y')
    }
  }
  function schedule(){
    if(panel&&!frame)frame=requestAnimationFrame(fit)
  }
  function dismissKeyboard(){
    if(document.activeElement?.matches(field))document.activeElement.blur()
  }
  function mount(){
    const next=[...host.children].find(n=>n.matches(panels))
    if(panel===next)return
    observer?.disconnect()
    panel=next
    if(!panel)return
    header()
    if(panel.matches('.settings'))settings(panel)
    if(panel.matches('.nw-shade')){
      const done=document.createElement('button')
      done.type='button'
      done.className='nw-done'
      done.textContent='Listo'
      done.setAttribute('aria-label','Ocultar teclado')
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
  // No recorrer el catálogo ni las listas de portadas mientras se desplazan.
  new MutationObserver(mount).observe(host,{childList:true})
  viewport?.addEventListener('resize',schedule)
  viewport?.addEventListener('scroll',schedule)
  host.addEventListener('focusin',schedule)
  host.addEventListener('submit',event=>{
    if(event.target.matches('.nw-entry,.ns-form'))dismissKeyboard()
  },true)
  host.addEventListener('pointerdown',event=>{
    if(!panel?.contains(event.target)||event.target.closest('input,button,select,label,summary'))return
    dismissKeyboard()
  },true)
  header()
  mount()

  // Tanto el enrutador de Mika como sus tarjetas deben describir las mismas funciones.
  const guide=globalThis.NekoGuide
  if(!guide)return
  const paths={
    'Importar':[['Descargas','Importar de Archivos'],['Abre Descargas y toca Importar de Archivos para añadir un vídeo']],
    'Guardar como…':[['Descargas','Compartir copia'],['Abre el menú de puntos junto al vídeo descargado y toca Compartir copia','En el menú de iOS puedes elegir Guardar en Archivos']],
    'Abrir carpeta de este perfil en Finder':[['Descargas'],['Los vídeos se guardan en Descargas dentro del perfil activo','Para crear una copia fuera de Neko, comparte el vídeo y elige Guardar en Archivos']],
    'Abrir descargas':[['Descargas'],['En Mi lista toca Descargas','Desde allí puedes ver las copias disponibles sin conexión']],
    'Descargar vídeo actual':[['Descargar'],['Usa Descargar cuando el vídeo tenga un enlace directo compatible','La copia aparecerá en Descargas en este perfil']],
    'Mini reproductor':[['Imagen dentro de imagen'],['En los vídeos compatibles, toca el control de imagen dentro de imagen del reproductor','Para volver, toca la ventana flotante y luego el control de pantalla completa']],
    'Google Cast':[['AirPlay'],['Neko para iPhone admite AirPlay en vídeos compatibles','Google Cast no está integrado en esta versión']],
    'Transmitir a otra pantalla':[['AirPlay'],['En vídeos compatibles, toca AirPlay y elige tu televisor en la misma red']],
    'Crear sala':[['Crear sala','Crear invitación'],['Toca Ver juntos en la barra superior y elige Crear sala','Usa la misma red Wi-Fi o tu servidor propio y comparte la invitación en privado']],
    'Unirme':[['Unirme','Unirme a la sala'],['Toca Ver juntos en la barra superior, elige Unirme y pega el código privado','Revisa la dirección y acepta solo invitaciones de confianza']],
    'Volver a sincronizar':[['Sincronizar'],['Entra en Ver juntos desde la barra superior','Cuando ambos estén viendo la misma edición, toca Sincronizar']],
    'Cancelar temporizador':[[],['Esta versión para iPhone no incluye temporizador de reproducción']],
    'Temporizador':[[],['Esta versión para iPhone no incluye temporizador de reproducción']]
  }
  const sections={autoNext:'Reproducción',prefetch:'Reproducción',remember:'Privacidad',prioritizeCR:'Catálogo',ratingsOnline:'Catálogo',motion:'General',rotate:'General'}
  const labels={settings:'Preferencias',profile:'Mi perfil',manage:'Perfiles',playback:'Reproducción',duo:'Ver juntos'}
  const adapted=new WeakSet()
  function resolve(message){
    const original=guide.resolve(message)
    if(!original)return
    let steps=original.steps,facts=original.facts.map(mobileLabel)
    if(['duo','playback'].includes(original.destination)){
      ;[steps,facts]=paths[original.steps.at(-1)]||[[],['Esta función no está disponible en Neko para iPhone']]
    }else if(original.destination==='settings'){
      const section=sections[original.key]||(steps[0]==='Crunchyroll'?'Catálogo':'Privacidad')
      steps=original.key==='remember'?[section,'Recordar progreso de anime']:[section,...steps]
    }
    const row={...original,facts,steps,answer:facts.join('. ')+'.'}
    adapted.add(row)
    return row
  }
  function evidence(row,state){
    if(!adapted.has(row))return guide.evidence(row,state)
    const proof=[[labels[row.destination],...row.steps].join(' › '),row.facts.join('. ')]
    if(row.key&&typeof state?.[row.key]==='boolean')proof.push(state[row.key]?'Activado':'Desactivado')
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
      if(row.key){
        const target=host.querySelector('[data-key="'+row.key+'"]')
        target?.focus({preventScroll:true})
        target?.scrollIntoView({block:'nearest'})
      }
    }})
    if(!scene)return
    const list=[labels[row.destination],...row.steps]
    scene.querySelector('.mk-steps').replaceChildren(...list.map(name=>el('li','',name)))
    scene.setAttribute('aria-label','Cómo encontrar la función en el iPhone')
    const note=scene.querySelector('.ns-reason')
    if(note){
      const detail=row.facts[1]
      if(detail&&!context.turn.answer?.includes(detail))note.textContent=detail+'.'
      else note.remove()
    }
    const duo=row.destination==='duo'&&document.getElementById('phone-duo')
    if(duo||row.steps[0]==='Descargas'&&typeof globalThis.nekoCommand==='function'){
      const actions=el('div','mk-guide-actions')
      actions.append(duo?btn('ns-outline','Abrir Ver juntos',()=>duo.click(),'duo',17):
        btn('ns-outline','Abrir Descargas',()=>globalThis.nekoCommand('download'),'download',17))
      scene.append(actions)
    }
    return scene
  }
  globalThis.NekoGuide=Object.freeze({resolve,evidence,render})
})()
