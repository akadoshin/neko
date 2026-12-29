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
test('Missing evidence keeps the cover and skips fabricated inference',()=>{
  for(const state of [{},{learning:false,saved:[hero],history:[hero]},{remember:false,history:[hero]},
    {history:[{...hero,seconds:1,duration:1000}]},{likes:[{...hero,source:'hl'}]}]){
    const p=H.compose(run(state,{home:baseline}))
    assert.equal(p.engine,'starter')
    assert.equal(p.slides[0],hero)
    assert.equal(p.input,undefined)
  }
})
test('Models receive no identity, conversation, URLs, positions or private entries',()=>{
  const entry={...hero,poster:'https://example.invalid',summary:'TEXTO PRIVADO',seconds:350,duration:500}
  const profile={name:'DATO PRIVADO',history:[entry],conversation:[{question:'Pregunta privada'}],likes:[
      card('Secreto uno',[],{source:'ht'}),card('Secreto dos',[],{adult:true}),card('Secreto tres',[],{source:'official'})]}
  const plan=run(profile)
  assert.deepEqual(plan.input.seeds.map(s=>s.title),[entry.title])
  assert.doesNotMatch(JSON.stringify(plan.input),/privad|secreto|example|seconds|slug|duration/i)
  assert.ok(plan.input.choices.every((c,i)=>c.id===i+1)&&plan.input.choices.length<=16)
})
test('Contrasting profiles retain genre and format throughout selection',()=>{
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
test('Valid selections retain cards and filter duplicate or invalid indices',()=>{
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
test('A suggested series cannot displace a preferred movie',()=>{
  const p=run({genres:['Misterio'],preferredFormat:'movie'},{starters:[hero,card('Luz',undefined,{type:'Película'})]})
  assert.equal(H.compose(p,{status:'ok',lead:2}).engine,'local')
  assert.equal(H.compose(p).slides[0].title,'Luz')
})
test('Dismissals, watched editions, exclusions and sequels to active series',()=>{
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
test('Missing sources cannot create routes or promote external results',()=>{
  const alternative=card('El túnel',undefined,{source:'av'})
  const home={missing:['jk'],latest:[alternative,hero,card('Externo',undefined,{source:'official'})]}
  const p=run({genres:['Misterio']},{home})
  assert.deepEqual(p.items.map(r=>r.source),['av'])
  assert.equal(p.items[0].slug,alternative.slug)
})
test('Cross-source copies and seasons occupy one spot per series',()=>{
  const data=[hero,{...hero,source:'av',slug:'alternativo'},card(hero.title+' 2nd Season'),card('Niebla')]
  const p=run({genres:['Misterio']},{home:{gallery:data},starters:[]})
  assert.equal(p.items.length,2)
  assert.ok(p.items.some(r=>r.slug==='niebla'))
})
test('One query per batch with cancellation and late result invalidation',async()=>{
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

test('A title never cites itself as evidence for a personal recommendation',()=>{
  const seed=card('Blue Bird',['Romance','Drama'],{studio:'A'})
  const plan=run({saved:[seed],genres:seed.genres},{home:{featured:[seed]},starters:[]})
  assert.ok(plan.items.length)
  const row=plan.card(plan.items[0])
  assert.equal(row.title,seed.title)
  assert.equal(row.affinitySeed,'')
  assert.ok(!row.recommendationReason.includes(seed.title))
})
