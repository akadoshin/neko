// Account credentials stay in the native app. A browser gets only a
// single-use pairing grant and a capability for its own subscription.
import {buildPushPayload} from '@block65/webcrypto-web-push'
import {json,limit,method,readJSON} from './wire.mjs'

const minute=60000,day=1440*minute,alphabet='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const maxScreens=6
// FCM can return Gone for a new, valid Chrome endpoint during registration.
// Only defer delivery in that window. Keep the pairing UI and room creation fast.
const activationMs=6000
const fcm=endpoint=>endpoint.startsWith('https://fcm.googleapis.com/')
const ok=fields=>({status:200,ok:true,...fields})
const fail=(error,status=400)=>({status,ok:false,error})
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const digest=async token=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))))
function decode(s,size){
  if(typeof s!=='string'||s.length!==Math.ceil(size*4/3)||!/^[\w-]+$/.test(s))return
  const bytes=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  if(bytes.length===size&&encode(bytes)===s)return bytes
}
function vapid(env){
  try{
    const {kty,crv,x,y,d}=JSON.parse(env.NEKO_PUSH_PRIVATE_KEY)
    if(kty!=='EC'||crv!=='P-256'||!decode(d,32))return
    return {privateKey:d,publicKey:encode([4,...decode(x,32),...decode(y,32)])}
  }catch{return}
}
function grant(){
  let code=''
  while(code.length<12){
    for(const n of crypto.getRandomValues(new Uint8Array(16))){
      if(n<256-256%alphabet.length)code+=alphabet[n%alphabet.length]
      if(code.length===12)break
    }
  }
  return code
}

// Accept only push delivery paths. Never follow redirects to a caller's URL.
function supported(endpoint){
  if(typeof endpoint!=='string'||endpoint.length>2048)return false
  return /^https:\/\/(?:[a-z0-9-]+\.)+push\.apple\.com\/[\w-]{16,}$/.test(endpoint)||
    /^https:\/\/fcm\.googleapis\.com\/(?:fcm\/send|wp)\/[\w:-]{16,}$/.test(endpoint)||
    /^https:\/\/updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/[\w-]{16,}$/.test(endpoint)
}
async function subscriptionOf(value){
  const {endpoint,keys,expirationTime}=value||{}
  const raw=decode(keys?.p256dh,65)
  if(!supported(endpoint)||raw?.[0]!==4||!decode(keys?.auth,16)||
    expirationTime!=null&&(!Number.isSafeInteger(expirationTime)||expirationTime<=Date.now()))return
  try{await crypto.subtle.importKey('raw',raw,{name:'ECDH',namedCurve:'P-256'},false,[])}
  catch{return}
  return {endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth},expirationTime:expirationTime??null}
}

export async function push(request,env,ip){
  if(request.headers.has('Authorization')||request.headers.has('Cookie')||request.headers.has('Upgrade'))
    return json({error:'invalid_request'},400)
  if(!(await env.SOCIAL_CALL.limit({key:'push:'+ip})).success)return limit()
  if(request.method==='GET'){
    const key=vapid(env)
    return key?json({ok:true,publicKey:key.publicKey}):json({error:'unavailable'},503)
  }
  if(request.method!=='POST')return method('GET, POST')
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'invalid_request'},415)
  let body
  try{body=await readJSON(request,4096)}catch{return json({error:'invalid_request'},400)}
  const op=body?.op
  if(!['status','subscribe','test','unsubscribe'].includes(op))return json({error:'invalid_request'},400)
  if(op!=='status'&&!(await env.SOCIAL_LINK.limit({key:'push:'+ip})).success)return limit()
  const directory=env.SOCIAL_DIRECTORY.getByName('relationships:v1')
  let result
  if(op==='subscribe'){
    const code=typeof body.code==='string'?body.code.replace(/[- ]/g,'').toUpperCase():''
    if(code.length!==12||![...code].every(c=>alphabet.includes(c)))return json({error:'expired'},410)
    const subscription=await subscriptionOf(body.subscription)
    if(!subscription)return json({error:'invalid_subscription'},400)
    const token=encode(crypto.getRandomValues(new Uint8Array(32)))
    result=await directory.pushBrowser(op,await digest(token),{code,subscription})
    if(result.ok)result.token=token
  }else{
    if(!decode(body.token,32))return json({error:'expired'},410)
    result=await directory.pushBrowser(op,await digest(body.token))
  }
  const {status,...answer}=result
  return json(answer,status)
}

export const pushTables=[
  'CREATE TABLE IF NOT EXISTS push_codes (owner TEXT PRIMARY KEY,code TEXT UNIQUE,expires INTEGER)',
  'CREATE INDEX IF NOT EXISTS push_codes_expiry ON push_codes(expires)',
  'CREATE TABLE IF NOT EXISTS push_screens (endpoint TEXT PRIMARY KEY,owner TEXT,token TEXT UNIQUE,keys TEXT,expires INTEGER,lastInvite INTEGER DEFAULT 0,lastTest INTEGER DEFAULT 0,registered INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS push_screens_owner ON push_screens(owner)',
  'CREATE INDEX IF NOT EXISTS push_screens_expiry ON push_screens(expires)'
]

