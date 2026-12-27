;(() => {
  'use strict'

  const adapters = new Map([
    ['jk',globalThis.JKCatalog],['av',globalThis.AVCatalog],['tio',globalThis.TioCatalog],
    ['yt',globalThis.ChannelCatalog],['hl',globalThis.HLCatalog],['ht',globalThis.HTCatalog]
  ].filter(([,adapter])=>adapter))
  const adult=key=>key==='hl'||key==='ht'
  const restricted=row=>adult(row?.source)||!!(row?.isAdult||row?.adult)||globalThis.NekoPlatforms?.safe?.(row)===false
  const ordinary=['jk','av','tio']
  const origin=row=>row?.source||'jk'
  const identity=row=>origin(row)+':'+row.slug
  const known=new Map(), verified=new Map()
  const rowsOf=value=>Array.isArray(value)?value:[]
  const positive=value=>/^[1-9]\d{0,5}$/.test(String(value))?Number(value):0
  const normalize = value => String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
  const knownCount=value=>value===0||value==='0'||!!positive(value)
  const filmFormat=/^(?:movies?|peliculas?|film|largometraje)$/
  // Un único vídeo disponible no convierte una serie en película ni una lista en un especial.
  function presentation(show,actual){
    if(!show||show.full||show.all||show.playlist||show.collection)return 'series'
    const hint=show.slug&&known.get(identity(show))
    const format=normalize(show.format||show.type||hint?.format||hint?.type)
    const verifiedTotal=knownCount(actual)?Number(actual):hint?.available
    const total=verifiedTotal??(positive(show.total)||positive(show.episodes)||rowsOf(show.entries).length||positive(hint?.total))
    const multiple=total>1||verifiedTotal==null&&!!(show.next||show.prev||Number(show.number)>1)
    if(filmFormat.test(format))return multiple?'parts':'film'
    if(total!==1||multiple)return 'series'
    if(/^(?:enemision|encurso|releasing|ongoing|porestrenar)$/.test(normalize(show.status||hint?.status)))return 'series'
    return /^(?:ovas?|especial(?:es)?|specials?|tvspecial|cortometraje|corto|short|shortfilm)$/.test(format)?'single':'series'
  }
  const durationText=value=>typeof value==='string'?value.trim().replace(/\s+(?:por episodio|por ep\.?|cada uno|per ep\.?)$/i,''):''
  function runtimeMinutes(value){
    const match=durationText(value).match(/^(?:(\d{1,2})\s*(?:h(?:r|ora)?s?)\.?\s*)?(?:(\d{1,3})\s*(?:m(?:in(?:uto)?s?)?)\.?)?$/i)
    if(!match||match[1]&&Number(match[2])>=60)return 0
    const total=60*Number(match[1]||0)+Number(match[2]||0)
    return total<=720?total:0
  }
  function runtimeLabel(total){
    return [total>=60&&Math.floor(total/60)+' h',total%60&&total%60+' min'].filter(Boolean).join(' ')
  }
  const episodeKey=value=>/^\d{1,6}(?:\.\d+)?$/.test(String(value))?String(Number(value)):String(value??'')
  const suffix=/\s*(?:[[(]\s*|[-–—|]\s*)(?:(?:español\s+)?latino|castellano|doblad[ao](?:\s+al\s+español)?|sub(?:titulado)?(?:\s+(?:en\s+)?español)?|dub(?:bed)?|english\s+(?:sub|dub)|tv)\s*[\])]?\s*$/i
  const yearSuffix=/\s*[[(]((?:19|20)\d{2})[\])]\s*$/
  let signatureCache=new WeakMap()
  function title(value){
    const raw=String(value||'').trim().normalize('NFKC').replace(suffix,'').replace(/\s+(?:español latino|latino|sub español|english dub)$/i,'')
    const year=raw.match(yearSuffix)?.[1]||''
    const text=raw.replace(yearSuffix,'').replace(suffix,'').replace(/\bT(\d{1,2})$/i,'Season $1')
    const described=globalThis.NekoPlatforms?.name(text)
    const key=described?.key??text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{N}\p{L}]/gu,'')
    return {key,year,season:described?.season||0,part:described?.part||0}
  }
  const alternate=row=>typeof row.originalTitle==='string'&&row.originalTitle.length<=130&&!/[,;|/\n]/.test(row.originalTitle)?[row.originalTitle]:[]
  function describe(row){
    const before=signatureCache.get(row)
    if(before)return before
    const name=title(row.title)
    const data=globalThis.NekoPlatforms?.describe(row)
    const year=String(data?.date||row.year||name.year||'')
    const season=positive(row.season)||name.season
    const part=positive(row.part)||name.part
    const format=String(row.format||row.type||'').toLowerCase()
    const kind=/^tv[_ ]?short$/.test(format)?'tv_short':format==='tv anime'?'tv':data?.kind||(filmFormat.test(normalize(format))?'movie':'')
    const aliases=new Set()
    if(!restricted(row)){
      const co=origin(row)==='jk'&&globalThis.nekoSeriesCO?.find(e=>e.slug===row.slug&&title(e.title).key===name.key&&(!year||String(e.year)===year))
      const values=[...rowsOf(row.synonyms),...rowsOf(row.aliases),...alternate(row),...rowsOf(co?.aliases)]
      for(const text of values){
        if(typeof text!=='string'||!text.trim())continue
        const alt=title(text)
        if(alt.year&&alt.year!==year||alt.season&&alt.season!==season||alt.part&&alt.part!==part)continue
        if(alt.key.length>=3)aliases.add(alt.key)
      }
    }
    const invalid=!!(name.year&&name.year!==year||name.season&&name.season!==season||name.part&&name.part!==part)
    const idMal=Number.isSafeInteger(row.idMal)&&row.idMal>0?row.idMal:0
    const value={key:name.key,year,season,part,kind,aliases,invalid,idMal,restricted:restricted(row)}
    signatureCache.set(row,value)
    return value
  }
  function compatible(x,y){
    if(x.restricted!==y.restricted||!x.key||!y.key||x.invalid||y.invalid||x.year&&y.year&&x.year!==y.year||x.kind&&y.kind&&x.kind!==y.kind)return false
    return x.season===y.season&&x.part===y.part&&!(x.idMal&&y.idMal&&x.idMal!==y.idMal)
  }
  function matches(a,b){
    if(!a||!b)return false
    if(origin(a)===origin(b))return !!a.slug&&a.slug===b.slug
    if(adult(a.source)!==adult(b.source)||a.source==='official'||b.source==='official'||!a.title||!b.title)return false
    const x=describe(a),y=describe(b)
    if(!compatible(x,y))return false
    if(x.key===y.key)return true
    return !!(x.year&&x.year===y.year||a.source==='yt'||b.source==='yt')&&(x.aliases.has(y.key)||y.aliases.has(x.key))
  }
  function confirmed(a,b){
    if(!a?.slug||!b?.slug||!matches(a,b))return false
    const x=describe(a),y=describe(b)
    return /^(?:19|20)\d{2}$/.test(x.year)&&x.year===y.year
  }
  const pair=(a,b)=>[identity(a),identity(b)].sort().join('|')
  function rememberPair(a,b){
    const key=pair(a,b)
    verified.delete(key)
    verified.set(key,describe(a).year)
    if(verified.size>500)verified.delete(verified.keys().next().value)
  }
  function equivalent(a,b){
    if(!a?.slug||!b?.slug)return false
    if(origin(a)===origin(b))return a.slug===b.slug
    const year=verified.get(pair(a,b))
    if(a.idMal&&b.idMal&&String(a.idMal)!==String(b.idMal))return false
    return !!year&&(!a.year||String(a.year)===year)&&(!b.year||String(b.year)===year)
  }
  function index(rows,available){
    for(const row of rows){
      if(!row?.slug||!row.title||row.source==='official')continue
      const id=identity(row),previous=known.get(id)
      const {source,slug,title,poster,year,type,synonyms,aliases,format,season,part,idMal}=row
      known.delete(id)
      known.set(id,{source,slug,title,poster,year:year||previous?.year,type:type||previous?.type,
        isAdult:restricted(row)||previous?.isAdult===true,originalTitle:row.originalTitle||previous?.originalTitle,
        total:positive(row.total)||previous?.total,status:row.status||previous?.status,
        available:knownCount(available)?Number(available):previous?.available,
        aliases:aliases?.length?aliases:previous?.aliases,synonyms:synonyms?.length?synonyms:previous?.synonyms,
        format:format||previous?.format,season:season||previous?.season,part:part||previous?.part,idMal:idMal||previous?.idMal})
      if(known.size>550)known.delete(known.keys().next().value)
    }
  }
  function alternatives(show){
    const pool=[...known.values(),...rowsOf(globalThis.ChannelCatalog?.rows)]
    const found=new Map()
    for(const row of pool){
      if(origin(show)===origin(row)||!matches(show,row))continue
      const before=found.get(row.source)
      if(before===null||before&&before.slug!==row.slug)found.set(row.source,null)
      else found.set(row.source,row)
    }
    return [...found.values()].filter(Boolean)
  }
  // Solo completamos campos descriptivos cuando la edición se puede identificar con seguridad.
  // La fuente, rutas, imágenes, notas y datos de episodios siguen siendo los de la tarjeta visible.
  function enrichCopies(group){
    const [base,...copies]=group
    if(!copies.length||restricted(base))return base
    const edition=describe(base)
    if(!edition.year||!edition.kind)return base
    const extra={}
    for(const item of copies){
      if(!confirmed(base,item)||describe(item).kind!==edition.kind)continue
      if(!base.genres?.length&&!extra.genres&&Array.isArray(item.genres)&&item.genres.length)extra.genres=item.genres.slice(0,16)
      for(const key of ['summary','studio','originalTitle']){
        if(!base[key]&&!extra[key]&&typeof item[key]==='string'&&item[key].trim())extra[key]=item[key]
      }
      if(!base.duration&&!extra.duration&&runtimeMinutes(item.duration)&&
          (edition.kind!=='movie'||positive(base.total)===1&&positive(item.total)===1)){
        extra.duration=item.duration
      }
    }
    return Object.keys(extra).length?{...base,...extra}:base
  }
  function merge(groups,episodes=false,remember=true){
    const merged=[], seen=new Set(), years=new Map(), aliases=new Map()
    const key=row=>episodes?episodeKey(row.number):''
    const rows=groups.flatMap(rowsOf).filter(row=>row?.slug)
    if(remember)index(rows)
    for(const row of rows){
      if(!row.title)continue
      const info=describe(row)
      if(info.aliases.size&&info.year)aliases.set(info.year+'/'+info.key,row)
      for(const name of [info.key,...info.aliases]){
        const id=adult(row.source)+'/'+key(row)+'/'+name
        if(!years.has(id))years.set(id,new Set())
        if(info.year)years.get(id).add(info.year)
      }
    }
    const buckets=new Map()
    for(const row of rows){
      const id=identity(row)+'/'+key(row)
      if(seen.has(id))continue
      seen.add(id)
      const info=describe(row)
      const prefix=adult(row.source)+'/'+key(row)+'/'
      const anchor=aliases.get(info.year+'/'+info.key)
      const names=new Set([info.key,...info.aliases,...(anchor?describe(anchor).aliases:[])])
      const candidates=new Set()
      for(const name of names)for(const group of buckets.get(prefix+name)||[])candidates.add(group)
      const unambiguous=name=>(years.get(prefix+name)?.size||0)<2
      const possible=[...candidates].filter(group=>group.every(other=>{
        const prior=describe(other)
        if(!matches(other,row)){
          if(origin(other)===origin(row)||!info.year||prior.year!==info.year||!compatible(info,prior))return false
          const ref=anchor||aliases.get(prior.year+'/'+prior.key)
          if(!ref||!matches(ref,row)||!matches(ref,other))return false
        }
        return !!(prior.year&&info.year)||unambiguous(info.key)&&unambiguous(prior.key)
      }))
      const group=possible.length===1?possible[0]:[]
      if(!group.length){
        group.push(row)
        merged.push(group)
      }else if(group[0].source==='yt'&&row.source!=='yt'){
        group.unshift(row)
      }else group.push(row)
      for(const name of names){
        const address=prefix+name
        if(!buckets.has(address))buckets.set(address,new Set())
        buckets.get(address).add(group)
      }
    }
    return merged.map(enrichCopies)
  }
  const filters = new Map()
  const pageCounts = new Map()
  const sources = scope => scope==='all'||scope==='anime' ? [...adapters.keys()].filter(key=>scope==='all'||!adult(key)) : [scope]
  const select = source => {
    if(!adapters.has(source))throw new Error('Fuente no disponible.')
    return adapters.get(source)
  }
  function interleave(primary,secondary,first=4,step=5) {
    const mixed=[]
    let n=0
    for(const row of primary) {
      mixed.push(row)
      if(n<secondary.length && mixed.length+1===first+n*step)mixed.push(secondary[n++])
    }
    return mixed.concat(secondary.slice(n))
  }
  // Repartir la primera tanda de cada origen sin alterar su orden interno.
  // Si uno llega tarde, la vista puede volver a mezclar mientras sigue al inicio.
  function weave(rows){
    const groups=new Map()
    for(const row of rows){
      const id=origin(row)
      if(!groups.has(id))groups.set(id,[])
      groups.get(id).push(row)
    }
    if(groups.size<2)return rows
    const order=[...adapters.keys(),...Array.from(groups.keys()).filter(key=>!adapters.has(key))]
    const round=restricted=>{
      const lanes=order.filter(id=>groups.has(id)&&adult(id)===restricted).map(id=>groups.get(id))
      const result=[]
      const depth=Math.max(0,...lanes.map(lane=>lane.length))
      for(let i=0;i<depth;i++){
        for(const lane of lanes)if(i<lane.length)result.push(lane[i])
      }
      return result
    }
    return interleave(round(false),round(true),4,6)
  }
  async function together(keys,load,late,allowEmpty=false) {
    const start=Date.now()
    const completed=new Map()
    let grace,deadline,finished=false
    const limit=new Promise(resolve=>{deadline=setTimeout(resolve,14000)})
    const partial=new Promise(resolve=>{
      for(const key of keys){
        Promise.resolve().then(()=>load(key)).then(result=>{
          if(finished){
            if(late&&result&&Date.now()-start<14000){
              completed.set(key,result)
              const data={...Object.fromEntries(completed),missing:keys.filter(k=>!completed.get(k))}
              setTimeout(()=>late(data),0)
            }
            return
          }
          completed.set(key,result)
          if(key!=='yt' && completed.size<keys.length && result?.pages!==0 && (!result?.items||result.items.length) && !grace)grace=setTimeout(resolve,2600)
        },()=>completed.set(key,null)).then(()=>{
          if(completed.size===keys.length)resolve()
        })
      }
    })
    await Promise.race([limit,partial])
    finished=true
    clearTimeout(grace)
    clearTimeout(deadline)
    const missing=keys.filter(key=>!completed.get(key))
    if(!allowEmpty&&missing.length===keys.length)throw new Error('No se pudo cargar el catálogo.')
    return {...Object.fromEntries(completed),missing}
  }
  async function home(scope='all',{onUpdate,allowEmpty=false}={}) {
    const epoch=generation,keys=sources(scope)
    const update=onUpdate&&((result)=>{
      if(epoch===generation)onUpdate(homeRows(result,keys,scope))
    })
    const result=await together(keys,key=>select(key).home(),update,allowEmpty)
    if(epoch!==generation)throw new Error('La sesión cambió.')
    return homeRows(result,keys,scope)
  }
  function homeRows({jk,hl,av,tio,ht,yt,missing},keys,scope){
    // Una portada tardía o fallida no implica que se haya retirado su directorio.
    const directorySources=keys.filter(key=>adapters.has(key)&&ordinary.includes(key))
    const general=[jk,av,tio], other=[hl,ht]
    const collect=(set,field,episodes=false)=>merge(set.map(x=>x?.[field]),episodes)
    const gallery=general.flatMap(x=>x?.featured||[])
    const recent=merge(other.map(block=>block?.recent?.length && block.latest?.length?block.recent:
      [...(block?.recent||[]),...(block?.featured||[]),...(block?.latest||[])].map(row=>({...row,number:''}))))
    const featured=interleave(collect(general,'featured'),collect(other,'featured'),3,3)
    const latest=interleave(collect(general,'latest',true),collect(other,'latest',true))
    const top=merge([jk?.top])
    const donghua=collect(general,'donghua',true),ovas=collect(general,'ovas',true)
    const elsewhere=[...featured,...latest,...top,...donghua,...ovas]
    const videos=merge([yt?.recent])
    const extra=scope==='yt'?[]:videos.filter(row=>!elsewhere.some(other=>matches(other,row)))
    const data={
      featured:featured.length?featured:videos, gallery, latest, top, donghua, ovas, missing,
      directorySources,localOnly:missing.length===keys.length,
      recent:interleave(merge([...general.map(x=>x?.recent),extra]),recent,3,4),
      channels:scope==='yt'?videos:[]
    }
    for(const key of ['featured','gallery','latest','top','donghua','ovas','recent']){
      data[key]=data[key].map(row=>annotate(row,known.get(identity(row))))
    }
    return data
  }

  const findGenre = (rows,value) => rows?.find(row=>row.value && (normalize(row.value)===normalize(value)||normalize(row.label)===normalize(value)))
  function combineFilters(keys) {
    const all={}
    for(const key of keys) {
      const available=filters.get(key)||{}
      for(const [name,options] of Object.entries(available)) {
        if(!options.length)continue
        if(!all[name])all[name]=[]
        const merged=all[name]
        for(const option of options){
          if(merged.some(row=>row.value===option.value))continue
          if(name==='genero' && (findGenre(merged,option.value)||findGenre(merged,option.label)))continue
          merged.push(option)
        }
      }
    }
    all.genero?.sort((a,b)=>a.label.localeCompare(b.label,'es'))
    all.fecha?.sort((a,b)=>Number(b.value)-Number(a.value))
    for(const rows of Object.values(all))rows.sort((a,b)=>Number(!!a.value)-Number(!!b.value))
    return all
  }
  function remember(key,result,request) {
    if(!request.q && result.filters)filters.set(key,result.filters)
    const id=pageKey(key,request)
    pageCounts.set(id,{pages:result.pages,expires:Date.now()+180000})
    if(pageCounts.size>50)pageCounts.delete(pageCounts.keys().next().value)
    return result
  }
  const pageKey = (key,request)=>JSON.stringify([key,request.q,request.letra,request.genero,request.tipo,request.estado,request.fecha,request.filtro,request.orden])
  // Las vistas transitorias (búsqueda, filtros y volver atrás) comparten la misma lectura.
  // Solo se conservan unas pocas páginas recientes, sin almacenar errores.
  const listing=new Map(), recentPages=new Map(), waitingFeeds=new Set()
  function readList(key,params,reuse=false){
    const id=pageKey(key,params)+'/'+(params.p||1)
    const cached=recentPages.get(id)
    if(listing.has(id))return listing.get(id)
    if(reuse&&cached?.expires>Date.now())return Promise.resolve(cached.page)
    const epoch=generation
    const work=Promise.resolve().then(()=>select(key).list(params)).then(page=>{
      if(!Array.isArray(page?.items)||!Number.isSafeInteger(page.pages)||page.pages<0||
         !Number.isSafeInteger(page.page)||page.page<0)throw new Error('Página de catálogo no válida.')
      if(epoch===generation){
        recentPages.delete(id)
        recentPages.set(id,{page,expires:Date.now()+30000})
        if(recentPages.size>18)recentPages.delete(recentPages.keys().next().value)
      }
      return page
    }).finally(()=>{
      if(listing.get(id)===work)listing.delete(id)
    })
    listing.set(id,work)
    return work
  }
  async function pageFor(key,params,reuse=false) {
    const epoch=generation
    const empty={items:[],pages:0,page:0}
    const request={...params}
    if(key==='hl' && (params.estado||params.filtro||params.orden||(params.tipo&&params.tipo!=='ovas')))return empty
    if((params.genero||params.fecha) && !filters.has(key)){
      const first=await readList(key,{p:1},reuse)
      if(epoch!==generation)return empty
      remember(key,first,{})
    }
    const options=filters.get(key)
    if(params.genero){
      const label=[...filters.values()].map(value=>findGenre(value.genero,params.genero)?.label).find(Boolean)
      const genre=findGenre(options?.genero,params.genero) || (label && findGenre(options?.genero,label))
      if(!genre&&options?.genero?.length)return empty
      if(genre)request.genero=genre.value
    }
    if(params.fecha && options?.fecha?.length && !options.fecha.some(row=>String(row.value)===String(params.fecha)))return empty
    const known=pageCounts.get(pageKey(key,request))
    if(params.p>1 && key==='jk' && params.q)return empty
    if(params.p>1 && known?.expires>Date.now() && params.p>known.pages)return {...empty,pages:known.pages}
    const result=await readList(key,request,reuse)
    if(epoch!==generation)return empty
    remember(key,result,request)
    if(result.page!==request.p || request.p>result.pages)return {...result,items:[]}
    if(key==='hl' && params.tipo==='ovas')return {...result,items:result.items.filter(row=>/^ova$/i.test(row.type))}
    return result
  }
  // Las coincidencias por alias necesitan ver cada fuente por separado antes de comprobar episodios.
  async function aliasCandidates(query,fresh=false){
    const q=typeof query==='string'?query.trim():''
    if(!q||q.length>100)return {items:[]}
    const epoch=generation,keys=sources('anime')
    if(fresh)globalThis.invalidateTitle?.(q)
    const result=await together(keys,key=>pageFor(key,{q,p:1},!fresh))
    if(epoch!==generation)return {items:[]}
    return {items:keys.flatMap(key=>rowsOf(result[key]?.items).filter(row=>row?.slug&&origin(row)===key))}
  }
  async function list(params={},scope='all') {
    const keys=sources(scope),epoch=generation
    const p=Number.isSafeInteger(+params.p) && +params.p>0 ? +params.p : 1
    const result=await together(keys,key=>pageFor(key,{...params,p}))
    if(epoch!==generation)throw new Error('La sesión cambió.')
    const {missing}=result
    const pages=Math.max(1,...keys.map(key=>result[key]?.pages||1))
    if(p>pages && !missing.length)return list({...params,p:pages},scope)
    return {
      items:interleave(merge(keys.filter(k=>!adult(k)).map(k=>result[k]?.items)),merge(keys.filter(adult).map(k=>result[k]?.items)),4,6),
      page:Math.min(p,pages),pages,
      filters:combineFilters(keys),missing
    }
  }
  // Metadatos mínimos para comparar con tandas anteriores sin retener tarjetas, imágenes ni vídeos.
  function historyOf(saved){
    const ids=new Set(), titles=new Map(), records=[]
    function add(source,slug,info){
      const row={source,slug,title:info.key}
      const id=identity(row)
      if(ids.has(id))return
      ids.add(id)
      signatureCache.set(row,info)
      records.push([source,slug,info.key,info.year,info.season,info.part,info.kind,+info.invalid,info.idMal||0,!!info.restricted,...info.aliases])
      for(const name of [info.key,...info.aliases]){
        if(!name)continue
        if(!titles.has(name))titles.set(name,[])
        titles.get(name).push(row)
      }
    }
    for(const [source,slug,key,year,season,part,kind,invalid,...aliases] of rowsOf(saved)){
      const idMal=typeof aliases[0]==='number'?aliases.shift():0
      const blocked=typeof aliases[0]==='boolean'?aliases.shift():adult(source)
      add(source,slug,{key,year,season,part,kind,invalid,idMal,restricted:blocked,aliases:new Set(aliases)})
    }
    function fresh(row){
      if(ids.has(identity(row)))return false
      const info=describe(row)
      for(const name of [info.key,...info.aliases]){
        const previous=titles.get(name)
        if(!previous)continue
        const dates=new Set(previous.map(other=>describe(other).year).filter(Boolean))
        if(info.year)dates.add(info.year)
        if(previous.some(other=>matches(other,row)&&(dates.size<2||!!(info.year&&describe(other).year))))return false
      }
      return true
    }
    return {
      fresh, remember:row=>add(origin(row),row.slug,describe(row)),
      snapshot:()=>records.slice()
    }
  }

  function feed(params={},scope='all',snapshot){
    const query={...params}
    const keys=sources(scope),epoch=generation,first=positive(query.p)||1
    const signature=pageKey(scope,query)+'/'+first
    const saved=snapshot?.signature===signature?snapshot:null
    const history=historyOf(saved?.seen)
    const states=keys.map(key=>{
      const old=saved?.cursors?.[key]
      return {key,p:positive(old?.p)||first,done:!!old?.done,last:old?.last||'',repeated:old?.repeated||0,
        pending:false,page:null,failed:false,retryAt:0,skipped:0}
    })
    let closed=false,active=null,wake,listener,notification
    const live=()=>!closed&&epoch===generation
    const missing=()=>states.filter(s=>s.failed).map(s=>s.key)
    const result=items=>({items,filters:combineFilters(keys),missing:missing(),done:!live()||states.every(s=>s.done)})
    function signal(){
      if(!listener||!live()||active||notification||!states.some(s=>s.page))return
      notification=setTimeout(()=>{
        notification=null
        if(live()&&!active&&states.some(s=>s.page))listener?.()
      },0)
    }
    function request(state){
      if(state.done||state.pending||state.page||state.failed)return
      state.pending=true
      pageFor(state.key,{...query,p:state.p},true).then(page=>{
        if(live())state.page=page
      },()=>{
        state.failed=true
        state.retryAt=Date.now()+3000
      }).finally(()=>{
        state.pending=false
        wake?.()
        signal()
      })
    }
    // El primer resultado útil abre una ventana corta para combinar fuentes. Cada página tardía
    // permanece en su cursor hasta que la vista pide más contenido.
    function wait(){
      return new Promise(resolve=>{
        let grace,primary=false
        const finish=timedOut=>{
          clearTimeout(timeout)
          clearTimeout(grace)
          waitingFeeds.delete(check)
          wake=null
          resolve(timedOut)
        }
        const timeout=setTimeout(()=>finish(true),14000)
        function check(){
          if(!live()||!states.some(s=>s.pending))return finish(false)
          const ready=states.filter(s=>s.page?.items.length)
          if(!ready.length)return
          const immediate=ready.some(s=>ordinary.includes(s.key))
          if(grace&&(!immediate||primary))return
          primary=immediate
          clearTimeout(grace)
          grace=setTimeout(()=>finish(false),primary?(query.q?240:115):430)
        }
        waitingFeeds.add(check)
        wake=check
        check()
      })
    }
    function consume(state){
      const {page,key}=state
      state.page=null
      const rows=rowsOf(page.items).filter(row=>row?.slug&&origin(row)===key)
      const mark=rows.map(row=>row.slug).join('|')
      state.repeated=mark&&mark===state.last?state.repeated+1:0
      state.last=mark
      state.done=page.page!==state.p||state.p>=page.pages||state.repeated>=2||!!(key==='jk'&&query.q)
      state.p++
      return rows
    }
    function takeBatch(){
      const groups=states.filter(s=>s.page).map(s=>({state:s,rows:consume(s)}))
      if(!groups.length)return null
      const collect=restricted=>merge(groups.filter(g=>adult(g.state.key)===restricted).map(g=>g.rows)).filter(history.fresh)
      const items=weave([...collect(false),...collect(true)])
      for(const {rows,state} of groups){
        // Varios filtros se aplican en local. Se pueden saltar páginas vacías, pero nunca recorrer
        // todo un directorio sin coincidencias en una sola petición de la interfaz.
        if(!state.done&&!rows.some(history.fresh)&&++state.skipped>=3)state.failed=true
        for(const row of rows)history.remember(row)
      }
      return result(items)
    }
    async function advance(){
      const retry=states.every(s=>s.done||s.failed)
      for(const state of states){
        state.skipped=0
        if(retry||Date.now()>=state.retryAt)state.failed=false
      }
      while(live()&&states.some(s=>!s.done)){
        for(const state of states)request(state)
        const timeout=await wait()
        if(!live())break
        const batch=takeBatch()
        if(batch?.items.length)return batch
        if(timeout||states.some(s=>s.failed)&&states.every(s=>s.failed||s.done)){
          const error=new Error(timeout?'El catálogo tardó demasiado.':'No se pudieron cargar más resultados.')
          error.missing=states.filter(s=>s.failed||s.pending).map(s=>s.key)
          throw error
        }
      }
      return result([])
    }
    return {
      next(){
        if(!active)active=advance().finally(()=>{active=null;signal()})
        return active
      },
      onReady(fn){
        listener=typeof fn==='function'?fn:null
        signal()
        return ()=>{if(listener===fn)listener=null}
      },
      drain(){
        return live()&&!active?takeBatch():null
      },
      close(){
        closed=true
        clearTimeout(notification)
        listener=null
        wake?.()
      },
      snapshot(){
        const cursors=Object.fromEntries(states.map(({key,p,done,last,repeated})=>[key,{p,done,last,repeated}]))
        return {signature,cursors,seen:history.snapshot()}
      }
    }
  }

  const metadata=new Map()
  const loading=new Map()
  function annotate(row,show,available){
    if(!show||!row?.slug||identity(row)!==identity(show))return row
    const type=row.type||show.type||show.format
    const year=row.year||show.year
    const total=knownCount(available)?Number(available):show.available??(positive(row.total)||positive(show.total))
    if((!type||row.type===type)&&(!year||row.year===year)&&(!total||row.total===total))return row
    return {...row,...(type&&{type}),...(year&&{year}),...(total&&{total})}
  }
  function episode(slug,number,source='jk'){
    const key=JSON.stringify([source,slug,String(number)])
    if(loading.has(key))return loading.get(key)
    const request=Promise.resolve().then(()=>select(source).episode(slug,number))
      .then(row=>annotate(row,known.get(source+':'+slug))).finally(()=>{
        if(loading.get(key)===request)loading.delete(key)
      })
    loading.set(key,request)
    return request
  }
  function once(key,load){
    const entry=metadata.get(key)
    if(entry?.until>Date.now()){
      metadata.delete(key)
      metadata.set(key,entry)
      return entry.request
    }
    const request=Promise.resolve().then(load).catch(error=>{
      if(metadata.get(key)?.request===request)metadata.delete(key)
      throw error
    })
    metadata.set(key,{until:Date.now()+150000,request})
    if(metadata.size>48)metadata.delete(metadata.keys().next().value)
    return request
  }
  // Las páginas de episodios son la autoridad. El total anunciado en una ficha puede incluir estrenos futuros.
  let generation=0
  function series(slug,source='jk'){
    const epoch=generation
    return once(JSON.stringify([source,slug]),async()=>{
      const show=await select(source).series(slug)
      if(show?.source!==source||show.slug!==slug)return show
      if(epoch===generation)index([show])
      if(typeof show.duration!=='string')return show
      const duration=runtimeLabel(runtimeMinutes(show.duration))||durationText(show.duration)
      return duration===show.duration?show:{...show,duration}
    })
  }
  function episodes(show,page=1){
    const epoch=generation
    return once(JSON.stringify([origin(show),show.slug,show.id,page]),async()=>{
      const key=origin(show)
      const result=await select(key).episodes(show,page,slug=>series(slug,key))
      if(!Array.isArray(result?.items))return result
      if(epoch===generation&&page===1)index([show],result.total)
      return {...result,items:result.items.map(row=>annotate(row,show,result.total))}
    })
  }
  let paged=new WeakMap()
  const inventory=show=>paged.get(show)||show
  const count=show=>positive(inventory(show).total)||rowsOf(show.entries).length
  // Una copia completa y una versión dividida no comparten tiempos ni partes.
  // Una ficha vacía sí puede adoptar la edición disponible de otra fuente.
  function sameCut(a,b){
    const left=describe(a).kind==='movie',right=describe(b).kind==='movie'
    if(!left&&!right)return true
    return left&&right&&(!count(a)||!count(b)||count(a)===count(b))
  }
  const belongs=(show,ep)=>(!ep.source||ep.source===origin(show))&&(!ep.slug||ep.slug===show.slug)
  const aligned=(list,start,show)=>list.length>0&&list.every((ep,i)=>ep&&positive(ep.number)===start+i&&belongs(show,ep))
  const ordered=show=>show.entries.every((ep,i,list)=>ep&&belongs(show,ep)&&positive(ep.number)>(i?positive(list[i-1].number):0))
  async function readPage(show,page=1){
    const epoch=generation
    const data=await globalThis.Catalog.episodes(show,page)
    if(epoch!==generation)return null
    const items=rowsOf(data.items)
    const first=paged.get(show)
    const total=positive(data.total)||items.length
    if(!first&&page===1&&!total&&data.total===0&&Array.isArray(data.items)){
      const empty={total:0,pages:0,size:0,cards:new Map()}
      paged.set(show,empty)
      return empty
    }
    const size=first?.size||items.length
    const start=(page-1)*size+1
    if(!aligned(items,start,show)||items.length!==Math.min(size,total-start+1)||first&&first.total!==total)return null
    if(items.some(ep=>ep.id&&show.id&&String(ep.id)!==String(show.id)))return null
    const catalog=first||{total,size,pages:Math.ceil(total/size),cards:new Map()}
    if(data.pages&&positive(data.pages)!==catalog.pages)return null
    for(const ep of items)catalog.cards.set(positive(ep.number),ep)
    paged.set(show,catalog)
    return catalog
  }
  async function prepare(show){
    if(Array.isArray(show.entries))return show.entries.length===count(show)&&ordered(show)
    return paged.has(show)||!!await readPage(show)
  }
  function card(show,n){
    if(!n||n>count(show))return null
    const data=paged.get(show)
    const entry=data?data.cards.get(n):show.entries?.[n-1]
    if(!entry||positive(entry.number)!==n||!belongs(show,entry))return null
    const {source,slug,title,year,type,id,poster}=show
    const result={source,slug,title,year,type,id,poster,image:entry.image||show.image||poster,
      number:String(n),episodeId:data?entry.episodeId:entry.id,total:count(show),
      prev:n>1?String(n-1):'',next:n<count(show)?String(n+1):''}
    if(source!=='yt')return result
    const language=Object.keys(show.tracks||{}).find(lang=>show.tracks[lang]?.[n-1])
    const videoURL=language&&adapters.get('yt')?.video?.(slug,n,language)
    return videoURL?{...result,language,videoURL,tracks:show.tracks}:null
  }
  async function at(show,n){
    const data=paged.get(show)
    if(data&&n<=data.total&&!data.cards.has(n))await readPage(show,Math.ceil(n/data.size))
    return card(show,n)
  }
  async function expand(show,row,epoch,first=1,last=count(row)){
    const data=paged.get(row)
    if(!data||data.pages===1)return
    const missing=new Set()
    const existing=show.entries?new Set(show.entries.map(ep=>positive(ep.number))):null
    for(let n=Math.max(first,existing?1:count(show)+1);n<=Math.min(last,data.total);n++){
      if(!existing?.has(n)&&!data.cards.has(n))missing.add(Math.ceil(n/data.size))
    }
    // Solo consulta las páginas que aportan números ausentes y limita la concurrencia.
    const pages=[...missing]
    for(let i=0;i<pages.length&&epoch===generation;i+=2){
      const batch=await Promise.all(pages.slice(i,i+2).map(page=>readPage(row,page).catch(()=>null)))
      if(batch.some(result=>!result))break
    }
  }
  const otherSources=show=>(adult(show.source)?['hl','ht']:restricted(show)?[]:[...ordinary,'yt'])
    .filter(key=>key!==origin(show)&&adapters.has(key))
  async function discover(show,key,knownRow){
    if(knownRow||key==='yt')return knownRow
    const epoch=generation
    const primary=show.title.trim().replace(suffix,'').replace(yearSuffix,'')
    const names=[primary,...alternate(show),...rowsOf(show.synonyms),...rowsOf(show.aliases)]
    for(const text of [...new Set(names)].slice(0,2)){
      if(typeof text!=='string'||!text.trim())continue
      const q=text.trim().slice(0,150)
      const page=await once('find:'+key+':'+q,()=>readList(key,{q,p:1}))
      if(epoch!==generation)return null
      const rows=rowsOf(page.items).filter(row=>row?.slug&&row.source===key&&matches(show,row))
      if(rows.length)return rows.every(r=>r.slug===rows[0].slug)?rows[0]:null
    }
    return null
  }
  async function resolve(show,key,knownRow){
    const epoch=generation
    const row=await discover(show,key,knownRow)
    if(!row||epoch!==generation)return null
    const other=await globalThis.Catalog.series(row.slug,key)
    if(epoch!==generation||other?.source!==key||other.slug!==row.slug||!confirmed(show,other)||!await prepare(other))return null
    return other
  }

  // Una fuente lenta no debe retener una alternativa ya comprobada. Las respuestas tardías pueden
  // completar la ficha o la cola de reproducción a través de onUpdate, salvo tras un reinicio.
  async function gather(keys,load,onUpdate,playing){
    if(!keys.length)return []
    const epoch=generation
    const ready=new Map()
    const snapshot=()=>keys.map(key=>ready.get(key)).filter(Boolean)
    let timer,grace
    const deadline=new Promise(done=>{
      timer=setTimeout(done,playing?2300:6500)
      const tasks=keys.map(async key=>{
        const row=await load(key)
        if(!row||epoch!==generation)return
        ready.set(key,row)
        if(playing&&!grace)grace=setTimeout(done,120)
        onUpdate?.(snapshot())
      })
      Promise.allSettled(tasks).then(done)
    })
    await deadline
    clearTimeout(timer)
    clearTimeout(grace)
    return epoch===generation?snapshot():[]
  }
  async function openIndexed(item){
    const epoch=generation,primary=origin(item)
    try{return await globalThis.Catalog.series(item.slug,primary)}
    catch(error){
      if(epoch!==generation||!item.indexed||restricted(item)||!ordinary.includes(primary)||
        !item.title||!item.slug||!describe(item).year||!describe(item).kind)throw error
      const keys=otherSources(item).filter(k=>ordinary.includes(k))
      const alternatives=await gather(keys,async key=>{
        const other=await resolve(item,key)
        if(!other||!count(other)||!describe(other).kind||!sameCut(item,other))return null
        return other
      })
      if(epoch!==generation||!alternatives.length)throw error
      return alternatives[0]
    }
  }
  async function editions(show,onUpdate){
    if(!show?.slug||!show.title||!describe(show).year)return []
    const keys=otherSources(show)
    if(!keys.length)return []
    const epoch=generation
    const base=prepare(show)
    const choices=alternatives(show)
    let firstCut=null
    return gather(keys,async key=>{
      const [valid,row]=await Promise.all([base,resolve(show,key,choices.find(r=>r.source===key))])
      if(!valid||!row||!count(row)||!sameCut(show,row)||epoch!==generation)return null
      if(!count(show)&&describe(show).kind==='movie'){
        if(firstCut&&!sameCut(firstCut,row))return null
        firstCut=row
      }
      // Las ediciones extensas se completan bajo demanda al desplazarse o saltar a un número.
      if(count(row)<=32)await expand(show,row,epoch)
      if(epoch!==generation)return null
      rememberPair(show,row)
      index([show,row])
      return row
    },onUpdate,false)
  }
  function supplements(show,editions){
    if(!show||adult(show.source)||!count(show)&&!show.entries&&!paged.has(show))return []
    if(show.entries&&(!ordered(show)||count(show)!==show.entries.length))return []
    const candidates=rowsOf(editions).filter(row=>(ordinary.includes(row?.source)||row?.source==='yt')&&origin(row)!==origin(show)&&confirmed(show,row))
      .filter(row=>sameCut(show,row))
      .filter(row=>row.entries?aligned(row.entries,1,row)&&count(row)===row.entries.length:paged.has(row))
      .sort((a,b)=>Number(a.source==='yt')-Number(b.source==='yt')||count(b)-count(a))
    if(!count(show)&&describe(show).kind==='movie'&&candidates.length>1){
      const selected=candidates.find(row=>count(row)===1)||candidates[0]
      return candidates.filter(row=>sameCut(selected,row))
    }
    return candidates
  }
  function episodeLimit(show,editions){
    const options=supplements(show,editions)
    const max=Math.max(0,...options.map(count))
    if(max>count(show))return max
    const gap=show?.entries?.findIndex((entry,i)=>positive(entry.number)!==i+1)??-1
    return gap>=0&&gap<max?max:0
  }
  async function extend(show,editions,first,last){
    const epoch=generation
    const options=supplements(show,editions)
    if(positive(first)&&positive(last)&&+first<=+last){
      await Promise.all(options.map(row=>expand(show,row,epoch,+first,+last)))
    }
    return generation===epoch?additional(show,options):[]
  }
  function additional(show,editions){
    const options=supplements(show,editions)
    if(!options.length)return []
    const existing=show.entries?new Set(show.entries.map(ep=>positive(ep.number))):null
    const extra=new Map()
    for(const row of options){
      const data=paged.get(row)
      const numbers=data?data.cards.keys():row.entries.map(entry=>positive(entry.number))
      for(const n of numbers){
        if(existing?existing.has(n):n<=count(show))continue
        const item=card(row,n)
        if(item&&!extra.has(n))extra.set(n,item)
      }
    }
    return [...extra.values()].sort((a,b)=>Number(a.number)-Number(b.number))
  }
  function nextRelease(show,editions){
    if(!ordinary.includes(show.source))return null
    return additional(show,rowsOf(editions).filter(row=>count(row)===count(show)+1))
      .find(row=>Number(row.number)===count(show)+1)||null
  }
  async function sameLanguage(a,b){
    if(!a.episodeId||!b.episodeId||!a.id||!b.id)return null
    const checked=async item=>{
      const ep=await globalThis.Catalog.episode(item.slug,item.number,item.source)
      if(ep.source!==item.source||ep.slug!==item.slug||String(ep.number)!==item.number||
         String(ep.id)!==String(item.id)||String(ep.episodeId)!==String(item.episodeId))return {}
      return ep.embeds||{}
    }
    const [left,right]=await Promise.all([checked(a),checked(b)])
    // SUB sin idioma no garantiza el mismo subtítulo en ambos catálogos.
    const embeds={}
    for(const key of ['RAW','EN','SUB_ES','SUB_EN','DUB_ES','DUB_EN']){
      if(rowsOf(left[key]).length&&rowsOf(right[key]).length)embeds[key]=right[key]
    }
    return Object.keys(embeds).length?{...b,embeds}:null
  }
  async function backups(item,onUpdate){
    const n=positive(item?.number)
    if(!n||!item.slug||!adapters.has(origin(item)))return []
    const keys=otherSources(item)
    if(!keys.length)return []
    const epoch=generation
    const primary=globalThis.Catalog.series(item.slug,origin(item)).then(async show=>{
      if(!show?.title||!equivalent(item,show)||!describe(show).year||!await prepare(show))return null
      const current=await at(show,n)
      if(!current||item.episodeId&&String(item.episodeId)!==String(current.episodeId))return null
      return {show,current,choices:alternatives(show)}
    })
    return gather(keys,async key=>{
      const base=await primary
      if(!base||epoch!==generation)return null
      const {show,current,choices}=base
      const row=await resolve(show,key,choices.find(r=>r.source===key))
      if(!row||!sameCut(show,row)||key!=='yt'&&show.source!=='yt'&&Math.abs(count(row)-count(show))>1)return null
      const other=await at(row,n)
      if(!other)return null
      const candidate=adult(show.source)?await sameLanguage(current,other):other
      if(!candidate||epoch!==generation)return null
      rememberPair(show,row)
      index([show,row])
      return candidate
    },onUpdate,true)
  }
  globalThis.Catalog={
    home,list,aliasCandidates,feed,weave,alternatives,matches,merge,equivalent,adapters,backups,nextRelease,additional,editions,episode,episodeLimit,extend,
    series,openIndexed,episodes,presentation,runtimeMinutes,runtimeLabel,
    reset:()=>{
      generation++
      paged=new WeakMap()
      signatureCache=new WeakMap()
      for(const wake of waitingFeeds)wake()
      for(const map of [filters,pageCounts,metadata,loading,listing,recentPages,known,verified])map.clear()
      for(const adapter of adapters.values())adapter.clear?.()
    }
  }
})()
