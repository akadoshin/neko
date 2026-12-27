;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const english=globalThis.NekoLocale?.english===true
  const tag=globalThis.NekoLocale?.tag??uiText
  const inlineTag=value=>tag(value).toLowerCase()
  const conjunction=new Intl.ListFormat(english?'en-US':'es-CO',{type:'conjunction'})
  const T=NekoTaste,P=NekoPlatforms,R=NekoRatings
  const list=x=>Array.isArray(x)?x:[]
  const distinct=xs=>[...new Set(xs.filter(Boolean))]
  const key=s=>P.name(s).key
  const valid=x=>x?.title&&P.safe(x)&&!T.upcoming(x)&&!x.hidden
  const usable=x=>valid(x)&&x.source!=='index'&&T.allowed(x)
  const channels=['ani','mal','imdb','jk','tio']
  const asScore=n=>Number.isFinite(n)&&n>0&&n<=10?Math.round(n*100)/100:0
  const safeID=n=>Number.isInteger(n)&&n>0&&n<10000000?n:0
  const clean=x=>String(x||'').trim().slice(0,90)
  function entries(xs){
    const found=new Map()
    for(const x of list(xs)){
      if(!valid(x)||!safeID(x.id)&&!safeID(x.idMal))continue
      const id=safeID(x.idMal)?'m'+x.idMal:'a'+x.id
      if(!found.has(id))found.set(id,{...x,source:'official'})
    }
    return [...found.values()]
  }
  function merge(item,entry){
    if(!entry)return item
    const genres=distinct([...list(item.genres),...list(entry.genres)].map(T.genre))
    return {...item,genres,studio:item.studio||entry.studio,year:item.year||entry.year,
      idMal:item.idMal||entry.idMal,runtime:item.runtime||entry.runtime||(entry.minutes?entry.minutes+' min':''),
      themes:distinct([...T.subjects(item),...list(entry.themes)]),sports:distinct([...list(item.sports),...list(entry.sports)])}
  }
  // Neko edition index. Never invent card routes for external rows.
  function catalogIndex(rows){
    const index=new Map()
    for(const r of rows){
      if(!usable(r)||r.source==='official')continue
      const terms=[key(r.title)]
      if(safeID(r.idMal))terms.push('mal/'+r.idMal)
      for(const term of terms){
        if(!index.has(term))index.set(term,[])
        index.get(term).push(r)
      }
    }
    return entry=>{
      const terms=[...P.describe(entry).names.keys()]
      if(safeID(entry.idMal))terms.unshift('mal/'+entry.idMal)
      const possible=distinct(terms.flatMap(term=>index.get(term)||[]))
      return possible.filter(x=>R.identify(x,[entry]))
    }
  }
  function profile(state){
    const analysis=T.analyze(state),fav=new Map(analysis.genres.map(g=>[g.name,g.weight]))
    const avoid=list(state.avoidGenres).map(T.genre)
    const dislikes=list(state.dislikes).filter(usable)
    const liked=list(state.likes).filter(usable)
    return item=>{
      const tags=distinct(list(item.genres).map(T.genre))
      const selected=tags.filter(t=>fav.has(t)).sort((a,b)=>fav.get(b)-fav.get(a)).slice(0,3)
      const topic=T.subjects(item).find(t=>analysis.topics.includes(t))
      const studio=item.studio&&analysis.studios.some(s=>key(s)===key(item.studio))
      const missing=tags.find(g=>avoid.includes(g))
      const unfavored=tags.find(g=>analysis.cooled.includes(g))
      const same=x=>key(x.title)===key(item.title)&&(!x.year||!item.year||Number(x.year)===Number(item.year))
      if(dislikes.some(same)||missing)return {weight:-450,reason:missing?uiText('Prefieres evitar ')+inlineTag(missing):uiText('Marcaste que no te gusta'),avoid:true}
      if(liked.some(same))return {weight:150,reason:uiText('Está entre tus favoritos')}
      let weight=selected.reduce((n,t,i)=>n+Math.min(38,Math.round(fav.get(t)*4/(i+1))),0)
      if(topic)weight+=30
      if(studio)weight+=24
      if(unfavored)weight-=25
      // Localize only presentation labels, keeping filter keys and model inputs canonical.
      const reasons=selected.slice(0,2).map(inlineTag)
      if(topic&&!selected.includes(topic))reasons.push(inlineTag(topic))
      if(studio)reasons.push(uiText('el estudio ')+clean(item.studio))
      return {weight,reason:reasons.length?uiText('Por tu interés en ')+conjunction.format(reasons.slice(0,selected.length>=2?3:2)):
        unfavored?uiText('Últimamente ves menos ')+inlineTag(unfavored):''}
    }
  }
  function buildRow({item,entry,editions=[],radar,fit}){
    const card=merge(item,entry)
    const summary=R.summaries(card,{entry,editions,imdb:entry?.imdb,mal:entry?.mal})
    const prior=usable(card)?radar?.reading?.(card):null
    const sources=new Map()
    const current=new Set(summary.rows.map(s=>s.key))
    for(const row of [...list(prior?.rows),...summary.rows]){
      if(!channels.includes(row.key)||!asScore(row.value))continue
      sources.set(row.key,{key:row.key,label:R.names[row.key],value:asScore(row.value),votes:row.votes||0,
        detail:clean(row.detail),reference:row.reference===true,used:false})
    }
    const jk=sources.get('jk'),mal=sources.get('mal')
    if(jk&&mal&&!jk.votes&&jk.value===mal.value){
      jk.reference=true
      jk.detail=uiText('Coincide con MyAnimeList')
    }
    const personal=fit(card)
    const cachedAt=[...sources.keys()].some(k=>!current.has(k))?prior?.at:undefined
    return {item:card,entry,cachedAt,sources:[...sources.values()],panel:summary.panel||prior?.panel,
      affinity:personal.reason,weight:personal.weight,avoid:personal.avoid}
  }
  function vector(row){
    const marks=channels.map(k=>{
      const s=row.sources.find(x=>x.key===k)
      return s?Math.round(s.value*100)*(s.reference?-1:1):0
    })
    const votes=Math.max(0,...row.sources.filter(s=>!s.reference).map(s=>s.votes))
    return [...marks,row.weight,votes]
  }
  function sameEdition(a,b){
    if(a.source===b.source&&a.slug&&b.slug&&a.slug===b.slug)return true
    if(safeID(a.idMal)&&safeID(b.idMal))return a.idMal===b.idMal
    if(a.source==='official'&&b.source==='official'&&safeID(a.id)&&safeID(b.id))return a.id===b.id
    return key(a.title)===key(b.title)&&(!a.year||!b.year||Number(a.year)===Number(b.year))&&T.format(a)===T.format(b)
  }
  const both=(a,b)=>sameEdition(a.item,b.item)||a.entry&&b.entry&&sameEdition(a.entry,b.entry)
  function materialize(row,score,basis,pack){
    const sources=row.sources.map(s=>({...s,used:basis.includes(s.key)}))
    const used=sources.filter(s=>s.used)
    const mean=used.reduce((sum,r)=>sum+Math.round(r.value*100),0)
    if(used.length!==basis.length||!used.length||Math.round(mean/used.length)!==score)throw new Error(uiText('Fuentes incompatibles'))
    const item=pack(row.item)
    return {item,sources,score:score/100,votes:used.length===1?used[0].votes:0,panel:row.panel,
      reason:used.length===1?used[0].label:used.length+uiText(' fuentes comparables'),affinity:row.affinity}
  }
  async function sample(mal,call){
    if(!safeID(mal))return
    try{
      const result=JSON.parse(await call('leaderboard',JSON.stringify({op:'reviews',mal})))
      if(result?.mal!==mal||result.source!=='MyAnimeList')return
      const scores=list(result.scores).slice(0,20).filter(n=>Number.isInteger(n)&&n>0&&n<=10).sort((a,b)=>a-b)
      const n=scores.length
      if(n<3)return
      const topics=list(result.topics).filter(t=>t?.name&&Number.isSafeInteger(t.count)&&t.count>=2&&t.count<=n).slice(0,3)
      return {source:result.source,count:n,topics,spread:scores.at(-1)-scores[0],
        median:(scores[Math.floor(n/2)]+scores[Math.floor((n-1)/2)])/2}
    }catch{}
  }
  async function perspective(ctx,row,sample){
    if(!ctx.useLocal||!ctx.state.assistantAI||!ctx.live())return
    const a=T.analyze(ctx.state)
    const tastes=distinct([...a.genres.map(g=>g.name),...a.topics]).slice(0,8)
    const item=row.item
    const message=String(item.summary||'').trim().slice(0,980)
    const words=message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    const details=[
      [/\b(?:longevidad|envejec\w*|inmortal\w*|paso del tiempo|paso de los anos|miles de anos|decadas|siglos)\b/,uiText('el paso del tiempo')],
      [/\b(?:recuerdos?|memoria|recordar|pasado)\b/,uiText('los recuerdos')],
      [/\b(?:amigos?|amistad|companeros)\b/,uiText('la amistad')],
      [/\b(?:viaj\w*|recorrido|travesia)\b/,uiText('el viaje')],
      [/\b(?:magia|hechiz\w*|mag[oa]s?)\b/,uiText('la magia')],
      [/\b(?:rival\w*|compet\w*)\b/,uiText('la rivalidad')],
      [/\b(?:entrena\w*|superar\w*)\b/,uiText('la superación personal')],
      [/\b(?:familiar\w*|familia|herman[oa]s?)\b/,uiText('los vínculos familiares')],
      [/\b(?:investiga\w*|pistas|crimen\w*)\b/,uiText('la investigación')],
      [/\b(?:misterio\w*|enigma\w*)\b/,uiText('el misterio')],
      [/\b(?:amor|enamora\w*|romance)\b/,uiText('el romance')]
    ].filter(([pattern])=>pattern.test(words)).map(([,label])=>label)
    const options=details.length?details:[uiText('la premisa'),uiText('el ambiente de la historia')]
    if(!tastes.length||message.length<40||T.privateMessage(message))return
    const request={mode:'perspective',message,genres:T.themes,tastes,options,
      previous:list(sample?.topics).map(x=>x.name).join(', ')}
    ctx.status(uiText('Leyendo la sinopsis y tus preferencias en este Mac…'))
    try{
      const result=JSON.parse(await ctx.call('companion',JSON.stringify(request)))
      const {tone,focus}=result||{}
      if(ctx.live()&&ctx.state.assistantAI&&options.includes(focus)&&
        ['melancólica','contemplativa','ligera','divertida','romántica','tensa','intensa','épica','emotiva','intrigante','serena'].includes(tone))
        return (english?'Given its focus on ':uiText('Por '))+focus+uiText(', la elegiría cuando te apetezca una historia ')+uiText(tone)+'.'
    }catch{}
  }
  function prepare(entry){
    const genres=distinct(list(entry.genres).map(T.genre))
    return {...entry,genres,type:entry.format==='MOVIE'?uiText('Película'):uiText('Serie'),
      runtime:entry.minutes?entry.minutes+' min':''}
  }
  async function evaluate(ctx,targets,plan,basis){
    const {request,state,live,status,call,browse,known,load,knowledge,radar,dispatch,pack}=ctx
    const {mode}=request
    const ranking=['higher','tied','top'].includes(mode)
    const active=()=>live()&&state.ratingsOnline
    if(!active())return
    status(uiText('Contrastando las valoraciones…'))
    const catalog=known().filter(usable)
    const fit=profile(state)
    const input={op:'scores',format:plan.format,titles:targets.map(t=>t.title)}
    const query=async()=>{try{return JSON.parse(await call('leaderboard',JSON.stringify(input)))}catch{return null}}
    const [result,full]=await Promise.all([query(),Promise.all(targets.map(async x=>{
      try{
        const enriched=await load(x)
        return usable(enriched)&&sameEdition(enriched,x)?enriched:x
      }catch{return x}
    }))])
    if(!active())return
    const data=result?.source==='Neko'&&result.fetchedAt?result:null
    const index=catalogIndex(catalog)
    const enriched=full.map((x,i)=>({...targets[i],...x}))
    await knowledge?.learn(enriched,active)
    if(!active())return
    const anchors=enriched.map((item,i)=>{
      const validEntry=R.identify(item,entries(data?.matches?.[i]))
      const entry=validEntry?prepare(validEntry):null
      const editions=entry?index(entry):catalog.filter(x=>globalThis.Catalog?.equivalent?.(x,item))
      return buildRow({item:knowledge?.decorate(item)||item,entry,editions,radar,fit})
    })
    // If neither the entry nor the aggregator has a score, look for a verifiable
    // edition in other catalogs. Always keep the original title and entry identity.
    if(typeof browse==='function'&&typeof load==='function'){
      for(const anchor of anchors){
        if(!active())return
        if(anchor.sources.length||anchor.item.source==='official'||!anchor.item.year)continue
        const choices=await browse({q:anchor.item.title}).catch(()=>[])
        if(!active())return
        const editions=list(choices).filter(x=>usable(x)&&sameEdition(x,anchor.item)).slice(0,2)
        const verified=await Promise.all(editions.map(x=>load(x).catch(()=>null)))
        if(!active())return
        const confirmed=verified.filter(x=>usable(x)&&x.year&&Number(x.year)===Number(anchor.item.year)&&
          sameEdition(x,anchor.item)&&T.format(x)===T.format(anchor.item))
        if(!confirmed.length)continue
        const own=confirmed.find(x=>x.source===anchor.item.source&&x.slug===anchor.item.slug)
        const item=own?{...anchor.item,rating:own.rating}:anchor.item
        const verifiedRow=buildRow({item,entry:anchor.entry,editions:confirmed,radar,fit})
        if(verifiedRow.sources.length)Object.assign(anchor,verifiedRow)
      }
    }
    if(anchors.some((a,i)=>anchors.slice(i+1).some(b=>both(a,b))))return {error:uiText('Esas fichas corresponden a la misma edición. Elige otro título para comparar.')}
    if(!data&&!anchors.length&&!catalog.some(c=>radar?.reading?.(c)))return {error:uiText('No pude actualizar las clasificaciones. Inténtalo más tarde.')}
    const records=[...anchors]
    const constrained=request.personal?state:{}
    const seen=plan.unseen?T.watched(state):null
    const matches=(item,avoid)=>!(request.personal&&avoid)&&!seen?.(item)&&T.matches(item,plan,constrained)
    if(ranking){
      const raw=entries(data?.items).filter(e=>T.format(e)===plan.format).map(prepare)
      const board=await knowledge?.metadata?.(raw,active)||raw
      if(!active())return
      function append(row){
        if(!row.sources.length||!matches(row.item,row.avoid))return
        if(records.length<225&&!records.some(other=>both(row,other)))records.push(row)
      }
      for(const entry of board){
        const options=index(entry)
        const local=options.find(x=>x.rating&&x.year)||options.find(x=>x.year)||options[0]
        append(buildRow({item:local||entry,entry,editions:options,radar,fit}))
      }
      // Include entries verified on this Mac even if they are missing from external listings.
      for(const item of catalog){
        if(!item.rating&&!radar?.reading?.(item)||item.source==='official')continue
        append(buildRow({item,entry:null,radar,fit}))
      }
    }
    if(mode==='top'&&!records.length)return {error:plan.profileGenres?.length?
      uiText('No encontré ')+(plan.format==='movie'?uiText('películas'):'series')+uiText(' con nota verificable que coincidan con tus géneros y los demás filtros.'):
      uiText('No encontré títulos con nota verificable que cumplan esos filtros.')}
    const subject=anchors[0]?.item
    const season=subject&&P.describe(subject).season
    const wholeSeries=!season&&!P.describe(subject||{}).part&&!/\btemporada\b/.test(request.q)
    // For score rankings, the profile filters candidates. Only sort by affinity
    // when the user explicitly asks to choose from the displayed options.
    const response=await dispatch({mode:'consensus',action:mode,basis,personal:mode==='affinity',wholeSeries,
      rows:records.map(vector),anchors:anchors.length})
    if(!active())return
    if(!response?.basis)return {error:uiText('No pude completar el cálculo en el servidor local. Prueba de nuevo.')}
    const common=response.basis
    if(!common.length){
      const source=request.provider&&R.names[request.provider]
      const problem=anchors.find(a=>!a.sources.length)
      const error=source?(english?'No comparable rating from ':uiText('No hay una nota comparable de '))+source+uiText(' para ')+(subject?'«'+subject.title+'»':uiText('esa selección'))+'.':
        problem?uiText('No pude confirmar las valoraciones de «')+problem.item.title+uiText('» en esa edición.'):
        uiText('No encontré fuentes comunes para comparar estas ediciones con los mismos criterios.')
      return {error}
    }
    let ranked=response.rows.map(([i,score])=>({row:records[i],score}))
    let shown=ranked
    if(ranking&&ranked.length){
      // Resolve the first few editions without making a hundred calls per search.
      const missing=ranked.slice(0,4).filter(({row})=>!usable(row.item))
      if(missing.length){
        status(uiText('Comprobando las fichas en Neko…'))
        const extra=await Promise.all(missing.map(({row})=>browse({q:row.entry.title})))
        if(!active())return
        const lookup=catalogIndex(extra.flat())
        for(const {row} of missing){
          const local=lookup(row.entry)[0]
          if(local){
            const merged=merge(local,row.entry)
            const affinity=fit(merged)
            if(matches(merged,affinity.avoid)){
              row.item=merged
              row.affinity=affinity.reason
            }else row.excluded=true
          }
        }
      }
      ranked=ranked.filter(({row})=>!row.excluded)
      shown=ranked.filter(({row})=>usable(row.item)&&!row.excluded).slice(0,4)
    }
    let reviewSample,lens
    if(mode==='reviews'&&active()){
      status(uiText('Leyendo las reseñas sin spoilers…'))
      reviewSample=await sample(anchors[0]?.entry?.idMal||anchors[0]?.item?.idMal,call)
      if(!active())return
      if(request.lens)lens=await perspective(ctx,anchors[0],reviewSample)
      if(!active())return
    }
    const source=common.length>1?uiText('Nota Neko'):R.names[common[0]]
    const items=shown.map(({row,score})=>materialize(row,score,common,pack))
    let reference=null
    if(anchors.length===1){
      const card=materialize(anchors[0],response.pivot,common,pack)
      reference={...card,title:card.item.title,year:Number(card.item.year)||0}
    }
    for(const card of [...items,reference].filter(Boolean)){
      if(mode==='top'&&request.byGenre){
        const tags=list(card.item.genres).map(T.genre)
        card.affinity=plan.profileGenres.filter(g=>tags.includes(g)).map(tag).join(' · ')
      }
      if(mode!=='reviews')delete card.panel
      if(!request.personal&&!request.lens&&!['reviews','affinity'].includes(mode))delete card.affinity
      if(reviewSample)card.reviewSample=reviewSample
    }
    for(const row of [...anchors,...shown.map(r=>r.row)]){
      const used=row.sources.filter(x=>!x.reference)
      if(!usable(row.item)||!used.length||!data||data.stale||row.cachedAt)continue
      const average=used.reduce((n,s)=>n+s.value,0)/used.length
      radar?.rate(row.item,{at:data.fetchedAt,rows:row.sources,panel:row.panel,used:used.length,average})
    }
    const first=ranked[0]
    const leader=mode==='top'&&first?{title:first.row.item.title,score:first.score/100,
      ties:ranked.filter(r=>r.score===first.score).length}:undefined
    if(leader&&request.byGenre){
      // Only compare top scores from editions evaluated against the same sources.
      // A title may belong to several of the profile’s genres.
      leader.genres=list(plan.profileGenres).flatMap(genre=>{
        const match=ranked.find(({row})=>list(row.item.genres).some(tag=>T.genre(tag)===genre))
        return match?[{genre,score:match.score/100}]:[]
      }).sort((a,b)=>b.score-a.score)
    }
    const stamps=records.map(row=>row.cachedAt).filter(Number.isSafeInteger)
    if(data?.fetchedAt)stamps.push(data.fetchedAt)
    const ratings={mode,scale:10,reference,source,basis:common,personal:response.personal||!!request.personal,
      byGenre:!!request.byGenre,profileGenres:list(plan.profileGenres),learned:!!plan.learned,
      missingLeader:!!leader&&first!==shown[0],
      fetchedAt:stamps.length?Math.min(...stamps):0,stale:!data||!!data.stale,
      checked:mode==='top'?ranked.length:response.checked,considered:response.considered,tied:response.tied}
    const missing=ranked.filter(({row})=>!usable(row.item)).slice(0,4).map(({row})=>row.entry?.title).filter(Boolean)
    return {ratings,items,missing,lens,leader,total:ranked.length}
  }
  globalThis.NekoReception=Object.freeze({evaluate,channels,usable,profile,asScore,vector})
})()
