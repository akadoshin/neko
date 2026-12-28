import {DurableObject} from 'cloudflare:workers'
import {generate,publication,publishedView} from './bulletin.mjs'
import {json,readJSON,method} from './wire.mjs'

const now=()=>Math.floor(Date.now()/1000)
export class PublicFeed extends DurableObject{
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
    if(current?.until>now()){
      const view=publishedView(kind,current.value,now(),current.until)
      if(view)return view
    }
    const retry=db.get('retry')
    if(retry?.until>now())return retry
    if(!this.pending)this.pending=this.refresh(kind).finally(()=>{this.pending=null})
    return this.pending
  }
  async refresh(kind){
    const db=this.ctx.storage.kv
    try{
      const {value,ttl}=await generate(kind)
      const result={value,until:value.fetchedAt+ttl}
      if(ttl)db.put('current',result)
      else db.delete('current')
      db.delete('retry')
      return publishedView(kind,value,now(),result.until)??{until:now()+60,reason:'empty'}
    }catch(e){
      db.delete('current')
      const retry={until:now()+(e.retry||60),reason:e.status?'source_'+e.status:
        ['empty','unavailable','provider'].includes(e.message)?e.message:'network'}
      db.put('retry',retry)
      return retry
    }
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
  const ttl=Math.max(0,Math.min(bulletin.value.stale?30:300,bulletin.until-now()))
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
