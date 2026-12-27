const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
require('../Resources/platforms.js')

const source=fs.readFileSync(require.resolve('../Resources/catalog.js'),'utf8')
const turn=()=>new Promise(resolve=>setImmediate(resolve))
function setup(adapters){
  const timer=(fn,ms)=>setTimeout(fn,ms===14000?500:Math.min(ms,8))
  const context={NekoPlatforms,setTimeout:timer,clearTimeout}
  const names={jk:'JKCatalog',av:'AVCatalog',tio:'TioCatalog',hl:'HLCatalog',ht:'HTCatalog',yt:'ChannelCatalog'}
  for(const [key,adapter] of Object.entries(adapters))context[names[key]]=adapter
  vm.runInNewContext(source,context)
  return context.Catalog
}
function deferred(){
  let resolve,reject
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no})
  return {promise,resolve,reject}
}
const card=(source,slug,title=slug,overrides={})=>({source,slug,title,year:'2025',type:'Serie',...overrides})
const page=(page,pages,items,filters={})=>({page,pages,items,filters})
const slugs=batch=>Array.from(batch.items,row=>row.slug)
function provider(key,pages,calls){
  return {list:async({p})=>{
    calls.push(key+p)
    return page(p,pages.length,pages[p-1].map(item=>typeof item==='string'?card(key,item):item))
  }}
}
test('Cada origen termina en su propia página y nunca se reinicia al solicitar más',async()=>{
  const calls=[]
  const api=setup({jk:provider('jk',[['obra'],['otra'],['fin']],calls),
    av:provider('av',[['obra-av'],['otra-av']],calls),hl:provider('hl',[['edicion']],calls)})
  const feed=api.feed()
  const pending=feed.next()
  assert.equal(feed.next(),pending)
  assert.deepEqual(slugs(await pending),['obra','obra-av','edicion'])
  assert.deepEqual(slugs(await feed.next()),['otra','otra-av'])
  const last=await feed.next()
  assert.equal(last.done,true)
  assert.deepEqual(slugs(last),['fin'])
  assert.equal((await feed.next()).done,true)
  assert.deepEqual(calls,['jk1','av1','hl1','jk2','av2','jk3'])
})
test('Los nombres, aliases e identificadores de lotes anteriores no reaparecen. Las temporadas y años distintos sí',async()=>{
  const calls=[]
  const a=card('jk','uno','Café en órbita',{synonyms:['Orbital Coffee']})
  const api=setup({jk:provider('jk',[[a],[a],['nueva']],calls),av:provider('av',[
    [],[card('av','b','Orbital Coffee (Latino)'),card('av','c','Cafe en orbita')],
    [card('av','otra','Café en órbita Season 2'),card('av','remake','Cafe en orbita',{year:'1992'})]],calls)})
  const feed=api.feed()
  assert.deepEqual(slugs(await feed.next()),['uno'])
  const batch=await feed.next()
  assert.deepEqual(slugs(batch),['nueva','otra','remake'])
  assert.equal(batch.done,true)
})
test('Las respuestas tardías se integran una sola vez sin iniciar ninguna página adicional',async()=>{
  const calls=[],late=deferred(),notified=deferred()
  const api=setup({jk:provider('jk',[['isla'],['bosque']],calls),av:{list:async({p})=>{
    calls.push('av'+p)
    return late.promise
  }}})
  const feed=api.feed()
  let count=0
  const unsubscribe=feed.onReady(()=>{count++;notified.resolve()})
  const first=await feed.next()
  assert.deepEqual(slugs(first),['isla'])
  assert.equal(first.done,false)
  assert.equal(feed.drain(),null)
  late.resolve(page(1,1,[card('av','misma','Isla'),card('av','puerto')],{fecha:[{value:'2025',label:'2025'}]}))
  await notified.promise
  const update=feed.drain()
  assert.deepEqual(slugs(update),['puerto'])
  assert.equal(update.filters.fecha[0].value,'2025')
  assert.equal(feed.drain(),null)
  assert.deepEqual(calls,['jk1','av1'])
  assert.equal(count,1)
  unsubscribe()
  const last=await feed.next()
  assert.equal(last.done,true)
  assert.deepEqual(slugs(last),['bosque'])
  assert.deepEqual(calls,['jk1','av1','jk2'])
})
test('Si la interfaz sigue pidiendo contenido, next recoge la respuesta tardía sin competir con drain',async()=>{
  const calls=[],late=deferred(),api=setup({jk:provider('jk',[['uno']],calls),av:{list:()=>late.promise}})
  const feed=api.feed()
  let notified=false
  feed.onReady(()=>{notified=true})
  await feed.next()
  const second=feed.next()
  late.resolve(page(1,1,[card('av','dos')]))
  assert.equal(feed.drain(),null)
  assert.deepEqual(slugs(await second),['dos'])
  await turn()
  assert.equal(notified,false)
  assert.equal(feed.drain(),null)
})
test('Se puede cerrar o reiniciar una vista en vuelo, sin aplicar sus resultados a la siguiente',async()=>{
  for(const method of ['close','reset']){
    const delayed=deferred()
    const api=setup({jk:{list:()=>delayed.promise}})
    const feed=api.feed()
    let notified=false
    feed.onReady(()=>{notified=true})
    const pending=feed.next()
    await turn()
    if(method==='reset')api.reset()
    else feed.close()
    const end=await pending
    assert.equal(end.done,true)
    assert.deepEqual(slugs(end),[])
    delayed.resolve(page(1,1,[card('jk','tarde')]))
    await turn()
    assert.equal(feed.drain(),null)
    assert.equal(notified,false)
    assert.equal((await feed.next()).done,true)
  }
})
test('La restauración conserva cursores y deduplicación sin guardar portadas ni respuestas enteras',async()=>{
  const calls=[]
  const api=setup({jk:provider('jk',[[card('jk','uno','Isla',{poster:'raw-photo-url',summary:'contenido de ficha'})]],calls),
    av:provider('av',[['dos'],[card('av','otro','Isla'),'tres']],calls)})
  const feed=api.feed({q:'Isla'})
  await feed.next()
  const text=JSON.stringify(feed.snapshot())
  assert.doesNotMatch(text,/raw-photo-url|contenido de ficha/)
  feed.close()
  const restored=api.feed({q:'Isla'},'all',JSON.parse(text))
  const end=await restored.next()
  assert.deepEqual(slugs(end),['tres'])
  assert.equal(end.done,true)
  assert.deepEqual(calls,['jk1','av1','av2'])
  const other=api.feed({q:'Otra'},'all',JSON.parse(text))
  assert.deepEqual(slugs(await other.next()),['uno','dos'])
})
test('Volver atrás comparte la lectura pendiente, aunque cambie la instancia del feed',async()=>{
  let requests=0
  const delayed=deferred()
  const api=setup({av:{list:async()=>{requests++;return delayed.promise}}})
  const first=api.feed({q:'Isla'})
  const pending=first.next()
  await turn()
  const saved=first.snapshot()
  first.close()
  assert.equal((await pending).done,true)
  const second=api.feed({q:'Isla'},'all',saved)
  const batch=second.next()
  const legacy=api.list({q:'Isla'})
  delayed.resolve(page(1,1,[card('av','isla')]))
  assert.deepEqual(slugs(await batch),['isla'])
  assert.deepEqual(slugs(await legacy),['isla'])
  assert.equal(requests,1)
})
test('Un fallo conserva su cursor y no detiene a otros orígenes. El reintento no repite páginas válidas',async()=>{
  let attempts=0
  const calls=[]
  const api=setup({jk:provider('jk',[['isla']],calls),av:{list:async({p})=>{
    calls.push('av'+p)
    if(++attempts<3)throw new Error('temporal')
    return page(1,1,[card('av','bosque')])
  }}})
  const feed=api.feed()
  const partial=await feed.next()
  assert.deepEqual(slugs(partial),['isla'])
  assert.deepEqual(Array.from(partial.missing),['av'])
  assert.equal(partial.done,false)
  await assert.rejects(feed.next(),error=>error.missing[0]==='av')
  const recovered=await feed.next()
  assert.deepEqual(slugs(recovered),['bosque'])
  assert.equal(recovered.done,true)
  assert.deepEqual(calls,['jk1','av1','av1','av1'])
})
test('Una serie de páginas vacías se detiene y reanuda después sin omitir coincidencias',async()=>{
  const called=[]
  const feed=setup({av:provider('av',[[],[],[],['visible']],called)}).feed()
  await assert.rejects(feed.next(),error=>error.missing[0]==='av')
  assert.deepEqual(called,['av1','av2','av3'])
  assert.deepEqual(slugs(await feed.next()),['visible'])
  assert.deepEqual(called,['av1','av2','av3','av4'])
})
test('Los proveedores que devuelven su última página repetida se agotan sin bucles',async()=>{
  for(const clamp of [false,true]){
    const calls=[]
    const feed=setup({av:{list:async({p})=>{
      calls.push(p)
      return page(clamp?1:p,999,[card('av','una')])
    }}}).feed()
    await feed.next()
    const end=await feed.next()
    assert.equal(end.done,true)
    assert.deepEqual(slugs(end),[])
    assert.deepEqual(calls,clamp?[1,2]:[1,2,3])
  }
})
test('El salto en una serie larga comprueba solo las páginas visibles y no necesita precargar cientos de episodios',async()=>{
  const base={...card('av','serie','Serie'),total:2,entries:[{number:'1'},{number:'2'}]}
  const other={...card('jk','obra','Serie'),total:1200,id:'jk42'}
  const requested=[]
  const api=setup({av:{},jk:{list:async()=>page(1,1,[other]),series:async()=>other,episodes:async(row,p)=>{
    requested.push(p)
    const items=Array.from({length:16},(_,i)=>({source:'jk',slug:row.slug,id:row.id,number:String(16*(p-1)+i+1)}))
    return {items,pages:75,total:1200}
  }}})
  const rows=await api.editions(base)
  assert.deepEqual(requested,[1])
  assert.equal(api.episodeLimit(base,rows),1200)
  const [cards]=await Promise.all([api.extend(base,rows,1185,1200),api.extend(base,rows,1185,1200)])
  assert.equal(cards.at(-1).number,'1200')
  assert.equal(cards.at(-1).slug,'obra')
  assert.equal(cards[0].number,'3')
  assert.equal(cards.some(item=>item.number==='18'),false)
  assert.deepEqual(requested,[1,75])
  assert.equal(api.episodeLimit(base,[]),0)
})

