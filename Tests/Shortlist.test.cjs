const test=require('node:test')
const assert=require('node:assert/strict')
for(const module of ['taste','platforms','starters','shortlist','welcome'])require('../Resources/'+module+'.js')
const S=NekoShortlist
const api=(state={},data={},radar)=>({state,data:()=>data,radar})
const draft=(genres=[],props={})=>({genres,avoid:[],likes:[],format:'any',...props})
const options=(items,d,state={},mode)=>S.choose(S.rank(items,d,state,mode))
const card=(title,g,extra={})=>({source:'jk',slug:title,title,genres:g,type:'Serie',...extra})
const names=page=>page.map(r=>r.item.slug)
const all=S.collect(api())
test('La selección de partida cubre los 14 géneros sin direcciones de reproducción ni fichas futuras',()=>{
  assert.ok(all.length>=120)
  assert.equal(new Set(all.map(x=>x.slug)).size,all.length)
  for(const x of all)assert.ok(S.safe(x)&&!x.videoURL&&!x.number&&x.year&&x.genres.length&&NekoTaste.format(x))
  for(const g of NekoTaste.genres){
    const page=options(all,draft([g]))
    assert.equal(page.length,5,g)
    assert.ok(page.slice(0,3).every(r=>r.hits.includes(g)),g)
  }
})
test('Una elección concreta desplaza las cinco primeras entradas populares y mantiene la variedad entre géneros',()=>{
  const sports=options(all,draft(['Deportes']))
  assert.ok(names(sports).includes('blue-lock')&&names(sports).includes('haikyuu'))
  const pair=options(all,draft(['Deportes','Romance']))
  const labels=pair.map(r=>r.subtitle)
  for(const g of ['Deportes','Romance'])assert.ok(labels.filter(x=>x===g).length>=2,labels)
  const music=options(all,draft(['Música']))
  assert.ok(names(music).includes('shigatsu-wa-kimi-no-uso'))
  assert.equal(new Set(sports.map(r=>r.family)).size,sports.length)
})
test('Ver otros no repite obra o secuela y un favorito no se sugiere otra vez',()=>{
  const first=options(all,draft(['Fantasía']))
  const seen=new Set(first.map(r=>r.family))
  const more=S.choose(S.rank(all,draft(['Fantasía']),{}),seen)
  assert.ok(more.every(r=>!seen.has(r.family)))
  const next=S.rank(all,draft([],{likes:[first[0].item]}),{})
  assert.ok(next.length&&!names(next).includes(first[0].item.slug))
})
test('Afines da prioridad a temas y estudios afines con independencia del puesto en portada',()=>{
  const like=card('Interés',['Comedia'],{themes:['Magia'],studio:'A'})
  const rows=[card('Sin relación',['Drama'],{homeRank:1}),card('Afinidad',['Comedia'],{themes:['Magia'],studio:'A'}),like]
  assert.deepEqual(names(options(rows,draft([],{likes:[like]}),{},'related')),['Afinidad'])
})
test('La popularidad de directorio no se confunde con una tendencia. La preferencia en línea tiene prioridad',()=>{
  const known=all[1]
  const radar={trends:()=>[{...known,trendRank:3}],decorate:r=>r}
  const feed=S.collect(api({}, {},radar))
  assert.deepEqual(names(options(feed,draft(),{},'trends')),[known.slug])
  assert.equal(options(feed,draft(),{ratingsOnline:false},'trends').length,0)
  assert.ok(options(feed,draft(),{},'popular').every(r=>r.item.directoryRank))
})
test('Con aprendizaje y progreso, una obra acabada gana prioridad sin mezclar títulos descartados, privados o de otro formato',()=>{
  const row=card('Visto',['Música'],{completed:true})
  const valid=card('Cartelera',['Música'],{directoryRank:1})
  const rows=[row,valid,card('Terror',['Música','Terror']),card('Sin datos',[]),card('Película',['Música'],{type:'Película'}),
    card('Privada',['Música'],{source:'ht'}),card('Externa',['Música'],{source:'official'}),card('Oculta',['Música'],{hidden:true}),card('Otro',['Música'],{isAdult:true})]
  const user=draft(['Música'],{avoid:['Terror'],format:'series'})
  assert.deepEqual(names(options(rows,user,{history:[row]})),['Visto','Cartelera'])
  for(const control of [{learning:false},{remember:false}]){
    const r=options(rows,user,{history:[row],...control})
    assert.deepEqual(names(r),['Cartelera','Visto'])
    assert.ok(!r.some(x=>x.watched))
  }
  assert.deepEqual(names(options(rows,user,{dislikes:[row]})),['Cartelera'])
  assert.ok(!S.collect(api({learning:false,history:[row],saved:[valid]})).some(r=>['Visto','Cartelera'].includes(r.slug)))
})
test('Sorpresa respeta las exclusiones y el formato al cambiar la tirada',()=>{
  const pick=card('Uno',['Misterio'])
  const hidden=card('Oculto',['Misterio'])
  const rows=[pick,hidden,card('Uno: temporada 2',['Misterio']),card('No',['Misterio','Terror']),card('Película',['Misterio'],{type:'Película'}),card('Dos',['Misterio']),card('Tres',['Misterio'])]
  assert.deepEqual(S.surprise(rows,pick,{preferredFormat:'series',avoidGenres:['Terror'],genres:['Misterio'],dislikes:[hidden]}).map(r=>r.slug),['Dos','Tres'])
})
test('Sin sesgo por ruta o servidor a igual evidencia',()=>{
  const a=card('Original',['Acción'],{slug:'kimetsu-no-yaiba'})
  const b=card('Variante',['Acción'],{slug:'otro',source:'av'})
  const ranked=S.rank([a,b],draft(['Acción']),{})
  assert.equal(ranked.length,2)
  assert.equal(ranked[0].score,ranked[1].score)
})
test('La primera serie da entrada a la saga salvo que se pidan películas o se prefiera repetir',()=>{
  const a=card('Mar del Sur',['Deportes'],{year:'2018',directoryRank:180})
  const b=card('Mar del Sur Movie',['Deportes'],{year:'2024',directoryRank:1,type:'Película'})
  assert.deepEqual(names(options([b,a],draft(['Deportes']))),[a.slug])
  assert.deepEqual(names(options([b,a],draft(['Deportes'],{format:'movie'}))),[b.slug])
  assert.deepEqual(names(options([b,a],draft(['Deportes']),{history:[{...b,completed:true}]})),[b.slug])
})
test('Sorpresa respeta las exclusiones aun con fichas incompletas',()=>{
  const valid=card('Sol',['Aventura'])
  const pool=[valid,card('Niebla',[]),card('Noche',['Terror'])]
  assert.deepEqual(S.surprise(pool,null,{avoidGenres:['Terror'],genres:[]}),[valid])
})
