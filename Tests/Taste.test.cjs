const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/taste.js')
const {analyze,genre,plan,rank,same}=NekoTaste
const anime=(slug,tags=[],extra={})=>({title:slug,slug,source:'jk',genres:tags,year:2021,type:'Serie',...extra})
const luna=anime('Luna',['Fantasía','Romance'],{studio:'Norte'})
const sol=anime('Sol',['Aventura','Acción'],{studio:'Sur'})
const stars=anime('Estrellas',['Romance','Fantasía'],{type:'Película',duration:'1 h 30 min'})
const sea=anime('Mareas',['Romance','Terror'],{type:'Película',duration:'80 min'})
const progress=(row,number=1,seconds=1400)=>({...row,seconds,number,duration:1400})
const choices=(rows,state,request,ref)=>rank(rows,state,request,ref).map(row=>row.item.slug)
test('Los géneros del catálogo se traducen al vocabulario del perfil',()=>{
  assert.equal(genre('accion'),'Acción')
  assert.equal(genre('Science Fiction'),'Ciencia ficción')
  assert.equal(genre('slice-of-life'),'Recuentos de la vida')
  assert.equal(genre('romántica'),'Romance')
  assert.equal(genre('sci-fi'),'Ciencia ficción')
  assert.equal(genre('Género desconocido'),'')
})
test('Reconoce consultas explícitas en español sin enviar la conversación completa',()=>{
  for(const [input,title] of [['Busca Hunter x Hunter','Hunter x Hunter'],['busca El viaje de Chihiro','El viaje de Chihiro'],
    ['Quiero ver "Mi vecino Totoro"','Mi vecino Totoro'],['¿Dónde puedo ver One Piece?','One Piece']]){
    const p=plan(input)
    assert.equal(p.intent,'search')
    assert.equal(p.query,title)
  }
  for(const input of ['¿Qué veo según mis gustos?','Busca una comedia','Quiero ver algo de aventuras','busca mi correo a@b.co','busca https://ejemplo.com','¿Cómo continuar?','hola']){
    assert.equal(plan(input).query,'')
  }
  assert.equal(plan('¿Qué me gusta?').intent,'taste')
  assert.equal(plan('analiza mis preferencias').intent,'taste')
  assert.equal(plan('¿qué veo según mis gustos?').intent,'recommend')
  assert.equal(plan('Reanudar').intent,'continue')
  assert.equal(plan('¿qué estaba viendo?').intent,'continue')
  assert.equal(plan('¿qué tengo en mi lista?').intent,'saved')
  assert.equal(plan('Hola').intent,'chat')
})
test('Las restricciones se conservan en un turno de seguimiento y no pasan a la consulta siguiente',()=>{
  const previous=plan('Quiero algo como Naruto, sin terror ni romance')
  assert.equal(previous.intent,'similar')
  assert.equal(previous.query,'Naruto')
  assert.deepEqual(previous.avoid,['Terror','Romance'])
  const second=plan('Solo películas',previous)
  assert.equal(second.query,'Naruto')
  assert.equal(second.format,'movie')
  assert.deepEqual(plan('otra',second),second)
  assert.deepEqual(plan('otra','serie de comedia').genres,['Comedia'])
  assert.deepEqual(plan('Busca Monster',previous).avoid,[])
  assert.equal(plan('algo de aventuras parecido a Monster con humor').query,'Monster')
  assert.equal(plan('Si me gustó Naruto, ¿qué más veo?').query,'Naruto')
  assert.equal(plan('algo similar a Naruto').query,'Naruto')
  assert.equal(plan('otra como One Piece pero más corta').query,'One Piece')
  assert.equal(plan('algo como lo que tengo en mi lista').query,'')
})
test('Una película de romance sin terror aplica todos los filtros y comprueba el tiempo',()=>{
  const list=[luna,stars,sea,anime('Otra',['Romance'],{type:'Pelicula'}),anime('Larga',['Romance'],{type:'MOVIE',duration:'2 h'})]
  const query=plan('película de romance sin terror de máximo 90 minutos')
  assert.deepEqual(query.genres,['Romance'])
  assert.deepEqual(query.avoid,['Terror'])
  assert.equal(query.minutes,90)
  assert.deepEqual(choices(list,{},query),['Estrellas'])
  assert.deepEqual(choices(list,{},plan('película de romance sin terror de menos de hora y media')),[])
  assert.equal(plan('una hora y media').minutes,90)
  assert.equal(plan('de menos de hora y media').minutes,89)
  assert.equal(plan('algo que dure como 20 minutos').minutes,20)
  assert.deepEqual(plan('de menos de 30 minutos de terror').genres,['Terror'])
  assert.deepEqual(choices([anime('Incierta')],{},plan('Sin terror')),[])
  assert.deepEqual(choices([anime('Diez',[],{runtime:'10 min'})],{},plan('serie de menos de media hora')),['Diez'])
})
test('Una edición repetida no duplica géneros ni estadísticas y se conservan años, formatos y partes',()=>{
  const other={...luna,slug:'otra',source:'av'}
  assert.equal(same(luna,other),true)
  assert.equal(same(luna,{...other,type:'Película'}),false)
  assert.equal(same(luna,{...other,season:2}),false)
  assert.equal(same(luna,{...other,year:2010}),false)
  assert.equal(same(luna,{...other,title:'Luna 2nd Season'}),false)
  assert.equal(same(luna,{...other,title:'Luna Parte 2'}),false)
  const state={saved:[luna,other],likes:[luna],history:[progress(luna),progress(other),progress(luna,2),progress(sol,1,70)]}
  const result=analyze(state)
  assert.equal(result.saved,1)
  assert.equal(result.likes,1)
  assert.equal(result.finished,2)
  assert.equal(result.inProgress,1)
  assert.equal(result.seeds.length,1)
  assert.deepEqual(result.genres,analyze({likes:[luna]}).genres)
  assert.deepEqual(result.studios,['Norte'])
  assert.deepEqual(choices([luna,other],{},{}),['Luna'])
})
test('Los datos de cada perfil cambian la selección sin persistir al cambiar de perfil',()=>{
  const first={likes:[luna]},second={likes:[sol]}
  const action=anime('Viento',['Acción'])
  assert.equal(choices([action,stars],first,{})[0],'Estrellas')
  assert.equal(choices([action,stars],second,{})[0],'Viento')
  assert.deepEqual(analyze({}).seeds,[])
  assert.deepEqual(analyze({history:[progress(luna)],remember:false}),analyze({}))
  assert.deepEqual(choices([progress(luna)],{remember:false},plan('Reanudar')),[])
  const noLearning=analyze({likes:[luna],saved:[sol],learning:false,genres:['Música'],history:[progress(sol)]})
  assert.deepEqual(noLearning.seeds,[luna])
  assert.equal(noLearning.genres[0].name,'Música')
  assert.ok(!noLearning.genres.some(g=>g.name==='Acción'))
})
test('No expone ni recomienda el catálogo privado, contenido descartado ni sus alias',()=>{
  const privateRows=[{...sol,source:'hl'},{...sol,source:'ht'},anime('H',['Hentai']),{...sol,isAdult:true}]
  const state={history:privateRows.map(r=>progress(r)),likes:privateRows,saved:privateRows,rememberHL:true}
  assert.deepEqual(analyze(state),analyze({}))
  assert.deepEqual(choices(privateRows,{},{}),[])
  assert.deepEqual(choices([luna,{...luna,source:'av'},sol],{dislikes:[luna]},{}),['Sol'])
  assert.deepEqual(choices([luna,sol],{history:[progress(luna)]},{}),['Sol'])
})
test('Los similares tienen evidencia compartida y no mezclan temporadas de la misma serie',()=>{
  const result=rank([luna,anime('Luna 2nd Season',['Fantasía']),sol,stars],{},plan('algo como Luna'),luna)
  assert.deepEqual(result.map(r=>r.item.slug),['Estrellas'])
  assert.match(result[0].reason,/fantasía|romance/i)
  assert.match(result[0].reason,/Luna/)
  const withoutTags=anime('Origen')
  assert.deepEqual(rank([stars],{},plan('como Origen'),withoutTags),[])
  assert.deepEqual(choices([stars,sol],{},plan('como Origen'),{...withoutTags,related:[stars]}),['Estrellas'])
})
test('La búsqueda usa títulos y sinónimos, y la biblioteca respeta cada modo',()=>{
  const named={...luna,synonyms:['Moon']}
  assert.deepEqual(choices([named,sol],{likes:[named]},plan('Busca Moon')),['Luna'])
  assert.deepEqual(choices([named,sol],{saved:[sol]},plan('Mi lista')),['Sol'])
  assert.deepEqual(choices([named,sol],{}, {exclude:[luna]}),['Sol'])
  assert.deepEqual(choices([luna,sol],{history:[progress(luna)]},plan('continuar')),['Luna','Sol'])
})
test('Diversifica empates, acota la respuesta y no modifica el catálogo',()=>{
  const list=Object.freeze(Array.from({length:50},(_,i)=>Object.freeze(anime('Serie '+i,[i===42?'Aventura':'Misterio']))))
  const out=rank(list,{},{})
  assert.equal(out.length,20)
  assert.equal(out[1].item.slug,'Serie 42')
  assert.ok(out.every(row=>list.includes(row.item)&&Number.isFinite(row.score)&&row.reason))
  assert.deepEqual(rank(list,{},{}),out)
})

