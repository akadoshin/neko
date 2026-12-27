const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const script of ['taste','platforms','facts','mika','clues-data','clues','plot-words','identify'])require('../Resources/'+script+'.js')
const I=NekoIdentify,T=NekoTaste
for(const phrase of [
  'hay una serie de dos hermanos que son alquimistas, como se llama?',
  '¿Cómo se llama el anime de un detective que vuelve a ser niño?',
  'como se yama la peli donde dos niños intercambian cuerpos',
  'No me acuerdo del nombre de una peli donde viajan en el tiempo',
  'Busco el anime de unos hermanos alquimistas',
  'Anime donde los hermanos pierden partes de su cuerpo',
  'Era una serie sobre hermanos que hacían alquimia',
  '¿En qué anime un chico encuentra un cuaderno para matar?',
  'Trato de recordar el nombre de una película de un castillo andante',
  'Una estudiante que viaja en el tiempo, ¿sabes cómo se llamaba?',
  'What is the anime where a man beats his enemies with just one punch?',
  'what’s the movie where they switch bodies?',
  '¿En qué serie sale Edward Elric? No me acuerdo del nombre',
  'La vi hace años, un muchacho con sombrero de paja que se estira',
  '¿Qué serie era esa de los humanos encerrados tras murallas?',
  '¿Te suena el de un detective que regresa a la infancia?'
]){
  test('Clues · '+phrase,()=>{
    const plan=T.plan(phrase,{intent:'similar',query:'Frieren'})
    assert.equal(plan.intent,'identify')
    assert.equal(plan.query,'')
  })
}
for(const phrase of [
  '¿Qué anime es parecido a Naruto?', '¿Qué película es buena para ver en pareja?',
  '¿Qué anime es más largo, Naruto o Bleach?', '¿Qué película es de romance?',
  '¿Qué película es del año 2018?', '¿Cómo se llama el anime que más capítulos tiene?',
  '¿Cómo se llama el protagonista de Naruto?', '¿Cómo se llama la mascota de Naruto?',
  'Quiero algo como One Piece', 'Busca «Cómo se llama»', 'Busca «Your Name»',
  '¿Cómo se llama la serie mejor calificada de mis géneros?', '¿Qué series hay mejor calificadas que esa?',
  'Recomiéndame una serie de viajes en el tiempo','Un anime como máximo de 20 minutos',
  'cómo se llama la serie del chico, mi correo es prueba@example.org'
]){
  test('Other questions · '+phrase,()=>assert.equal(T.identify(phrase),false))
}
test('“Como se” does not request similar titles',()=>{
  assert.equal(T.plan('como se llama el perro de FMA?').query,'')
  assert.equal(T.plan('Algo como «Haikyuu!!»').query,'Haikyuu!!')
  assert.equal(T.plan('Busca «Your Name»').intent,'search')
})
test('Profile and character questions use separate tools',()=>{
  for(const message of ['¿Cómo se llama el protagonista de Naruto?','¿Cuál es el nombre del protagonista de Dragon Ball?','¿Cuál era el nombre de la protagonista de Sailor Moon?']){
    assert.equal(T.identify(message),false)
    assert.equal(NekoMika.clues(message,T.plan(message),[]).explain,true)
  }
  assert.equal(NekoFacts.parse('¿Cómo se llama el anime que más capítulos tiene?').mode,'rank')
})
test('Clarification relies on the immediately preceding turn',()=>{
  const previous={route:'identify',items:[],plan:{clues:'Hay un anime sobre hermanos'}}
  assert.match(I.description('uno era una armadura',previous),/hermanos/)
  for(const p of ['Busca «Monster»','¿Cuántos episodios tiene?','Analiza mis gustos','Muéstrame mi lista','Gracias'])assert.equal(I.description(p,previous),p)
  assert.equal(I.description('Otra pista: el chico viajaba al pasado',{...previous,route:'facts'}),'Otra pista: el chico viajaba al pasado')
  assert.equal(I.follow('Mi correo es prueba@example.org',previous),'')
  const answered={...previous,items:[{}]}
  assert.equal(I.yearOf(I.description('¿Y la de 2009?',answered)),2009)
  assert.equal(I.yearOf('la vi en 2018'),0)
})
test('Synopsis vocabulary imports without duplicate titles',()=>{
  const rows=NekoPlotWords()
  assert.ok(rows.length>2000)
  assert.equal(new Set(rows.map(x=>x[0])).size,rows.length)
  for(const [id,title,year,type,slug,terms] of rows){
    assert.ok(Number.isInteger(id)&&year>1900&&title)
    assert.match(type,/^(series|movie)$/)
    assert.match(slug,/^[a-z0-9][a-z0-9._-]{0,155}$/)
    assert.equal(terms,terms.split(' ').sort().join(' '))
  }
})
test('Two adaptations survive filtering and can be distinguished by year',()=>{
  const q='Dos hermanos alquimistas'
  const both=I.candidates(q,'series',0).slice(0,2)
  assert.deepEqual(both.map(r=>r.year).sort(),[2003,2009])
  assert.ok(both.every(r=>r.strong&&r.title.startsWith('Fullmetal Alchemist')))
  assert.equal(I.candidates(q,'series',2003)[0].title,'Fullmetal Alchemist')
  assert.equal(I.candidates(q,'series',2009)[0].title,'Fullmetal Alchemist: Brotherhood')
})
test('Vague descriptions prompt clarification without claiming a match',async()=>{
  let calls=0
  for(const text of ['hay uno de unos chicos, cómo se llama?','¿cómo se llama la serie del chico de pelo verde?','un anime de dos hermanos']){
    const result=await I.resolve({text,format:'any',guesses:['Naruto'],call:()=>{calls++},known:[],live:()=>true,status:()=>{}})
    assert.equal(result.items.length,0)
    assert.ok(!result.answer.includes('Naruto')&&result.answer.includes('?'))
  }
  assert.equal(calls,0)
})
test('Inactive sessions return no results and cannot access the index',async()=>{
  assert.equal(await I.resolve({text:'dos hermanos alquimistas',live:()=>false}),undefined)
  assert.equal(await I.resolve({text:'Mi correo es prueba@example.org',live:()=>true}),undefined)
})
test('Negated terms cannot boost a title',()=>{
  const baseline=I.candidates('dos hermanos')
  for(const q of ['dos hermanos sin alquimia','dos hermanos que no eran alquimistas','not alchemists, just brothers','no eran alqimistas, eran hermanos']){
    assert.deepEqual(I.candidates(q),baseline,q)
  }
})
test('Visual clues, format and year guide clarification',async()=>{
  const ask=(text,format)=>I.resolve({text,format,call:()=>assert.fail('Unnecessary query'),live:()=>true,status:()=>{}})
  assert.match((await ask('¿Te suena el anime del chico con pelo azul?')).answer,/aspecto/)
  assert.match((await ask('What was the show about a boy with blue hair?')).answer,/aspecto/)
  assert.match((await ask('Una película de un chico','movie')).answer,/película/)
  assert.match((await ask('Una serie de 1985','series')).answer,/1985/)
})
test('The lexical layer rejects private and oversized queries',()=>{
  for(const value of [null,42,'hermanos alquimistas, mi correo es a@example.invalid','hermanos alquimistas'.repeat(100)]){
    assert.deepEqual(I.candidates(value),[])
  }
})
for(const [q,title] of [
  ['Me acuerdo de Futaba Yoshioka y un tal Tanaka que vuelve como Mabuchi','Ao Haru Ride'],
  ['Una deidad permite a una tímida Fushimi cambiar de forma tras salvar a un zorro','Inari, Konkon, Koi Iroha.'],
  ['Un chico llamado Hyakuya, un virus que asola a la humanidad y vampiros','Owari no Seraph'],
  ['Compositores como Bach, Mozart, Beethoven y Chopin que se llaman ClassicaLoids','ClassicaLoid']
])test('Synopsis and distinctive detail matching · '+title,()=>{
  const [found]=I.candidates(q,'series')
  assert.equal(found.title,title)
  assert.ok(found.hits>=3)
})
