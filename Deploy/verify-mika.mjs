import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'

const local='http://127.0.0.1:8753'
const api=process.env.NEKO_TEST_API||local
assert([local,'https://neko-api.akadoshingames.co'].includes(api))
const opaque=()=>randomBytes(32).toString('base64url')
const headers={Authorization:'NekoGuest '+opaque(),'Content-Type':'application/json','X-Neko-Scope':opaque()}
async function ask(body,scope=headers['X-Neko-Scope'],version){
  const t=Date.now()
  const res=await fetch(api+'/v1/mika'+(body?'':'/usage'),{
    method:body?'POST':'GET',headers:{...headers,'X-Neko-Scope':scope,...(version?{'X-Neko-Goal':version}:{})},
    body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(40000)
  })
  const r=await res.json()
  console.log(body?.mode||(body?'editorial':'usage'),res.status,Date.now()-t+' ms',r.model||r.error||'',
    r.cached?'cache':'',r.remaining+'/'+r.limit)
  assert.match(res.headers.get('cache-control'),/no-store/)
  assert.equal(res.status,200)
  if(body)assert(r.line&&r.model&&r.tokensIn>0&&r.tokensOut>0)
  return r
}

const before=await ask()
assert(before.available,'The budget is exhausted or analysis is disabled')
if(!process.argv.includes('--live'))process.exit(0)
if(process.argv.includes('--goals')){
  assert(before.remaining>=4)
  const turn=(question,version='1',hint='auto')=>ask({provider:'mika',mode:'dialogue',question,hint,evidence:[]},undefined,version)
  const first=await turn('Tenemos 45 minutos para ver anime juntos, algo con humor y sin terror.','1','recommend')
  assert.equal(first.agent,1)
  assert.equal(first.goal?.action,'watch')
  assert.equal(first.goal?.audience,'pair')
  assert.equal(first.goal?.minutes,45)
  assert(first.goal.exclude.includes('Terror'))
  const edit=await turn('Mejor 30 minutos, otra opción y sin dramas.','1/watch','recommend')
  assert(['watch','edit'].includes(edit.goal?.action))
  assert.equal(edit.goal?.minutes,30)
  assert.equal(edit.goal?.another,true)
  assert(edit.goal.exclude.includes('Drama'))
  const basic=await turn('¿Qué diferencia hay entre una OVA y una película de anime?')
  assert.equal(basic.agent,1)
  assert.equal(basic.goal,undefined)
  assert(['chat','analysis','facts','compare'].includes(basic.intent))
  const synopsis='A traveling artist arrived on a remote island and discovered that his new home was already a favorite hideout for the local children.'
  const scene=await ask({provider:'mika',mode:'episode',language:'en',synopsis,question:'Who used the house as a hideout?'})
  assert.match(scene.line,/children|kids/i)
  assert(synopsis.toLowerCase().includes(scene.quote.toLowerCase()))
  assert.equal(before.remaining-(await ask()).remaining,4)
  console.log('Verified a viewing goal, a correction, ordinary conversation and a grounded scene question.')
  process.exit(0)
}
assert(before.remaining>=5)
const clue={mode:'identify',question:'Niña rara conectada al internet mundo alterno, ¿qué serie es?'}
const [a,b]=await Promise.all([ask(clue),ask(clue)])
assert.match(a.line,/lain/i)
assert.equal(a.line,b.line)
assert.equal(Number(a.cached)+Number(b.cached),1)
const other=await ask(clue,opaque())
assert.equal(other.cached,false)
assert.equal(other.remaining,before.remaining-2)
const card=await ask({title:'Barakamon',type:'Serie',year:2014,genres:['Comedia'],
  summary:'Un calígrafo se instala en un pueblo de una isla remota.En el pueblo los niños interrumpen sus ensayos y le ayudan a descubrir una voz artística propia.'})
assert(card.themes?.length)
const comparison=await ask({mode:'reason',question:'Contrasta dos interpretaciones de la soledad en Frieren y en Barakamon sin contar el desenlace.',evidence:[
  {title:'Sousou no Frieren',year:2023,genres:['Fantasía'],summary:'Una elfa inmortal descubre lo poco que conocía a sus antiguos compañeros de viaje.'},
  {title:'Barakamon',year:2014,genres:['Comedia'],summary:'Un calígrafo en una isla trata de encontrar su propio estilo mientras los vecinos irrumpen en su vida.'}]})
assert.match(comparison.line,/frieren/i)
assert.match(comparison.line,/barakamon/i)
const synopsis='A traveling artist arrived on a remote island and discovered that his new home was already a favorite hideout for the local children.'
const recap=await ask({mode:'episode',synopsis})
assert(synopsis.toLowerCase().includes(recap.quote.toLowerCase()))
assert.equal(before.remaining-(await ask()).remaining,5)
console.log('Verified four tasks, a cache hit, and two separate profiles.')
