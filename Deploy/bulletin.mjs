import {readJSON} from './wire.mjs'

// Fixed, anonymous requests. Nothing from the incoming request is sent upstream.
const queries={
  trends:`query NekoAtlas {
      Page(page:1,perPage:24) {
        media(type:ANIME,isAdult:false,status_in:[RELEASING,FINISHED],sort:[TRENDING_DESC]) {
          id idMal isAdult type status format title { romaji english native }
          genres seasonYear startDate { year } trending averageScore
          stats { scoreDistribution { score amount } }
          tags { name rank isGeneralSpoiler isMediaSpoiler isAdult }
          studios(isMain:true) { nodes { name } }
          description(asHtml:false)
        }
      }
    }`,
  calendar:`query NekoCalendar($start:Int,$end:Int) {
          Page(page:1,perPage:50) {
            airingSchedules(airingAt_greater:$start,airingAt_lesser:$end,sort:TIME) {
              airingAt episode media { id isAdult type title { romaji english } }
            }
          }
        }`
}
export const lifetime=Object.freeze({trends:3600,calendar:900})
const publisherWindow=2*3600
const fallbackWindow=24*3600

// Only previously validated public projections reach this function. A delayed
// publisher must never advance the source timestamp or revive past showtimes.
export function publishedView(kind,value,time,sourceExpiry=Infinity){
  if(!value||!Number.isSafeInteger(value.fetchedAt)||value.fetchedAt>time+60)return null
  const age=time-value.fetchedAt
  if(age>=fallbackWindow)return null
  const items=kind==='calendar'?value.items.filter(event=>event.date>time):value.items
  if(!items.length)return null
  const stale=age>=publisherWindow
  const expires=Math.min(sourceExpiry,value.fetchedAt+(stale?fallbackWindow:publisherWindow))
  const until=kind==='calendar'?Math.min(expires,...items.map(event=>event.date)):expires
  return {value:{...value,items,stale},until}
}
const entities={'&amp;':'&','&nbsp;':' ','&#039;':"'",'&quot;':'"'}
const safe=(x,n=96)=>{
  if(typeof x!=='string'||x.length>12000)return null
  // Decode one layer. Reject ambiguous labels that would change on republication.
  const s=x.replace(/<[^<>]*>/g,' ').replace(/&(?:amp|nbsp|#039|quot);/g,key=>entities[key]).replace(/\s+/g,' ').trim()
  return !s||/[<>\p{Cc}]|&(?:amp|nbsp|#039|quot);/u.test(s)||s.includes('://')?null:[...s].slice(0,n).join('').trim()
}
const explicit=x=>/^(hentai|ecchi|adult|erotica|18\+|explicit sex|nudity)$/i.test(x)
const number=(x,lo=1,hi=1e9)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi?x:null
const list=x=>Array.isArray(x)?x:[]
function series(m){
  if(!m||m.type!=='ANIME'||m.isAdult!==false||!number(m.id)||
    !['RELEASING','FINISHED'].includes(m.status)||!['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA'].includes(m.format))return
  const [title,...aliases]=[...new Set(['romaji','english','native'].map(k=>safe(m.title?.[k],180)).filter(Boolean))]
  const genres=list(m.genres).map(g=>safe(g,48)).filter(Boolean)
  if(!title||!genres.length||genres.length>32||genres.some(explicit))return
  const tags=list(m.tags).filter(t=>t?.isAdult===false&&t.isGeneralSpoiler===false&&t.isMediaSpoiler===false&&number(t.rank,50,100))
    .sort((a,b)=>b.rank-a.rank).map(t=>safe(t.name,60)).filter(t=>t&&!explicit(t))
  const dist=list(m.stats?.scoreDistribution)
  const votes=dist.length<=10&&new Set(dist.map(t=>t?.score)).size===dist.length&&dist.every(t=>number(t?.score,1,100)&&number(t.amount,0,1e8)!==null)
    ?dist.reduce((s,t)=>s+t.amount,0)||null:null
  return {id:m.id,idMal:number(m.idMal),format:m.format,title,aliases,genres,tags:[...new Set(tags)].slice(0,8),
    year:number(m.startDate?.year??m.seasonYear,1900,2200),score:number(m.averageScore,1,100),votes,
    studio:safe(m.studios?.nodes?.[0]?.name),trend:number(m.trending,0),
    summary:/~!|!~/.test(m.description)?null:safe(m.description,390)}
}

export function digest(kind,data,time){
  const page=data?.data?.Page
  if(!page||data.errors?.length)throw new Error('unavailable')
  const rows=[],used=new Set()
  if(kind==='calendar'){
    for(const event of list(page.airingSchedules).slice(0,50)){
      const m=event?.media,name=safe(m?.title?.romaji??m?.title?.english,160)
      if(m?.isAdult!==false||m.type!=='ANIME'||!name||explicit(name)||
        !number(event.airingAt,time,time+604800)||!number(event.episode,1,100000))continue
      const id=[m.id,name,event.episode].join('.')
      if(!used.has(id))rows.push({date:event.airingAt,name,episode:event.episode})
      used.add(id)
    }
  }else if(kind==='trends'){
    for(const m of list(page.media).slice(0,24)){
      const item=series(m)
      if(item&&!used.has(item.id)){used.add(item.id);rows.push(item)}
    }
  }
  if(!rows.length)throw new Error('empty')
  return {fetchedAt:time,stale:false,items:rows}
}

export async function generate(kind,send=fetch){
  const time=Math.floor(Date.now()/1000)
  const query=queries[kind]
  const variables=kind==='calendar'?{start:time,end:time+604800}:undefined
  const response=await send('https://graphql.anilist.co/',{
    method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json','User-Agent':'Neko/10.6'},
    redirect:'manual',signal:AbortSignal.timeout(4500),body:JSON.stringify({query,variables})
  })
  if(response.status!==200||!response.headers.get('Content-Type')?.startsWith('application/json')){
    const e=new Error('provider')
    e.status=response.status
    e.retry=Math.max(60,Math.min(3600,Number(response.headers.get('Retry-After'))||60))
    throw e
  }
  // Publish the same derived, spoiler-filtered bulletin for everyone. Never
  // store GraphQL responses, headers, cookies or unfiltered descriptions.
  const value=digest(kind,await readJSON(response,524288),time)
  const ttl=/no-store/i.test(response.headers.get('Cache-Control')||'')?0:lifetime[kind]
  return {value,ttl}
}

// Validate and project a signed-in publisher's bulletin again at the boundary.
// No unknown properties, links, arbitrary HTML or publication dates are stored.
export function publication(kind,raw,now){
  const time=raw?.fetchedAt
  if(!number(time,now-600,now+60)||!Array.isArray(raw.items))throw new Error('time')
  const items=[]
  const label=(v,max)=>{
    if(typeof v!=='string'||v.length>max*2||safe(v,max)!==v)throw new Error('label')
    return v
  }
  const labels=(values,count,size)=>{
    if(!Array.isArray(values)||values.length>count||values.some(explicit))throw new Error('labels')
    return values.map(v=>label(v,size))
  }
  for(const r of raw.items){
    if(kind==='calendar'){
      if(!number(r.date,time,time+604800)||!number(r.episode,1,100000)||explicit(r.name))throw new Error('event')
      items.push({date:r.date,episode:r.episode,name:label(r.name,160)})
    }else{
      if(!number(r.id)||!['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA'].includes(r.format))throw new Error('entry')
      items.push({id:r.id,idMal:number(r.idMal),format:r.format,title:label(r.title,180),
        aliases:labels(r.aliases,2,180),genres:labels(r.genres,32,48),tags:labels(r.tags,8,60),
        year:number(r.year,1900,2200),score:number(r.score,1,100),votes:number(r.votes),
        studio:r.studio?label(r.studio,96):null,trend:number(r.trend,0),
        summary:r.summary?label(r.summary,390):null})
    }
  }
  if(!items.length||items.length>(kind==='trends'?24:50))throw new Error('count')
  return {fetchedAt:time,stale:false,items}
}
