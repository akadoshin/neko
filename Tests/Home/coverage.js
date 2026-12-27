// Observar el plan entregado al mismo renderizador, sin tocar datos ni resultados.
// indexOfCard confirma las posiciones de las fichas sin descargar toda la fila.
const api=globalThis.NekoHome
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const root=d('.homepage')
const main=d('#main')
const all=(selector,node=root)=>[...node.querySelectorAll(selector)]
const tabs=()=>all('.nh-scope')
const available=tabs().map(row=>row.textContent.trim())
const entries=[]
const identity=r=>(r.source||'jk')+':'+r.slug
const valid=r=>NekoShortlist.safe(r)&&!['ht','hl','official'].includes(r.source)
const selection=plan=>[...plan.slides,...(plan.collection?.cards||[]),...plan.shelves.flatMap(s=>s.cards)]
const scrollToTop=()=>main.scrollTo({top:0,behavior:'instant'})
const leftInView=(node,box)=>{
  const r=node.getBoundingClientRect(),b=box.getBoundingClientRect()
  return r.left>=b.left-2&&r.right<=b.right+2
}
let plan,preview,request
globalThis.NekoHome={...api,
  prepare(input){request=input;return api.prepare(input)},
  compose(...args){plan=api.compose(...args);return plan}
}
try{
  const steps=[...available.keys()]
  const inspect=available[1]==='Música'&&available[2]==='Deportes'?2:Math.min(1,steps.length-1)
  // Termina en un género para documentar su primera fila en una captura adicional.
  steps.sort((i,j)=>Number(i===inspect)-Number(j===inspect))
  for(const i of steps){
    const label=available[i]
    const button=tabs().find(t=>t.textContent.trim()===label)
    if(!button){entries.push({label,missing:true});continue}
    button.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
    const reachable=leftInView(button,button.parentElement)
    scrollToTop()
    plan=null
    const start=performance.now()
    button.click()
    const drawMs=Math.round(performance.now()-start)
    await wait(45)
    for(let j=0;root.dataset.engine==='pending'&&j<390;j++)await wait(60)
    if(!plan){entries.push({label,missing:true});continue}
    const settleMs=Math.round(performance.now()-start)
    const shown=d('.nh-scope[aria-pressed=true]')
    const shelves=all('.nh-shelf')
    const cards=plan.shelves.flatMap(s=>s.cards)
    const allPicks=selection(plan)
    const collection=plan.collection?.cards||[]
    const triptych=all('.nh-collection .nh-pick')
    const validPicks=allPicks.filter(valid)
    const ids=validPicks.map(identity)
    const positions=plan.shelves.every((s,k)=>{
      const lane=shelves[k],strip=lane?.querySelector('.strip')
      return strip?.children.length===s.cards.length&&s.cards.every((card,j)=>strip.indexOfCard(card)===j)
    })
    const genres={}
    for(const item of validPicks){
      for(const g of NekoShortlist.genres(item))genres[g]=(genres[g]||0)+1
    }
    const family=r=>NekoShortlist.family(r).replace(/\s+[2-9]$/,'')
    const row={label:i?label:'',scope:plan.scope,reachable,drawMs,settleMs,engine:root.dataset.engine,
      missingFeeds:request?.home?.missing||[],candidates:plan.items.length,
      focus:shown===document.activeElement,active:shown?.textContent.trim()===label,
      visible:!!shown&&leftInView(shown,shown.parentElement),
      header:root.querySelector('.slide:not(.out)')?.dataset.slug===plan.slides[0]?.slug,
      positions:positions&&shelves.length===plan.shelves.length&&collection.length===triptych.length&&
        collection.every((card,index)=>card.slug===triptych[index].dataset.slug),
      browseButton:!!shelves[0]?.querySelector('.nh-all'),
      refreshButton:!!d('.nh-refresh'),
      public:allPicks.length===validPicks.length,genres,
      unique:new Set(ids).size,families:new Set(validPicks.map(family)).size,ids,
      series:validPicks.filter(r=>NekoTaste.format(r)==='series').length,
      slides:plan.slides.length,collection:collection.length,cards:cards.length,sizes:plan.shelves.map(s=>s.cards.length),
      overflow:Math.max(0,main.scrollWidth-main.clientWidth)}
    // Ejercicio adicional de degradación del plan. No se sustituye la llamada real
    // al catálogo ni se usa el plan de control para dibujar la vista.
    if(request&&i===inspect){
      const local=api.compose(api.prepare({...request,state:{...request.state,assistantAI:false},
        home:{missing:['jk','tio','av','yt','hl','ht'],directorySources:['jk','av','tio'],localOnly:true},regional:[],trends:[],recent:[]}))
      const choices=selection(local)
      row.noFeeds={scope:local.scope,count:choices.length,candidates:local.items.length,
        matched:choices.filter(item=>NekoShortlist.genres(item).includes(label)).length,
        local:!local.input,public:choices.every(valid)}
    }
    entries.push(row)
    if(i!==inspect||!shelves.length)continue
    const el=shelves[0],strip=el.querySelector('.strip')
    const lastIndex=strip.children.length-1
    const scroll=()=>{
      main.scrollTo({top:el.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop-85,behavior:'instant'})
    }
    scroll()
    await wait(400)
    const first=strip.querySelector('.tile .hit')
    if(!first)continue
    first.focus({preventScroll:true})
    const move=async key=>{
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
      await wait(470)
      const target=document.activeElement?.closest('.tile')
      return target&&leftInView(target,strip)?Number(target.dataset.railIndex):-1
    }
    const atEnd=await move('End')
    const end=strip.scrollLeft
    const atStart=await move('Home')
    row.navigation={atEnd:atEnd===lastIndex,back:atStart===0,visible:el.getBoundingClientRect().top>0&&el.getBoundingClientRect().top<innerHeight,
      horizontal:strip.scrollWidth-strip.clientWidth<=2||end>0&&strip.scrollLeft<2,
      lazy:lastIndex<12||all('.tile',strip).length<strip.children.length}
    document.activeElement?.blur()
    await wait(300)
    row.loaded=all('.tile img.shown',strip).length
    const shownImage=el.querySelector('.tile img.shown')
    row.fit=!!shownImage&&getComputedStyle(shownImage).objectFit
    preview=label
    const more=el.querySelector('.nh-all')
    if(more){
      const scrollTop=main.scrollTop
      more.click()
      for(let j=0;j<150&&!d('.discovery')?.local?.length;j++)await wait(40)
      const rows=d('.discovery')?.local||[]
      const chips=all('.ne-chip',document).map(n=>n.innerText.trim())
      const loaded=all('.discovery .grid .hit',document).length
      row.more={chips,count:rows.length,loaded,
        unique:new Set(rows.map(identity)).size,matched:rows.filter(r=>NekoShortlist.genres(r).includes(label)).length,
        excluded:rows.filter(r=>NekoShortlist.genres(r).some(g=>request.state.avoidGenres.includes(g))||
          request.state.dislikes.some(hide=>identity(hide)===identity(r))).length,
        genreFilter:chips.some(s=>s.includes(label)),privateImages:[...document.images].some(img=>/hentaila|hentai[.]tv/.test(img.currentSrc))}
      if(!d('.homepage'))nekoCommand('back')
      for(let j=0;j<140&&!d('.homepage');j++)await wait(40)
      await wait(220)
      row.more.restored=d('.nh-scope[aria-pressed=true]')?.textContent.trim()===label
      row.more.scrollRestored=Math.abs(main.scrollTop-scrollTop)<6
    }
    const refresh=d('.nh-refresh')
    if(refresh&&innerWidth===860){
      scrollToTop()
      const old=new Set(ids)
      plan=null
      refresh.click()
      await wait(150)
      for(let j=0;d('.homepage')?.dataset.engine==='pending'&&j<390;j++)await wait(60)
      const picks=plan?selection(plan):[]
      row.rotation={count:picks.length,replaced:picks.filter(item=>!old.has(identity(item))).length,
        active:plan?.scope===label,matched:picks.every(r=>NekoShortlist.genres(r).includes(label)),
        unique:new Set(picks.map(identity)).size,public:picks.every(valid),
        rendered:d('.slide:not(.out)')?.dataset.slug===plan?.slides[0]?.slug}
      await wait(120)
    }
    const fresh=d('.nh-shelf')
    if(fresh){
      main.scrollTo({top:fresh.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop-144,behavior:'instant'})
      await wait(580)
      for(let i=0;i<50&&d('#notice.visible');i++)await wait(50)
      await wait(180)
    }
  }
}finally{
  globalThis.NekoHome=api
}
return JSON.stringify({entries,available,preview,privateImages:[...document.images].some(img=>/hentaila|hentai[.]tv/.test(img.currentSrc))})
