;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const main=document.getElementById('main')
  const overlays=document.getElementById('overlays')
  const choices=document.getElementById('na-choices')
  const viewport=window.visualViewport
  const mobileFields='.catalog input,#query,dialog.nj input:not([type=file],[type=range]),dialog.nj textarea'
  const triggerGroup='.nh-scope,.tab,.nf-switch button,.filters .dropdown'

  // Virtual cards are recycled. Delegate actions to the stable container.
  let gesture,holdTimer,suppress,exposed
  function resetGesture(){
    clearTimeout(holdTimer)
    gesture=null
  }
  function conceal(){
    exposed?.classList.remove('phone-actions')
    exposed=null
  }
  function suppressRelease(target){
    suppress=target
    setTimeout(()=>{if(suppress===target)suppress=null},600)
  }
  let lastTouch=-Infinity
  function markTouch(event){
    if(event.pointerType==='touch')lastTouch=performance.now()
  }
  function enterCard(event){
    const synthetic=event.pointerType==='mouse'&&performance.now()-lastTouch<650
    if((event.pointerType==='touch'||synthetic)&&event.target.matches('.tile'))event.stopPropagation()
  }
  // WebKit also synthesizes a mouse entry over the cover under the
  // finger on release. Keep normal taps and actions available.
  for(const name of ['pointerdown','pointerup','pointercancel'])main.addEventListener(name,markTouch,true)
  main.addEventListener('pointerenter',enterCard,true)
  main.addEventListener('pointerleave',enterCard,true)
  document.addEventListener('pointerdown',event=>{
    suppress=null
    if(exposed&&!exposed.contains(event.target))conceal()
  },true)
  main.addEventListener('pointerdown',event=>{
    resetGesture()
    if(event.pointerType!=='touch'||!event.isPrimary)return
    const preview=event.target.closest('.nh-quick')
    if(preview){
      gesture={preview,x:event.clientX,y:event.clientY,id:event.pointerId,tile:preview.closest('.tile')}
      return
    }
    const hero=event.target.closest('.billboard')
    const hit=event.target.closest('.tile>.hit')
    const tile=hit?.parentElement
    if(!hero&&!tile)return
    gesture={x:event.clientX,y:event.clientY,id:event.pointerId,hero,tile}
    if(!hit||tile.matches('.continue,.library,.nk-contender'))return
    if(!tile.showQuick&&!tile.querySelector(':scope>.tile-actions'))return
    holdTimer=setTimeout(()=>{
      if(!tile.isConnected||!gesture)return
      if(tile.showQuick)tile.showQuick()
      else{
        exposed=tile
        tile.classList.add('phone-actions')
      }
      if(gesture)gesture.held=true
    },455)
  },{passive:true})
  main.addEventListener('pointermove',event=>{
    if(!gesture||event.pointerId!==gesture.id)return
    if(gesture.preview){
      dragPreview(event,gesture)
      return
    }
    const dx=Math.abs(event.clientX-gesture.x),dy=Math.abs(event.clientY-gesture.y)
    if(Math.max(dx,dy)>10)clearTimeout(holdTimer)
    if(gesture.hero&&dy>12&&dy>dx)resetGesture()
  },{passive:true})
  // The popover sits in WebKit’s top layer. When dragging a card,
  // track the same finger to continue scrolling the rail or page.
  function dragPreview(event,g){
    const dx=g.x-event.clientX,dy=g.y-event.clientY
    if(!g.scroller){
      if(Math.max(Math.abs(dx),Math.abs(dy))<9)return
      const strip=g.tile.closest('.strip')
      const across=strip&&strip.scrollWidth>strip.clientWidth&&Math.abs(dx)>Math.abs(dy)
      if(!across&&g.preview.scrollHeight>g.preview.clientHeight+1){
        const gap=dy>0?g.preview.scrollHeight-g.preview.clientHeight-g.preview.scrollTop:g.preview.scrollTop
        if(gap>1){
          g.preview.scrollTop+=dy
          g.x=event.clientX
          g.y=event.clientY
          return
        }
      }
      g.scroller=across?strip:main
      g.axis=across?'scrollLeft':'scrollTop'
      g.start=g.scroller[g.axis]
      main.setPointerCapture(event.pointerId)
      g.tile.hideQuick()
    }
    g.scroller[g.axis]=g.start+(g.scroller===main?dy:dx)
  }
  main.addEventListener('pointerup',event=>{
    if(!gesture||event.pointerId!==gesture.id)return
    const {hero,tile,x,y,held}=gesture
    resetGesture()
    if(held)suppressRelease(tile)
    if(!hero)return
    const dx=event.clientX-x,dy=event.clientY-y
    if(Math.abs(dx)<38||Math.abs(dx)<Math.abs(dy)*1.45)return
    const next=hero.querySelector(dx<0?'.turn button:last-child':'.turn button:first-child')
    if(next){
      next.click()
      suppressRelease(hero)
    }
  },{passive:true})
  main.addEventListener('pointercancel',resetGesture,{passive:true})
  main.addEventListener('click',event=>{
    if(suppress?.contains(event.target)){
      event.preventDefault()
      event.stopImmediatePropagation()
      suppress=null
    }
  },true)
  main.addEventListener('scroll',event=>{
    if(event.target.matches('.nh-lenses'))event.target.toggleAttribute('data-offset',event.target.scrollLeft>1)
    if(gesture&&!gesture.preview&&(event.target===main||event.target.contains(gesture.tile)))resetGesture()
    if(exposed&&!exposed.contains(event.target))conceal()
    if(event.target===main&&choices&&!choices.hidden)scheduleLayout()
  },{capture:true,passive:true})

  function reveal(button){
    if(!button)return
    const strip=button.closest('.nh-lenses,.tabs,.nf-switch,.filters,.nj-tabs')
    if(!strip||strip.scrollWidth<=strip.clientWidth)return
    const r=button.getBoundingClientRect(),s=strip.getBoundingClientRect()
    const start=strip.matches('.nh-lenses')?16:3
    const distance=r.left<s.left+start?s.left-r.left+start:r.right>s.right-16?s.right-r.right-16:0
    if(distance)strip.scrollLeft-=distance
  }
  main.addEventListener('click',event=>{
    const button=event.target.closest(triggerGroup)
    if(button)reveal(button)
    if(event.target.closest('.nh-scope,.nh-refresh'))requestAnimationFrame(()=>{
      reveal(main.querySelector('.nh-scope[aria-pressed=true]'))
    })
  },true)
  document.addEventListener('click',event=>{
    const tab=event.target.closest('.nj-tabs button')
    if(!tab)return
    reveal(tab)
  },true)

  // Dismissing the native keyboard fires blur. While a plot search
  // waits for the index, that event would cancel the pending search.
  let committed
  function finishSearch(){
    if(!committed||choices&&!choices.hidden)return
    const input=committed
    committed=null
    if(input===document.activeElement)input.blur()
  }
  function commit(input){
    if(!input?.matches('#query,.ne-query'))return
    committed=input
    requestAnimationFrame(finishSearch)
  }
  document.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229)commit(event.target)
  },true)
  choices?.addEventListener('click',event=>{
    if(event.target.closest('.na-option,.na-sheet'))commit(document.activeElement)
  },true)
  for(const name of ['input','focusout']){
    document.addEventListener(name,event=>{
      if(event.target===committed)committed=null
    },true)
  }

  // Fit suggestions and menus into the space above the keyboard.
  let pending=0,menu
  function scheduleLayout(){
    if(!pending)pending=requestAnimationFrame(layout)
  }
  function layout(){
    pending=0
    const focus=document.activeElement
    if(!menu?.isConnected)menu=null
    const field=focus?.matches(mobileFields)
    const suggesting=choices&&!choices.hidden
    const visualTop=viewport?.offsetTop||0
    const visualEnd=visualTop+(viewport?.height||innerHeight)
    const dock=Math.max(0,innerHeight-visualEnd)
    const journal=document.querySelector('dialog.nj[open]')
    const inset=field&&!journal&&dock>60?Math.ceil(dock)+'px':'0px'
    if(journal){
      const keyboard=viewport?.scale===1&&innerHeight-viewport.height>80
      journal.toggleAttribute('data-keyboard',Boolean(keyboard))
      if(keyboard){
        journal.style.setProperty('--keyboard-top',Math.round(visualTop)+'px')
        journal.style.setProperty('--keyboard-height',Math.round(viewport.height)+'px')
        const box=field&&focus.closest('.nj-body')
        if(box&&journal.contains(box)){
          const bounds=box.getBoundingClientRect(),rect=focus.getBoundingClientRect()
          const gap=Math.max(0,Math.min(8,(bounds.height-rect.height)/2))
          if(rect.bottom>bounds.bottom-gap)box.scrollTop+=rect.bottom-bounds.bottom+gap
          else if(rect.top<bounds.top+gap)box.scrollTop-=bounds.top-rect.top+gap
        }
      }else{
        journal.style.removeProperty('--keyboard-top')
        journal.style.removeProperty('--keyboard-height')
      }
    }
    if(main.style.getPropertyValue('--catalog-keyboard')!==inset){
      main.style.setProperty('--catalog-keyboard',inset)
      if(dock>60&&field&&focus.matches('.ne-query,.nf-search input')){
        const head=document.getElementById('bar').getBoundingClientRect().bottom
        const distance=focus.getBoundingClientRect().top-head-8
        if(distance>1)main.scrollTop+=distance
      }
    }
    if(!suggesting&&!menu)return
    const s=getComputedStyle(main)
    const top=Math.max(visualTop,document.getElementById('bar').getBoundingClientRect().bottom)+6
    const bottom=Math.min(visualEnd-6,innerHeight-parseFloat(s.scrollPaddingBottom))
    const room=(anchor,limit)=>{
      const rect=anchor.getBoundingClientRect()
      const below=Math.max(top,rect.bottom+6),above=Math.min(bottom,rect.top-6)
      const up=bottom-below<165&&above-top>bottom-below
      const size=Math.max(0,Math.min(limit,up?above-top:bottom-below))
      return {y:Math.round(up?above-size:below),height:Math.floor(size)}
    }
    if(suggesting){
      const anchor=choices.dataset.mode==='explore'?main.querySelector('.ne-form'):document.getElementById('searchbox')
      if(anchor){
        const {y,height}=room(anchor,568)
        choices.style.setProperty('--suggestion-top',y+'px')
        choices.style.setProperty('--suggestion-height',height+'px')
      }
    }
    const page=menu?.trigger?.closest('#main .catalog')
    if(page?.isConnected){
      const {y,height}=room(menu.trigger,Math.min(330,menu.scrollHeight+2))
      const margin=parseFloat(getComputedStyle(page).paddingLeft)||14
      const left=menu.trigger.getBoundingClientRect().left
      menu.style.left=Math.max(margin,Math.min(innerWidth-menu.offsetWidth-margin,left))+'px'
      menu.style.maxHeight=height+'px'
      menu.style.bottom='auto'
      menu.style.top=y+'px'
      const selected=menu.querySelector('[aria-selected=true]')
      if(selected)menu.scrollTop=selected.offsetTop-height/2+selected.offsetHeight/2
    }
  }
  viewport?.addEventListener('resize',scheduleLayout)
  viewport?.addEventListener('scroll',scheduleLayout)
  window.addEventListener('resize',scheduleLayout)
  window.addEventListener('neko-insets',scheduleLayout)
  for(const event of ['focusin','focusout']){
    document.addEventListener(event,e=>{
      if(e.target.matches(mobileFields))scheduleLayout()
    })
  }
  if(choices)new MutationObserver(()=>{
    if(choices.hidden)finishSearch()
    else scheduleLayout()
  }).observe(choices,{attributes:true,attributeFilter:['hidden','data-mode']})
  new MutationObserver(()=>{
    const next=overlays.querySelector('.menu')
    if(next?.trigger?.closest('#main .catalog')){
      menu=next
      menu.classList.add('phone-catalog')
      layout()
    }else menu=null
  }).observe(overlays,{childList:true})

  // Move the decade picker next to the year range, retaining its values and events.
  function adaptFilterPanel(panel){
    const hint=panel.querySelector('.ne-hint span')
    if(hint)hint.textContent=uiText('Un toque incluye')
    const decades=panel.querySelector('.ne-bottom .ne-decades')
    const years=panel.querySelector('[data-field=from]')?.closest('.ne-pair')
    if(decades&&years)years.after(decades)
    panel.querySelectorAll('input[type=number]').forEach(input=>{
      input.inputMode=input.dataset.field==='score'?'decimal':'numeric'
    })
  }
  const filterObserver=new MutationObserver(changes=>adaptFilterPanel(changes[0].target))
  function pageChanged(){
    filterObserver.disconnect()
    resetGesture()
    conceal()
    const query=main.querySelector('.ne-query')
    if(query){
      query.placeholder=uiText('Título o tema')
      query.enterKeyHint='search'
      query.autocapitalize='off'
    }
    const panel=main.querySelector('#ne-panel')
    if(panel){
      adaptFilterPanel(panel)
      filterObserver.observe(panel,{childList:true})
    }
    const saved=main.querySelector('.nf-search input')
    if(saved){
      saved.enterKeyHint='done'
      saved.addEventListener('keydown',event=>{
        if(event.key==='Enter'&&!event.isComposing)saved.blur()
      })
    }
    const downloads=main.querySelector('.nf-downloads:not(.nj-entry)')
    if(downloads){
      downloads.setAttribute('aria-label',uiText('Descargas'))
      downloads.title=uiText('Descargas')
    }
    reveal(main.querySelector('.tabs .tab.active,.nf-switch [aria-pressed=true],.nh-scope[aria-pressed=true]'))
  }
  new MutationObserver(pageChanged).observe(main,{childList:true})
  pageChanged()
})()
