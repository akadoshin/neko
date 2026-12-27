;(() => {
  'use strict'

  const root='https://hentai.tv'
  const invalid=()=>new Error('No se pudo leer el contenido de Hentai.tv.')
  const text=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):''
  const normal=value=>text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[_-]+/g,' ')
  const validSlug=value=>typeof value==='string' && /^[a-z0-9][a-z0-9_-]{0,290}$/.test(value)
  const validID=value=>typeof value==='string' && /^[a-z0-9]{1,64}$/.test(value)
  const positive=value=>/^[1-9]\d{0,4}$/.test(String(value))
  const array=x=>Array.isArray(x)?x:[]
  const excluded=/\b(?:\w*shouta\w*|\w*shota\w*|\w*loli\w*|petit\w*|teen\w*|child\w*|\w*school\w*|underage|minors?|kids?|young\w*|youth\w*|boys?|girls?|daughter\w*|sons?|brother\w*|sister\w*|parent\w*|father\w*|mother\w*|step(?:mother|father|son|daughter|brother|sister)|family|niece\w*|nephew\w*|tutor\w*|teacher\w*|student\w*|pupil\w*|nursery|uniform\w*|kindergarten|campus|adolesce\w*|juvenile\w*|preteen\w*|infant\w*|freshm[ae]n|sophomore\w*|classmate\w*|age gap|joshi\s*kousei|koukousei|shougakusei|chuugakusei|jk|jc|js|escolar\w*|colegial\w*|colegio|escuela|instituto|guarderia|secundaria|primaria|preparatoria|bachiller\w*|infan\w*|nin[oa]s?|ninez|preescolar\w*|alumn\w*|estudiant\w*|pupil[oa]s?|profesor\w*|menor(?:es)?)\b|\b(?:\d|1[0-7])\s*(?:anos?(?: de edad)?|years? old|y\.?o\.?|sai)\b|\b(?:aged?|age of)\s*(?:\d|1[0-7])\b/
  const adult=/\b(?:adults?|married|wives|wife|husbands?|marital|wedding|marriage|divorced|widow(?:er)?s?|office (?:worker|lady|ladies|employee)s?|co ?workers?|businesswom[ae]n|employee\w*|workplace|salarym[ae]n|boss|nurses?|doctors?|hitozuma|kaishain|shachiku|tsuma|(?:1[89]|[2-9]\d) (?:years? old|sai|anos?))\b/
  const describe=x=>normal([x.title,x.slug,x.titleSlug,x.description,...array(x.tags)].map(text).join(' '))
  const picture=path=>typeof path==='string' && /^\/uploads\/(?:[a-zA-Z0-9_-]+\/)+[a-zA-Z0-9_.-]+\.(?:webp|jpe?g|png)$/i.test(path)?root+path:''
  const playable=x=>typeof x?.embedUrl==='string' && /^https:\/\/nhplayer\.com\/v\/[a-zA-Z0-9_-]{1,180}\/?$/.test(x.embedUrl)
  const labels={romance:'Romance',comedy:'Comedia',drama:'Drama',fantasy:'Fantasía','office lady':'Oficina',married:'Matrimonio',nurse:'Enfermería'}
  const filters=()=>{
    const pairs=rows=>[{value:'',label:''},...rows]
    return {
      letra:pairs([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(value=>({value,label:value}))),
      fecha:pairs(Array.from({length:new Date().getFullYear()-1979},(_,i)=>String(new Date().getFullYear()-i)).map(value=>({value,label:value}))),
      genero:pairs(Object.entries(labels).map(([name,label])=>({value:name.replace(/ /g,'-'),label})))
    }
  }

  function readPage(html){
    const chunks=[]
    for(const script of html.matchAll(/<script\b[^>]*>self\.__next_f\.push\((.*?)\)<\/script>/gs)){
      try{
        const packet=JSON.parse(script[1])
        if(packet?.[0]===1&&typeof packet[1]==='string')chunks.push(packet[1])
      }catch{}
    }
    const rows=[]
    let browse=null
    function read(value,depth=0){
      if(!value||typeof value!=='object'||depth>60)return
      if(value.v?.titleSlug)rows.push(value.v)
      if(Array.isArray(value.items))rows.push(...value.items.filter(row=>row?.titleSlug))
      if(Array.isArray(value.initialVideos)&&value.initialFilters)browse=value
      for(const child of Object.values(value))read(child,depth+1)
    }
    for(const line of chunks.join('').split('\n')){
      const marker=/^[\da-f]+:(?=\[|\{)/i.exec(line)
      if(!marker)continue
      try{read(JSON.parse(line.slice(marker[0].length)))}catch{}
    }
    return {rows,browse}
  }

  function group(rows){
    const rejected=new Set()
    const shows=new Map()
    for(const row of rows){
      if(!validSlug(row?.titleSlug))continue
      const slug=row.titleSlug
      const summary=describe(row)
      if(excluded.test(summary)){rejected.add(slug);continue}
      if(!validSlug(row.slug)||!validID(row.id)||!validID(row.titleId)||!positive(row.ep)||
          !playable(row)||!text(row.title)||!Array.isArray(row.tags)||!text(row.description)||
          row.description.startsWith('$')||!adult.test(summary))continue
      if(!shows.has(slug))shows.set(slug,[])
      const entries=shows.get(slug)
      if(entries.length&&entries[0].titleId!==row.titleId){rejected.add(slug);continue}
      if(!entries.some(x=>String(x.ep)===String(row.ep)))entries.push(row)
    }
    for(const slug of rejected)shows.delete(slug)
    for(const entries of shows.values())entries.sort((a,b)=>a.ep-b.ep)
    return shows
  }

  async function available(rows,verifySingle=false){
    const groups=[...group(rows).values()]
    let requests=0
    const results=await Promise.all(groups.map(async entries=>{
      if(entries[0].ep===1 && !(verifySingle&&groups.length===1))return entries
      if(++requests>4)return null
      try{
        const verified=await detail(entries[0].titleSlug)
        const matching=entries.filter(row=>verified.some(ep=>ep.id===row.id&&ep.ep===row.ep&&ep.titleId===row.titleId))
        return matching.length?matching:null
      }catch{return null}
    }))
    return results.filter(Boolean)
  }

  function card(row,wide=false){
    const poster=picture(row.cover)
    const genres=[...new Set(row.tags.map(tag=>labels[normal(tag)]).filter(name=>typeof name==='string'))]
    const year=/^(?:19|20)\d{2}$/.test(String(row.year))?String(row.year):''
    const duration=/^\d{1,3}:[0-5]\d$/.test(row.duration)?String(parseInt(row.duration,10))+' min':''
    return {source:'ht',title:text(row.title),slug:row.titleSlug,id:row.titleId,poster,
      image:(wide&&picture(row.backdrop))||poster,summary:text(row.description),number:'',type:'',genres,year,duration,status:'',
      externalURL:root+'/series/'+row.titleSlug}
  }

  function episodeCard(rows,index){
    const row=rows[index]
    return {...card(row),number:String(row.ep),episodeId:row.id,
      image:picture(row.thumb)||picture(row.cover),total:rows.length,
      prev:index>0?String(rows[index-1].ep):'',next:index+1<rows.length?String(rows[index+1].ep):'',
      date:text(row.releasedAt).slice(0,10),externalURL:root+'/hentai/'+row.slug}
  }

  async function home(){
    const {rows}=readPage(await globalThis.getHTText('/'))
    if(!rows.length)throw invalid()
    const shows=await available(rows)
    const latest=shows.flatMap(entries=>entries.map((_,i)=>episodeCard(entries,i))).sort((a,b)=>b.date.localeCompare(a.date))
    return {featured:shows.map(entries=>card(entries[0],true)),recent:shows.map(entries=>card(entries[0])),latest,top:[],donghua:[],ovas:[]}
  }

  async function list(params={}){
    const q=text(params.q).slice(0,160)
    const p=positive(params.p)?Number(params.p):1
    const empty={page:1,pages:1,items:[],filters:filters()}
    if(params.estado||params.tipo||params.filtro||params.orden||p>9999)return empty
    let rows,page=1,pages=1
    if(q){
      if(p>1||excluded.test(normal(q)))return empty
      const result=JSON.parse(await globalThis.getHTText('/api/search?'+new URLSearchParams({q,limit:'40'})))
      if(!Array.isArray(result?.videos))throw invalid()
      rows=result.videos
    }else{
      const {browse}=readPage(await globalThis.getHTText('/browse'+(p>1?'?page='+p:'')))
      if(!browse||!positive(browse.initialPages)||!positive(browse.initialFilters.page))throw invalid()
      rows=browse.initialVideos
      pages=Math.min(9999,Number(browse.initialPages))
      page=Math.min(pages,Number(browse.initialFilters.page))
    }
    const items=(await available(rows,!!q)).map(entries=>card(entries[0])).filter(item=>
      (!params.letra||normal(item.title).startsWith(normal(params.letra)))&&
      (!params.fecha||item.year===String(params.fecha))&&
      (!params.genero||item.genres.includes(labels[normal(params.genero)])))
    return {items,page,pages,filters:filters()}
  }

  const cache=new Map()
  function detail(slug){
    if(!validSlug(slug))throw invalid()
    const now=Date.now(),old=cache.get(slug)
    if(old?.until>now)return old.request
    const request=Promise.resolve().then(async()=>{
      const {rows}=readPage(await globalThis.getHTText('/series/'+slug))
      const entries=group(rows).get(slug)
      if(!entries?.length)throw invalid()
      return entries
    }).catch(error=>{
      if(cache.get(slug)?.request===request)cache.delete(slug)
      throw error
    })
    cache.set(slug,{request,until:now+120000})
    if(cache.size>32)cache.delete(cache.keys().next().value)
    return request
  }
  async function series(slug){
    const rows=await detail(slug)
    const entries=rows.map(row=>({source:'ht',id:row.id,number:String(row.ep)}))
    const show={...card(rows[0]),entries,total:entries.length,related:[]}
    const scores=rows.map(row=>row.rating).filter(n=>Number.isFinite(n)&&n>=1&&n<=10)
    if(scores.length)show.rating={score:scores.reduce((a,b)=>a+b,0)/scores.length,scale:10,episodes:scores.length}
    return show
  }
  async function episodes(show,page=1){
    const rows=await detail(show?.slug)
    if(rows[0].titleId!==show.id)throw invalid()
    const start=(positive(page)?Number(page)-1:0)*16
    return {items:rows.slice(start,start+16).map((_,index)=>episodeCard(rows,start+index)),total:rows.length,pages:Math.ceil(rows.length/16)}
  }
  async function episode(slug,number){
    if(!positive(number))throw invalid()
    const rows=await detail(slug)
    const index=rows.findIndex(row=>String(row.ep)===String(number))
    if(index<0)throw invalid()
    const row=rows[index]
    const language=({raw:'RAW',sub:'SUB',english:'EN'})[normal(row.language)]||'Original'
    return {...episodeCard(rows,index),embeds:{[language]:[{server:'NHPlayer',url:row.embedUrl}]}}
  }

  globalThis.HTCatalog={home,list,series,episodes,episode,clear:()=>cache.clear()}
})()
