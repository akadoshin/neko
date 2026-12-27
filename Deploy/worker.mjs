import {film} from './film.mjs'

export async function sponsorPage(login,request=fetch) {
  if(!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(login||''))return null
  const page='https://github.com/sponsors/'+login
  try{
    const response=await request(page,{
      method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(3500),
      headers:{'User-Agent':'Neko-Sponsors-Status/1'}
    })
    // GitHub redirects profiles without sponsorships to their user page.
    if(response.status===200&&!response.redirected&&response.headers.get('content-type')?.startsWith('text/html'))return page
  }catch{}
  return null
}
export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url)
    if(/^\/assets\/mac\/(es|en)\.mp4$/.test(url.pathname))return film(request,env.ASSETS)
    if(url.pathname!=='/apoyo.json')return env.ASSETS.fetch(request)
    if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}})
    const cache=caches.default
    const key=new Request(url.origin+'/apoyo.json')
    const found=await cache.match(key)
    if(found)return found
    const coffee=await sponsorPage(env.SPONSOR_LOGIN)
    const response=Response.json({coffee},{headers:{
      'Cache-Control':'public, max-age=600', 'X-Robots-Tag':'noindex', 'X-Content-Type-Options':'nosniff'
    }})
    ctx.waitUntil(cache.put(key,response.clone()))
    return response
  }
}
