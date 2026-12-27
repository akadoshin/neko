// Sólo admite las proyecciones generadas en el despliegue. No hay un proxy de URL,
// una consulta por persona ni una clave de caché derivada del texto del buscador.
const base='/v1/catalog'
const fields={
  'Cache-Control':'public, max-age=21600, stale-if-error=86400',
  'Content-Type':'application/json; charset=utf-8',
  'X-Content-Type-Options':'nosniff',
  'Link':'</v1/catalog/licenses>; rel="license"'
}
const fail=(status,extra={})=>Response.json({error:'catalog_unavailable'},{status,headers:{'Cache-Control':'no-store',...extra}})
const asset=(env,url,file)=>env.ASSETS.fetch(new Request(new URL('/'+file,url)))
const unchanged=(request,tag)=>request.headers.get('If-None-Match')?.split(',').some(s=>s.trim().replace(/^W\//,'')===tag)
async function manifest(env,url){
  const response=await asset(env,url,'catalog.json')
  if(response.status!==200 || Number(response.headers.get('Content-Length'))>4096)throw Error('manifest')
  const reader=response.body.getReader(),buffer=new Uint8Array(4096)
  let size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      if(size+value.byteLength>buffer.length)throw Error('manifest size')
      buffer.set(value,size)
      size+=value.byteLength
    }
  }finally{await reader.cancel()}
  const info=JSON.parse(new TextDecoder().decode(buffer.subarray(0,size)))
  if(info.version!==1||!/^[a-f0-9]{16}$/.test(info.build)||!Number.isInteger(info.editions)||info.editions<1||info.editions>8000||
     !Number.isInteger(info.bytes)||info.bytes<1||info.bytes>1048576||!/^[a-f0-9]{64}$/.test(info.sha256))throw Error('manifest format')
  return info
}
export async function catalog(request,env,ctx){
  if(request.method!=='GET')return fail(405,{Allow:'GET'})
  const url=new URL(request.url)
  if(url.search||request.headers.has('Authorization'))return fail(400)
  const path=url.pathname
  if(![base,base+'/affinities',base+'/licenses'].includes(path))return fail(404)
  try{
    if(path===base+'/licenses'){
      const input=await asset(env,url,'licenses.txt')
      if(input.status!==200)return fail(503)
      return new Response(input.body,{headers:{...fields,'Content-Type':'text/plain; charset=utf-8'}})
    }
    const info=await manifest(env,url)
    if(path===base)return Response.json(info,{headers:fields})
    const tag='"'+info.build+'"'
    const headers={...fields,ETag:tag}
    if(unchanged(request,tag))return new Response(null,{status:304,headers})
    const cache=globalThis.caches?.default
    const key=new Request(new URL('/.neko-cache/affinities/'+info.sha256,url))
    const cached=await cache?.match(key).catch(()=>undefined)
    if(cached?.status===200 && cached.headers.get('ETag')===tag){
      return new Response(cached.body,{headers:{...headers,'X-Neko-Cache':'HIT'}})
    }
    const input=await asset(env,url,'affinities.json')
    const length=input.headers.get('Content-Length')
    if(input.status!==200||!input.headers.get('Content-Type')?.startsWith('application/json')||
       (length!==null&&!input.headers.has('Content-Encoding')&&Number(length)!==info.bytes)){
      return fail(503)
    }
    const result=new Response(input.body,{headers:{...headers,'X-Neko-Cache':'MISS'}})
    if(cache)ctx.waitUntil(cache.put(key,result.clone()).catch(()=>{}))
    return result
  }catch{return fail(503,{'Retry-After':'300'})}
}