test('Las recomendaciones aplazan próximos estrenos y la búsqueda los conserva',()=>{
  const next=anime('Futura',['Comedia'],{year:new Date().getFullYear()+1})
  const pending=anime('Pendiente',['Comedia'],{status:'Por estrenar'})
  assert.deepEqual(choices([next,pending,sol],{}),['Sol'])
  assert.deepEqual(choices([next,pending,sol],{},plan('Busca Futura')),['Futura'])
  assert.equal(plan('¿Qué sabes de mis gustos?').intent,'taste')
  assert.equal(plan('Mi mascota se llama «Yuki»').query,'')
  assert.equal(plan('«Yuki»').query,'Yuki')
})

test('La relevancia del índice no anula filtros ni cambia búsquedas directas o continuar',()=>{
  const indexed=(row,indexRank)=>({...row,indexRank})
  const candidate=indexed(sol,1)
  assert.equal(rank([candidate])[0].score,8)
  assert.equal(rank([indexed(sol,32)])[0].score,96/43)
  for(const n of [0,33,-1,1.1,null,'1',NaN,Infinity])assert.equal(rank([indexed(sol,n)])[0].score,0)
  assert.deepEqual(choices([luna,sol,indexed(stars,2)],{}),[stars.slug,sol.slug,luna.slug])
  assert.deepEqual(choices([candidate],{dislikes:[sol]}),[])
  assert.deepEqual(choices([candidate],{avoidGenres:['Acción']}),[])
  assert.deepEqual(choices([candidate],{},plan('Una película')),[])
  assert.deepEqual(choices([candidate],{},plan('Sin aventuras')),[])
  assert.deepEqual(choices([candidate],{},plan('Menos de una hora')),[])
  assert.equal(rank([candidate],{},plan('Busca Sol'))[0].score,20)
  assert.equal(rank([candidate],{},plan('Continuar'))[0].score,0)
  assert.equal(rank([candidate],{saved:[sol]},plan('Mi lista'))[0].score,0)
})
test('La búsqueda por clave mantiene las reglas completas de identidad al clasificar',()=>{
  const alias={...luna,slug:'segunda',source:'av',title:'Reedición',synonyms:['Luna']}
  const editions={...luna,slug:'tercera',source:'ta',title:'Versión',editions:['jk:Luna']}
  const sameMal={...luna,slug:'cuarta',source:'av',idMal:123,title:'Versión alternativa'}
  const original={...luna,idMal:123}
  assert.deepEqual(choices([alias,editions,sameMal],{dislikes:[original]}),[])
  for(const unrelated of [{...alias,year:2022},{...alias,season:2},{...editions,type:'Película'},{...sameMal,idMal:124}]){
    assert.equal(choices([unrelated],{dislikes:[original]}).length,1)
  }
  const duplicate={...original,source:'official'}
  const merged=rank([duplicate,original,{...alias,indexRank:1},{...alias,indexRank:2}])
  assert.equal(merged.length,1)
  assert.equal(merged[0].item.source,'av')
  assert.equal(merged[0].item.indexRank,1)
  const watched=analyze({history:[progress(original,1),progress(duplicate,1),progress(original,2),progress(alias,2)]})
  assert.equal(watched.finished,2)
})
test('Un género evitado no vuelve al perfil por Mi lista, el historial u otra señal',()=>{
  const result=analyze({likes:[luna],saved:[sea],history:[progress(stars)],avoidGenres:['Romance']})
  assert.deepEqual(result.genres.map(x=>x.name),['Fantasía','Terror'])
  assert.doesNotMatch(result.summary,/romance/i)
  assert.equal(rank([stars],{avoidGenres:['Romance']},plan('Quiero romance')).length,1)
})
test('Comprende la duración compacta y corrige géneros negados al continuar la frase',()=>{
  for(const [q,n] of [['menos de 2h30min',149],['1 h 30',90],['1h30',90],['una hora y cuarto',75],['menos de un cuarto de hora',14]]){
    assert.equal(plan(q).minutes,n,q)
  }
  const p=plan('Me encanta la acción, detesto el terror y prefiero comedia')
  assert.deepEqual(p.genres,['Acción','Comedia'])
  assert.deepEqual(p.avoid,['Terror'])
  assert.equal(plan('Algo como Naruto sin drama').query,'Naruto')
  assert.deepEqual(plan('Algo como Naruto sin drama').avoid,['Drama'])
  assert.deepEqual(plan('Menos de un cuarto de hora de aventuras').genres,['Aventura'])
  assert.equal(plan('Busca El viaje sin nombre').query,'El viaje sin nombre')
})
test('La duración numérica y la guardada al empaquetar una respuesta son equivalentes',()=>{
  for(const row of [{runtime:25},{runtime:'25'},{runtimeMinutes:25},{runtime:'',duration:1500,seconds:20},
    {runtime:'pendiente',runtimeMinutes:'25'}]){
    assert.equal(NekoTaste.runtime(row),25)
  }
  assert.equal(NekoTaste.runtime({seconds:400,duration:5400}),90)
  assert.equal(NekoTaste.runtime({runtime:'721'}),0)
  for(const secret of ['sess-'+'a'.repeat(44),'secret key=demo','API_KEY=demo']){
    assert.ok(NekoTaste.privateMessage(secret))
    assert.equal(plan('Busca '+secret).query,'')
  }
})

