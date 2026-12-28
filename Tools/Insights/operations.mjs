import {probe} from '../../Deploy/ops-probes.mjs'
import {eventNames,serviceNames} from '../../Deploy/ops-events.mjs'
import {checks} from '../../Deploy/ops-store.mjs'
import {dateLabel,localDay} from '../../Deploy/usage-wire.mjs'

const sources=[
  ['JKAnime','jkanime.net/'],['AnimeAV1','animeav1.com/'],['TíoAnime','tioanime.com/'],
  ['HentaiLA','hentaila.com/hub'],['Hentai.tv','hentai.tv/'],['AniList','anilist.co/'],
  ['MyAnimeList','myanimelist.net/'],['MP4Upload','www.mp4upload.com/'],
  ['YourUpload','www.yourupload.com/'],['OK.ru','ok.ru/']
]
// These checks run only at the operator’s request. Never forward any caller
// headers, follow redirects, issue searches or retrieve actual media.
async function head([name,path],send){
  const start=Date.now(),at=new Date(start).toISOString()
  try{
    const response=await send(new Request('https://'+path,{method:'HEAD',redirect:'manual',
      credentials:'omit',signal:AbortSignal.timeout(6000)}))
    const status=response.status
    const ok=status===200&&/^text\/html/i.test(response.headers.get('content-type')||'')&&
      response.headers.get('cf-mitigated')!=='challenge'
    return {name,at,ok,status,ms:Date.now()-start}
  }catch{return {name,at,ok:false,status:0,ms:Date.now()-start}}
}
export async function connectivity(external=true,send=fetch){
  const [live,sites]=await Promise.all([
    Promise.all(['api','web','updates','usage'].map(name=>probe(name,send))),
    external?Promise.all(sources.map(x=>head(x,send))):[]
  ])
  return {live,sources:sites}
}

const uint=v=>Number.isSafeInteger(v)&&v>=0
const fields=(obj,keys)=>!!obj&&keys.every(k=>uint(obj[k]))
const single=(rows,names,validate)=>Array.isArray(rows)&&rows.length<=names.size&&
  new Set(rows.map(r=>r.name)).size===rows.length&&rows.every(r=>names.has(r.name)&&validate(r))
const billing=r=>fields(r,['requests','deep','micros','failures','input','output'])&&r.failures<=r.requests
function validBudget(m,today){
  return m.day===today&&m.month===today.slice(0,7)&&typeof m.enabled==='boolean'&&
    fields(m.limits,['day','month','linked','guest'])&&uint(m.inFlight)&&
    [m.current,m.previous,m.today].every(billing)&&Array.isArray(m.models)&&m.models.length<=50&&
    m.models.every(r=>billing(r)&&['openai','anthropic'].includes(r.provider)&&/^[\w.:-]{1,70}$/.test(r.model))&&
    Array.isArray(m.cooldowns)&&m.cooldowns.every(c=>uint(c.until)&&['anthropic','openai'].includes(c.provider))&&
    Array.isArray(m.daily)&&m.daily.length===30&&m.daily.every((r,i)=>billing(r)&&
      r.day===dateLabel(Date.parse(today)/86400000-29+i))
}
function validService(r){
  return fields(r,['requests','ok','limited','clientErrors','errors','ms','slow','hit','miss'])&&
    r.ok+r.limited+r.clientErrors+r.errors===r.requests&&r.hit+r.miss<=r.requests&&r.slow<=r.requests
}
export function validateOperations(data,now=Date.now()){
  const age=now-Date.parse(data.generatedAt)
  if(data.schema!==1||!Number.isFinite(age)||age< -300000||age>35*60000||
    data.today!==dateLabel(localDay(now))||!(Date.parse(data.since)<=Date.parse(data.generatedAt))||
    !single(data.checks,new Set(checks),r=>typeof r.ok==='boolean'&&fields(r,['status','ms','passed','samples'])&&
      (r.healthy===undefined||uint(r.healthy)&&r.healthy<=r.passed)&&r.passed<=r.samples&&r.samples<=144&&
      r.status<=599&&Number.isFinite(Date.parse(r.at))&&Date.parse(r.at)<=Date.parse(data.generatedAt))||
    data.checks.length!==checks.length)throw Error('Invalid or stale service report')
  for(const window of [1,7,30]){
    const {events,services}=data.periods[window]
    if(!events||Array.isArray(events)||typeof events!=='object'||
      !Object.entries(events).every(([name,n])=>eventNames.has(name)&&uint(n))||
      !single(services,serviceNames,validService))throw Error('Invalid service counters')
  }
  // A budget rollover or missing ledger must not hide fresh uptime results.
  const community=fields(data.community,['households','profiles','friends','pending','invitations'])?
    data.community:null
  return {...data,community,mika:data.mika&&validBudget(data.mika,data.today)?data.mika:null}
}
