// Se ejecuta en el mundo aislado de WebKit. No modifica ni intercepta el plan de Inicio.
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const until=async (test,ms=1600)=>{
  const end=performance.now()+ms
  while(performance.now()<end){
    if(test())return true
    await wait(40)
  }
  return !!test()
}
const all=(selector,node=document)=>[...node.querySelectorAll(selector)]
const main=d('#main')
const checks={}
const result={ready:false,checks,width:innerWidth,height:innerHeight}
const box=node=>node.getBoundingClientRect()
const visual=node=>node&&node.isConnected&&box(node).width>0&&box(node).height>0&&getComputedStyle(node).visibility==='visible'&&Number(getComputedStyle(node).opacity)>.05
const hit=node=>{
  if(!visual(node)||node.disabled||node.tabIndex<0&&!node.matches('.nh-jacket,.nh-quick-title,.nk-contender .hit,.nk-print')||!node.matches('button,a,[role="button"]'))return false
  const {left,top,right,bottom,width,height}=box(node)
  return left>=-2&&right<=innerWidth+2&&top>=-2&&bottom<=innerHeight+2&&
    node.contains(document.elementFromPoint(left+width/2,top+height/2))
}
const separate=nodes=>nodes.every((a,i)=>nodes.slice(i+1).every(b=>
  Math.min(box(a).right,box(b).right)-Math.max(box(a).left,box(b).left)<2||
  Math.min(box(a).bottom,box(b).bottom)-Math.max(box(a).top,box(b).top)<2))
