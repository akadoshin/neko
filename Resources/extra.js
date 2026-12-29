;(() => {
  'use strict'
  const text = value => typeof value==='string' ? value.trim().replace(/\s+/g,' ') : ''
  const array = value => Array.isArray(value) ? value : []
  const positive = value => /^[1-9]\d{0,9}$/.test(String(value))
  const valid = slug => typeof slug==='string' && /^[a-z\d][a-z\d_-]{0,290}$/i.test(slug)
  const num = n => /^\d{1,5}(?:\.\d+)?$/.test(String(n)) ? String(n) : ''
  const year = value => text(value).match(/^(?:19|20)\d{2}/)?.[0] || ''
  const error = source => new Error('No se pudo leer el contenido de '+(source==='av'?'AnimeAV1':'TioAnime')+'.')
  const rootAV='https://cdn.animeav1.com/'
  const rootTio='https://tioanime.com'
  const formats = [
    ['animes','Animes','tv-anime','0'], ['peliculas','Películas','pelicula','1'],
    ['ovas','OVAs','ova','2'], ['especiales','Especiales','especial','3'], ['onas','ONAs','ona','']
  ]
  const states = [['emision','En emisión','1'],['finalizados','Finalizado','2'],['estrenos','Por estrenar','3']]
  const options = pairs => [{value:'',label:''},...pairs.map(([value,label])=>({value,label}))]
  const years = (min,max) => {
    const list=[]
    if(Number.isInteger(+min)&&+min>=1900&&Number.isInteger(+max)&&+max<=2099){
      for(let i=+max;i>=+min;i--)list.push([String(i),String(i)])
    }
    return options(list)
  }
  const empty = () => ({items:[],page:1,pages:0})
  function query(source,params){
    const av=source==='av', qs=new URLSearchParams()
    if(params.orden||params.filtro||(av && params.estado)||(!av && params.letra))return null
    if(text(params.q))qs.set(av?'search':'q',text(params.q).slice(0,160))
    if(params.tipo){
      const code=formats.find(row=>row[0]===params.tipo)?.[av?2:3]
      if(!code)return null
      qs.set(av?'category':'type[]',code)
    }
    if(params.genero){
      if(!valid(params.genero))return null
      qs.set(av?'genre':'genero[]',params.genero)
    }
    if(params.fecha){
      if(!/^(19|20)\d{2}$/.test(params.fecha))return null
      if(av){
        qs.set('minYear',params.fecha)
        qs.set('maxYear',params.fecha)
      }else qs.set('year',params.fecha+','+(+params.fecha+1))
    }
    if(params.estado){
      const code=states.find(row=>row[0]===params.estado)?.[2]
      if(!code)return null
      qs.set('status',code)
    }
    if(params.letra){
      if(!/^[A-Z]$/.test(params.letra))return null
      qs.set('letter',params.letra)
    }
    if(positive(params.p)&&Number(params.p)>1)qs.set(av?'page':'p',String(params.p))
    return (av?'/catalogo':'/directorio')+(qs.size?'?'+qs:'')
  }
  function details(show,rows,related){
    if(!show||!Array.isArray(rows))throw error(show?.source)
    const seen=new Set()
    const entries=[]
    for(const row of rows){
      const number=num(row?.number)
      if(!number||seen.has(number)||(show.source==='av'&&!positive(row?.id)))continue
      seen.add(number)
      entries.push({source:show.source,number,id:String(row.id)})
    }
    entries.sort((a,b)=>Number(a.number)-Number(b.number))
    return {...show,entries,total:entries.length,related:related.filter(row=>row&&row.slug!==show.slug)}
  }
  function episodeCard(show,index){
    const {source,slug,title,id,poster,total,entries}=show
    const current=entries[index]
    if(!current)throw error(source)
    const number=current.number
    const image=source==='av'?rootAV+'screenshots/'+id+'/'+number+'.jpg':show.image
    return {source,slug,title,id,poster,total,number,image,type:show.type,year:show.year,episodeId:current.id,prev:entries[index-1]?.number||'',next:entries[index+1]?.number||''}
  }
  const pagesFor = series => async (show,page=1,load=series) => {
    const current=await load(show?.slug)
    if(String(show.id)!==current.id)throw error(current.source)
    const start=(positive(page)?Number(page)-1:0)*16
    return {items:current.entries.slice(start,start+16).map((_,i)=>episodeCard(current,start+i)),
      total:current.total,pages:Math.max(1,Math.ceil(current.total/16))}
  }
  function embeds(source,groups){
    const result={}
    for(const lang of ['SUB','DUB','LAT']){
      const entries=[],seen=new Set()
      for(const row of array(groups?.[lang])){
        const server=text(row?.server).slice(0,36)
        if(!server||typeof row?.url!=='string'||row.url.length>1024)continue
        try{
          const url=new URL(row.url)
          if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||seen.has(url.href))continue
          const route=url.hostname==='ok.ru'?/^\/videoembed\/\d+\/?$/:/^\/(?:play\/|embed\/|embed-|e\/)[a-z0-9._-]+\/?$/i
          if(!globalThis.nekoHosts?.includes(url.hostname)||!route.test(url.pathname))continue
          seen.add(url.href)
          entries.push({server,url:url.href})
        }catch{}
      }
      if(entries.length)result[lang]=entries
    }
    if(!Object.keys(result).length)throw error(source)
    return result
  }

  async function avData(path){
    const html=await globalThis.getExtraText('av',path)
    try{return globalThis.HLCatalog.payload(html)}
    catch{throw error('av')}
  }
  function avCard(row,wide=false){
    if(!valid(row?.slug)||!positive(row?.id)||!text(row?.title))return null
    const poster=rootAV+'covers/'+row.id+'.jpg'
    const type=text(row.category?.name)||['','TV','Película','OVA','Especial','ONA'][row.categoryId]||''
    const alternate=[row.aka?.['es-419'],row.aka?.['en-us']].map(text).find(name=>name&&name!==text(row.title)&&name.length<=220)
    return {source:'av',slug:row.slug,id:String(row.id),title:text(row.title),poster,
      ...((row.mature===true||row.isAdult===true||row.adult===true)&&{isAdult:true}),
      ...globalThis.HLCatalog.malFields?.(row),
      ...(alternate&&{originalTitle:alternate}),
      ...(positive(row.episodesCount)&&{total:Number(row.episodesCount)}),
      image:wide?rootAV+'backdrops/'+row.id+'.jpg':poster,summary:text(row.synopsis),number:'',
      premiereDate:text(row.startDate),year:year(row.startDate),type:type==='TV Anime'?'TV':type,
      synonyms:Object.values(row.aka||{}).map(text).filter(Boolean).slice(0,12),
      genres:array(row.genres).map(g=>text(g?.name)).filter(Boolean),duration:positive(row.runtime)?row.runtime+' min':'',
      status:row.status===0?'Finalizado':row.status===2?'En emisión':''}
  }
  async function avHome(){
    const d=await avData('/')
    const featured=array(d.featured).map(row=>avCard(row,true)).filter(Boolean)
    const recent=array(d.latestMedia).map(row=>avCard(row)).filter(Boolean)
    const latest=[]
    for(const ep of array(d.latestEpisodes)){
      const row=avCard(ep?.media),number=num(ep?.number)
      if(!row||!number||!positive(ep.id))continue
      latest.push({...row,number,episodeId:String(ep.id),date:text(ep.publishedAt||ep.createdAt).slice(0,10),
        image:rootAV+'screenshots/'+row.id+'/'+number+'.jpg'})
    }
    if(!latest.length&&!recent.length&&!featured.length)throw error('av')
    return {featured,latest,recent,top:[],donghua:[],ovas:[]}
  }
  async function avList(params={}){
    const path=query('av',params)
    if(!path)return empty()
    const d=await avData(path)
    if(!Array.isArray(d.results)||!d.pagination)throw error('av')
    const {currentPage,totalPages}=d.pagination
    const genres=Object.values(d.genresIdsMap||{}).filter(g=>valid(g?.slug)&&text(g.name)).map(g=>[g.slug,text(g.name)])
    const filters={tipo:options(formats),genero:options(genres),fecha:years(...array(d.years).slice(0,2)),
      letra:options([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l=>[l,l]))}
    return {items:d.results.map(row=>avCard(row)).filter(Boolean),filters,
      page:positive(currentPage)?+currentPage:1,pages:positive(totalPages)?Math.min(+totalPages,1000):1}
  }
  function avDetails(raw,slug){
    const card=avCard(raw,true)
    if(!card||card.slug!==slug)throw error('av')
    return details(card,raw.episodes,array(raw.relations).map(row=>avCard(row?.destination)))
  }
  async function avSeries(slug){
    if(!valid(slug))throw error('av')
    return avDetails((await avData('/media/'+slug)).media,slug)
  }
  async function avEpisode(slug,number){
    const n=num(number)
    if(!valid(slug)||!n)throw error('av')
    const d=await avData('/media/'+slug+'/'+n)
    const show=avDetails(d.media,slug)
    const row=episodeCard(show,show.entries.findIndex(ep=>ep.number===n))
    if(String(d.episode?.mediaId)!==show.id||num(d.episode.number)!==n||String(d.episode.id)!==row.episodeId)throw error('av')
    return {...row,embeds:embeds('av',d.embeds)}
  }
  globalThis.AVCatalog={home:avHome,list:avList,series:avSeries,episodes:pagesFor(avSeries),episode:avEpisode}

  const nodes=(doc,selector)=>Array.from(doc.querySelectorAll(selector))
  const attr=(doc,selector,key)=>text(doc.querySelector(selector)?.getAttribute(key))
  const label=(doc,selector)=>text(doc.querySelector(selector)?.textContent)
  const tioPoster=id=>rootTio+'/uploads/portadas/'+id+'.jpg'
  async function tioPage(path){
    const html=await globalThis.getExtraText('tio',path)
    const page=new DOMParser().parseFromString('','text/html')
    const template=page.createElement('template')
    template.innerHTML=html
    return template.content
  }
  function tioArray(doc,name){
    const matcher=new RegExp('^\\s*var\\s+'+name+'\\s*=\\s*(\\[[^\\n\\r]+\\])\\s*;','m')
    for(const script of nodes(doc,'script:not([src])')){
      const value=script.textContent.match(matcher)?.[1]
      if(value){
        const list=JSON.parse(value)
        if(Array.isArray(list))return list
      }
    }
    throw error('tio')
  }
  function tioCards(doc,selector,episode=false){
    const rows=[]
    for(const node of nodes(doc,selector)){
      const id=attr(node,'img','src').match(/^\/uploads\/(?:thumbs|portadas)\/([1-9]\d{0,9})\.jpg$/)?.[1]
      const href=attr(node,'a','href')
      const match=href.match(episode?/^\/ver\/(.+)-(\d+(?:\.\d+)?)$/:/^\/anime\/(.+)$/)
      const slug=match?.[1],number=num(match?.[2])
      let title=label(node,'.title')
      if(episode&&title.endsWith(' '+number))title=title.slice(0,-number.length-1).trim()
      if(!id||!valid(slug)||!title||(episode&&!number))continue
      const poster=tioPoster(id)
      rows.push({source:'tio',slug,id,title,poster,number,summary:label(node,'.description'),genres:nodes(node,'.genres a').map(a=>text(a.textContent)),
        year:year(label(node,'.year')),status:'',type:label(node,'.anime-type-peli'),
        image:episode?rootTio+'/uploads/thumbs/'+id+'.jpg':poster})
    }
    return rows
  }
  async function tioHome(){
    const doc=await tioPage('/')
    const latest=tioCards(doc,'article.episode',true)
    const recent=tioCards(doc,'article.anime:not(.media)')
    const featured=tioCards(doc,'article.anime.media').map(row=>({...row,image:rootTio+'/uploads/fondos/'+row.id+'.jpg'}))
    if(!latest.length&&!recent.length&&!featured.length)throw error('tio')
    return {featured,latest,recent,top:[],donghua:[],ovas:[]}
  }
  async function tioList(params={}){
    const path=query('tio',params)
    if(!path)return empty()
    const doc=await tioPage(path)
    if(!doc.querySelector('main .animes'))throw error('tio')
    const items=tioCards(doc,'main article.anime')
    const page=Number(label(doc,'.pagination .active'))||1
    const pages=Math.max(page,...nodes(doc,'.pagination .page-link').map(node=>Number(text(node.textContent))||0))
    if(!Number.isSafeInteger(pages)||pages>1000||!positive(page))throw error('tio')
    const genres=nodes(doc,'#genero option').map(option=>[option.getAttribute('value'),text(option.textContent)])
      .filter(([value,name])=>valid(value)&&name)
    const filters={genero:options(genres),tipo:options(formats.filter(row=>row[3])),estado:options(states),fecha:years(1960,new Date().getFullYear())}
    return {items,page,pages,filters}
  }
  async function tioSeries(slug){
    if(!valid(slug))throw error('tio')
    const doc=await tioPage('/anime/'+slug)
    const [rawId,key]=tioArray(doc,'anime_info')
    const id=String(rawId),title=label(doc,'.anime-single h1')
    if(!positive(id)||slug!==key||!title)throw error('tio')
    const value=label(doc,'.anime-single .sinopsis')
    const summary=value.includes('&')?new DOMParser().parseFromString(value.replace(/</g,'&lt;'),'text/html').body.textContent:value
    const poster=tioPoster(id)
    const card={source:'tio',id,slug,title,summary,poster,number:'',image:rootTio+'/uploads/fondos/'+id+'.jpg',
      year:year(label(doc,'.anime-single .year')),type:label(doc,'.anime-single .anime-type-peli'),
      status:label(doc,'.anime-single .status'),genres:nodes(doc,'.anime-single .genres a').map(a=>text(a.textContent))}
    const refs=new Set()
    for(const script of nodes(doc,'script:not([src])')){
      if(!/\bfunction\s+jikan\s*\(/.test(script.textContent))continue
      const request=/\bfetch\(\s*(['"])https:\/\/api\.jikan\.moe\/v4\/anime\/([1-9]\d{0,7})\1\s*\)/g
      for(const match of script.textContent.matchAll(request))refs.add(Number(match[2]))
    }
    if(refs.size===1)card.idMal=[...refs][0]
    return details(card,tioArray(doc,'episodes').map(number=>({number,id:number})),tioCards(doc,'.sidebar article.anime'))
  }
  async function tioEpisode(slug,number){
    const n=num(number)
    if(!valid(slug)||!n)throw error('tio')
    const path='/ver/'+slug+'-'+n
    const [show,doc]=await Promise.all([tioSeries(slug),tioPage(path)])
    if(attr(doc,'meta[property="og:url"]','content')!==rootTio+path||attr(doc,'.episodes-nav a[href^="/anime/"]','href')!=='/anime/'+slug)throw error('tio')
    const row=episodeCard(show,show.entries.findIndex(ep=>ep.number===n))
    const links=tioArray(doc,'videos').filter(Array.isArray).map(([server,url])=>({server,url}))
    return {...row,embeds:embeds('tio',{SUB:links})}
  }
  globalThis.TioCatalog={home:tioHome,list:tioList,series:tioSeries,episodes:pagesFor(tioSeries),episode:tioEpisode}
})()
