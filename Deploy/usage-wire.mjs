import {readJSON} from './wire.mjs'
import {parsePresence} from './presence.mjs'

export const counters=Object.freeze([
  'launches','sessions','activeSeconds','playSeconds','plays','completions','earlyExits',
  'errors','stalls','stallSeconds','searches','mika','together','saves','downloads','startupMs','startupSamples'
])
const max={activeSeconds:86400,playSeconds:86400,stallSeconds:86400,startupMs:86400000}
const dayMs=86_400_000
// Bogotá uses UTC−05 year-round. An integer calendar day keeps all SQL windows inclusive.
export const localDay=ms=>Math.floor((ms-18_000_000)/dayMs)
export const dateLabel=day=>new Date(day*dayMs).toISOString().slice(0,10)
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const only=(x,keys)=>Object.keys(x).every(k=>keys.includes(k))
export function parseUsage(input,today){
  if(!record(input)||input.v!==1||typeof input.token!=='string'||!/^[a-f0-9]{64}$/.test(input.token))return
  const base=['v','token','action']
  if(input.action==='delete'&&only(input,base))return {erase:true}
  if(input.action!=='record'||!only(input,[...base,'day','platform','version','kind','counts']))return
  const {day,platform,version,kind,counts}=input
  if(!['mac','iphone'].includes(platform)||!['new','existing','unknown'].includes(kind))return
  if(typeof version!=='string'||!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version))return
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return
  const d=Date.parse(day+'T00:00:00Z')/dayMs
  if(!Number.isInteger(d)||d<today-6||d>today||dateLabel(d)!==day)return
  if(!record(counts)||!only(counts,counters))return
  for(const [k,n] of Object.entries(counts)){
    if(!Number.isSafeInteger(n)||n<0||n>(max[k]??10000))return
  }
  if(!Object.values(counts).some(n=>n>0))return
  return {d,platform,version,kind,values:counters.map(k=>counts[k]??0)}
}
const reply=status=>new Response(null,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex',
  ...(status===405?{Allow:'POST'}:{}),...(status===429?{'Retry-After':'60'}:{})
}})
export async function accept(request,env,submit,now=Date.now()){
  const u=new URL(request.url)
  if(u.pathname!=='/v1/usage')return reply(404)
  if(request.method!=='POST')return reply(405)
  if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&u.protocol!=='https:')return reply(400)
  const headers=request.headers
  if(u.search||['Cookie','Authorization','Origin','Referer','Content-Encoding'].some(k=>headers.has(k)))return reply(400)
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers.get('Content-Type')||''))return reply(415)
  // Network addresses stay in the provider's short-lived edge limiter.
  const key=headers.get('CF-Connecting-IP')||'local'
  if(!(await env.INGEST.limit({key})).success)return reply(429)
  let input
  try{input=await readJSON(request,1536)}catch(e){return reply(e instanceof RangeError?413:400)}
  const parsed=input?.action==='presence'?parsePresence(input):parseUsage(input,localDay(now))
  if(!parsed)return reply(400)
  if(parsed.erase&&!(await env.ERASE.limit({key})).success)return reply(429)
  const bytes=new TextEncoder().encode((parsed.presence?'neko-presence-v1/':'neko-usage-v1/')+input.token)
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
  return reply(await submit(id,parsed))
}
