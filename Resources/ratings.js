;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const platform=NekoPlatforms
  const list=value=>Array.isArray(value)?value:[]
  const id=value=>Number.isSafeInteger(value)&&value>0&&value<10000000?value:0
  const count=n=>Number.isSafeInteger(n)&&n>0&&n<2000000000?n:0
  const sensitive=show=>!platform.safe(show)
  const names={imdb:'IMDb',mal:'MyAnimeList',ani:'AniList',jk:'JKAnime',av:'AnimeAV1',hl:'HentaiLA',ht:'Hentai.tv',tio:'TioAnime'}
  const digits=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{minimumFractionDigits:1,maximumFractionDigits:2})
  const decimal=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{minimumFractionDigits:1,maximumFractionDigits:1})
  const votes=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO')
  function normalize(rating){
    if(!rating||!Number.isFinite(rating.score)||![10,100].includes(rating.scale)||
       rating.score<1||rating.score>rating.scale||rating.votes===0)return null
    return {value:rating.score*10/rating.scale,votes:count(rating.votes)}
  }
  function validCut(show,candidate){
    const a=platform.describe(show),b=platform.describe(candidate)
    return !(a.date&&b.date&&a.date!==b.date||a.kind&&b.kind&&a.kind!==b.kind||
      a.season&&b.season&&a.season!==b.season||a.part&&b.part&&a.part!==b.part)
  }
  function identify(show,entries){
    if(sensitive(show))return null
    const possible=list(entries).filter(row=>(id(row?.id)||id(row?.idMal)&&row?.mal?.id===row.idMal)&&platform.safe(row)&&validCut(show,row)&&
      !(id(show.idMal)&&id(row.idMal)&&row.idMal!==show.idMal))
    if(show.source==='official')return possible.find(row=>id(row.id)&&String(row.id)===String(show.id))||null
    if(id(show.idMal)){
      const exact=possible.filter(row=>row.idMal===show.idMal)
      if(exact.length===1)return exact[0]
    }
    const entry=platform.match(show,possible)
    if(!entry)return null
    const a=platform.describe(show),b=platform.describe(entry)
    if(a.season!==b.season||a.part!==b.part)return null
    if(a.date&&b.date)return entry
    const key=platform.name(show.title).key
    return a.kind&&a.kind===b.kind&&b.names.get(key)===2?entry:null
  }
  function scopeOf(show,entry){
    const target=platform.describe(show),info=platform.describe(entry||show)
    const kind=target.kind||info.kind
    const season=!!(target.season||info.season||target.part||info.part||
      /(?:\d+(?:st|nd|rd|th)?\s+season|\bseason\s*\d+|temporada\s*\d+|(?:parte?|cour)\s*\d+)/i.test(show.title))
    return {movie:kind==='movie',tv:kind==='tv'||kind==='tv_short'||kind==='ona',season}
  }
  function malKey(show,entry,editions){
    if(id(entry?.idMal))return entry.idMal
    if(id(show.idMal))return show.idMal
    const ids=new Set(list(editions).map(row=>id(row.idMal)).filter(Boolean))
    return ids.size===1?[...ids][0]:0
  }
  function summaries(show,{entry=null,editions=[],mal=null,imdb=null}={}){
    const rows=[]
    const {movie,tv,season}=scopeOf(show,entry)
    function add(key,rating,detail='',reference=false){
      const valid=normalize(rating)
      if(valid&&!rows.some(row=>row.key===key))rows.push({key,label:names[key],...valid,detail,reference})
    }
    const series=tv&&imdb?.scope==='series'
    if((movie&&imdb?.scope==='movie'||series)&&/^tt\d{7,12}$/.test(imdb.id)&&count(imdb.votes)){
      const ref=series&&(season||imdb.shared===true)
      add('imdb',imdb,series?uiText('Serie completa'):uiText('Película'),ref)
    }
    const malID=malKey(show,entry,editions)
    const local=[show,...editions].filter(row=>!!row&&sensitive(row)===sensitive(show)&&
      !(malID&&id(row.idMal)&&malID!==row.idMal))
    const mirror=local.find(row=>['av','hl'].includes(row.source)&&normalize(row.rating)&&(row===show||!id(row.idMal)||row.idMal===malID))
    const fromMAL=malID&&mal?.id===malID&&validCut(show,mal)&&count(mal.votes)&&normalize(mal)
    if(fromMAL)add('mal',mal,uiText('Vía Tenrai'))
    else if(mirror)add('mal',mirror.rating,uiText('Vía ')+names[mirror.source])
    if(entry&&!sensitive(show)){
      const total=list(entry.stats?.scoreDistribution).reduce((sum,bin)=>sum+count(bin?.amount),0)
      add('ani',{score:entry.averageScore,scale:100,votes:total||count(entry.votes)||undefined},entry.averageScore+' / 100')
    }
    const localMAL=rows.find(row=>row.key==='mal')
    for(const row of local){
      const key=row.source||'jk'
      if(!['jk','ht','tio'].includes(key))continue
      const value=normalize(row.rating)
      if(!value)continue
      const matches=v=>v&&Math.abs(v.value-value.value)<.0001
      const repeats=key==='jk'&&localMAL&&!value.votes&&(matches(localMAL)||matches(normalize(mirror?.rating)))
      const n=count(row.rating.episodes)
      const note=n?uiText('Media de ')+votes.format(n)+(n===1?uiText(' episodio'):uiText(' episodios')):repeats?uiText('Coincide con ')+(matches(localMAL)?'MyAnimeList':names[mirror.source]):uiText('Ficha del catálogo')
      add(key,row.rating,note,!!repeats)
    }
    const unique=rows.filter(row=>!row.reference)
    const average=unique.length?unique.reduce((sum,row)=>sum+row.value,0)/unique.length:null
    const sample=sensitive(show)?[]:list(entry?.reviews?.nodes).slice(0,8)
      .map(review=>review?.score).filter(n=>Number.isInteger(n)&&n>=0&&n<=100).sort((a,b)=>a-b)
    const middle=Math.floor(sample.length/2)
    const panel=sample.length<3?null:{count:sample.length,
      median:(sample[middle]+sample[Math.floor((sample.length-1)/2)])/20,spread:(sample.at(-1)-sample[0])/10}
    return {rows,average,used:unique.length,panel}
  }
  function create({el,icon,active,discover,online,onChange}){
    const box=el('section','reviews')
    box.hidden=true
    const toggle=el('button','review-toggle')
    toggle.type='button'
    toggle.setAttribute('aria-expanded','false')
    const body=el('div','review-breakdown')
    const inner=el('div','review-inner')
    body.append(inner)
    body.inert=true
    body.setAttribute('aria-hidden','true')
    box.append(toggle,body)
    let current,run=0,timer,busy=false,expanded=false,closed=false
    let data={}
    const live=()=>!closed&&active()
    const valid=n=>n===run&&live()
    function reveal(value){
      expanded=value
      toggle.setAttribute('aria-expanded',String(value))
      body.setAttribute('aria-hidden',String(!value))
      body.inert=!value
      box.classList.toggle('expanded',value)
    }
    toggle.onclick=()=>reveal(!expanded)
    function collapse(){
      if(!expanded)return false
      reveal(false)
      toggle.focus({preventScroll:true})
      return true
    }
    function render(){
      if(!live()||!current)return
      const summary=summaries(current,data)
      const {rows,average,used}=summary
      onChange?.(current,summary)
      box.hidden=!rows.length&&!busy
      box.classList.toggle('querying',busy)
      toggle.setAttribute('aria-busy',String(busy))
      toggle.disabled=!rows.length
      if(!rows.length){
        reveal(false)
        toggle.replaceChildren(icon('fullStar',18),el('span','review-search',uiText('Consultando valoraciones…')))
        toggle.setAttribute('aria-label',uiText('Consultando valoraciones'))
        inner.replaceChildren()
        return
      }
      const label=used>1?uiText('Nota Neko'):used===1?rows.find(r=>!r.reference).label:uiText('IMDb · Serie')
      const value=average??rows[0].value
      const rating=el('span','review-mark')
      const display=used>1?decimal.format(value):digits.format(value)
      const main=el('strong','',display)
      main.append(el('small','',' / 10'))
      rating.append(icon('fullStar',20),main)
      const short=el('span','review-summary')
      const details=document.createDocumentFragment()
      for(const row of rows){
        const text=digits.format(row.value)
        if(rows.length===1||!row.reference||row.key==='imdb'){
          const cell=el('span','review-source')
          cell.dataset.kind=row.key
          cell.append(el('span','',row.label+(row.key==='imdb'&&row.reference?uiText(' · Serie'):'')))
          if(rows.length!==1)cell.append(el('b','',text))
          short.append(cell)
        }
        const line=el('div','review-entry')
        line.dataset.kind=row.key
        const track=el('span','review-scale')
        const bar=el('i')
        bar.style.setProperty('--rating',String(row.value/10))
        track.append(bar)
        track.setAttribute('aria-hidden','true')
        const right=el('span','review-context')
        if(row.votes)right.append(el('span','review-votes',votes.format(row.votes)+(row.votes===1?uiText(' voto'):uiText(' votos'))))
        if(row.detail)right.append(el('span','',row.detail))
        if(row.reference&&row.key==='imdb')right.append(el('span','',uiText('Solo referencia')))
        const score=el('strong','',text)
        score.append(el('small','',' / 10'))
        line.append(el('span','review-name',row.label),track,score,right)
        details.append(line)
      }
      const total=el('span','review-count',rows.length+(rows.length===1?uiText(' fuente'):uiText(' fuentes')))
      const end=el('span','review-arrow')
      end.append(icon('down',15))
      toggle.replaceChildren(rating,short,total,end)
      const title=label+' · '+display+uiText(' de 10')
      toggle.title=title+uiText(' · Comparar valoraciones')
      toggle.setAttribute('aria-label',uiText('Valoraciones. ')+title+'. '+total.textContent+uiText('. Comparar puntuaciones'))
      if(used>1)details.append(el('div','review-note',uiText('Nota Neko · Promedio de ')+used+uiText(' puntuaciones sobre 10, con el mismo peso por fuente.')))
      if(rows.some(row=>row.key==='jk'&&row.reference))details.append(el('div','review-note',uiText('JKAnime repite una nota de MyAnimeList. Solo se cuenta una vez.')))
      if(rows.some(row=>row.key==='imdb')){
        const rawDate=data.imdb.date
        const stamp=/^\d{4}-\d\d-\d\d$/.test(rawDate)?new Date(rawDate+'T00:00:00Z'):null
        const date=stamp&&Number.isFinite(stamp.getTime())&&stamp.toISOString().slice(0,10)===rawDate?
          ' · '+stamp.toLocaleDateString(globalThis.NekoLocale?.english?'en-US':'es-CO',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}):''
        details.append(el('div','review-credit','Information courtesy of IMDb (https://www.imdb.com).'+date))
      }
      inner.replaceChildren(details)
    }
    async function fetchRatings(n){
      if(!valid(n))return
      let entry
      try{entry=identify(current,await discover(current))}catch{}
      if(!valid(n))return
      data.entry=entry
      render()
      await enrich(n)
    }
    async function enrich(n){
      if(!valid(n))return
      const {entry}=data
      const anilist=id(entry?.id),mal=malKey(current,entry,data.editions)
      data.requestedMal=mal
      const {movie,tv}=scopeOf(current,entry)
      const jobs=[]
      const ask=async provider=>{
        try{
          const raw=await window.webkit.messageHandlers.ratings.postMessage(JSON.stringify({provider,anilist,mal,movie}))
          if(valid(n)){
            data[provider]=JSON.parse(raw)
            render()
          }
        }catch{}
      }
      if(mal)jobs.push(ask('mal'))
      if((anilist||mal)&&(movie||tv))jobs.push(ask('imdb'))
      await Promise.allSettled(jobs)
      if(valid(n)){
        if(!mal&&malKey(current,entry,data.editions))return enrich(n)
        busy=false
        render()
      }
    }
    function load(show){
      const n=++run
      clearTimeout(timer)
      current=show
      data={editions:[]}
      busy=!!(online&&!sensitive(show)&&show.title)
      render()
      if(busy)timer=setTimeout(()=>fetchRatings(n),210)
    }
    function include(editions){
      if(!current||!live())return
      data.editions=list(editions).filter(row=>Catalog.equivalent(current,row)&&validCut(current,row))
      render()
      if(online&&!busy&&!sensitive(current)&&!data.requestedMal&&malKey(current,data.entry,data.editions)){
        busy=true
        enrich(run)
      }
    }
    return {box,load,include,collapse,summary:()=>current?summaries(current,data):null,destroy(){closed=true;clearTimeout(timer)}}
  }
  globalThis.NekoRatings={identify,summaries,create,names:Object.freeze(names)}
})()
