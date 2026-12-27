const test=require('node:test')
const assert=require('node:assert/strict')
for(const moduleName of ['platforms','taste','scoreboard'])require('../Resources/'+moduleName+'.js')
const {parse}=NekoScoreboard

// Una pregunta completa puede iniciar otro ranking aunque queden fichas visibles.
const previous={
  plan:{intent:'ratings',format:'series'},
  ratings:{mode:'compare',source:'Nota Neko',scale:10},
  items:['Frieren','Naruto'].map(title=>({item:{title}}))
}
const literal='cual es la serie mejor calificada de los generos que me gusta?'
const profileCases=[
  [literal,'series'],
  ['¿Cuál es la serie mejor calificada de los géneros que me gustan?','series'],
  ['¿Cuál es la serie mejor calificada de los géneros que a mí me gustan?','series'],
  ['¿Cuál es la serie más calificada de mis géneros favoritos?','series'],
  ['Mejor serie de mis géneros según IMDb','series','imdb'],
  ['¿Qué serie tiene la mejor nota de los géneros que más me gustan?','series'],
  ['¿Cuál es la serie con la nota más alta de mis géneros favoritos?','series'],
  ['Entre mis géneros favoritos, ¿cuál es la serie con mayor puntaje?','series'],
  ['¿Cuál es la serie mejor valorada de mi género favorito?','series'],
  ['Las series mejor puntuadas de mis géneros preferidos','series'],
  ['¿Qué series de los géneros que me gustan tienen la puntuación más alta?','series'],
  ['  ¿CUÁL   ES LA SERIE MEJOR CALIFICADA DE LOS GÉNEROS QUE ME GUSTA?  ','series'],
  ['¿Cuál es la serie con la calificación más alta para mí?','series'],
  ['¿Qué serie tiene la nota más alta según mis gustos?','series'],
  ['Según mi perfil, ¿qué series tienen las mejores notas?','series'],
  ['¿Cuál es la serie mejor valorada de mis géneros en IMDb?','series','imdb'],
  ['Las series con mejor puntuación para mí según MyAnimeList','series','mal'],
  ['¿Qué película tiene la mejor puntuación entre los géneros que me gustan?','movie'],
  ['De los géneros que me gustan, ¿cuál es la peli con mejor nota?','movie'],
  ['Las pelis con la calificación más alta de los géneros que prefiero','movie'],
  ['¿Cuáles son las películas mejor calificadas para mí?','movie'],
  ['¿Cuál es la película con la nota más alta según mis gustos?','movie'],
  ['Según mis preferencias, ¿qué películas están mejor puntuadas en AniList?','movie','ani']
]
for(const [query,format,provider=''] of profileCases)test(query,()=>{
  for(const prior of [undefined,previous]){
    const p=parse(query,prior)
    assert.deepEqual({
      mode:p?.mode,personal:p?.personal,byGenre:p?.byGenre,format:p?.format,
      title:p?.title,order:p?.order,provider:p?.provider||''
    },{mode:'top',personal:true,byGenre:true,format,title:'',order:[],provider},
    prior?'Después de comparar dos series':'Al iniciar la conversación')
    assert.equal(p.pair?.length||0,0)
  }
})

for(const [query,format,genres,either=false] of [
  ['¿Cuál es la serie de fantasía mejor calificada para mí?','series',['Fantasía']],
  ['¿Cuál es la película de comedia mejor valorada según mis gustos?','movie',['Comedia']],
  ['¿Qué serie de ciencia ficción tiene la mejor calificación para mí?','series',['Ciencia ficción']],
  ['¿Qué series de acción o aventura están mejor valoradas según mis gustos?','series',['Acción','Aventura'],true]
])test('El género explícito tiene prioridad · '+query,()=>{
  const plan=NekoTaste.plan(query)
  assert.deepEqual(plan.genres,genres)
  assert.equal(!!plan.anyGenre,either)
  for(const prior of [undefined,previous]){
    const p=parse(query,prior)
    assert.deepEqual([p?.mode,p?.format,p?.title,p?.order],['top',format,'',[]])
    assert.notEqual(p.byGenre,true)
  }
})

for(const [query,format] of [
  ['¿Qué serie tiene la puntuación más alta?','series'],
  ['Las series mejor valoradas en AniList','series'],
  ['¿Qué películas tienen las mejores notas?','movie'],
  ['Las películas de aventura mejor puntuadas','movie']
])test('Un ranking general no se limita al perfil · '+query,()=>{
  const p=parse(query)
  assert.deepEqual([p?.mode,p?.format,p?.title],['top',format,''])
  assert.notEqual(p.byGenre,true)
  assert.notEqual(p.personal,true)
})

for(const [query,mode,title='',order=[],pair=[]] of [
  ['¿Qué nota tiene Frieren según mis gustos?','score','frieren'],
  ['¿Qué calificación tiene «Sousou no Frieren»?','score','Sousou no Frieren'],
  ['¿Qué dicen las reseñas de «Frieren»? ¿Es para mí?','reviews','Frieren'],
  ['¿Qué series hay mejor calificadas que esa?','higher'],
  ['¿Qué serie tiene mejor nota que la segunda?','higher','',[1]],
  ['¿Qué serie tiene una nota superior a la de Frieren según mis gustos?','higher','frieren'],
  ['¿Hay series de mis géneros con mejor nota que «Frieren»?','higher','Frieren'],
  ['¿Hay alguna serie para mí mejor puntuada que Naruto?','higher','naruto'],
  ['¿Cuál de las dos series está mejor calificada para mí?','compare'],
  ['¿Cuál de estas películas tiene la nota más alta?','compare'],
  ['¿Cuál tiene una nota más alta, la primera o la segunda?','compare','',[0,1]],
  ['¿Cuál tiene mejor nota entre Naruto y Frieren?','compare','',[],['naruto','frieren']],
  ['Compara las calificaciones de «Naruto» y «Frieren» según mis gustos','compare','',[],['Naruto','Frieren']],
  ['¿Cuál de estas dos me gustaría más según mis gustos?','affinity']
])test('Conserva la referencia o las opciones · '+query,()=>{
  const p=parse(query,previous)
  assert.deepEqual([p?.mode,p?.title,p?.order,p?.pair||[]],[mode,title,order,pair])
})

