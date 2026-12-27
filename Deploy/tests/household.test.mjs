import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {account,box,check,identity,local,send} from './api.mjs'

test('Household slots preserve existing data, reject stale writers and share one Mika allowance',async t=>{
  const key=identity(),one=identity(),two=identity()
  let created=false
  const remove=()=>account(key,'DELETE',null,{'X-Neko-Household':'all'})
  t.after(async()=>{if(created)await check(await remove(),200)})
  const slot=(name,method='GET',body,headers={})=>account(key,method,body,{'X-Neko-Profile':name,...headers})
  async function read(name){
    const response=await slot(name)
    assert.equal(response.headers.get('X-Neko-Profile'),name)
    return check(response,200)
  }
  const put=(name,data,revision=0)=>slot(name,'PUT',{revision,box:data})
  const initial={revision:0,box:null}
  await check(await slot(one),401)
  await check(await account(key,'POST'),200)
  created=true
  await check(await slot('directory','POST'),405)
  await check(await slot(one,'DELETE'),405)
  for(const invalid of ['other',one.slice(1),one+'x',one.slice(1)+'/'])await check(await slot(invalid),400)
  for(const name of ['directory',one,two])assert.deepEqual(await read(name),initial)
  const original=box(),directory=box(),second=box()
  await check(await account(key,'PUT',{revision:0,box:original}),200)
  const saved=await put('directory',directory)
  assert.equal(saved.headers.get('X-Neko-Profile'),'directory')
  assert.deepEqual(await check(saved,200),{revision:1})
  const first=[box(),box()]
  const race=await Promise.all(first.map(value=>put(one,value)))
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
  assert.deepEqual(await read(one),{revision:1,box:first[race.findIndex(r=>r.ok)]})
  assert.deepEqual(await read(two),initial)
  await check(await put(two,second),200)
  assert.deepEqual(await read(two),{revision:1,box:second})
  assert.deepEqual(await read('directory'),{revision:1,box:directory})
  assert.deepEqual(await check(await account(key),200),{revision:1,box:original})
  const unchanged=await slot(one,'GET',null,{'If-None-Match':'W/"1"'})
  assert.equal(unchanged.status,304)
  assert.equal(unchanged.headers.get('X-Neko-Profile'),one)
  assert.equal(await unchanged.text(),'')
  const usage=scope=>send('mika/usage',{headers:{Authorization:'Bearer '+key,'X-Neko-Scope':scope}})
  await check(await usage('directory'),400)
  const a=await check(await usage(one),200),b=await check(await usage(two),200)
  assert.equal(a.linked,true)
  assert.equal(a.limit,b.limit)
  assert.equal(a.remaining,b.remaining)
  if(local){
    await check(await put('directory',randomBytes(25_000).toString('base64'),1),413)
    for(let index=2;index<7;index++)await check(await put(identity(),box()),200)
    const last=await Promise.all([put(identity(),box()),put(identity(),box())])
    assert.deepEqual(last.map(r=>r.status).sort(),[200,409])
    assert.equal((await last.find(r=>!r.ok).json()).error,'profile_limit')
    await check(await put(two,box(),1),200)
    await check(await put('directory',box(),1),200)
  }
  assert.deepEqual(await check(await account(key,'DELETE'),409),{error:'household_confirmation'})
  assert.deepEqual(await check(await account(key),200),{revision:1,box:original})
  await check(await remove(),200)
  created=false
  await check(await slot('directory'),401)
  await check(await slot(one),401)
  await check(await account(key,'POST'),200)
  created=true
  for(const name of ['directory',one,two])assert.deepEqual(await read(name),initial)
  await check(await put(two,box()),200)
})
