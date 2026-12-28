;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste
  const rows=value=>Array.isArray(value)?value:[]
  const uid=x=>(x.source||'jk')+':'+x.slug
  const now=()=>Date.now()/1000
  const text=t=>typeof t==='string'?t.trim():''
  const union=(...lists)=>[...new Set(lists.flatMap(rows).filter(Boolean))]
  function index(feed){
    const age=now()-feed?.fetchedAt
    if(!(age>=-60&&age<86400))return []
    return rows(feed.items).slice(0,24).filter(entry=>entry?.id>0&&text(entry.title)&&
      T.allowed({...entry,slug:String(entry.id)})).map((entry,i)=>({
        ...entry,synonyms:rows(entry.aliases),position:i+1
      }))
  }
  function choose(item,entries){
    if(!T.allowed(item)||item.source==='official'||T.upcoming(item)||!entries.length)return null
    const chosen=NekoRatings.identify(item,entries)
    if(!chosen)return null
    if(chosen.idMal&&item.idMal&&String(chosen.idMal)!==String(item.idMal))return null
    return chosen
  }
  function merge(item,match,live){
    if(!match)return item
    const genres=union(item.genres,rows(match.genres).map(T.genre))
    const enriched={...item,genres,studio:item.studio||match.studio,year:item.year||match.year,
      tags:match.tags,themes:T.subjects({...item,tags:match.tags}),trendId:match.id}
    if(live)enriched.trendRank=match.position
    if(match.score>0&&match.score<=100)enriched.reception={score:match.score/10,votes:match.votes||0}
    return enriched
  }
  function bounded(map,key,value,max){
    map.delete(key)
    map.set(key,value)
    if(map.size>max)map.delete(map.keys().next().value)
  }
  function create({state,data,call,update}){
    let feed=null,last=0,entries=[],run=0,task=null
    const enrichedThemes=new Map()
    const readings=new Map(),remembered=new Map(),notes=new Map(),lookup=new Map(),ratings=new Map()
    const editions=new Map(),byTitle=new Map()
    function rebuild(){
      byTitle.clear()
      for(const entry of entries){
        const keys=[...NekoPlatforms.describe(entry).names.keys()]
        if(entry.idMal)keys.push('mal/'+entry.idMal)
        for(const key of keys){
          if(!byTitle.has(key))byTitle.set(key,[])
          byTitle.get(key).push(entry)
        }
      }
    }
    const editorialKey=(title,year,type)=>[NekoPlatforms.name(title).key,year,type].join('/')
    for(const row of rows(globalThis.nekoEditorial)){
      if(!row.themes?.length||!row.line||!row.themes.every(t=>T.themes.includes(t)))continue
      const key=editorialKey(row.title,row.year,row.type)
      editions.set(key,editions.has(key)?null:row)
    }
    function editorial(item){
      if(!state.assistantAI||!editions.size||!T.allowed(item))return
      const kind=NekoPlatforms.describe(item).kind
      const type=kind==='movie'?uiText('película'):['tv','ona'].includes(kind)?'serie':''
      return editions.get(editorialKey(item.title,item.year,type))
    }
    function rate(item,summary){
      if(!state.ratingsOnline||!T.allowed(item)||!summary.used)return
      const votes=Math.max(0,...rows(summary.rows).filter(r=>!r.reference).map(r=>r.votes||0))
      bounded(ratings,uid(item),{score:summary.average,votes,spread:summary.panel?.spread},64)
      bounded(readings,uid(item),{at:Number.isSafeInteger(summary.at)?Math.min(now(),summary.at):now(),year:item.year,title:item.title,rows:summary.rows,panel:summary.panel},64)
    }
    const live=()=>!!(state.ratingsOnline&&feed&&!feed.stale&&now()-feed.fetchedAt<3600)
    function match(item){
      if(!state.ratingsOnline||!feed||now()-feed.fetchedAt>=86400||!T.allowed(item))return null
      const key=[uid(item),item.title,item.year,item.type,item.idMal].join('|')
      if(!lookup.has(key)){
        const keys=[...NekoPlatforms.describe(item).names.keys()]
        if(item.idMal)keys.push('mal/'+item.idMal)
        const possible=union(...keys.map(k=>byTitle.get(k)))
        bounded(lookup,key,choose(item,possible),600)
      }
      return lookup.get(key)
    }
    function register(item){
      if(!T.allowed(item)||item.source==='official')return
      const {slug,source,title,type,format,status,year,image,poster,genres,studio,runtime,duration,idMal,themes,summary}=item
      bounded(remembered,uid(item),{slug,source,title,type,format,status,year,image,poster,genres,studio,runtime:runtime||duration,
        idMal,themes,summary:text(summary).slice(0,1200)},64)
    }
    function decorate(item){
      if(!T.allowed(item))return item
      const old=remembered.get(uid(item))
      const note=editorial(item)||(state.assistantAI&&notes.get(uid(item)))
      const r=merge(item,match(item),live())
      const themes=union(r.themes,old?.themes,note?.themes,state.assistantAI?enrichedThemes.get(uid(item)):[])
      const reception=state.ratingsOnline?ratings.get(uid(item))||r.reception:null
      if(!old&&!themes.length&&!reception)return r
      return {...r,reception,genres:r.genres?.length?r.genres:old?.genres,studio:r.studio||old?.studio,
        runtime:r.runtime||old?.runtime,themes,summary:r.summary||old?.summary}
    }
    function trends(){
      if(!live())return []
      const found=new Map()
      const home=data()
      const candidates=['gallery','featured','top','latest','recent','ovas','donghua'].flatMap(key=>rows(home?.[key]))
      for(const item of [...candidates,...remembered.values()]){
        if(!T.allowed(item)||item.hidden)continue
        const hit=match(item)
        if(!hit||found.has(hit.id))continue
        const row=decorate(item)
        found.set(hit.id,{...row,number:''})
      }
      return [...found.values()].sort((a,b)=>a.trendRank-b.trendRank)
    }
    function load(){
      if(!state.ratingsOnline)return Promise.resolve()
      if(task)return task
      if(feed&&live()||last&&now()-last<120)return Promise.resolve()
      const n=++run
      last=now()
      const accept=raw=>{
        if(n!==run||!state.ratingsOnline)return
        feed=JSON.parse(raw)
        entries=index(feed)
        rebuild()
        lookup.clear()
        update()
      }
      task=(async()=>{
        try{
          accept(await call('trends','read'))
          if(n===run&&feed?.stale)accept(await call('trends','refresh'))
        }catch{}finally{if(n===run)task=null}
      })()
      return task
    }
    function clear(){
      run++;feed=null;entries=[];task=null;last=0;lookup.clear();ratings.clear();readings.clear();byTitle.clear()
    }
    function annotate(item){
      const prepared=editorial(item)
      if(prepared)return prepared
      const note=notes.get(uid(item))
      return state.assistantAI&&note&&note.basis===text(item.summary).slice(0,1050)?note:null
    }
    async function analyze(item){
      if(!T.allowed(item)||!state.assistantAI||globalThis.companionStatus!=='available')return
      const basis=text(item.summary).slice(0,1050)
      if(basis.length<50)return
      const hit=annotate(item)
      if(hit)return hit
      const input={message:basis,genres:T.themes,tastes:[],options:[],previous:'',mode:'editorial'}
      try{
        const answer=JSON.parse(await call('companion',JSON.stringify(input)))
        if(!state.assistantAI)return
        const result={basis,themes:rows(answer.themes).filter(t=>T.themes.includes(t)),line:text(answer.line).slice(0,300)}
        if(result.line||result.themes.length){
          bounded(notes,uid(item),result,32)
          return result
        }
      }catch{}
    }
    function rememberReading(item,themes){
      if(themes.length&&T.allowed(item)&&state.assistantAI)bounded(enrichedThemes,uid(item),themes,32)
    }
    return {load,clear,trends,decorate,register,analyze,annotate,rate,rememberReading,
      forget:()=>{notes.clear();enrichedThemes.clear()},forgetReadings:()=>enrichedThemes.clear(),
      get fetchedAt(){return live()?feed.fetchedAt:0},get stale(){return !!feed&&!live()},
      reading(item){
        const snapshot=readings.get(uid(item))
        if(state.ratingsOnline&&snapshot&&now()-snapshot.at<900&&snapshot.title===item.title&&
          (!item.year||!snapshot.year||Number(snapshot.year)===Number(item.year)))return snapshot
      },
      get known(){return [...remembered.values()]}}
  }
  function reception(summary){
    const distinct=rows(summary?.rows).filter(row=>!row.reference&&Number.isFinite(row.value))
    if(!distinct.length)return ''
    if(distinct.length===1)return uiText('Una sola fuente con nota comparable, ')+distinct[0].label+'.'
    const marks=distinct.map(row=>row.value)
    const delta=Math.max(...marks)-Math.min(...marks)
    const number=n=>n.toFixed(1).replace('.',globalThis.NekoLocale?.english?'.':',')
    return distinct.length+uiText(' fuentes comparables · ')+number(summary.average)+uiText('/10 de media. ')+
      uiText('Las notas van de ')+number(Math.min(...marks))+' a '+number(Math.max(...marks))+
      (delta>=1.5?uiText(' y muestran diferencias de criterio.'):'.')
  }
  const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  const unsafe=/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@]|https?:|www\.|\/users\/|\/home\/|(?:\d[\s().-]*){7}|18\s*\+|\+\s*18\b|\b(?:neko1-|nekoguest\s|sk-|sess-|bearer\s|auth[_ -]?token|api[_ -]?key|private key|secret[_ -]?key)|\b(?:hentai\w*|ecchi|erotic[ao]?|nsfw|adults?|adult[ao]s?|explicit sex|sexo explicito|porn\w*|xxx|r[- ]?18|contrasena|correo|telefono|celular|direccion|usuario|identificacion|tarjeta|password|documento|domicilio|clave|codigo de acceso|me llamo|mi nombre es|email|token|codigo de seguridad|cuenta bancaria)\b/u
  const safe=(s,min,max)=>typeof s==='string'&&s.length>=min&&s.length<=max&&s===s.trim()&&!unsafe.test(fold(s))
  function publicCard(item){
    if(!T.allowed(item)||item.hidden||item.source==='local')return
    const {title,type,summary,genres,year}=item
    if(!safe(title,1,180)||!safe(summary,30,1800)||!safe(type,1,20)||
        !/^(serie|series|tv|pelicula|movie|ova|ona|especial|special|tv_short)$/.test(fold(type))||
        !rows(genres).length||genres.length>14||!genres.every(g=>safe(g,1,50)))return
    const card={title,type,genres:[...genres],summary}
    if(year!=null&&year!==''){
      if(!Number.isInteger(year)&&!(typeof year==='string'&&/^\d{4}$/.test(year)))return
      card.year=Number(year)
      if(card.year<1900||card.year>new Date().getFullYear()+1)return
    }
    return card
  }
  function insight({el,icon,item,resolve,call,line,state,radar,chat=false,showReading,onMood}){
    if(state.assistantCloud===false||state.assistantAI===false||!resolve&&!publicCard(item))return
    const node=el('section','nr-cloud')
    const header=el('div','nr-cloud-head'),intro=el('div','nr-cloud-intro')
    const caption=uiText('Análisis de Mika en línea · Solo se envía la ficha pública a OpenAI o Anthropic.')
    intro.append(el('small','',showReading?uiText('Mika en línea · Solo la ficha pública'):caption))
    const controls=el('div','nr-cloud-controls'),status=el('div','nr-cloud-status')
    status.setAttribute('role','status')
    const results=el('div','nr-cloud-results')
    results.setAttribute('aria-live','polite')
    const button=el('button','nr-deepen')
    button.type='button'
    button.title=caption
    button.setAttribute('aria-description',caption)
    button.append(icon('glint',15),el('span','',uiText('Profundizar')))
    controls.append(button)
    header.append(intro,controls)
    node.append(header,status,results)
    let pending=null,closed=false
    function reset(mood='idle'){
      pending=null
      const restore=status.contains?.(globalThis.document?.activeElement)
      controls.setAttribute('aria-busy','false')
      button.disabled=!!results.childElementCount
      status.replaceChildren()
      if(!closed&&line.isConnected)onMood?.(mood)
      if(!closed&&restore)(button.disabled?results.querySelector('summary'):button)?.focus({preventScroll:true})
    }
    function cancel(){
      if(!pending)return
      const sent=pending.sent
      reset()
      if(sent)call('secondOpinion','stop').catch(()=>{})
    }
    button.onclick=async()=>{
      if(closed||pending||!line.isConnected||button.disabled||state.assistantAI===false||state.assistantCloud===false)return
      const job={sent:false}
      const valid=()=>pending===job&&!closed&&line.isConnected&&state.assistantAI!==false&&state.assistantCloud!==false
      pending=job
      const keyboard=globalThis.document?.activeElement===button
      controls.setAttribute('aria-busy','true')
      button.disabled=true
      const stop=el('button','nr-cloud-stop',uiText('Cancelar'))
      stop.type='button'
      stop.prepend(icon('close',13))
      stop.onclick=cancel
      const book=globalThis.profileBook
      const color=book?.profiles?.find(p=>p.id===book.active)?.color
      const companion=chat&&globalThis.NekoAvatars?.mika(color,34,resolve?'search':'think')
      status.replaceChildren(el('span','',uiText('Mika está revisando la ficha…')),stop)
      if(companion)status.prepend(companion)
      onMood?.('think')
      if(keyboard)stop.focus({preventScroll:true})
      const fallback=uiText('No pude completar la lectura. Puedes seguir usando la ficha.')
      let error=''
      try{
        const current=resolve?await resolve():item
        if(!valid())return
        const card=current&&publicCard(current)
        if(!card){error=uiText('Esta ficha aún no tiene una sinopsis pública apta para ampliar el análisis.');return}
        job.sent=true
        if(companion)NekoAvatars.react(companion,'think')
        const answer=JSON.parse(await call('secondOpinion',JSON.stringify({provider:'mika',...card})))
        if(!valid())return
        if(!answer||Array.isArray(answer)||typeof answer!=='object'){error=fallback;return}
        if(!Object.keys(answer).length)return
        if(answer.error){
          error=NekoMika.cloudMessage(answer.code??answer.error)||fallback
          return
        }
        const {line:note,themes,model,provider}=answer
        if(!NekoMika.managedModel(answer)||typeof note!=='string'||note.length>180||!safe(T.modelProse(note),15,180)||/[#{}\[\]|\/\x60]/.test(note)||
           !rows(themes).length||themes.length>4||
           new Set(themes).size!==themes.length||!themes.every(t=>T.themes.includes(t))){error=fallback;return}
        const block=el('div','nr-cloud-reading'),tags=el('div','nr-tags')
        const evidence=fold([card.summary,...card.genres].join(' '))
        const supported=themes.filter(t=>t==='Viajes en el tiempo'?/tiempo|time travel|bucle temporal|viaj\w* al pasado/.test(evidence)&&
          /viaj\w* (?:en|a traves de) el tiempo|viaj\w* al pasado|time travel|bucle temporal|maquina del tiempo|retroced\w* en el tiempo/.test(evidence):
          t==='Vida escolar'?/\b(?:escuel\w*|escolar\w*|instituto|colegio|school|estudiante\w*|academia|secundaria|preparatoria|aula|alumn\w*)\b/.test(evidence):true)
        for(const topic of supported)tags.append(el('span','',uiText(topic)))
        const personal=T.analyze(state)
        const topic=supported.find(t=>personal.topics.includes(t))
        const favorite=card.genres.map(T.genre).find(g=>personal.genres.some(p=>p.name===g))
        const avoid=card.genres.map(T.genre).find(g=>state.avoidGenres.includes(g))
        const seed=topic&&personal.seeds.find(row=>!T.same(row,current)&&T.subjects(row).includes(topic))
        const why=avoid?uiText('Ten en cuenta que incluye ')+uiText(avoid).toLowerCase()+uiText(', que prefieres evitar.'):
          seed?uiText('Comparte «')+uiText(topic)+uiText('» con «')+seed.title+uiText('», una de tus elecciones.'):
          topic?uiText('El tema «')+uiText(topic)+uiText('» también aparece en tus elecciones.'):
          favorite?uiText('Va con tu interés en ')+uiText(favorite).toLowerCase()+'.':''
        const meter=Number.isSafeInteger(answer.tokensIn)&&answer.tokensIn>0&&Number.isSafeInteger(answer.tokensOut)&&answer.tokensOut>0
        Object.assign(block.dataset,{model,provider,managed:'true',cached:String(answer.cached===true)})
        if(meter)Object.assign(block.dataset,{tokensIn:String(answer.tokensIn),tokensOut:String(answer.tokensOut)})
        const engine=el('details','nr-engine')
        const origin=answer.cached?uiText('Lectura guardada'):uiText('Cómo lo analicé')
        const label=el('summary','',origin)
        const source=provider==='anthropic'?'Anthropic':'OpenAI'
        engine.append(label,el('small','',source+' · '+model+(meter?' · '+answer.tokensIn+uiText(' de entrada y ')+answer.tokensOut+uiText(' de salida'):'')+
          (answer.cached?uiText(' · Sin otra consulta'):'')+uiText('. La relación con tus gustos se calcula en este dispositivo.')))
        results.append(block)
        if(showReading){
          showReading({block,note,why,topics:supported,tags,engine})
          header.hidden=true
        }else{
          block.append(el('div','nr-line',note))
          if(why)block.append(el('div','nr-affinity',why))
          if(supported.length)block.append(tags)
          block.append(engine)
          intro.firstElementChild.textContent=chat?card.title:uiText('Una mirada más de cerca')
          button.replaceChildren(icon('check',14),el('span','',uiText('Leído')))
        }
        if(state.assistantAI)radar?.rememberReading?.(current,supported)
      }catch{error=fallback}
      finally{
        if(pending===job){
          reset(error?'oops':results.childElementCount?'happy':'idle')
          if(error&&!closed&&line.isConnected)status.append(icon('alert',14),el('span','',error))
        }
      }
    }
    return {node,caption,close(){closed=true;cancel()}}
  }
let nextReaderID=0
  function reader({el,icon,item,reviews,line,radar,state,call,persist,accent=0}){
    let closed=false,loading=false,online=false,deepening=false
    const panel=el('section','nr-reader')
    panel.id='mika-reading-'+(++nextReaderID)
    panel.setAttribute('aria-label',uiText('Análisis de Mika'))
    const mark=el('div','nr-mark')
    const mika=globalThis.NekoAvatars?.mika(accent,38,'idle')
    mark.append(mika||icon('glint',20))
    const react=mood=>{if(mika&&!closed)NekoAvatars.react(mika,mood)}
    const body=el('div','nr-content'),local=el('div','nr-local')
    const quote=el('div','nr-quote'),note=el('span','nr-line'),mode=el('small','nr-engine')
    const speaker=()=>el('strong','nr-speaker','Mika ')
    quote.setAttribute('aria-live','polite')
    quote.append(speaker(),mode,note)
    const empty=el('span','nr-empty',uiText('Aún no tengo suficiente información sobre este título.'))
    quote.append(empty)
    const context=el('details','nr-context'),summary=el('summary','nr-summary')
    const score=el('span','nr-score'),subjects=el('span','nr-subjects')
    const toggle=el('span','nr-toggle',uiText('Detalles'))
    toggle.append(icon('down',14))
    summary.append(score,subjects,toggle)
    const evidence=el('div','nr-evidence')
    const framing=el('div','nr-framing'),tags=el('div','nr-tags')
    const facts=el('div','nr-reception'),sample=el('div','nr-reviews')
    evidence.append(framing,tags,facts,sample)
    context.append(summary,evidence)
    local.append(quote,context)
    body.append(local)
    panel.append(mark,body)
    line.after(panel)
    let extra=false,personalReason=''
    function refresh(){
      if(closed)return
      const data=reviews?.summary()
      const sources=rows(data?.rows).filter(row=>Number.isFinite(row.value))
      const values=sources.filter(row=>!row.reference)
      const picks=data?.panel
      const decimal=value=>value.toFixed(1).replace('.',globalThis.NekoLocale?.english?'.':',')
      const average=values.length===1?values[0].value:data?.average
      score.replaceChildren()
      if(values.length&&Number.isFinite(average)){
        const count=values.length===sources.length?String(values.length):
          values.length+(globalThis.NekoLocale?.english?' of ':' de ')+sources.length
        score.append(icon('rank',14),el('b','',decimal(average)+'/10'),
          el('span','',count+' '+uiText(sources.length===1?'fuente':'fuentes')))
      }
      facts.textContent=reception(data)
      sample.textContent=picks?uiText('En ')+picks.count+uiText(' reseñas destacadas de AniList, la mediana es ')+decimal(picks.median)+'/10. '+
        (picks.spread>=3?uiText('Las opiniones varían bastante. '):'')+uiText('Se muestra aparte de la nota.'):''
      context.hidden=!(extra||facts.textContent||sample.textContent)
      empty.hidden=!!(loading||online||note.textContent||!context.hidden||cloud)
      if(!empty.hidden)mode.textContent=''
      else if(!online&&!loading&&!note.textContent)mode.textContent=uiText('Datos de catálogo')
    }
    function showSubjects(topics){
      subjects.textContent=topics.slice(0,2).map(uiText).join(' · ')
    }
    function showReading({block,note:answer,why,topics,tags:themes,engine}){
      if(closed||!line.isConnected)return
      online=true
      const restore=body.contains?.(globalThis.document?.activeElement)
      const reading=el('div','nr-quote')
      reading.append(speaker(),el('span','nr-line',answer))
      const hint=why||personalReason
      framing.textContent=hint===answer?'':hint
      showSubjects(topics)
      evidence.replaceChildren(framing,themes,facts,sample,engine)
      extra=true
      // Move the existing disclosure, preserving its open state as ratings arrive.
      local.replaceChildren()
      local.hidden=true
      block.append(reading,context)
      refresh()
      if(restore)summary.focus?.({preventScroll:true})
    }
    // A late local result may update the evidence, but not interrupt an explicit reading.
    function onMood(mood){
      deepening=mood==='think'
      quote.hidden=deepening&&loading
      react(!deepening&&loading&&!online?'search':mood)
    }
    const cloud=insight({el,icon,item,call,line,state,radar,showReading,onMood})
    if(cloud)body.append(cloud.node)
    const render=analysis=>{
      if(closed||!line.isConnected)return
      const enriched=radar.decorate(item)
      const personal=T.analyze(state)
      const topics=T.subjects(enriched)
      if(analysis&&state.assistantAI&&topics.length){
        let changed=false
        const signals=[...state.likes,...(state.learning?[...state.saved,...(state.remember?state.history:[])]:[])]
        for(const row of signals)if(T.same(item,row)&&JSON.stringify(row.themes)!==JSON.stringify(topics)){
          row.themes=topics;changed=true
        }
        if(changed)persist()
      }
      if(online)return
      const match=topics.find(t=>personal.topics.includes(t))
      const same=personal.genres.find(g=>rows(enriched.genres).some(t=>T.genre(t)===g.name))
      const disliked=rows(enriched.genres).map(T.genre).find(g=>state.avoidGenres.includes(g))
      const reason=disliked?uiText('Incluye un género que prefieres evitar, ')+uiText(disliked).toLowerCase()+'.':
        match?uiText('También te interesa el tema «')+uiText(match)+'».':
        same?uiText('Encaja con tu interés en ')+uiText(same.name).toLowerCase()+'.':
        state.genres.length&&rows(enriched.genres).length?uiText('Una opción fuera de tus géneros habituales.'):''
      personalReason=reason
      const reading=text(analysis?.line)
      note.textContent=reading||(!loading?reason:'')
      quote.hidden=deepening&&loading
      mode.textContent=loading?uiText('Leyendo la sinopsis…'):reading?'':uiText('Datos de catálogo')
      quote.setAttribute('aria-busy',String(loading))
      framing.textContent=reading&&reason!==reading?reason:''
      const labels=topics.slice(0,4)
      if(enriched.trendRank)labels.push('En tendencia en AniList')
      showSubjects(labels)
      tags.replaceChildren(...labels.map(t=>el('span','',uiText(t))))
      const origin=analysis?.provider?uiText('Lectura del índice de Mika'):analysis?uiText('IA local'):''
      const credit=el('small','nr-origin',[origin,cloud?.caption].filter(Boolean).join(' · '))
      evidence.replaceChildren(framing,tags,facts,sample,credit)
      extra=!!(framing.textContent||labels.length||credit.textContent)
      refresh()
      if(!deepening)react(loading?'search':disliked||!empty.hidden?'curious':reading?'happy':'idle')
    }
    const cached=radar.annotate(item)
    loading=!cached&&state.assistantAI&&globalThis.companionStatus==='available'&&text(item.summary).length>=50
    render(cached)
    if(loading)radar.analyze(item).catch(()=>null).then(value=>{loading=false;render(value)})
    return {id:panel.id,refresh,collapse(){
      const inner=context.querySelector?.('details[open]')
      const target=inner||context
      if(!target.open)return false
      target.open=false
      target.querySelector('summary').focus({preventScroll:true})
      return true
    },cancel(){
      if(closed)return
      closed=true
      cloud?.close()
      if(loading)call('companion','stop').catch(()=>{})
      panel.remove()
    }}
  }
  globalThis.NekoRadar=Object.freeze({create,index,choose,merge,reception,reader,insight})
})()
