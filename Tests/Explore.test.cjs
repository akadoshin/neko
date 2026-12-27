const test=require('node:test')
const assert=require('node:assert/strict')
for(const file of ['taste','explore-index','explore'])require('../Resources/'+file+'.js')
const E=globalThis.NekoExplore
const rows=NekoExploreIndex.rows()
const bySlug=new Map(rows.map(r=>[r.slug,r]))
assert.equal(bySlug.size,rows.length)
const genres=[...new Set(rows.flatMap(row=>row.genres))].sort()
const themes=[...new Set(rows.flatMap(row=>row.themes))].sort()
const types={series:'Serie',movie:'Película',ova:'OVA',ona:'ONA',special:'Especial'}
const periods=['winter','spring','summer','fall']
test('Cada combinación coincide con el conjunto de datos completo', t=>{
  let checked=0,nonempty=0
  const index=E.collect([],{})
  function check(query,condition){
    const expected=rows.filter(condition).map(x=>x.slug)
    const result=index.query(query).map(x=>x.slug)
    assert.deepEqual(result,expected,JSON.stringify(query))
    if(expected.length)nonempty++
    checked++
  }
  for(const [i,left] of genres.entries())for(const right of genres.slice(i+1)){
    const rejected=genres.find(g=>g!==left&&g!==right)
    for(const match of ['all','any']){
      const query={include:[left,right],match}
      const selected=r=>match==='all'
          ? r.genres.includes(left)&&r.genres.includes(right)
          : r.genres.includes(left)||r.genres.includes(right)
      check(query,selected)
      check({...query,exclude:[rejected]},r=>selected(r)&&!r.genres.includes(rejected))
      check({...query,from:2010,to:2019},r=>selected(r)&&2010<=r.year&&r.year<=2019)
      check({...query,minEpisodes:10,maxEpisodes:14},r=>selected(r)&&r.type!=='Película'&&10<=r.total&&r.total<=14)
    }
  }
  for(const [format,label] of Object.entries(types)){
    for(const season of periods){
      check({format,season},r=>r.type===label&&r.releaseSeason===season)
      check({format,season,score:7.5},r=>r.type===label&&r.releaseSeason===season&&r.reception?.score>=7.5)
      check({format,season,air:'finished'},r=>r.type===label&&r.releaseSeason===season&&r.status==='Finalizado')
    }
    for(const theme of themes)check({format,themes:[theme]},r=>r.type===label&&r.themes.includes(theme))
  }
  assert.ok(checked>=500&&nonempty>checked/2)
  t.diagnostic(JSON.stringify({checked,nonempty,titles:rows.length}))
})

test('Los límites se aplican a datos conocidos y conservan los extremos',()=>{
  const make=(slug,extra={})=>({slug,title:slug,source:'jk',type:'Serie',...extra})
  const exact=make('exact',{year:'2020',genres:['Fantasía'],total:12,runtime:'24 min',reception:{score:8}})
  const unknown=make('unknown')
  const beyond=make('beyond',{year:'2021',genres:['Romance'],total:13,runtime:'25 min',reception:{score:7.9}})
  const index=E.engine([unknown,exact,beyond].map(E.describe))
  for(const query of [{to:2020},{from:2020,to:2020},{maxEpisodes:12},{minEpisodes:12,maxEpisodes:12},
    {maxMinutes:24},{score:8},{exclude:['Romance']},{include:['Fantasía']}]){
    assert.deepEqual(index.query(query).map(r=>r.slug),['exact'],JSON.stringify(query))
  }
  for(const sort of ['short','long','rating','yearAsc','yearDesc','brief']){
    const found=index.query({sort})
    assert.equal(found.length,2)
    assert.equal(found[0].slug,['long','yearDesc'].includes(sort)?'beyond':'exact',sort)
    assert.ok(found.every(r=>r.recommendationReason),sort)
    const {kind,text}=found.find(r=>r.slug==='exact').exploreMetric
    const expected={rating:['rating','8,00'],brief:['minutes','24 min'],short:['episodes','12 ep.'],
      long:['episodes','12 ep.'],yearAsc:['year','2020'],yearDesc:['year','2020']}
    assert.deepEqual([kind,text],expected[sort])
  }
  for(const query of [{from:2021,to:2020},{minEpisodes:13,maxEpisodes:12},{format:'movie',maxEpisodes:1},
    {format:'movie',sort:'long'}]){
    assert.ok(E.invalid(query))
    assert.deepEqual(index.query(query),[])
  }
})