test('Inicio permite seguir consultando el índice si fallan todas las portadas activas',async()=>{
  const unavailable={home:async()=>{throw Error('sin respuesta')}}
  const api=setup({jk:unavailable,av:unavailable})
  await assert.rejects(api.home())
  const rows=await api.home('all',{allowEmpty:true})
  assert.equal(rows.localOnly,true)
  assert.deepEqual(Array.from(rows.directorySources),['jk','av'])
  assert.deepEqual(Array.from(rows.missing),['jk','av'])
  assert.equal(rows.latest.length,0)
})
test('Una portada tardía amplía el catálogo ya mostrado, sin repetir solicitudes ni cruzar sesiones',async()=>{
  for(const reset of [false,true]){
    const late=deferred(),updates=[]
    let calls=0
    const api=setup({jk:{home:()=>{calls++;return late.promise}},av:{home:()=>({latest:[card('av','rio')]})}})
    const current=await api.home('all',{onUpdate:next=>updates.push(next)})
    assert.equal(current.latest.length,1)
    assert.deepEqual([...current.missing],['jk'])
    if(reset)api.reset()
    late.resolve({latest:[card('jk','tarde')]})
    await new Promise(resolve=>setTimeout(resolve,24))
    assert.equal(calls,1)
    assert.equal(updates.length,reset?0:1)
    if(reset)continue
    assert.equal(updates[0].latest.length,2)
    assert.equal(updates[0].missing.length,0)
    assert.equal(current.latest.length,1)
  }
})
test('Una ficha indexada puede abrir otra fuente solo si la edición está confirmada y tiene episodios',async()=>{
  for(const [year,total,expected] of [['2025',1,true],['2024',1,false],['2025',0,false]]){
    const primary=card('jk','rio','El río',{indexed:true})
    const alternative=card('av','rio-tv','El río',{year,total,entries:total?[{number:'1'}]:[]})
    const api=setup({jk:{series:async()=>{throw Error('portada temporalmente ausente')}},
      av:{list:async()=>page(1,1,[alternative]),series:async()=>alternative}})
    if(expected)assert.equal((await api.openIndexed(primary)).slug,'rio-tv')
    else await assert.rejects(api.openIndexed(primary))
    await assert.rejects(api.openIndexed({...primary,indexed:false}))
  }
})
