import {DurableObject} from 'cloudflare:workers'
import {generate,lifetime,publication,publishedView} from './bulletin.mjs'
import {json,readJSON,method} from './wire.mjs'

const now=()=>Math.floor(Date.now()/1000)
const names=['trends','calendar']
function sourceError(error){
  if(error.status===429)return 'rate'
  if(error.status===401||error.status===403)return 'denied'
  if(error.status||error.message==='provider')return 'provider'
  if(error.message==='empty')return 'empty'
  if(error.message==='unavailable'||error instanceof SyntaxError||error instanceof RangeError)return 'invalid'
  return 'network'
}

// Only the private operator entrypoint and the scheduler can request repair.
// The caller cannot specify a URL or query. Only the operator can supply
// a projection, with the same validation as the scheduled publisher.
export async function recoverFeeds(env,selection='both',automatic=false,bulletins=null){
  const requested=selection==='both'?names:[selection]
  if(typeof automatic!=='boolean'||requested.some(name=>!names.includes(name))||
    (bulletins&&(automatic||Object.keys(bulletins).some(name=>!requested.includes(name)))))throw Error('Invalid feed selection')
  const results=await Promise.all(requested.map(async name=>{
    try{return await env.FEEDS.getByName('bulletin:1:'+name).recover(name,automatic,bulletins?.[name])}
    catch{return {name,state:'failed',before:0,after:0,reason:'service'}}
  }))
  return {results}
}

export class PublicFeed extends DurableObject{
  #pending
  publish(value){
    const db=this.ctx.storage.kv
    if(db.get('current')?.value.fetchedAt>value.fetchedAt)return false
    db.put('current',{value})
    db.delete('retry')
    return true
  }
  async getBulletin(kind){
    const db=this.ctx.storage.kv
    const current=db.get('current')
    if(this.env.NEKO_BULLETIN){
      const time=now()
      return publishedView(kind,current?.value,time)??{until:time+300,reason:'refresh_pending'}
    }
    const until=current?.until??(current?.value.fetchedAt+lifetime[kind])
    if(until>now()){
      const view=publishedView(kind,current.value,now(),until)
      if(view)return view
    }
    if(this.#pending)return (await this.#pending).view
    const retry=db.get('retry')
    // A no-store response forbids publishing or reusing its body but a new
    // direct request can still obtain an independent transient response.
    if(retry?.until>now()&&retry.code!=='storage')return {until:retry.until,reason:retry.reason}
    return (await this.#load(kind,current?.value.fetchedAt??0)).view
  }

  async recover(name,automatic,candidate){
    if(!names.includes(name)||typeof automatic!=='boolean')throw Error('Invalid repair')
    const db=this.ctx.storage.kv,time=now()
    const current=db.get('current'),before=current?.value.fetchedAt??0
    const active=publishedView(name,current?.value,time)
    const report={name,before,after:before}
    if(active&&!active.value.stale&&(automatic||time-before<60))return {...report,state:'fresh'}
    // An authenticated operator may publish a projection from the same fixed
    // query as the scheduled job. Never trust the client clock or its schema.
    if(candidate!==undefined){
      let value
      try{
        if(automatic||candidate.fetchedAt<time-120||candidate.fetchedAt>time+15)throw Error()
        value=publication(name,candidate,time)
        if(!publishedView(name,value,time))throw Error()
      }catch{return {...report,state:'failed',reason:'invalid'}}
      if(value.fetchedAt<=before)return {...report,state:'superseded'}
      db.put('current',{value,until:value.fetchedAt+lifetime[name]})
      db.delete('retry')
      return {...report,state:'updated',after:value.fetchedAt}
    }
    if(this.#pending)return (await this.#pending).report
    const retry=db.get('retry')
    if(retry?.until>time)return {...report,state:'cooldown',retryAfter:retry.until-time,
      ...(retry.code?{reason:retry.code}:{})}
    return (await this.#load(name,before)).report
  }

  #load(name,before){
    // An interrupted worker must not start an unbounded retry loop after eviction.
    this.ctx.storage.kv.put('retry',{until:now()+60,reason:'refresh_pending'})
    this.#pending=this.#refresh(name,before).finally(()=>{this.#pending=null})
    return this.#pending
  }

  async #refresh(name,before){
    const db=this.ctx.storage.kv
    let record,error
    try{record=await generate(name)}catch(e){error=e}
    // A signed publication may have landed during the upstream request. Finish
    // the comparison and write synchronously so neither path can roll it back.
    const time=now(),latest=db.get('current'),after=latest?.value.fetchedAt??0
    const result=(state,other={})=>({name,before,after,state,...other})
    if(after>before){
      return {report:result('superseded'),view:publishedView(name,latest.value,time)??{until:time+60,reason:'empty'}}
    }
    let value,view,code
    if(!error){
      try{
        value=publication(name,record.value,time)
        view=publishedView(name,value,time,value.fetchedAt+record.ttl)
        if(!view)code='empty'
        else if(!record.ttl)code='storage'
        else if(value.fetchedAt<=before)code='invalid'
      }catch{code='invalid'}
    }else code=sourceError(error)
    if(code){
      const delay=code==='denied'?3600:code==='storage'?600:60
      const retryAfter=Math.min(3600,Math.max(delay,Math.ceil(error?.retry||0)))
      const reason=error?.status?'source_'+error.status:code==='invalid'?'unavailable':
        code==='empty'?'empty':'network'
      const retry={until:time+retryAfter,reason}
      db.put('retry',{...retry,code})
      // A no-store response can satisfy one direct read but cannot be published.
      return {report:result('failed',{reason:code,retryAfter}),view:code==='storage'?view:retry}
    }
    db.put('current',{value,until:value.fetchedAt+record.ttl})
    db.delete('retry')
    return {report:result('updated',{after:value.fetchedAt}),view}
  }
}

export async function feed(kind,request,env,ctx){
  const key=new Request(new URL('/v1/'+kind,request.url))
  const cached=await caches.default.match(key)
  if(cached){
    const response=new Response(cached.body,cached)
    response.headers.set('X-Neko-Cache','HIT')
    return response
  }
  const bulletin=await env.FEEDS.getByName('bulletin:1:'+kind).getBulletin(kind)
  if(!bulletin.value)return json({error:'feed_unavailable',reason:bulletin.reason},503,{'Retry-After':String(Math.max(1,bulletin.until-now()))})
  // The next publisher may be seconds away. Recheck delayed views promptly.
  const ttl=Math.max(0,Math.min(bulletin.value.stale?10:60,bulletin.until-now()))
  const response=json(bulletin.value,200,{'X-Neko-Cache':'MISS','Cache-Control':ttl?'public, max-age='+ttl:'no-store'})
  if(ttl)ctx.waitUntil(caches.default.put(key,response.clone()).catch(()=>{}))
  return response
}

export async function publish(request,env,kind){
  if(request.method!=='PUT')return method('PUT')
  const key=env.NEKO_BULLETIN
  const given=request.headers.get('Authorization')||''
  const encoder=new TextEncoder()
  if(!key||!/^Bearer [A-Za-z0-9_-]{43}$/.test(given)||
     !crypto.subtle.timingSafeEqual(encoder.encode('Bearer '+key),encoder.encode(given)))return json({error:'unauthorized'},401)
  let value
  try{value=publication(kind,await readJSON(request,131072),now())}
  catch{return json({error:'bad_bulletin'},400)}
  const updated=await env.FEEDS.getByName('bulletin:1:'+kind).publish(value)
  return json({updated},updated?200:409)
}
