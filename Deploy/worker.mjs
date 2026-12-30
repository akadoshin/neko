import {film} from './film.mjs'
import {alertAsset,alertRequest} from './alerts.mjs'
import {invitation} from './friend.mjs'

export async function sponsorPage(login,request=fetch) {
  if(!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(login||''))return null
  const page='https://github.com/sponsors/'+login
  try{
    const response=await request(page,{
      method:'GET',redirect:'manual',signal:AbortSignal.timeout(4000),
      headers:{Accept:'text/html','User-Agent':'Neko-Sponsors-Status/2'}
    })
    // A login wall or an unpublished profile can also return HTML with status 200.
    if(response.status!==200||response.redirected||!response.headers.get('content-type')?.startsWith('text/html'))return null
    const html=(await response.text()).toLowerCase()
    const path='/sponsors/'+login.toLowerCase()
    if(!html.includes('content="https://github.com'+path+'"')||
       !html.includes('action="'+path+'/sponsorships"'))return null
    // Prefer the one-off tab only if the maintainer actually offers it.
    return html.includes('href="'+path+'?frequency=one-time"')?page+'?frequency=one-time':page
  }catch{}
  return null
}
export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url)
    if(url.pathname==='/v1/push')return alertRequest(request,env)
    if(url.pathname==='/alerts'||url.pathname.startsWith('/alerts/'))return alertAsset(request,env)
    if(/^\/friend(?:\/|$)/.test(url.pathname))return invitation(request,env)
    if(/^\/assets\/mac\/(es|en)\.mp4$/.test(url.pathname))return film(request,env.ASSETS)
    if(url.pathname!=='/apoyo.json')return env.ASSETS.fetch(request)
    if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}})
    const cache=caches.default
    const key=new Request(url.origin+'/apoyo.json?v=2&creator='+encodeURIComponent(env.SPONSOR_LOGIN))
    const found=await cache.match(key)
    if(found)return found
    const coffee=await sponsorPage(env.SPONSOR_LOGIN)
    const response=Response.json({coffee},{headers:{
      'Cache-Control':'public, max-age='+(coffee?300:60), 'X-Robots-Tag':'noindex', 'X-Content-Type-Options':'nosniff'
    }})
    ctx.waitUntil(cache.put(key,response.clone()))
    return response
  }
}
