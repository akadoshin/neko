import {readJSON} from '../wire.mjs'

const encode=value=>[...new Uint8Array(value)].map(n=>n.toString(16).padStart(2,'0')).join('')
const valid=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
export const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)))
export const digest=async value=>encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
export const lifetime=14400
export const sessionCookie=(key,seconds=lifetime)=>'__Host-neko-operator='+key+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds
export function cookie(request){
  const candidates=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('__Host-neko-operator='))
  if(candidates.length!==1)return null
  const key=candidates[0].slice('__Host-neko-operator='.length)
  return valid(key)?key:null
}
export function safeWrite(request,origin){
  return request.method==='POST'&&request.headers.get('Origin')===origin&&
    (!request.headers.has('Sec-Fetch-Site')||request.headers.get('Sec-Fetch-Site')==='same-origin')&&
    request.headers.get('X-Neko-Console')==='1'&&
    /^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||'')
}
export const parse=async(request,limit=1024)=>{
  try{return await readJSON(request,limit)}catch{return null}
}
export const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
export const validLogin=data=>exact(data,['ticket'])&&valid(data.ticket)
function validCounts(files){
  return Array.isArray(files)&&files.length>0&&files.length<=1000&&
    files.every(f=>exact(f,['version','date','mac','iphone','updates'])&&
      typeof f.version==='string'&&/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(f.version)&&
      typeof f.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(f.date)&&Number.isFinite(Date.parse(f.date))&&
      [f.mac,f.iphone,f.updates].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e10))&&
    new Set(files.map(f=>f.version)).size===files.length
}
export function validAction(data){
  if(!data||typeof data.action!=='string')return false
  if(['refresh','counts'].includes(data.action)&&exact(data,['action','files']))return validCounts(data.files)
  if(['sources','checks','refresh','community'].includes(data.action))return exact(data,['action'])
  if(data.action==='feeds'){
    if(!['both','trends','calendar'].includes(data.selection))return false
    if(exact(data,['action','selection']))return true
    const b=data.bulletins
    return Boolean(exact(data,['action','selection','bulletins'])&&b&&typeof b==='object'&&
      Object.keys(b).length&&Object.keys(b).every(key=>['trends','calendar'].includes(key)&&
        (data.selection==='both'||data.selection===key)&&exact(b[key],['fetchedAt','stale','items'])&&
        b[key].stale===false&&Number.isSafeInteger(b[key].fetchedAt)&&Array.isArray(b[key].items)&&
        b[key].items.length>0&&b[key].items.length<=(key==='trends'?24:50)))
  }
  if(data.action!=='mika'||!exact(data,['action','settings']))return false
  const keys=['revision','day','month','linked','guest','pauseMinutes']
  const v=data.settings
  return exact(v,keys)&&keys.every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)&&[0,15,60,240].includes(v.pauseMinutes)
}

// KV is used only to verify grants written by the operator's local Wrangler
// session. A synchronous transaction consumes the grant even under a KV replay.
export class Sessions{
  constructor(storage){
    this.storage=storage
    this.kv=storage.kv
  }
  prune(now){
    for(const [key,expires] of this.kv.list({prefix:'auth:'})){
      if(expires<=now)this.kv.delete(key)
    }
  }
  async exchange(grants,owner,key,session,now){
    if(!valid(key)||!valid(session))return false
    const grant=await grants.get('grant:'+key,{type:'json'})
    now=Math.max(now,Date.now())
    if(!grant||grant.owner!==owner||!Number.isSafeInteger(grant.until)||grant.until<=now||grant.until>now+210000)return false
    return this.storage.transactionSync(()=>{
      this.prune(now)
      const used='auth:used:'+key
      if(this.kv.get(used))return false
      this.kv.put(used,grant.until)
      this.kv.put('auth:session:'+session,now+lifetime*1000)
      return true
    })
  }
  authorized(hash,now){
    if(!valid(hash))return false
    const key='auth:session:'+hash
    const expiry=this.kv.get(key)
    if(expiry>now)return true
    if(expiry)this.kv.delete(key)
    return false
  }
  revoke(hash){if(valid(hash))this.kv.delete('auth:session:'+hash)}
}
