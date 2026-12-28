;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const english=globalThis.NekoLocale?.english===true
  const tag=globalThis.NekoLocale?.tag??uiText
  const T=NekoTaste,P=NekoPlatforms
  const key=s=>P.name(s).key
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[¿?¡!.,«»"“”]/g,' ').replace(/\s+/g,' ').trim()
  const modes=['higher','top','compare','score','tied','reviews','affinity']
  const list=a=>Array.isArray(a)?a:[]
  const decimals=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{minimumFractionDigits:1,maximumFractionDigits:2})
  const number=n=>decimals.format(n)
  const isScore=n=>Number.isFinite(n)&&n>0&&n<=10
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:0
  const positions=['primer','segund','tercer','cuart','ultim']
  function ordinals(q){
    const out=[]
    for(const m of q.matchAll(/\b(primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]|(?:temporada|opcion|numero|la|el) [1-4])\b/g)){
      const i=/\d$/.test(m[0])?Number(m[0].at(-1))-1:positions.findIndex(v=>m[0].startsWith(v))
      if(!out.includes(i))out.push(i)
    }
    return out
  }
  const providers={imdb:'imdb',myanimelist:'mal',mal:'mal',anilist:'ani',jkanime:'jk',tioanime:'tio',neko:''}
  const names={ani:'AniList',mal:'MyAnimeList',imdb:'IMDb',jk:'JKAnime',tio:'TioAnime'}
  const conjunction=new Intl.ListFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{style:'long',type:'conjunction'})
  const join=list=>conjunction.format(list)
  // Determine scope before interpreting “que” and “entre” as comparisons.
  // A quoted title never contributes genres, a channel, or preferences.
  const profileWords=/\b(?:(?:mi|mis) generos?(?: (?:favoritos?|preferidos?|de preferencia))?|generos? (?:favoritos?|preferidos?|de mi (?:perfil|preferencia)|(?:que|q) (?:a mi )?(?:mas )?(?:me (?:gustan?|encantan?|interesan?|atraen?)|prefiero|suelo ver|veo|elegi|seleccione|marque))|mis gustos|mi perfil|para mi(?! (?:hij[ao]|pareja|herman[ao]|familia|amig[ao]|padre|madre)\b)|mis preferencias|lo que (?:mas )?(?:veo|me gusta)|(?:que|q) (?:a mi )?(?:mas )?me (?:gustan?|encantan?|interesan?)|(?:que|q) (?:suelo ver|prefiero))\b/g
  const unseenWords=/\b(?:(?:(?:que|q) )?(?:(?:aun|todavia) )?no (?:he|haya|hemos|hayamos) (?:visto|empezado|comenzado)|(?:que |q )?no (?:vi|vimos)|sin (?:las? |los? )?(?:que (?:ya )?(?:vi|he visto)|vist[ao]s?)|(?:por|sin) ver|fuera de mi historial|(?:que )?no (?:esten?|aparezcan?) en mi historial)\b/g
  const movie=/\b(?:peliculas?|pelis?|largometrajes?|filmes?)\b/
  const series=/\bseries?\b/
  const canon=xs=>[...new Set(list(xs).map(T.genre).filter(Boolean))]
  function parse(message,previous){
    const quotes=[...message.matchAll(/[«"“]([^«»"“”]{1,90})[»"”]/g)].map(m=>m[1])
    const q=fold(message.replace(/[«"“][^«»"“”]{1,90}[»"”]/g,' titulo '))
    const prior=previous?.ratings,pending=previous?.pendingRating
    if(pending&&/^(?:y )?(?:(?:el|la) )?(?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]|[1-4])$/.test(q)){
      const order=ordinals(/^[1-4]$/.test(q)?'la '+q:q)
      return {mode:pending.mode,format:pending.format,provider:pending.provider||'',order,q,title:'',clarified:true}
    }
    if(prior&&/\b(?:como (?:se )?(?:calcula\w*|sale|llegaste)|de donde (?:sale|sacaste|viene)|por que (?:esa|ese) (?:nota|puntaje|puntuacion)|que fuentes (?:usaste|cuentan)|explica\w* (?:la|esa|el) (?:nota|puntaje|calculo))\b/.test(q)){
      return {mode:'score',explain:true,title:'',order:ordinals(q),q,format:previous.plan?.format}
    }
    const mentions=[...q.matchAll(/\b(?:imdb|myanimelist|anilist|jkanime|tioanime|neko)\b|\b(?:segun|de|en) (mal)\b/g)].map(m=>providers[m[1]||m[0]])
    const provider=mentions.length===1?mentions[0]:''
    const retained=!prior&&previous?.route==='ratings'&&usable(previous.ratingTarget)
    const switching=(!!prior||retained)&&mentions.length>0&&/^(?:y (?:ahora )?|ahora )?(?:solo |solamente )?(?:(?:con |en |segun |por |de )(?:la nota de )?)?(?:imdb|myanimelist|mal|anilist|jkanime|tioanime|neko)$/.test(q)
    const kind=movie.test(q)?'movie':series.test(q)?'series':''
    const filtered=q.replace(unseenWords,'pendientes')
    const unseen=filtered!==q
    // A genre clarification completes the current turn without changing profile preferences.
    const waiting=previous?.plan?.needsGenres===true&&previous?.plan?.intent==='ratings'
    if(waiting){
      const filter=T.genre(q.replace(/^(?:me gusta |(?:solo )?(?:de |del genero )?)(?:el |la )?/,''))
      if(filter)return {mode:'top',format:previous.plan.format,order:[],title:'',pair:[],q,
        personal:false,byGenre:false,filter,refine:true,provider:previous.plan.provider||'',basis:previous.plan.basis}
    }
    if(prior?.mode==='top'){
      const more=/^(?:y (?:ahora )?|ahora )(?:solo |solamente )?(?:(?:de|en|con|para) )?(?:(?:las?|los?) )?(.+)$/.exec(q)?.[1]
      const tail=more?.replace(/^(?:series?|peliculas?|pelis?|largometrajes?|filmes?)(?: |$)/,'').replace(/^(?:de|con) /,'')
      const filter=T.genre(tail)
      const changeFormat=kind&&more&&!tail
      if(filter||changeFormat||more&&unseen&&/^(?:y |ahora )(?:solo )?(?:las |los )?pendientes$/.test(filtered))return {mode:'top',format:kind||previous.plan?.format,order:[],title:'',pair:[],q,
        personal:prior.personal===true,byGenre:!filter&&prior.byGenre===true,filter,refine:true,unseen,
        provider:previous.plan?.provider||'',basis:previous.plan?.basis}
    }
    const tie=/\b(empatan?|empatad[ao]s?|empates?|igual puntuacion|misma (?:nota|puntuacion|calificacion))\b/.test(q)
    const next=prior&&/^y (?:que |con |contra |para |respecto (?:a |de ))?(?:(?:la|el) )?(?:primer|segund|tercer|cuart|ultim|temporada [1-4]|opcion [1-4])/.test(q)
    const review=/\b(?:resenas?|criticas?|reviews?|opiniones|recepcion|consenso|que (?:dice|opina) la gente)\b/.test(q)
    if(/\b(?:episodios?|capitulos?|duracion|mas antigu[ao]s?|mas larg[ao]s?)\b/.test(q)&&
       !/\b(?:calific\w*|valor\w*|puntu\w*|puntajes?|notas?|ratings?|scores?|ranquead\w*)\b/.test(q)&&!review)return
    const cue=mentions.length>0&&/\b(?:mejor(?:es)?|puntua(?:n)?|califica(?:n)?|valora(?:n)?)\b/.test(q)||/\b(calificad[ao]s?|calificacion(?:es)?|valorad[ao]s?|valoracion(?:es)?|puntuacion(?:es)?|puntajes?|notas?|ratings?|scores?|puntuad[ao]s?|ranquead[ao]s?|ranking|top \d+)\b/.test(q)
    const scope=filtered.replace(profileWords,'preferencias')
    const inProfile=scope!==filtered
    const personal=inProfile||/\b(?:me gustaria|me pegaria|me recomiendas|me va a gustar|me conviene)\b/.test(q)
    const lens=/\b(?:encaja conmigo|me gustaria|me va a gustar|es para mi|vale la pena|me recomiendas|segun mis gustos|segun mi perfil|para mi)\b/.test(q)&&
      (review||!!prior&&(previous?.items?.length<=1||ordinals(q).length===1)&&!cue)
    const chooses=/\b(?:cual(?:es)?|de est[ao]s|de es[ao]s|escoge|elige|ordena\w*|me gustaria|me conviene|me recomiendas)\b/.test(q)||
      /^(?:y )?(?:segun |para )?preferencias$/.test(scope)
    const affinity=!!(prior&&previous?.items?.length>=2&&personal&&chooses&&!cue&&!review&&
      !/\b(?:mis generos|son mis|capitulos?|episodios?|duracion)\b/.test(q))
    if(!switching&&!affinity&&!lens&&!next&&!cue&&!review&&!(tie&&(prior||/\b(?:series|animes|peliculas)\b/.test(q))))return
    if(/\b(?:toma|tomar|tomando|deja|guarda|haz|escribe) (?:una |la )?nota\b/.test(q)||
       /\b(?:se nota|notas musicales|una nota musical|notas de voz|notas de prensa)\b/.test(q))return
    const order=ordinals(q)
    if(switching&&retained)return {mode:'score',format:previous.plan?.format,order:[],q,title:'',provider,switching:true}
    if(switching)return {personal:prior.personal===true,byGenre:prior.byGenre===true,mode:prior.mode==='affinity'?'compare':prior.mode,format:previous.plan?.format,order:[],q,title:'',provider,switching}
    const better=/\b((?:nota|calificacion|puntuacion|valoracion|puntaje)s? mas alt[ao]s?|mejor(?:es)?|superior(?:es)?|mayor(?:es)?|mas (?:alt[ao]s?|puntuad[ao]s?|valorad[ao]s?|calificad[ao]s?)|superan?|por encima|buenas (?:criticas|resenas|calificaciones))\b/.test(q)
    const structural=scope.replace(/\bentre (?:l[ao]s? )?preferencias\b/g,'preferencias')
    const compared=structural.match(/\b(?:mejor(?:es)?|mayor(?:es)?|mas \w+)\b.*?\b(?:que|q) (.+)$/)||
      structural.match(/\b(?:superior(?:es)? a|superan?(?: a)?|por encima de) (.+)$/)
    const group=order.length>1||/\b(compara\w*|entre|de (?:las|los) (?:dos|tres|cuatro)|de (?:estas|estos|esas|esos)|(?:estas|estos|esas|esos) (?:dos|tres|cuatro)|sus (?:notas|puntuaciones|calificaciones))\b/.test(structural)
    const explicit=kind||unseen||inProfile||/\banimes?\b/.test(q)||T.plan(q).genres.length
    let mode=lens&&!better&&!group?'reviews':affinity?'affinity':tie?'tied':next&&!cue&&!review?(prior.mode==='higher'?'higher':prior.mode==='reviews'?'reviews':'score'):
      compared?'higher':group||!explicit&&better&&/^cual (?:esta|tiene|es|de)\b/.test(q)&&previous?.items?.length>1?'compare':
      better&&!order.length||/\b(?:top|ranking|clasificacion)\b/.test(q)?'top':review?'reviews':'score'
    if(mode==='top'&&/\b(?:esa|ese|esta serie|este anime)\b/.test(q))mode='higher'
    if(!better&&/\b(?:peor|menor|mas baja|mas bajas|inferior)\b/.test(q))mode='unsupported'
    const format=kind||(next||tie||affinity)&&previous?.plan?.format||''
    const other=/\b(filmaffinity|tomatoes)\b/.test(q)
    const trim=t=>t.replace(/(?:^| )(?:segun|en|de) (?:anilist|myanimelist|mal|imdb|jkanime|tioanime|neko)$/,'')
      .replace(/ (?:segun (?:mi perfil|mis gustos|mis preferencias)|(?:de |en |segun |entre )?(?:los )?preferencias|para mi|por favor)$/,'').replace(/ en (?:puntuacion|calificacion|nota|puntaje)$/,'').replace(/^(?:la|el) de (?!antes$)/,'').trim()
    let title=quotes[0]||'',pair=[]
    if(!order.length&&(mode==='compare'||mode==='score'||mode==='reviews')){
      const two=trim(q).match(/(?:entre |(?:nota|puntaje|valoracion|resenas|notas|puntuacion|calificacion)(?: de)? )(.+?) (?:vs|y|o|contra|con) (.+)$/)
      if(quotes.length===2)pair=quotes
      else if(two&&!/^(las?|los|el|es[ao]s?|est[ao]s?)\b/.test(two[1]))pair=two.slice(1).map(s=>s.replace(/^(?:entre|tienen?|reciben?) /,''))
      if(pair.length){mode='compare';title=''}
    }
    if(!title&&!['top','compare','affinity'].includes(mode)){
      const end=mode==='higher'?compared:mode==='tied'?q.match(/\b(?:empatan?|empatad[ao]s?|empates?|igual puntuacion|misma (?:nota|puntuacion|calificacion)) (?:con|que) (.+)$/):
        q.match(/\b(?:tiene|de|para|sobre|recibio|obtuvo|(?:puntua|califica|valora)n?(?: a)?|le (?:dan|ponen|dieron) a|anilist a|imdb a|myanimelist a) (.+)$/)
      title=trim(end?.[1]||'')
      if(/^(?:esa|ese|esta|este|ella|el mismo|la misma|las? (?:dos|serie|opcion|pelicula)|el anime|la de antes|anilist|imdb|myanimelist)\b/.test(title)||order.length)title=''
    }
    if(!title&&!order.length&&!pair.length&&['score','reviews'].includes(mode)){
      const start=q.match(/^(.+?) (?:que (?:nota|puntuacion|calificacion) tiene|esta bien (?:calificad[ao]|valorad[ao])|tiene buenas (?:resenas|criticas))$/)
      if(start&&!/^(?:esa?|esta?|ella|serie|el anime|la pelicula|la serie)$/i.test(start[1]))title=start[1]
    }
    const byGenre=['top','higher','tied'].includes(mode)&&inProfile&&!T.plan(compared?q.split(compared[1])[0]:q).genres.length
    return {mode,format,order,title,pair,other,q,provider,personal,byGenre,unseen,lens,next:!!next,
      basis:mentions.length>1?[...new Set(mentions.filter(Boolean))]:[]}
  }
  function restore(data,valid){
    if(!data||!['Nota Neko','Neko score',...Object.values(names)].includes(data.source)||data.scale!==10||!modes.includes(data.mode)||(!count(data.fetchedAt)&&!(data.stale===true&&data.fetchedAt===0)))return
    const source=['Nota Neko','Neko score'].includes(data.source)?uiText('Nota Neko'):data.source
    const r=data.reference
    if(r&&(typeof r.title!=='string'||!r.title.trim()||!isScore(r.score)))return
    if(!r&&['higher','tied','score','reviews'].includes(data.mode))return
    const evidence=r&&Array.isArray(r.sources)&&r.item&&valid?.(r.item)&&T.allowed(r.item)&&r.item.title===r.title?
      {item:r.item,sources:r.sources.slice(0,5),panel:r.panel,reviewSample:r.reviewSample,affinity:String(r.affinity||'').slice(0,150)}:{}
    return {mode:data.mode,source,scale:10,checked:count(data.checked),tied:count(data.tied),
      fetchedAt:data.fetchedAt,stale:data.stale===true,personal:data.personal===true,
      byGenre:data.byGenre===true,profileGenres:canon(data.profileGenres),learned:data.learned===true,
      missingLeader:data.missingLeader===true,explained:data.explained===true,basis:list(data.basis).filter(k=>names[k]).slice(0,5),considered:count(data.considered),
      reference:r?{...evidence,title:r.title.slice(0,180),year:count(r.year),score:r.score,votes:count(r.votes)}:null}
  }
  const usable=x=>x?.title&&x.slug&&x.source!=='index'&&T.allowed(x)&&P.safe(x)&&!x.hidden&&!T.upcoming(x)
  function named(rows,title){
    const k=key(title)
    if(!k)return
    const exact=rows.filter(x=>key(x.title)===k)
    const choices=exact.length?exact:k.length>=4?rows.filter(x=>fold(x.title).endsWith(' '+fold(title))):[]
    if(!choices.length||new Set(choices.map(x=>key(x.title))).size>1||
       new Set(choices.map(x=>P.describe(x).date).filter(Boolean)).size>1)return
    return choices.find(x=>x.year)||choices[0]
  }
  function context(history,request,known){
    // When a repeated question was previously treated as a recommendation,
    // recover the selection that prompted it.
    while(history.length>1&&history.at(-1)?.route!=='ratings'&&fold(history.at(-1).question)===request.q)
      history=history.slice(0,-1)
    const last=history.at(-1)
    const prev=last?.items?.length?last:(last?.ratings?.reference||request.clarified)?
      [...history].reverse().find(t=>t.items?.length):undefined
    const visible=list(prev?.items).map(r=>r.item)
    const rows=visible.filter(usable)
    if(visible.length!==rows.length){
      if(!request.order.length)return []
      const targets=request.order.map(i=>i===4?visible.at(-1):visible[i])
      return targets.every(usable)?targets:[]
    }
    if(request.order.length){
      if(request.next&&last?.ratingTarget){
        const group=history.slice(0,-1).reverse().find(t=>t.plan?.intent==='search'&&t.items?.length>1&&t.items.some(r=>T.same(r.item,last.ratingTarget)))
        if(group)rows.splice(0,rows.length,...group.items.map(r=>r.item).filter(usable))
      }
      const selected=request.order.map(i=>i===4?rows.at(-1):rows[i])
      if(selected.some(x=>!x))return []
      return selected
    }
    if(['compare','affinity'].includes(request.mode))return rows.slice(0,4)
    if(request.switching&&!last?.ratings&&usable(last?.ratingTarget))return [last.ratingTarget]
    if(last?.ratings?.reference){
      if(usable(last.ratingTarget)&&last.ratingTarget.title===last.ratings.reference.title)return [last.ratingTarget]
      const ref=last.ratings.reference
      const found=named(known.filter(x=>!x.year||!ref.year||Number(x.year)===ref.year),ref.title)
      return found?[found]:[]
    }
    if(rows.length===1)return rows
    if(last?.ratings?.mode==='affinity'&&rows[0])return [rows[0]]
    if(prev?.layout==='compare'&&!prev.unmatched&&rows[prev.selected])return [rows[prev.selected]]
    if(prev?.plan?.intent==='search'){
      const found=named(rows,prev.plan.query)
      if(found)return [found]
      const exact=prev.items.filter(r=>r.reason===uiText('Coincide con tu búsqueda')&&usable(r.item))
      if(exact.length===1)return [exact[0].item]
    }
    return []
  }

  const quoted=t=>'«'+t+'»'
  const interest=uiText('Por tu interés en ')
  const reviewTopics={Personajes:'the characters',Ritmo:'the pacing',Mundo:'the worldbuilding',
    Música:'the music',Animación:'the animation',Trama:'the plot',Historia:'the story',Emoción:'the emotional impact'}
  function topicLabel(name){
    if(english)return Object.hasOwn(reviewTopics,name)?reviewTopics[name]:tag(name)
    return ({Personajes:'a los personajes',Ritmo:'el ritmo',Mundo:'el mundo'}[name]||'la '+name.toLowerCase())
  }
  function describe({ratings:r,items,total,missing,leader},plan){
    const {mode,reference:ref,checked,basis}=r
    const attribution=join(basis.map(k=>names[k]))
    const label=r.stale?uiText('Con los datos guardados, '):''
    const target=ref?quoted(ref.title)+(ref.year?' ('+ref.year+')':''):''
    const movie=plan.format==='movie'
    const unit=movie?uiText('películas'):'series'
    const single=movie?uiText('película'):(english?'series':'serie')
    const score=ref?number(ref.score)+'/10':''
    if(mode==='affinity'){
      const first=items[0]
      if(!items.some(r=>r.affinity))return uiText('No tengo suficiente información para elegir según tus gustos. Conservo el orden de las notas públicas.')
      if(first.affinity?.startsWith(uiText('Prefieres evitar'))||first.affinity===uiText('Marcaste que no te gusta'))return uiText('No veo una opción clara para tus gustos en este grupo. Te dejo las razones en cada ficha.')
      const why=first.affinity?.startsWith(interest)?' '+first.affinity[0].toLowerCase()+first.affinity.slice(1):''
      return uiText('Empezaría por ')+quoted(first.item.title)+why+uiText('. Ordené las opciones por afinidad y conservé sus notas públicas.')
    }
    if(mode==='compare'){
      const diff=Math.round((items[0].score-items[1].score)*100)/100
      const winner=quoted(items[0].item.title)
      return diff?winner+uiText(' encabeza la comparación por ')+number(diff)+(diff===1?uiText(' punto según '):uiText(' puntos según '))+attribution+'.':
        uiText('Hay un empate en el primer puesto con ')+number(items[0].score)+uiText('/10 según ')+attribution+'.'
    }
    if(mode==='score'||mode==='reviews'){
      const values=ref.sources.filter(s=>s.used).map(s=>s.value)
      const other=ref.sources.find(s=>s.key==='imdb'&&s.reference)
      const diff=Math.round((Math.max(...values)-Math.min(...values))*100)/100
      const scope=other?.used?uiText(' La nota de IMDb corresponde a la serie completa.'):''
      const headline=label+target+uiText(' tiene ')+score+uiText(' según ')+attribution+'.'+scope
      if(mode==='score')return headline
      if(ref.reviewSample){
        const sample=ref.reviewSample
        const theme=sample.topics[0]
        const base=label+target+uiText(' tiene ')+score+'.'+scope
        const stat=theme?' '+theme.count+uiText(' de las ')+sample.count+uiText(' reseñas de MyAnimeList que revisé mencionan ')+topicLabel(theme.name)+'.':''
        const nuance=sample.spread>=3?uiText(' Hay opiniones muy distintas, con ')+number(sample.spread)+uiText(' puntos entre los extremos.'):
          uiText(' Las notas de esa muestra se concentran cerca de ')+number(sample.median)+'/10.'
        return base+stat+nuance
      }
      let comment=values.length>1?uiText(' Las notas están a ')+number(diff)+(diff===1?uiText(' punto de distancia.'):uiText(' puntos de distancia.')):''
      if(diff===0&&values.length>1)comment=uiText(' Las fuentes coinciden.')
      if(ref.panel){
        const {count,median,spread}=ref.panel
        comment+=uiText(' En ')+count+uiText(' reseñas de AniList, la mediana es ')+number(median)+'/10'+
          (spread>=2?uiText(', aunque hay ')+number(spread)+uiText(' puntos entre los extremos.'):'.')
      }else comment+=uiText(' No hay suficientes reseñas puntuadas para estimar cuánto coinciden.')
      return headline+comment
    }
    const sample=uiText('de las ')+checked+' '+unit+uiText(' con datos comparables en ')+attribution
    const onlyOther=(english?'The only other ':'La única ')+single+uiText(' con datos comparables en ')+attribution
    if(mode==='top'){
      const best=items[0]
      const scope=checked===1?uiText('Solo encontré una ')+single+uiText(' con nota de ')+attribution:
        uiText('Comparé ')+checked+' '+unit+uiText(' con notas de ')+attribution
      const tied=leader.ties>1?uiText(' Comparte el primer puesto con ')+(leader.ties===2?uiText('otro título'):(leader.ties-1)+uiText(' títulos más'))+'.':''
      const headline=label+quoted(leader.title)+(checked===1?uiText(' tiene '):uiText(' encabeza la lista con '))+number(leader.score)+'/10.'
      const fallback=r.missingLeader?uiText(' No pude vincular su ficha en Neko.')+
        (best?uiText(' La mejor que pude confirmar es ')+quoted(best.item.title)+uiText(' con ')+number(best.score)+'/10.':''):''
      const groups=list(leader.genres)
      const breakdown=groups.length>0?(groups.length===1?uiText(' La máxima por género fue '):uiText(' Los máximos por género incluyen '))+join(groups.slice(0,4).map(x=>number(x.score)+uiText(' en ')+tag(x.genre).toLowerCase()))+'.':''
      return headline+tied+breakdown+' '+scope+'.'+(plan.unseen?uiText(' Excluí los títulos con progreso en el historial de este perfil.'):'')+fallback
    }
    if(!total){
      if(!checked)return uiText('No encontré otras ')+unit+uiText(' con datos de ')+attribution+uiText(' para comparar con ')+target+'.'
      const ties=r.tied===1?uiText(' Una la iguala.'):r.tied?uiText(' Otras ')+r.tied+uiText(' la igualan.'):''
      const none=checked===1?' '+onlyOther+
        (mode==='tied'?uiText(' no la iguala.'):uiText(' no la supera.')+ties):uiText(' Ninguna ')+sample+(mode==='tied'?uiText(' la iguala.'):uiText(' la supera.')+ties)
      return label+target+uiText(' tiene ')+score+'.'+none
    }
    const isTie=mode==='tied'
    const subject=total===1?uiText('Una'):String(total)
    const verb=isTie?(total===1?uiText(' empata con '):english?' tie with ':' empatan con '):(total===1?uiText(' supera a '):uiText(' superan a '))
    const count=(checked===1?onlyOther:subject+' '+sample)+verb+target+'.'
    const appendix=missing.length&&total<=4?uiText(' No pude confirmar en Neko ')+join(missing.map(quoted))+'.':
      !items.length?uiText(' No pude confirmar las fichas en Neko.'):items.length<total?(english&&items.length===1?' Here is ':uiText(' Te muestro '))+items.length+(r.personal?uiText(' según tus gustos.'):uiText(' de ellas.')):''
    return count+appendix
  }
  async function resolve(ctx){
    const {request,message,history,state,live,status,browse,known}=ctx
    const {mode,title,provider}=request
    const previous=history.at(-1)
    const plan={...T.plan(''),intent:'ratings',format:request.format||'any',provider:provider||''}
    const reply=(answer,ratings,items=[])=>({answer,items,layout:'ratings',plan,ratings,selected:0,
      ratingTarget:ratings?.reference?.item})
    if(!state.ratingsOnline)return reply(uiText('Activa «Valoraciones en internet» en Preferencias para consultar las fuentes de Neko.'))
    if(request.explain){
      const source=previous.ratings
      const row=request.order.length?previous.items?.[request.order[0]]:source.reference||previous.items?.[0]
      const used=list(row?.sources).filter(s=>s.used)
      if(!row?.item||!used.length)return reply(uiText('No tengo el desglose de esa respuesta. Dime el título para consultar sus notas actuales.'))
      const numbers=join(used.map(s=>s.label+' ('+number(s.value)+')'))
      const headline=used.length>1?uiText('La media de ')+numbers+uiText(' da ')+number(row.score)+uiText('/10. Cada fuente pesa lo mismo.'):
        uiText('Usé la nota de ')+numbers+uiText(' sobre diez. No hice una media con otras fuentes.')
      const extra=row.sources.filter(s=>!s.used)
      const omitted=extra.map(s=>s.key==='imdb'&&s.reference?uiText('IMDb puntúa la serie completa.'):
        s.key==='jk'&&s.reference?uiText('JKAnime repite la nota de MyAnimeList.'):s.label+uiText(' queda fuera de la base compartida.'))
      const ref={...row,title:row.item.title,year:Number(row.item.year)||0}
      return reply([headline,...omitted].join(' '),{...source,mode:'score',reference:ref,explained:true,tied:0},[row])
    }
    if(request.other)return reply(uiText('No puedo verificar esa fuente. Puedo contrastar las notas de MyAnimeList, AniList e IMDb cuando coincida la edición.'))
    if(mode==='unsupported')return reply(uiText('Puedo comprobar una nota concreta, comparar tus opciones o buscar títulos mejor puntuados. ¿Qué título te interesa?'))
    if(['top','higher','tied'].includes(mode)){
      const reuse=request.switching||request.refine||mode==='tied'&&!title||request.next
      const constraints=reuse&&previous?.plan?previous.plan:T.plan(title?request.q.split(fold(title))[0]:request.q)
      for(const k of ['genres','avoid','minutes','minMinutes','sports','avoidSports','themes','avoidThemes','anyGenre','allThemes','impossible'])
        if(constraints[k])plan[k]=constraints[k]
      if(request.unseen||reuse&&previous?.plan?.unseen){
        plan.unseen=true
        if(state.remember===false)return reply(uiText('El historial está desactivado. No puedo verificar qué títulos has visto en este perfil.'))
      }
      if(request.filter){
        plan.genres=[request.filter]
        plan.anyGenre=false
      }
      if(request.byGenre){
        const omit=new Set(canon([...list(state.avoidGenres),...list(plan.avoid)]))
        const selected=canon(state.genres)
        plan.learned=!selected.length
        const tastes=plan.learned?T.analyze(state):null
        const candidates=tastes?tastes.genres.filter(g=>g.weight>0&&!tastes.cooled.includes(g.name)).map(g=>g.name):selected
        plan.profileGenres=candidates.filter(g=>!omit.has(g)).slice(0,plan.learned?3:candidates.length)
        if(!plan.profileGenres.length){
          plan.needsGenres=mode==='top'
          plan.basis=request.basis
          if(plan.format==='any')plan.format='series'
          return reply(candidates.length?uiText('Tus filtros dejan fuera todos tus géneros favoritos. Puedes ajustar los géneros o pedirme otro.'):
            uiText('Aún no sé qué géneros te gustan. Elígelos en tu perfil, marca una serie como favorita o dime un género para buscar por nota.'))
        }
      }
    }
    const catalog=known().filter(usable)
    const find=async text=>{
      let item=named(catalog,text)
      if(!item&&text.length>=2&&text.length<=90&&!/[<>@/#\r\n]/.test(text)&&!T.privateMessage(text)){
        status(uiText('Buscando el título en Neko…'),'search')
        const found=await browse({q:text})
        if(!live())return
        item=named(found.filter(usable),text)
      }
      return item
    }
    let targets=[]
    if(request.pair?.length||title){
      targets=await Promise.all((request.pair?.length?request.pair:[title]).map(find))
      if(targets.some(t=>!t))return reply(uiText('No pude identificar la edición con certeza. Busca el título en Neko y dime qué opción quieres comparar.'))
    }else if(mode!=='top'){
      const shown=list(previous?.items).map(r=>r.item)
      const chosen=request.order.length?request.order.map(i=>i===4?shown.at(-1):shown[i]):
        shown.length===1||['compare','affinity'].includes(mode)?shown:[]
      if(chosen.some(x=>x?.source==='index')){
        if(!state.ratingsOnline)return reply(uiText('La consulta se detuvo porque desactivaste «Valoraciones en internet».'))
        targets=await Promise.all(chosen.map(async ref=>{
          if(!ref||ref.source!=='index')return usable(ref)?ref:null
          if(!globalThis.NekoFacts?.validIndex(ref))return null
          const x=await find(ref.title)
          return x&&key(x.title)===key(ref.title)&&(!ref.year||Number(x.year)===Number(ref.year))&&
            T.format(x)===T.format(ref)?x:null
        }))
        if(!targets.every(usable))return reply(uiText('No puedo vincular esa ficha del índice con una edición de Neko para comprobar la nota.'))
      }else targets=context(history,request,catalog)
    }
    if(['compare','affinity'].includes(mode)&&targets.length<2)return reply(uiText('¿Qué títulos quieres comparar? Dime cuáles de las opciones te interesan.'))
    if(mode!=='top'&&!targets.length){
      const options=list(previous?.items).slice(0,4).map(r=>r.item)
      if(options.length>1&&options.every(usable)){
        const pendingRating={mode,format:request.format,provider,labels:options.map(item=>item.title)}
        return {...reply(uiText('¿A cuál te refieres? Elige una de las opciones para consultar su nota.')),pendingRating}
      }
      return reply(uiText('¿Qué título quieres usar como referencia? Dime el nombre de la serie o película.'))
    }
    if(!live())return
    if(!state.ratingsOnline)return reply(uiText('La consulta se detuvo porque desactivaste «Valoraciones en internet».'))
    plan.format=request.format||(T.format(targets[0]||{})==='movie'?'movie':'series')
    const keep=mode==='affinity'||mode==='tied'&&!title&&!request.switching
    const basis=provider?[provider]:request.basis?.length?request.basis:keep?list(previous?.ratings?.basis):[]
    plan.basis=basis
    const result=await NekoReception.evaluate(ctx,targets,plan,basis)
    if(!live())return
    if(!state.ratingsOnline)return reply(uiText('La consulta se detuvo porque desactivaste «Valoraciones en internet».'))
    if(!result||result.error){
      const missing=reply(result?.error||uiText('No pude reunir las valoraciones. Prueba otra vez.'))
      // When switching sources, keep the identified edition even if the
      // first source lacked a verifiable score. Never retain a made-up number.
      if(targets.length===1&&usable(targets[0])&&['score','reviews'].includes(mode))missing.ratingTarget=ctx.pack(targets[0])
      return missing
    }
    if(mode==='top'&&!result.leader)return reply(uiText('No pude identificar en Neko títulos que cumplan todas esas condiciones.'))
    const reason=result.ratings.reference?.affinity
    const fit=reason?.startsWith(interest)?uiText('Sí, encaja con tu interés en ')+reason.slice(interest.length)+'.':
      reason?reason+'.':uiText('Se sale de tus preferencias habituales.')
    const answer=request.lens?(result.lens?[fit,result.lens].join(' '):reason?fit:uiText('Aún tengo pocas señales para saber si encaja contigo.')):describe(result,plan)
    return {...reply(answer,result.ratings,result.items),lens:result.lens}
  }
  globalThis.NekoScoreboard=Object.freeze({parse,resolve,restore})
})()
