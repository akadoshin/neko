const test=require('node:test')
const assert=require('node:assert/strict')
for(const mod of ['taste','platforms','starters','knowledge'])require('../Resources/'+mod+'.js')
const T=NekoTaste
const cards=NekoStarters.rows()
const get=slug=>cards.find(c=>c.slug===slug)
const ask=(message,state={},items=cards)=>T.rank(items,state,T.plan(message))
const titles=rows=>rows.map(row=>row.item.title)

test('Las parejas de géneros distinguen disyunción, intersección y exclusión con las fichas de Neko',()=>{
  const combinations=[]
  for(let i=0;i<T.genres.length;i++)for(const b of T.genres.slice(i+1)){
    const a=T.genres[i]
    const evidence=[cards.find(x=>x.genres.includes(a)&&!x.genres.includes(b)),
      cards.find(x=>x.genres.includes(b)&&!x.genres.includes(a)),
      cards.find(x=>x.genres.includes(a)&&x.genres.includes(b))].filter(Boolean)
    for(const [join,check] of [['o',(x,y)=>x||y],['y',(x,y)=>x&&y],['sin',(x,y)=>x&&!y]]){
      const message='Recomiéndame '+a+' '+join+' '+b,plan=T.plan(message)
      assert.equal(plan.intent,'recommend',message)
      for(const row of evidence){
        const expected=check(row.genres.includes(a),row.genres.includes(b))
        assert.equal(T.matches(row,plan),expected,message+' · '+row.title)
        assert.equal(T.rank([row],{},plan).length,Number(expected),message+' · '+row.title)
      }
      combinations.push(message)
    }
  }
  assert.equal(combinations.length,T.genres.length*(T.genres.length-1)*3/2)
})
test('Tiempos escritos y abreviados, mínimos, ventanas y límites de duración',()=>{
  const values=[
    ['Menos de 25 minutos',0,24],['No más de 25 minutos',0,25],['No menos de 25 minutos',25,0],
    ['De 20 a 30 minutos',20,30],['Entre una y dos horas',60,120],['Entre 1h y 2h',60,120],
    ['Desde veinte hasta treinta minutos',20,30],['Entre hora y media y dos horas',90,120],
    ['1,5 horas',0,90],['1:40 h',0,100],['Una hora y cuarto',0,75],['Una hora y media',0,90],
    ['Dame algo de menos de media hora',0,29],['De más de dos horas',121,0],
    ['Entre 1h30 y 2h',90,120],['Al menos una hora',60,0],['No más de 1h45min',0,105],
    ['Una peli de cuarenta y cinco minutos',0,45],['Un cuarto de hora',0,15],['Tres cuartos de hora',0,45]
  ]
  for(const [s,min,max] of values){
    const p=T.plan(s)
    assert.deepEqual([p.minMinutes||0,p.minutes],[min,max],s)
    for(const row of cards){
      const n=T.runtime(row)
      const pass=n>0&&n>=min&&(!max||n<=max)&&(p.format==='any'||T.format(row)===p.format)
      assert.equal(T.matches(row,p),pass,s+' · '+row.title)
    }
    assert.equal(T.matches({type:'Película'},p),false)
  }
})
test('Los intervalos incompatibles no devuelven fichas fuera de los límites',()=>{
  for(const message of ['Menos de un minuto','De 50 a 25 minutos','Algo de menos de 1 minuto','Ni series ni películas']){
    assert.ok(T.plan(message).impossible,message)
    assert.deepEqual(ask(message),[])
  }
})
test('El final de una exclusión no invierte el formato o los temas posteriores',()=>{
  const values=[
    ['Necesito ciencia ficción y misterio sin terror en una serie','series',['Ciencia ficción','Misterio'],['Terror']],
    ['Me apetece una comedia que no sea romántica','any',['Comedia'],['Romance']],
    ['Drama sin romance ni acción en una película','movie',['Drama'],['Romance','Acción']],
    ['Sin miedo ni suspenso, pero con aventuras','any',['Aventura'],['Terror','Suspenso']],
    ['Series y películas de misterio','any',['Misterio'],[]],
    ['Una peli con comedia, no drama','movie',['Comedia'],['Drama']],
    ['Serie de fantasía sin magia','series',['Fantasía'],[]],
    ['Quiero aventura, prefiero evitar el terror','any',['Aventura'],['Terror']],
    ['No quiero nada con misterio ni suspenso','any',[],['Misterio','Suspenso']],
    ['Busco algo que no sea de miedo en formato película','movie',[],['Terror']],
    ['No quiero una comedia, dame una serie de acción','series',['Acción'],['Comedia']],
    ['Sin terror, por favor, que tenga acción','any',['Acción'],['Terror']]
  ]
  for(const [msg,format,genres,avoid] of values){
    const p=T.plan(msg)
    assert.deepEqual([p.format,p.genres,p.avoid],[format,genres,avoid],msg)
    const ranked=ask(msg)
    assert.ok(ranked.length,msg)
    for(const {item} of ranked){
      if(format!=='any')assert.equal(T.format(item),format)
      for(const g of genres)assert.ok(item.genres.includes(g))
      for(const g of avoid)assert.ok(!item.genres.includes(g))
    }
  }
})
test('Exclusiones por tema y formato viajan por el hilo y se restablecen en una búsqueda nueva',()=>{
  const a=T.plan('Serie de fantasía sin magia, de 15 a 30 minutos')
  const b=T.plan('otra sin terror',a)
  const c=T.plan('ahora solo películas sin límite de tiempo',b)
  const d=T.plan('Busca «Steins;Gate»',c)
  assert.deepEqual(a.avoidThemes,['Magia'])
  assert.deepEqual(b.avoidThemes,['Magia'])
  assert.deepEqual([b.minMinutes,b.minutes,b.format,b.genres,b.avoid],[15,30,'series',['Fantasía'],['Terror']])
  assert.deepEqual([c.minMinutes,c.minutes,c.format,c.genres,c.avoid],[undefined,0,'movie',['Fantasía'],['Terror']])
  assert.deepEqual([d.intent,d.format,d.query,d.genres,d.avoid,d.avoidThemes],['search','any','Steins;Gate',[],[],undefined])
  assert.ok(ask('Fantasía sin magia').every(({item})=>!T.subjects(item).includes('Magia')))
  assert.ok(ask('Robots y magia').every(({item})=>['Robots','Magia'].every(t=>T.subjects(item).includes(t))))
  assert.ok(ask('Viajes en el tiempo sin magia').every(({item})=>item.themes.includes('Viajes en el tiempo')&&!item.themes.includes('Magia')))
})
test('Una petición abierta no se confunde con un título literal ni comparte preferencias',()=>{
  for(const msg of ['Busca una comedia romántica','Quiero ver una de fútbol','Muéstrame una peli con robots',
    'Busca historias de viajes en el tiempo','Busca una RomCom','Quiero ver algo para mí','Busca algo como para reír',
    'Quiero ver la serie de deportes','Busca terror psicológico','Busca una peli de media hora','Quiero ver comedia o drama',
    'Busca algo para ver con mi familia después del trabajo','Busca una serie de comedia sin terror de hasta 20 min']){
    assert.equal(T.plan(msg).query,'',msg)
  }
  for(const title of ['Steins;Gate','Haikyuu!!','The End of Evangelion','Love, Chunibyo & Other Delusions!','Kimi no Na wa.']){
    const plan=T.plan('Busca «'+title+'»')
    assert.equal(plan.query,title)
    assert.deepEqual(plan.genres,[])
    assert.deepEqual(plan.avoid,[])
  }
  assert.equal(T.plan('Quiero ver algo con mis amigos después del trabajo').themes,undefined)
  assert.equal(T.plan('Una peli como Steins;Gate sin viajes en el tiempo').query,'Steins;Gate')
  assert.deepEqual(T.plan('Una peli como Steins;Gate sin viajes en el tiempo').avoidThemes,['Viajes en el tiempo'])
  assert.equal(T.plan('Una serie como Blue Lock sin fútbol').query,'Blue Lock')
  assert.deepEqual(T.plan('Una serie como Blue Lock sin fútbol').avoidSports,['fútbol'])
  assert.equal(T.plan('Algo como Haikyuu!! con fútbol').query,'Haikyuu!!')
  assert.deepEqual(T.plan('Algo como Haikyuu!! con fútbol').sports,['fútbol'])
})
test('Un voto negativo elimina continuaciones y derivados solo en descubrimiento',()=>{
  const blue=get('blue-lock'),ao=get('ao-no-hako')
  const state={genres:['Romance','Deportes'],preferredFormat:'series',avoidGenres:['Terror'],likes:[ao],dislikes:[blue],saved:[blue]}
  const picks=T.rank(cards,state,{profileOnly:true})
  assert.ok(picks.length>=4)
  assert.ok(!titles(picks).some(x=>x.startsWith('Blue Lock')))
  assert.ok(picks.every(({item})=>item.genres.some(g=>state.genres.includes(g))&&!item.genres.includes('Terror')))
  assert.ok(titles(ask('Busca Blue Lock',state)).length>=3)
  assert.deepEqual(titles(ask('Mi lista',state)),['Blue Lock'])
  assert.ok(titles(ask('Deportes',{})).includes('Blue Lock'))
})
test('Las preferencias de tono y el deporte concreto usan evidencia específica',()=>{
  const rows=[get('kimetsu-no-yaiba'),get('kaoru-hana-wa-rin-to-saku')]
  assert.ok(rows.every(Boolean))
  assert.equal(T.rank(rows,{}, {prefer:['Comedia']})[0].item,rows[1])
  const profile=T.plan('Quiero historias de rivalidad entre dos equipos de voleibol')
  assert.deepEqual(profile.sports,['voleibol'])
  assert.deepEqual(profile.themes,['Rivalidad'])
  assert.deepEqual(T.plan('Algo de deportes sin fútbol').avoidSports,['fútbol'])
  assert.equal(T.plan('Algo de deportes sin fútbol').sports,undefined)
  assert.deepEqual(T.plan('Algo para mí sin cocina ni isekai').avoidThemes,['Cocina','Otros mundos'])
  assert.ok(!T.matches(get('blue-lock'),T.plan('deportes sin fútbol')))
})
test('Los metadatos del índice de sesión se refrescan sin arrastrar etiquetas viejas',()=>{
  const recent=NekoKnowledge.liveIndex({learning:true})
  const first=get('haikyuu')
  recent.add([{...first,sports:['voleibol']}])
  assert.equal(recent.search('voleibol').length,1)
  recent.add([{title:first.title,source:first.source,slug:first.slug}])
  assert.equal(recent.search('voleibol')[0].year,first.year)
  recent.add([first])
  assert.equal(recent.search('voleibol').length,0)
})
test('Las palabras de enlace no consumen el comienzo de un título ni un límite de tiempo',()=>{
  for(const name of ['Death Note','Detective Conan','Serial Experiments Lain','Persona 4']){
    const pick=T.plan('Una serie como '+name+', pero sin comedia')
    assert.equal(pick.intent,'similar')
    assert.equal(pick.query,name)
    assert.deepEqual(pick.avoid,['Comedia'])
  }
  for(const text of ['Película de dos horas como tope','Busca una serie de tres horas como mucho',
                     'Una película de media hora como mínimo','¿Qué veo como para desconectar?']){
    const pick=T.plan(text)
    assert.equal(pick.intent,'recommend',text)
    assert.equal(pick.query,'',text)
  }
})
test('La unidad de duración puede compartirse entre dos límites estrictos',()=>{
  for(const [text,low,high] of [
    ['Quiero una peli de más de una hora pero menos de dos',61,119],
    ['Capítulos de más de 15 minutos y menos de 25',16,24],
    ['Episodios inferiores a treinta minutos',0,29],
    ['Películas superiores a dos horas',121,0]
  ]){
    const plan=T.plan(text)
    assert.deepEqual([plan.minMinutes||0,plan.minutes],[low,high],text)
  }
})
test('Un filtro descartado no equivale a excluir sus títulos y respeta el resto del hilo',()=>{
  const p=T.plan('¿Qué tengo a medias de ciencia ficción sin terror?')
  const q=T.plan('Solo lo que tenga comedia, sin filtrar por ciencia ficción',p)
  assert.deepEqual([p.intent,p.genres,p.avoid],['continue',['Ciencia ficción'],['Terror']])
  assert.deepEqual([q.intent,q.genres,q.avoid],['continue',['Comedia'],['Terror']])
  const r=T.plan('Ahora sin limitar por terror',q)
  assert.deepEqual([r.intent,r.genres,r.avoid],['continue',['Comedia'],[]])
  const s=T.plan('Cero misterios, solo una serie de aventuras')
  assert.deepEqual([s.format,s.genres,s.avoid],['series',['Aventura'],['Misterio']])
})
test('Las descripciones colectivas y los pendientes tienen intenciones distintas',()=>{
  for(const q of ['¿Qué series estaba viendo?','¿Dónde iba en mis series?','¿Qué dejé a medio ver?']){
    assert.equal(T.plan(q).intent,'continue',q)
  }
  for(const q of ['¿En qué serie aparecen dos hermanos que viajan por el mundo?',
                  '¿En qué anime cuatro chicas viajan al polo sur?',
                  'Busco la serie con cinco hermanos en una isla']){
    assert.equal(T.plan(q).intent,'identify',q)
  }
})
test('Una franquicia como alias no hace exactas todas sus temporadas',()=>{
  const related=['Brisa 3rd Season','Brisa Part 2','Brisa: Regreso','Brisa']
    .map((title,i)=>({title,slug:'obra-'+i,aliases:['Brisa','Breeze'],source:'jk',type:'Serie'}))
  for(const query of ['Brisa','Breeze']){
    const hits=T.rank(related,{},T.plan('Busca «'+query+'»'))
    assert.equal(hits[0].item.title,'Brisa')
    assert.deepEqual(hits.map(x=>x.reason.startsWith('Coincide')), [true,false,false,false])
  }
  const requests=['SPY×FAMILY','Spy x Family']
  const first={title:'Spy x Family',slug:'a',type:'TV'}
  const next={title:'Spy x Family Part 2',slug:'b',aliases:requests,type:'TV'}
  for(const q of requests)assert.equal(T.rank([next,first],{},T.plan('Busca «'+q+'»'))[0].item,first)
})
test('Unifica fichas de búsqueda de distintas fuentes sin perder homónimos, años ni películas',()=>{
  const sole={title:'Brisa: el origen',slug:'brisa-el-origen',source:'jk',type:'Especial'}
  const second={...sole,source:'av',type:'TV'}
  const query=T.plan('Busca «Brisa»')
  const count=(...items)=>T.rank(items,{},query).length
  assert.equal(count(sole,second),1)
  assert.equal(count(sole,{...second,type:'Película'}),2)
  assert.equal(count({...sole,year:2021},{...second,year:2020,type:'Especial'}),2)
  assert.equal(count(sole,{...second,title:sole.title+' (The Origin)',type:'Especial'}),1)
  assert.equal(count(sole,{...second,title:sole.title+' (2018)',type:'Especial'}),2)
  const unrelated={title:'Abrisa',slug:'abrisa',source:'jk'}
  assert.equal(count({...sole,title:'Brisa'},unrelated),1)
  assert.equal(count(unrelated),1)
})
test('Se conservan todos los temas comprobados en las fichas aunque el perfil resuma seis',()=>{
  const row={...get('naruto'),themes:T.themes.slice(0,9)}
  assert.ok(T.subjects(row).includes(T.themes[8]))
  assert.equal(T.analyze({likes:[row]}).topics.length,6)
  assert.equal(T.plan('Quiero una comedia entre amigos para ver esta tarde').genres[0],'Comedia')
  assert.equal(T.plan('Me apetece ver algo entre amigos').themes,undefined)
  assert.deepEqual(T.plan('Quiero una rivalidad entre amigos').themes,['Amistad','Rivalidad'])
})
test('La sinopsis distingue deportes principales de menciones incidentales y otros usos de basket',()=>{
  require('../Resources/plot-words.js')
  const sport=(title,name,genres=['Deportes'])=>T.sportsOf({title,genres,sports:[name]})
  assert.deepEqual(sport('Fruits Basket: Prelude','baloncesto',['Comedia','Romance']),[])
  assert.deepEqual(sport('Wandance','baloncesto'),[])
  assert.deepEqual(sport('Na Nare Hana Nare','béisbol'),[])
  assert.deepEqual(sport('Slam Dunk','baloncesto'),['baloncesto'])
  assert.deepEqual(sport('Kuroko no Basket','baloncesto'),['baloncesto'])
  assert.deepEqual(sport('Haikyuu!!','voleibol'),['voleibol'])
  assert.deepEqual(sport('Blue Lock','fútbol'),['fútbol'])
})
test('El descubrimiento favorece un inicio y varias evidencias sin ocultar una búsqueda directa',()=>{
  const source={title:'Otro mundo',type:'TV',genres:['Fantasía'],slug:'base',themes:['Otros mundos']}
  const next={...source,slug:'next',title:'Otro mundo Season 2',indexRank:1}
  const clear={...source,slug:'story',title:'Un lugar',summary:'Una persona reencarna en otra época'}
  const pool=[next,source,clear]
  assert.equal(T.rank(pool,{},T.plan('Quiero un isekai'))[0].item,clear)
  assert.equal(T.rank([next,source],{},T.plan('Quiero un isekai'))[0].item,source)
  assert.equal(T.rank(pool,{},T.plan('Busca «Otro mundo Season 2»'))[0].item,next)
})
