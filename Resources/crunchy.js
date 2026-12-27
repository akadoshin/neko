;(() => {
  'use strict'
  const P=globalThis.NekoPlatforms
  const list=v=>Array.isArray(v)?v:[]
  const regions={CO:'Colombia',MX:'México',PE:'Perú',CL:'Chile',AR:'Argentina',EC:'Ecuador',ES:'España',US:'Estados Unidos'}
  const book=list(globalThis.nekoSeriesCO)
  const verified=new Map()
  const episodes=new Map()
  const active=new Map()
  const date=()=>Date.now()
  const local=row=>P.safe(row)&&(row.source==='jk'||(!row.source&&row.slug))
  const key=title=>P.name(title).key
  const sameTitle=(item,entry)=>{
    const a=P.describe(item),b=P.describe(entry)
    return a.season===b.season&&a.part===b.part&&(!a.date||!b.date||a.date===b.date)
      &&(!a.kind||!b.kind||a.kind===b.kind)&&!!P.match(item,[entry])
  }
  function checkedURL(url){
    if(typeof url!=='string'||!/^https:\/\/(?:www\.)?crunchyroll\.com\/(?:(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:series|movie)\/[a-z\d]{5,20}(?:\/[a-z\d][a-z\d_-]{0,195})?|[a-z\d][a-z\d_-]{0,195})\/?$/i.test(url))return ''
    const single=url.replace(/^https:\/\/(?:www\.)?crunchyroll\.com\//,'').replace(/\/$/,'')
    if(/^(?:search|store|news|premium|home|watch|series|movie|login|app|offers?|auth|account|activate|settings|[a-z]{2}(?:-[a-z]{2})?)$/i.test(single))return ''
    return P.providers({externalLinks:[{url,type:'STREAMING'}]}).find(row=>row.name==='Crunchyroll')?.url||''
  }
  function link(entry){
    const urls=list(entry?.externalLinks).filter(x=>x?.type==='STREAMING').map(x=>checkedURL(x.url)).filter(Boolean)
    if(!P.safe(entry))return ''
    return urls.find(s=>/\/(?:series|movie)\//.test(s))||urls[0]||''
  }
  const editionsByName=new Map()
  for(const edition of book){
    if(!checkedURL(edition.url))continue
    for(const name of new Set([edition.title,...list(edition.aliases)].map(key).filter(Boolean))){
      const id=edition.year+'/'+name
      editionsByName.set(id,editionsByName.has(id)?null:edition)
    }
  }
  function curated(row){
    if(!local(row)){
      if(!P.safe(row)||!['av','tio'].includes(row.source))return null
      const edition=editionsByName.get(row.year+'/'+key(row.title))
      if(!edition||P.describe(row).kind!=='tv')return null
      return sameTitle(row,{...edition,synonyms:edition.aliases})?edition:null
    }
    const entry=book.find(x=>x.slug===row.slug)
    if(!entry||!checkedURL(entry.url))return null
    if(!sameTitle(row,{...entry,synonyms:entry.aliases}))return null
    return entry
  }
  const fresh=entry=>{
    const checked=Date.parse(entry?.checked+'T00:00:00Z')
    return date()>=checked-86400000&&date()-checked<45*86400000
  }
  const token=(row,region)=>region+'|'+row.slug
  function noteEpisodes(show,result){
    if(!local(show)||!Array.isArray(result?.items))return
    if(result.items.some(ep=>ep.slug===show.slug&&ep.source==='jk'&&ep.number))episodes.delete(show.slug)
    else if(!result.total&&result.pages===1){
      if(episodes.size>=80)episodes.delete(episodes.keys().next().value)
      episodes.set(show.slug,date()+150000)
    }
  }
  function lookup(row,region){
    const edition=curated(row)
    const memory=local(row)&&verified.get(token(row,region))
    if(memory&&memory.until>date()&&sameTitle(row,memory.show)){
      return {...memory,url:memory.url||edition?.url||''}
    }
    if(!edition)return null
    return {direct:region==='CO'&&fresh(edition),url:edition.url,season:edition.season,checked:edition.checked}
  }
  function priority(rows,region,query=''){
    const q=key(query)
    const points=row=>{
      if(row.source==='official')return 50
      const title=key(row.title)
      const rank=!q||title===q?0:title.startsWith(q)?1:title.includes(q)?2:3
      return rank*2+Number(!lookup(row,region)?.direct)
    }
    return rows.map(item=>({item,value:points(item)})).sort((a,b)=>a.value-b.value).map(pair=>pair.item)
  }
  function picks(region){
    const rows=book.map(x=>({source:'jk',title:x.title,slug:x.slug,year:String(x.year),type:'Serie'}))
    for(const memo of verified.values()){
      if(memo.region===region&&memo.direct&&memo.playable&&memo.until>date()&&!rows.some(x=>x.slug===memo.show.slug))rows.push(memo.show)
    }
    return rows.filter(x=>lookup(x,region)?.direct&&!(episodes.get(x.slug)>date()))
  }
  function aliases(query,items){
    const q=key(query)
    if(!q)return []
    return book.filter(x=>[x.title,...list(x.aliases)].some(t=>key(t)===q)&&!items.some(y=>local(y)?y.slug===x.slug:curated(y)===x))
      .map(x=>({source:'jk',title:x.title,slug:x.slug,year:String(x.year),type:'Serie'}))
  }
  function candidate(show,entries){
    if(!P.safe(show)||show.source==='official')return null
    const possible=list(entries).filter(entry=>sameTitle(show,entry))
    return P.match(show,possible)
  }
  function outside(media,existing){
    const shows=[]
    for(const entry of P.unique(media,existing)){
      const url=link(entry)
      const title=entry?.title?.romaji||entry?.title?.english
      const partner=P.providers(entry).find(row=>row.name==='YouTube'&&/^https:\/\/(?:www\.)?youtube\.com\/(?:watch\?v=[\w-]{11}|playlist\?list=PL[\w-]{10,70})$/.test(row.url))
      if(!(url||partner)||!title||!Number.isSafeInteger(entry.id)||entry.id<=0)continue
      if(existing.some(row=>row.platformMatch?.id===entry.id))continue
      if(entry.format==='SPECIAL'){
        const short=title.replace(/\s+No[.]?\s*\d+(?:\s*\+\s*\d+)?\s*[:：]\s*/i,' ')
        if(short!==title&&existing.some(row=>local(row)&&key(row.title)===key(short)
          &&(!row.year||!P.describe(entry).date||Number(row.year)===P.describe(entry).date)))continue
      }
      const image=entry.coverImage?.large
      const poster=typeof image==='string'&&/^https:\/\/s4\.anilist\.co\/[a-zA-Z0-9_.\/-]+$/.test(image)?image:''
      const aliases=[entry.title?.english,entry.title?.romaji].filter(s=>s&&s!==title&&s.length<=100)
      shows.push({source:'official',slug:'anilist-'+entry.id,id:String(entry.id),title,
        type:entry.format||'',year:String(entry.startDate?.year||entry.seasonYear||''),poster,aliases,synonyms:aliases,
        platformMatch:entry,crURL:url,service:partner?.name||'',videoURL:partner?.url||''})
    }
    return shows
  }
  function request(row,media,region){
    if(!local(row)||!Object.hasOwn(regions,region))return null
    const edition=curated(row)
    const parsed=P.describe(row)
    if(!edition&&parsed.kind!=='tv')return null
    const year=parsed.date||edition?.year
    if(!year||parsed.part)return null
    const season=parsed.season||edition?.season||1
    const clean=s=>typeof s==='string'?s.replace(/\s*(?:\(\s*TV\s*\)|(?:\d+(?:st|nd|rd|th)?\s+(?:season|temporada)|(?:season|temporada|s|t)\s*\d+))\s*$/i,'').trim():''
    const titles=[row.title,...list(edition?.aliases),media?.title?.english,media?.title?.romaji,media?.title?.native]
    const names=[...new Set(titles.map(clean).filter(t=>t&&t.length<=140&&!P.name(t).season&&!P.name(t).part))]
    if(!names.length)return null
    return {title:names[0],aliases:names.slice(1,6),format:'TV',season,region,year}
  }
  async function check(row,media,region,playable){
    if(!globalThis.tmdbConfigured||!local(row))return
    const data=request(row,media,region)
    if(!data)return
    const k=token(row,region)
    const cached=verified.get(k)
    if(cached&&cached.until>date()&&sameTitle(row,cached.show)){
      cached.playable=playable
      return
    }
    if(active.has(k))return active.get(k)
    const work=(async()=>{
      const json=await window.webkit.messageHandlers.availability.postMessage(JSON.stringify(data))
      const value=JSON.parse(json)
      if(value.region!==region||value.season!==data.season||!['direct','other'].includes(value.status))return
      const {title,slug,source,year,type,poster}=row
      if(verified.size>=80)verified.delete(verified.keys().next().value)
      verified.set(k,{region,season:data.season,direct:value.status==='direct',url:link(media),show:{title,slug,source,year,type,poster},playable,until:date()+3600000})
    })()
    active.set(k,work)
    try{await work}finally{active.delete(k)}
  }
  globalThis.NekoCrunch={regions,checkedURL,link,lookup,priority,picks,aliases,candidate,outside,request,check,noteEpisodes}
})()
