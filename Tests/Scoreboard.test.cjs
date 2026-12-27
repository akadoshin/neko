const test=require('node:test')
const assert=require('node:assert/strict')
for(const part of ['platforms','taste','ratings','starters','reception','scoreboard','curator'])require('../Resources/'+part+'.js')
const {parse,restore,resolve}=NekoScoreboard

for(const [query,mode,format,title,order] of [
  ['que series hay mejor calificadas que esa?','higher','series','',[]],
  ['¿Qué series hay mejor calificadas que esa?','higher','series','',[]],
  ['¿Qué series tienen mejor puntuación que ella?','higher','series','',[]],
  ['¿Qué series con mejor puntaje que la segunda?','higher','series','',[1]],
  ['¿Qué animes tienen una nota superior a la de Frieren?','higher','','frieren',[]],
  ['¿Hay películas con mejores notas que esa?','higher','movie','',[]],
  ['¿Qué series tienen una nota más alta que Naruto?','higher','series','naruto',[]],
  ['¿Series mejor valoradas q esa?','higher','series','',[]],
  ['Las pelis mejor puntuadas','top','movie','',[]],
  ['¿Qué series tienen las mejores puntuaciones?','top','series','',[]],
  ['¿Cuál tiene mejor nota, la primera o la segunda?','compare','','',[0,1]],
  ['¿Cuál de las dos está mejor calificada?','compare','','',[]],
  ['¿Qué puntuación tiene la segunda temporada?','score','','',[1]],
  ['¿Qué calificación tiene la cuarta?','score','','',[3]],
  ['¿Qué nota le da AniList a Frieren?','score','','frieren',[]],
  ['¿Qué puntuación tiene «Sousou no Frieren»?','score','','Sousou no Frieren',[]],
  ['¿Qué series empatan con Naruto?','tied','series','naruto',[]]
])test(query,()=>{
  const p=parse(query)
  assert.deepEqual([p?.mode,p?.format,p?.title,p?.order],[mode,format,title,order])
  assert.equal(NekoCurator.needsModel(query),false)
})

test('Una pregunta abreviada solo hereda la comparación si hay referencia',()=>{
  const prev={ratings:{mode:'higher'},plan:{format:'series'}}
  assert.equal(parse('¿Cuáles empatan?',prev).mode,'tied')
  assert.equal(parse('¿Y que la segunda?',prev).mode,'higher')
  assert.equal(parse('¿Y la segunda?',prev).format,'series')
  assert.equal(parse('¿Y que la segunda?'),undefined)
  assert.equal(parse('La primera'),undefined)
  assert.deepEqual(parse('La primera',{pendingRating:{mode:'higher',format:'series'}}).order,[0])
})
test('Comparaciones ordinarias, búsquedas, notas de voz y listas conservan su ruta',()=>{
  for(const query of ['Toma nota de mis gustos','Compara esas dos','Busca Death Note','¿Cuál dura menos?',
    '¿Qué se nota en mi perfil?','Guarda la segunda','Dame otras','¿Cuál de las dos me recomiendas?','Tendencias'])
    assert.equal(parse(query),undefined,query)
})
test('No atribuye a IMDb o MyAnimeList una cifra de AniList',()=>{
  for(const [source,k] of [['IMDb','imdb'],['MyAnimeList','mal'],['MAL','mal'],['AniList','ani'],['JKAnime','jk']]){
    const p=parse('¿Qué puntuación tiene en '+source+'?')
    assert.equal(p.provider,k)
    assert.equal(p.title,'')
    assert.equal(p.mode,'score')
  }
})
test('La restauración rechaza una fuente, una escala o una nota inválidas',()=>{
  const data={mode:'higher',source:'AniList',scale:10,fetchedAt:1798335279,reference:{title:'Sousou no Frieren',score:9,year:2023}}
  assert.equal(restore(data).reference.score,9)
  for(const change of [{source:'Otra'},{scale:100},{mode:'personal'},{reference:null},{reference:{title:'A',score:11}},{reference:{title:'A',score:NaN}}])
    assert.equal(restore({...data,...change}),undefined)
})
test('Sin referencia o con el ajuste desactivado no consulta la red ni recomienda por afinidad',async()=>{
  const message='que series hay mejor calificadas que esa?'
  const fail=()=>assert.fail('No se esperaba acceder a ningún proveedor')
  const known=NekoStarters.rows().slice(0,2)
  const ctx={request:parse(message),message,live:()=>true,pack:x=>x,call:fail,browse:fail,known:()=>known,status:()=>{}}
  for(const [enabled,history] of [[false,[{items:[{item:known[0]}]}]],[true,[]],
    [true,[{items:known.map(item=>({item})),layout:'recommend'}]]]){
    const answer=await resolve({...ctx,history,state:{ratingsOnline:enabled}})
    assert.equal(answer.items.length,0)
    assert.equal(answer.layout,'ratings')
    assert.equal(answer.ratings,undefined)
    if(!enabled)assert.match(answer.answer,/Valoraciones en internet/)
    if(enabled&&history.length)assert.equal(answer.pendingRating.labels.length,2)
  }
})

