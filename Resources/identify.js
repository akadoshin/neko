;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste
  const policy=globalThis.NekoMikaPolicy??require('./mika-policy.js')
  const list=v=>Array.isArray(v)?v:[]
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  const name=s=>NekoPlatforms.name(s).key
  // Discard words in the request that do not describe the work.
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
    'herman hermano hermana hermanos hermanas siblings brothers sisters',
    'alquimia alquimista alquimistas alchemists alchemy alquimias',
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
  // Never expand a real index word. A single edit is admissible only when
  // all matching spellings point to the same concept.
  function queryStem(word){
    const term=stem(word)
    if(word.length<6||word.length>24||variants.has(word)||inventory().postings.has(term))return term
    const matches=new Set()
    for(const [form,concept] of variants){
      if(Math.abs(word.length-form.length)>1)continue
      let i=0
      while(i<word.length&&word[i]===form[i])i++
      const edit=word.length===form.length?word.slice(i+1)===form.slice(i+1)||
        word[i]===form[i+1]&&word[i+1]===form[i]&&word.slice(i+2)===form.slice(i+2):
        word.length>form.length?word.slice(i+1)===form.slice(i):word.slice(i)===form.slice(i+1)
      if(edit)matches.add(concept)
      if(matches.size>1)return term
    }
    return matches.size?[...matches][0]:term
  }
  const useful=w=>w.length>=4&&!boiler.has(w)&&!/^\d+$/.test(w)
  const colors=new Set(['azul','verde','negro','rosa','naranja','rojo','rubio','blanco'])
  const generic=new Set([...colors,...('herman familia pelo alto bajo largo amigo poder magia magico magica adolescente batalla pelea pelean fuerte guapo pirata espada mago amor ninja').split(' ')])
  function signalsOf(text){
    const q=fold(text).replace(/\bte suena\b/g,' ')
    const terms=new Set()
    for(const token of q.matchAll(/[a-z0-9]+/g)){
      if(useful(token[0])&&!globalThis.NekoClues?.excluded(q,token.index))terms.add(queryStem(token[0]))
    }
    // Hair color counts as a single visual clue.
    if(terms.has('pelo')&&[...terms].some(t=>colors.has(t)))terms.delete('pelo')
    return [...terms]
  }
  let plots
  function inventory(){
    if(plots)return plots
    const docs=new Map(),postings=new Map()
    for(const [id,title,year,kind,slug,text] of globalThis.NekoPlotWords?.()||[]){
      docs.set(id,{id,title,year,kind,slug,words:text.split(' ')})
      // The projection stores an ordered set without query syntax.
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
  // The snapshot is public. Never index the user's library or a conversation.
  // Require alias overlap and a matching studio before borrowing plot evidence
  // from a film for another edition with the same name.
  let publicIndex
  function evidenceIndex(){
    if(publicIndex)return publicIndex
    const source=globalThis.NekoExploreIndex
    if(!source||!globalThis.NekoPlotWords)return
    const editions=new Map(),titles=new Map(),byID=new Map()
    const {docs,postings}=inventory()
    const catalog=new Map(source.rows().map(item=>[item.slug,item]))
    const links=new Map()
    for(const doc of docs.values()){
      // Some indexed movies and older series have a verified plot and path,
      // but no record in the smaller Explore snapshot.
      if(!catalog.has(doc.slug)&&/^[a-z0-9][a-z0-9._-]{0,155}$/.test(doc.slug)){
        catalog.set(doc.slug,{source:'jk',slug:doc.slug,title:doc.title,year:String(doc.year),
          type:doc.kind==='movie'?'Película':'Serie'})
      }
      links.set(doc.slug,doc)
    }
    for(const item of catalog.values()){
      if(item.source!=='jk'||!T.allowed(item)||!NekoPlatforms.safe(item)||item.hidden||T.upcoming(item))continue
      const aliases=[item.title,...list(item.aliases)]
      const words=new Set(fold(aliases.join(' ')).split(' ').filter(useful))
      const root=fold(item.title.replace(/\s*\((?:Movie|Film|OVA)\)$/i,'')).replace(/ /g,'')
      const record={item,words,root,aliases}
      if(!editions.has(root))editions.set(root,[])
      editions.get(root).push(record)
      for(const w of words)if(postings.has(w))titles.set(w,(titles.get(w)||0)+1)
      const doc=links.get(item.slug)
      if(doc&&+item.year===doc.year&&T.format(item)===doc.kind&&
        (item.title===doc.title||aliases.some(t=>name(t)===name(doc.title))))byID.set(doc.id,record)
    }
    publicIndex={editions,titles,byID,postings}
    return publicIndex
  }

  function titleHint(text){
    const q=fold(text)
    const pattern=/\b(?:se (?:llama|llamaba|titula|titulaba)|(?:titulo|nombre) (?:era|es|tenia)|emp(?:ieza|ezaba) (?:por|con)|(?:title|name) (?:was|is|had)|called|start(?:s|ed) with)\s+(?:(?:algo como|algo de|something like|el|la|the) )?([a-z]{4,24})\b/g
    let hint=''
    for(const m of q.matchAll(pattern)){
      if(useful(m[1])&&!generic.has(m[1])&&!globalThis.NekoClues?.excluded(q,m.index))hint=m[1]
    }
    return hint
  }
  // A title fragment is only a tie-breaker for independently matching plots.
  function prefixMatch(hint,word){
    if(word.startsWith(hint))return true
    if(hint[0]!==word[0]||hint.length>word.length+1)return false
    let i=1
    while(i<hint.length&&hint[i]===word[i])i++
    return word.slice(i+1).startsWith(hint.slice(i))||word.slice(i).startsWith(hint.slice(i+1))||
      word.slice(i+1).startsWith(hint.slice(i+1))||
      hint[i]===word[i+1]&&hint[i+1]===word[i]&&word.slice(i+2).startsWith(hint.slice(i+2))
  }
  function evidenceEdition(entry,index,format,year){
    const fits=({item})=>(!year||+item.year===year)&&(format==='any'||T.format(item)===format||
      format==='series'&&T.format(item)==='special'&&Number(item.total)>1)
    if(fits(entry))return entry
    if(entry.root.length<5||!entry.item.studio)return
    const siblings=index.editions.get(entry.root).filter(other=>fits(other)&&other.item.studio===entry.item.studio&&
      T.format(other.item)!==T.format(entry.item)&&other.aliases.some(a=>name(a)===entry.root)&&
      entry.aliases.some(a=>name(a)===entry.root))
    if(siblings.length===1)return siblings[0]
  }
  async function semanticCandidates(text,call,live){
    const vectors=await globalThis.NekoStories?.neighbors?.(text,call,live)
    return new Set([vectors?.spanish?.[0]?.id,vectors?.cross?.[0]?.id].filter(Boolean))
  }
  // A shared spelling can bridge two public synopsis indexes, but an ID alone
  // cannot. Check the work and edition before using either plot as evidence.
  let pairedPlots
  function bilingualIndex(){
    if(!pairedPlots){
      const records=new Map(),frequency=new Map()
      const english=new Map(globalThis.NekoStoryTerms?.()||[])
      const {docs,postings}=inventory()
      for(const [key,title,year,kind] of globalThis.NekoStoryTags?.()||[]){
        const source=docs.get(key)
        if(!source||source.year!==year||source.kind!==kind||source.title!==title||!english.has(key))continue
        const text=english.get(key)
        records.set(key,text)
        // The source already contains an ordered set of unique plot words.
        for(const word of text.split(' '))if(postings.has(word))frequency.set(word,(frequency.get(word)||0)+1)
      }
      pairedPlots={records,frequency}
    }
    return pairedPlots
  }
  const positiveWords=q=>[...q.matchAll(/[a-z0-9]+/g)].filter(m=>!globalThis.NekoClues?.excluded(q,m.index)).map(m=>m[0])
  function characterRoles(words){
    return characters.filter(group=>words.some(w=>group.has(w)))
  }
  // Translation can leave just one literal clue in a synopsis. It must be
  // rare, independent of the character, and present in both plot projections.
  // Offer a single unambiguous candidate to the provider, never an answer.
  function pairedEvidence(q,index,hits,rare,format,year,rejected,negated){
    if(!rare.length||!globalThis.NekoStoryTerms||!globalThis.NekoStoryTags)return
    const words=positiveWords(q),roles=characterRoles(words)
    if(roles.length!==1)return
    const role=roles[0]
    let candidate
    for(const hit of hits){
      const entry=index.byID.get(hit.id)
      if(!entry||rejected.includes(editionKey(entry.item))||negated.some(w=>entry.words.has(w)))continue
      if(evidenceEdition(entry,index,format,year)!==entry||!hit.words.some(w=>role.has(w)))continue
      const matched=rare.filter(w=>!role.has(w)&&words.includes(w)&&hit.words.includes(w))
      if(!matched.length)continue
      const {records,frequency}=bilingualIndex()
      const other=records.get(hit.id)?.split(' ')
      if(!other?.some(w=>role.has(w)||role.has(w.replace(/s$/,''))))continue
      const shared=matched.filter(w=>other.includes(w)&&frequency.get(w)<=records.size*.01)
      if(!shared.length)continue
      if(candidate)return
      candidate=publicRecord(index,entry,entry,hit,shared)
    }
    return candidate
  }
  function publicRecord(index,entry,edition,hit,matched,anchor){
    const alias=anchor&&entry.aliases.find(t=>fold(t).split(' ').includes(anchor)&&titleOK(t))
    // Keep the canonical index spelling even if only punctuation differs.
    const item=edition===entry&&!edition.aliases.includes(hit.title)&&titleOK(hit.title)?
      {...edition.item,aliases:[...list(edition.item.aliases),hit.title]}:edition.item
    const canonical=edition===entry&&name(hit.title)!==name(item.title)&&titleOK(hit.title)&&hit.title
    const alternate=canonical||edition.aliases.slice(1).find(t=>/^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u.test(t)&&titleOK(t)&&name(t)!==name(item.title))

    // Send only words found in public metadata, never user wording. Keep
    // the related film's alternate title separate from this edition's aliases.
    const labels=[item.type,alternate&&'Same work, alternate title '+alternate]
    if(alias&&alias!==alternate&&alias!==item.title)labels.push((entry===edition?'Alias ':'Related adaptation ')+alias)
    // An alias alone can look like another adaptation to a model. Name
    // the relationship and include distinctive terms from the actual plot.
    const frequency=w=>index.postings.get(stem(w))?.length||Infinity
    const terms=hit.words.filter(w=>useful(w)&&!generic.has(stem(w))&&frequency(w)<inventory().docs.size*.05)
      .sort((a,b)=>Number(matched.includes(stem(b)))-Number(matched.includes(stem(a)))||frequency(a)-frequency(b)).slice(0,6)
    if(terms.length)labels.push((edition===entry?'Synopsis keywords ':'Related adaptation keywords ')+terms.join(', '))
    const summary=labels.filter(Boolean).join(' · ')
    return {item:{...item,summary},reason:alternate?uiText('También se conoce como ')+alternate:''}
  }
  async function evidence({text,format='any',live=()=>true,rejected=[],call}){
    if(!live()||typeof text!=='string'||!text.trim()||text.length>1000||T.privateMessage(text))return []
    const hint=titleHint(text),q=fold(text)
    const negated=[...q.matchAll(/[a-z0-9]+/g)].filter(m=>useful(m[0])&&globalThis.NekoClues?.excluded(q,m.index)).map(m=>m[0])
    if(format==='any')format=T.identificationFormat(text)
    const signals=signalsOf(text).filter(w=>w!==stem(hint))
    if(!signals.length||signals.every(w=>generic.has(w))||signals.length<2&&!hint)return []
    if(!publicIndex){
      // Leave a paint opportunity between preparing each public index.
      inventory()
      await new Promise(done=>setTimeout(done,0))
      if(!live())return []
    }
    const index=evidenceIndex()
    if(!index)return []
    const year=yearOf(text),rows=new Map()
    // A literal clue needs to distinguish about one percent of plots or fewer.
    const rare=signals.filter(w=>!generic.has(w)&&(index.postings.get(w)?.length||Infinity)<=inventory().docs.size*.01)
    const hits=lexical(signals,'any',0)
    for(const hit of hits){
      const entry=index.byID.get(hit.id)
      if(!entry||negated.some(w=>entry.words.has(w)))continue
      const matched=rare.filter(w=>hit.words.some(token=>stem(token)===w))
      if(!matched.length)continue
      const anchor=matched.find(w=>hit.words.includes(w)&&entry.words.has(w)&&
        index.titles.get(w)===1&&index.postings.get(w).length===1)
      const fragment=!!hint&&[...entry.words].some(w=>prefixMatch(hint,w))
      if(!anchor&&!fragment&&hit.n<2)continue
      const edition=evidenceEdition(entry,index,format,year)
      if(!edition||rejected.includes(editionKey(edition.item)))continue
      // Rank evidence by document frequency. Give a matched title term
      // the same weight as its occurrence in the synopsis.
      const titleTerms=new Set(matched.filter(w=>entry.words.has(w)))
      if(fragment)titleTerms.add(hint)
      const weight=hit.total+[...titleTerms].reduce((sum,w)=>sum+Math.log(1+index.byID.size/(index.titles.get(w)||1)),0)
      const previous=rows.get(edition.item.slug)
      if(previous?.weight>=weight)continue
      const row=publicRecord(index,entry,edition,hit,matched,anchor)
      rows.set(row.item.slug,{...row,weight})
    }
    if(!live())return []
    if(!rows.size&&call&&!hint&&globalThis.NekoStories?.neighbors){
      // Consult the same two local encoders for every language. A nearest
      // neighbor is evidence only with independent topic or plot support.
      const ids=await semanticCandidates(text,call,live)
      if(!live())return []
      const topics=ids.size&&globalThis.NekoClues?.select(text,format,year,[...ids])||[]
      for(const id of ids){
        const entry=index.byID.get(id)
        if(!entry||rejected.includes(editionKey(entry.item))||negated.some(w=>entry.words.has(w)))continue
        if(evidenceEdition(entry,index,format,year)!==entry)continue
        const hit=inventory().docs.get(id)
        const matched=rare.filter(w=>hit.words.some(t=>stem(t)===w))
        const tags=topics.find(t=>t.id===id)?.labels||[]
        if(!matched.length&&!tags.length)continue
        const row=publicRecord(index,entry,entry,hit,matched)
        if(tags.length)row.item.summary+=' · Catalog themes '+tags.join(', ')
        rows.set(row.item.slug,{...row,weight:matched.length+tags.length})
      }
    }
    if(!rows.size&&!hint){
      const paired=pairedEvidence(q,index,hits,rare,format,year,rejected,negated)
      if(paired)return [paired]
    }
    const ranked=[...rows.values()].sort((a,b)=>b.weight-a.weight)
    // The transport accepts four records. A series, remake or sequel
    // competes under the same rules as any other result.
    return ranked.slice(0,4).map(({item,reason})=>({item,reason}))
  }
  // Keep memory local to one contiguous title search. Never use the previous
  // answer as evidence. Persisted plans, like messages, are untrusted.
  const rejection=/^(?:no (?:era|es) (?:es[ae]|est[ea]|ningun[ao]|es[ao]s)|esa no|ese no|not (?:that|this) one|neither(?: of (?:those|them))?|it (?:wasn t|isn t|was not|is not) that one)\b/
  const editionKey=item=>titleKey(item.title)+'/'+item.year
  function exclusions(message,previous){
    const keys=list(previous?.plan?.rejected).filter(k=>typeof k==='string'&&/^[\p{L}\p{N}]{1,128}\/\d{4}$/u.test(k))
    const q=fold(message)
    if(rejection.test(q)&&(previous.items?.length===1||/\b(?:neither|ningun[ao]|es[ao]s)\b/.test(q))){
      for(const row of list(previous.items))if(row?.item?.title&&row.item.year)keys.push(editionKey(row.item))
    }
    return [...new Set(keys)].slice(-6)
  }
  function follow(message,previous){
    const prior=previous?.plan?.clues
    if(previous?.route!=='identify'||previous.transient||previous.routing?.redacted||previous.plan?.profileOnly||
       typeof prior!=='string'||!prior.trim()||prior.length>1000||T.privateMessage(prior)||T.privateMessage(message)||
       prior.split(' · ').some(s=>policy.personal(policy.clue(s))||policy.block(s))||
       list(previous.items).some(r=>r?.item?.hidden||r?.item?.source==='local'))return ''
    const q=fold(message)
    if(!q||/^(?:busca|dame|recomienda|compara|guarda|muestra|algo como|no guardes|find|search|recommend|compare|save|show me|tell me about|what about|forget|olvida|cambiando de tema|otra (?:serie|pelicula)|another (?:show|anime))\b/.test(q)||
       /\b(?:cuant\w*|de que trata|episodios|capitulos|nota|calificacion|mis gustos|puntuacion|la segunda|la primera|mi lista|mi perfil|my list|my profile|how many|what is it about|rating|episodes)\b/.test(q))return ''
    if(rejection.test(q))return prior
    const detail=q.replace(/^(?:(?:no|pero|y|tambien|ademas|but|also|nope|and) )+/,'')
    if(/^(?:otra pista|otra cosa que recuerdo|another clue|one more clue|i remember|recuerdo que|me acuerdo de|la de (?:19|20)\d\d|the (?:19|20)\d\d one|uno (?:de ellos |de los dos )?(?:era|tenia)|el prota\w*|se trataba de|tenia|aparecia|habia|llevaba|vestia|era de|eran (?:dos|tres)|they (?:had|were|lived)|he (?:had|wore)|she (?:had|wore))\b/.test(detail)||
       /^(?:(?:creo|me parece|diria|i think|maybe|tal vez|quizas)(?: que)? )?(?:(?:el )?(?:nombre|titulo) |(?:the |its )?(?:name|title) )?(?:se llama(?:ba)?|era algo|sonaba|suena|comienza|comenzaba|empieza|empezaba|terminaba|incluia|decia|it (?:was|is) (?:called|named|something|about|like)|sounds like|sounded like|start(?:s|ed) with|begins? with|had the word)\b/.test(detail))return prior
    if(!previous.items?.length&&!T.identify(message)&&!/\b(?:hola|gracias|hello|thanks|siguiente|continuar|ver otra|seguir viendo)\b/.test(q)&&
       !/^(?:que|donde|como|por que|cual|quien|necesito|quiero|alguna?|what|where|when|why|who|how|can you)\b/.test(q))return prior
    return ''
  }
  function description(message,previous){
    const earlier=follow(message,previous)
    if(!earlier)return message
    // Keep the initial premise and the latest correction across short turns.
    const parts=earlier.split(' · ')
    return [parts[0],...parts.slice(1).slice(-2),message].map((part,i,all)=>
      part.slice(0,i===all.length-1?420:Math.floor(560/(all.length-1)))).join(' · ')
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
  // Compare inflected forms only if exact search fell short.
  // Require several distinct stems to avoid matching common suffixes.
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
    if(year)return uiText('No pude confirmar un estreno de ')+year+uiText('. ¿Recuerdas otra pista o ese fue el año en que la viste?')
    if(signals.some(s=>s==='pelo'||colors.has(s)))return uiText('¿Recuerdas otra pista además del aspecto del personaje? Por ejemplo, qué hacía o qué objeto llevaba.')
    if(signals.length>=6)return uiText('No logré relacionar esos detalles con un título. ¿Recuerdas otra pista, como el nombre de algún personaje?')
    if(format==='movie')return uiText('¿Recuerdas otra pista de la película? Cuéntame qué pasaba en una escena o cómo era el lugar.')
    return uiText('¿Recuerdas otra pista? Puede ser el poder de un personaje, un objeto especial o una escena. Así puedo acotar la búsqueda.')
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
        // A hypothesis carries less weight than a highly distinctive word in the synopsis.
        // The index query already checked the year and format.
        const score=hit.value+(suggested?3:0)-penalty
        options.set(doc.id,{doc,hit,suggested,score})
      }
    })
    return [...options.values()].sort((a,b)=>b.score-a.score||a.doc.year-b.doc.year)
  }
  // Verify locally, regardless of who suggested the title.
  function corroborates({hit:h,suggested},size){
    const coverage=(h.hits+h.labels.length)/Math.max(1,size)
    if(size>=6&&coverage<(suggested ? .25 : .54))return false
    if(h.strong)return true
    // The model can rank independently supported results. A lone uncommon
    // word occurs in unrelated stories and cannot confirm the model's guess.
    if(suggested)return h.value>=2.3&&h.hits+h.labels.length>=2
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
    // Assess confidence in the story before selecting the first installment.
    const leader=top,group=collection(top.doc)
    // Sequels often repeat the original premise.
    if(!year&&sequel(top.doc)&&!/\b(?:temporada|season|parte|cour)\b/.test(fold(text))){
      top=supported.find(x=>!sequel(x.doc)&&collection(x.doc)===group&&x.doc.year<top.doc.year&&
        T.format(x.doc)===T.format(top.doc)&&(x.suggested||x.hit.strong||x.hit.hits>=top.hit.hits||x.hit.hits>=2&&x.hit.labels.length>0))||top
    }
    const alternate=supported.find(x=>x!==top&&sameAdaptationGroup(top.doc,x.doc)&&
      (x.hit.strong||x.suggested||x.hit.hits>=2))
    if(alternate)return [top,alternate].sort((a,b)=>a.doc.year-b.doc.year)
    if(top.suggested||top.hit.strong)return [top]
    // When different stories have similarly weak matches, ask for another clue.
    const rival=supported.find(x=>collection(x.doc)!==group)
    const lead=leader.score-(rival?.score||0)
    if(!year&&rival&&lead<1.4&&leader.hit.hits<=rival.hit.hits&&leader.hit.labels.length<=rival.hit.labels.length)return []
    if(size>=6&&leader.hit.hits<=3&&leader.hit.labels.length<2&&(leader.hit.hits<3||!leader.hit.labels.length||lead<5))return []
    return [top]
  }
  // Character terms are too common to use on their own in a search.
  // They can support a rare clue that the multilingual index also retrieved.
  // This works even if the Spanish model is unavailable on iOS.
  const characters=[
    'nina chica muchacha muchachita pelada jovencita girl schoolgirl',
    'nino chico muchacho muchachito pelado pelao boy schoolboy',
    'mujer senora woman','hombre senor man'
  ].map(group=>new Set(group.split(' ')))
  async function recover({text,signals,format,year,dense,cross,stories,call,live}){
    if(!stories||!cross.length||signals.length<3||signals.length>12||!live())return
    const q=fold(text)
    const words=positiveWords(q),roles=characterRoles(words)
    // Try again without question phrases or filler words. Do not add scores
    // across models or break ties using title popularity.
    const compact=[...new Set(words.filter(w=>useful(w)&&signals.includes(stem(w))))].join(' ')
    const reduced=compact&&compact!==q?await stories.neighbors(compact,call,live):null
    if(!live())return
    const primary=new Set(cross.map(r=>r.id))
    const secondary=new Set((reduced?.cross||[]).slice(0,12).map(r=>r.id))
    const spanish=new Set(dense.slice(0,5).map(r=>r.id))
    // Introductory wording can crowd the relevant entry out of the first
    // query. Cross-check IDs before trimming the list of titles.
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
    // A playable entry can lack metadata. Keep the verified edition’s metadata.
    const item=local?pack({...local,type:meta.type,year:meta.year,poster:local.poster||picture,
      runtime:local.runtime||meta.runtime,studio:local.studio||meta.studio,
      genres:list(local.genres).length?local.genres:meta.genres,
      themes:list(local.themes).length?local.themes:meta.themes}):
      {...meta,source:'index',slug:'ref-'+doc.id,image:picture}
    if(!local&&!NekoFacts.validIndex(item))return
    const evidence=list(hit?.labels).filter(x=>typeof x==='string'&&x.length<=45).slice(0,3)
    const reason=[Number.isInteger(doc.episodes)&&doc.episodes>0&&format==='series'?doc.episodes+(doc.episodes===1?uiText(' episodio'):uiText(' episodios')):'',
      evidence.join(' · ')||list(doc.genres).slice(0,2).join(' · ')].filter(Boolean).join(' · ')
    return {item,reason}
  }
  const titleKey=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  function aliases(doc){
    const keys=[doc.title,...list(doc.aliases),...list(doc.synonyms)].filter(titleOK).flatMap(title=>{
      const base=title.replace(/\s*\((?:19\d\d|20\d\d)\)$/i,'')
      return [titleKey(title),titleKey(base)]
    })
    return new Set(keys.filter(Boolean))
  }
  // Keep the corroborating aliases until the decision is made. pack() removes
  // them from persisted cards, and model-supplied names are never a source.
  function aligned(keys,proposals){
    return proposals.length>0&&proposals.every(t=>titleOK(t)&&keys.has(titleKey(t)))
  }
  // The server has already validated the provider receipt. The catalog can
  // verify a nominated work or withhold it, never nominate another one.
  function namesWork(line,keys){
    const words=String(line).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
    for(let i=0;i<words.length;i++){
      let token=''
      for(let j=i;j<words.length&&token.length<=128;j++){
        token+=words[j]
        if(keys.has(token))return true
      }
    }
    return false
  }
  async function dialogue({plan,routing,guesses,reply,evidence,rejected,year,signals,live,call,known,knowledge,pack,status}){
    const {clues:text,format}=plan
    const stop=()=>{
      routing.answerSource='catalog'
      routing.match='unverified'
      return {answer:uiText('Neko no pudo verificar la coincidencia en el catálogo. Puedes añadir otra pista.'),items:[],layout:'empty',plan}
    }
    if(!globalThis.NekoMika?.record(routing)?.managed||routing.redacted||typeof reply!=='string'||!reply.trim())return stop()
    if(routing.intent==='clarify'&&!guesses.length){
      routing.answerSource='provider'
      routing.match='uncertain'
      return {answer:reply,items:[],layout:'empty',plan}
    }
    if(routing.intent!=='identify'||!guesses.length||!guesses.every(titleOK))return stop()
    const matches=doc=>{
      if(!doc||rejected.includes(editionKey(doc))||year&&Number(doc.year)!==year)return false
      const keys=aliases(doc)
      return aligned(keys,guesses)&&namesWork(reply,keys)
    }
    const selected=list(evidence).filter(({item})=>item?.source==='jk'&&
      T.allowed(item)&&NekoPlatforms.safe(item)&&!item.hidden&&!T.upcoming(item)&&
      (format==='any'||T.format(item)===format||format==='series'&&T.format(item)==='special'&&+item.total>1)&&matches(item))
    if(selected.length>1)return stop()
    let row
    if(selected.length){
      const {summary,...item}=selected[0].item
      row={item:pack(item),reason:selected[0].reason}
    }else{
      // The provider can suggest a work outside the shortlist. Look up only
      // its proposed names and check independently indexed plot evidence.
      status(uiText('Contrastando las pistas con las fichas…'),'search')
      const records=await lookup(guesses,format,call,live)
      if(!live())return
      const docs=new Map(records.flat().filter(matches).map(doc=>[doc.id,doc]))
      if(!docs.size)return stop()
      const hits=candidates(text,format,year,signals,[...docs.keys()])
      const relevant=hits.filter(hit=>docs.has(hit.id))
      let verified=relevant.filter(hit=>corroborates({hit,suggested:true},signals.length))
      if(!verified.length&&relevant.length){
        const nearby=await semanticCandidates(text,call,live)
        if(!live())return
        verified=relevant.filter(hit=>nearby.has(hit.id)&&(hit.hits||hit.labels.length))
      }
      if(verified.length!==1)return stop()
      const [hit]=verified
      row=await card({doc:docs.get(hit.id),hit},known,knowledge,live,pack)
      if(!live())return
      if(!row)return stop()
    }
    routing.answerSource='provider'
    routing.match='supported'
    return {plan,items:[row],answer:reply,layout:'search'}
  }
  // Disconnected catalog search is deliberately separate from managed chat.
  function catalogAnswer(items,plan,why){
    const first=items[0].item
    const label=item=>'«'+item.title+'» ('+item.year+')'
    const local=items.length>1?uiText('Suena a «')+first.title+uiText('». Las pistas encajan tanto con la versión de ')+first.year+uiText(' como con ')+label(items[1].item)+'.':
      uiText('Por tus pistas, podría ser ')+label(first)+'.'
    return {plan,items,answer:why&&items.length===1?local+' '+why:local,layout:'search'}
  }
  async function resolve({text,format,guesses=[],routing,call,known,knowledge,pack,live,status,evidence=[],reply,rejected=[]}){
    const plan={intent:'identify',clues:text,query:'',format,genres:[],avoid:[],minutes:0}
    if(rejected.length)plan.rejected=rejected
    if(!live()||typeof text!=='string'||text.length>1000||T.privateMessage(text))return
    const year=yearOf(text)
    const signals=signalsOf(text)
    if(routing?.status==='dialogue'){
      return dialogue({plan,routing,guesses,reply,evidence,rejected,year,signals,live,call,known,knowledge,pack,status})
    }
    const empty=()=>({answer:clarification(format,year,signals),items:[],layout:'empty',plan})
    if(signals.length<2&&!year||signals.length<=2&&signals.every(w=>generic.has(w)))return empty()
    status(uiText('Contrastando las pistas con las fichas…'),'search')
    const proposals=list(guesses).filter(titleOK).slice(0,3)
    const stories=globalThis.NekoStories
    const [suggested,vectors]=await Promise.all([
      lookup(proposals,format,call,live),
      stories&&routing?.status!=='disabled'?stories.neighbors(text,call,live):[]
    ])
    if(!live())return
    const dense=vectors?.spanish||[],cross=vectors?.cross||[]
    // Match candidates by alias, year, and edition. A fuzzy match alone cannot confirm a title.
    const suggestions=suggested.map((rows,i)=>rows.filter(d=>(!year||year===d.year)&&
        (d.exact||[d.title,...list(d.aliases)].some(alias=>name(alias)===name(proposals[i])))))
    const hits=candidates(text,format,year,signals,[...suggestions.flat().map(d=>d.id),...dense.map(d=>d.id),...cross.map(d=>d.id)])
    const names=[...new Set(hits.map(h=>h.title).filter(titleOK))].slice(0,8)
    const rows=await lookup(names,format,call,live)
    if(!live())return
    const options=verified([...suggestions,...rows],[...proposals,...names],proposals,hits,year,format)
    let chosen=choose(options.filter(o=>!rejected.includes(editionKey(o.doc))),text,year,signals.length)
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
      // Agreement between semantic retrieval and an independent suggestion
      // adds evidence regardless of how many words match a translation verbatim.
      if(short.length&&signals.some(w=>!generic.has(w))){
        status(uiText('Comparando las escenas con las historias candidatas…'))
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
    chosen=chosen.filter(o=>!rejected.includes(editionKey(o.doc)))
    const items=(await Promise.all(chosen.map(row=>card(row,known,knowledge,live,pack)))).filter(Boolean)
    if(!live())return
    return items.length?catalogAnswer(items,plan,why):empty()
  }
  globalThis.NekoIdentify=Object.freeze({resolve,description,follow,exclusions,candidates,evidence,yearOf})
})()