export class PushRegistry{
  constructor(directory){this.db=directory}
  migrate(){
    if(!this.db.rows('PRAGMA table_info(push_screens)').some(column=>column.name==='registered'))
      this.db.run('ALTER TABLE push_screens ADD COLUMN registered INTEGER NOT NULL DEFAULT 0')
  }
  revoke(id){
    this.db.run('DELETE FROM push_codes WHERE owner=?',id)
    this.db.run('DELETE FROM push_screens WHERE owner=?',id)
  }
  sweep(now){
    this.db.run('DELETE FROM push_codes WHERE expires<=?',now)
    this.db.run('DELETE FROM push_screens WHERE expires<=?',now)
    return this.db.one('SELECT MIN(t) AS next FROM (SELECT MIN(expires) t FROM push_codes UNION ALL SELECT MIN(expires) FROM push_screens)').next
  }
  profile(id,op,now){
    const db=this.db,enabled=!!vapid(db.env)
    if(op==='pushRevoke')this.revoke(id)
    if(op==='pushPair'){
      if(!enabled)return fail('unavailable',503)
      const expiresAt=now+10*minute
      let code
      do{code=grant()}while(db.one('SELECT 1 FROM push_codes WHERE code=?',code))
      db.run('INSERT OR REPLACE INTO push_codes VALUES(?,?,?)',id,code,expiresAt)
      return ok({code,expiresAt})
    }
    return ok({enabled,pending:!!db.one('SELECT 1 FROM push_codes WHERE owner=? AND expires>?',id,now),
      count:db.one('SELECT count(*) n FROM push_screens WHERE owner=? AND expires>?',id,now).n})
  }
  subscribe(token,{code,subscription},now){
    const db=this.db
    if(!vapid(db.env))return fail('unavailable',503)
    const owner=db.one('SELECT owner FROM push_codes WHERE code=? AND expires>?',code,now)?.owner
    if(!owner||!db.person(owner))return fail('expired',410)
    const {endpoint,keys,expirationTime}=subscription
    const expires=Math.min(now+180*day,expirationTime??Infinity)
    if(expires<=now)return fail('expired',410)
    if(db.one('SELECT count(*) n FROM push_screens WHERE owner=? AND expires>? AND endpoint<>?',owner,now,endpoint).n>=maxScreens)
      return fail('limit',409)
    db.run('DELETE FROM push_codes WHERE owner=?',owner)
    // One active profile per browser endpoint. Rotation invalidates old tokens.
    db.run('INSERT OR REPLACE INTO push_screens(endpoint,owner,token,keys,expires,registered) VALUES(?,?,?,?,?,?)',
      endpoint,owner,token,JSON.stringify(keys),expires,now)
    return ok({expiresAt:expires})
  }
  async browser(op,token,pair){
    const db=this.db,now=Date.now()
    if(op==='subscribe'){
      const result=db.st.transactionSync(()=>this.subscribe(token,pair,now))
      if(result.ok)await db.scheduleCleanup()
      return result
    }
    if(op==='unsubscribe'){
      db.run('DELETE FROM push_screens WHERE token=?',token)
      return ok()
    }
    const row=db.one('SELECT * FROM push_screens WHERE token=? AND expires>?',token,now)
    if(op==='status')return ok({active:!!row,expiresAt:row?.expires})
    if(!row)return fail('expired',410)
    if(op!=='test')return fail('invalid_request')
    if(!vapid(db.env))return fail('unavailable',503)
    if(row.lastTest>now-15000)return fail('rate_limited',429)
    db.run('UPDATE push_screens SET lastTest=? WHERE token=?',now,token)
    return this.send(row,'test')
  }
  invite(sender,targets){
    const db=this.db,now=Date.now()
    if(!db.env.NEKO_PUSH_PRIVATE_KEY)return
    for(const owner of new Set(targets)){
      if(!this.permitted(sender,owner))continue
      const rows=db.rows('UPDATE push_screens SET lastInvite=? WHERE owner=? AND expires>? AND lastInvite<=? RETURNING *',
        now,owner,now,now-15000)
      for(const row of rows)db.ctx.waitUntil(this.send(row,'invite',sender))
    }
  }
  permitted(sender,owner){
    return sender!==owner&&this.db.allowed(sender,owner)&&!this.db.blocked(owner,sender)&&!this.db.muted(owner,sender)
  }
  async send(row,type,sender){
    const db=this.db
    try{
      const subscription={endpoint:row.endpoint,keys:JSON.parse(row.keys)}
      if(!supported(subscription.endpoint))return fail('invalid_subscription')
      const age=Date.now()-row.registered
      if(fcm(subscription.endpoint)&&age<activationMs)
        await new Promise(resolve=>setTimeout(resolve,activationMs-Math.max(0,age)))
      const payload=await buildPushPayload({data:{type},options:{ttl:120,urgency:'high',topic:'neko-'+type}},
        subscription,{...vapid(db.env),subject:'https://neko.akadoshingames.co/'})
      // Consent may change during activation or encryption.
      if(!db.one('SELECT 1 FROM push_screens WHERE token=? AND expires>?',row.token,Date.now())||
        sender&&!this.permitted(sender,row.owner))return fail('expired',410)
      const response=await fetch(subscription.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(7000)})
      await response.body?.cancel().catch(()=>{})
      if(response.status===404||response.status===410){
        // Do not retry an expired push. A later, separate action can confirm
        // a very recent FCM registration without asking for another code.
        if(fcm(subscription.endpoint)&&Date.now()-row.registered<minute)return fail('delivery_failed',502)
        db.run('DELETE FROM push_screens WHERE token=?',row.token)
        return fail('expired',410)
      }
      if(response.ok)return ok()
    }catch{}
    // Never return or log the endpoint, key material or upstream errors.
    return fail('delivery_failed',502)
  }
}
