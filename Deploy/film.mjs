// Some static asset responses ignore Range. Safari probes the first two bytes
// before playing, and both languages need random access for the chapter buttons.
export function bounds(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header || '')
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return {start, end}
}

async function* slice(body, start, end) {
  let position = 0
  for await (const chunk of body) {
    const next = position + chunk.byteLength
    if (next > start) yield chunk.subarray(Math.max(0, start - position), end + 1 - position)
    if (next > end) break
    position = next
  }
}

export async function film(request, assets) {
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
  const length = end - start + 1
  headers.set('Content-Length', String(length))
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  // Stream only the requested span. Drop the remainder once the range ends.
  const {readable, writable} = new FixedLengthStream(length)
  const writer = writable.getWriter()
  async function send() {
    try {
      for await (const chunk of slice(response.body, start, end)) await writer.write(chunk)
      await writer.close()
    } catch (error) {
      await writer.abort(error).catch(() => {})
    }
  }
  void send()
  return new Response(readable, {status: 206, headers})
}
