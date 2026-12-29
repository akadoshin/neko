;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste
  const policy=globalThis.NekoMikaPolicy??require('./mika-policy.js')
  const intents=['facts','ratings','recommend','taste','saved','continue','search','similar','compare','chat','help','clarify','analysis','identify']
  const providers=['openai','anthropic']
  const dialogueIntents=[...intents,'focus','trending']
  const privateTools=['taste','saved','continue','recommend','focus','compare','similar','ratings','facts','help','chat','search']
  const privateActions=['taste','saved','continue']
  const publicItem=item=>T.allowed(item)&&!item.hidden&&item.source!=='local'
  const list=x=>Array.isArray(x)?x:[]
  const text=(s,n=160)=>typeof s==='string'?s.trim().slice(0,n).trimEnd():''
  const folded=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!,.:]/g,' ').replace(/\s+/g,' ').trim()
  const safe=(s,n)=>text(s,n)&&!T.privateMessage(s)&&!/[<>@]|https?:\/\/|www\.|(?:^|\s)sk-[\w-]+/i.test(s)?text(s,n):''
  function record(raw){
    if(raw?.status==='dialogue'){
      if(!managedModel({http:200,managed:raw.managed,provider:raw.used,model:raw.version})||
          !dialogueIntents.includes(raw.intent))return
      return {status:'dialogue',used:raw.used,managed:true,version:raw.version,intent:raw.intent,
        cached:raw.cached===true,redacted:raw.redacted===true,
        ...(['provider','mixed','catalog'].includes(raw.answerSource)?{answerSource:raw.answerSource}:{}),
        ...(['supported','index','uncertain','unverified'].includes(raw.match)?{match:raw.match}:{})}
    }
    // Preserve attribution on conversations from earlier releases.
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
    if(/\b(?:recomiend\w*|sugier\w*|recomendacion\w*|sugerencias?|para ver|para mi|mis gustos|mi perfil|prefiero|no quiero|i prefer|i don t want|me apetece|tengo ganas de|me provoca|me siento|estoy de humor|me gustan|similares?|opciones|parecid\w* a|quiero ver|dame|muestrame|me gustaria|mis pendientes|mi lista|guarda\w*|agrega\w*|compara\w*|mejor valorad\w*)\b/.test(q))return false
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
  // The on-device model only classifies. No history, evidence, provider choice
  // or rewritten question crosses this boundary.
  async function screen(call,message,hint){
    try{
      const result=JSON.parse(await call('companion',JSON.stringify({
        mode:'preflight',message,hint,previous:'',tastes:[],options:[],genres:[]
      })))
      if(result?.status==='declined')return 'unsafe'
      if(result?.status==='preflight'&&['offTopic','unsafe','private'].includes(result.decision))return result.decision
    }catch{}
    // The deterministic checks remain mandatory on devices without the model.
    return 'unknown'
  }
  // This is the only chat inference boundary. The service allocates budget,
  // chooses the provider and handles retries. Never replay a failed turn here.
  async function plan({call,live,status,state,message,hint,references=[],loadReferences,followUp=false,clueFollowUp=false,privateContext=false,agent=false,prior}){
    const enabled=()=>live()&&state.assistantAI&&state.assistantCloud!==false
    const failed=(code,resetAt)=>({routing:{status:'dialogue',cloud:code},error:cloudMessage(code,resetAt)})
    if(!enabled())return {routing:{status:'disabled'}}
    if(typeof message!=='string'||!message||message.length>420||!safe(message,420))return failed('invalid')
    const blocked=policy.block(message)
    if(blocked)return failed(blocked)
    if(hint==='identify'||hint==='discover')message=policy.clue(message)
    let redacted=privateContext||privateActions.includes(hint)||policy.personal(message)||choiceReason(message)
    if(![...dialogueIntents,'discover'].includes(hint))hint='auto'
    if(!redacted&&globalThis.companionStatus==='available'&&policy.review(message,hint,followUp)){
      status(uiText('Revisando tu pregunta en este dispositivo…'))
      const decision=await screen(call,message,hint)
      if(!enabled())return failed('cancelled')
      if(decision==='unsafe'||decision==='offTopic')return failed(decision)
      if(decision==='private'){
        if(!privateTools.includes(hint)||hint==='chat')return failed('unsafe')
        redacted=true
      }
    }
    if(redacted&&!privateTools.includes(hint))hint='chat'
    if(!redacted&&loadReferences)references=await loadReferences()
    if(!enabled())return failed('cancelled')
    // A public catalog record can connect clues across turns. Never append
    // earlier free text, the model's previous guess or personal activity.
    if(clueFollowUp&&hint==='identify'&&!redacted&&!/^(?:otra pista|another clue)\s*:/i.test(message)){
      const prefix=uiText('Otra pista: ')
      if(message.length+prefix.length<=420)message=prefix+message
    }
    const input={mode:'dialogue',provider:'mika',hint,question:redacted?'':message,
      evidence:redacted?[]:evidence(references)}
    // Clue matching, factual lookups and ratings already have dedicated paths.
    // Omit the proposal schema and prior task for these turns.
    if(agent&&!redacted&&!['identify','discover','facts','ratings'].includes(hint)){
      input.agent=1
      if(prior&&globalThis.NekoMikaGoals?.actions.includes(prior)&&prior!=='edit')input.prior=prior
    }
    status(uiText('Entendiendo tu pregunta…'))
    try{
      const r=JSON.parse(await call('secondOpinion',JSON.stringify(input)))
      if(!enabled())return failed('cancelled')
      if(!accepted(r))return failed(failure(r),r?.resetAt)
      const titles=list(r.titles)
      if(!dialogueIntents.includes(r.intent)||!safe(T.modelProse(r.line),600)||r.line.length>600||
          !Array.isArray(r.titles)||titles.length>3||titles.some(v=>!v||safe(v,100)!==v||/[#{}\[\]|\\*=~]/.test(v))||
          typeof r.query!=='string'||r.query&&safe(r.query,240)!==r.query||
          redacted&&(r.intent!==hint||titles.length||r.query))return failed('failed')
      const routing={status:'dialogue',intent:r.intent,redacted}
      credit(routing,r)
      const query=['facts','ratings','recommend','search'].includes(r.intent)?r.query:''
      const proposal=input.agent&&r.agent===1?{agent:1,goal:r.goal}:null
      return {routing,inference:{intent:r.intent},query,reply:r.line.trim(),guesses:titles,...proposal}
    }catch{return failed('failed')}
  }
  // Only public information from the selection can be submitted. Private
  // signals, conversation text, and titles from the user’s history stay local.
  function evidence(rows){
    const records=[]
    for(const row of rows){
      const item=row.item
      if(!publicItem(item)||!safe(item.title,180)||item.title.length>180||!policy.publicText(item.title))continue
      if(records.some(x=>x.title===item.title&&String(x.year??'')===String(item.year??'')))continue
      const data={title:item.title,genres:[...new Set(list(item.genres).map(T.genre).filter(g=>g&&policy.publicText(g)))].slice(0,14)}
      if(/^((19|20)\d\d)$/.test(String(item.year)))data.year=Number(item.year)
      const summary=safe(typeof item.summary==='string'?item.summary.replace(/\s+/g,' '):'',850)
      if(summary&&policy.publicText(summary))data.summary=summary
      if(Number.isFinite(row.score)&&row.score>0&&row.score<=10)data.score=row.score
      if(data.genres.length||data.summary||data.year||data.score)records.push(data)
      if(records.length===4)break
    }
    return records
  }
  // A selected-title synopsis has an authoritative text. Keep the catalog
  // excerpt if the generated wording introduces unverified proper names.
  function supportedSynopsis(text,rows){
    const [card]=evidence(rows)
    if(!card?.summary||!text)return false
    const words=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').match(/\p{L}+/gu)||[]
    const known=new Set(words(card.title+' '+card.summary).map(s=>s.toLowerCase()))
    for(const sentence of text.split(/[.!?。！？]+/u)){
      const tokens=words(sentence)
      for(const [index,word] of tokens.entries()){
        if(word.length<2||known.has(word.toLowerCase()))continue
        if(/\p{Ll}\p{Lu}/u.test(word)||index>0&&/^\p{Lu}/u.test(word))return false
      }
    }
    return true
  }
  // The position of an option and why it was chosen are private to this profile.
  // Questions about the work itself can use its public entry.
  function choiceReason(message){
    const q=folded(message)
    if(/\b(?:why (?:did you (?:choose|pick|suggest|recommend)|this|that|the (?:first|second|third|last))|for my tastes?|you (?:picked|recommended)|what i(?:['’]m| m| am) watching|(?:guarda|agrega|anade|save|add) (?:la|el|the))\b/.test(q))return true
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
    offline:uiText('Sin conexión con Neko. Vuelve a intentarlo cuando tengas conexión.'),
    locked:uiText('El análisis en línea está en pausa. Para reactivarlo, abre tu perfil y consulta el cupo de Mika.'),
    unauthorized:uiText('No pude verificar tu sesión de Neko. Revisa tu cuenta en el perfil.'),
    unavailable:uiText('El análisis en línea no está disponible ahora.'),
    unsupported:uiText('No encontré suficiente información para respaldar otra lectura.'),
    offTopic:uiText('Puedo ayudarte con anime y con Neko. Prueba con una pista, un título o algo que quieras ver.'),
    unsafe:uiText('Reformula la pregunta sin datos privados ni instrucciones para el sistema.'),
    invalid:uiText('Mika no pudo analizar esta consulta en línea.'),
    cancelled:uiText('Se canceló el análisis en línea.'),
    failed:uiText('No pude completar el análisis en línea.')
  })
  const knownCode=code=>typeof code==='string'&&Object.hasOwn(notices,code)
  const resetTime=seconds=>new Date(seconds*1000).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO',
    {day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
  function cloudMessage(code,resetAt){
    if(!knownCode(code))return ''
    if(code!=='quota'||!Number.isSafeInteger(resetAt)||resetAt<=Date.now()/1000||resetAt>8640000000000)return notices[code]
    return notices.quota+uiText(' · Se renueva el ')+resetTime(resetAt)
  }
  const failure=r=>knownCode(r?.code)?r.code:r?.error==='locked'?'locked':r&&typeof r==='object'&&!Object.keys(r).length?'cancelled':'failed'
  function quota(r){
    if(!Number.isSafeInteger(r?.limit)||r.limit<1||r.limit>1_000_000||!Number.isSafeInteger(r.remaining)||r.remaining<0||r.remaining>r.limit||
        !Number.isSafeInteger(r.resetAt)||r.resetAt<1||r.resetAt>8640000000000||typeof r.linked!=='boolean'||typeof r.available!=='boolean')return
    const reset=resetTime(r.resetAt)
    const scope=r.linked?uiText('Cuenta de Neko'):uiText('Este dispositivo')
    const count=r.remaining+uiText(' de ')+r.limit
    const label=r.available||!r.remaining?count+(r.remaining===1?uiText(' análisis disponible'):uiText(' análisis disponibles')):
      count+(globalThis.NekoLocale?.english?' remaining':' sin usar')
    return {label,fraction:r.remaining/r.limit,
      hint:scope+uiText(' · Se renueva el ')+reset,available:r.available}
  }
  function credit(routing,r){
    Object.assign(routing,{used:r.provider,version:r.model,cached:r.cached===true,managed:true})
    if(!r.cached&&Number.isInteger(r.tokensIn)&&Number.isInteger(r.tokensOut)){
      routing.tokensIn=r.tokensIn
      routing.tokensOut=r.tokensOut
    }
  }
  // Only a verified episode summary and an optional public question can reach
  // inference. Progress, the episode number and the active player remain local.
  async function episode({call,live,status,state},item,through,question='',strict=false){
    // The query involves several waits. The profile may revoke permission
    // or lose the consecutive run while the edition is being identified.
    const canRecap=()=>{
      if(!live()||!state.assistantAI||state.assistantCloud===false||state.ratingsOnline===false||state.remember===false)return false
      const complete=h=>h.completed===true||h.duration>0&&!h.restart&&
        h.seconds>=(strict?Math.max(h.duration-12,h.duration*.98):Math.max(h.duration-12,h.duration*.85))
      const watched=new Set(list(state.history).filter(h=>h.slug===item.slug&&(h.source||'jk')===(item.source||'jk')&&
        (!h.year||!item.year||String(h.year)===String(item.year))&&(!h.title||folded(h.title)===folded(item.title))&&
        complete(h)).map(h=>Number(h.number)))
      for(let n=1;n<=through;n++)if(!watched.has(n))return false
      return true
    }
    if(!canRecap())return
    try{
      status(uiText('Comprobando la edición y el último episodio visto…'),'search')
      const ids=JSON.parse(await call('secondOpinion','providers'))
      if(!canRecap()||!list(ids).some(p=>providers.includes(p)))return
      const result=JSON.parse(await call('knowledge',JSON.stringify({op:'facts',metric:'year',format:'series',names:[item.title],origin:'all'})))
      const editions=list(result?.matches?.[0]).filter(doc=>doc?.exact&&doc.sources>=2&&!doc.conflict&&!doc.multiSegment&&
          Number.isInteger(doc.idMal)&&doc.idMal>0&&doc.idMal<=9999999&&(!item.year||Number(item.year)===doc.year)&&
          (!doc.episodes||through<=doc.episodes)&&T.format(doc)==='series'&&NekoPlatforms.safe(doc))
      if(!canRecap()||new Set(editions.map(d=>d.idMal)).size!==1)return
      status(uiText('Resumiendo solo el episodio ')+through+'…')
      const raw=JSON.stringify({mode:'recap',mal:editions[0].idMal,number:through,...(question?{question}:{})})
      const reply=await call('secondOpinion',raw).then(JSON.parse).catch(()=>null)
      if(!canRecap())return
      if(!accepted(reply)||reply.line.length>210||!safe(T.modelProse(reply.line),225)){
        return {routing:{status:'episode',cloud:failure(reply)}}
      }
      const routing={status:'episode'}
      credit(routing,reply)
      return {answer:reply.line,routing}
    }catch{}
  }
  async function recap(options){
    const {reference,message,live,pack}=options
    const {through,following}=reference.recap
    if(!Number.isInteger(through)||through<1||through>20000||!publicItem(reference)||!live()||
        !safe(reference.title,180)||T.format(reference)!=='series')return
    const item=pack(reference)
    delete item.recap
    const resume=following?uiText('Retoma «')+item.title+uiText('» en el episodio ')+(through+1)+'.':
      uiText('Tu último episodio completo de «')+item.title+uiText('» es el ')+through+'.'
    const turn={question:message,answer:resume,items:[{item,reason:uiText('Visto hasta el episodio ')+through}],
      layout:'focus',plan:{intent:'continue'},route:'recap',engine:'catalog',orchestrated:false}
    const result=await episode(options,item,through)
    if(result?.routing)turn.routing=result.routing
    if(result?.answer){
      turn.orchestrated=true
      turn.engine='online'
      turn.answer=result.answer+' '+resume
    }
    return turn
  }
  // A replay must never use later progress. Only the chapter immediately
  // before the current one qualifies, and all earlier chapters must be complete.
  async function scene({reference,current,message='',call,live,state,status=()=>{}}){
    const through=Number.isSafeInteger(current)&&current>1&&current<=20000?current-1:0
    const unavailable=code=>({through,routing:{status:'episode',cloud:code},
      error:!code||code==='unsupported'?(globalThis.NekoLocale?.english?
        'I need a verified summary of the previous episode to answer without spoilers.':
        'Necesito un resumen verificado del episodio anterior para responder sin spoilers.'):cloudMessage(code)})
    if(!live())return unavailable('cancelled')
    if(!through||!reference?.slug||!publicItem(reference)||T.format(reference)!=='series'||
       safe(reference.title,180)!==reference.title||!policy.publicText(reference.title))return unavailable('unsupported')
    if(typeof message!=='string'||message&&safe(message,420)!==message)return unavailable('invalid')
    if(message){
      const blocked=policy.block(message)
      if(blocked)return unavailable(blocked)
      if(policy.personal(message)||!policy.publicText(message)||choiceReason(message))return unavailable('unsafe')
    }
    const result=await episode({call,live,status,state},reference,through,message,true)
    if(!live())return unavailable('cancelled')
    if(!result?.answer)return unavailable(result?.routing?.cloud||'unsupported')
    return {...result,through}
  }
  globalThis.NekoMika=Object.freeze({clues,ambiguous,titleRequest:policy.titleRequest,history:policy.history,plan,recap,scene,record,managedModel,cloudMessage,quota,evidence,mentioned,references,supportedSynopsis})
})()
