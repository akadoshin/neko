import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {digest,generate} from '../bulletin.mjs'

const local='http://127.0.0.1:8753'
const api=process.env.NEKO_TEST_API||local
if(![local,'https://neko-api.akadoshingames.co'].includes(api))throw Error('Use the local or Neko host')
const send=(path,options={})=>fetch(api+'/v1/'+path,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})
const identity=()=>randomBytes(32).toString('base64url')
const box=()=>randomBytes(512).toString('base64')
const account=(token,method='GET',data,extra={})=>send('account',{
  method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...extra},
  body:data?JSON.stringify(data):undefined
})
async function check(res,status){
  assert.equal(res.status,status)
  assert.match(res.headers.get('Cache-Control'),/no-store/)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),null)
  return res.json()
}

test('Two isolated accounts, simultaneous edits, conditional requests, limits and deletion',async t=>{
  const a=identity(),b=identity()
  const created=new Set()
  t.after(async()=>{for(const id of created)assert.equal((await account(id,'DELETE')).status,200)})
  await check(await send('account'),401)
  await check(await account(a),401)
  for(const id of [a,b]){
    const res=await account(id,'POST')
    if(res.status===200)created.add(id)
    assert.deepEqual(await check(res,200),{revision:0,box:null})
  }
  await check(await account(a,'POST'),409)
  const first=box(),second=box()
  const writes=await Promise.all([first,second].map(value=>account(a,'PUT',{revision:0,box:value})))
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
  const winner=writes[0].status===200?first:second
  const value=await account(a)
  assert.equal(value.headers.get('ETag')?.replace(/^W\//,''),'"1"')
  assert.deepEqual(await check(value,200),{revision:1,box:winner})
  const unchanged=await account(a,'GET',null,{'If-None-Match':'"1"'})
  assert.equal(unchanged.status,304)
  assert.equal(await unchanged.text(),'')
  assert.equal((await account(a,'GET',null,{'If-None-Match':'W/"1"'})).status,304)
  assert.deepEqual(await check(await account(b),200),{revision:0,box:null})
  await check(await account(b,'PUT',{revision:1,box:first}),409)
  await check(await account(a,'PUT',{revision:1,box:'plain text'}),400)
  await check(await account(a,'PUT',{revision:1,box:box(),profile:'private'}),400)
  await check(await account(a,'PUT',{revision:-1,box:box()}),400)
  if(api===local){
    await check(await account(a,'PUT',{revision:1,box:'x'.repeat(1500500)}),413)
    const largest=randomBytes(1125000).toString('base64')
    assert.equal((await check(await account(a,'PUT',{revision:1,box:largest}),200)).revision,2)
    assert.equal((await check(await account(a),200)).box,largest)
  }
  for(const id of [...created]){
    const res=await account(id,'DELETE')
    if(res.status===200)created.delete(id)
    assert.deepEqual(await check(res,200),{deleted:true})
    await check(await account(id),401)
    await check(await account(id,'PUT',{revision:0,box:box()}),401)
  }
})
test('Fixed paths only, no mixing of private and public requests',async()=>{
  for(const r of [await send('catalog?name=example'),await send('account?user=test'),
    await send('trends',{headers:{Authorization:'Bearer '+identity()}}),await send('calendar',{headers:{Origin:'https://example.org'}})])await check(r,400)
  await check(await send('account',{method:'PATCH'}),405)
  await check(await send('not-found'),404)
})
test('Catalog is versioned and verifiable, conditional reuse and public notices',async()=>{
  const manifest=await (await send('catalog')).json()
  const data=await send('catalog/affinities')
  assert.equal(data.status,200)
  const buf=Buffer.from(await data.arrayBuffer())
  assert.equal(buf.length,manifest.bytes)
  assert.equal(createHash('sha256').update(buf).digest('hex'),manifest.sha256)
  assert.equal(JSON.parse(buf).rows.length,manifest.editions)
  const tag=data.headers.get('ETag')
  assert.equal(tag?.replace(/^W\//,''),'"'+manifest.build+'"')
  assert.equal((await send('catalog/affinities',{headers:{'If-None-Match':tag}})).status,304)
  assert.equal((await send('catalog/licenses')).status,200)
})
test('Origin responses are projected, spoiler tags, explicit entries and duplicates omitted',async()=>{
  const row={id:42,isAdult:false,status:'FINISHED',type:'ANIME',title:{romaji:'Título'},format:'TV',
    genres:['Comedy'],tags:[{name:'Spoiler',rank:75,isAdult:false,isGeneralSpoiler:true,isMediaSpoiler:false}],
    stats:{scoreDistribution:[{score:10,amount:55},{score:80,amount:300}]},description:'~!xyz!~'}
  const obj={data:{Page:{media:[row,row,{...row,id:9,isAdult:true}]}}}
  const {items}=digest('trends',obj,1000)
  assert.equal(items.length,1)
  assert.deepEqual(items[0].tags,[])
  assert.equal(items[0].votes,355)
  assert.equal(items[0].summary,null)
  const record=await generate('trends',async()=>Response.json(obj,{headers:{'Cache-Control':'no-store'}}))
  assert.equal(record.ttl,0)
  await assert.rejects(generate('trends',async()=>new Response('',{status:429,headers:{'Retry-After':'180'}})),{retry:180})
})
test('Live feeds share a single fetched version and contain no personal headers',async()=>{
  for(const name of ['calendar','trends']){
    const [one,two]=await Promise.all([send(name),send(name)])
    assert.equal(one.status,200)
    assert.equal(two.status,200)
    assert.equal(one.headers.get('Set-Cookie'),null)
    const first=await one.json()
    assert.ok(first.items.length>0&&first.fetchedAt>0)
    assert.deepEqual(await two.json(),first)
  }
})
test('The account credential cannot publish or inject a bulletin',async()=>{
  await check(await send('publish/calendar',{method:'PUT',headers:{Authorization:'Bearer '+identity()},body:'{}'}),401)
  const {publication}=await import('../bulletin.mjs')
  const data={fetchedAt:1999,profile:'discard',items:[{name:'Serie',date:2400,episode:4,ignored:'discard'}]}
  assert.deepEqual(publication('calendar',data,2000),{fetchedAt:1999,stale:false,items:[{name:'Serie',date:2400,episode:4}]})
  assert.throws(()=>publication('calendar',data,7000))
  assert.throws(()=>publication('calendar',{...data,items:[{name:'<script>',date:2400,episode:4}]},2000))
})

test('Mika requires an identity and isolates profiles. Invalid input does not use the analysis quota',async()=>{
  const path='mika/usage'
  const auth={Authorization:'NekoGuest '+identity()}
  const headers={...auth,'X-Neko-Scope':identity(),'Content-Type':'application/json'}
  await check(await send(path),401)
  await check(await send(path,{headers:auth}),401)
  await check(await send(path+'?id=1',{headers}),400)
  await check(await send(path,{headers:{...headers,Cookie:'test=1'}}),400)
  await check(await send(path,{headers:{...headers,Origin:'https://example.org'}}),400)
  await check(await send('mika',{headers}),405)
  const status=async()=>check(await send(path,{headers}),200)
  const before=await status()
  assert.equal(before.linked,false)
  assert.deepEqual(Object.keys(before).sort(),['available','limit','linked','remaining','resetAt'])
  function sendResult(body,extra){
    return send('mika',{method:'POST',headers:{...headers,...extra},body})
  }
  if(before.limit===0){
    assert.equal(before.available,false)
    await check(await sendResult('{}',{}),503)
    return
  }
  await check(await send(path,{headers:{Authorization:'Bearer '+identity()}}),401)
  await check(await sendResult('{}',{'Content-Type':'text/plain'}),415)
  await check(await sendResult('x'.repeat(16400),{}),413)
  await check(await sendResult('{"mode":"reason","model":"custom","url":"https://example.org"}',{}),400)
  await check(await sendResult('{"mode":"identify","question":"¿Qué queda en mi lista?"}',{}),400)
  assert.equal((await status()).remaining,before.remaining)
})
