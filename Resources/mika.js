;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste
  const intents=['facts','ratings','recommend','taste','saved','continue','search','similar','compare','chat','help','clarify','analysis','identify']
  const providers=['openai','anthropic']
  const supportsAnalysis=new Set(['chat','focus','compare','recommend','related','ratings','similar'])
  const publicItem=item=>T.allowed(item)&&!item.hidden&&item.source!=='local'
  const list=x=>Array.isArray(x)?x:[]
  const text=(s,n=160)=>typeof s==='string'?s.trim().slice(0,n).trimEnd():''
  const folded=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!,.:]/g,' ').replace(/\s+/g,' ').trim()
  const safe=(s,n)=>text(s,n)&&!T.privateMessage(s)&&!/[<>@]|https?:\/\/|www\.|(?:^|\s)sk-[\w-]+/i.test(s)?text(s,n):''
  function record(raw){
    if(!raw||!['ok','declined','disabled','unavailable','failed','episode'].includes(raw.status))return
    const r={status:raw.status}
    if(raw.status==='disabled')return r
    if(raw.status==='declined'){
      if(!/^[a-f0-9-]{36}$/i.test(raw.id)||!Number.isFinite(raw.ms))return
      return {status:'declined',id:raw.id,ms:Math.max(0,Math.round(raw.ms)),used:'apple'}
    }
    if(raw.status==='ok'){
      if(!intents.includes(raw.intent)||!['apple',...providers].includes(raw.model)||
          !['direct','deep'].includes(raw.reasoning)||!/^[a-f0-9-]{36}$/i.test(raw.id)||!Number.isFinite(raw.ms))return
      Object.assign(r,{id:raw.id,intent:raw.intent,model:raw.model,reasoning:raw.reasoning,ms:Math.max(0,Math.round(raw.ms)),used:'apple'})
    }
    if(r.intent==='identify'){
      if(raw.fragment)r.fragment=true
      if(raw.bilingual)r.bilingual=true
      if(raw.cross)r.cross=true
      if(['reviewed','converged','translated','supported','index','uncertain'].includes(raw.match))r.match=raw.match
      if(raw.vector===true)r.vector=true
    }
    if(r.intent==='identify'&&['ok','ambiguous','empty','declined'].includes(raw.guessStatus))r.guessStatus=raw.guessStatus
    if(providers.includes(raw.used)&&/^(?:gpt-|claude-)[a-z0-9.-]{2,64}$/i.test(raw.version)){
      Object.assign(r,{used:raw.used,version:raw.version,cached:raw.cached===true,managed:raw.managed===true})
    }
    if(knownCode(raw.cloud))r.cloud=raw.cloud
    return r
  }
  function clues(message,local,rows){
    const q=folded(message)
    const personal=['continue','saved','taste'].includes(local.intent)&&
      /\b(?:retomar|continuar|seguir viendo|donde (?:me )?quede|mi lista|guardad[oa]s?|guarde|mi biblioteca|(?:estaba|estoy) viendo|a medias|donde iba|generos veo|mis (?:gustos|preferencias)|me gustan|mi perfil)\b/.test(q)
    const explain=/^(?:(?:oye )?mika )?(?:que (?:diferencia|significa|es (?:un|una|el|la) |son (?:las?|los?) |simboliza|representa|interpretacion)|cual es la diferencia|en que se diferencia|como (?:interpretas|entiendes|se explica|distinguir|diferenciar)|por que (?:crees|piensas|consideras)|explica(?:me)? |analiza (?:el |la |los |las )|interpret[ea] )/.test(q)&&
      !/\b(?:episodios?|capitulos?|nota|puntaje|puntuacion|calificacion|minutos?|duracion|estreno|primera|segunda|tercera|cuarta|mi perfil|mis gustos)\b/.test(q)
    const greeting=/^(?:hola|buenas|gracias|ayuda|buenas noches|buenos dias)(?: mika)?$/.test(q)
    const referring=/\b(?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]) opcion\b/.test(q)||rows.length>0&&/\b(?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]|es[ae]s?|estas|estos|ambas|ambos|opciones)\b/.test(q)
    const thematic=/\b(?:hipotesis|simbolism\w*|narrativ\w*|metafora\w*|subtexto|interpretacion\w*|analiza a fondo)\b/.test(q)
    const namedPart=/\b(?:como se llama(?:ba)?|cual (?:es|era) el nombre del?|quien (?:es|era)) (?:el |la |los |las )?(?:protagonista|personaje|villan[oa]|antagonista|amig[oa]|perro|gato|mascota|herman[oa]|madre|padre|papa|mama|hij[oa]|maestr[oa]|poder|habilidad|mentor|rival|lider|companer[oa])s?\b/.test(q)
    const choice=/^(?:mika )?(?:explicame|cuentame|hablame de) (?:la|el) (?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao])(?: opcion| titulo| serie| pelicula)?$/.test(q)
    // A request for viewing options is explicit even when the topic also sounds like a plot clue.
    const choosing=local.intent==='recommend'&&!local.query&&
      /\b(?:que|cual(?:es)?) (?:animes? |series? |peliculas? |pelis? |historias? )?(?:puedo|podemos|podria(?:mos)?|deberia(?:mos)?) (?:ver|mirar)\b|\b(?:recomiend\w*|sugier\w*|dame opciones|que hay para ver|quiero ver)\b/.test(q)
    return {personal,explain:!choice&&(explain||thematic||namedPart),greeting,referring,choosing}
  }
  // Extracted filters cannot distinguish a scene description from a recommendation request.
  // The model resolves this ambiguity without receiving preferences, history, or previous titles.
  function ambiguous(message,local,clues){
    if(clues.personal||clues.explain||clues.greeting||clues.choosing||local.minutes||local.minMinutes||local.impossible)return false
    const q=folded(message)
    if(/[«»“”"]/.test(message)||q.split(' ').length<4)return false
    if(local.intent==='similar')return !/^(?:algo |una? \w+ )?como\b|\b(?:similar|parecid\w*|al estilo de|me gusto)\b/.test(q)&&q.split(' como ')[0].split(' ').length>=6
    if(!['recommend','chat'].includes(local.intent)||local.query)return false
    if(/\b(?:recomiend\w*|sugier\w*|recomendacion\w*|sugerencias?|para ver|para mi|mis gustos|mi perfil|me apetece|tengo ganas de|me provoca|me siento|estoy de humor|me gustan|similares?|opciones|parecid\w* a|quiero ver|dame|muestrame|me gustaria|mis pendientes|mi lista|guarda\w*|agrega\w*|compara\w*|mejor valorad\w*)\b/.test(q))return false
    if(/^(?:animes|peliculas|series|pelis|historias|algo|solo|quiero|sin|ahora|quita|evita|busca|y (?:que|con|sin|solo|de|ahora)|con|de (?:menos|mas))\b/.test(q))return false
    if(/^(?:una? (?:serie|peli(?:cula)?|historia|anime) (?:con|de|sobre) |tienes (?:historias|series|peliculas|animes))/.test(q)&&q.split(' ').length<10)return false
    if(clues.referring&&/\b(?:primera?|primero|segunda?|segundo|tercer[ao]?|cuart[ao]|ultima?|ultimo|opcion|esa|ese|ambas)\b/.test(q))return false
    return true
  }
  function mentioned(message,known){
    const key=s=>folded(s).replace(/[^a-z0-9]+/g,' ').trim()
    const q=' '+key(message)+' '
    const titles=new Map()
    for(const item of known){
      if(!publicItem(item)||item.source==='index'||item.source==='official'||T.upcoming(item))continue
      const title=key(item.title)
      if(title.length<3)continue
      const end=title.split(' ').at(-1)
      const full=q.includes(' '+title+' ')
      const short=!full&&end.length>=5&&!['season','movie','final','series','special','online'].includes(end)&&q.includes(' '+end+' ')
      if(!full&&!short)continue
      const id=full?title:end
      const prior=titles.get(id)
      if(prior===false&&!full)continue
      if(!prior||(!prior.summary&&item.summary))titles.set(id,item)
      if(prior&&key(prior.title)!==title&&!full&&key(prior.title)!==id)titles.set(id,false)
    }
    const choices=[...titles].filter(([id,item])=>item&&![...titles.keys()].some(k=>k.length>id.length&&(' '+k+' ').includes(' '+id+' ')))
    return choices.sort(([a],[b])=>q.indexOf(' '+a+' ')-q.indexOf(' '+b+' ')).map(([,item])=>({item})).slice(0,3)
  }
  async function references({message,rows,clues,known,detail,browse,live,call}){
    if(!clues.explain||!live())return []
    let selected=mentioned(message,known())
    // Check unquoted mentions against the index before looking up
    // an entry. Never send free-form question text to the catalog.
    if(!selected.length&&!clues.referring&&call){
      const suffix=message.replace(/(?:[,]?\s+sin (?:spoilers?|destripar(?:me)? el final))?[?!. ]*$/i,'')
        .match(/(?:\ben\b|\bde\b)\s+([^«»"“”?!]{3,75})$/i)?.[1]?.trim()
      const candidate=suffix?.split(/\s+(?:en|de)\s+/i).at(-1)
      if(candidate&&safe(candidate,75)&&!/[#?=&/]/.test(candidate)&&!T.genre(candidate)){
        const docs=JSON.parse(await call('knowledge',JSON.stringify({op:'titles',text:candidate,format:'any',minutes:0,semantic:false})))
        if(!live())return []
        const exact=list(docs?.items).filter(d=>d.exact&&d.title&&safe(d.title,90))
        if(exact.length===1){
          const doc=exact[0]
          const same=x=>publicItem(x)&&!T.upcoming(x)&&folded(x.title)===folded(doc.title)&&(!x.year||!doc.year||Number(x.year)===doc.year)
          const item=known().find(same)||(await browse({q:doc.title})).find(same)
          if(item)selected=[{item}]
        }
      }
    }
    if(!selected.length&&clues.referring)selected=rows.filter(row=>publicItem(row.item)).slice(0,2)
    if(!selected.length){
      const literal=message.match(/[«"“]([^«»"“”]{3,75})[»"”]/)?.[1]
      if(literal&&safe(literal,75)&&!/[#?=&/]/.test(literal)){
        const exact=(await browse({q:literal})).filter(item=>publicItem(item)&&folded(item.title)===folded(literal))
        if(exact.length&&!exact.some(x=>x.year&&exact[0].year&&Number(x.year)!==Number(exact[0].year)))selected=[{item:exact[0]}]
      }
    }
    if(!live())return []
    return Promise.all(selected.map(async row=>({...row,item:await detail(row.item)||row.item})))
  }
  async function plan({call,live,status,state,message,previous,rows,hint,references=[],support=[]}){
    if(!state.assistantAI||!live())return {routing:{status:'disabled'},providers:[]}
    status(uiText('Entendiendo tu pregunta…'))
    const remote=state.assistantCloud===false?[]:await call('secondOpinion','providers').then(JSON.parse).catch(()=>[])
    const connected=providers.filter(p=>list(remote).includes(p))
    const fallback=status=>({routing:{status},providers:connected,remoteFallback:connected.length>0})
    if(!live()||!state.assistantAI)return fallback('disabled')
    if(globalThis.companionStatus!=='available'){
      globalThis.companionStatus=await call('companion','status').catch(()=>'unavailable')
      if(!live()||globalThis.companionStatus!=='available')return fallback('unavailable')
    }
    const a=T.analyze(state)
    if(!live()||!state.assistantAI)return fallback('disabled')
    const premises=evidence(references).map(e=>[e.title,e.genres.join(', '),e.summary].filter(Boolean).join(' · '))
    const request={evidence:hint==='help'?support:premises,mode:'route',stage:'planner',message,hint,providers:connected,genres:T.genres,
      tastes:[...a.genres.slice(0,5).map(g=>g.name),...a.topics.slice(0,3)],
      previous:safe(previous?.question,240),options:rows.filter(x=>publicItem(x.item)).map(x=>safe(x.item.title,72)).filter(Boolean)}
    if(hint==='discover'||hint==='identify'||support.length){
      Object.assign(request,{previous:'',options:[],tastes:[],providers:[],genres:[]})
    }
    const start=Date.now()
    try{
      const d=JSON.parse(await call('companion',JSON.stringify(request)))
      if(d.status==='declined'){
        const routing=record({status:d.status,id:d.id,ms:Date.now()-start})
        return {routing:routing||{status:'failed'},providers:[],declined:true}
      }
      const routing=record({status:'ok',id:d.id,intent:d.intent,guessStatus:d.guessStatus,fragment:hint==='discover',reasoning:d.reasoning,model:d.model,ms:Date.now()-start})
      if(!routing||routing.model!=='apple'&&!connected.includes(routing.model))return fallback('failed')
      const inference={intent:d.intent,model:d.model,reasoning:d.reasoning}
      const query=safe(d.query,420)
      const raw=text(d.reply,640)
      const checked=T.modelProse(raw)
      const reply=(safe(checked,640)?raw:'').replace(/\*{1,2}([^*\n]+)\*{1,2}/g,'$1')
      const guesses=d.intent==='identify'?list(d.guesses).filter(v=>typeof v==='string'&&v.length<=100&&safe(v,100)===v&&!/[#=/\\]/.test(v)).slice(0,3):[]
      return {routing,providers:connected,inference,query,reply,guesses}
    }catch{return fallback('failed')}
  }
  // Only public information from the selection can be submitted. Private
  // signals, conversation text, and titles from the user’s history stay local.
  function evidence(rows){
    const records=[]
    for(const row of rows){
      const item=row.item
      if(!publicItem(item)||!safe(item.title,180)||item.title.length>180)continue
      const data={title:item.title,genres:[...new Set(list(item.genres).map(T.genre).filter(Boolean))].slice(0,14)}
      if(/^((19|20)\d\d)$/.test(String(item.year)))data.year=Number(item.year)
      const summary=safe(typeof item.summary==='string'?item.summary.replace(/\s+/g,' '):'',850)
      if(summary)data.summary=summary
      if(Number.isFinite(row.score)&&row.score>0&&row.score<=10)data.score=row.score
      if(data.genres.length||data.summary||data.year||data.score)records.push(data)
      if(records.length===4)break
    }
    return records
  }
  const personalQuestion=message=>/\b(?:mi (?:lista|perfil|biblioteca|historial|cuenta|progreso)|mis (?:gustos|preferencias|favorit[oa]s|generos|pendientes|descargas)|donde (?:me )?quede|lo que (?:he )?vi(?:sto)?|lo que (?:me gusta|estoy viendo)|my (?:watch ?list|list|profile|(?:watch(?:ing)? )?history|favou?rites?|preferences|taste|genres|library|progress|downloads)|where (?:did )?i (?:left|leave) off|what i (?:have )?(?:watched|like))\b/.test(folded(message))
  // The position of an option and why it was chosen are private to this profile.
  // Questions about the work itself can use its public entry.
  function choiceReason(message){
    const q=folded(message)
    return /^(?:mika )?(?:y )?(?:por que|por que elegiste|por que escogiste|por que seleccionaste|por que (?:me )?(?:recomiendas|sugieres|propusiste)) (?:(?:el|la) (?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao])|es[ae]|est[ae])(?: opcion| titulo| serie| pelicula| anime)?(?: para mi)?$/.test(q)||
      /\b(?:me (?:la |lo )?(?:recomiendas|sugieres|propusiste)|(?:encaja|va) conmigo|para mis gustos)\b/.test(q)
  }
  // The backend selects the provider and model. Verify which ones
  // actually ran before attributing a response or saving an analysis.
  function managedModel(r){
    if(r?.managed!==true||r.http!==200||!providers.includes(r.provider)||typeof r.model!=='string'||r.model.trim()!==r.model)return false
    const expected=r.provider==='openai'?/^gpt-(?:6-luna|5\.4-mini)(?:-\d{4}-\d{2}-\d{2})?$/:/^claude-haiku-5-5(?:-\d{8})?$/
    return expected.test(r.model)
  }
  function accepted(r){
    return managedModel(r)&&typeof r.line==='string'&&!!r.line
  }
  const notices=Object.freeze({
    quota:uiText('Se agotó el cupo de análisis en línea. Puedes consultar el catálogo mientras se renueva.'),
    rate:uiText('Los análisis en línea están en pausa. Inténtalo en un momento.'),
    offline:uiText('Sin conexión con Neko. Mika sigue disponible en este dispositivo.'),
    locked:uiText('El análisis en línea está en pausa. Para reactivarlo, abre tu perfil y consulta el cupo de Mika.'),
    unauthorized:uiText('No pude verificar tu sesión de Neko. Revisa tu cuenta en el perfil.'),
    unavailable:uiText('El análisis en línea no está disponible ahora.'),
    unsupported:uiText('No encontré suficiente información para respaldar otra lectura.'),
    invalid:uiText('Mika no pudo analizar esta consulta en línea.'),
    cancelled:uiText('Se canceló el análisis en línea.'),
    failed:uiText('No pude completar el análisis en línea.')
  })
  const knownCode=code=>typeof code==='string'&&Object.hasOwn(notices,code)
  const cloudMessage=code=>knownCode(code)?notices[code]:''
  const failure=r=>knownCode(r?.code)?r.code:r?.error==='locked'?'locked':r&&typeof r==='object'&&!Object.keys(r).length?'cancelled':'failed'
  function quota(r){
    if(!Number.isSafeInteger(r?.limit)||r.limit<1||r.limit>1_000_000||!Number.isSafeInteger(r.remaining)||r.remaining<0||r.remaining>r.limit||
        !Number.isSafeInteger(r.resetAt)||r.resetAt<1||r.resetAt>8640000000000||typeof r.linked!=='boolean'||typeof r.available!=='boolean')return
    const reset=new Date(r.resetAt*1000).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
    const scope=r.linked?uiText('Cuenta de Neko'):uiText('Este dispositivo')
    return {label:r.remaining+uiText(' de ')+r.limit+(r.remaining===1?uiText(' análisis disponible'):uiText(' análisis disponibles')),fraction:r.remaining/r.limit,
      hint:scope+uiText(' · Se renueva el ')+reset,available:r.available}
  }
  function credit(routing,r){
    Object.assign(routing,{used:r.provider,version:r.model,cached:r.cached===true,managed:true})
    if(!r.cached&&Number.isInteger(r.tokensIn)&&Number.isInteger(r.tokensOut)){
      routing.tokensIn=r.tokensIn
      routing.tokensOut=r.tokensOut
    }
  }
  // The public episode number is only used to fetch a verified synopsis.
  // Neither the user's request nor a history record enters the model payload.
  async function recap({reference,message,call,live,status,state,pack}){
    const {through,following}=reference.recap
    if(!Number.isInteger(through)||through<1||through>20000||!publicItem(reference)||!live()||
        !safe(reference.title,180)||T.format(reference)!=='series')return
    const item=pack(reference)
    delete item.recap
    const resume=following?uiText('Retoma «')+item.title+uiText('» en el episodio ')+(through+1)+'.':
      uiText('Tu último episodio completo de «')+item.title+uiText('» es el ')+through+'.'
    const turn={question:message,answer:resume,items:[{item,reason:uiText('Visto hasta el episodio ')+through}],
      layout:'focus',plan:{intent:'continue'},route:'recap',engine:'catalog',orchestrated:false}
    // The query involves several waits. The profile may revoke permission
    // or lose the consecutive run while the edition is being identified.
    const canRecap=()=>{
      if(!live()||!state.assistantAI||state.assistantCloud===false||state.ratingsOnline===false||state.remember===false)return false
      const watched=new Set(list(state.history).filter(h=>h.slug===item.slug&&(h.source||'jk')===(item.source||'jk')&&
        (!h.year||!item.year||String(h.year)===String(item.year))&&(!h.title||folded(h.title)===folded(item.title))&&
        (h.completed===true||h.duration>0&&!h.restart&&h.seconds>=Math.max(h.duration-12,h.duration*.85))).map(h=>Number(h.number)))
      for(let n=1;n<=through;n++)if(!watched.has(n))return false
      return true
    }
    if(!canRecap())return turn
    try{
      status(uiText('Comprobando la edición y el último episodio visto…'),'search')
      const ids=JSON.parse(await call('secondOpinion','providers'))
      if(!canRecap()||!list(ids).some(p=>providers.includes(p)))return turn
      const result=JSON.parse(await call('knowledge',JSON.stringify({op:'facts',metric:'year',format:'series',names:[item.title],origin:'all'})))
      const editions=list(result?.matches?.[0]).filter(doc=>doc?.exact&&doc.sources>=2&&!doc.conflict&&!doc.multiSegment&&
          Number.isInteger(doc.idMal)&&doc.idMal>0&&doc.idMal<=9999999&&(!item.year||Number(item.year)===doc.year)&&
          (!doc.episodes||through<=doc.episodes)&&T.format(doc)==='series'&&NekoPlatforms.safe(doc))
      if(!canRecap()||new Set(editions.map(d=>d.idMal)).size!==1)return turn
      status(uiText('Resumiendo solo el episodio ')+through+'…')
      const raw=JSON.stringify({mode:'recap',mal:editions[0].idMal,number:through})
      const reply=await call('secondOpinion',raw).then(JSON.parse).catch(()=>null)
      if(!canRecap())return turn
      if(!accepted(reply)||reply.line.length>210||!safe(T.modelProse(reply.line),225)){
        turn.routing={status:'episode',cloud:failure(reply)}
        return turn
      }
      turn.routing={status:'episode'}
      credit(turn.routing,reply)
      turn.orchestrated=true
      turn.answer=reply.line+' '+resume
    }catch{}
    return turn
  }
  async function identify({advice,message,call,live,status,state}){
    const routing=advice?.routing
    const provider=providers.find(p=>advice?.providers?.includes(p))
    if(!provider||!routing||!live()||!state.assistantAI||state.assistantCloud===false||
        routing.cloud||providers.includes(routing.used)||['disabled','declined'].includes(routing.status)||routing.guessStatus==='declined'||advice.guesses?.length||
        message.length<8||message.length>420||!safe(message,420)||personalQuestion(message))return []
    status(uiText('Buscando el título a partir de tus pistas…'),'search')
    try{
      const reply=JSON.parse(await call('secondOpinion',JSON.stringify({mode:'identify',provider,question:message})))
      if(!live()||!state.assistantAI||state.assistantCloud===false)return []
      if(!accepted(reply)||reply.line.length>100||!safe(reply.line,100)||/[#{}=\\/]/.test(reply.line)){
        routing.cloud=failure(reply)
        return []
      }
      credit(routing,reply)
      return [reply.line]
    }catch{
      if(live()&&state.assistantAI&&state.assistantCloud!==false)routing.cloud='failed'
      return []
    }
  }
  async function reason({provider,routing,turn,message,rows,action,call,live,status,state}){
    if(!routing||!providers.includes(provider)||!live()||!state.assistantAI||state.assistantCloud===false||
        routing.cloud||providers.includes(routing.used)||['declined','disabled'].includes(routing.status)||!safe(message,420)||message.length>420)return
    if(personalQuestion(message)||action==='focus'&&choiceReason(message))return
    if(!supportsAnalysis.has(action))return
    const selected=turn.items.length?turn.items:rows
    const input={mode:'reason',provider,question:message,evidence:evidence(selected)}
    status(uiText('Analizando la pregunta y las fichas…'))
    let r
    try{r=JSON.parse(await call('secondOpinion',JSON.stringify(input)))}catch{r={error:true}}
    if(!live()||!state.assistantAI||state.assistantCloud===false)return
    if(!accepted(r)||!safe(T.modelProse(r.line),625)||r.line.length>600){
      routing.cloud=failure(r)
      return
    }
    credit(routing,r)
    if(action==='chat'&&!turn.items.length)turn.answer=r.line
    else turn.insight=r.line
  }
  globalThis.NekoMika=Object.freeze({clues,ambiguous,plan,reason,identify,recap,record,managedModel,cloudMessage,quota,evidence,mentioned,references})
})()