const last={plan:{format:'series'},ratings:{mode:'score',reference:{title:'Sousou no Frieren'}},items:[{},{}]}
for(const [message,mode,title='',source=''] of [
  ['¿Qué nota tiene Naruto en IMDb?','score','naruto','imdb'],
  ['¿Y según MyAnimeList?','score','','mal'],
  ['¿Y en AniList?','score','','ani'],
  ['¿Qué nota le ponen a Frieren?','score','frieren'],
  ['¿Cuál es la calificación de Frieren en JKAnime?','score','frieren','jk'],
  ['¿Qué puntuación tiene la segunda en MyAnimeList?','score','','mal'],
  ['¿Y en IMDb?','score','','imdb'],
  ['¿Qué dicen las reseñas de la primera?','reviews'],
  ['¿Qué reseñas hay de Naruto?','reviews','naruto'],
  ['¿Qué opina la gente de Frieren?','reviews','frieren'],
  ['¿Encaja conmigo según las reseñas?','reviews'],
  ['La segunda, ¿encaja conmigo?','reviews'],
  ['¿Cuál de estas me gustaría más según mis gustos?','affinity'],
  ['¿Qué nota tienen esas dos?','compare'],
  ['Compara las notas de Naruto y Frieren','compare'],
  ['¿Cuál tiene mejor nota entre Naruto y Frieren?','compare'],
  ['¿Qué película tiene mejores críticas que esta?','higher'],
  ['¿Cuáles son las películas mejor valoradas en IMDb?','top','','imdb'],
  ['Las series de fantasía mejor calificadas para mí','top'],
  ['¿Cómo calculaste esa nota?','score'],
  ['¿Qué fuentes usaste?','score']
])test('Fuentes y continuidad · '+message,()=>{
  const p=parse(message,last)
  assert.deepEqual([p?.mode,p?.title,p?.provider||''],[mode,title,source])
  if(mode==='compare'&&message.includes('Naruto'))assert.deepEqual(p.pair,['naruto','frieren'])
  if(message.includes('encaja'))assert.ok(p.lens)
  if(message.includes('fantasía'))assert.ok(p.personal)
  if(message.includes('calculaste')||message.includes('fuentes'))assert.ok(p.explain)
})
test('Cambiar de canal conserva el tipo de comparación y formato',()=>{
  for(const mode of ['tied','top','compare','higher','score']){
    const p=parse('¿Y según MyAnimeList?',{plan:{format:'movie'},ratings:{mode}})
    assert.deepEqual([p.mode,p.provider,p.format],[mode,'mal','movie'])
  }
})
test('Una obra con solo ID MAL puede verificarse sin inventar identificadores de AniList',()=>{
  const item=NekoStarters.rows().find(x=>x.title==='Sousou no Frieren')
  const external={source:'official',title:item.title,format:'TV',year:2023,id:0,idMal:52991,mal:{id:52991}}
  assert.equal(NekoRatings.identify(item,[external]),external)
  assert.equal(NekoRatings.identify(item,[{...external,year:2026}]),null)
  assert.equal(NekoRatings.identify(item,[{...external,format:'MOVIE'}]),null)
  assert.equal(NekoRatings.identify(item,[{...external,mal:{id:1}}]),null)
})
test('Afinidad independiente para dos perfiles y contenido evitado',()=>{
  const item=NekoStarters.rows().find(x=>x.title==='Sousou no Frieren')
  const a=NekoReception.profile({genres:['Fantasía']})(item)
  const b=NekoReception.profile({genres:['Deportes']})(item)
  const c=NekoReception.profile({avoidGenres:['Fantasía']})(item)
  assert.ok(a.weight>b.weight&&a.reason.includes('fantasía'))
  assert.ok(c.avoid&&c.weight<0)
})
test('Proyección para el servidor sin título, sin texto del usuario y sin sumar votos',()=>{
  const row={item:{title:'Privado'},weight:30,affinity:'Privado',sources:[
    {key:'ani',value:9,votes:100},{key:'mal',value:9.24,votes:400},
    {key:'imdb',value:8.9,votes:9999,reference:true},{key:'jk',value:9.24,reference:true}]}
  assert.deepEqual(NekoReception.vector(row),[900,924,-890,-924,0,30,400])
})