test('El plan conserva rangos, negaciones y filtros explícitos aunque la propuesta se contradiga',()=>{
  const prompt='Series de acción y fantasía sin romance de 2017 a 2023 con máximo 12 episodios'
  const expected={format:'series',include:['Acción','Fantasía'],exclude:['Romance'],from:2017,to:2023,maxEpisodes:12}
  assert.deepEqual(E.interpret(prompt),expected)
  assert.deepEqual(E.interpret(prompt,{format:'movie',include:['Romance'],exclude:['Acción'],maxEpisodes:54,
    from:2001,to:2002,studio:'Sin evidencia',title:'Sin evidencia'}),expected)
  assert.deepEqual(E.interpret('Películas de acción o comedia no vistas'),
    {format:'movie',include:['Acción','Comedia'],match:'any',unseen:true})
  assert.deepEqual(E.interpret('Antes de 2014, sin terror ni comedia'),{exclude:['Comedia','Terror'],to:2013})
  assert.deepEqual(E.interpret('Series de ciencia ficción finalizadas sin romance'),
    {format:'series',air:'finished',include:['Ciencia ficción'],exclude:['Romance']})
  assert.deepEqual(E.interpret('Series de 2018 con nota mínima de 7,5'),{format:'series',from:2018,to:2018,score:7.5})
  assert.deepEqual(E.interpret('Películas de 90 minutos'),{format:'movie',maxMinutes:90})
  assert.deepEqual(E.interpret('Series entre 2008 y 2018 de 10 a 24 capítulos'),
    {format:'series',from:2008,to:2018,minEpisodes:10,maxEpisodes:24})
})

for(const [text,expected] of [
  ['Acción y fantasía con 12 capítulos o menos',{include:['Acción','Fantasía'],maxEpisodes:12}],
  ['Series 12 capítulos o más',{format:'series',minEpisodes:12}],
  ['Animes posteriores a 2016',{from:2017}],
  ['Series desde 2018 y hasta 12 capítulos',{format:'series',from:2018,maxEpisodes:12}],
  ['Series de más de 12 episodios',{format:'series',minEpisodes:13}],
  ['Series de menos de 12 episodios',{format:'series',maxEpisodes:11}],
  ['Series de 12 episodios',{format:'series',minEpisodes:12,maxEpisodes:12}]
])test('Interpreta '+text,()=>assert.deepEqual(E.interpret(text),expected))

test('Al combinar y quitar etiquetas se conservan las condiciones no relacionadas',()=>{
  const existing={from:2010,to:2025,include:['Romance'],exclude:['Fantasía'],themes:['Magia']}
  const merged=E.combine(existing,E.interpret('Series de fantasía sin romance'))
  assert.deepEqual(merged,{format:'series',from:2010,to:2025,include:['Fantasía'],exclude:['Romance'],themes:['Magia']})
  const full=E.clean({...merged,include:['Acción','Fantasía'],match:'any',minEpisodes:12,maxEpisodes:24})
  const labels=E.labels(full)
  assert.ok(labels.every(l=>l.text))
  const remove=field=>E.remove(full,labels.find(l=>l.field===field))
  assert.deepEqual(remove('include'),{...merged,minEpisodes:12,maxEpisodes:24})
  assert.deepEqual(remove('years'),E.clean({...full,from:0,to:0}))
  assert.deepEqual(remove('episodes'),E.clean({...full,minEpisodes:0,maxEpisodes:0}))
  assert.equal(full.include.length,2)
})

test('Al restaurar se eliminan duplicados, parámetros inválidos y campos ajenos',()=>{
  assert.deepEqual(E.clean({include:['Romance','Inexistente'],exclude:['Romance'],sort:'__proto__',notAFilter:'x',
    from:1899,to:2100,minEpisodes:-4,maxMinutes:999,score:11,letter:'abc'}),{exclude:['Romance']})
  assert.deepEqual(E.restore([null,{},false,{to:2020},{to:2020,unknown:true},{from:2020,to:2019}]),[{to:2020}])
  assert.equal(E.restore(Array.from({length:25},(_,i)=>({from:1980+i}))).length,8)
})

