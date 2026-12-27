const test=require('node:test')
const assert=require('node:assert/strict')
test('El café se habilita solo para un perfil público sin redirecciones',async()=>{
  const {sponsorPage}=await import('../Deploy/worker.mjs')
  const calls=[]
  const probe=status=>async(url,options)=>{
    calls.push({url,options})
    return new Response(null,{status,headers:{'content-type':'text/html; charset=utf-8'}})
  }
  for(const login of ['','../otro','otro?perfil','github.com/otra'])assert.equal(await sponsorPage(login,probe(200)),null)
  assert.equal(calls.length,0)
  for(const code of [301,302,403,404,429,500])assert.equal(await sponsorPage('creador',probe(code)),null)
  assert.equal(await sponsorPage('creador',async()=>{throw Error('Sin red')}),null)
  assert.equal(await sponsorPage('creador',probe(200)),'https://github.com/sponsors/creador')
  assert(calls.every(({options})=>options.redirect==='manual'&&options.method==='HEAD'&&!options.headers.Authorization))
})
