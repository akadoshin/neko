import {WorkerEntrypoint} from 'cloudflare:workers'
import {observe,ops} from './ops-events.mjs'
export {Operations} from './ops.mjs'
import {mika} from './mika.mjs'
export {MikaBudget,MikaRoom} from './mika.mjs'
import {account,invite} from './vault.mjs'
import {social,friendPreview} from './social.mjs'
import {pair} from './pair.mjs'
import {push} from './push.mjs'
export {DevicePair} from './pair.mjs'
export {SocialDirectory,SocialList} from './social.mjs'
import {duo} from './duo.mjs'
export {DuoRoom} from './duo.mjs'
import {feed,publish,recoverFeeds} from './feed.mjs'
import {catalog} from './catalog.mjs'
import {json,limit,method} from './wire.mjs'
export {ProfileVault} from './vault.mjs'
export {PublicFeed} from './feed.mjs'

async function route(request,env,ctx){
  const url=new URL(request.url)
  const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
  if(!local&&url.protocol!=='https:')return json({error:'https_required'},400)
  if(url.search||request.headers.has('Origin'))return json({error:'unsupported_request'},400)
  const ip=request.headers.get('CF-Connecting-IP')||'local'
  if(url.pathname==='/v1/push')return push(request,env,ip)
  if(url.pathname==='/v1/social')return social(request,env,ip)
  if(url.pathname.startsWith('/v1/friend/')){
    const response=await friendPreview(request,env,ip,url.pathname.slice('/v1/friend/'.length))
    response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive, noimageindex')
    return response
  }
  if(url.pathname==='/v1/pair')return pair(request,env,ip)
  if(!(await env.CLIENT.limit({key:ip})).success)return limit()
  if(url.pathname==='/v1/mika'||url.pathname==='/v1/mika/usage')
    return mika(request,env,ip,url.pathname.endsWith('/usage'),ctx)
  if(url.pathname==='/v1/duo')return duo(request,env,ip)
  if(url.pathname==='/v1/duo/invite')return invite(request,env)
  if(url.pathname==='/v1/account')return account(request,env,ip)
  if(url.pathname==='/v1/publish/calendar'||url.pathname==='/v1/publish/trends')
    return publish(request,env,url.pathname.split('/').pop())
  if(request.method!=='GET')return method('GET')
  if(request.headers.has('Authorization')||request.headers.has('Cookie'))return json({error:'unnecessary_credentials'},400)
  switch(url.pathname){
    case '/v1/health':return json({service:'neko',version:1})
    case '/v1/catalog':
    case '/v1/catalog/licenses':
    case '/v1/catalog/affinities':return catalog(request,env,ctx)
    case '/v1/trends':return feed('trends',request,env,ctx)
    case '/v1/calendar':return feed('calendar',request,env,ctx)
    default:return json({error:'not_found'},404)
  }
}
export default {
  async fetch(request,env,ctx){
    const finish=observe(request,env,ctx)
    let response
    try{response=await route(request,env,ctx)}
    catch{
      console.error(JSON.stringify({service:'neko',event:'unavailable'}))
      response=json({error:'unavailable'},503,{'Retry-After':'30'})
    }
    finish?.(response)
    return response
  },
  async scheduled(_event,env){
    const {results}=await recoverFeeds(env,'both',true)
    if(results.some(item=>item.after>item.before))await ops(env).recheck()
    else await ops(env).refresh()
  }
}

// Named binding only. The public fetch entrypoint never dispatches admin calls.
export class InsightsAPI extends WorkerEntrypoint {
  current(){return ops(this.env).current()}
  verify(){return ops(this.env).recheck()}
  reviewInvitations(){return this.env.SOCIAL_DIRECTORY.getByName('relationships:v1').reviewInvitations()}
  configure(settings){return this.env.MIKA_METER.getByName('neko-global').configure(settings)}
  async repair(selection,bulletins){
    const {results}=await recoverFeeds(this.env,selection,false,bulletins)
    const checks=await ops(this.env).recheck().catch(()=>[])
    return {results,checks}
  }
}
