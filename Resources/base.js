;(() => {
  'use strict'
  const cache = new Map()
  let token = ''
  const allowed = /^\/(?:[a-z\d._-]+\/?|[a-z\d._-]+\/(?:\d+(?:\.\d+)?|pelicula)\/?|buscar\/[^/]+|ajax\/episodes\/\d+\/\d+)?$/i
  async function request(url, retry=true) {
    const ajax = url.pathname.startsWith('/ajax/episodes/')
    const headers = ajax ? {'X-Requested-With':'XMLHttpRequest'} : {}
    const method = ajax ? 'POST' : 'GET'
    if (ajax && !token) await request(new URL('/', location.origin))
    const body = ajax ? new URLSearchParams({_token:token}) : undefined
    const res = await fetch(url, {method, headers, body, credentials:'same-origin', signal:AbortSignal.timeout(15500)})
    if (new URL(res.url).origin !== location.origin) throw new Error('Origen no válido')
    if (res.status===419 && ajax && retry) {
      token = ''
      return request(url,false)
    }
    if (!res.ok) throw new Error('HTTP '+res.status)
    const text = await res.text()
    if (!ajax) token = text.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)["']/i)?.[1] || token
    return text
  }
  globalThis.clearCatalog=()=>{
    cache.clear()
    globalThis.NekoPlan?.clear()
    token=''
    globalThis.HLCatalog?.clear()
    globalThis.Catalog?.reset()
  }
  function cached(key,load) {
    const now=Date.now()
    const prev=cache.get(key)
    if(prev && prev.expires>now)return prev.promise
    const promise=load().catch(error=>{
      if(cache.get(key)?.promise===promise)cache.delete(key)
      throw error
    })
    cache.set(key,{promise,expires:now+180000})
    if(cache.size>56)cache.delete(cache.keys().next().value)
    return promise
  }
  globalThis.invalidateEpisodes=(source,{id,slug},page)=>{
    if(source==='jk'&&/^\d+$/.test(id)&&Number.isInteger(page)){
      cache.delete(new URL('/ajax/episodes/'+id+'/'+page,location.origin).href)
    }else if(source==='av'||source==='hl')cache.delete(source+':/media/'+slug)
    else if(source==='tio')cache.delete('tio:/anime/'+slug)
  }
  globalThis.invalidateTitle = title => {
    for(const key of cache.keys()){
      if(key.startsWith('av:')||key.startsWith('tio:')){
        const params=new URLSearchParams(key.split('?')[1])
        if((params.get('search')||params.get('q'))===title)cache.delete(key)
      }else if(key===new URL('/buscar/'+encodeURIComponent(title),location.origin).href)cache.delete(key)
    }
  }
  globalThis.getExtraText = (source,path) => cached(source+':'+path,()=>globalThis.requestCatalog(source,path))
  globalThis.getHTText = path => globalThis.getExtraText('ht',path)
  globalThis.getHLText = path => cached('hl:'+path,()=>globalThis.getHL(path))
  globalThis.getText = path => {
    const url = new URL(path, location.origin)
    if (url.origin!==location.origin || !allowed.test(url.pathname) || url.username || url.password) return Promise.reject(new Error('Ruta no válida'))
    return cached(url.href,()=>request(url))
  }
})()
