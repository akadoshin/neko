const test=require('node:test')
const assert=require('node:assert/strict')
for(const key of ['taste','platforms','catalog','plot-words','explore-index','explore','typeahead','autocomplete'])
  require('../Resources/'+key+'.js')
const {intent,safe,queue}=NekoAutocomplete
const index=NekoTypeahead.create(NekoExplore.index())
const route=text=>intent(text,index.suggest(text,{}))

test('Un nombre, alias o edición reconocible evita inferencias innecesarias',()=>{
  for(const term of ['Attack on Titan','Frierne','Frieren 2023','Lain','Fullmetal Alchemist: Brotherhood','君の名は','ナルト','Naruto','na']){
    const result=route(term)
    assert.equal(result.mode,'title',term)
    assert.equal(result.vectors,false,term)
  }
  assert.equal(route('Orbit Zero').mode,'title')
})
test('Un recuerdo puede tener palabras de un tema y seguir siendo una búsqueda por trama',()=>{
  for(const term of ['hermanos alquimistas','un niño descubre que su padre es un cazador','padre espía madre asesina y niña lee mentes',
    'Niña rara conectada al internet mundo alterno, que serie es?','a school volleyball team']){
    const result=route(term)
    assert.equal(result.vectors,true,term)
    assert.equal(result.mode,'story',term)
    assert.equal(result.plan,null)
  }
  assert.equal(route('voleibol').vectors,true)
  const time=route('viajes en el tiempo')
  assert.ok(time.vectors&&time.plan.themes.length)
})
test('Estudios, exclusiones y límites compuestos se conservan al pasar a Explorar',()=>{
  assert.equal(route('Studio Ghibli').plan.studio,'Studio Ghibli')
  const result=route('Series de fantasía sin romance entre 2010 y 2025 con máximo 26 episodios')
  assert.equal(result.mode,'filter')
  assert.equal(result.vectors,false)
  assert.deepEqual(result.plan,{format:'series',include:['Fantasía'],exclude:['Romance'],from:2010,to:2025,maxEpisodes:26})
})
test('El autocompletado no consulta enlaces, correos, números personales ni claves',()=>{
  for(const term of [null,'','  ', 'https://example.org/serie/','usuario@example.org','mi contraseña es x','mi teléfono es 123456789','a'.repeat(161),'a\tb','neko.example','www.neko.co'])
    assert.equal(safe(term),false,term)
  for(const term of ['acción 2000-2015','Re:Zero','serial experiments','もののけ姫'])assert.equal(safe(term),true,term)
})
test('Una inferencia en curso por vez, con prioridad para la última consulta pendiente',async()=>{
  const calls=[],finish=[]
  const q=queue(text=>new Promise(resolve=>{calls.push(text);finish.push(resolve)}))
  const a=q.ask('primera')
  assert.equal(q.ask('PRÍMERA'),a)
  const b=q.ask('segunda')
  const c=q.ask('final')
  assert.equal(await b,null)
  assert.deepEqual(calls,['primera'])
  finish.shift()({items:[1]})
  assert.deepEqual(await a,{items:[1]})
  await Promise.resolve()
  assert.deepEqual(calls,['primera','final'])
  finish.shift()({items:[2]})
  assert.deepEqual(await c,{items:[2]})
})
test('Los cambios de perfil invalidan también la respuesta que todavía está en curso',async()=>{
  let resolve,calls=0
  const q=queue(()=>++calls===1?new Promise(r=>{resolve=r}):{items:[calls]})
  const old=q.ask('historia')
  await Promise.resolve()
  const pending=q.ask('nueva')
  q.reset()
  assert.equal(await pending,null)
  const current=q.ask('historia')
  resolve({items:[1]})
  assert.equal(await old,null)
  assert.deepEqual(await current,{items:[2]})
  assert.deepEqual(await q.ask('HISTORIA'),{items:[2]})
  assert.equal(calls,2)
})
test('La caché distingue formatos, descarta la entrada más antigua y no almacena fallos',async()=>{
  let calls=0
  const q=queue(async()=>{calls++;if(calls===1)throw Error('sin modelo');return {items:calls===2?[]:[calls]}})
  assert.equal(await q.ask('bosque'),null)
  assert.deepEqual(await q.ask('bosque'),{items:[]})
  assert.deepEqual(await q.ask('bosque'),{items:[3]})
  assert.deepEqual(await q.ask('bosque','movie'),{items:[4]})
  assert.deepEqual(await q.ask('BOSQUE'),{items:[3]})
  for(let i=1;i<=11;i++)await q.ask('bosque '+i)
  assert.deepEqual(await q.ask('bosque'),{items:[16]})
})
