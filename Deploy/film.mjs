// Some static asset responses ignore Range. Safari probes the first two bytes
// before playing, and both languages need random access for the chapter buttons.
export function bounds(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header || '')
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return {start, end}
}

// Key only the two public walkthroughs, by path and the asset binding's validator.
// A deployment can change the bytes without changing the size or URL.
function filmKey(request, etag) {
  if (!etag || etag.startsWith('W/')) return null
  const url = new URL(request.url)
  url.pathname = '/.neko-guide-cache' + url.pathname
  url.search = ''
  url.searchParams.set('revision', etag)
  return new Request(url)
}

async function cachedRange(cache, key, start, end, size) {
  const probe = new Request(key, {headers: {Range: 'bytes=' + start + '-' + end}})
  const hit = await cache.match(probe)
  if (!hit) return
  if (hit.status === 206 && hit.headers.get('Content-Range') === 'bytes ' + start + '-' + end + '/' + size &&
      Number(hit.headers.get('Content-Length')) === end - start + 1 && hit.body) return hit
  await hit.body?.cancel()
}

async function storeFilm(cache, key, response, size) {
  const headers = new Headers({'Content-Type': 'video/mp4', 'Cache-Control': 'public, max-age=86400'})
  // A native pipe supplies the exact length the Cache API needs for Range.
  // Passing every chunk through a JS iterator can exhaust the CPU budget.
  const {readable, writable} = new FixedLengthStream(size)
  await Promise.all([
    response.body.pipeTo(writable),
    cache.put(key, new Response(readable, {headers}))
  ])
}

export async function film(request, assets, cache = globalThis.caches?.default) {
  const response = await assets.fetch(request)
  if (response.status !== 200 || !['GET', 'HEAD'].includes(request.method)) return response
  const size = Number(response.headers.get('Content-Length') || response.headers.get('X-Video-Bytes'))
  if (!Number.isSafeInteger(size) || size <= 0 || response.headers.has('Content-Encoding')) return response
  const headers = new Headers(response.headers)
  headers.set('Accept-Ranges', 'bytes')
  const validator = request.headers.get('If-Range')
  const range = bounds(request.headers.get('Range'), size)
  if (!range || request.method === 'HEAD' || (validator && validator !== headers.get('ETag'))) {
    return new Response(response.body, {headers})
  }
  const {start, end} = range
  if (start > end) {
    await response.body.cancel()
    return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}})
  }
  headers.set('Content-Length', String(end - start + 1))
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  const key = cache && filmKey(request, headers.get('ETag'))
  let consumed = false
  if (key) {
    try {
      let hit = await cachedRange(cache, key, start, end, size)
      if (!hit) {
        consumed = true
        await storeFilm(cache, key, response, size)
        hit = await cachedRange(cache, key, start, end, size)
      }
      if (hit) {
        if (!consumed) await response.body.cancel()
        return new Response(hit.body, {status: 206, headers})
      }
    } catch {
      // Cache access is optional in development and can fail at the edge.
    }
  }
  const original = consumed ? await assets.fetch(request) : response
  // Bound the fallback to the small static guides. A larger asset can still
  // play as a full response when the edge cache is unavailable.
  if (size > 8 * 1024 * 1024 || original.status !== 200 ||
      original.headers.get('ETag') !== headers.get('ETag')) return original
  const file = await original.blob()
  if (file.size !== size) return new Response(null, {status: 502})
  return new Response(file.slice(start, end + 1), {status: 206, headers})
}
