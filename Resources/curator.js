;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const taste=NekoTaste
  const general=taste.allowed
  const clean=s=>String(s||'').trim().slice(0,120)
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
  const onlyCompare=message=>byLength(message)||/^[¿¡ ]*compara(?:me|r)?(?: estas?| las| los| estos| opciones| alternativas| t[ií]tulos| pel[ií]culas| series| entre| s[ií])*\s*[!?.]*$/i.test(message)
  function preference(message,plan,state){
    if(plan.query||plan.trending||!['recommend','chat'].includes(plan.intent))return []
    const q=message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    if(/\b(?:sin|no quiero|evita|nada de)\s+(?:algo |una |que me haga )?(?:reir|llorar|relajar\w*|tranquil\w*|desconectar)/.test(q))return []
    const tags=/\b(?:reir\w*|carcajadas|alegrarme)\b/.test(q)?['Comedia']:
      /\b(?:desconectar|relajar\w*|tranquil[oa]|dia largo|cansad[oa]|liger[ao]|reconfortante)\b/.test(q)?['Recuentos de la vida','Comedia']:
      /\b(?:llorar|lagrimas)\b/.test(q)?['Drama']:[]
    return tags.filter(g=>!plan.avoid.includes(g)&&!state.avoidGenres?.includes(g))
  }
  function needsModel(message,plan=taste.plan(message),options=0){
    const fact=globalThis.NekoFacts?.parse(message)
    if(fact&&!fact.semantic)return false
    if(globalThis.NekoScoreboard?.parse(message)||taste.privateMessage(message)||['search','similar','saved','continue','taste'].includes(plan.intent)||trending(message))return false
    if(options&&comparison(message))return !onlyCompare(message)
    if(plan.intent==='recommend'&&(byProfile(message)||openPrompt(message)&&/para m[ií]/i.test(message)))return false
    if(/\b(?:siento|[aá]nimo|necesito|cansad[oa]|relajar\w*|desconectar|emocion\w*|pensar|tranquil\w*|sutil|intens[oa]|sorprend\w*|estoy|llorar|re[ií]r|prefiero|quiero sentir|final feliz|para cuando|para un d[ií]a)\b/i.test(message))return true
    return !(plan.genres.length||plan.avoid.length||plan.sports?.length||plan.avoidSports?.length||plan.minutes||plan.format!=='any'||taste.subjects({summary:message}).length)
  }
  function criteria(data){
    const safe=(list,fn)=>[...new Set((Array.isArray(list)?list:[]).map(fn).filter(Boolean))].slice(0,5)
    return {genres:safe(data.genres,taste.genre),avoid:safe(data.avoid,taste.genre),
      themes:safe(data.themes,t=>taste.themes.includes(t)&&t),
      format:['movie','series'].includes(data.format)?data.format:'any'}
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
        .filter(turn=>turn&&typeof turn.question==='string'&&!taste.privateMessage(turn.question)&&typeof turn.answer==='string').map(turn=>({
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
          engine:turn.engine==='apple'||turn.ai?'apple':'catalog',orchestrated:turn.orchestrated===true,
          routing:globalThis.NekoMika?.record(turn.routing),
          premises:Array.isArray(turn.premises)?turn.premises.slice(0,3).map(clean):undefined,
          insight:turn.routing?.version&&typeof turn.insight==='string'?turn.insight.slice(0,600):undefined,
          route:typeof turn.route==='string'?turn.route.slice(0,18):'',
          unmatched:turn.unmatched===true,
          evidence:['semantic','alias','topics'].includes(turn.evidence)?turn.evidence:undefined,
          selected:Number.isInteger(turn.selected)&&turn.selected>=0&&turn.selected<4?turn.selected:0,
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
    if(['recommend','similar'].includes(result.intent)){
      const canon=arr=>[...new Set((Array.isArray(arr)?arr:[]).map(taste.genre).filter(Boolean))].slice(0,2)
      if(!result.avoid.length)result.avoid=canon(model.avoid).filter(g=>!local.genres.includes(g))
      if(!result.genres.length&&!result.query&&!result.avoid.length)result.genres=canon(model.genres).slice(0,1)
      if(!local.bothFormats&&result.format==='any'&&['series','movie'].includes(model.format))result.format=model.format
      if(!result.minutes&&Number.isInteger(model.minutes)&&model.minutes>0&&model.minutes<360&&/\d/.test(message))result.minutes=model.minutes
    }
    return result
  }
  function create({state,pack,persist,data,call,continuing,radar,knowledge,direct,saveSelection}){
    let discoveries=[]
    const decor=row=>{
      const card=knowledge?.decorate(row)||row
      return radar?radar.decorate(card):card
    }
    const all=()=>[...discoveries,...pool(data())].map(decor)
    const available=()=>globalThis.companionStatus==='available'&&state.assistantAI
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
    async function candidates(plan,analysis,live,reference,message){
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
        if(past.layout!=='focus')return past.items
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
    const descriptionAsked=message=>/\b(?:de qu[eé] (?:va|trata)|sinopsis|argumento|cu[eé]ntame|h[aá]blame|m[aá]s detalles)\b/i.test(message)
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
    // The plan ties Apple's decision, tools and context to a single turn.
    // Nothing in this phase can modify the profile.
    async function prepare(message,history,live,status,reference,original){
      const previous=history.at(-1)
      const rows=contextRows(history).filter(r=>general(r?.item)).slice(0,4)
      const planner=globalThis.NekoMika
      const guide=!reference&&globalThis.NekoGuide?.resolve(message)
      if(guide){
        const advice=planner?await planner.plan({call,live,status,state,message:original,previous,rows,hint:'help',support:globalThis.NekoGuide.evidence?.(guide,state)}):{}
        if(!live())return
        const local={...taste.plan(''),intent:'chat'}
        const directed=await dispatch({mode:'route',intent:'chat',instructions:true,message,count:rows.length,
          localEnabled:available(),inference:advice.inference})
        return {local,guide,previous,rows,planner,advice,directed,action:'guide',references:[],clues:{}}
      }
      let local=reference?{...taste.plan(''),intent:'similar',query:reference.title}:taste.plan(message,previous?.plan||previous?.question)
      if(!reference&&local.intent==='chat'&&/^(?:[¿¡ ]*para m[ií]|recomi[eé]ndame algo seg[uú]n)/i.test(message))local.intent='recommend'
      const finder=globalThis.NekoIdentify
      const description=!reference&&finder?finder.description(message,previous):message
      if(description!==message)local={...taste.plan(description),intent:'identify',query:''}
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
      const hint=identifying?'identify':discover?'discover':reference?'similar':ratingRequest?'ratings':clues.greeting?'help':clues.personal?local.intent:
        clues.explain?'chat':measurement?'facts':compare?'compare':
        byTaste||again||trending(message)?'recommend':local.intent==='chat'?'':local.intent
      const references=!identifying&&planner&&state.assistantAI&&clues.explain&&!reference&&!ratingRequest&&!factRequest?
        await planner.references({message,rows,clues,call,known:()=>[...rows.map(r=>r.item),...all(),...starterRows()],detail,browse,live}).catch(()=>[]):[]
      if(!live())return
      const advice=planner?await planner.plan({call,live,status,state,message:description===message?original:description,previous,rows,hint,references}):{}
      if(!live())return
      const {inference,providers,remoteFallback}=advice
      const fallbackClues=discover&&!inference&&!factRequest&&!local.genres?.length&&!local.themes?.length&&!local.sports?.length&&!local.avoidSports?.length
      if(!identifying&&finder&&(inference?.intent==='identify'||fallbackClues)&&!ratingRequest&&!reference&&
          (discover||!factRequest&&local.intent==='chat'&&!clues.greeting&&!clues.personal&&!clues.explain)){
        factRequest=null
        local={...taste.plan(''),intent:'identify',query:'',format:taste.identificationFormat(message)}
      }
      if(advice.query&&!reference&&!clues.personal&&!clues.choosing&&!ratingRequest&&!measurement){
        if(inference.intent==='ratings'){
          const candidate=globalThis.NekoScoreboard?.parse(advice.query,previous)
          if(candidate){ratingRequest=candidate;factRequest=null}
        }else if(inference.intent==='facts'){
          const candidate=globalThis.NekoFacts?.parse(advice.query,previous)
          if(candidate&&!candidate.semantic)factRequest=candidate
        }else if(inference.intent==='recommend'&&local.intent==='chat'){
          const refined=taste.plan(advice.query)
          if(refined.intent==='recommend'&&!refined.query)local=refined
        }
      }
      const responds=!!inference&&!clues.choosing&&['analysis','chat','clarify'].includes(inference.intent)&&
        (advice.reply||inference.reasoning==='deep')
      const openChat=!reference&&!ratingRequest&&!factRequest&&!clues.greeting&&!clues.personal&&
        (clues.explain||responds&&!clues.referring&&!byTaste&&!again&&!trending(message)&&
          (local.intent==='chat'||inference.intent==='analysis'&&!local.query&&!local.minutes&&!local.genres.length&&
            !/\b(?:recom\w*|sugiere\w*|quiero|necesito|busco|siento|estoy|opciones|similar)\b/i.test(message)))
      const needed=!factRequest&&!ratingRequest&&!reference&&!again&&!openChat&&needsModel(message,local,rows.length)
      const directed=direct?await dispatch({mode:'route',intent:local.intent,factMode:factRequest?.mode,interpretFact:!!factRequest?.semantic,ratingMode:ratingRequest?.mode,perspective:!!ratingRequest?.lens,message,count:rows.length,direct:!!reference,
        inference,providers,remoteFallback,conversation:!!openChat,analysis:!!(openChat||clues.explain||compare||!clues.choosing&&inference?.intent==='analysis'),
        localEnabled:!advice.declined&&available(),needsModel:needed,useProfile:!!byTaste,compare:!!compare,trending:trending(message),
        inherited:!!(prior?.query&&prior.query===local.query&&!message.includes(local.query))}):null
      if(!live())return
      const action=factRequest?'facts':ratingRequest?'ratings':directed?.route||(openChat?'chat':compare?'compare':byTaste?'profile':local.intent)
      if(['saved','continue','taste','recommend'].includes(action)&&local.intent==='chat')local.intent=action
      return {local,description,rows,previous,planner,clues,advice,action,finder,factRequest,ratingRequest,references,directed,openChat,needed,again}
    }
    async function ask(message,history,live,status,reference=null){
      if(!live()||taste.privateMessage(message)||reference&&!general(reference))return
      if(reference?.recap)return globalThis.NekoMika?.recap({reference,message,call,live,status,state,pack})
      const original=message
      message=globalThis.NekoLocale?.intent(message)??message
      const request=await prepare(message,history,live,status,reference,original)
      if(!request||!live())return
      const {description,rows,previous,planner,clues,advice,action,finder,factRequest,ratingRequest,references,directed,openChat,needed,again,guide}=request
      let {local}=request
      const {routing}=advice
      const refs=(directed?.refs||[]).filter(i=>Number.isInteger(i)&&i>=0&&i<rows.length)
      const follow=previous?.layout==='focus'?rows.findIndex(r=>taste.same(previous.items[0]?.item,r.item)):-1
      const index=refs[0]??(follow>=0?follow:previous?.selected||0)
      const target=rows[index]
      const context={engine:'catalog',route:action,orchestrated:!!directed,steps:directed?.steps||[],routing}
      if(references.length&&openChat)context.premises=references.filter(r=>r.item.summary).map(r=>clean(r.item.title))
      let turn
      if(action==='guide'&&guide){
        if(advice.reply&&routing?.intent==='help')context.engine='apple'
        turn={answer:context.engine==='apple'?advice.reply:guide.answer,items:[],plan:local,layout:'empty'}
      }else if(action==='identify'&&finder){
        const guesses=advice.guesses?.length?advice.guesses:await planner?.identify?.({advice,message:original,call,live,status,state})
        if(!live())return
        turn=await finder.resolve({text:description,format:local.format,guesses,routing,call,live,knowledge,status,pack,
          known:[...all(),...starterRows(),...(radar?.known||[])]})
      }else if(action==='chat'&&openChat){
        const answer=advice.reply||(!available()?uiText('Ahora mismo solo tengo acceso al catálogo. Puedo buscar una obra por título o por pistas de su historia.'):
          uiText('Necesito un poco más de contexto. ¿Qué obra o concepto quieres que analice?'))
        if(advice.reply)context.engine='apple'
        turn={answer,items:[],plan:{...taste.plan(''),intent:'chat',reply:''},layout:'empty'}
      }else if(action==='facts'&&factRequest){
        let request=factRequest
        if(request.semantic&&directed?.engine==='apple'&&available()){
          status(uiText('Interpretando la pregunta en este Mac…'))
          try{
            request=await NekoFacts.interpret(request,message,previous,call)
            context.engine='apple'
          }catch{context.fallback=true}
          if(!live())return
        }
        turn=await NekoFacts.resolve({request,history,call,live,status,state,pack,interpreted:context.engine==='apple',
          known:()=>[...all(),...starterRows(),...(radar?.known||[]),...(state.likes||[]),...(state.saved||[])]})
      }else if(action==='ratings'&&ratingRequest){
        turn=await NekoScoreboard.resolve({request:ratingRequest,message,history,state,live,status,pack,call,browse,load,knowledge,radar,dispatch,useLocal:directed?.engine==='apple'&&available(),
          known:()=>[...history.slice(-12).flatMap(t=>t.items.map(r=>r.item)),...all(),...starterRows(),...(radar?.known||[]),
            ...(state.likes||[]),...(state.saved||[]),...(state.history||[])]})
        if(turn?.lens)context.engine='apple'
        else if(directed?.engine==='apple')context.fallback=true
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
        const item=await detail(target.item)||target.item
        if(!live())return
        const current=decor(item)
        const annotation=radar?.annotate?.(item)
        const minutes=taste.runtime(current)
        const timing=minutes?uiText('Dura ')+(globalThis.Catalog?.runtimeLabel?.(minutes)||minutes+' min')+(taste.format(current)==='series'?uiText(' por episodio.'):'.'):''
        const why=clean(target.reason).replace(/[. ]+$/,'')
        const tags=(current.genres||[]).map(taste.genre).filter(Boolean).slice(0,2).map(uiText).join(uiText(' y ')).toLowerCase()
        const describe=descriptionAsked(message)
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
        turn={answer,items:[{item:pack(current),reason:target.reason}],layout:'focus',plan:previous?.plan||local,selected:0}
      }else{
        if(action==='related'){
          reference=target.item
          const parsed=taste.plan(message)
          local={...parsed,intent:'similar',query:reference.title}
        }else if(action==='compare'&&refs.length>1)local=taste.plan(message)
        const options=(action==='compare'&&refs.length>=2?refs.map(i=>rows[i]):rows).filter(r=>r.item.source!=='index')
        const last=previous?{...previous,items:options}:null
        const interpret=directed?directed.engine==='apple':needed&&available()
        turn=await decide(message,history,live,status,reference,local,last,action==='compare',again,interpret,context)
      }
      if(!turn||!live())return
      if(action==='compare'&&turn.ai===false&&context.engine==='apple'){
        context.engine='catalog'
        context.fallback=true
      }
      if(directed?.model&&directed.model!=='apple'&&planner){
        await planner.reason({provider:directed.model,routing,turn,message:original,rows:references.length?references:clues.referring?rows:[],action,call,live,status,state})
        if(!live())return
      }
      const presented=await present(turn,{message,local,action,context,directed,live})
      if(presented)presented.question=original
      return presented
    }
    async function present(turn,{message,local,action,context,directed,live}){
      const analysis=taste.analyze(state)
      const basis=turn.plan||local
      const presentation=await dispatch({mode:'present',intent:basis.intent,route:turn.layout==='facts'?'facts':action,minutes:basis.minutes||basis.minMinutes||0,
        trending:!!basis.trending,items:turn.items.map(row=>vector(row.item)),prefs:{themes:analysis.topics,
        studio:analysis.studios.slice(0,6).map(clean),genres:analysis.genres.slice(0,8).map(g=>g.name)}})
      if(!live())return
      const layout=layouts.has(presentation?.layout)?presentation.layout:turn.layout
      const evidence=turn.items[0]&&matchText(presentation?.proof?.[0],analysis,turn.items[0].item)
      if(evidence&&turn.layout!=='facts'&&(action==='profile'||action==='focus'&&!descriptionAsked(message))&&!turn.answer.toLowerCase().includes(presentation.proof[0].value.toLowerCase())&&
         !/cu[aá]nto dura/i.test(message))turn.answer+=' '+evidence
      return {...turn,...context,orchestrated:!!(directed&&presentation),question:message,ai:context.engine==='apple',layout}
    }
    async function decide(message,history,live,status,reference,local,prev,compare,again,interpret,context){
      if(again&&!reference)local.intent='recommend'
      if(local.impossible)return {question:message,answer:uiText('Esas condiciones no dejan un formato o un intervalo de tiempo válido. ¿Qué límite prefieres mantener?'),items:[],plan:local}
      if(!compare&&!trending(message)&&!['search','continue','saved'].includes(local.intent)&&(state.learning||state.likes.length))await enrich(live)
      if(!live())return
      const analysis=taste.analyze(state)
      let model
      if(!reference&&!again&&available()&&interpret){
        status(uiText('Mika está pensando en este Mac…'))
        const input={message,previous:prev?.question||'',genres:taste.genres,
          tastes:[...analysis.genres.slice(0,5).map(row=>row.name),...analysis.seeds.slice(0,3).map(row=>clean(row.title))],
          options:(prev?.items||[]).map(row=>row.item).filter(general).slice(0,4).map(row=>clean(row.title))}
        model=await limit(call('companion',JSON.stringify(input)).then(JSON.parse),16000,null)
        if(model&&typeof model.intent==='string')context.engine='apple'
        else {model=null;context.fallback=true}
        if(!live())return
      }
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
        const inferred=positive&&['calm','joy','moving','tense','curious','epic'].includes(model?.vibe)?model.vibe:''
        const vibe=requested||inferred
        if(vibe){
          plan.vibe=vibe
          if(!prefer.length&&!local.genres?.length&&!local.themes?.length){
            const soft=({joy:['Comedia'],calm:['Recuentos de la vida','Comedia'],moving:['Drama'],tense:['Suspenso','Misterio'],curious:['Misterio','Ciencia ficción'],epic:['Aventura','Acción']})[vibe]
            prefer.push(...soft.filter(g=>!local.avoid.includes(g)&&!state.avoidGenres?.includes(g)))
          }
        }
        const proposals=(model?.genres||[]).map(taste.genre).filter(g=>g&&!local.avoid.includes(g)&&!state.avoidGenres?.includes(g))
        if(proposals.length)plan.inferredGenres=[...new Set(proposals)].slice(0,3)
        if(model&&!plan.query){
          plan.genres=local.genres
          plan.format=local.format
          plan.avoid=local.avoid
          plan.minutes=local.minutes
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
        const reply=typeof model?.reply==='string'?model.reply.trim().slice(0,360):''
        const key=s=>s.normalize('NFC').toLowerCase()
        const choice=eligible.slice().sort((a,b)=>b.item.title.length-a.item.title.length)
          .find(row=>key(reply).split(/[«»“”"()\n]/).some(t=>t.trim()===key(row.item.title))||
            key(reply).split(/[^\p{L}\p{N}]+/u).includes(key(row.item.title)))
        const timed=eligible.filter(r=>taste.runtime(r.item)).sort((a,b)=>taste.runtime(a.item)-taste.runtime(b.item))
        const shortest=timed[0]
        const wanted=local.genres.length?local.genres:prefer
        const suggested=(Array.isArray(model?.genres)?model.genres:[]).map(taste.genre).filter(Boolean)
        const matches=(r,genres)=>(r.item.genres||[]).some(g=>genres.includes(taste.genre(g)))
        const fit=eligible.find(r=>matches(r,wanted))
        const inferred=eligible.find(r=>matches(r,suggested))
        const best=(quick&&shortest)||fit||inferred||choice||eligible[0]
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
          return {question:message,answer,items:options,layout:'compare',selected:options.indexOf(best),ai:!!(inferred||choice)&&!fit&&!quick,plan:prev.plan||plan}
        }
      }
      if(more.test(message))
        plan.exclude=history.slice(-3).flatMap(turn=>turn.items.map(row=>row.item))
      if(plan.intent==='taste')status(uiText('Leyendo tus preferencias…'))
      else status(uiText('Buscando en el catálogo…'),'search')
      const {rows,ref,ranked}=await candidates(plan,analysis,live,reference,message)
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
      const reply=typeof model?.reply==='string'?model.reply.trim().slice(0,360):''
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
      }else if(plan.intent==='chat')answer=reply||local.reply||uiText('Prueba a pedirme una serie o una película.')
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
      else answer=reply||(items.length?uiText('Empezaría por «')+items[0].item.title+'».':uiText('Necesito una pista más para darte una respuesta útil.'))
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
  globalThis.NekoCurator={create,stateFrom,combine,general,needsModel}
})()