test('Las fichas en vivo conservan portada, título, edición y metadatos del índice sin duplicarse',()=>{
  const slug='sousou-no-frieren'
  const live={slug,source:'jk',title:'Frieren',poster:'https://example.invalid/cover.jpg'}
  const index=E.collect([live,live],{})
  const result=index.query({title:'Frieren',from:2023,to:2023})
  assert.equal(result.filter(x=>x.slug===slug).length,1)
  const selected=result.find(x=>x.slug===slug)
  assert.equal(selected.poster,live.poster)
  assert.equal(selected.title,live.title)
  assert.ok(selected.genres.includes('Fantasía'))
  assert.ok(index.query({title:'Frieren'}).some(r=>r.slug===slug+'-2nd-season'))
  assert.ok(index.query({title:'ブラッククローバー'}).some(r=>r.slug==='black-clover-tv'))
  assert.deepEqual(index.query({title:'zzqwerty9876xyz'}),[])
  assert.equal(E.collect([live],{},x=>x,true).query({}).length,1)
})

test('Se aíslan progreso, lista y rechazos en cada perfil',()=>{
  const naruto=bySlug.get('naruto'),black=bySlug.get('black-clover-tv'),frieren=bySlug.get('sousou-no-frieren')
  const first=E.collect([],{genres:['Fantasía'],likes:[frieren],saved:[black],dislikes:[naruto],
    history:[{...frieren,seconds:540,duration:1400}]})
  const second=E.collect([],{saved:[naruto]})
  assert.deepEqual(first.query({saved:true}).map(r=>r.slug),[black.slug])
  assert.deepEqual(second.query({saved:true}).map(r=>r.slug),[naruto.slug])
  assert.ok(!first.query({unseen:true}).some(r=>r.slug===frieren.slug))
  assert.ok(second.query({unseen:true}).some(r=>r.slug===frieren.slug))
  const personal=first.query({sort:'personal'})
  assert.ok(personal[0].recommendationReason)
  assert.ok(!personal.some(r=>r.slug===naruto.slug))
})

test('Nunca sustituye silenciosamente el título ni relaja las exclusiones',()=>{
  const index=E.collect([],{})
  const typo={title:'Freiren',format:'series',exclude:['Romance']}
  assert.deepEqual(index.query(typo),[])
  const guess=index.suggestions(typo)
  assert.ok(guess.length>0)
  assert.equal(guess[0].next.title,'Sousou no Frieren')
  assert.deepEqual(guess[0].next.exclude,typo.exclude)
  assert.equal(index.suggestions({...typo,format:'movie'}).length,0)
  const strict={format:'series',include:['Acción','Música'],exclude:['Romance'],minEpisodes:587,from:2022}
  assert.equal(index.query(strict).length,0)
  const choices=index.suggestions(strict)
  assert.ok(choices.length)
  for(const {next,count} of choices){
    assert.deepEqual(next.exclude,strict.exclude)
    assert.equal(index.query(next).length,count)
    assert.ok(count)
  }
})
test('Las búsquedas por décadas y las cotas de minutos tienen límites exactos',()=>{
  assert.deepEqual(E.interpret('Series de los años 90'),{format:'series',from:1990,to:1999})
  assert.deepEqual(E.interpret('Películas de la década de 2000'),{format:'movie',from:2000,to:2009})
  assert.deepEqual(E.interpret('Películas de menos de 100 minutos'),{format:'movie',maxMinutes:99})
})
test('La métrica de la tarjeta corresponde al criterio de ordenación',()=>{
  const index=E.collect([],{})
  for(const [sort,kind] of Object.entries({rating:'rating',long:'episodes',short:'episodes',brief:'minutes',yearAsc:'year',yearDesc:'year'})){
    const found=index.query({sort})
    assert.ok(found.length&&found.every(item=>item.exploreMetric.kind===kind))
    if(sort==='rating')assert.ok(found.every(item=>item.exploreMetric.text===item.reception.score.toFixed(2).replace('.',',')))
  }
})
test('La misma ruta con otro año o formato no hereda datos de una edición distinta',()=>{
  const archived=bySlug.get('sousou-no-frieren')
  for(const change of [{year:'2006'},{type:'Película'}]){
    const live={source:'jk',slug:archived.slug,title:'Otra edición',...change}
    const result=E.collect([live],{},x=>x,true).query({})
    assert.deepEqual(result,[live])
  }
  assert.deepEqual(E.collect([{slug:'vacia',title:'!!!'}],{},x=>x,true).query({title:'luna'}),[])
})
