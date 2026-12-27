const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['platforms','taste','scoreboard','facts','curator'])require('../Resources/'+name+'.js')
const F=NekoFacts
const original='cual es la serie que mas capitulos tiene?'
const base=F.parse(original)
const fields=(message,expected,prior)=>{
  const result=F.parse(message,prior)
  assert.ok(result,message)
  for(const [key,value] of Object.entries(expected))assert.deepEqual(result[key],value,message+' / '+key)
}
const tests=[
  [original,{mode:'rank',metric:'episodes',direction:'desc',format:'series',origin:'jp',semantic:false}],
  ['Mika, ¿cuál es el anime con más episodios?',{mode:'rank',metric:'episodes'}],
  ['¿Qué serie de fantasía tiene más capítulos?',{mode:'rank',metric:'episodes',genres:['Fantasía']}],
  ['Top 3 de series con más episodios',{mode:'rank',metric:'episodes'}],
  ['¿Qué serie tiene menos capítulos?',{mode:'rank',direction:'asc',status:'finished'}],
  ['¿Qué serie en emisión tiene menos episodios?',{mode:'rank',direction:'asc',status:'ongoing'}],
  ['¿Cuál es el anime más largo de cualquier país?',{mode:'rank',origin:'all'}],
  ['¿Qué donghua tiene más capítulos?',{mode:'rank',origin:'cn'}],
  ['¿Cuál es la película que más dura?',{mode:'rank',format:'movie',metric:'minutes'}],
  ['¿Cuál fue la primera serie?',{mode:'rank',metric:'year',direction:'asc'}],
  ['¿Qué serie de 2014 tuvo más capítulos?',{mode:'rank',metric:'episodes',year:2014}],
  ['¿Hay series de acción con menos de 20 episodios?',{mode:'rank',max:19,genres:['Acción']}],
  ['¿Hay alguna serie de exactamente 12 capítulos?',{mode:'rank',min:12,max:12}],
  ['¿Hay series con más de 1000 episodios?',{mode:'rank',min:1001}],
  ['¿Qué serie de mi lista tiene más capítulos?',{mode:'compare',saved:true}],
  ['¿Qué serie tiene más capítulos en Neko?',{mode:'rank',inCatalog:true,origin:'all'}],
  ['¿Es verdad que Naruto tiene 220 episodios?',{mode:'lookup',claim:220,names:['naruto'],max:undefined}],
  ['¿Es cierto que Naruto tiene 28 capítulos?',{mode:'lookup',claim:28,names:['naruto']}],
  ['¿Cuántos episodios tiene One Piece?',{mode:'lookup',names:['one piece']}],
  ['¿Cuánto dura cada episodio de Frieren?',{mode:'lookup',metric:'minutes',names:['frieren']}],
  ['¿Cuántas horas tomaría ver Naruto?',{mode:'lookup',metric:'totalMinutes',names:['naruto']}],
  ['¿Cuándo se estrenó Naruto?',{mode:'lookup',metric:'year',names:['naruto']}],
  ['¿Qué estudio animó Frieren?',{mode:'lookup',attribute:'studio',names:['frieren']}],
  ['¿One Piece sigue en emisión?',{mode:'lookup',attribute:'status',names:['one piece']}],
  ['¿De qué género es Frieren?',{mode:'lookup',attribute:'genres',names:['frieren']}],
  ['¿Cuál tiene más capítulos, Naruto o Frieren?',{mode:'compare',names:['naruto','frieren']}],
  ['¿Qué tiene más capítulos: Naruto o Frieren?',{mode:'compare',names:['naruto','frieren']}],
  ['Compara los episodios de Naruto y Frieren',{mode:'compare',names:['naruto','frieren']}],
  ['¿Qué anime me tendría ocupado más horas si lo viera de principio a fin?',{mode:'rank',metric:'totalMinutes',semantic:true}],
  ['¿Cuál tiene más temporadas?',{mode:'unsupported'}],
  ['¿Cuánto costó cada episodio?',{mode:'unsupported',budget:true}],
  ['¿Qué episodio tiene más premios?',{mode:'unsupported'}],
  ['¿Qué episodios son de relleno?',{mode:'unsupported'}],
  ['¿Cuándo sale el próximo episodio?',{mode:'unsupported'}],
  ['¿Y la segunda?',{mode:'lookup',metric:'episodes',order:[1]},base],
  ['¿Y el que tiene menos?',{mode:'rank',direction:'asc',metric:'episodes'},base],
  ['¿Y las que han terminado?',{mode:'rank',status:'finished'},base],
  ['¿Y de comedia?',{mode:'rank',genres:['Comedia']},base],
  ['¿Y contando todos los orígenes?',{mode:'rank',origin:'all',metric:'episodes'},base],
  ['¿Cuánto tardaría en ver la primera completa?',{mode:'lookup',order:[0],metric:'totalMinutes',semantic:false},base],
  ['¿Y si veo 2 episodios al día?',{mode:'lookup',metric:'episodes',byDay:2},base],
  ['¿Y cuáles tienen menos episodios?',{mode:'rank',metric:'episodes',direction:'asc'},base]
]
for(const [q,e,f] of tests)test(q,()=>fields(q,e,f?{facts:f}:undefined))
test('Una modificación del origen conserva el año, los filtros y la medida',()=>{
  const prior=F.parse('¿Qué serie de fantasía de 2020 tiene más episodios?')
  fields('¿Y ahora de cualquier país?',{genres:['Fantasía'],year:2020,metric:'episodes',origin:'all'},{facts:prior})
})
test('Una posición de la clasificación no puede guardarse como URL de catálogo',()=>{
  const item={source:'index',title:'One Piece',slug:'ref-120',image:'https://cdn.myanimelist.net/images/anime/6/73245.jpg'}
  assert.ok(F.validIndex(item))
  for(const x of [{source:'jk'},{slug:'naruto'},{adult:true},{image:'https://example.com/imagen.jpg'},{image:'javascript:void(0)'}])
    assert.equal(!!F.validIndex({...item,...x}),false)
})
test('El dato guardado debe conservar medida, dirección y procedencia válidas',()=>{
  const facts={...base,date:'2026-07-04',checked:4944,source:'Índice Neko'}
  assert.deepEqual(F.restore(facts),facts)
  for(const override of [{source:'Otro'},{metric:'peso'},{direction:'max'},{mode:'save'}])
    assert.equal(F.restore({...facts,...override}),undefined)
})
test('El ranking de episodios no se confunde con el de notas',()=>{
  assert.equal(NekoScoreboard.parse('Top 3 de series con más capítulos'),undefined)
  assert.equal(NekoScoreboard.parse('¿Qué series hay mejor calificadas que esa?').mode,'higher')
  assert.ok(NekoScoreboard.parse('¿Qué nota tiene la segunda?'))
})
test('Las preguntas habituales conservan sus propias herramientas',()=>{
  for(const q of ['Hola Mika','¿Qué me recomiendas?','¿Qué puedo seguir viendo?','¿Qué está en tendencia?',
    'Guarda la primera en mi lista','Busca «Sazae-san»','¿Qué tengo en mi lista?','Recomiéndame una serie de acción'])
    assert.equal(F.parse(q),undefined,q)
})
test('Una operación no cubierta o sin referencia pide información sin inventar fichas',async()=>{
  for(const q of ['¿Cuánto costó cada episodio?','¿Cuánto dura esa serie?']){
    const result=await F.resolve({request:F.parse(q),history:[],state:{}})
    assert.equal(result.items.length,0)
    assert.equal(result.facts,undefined)
    assert.doesNotMatch(result.answer,/perfil|recomiend|gustos/)
  }
})
test('Referencias relativas frente a dos nombres explícitos',()=>{
  fields('¿Qué series tienen más episodios que esa?',{mode:'rank',relative:{name:'',order:[]},names:[]})
  fields('¿Qué series tienen menos capítulos que la segunda?',{mode:'rank',relative:{name:'',order:[1]},direction:'asc'})
  fields('¿Qué anime tiene más capítulos que Naruto?',{mode:'rank',relative:{name:'naruto',order:[]}})
  fields('¿Naruto tiene más episodios que Frieren?',{mode:'compare',names:['naruto','frieren']})
})
test('Cambiar el título conserva la medida de la pregunta anterior',()=>{
  fields('¿Y Frieren?',{mode:'lookup',metric:'episodes',names:['frieren']},{facts:base})
  fields('¿Y para Naruto?',{mode:'lookup',metric:'minutes',names:['naruto']},{facts:{...base,metric:'minutes'}})
})
test('Explicar una cifra queda vinculado a la selección existente',()=>{
  fields('¿De dónde sale esa cifra?',{mode:'lookup',metric:'episodes',explain:true},{facts:base})
  fields('¿Qué fuentes usaste para la segunda?',{explain:true,order:[1]},{facts:base})
})
test('Entiende un ritmo escrito con palabras o en cifras y conserva el contexto',()=>{
  for(const word of ['dos','2'])fields('¿Y si veo '+word+' capítulos al día?',{mode:'lookup',byDay:2,metric:'episodes'},{facts:base})
})

