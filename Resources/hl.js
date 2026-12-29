;(() => {
  'use strict'
  const cdn = 'https://cdn.hentaila.com/'
  const text = s => typeof s === 'string' ? s.trim().replace(/\s+/g,' ') : ''
  const positive = n => /^[1-9]\d{0,9}$/.test(String(n))
  const validSlug = slug => typeof slug === 'string' && /^[a-z\d][a-z\d_-]{0,290}$/i.test(slug)
  const numberOf = n => /^\d{1,5}(?:\.\d+)?$/.test(String(n)) ? String(n) : ''
  const listOf = xs => Array.isArray(xs) ? xs : []
  const normalize = s => text(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[_-]+/g,' ')
  const invalid = () => new Error('No se pudo leer el contenido de HentaiLA.')

  function malFields(row){
    const fields={}
    if(Number.isSafeInteger(row.malId)&&row.malId>0&&row.malId<=99999999)fields.idMal=row.malId
    if(Number.isFinite(row.score)&&row.score>=1&&row.score<=10&&row.votes!==0){
      fields.rating={score:row.score,scale:10}
      if(Number.isSafeInteger(row.votes)&&row.votes>0)fields.rating.votes=row.votes
    }
    return fields
  }

  function payload(html) {
    const marker = /\btype:\s*"data",\s*data:\s*(?=\{\s*(?:featured|media|results):)/.exec(html)
    if (!marker) throw invalid()
    const start = marker.index + marker[0].length
    const tokens = /"(?:[^"\\]|\\.)*"|void\s+0\b|[a-zA-Z_$][\w$]*|[{}]/g
    tokens.lastIndex = start
    let match, level = 0, offset = start, json = ''
    while ((match = tokens.exec(html))) {
      const word = match[0]
      if (word[0] === '"') continue
      if (word === '{') {level++; continue}
      if (word === '}') {
        if (--level === 0) return JSON.parse(json + html.slice(offset,tokens.lastIndex))
        continue
      }
      const key = html[tokens.lastIndex] === ':'
      if (!key && /^(true|false|null)$/.test(word)) continue
      if (!key && !/^(?:void\s+0|[a-zA-Z$])$/.test(word)) throw invalid()
      json += html.slice(offset,match.index) + (key ? JSON.stringify(word) : 'null')
      offset = tokens.lastIndex
    }
    throw invalid()
  }

  const excluded = /\b(?:\w*shouta\w*|\w*shota\w*|\w*loli\w*|petit|escolar\w*|colegial\w*|colegio|escuela|instituto|guarderia|secundaria|primaria|preparatoria|bachiller\w*|adolescen\w*|infan\w*|nin[oa]s?|ninez|preescolar\w*|alumn\w*|estudiant\w*|pupil[oa]s?|teacher|profesor\w*|menor(?:es)?(?: de edad)?|school\w*|highschool|underage|minors?|teen\w*|kids?|child\w*|joshi\s*kousei|koukousei|shougakusei|chuugakusei|jk|jc|js)\b|\b(?:\d|1[0-7])\s*(?:anos?(?: de edad)?|years? old|sai)\b/
  const adult = /\b(?:adult[oa]s?|mayor(?:es)? de edad|[2-9]\d\s*anos|1[89]\s*anos|madur[ao]s?|milfs?|casad[oa]s?|nupcias|matrimonio\w*|espos[oa]s?|marido\w*|divorci\w*|viud[ao]s?|ejecutiv[oa]s?|jef[ea]s?|emplead[oa]s?|oficin\w*|trabaj[ao]|trabajador(?:as?|es)?|empresari[oa]s?|asalariad[oa]s?|enfermer[oa]s?|abogad[oa]s?|medic[oa]s?|hitozuma|shachiku|tsuma|kaishain|salaryman)\b/
  const describe = raw => normalize([raw.title,raw.slug,raw.synopsis,...listOf(raw.genres).flatMap(g=>[g.name,g.slug])].join(' '))
  const admissible = raw => raw && validSlug(raw.slug) && positive(raw.id) && text(raw.title) && !excluded.test(describe(raw))
  const adultRow = raw => admissible(raw) && adult.test(describe(raw))
  const cover = id => cdn + 'covers/' + id + '.jpg'
  const shot = (id,n) => cdn + 'screenshots/' + id + '/' + n + '.jpg'
  function card(row, wide = false) {
    const poster = cover(row.id)
    return {
      source:'hl', title:text(row.title), slug:row.slug, id:String(row.id), poster, ...malFields(row),
      image:wide ? cdn+'backdrops/'+row.id+'.jpg' : poster,
      summary:text(row.synopsis), number:'', type:text(row.category?.name) || (row.categoryId===1?'OVA':''),
      genres:listOf(row.genres).map(g=>text(g.name)).filter(Boolean),
      premiereDate:text(row.startDate),year:text(row.startDate).match(/^\d{4}/)?.[0] || '',
      duration:positive(row.runtime)?row.runtime+' min':'', status:row.status===2?'En emisión':''
    }
  }

  let featuredRows = new Map(), generation=0
  async function home() {
    const epoch=generation
    const data = payload(await globalThis.getHLText('/hub'))
    if (epoch!==generation)throw invalid()
    if (!Array.isArray(data.featured) || !Array.isArray(data.latestEpisodes)) throw invalid()
    featuredRows = new Map(data.featured.map(x=>[x.slug,x]))
    const known = new Map([...listOf(data.latestMedia).map(x=>[x.slug,x]),...featuredRows])
    const featured = data.featured.filter(adultRow).map(x=>card(x,true))
    const recent = listOf(data.latestMedia).map(x=>known.get(x.slug)).filter(adultRow).map(x=>card(x))
    const latest = []
    for (const ep of data.latestEpisodes) {
      const row = known.get(ep.media?.slug)
      const number = numberOf(ep.number)
      if (!number || !adultRow(row) || String(row.id)!==String(ep.media.id)) continue
      latest.push({...card(row),number,episodeId:String(ep.id),image:shot(row.id,number),date:text(ep.createdAt).slice(0,10)})
    }
    if (!featured.length && !latest.length && !recent.length) throw invalid()
    return {featured,latest,recent,top:[],donghua:[],ovas:[]}
  }

  function filters(data) {
    const values = rows => [{value:'',label:''}, ...rows]
    const genres = Object.values(data.genresIdsMap || {})
      .filter(g=>g && text(g.name) && validSlug(g.slug) && !excluded.test(normalize(g.name+' '+g.slug)))
      .map(g=>({value:g.slug,label:text(g.name)})).sort((x,y)=>x.label.localeCompare(y.label,'es'))
    const [min,max] = listOf(data.years).map(Number)
    const years = []
    if (Number.isInteger(min) && Number.isInteger(max) && min>=1900 && max<=2100) {
      for(let y=max;y>=min;y--) years.push({value:String(y),label:String(y)})
    }
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(value=>({value,label:value}))
    return {genero:values(genres),fecha:values(years),letra:values(letters)}
  }

  async function list(params={}) {
    const query = new URLSearchParams()
    const q = text(params.q).slice(0,160)
    if (q) query.set('search',q)
    if (validSlug(params.genero) && !excluded.test(normalize(params.genero))) query.set('genre',params.genero)
    if (/^(?:19|20)\d{2}$/.test(params.fecha)) {
      query.set('minYear',params.fecha)
      query.set('maxYear',params.fecha)
    }
    if (/^[A-Z]$/.test(params.letra)) query.set('letter',params.letra)
    if (positive(params.p) && Number(params.p)>1) query.set('page',String(params.p))
    const data = payload(await globalThis.getHLText('/catalogo'+(query.size?'?'+query:'')))
    if (!Array.isArray(data.results) || !data.pagination) throw invalid()
    const {currentPage,totalPages} = data.pagination
    const pages = Math.min(1000,positive(totalPages)?Number(totalPages):1)
    const page = Math.min(pages,positive(currentPage)?Number(currentPage):1)
    const rows = data.results.filter(admissible)
    const items = await Promise.all(rows.map(async row=>{
      const known = featuredRows.get(row.slug)
      if (known && String(known.id)===String(row.id)) return adultRow(known) ? card(known) : null
      const closeMatch = q && (rows.length<=3 || normalize(q)===normalize(row.title))
      if (closeMatch || (rows.length<=2 && !adultRow(row))) {
        try {
          const show = await series(row.slug)
          return show.id===String(row.id) ? show : null
        } catch {return null}
      }
      return adultRow(row) ? card(row) : null
    }))
    return {items:items.filter(Boolean),page,pages,filters:filters(data)}
  }

  function verified(raw,slug) {
    if (!adultRow(raw) || raw.slug!==slug || !Array.isArray(raw.episodes)) throw invalid()
    const seen = new Set()
    const entries = raw.episodes.filter(ep=>{
      const number = numberOf(ep.number)
      if (!number || !positive(ep.id) || seen.has(number)) return false
      seen.add(number)
      return true
    }).sort((a,b)=>Number(a.number)-Number(b.number)).map(row=>({source:'hl',id:String(row.id),number:String(row.number)}))
    return {...card(raw),entries,total:entries.length,related:[]}
  }
  async function series(slug) {
    if (!validSlug(slug)) throw invalid()
    return verified(payload(await globalThis.getHLText('/media/'+slug)).media,slug)
  }
  function episodeCard(show,index) {
    const current = show.entries[index]
    const number = String(current.number)
    return {
      source:'hl',id:show.id,slug:show.slug,title:show.title,poster:show.poster,image:shot(show.id,number),
      number,episodeId:String(current.id),total:show.total,
      prev:numberOf(show.entries[index-1]?.number),next:numberOf(show.entries[index+1]?.number)
    }
  }
  async function episodes(show,page=1,load=series) {
    const current = await load(show?.slug)
    if (String(show.id)!==current.id) throw invalid()
    const start = (positive(page)?Number(page)-1:0)*16
    return {items:current.entries.slice(start,start+16).map((_,i)=>episodeCard(current,start+i)),total:current.total,pages:Math.max(1,Math.ceil(current.total/16))}
  }
  const address = value => {
    try {
      const url = new URL(value)
      if (url.protocol==='https:' && !url.username && !url.password && !url.port) return url.href
    } catch {}
    return ''
  }
  function sources(html,raw) {
    const embeds = {}
    for (const [language,items] of Object.entries(raw||{})) {
      if (!/^[A-Z][A-Z0-9_-]{0,15}$/i.test(language)) continue
      const links = listOf(items).map(x=>({server:text(x?.server),url:address(x?.url)})).filter(x=>x.server&&x.url)
      if (links.length) embeds[language]=links
    }
    if (!Object.keys(embeds).length) {
      const frame = html.match(/<iframe\b[^>]*\btitle=["']Episodio Embebido["'][^>]*>/i)?.[0]
      const url = address(frame?.match(/\ssrc=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&'))
      if (url) embeds.SUB=[{server:'Principal',url}]
    }
    if (!Object.keys(embeds).length) throw invalid()
    return embeds
  }
  async function episode(slug,number) {
    const n = numberOf(number)
    if (!validSlug(slug) || !n) throw invalid()
    const html = await globalThis.getHLText('/media/'+slug+'/'+n)
    const data = payload(html)
    const show = verified(data.media,slug)
    const index = show.entries.findIndex(ep=>String(ep.number)===n)
    const ep = data.episode
    if (index<0 || String(ep?.mediaId)!==show.id || String(ep.number)!==n || String(ep.id)!==String(show.entries[index].id)) throw invalid()
    return {...episodeCard(show,index),embeds:sources(html,data.embeds)}
  }

  globalThis.HLCatalog = {home,list,series,episodes,episode,payload,malFields,clear:()=>{generation++;featuredRows.clear()}}
})()
