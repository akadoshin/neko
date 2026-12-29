;(()=>{
  'use strict'
  const actions=['watch','download','list','remember','handoff','recap','scene','stop','edit']
  const rules=['weekly','release','complete','wifi','reserve','preference']
  const T=globalThis.NekoTaste
  const fold=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9:]+/g,' ').trim()
  const bounded=(number,max)=>Number.isInteger(number)&&number>0&&number<=max?number:0
  const safeText=v=>typeof v==='string'&&v.length<=96&&!/[<>@#{}\n]/.test(v)&&!T.privateMessage(v)?v.trim():''
  const genres=values=>Array.isArray(values)?[...new Set(values.map(s=>typeof s==='string'&&T.genre(s)).filter(Boolean))]:[]
  const single=(v,list)=>list.includes(v)?v:''
  const dayNames=['lunes|mondays?','martes|tuesdays?','miercoles|wednesdays?','jueves|thursdays?','viernes|fridays?','sabados?|saturdays?','domingos?|sundays?']
  const days=dayNames.map(row=>new RegExp('\\b(?:'+row+')\\b'))
  const contains=(q,s)=>!!s&&(' '+q+' ').includes(' '+fold(s)+' ')
  const duration=q=>{
    let hours=Number(q.match(/\b(\d{1,2})\s*(?:h|horas?|hours?|hrs?)\b/)?.[1])||0
    if(/\b(?:una|an|one) (?:hora|hour)\b/.test(q)||!hours&&/\bhora y media\b/.test(q))hours=1
    if(/\bhalf an hour\b/.test(q))hours=0
    const mins=Number(q.match(/\b(\d{1,4})\s*(?:m|min(?:uto|ute)?s?)\b/)?.[1])||0
    return bounded(hours*60+mins+(/\b(?:media hora|hora y media|half an hour|and a half)\b/.test(q)?30:0),1440)
  }
  function deadline(q){
    const time=q.match(/\b(?:hasta(?: las?)?|antes de(?: las?)?|until|by|before)\s+(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b/)
    if(!time)return ''
    if(!time[2]&&!time[3]&&+time[1]<=12)return '?'
    const hour=+time[1]%(time[3]?12:24)+(time[3]==='pm'?12:0)
    if(+time[1]>(time[3]?12:23))return '?'
    return String(hour).padStart(2,'0')+':'+(time[2]||'00')
  }
  function until(value,now=Date.now()){
    if(!value)return 0
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return -1
    const [h,m]=value.split(':').map(Number)
    const end=new Date(now).setHours(h,m,0,0)
    return end>now?end:-1
  }
  // Resolve private slots without sending the transcript to a provider. These
  // are units, operation names and consent boundaries, never catalog answers.
  function signals(text,prior){
    const q=fold(text),minutes=duration(q)
    const pair=/\b(juntos|juntas|en pareja|nuestra lista|mi (novia|novio|pareja)|together|our list|as a couple|my partner|for (the )?two of us)\b/.test(q)
    const solo=/\b(a solas|yo solo|yo sola|para mi solo|by myself|alone|solo para mi)\b/.test(q)
    const source=pair?'shared':/\b(mi lista|mis guardados|my (watch ?list|list|saves))\b/.test(q)?'saved':
      /\b(retomar?|continuar?|seguir viendo|resume|continue|left off)\b/.test(q)?'continue':''
    const weekday=days.findIndex(re=>re.test(q))+1
    const rule=/\b(wi fi|wifi)\b/.test(q)?'wifi':
      /\b((cuando|when).*(termine|completa|finalice|finishes|ends|complete))\b/.test(q)?'complete':
      /\b(avisame|notificame|notify me|alert me|cuando salga|when .*comes out)\b/.test(q)?'release':
      /\b(reserv\w*|apartame|guard\w* (?:los )?(?:nuevos )?(?:episodios|capitulos).*para|solo (para )?ver(la|lo)? juntos|only watch .*together|keep .*for (?:us|our))\b/.test(q)?'reserve':
      weekday&&/\b(cada|todos los|every|weekly|los)\b/.test(q)?'weekly':
      /\b(recuerda que|remember that|siempre prefiero|always prefer|remember my)\b/.test(q)?'preference':''
    const another=/\b(otr[oa]s?|otra cosa|different|another|something else|not this one)\b/.test(q)
    const time=deadline(q)
    const asks=/^(?:como (?:puedo|hago|se)|donde|por que|what is|how (?:do|can|to)|where|why)\b/.test(q)
    let action=''
    if(!asks){
      if(rule)action='remember'
      else if(/\b(descarg\w+|download\w*|sin conexion|offline|para (el|mi) (vuelo|viaje)|for (my|the) (flight|trip))\b/.test(q))action='download'
      else if(/\b(pasa\w*|mand\w*|continu\w*|envia\w*|move|send|transfer|continue|handoff)\b.*\b(iphone|mac|otro dispositivo|celular|phone|device|computer)\b/.test(q))action='handoff'
      else if(/\b(crea\w*|arma\w*|prepara\w*|organiza\w*|make|build|create|organize)\b.{0,36}\b(lista|coleccion|collection|list|playlist)\b/.test(q)||
        /\b(guarda\w*|agrega\w*|anade\w*|save|add)\b.*\b(para (los )?dos|para nosotros|nuestra lista|compartida|for us|our list|shared list)\b/.test(q))action='list'
      else if(/\b(para al terminar|detente|no (sigas|continues|pases|pasar al|pongas el siguiente)|stop after|stop at the end|no autoplay)\b/.test(q))action='stop'
      else if(/\b(sin spoilers|recap|resumen|catch me up|ponme al dia)\b/.test(q)&&/\b(retoma\w*|visto|anterior|donde|recap|catch me up|ponme al dia|last episode|left off)\b/.test(q))action='recap'
      else if(prior&&(another||/^(?:mejor|actually|instead|cambia|make it|mas corto|shorter|sin |con |without )/.test(q)||/^\d+ ?(minutos?|mins?)?$/.test(q)))action='edit'
      else if(pair||time||/\b(planear|planea|armame|planifica|sesion|maraton|watch plan|plan a|movie night)\b/.test(q)||
        (minutes&&/\b(tengo|tenemos|dispongo|me quedan|antes de|we have|i have|got|to spare|tiempo)\b/.test(q)))action='watch'
    }
    const position=q.match(/\b(primera?|segund[oa]|tercer[oa]?|cuart[oa]|first|second|third|fourth)\b/)?.[1]
    const ordinal=position?['pri|fir','seg|sec','ter|thi','cua|fou'].findIndex(prefix=>new RegExp(prefix).test(position))+1:0
    const count=bounded(Number(q.match(/\b(\d+)\s*(?:capitulos?|episodios?|episodes?)\b/)?.[1]),24)
    const shared=pair||action==='list'&&/\b(para (los )?dos|para nosotros|compartida|for us|shared list)\b/.test(q)
    const privateContext=shared||!!source||!!rule||['handoff','stop','edit'].includes(action)||!!ordinal||!!prior&&another
    return {q,action,minutes,weekday,rule,source,another,ordinal,count,deadlineHHMM:time,privateContext,asks,audience:shared?'pair':solo?'solo':''}
  }
  function combine({text,prior,model,device,local,preference={}}){
    const parsed=signals(text,prior)
    const m=model||{}
    let action=single(m.action,actions)||parsed.action
    if(parsed.asks&&!model)return null
    if(parsed.rule)action='remember'
    const revises=parsed.action==='edit'||parsed.ordinal&&parsed.minutes||
      parsed.action==='watch'&&/^(?:y |pero |ahora |now |but )?(?:mejor|actually|instead|juntos|en pareja|together|a solas|alone|hasta las|until)\b/.test(parsed.q)
    if(prior&&revises&&(!model||action===prior.action||action==='watch'))action='edit'
    if(!action)return null
    if(action==='edit'&&!prior)return null
    const base=action==='edit'?prior:{}
    if(action==='edit')action=prior.action
    const audience=parsed.audience||single(m.audience,['pair','solo'])||base.audience||'solo'
    const changed=base.audience&&base.audience!==audience
    const pair=audience==='pair'
    const prefs=pair?{}:preference
    const rawInclude=genres([...genres(m.include),...(local.genres||[])])
    // Local inference can enrich an unstructured mood, never change hard
    // exclusions, time, operation or audience proposed by the user.
    const suggested=device?.action===action&&device?.genre&&T.genre(device.genre)
    const positive=rawInclude
    const exclude=genres([...(changed?[]:base.exclude||[]),...genres(m.exclude),...(local.avoid||[])])
    const include=(positive.length?positive:changed?[]:base.include||[]).filter(t=>!exclude.includes(t))
    const minutes=parsed.minutes||bounded(m.minutes,1440)||bounded(Number(parsed.q.match(/^(?:mejor |actually )?(\d+)$/)?.[1]),1440)||
      base.minutes||prefs.minutes||0
    const source=pair?'shared':parsed.source||single(m.source,['catalog','continue','saved'])||(!changed&&base.source)||'catalog'
    const format=single(local.format,['movie','series'])||single(m.format,['movie','series'])||(!changed&&base.format)||prefs.format||''
    const ordinal=parsed.ordinal||bounded(m.ordinal,4)
    const weekday=parsed.weekday||bounded(m.weekday,7)||base.weekday||0
    const rule=parsed.rule||single(m.rule,rules)||base.rule||''
    const approvedTime=parsed.deadlineHHMM||(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.deadlineHHMM)&&m.deadlineHHMM)
    return {action,minutes,format,include,exclude,source,audience,ordinal,weekday,rule,count:parsed.count||base.count||0,
      another:parsed.another||m.another===true,deadlineHHMM:approvedTime||base.deadlineHHMM||'',
      suggestion:!model&&!rawInclude.length&&suggested&&contains(parsed.q,suggested)?suggested:'',
      keywords:safeText(m.keywords)||(!changed&&base.keywords)||'',edited:base===prior,changed:!!changed}
  }
  function safe(item){
    return !!item&&T.allowed(item)&&!item.private&&!item.local&&!item.offline&&!item.hidden&&
      ['jk','av','tio'].includes(item.source||'jk')&&/^[a-z0-9_.-]{1,180}$/i.test(item.slug)&&
      (!globalThis.NekoPlatforms||NekoPlatforms.safe(item))
  }
  function through(item,api){
    if(!safe(item)||!api.remember(item)||T.format(item)!=='series')return 0
    const seen=new Set(api.state.history.filter(r=>r.slug===item.slug&&(r.source||'jk')===(item.source||'jk')&&
      (!r.year||!item.year||String(r.year)===String(item.year))&&api.completed(r)&&safe(r)).map(r=>+r.number))
    let n=0
    while(seen.has(n+1))n++
    return n
  }
  function rank(pool,goal,api,semantic=new Set()){
    const {state,tasks}=api
    const prefs=tasks.preferences()
    const banned=new Set([...(state.avoidGenres||[]),...(prefs.exclude||[]),...goal.exclude])
    const seen=T.createMatcher()
    const items=[],keys=new Set()
    for(const r of pool){
      if(!safe(r)||tasks.reserved(r)||T.upcoming?.(r))continue
      if(goal.format&&T.format(r)!==goal.format)continue
      const tags=[...(r.genres||[]).map(T.genre),...T.subjects(r)]
      if(tags.some(g=>banned.has(g))||goal.include.some(g=>!tags.includes(g)))continue
      if(state.dislikes?.some(e=>api.sameShow(r,e)))continue
      const key=(r.source||'jk')+'/'+r.slug
      if(keys.has(key))continue
      keys.add(key)
      items.push(r)
    }
    const request={...T.plan(''),intent:'recommend',format:goal.format||'any',genres:goal.include.length?goal.include:goal.suggestion?[goal.suggestion]:prefs.include||[],avoid:[...banned]}
    const query=fold(goal.keywords)
    const terms=query.split(' ').filter(k=>k.length>2)
    const relevance=item=>{
      const words=fold([item.title,...(item.aliases||[]),...(item.themes||[]),...(item.genres||[]),item.summary].join(' '))
      return terms.reduce((n,word)=>n+Number(words.includes(word)),0)
    }
    const matches=semantic.size?items.filter(r=>semantic.has((r.source||'jk')+'/'+r.slug)):[]
    // Scan the index once, then spend the more expensive taste and edition
    // matching budget on a shortlist. Always include semantic candidates.
    let shortlist=items
    if(items.length>120){
      const favored=new Set([...request.genres,...(state.genres||[])])
      const recent=new Set((api.data?.()?.latest||[]).map(item=>(item.source||'jk')+'/'+item.slug))
      const weights=items.map(item=>{
        const hits=(item.genres||[]).filter(g=>favored.has(g)).length
        const score=hits*3+Number(item.reception?.score||0)/10+
          (recent.has((item.source||'jk')+'/'+item.slug)?2:0)+(terms.length?relevance(item)*6:0)
        return {item,score}
      })
      weights.sort((a,b)=>b.score-a.score)
      shortlist=[...new Set([...matches,...items.slice(0,20),...weights.slice(0,100).map(r=>r.item)])]
    }
    const rows=T.rank(shortlist,state,request,null,Math.min(50,shortlist.length)).map(x=>x.item)
    const candidates=matches.concat(rows.length?rows:items.slice(0,32))
    if(terms.length)candidates.sort((a,b)=>relevance(b)-relevance(a))
    const result=[]
    for(const item of candidates){
      if(!result.some(other=>seen.same(other,item)))result.push(item)
      if(result.length===8)break
    }
    return result
  }
  globalThis.NekoMikaGoals=Object.freeze({actions,fold,contains,signals,combine,until,safe,rank,through})
})()