test('Separa un ritmo diario del título aunque el orden sea inverso',()=>{
  for(const q of [
    'Si miro cuatro capítulos diarios, ¿en cuántos días termino Death Note?',
    '¿Cuántos días me tomaría ver Death Note a 4 episodios por día?',
    '¿Cuánto tardaría en ver Death Note si veo cuatro capítulos al día?',
    '¿En cuántos días termino Death Note viendo 4 episodios cada día?'
  ])fields(q,{mode:'lookup',metric:'episodes',byDay:4,names:['death note'],min:undefined,max:undefined})
})
test('Una frecuencia imposible y un intervalo invertido se explican sin consultar el índice',async()=>{
  for(const [q,why] of [['¿Y si veo 0 episodios al día?',/ritmo/],['¿Hay series de entre 30 y 12 capítulos?',/intervalo/]]){
    const result=await F.resolve({request:F.parse(q),history:[],state:{}})
    assert.deepEqual(result.items,[])
    assert.match(result.answer,why)
  }
})
test('Separa títulos de los intervalos inclusivos y conserva la dirección del ranking',()=>{
  fields('¿Hay series con entre 17 y 23 episodios?',{mode:'rank',names:[],min:17,max:23})
  fields('Series de 18 a 21 capítulos',{mode:'rank',names:[],min:18,max:21})
  fields('¿Hay series con al menos 26 capítulos?',{direction:'desc',min:26,max:undefined})
  fields('¿Qué series tienen más de 99 episodios?',{min:100})
  fields('¿Hay series con menos de 8 capítulos?',{max:7})
})
test('Mantiene la temporada, el género y el año al cambiar de país',()=>{
  const prior=F.parse('¿Qué serie de deportes de invierno de 2020 tiene más episodios?')
  fields('¿Y de cualquier país?',{season:'winter',year:2020,genres:['Deportes'],origin:'all'},{facts:prior})
  fields('¿Y en verano de 2021?',{season:'summer',year:2021,genres:['Deportes'],origin:'jp'},{facts:prior})
})
test('Distingue la primera tarjeta de una primicia histórica',()=>{
  const previous={items:[{item:{title:'Naruto'}}]}
  fields('¿Qué estudio produjo la primera serie?',{attribute:'studio',mode:'lookup',names:[],order:[0]},previous)
  fields('¿Cuántos capítulos tiene el primer anime?',{metric:'episodes',order:[0]},previous)
  fields('¿Cuál fue la primera serie?',{metric:'year',mode:'rank',order:[]},previous)
  fields('¿Cuál se estrenó primero, Trigun o Bleach?',{metric:'year',mode:'compare',order:[],names:['trigun','bleach']},previous)
})
test('Conserva el artículo en inglés y distingue películas al comparar duración',()=>{
  fields('¿Cuál dura más, Akira o A Silent Voice?',{metric:'minutes',format:'any',names:['akira','a silent voice']})
  fields('Fecha de estreno de A Silent Voice',{metric:'year',names:['a silent voice']})
  fields('¿Qué estudio de animación hizo A Silent Voice?',{attribute:'studio',names:['a silent voice']})
  fields('¿Cuál es la duración total de Hellsing?',{metric:'totalMinutes',names:['hellsing']})
})
test('Las restricciones de tiempo para recomendar no se convierten en fichas sin título',()=>{
  for(const q of ['¿Qué tal una serie de acción?', 'Solo tengo media hora para un capítulo',
    'Una serie de más de 20 minutos por episodio','¿Qué anime está en auge?',
    'Sugiere una serie con episodios de 20 minutos o menos'])assert.equal(F.parse(q),undefined,q)
})
test('Una confirmación al final conserva el recuento propuesto y el título',()=>{
  fields('Death Note tiene 38 episodios, ¿verdad?',{mode:'lookup',claim:38,names:['death note'],min:undefined,max:undefined})
})
