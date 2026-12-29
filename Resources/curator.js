;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const taste=NekoTaste
  const general=taste.allowed
  const clean=s=>String(s||'').trim().slice(0,120)
  const titleKey=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const exactTitle=(item,title)=>{
    const key=titleKey(title)
    return !!key&&[item.title,item.originalTitle,...[item.aliases,item.synonyms].filter(Array.isArray).flat()].some(t=>titleKey(t)===key)
  }
  const pool=data=>['gallery','top','featured','recent','latest','ovas','donghua'].flatMap(key=>data?.[key]||[]).filter(general)
  function limit(promise,time,otherwise){
    let timer
    return Promise.race([Promise.resolve(promise).catch(()=>otherwise),new Promise(resolve=>{timer=setTimeout(()=>resolve(otherwise),time)})])
      .finally(()=>clearTimeout(timer))
  }
  const trending=message=>/\b(?:tendencias?|trending|de moda|se lleva ahora|popular ahora|en auge)\b/i.test(message)
  const openPrompt=message=>/^(?:que (?:veo|miro|me recomiendas)|(?:recomiendame(?: algo)?|sugiereme algo)(?: para mi)?|(?:algo )?para mi|que puedo ver|que vemos)(?: hoy)?$/.test(
    message.normalize('NFD').replace(/[\u0300-\u036f¿?¡!.]/g,'').toLowerCase().trim())
  const byProfile=message=>{
    const stripped=message.replace(/\b(?:seg[uú]n|basad[ao]s? en) (?:mi perfil|mis gustos|mis preferencias)\b/i,'')
    return stripped!==message&&openPrompt(stripped.replace(/[, ]+/g,' '))
  }
  const more=/^[¿¡\s]*(?:y |dame |quiero )?(?:otr[oa]s?|m[aá]s|algo m[aá]s)\b/i
  const repeatProfile=/^[¿¡\s]*(?:y |dame |quiero )?(?:otr[oa]s?|m[aá]s|algo m[aá]s)(?: (?:opciones|propuestas|para m[ií]))?[!?.,\s]*$/i
  const comparison=message=>byLength(message)||/\b(?:compara\w*|cu[aá]l(?:es)? (?:de|me|es|te|prefieres|recomiendas|elijo|veo|ver)|entre (?:esas|estas|las|los|estos|esos))\b/i.test(message)
  const byLength=message=>/\b(?:m[aá]s cort[ao]|dura menos|menor duraci[oó]n|menos tiempo|termin[ao] antes)\b/i.test(message)
  function preference(message,plan,state){
    if(plan.query||plan.trending||!['recommend','chat'].includes(plan.intent))return []
    const q=message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    if(/\b(?:sin|no quiero|evita|nada de)\s+(?:algo |una |que me haga )?(?:reir|llorar|relajar\w*|tranquil\w*|desconectar)/.test(q))return []
    const tags=/\b(?:reir\w*|carcajadas|alegrarme)\b/.test(q)?['Comedia']:
      /\b(?:desconectar|relajar\w*|tranquil[oa]|dia largo|cansad[oa]|liger[ao]|reconfortante)\b/.test(q)?['Recuentos de la vida','Comedia']:
      /\b(?:llorar|lagrimas)\b/.test(q)?['Drama']:[]
    return tags.filter(g=>!plan.avoid.includes(g)&&!state.avoidGenres?.includes(g))
  }
  function criteria(data){
    const safe=(list,fn)=>[...new Set((Array.isArray(list)?list:[]).map(fn).filter(Boolean))].slice(0,5)
    return {genres:safe(data.genres,taste.genre),avoid:safe(data.avoid,taste.genre),
      themes:safe(data.themes,t=>taste.themes.includes(t)&&t),
      format:['movie','series'].includes(data.format)?data.format:'any'}
  }
  function restoredEngine(turn){
    if(['dialogue','episode'].includes(turn.routing?.status)){
      return globalThis.NekoMika?.record(turn.routing)?.managed?'online':'catalog'
    }
    return turn.engine==='apple'||turn.ai?'apple':'catalog'
  }
  function stateFrom(source,valid){
    const items=key=>Array.isArray(source[key])?source[key].filter(row=>valid(row)&&general(row)).slice(0,200):[]
    return {
      genres:[...new Set((Array.isArray(source.genres)?source.genres:[]).map(taste.genre).filter(Boolean))],
      likes:items('likes'),dislikes:items('dislikes'),
      onboardingDone:source.onboardingDone===true,
      avoidGenres:[...new Set((Array.isArray(source.avoidGenres)?source.avoidGenres:[]).map(taste.genre).filter(Boolean))],
      preferredFormat:['series','movie'].includes(source.preferredFormat)?source.preferredFormat:'any',
      learning:source.learning!==false,assistantAI:source.assistantAI!==false,assistantCloud:source.assistantCloud!==false,rememberChat:source.rememberChat!==false,
      conversation:source.rememberChat===false||!Array.isArray(source.conversation)?[]:source.conversation.slice(-12)
        .filter(turn=>turn&&typeof turn.question==='string'&&!taste.privateMessage(turn.question)&&!turn.transient&&typeof turn.answer==='string').map(turn=>({
          question:turn.question.slice(0,420),answer:turn.answer.slice(0,1000),ai:turn.ai===true,
          items:(Array.isArray(turn.items)?turn.items:[]).filter(row=>row?.item?.source==='index'?
            (turn.layout==='facts'||turn.route==='identify')&&globalThis.NekoFacts?.validIndex(row.item):valid(row?.item)&&general(row?.item)).slice(0,4),
          lens:turn.layout==='ratings'&&typeof turn.lens==='string'?turn.lens.slice(0,390):undefined,
          ratingTarget:turn.layout==='ratings'&&turn.ratingTarget&&valid(turn.ratingTarget)&&general(turn.ratingTarget)?turn.ratingTarget:undefined,
          pendingRating:turn.layout==='ratings'&&['higher','score','reviews','tied'].includes(turn.pendingRating?.mode)&&
            ['','movie','series'].includes(turn.pendingRating.format)&&Array.isArray(turn.pendingRating.labels)?
            {mode:turn.pendingRating.mode,format:turn.pendingRating.format,provider:turn.pendingRating.provider,labels:turn.pendingRating.labels.slice(0,4).map(clean)}:undefined,
          ratings:turn.layout==='ratings'?globalThis.NekoScoreboard?.restore(turn.ratings,valid):undefined,
          facts:turn.layout==='facts'?globalThis.NekoFacts?.restore(turn.facts):undefined,
          layout:['facts','ratings','compare','time','trending','taste','recommend','focus','continue','similar','search','saved','empty'].includes(turn.layout)?turn.layout:undefined,
          engine:restoredEngine(turn),orchestrated:turn.orchestrated===true,
          routing:globalThis.NekoMika?.record(turn.routing),
          premises:Array.isArray(turn.premises)?turn.premises.slice(0,3).map(clean):undefined,
          insight:turn.routing?.version&&typeof turn.insight==='string'?turn.insight.slice(0,600):undefined,
          route:typeof turn.route==='string'?turn.route.slice(0,18):'',
          unmatched:turn.unmatched===true,
          evidence:['semantic','alias','topics'].includes(turn.evidence)?turn.evidence:undefined,
          selected:Number.isInteger(turn.selected)&&turn.selected>=0&&turn.selected<4?turn.selected:undefined,
          criteria:turn.criteria?criteria(turn.criteria):undefined,
          plan:turn.plan&&typeof turn.plan==='object'?turn.plan:undefined
        }))
    }
  }
  function combine(local,model,message){
    if(!model)return local
    const result={...local}
    const clear=['search','similar','continue','taste','saved'].includes(local.intent)
    const literal=clean(model.query)
    const named=/\b(?:busca(?:r|me)?|encuentra|t[ií]tulo|parecid[oa]s? a|similar(?:es)? a|al estilo de|como|llamad[oa]|se llama)\b/i.test(message)
    const safeTitle=named&&!taste.privateMessage(message)&&literal&&literal.length<=80&&literal.toLowerCase()!==message.toLowerCase()&&
      message.toLowerCase().includes(literal.toLowerCase())&&!/[<>@/:?#\r\n]/.test(literal)&&literal.split(/\s+/).length<=10
    if(!clear&&['similar','search'].includes(model.intent)&&safeTitle){
      result.intent=model.intent
      result.query=literal
    }else if(!clear&&['saved','taste','continue','recommend'].includes(model.intent)){
      if(local.intent==='chat')result.intent=model.intent
    }
    return result
  }
  function create({state,pack,persist,data,call,continuing,radar,knowledge,direct,saveSelection,agent}){
    let discoveries=[]
    const decor=row=>{
      const card=knowledge?.decorate(row)||row
      return radar?radar.decorate(card):card
    }
    const all=()=>[...discoveries,...pool(data())].map(decor)
    const available=()=>state.assistantAI&&state.assistantCloud!==false
    const personal=(profile=state)=>['movie','series'].includes(profile.preferredFormat)||profile.genres.length||profile.likes.length||profile.learning&&(profile.saved.length||profile.remember&&profile.history.length)
    const starterRows=()=>(globalThis.NekoStarters?.rows?.()||[]).filter(row=>general(row)&&!row.hidden&&!taste.upcoming(row))
    const starters=()=>starterRows().map(decor)
    const trends=()=>state.ratingsOnline?radar?.trends?.()||[]:[]
    const top=draft=>{
      const profile=draft?{...state,genres:draft.genres??state.genres,likes:draft.likes??state.likes,
        avoidGenres:draft.avoidGenres??state.avoidGenres,preferredFormat:draft.preferredFormat??state.preferredFormat}:state
      if(!personal(profile))return []
      // Saving discards suggestions from the previous conversation.
      const candidates=globalThis.NekoHome?.suggestions?.()||starters()
      const cards=[...(draft?pool(data()).map(decor):all()),...trends(),...candidates]
      return taste.rank(cards,profile,{profileOnly:true}).slice(0,14).map(({item,reason})=>({
        ...item,number:'',recommendationReason:reason
      }))
    }
    function examples(){
      const {genres,seeds}=taste.analyze(state)
      const safe=item=>general(item)&&!item.hidden&&!taste.upcoming(item)&&item.title.length<=42&&
        !taste.privateMessage(item.title)&&taste.plan(uiText('Busca «')+item.title+'»').query===item.title
      const preferred=state.preferredFormat
      const tag=state.genres.find(g=>!state.avoidGenres.includes(g))||genres[0]?.name
      const seed=seeds.find(item=>safe(item)&&!item.genres?.some(g=>state.avoidGenres.includes(taste.genre(g)))&&
        (state.likes.includes(item)||!state.genres.length||item.genres?.some(g=>state.genres.includes(taste.genre(g)))))
      const type=preferred==='series'?uiText('Una serie'):preferred==='movie'?uiText('Una película'):uiText('Algo')
      const looking=tag?type+(globalThis.NekoLocale?.english?' in ':uiText(' de '))+uiText(tag).toLowerCase():preferred!=='any'?type+uiText(' para mí'):uiText('Recomiéndame algo')
      const examples=[]
      if(seed)examples.push(uiText('Algo como «')+seed.title+'»')
      examples.push(looking)
      const current=taste.rank(trends(),state,{trending:true})
      if(current.length)examples.push(uiText('¿Qué está en tendencia?'))
      if(examples.length<3){
        const pick=taste.rank(all(),state,{profileOnly:true}).find(row=>safe(row.item))
        if(pick)examples.push(uiText('Busca «')+pick.item.title+'»')
      }
      if(examples.length<3&&state.learning&&state.remember&&continuing().some(general))examples.push(uiText('¿Qué puedo seguir viendo?'))
      if(examples.length<3&&state.learning&&state.saved.some(general))examples.push(uiText('¿Qué tengo en mi lista?'))
      if(examples.length<3&&personal())examples.push(uiText('Analiza mis gustos'))
      if(examples.length<3)examples.push(uiText('Algo para desconectar'))
      if(examples.length<3)examples.push(uiText('Algo de menos de 30 minutos'))
      return examples
    }
    const metadata=(saved,full)=>{
      if(!saved||!full)return false
      let changed=false
      if(!saved.themes?.length&&taste.subjects(full).length){saved.themes=taste.subjects(full);changed=true}
      if(!saved.genres?.length&&full.genres?.length){saved.genres=full.genres.slice(0,12).map(clean);changed=true}
      if(!saved.studio&&full.studio){saved.studio=clean(full.studio);changed=true}
      if(!saved.runtime&&typeof full.duration==='string'&&full.duration){saved.runtime=clean(full.duration);changed=true}
      return changed
    }
    const load=async item=>{
      if(!general(item)||item.source==='official')return item
      const record=await limit(Catalog.series(item.slug,item.source||'jk'),3400,null)
      return record&&general(record)?{...item,...record,number:item.number||'',runtime:record.duration||item.runtime}:item
    }
    async function enrich(live){
      const seeds=taste.analyze(state).seeds.filter(item=>!item.genres?.length&&item.source!=='official').slice(0,6)
      if(!seeds.length||!live())return
      const cached=starterRows()
      const resolve=item=>{
        const known=decor(item)
        if(known.genres?.length)return known
        const match=cached.find(row=>row.slug===item.slug&&(row.source||'jk')===(item.source||'jk')&&
          (!row.year||!item.year||String(row.year)===String(item.year))&&
          (!taste.format(item)||taste.format(item)===taste.format(row)))
        return match||load(item)
      }
      for(let i=0;i<seeds.length&&live();i+=3){
        const batch=await Promise.all(seeds.slice(i,i+3).map(resolve))
        if(!live())return
        let changed=false
        const targets=state.learning?[...state.likes,...state.saved,...(state.remember?state.history:[])]:state.likes
        for(const full of batch)for(const old of targets){
          if(full.slug===old.slug&&(full.source||'jk')===(old.source||'jk')&&metadata(old,full))changed=true
        }
        if(changed)persist()
      }
    }
    async function browse(params){
      const page=await limit(Catalog.list(params,'anime'),5000,null)
      return (page?.items||[]).filter(general)
    }
    async function candidates(plan,analysis,live,reference,message,proposals=[]){
      if(plan.intent==='continue')return {rows:continuing().filter(general)}
      if(plan.intent==='saved')return {rows:state.saved.filter(general)}
      if(plan.trending){
        if(!state.ratingsOnline||!radar)return {rows:[]}
        await radar.load()
        return {rows:live()?radar.trends():[]}
      }
      const recent=knowledge?.recent.search(plan.query||message)||[]
      const home=[...recent.map(decor),...all()]
      if(plan.intent==='chat')return {rows:[]}
      if(!plan.profileOnly&&['recommend','similar'].includes(plan.intent)){
        for(const title of proposals){
          const found=globalThis.NekoExplore?.lookupTitle?.(title)||[]
          home.push(...found.filter(row=>general(row)&&!row.hidden&&exactTitle(row,title)).map(decor))
        }
      }
      // For Me starts with the Home selection. Four relevant options are
      // enough to proceed without waiting for another catalog page.
      if(plan.profileOnly){
        home.push(...trends(),...starters())
        const ranked=taste.rank(home,state,plan)
        if(ranked.length>=4)return {rows:home,ranked}
      }
      let ref,related=[]
      if(plan.intent==='search'||plan.intent==='similar'){
        if(!reference&&(!plan.query||plan.query.length>90||/[<>@/#\r\n]/.test(plan.query)))return {rows:[]}
        const titles=globalThis.NekoExplore?.lookupTitle?.(plan.query)||[]
        const known=[...state.likes,...state.saved,...home,...titles].filter(general)
        const named=x=>x.title.toLowerCase()===plan.query.toLowerCase()
        const exact=reference||known.find(named)||(plan.intent==='similar'&&starters().find(named))
        const [direct,aliases]=plan.intent==='similar'&&exact?[[],[]]:await Promise.all([
          browse({q:plan.query}),
          knowledge?.find(plan.query,plan.intent==='similar'?{...taste.plan(''),intent:'search',query:plan.query}:plan,known,live).catch(()=>[])||[]
        ])
        const remote=aliases.length?await knowledge.reconcile(aliases,direct,live):direct
        if(!live()||plan.intent==='search')return {rows:[...remote,...known]}
        const first=exact||taste.rank([...remote,...known],state,{intent:'search',query:plan.query})[0]?.item
        if(!first)return {rows:[]}
        const cached=decor(first)
        ref=cached.genres?.length&&(reference||cached.themes?.length||cached.studio)?cached:await load(first)
        if(!live())return {rows:[]}
        related=(ref.related||[]).filter(general)
      }
      const tag=plan.genres[0]||ref?.genres?.map(taste.genre).find(Boolean)||plan.prefer?.at(-1)||analysis.genres[0]?.name
      const params={}
      if(plan.format==='movie'||(!plan.bothFormats&&plan.format==='any'&&plan.intent==='recommend'&&state.preferredFormat==='movie'))params.tipo='peliculas'
      if(plan.format==='series'||(!plan.bothFormats&&plan.format==='any'&&plan.intent==='recommend'&&state.preferredFormat==='series'))params.tipo='animes'
      if(tag&&!plan.anyGenre)params.genero=tag
      const subject=ref?decor(ref):null
      const cues=subject?[...taste.subjects(subject),...(subject.genres||[])].join(', '):
        plan.prefer?.length?[message,...plan.prefer].join(', '):message
      const specialized=!!(plan.sports?.length||plan.avoidSports?.length||plan.avoidThemes?.length||plan.minMinutes)
      const discover=!plan.profileOnly&&!!knowledge&&cues&&['recommend','similar'].includes(plan.intent)&&
        (specialized||plan.themes?.length||plan.prefer?.length||subject||plan.genres.length||cues.length>18&&!/seg[uú]n (?:mi|mis) (?:perfil|gustos)/i.test(cues))
      const [found,matched]=await Promise.all([Object.keys(params).length?browse(params):[],
        discover?knowledge.find(cues,plan,home,live).catch(()=>[]):[]])
      if(!live())return {rows:[]}
      await knowledge?.learn([...found,...related],live)
      if(!live())return {rows:[]}
      const precise=knowledge&&plan.sports?.length===1?plan.sports[0]:knowledge?.motif(message)
      const fits=row=>!precise||knowledge.evident(row,precise)
      if(plan.sports?.length||plan.avoidSports?.length)await knowledge?.learn(starterRows(),live)
      if(!live())return {rows:[]}
      const rows=[...matched,...related,...found,...home].filter(row=>!taste.upcoming(row)).map(decor)
      if(precise)return {rows:[...rows,...starters()].filter(fits),ref:subject}
      const explicitFilter=!!(plan.genres.length||plan.themes?.length)
      if(!explicitFilter&&!ref&&!plan.prefer?.length&&matched.some(item=>item.indexFocus?.length)&&taste.rank(matched,state,plan).length>=2)
        return {rows:matched.map(decor),ref:null}
      if(!plan.profileOnly&&(specialized||ref||plan.genres.length||plan.themes?.length||plan.minutes||plan.prefer?.length)&&
         (explicitFilter||['calm','joy'].includes(plan.vibe)||taste.rank(rows,state,plan,subject).length<4)){
        if(plan.vibe)await knowledge?.learn(starterRows(),live)
        if(!live())return {rows:[]}
        rows.push(...starters())
      }
      const seen=new Set()
      const take=rows.filter(row=>{
        if(row.genres?.length&&(!plan.themes?.length||row.summary||row.themes?.length)&&(!specialized||row.summary||row.sports?.length)&&(!(plan.minutes||plan.minMinutes)||taste.runtime(row)))return false
        const id=(row.source||'jk')+':'+row.slug
        if(seen.has(id))return false
        seen.add(id)
        return true
      })
      const extra=[]
      if((specialized||!rows.some(x=>x.genres?.length)||tag||plan.minutes||plan.avoid.length||plan.themes?.length||state.avoidGenres?.length||ref)
          &&(!knowledge||taste.rank(rows,state,plan,subject).length<4)){
        const count=plan.minutes||plan.genres.length>1?9:6
        for(let i=0;i<Math.min(take.length,count)&&live();i+=3){
          extra.push(...await Promise.all(take.slice(i,i+3).map(load)))
          if(taste.rank([...extra,...rows],state,plan,ref).length>=4)break
        }
      }
      return {rows:[...extra.map(decor),...rows],ref:ref?decor(ref):null}
    }
    const layouts=new Set(['facts','ratings','compare','time','focus','trending','taste','recommend','saved','continue','similar','search','empty'])
    const contextRows=history=>{
      const previous=history.at(-1)
      if(!previous?.items?.length)return []
      if(previous.layout!=='focus')return previous.items
      // Explaining one card preserves the numbering of the set.
      for(const past of history.slice(0,-1).reverse()){
        if(!past.items?.length)break
        if(past.layout!=='focus')return past.items.some(r=>taste.same(r.item,previous.items[0].item))?past.items:previous.items
      }
      return previous.items
    }
    const vector=item=>({genres:(item.genres||[]).map(taste.genre).filter(Boolean).slice(0,10),
      themes:taste.subjects(item),studio:item.studio?[clean(item.studio)]:[],minutes:taste.runtime(item)||0})
    const dispatch=async input=>{
      if(!direct)return null
      try{return await limit(direct(input),2600,null)}catch{return null}
    }
    function matchText(proof,analysis,item){
      const field=proof?.kind,value=proof?.value
      if(!value||!['themes','studio','genres'].includes(field)||!vector(item)[field].includes(value))return ''
      if(field==='themes'&&analysis.topics.includes(value)){
        const sample=analysis.seeds.find(row=>!taste.same(row,item)&&taste.subjects(row).includes(value))
        return sample?uiText('Comparte el tema «')+uiText(value)+uiText('» con «')+sample.title+'».':uiText('En tus elecciones también aparece «')+uiText(value)+'».'
      }
      if(field==='studio'&&analysis.studios.includes(value))return uiText('El estudio, ')+value+uiText(', ya aparece entre tus elecciones.')
      if(field==='genres'&&analysis.genres.some(g=>g.name===value))return uiText('Coincide con tu interés en ')+uiText(value).toLowerCase()+'.'
      return ''
    }
    const memory=new Map()
    function remember(row){
      if(!general(row)||!row.summary)return
      const id=(row.source||'jk')+':'+row.slug
      memory.delete(id)
      if(memory.size>=32)memory.delete(memory.keys().next().value)
      memory.set(id,row)
    }
    async function detail(item){
      if(!general(item)||item.source==='official')return
      const match=memory.get((item.source||'jk')+':'+item.slug)
      if(match&&taste.same(match,item))return match
      const current=decor(item)
      const full=current.summary&&current.genres?.length?current:await load(item)
      if(!general(full))return
      remember(full)
      return full
    }
    const descriptionAsked=message=>/\b(?:de qu[eé] (?:va|trata)|sinopsis|argumento|cu[eé]ntame|h[aá]blame|m[aá]s detalles|what(?:['’]s| is) .+ about|synopsis|plot|tell me more)\b/i.test(message)
    // A visible title is a possible referent. Explicit names, numbered choices,
    // searches and library commands keep their existing routing.
    function cardQuestion(message){
      const q=message.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
        .replace(/^(?:(?:mika|oye|y|and|please|por favor|dime|crees que|do you think) )+/,'')
        .replace(/ (?:please|por favor|sin spoilers?|no spoilers?|without spoilers?)$/,'')
        .replace(/\b(?:est[ae]|es[ae])(?: serie| pelicula| anime)?\b/g,'esta')
        .replace(/\b(?:this|that|it)(?: show| series| anime| movie)?\b/g,'it')
      const fit=q.replace(/^esta | esta$/g,'')
      if(/^(?:me )?(?:va|encaja|combina|cuadra)(?: bien)? (?:conmigo|con (?:mis (?:gustos|preferencias)|mi perfil))$/.test(fit)||
        /^me (?:(?:puede |va a |podria )?gustar(?:a|ia)?|(?:la |lo )?recomiendas)$/.test(fit)||
        /^(?:will|would|could|might) i (?:enjoy|like) it$/.test(q)||
        /^(?:is|would|does) it (?:suit me|(?:be )?(?:for me|my (?:kind of (?:show|series|anime|movie)|style))|(?:fit|match) my tastes?)$/.test(q))return 'fit'
      if(/^de que (?:se )?(?:va|trata)(?: esta| la serie| el anime| la pelicula)?$/.test(q)||
        /^(?:(?:cuentame|hablame|resume)(?: mas)?(?: de| sobre)?|cual es)(?: esta| (?:su|la) (?:historia|trama|premisa|sinopsis))?$/.test(q)||
        /^(?:what (?:s|is) it about|tell me (?:more )?about it|(?:what (?:is|s) )?(?:its |the )?(?:synopsis|story|plot|premise))$/.test(q))return 'story'
    }
    function fitReason(item){
      const copy=(es,en)=>globalThis.NekoLocale?.english?en:es
      const info=vector(item),analysis=taste.analyze(state)
      const avoid=info.genres.filter(g=>state.avoidGenres?.includes(g))
      if(state.dislikes?.some(r=>taste.same(r,item)))return copy('Marcaste este título como «No me interesa».','You marked this title as “Not interested”.')
      const signals=[]
      if(avoid.length)signals.push(copy('Incluye un género que prefieres evitar, ','It includes a genre you prefer to avoid, ')+uiText(avoid[0]).toLowerCase()+'.')
      for(const kind of ['genres','themes','studio']){
        const signal=info[kind].map(value=>matchText({kind,value},analysis,item)).find(Boolean)
        if(signal)signals.push(signal)
        if(signals.length===2)break
      }
      if(signals.length)return signals.join(' ')
      return analysis.genres.length?copy('No encontré coincidencias claras con tus gustos en esta ficha.','I found no clear match with your tastes in this listing.'):analysis.summary
    }
    async function premise(item,live){
      const usable=row=>typeof row?.summary==='string'&&row.summary.trim()&&!taste.privateMessage(row.summary)&&general(row)&&!row.hidden&&
        (!item.year||!row.year||String(item.year)===String(row.year))&&
        (!taste.format(item)||!taste.format(row)||taste.format(item)===taste.format(row))&&taste.same(row,item)
      const opening=row=>{
        const sentence=row.summary.trim().split(/(?<=[.!?])\s/)[0].replace(/\s+/g,' ')
        return sentence.length>245?sentence.slice(0,244).replace(/\s+\S*$/,'')+'…':sentence
      }
      if(usable(item))return opening(item)
      const cached=[...memory.values(),...(knowledge?.recent?.search(item.title)||[]),...all(),...starterRows(),...(radar?.known||[])].find(usable)
      if(cached)return opening(cached)
      if(!live()||!general(item)||item.source==='official'||!item.title||taste.privateMessage(item.title))return ''
      const rows=await limit(browse({q:item.title}),1800,[])
      const result=live()&&rows.find(usable)
      return result?opening(result):''
    }
    // One managed inference per turn. Only the original request can authorize a write.
    // Nothing in this phase can modify the profile.
    async function prepare(message,history,live,status,reference,original,selected){
      const previous=history.at(-1)
      const rows=contextRows(history).filter(r=>general(r?.item)).slice(0,4)
      const planner=globalThis.NekoMika
      const consult=async options=>{
        if(!available())return {routing:{status:'disabled'}}
        if(!planner)throw new Error('Mika is unavailable')
        const active=agent?.online()
        const slots=active&&agent.input(original)
        const task=slots?.action&&!slots.asks&&!['identify','discover','facts','ratings'].includes(options.hint)
        return planner.plan({call,live,status,state,message:original,...options,
          ...(active?{agent:true,prior:agent.prior(),privateContext:options.privateContext||slots.privateContext}:{}),
          ...(task&&slots.privateContext?{hint:'recommend'}:{})})
      }
      const slots=!reference&&agent?.online()&&agent.input(original)
      if(slots?.action&&!slots.asks&&!taste.identify(message)){
        const localTask=slots.privateContext?agent.arrange(original,call):null
        const advice=await consult({hint:'recommend',privateContext:slots.privateContext})
        if(!live())return
        if(localTask)advice.localTask=localTask
        return {advice,previous,rows,references:[],action:'recommend',local:taste.plan(message)}
      }
      const viewing=!reference&&planner?.history?.(original)
      if(viewing){
        const advice=await consult({hint:'facts',privateContext:true})
        return {advice,viewing,previous,rows,references:[],action:'history',local:{...taste.plan(''),intent:'search'}}
      }
      const guide=!reference&&globalThis.NekoGuide?.resolve(message)
      if(guide){
        const advice=await consult({hint:'help'})
        if(!live())return
        if(advice.error)return {advice}
        const local={...taste.plan(''),intent:'chat'}
        const directed=await dispatch({mode:'route',intent:'chat',instructions:true,message,count:rows.length})
        return {local,guide,previous,rows,advice,directed,action:'guide',references:[]}
      }
      const card=!reference&&selected&&cardQuestion(message)
      if(card){
        const item=card==='fit'&&selected.genres?.length?selected:await detail(selected)
        if(!live())return
        const target=globalThis.NekoMikaGoals.safe(item)&&taste.same(item,selected)?item:selected
        const rows=[{item:target}]
        const references=card==='story'&&planner?.evidence(rows).length?rows:[]
        const advice=await consult({hint:'focus',privateContext:card==='fit',references})
        if(!live())return
        return {card,advice,rows,references,action:'focus',local:{...taste.plan(''),intent:'chat'}}
      }
      let local=reference?{...taste.plan(''),intent:'similar',query:reference.title}:taste.plan(message,previous?.plan||previous?.question)
      if(!reference&&local.intent==='chat'&&/^(?:[¿¡ ]*para m[ií]|recomi[eé]ndame algo seg[uú]n)/i.test(message))local.intent='recommend'
      const finder=globalThis.NekoIdentify
      // A catalog-only session must not influence future online searches.
      const resetClues=available()&&previous?.routing?.status==='disabled'
      const description=!reference&&finder&&!resetClues?finder.description(message,previous):message
      const clueFollowUp=description!==message
      const rejected=clueFollowUp?finder.exclusions(message,previous):[]
      if(clueFollowUp){
        const format=taste.identificationFormat(message)
        local={...taste.plan(description),intent:'identify',query:'',format:format==='any'?previous.plan.format||taste.identificationFormat(description):format}
      }
      const identifying=!reference&&!!finder&&local.intent==='identify'
      const prior=previous?.plan
      const compare=!reference&&['chat','recommend'].includes(local.intent)&&rows.length>1&&comparison(message)
      const again=!!(prior?.profileOnly&&repeatProfile.test(message))
      const byTaste=!reference&&personal()&&(openPrompt(message)||byProfile(message)||again)
      const clues=planner?.clues(message,local,rows)||{}
      let ratingRequest=!reference&&!identifying&&globalThis.NekoScoreboard?.parse(message,previous)
      let factRequest=!identifying&&!ratingRequest&&!reference&&!clues.personal&&!clues.explain&&globalThis.NekoFacts?.parse(message,previous)
      // An open-ended question about what to watch is not by itself a request to measure a title.
      if(clues.choosing&&factRequest?.mode==='interpret'&&!factRequest.metric)factRequest=null
      // A recognized operation may need the model to interpret the unit of
      // measurement. That alone does not make the question a plot clue.
      const measurement=factRequest&&factRequest.mode!=='interpret'
      const discover=!identifying&&finder&&!reference&&!ratingRequest&&!measurement&&!byTaste&&!compare&&!again&&!trending(message)&&planner?.ambiguous?.(message,local,clues)
      // A loose interpretation request can still be an explicit title search.
      const titleSearch=identifying||discover&&planner.titleRequest(original)
      const hint=identifying?'identify':discover?'discover':reference?'similar':ratingRequest?'ratings':clues.greeting?'chat':clues.personal?local.intent:
        clues.explain?'analysis':measurement?'facts':compare?'compare':
        trending(message)?'trending':byTaste||again?'recommend':local.intent
      const origin=rows.length&&history.findLast(t=>t.items?.includes(rows[0]))
      const privateSelection=origin&&(origin.routing?.redacted||origin.plan?.profileOnly||
        ['profile','taste','saved','save','continue','recap','history'].includes(origin.route)||['taste','saved','continue'].includes(origin.plan?.intent))
      const publicRows=privateSelection?[]:rows.filter(r=>!['local','index'].includes(r.item.source))
      let references=[]
      const loadReferences=async()=>{
        if(!planner||!available()||reference||ratingRequest||factRequest&&!titleSearch)return []
        if(identifying||discover){
          if(!finder?.evidence)return []
          const format=identifying?local.format:taste.identificationFormat(message)
          try{references=await finder.evidence({text:description,format,rejected,live,call:titleSearch?call:null})}
          catch{references=[]}
        }else if(clues.explain){
          references=await planner.references({message,rows:publicRows,clues,call,
            known:()=>[...publicRows.map(r=>r.item),...all(),...starterRows()],detail,browse,live}).catch(()=>[])
        }else if(compare||clues.referring)references=publicRows
        return references
      }
      if(!live())return
      const advice=await consult({hint,loadReferences,clueFollowUp,followUp:!!previous,privateContext:!!(reference||byTaste||again||privateSelection&&(compare||clues.referring))})
      if(!live())return
      if(advice.error)return {advice}
      const {inference}=advice
      const fallbackClues=discover&&!inference&&!factRequest&&!local.genres?.length&&!local.themes?.length&&!local.sports?.length&&!local.avoidSports?.length
      // A request for another detail can be part of a title search too.
      // Keep explicit title searches even if retrieval found nothing.
      const awaitingClue=discover&&inference?.intent==='clarify'&&(references.length>0||titleSearch)
      if(!identifying&&finder&&(inference?.intent==='identify'||awaitingClue||fallbackClues)&&!ratingRequest&&!reference&&
          (discover||!factRequest&&local.intent==='chat'&&!clues.greeting&&!clues.personal&&!clues.explain)){
        factRequest=null
        local={...taste.plan(''),intent:'identify',query:'',format:taste.identificationFormat(message)}
      }
      if(advice.query&&!reference&&!clues.personal&&!clues.choosing&&!ratingRequest&&(!measurement||factRequest?.semantic)){
        if(inference.intent==='ratings'){
          const candidate=globalThis.NekoScoreboard?.parse(advice.query,previous)
          if(candidate){ratingRequest=candidate;factRequest=null}
        }else if(inference.intent==='facts'){
          const candidate=globalThis.NekoFacts?.parse(advice.query,previous)
          if(candidate&&!candidate.semantic)factRequest=candidate
        }else if(inference.intent==='search'&&!local.query&&local.intent==='chat'){
          local=combine(local,{intent:'search',query:advice.query},message)
        }else if(inference.intent==='recommend'&&local.intent==='chat'){
          const refined=taste.plan(advice.query)
          if(refined.intent==='recommend'&&!refined.query)local=refined
        }
      }
      const responds=!!inference&&!clues.choosing&&['analysis','chat','clarify','compare','help'].includes(inference.intent)
      if(responds&&factRequest?.semantic&&!factRequest.metric)factRequest=null
      const openChat=!reference&&!ratingRequest&&!factRequest&&!clues.greeting&&!clues.personal&&!identifying&&
        (clues.explain||responds&&!clues.referring&&!byTaste&&!again&&!compare&&!trending(message)&&
          !['saved','taste','continue','search','similar','identify'].includes(local.intent)&&!local.impossible)
      const directed=direct?await dispatch({mode:'route',intent:local.intent,factMode:factRequest?.mode,ratingMode:ratingRequest?.mode,message,count:rows.length,direct:!!reference,
        inference,conversation:!!openChat,useProfile:!!byTaste,compare:!!compare,trending:trending(message),
        inherited:!!(prior?.query&&prior.query===local.query&&!message.includes(local.query))}):null
      if(!live())return
      const action=factRequest?'facts':ratingRequest?'ratings':directed?.route||(openChat?'chat':compare?'compare':byTaste?'profile':local.intent)
      if(['saved','continue','taste','recommend'].includes(action)&&local.intent==='chat')local.intent=action
      return {local,description,rejected,rows,previous,advice,action,finder,factRequest,ratingRequest,references,directed,openChat,again}
    }
    // The library retains the last progress event per episode. It cannot prove
    // total play counts or a complete activity log for a particular date.
    function historyResults({day,last,finished},plan){
      const items=[]
      const date=new Date()
      if(day!==null)date.setDate(date.getDate()+day)
      const language=globalThis.NekoLocale?.english?'en':'es'
      const stamp=new Intl.DateTimeFormat(language,{dateStyle:'medium',timeStyle:'short'})
      if(state.remember!==false)for(const row of state.history||[]){
        if(!general(row)||row.hidden||row.restart||row.source==='local')continue
        const done=row.completed||row.duration>0&&row.seconds>=Math.max(row.duration-12,row.duration*.85)
        if(!done&&(finished||!(row.duration>0&&row.seconds>=2)))continue
        const seen=Number.isFinite(row.seenAt)?new Date(row.seenAt):null
        if(day!==null&&seen?.toDateString()!==date.toDateString())continue
        const reason=seen&&Number.isFinite(seen.getTime())?stamp.format(seen):uiText('Progreso guardado')
        items.push({item:pack(row),reason})
        if(last||items.length===4)break
      }
      const answer=state.remember===false?uiText('El historial está desactivado para este perfil.'):
        !items.length?uiText('No hay registros que coincidan en el historial de este perfil.'):
        finished?uiText('Episodios y películas con progreso completo en este perfil.'):uiText('Esto figura en el historial reciente de este perfil.')
      return {items,answer,plan,layout:items.length?'search':'empty'}
    }
    function conversation(advice){
      if(advice.routing?.redacted||advice.guesses?.length)return ''
      return ['chat','help','analysis','clarify','compare'].includes(advice.routing?.intent)?advice.reply:''
    }
    async function ask(message,history,live,status,reference=null,origin={}){
      if(!live()||taste.privateMessage(message)||reference&&!general(reference))return
      if(reference?.recap)return globalThis.NekoMika?.recap({reference,message,call,live,status,state,pack})
      const original=message
      message=globalThis.NekoLocale?.intent(message)??message
      const online=available()
      const selected=!reference&&globalThis.NekoMikaGoals?.safe(origin?.reference)?origin.reference:null
      const request=await prepare(message,history,live,status,reference,original,selected)
      if(!request||!live())return
      const {description,rows,previous,advice,action,finder,factRequest,ratingRequest,references,directed,openChat,again,guide}=request
      let {local}=request
      const {routing}=advice
      // Track the branch that supplied the visible prose. Equal text is not
      // proof of authorship, and a receipt alone only proves participation.
      if(routing?.status==='dialogue'&&routing.managed)routing.answerSource='catalog'
      if(online&&!available())return
      if(advice.error)return {question:original,answer:advice.error,items:[],layout:'empty',engine:'catalog',
        route:'chat',plan:{...taste.plan(''),intent:'chat'},routing,transient:true}
      if(agent?.online()&&routing?.managed&&!reference&&!request.card&&!['history','identify','facts','ratings'].includes(action)){
        const goal=await agent.interpret({text:original,local,rows,advice,call,live,status,
          reference:origin?.reference===undefined?undefined:selected,scope:origin?.scope})
        if(!live())return
        if(goal)return goal
      }
      const refs=(directed?.refs||[]).filter(i=>Number.isInteger(i)&&i>=0&&i<rows.length)
      const follow=previous?.layout==='focus'?rows.findIndex(r=>taste.same(previous.items[0]?.item,r.item)):-1
      const index=refs[0]??(follow>=0?follow:previous?.selected||0)
      const target=rows[index]
      const context={engine:routing?.managed?'online':'catalog',route:action,orchestrated:!!directed,steps:directed?.steps||[],routing}
      if(references.length&&openChat)context.premises=references.filter(r=>r.item.summary).map(r=>clean(r.item.title))
      const selection=lookup=>selected&&!lookup.order?.length&&!lookup.title&&!lookup.pair?.length&&!lookup.names?.length&&
        ['lookup','reviews','score'].includes(lookup.mode)&&!lookup.explain&&!lookup.picks&&!lookup.saved?
        [{layout:'focus',items:[{item:selected}]}]:history
      let turn
      if(action==='history'){
        turn=historyResults(request.viewing,local)
        if(turn.items.length&&routing.redacted&&advice.reply){
          turn.insight=advice.reply
          routing.answerSource='mixed'
        }
      }else if(action==='guide'&&guide){
        turn={answer:guide.answer,items:[],plan:local,layout:'empty'}
      }else if(action==='identify'&&finder){
        const guesses=advice.guesses
        turn=await finder.resolve({text:description,format:local.format,guesses,routing,call,live,knowledge,status,pack,
          evidence:references,reply:advice.reply,rejected:request.rejected,
          known:[...all(),...starterRows(),...(radar?.known||[])]})
      }else if(action==='chat'&&openChat){
        const answer=uiText('Ahora mismo solo tengo acceso al catálogo. Puedo buscar una obra por título o por pistas de su historia.')
        turn={answer,items:[],plan:{...taste.plan(''),intent:'chat',reply:''},layout:'empty'}
      }else if(action==='facts'&&factRequest){
        turn=await NekoFacts.resolve({request:factRequest,history:selection(factRequest),call,live,status,state,pack,interpreted:false,
          known:()=>[...all(),...starterRows(),...(radar?.known||[]),...(state.likes||[]),...(state.saved||[])]})
      }else if(action==='ratings'&&ratingRequest){
        turn=await NekoScoreboard.resolve({request:ratingRequest,message,history:selection(ratingRequest),state,live,status,pack,call,browse,load,knowledge,radar,dispatch,useLocal:false,
          known:()=>[...history.slice(-12).flatMap(t=>t.items.map(r=>r.item)),...all(),...starterRows(),...(radar?.known||[]),
            ...(state.likes||[]),...(state.saved||[]),...(state.history||[])]})
      }else if(['focus','related','save','compare'].includes(action)&&rows.some(r=>r.item.source==='index')&&
        (action==='compare'?(refs.length>=2?refs.map(i=>rows[i]):rows).some(r=>r.item.source==='index'):target?.item.source==='index')){
        const record=action==='compare'?(refs.length>=2?refs.map(i=>rows[i]):rows).find(r=>r.item.source==='index'):target
        const info=history.slice().reverse().find(t=>t.facts&&t.items.includes(record))
        const name='«'+record.item.title+'»'
        const note=action==='save'?uiText('No guardé ')+name+uiText('. Es una ficha informativa. '):
          name+uiText(' es una ficha del índice. ')
        turn={answer:note+uiText('Usa «Buscar en Neko» para comprobar si hay una edición disponible.'),
          items:[record],facts:info?.facts?{...info.facts,mode:'lookup',checked:1}:undefined,
          layout:'facts',plan:{...taste.plan(''),intent:'facts'}}
      }else if(action==='save'&&target&&saveSelection&&live()&&refs.length===1){
        const item=target.item
        const result=saveSelection(item)
        const answer=result==='saved'?uiText('Guardé «')+item.title+uiText('» en tu lista.'):result==='already'?
           '«'+item.title+uiText('» ya está en tu lista.'):uiText('No pude guardar esa opción.')
        turn={answer,items:[{item:pack(item),reason:result?uiText('En tu lista'):target.reason}],layout:'focus',plan:{...taste.plan(''),intent:'saved'}}
      }else if(action==='skip'){
        turn={answer:uiText('De acuerdo, dejé tu lista como estaba.'),items:[],plan:local}
      }else if(action==='clarify'||(['focus','related','save'].includes(action)&&!target)){
        turn={answer:rows.length?(globalThis.NekoLocale?.english&&rows.length===1?'There is ':uiText('Hay '))+rows.length+(rows.length===1?uiText(' opción'):uiText(' opciones'))+uiText(' en esta selección. Dime el título que te interesa.'):
          uiText('Necesito una selección para comparar. Pídeme opciones o dime qué título te interesa.'),items:[],plan:local}
      }else if(action==='hello'){
        turn={answer:/gracias/i.test(message)?uiText('¡Con gusto! Cuando quieras seguimos buscando.'):
          personal()?uiText('¿Partimos de tus gustos o prefieres descubrir algo distinto? También puedo comparar opciones y ajustar la duración.'):
          uiText('Puedo buscar una historia, comparar títulos y ayudarte a elegir según tu tiempo. ¿Qué te apetece ver?'),items:[],plan:local}
      }else if(action==='focus'){
        status(uiText('Mirando la ficha de ')+clean(target.item.title)+'…','search')
        const item=request.card?target.item:await detail(target.item)||target.item
        if(!live())return
        const current=decor(item)
        const annotation=radar?.annotate?.(item)
        const minutes=taste.runtime(current)
        const timing=minutes?uiText('Dura ')+(globalThis.Catalog?.runtimeLabel?.(minutes)||minutes+' min')+(taste.format(current)==='series'?uiText(' por episodio.'):'.'):''
        const why=clean(target.reason).replace(/[. ]+$/,'')
        const tags=(current.genres||[]).map(taste.genre).filter(Boolean).slice(0,2).map(uiText).join(uiText(' y ')).toLowerCase()
        const describe=request.card==='story'||descriptionAsked(message)
        const desc=describe?await premise(current,live):annotation?.line
        if(!live())return
        const interest=why.startsWith(uiText('Por tu interés en '))?why.slice(uiText('Por tu interés en ').length):''
        const name='«'+current.title+'»'
        const explanation=interest?uiText('Te propuse ')+name+uiText(' por tu interés en ')+interest+'.':
          why===uiText('En tu lista')?name+uiText(' está en tu lista.'):
          why.startsWith(uiText('Comparte '))?name+uiText(' comparte ')+why.slice(uiText('Comparte ').length)+'.':
          tags?uiText('En ')+name+uiText(' encontrarás ')+tags+'.':name+'.'
        const about=desc?name+' · '+desc:uiText('No tengo una sinopsis verificada de ')+name+'.'+(tags?uiText(' La ficha la clasifica en ')+tags+'.':'')
        const prose=(describe?[about,timing]:[explanation,desc,timing]).filter(Boolean).join(' ')
        const short=/cu[aá]nto dura/i.test(message)
        const answer=short?(timing?name+' '+timing[0].toLowerCase()+timing.slice(1):uiText('Aún no tengo una duración confirmada para ')+name+'.'):prose
        if(request.card==='fit'){
          // The provider received no profile information. Credit the local evidence only.
          turn={answer:fitReason(current),items:[{item:pack(current),reason:timing}],layout:'focus',plan:local}
        }else turn={answer,items:[{item:pack(current),reason:target.reason}],layout:'focus',plan:previous?.plan||local,selected:0}
      }else{
        if(action==='related'){
          reference=target.item
          const parsed=taste.plan(message)
          local={...parsed,intent:'similar',query:reference.title}
        }else if(action==='compare'&&refs.length>1)local=taste.plan(message)
        const options=(action==='compare'&&refs.length>=2?refs.map(i=>rows[i]):rows).filter(r=>r.item.source!=='index')
        const last=previous?{...previous,items:options}:null
        turn=await decide(message,history,live,status,reference,local,last,action==='compare',again,advice)
      }
      if(!turn||!live()||online&&!available())return
      if(routing?.redacted&&['saved','continue'].includes(action)&&turn.items.length&&routing.intent===action){
        turn.answer=advice.reply
        routing.answerSource='provider'
      }
      if(advice.reply&&!routing.redacted){
        const {intent}=routing
        const aligned=title=>turn.items.some(({item})=>exactTitle(item,title))
        const matched=['recommend','similar'].includes(intent)&&advice.guesses.length&&
          advice.guesses.every(aligned)&&exactTitle(turn.items[0]?.item||{},advice.guesses[0])
        // Provider prose leads the conversation. Verified catalog data and local
        // confirmations stay authoritative for measurements and library actions.
        if(['hello','chat'].includes(action)&&conversation(advice)||
           request.card==='story'&&['focus','analysis','chat'].includes(intent)&&!advice.guesses?.length&&
             NekoMika.supportedSynopsis(advice.reply,references)||
           !request.card&&action==='focus'&&intent==='focus'&&references.some(r=>r.item===target?.item)&&descriptionAsked(message)||
           action==='compare'&&turn.ai&&!turn.unmatched&&intent==='compare'&&references.length||
           ['recommend','similar','related'].includes(action)&&matched&&!turn.plan?.trending&&!turn.plan?.impossible){
          turn.answer=advice.reply
          routing.answerSource='provider'
        }else if(['recommend','similar','related'].includes(action)&&['recommend','similar'].includes(intent)&&
                 advice.guesses.length&&!matched&&turn.items.length&&!turn.plan?.trending){
          turn.answer=uiText('El catálogo de Neko encontró estas opciones para tu búsqueda.')
        }else if(['ratings','facts'].includes(action)&&turn.items.length&&intent===action){
          turn.insight=advice.reply
          routing.answerSource='mixed'
        }
      }
      const presented=await present(turn,{message,local,action,context,directed,live,card:request.card})
      if(presented)presented.question=original
      return presented
    }
    async function present(turn,{message,local,action,context,directed,live,card}){
      const analysis=taste.analyze(state)
      const basis=turn.plan||local
      const presentation=await dispatch({mode:'present',intent:basis.intent,route:turn.layout==='facts'?'facts':action,minutes:basis.minutes||basis.minMinutes||0,
        trending:!!basis.trending,items:turn.items.map(row=>vector(row.item)),prefs:{themes:analysis.topics,
        studio:analysis.studios.slice(0,6).map(clean),genres:analysis.genres.slice(0,8).map(g=>g.name)}})
      if(!live())return
      const layout=layouts.has(presentation?.layout)?presentation.layout:turn.layout
      const evidence=turn.items[0]&&matchText(presentation?.proof?.[0],analysis,turn.items[0].item)
      if(evidence&&!card&&turn.layout!=='facts'&&(action==='profile'||action==='focus'&&!descriptionAsked(message))&&!turn.answer.toLowerCase().includes(presentation.proof[0].value.toLowerCase())&&
         !/cu[aá]nto dura/i.test(message)){
        turn.answer+=' '+evidence
        if(context.routing?.answerSource==='provider')context.routing.answerSource='mixed'
      }
      return {...turn,...context,orchestrated:!!(directed&&presentation),question:message,ai:context.engine==='online',layout}
    }
    async function decide(message,history,live,status,reference,local,prev,compare,again,advice){
      if(again&&!reference)local.intent='recommend'
      if(local.impossible)return {question:message,answer:uiText('Esas condiciones no dejan un formato o un intervalo de tiempo válido. ¿Qué límite prefieres mantener?'),items:[],plan:local}
      if(!compare&&!trending(message)&&!['search','continue','saved'].includes(local.intent)&&(state.learning||state.likes.length))await enrich(live)
      if(!live())return
      const analysis=taste.analyze(state)
      const model=advice.inference?{...advice.inference,query:advice.query,reply:advice.reply}:null
      const useProfile=!reference&&!compare&&local.intent==='recommend'&&!local.query&&!local.genres.length&&
        !local.avoid.length&&!local.minutes&&local.format==='any'&&!local.bothFormats&&
        (analysis.genres.length||analysis.topics.length||analysis.studios.length||['movie','series'].includes(state.preferredFormat))&&
        (openPrompt(message)||byProfile(message)||again)&&!trending(message)
      const plan=compare?{...local,intent:'chat'}:useProfile?{...local,profileOnly:true}:combine(local,model,message)
      if(!reference&&!local.query&&!['saved','continue','taste'].includes(local.intent)){
        if(trending(message)){
          Object.assign(plan,{...local,intent:'recommend',trending:true,query:''})
        }
        const themes=local.themes||[]
        if(themes.length&&!local.avoidThemes?.length&&!local.genres.length&&!local.avoid.length&&!/\b(?:sin|no|menos|evita)\b/i.test(message)&&!compare){
          Object.assign(plan,{intent:'recommend',themes,query:'',genres:[]})
        }
      }
      if(!compare&&!reference&&knowledge&&!local.query&&plan.intent==='recommend'&&!plan.trending){
        const scene=/\b(?:quiero|busco|sobre|historias?|trama|mundo|donde|acerca|personajes?|protagonista|pasado|tragedia|imagina|ambientad[oa]|necesito)\b/i.test(message)
        if(scene&&message.length>=15){
          if(!local.genres.length)plan.genres=[]
          if(local.format==='any')plan.format='any'
        }
      }
      const prefer=preference(message,local,state)
      if(!compare&&!reference&&!plan.trending&&['recommend','chat'].includes(plan.intent)&&!local.query){
        const normalized=message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
        const positive=!/\b(?:no quiero|sin|nada de|evita)\s+(?:algo |una |que me haga )?(?:reir|llorar|tranquil|relaj|emocion|alegr|sonreir|divert)/.test(normalized)
        const requested=positive&&(/\b(?:reir|alegrar\w*|carcajadas|sonreir|divertid[ao]s?|animarme)\b/.test(normalized)?'joy':
          /\b(?:desconectar|relajar\w*|tranquil[ao]|reconfortante|dia largo|cansad[ao]|liger[ao]|no sea demasiado intenso)\b/.test(normalized)?'calm':
          /\b(?:llorar|emocionarme|conmover\w*)\b/.test(normalized)?'moving':'')
        const vibe=requested
        if(vibe){
          plan.vibe=vibe
          if(!prefer.length&&!local.genres?.length&&!local.themes?.length){
            const soft=({joy:['Comedia'],calm:['Recuentos de la vida','Comedia'],moving:['Drama'],tense:['Suspenso','Misterio'],curious:['Misterio','Ciencia ficción'],epic:['Aventura','Acción']})[vibe]
            prefer.push(...soft.filter(g=>!local.avoid.includes(g)&&!state.avoidGenres?.includes(g)))
          }
        }
      }
      if(prefer.length&&!compare&&!plan.trending&&!plan.themes?.length){
        plan.intent='recommend'
        plan.genres=local.genres
        plan.format=local.format
        plan.prefer=prefer
      }
      if(plan.prefer?.length||plan.themes?.length||plan.trending)delete plan.profileOnly
      if(compare){
        const options=prev.items.filter(row=>general(row.item)).slice(0,4)
        const quick=byLength(message)
        const eligible=options.filter(({item})=>{
          if(taste.matches)return taste.matches(item,local,state)
          const genres=(item.genres||[]).map(taste.genre).filter(Boolean)
          if(local.format!=='any'&&local.format!==taste.format(item))return false
          if(local.avoid.length&&(!genres.length||genres.some(g=>local.avoid.includes(g))))return false
          if(local.minutes&&(!taste.runtime(item)||taste.runtime(item)>local.minutes))return false
          return local.genres.every(g=>genres.includes(g))
        })
        if(!eligible.length||quick&&!eligible.some(r=>taste.runtime(r.item))){
          return {question:message,answer:eligible.length?uiText('No tengo duraciones verificadas para comparar estas opciones.'):
            uiText('No puedo confirmar que alguna de estas opciones cumpla tus condiciones.'),items:options,unmatched:true,layout:'compare',ai:false,plan:prev.plan||plan}
        }
        const timed=eligible.filter(r=>taste.runtime(r.item)).sort((a,b)=>taste.runtime(a.item)-taste.runtime(b.item))
        const shortest=timed[0]
        // A sentence can mention an option to reject or contrast it. A
        // mention, its length and display order never imply a winner.
        const minimum=quick&&timed.length&&timed.filter(r=>taste.runtime(r.item)===taste.runtime(shortest.item))
        const best=quick?minimum.length===1&&shortest:eligible.length===1&&eligible[0]
        if(!best){
          const normalize=s=>' '+String(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
          const prose=normalize(model?.reply)
          const mentionsOption=eligible.some(({item})=>[item.title,...(item.aliases||[])].some(t=>t&&prose.includes(normalize(t))))
          return {question:message,answer:uiText('Aquí puedes comparar las fichas disponibles.'),items:options,layout:'compare',
            ai:!quick&&mentionsOption&&eligible.length===options.length,plan:prev.plan||plan}
        }
        if(best){
          const picked=best.item
          const types=[...new Set((picked.genres||[]).map(taste.genre).filter(Boolean))].slice(0,2)
          const length=row=>{
            const n=taste.runtime(row.item)
            return (globalThis.Catalog?.runtimeLabel?.(n)||n+' min')+(taste.format(row.item)==='series'?uiText(' por episodio'):'')
          }
          let answer=uiText('Elegiría «')+picked.title+'»'
          if(quick)answer=uiText('De las fichas con duración conocida, «')+picked.title+uiText('» requiere menos tiempo. Dura ')+length(best)+'.'
          else{
            answer+=types.length===2?uiText(' por la mezcla de ')+types.map(uiText).join(uiText(' y ')).toLowerCase()+'.':'.'
            if(shortest&&shortest!==best&&taste.runtime(best.item)>taste.runtime(shortest.item))
              answer+=uiText(' Si tienes poco tiempo, «')+shortest.item.title+uiText('» dura ')+length(shortest)+'.'
            else if(taste.runtime(picked))answer+=uiText(' Dura ')+length(best)+'.'
          }
          return {question:message,answer,items:options,layout:'compare',selected:options.indexOf(best),ai:false,plan:prev.plan||plan}
        }
      }
      if(more.test(message))
        plan.exclude=history.slice(-3).flatMap(turn=>turn.items.map(row=>row.item))
      if(plan.intent==='taste')status(uiText('Leyendo tus preferencias…'))
      else status(uiText('Buscando en el catálogo…'),'search')
      const {rows,ref,ranked}=await candidates(plan,analysis,live,reference,message,advice.guesses)
      if(!live())return
      let ordered=ranked||taste.rank(rows,state,plan,ref)
      if(plan.intent==='recommend'&&!plan.profileOnly&&!plan.trending&&!more.test(message)&&ordered.length>1){
        const recentLeads=history.slice(-4).filter(t=>t.plan?.intent==='recommend'&&t.question!==message&&t.layout!=='focus')
          .map(t=>t.items[0]?.item).filter(Boolean)
        const old=item=>recentLeads.some(prev=>taste.same(prev,item))
        const original=ordered[0]
        const match=({item})=>!plan.prefer?.length||plan.prefer.some(g=>item.genres?.some(tag=>taste.genre(tag)===g))
        const alt=ordered.slice(1,5).find(r=>!old(r.item)&&match(r)&&(!plan.vibe||!r.item.tragic||!['joy','calm'].includes(plan.vibe))&&
          (r.score==null||original.score==null||r.score>=original.score-9))
        if(old(original.item)&&alt)ordered=[alt,...ordered.filter(r=>r!==alt)]
      }
      if(!plan.profileOnly&&!plan.trending&&['recommend','similar'].includes(plan.intent)&&advice.guesses?.length){
        // Suggestions can only promote an eligible, verified edition.
        const preferred=advice.guesses.map(title=>ordered.find(r=>exactTitle(r.item,title))).filter(Boolean)
        ordered=[...new Set([...preferred,...ordered])]
      }
      const picks=ordered.slice(0,4)
      for(const {item} of picks)remember(item)
      const topics=(picks[0]?.item.indexFocus||[]).filter(t=>taste.themes.includes(t))
      const items=picks.map(({item,reason})=>({
        item:pack(item),reason,
        ...(plan.trending&&Number.isInteger(item.trendRank)&&item.trendRank>0&&item.trendRank<=24?{trendRank:item.trendRank}:{})
      }))
      if(['recommend','taste','similar'].includes(plan.intent)&&items.length){
        discoveries=[...items.map(row=>row.item),...discoveries].filter((item,i,list)=>list.findIndex(other=>item.slug===other.slug&&item.source===other.source)===i).slice(0,32)
      }
      let answer=''
      if(plan.trending){
        answer=items.length?uiText('Coinciden con las tendencias mundiales de AniList y están en Neko. Actualizado a las ')+new Date(radar.fetchedAt*1000).toLocaleTimeString(globalThis.NekoLocale?.english?'en-US':'es-CO',{hour:'2-digit',minute:'2-digit',hour12:false})+'.':
          !state.ratingsOnline?uiText('Activa «Valoraciones en internet» en Preferencias para consultar tendencias.'):
          !radar?.fetchedAt?uiText('No hay datos de tendencias recientes. Puedes seguir buscando en el catálogo.'):uiText('No encontré coincidencias nuevas entre las tendencias y tus filtros.')
        for(const row of items)row.reason=uiText('Tendencia en AniList · ')+row.reason
      }else if(plan.intent==='taste'){
        answer=analysis.summary
        const learned=analysis.genres.find(g=>!state.genres.includes(g.name))
        const sample=analysis.seeds.find(row=>row.genres?.some(g=>taste.genre(g)===learned?.name))||analysis.seeds[0]
        if(sample){
          const signal=state.likes.some(row=>taste.same(row,sample))?uiText('marcaste que te gusta'):
            state.saved.some(row=>taste.same(row,sample))?uiText('guardaste'):uiText('viste')
          if(learned)answer+=uiText(' También tengo en cuenta el género «')+uiText(learned.name)+uiText('» porque ')+signal+' «'+sample.title+'».'
          else answer+=uiText(' Para elegir estos títulos tuve en cuenta que ')+signal+' «'+sample.title+'».'
          if(sample.studio)answer+=uiText(' Doy más peso a otras obras de ')+sample.studio+'.'
        }
        if(analysis.topics.length)answer+=uiText(' En tus elecciones aparece el tema «')+uiText(analysis.topics[0])+'».'
        if(analysis.cooled.length)answer+=uiText(' Bajé un poco el peso de ')+uiText(analysis.cooled[0]).toLowerCase()+uiText(' por varios inicios que dejaste pendientes.')
      }else if(plan.intent==='chat')answer=local.reply||uiText('Prueba a pedirme una serie o una película.')
      else if(plan.intent==='continue')answer=items.length?uiText('Puedes seguir por aquí.'):uiText('No tienes anime pendiente con el progreso activado.')
      else if(plan.intent==='saved')answer=items.length?uiText('Encontré estos títulos en tu lista.'):uiText('No encontré coincidencias en tu lista.')
      else if(plan.intent==='search')answer=items.length?uiText('Esto encontré para «')+plan.query+'».':uiText('No encontré «')+plan.query+uiText('» en el catálogo. Prueba con el título original.')
      else if(plan.intent==='similar'&&!ref)answer=uiText('No pude identificar «')+plan.query+uiText('». Prueba con el nombre que aparece en su ficha.')
      else if(plan.profileOnly){
        if(!items.length)answer=uiText('No encontré más coincidencias con tus gustos entre estas fichas. Prueba a pedirme un género concreto.')
        else{
          const why=items[0].reason.split(' · ')[0]
          answer=uiText('Empezaría por «')+items[0].item.title+'»'
          if(why.startsWith(uiText('Por tu interés en ')))answer=uiText('Por tu interés en ')+why.slice(uiText('Por tu interés en ').length)+uiText(', empezaría por «')+items[0].item.title+'»'
          else if(why.startsWith(uiText('Comparte')))answer+='. '+why
          answer+='.'
        }
      }
      else if(!items.length)answer=uiText('No encontré títulos que cumplan todos los filtros en las fichas consultadas. Prueba con menos condiciones.')
      else if(ref)answer=uiText('Si te gustó ')+ref.title+uiText(', empezaría por aquí.')
      else if(items.length&&knowledge?.motif(message)){
        answer=uiText('Encontré estas opciones de ')+knowledge.motif(message)+'.'
      }
      else if(topics.length&&!plan.prefer?.length&&!plan.genres.length&&!plan.minutes&&!plan.avoid.length&&!plan.themes?.length){
        const cue=topics.map(t=>uiText(t).toLowerCase()).join(uiText(' y '))
        answer=uiText('Para ')+cue+uiText(', empezaría por «')+items[0].item.title+'».'
      }
      else if(plan.prefer?.length&&!plan.genres.length){
        const first=items[0].item
        const tag=plan.prefer.find(g=>first.genres?.some(v=>taste.genre(v)===g))
        answer=tag?uiText('Empezaría por «')+first.title+uiText('». Para lo que buscas, di prioridad a ')+tag.toLowerCase()+'.':
          uiText('No encontré una coincidencia clara con el tono que buscas. Estas opciones cumplen los demás filtros.')
      }
      else if(plan.genres.length||plan.avoid.length||plan.minutes||plan.minMinutes||plan.themes?.length||plan.avoidThemes?.length){
        const first=items[0].item
        const chosen=new Set((state.genres||[]).map(taste.genre))
        const extra=first.genres?.map(taste.genre).filter(g=>g&&analysis.genres.some(f=>g===f.name)&&!plan.genres.includes(g))||[]
        const favorite=extra.find(g=>chosen.has(g))
        const length=taste.runtime(first)
        const minutes=length&&(plan.minutes||plan.minMinutes)?uiText(' Dura ')+(globalThis.Catalog?.runtimeLabel?.(length)||length+' min')+(taste.format(first)==='series'?uiText(' por episodio.'):'.'):''
        answer=uiText('Empezaría por «')+first.title+'».'+minutes
        if(plan.themes?.length){
          const shared=plan.themes.filter(t=>taste.subjects(first).includes(t))
          if(shared.length)answer+=uiText(' En su ficha encontré ')+shared.slice(0,3).map(v=>'«'+uiText(v)+'»').join(uiText(' y '))+'.'
        }
        else if(favorite)answer+=uiText(' También coincide con uno de los géneros que elegiste, ')+uiText(favorite).toLowerCase()+'.'
        else if(extra.length)answer+=uiText(' También encaja con el interés por ')+uiText(extra[0]).toLowerCase()+uiText(' que sugiere tu perfil.')
        else if(plan.avoid.length)answer+=uiText(' Descarté las fichas que incluyen ')+plan.avoid.map(uiText).join(uiText(' o ')).toLowerCase()+'.'
      }
      else answer=items.length?uiText('Estas fichas coinciden con los filtros de búsqueda.'):uiText('Necesito una pista más para darte una respuesta útil.')
      const {exclude,reply:unused,...filters}=plan
      if(exclude?.length&&plan.intent==='recommend')filters.alternatives=true
      const layout=filters.minutes?'time':filters.trending?'trending':filters.intent==='taste'?'taste':undefined
      const hints=layout==='taste'?criteria({genres:analysis.genres.map(g=>g.name),themes:analysis.topics,
        avoid:state.avoidGenres,format:state.preferredFormat}):topics.length?
        criteria({...filters,themes:[...topics,...(filters.themes||[])]}):undefined
      const evidence=picks.find(row=>row.item.indexType)?.item.indexType
      return {question:message,answer,items,ai:!!model,plan:filters,layout,criteria:hints,evidence}
    }
    return {ask,enrich,top,examples,detail,available,forget:()=>{discoveries=[];memory.clear()}}
  }
  globalThis.NekoCurator={create,stateFrom,combine,general}
})()