const label=n=>(n?.getAttribute('aria-label')||n?.title||n?.innerText||'').trim()
const controls=(name,nodes)=>{
  const visible=nodes.filter(visual)
  checks[name+'Controls']=visible.length>0&&visible.every(node=>hit(node)&&label(node))
  checks[name+'Separated']=separate(visible)
}
const scrollToNode=(node,margin=110)=>main.scrollTo({top:node?main.scrollTop+box(node).top-margin:0,behavior:'instant'})
const move=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
const openAndClose=async button=>{
  button.focus({preventScroll:true})
  button.click()
  const shown=await until(()=>d('.backdrop:not(.closing) .sheet[role=dialog]'))
  const sheet=d('.backdrop:not(.closing) .sheet[role=dialog]')
  checks.details=shown&&!!label(sheet)&&(!button.dataset.slug||sheet.dataset.slug===button.dataset.slug)
  if(!shown)return
  d('.backdrop:not(.closing) .close-details')?.click()
  await wait(270)
  checks.restoreFocus=!d('.backdrop .sheet')&&document.activeElement===button
}
const collection=async()=>{
  scrollToNode(null)
  await wait(180)
  const previews=all('.nh-frame .nh-preview')
  const slug=()=>d('.slide:not(.out)')?.dataset.slug
  const active=()=>previews.findIndex(n=>n.matches('[aria-current=true],[aria-pressed=true],.active'))
  result.previews=previews.length
  const stage=box(d('.nh-frame .stage'))
  checks.fullBleed=Math.abs(stage.left)<2&&Math.abs(stage.right-innerWidth)<2&&Math.abs(stage.top)<2
  checks.frame=!!d('.nh-frame')&&previews.length>=2&&active()>=0
  const pause=d('.nh-frame .nh-pause')
  checks.pause=!!pause
  if(visual(pause)){
    const initial=label(pause)
    checks.pauseControl=hit(pause)&&!!initial
    pause.click()
    checks.toggle=label(pause)!==initial
    pause.click()
    checks.resume=label(pause)===initial
  }
  if(checks.frame){
    controls('preview',previews)
    const pos=active(),initial=slug()
    previews[(pos+1)%previews.length].click()
    await wait(560)
    checks.next=!!slug()&&slug()!==initial&&active()===(pos+1)%previews.length
    previews[(pos+1)%previews.length].focus({preventScroll:true})
    move('ArrowLeft')
    await wait(560)
    checks.keyboard=slug()===initial&&active()===pos&&document.activeElement===previews[pos]
    document.activeElement?.blur()
  }
  const section=d('.nh-collection')
  if(!section)return
  scrollToNode(section)
  await wait(460)
  const cards=all('.nh-pick',section)
  checks.illustration=getComputedStyle(section,':before').backgroundImage.includes('data:image/jpeg')
  checks.copy=box(section.querySelector('.nh-more')).top>box(section.querySelector('.nh-collection-title')).bottom
  result.engine=section.dataset.engine
  result.title=section.querySelector('.nh-collection-title')?.textContent.trim()||''
  result.slugs=cards.map(n=>n.dataset.slug)
  checks.engine=['apple','local'].includes(result.engine)
  checks.title=!!result.title
  checks.distinct=cards.length===3&&result.slugs.every(Boolean)&&new Set(result.slugs).size===3
  controls('pick',cards)
  checks.originalArt=cards.every(n=>{
    const art=n.querySelector('.nh-cover img')
    if(!art||getComputedStyle(art).objectFit!=='contain')return false
    const frame=box(art.parentElement),image=box(art)
    return image.left>=frame.left-1&&image.right<=frame.right+1&&image.top>=frame.top-1&&image.bottom<=frame.bottom+1
  })
  checks.more=hit(section.querySelector('.nh-more'))
  if(cards.length===3){
    cards[0].focus({preventScroll:true})
    move('ArrowRight')
    checks.pickNext=document.activeElement===cards[1]
    move('ArrowLeft')
    checks.pickBack=document.activeElement===cards[0]
  }
  if(cards.length&&checks.pickControls)await openAndClose(cards[0])
  cards[0]?.blur()
  await wait(220)
  result.covers=cards.filter(n=>n.querySelector('img')?.naturalWidth>0).length
  result.ready=true
}
const quick=async()=>{
  if(innerWidth===860){
    const active=d('.nh-show .nh-quick')
    checks.resize=!!active&&active.contains(document.activeElement)&&all('.tile-actions button',active).every(hit)
    move('Escape')
    document.activeElement?.blur()
  }
  const shelf=d('.nh-shelf')
  if(!shelf)return
  scrollToNode(shelf)
  await wait(430)
  const first=shelf.querySelector('.strip .tile .hit')
  if(!first)return
  const expanded=()=>all('.nh-quick').filter(visual)
  const pointer=(tile,type)=>tile.dispatchEvent(new PointerEvent(type,{pointerType:'mouse'}))
  const visible=all('.strip .tile',shelf).filter(t=>box(t).right<innerWidth&&box(t).left>=0)
  const last=visible.at(-1)
  if(last){
    pointer(last,'pointerenter')
    pointer(last,'pointerleave')
    await wait(355)
    checks.transit=!expanded().length
    pointer(last,'pointerenter')
    await wait(740)
    const peek=expanded()[0]
    checks.edge=!!peek&&box(peek).left>=0&&box(peek).right<=innerWidth&&all('.tile-actions button',peek).every(hit)
    pointer(last,'pointerleave')
    checks.leave=!expanded().length
  }
  first.focus({preventScroll:true})
  // La ventana de pruebas no recibe el foco del sistema. Entrar por la misma
  // ruta de teclado que permite usar las acciones sin pasar el puntero.
  move('ArrowDown')
  checks.opens=await until(()=>expanded().length===1)
  if(!checks.opens)return
  await wait(270)
  checks.firstTools=expanded()[0]?.contains(document.activeElement)||false
  move('ArrowUp')
  checks.firstCard=document.activeElement===first
  move('ArrowRight')
  await wait(720)
  checks.keyFocus=document.activeElement?.closest('.tile')?.dataset.railIndex==='1'
  const current=document.activeElement
  move('ArrowDown')
  await wait(420)
  const panel=expanded()[0]
  checks.single=expanded().length===1
  if(!panel)return
  const buttons=all('button,a,[role=button]',panel)
  const sequence=buttons.filter(b=>b.tabIndex>=0)
  checks.order=sequence.length===5&&sequence[0].getAttribute('aria-label')==='Reproducir'&&sequence[1].matches('.save')
  checks.expanded=current.getAttribute('aria-expanded')==='true'&&current.getAttribute('aria-controls')===panel.id
  checks.actions=buttons.length>=7&&buttons.every(n=>hit(n)&&label(n))
  const poster=panel.querySelector('.nh-jacket img')
  checks.fullPoster=!!poster&&poster.naturalWidth>0&&box(poster).height>=box(panel).height*.9&&getComputedStyle(poster).objectFit==='contain'
  checks.noOverflow=panel.scrollHeight<=panel.clientHeight+3
  checks.text=!!panel.innerText.trim()
  checks.bounds=box(panel).left>=-2&&box(panel).top>=-2&&box(panel).right<=innerWidth+2&&box(panel).bottom<=innerHeight+2
  checks.target=current.closest('.tile')===panel.closest('.tile')
  checks.shortcuts=panel.contains(document.activeElement)
  move('ArrowUp')
  checks.cardReturn=document.activeElement===current
  move('ArrowDown')
  await wait(420)
  checks.reopen=expanded().length===1&&panel.contains(document.activeElement)
  result.ready=true
}
const ratings=async()=>{
  document.activeElement?.blur()
  const shelf=d('.nh-shelf[data-shelf="rating"]')
  if(!shelf)return
  scrollToNode(shelf)
  await wait(490)
  const items=all('.tile',shelf)
  const marks=all('.nh-score',shelf)
  checks.scores=marks.length>0&&marks.length===items.length&&marks.every(el=>{
    const n=Number(el.textContent.split('/')[0].replace(',','.'))
    return n>=7.5&&n<=10&&el.title
  })
  const first=shelf.querySelector('.hit')
  checks.poster=hit(first)&&getComputedStyle(first.querySelector('img')).objectFit==='contain'
  first.focus({preventScroll:true})
  move('ArrowDown')
  await wait(290)
  const active=shelf.querySelector('.nh-show .nh-quick')
  checks.quick=!!active&&all('button',active).every(hit)
  move('Escape')
  checks.dismiss=!shelf.querySelector('.nh-show')&&document.activeElement===first
  first.blur()
  await wait(200)
  result.ready=true
}
const podium=async()=>{
  const row=d('.rail.nk-ranking')
  if(!row)return
  scrollToNode(row,Math.round(innerHeight*.18))
  await wait(560)
  const items=all('.nk-contender .hit',row)
  const feature=d('.nk-feature')
  const selected=i=>items[i]?.matches('[aria-current=true]')&&feature?.dataset.slug===items[i].dataset.slug&&
     d('.nk-text h3')?.textContent===items[i].querySelector('.tile-name').textContent
  const pointer=(i,type)=>items[i].dispatchEvent(new PointerEvent(type,{pointerType:'mouse'}))
  checks.list=items.length>1&&items.every((b,i)=>+b.parentNode.getAttribute('aria-posinset')===i+1&&label(b)&&hit(b))
  if(items.length<2||!feature)return
  checks.initial=selected(0)
  const arrows=all('.nk-turn button',row)
  controls('turn',arrows)
  arrows[0].click()
  checks.wrapBack=selected(items.length-1)
  arrows[1].click()
  checks.wrapForward=selected(0)
  pointer(1,'pointerenter');pointer(1,'pointerleave')
  await wait(175)
  checks.transit=selected(0)
  pointer(1,'pointerenter')
  await wait(220)
  checks.pointer=selected(1)
  pointer(1,'pointerleave')
  items[1].focus({preventScroll:true})
  move('Home')
  checks.home=selected(0)
  move('ArrowRight')
  checks.next=selected(1)
  if(items.length>5){
    move('ArrowDown')
    checks.down=selected(1+Math.ceil(items.length/2))
    move('ArrowUp')
    checks.up=selected(1)
  }
  move('End')
  checks.end=selected(items.length-1)
  move('ArrowLeft')
  checks.prev=selected(items.length-2)
  const y=box(d('.nk-grid')).top
  const shifts=[]
  for(const [i,b] of items.entries()){
    b.focus({preventScroll:true})
    await wait(30)
    shifts.push(Math.round(Math.abs(y-box(d('.nk-grid')).top)))
    checks['slot'+i]=selected(i)&&feature.scrollWidth<=feature.clientWidth+2&&all('.nk-tools button').every(hit)&&box(feature).bottom<=innerHeight+2
  }
  result.verticalShift=Math.max(...shifts)
  checks.stable=result.verticalShift<=1
  const i=innerWidth===1280?0:Math.min(5,items.length-1)
  items[i].focus({preventScroll:true})
  await wait(440)
  checks.roving=items.filter(b=>b.tabIndex===0).length===1
  checks.art=all('.nk-ranking img').length===items.length+1&&all('.nk-ranking img').every(img=>getComputedStyle(img).objectFit==='contain')
  result.covers=all('.nk-ranking img').filter(img=>img.naturalWidth>0).length
  await openAndClose(items[i])
  checks.position=selected(i)&&document.activeElement===items[i]
  controls('actions',all('.nk-tools button'))
  checks.sheet=hit(d('.nk-print'))
  items[i].blur()
  result.ready=true
}
const detail=async()=>{
  const row=d('.rail.nk-ranking')
  if(!row)return
  scrollToNode(row,Math.round(innerHeight*.18))
  await wait(320)
  const button=all('.nk-contender .hit',row)[innerWidth===1280?0:5]||row.querySelector('.hit')
  button.focus({preventScroll:true})
  button.click()
  d('.close-details')?.click()
  await wait(400)
  checks.fastClose=!d('.nd-transit,.nd-flight,.backdrop .sheet')&&!main.inert&&document.activeElement===button
  const scroll=main.scrollTop
  const facts=row.querySelector('.nk-facts span:last-child')?.textContent
  const format=facts?.split(' · ')[0]
  const year=facts?.match(/\b(?:19|20)\d{2}\b/)?.[0]
  button.click()
  const sheet=d('.sheet[role=dialog]')
  if(!sheet)return
  checks.identity=sheet.dataset.slug===button.dataset.slug&&sheet.getAttribute('aria-label')===button.querySelector('.tile-name').textContent
  checks.focus=main.inert&&d('.close-details')===document.activeElement
  await wait(1400)
  // Al consolidar una edición, la ficha puede volver a montarse con la misma identidad.
  const current=()=>d('.backdrop:not(.closing) .sheet[role=dialog]')
  const jacket=()=>{
    const active=current()
    return active?.querySelector(active.classList.contains('cinema')?'.cinema-print img':'.nd-print img')
  }
  checks.poster=await until(()=>{
    const poster=jacket()
    return visual(poster)&&poster.naturalWidth>0&&getComputedStyle(poster).objectFit==='contain'
  })
  const poster=jacket()
  result.jacket=poster?{live:poster.isConnected,width:poster.naturalWidth,fit:getComputedStyle(poster).objectFit,
    opacity:getComputedStyle(poster).opacity,visible:visual(poster)}:null
  checks.clean=!d('.nd-transit,.nd-flight')&&hit(d('.close-details'))
  const active=current()
  result.origin={initial:sheet.dataset.source,final:active?.dataset.source,scroll,after:main.scrollTop,format,year,title:active?.getAttribute('aria-label'),meta:active?.querySelector('.detail-meta')?.textContent}
  const sameRoute=result.origin.initial===result.origin.final&&active?.dataset.slug===button.dataset.slug
  const equivalent=result.origin.initial!==result.origin.final&&!!year&&!!format&&
    result.origin.meta?.includes(year)&&active?.querySelector('.detail-format')?.textContent===format
  checks.sameEdition=!!active&&active.getAttribute('aria-label')===sheet.getAttribute('aria-label')&&!!(sameRoute||equivalent)
  checks.year=!year||!!result.origin.meta?.includes(year)
  checks.stillFocused=main.inert&&active?.contains(document.activeElement)===true
  checks.keptPosition=Math.abs(scroll-main.scrollTop)<2&&active?.closest('.backdrop')?.scrollTop===0
  checks.bounds=!!active&&box(active).left>=0&&box(active).right<=innerWidth+1
  result.ready=true
}
const news=async()=>{
  if(!d('.releases')){
    document.activeElement?.blur()
    const nav=d('nav [data-route=news]')
    checks.nav=hit(nav)
    nav?.click()
    await until(()=>d('.releases'),5000)
  }
  scrollToNode(null)
  await wait(420)
  const page=d('.releases')
  if(!page)return
  checks.route=!!d('nav [data-route=news][aria-current=page]')&&!d('.nh-quick')
  const tabs=all('.tabs .tab',page)
  if(tabs.find(b=>b.dataset.section==='top')?.matches('[aria-pressed=true]')){
    checks.returnTop=innerWidth===860&&all('.nk-grid .hit').every(hit)&&all('.nk-tools button').every(hit)
    tabs[0].click()
    await wait(390)
  }
  const choices=all('.nl-feature .nl-choice',page)
  result.tabs=tabs.map(n=>n.dataset.section)
  result.choices=choices.length
  checks.feature=choices.length>0
  const heading=()=>page.querySelector('.nl-feature h2')?.textContent.trim()
  if(choices.length){
    controls('feature',choices)
    if(choices.length>1){
      const original=heading()
      const current=choices.find(n=>n.matches('[aria-pressed=true]'))
      current?.focus({preventScroll:true})
      move('ArrowRight')
      await wait(380)
      checks.choice=!!original&&!!heading()&&heading()!==original
      move('ArrowLeft')
      await wait(380)
      checks.returnChoice=heading()===original
    }
    const open=page.querySelector('.nl-feature .nl-open')
    checks.open=hit(open)
    if(checks.open)await openAndClose(open)
  }
  checks.tabs=tabs.length>0
  if(tabs.length>1){
    const tab=tabs.find(n=>n.matches('[aria-pressed=true]'))
    if(tab){
      scrollToNode(tab)
      await wait(150)
      tab.focus({preventScroll:true})
      move('ArrowRight')
      await wait(360)
      checks.tabSwitch=!tab.matches('[aria-pressed=true]')&&document.activeElement.matches('.tab[aria-pressed=true]')
      move('ArrowLeft')
      await wait(360)
      checks.tabReturn=tab.matches('[aria-pressed=true]')
    }else checks.tabSelection=false
  }
  scrollToNode(null)
  await wait(140)
  const previousTabTop=box(tabs[0]).top
  const target=innerWidth===1280&&tabs.find(n=>n.dataset.section==='top')||tabs[0]
  target?.click()
  scrollToNode(null)
  await wait(480)
  result.section=page.querySelector('.tab[aria-pressed=true]')?.dataset.section
  checks.stable=Math.abs(previousTabTop-box(tabs[0]).top)<2
  checks.section=!!result.section&&target.dataset.section===result.section
  checks.cards=await until(()=>page.querySelector('.grid .tile'))
  if(result.section==='top'){
    const ranks=all('.grid .tile',page).map(n=>Number(n.getAttribute('aria-posinset')))
    const y=box(d('.nk-grid')).top
    const shifts=[]
    for(const btn of all('.nk-grid .hit')){
      btn.focus({preventScroll:true})
      shifts.push(Math.round(Math.abs(y-box(d('.nk-grid')).top)))
    }
    result.verticalShift=Math.max(...shifts)
    checks.stableTop=result.verticalShift<=1
    all('.nk-grid .hit')[0].focus({preventScroll:true})
    document.activeElement.blur()
    await wait(480)
    checks.focusedTop=!visual(d('.nl-feature'))&&all('.nk-grid .hit').every(hit)&&all('.nk-tools button').every(hit)
    checks.ranks=ranks.length>0&&ranks.includes(1)&&new Set(ranks).size===ranks.length
  }
  result.ready=true
}
await ({collection,quick,ratings,podium,detail,news})[area]()
checks.width=main.scrollWidth<=main.clientWidth+2
result.privateImages=[...document.images].some(img=>/hentaila|hentai[.]tv/.test(img.currentSrc))
return JSON.stringify(result)
