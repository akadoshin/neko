// End-to-end check for two local Wrangler servers (or explicit production QA).
// Use an empty, disposable account. Do not print the handle or open the system app.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {account,identity,send,check,local} from '../../Deploy/tests/api.mjs'

const site=local?(process.env.NEKO_TEST_SITE||'http://127.0.0.1:8741'):'https://neko.akadoshingames.co'
if(local)assert.match(site,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
else assert.equal(process.env.NEKO_SOCIAL_LIVE,'1')
const token=identity(),scope=identity(),publicKey=randomBytes(32).toString('base64')
const headers={'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Neko-Profile':scope}
const call=async(op,fields={})=>check(await send('social',{method:'POST',headers,
  body:JSON.stringify({op,name:'Mika',publicKey,avatar:19,...fields})}),200)

await check(await account(token,'POST'),200)
try{
  const code=(await call('state')).me.friendCode
  const {handle}=await call('friendLink',{code,color:4})
  assert.match(handle,/^[A-F0-9]{32}$/)
  const url=site+'/friend/'+handle
  for(const lang of ['es','en']){
    const response=await fetch(url,{headers:{'Accept-Language':lang},redirect:'error'})
    assert.equal(response.status,200)
    assert.match(response.headers.get('X-Robots-Tag'),/noindex/)
    assert.match(response.headers.get('Cache-Control'),/no-store/)
    const page=await response.text()
    assert(!page.includes(code))
    assert(page.includes('href="neko-pocket://friend/'+handle+'"'))
    const title=lang==='en'?'Mika invites you to Neko':'Mika te invita a Neko'
    assert(page.includes('property="og:title" content="'+title+'"'))
    const image=new URL(page.match(/property="og:image" content="([^"]+)"/)[1])
    // A localhost Worker can receive the configured custom domain as Host.
    if(!local)assert.equal(image.origin,site)
    assert.equal(image.pathname,'/assets/friend/19-4.jpg')
    const jpg=await fetch(site+image.pathname,{redirect:'error'})
    assert.equal(jpg.status,200)
    assert.equal(jpg.headers.get('Content-Type'),'image/jpeg')
    assert.equal(Buffer.from(await jpg.arrayBuffer()).readUInt16BE(),0xffd8)
  }
  await call('rotate',{code})
  assert.equal((await fetch(url,{redirect:'error'})).status,404)
  console.log('PASS Public and API Workers, localized social cards, native URL and revocation')
}finally{
  await check(await account(token,'DELETE',null,{'X-Neko-Household':'all'}),200)
}
