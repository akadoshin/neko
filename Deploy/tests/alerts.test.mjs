import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker from '../worker.mjs'

const origin='https://neko.akadoshingames.co'
const post=(values={},body='{}')=>new Request(origin+'/v1/push',{method:'POST',body,
  headers:{Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin',...values}})
test('Only a clean fixed JSON request reaches the internal push API',async()=>{
  const calls=[]
  const env={NEKO_API:{fetch:(url,init)=>{
    calls.push([url,init])
    return Response.json({ok:true},{headers:{'Set-Cookie':'bad','Access-Control-Allow-Origin':'*'}})
  }}}
  for(const req of [new Request(origin+'/v1/push'),post({Cookie:'private=redacted','CF-Connecting-IP':'192.0.2.4'},'{"op":"test"}')]){
    const res=await worker.fetch(req,env)
    assert.deepEqual(await res.json(),{ok:true})
    assert.match(res.headers.get('Cache-Control'),/no-store/)
    for(const header of ['Set-Cookie','Access-Control-Allow-Origin'])assert(!res.headers.has(header))
    const [url,options]=calls.at(-1)
    assert.equal(url,'https://neko-api.akadoshingames.co/v1/push')
    assert.equal(options.redirect,'manual')
    assert.equal(options.method,req.method)
    assert.deepEqual(options.headers,options.method==='GET'?{}:{'CF-Connecting-IP':'192.0.2.4','Content-Type':'application/json'})
  }
  for(const [req,status] of [[post({Origin:'https://example.net'}),403],[post({Origin:'null'}),403],
    [post({'Sec-Fetch-Site':'same-site'}),403],[post({Authorization:'Bearer demo'}),403],
    [new Request(origin+'/v1/push?code=hidden'),403],[post({'Content-Type':'text/plain'}),415],
    [post({},'{'),400],[post({},'a'.repeat(4097)),413],[new Request(origin+'/v1/push',{method:'OPTIONS'}),405]]){
    assert.equal((await worker.fetch(req,env)).status,status)
  }
  assert.equal(calls.length,2)
})
test('Redirects, non-JSON responses and failures never expose internal content',async()=>{
  for(const fetch of [()=>Response.redirect('https://example.net'),()=>new Response('sensitive'),
      ()=>Response.json({trace:'sensitive'},{status:500}),()=>{throw Error('sensitive')}]){
    const res=await worker.fetch(post(),{NEKO_API:{fetch}})
    assert.equal(res.status,503)
    assert.deepEqual(await res.json(),{error:'unavailable'})
  }
})
test('The alerts web app has its own install scope and privacy policy',async()=>{
  const files=['index.html','app.webmanifest','sw.js','alerts.css','alerts.js','icon-192.png','icon-512.png']
  const env={ASSETS:{fetch:req=>{
    const url=new URL(req.url)
    assert(!url.search)
    const name=url.pathname.slice('/alerts/'.length)||'index.html'
    assert(files.includes(name))
    return new Response(readFileSync(new URL('../../Web/alerts/'+name,import.meta.url)),
      {headers:{'Content-Security-Policy':"script-src 'unsafe-inline'"}})
  }}}
  for(const file of files){
    const path=file==='index.html'?'?open=1':file
    const r=await worker.fetch(new Request(origin+'/alerts/'+path),env)
    assert.equal(r.status,200)
    assert.match(r.headers.get('X-Robots-Tag'),/noindex/)
    assert.equal(r.headers.get('Referrer-Policy'),'no-referrer')
    assert.match(r.headers.get('Content-Security-Policy'),/worker-src 'self'/)
    assert.doesNotMatch(r.headers.get('Content-Security-Policy'),/unsafe|google/)
    assert.match(r.headers.get('Cache-Control'),/no-store/)
    if(file==='app.webmanifest'){
      assert.match(r.headers.get('Content-Type'),/manifest/)
      const m=await r.json()
      assert.equal(m.scope,'/alerts/')
      assert.equal(m.start_url,m.scope)
      assert.equal(m.display,'standalone')
    }
    if(file==='index.html'){
      const html=await r.text()
      assert.match(html,/neko-pocket:\/\/activity/)
      assert.doesNotMatch(html,/googletagmanager|analytics|metrics\.js/)
    }
  }
})