for(const query of [
  'Toma nota de los géneros que me gustan',
  'Guarda una nota sobre mis gustos',
  '¿Qué se nota en mi perfil?',
  '¿Cuáles son mis géneros favoritos?',
  '¿Qué series de mis géneros me recomienda Mika?',
  'Recomiéndame una película según mis gustos',
  'Busca «Death Note»',
  '¿Cuál es la serie con más capítulos de los géneros que me gustan?',
  '¿Cuál es la película más larga de mis géneros favoritos?',
  '¿Qué temporada de Frieren tiene más episodios?'
])test('Otras intenciones conservan su ruta · '+query,()=>{
  assert.equal(parse(query),undefined)
})

const ranking={
  plan:{intent:'ratings',provider:'imdb',format:'series',basis:['imdb']},
  ratings:{mode:'top',personal:true,byGenre:true,profileGenres:['Fantasía','Aventura'],
    source:'IMDb',basis:['imdb'],scale:10,fetchedAt:1756530000},
  items:previous.items
}
for(const [query,provider] of [
  ['¿Y en AniList?','ani'],['¿Y según MyAnimeList?','mal'],['Ahora solo IMDb','imdb'],['¿Y en Neko?','']
])test('Cambiar de fuente conserva el ranking de géneros del perfil · '+query,()=>{
  const restored=NekoScoreboard.restore(ranking.ratings)
  assert.deepEqual(restored?.profileGenres,ranking.ratings.profileGenres)
  for(const prior of [ranking,{...ranking,ratings:restored}]){
    const p=parse(query,prior)
    assert.deepEqual([p?.mode,p?.switching,p?.format,p?.provider,p?.personal,p?.byGenre],['top',true,'series',provider,true,true])
    assert.equal(p.title,'')
    assert.deepEqual(p.order,[])
  }
})

for(const [query,format,genre] of [
  ['¿Y películas?','movie'],
  ['¿Y solo las pelis?','movie'],
  ['¿Y ahora películas?','movie'],
  ['¿Y en películas de fantasía?','movie','Fantasía'],
  ['¿Y las pelis de ciencia ficción?','movie','Ciencia ficción'],
  ['Ahora en series','series'],
  ['¿Y de fantasía?','series','Fantasía'],
  ['¿Y con ciencia ficción?','series','Ciencia ficción'],
  ['¿Y las de terror?','series','Terror'],
  ['Ahora de terror','series','Terror']
])test('Cambiar un filtro conserva el resto de la consulta · '+query,()=>{
  const p=parse(query,ranking)
  assert.deepEqual([p?.mode,p?.refine,p?.format,p?.provider,p?.personal],['top',true,format,'imdb',true])
  assert.equal(p.byGenre,!genre)
  assert.equal(p.filter||'',genre||'')
  assert.equal(p.title,'')
  assert.deepEqual(p.order,[])
})

test('Una petición pública nueva no hereda la personalización de la clasificación anterior',()=>{
  const p=parse('¿Cuál es la serie con la nota más alta de todo el catálogo?',ranking)
  assert.deepEqual([p?.mode,p?.format,p?.personal,p?.byGenre],['top','series',false,false])
  assert.equal(p.provider,'')
})

test('Las referencias entre comillas no cambian la fuente, el formato ni el perfil',()=>{
  const p=parse('¿Qué puntuación tiene «La primera película de mi perfil» en AniList?',ranking)
  assert.deepEqual([p?.mode,p?.title,p?.provider,p?.order],['score','La primera película de mi perfil','ani',[]])
  assert.equal(p.format,'')
  assert.equal(p.personal,false)
  const pair=parse('¿Qué notas tienen «La primera» y «La segunda»?',ranking)
  assert.deepEqual([pair?.mode,pair?.pair,pair?.order],['compare',['La primera','La segunda'],[]])
})

test('Una referencia ordinal tras un ranking conduce a la ficha elegida',()=>{
  const p=parse('¿Y la segunda?',ranking)
  assert.deepEqual([p?.mode,p?.order,p?.format],['score',[1],'series'])
  assert.notEqual(p.byGenre,true)
  const reviews=parse('¿Qué dicen las reseñas de la primera?',ranking)
  assert.deepEqual([reviews?.mode,reviews?.order],['reviews',[0]])
})

test('Tras un ranking se puede preguntar por los gustos del perfil sin comparar sus tarjetas',()=>{
  assert.equal(parse('¿Cuáles son mis géneros favoritos?',ranking),undefined)
  assert.equal(parse('Analiza mis gustos',ranking),undefined)
  assert.equal(parse('¿Y según mis gustos?',ranking)?.mode,'affinity')
})
test('Solo una petición pendiente admite un género aislado como continuación de la clasificación',()=>{
  const waiting={plan:{intent:'ratings',needsGenres:true,format:'movie',provider:'mal'}}
  for(const q of ['Fantasía','Me gusta la fantasía','Solo de fantasía']){
    const p=parse(q,waiting)
    assert.deepEqual([p.mode,p.format,p.provider,p.filter,p.byGenre],['top','movie','mal','Fantasía',false])
  }
  assert.equal(parse('Fantasía'),undefined)
})

