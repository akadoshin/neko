import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'
import {parse} from 'parse5'
import {readFileSync} from 'node:fs'

const host='https://neko.akadoshingames.co'
const handle='B7A32F5E'.repeat(4)
const path='/friend/'+handle
const envFor=resolve=>({NEKO_API:{fetch:resolve}})
const valid=()=>Response.json({name:'Rin & Sora',avatar:23,color:7})
function nodes(html){
  const result=[]
  function walk(node){
    if(node.tagName)result.push({tag:node.tagName,...Object.fromEntries(node.attrs.map(a=>[a.name,a.value]))})
    node.childNodes?.forEach(walk)
  }
  walk(parse(html,{scriptingEnabled:false}))
  return result
}

test('Friend links contain real, localized metadata and a direct native handoff without JavaScript',async()=>{
  for(const lang of ['es','en']){
    const answer=await worker.fetch(new Request(host+path.toLowerCase()+'?lang='+lang,{
      headers:{Cookie:'test=hidden',Authorization:'Bearer local','CF-Connecting-IP':'192.0.2.1'}
    }),envFor((url,options)=>{
      assert.equal(url,'https://neko-api.akadoshingames.co/v1'+path)
      assert.equal(options.redirect,'manual')
      assert.deepEqual(options.headers,{'CF-Connecting-IP':'192.0.2.1'})
      return valid()
    }))
    assert.equal(answer.status,200)
    assert.match(answer.headers.get('Cache-Control'),/no-store/)
    assert.equal(answer.headers.get('Referrer-Policy'),'no-referrer')
    assert.match(answer.headers.get('X-Robots-Tag'),/noindex/)
    const html=await answer.text(),all=nodes(html)
    assert(!/googletagmanager|analytics|metrics\.js|neko1-|friendCode|G-EE137Z/.test(html))
    const get=k=>all.find(m=>(m.property||m.name)===k)?.content
    assert.equal(get('og:url'),host+path)
    assert.equal(get('og:title'),lang==='es'?'Rin & Sora te invita a Neko':'Rin & Sora invites you to Neko')
    assert.equal(get('twitter:title'),get('og:title'))
    assert.equal(get('og:image'),host+'/assets/friend/23-7.jpg')
    assert.equal(get('twitter:image'),get('og:image'))
    assert.equal(get('og:image:width'),'1200')
    assert.equal(get('og:image:height'),'630')
    assert.equal(all.find(m=>m.id==='open')?.href,'neko-pocket://friend/'+handle)
    assert.equal(all.find(m=>m.tag==='input')?.value,host+path)
    assert.equal(all.filter(m=>m.tag==='script').length,1)
  }
})
test('The web route never resolves short IDs, malformed paths or unrelated secrets',async()=>{
  const env=envFor(()=>{throw Error('Unexpected lookup')})
  for(const raw of ['','ABCD2WX9Q4',handle+'/extra',handle+'%2F','neko1-test','friend/0000']){
    const response=await worker.fetch(new Request(host+'/friend/'+raw),env)
    assert.equal(response.status,404)
    assert(!/neko-pocket:|og:image|<script/.test(await response.text()))
  }
  assert.equal((await worker.fetch(new Request(host+path,{method:'POST'}),env)).status,405)
  const head=await worker.fetch(new Request(host+path,{method:'HEAD'}),envFor(valid))
  assert.equal(head.status,200)
  assert.equal(await head.text(),'')
})
test('Names are text, and invalid cards, revocation or a service failure cannot launch the app',async()=>{
  const evil='"><img src=x onerror=alert()>'
  const render=data=>worker.fetch(new Request(host+path),envFor(()=>Response.json(data)))
  const page=await render({name:evil,avatar:2,color:0})
  const printed=nodes(await page.text())
  assert.equal(printed.find(m=>m.property==='og:title').content,evil+' te invita a Neko')
  assert(!printed.some(item=>item.onerror))
  assert.equal((await render({name:'Nori',avatar:24,color:0})).status,503)
  assert.equal((await render({name:'Nori',avatar:0,color:8})).status,503)
  for(const status of [404,429,503]){
    const r=await worker.fetch(new Request(host+path),envFor(()=>new Response(null,{status})))
    assert.equal(r.status,status)
    assert(!/neko-pocket:|og:image|<script/.test(await r.text()))
  }
})
test('The website release includes the invitation Worker and assets binding',()=>{
  const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url)))
  assert(config.assets.run_worker_first.includes('/friend/*'))
  assert(config.services.some(s=>s.binding==='NEKO_API'&&s.service==='neko-api'))
})
