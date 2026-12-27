const test=require('node:test')
const assert=require('node:assert/strict')
const base='https://github.com/sponsors/creator'
const profile='<meta property="og:url" content="'+base+'">'
const form='<form action="/sponsors/creator/sponsorships" method="get"></form>'
const oneOff='<a href="/sponsors/creator?frequency=one-time">One-time</a>'

test('Only the configured GitHub recipient with a public sponsorship form is offered',async()=>{
  const {sponsorPage}=await import('../Deploy/worker.mjs')
  const calls=[]
  const probe=(status,body=profile+form,type='text/html; charset=utf-8')=>async(url,options)=>{
    calls.push({url,options})
    return new Response(body,{status,headers:{'content-type':type}})
  }
  for(const login of ['','../other','other?profile','github.com/other'])assert.equal(await sponsorPage(login,probe(200)),null)
  assert.equal(calls.length,0)
  for(const code of [301,302,403,404,429,500])assert.equal(await sponsorPage('creator',probe(code)),null)
  for(const body of ['Sign in',profile,form,profile+form.replace('creator','other'),profile.replace('creator','other')+form]){
    assert.equal(await sponsorPage('creator',probe(200,body)),null)
  }
  assert.equal(await sponsorPage('creator',probe(200,profile+form,'application/json')),null)
  assert.equal(await sponsorPage('creator',async()=>{throw Error('Offline')}),null)
  assert.equal(await sponsorPage('creator',probe(200)),base)
  assert.equal(await sponsorPage('creator',probe(200,profile+oneOff+form)),base+'?frequency=one-time')
  assert(calls.every(({url,options})=>url===base&&options.redirect==='manual'&&options.method==='GET'&&!options.headers.Authorization))
})

test('Visitor query parameters, cookies and account headers stay out of the provider request and cache',async t=>{
  const {default:worker}=await import('../Deploy/worker.mjs')
  const memory=new Map(),seen=[]
  const original=globalThis.caches
  t.after(()=>{if(original)globalThis.caches=original;else delete globalThis.caches})
  globalThis.caches={default:{match:key=>memory.get(key.url)?.clone(),put:(key,response)=>memory.set(key.url,response)}}
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    seen.push(url)
    assert(!init.headers.Cookie&&!init.headers.Authorization)
    return new Response(profile+form+oneOff,{headers:{'Content-Type':'text/html'}})
  })
  const run=(login,method='GET')=>worker.fetch(new Request('https://example.org/apoyo.json?creator=attacker',{
    method,headers:{Cookie:'private',Authorization:'private'}}),{SPONSOR_LOGIN:login},{waitUntil(){}})
  assert.equal((await run('creator','POST')).status,405)
  const result=await run('creator')
  assert.equal((await result.json()).coffee,base+'?frequency=one-time')
  assert.equal(result.headers.get('cache-control'),'public, max-age=300')
  assert.equal((await (await run('creator')).json()).coffee,base+'?frequency=one-time')
  const blocked=await run('different')
  assert.equal((await blocked.json()).coffee,null)
  assert.equal(blocked.headers.get('cache-control'),'public, max-age=60')
  assert.deepEqual(seen,[base,'https://github.com/sponsors/different'])
})
