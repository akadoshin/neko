import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'

export const api=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
export const local=/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(api)
if(!local&&api!=='https://neko-api.akadoshingames.co')throw Error('Use loopback or the Neko host')
export const send=(path,options={})=>fetch(api+'/v1/'+path,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})
export const identity=()=>randomBytes(32).toString('base64url')
export const box=()=>randomBytes(512).toString('base64')
export const account=(token,method='GET',data,extra={})=>send('account',{
  method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...extra},
  body:data?JSON.stringify(data):undefined
})
export async function check(res,status){
  assert.equal(res.status,status)
  assert.match(res.headers.get('Cache-Control'),/no-store/)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),null)
  return res.json()
}
