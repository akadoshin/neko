import {json,method,readJSON} from './wire.mjs'

// Keep the opt-in surface independent of landing analytics, even on first load.
const policy="default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const privateHeaders={
  'Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Cross-Origin-Resource-Policy':'same-origin'
}

export async function alertAsset(request,env){
  if(!['GET','HEAD'].includes(request.method))return method('GET, HEAD')
  const url=new URL(request.url)
  if(url.pathname==='/alerts')return new Response(null,{status:308,headers:{...privateHeaders,Location:'/alerts/'}})
  url.search=''
  const response=await env.ASSETS.fetch(new Request(url,request))
  const headers=new Headers(response.headers)
  for(const [name,value] of Object.entries(privateHeaders))headers.set(name,value)
  headers.set('Content-Security-Policy',policy)
  if(response.ok&&url.pathname==='/alerts/app.webmanifest')headers.set('Content-Type','application/manifest+json')
  return new Response(response.body,{status:response.status,headers})
}

const unavailable=()=>json({error:'unavailable'},503,privateHeaders)

// This endpoint carries only Web Push subscriptions and short-lived setup codes.
// Build a fresh request to the fixed internal service, never forwarding a login.
export async function alertRequest(request,env){
  const url=new URL(request.url)
  const origin=request.headers.get('Origin')
  const site=request.headers.get('Sec-Fetch-Site')
  if(url.search||request.headers.has('Authorization')||site&&site!=='same-origin'||
    origin&&origin!==url.origin||request.method==='POST'&&origin!==url.origin)
    return json({error:'unsupported_request'},403,privateHeaders)
  if(!['GET','POST'].includes(request.method))return method('GET, POST')
  const ip=request.headers.get('CF-Connecting-IP')
  const headers=ip?{'CF-Connecting-IP':ip}:{}
  let body
  if(request.method==='POST'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
    try{body=JSON.stringify(await readJSON(request,4096))}
    catch(e){return json({error:'invalid_payload'},e instanceof RangeError?413:400)}
    headers['Content-Type']='application/json'
  }
  try{
    const response=await env.NEKO_API.fetch('https://neko-api.akadoshingames.co/v1/push',{
      method:request.method,headers,body,redirect:'manual',signal:AbortSignal.timeout(15000)
    })
    if(!response.headers.get('Content-Type')?.startsWith('application/json')||
       response.status>=300&&response.status<400||response.status>=500){
      await response.body?.cancel()
      return unavailable()
    }
    return json(await readJSON(response,4096),response.status,privateHeaders)
  }catch{return unavailable()}
}
