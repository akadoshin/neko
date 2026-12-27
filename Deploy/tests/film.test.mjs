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

test('chapter seeks stream the requested bytes across chunk boundaries',async t => {
  const data='0123456789ab'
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
  const asset={fetch:()=>new Response(new ReadableStream({start(c){
    for(const s of ['0123','456','789ab'])c.enqueue(new TextEncoder().encode(s))
    c.close()
  }}),{headers:{'Content-Length':String(data.length),'Content-Type':'video/mp4',ETag:'"a"'}})}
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
