const test=require('node:test')
const assert=require('node:assert/strict')
for(const file of ['platforms','taste','shortlist','starters','home'])require('../Resources/'+file+'.js')
const H=globalThis.NekoHome
const card=(title,genres=['Misterio'],properties={})=>({
  title,genres,slug:title.replace(/\s/g,'-').toLowerCase(),source:'jk',type:'Serie',year:'2021',...properties
})
const run=(state={},extra={})=>H.prepare({state:{assistantAI:true,learning:true,...state},home:{},...extra})
const hero=card('Punto de partida')
const baseline={featured:[hero],latest:[]}
const output=p=>[...p.slides,...p.shelves.flatMap(s=>s.cards)]
test('Sin evidencia se conserva la portada sin enviar una inferencia inventada',()=>{
  for(const state of [{},{learning:false,saved:[hero],history:[hero]},{remember:false,history:[hero]},
    {history:[{...hero,seconds:1,duration:1000}]},{likes:[{...hero,source:'hl'}]}]){
    const p=H.compose(run(state,{home:baseline}))
    assert.equal(p.engine,'starter')
    assert.equal(p.slides[0],hero)
    assert.equal(p.input,undefined)
  }
})
test('El modelo no recibe identidad, conversación, URLs, posiciones o fichas privadas',()=>{
  const entry={...hero,poster:'https://example.invalid',summary:'TEXTO PRIVADO',seconds:350,duration:500}
  const profile={name:'DATO PRIVADO',history:[entry],conversation:[{question:'Pregunta privada'}],likes:[
      card('Secreto uno',[],{source:'ht'}),card('Secreto dos',[],{adult:true}),card('Secreto tres',[],{source:'official'})]}
  const plan=run(profile)
  assert.deepEqual(plan.input.seeds.map(s=>s.title),[entry.title])
  assert.doesNotMatch(JSON.stringify(plan.input),/privad|secreto|example|seconds|slug|duration/i)
  assert.ok(plan.input.choices.every((c,i)=>c.id===i+1)&&plan.input.choices.length<=16)
})
test('Perfiles contrastados conservan géneros y formato en toda la selección',()=>{
  for(const genre of NekoTaste.genres){
    const plan=run({genres:[genre],preferredFormat:'series'})
    assert.ok(plan.personal,genre)
    const local=H.compose(plan)
    assert.ok(output(local).every(r=>r.affinityTags.includes(genre)))
    if(plan.preferred.length)assert.equal(NekoTaste.format(local.slides[0]),'series')
    assert.equal(local.engine,'local')
    assert.deepEqual( NekoHome.compose(plan,{status:'ok',lead:0}).slides,local.slides)
    assert.equal(new Set(output(local).map(r=>NekoShortlist.family(r))).size,output(local).length)
    assert.ok(output(local).every(r=>r.recommendationReason))
  }
})
test('Una elección válida conserva las fichas y filtra índices inválidos y repetidos',()=>{
  const p=run({genres:['Misterio']})
  assert.ok(p.choices.length>=3)
  const decision=H.compose(p,{status:'ok',lead:3,picks:[3,-1,2,2,56],focus:'xyz'})
  assert.equal(decision.engine,'apple')
  assert.equal(decision.slides[0].slug,p.choices[2].slug)
  assert.deepEqual(decision.selected.map(r=>r.slug),[p.choices[2].slug,p.choices[1].slug])
  assert.equal(decision.focus,'')
  assert.equal(H.compose(p,{status:'timeout',lead:1}).engine,'local')
  assert.equal(H.compose(run({assistantAI:false,genres:['Romance']}),{status:'ok',lead:1}).engine,'local')
})
test('Una película preferida no es desplazada por una propuesta de serie',()=>{
  const p=run({genres:['Misterio'],preferredFormat:'movie'},{starters:[hero,card('Luz',undefined,{type:'Película'})]})
  assert.equal(H.compose(p,{status:'ok',lead:2}).engine,'local')
  assert.equal(H.compose(p).slides[0].title,'Luz')
})
test('Descartes, ediciones ya vistas, exclusiones y secuelas de series en marcha',()=>{
  const skip=card('Niebla')
  const clear=card('Un mapa')
  const more=card(hero.title+' 2nd Season')
  const home={featured:[hero,more,skip,clear,card('Nada',['Misterio','Terror']),card('Mañana',undefined,{year:'3099'})]}
  for(const progress of [{completed:true,number:'3',next:'4'},{seconds:66,duration:900}]){
    const plan=run({genres:['Misterio'],history:[{...hero,...progress}],dislikes:[skip],avoidGenres:['Terror']},{home,starters:[]})
    assert.deepEqual(plan.items.map(r=>r.slug),[clear.slug])
    assert.equal(plan.visible(skip),false)
  }
})
test('Ante una fuente ausente nunca se crea una ruta ni se promocionan resultados externos',()=>{
  const alternative=card('El túnel',undefined,{source:'av'})
  const home={missing:['jk'],latest:[alternative,hero,card('Externo',undefined,{source:'official'})]}
  const p=run({genres:['Misterio']},{home})
  assert.deepEqual(p.items.map(r=>r.source),['av'])
  assert.equal(p.items[0].slug,alternative.slug)
})
test('Una misma serie en dos fuentes y las temporadas no ocupan dos puestos',()=>{
  const data=[hero,{...hero,source:'av',slug:'alternativo'},card(hero.title+' 2nd Season'),card('Niebla')]
  const p=run({genres:['Misterio']},{home:{gallery:data},starters:[]})
  assert.equal(p.items.length,2)
  assert.ok(p.items.some(r=>r.slug==='niebla'))
})
test('Una sola consulta por lote, cancelación e invalidación de resultados tardíos',async()=>{
  let count=0,release
  const plan=run({genres:['Deportes']})
  const queue=H.scheduler(async input=>{
    if(input==='stop')return '{}'
    count++
    return new Promise(done=>{release=()=>done(JSON.stringify({status:'ok',lead:1}))})
  })
  const one=queue.request('perfil 1',plan.input)
  assert.strictEqual(one,queue.request('perfil 1',plan.input))
  queue.clear()
  release()
  assert.equal(await one,null)
  assert.equal(queue.read('perfil 1'),null)
  const two=queue.request('perfil 2',plan.input)
  release()
  assert.equal((await two).lead,1)
  assert.equal((await queue.request('perfil 2',plan.input)).status,'ok')
  assert.equal(count,2)
  queue.clear()
  assert.equal(queue.read('perfil 2'),null)
})
