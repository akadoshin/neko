;(() => {
  'use strict'

  const list = rows => Array.isArray(rows) ? rows : []
  const integer = value => Number.isSafeInteger(+value) && +value > 0 ? +value : 0
  const clean = value => typeof value==='string' ? value.trim() : ''
  const safe = row => !!row && !['ht','hl'].includes(row.source) && !row.isAdult && !row.adult && !list(row.genres).some(g=>/^(?:hentai|adultos?|er[oó]tica|\+?18\+?)$/i.test(clean(g)))
  const year = value => Number(String(value||'').match(/\b(?:19|20)\d{2}\b/)?.[0]) || 0
  const dateSuffix = /\s*[\[(]((?:19|20)\d{2})[\])]\s*$/
  const latin = text => clean(text).normalize('NFKC').toLowerCase()
    .replace(/ō/g,'ou').replace(/ū/g,'uu').normalize('NFKD')
    .replace(/([a-z])[\u0300-\u036f]+/g,'$1').normalize('NFC')
  const format = value => {
    const f=latin(value).replace(/[\W_]/g,'')
    if (f==='tvshort')return 'tv_short'
    if (/^(?:tv|series?|tvanime|tvseries|tvserie|serietv)$/.test(f))return 'tv'
    if (/^(?:movie|peliculas?|film)$/.test(f))return 'movie'
    if (/^ovas?$/.test(f))return 'ova'
    if (/^onas?$/.test(f))return 'ona'
    if (/^(?:especial(?:es)?|specials?|tvspecial)$/.test(f))return 'special'
    if (/^(?:music|musica)$/.test(f))return 'music'
    return f==='cm'||f==='pv' ? f : ''
  }
  function name(value){
    const title=latin(value).replace(dateSuffix,'')
      .replace(/\s*(?:[[(]\s*|[-–—|]\s*)(?:latino|espanol latino|castellano|sub espanol|english dub|tv)\s*[\])]?\s*$/,'')
      .replace(/×/g,'x').replace(/&/g,' and ')
      .replace(/[^\p{Letter}\p{Number}]+/gu,' ').trim()
      .replace(/\b(\d+)(?:st|nd|rd|th|a|da|ra|ta)? (?:season|temporada)\b/g,'season $1')
      .replace(/\b(?:season|temporada|s|t) ?(\d+)\b/g,'season $1')
      .replace(/\b(?:part|parte|cour) ?(\d+)\b/g,'part $1')
      .replace(/\b(\d+)(?:st|nd|rd|th) part\b/g,'part $1')
    return {key:title.replace(/ /g,''),season:integer(title.match(/\bseason (\d+)\b/)?.[1]),
      part:integer(title.match(/\bpart (\d+)\b/)?.[1])}
  }
  function describe(row){
    const titles=typeof row.title==='string'?[row.title,...(row.source==='official'?list(row.aliases):[])]:[row.title?.romaji,row.title?.english,row.title?.native]
    const primary=titles.filter(clean).map(name).filter(n=>n.key)
    const season=primary.find(n=>n.season)?.season||0
    const part=primary.find(n=>n.part)?.part||0
    const date=year(row.startDate?.year)||year(row.seasonYear)||year(row.year)||year(clean(titles[0]).match(dateSuffix)?.[1])
    const names=new Map(primary.map(n=>[n.key,2]))
    if(season&&season<=99&&!part){
      for(const title of titles.filter(clean)){
        const numbered=title.match(/^(.+?)\s+([1-9]\d?)$/)
        if(numbered&&Number(numbered[2])===season&&titles.some(t=>name(t).season===season)){
          names.set(name(numbered[1]+' Season '+season).key,2)
        }
      }
    }
    for (const alias of list(row.synonyms)){
      const a=name(alias)
      if(!a.key||names.has(a.key)||a.season&&season&&a.season!==season||a.part&&part&&a.part!==part)continue
      const aliasYear=year(clean(alias).match(dateSuffix)?.[1])
      if(aliasYear&&aliasYear!==date)continue
      names.set(a.key,1)
    }
    return {row,season,part,date,names,kind:format(row.format||row.type),total:integer(row.episodes)||integer(row.total)}
  }
  function score(a,b){
    if(a.date&&b.date&&a.date!==b.date||a.kind&&b.kind&&a.kind!==b.kind)return 0
    if(a.season!==b.season||a.part!==b.part)return 0
    if(integer(a.row.idMal)&&integer(b.row.idMal)&&integer(a.row.idMal)!==integer(b.row.idMal))return 0
    let strength=0
    for(const [key,weight] of a.names){
      if(b.names.has(key))strength=Math.max(strength,weight+b.names.get(key))
    }
    if(strength<3)return 0
    const sameYear=a.date&&a.date===b.date
    return strength*8+Number(!!sameYear)*4+Number(!!a.kind&&a.kind===b.kind)*2+Number(!!a.total&&a.total===b.total)
  }
  const sameId = (a,b) => ['id','idMal'].some(k=>integer(a[k])&&integer(a[k])===integer(b[k]))
  function match(show,media){
    if(!safe(show))return null
    const target=describe(show)
    let best=0,choice=null,ambiguous=false
    for(const entry of list(media)){
      if(!safe(entry))continue
      const value=score(target,describe(entry))
      if(value>best){choice=entry;best=value;ambiguous=false}
      else if(choice&&value===best&&!sameId(choice,entry))ambiguous=true
    }
    return ambiguous?null:choice
  }

  const hosts = new Map([
    ['crunchyroll.com','Crunchyroll'],['hulu.com','Hulu'],['netflix.com','Netflix'],
    ['primevideo.com','Prime Video'],['disneyplus.com','Disney+'],['hidive.com','HIDIVE'],
    ['tubitv.com','Tubi TV'],['bilibili.tv','Bilibili'],['bilibili.com','Bilibili'],
    ['iq.com','iQIYI'],['youtube.com','YouTube'],['hoopladigital.com','Hoopla'],
    ['adultswim.com','Adult Swim']
  ])
  const slug='[A-Za-z0-9][A-Za-z0-9_-]{0,195}'
  const locale='(?:[A-Za-z]{2}(?:-[A-Za-z]{2})?/)?'
  const uuid='[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}'
  const blocked=/^(?:redirect|login|logout|signup|auth|oauth|account|go|out|link|embed)\/?$/i
  const routes=Object.fromEntries(Object.entries({
    'crunchyroll.com':slug+'|'+locale+'(?:watch|series|movie)/[a-zA-Z0-9]{5,20}(?:/'+slug+')?',
    'hulu.com':slug+'|(?:series|movie|watch)/'+slug,
    'netflix.com':locale+'(?:title|watch)/[0-9]{4,12}',
    'primevideo.com':locale+'detail/(?:'+slug+'/)?[a-zA-Z0-9]{8,36}',
    'disneyplus.com':locale+'(?:(?:series|movies)/'+slug+'/[a-zA-Z0-9]{5,24}|browse/entity-'+uuid+'(?:[?]season='+uuid+')?)',
    'hidive.com':'(?:tv|movies|season|show|stream|series|video)/'+slug+'(?:/'+slug+')?',
    'tubitv.com':'(?:series|movies|tv-shows)/[0-9]+(?:/'+slug+')?',
    'bilibili.tv':locale+'(?:play|media)/[0-9]+(?:/[0-9]+)?',
    'bilibili.com':'bangumi/(?:media/md|play/(?:ss|ep))[0-9]+',
    'iq.com':'(?:album|play)/'+slug,
    'youtube.com':'playlist[?]list=PL[a-zA-Z0-9_-]{10,70}|watch[?]v=[a-zA-Z0-9_-]{11}',
    'hoopladigital.com':'(?:series|television|movie)/'+slug+'/[0-9]+',
    'adultswim.com':'videos/'+slug+'(?:/'+slug+')?'
  }).map(([domain,pattern])=>[domain,new RegExp('^(?:'+pattern+')/?$')]))
  function link(value,number){
    if(typeof value!=='string'||value.length>1024||!/^https?:\/\/[a-z0-9.-]+\//.test(value)||
       /[^!-~]|[%\\#]/.test(value)||/\/\.{1,2}(?:\/|$)/.test(value))return null
    let u
    try{u=new URL(value)}catch{return null}
    const host=u.hostname.replace(/^www\./,'')
    const name=hosts.get(host)
    if(!name||u.port||u.username||u.password)return null
    u.protocol='https:'
    const path=u.href.slice(u.origin.length+1)
    if(u.href.length>1024||blocked.test(path)||!routes[host].test(path))return null
    if(number&&/(?:^|\/)(?:series|playlist|media|album|title|show|season|tv|detail|browse)(?:\/|\?|$)/.test(path))return null
    return {name,url:u.href,number}
  }
  const episodeNumber = value => /^\d{1,6}(?:\.\d{1,4})?$/.test(String(value)) ? String(Number(value)) : ''
  function providers(entry,number=''){
    if(!safe(entry))return []
    const selected=new Map()
    const desired=episodeNumber(number)
    if(desired&&(!integer(entry.episodes)||Number(desired)<=integer(entry.episodes))){
      for(const ep of list(entry.streamingEpisodes)){
        const n=clean(ep?.title).match(/^(?:episode|ep\.?|episodio|cap[ií]tulo)\s*#?\s*(\d+(?:\.\d+)?)\s*(?:$|[-–—:|])/i)?.[1]
        if(episodeNumber(n)!==desired)continue
        const row=link(ep.url,desired)
        if(row&&!selected.has(row.name))selected.set(row.name,row)
      }
    }
    for(const ext of list(entry.externalLinks)){
      if(ext?.type!=='STREAMING')continue
      const row=link(ext.url,'')
      if(row&&!selected.has(row.name))selected.set(row.name,row)
    }
    return [...selected.values()]
  }
  function unique(media,existing){
    const known=list(existing).filter(safe).map(describe)
    const extra=[]
    for(const entry of list(media)){
      if(!safe(entry))continue
      const candidate=describe(entry)
      if(!candidate.names.size||known.some(show=>score(show,candidate)))continue
      const options=providers(entry).length
      const index=extra.findIndex(other=>sameId(other.row,entry)||score(other,candidate))
      if(index<0)extra.push({...candidate,options})
      else if(options>extra[index].options)extra[index]={...candidate,options}
    }
    return extra.map(row=>row.row)
  }
  async function inCatalog(media,existing,query,api,alive=()=>true){
    const wanted=unique(media,existing)
    const restoring=media?.length===1&&media[0]?.source==='official'
    const used=new Set([name(query).key])
    const titles=[]
    for(const entry of wanted){
      const names=typeof entry.title==='string'?[entry.title,...(restoring?list(entry.aliases):[])]:[entry.title?.romaji,entry.title?.english]
      if(restoring){
        for(const text of names){
          if(titles.length===3)break
          if(!clean(text)||text.length>100||used.has(name(text).key))continue
          titles.push(text)
          used.add(name(text).key)
        }
        continue
      }
      const alias=names.find(text=>clean(text)&&text.length<=100&&!used.has(name(text).key))
      if(!alias)continue
      titles.push(alias)
      used.add(name(alias).key)
      if(titles.length===3)break
    }
    if(!alive()||!wanted.length)return []
    const scope=['av','tio','yt'].some(source=>api.adapters?.has(source))?'anime':'jk'
    const pages=await Promise.allSettled(titles.map(q=>api.aliasCandidates?api.aliasCandidates(q,restoring):api.list({q},scope)))
    if(!alive())return []
    if(pages.length&&pages.every(result=>result.status==='rejected'))throw new Error('Búsqueda no disponible')
    const seen=new Set(list(existing).filter(it=>safe(it)).map(it=>it.source+':'+it.slug))
    const candidates=[]
    for(const result of pages){
      for(const row of list(result.value?.items)){
        const id=row.source+':'+row.slug
        if(!['jk','av','tio','yt'].includes(row.source)||seen.has(id)||!match(row,wanted))continue
        seen.add(id)
        candidates.push(row)
      }
    }
    if(restoring&&candidates.length>4)return []
    const found=await Promise.allSettled(candidates.slice(0,4).map(async row=>{
      const show=await api.series(row.slug,row.source)
      const entry=match(show,wanted)
      if(!entry||!alive()||show.source!==row.source||show.slug!==row.slug)return null
      if(restoring){
        const a=describe(entry),b=describe(show)
        if(a.season!==b.season||a.part!==b.part)return null
      }
      const page=await api.episodes(show)
      if(!page.items.some(ep=>ep.source===show.source&&ep.slug===show.slug&&ep.number))return null
      return {...show,platformMatch:entry}
    }))
    if(!alive())return []
    const failed=found.some(result=>result.status==='rejected')
    const playable=found.map(result=>result.value).filter(Boolean)
    if(failed&&!playable.length)throw new Error('No se pudieron comprobar los episodios.')
    if(restoring&&playable.length>1){
      // Dos ediciones completas se resuelven juntas solo con identidad, año y formato concordantes.
      const first=describe(playable[0])
      if(!first.date||!first.kind||!playable.every((show,i)=>{
        const candidate=describe(show)
        return candidate.kind===first.kind&&candidate.date===first.date&&playable.slice(0,i)
          .every(other=>other.source!==show.source&&api.matches?.(other,show))
      }))return []
    }
    const rows=[],resolved=new Set()
    for(const {value:row} of found){
      if(!row||resolved.has(row.platformMatch))continue
      resolved.add(row.platformMatch)
      rows.push(row)
    }
    return rows
  }
  globalThis.NekoPlatforms={safe,match,providers,unique,inCatalog,describe,name}
})()