test('Las recomendaciones reservan sitio a intereses distintos aunque muchos favoritos pertenezcan a otro género',()=>{
  const likes=Array.from({length:5},(_,i)=>anime('Favorito '+i,['Acción']))
  const action=Array.from({length:10},(_,i)=>anime('Emisión '+i,['Acción']))
  const calm=anime('Recuerdos',['Recuentos de la vida'])
  const state={genres:['Acción','Recuentos de la vida'],likes}
  const picks=rank([...action,calm,sea],state,{profileOnly:true})
  assert.equal(picks[0].item,action[0])
  assert.equal(picks[1].item,calm)
  assert.equal(picks.length,11)
  assert.deepEqual(choices([sea],state,{profileOnly:true}),[])
  assert.equal(choices([sea],state,plan('Busca Mareas'))[0],'Mareas')
})
test('Un género favorito y una tendencia compatible conservan una razón comprobable',()=>{
  const fresh=anime('Nueva',['Acción'],{trendRank:1})
  assert.match(rank([fresh],{likes:[sol],ratingsOnline:true})[0].reason,/acción con «Sol».*AniList/)
  assert.doesNotMatch(rank([fresh],{likes:[sol],ratingsOnline:false})[0].reason,/AniList/)
  assert.doesNotMatch(rank([fresh],{saved:[sol],learning:false})[0].reason,/Sol/)
})
test('Una franquicia ocupa una sola plaza de descubrimiento y conserva las ediciones en búsqueda y Mi lista',()=>{
  const episodes=['Brisa Azul: Amanecer','Brisa Azul 2nd Season','Brisa Azul Parte 2','Brisa Azul III','Brisa Azul 3','Brisa Azul']
    .map(title=>anime(title,['Misterio']))
  const state={genres:['Misterio']}
  assert.equal(NekoTaste.family(episodes[0]),'brisa azul')
  assert.equal(NekoTaste.family(episodes[1]),'brisa azul')
  assert.notEqual(NekoTaste.family(anime('Re:Zero')),NekoTaste.family(anime('Re:Life')))
  assert.deepEqual(choices(episodes,state),['Brisa Azul'])
  assert.deepEqual(choices(episodes,state,plan('Busca Brisa Azul 2nd Season')),['Brisa Azul 2nd Season'])
  assert.equal(rank(episodes,{saved:episodes},plan('Mi lista')).length,episodes.length)
  assert.equal(rank(episodes,state,plan('Busca Brisa Azul')).length,episodes.length)
  assert.equal(rank(episodes,state,plan('Continuar')).length,episodes.length)
})
test('La diversidad no borra títulos afines en un perfil que solo escoge formato',()=>{
  const films=Array.from({length:28},(_,i)=>anime('Cine '+i,['Fantasía','Drama'],{type:'Película'}))
  const picks=rank([...films,sol],{preferredFormat:'movie'},{profileOnly:true})
  assert.equal(picks.length,20)
  assert.ok(picks.every(x=>NekoTaste.format(x.item)==='movie'))
  assert.match(picks[0].reason,/películas/)
})
