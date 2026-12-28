import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'

export const api=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
export const local=/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(api)
if(!local&&api!=='https://neko-api.akadoshingames.co')throw Error('Use loopback or the Neko host')
export const send=(path,options={})=>fetch(api+'/v1/'+path,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})
export const identity=()=>randomBytes(32).toString('base64url')
export const box=()=>randomBytes(512).toString('base64')
export async function account(token,method='GET',data,extra={}){
  const run=()=>send('account',{
    method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...extra},
    body:data?JSON.stringify(data):undefined
  })
  // The parallel local suites intentionally exceed the new-account quota.
  // Respect the same cooldown as a client without changing production limits.
  let res=await run()
  for(let n=0;local&&method==='POST'&&res.status===429&&n<2;n++){
    const seconds=Number(res.headers.get('Retry-After'))||60
    await res.body?.cancel()
    await new Promise(resolve=>setTimeout(resolve,Math.min(61,Math.max(1,seconds))*1000+250))
    res=await run()
  }
  return res
}
export async function check(res,status){
  assert.equal(res.status,status)
  assert.match(res.headers.get('Cache-Control'),/no-store/)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),null)
  return res.json()
}
