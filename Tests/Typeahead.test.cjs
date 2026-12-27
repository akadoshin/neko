const test=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['taste','platforms','catalog','plot-words','explore-index','typeahead'])require('../Resources/'+name+'.js')
const rows=NekoExploreIndex.rows()
const start=performance.now()
const index=NekoTypeahead.create(rows)
const init=performance.now()-start

test('Títulos, transposiciones, acentos, kana, abreviaturas y ediciones',()=>{
  for(const [query,slug] of [
    ['Nar','naruto'],['naruto s','naruto-shippuden'],['NARUTO SHIPPŪDEN','naruto-shippuden'],
    ['ナルト','naruto'],['なると','naruto'],['Sōsō no Frieren','sousou-no-frieren'],['soso no frieren','sousou-no-frieren'],
    ['Freiren','sousou-no-frieren'],['Frieren 2023','sousou-no-frieren'],['Frieren 2','sousou-no-frieren-2nd-season'],
    ['Sousou no Frieren T2','sousou-no-frieren-2nd-season'],['one pece','one-piece'],['OP','one-piece'],
    ['SAO','sword-art-online'],['A.O.T.','shingeki-no-kyojin'],['Ataque a los titanes','shingeki-no-kyojin'],
    ['進撃の巨人','shingeki-no-kyojin'],['Attack on Titan','shingeki-no-kyojin'],['Attack on Titan temporada 2','shingeki-no-kyojin-season-2'],
    ['Guardianes de la noche','kimetsu-no-yaiba'],['Kímetsu no yaiba','kimetsu-no-yaiba'],
    ['Hunter×Hunter (1999)','hunter-x-hunter'],['Hunter X Hunter (2011)','hunter-x-hunter-2011'],
    ['Lain','serial-experiments-lain'],['FMA Brotherhood','fullmetal-alchemist-brotherhood']
  ])assert.equal(index.suggest(query)[0]?.item.slug,slug,query)
  assert.equal(index.suggest('Freiren')[0].match,'typo')
  assert.equal(index.suggest('Attack on Titan')[0].label,'Attack on Titan')
  assert.equal(index.suggest('Naruto')[0].match,'exact')
  assert.equal(index.suggest('madhouse')[0].match,'studio')
})
test('Un filtro acota la sugerencia sin perder la edición correcta',()=>{
  const later={accept:row=>+row.year===2026}
  const result=index.suggest('Frieren',later)
  assert.ok(result.length&&result.every(row=>+row.item.year===2026))
  assert.equal(index.suggest('Naruto',{},1).length,1)
  assert.equal(index.suggest('Naruto',{},0).length,0)
  assert.deepEqual(index.suggest('naruto',{accept:()=>false}),[])
  assert.equal(index.suggest('Frieren')[0].item.year,'2023')
})
test('Las fichas en vivo no se conservan al cambiar de perfil ni duplican la obra',()=>{
  const episode=rows.find(x=>x.slug==='sousou-no-frieren')
  const other={...episode,source:'av',slug:'alt-frieren'}
  const updated={...episode,poster:'https://example.invalid/live.jpg',aliases:['Nombre en vivo']}
  const found=index.suggest('frieren',{live:[other,updated,updated]})
  assert.equal(found.filter(r=>r.item.year==='2023').length,1)
  assert.equal(found[0].item.poster,updated.poster)
  assert.equal(index.suggest('Nombre en vivo',{live:[updated]})[0].item.slug,episode.slug)
  assert.deepEqual(index.suggest('Nombre en vivo'),[])
  assert.notEqual(index.suggest('Frieren')[0].item.poster,updated.poster)
})
test('Los datos de perfil se usan para desempatar según aprendizaje e historial',()=>{
  const a={slug:'ejemplo-1',title:'Lluvia Azul',type:'Serie',source:'jk',year:'2018'}
  const b={...a,slug:'ejemplo-2',year:'2008'}
  const engine=NekoTypeahead.create([a,b])
  const first=state=>engine.suggest('Lluvia Azul',{state})[0].item.slug
  assert.equal(first({history:[b]}),b.slug)
  assert.equal(first({history:[b],remember:false}),a.slug)
  assert.equal(first({history:[b],learning:false}),a.slug)
  assert.equal(first({history:[a],likes:[b]}),b.slug)
  assert.equal(first({}),a.slug)
})
test('Se omiten consultas privadas y el índice semántico no abre rutas recibidas del modelo',()=>{
  const sensitive={source:'hl',title:'Ejemplo privado',slug:'privado',type:'Serie',year:2017}
  const context={live:[sensitive]}
  for(const text of ['','   ','💬','foo@bar.net','https://jkanime.net/naruto/','Naruto 555555555','www.example.com','sk-0123456789abcdefgh'])assert.deepEqual(index.suggest(text,context),[])
  assert.deepEqual(index.resolve([sensitive],context),[])
  assert.deepEqual(index.resolve([{title:'Título inventado',slug:'naruto',type:'TV',year:2002}]),[])
  assert.deepEqual(index.resolve([{title:'Naruto',year:2002,type:'MOVIE'},{title:'Naruto',year:2021,type:'TV'}]),[])
  assert.deepEqual(index.suggest('Título inventado',{live:[{title:'Título inventado',source:'index',slug:'naruto'}]}),[])
})
test('Los documentos con coincidencias verificadas se enlazan en orden y con límite',()=>{
  const a={title:'Attack on Titan',year:2013,type:'TV',score:.8}
  const b={title:'Frieren',year:2023,type:'TV',score:.77}
  const c={title:'Hunter x Hunter',year:2011,type:'TV',score:.65}
  const result=index.resolve([a,b,a,c])
  assert.deepEqual(result.map(r=>r.item.slug),['shingeki-no-kyojin','sousou-no-frieren','hunter-x-hunter-2011'])
  assert.ok(result.every(r=>r.match==='semantic'&&r.score>0))
  assert.equal(index.resolve([a,b],{},1).length,1)
  assert.deepEqual(index.resolve([a,b],{accept:x=>x.year==='2023'}).map(r=>r.item.slug),['sousou-no-frieren'])
})
test('Cada título, formato y año del índice apunta a su ficha sin ambigüedades',t=>{
  for(const row of rows){
    const [hit]=index.resolve([{title:row.title,type:row.type,year:Number(row.year)}])
    assert.equal(hit?.item.slug,row.slug,row.title)
  }
  t.diagnostic(rows.length+' ediciones comprobadas')
})
test('Coste del índice y de la escritura progresiva con catálogo y sesión reales',t=>{
  const times=[],context={live:rows.slice(0,150)}
  for(const q of ['naruto','Frieren','sōsō no frieren','one piece','attack on titan','freiren','shingeki no kyojin','Kimetsu no Yaiba']){
    for(let i=1;i<=q.length;i++){
      const start=performance.now()
      const hits=index.suggest(q.slice(0,i),context)
      times.push(performance.now()-start)
      assert.ok(hits.length<=8)
      assert.equal(new Set(hits.map(x=>x.item.slug)).size,hits.length)
    }
  }
  times.sort((x,y)=>x-y)
  t.diagnostic(JSON.stringify({inputs:times.length,initMs:+init.toFixed(1),p50Ms:+times[Math.floor(times.length*.5)].toFixed(2),p95Ms:+times[Math.floor(times.length*.95)].toFixed(2)}))
})
test('Una ruta reutilizada deja de sugerir alias, sinopsis y metadatos de la edición anterior',()=>{
  const archived={source:'jk',slug:'ruta',title:'Garza',year:'2018',type:'Serie',aliases:['Bluebird']}
  const engine=NekoTypeahead.create([archived])
  for(const change of [{year:'2006'},{type:'Película'}]){
    const item={source:'jk',slug:archived.slug,title:'Luciérnaga',year:'2018',type:'Serie',...change}
    const context={live:[item]}
    assert.deepEqual(engine.suggest('Luciérnaga',context)[0]?.item,item)
    assert.deepEqual(engine.suggest('Bluebird',context),[])
    assert.deepEqual(engine.resolve([archived],context),[])
    assert.deepEqual(engine.resolve([item],context)[0]?.item,item)
  }
})
