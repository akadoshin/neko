const home='https://neko.akadoshingames.co'
const api='https://neko-api.akadoshingames.co/v1'
export const targets={api:api+'/health',web:home+'/',updates:home+'/updates/iphone.json',
  usage:api+'/usage',catalog:api+'/catalog',trends:api+'/trends',calendar:api+'/calendar'}

// Only a fixed projection leaves the probe. A 200 challenge page or stale
// feed must not silently turn into a successful content check.
export async function probe(name,send=fetch,clock=Date.now){
  if(!Object.hasOwn(targets,name))throw Error('Unknown endpoint')
  const start=clock()
  const result={name,at:new Date(start).toISOString(),status:0,ok:false}
  let timer
  const abort=new AbortController()
  const run=async()=>{
    const response=await send(new Request(targets[name],{
      method:name==='web'?'HEAD':'GET',redirect:'manual',signal:abort.signal,
      headers:{Accept:name==='web'?'text/html':'application/json'}
    }))
    result.status=response.status
    if(name==='usage'||name==='web'||response.status!==200){
      result.ok=name==='usage'?response.status===405&&response.headers.get('Allow')==='POST':
        name==='web'&&response.status===200&&/^text\/html/i.test(response.headers.get('content-type')||'')
      await response.body?.cancel()
      return
    }
    if(!/^application\/json/i.test(response.headers.get('content-type')||'')||
       Number(response.headers.get('content-length'))>200000){
      await response.body?.cancel()
      return
    }
    const data=await response.json()
    if(name==='api')result.ok=data.service==='neko'&&data.version===1
    if(name==='updates')result.ok=/^\d+\.\d+\.\d+$/.test(data.version)&&Number.isSafeInteger(data.build)&&data.build>0
    if(name==='catalog'){
      result.ok=Number.isSafeInteger(data.editions)&&data.editions>0&&/^[a-f0-9]{16}$/.test(data.build)
      if(result.ok)result.editions=data.editions
    }
    if(name==='trends'||name==='calendar'){
      const now=Math.floor(clock()/1000)
      result.ok=Array.isArray(data.items)&&data.items.length>0&&Number.isSafeInteger(data.fetchedAt)&&
        data.fetchedAt>0&&data.fetchedAt<=now+60
      if(result.ok){
        result.ageSeconds=Math.max(0,now-data.fetchedAt)
        result.stale=data.stale===true
      }
    }
  }
  try{
    await Promise.race([run(),new Promise((_,reject)=>{
      timer=setTimeout(()=>{abort.abort();reject(Error('timeout'))},6500)
    })])
  }catch{result.ok=false}
  finally{clearTimeout(timer)}
  return {...result,ms:Math.max(0,clock()-start)}
}
