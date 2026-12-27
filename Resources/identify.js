;(()=>{
  'use strict'
  const T=NekoTaste
  const list=v=>Array.isArray(v)?v:[]
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  const name=s=>NekoPlatforms.name(s).key
  // Descartar palabras de la petición que no describen la obra.
  const boiler=new Set(`about acaso acordaba acordarme acuerdo algo alguien algunas algunos anime animes anos antes antiguos
    aparece aquel aqui ayuda ayudar busco caso cerca chica chicas chico chicos como conoce conocen
    conoces contar cosa cosas creo cual cuando cuenta daban decia decian decirme desde despues dime
    donde encanta encontrar encuentra encuentro entonces entre eran esas esta estaban estan estas este
    estos exactamente fueron gente girl habia hace hacia historia hombre incluso joven jovenes largo
    llama llamaba llamada llamado luego mientras movie muchacha muchachas muchacho muchachos
    mucho mujer mundo name nina ninas nino ninos nombre numero obvio olvidado olvide olvido parece
    parecia peli pelicula persona personaje personajes personas podria primero principal protagonista
    puede puedes puedo queria quieres quiero quizas recuerdo resulta saber sale senor serie series show
    siempre sobre solo suelen tarde temporadas tenia tenian that there this tiempo tiempos tiene tienen
    acuerdas estudiante sabes dicen resto nada pelada pelado pelao pasaban noche pasan peleas
    tipica tipico tipo titula titulo trata trataba tuvieron unas unos verdad vida visto what whats where
    with without except menos excepto just yama aparecia aparecen salia hacen hacian quisiera llamadas llamados
    looking remember called named ever would become somewhere everyone`.split(/\s+/))
  const variants=new Map()
  for(const group of [
    'herman hermano hermana hermanos hermanas siblings brothers sisters ermanos',
    'alquimia alquimista alquimistas alkimista alkimistas alkimia alchemists alchemy alquimias',
    'muro muros muralla murallas paredes walls',
    'golpe puno punetazo punetazos punches punch',
    'calvo calva bald',
    'volley volleybol voleibol voley volleyball',
    'cuaderno libreta diario libro notebook',
    'cuerpo cuerpos body bodies',
    'pirata piratas pirates',
    'asesino asesina asesinos asesinas',
    'espia espias spy',
    'telepata telepatia',
    'padres papas parents',
    'cerdo cerdos pigs',
    'matar mata matan muere mueren muerte kill kills',
    'escribe escribir escribia escribiendo',
    'convierte convierten convertir transforman transforma transformacion',
    'ninja ninjas shinobi',
    'elfo elfa elfos elfas',
    'rey king',
    'defensa proteger protegerse protegiendose',
    'heroe heroes hero superhero superheroe superheroes',
    'poder poderes superpoder superpoderes power powers superpower superpowers',
    'espiritu espiritus spirit',
    'promesa prometer promete',
    'demonio demonios demoniaca demon',
    'viaje viaja viajan viajaba viajando viajar viajero viajeros travels traveling',
    'intercambio cambian intercambian intercambia swap',
    'detectar detective detectives',
    'enemigo enemies enemy',
    'piedra piedras stone stones',
    'ciencia science',
    'titan titanes titans',
    'automata automatas automatica automaticas automatic automatico automaticos',
    'ayuda ayudan ayudar ayudaba',
    'investiga investigar investigaba investigan',
    'muñeca muñecas doll dolls',
    'memoria memory memories',
    'nombre nombres names',
    'humano humanos humanidad humana humanity humans',
    'armadura armaduras armor armour',
    'desea suena quiere',
    'derrota derrotar derroto derrotado vence defeats',
    'adopta adoptivo adoptar adoptada',
    'adolescente adolescentes estudiante estudiantes secundaria colegio escuela instituto escolar',
    'pelo pelos cabello hair',
    'azul blue','verde green','rojo red','negro black','rubio blonde blond','rosa pink'
  ]){
    const [root,...words]=fold(group).split(' ')
    for(const word of [root,...words])variants.set(word,root)
  }
  const stem=w=>variants.get(w)||(w.length>5?w.replace(/s$/,''):w)
  const useful=w=>w.length>=4&&!boiler.has(w)&&!/^\d+$/.test(w)
  const colors=new Set(['azul','verde','negro','rosa','naranja','rojo','rubio','blanco'])
  const generic=new Set([...colors,...('herman familia pelo alto bajo largo amigo poder magia magico magica adolescente batalla pelea pelean fuerte guapo pirata espada mago amor ninja').split(' ')])
  function signalsOf(text){
    const q=fold(text).replace(/\bte suena\b/g,' ')
    const terms=new Set()
    for(const token of q.matchAll(/[a-z0-9]+/g)){
      if(useful(token[0])&&!globalThis.NekoClues?.excluded(q,token.index))terms.add(stem(token[0]))
    }
    // El color del cabello es una pista de aspecto, no dos evidencias.
    if(terms.has('pelo')&&[...terms].some(t=>colors.has(t)))terms.delete('pelo')
    return [...terms]
  }
  let plots
  function inventory(){
    if(plots)return plots
    const docs=new Map(),postings=new Map()
    for(const [id,title,year,kind,slug,text] of globalThis.NekoPlotWords?.()||[]){
      docs.set(id,{id,title,year,kind,slug,words:text.split(' ')})
      // La proyección guarda un conjunto ordenado sin sintaxis de consulta.
      for(const word of new Set(text.split(' ').filter(useful).map(stem))){
        if(!postings.has(word))postings.set(word,[])
        postings.get(word).push(id)
      }
    }
    plots={docs,postings}
    return plots
  }
  function lexical(signals,format,year){
    const {docs,postings}=inventory(),hits=new Map()
    for(const w of signals){
      const ids=postings.get(w)
      if(!ids?.length)continue
      const weight=Math.min(4.6,Math.log(1+docs.size/ids.length))
      for(const id of ids){
        const d=docs.get(id)
        if(year&&d.year!==year||format!=='any'&&d.kind!==format)continue
        if(!hits.has(id))hits.set(id,{...d,total:0,n:0})
        const row=hits.get(id)
        row.total+=weight
        row.n++
      }
    }
    return [...hits.values()].sort((a,b)=>b.total-a.total)
  }
  function follow(message,previous){
    const q=fold(message)
    if(previous?.route!=='identify'||!previous?.plan?.clues||T.privateMessage(message)||
      /^(?:busca|dame|recomienda|compara|guarda|muestra|algo como|no guardes)|\b(?:cuant\w*|de que trata|episodios|capitulos|nota|calificacion|mis gustos|puntuacion|la segunda|la primera)\b/.test(q))return ''
    if(!previous.items?.length&&!T.identify(message)&&!/\b(?:hola|gracias|mi lista|mi perfil|siguiente|continuar|ver otra|seguir viendo)\b/.test(q)&&
       !/^(?:que|donde|como|por que|cu[aá]l|quien|necesito|quiero|alguna?)\b/.test(q)||
       /^(?:(?:y|no|tambien|pero|ademas) )?(?:recuerdo que|me acuerdo de|otra pista|tambien (?:tenia|habia)|eran? (?:de|sobre|una?|dos|tres)|tenia|aparecia|la de (?:19|20)\d\d|uno (?:de ellos |de los dos )?(?:era|tenia)|habia|llevaba|el prota\w*|se trataba de|vestia|se llamaba)\b/.test(q))
      return previous.plan.clues
    return ''
  }
  function description(message,previous){
    const earlier=follow(message,previous)
    return earlier?String(earlier).slice(-205)+' · '+message.slice(0,210):message
  }
  function candidates(text,format='any',year=0,signals,include=[]){
    if(typeof text!=='string'||!text.trim()||text.length>1000||T.privateMessage(text))return []
    const plot=lexical(signals||signalsOf(text),format,year)
    const wanted=new Set(include)
    const leading=plot.filter((h,i)=>i<8||wanted.has(h.id))
    const tags=globalThis.NekoClues?.select(text,format,year,[...wanted,...leading.map(x=>x.id)])||[]
    const rows=new Map()
    for(const row of [...tags,...leading])if(row?.id&&row.title)rows.set(row.id,row)
    return [...rows.values()].map(row=>{
      const p=plot.find(x=>x.id===row.id)
      const tag=tags.find(x=>x.id===row.id)
      const labels=tag?.labels||[]
      const value=(p?.total||0)+(tag?.score||0)*1.6+(tag?.strong ? .5:0)
      return {id:row.id,title:row.title,year:row.year,plot:p?.total||0,hits:p?.n||0,labels,value,strong:!!tag?.strong}
    }).sort((a,b)=>b.value-a.value)
  }
  // Comparar variantes flexivas solo cuando no bastó la búsqueda exacta.
  // Se exigen varias raíces distintas para evitar confundir sufijos comunes.
  function inflections(options,signals){
    if(signals.length<3)return
    const root=w=>w.length>=7?w.replace(/(?:it[oa]s?|cit[oa]s?|adores?|adoras?|ador|adora|ando|iendo|ad[oa]s?|id[oa]s?|[aeo]s?)$/,''):w
    const wanted=new Set(signals.map(root).filter(s=>s.length>=4))
    const scored=options.filter(o=>o.hit?.hits).map(option=>{
      const tokens=inventory().docs.get(option.doc.id)?.words||[]
      const overlap=new Set(tokens.filter(useful).map(stem).map(root).filter(w=>wanted.has(w)))
      return {option,count:overlap.size}
    }).sort((a,b)=>b.count-a.count)
    if(scored[0]?.count>=3&&scored[0].count>(scored[1]?.count||0))return scored[0].option
  }
  function clarification(format,year,signals){
    if(year)return 'No pude confirmar un estreno de '+year+'. ¿Recuerdas otra pista o ese fue el año en que la viste?'
    if(signals.some(s=>s==='pelo'||colors.has(s)))return '¿Recuerdas otra pista además del aspecto del personaje? Por ejemplo, qué hacía o qué objeto llevaba.'
    if(signals.length>=6)return 'No logré relacionar esos detalles con un título. ¿Recuerdas otra pista, como el nombre de algún personaje?'
    if(format==='movie')return '¿Recuerdas otra pista de la película? Cuéntame qué pasaba en una escena o cómo era el lugar.'
    return '¿Recuerdas otra pista? Puede ser el poder de un personaje, un objeto especial o una escena. Así puedo acotar la búsqueda.'
  }
  const yearOf=text=>Number([...fold(text).matchAll(/\b(?:del?|ano|version|estreno|serie|pelicula|salio|from|released|estreno en|salio en|released in) (?:el )?((?:19|20)\d{2})\b/g)].at(-1)?.[1]||0)
  const titleOK=s=>typeof s==='string'&&s.length>=2&&s.length<=128&&!T.privateMessage(s)&&!!name(s)&&!/[<>@\\]/.test(s)
  async function lookup(names,format,call,live){
    if(!names.length||!live())return []
    let answer
    try{answer=JSON.parse(await call('knowledge',JSON.stringify({op:'facts',metric:'year',format,names,origin:'all'})))}catch{return []}
    if(!live())return []
    return names.map((name,i)=>globalThis.NekoStorySearch?.withEditions(answer?.matches?.[i],name,format)||list(answer?.matches?.[i])).map(set=>list(set).filter(d=>Number.isSafeInteger(d?.id)&&d.id>0&&titleOK(d.title)&&d.year>1900&&d.year<=(new Date()).getFullYear()&&
      (d.idMal||d.anilist)&&d.sources>=2&&NekoPlatforms.safe(d)&&!T.upcoming(d)&&
      ['series','movie'].includes(T.format(d))&&(format==='any'||T.format(d)===format)))
  }
  const collection=doc=>T.family(doc).replace(/ [2-9]$/,'')
  const sequel=doc=>/ [2-9]$/.test(doc.title)||/\b(?:season|temporada|cour|part [2-9]|ii|iii|iv|final|returns|[2-9](?:nd|rd|th))\b/i.test(doc.title)
  function verified(rows,names,guesses,hits,year,format){
    const options=new Map()
    const bases=new Set()
    for(const doc of rows.flat()){
      if(!sequel(doc)&&hits.some(h=>h.id===doc.id&&h.hits>=2))bases.add(collection(doc))
    }
    rows.forEach((batch,i)=>{
      const given=guesses.some(g=>name(g)===name(names[i]))
      for(const doc of batch){
        if(year&&year!==doc.year)continue
        const hit=hits.find(h=>h.id===doc.id)
        const model=given&&(doc.exact||batch.length===1||!doc.title.match(/\b(?:part \d|season|cour|(?:[2-9]|ii|iii))\b/i))
        if(!hit)continue
        const prev=options.get(doc.id)
        const suggested=prev?.suggested||model
        const spinoff=(sequel(doc)&&!bases.has(collection(doc)))||/\b(?:movie|film)\b/i.test(doc.title)
        const penalty=spinoff&&!year?(format==='any'&&T.format(doc)==='movie'?13:3):0
        // Una hipótesis pesa menos que una palabra muy distintiva de la sinopsis.
        // Los años y el formato ya se contrastaron en la consulta del índice.
        const score=hit.value+(suggested?3:0)-penalty
        options.set(doc.id,{doc,hit,suggested,score})
      }
    })
    return [...options.values()].sort((a,b)=>b.score-a.score||a.doc.year-b.doc.year)
  }
  // Corroboración local, independiente de quién haya sugerido el título.
  function corroborates({hit:h,suggested},size){
    const coverage=(h.hits+h.labels.length)/Math.max(1,size)
    if(size>=6&&coverage<(suggested ? .25 : .54))return false
    if(h.strong)return true
    if(suggested)return h.value>=2.3&&(h.hits+h.labels.length>=2||h.plot>=4.5)
    if(h.hits>=2)return h.plot>=6.4||h.labels.length>0&&h.value>=7
    return h.hits>=1&&h.labels.length>=2&&h.value>=9
  }
  function sameAdaptationGroup(a,b){
    if(collection(a)!==collection(b)||T.format(a)!==T.format(b)||a.year===b.year||sequel(a)||sequel(b))return false
    if(/\b(?:movie|film)\b/i.test(a.title+' '+b.title)||!a.studios?.some(s=>b.studios?.includes(s)))return false
    return list(a.aliases).some(alias=>name(alias).length>=3&&list(b.aliases).some(other=>name(alias)===name(other)))
  }
  function choose(options,text,year,size){
    const supported=options.filter(x=>corroborates(x,size))
    let top=supported[0]
    if(!top)return []
    // Se mide la confianza en la historia antes de elegir la entrega inicial.
    const leader=top,group=collection(top.doc)
    // Las secuelas suelen repetir la premisa original.
    if(!year&&sequel(top.doc)&&!/\b(?:temporada|season|parte|cour)\b/.test(fold(text))){
      top=supported.find(x=>!sequel(x.doc)&&collection(x.doc)===group&&x.doc.year<top.doc.year&&
        T.format(x.doc)===T.format(top.doc)&&(x.suggested||x.hit.strong||x.hit.hits>=top.hit.hits||x.hit.hits>=2&&x.hit.labels.length>0))||top
    }
    const alternate=supported.find(x=>x!==top&&sameAdaptationGroup(top.doc,x.doc)&&
      (x.hit.strong||x.suggested||x.hit.hits>=2))
    if(alternate)return [top,alternate].sort((a,b)=>a.doc.year-b.doc.year)
    if(top.suggested||top.hit.strong)return [top]
    // Ante coincidencias débiles y próximas de historias distintas, pedir otra pista.
    const rival=supported.find(x=>collection(x.doc)!==group)
    const lead=leader.score-(rival?.score||0)
    if(!year&&rival&&lead<1.4&&leader.hit.hits<=rival.hit.hits&&leader.hit.labels.length<=rival.hit.labels.length)return []
    if(size>=6&&leader.hit.hits<=3&&leader.hit.labels.length<2&&(leader.hit.hits<3||!leader.hit.labels.length||lead<5))return []
    return [top]
  }
  // Las palabras de personaje por sí solas son demasiado frecuentes para buscar.
  // Pueden, en cambio, corroborar una pista rara que también recuperó el índice
  // multilingüe. Esta vía funciona aunque iOS no tenga el modelo de español.
  const characters=[
    'nina chica muchacha muchachita pelada jovencita girl schoolgirl',
    'nino chico muchacho muchachito pelado pelao boy schoolboy',
    'mujer senora woman','hombre senor man'
  ].map(group=>new Set(group.split(' ')))
  async function recover({text,signals,format,year,dense,cross,stories,call,live}){
    if(!stories||!cross.length||signals.length<3||signals.length>12||!live())return
    const q=fold(text)
    const words=[...q.matchAll(/[a-z0-9]+/g)].filter(m=>!globalThis.NekoClues?.excluded(q,m.index)).map(m=>m[0])
    const roles=characters.filter(group=>words.some(w=>group.has(w)))
    // Segunda lectura sin fórmulas de pregunta ni palabras vacías. No sumar
    // puntuaciones entre modelos ni desempatar con la popularidad del título.
    const compact=[...new Set(words.filter(w=>useful(w)&&signals.includes(stem(w))))].join(' ')
    const reduced=compact&&compact!==q?await stories.neighbors(compact,call,live):null
    if(!live())return
    const primary=new Set(cross.map(r=>r.id))
    const secondary=new Set((reduced?.cross||[]).slice(0,12).map(r=>r.id))
    const spanish=new Set(dense.slice(0,5).map(r=>r.id))
    // La primera consulta puede contener tantas palabras introductorias que
    // se pierda la ficha. Cruzar por ID antes de recortar la lista de títulos.
    const supported=lexical(signals,format,year).filter(doc=>{
      if(doc.total<4.5||!titleOK(doc.title)||signals.length>Math.max(5,2*doc.n+1))return false
      const character=roles.length===1&&doc.words.some(w=>roles[0].has(w))
      const literal=doc.words.some(w=>useful(w)&&!generic.has(stem(w))&&signals.includes(stem(w)))
      if(!literal||!character&&doc.n<2)return false
      return secondary.has(doc.id)&&(character||primary.has(doc.id))||spanish.has(doc.id)&&primary.has(doc.id)
    })
    if(supported.length!==1)return
    const hit=supported[0]
    const [rows]=await lookup([hit.title],format,call,live)
    const doc=rows?.find(d=>d.id===hit.id&&d.year===hit.year)
    if(doc&&live())return {doc,hit}
  }
  async function card(row,known,knowledge,live,pack){
    const {doc,hit}=row
    const plot=inventory().docs.get(doc.id)
    const format=T.format(doc)
    const meta={title:doc.title,year:String(doc.year),type:format==='movie'?'Película':'Serie',genres:doc.genres||[],studio:doc.studios?.[0],
      runtime:doc.minutes?doc.minutes+' min':'',themes:doc.themes||[]}
    const checked=item=>T.allowed(item)&&NekoPlatforms.safe(item)&&!['official','index'].includes(item.source)&&!item.hidden&&
      Number(item.year)===doc.year&&T.format(item)===format&&name(item.title)===name(doc.title)&&!T.upcoming(item)
    let local=known.find(checked)
    if(!local&&plot?.year===doc.year&&name(plot.title)===name(doc.title)&&/^[a-z0-9][a-z0-9._-]*$/.test(plot.slug))
      local={...meta,source:'jk',slug:plot.slug}
    if(!local&&live()&&knowledge&&globalThis.Catalog&&doc.title.length<=90&&!/[#=/?<>\\]/.test(doc.title)){
      let timer,expired=false
      const active=()=>!expired&&live()
      const timeout=new Promise(done=>{timer=setTimeout(()=>{expired=true;done([])},4200)})
      try{
        const target={...doc,synonyms:doc.aliases}
        const found=await Promise.race([timeout,NekoPlatforms.inCatalog([target],[],'',Catalog,active)])
        local=found.find(checked)
      }catch{}finally{expired=true;clearTimeout(timer)}
    }
    if(!live())return
    const picture=NekoFacts.artwork(doc.picture)
    // Una ficha reproducible puede traer metadatos vacíos. Conservar los de la edición verificada.
    const item=local?pack({...local,type:meta.type,year:meta.year,poster:local.poster||picture,
      runtime:local.runtime||meta.runtime,studio:local.studio||meta.studio,
      genres:list(local.genres).length?local.genres:meta.genres,
      themes:list(local.themes).length?local.themes:meta.themes}):
      {...meta,source:'index',slug:'ref-'+doc.id,image:picture}
    if(!local&&!NekoFacts.validIndex(item))return
    const evidence=list(hit?.labels).filter(x=>typeof x==='string'&&x.length<=45).slice(0,3)
    const reason=[Number.isInteger(doc.episodes)&&doc.episodes>0&&format==='series'?doc.episodes+(doc.episodes===1?' episodio':' episodios'):'',
      evidence.join(' · ')||list(doc.genres).slice(0,2).join(' · ')].filter(Boolean).join(' · ')
    return {item,reason}
  }
  async function resolve({text,format,guesses=[],routing,call,known,knowledge,pack,live,status}){
    const plan={intent:'identify',clues:text,query:'',format,genres:[],avoid:[],minutes:0}
    if(!live()||typeof text!=='string'||text.length>1000||T.privateMessage(text))return
    const year=yearOf(text)
    const signals=signalsOf(text)
    const empty=()=>({answer:clarification(format,year,signals),items:[],layout:'empty',plan})
    if(signals.length<2&&!year||signals.length<=2&&signals.every(w=>generic.has(w)))return empty()
    status('Contrastando las pistas con las fichas…')
    const proposals=list(guesses).filter(titleOK).slice(0,3)
    const stories=globalThis.NekoStories
    const [suggested,vectors]=await Promise.all([
      lookup(proposals,format,call,live),
      stories&&routing?.status!=='disabled'?stories.neighbors(text,call,live):[]
    ])
    if(!live())return
    const dense=vectors?.spanish||[],cross=vectors?.cross||[]
    // Candidatos por alias, año y edición. Una consulta difusa no confirma por sí sola un título.
    const suggestions=suggested.map((rows,i)=>rows.filter(d=>(!year||year===d.year)&&
        (d.exact||[d.title,...list(d.aliases)].some(alias=>name(alias)===name(proposals[i])))))
    const hits=candidates(text,format,year,signals,[...suggestions.flat().map(d=>d.id),...dense.map(d=>d.id),...cross.map(d=>d.id)])
    const names=[...new Set(hits.map(h=>h.title).filter(titleOK))].slice(0,8)
    const rows=await lookup(names,format,call,live)
    if(!live())return
    const options=verified([...suggestions,...rows],[...proposals,...names],proposals,hits,year,format)
    let chosen=choose(options,text,year,signals.length)
    let why='',mode=''
    const lead=chosen[0]
    const confident=lead&&(lead.hit.strong||lead.suggested&&lead.hit.hits>=2||lead.hit.hits>=4||chosen.length>1)
    const ai=routing?.status==='ok'&&routing.intent==='identify'&&routing.guessStatus!=='declined'
    if(stories&&cross.length&&!ai&&!confident){
      const supported=options.find(o=>cross.slice(0,3).some(c=>c.id===o.doc.id)&&o.hit.hits>=2&&o.hit.value>=8)
      const backup=supported||inflections(options,signals)
      if(backup)chosen=[backup]
    }
    if(stories&&ai&&(!confident||routing.fragment||!year&&lead&&sequel(lead.doc))){
      const matches=suggestions[0]?.some(doc=>dense.slice(0,4).some(d=>d.id===doc.id))
      const english=matches?[]:await stories.expand(text,format,year,call,live)
      if(!live())return
      const short=stories.shortlist({hits,suggestions,dense,cross,text,docs:inventory().docs,year,format,english:english||[]})
      // La coincidencia entre recuperación semántica y propuesta espontánea aporta
      // evidencia independiente del número de palabras literales de una traducción.
      if(short.length&&signals.some(w=>!generic.has(w))){
        status('Comparando las escenas con las historias candidatas…')
        const agreement=short.find(x=>x.agreement&&x.doc.slug)
        const verdict=english&&!agreement?await stories.judge({text,short,call,live,routing}):null
        if(!live())return
        const selection=stories.pick({short,verdict,lead,confident,year,text,size:signals.length})
        if(selection&&chosen.length<2){
          const id=selection.doc.id
          const option=options.find(o=>o.doc.id===id)
          const doc=option?.doc||suggestions.flat().find(d=>d.id===id)||
            (await lookup([selection.doc.title],format,call,live)).flat().find(d=>d.id===id)
          if(doc&&live()&&(!year||doc.year===year)){
            chosen=[option||{doc,hit:selection.hit,suggested:!!selection.proposal}]
            if(selection.english)routing.bilingual=true
            if(selection.cross)routing.cross=true
            if(verdict?.selected?.doc.id===id){
              mode='reviewed'
              why=stories.explanation(selection,verdict.reason,text)
            }else if(selection.agreement){
              mode='converged'
              if(agreement===selection&&english)why=await stories.describe({text,selection,call,live})
            }
            else if(selection.english)mode='translated'
          }
        }else if(!confident&&chosen.length<2)chosen=[]
      }
    }
    if(!live())return
    if(!chosen.length&&routing?.status!=='disabled'){
      const match=await recover({text,signals,format,year,dense,cross,stories,call,live})
      if(!live())return
      if(match){
        chosen=[match]
        if(routing)routing.cross=true
      }
    }
    if(routing?.status==='ok'){
      routing.match=mode||(chosen.some(x=>x.suggested)?'supported':chosen.length?'index':'uncertain')
      routing.vector=chosen.some(x=>dense.some(d=>d.id===x.doc.id))
    }
    const items=(await Promise.all(chosen.map(x=>card(x,known,knowledge,live,pack)))).filter(Boolean)
    if(!live())return
    if(!items.length)return empty()
    const first=items[0].item
    const label=item=>'«'+item.title+'» ('+item.year+')'
    const answer=items.length>1?'Suena a «'+first.title+'». Las pistas encajan tanto con la versión de '+first.year+' como con '+label(items[1].item)+'.':
      'Por tus pistas, podría ser '+label(first)+'.'
    return {plan,items,answer:why&&items.length===1?answer+' '+why:answer,layout:'search'}
  }
  globalThis.NekoIdentify=Object.freeze({resolve,description,follow,candidates,yearOf})
})()
