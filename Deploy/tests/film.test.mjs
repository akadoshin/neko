import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bounds,film} from '../film.mjs'

test('single media ranges support probes, offsets, tails and clamping', () => {
  assert.deepEqual(bounds('bytes=0-1',12),{start:0,end:1})
  assert.deepEqual(bounds('bytes=4-',12),{start:4,end:11})
  assert.deepEqual(bounds('bytes=-2',12),{start:10,end:11})
  assert.deepEqual(bounds('bytes=4-30',12),{start:4,end:11})
  for (const h of [null,'bytes=-','bytes=1-2,4-6','items=1-2']) assert.equal(bounds(h,12),null)
})

test('chapter seeks work without an edge cache, including across chunk boundaries',async () => {
  const data='0123456789ab'
  const asset={fetch:()=>new Response(new ReadableStream({start(c){
    for(const s of ['0123','456','789ab'])c.enqueue(new TextEncoder().encode(s))
    c.close()
  }}),{headers:{'X-Video-Bytes':String(data.length),'Content-Type':'video/mp4',ETag:'"a"'}})}
  const get=(range,extra={})=>film(new Request('https://neko.invalid/assets/mac/es.mp4',
    {headers:{Range:range,...extra}}),asset)
  for(const [range,expected] of [['0-1','01'],['2-8','2345678'],['-4','89ab'],['4-','456789ab'],['3-3','3']]){
    const response=await get('bytes='+range)
    assert.equal(response.status,206)
    assert.equal(response.headers.get('Content-Type'),'video/mp4')
    assert.equal(Number(response.headers.get('Content-Length')),expected.length)
    assert.equal(await response.text(),expected)
  }
  assert.equal((await get('bytes=12-')).status,416)
  assert.equal((await get('bytes=4-2')).status,416)
  assert.equal((await get('bytes=-0')).status,416)
  assert.equal(await (await get('bytes=1-3',{'If-Range':'"b"'})).text(),data)
})

test('edge cache fills from a length-delimited stream and serves ranges by path and revision', async t => {
  // Workers uses a streaming implementation with a fixed response length.
  t.after(()=>{delete globalThis.FixedLengthStream})
  globalThis.FixedLengthStream=class extends TransformStream {
    constructor(length) {
      super({
        transform(bytes,controller) {length-=bytes.length;controller.enqueue(bytes)},
        flush(){assert.equal(length,0)}
      })
    }
  }
  let version = 'a'
  const entries = new Map()
  const key = 'https://neko.invalid/assets/mac/'
  const asset = {fetch(request) {
    const country = new URL(request.url).pathname.includes('es.mp4') ? 'ES' : 'EN'
    return new Response(country + version + '012345', {headers:{ETag:'"'+version+'"','X-Video-Bytes':'9','Content-Type':'video/mp4'}})
  }}
  let fills = 0, hits = 0
  const cache = {
    async put(request, response) {
      const bytes = await response.arrayBuffer()
      entries.set(request.url, bytes)
      fills++
    },
    async match(request) {
      const bytes = entries.get(request.url)
      if (!bytes) return
      const {start, end} = bounds(request.headers.get('Range'),bytes.byteLength)
      hits++
      return new Response(bytes.slice(start,end+1),{status:206,headers:{
        'Content-Length':String(end-start+1),'Content-Range':'bytes '+start+'-'+end+'/'+bytes.byteLength
      }})
    }
  }
  async function get(name,range) {
    const r = await film(new Request(key+name,{headers:{Range:'bytes='+range}}),asset,cache)
    assert.equal(r.status,206)
    assert.equal(r.headers.get('Content-Type'),'video/mp4')
    assert.equal(r.headers.get('ETag'),'"'+version+'"')
    return r.text()
  }
  assert.equal(await get('es.mp4','0-1'),'ES')
  assert.equal(await get('es.mp4?view=install','2-'),'a012345')
  assert.equal(fills,1)
  assert.equal(await get('en.mp4','0-3'),'ENa0')
  version='b'
  assert.equal(await get('es.mp4','0-3'),'ESb0')
  assert.equal(fills,3)
  assert.equal(hits,4)
  assert.ok([...entries.keys()].every(url=>!url.includes('view=')))
  cache.match = async () => new Response('wrong bytes',{status:206,headers:{'Content-Range':'bytes 1-1/9'}})
  assert.equal(await get('en.mp4','0-3'),'ENb0')
  cache.match = async () => {throw Error('Unavailable')}
  assert.equal(await get('es.mp4','-2'),'45')
})

test('a ranged response from the asset binding is already seekable',async()=>{
  const direct = new Response('12',{status:206,headers:{'Content-Range':'bytes 1-2/8'}})
  const request = new Request('https://neko.invalid/assets/mac/es.mp4',{headers:{Range:'bytes=1-2'}})
  assert.equal(await film(request,{fetch:()=>direct}),direct)
})