const genreQuestion='cual es la serie mejor calificada de los generos que me gusta?'
const show=(slug,genres,score=9)=>({slug,title:slug,source:'jk',type:'Serie',genres,year:2020,rating:{score,scale:10,votes:101}})
function isolated(message,profile,previous,more={}){
  const reject=()=>assert.fail('No se esperaba consultar catálogos ni hacer llamadas')
  const ctx={request:parse(message,previous),message,live:()=>true,pack:x=>x,call:reject,browse:reject,
    known:reject,status:()=>{},history:previous?[previous]:[],state:{ratingsOnline:true,...profile},...more}
  return resolve(ctx)
}
test('Un perfil vacío, inactivo o sin géneros permitidos nunca revela una consulta al proveedor',async()=>{
  for(const state of [{},{learning:false,saved:[show('S',['Acción'])]},
    {remember:false,history:[{...show('H',['Acción']),completed:true}]},{genres:['Deportes'],avoidGenres:['Sports']}]){
    const turn=await isolated(genreQuestion,state)
    assert.equal(turn.plan.needsGenres,true)
    assert.match(turn.answer,/géneros/)
    assert.deepEqual(turn.items,[])
  }
  const paused=await isolated(genreQuestion,{genres:['Acción'],ratingsOnline:false})
  assert.match(paused.answer,/Valoraciones en internet/)
})
test('Distingue las preferencias aprendidas de los géneros elegidos y vuelve a leer el perfil tras reabrir',async()=>{
  const previous={plan:{format:'series',profileGenres:['Comedia']},ratings:{mode:'top',personal:true,byGenre:true}}
  const likes=[show('B',['Romance','Deportes','Música','Acción'])]
  for(const [state,expected,learned] of [
    [{likes},['Romance','Deportes','Música'],true],
    [{likes,genres:['Fantasy','Fantasía','Drama']},['Fantasía','Drama'],false],
    [{likes,genres:['Acción','Drama'],avoidGenres:['Drama']},['Acción'],false]
  ]){
    const turn=await isolated('¿Y según IMDb?',state,previous,{known:()=>[],call:async(_,input)=>{
      assert.deepEqual(JSON.parse(input),{op:'scores',format:'series',titles:[]})
      return '{}'
    }})
    assert.equal(turn.plan.provider,'imdb')
    assert.deepEqual(turn.plan.profileGenres,expected)
    assert.equal(turn.plan.learned,learned)
    assert.deepEqual(turn.plan.genres,[])
  }
})
test('Antes del cálculo se filtran géneros, rechazos, títulos vistos y notas inválidas. La afinidad no altera el orden',async()=>{
  const data=[show('A',['Aventura'],9.4),show('B',['Acción','Aventura'],9.1),show('C',['Música'],9.9),
    show('D',['Acción','Terror'],9.8),show('E',['Aventura'],9.7),show('F',['Acción'],9.6),show('G',[],9.9)]
  const profile={genres:['Acción','Aventura'],avoidGenres:['Terror'],likes:[data[1]],dislikes:[data[4]],
    history:[{...data[5],duration:1440,seconds:400}]}
  let called=0
  const response=await isolated('¿Cuál es la serie mejor calificada de mis géneros que todavía no he visto?',profile,null,{
    known:()=>data,call:async(_,input)=>{
      called++
      assert.deepEqual(JSON.parse(input).titles,[])
      return JSON.stringify({source:'Neko',items:[],fetchedAt:1700000000})
    },
    dispatch:async frame=>{
      assert.equal(frame.personal,false)
      assert.deepEqual(frame.rows.map(v=>v[3]),[940,910])
      assert.ok(frame.rows[1][5]>frame.rows[0][5])
      return {basis:['jk'],rows:[[0,940],[1,910]],checked:2,considered:2,tied:0}
    }
  })
  assert.equal(called,1)
  assert.match(response.answer,/«A».*9,4\/10.*2 series.*JKAnime.*historial/)
  assert.deepEqual(response.items.map(x=>x.item.title),['A','B'])
  assert.equal(response.items[0].affinity,'Aventura')
  assert.equal(response.ratings.byGenre,true)
})
test('El historial desactivado no equivale a una biblioteca sin ver',async()=>{
  const turn=await isolated('Las series con mejor nota que no he visto',{remember:false})
  assert.match(turn.answer,/historial está desactivado/)
})
test('Los filtros de géneros aceptan una coincidencia y respetan las exclusiones',()=>{
  const plan={intent:'ratings',format:'series',profileGenres:['Aventura','Drama'],avoid:['Deportes']}
  for(const [tags,ok] of [[[],false],[['Adventure'],true],[['Romance'],false],[['Drama','Deportes'],false],[['Drama','Aventura'],true]])
    assert.equal(NekoTaste.matches(show('A',tags),plan),ok)
})

