// El perfil desechable empieza sin movimiento ni rotación. Se cambia cada opción
// usando el interruptor real. WebKit sigue decidiendo la preferencia del sistema.
async function accessChecks({check,pause,stored}){
  const q=(s,n=document)=>n.querySelector(s)
  const all=(s,n=document)=>[...n.querySelectorAll(s)]
  const active=()=>document.activeElement
  const label=n=>(n.getAttribute('aria-label')||n.textContent).trim()
  const press=(key,shiftKey=false)=>{
    const event=new KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true})
    active().dispatchEvent(event)
    return event.defaultPrevented
  }
  const focus=n=>n.focus({preventScroll:true})
  const visible=n=>n?.offsetWidth>0&&getComputedStyle(n).visibility==='visible'
  const actions=n=>all('button:not(:disabled),input:not(:disabled),select:not(:disabled)',n).filter(visible)
  const still=()=>document.documentElement.classList.contains('still')
  const motion=()=>q('.settings [role=switch][data-key=motion]')
  const rotate=()=>q('.settings [role=switch][data-key=rotate]')
  const hero=()=>q('.billboard')
  const preview=()=>all('.positions button',hero())
  const control=()=>q('.pause-slides',hero())
  const current=()=>preview().find(n=>n.getAttribute('aria-current')==='true')
  const slug=()=>q('.slide:not(.out)',hero()).dataset.slug
  const system=matchMedia('(prefers-reduced-motion: reduce)').matches
  const main=q('#main')
  const ongoing=root=>root.getAnimations({subtree:true}).filter(animation=>
    ['running','paused'].includes(animation.playState)&&animation.effect.getComputedTiming().endTime>10)
  const modal=()=>q('.sheet[role=dialog]')
  const quick=()=>q('.nh-show .nh-quick')
  function wrap(layer){
    const buttons=actions(layer),first=buttons[0],last=buttons.at(-1)
    focus(first)
    const backwards=press('Tab',true)&&active()===last
    const forwards=press('Tab')&&active()===first
    return backwards&&forwards
  }
  main.scrollTop=0
  await pause()
  check('Sin animaciones no se ofrece la pausa automática y siguen disponibles las miniaturas',
    still()&&!visible(control())&&!ongoing(hero()).length&&preview().length>1&&preview().every(visible))
  check('Todos los controles visibles de la portada tienen nombre y un único destacado actual',
    actions(hero()).every(n=>!!label(n))&&preview().filter(n=>n.getAttribute('aria-current')==='true').length===1)
  const initial=current(),cover=slug()
  focus(initial)
  check('La columna responde a flechas verticales y a Inicio y Fin',
    press('End')&&active()===preview().at(-1)&&press('Home')&&active()===initial&&
    press('ArrowDown')&&active()===preview()[1]&&press('ArrowUp')&&active()===initial)
  check('Cada rótulo de la columna identifica el mismo título que su nombre accesible',
    preview().every(n=>label(n)==='En portada · '+q('.nk-caption',n)?.textContent))
  focus(initial)
  check('La flecha derecha actualiza escena y foco sin depender de una animación',
    press('ArrowRight')&&active()===current()&&current()!==initial&&slug()!==cover)
  check('La flecha izquierda recupera la portada y no mueve la página',
    press('ArrowLeft')&&active()===initial&&slug()===cover&&!main.scrollTop)
  await pause()
  check('El cambio manual elimina la escena anterior y no mantiene transiciones largas',
    all('.slide',hero()).length===1&&!ongoing(hero()).length)
  nekoCommand('settings')
  check('Preferencias recoge el foco y expone los estados de animación y rotación',
    q('.settings').contains(active())&&motion().getAttribute('aria-checked')==='false'&&rotate().getAttribute('aria-checked')==='false')
  check('Tab y Mayús Tab permanecen dentro de Preferencias',wrap(q('.settings')))
  rotate().click()
  check('Rotar destacados no puede forzar el movimiento deshabilitado',
    stored().rotate===true&&still()&&!visible(control())&&!ongoing(hero()).length)
  motion().click()
  check('Activar las animaciones respeta Reducir movimiento del sistema',
    stored().motion===true&&motion().getAttribute('aria-checked')==='true'&&still()===system&&visible(control())===!system)
  press('Escape')
  check('Escape cierra Preferencias y devuelve el foco al botón de perfil',
    !q('.settings')&&active()===q('#profile')&&active().getAttribute('aria-expanded')==='false')
  if(!system){
    focus(control())
    const before=label(control())
    control().click()
    check('Pausar detiene la rotación y actualiza el nombre del control',
      !stored().rotate&&label(control())!==before&&active()===control()&&!ongoing(q('.positions',hero())).length)
    control().click()
    check('Reanudar recupera la opción de rotación y conserva el foco',
      stored().rotate&&label(control())===before&&active()===control())
  }
  nekoCommand('settings')
  motion().click()
  await pause()
  check('Desactivar la animación cancela una rotación que ya estaba en curso',
    !stored().motion&&stored().rotate&&still()&&!visible(control())&&!ongoing(hero()).length)
  rotate().click()
  press('Escape')
  await pause(120)
  const strip=q('.nh-shelf .strip')
  main.scrollTop+=strip.getBoundingClientRect().top-105
  await pause(180)
  const start=strip.hitAt(0)
  focus(start)
  const offset=main.scrollTop
  check('La flecha abajo permite entrar en la ficha rápida sin puntero',press('ArrowDown')&&quick()?.contains(active()))
  check('Todas las acciones de la ficha rápida tienen nombre y admiten foco',
    actions(quick()).every(n=>label(n))&&actions(q('.tile-actions',quick())).length===5&&
    actions(q('.tile-actions',quick())).every(n=>n.tabIndex===0)&&
    actions(quick()).filter(n=>n.tabIndex<0).every(n=>n.matches('.nh-jacket,.nh-quick-title')))
  await pause()
  check('La vista rápida respeta la preferencia de movimiento',!ongoing(quick()).length)
  const save=q('.save',quick())
  const saved=()=>save.getAttribute('aria-pressed')
  const original=saved(),action=label(save)
  focus(save)
  save.click()
  await pause()
  check('Mi lista cambia de estado y anuncia la acción inversa sin perder el foco',
    active()===save&&saved()===String(original==='false')&&label(save)!==action)
  save.click()
  await pause()
  check('Deshacer la acción recupera el botón original sin cerrar la ficha',
    active()===save&&quick()?.contains(save)&&saved()===original&&label(save)===action)
  check('Escape vuelve al cartel sin abandonar Inicio ni desplazar la fila',
    press('Escape')&&!quick()&&active()===start&&Math.abs(main.scrollTop-offset)<2)
  press('ArrowRight')
  const next=active()
  check('La flecha derecha alcanza la segunda ficha de la fila',next===strip.hitAt(1))
  press('ArrowDown')
  check('La flecha arriba regresa desde las acciones al título correcto',
    quick()?.contains(active())&&press('ArrowUp')&&active()===next)
  press('ArrowDown')
  const open=actions(q('.tile-actions',quick())).at(-1)
  focus(open)
  open.click()
  await pause(180)
  check('La ficha ampliada sustituye a la rápida y conserva la edición elegida',
    !quick()&&modal()?.dataset.slug===next.dataset.slug&&modal().getAttribute('aria-modal')==='true'&&!!label(modal()))
  check('El detalle contiene el foco y evita activar controles del fondo',
    main.inert&&q('#bar').inert&&modal().contains(active())&&wrap(modal()))
  press('Escape')
  await pause(110)
  check('Escape desde el detalle abierto por la vista rápida devuelve el foco al mismo cartel',
    !modal()&&!main.inert&&!q('#bar').inert&&active()===next&&Math.abs(main.scrollTop-offset)<2)
  focus(q('nav [data-route=home]'))
  next.closest('.tile').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))
  await pause(460)
  check('Pasar el puntero sobre otro cartel abre la vista rápida sin robar el foco',
    !!quick()&&active()===q('nav [data-route=home]'))
  const wheel=(target,params)=>{
    const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:165,clientY:218,...params})
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  const hover=(tile,type,x=165)=>tile.dispatchEvent(new PointerEvent(type,{pointerType:'mouse',clientX:x,clientY:218}))
  const card=next.closest('.tile'),base=strip.scrollLeft,top=main.scrollTop
  check('Ampliar con el trackpad no cambia de ficha ni mueve la página',
    !wheel(q('.nh-jacket',quick()),{deltaY:16,ctrlKey:true})&&quick()&&main.scrollTop===top)
  focus(q('.save',quick()))
  check('La rueda sobre Guardar devuelve el foco al cartel y mueve la fila desde el primer píxel',
    wheel(active(),{deltaX:8,deltaY:2})&&!quick()&&active()===next&&strip.scrollLeft===base+8&&main.scrollTop===top)
  await pause(80)
  hover(card,'pointerenter')
  await pause(380)
  check('Al detenerse la fila no se reabre una vista con el cursor quieto',!quick())
  hover(card,'pointermove',178)
  await pause(370)
  check('Mover el ratón dentro de la misma portada vuelve a abrirla',!!quick())
  check('Desplazar sobre el texto lleva a la fila siguiente sin mover el carrusel',
    wheel(q('.nh-quick-title',quick()),{deltaX:-4,deltaY:112})&&!quick()&&main.scrollTop===top+112&&strip.scrollLeft===base+8)
  await pause(80)
  card.showQuick()
  check('Girar en sentido inverso sobre la portada permite volver arriba',
    wheel(q('.nh-jacket',quick()),{deltaY:-112})&&!quick()&&main.scrollTop===top)
  card.showQuick()
  check('Mayús y rueda se desplazan en horizontal',
    wheel(quick(),{deltaY:48,shiftKey:true})&&!quick()&&strip.scrollLeft===base+56)
  card.showQuick()
  check('Una rueda por líneas respeta la escala del texto',
    wheel(quick(),{deltaX:1,deltaMode:1})&&!quick()&&strip.scrollLeft>base+60)
  card.showQuick()
  check('Una rueda por páginas usa el alto real del área de lectura',
    wheel(quick(),{deltaY:1,deltaMode:2})&&!quick()&&main.scrollTop===top+main.clientHeight)
  main.scrollTop=top
  strip.scrollLeft=base
  focus(q('nav [data-route=home]'))
  hover(card,'pointerenter',210)
  check('Fuera de la vista rápida el desplazamiento sigue siendo nativo',!wheel(next,{deltaX:4}))
  await pause(380)
  check('Un gesto cancela incluso una vista que iba a abrirse',!quick())
  hover(card,'pointerenter',210)
  await pause(380)
  nekoCommand('settings')
  check('El atajo de Preferencias cierra la vista rápida aunque se haya abierto con el ratón',
    !quick()&&q('.settings')?.contains(active()))
  press('Escape')
  check('Un único Escape desde Preferencias regresa al perfil sin capas superpuestas',
    !q('.settings')&&!quick()&&active()===q('#profile'))
  check('Las preferencias de prueba se restauran sin iniciar reproducción ni invocar al modelo',
    !stored().motion&&!stored().rotate&&!played&&!unexpected.length)
}
