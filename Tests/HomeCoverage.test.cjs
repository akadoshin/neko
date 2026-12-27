const test=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['platforms','taste','shortlist','starters','home','explore-index','explore','knowledge']){
  require('../Resources/'+name+'.js')
}
const H=NekoHome,T=NekoTaste
const directory=NekoExplore.index()
const offline={missing:['jk','av','tio','hl','ht','yt'],directorySources:['jk','av','tio'],localOnly:true}
const render=(state,options={})=>H.compose(H.prepare({state,home:offline,...options}))
const output=p=>[...p.slides,...p.shelves.flatMap(s=>s.cards)]
const slug=r=>(r.source||'jk')+':'+r.slug
const series=items=>items.filter(r=>T.format(r)==='series')
test('El índice nuevo conserva cobertura en todos los géneros sin depender de la portada en red',t=>{
  const report={}
  for(const genre of T.genres){
    const focus=render({genres:[genre],assistantAI:true},{scope:genre})
    const cards=output(focus)
    assert.equal(focus.scope,genre)
    assert.ok(cards.length>=90,genre)
    assert.ok(series(cards).length>=60,genre)
    assert.equal(new Set(cards.map(slug)).size,cards.length)
    assert.equal(new Set(cards.map(NekoShortlist.family)).size,cards.length)
    assert.ok(cards.every(r=>r.recommendationReason&&NekoShortlist.safe(r)&&NekoShortlist.genres(r).includes(genre)))
    assert.ok(focus.input.choices.length<=16)
    assert.ok(focus.input.choices.every(r=>r.genres.includes(genre)))
    assert.deepEqual(focus.shelves[0].filter.include,[genre])
    assert.ok(focus.shelves.every(s=>s.cards.length>=4))
    report[genre]={indexed:directory.filter(r=>r.genres.includes(genre)).length,available:focus.items.length,shown:cards.length,series:series(cards).length}
  }
  t.diagnostic('homeCoverage='+JSON.stringify(report))
})
test('El perfil más amplio conserva sus catorce opciones y una fila precisa por género',()=>{
  const p=render({genres:[...T.genres].reverse()})
  assert.deepEqual(p.modes,[...T.genres].reverse())
  const cards=output(p)
  for(const genre of p.modes){
    const lane=p.shelves.find(s=>s.key==='interest-'+genre)
    assert.ok(lane?.cards.length>=10)
    assert.ok(lane.cards.every(r=>r.genres.includes(genre)))
  }
  assert.equal(new Set(cards.map(slug)).size,cards.length)
})
test('Otra selección renueva las propuestas sin perder filtros ni modificar el perfil',()=>{
  for(const genre of ['Música','Deportes','Fantasía']){
    const state={genres:[genre],avoidGenres:['Terror'],learning:true}
    const original=JSON.stringify(state)
    let previous=new Set()
    for(let n=0;n<5;n++){
      const p=render(state,{scope:genre,previous})
      assert.ok(p.slides.length&&p.shelves.length)
      assert.equal(p.scope,genre)
      assert.ok(output(p).every(r=>r.genres.includes(genre)&&!r.genres.includes('Terror')))
      const fresh=[...p.shown].filter(k=>!previous.has(k))
      assert.ok(fresh.length>=Math.min(40,p.items.length-previous.size))
      const seen=new Set([...previous,...p.shown])
      previous=seen.size>=p.items.length?p.shown:seen
    }
    assert.equal(JSON.stringify(state),original)
  }
})
test('Se reconocen equivalencias de saga solo en Inicio, conservando ambas ediciones en el índice',()=>{
  const p=render({genres:['Deportes']})
  const editions=r=>/gatsu no lion/i.test(r.title)
  assert.ok(directory.filter(editions).length>=2)
  assert.equal(p.items.filter(editions).length,1)
  assert.equal(p.items.filter(r=>/^Initial D .* Stage$/i.test(r.title)).length,1)
})
test('Sin adaptador activo, una ficha local no se hace pasar por contenido de esa fuente',()=>{
  const row={source:'av',title:'Viento',slug:'viento',genres:['Aventura'],year:'2025',type:'Serie'}
  const p=render({genres:['Aventura']},{home:{directorySources:['av'],latest:[row]}})
  assert.deepEqual(p.items.map(slug),['av:viento'])
})
test('El menú usa también rutas públicas de la sesión, sin actividad al pausar el aprendizaje',()=>{
  const state={genres:['Música'],learning:true},recent=NekoKnowledge.liveIndex(state)
  const item={source:'av',title:'Un piano en el andén',slug:'un-piano',genres:['Música'],year:'2024',type:'Serie'}
  recent.add([item,{...item,source:'ht'}])
  assert.equal(recent.values().length,1)
  const options={home:{},recent:recent.values()}
  assert.ok(render(state,options).items.some(r=>r.slug===item.slug))
  state.learning=false
  assert.deepEqual(recent.values(),[])
  assert.ok(!render(state,options).items.some(r=>r.slug===item.slug))
  recent.clear()
  assert.equal(recent.size,0)
})
test('Las semillas sin etiquetas recuperan géneros por edición, nunca por un año incompatible',()=>{
  const {source,slug,title,year}=directory.find(r=>r.genres.includes('Deportes')&&r.type==='Serie')
  const options={learning:true,likes:[{source,slug,title,year}]}
  const p=render(options)
  assert.ok(p.modes.includes('Deportes'))
  assert.ok(!p.items.some(r=>r.slug===slug))
  const mismatch=render({likes:[{source,slug,title,year:'1900'}]})
  assert.equal(mismatch.personal,false)
  assert.equal(render({learning:false,history:options.likes}).personal,false)
})
test('Los datos que interpreta el modelo permanecen dentro del contrato al ampliar el directorio',()=>{
  const p=render({genres:T.genres,assistantAI:true})
  const data=JSON.stringify(p.input)
  assert.ok(Buffer.byteLength(data)<24576)
  assert.doesNotMatch(data,/"aliases"|"source"|"slug"|"reception"|https?:\/\//)
  assert.equal(p.input.choices.length,16)
  assert.equal(p.input.genres.length,14)
})

test('Colecciones locales y cruces con rotación, afinidad y sin repetir la portada',()=>{
  for(const genres of [['Romance','Comedia'],['Fantasía','Aventura','Acción'],['Misterio','Suspenso']]){
    const p=render({genres,avoidGenres:['Terror'],assistantAI:false})
    const c=p.collection
    assert.ok(c&&c.engine==='local')
    assert.equal(c.cards.length,3)
    const combined=[...output(p),...c.cards]
    assert.equal(new Set(combined.map(slug)).size,combined.length)
    assert.ok(combined.every(row=>!NekoShortlist.genres(row).includes('Terror')&&NekoShortlist.safe(row)))
    assert.ok(c.cards.every(row=>c.filter.include.every(g=>NekoShortlist.genres(row).includes(g))))
    assert.ok(c.cards.every(row=>c.filter.themes.every(t=>NekoTaste.subjects(row).includes(t))))
    const intersection=p.shelves.find(s=>s.key==='blend')
    if(intersection){
      assert.equal(intersection.filter.include.length,2)
      assert.ok(intersection.filter.include.every(g=>p.modes.includes(g)&&intersection.cards.every(r=>NekoShortlist.genres(r).includes(g))))
    }
    const next=render({genres,avoidGenres:['Terror'],assistantAI:false},{previous:p.shown})
    assert.ok(next.collection.cards.every(a=>!c.cards.some(b=>slug(b)===slug(a))))
  }
})
test('Una colección del modelo se reserva antes de componer las filas y se conserva en caché',async()=>{
  const plan=H.prepare({state:{genres:['Música'],assistantAI:true},home:offline,scope:'Música'})
  const valid={title:'Música en cada paso',picks:[2,3,4]}
  const result={lead:1,status:'ok',picks:[1,2,3,4],collection:valid}
  const scheduler=H.scheduler(async()=>JSON.stringify(result))
  await scheduler.request('a',plan.input)
  const p=H.compose(plan,scheduler.read('a'))
  assert.equal(p.collection.engine,'apple')
  assert.equal(p.collection.title,valid.title)
  assert.deepEqual(p.collection.cards.map(slug),plan.choices.slice(1,4).map(slug))
  assert.ok(p.collection.cards.every(a=>!output(p).some(b=>slug(b)===slug(a))))
  for(const picks of [[1,3,4],[3,3,4],[0,2,3],[2,3],[400,3,4],[3,4,'2']]){
    const fallback=H.compose(plan,{...result,collection:{...valid,picks}})
    assert.equal(fallback.collection.engine,'local')
    assert.equal(fallback.slides[0].slug,p.slides[0].slug)
  }
  assert.equal(H.compose(plan,{...result,collection:{...valid,title:'<script>'}}).collection.engine,'local')
  scheduler.clear()
  assert.equal(scheduler.read('a'),null)
})
test('Los cruces solo se muestran si hay suficientes coincidencias verificables',()=>{
  const plan=render({genres:['Comedia','Fantasía','Aventura'],assistantAI:false})
  assert.ok(plan.shelves.find(s=>s.key==='blend')?.cards.length>=8)
  const sparse=H.compose(H.prepare({state:{genres:['Terror']},starters:directory.filter(r=>r.genres.includes('Terror')).slice(0,8),home:{}}))
  assert.ok(!sparse.collection)
  assert.ok(!sparse.shelves.some(s=>s.key==='blend'))
})
test('El podio alternativo se mantiene sin el feed, acata el directorio elegido y prioriza notas válidas',()=>{
  const rows=Array.from({length:18},(_,i)=>({
    source:'jk',slug:'serie-'+i,title:'Obra '+String.fromCharCode(65+i),year:'2020',type:'Serie',
    genres:[i===17?'Terror':'Aventura'],reception:{score:5+i*.25}
  }))
  const extras=[
    {...rows[0],slug:'sin-nota',title:'Sin nota',reception:null},
    ...[0,-1,10.1,NaN,Infinity].map((score,i)=>({...rows[0],slug:'invalida-'+i,title:'Inválida '+i,reception:{score}})),
    {...rows[0],slug:'futura',year:String(new Date().getFullYear()+1),title:'Futura',reception:{score:10}},
    {...rows[0],slug:'proxima',status:'Por estrenar',title:'Próxima',reception:{score:10}},
    {...rows[0],slug:'oculta',title:'Oculta',hidden:true,reception:{score:10}},
    {...rows[0],slug:'otra',title:'Otra',source:'av',poster:'https://example.invalid/a.jpg',reception:{score:10}},
    {...rows[15],slug:'segunda',title:rows[15].title+' 2nd Season',year:'2024'}
  ]
  const source=[...extras,...rows]
  const fixture={...offline,directorySources:['jk']}
  const plan=H.prepare({home:fixture,state:{avoidGenres:['Terror'],dislikes:[rows[16]]},starters:rows})
  const ranking=H.localRanking(fixture,plan.visible,source)
  assert.deepEqual(ranking.map(slug),rows.slice(6,16).reverse().map(slug))
  assert.deepEqual(H.localRanking({...fixture,directorySources:[]},plan.visible,source),[])
  assert.deepEqual(H.localRanking({missing:['jk'],directorySources:['av']},plan.visible,source).map(slug),['av:otra'])
  assert.deepEqual(H.localRanking({missing:['jk','av']},plan.visible,source),[])
  assert.deepEqual(H.localRanking(fixture,plan.visible,extras.slice(0,8)),[])
})
