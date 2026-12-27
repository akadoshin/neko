async function runAll(){
  const q=s=>document.querySelector(s)
  const all=s=>[...document.querySelectorAll(s)]
  const lines=[]
  const check=(label,ok,detail='')=>lines.push((ok?'OK ':'FALLO ')+label+(ok?'':' · '+String(detail)))
  const pause=(ms=85)=>new Promise(resolve=>setTimeout(resolve,ms))
  const stored=()=>JSON.parse(messages.filter(m=>m.action==='persist').at(-1)?.value||'{}')
  const choose=name=>all('.nh-scope').find(b=>b.textContent===name)
  const scopes=()=>all('.nh-scope').map(b=>b.textContent)
  const current=()=>q('.nh-scope[aria-pressed=true]')?.textContent
  const slug=()=>q('.slide:not(.out)')?.dataset.slug
  const why=()=>q('.slide:not(.out) .nh-why')
  const records=[...homeTitles,...NekoExplore.index(),...NekoStarters.rows()]
  const ids=()=>{
    const slugs=[]
    for(const strip of all('.nh-shelf .strip')){
      for(let i=0;i<strip.children.length;i++)slugs.push(strip.hitAt(i).dataset.slug)
    }
    const titles=all('.positions .dot').map(b=>b.querySelector('.nk-caption').textContent)
    return [...titles.map(title=>records.find(r=>r.title===title)?.slug),...slugs]
  }
  try{
    check('El perfil activo tiene una selección propia sin IA',current()==='Para Lina'&&q('.homepage').dataset.engine==='local'&&q('.nh-shelf'),scopes())
    check('La explicación visible identifica afinidad local y se expone a VoiceOver',
      !!why()?.textContent.trim()&&why().getAttribute('aria-label')===why().title&&why().title.startsWith('Afinidad con tu perfil'),why()?.title)
    const picks=ids()
    check('Las filas y la portada no repiten títulos ni muestran descartes o géneros evitados',
      picks.length>5&&new Set(picks).size===picks.length&&picks.every(s=>records.some(r=>r.slug===s&&!r.genres.includes('Terror'))&&s!=='bloqueado'),picks)
    check('Las tarjetas explican la selección también al navegar con teclado',
      all('.nh-shelf .hit').every(hit=>hit.getAttribute('aria-description')&&hit.getAttribute('aria-description')===hit.querySelector('.poster-why')?.textContent))
    check('Los géneros del progreso y de Mi lista se suman a los explícitos',choose('Música')&&choose('Deportes'),scopes())
    const initialScopes=scopes()
    const modes=all('.nh-lenses .nh-scope'),currentTab=q('.nh-lenses .nh-scope[aria-pressed=true]')
    const strip=q('.nh-lenses'),index=q('.nh-index')
    const mark=getComputedStyle(currentTab,'::after')
    check('El género se distingue con trazo de tinta y sin cápsula',
      mark.clipPath.startsWith('polygon')&&getComputedStyle(currentTab).boxShadow==='none'&&
      getComputedStyle(currentTab).backgroundColor==='rgba(0, 0, 0, 0)'&&modes.every(b=>b.querySelector('.glyph[aria-hidden=true]')))
    const signs=NekoTaste.genres.map(g=>nekoIcon(nekoGenreIcon(g)))
    check('Cada género tiene su símbolo propio y un nombre accesible',
      new Set(signs.map(s=>s.querySelector('path')?.getAttribute('d'))).size===NekoTaste.genres.length&&
      signs.every(s=>!s.classList.contains('glyph-info'))&&modes.every(b=>b.getAttribute('aria-label')===b.textContent))
    const key=(node,key)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true,bubbles:true}))
    const inside=node=>{
      const r=node.getBoundingClientRect(),view=strip.getBoundingClientRect()
      return r.left>=view.left-1&&r.right<=view.right+1
    }
    index.style.maxWidth='224px'
    index.updateEdges()
    const arrows=index.querySelectorAll('.nh-step')
    const start=q('#main').scrollTop
    check('La navegación aparece al reducir el ancho de géneros',arrows[0].offsetWidth>0&&arrows[0].disabled&&!arrows[1].disabled)
    arrows[1].click()
    check('La flecha recorre la fila sin cambiar de género',strip.scrollLeft>0&&current()===initialScopes[0])
    currentTab.focus({preventScroll:true})
    key(currentTab,'End')
    check('Fin deja el último género visible sin desplazar la página',document.activeElement===modes.at(-1)&&inside(modes.at(-1))&&q('#main').scrollTop===start)
    key(modes.at(-1),'Home')
    check('Inicio devuelve el foco al primer género visible',document.activeElement===currentTab&&inside(currentTab)&&strip.scrollLeft<1)
    index.style.removeProperty('max-width')
    index.updateEdges()
    check('Las flechas se retiran al haber espacio para todos los géneros',!arrows[0].offsetWidth&&!arrows[1].offsetWidth)
    choose('Deportes').click()
    await pause()
    check('Cambiar el enfoque conserva todos los demás géneros y su orden',
      JSON.stringify(initialScopes)===JSON.stringify(scopes()),[initialScopes,scopes()])
    if(choose('Música')){
      choose('Música').click()
      await pause()
      check('Se puede pasar directamente a otro género sin volver a la mezcla',
        current()==='Música'&&choose('Deportes')&&ids().length>1&&ids().every(s=>records.some(r=>r.slug===s&&r.genres.includes('Música'))),scopes())
      choose('Deportes').click()
      await pause()
    }
    check('El enfoque usa el género en portada y en las filas, y conserva el foco del teclado',
      current()==='Deportes'&&document.activeElement===choose('Deportes')&&ids().length>1&&
      ids().every(s=>records.some(r=>r.slug===s&&r.genres.includes('Deportes'))),ids())
    check('El enfoque conserva la continuación y las novedades',q('.resumeZone .hit')?.dataset.slug==='partido'&&!!q('.issue-latest .hit'))
    const selection=ids(),first=slug(),main=q('#main')
    main.scrollTop=350
    const offset=main.scrollTop
    nekoCommand('saved')
    await pause()
    check('Mi lista conserva la selección guardada',!q('.homepage')&&!!q('.hit[data-slug=recital]'))
    nekoCommand('back')
    await pause()
    check('Volver recupera el género, la posición y la edición activa',current()==='Deportes'&&Math.abs(main.scrollTop-offset)<2&&
      offset>0&&first===slug()&&JSON.stringify(ids())===JSON.stringify(selection),[current(),main.scrollTop,offset,first,slug()])
    main.scrollTop=0
    q('.nh-adjust').click()
    const learn='.ns-flag[data-key=learning]'
    check('Mis gustos abre el perfil correcto',q('.ns-welcome h2')?.textContent==='Lina'&&q(learn)?.getAttribute('aria-checked')==='true')
    q(learn).click()
    q('.ns-dismiss').click()
    await pause()
    check('Sin aprendizaje desaparecen los intereses implícitos y se mantienen los declarados',
      stored().learning===false&&!choose('Música')&&!choose('Deportes')&&choose('Romance')&&choose('Aventura')&&current()==='Para Lina',scopes())
    check('Desactivar aprendizaje mantiene el progreso sin las señales de actividad',
      q('.resumeZone .hit')?.dataset.slug==='partido'&&stored().history[0].seconds===419&&
      !('engaged' in stored().history[0])&&!('seenAt' in stored().history[0]))
    const rejected=slug()
    const dismiss=q('.nh-feedback[data-vote=dislikes]')
    dismiss.focus({preventScroll:true})
    dismiss.click()
    await pause()
    check('No me interesa retira la edición en el momento y guarda el descarte',stored().dislikes[0]?.slug===rejected&&
      slug()!==rejected&&!ids().includes(rejected),[rejected,slug()])
    check('Al descartar con teclado, el foco vuelve al destacado sin saltar a otra acción de voto',
      document.activeElement===q('.slide:not(.out) .actions .white'),document.activeElement?.className)
    const liked=slug()
    q('.nh-feedback[data-vote=likes]').click()
    await pause()
    check('Me gusta se guarda aunque el aprendizaje de actividad esté desactivado',
      stored().likes[0]?.slug===liked&&stored().learning===false&&!ids().includes(liked),[liked,slug()])
    check('La actividad de Inicio se guarda solo en el perfil consultado',
      messages.filter(m=>m.action==='persist').every(m=>m.profileID==='girasol'))
    q('.nh-adjust').click()
    q('.ns-data[data-key=dislikes] summary').click()
    q('.ns-data[data-key=dislikes] .ns-icon').click()
    check('Mis gustos permite deshacer un descarte sin afectar los demás',
      !stored().dislikes.some(r=>r.slug===rejected)&&stored().dislikes.some(r=>r.slug==='bloqueado')&&stored().likes[0]?.slug===liked)
    q('.ns-dismiss').click()
    await pause(300)
    check('Con IA y tendencias desactivadas no hay peticiones al modelo o servicios externos',
      !unexpected.length&&!platformQueries.length&&q('.homepage').dataset.engine==='local'&&!messages.some(m=>['provider','watchProvider'].includes(m.action)),unexpected)
    await accessChecks({check,pause,stored})
    check('Flujo de Inicio sin excepciones',!errors.length,errors)
  }catch(e){lines.push('FALLO '+e+' '+String(e.stack).split('\n')[0]+' '+errors)}
  return lines.join('\n')
}
