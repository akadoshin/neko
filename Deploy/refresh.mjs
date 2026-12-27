import {generate,publication} from './bulletin.mjs'

const key=process.env.NEKO_BULLETIN
if(!key||!/^[A-Za-z0-9_-]{43}$/.test(key))throw new Error('Falta configurar NEKO_BULLETIN')
for(const kind of ['calendar','trends']){
  try{
    const {value,ttl}=await generate(kind)
    if(!ttl)throw new Error('storage disabled')
    const body=publication(kind,value,Math.floor(Date.now()/1000))
    const r=await fetch('https://neko-api.akadoshingames.co/v1/publish/'+kind,{
      method:'PUT',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)
    })
    if(!r.ok)throw new Error('upload '+r.status)
    console.log(kind,body.items.length,'actualizado')
  }catch(e){
    console.error(kind,'no actualizado',e.status||e.message?.slice(0,60))
    process.exitCode=1
  }
}
