;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const english=globalThis.NekoLocale?.english===true
  const tag=globalThis.NekoLocale?.tag??uiText
  const T=NekoTaste,P=NekoPlatforms
  const metrics=['episodes','minutes','totalMinutes','year']
  const modes=['rank','lookup','compare']
  const list=x=>Array.isArray(x)?x:[]
  const int=n=>Number.isSafeInteger(n)&&n>0&&n<1e8?n:0
  const key=s=>P.name(s).key
  const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[¿?¡!.,«»"“”:]/g,' ').replace(/\s+/g,' ').trim()
  const number=n=>new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO').format(n)
  const title=s=>'«'+s+'»'
  const join=xs=>new Intl.ListFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{type:'conjunction'}).format(xs)
  const unit=(n,one,many)=>number(n)+' '+(n===1?one:many)
  const episodeCount=(n,multi=false)=>multi?unit(n,english?'broadcast':'emisión',uiText('emisiones')):unit(n,uiText('episodio'),uiText('episodios'))
  const episodeDifference=more=>more?uiText('más'):uiText('menos')
  const duration=n=>[n>=60?number(Math.floor(n/60))+' h':'',n%60?n%60+' min':''].filter(Boolean).join(' ')
  const artwork=url=>typeof url==='string'&&/^https:\/\/(?:cdn\.myanimelist\.net\/images\/anime\/|s4\.anilist\.co\/file\/anilistcdn\/media\/anime\/cover\/)[\w./-]+\.(?:jpe?g|png|webp)$/i.test(url)?url:''
  const validIndex=x=>x?.source==='index'&&/^ref-\d+$/.test(x.slug)&&T.allowed(x)&&P.safe(x)&&(!x.image||artwork(x.image))
  const safe=x=>x?.source==='index'?validIndex(x):T.allowed(x)&&P.safe(x)&&!T.upcoming(x)
  // A saved conversation may predate a change of interface language.
  const sources=new Map([['Índice Neko','Índice Neko'],['Neko index','Índice Neko'],
    ['Catálogo de Neko','Catálogo de Neko'],['Neko catalog','Catálogo de Neko']])
  function restore(f){
    const source=sources.get(f?.source)
    if(!modes.includes(f?.mode)||!metrics.includes(f.metric)||!['asc','desc'].includes(f.direction)||
       !source)return
    return {...f,source:uiText(source),checked:int(f.checked),date:/^\d{4}-\d\d-\d\d$/.test(f.date)?f.date:''}
  }
  const ordinals=q=>{
    const result=[]
    for(const token of q.matchAll(/\b(primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]|(?:numero|opcion|la|el) [1-4])\b/g)){
      const i=/\d$/.test(token[0])?Number(token[0].at(-1))-1:['primer','segund','tercer','cuart','ultim'].findIndex(p=>token[0].startsWith(p))
      if(!result.includes(i))result.push(i)
    }
    return result
  }
  function subject(s){
    const x=s.replace(/^(?:ver |mirar |terminar |acabar |del |de |la serie |el anime |la pelicula |(?:cada|un|el|por) (?:capitulo|episodio) de )+/,'')
      .replace(/ (?:en total|complet[oa]|de principio a fin|en neko|por (?:capitulo|episodio)|exactamente|hasta ahora|por favor|sin pausas)$/,'').trim()
    if(!x||x.length>130||/^(?:esa|ese|esta|este|la primera|la segunda|la tercera|la cuarta|el primero|el segundo|cada|la otra|las dos|los dos|esas|estos|estas|la serie|el anime|la pelicula|todas|todos|las que|una serie|cada una|la de|cada uno|la misma|mis|mi lista|los animes|mas|menos|tiene|hay|de ellas|en total|por dia|al dia|en neko|el que|la que)\b/.test(x))return ''
    return x
  }
  const followFormat=q=>/\b(?:peliculas?|pelis?|filme?s?|largometrajes?)\b/.test(q)?'movie':/\bseries?\b/.test(q)?'series':''
  const paceWords={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10}
  const seasons={invierno:'winter',primavera:'spring',verano:'summer',otono:'fall'}
  function dailyRate(q){
    const rate=q.match(/\b(?:si (?:ahora )?)?(?:veo|miro|viendo|ver|a|con) (\d{1,3}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)(?: (?:episodios?|capitulos?|caps?|eps?))? (?:al dia|diarios?|cada dia|por dia)\b/)
    if(!rate)return {byDay:0,subjectLine:q}
    const subjectLine=q.replace(rate[0],'').trim().replace(/^y /,'')
      .replace(/^(?:en )?cuantos dias (?:me (?:toma|tomaria|lleva) |necesito para )?(?:ver|veo|termino|acabo|tardo en ver) /,'cuanto tardo en ver ')
    return {byDay:Number(paceWords[rate[1]]||rate[1]),subjectLine}
  }
  function episodeBounds(q){
    const span=q.match(/\b(?:entre (\d{1,5}) y|de (\d{1,5}) a) (\d{1,5}) (?:episodios?|capitulos?|eps?|caps?)\b/)
    if(span)return {min:+(span[1]||span[2]),max:+span[3]}
    const match=q.match(/\b(?:(mas de|menos de|hasta|al menos|como maximo|exactamente) )?(\d{1,5}) (?:episodios?|capitulos?|eps?|caps?)\b/)
    if(!match)return
    const n=+match[2]
    if(['hasta','como maximo','menos de'].includes(match[1]))return {max:n-Number(match[1]==='menos de')}
    if(['al menos','mas de'].includes(match[1]))return {min:n+Number(match[1]==='mas de')}
    return {min:n,max:n}
  }
  const lookupPatterns=[
    /^cuantos? (?:episodios|capitulos|eps|caps)(?: en total)? (?:hay de|tiene|lleva|tuvo|son de|de|tendra) (.+)$/,
    /^(?:cuando|en que ano) (?:se )?(?:estreno|salio|empezo|comenzo|emitio|lanzo) (.+)$/,
    /^cuanto (?:dura|(?:tardaria|tardo|demoraria) en (?:ver|terminar|acabar)) (.+)$/,
    /^cuantas horas (?:dura|tomaria ver|necesito para ver|lleva ver|tardaria en ver) (.+)$/,
    /^cuantos minutos dura (.+)$/,
    /^(?:esta en emision|sigue en emision|esta terminada|esta finalizada|(?:ya )?termino) (.+)$/,
    /^(?:de que ano|de cuando|de que genero) (?:es|son) (.+)$/,
    /^que estudio (?:de animacion )?(?:produjo|animo|hizo|realizo) (.+)$/,
    /^quien (?:produjo|animo) (.+)$/,
    /^que generos? (?:tiene|es) (.+)$/,
    /^(?:duracion(?: total)?|capitulos|episodios|ano de estreno|fecha de estreno) de (.+)$/,
    /^(.+?) (?:cuantos (?:episodios|capitulos) (?:tiene|lleva)|sigue en emision|ya termino|esta terminada)$/
  ]
  const pairPatterns=[
    /(?:entre |compara (?:los |las )?(?:episodios |capitulos |duraciones |fechas )?(?:de )?)(.+?) (?:y|o|vs|con|contra) (.+)$/,
    /^(.+?) (?:vs|o|contra) (.+?) (?:cual|quien) /,
    /^(?:cual|quien|que(?: (?:serie|anime|pelicula))?) (?:de (?:los|las) dos )?(?:tiene (?:mas|menos) (?:episodios|capitulos|caps|eps)|dura (?:mas|menos)|se estreno primero|es mas (?:larg[ao]|cort[ao]|antigu[ao]|reciente)) (.+?) (?:o|vs|y|contra) (.+)$/,
    /^cuantos (?:episodios|capitulos) tienen (.+?) (?:y|vs|o) (.+)$/
  ]
  function subjects(line,order,quotes,claim,limit,generic){
    if(claim&&!order.length)return [subject(claim[1])].filter(Boolean)
    if(quotes.length)return quotes.slice(0,4)
    if(limit||order.length&&!/temporada de /.test(line))return []
    for(const pattern of pairPatterns){
      const match=line.match(pattern)
      if(match)return match.slice(1).map(subject).filter(Boolean)
    }
    if(!generic)for(const pattern of lookupPatterns){
      const match=line.match(pattern)
      if(match)return [subject(match[1])].filter(Boolean)
    }
    return []
  }
  function parse(message,previous){
    const normalized=fold(message).replace(/^(?:oye |hola )?mika /,'').replace(/^(?:dime |me (?:puedes|podrias) decir |sabes |quisiera saber |quiero saber )+/,'')
      .replace(/^cual es (?:la|el) (?=duracion|fecha de estreno|ano de estreno)/,'')
    // With options on screen, “la primera serie” may mean the first
    // card. An explicit historical question retains its chronological meaning.
    const pointing=previous?.items?.length&&!/\b(?:cual (?:fue|es)|de la historia|que se (?:estreno|emitio))\b/.test(normalized)
    const q=pointing?normalized.replace(/\b(?:primer anime|primera serie|primera pelicula)\b/g,'primera opcion'):normalized
    const prior=previous?.facts
    if(!q||/^(?:busca(?:me)?|abre|guarda(?:me)?|quita|agrega|ponme|reproduce) /.test(q))return
    const order=ordinals(q.replace(/\b(?:primer anime|primera serie|primera pelicula|se estreno primero)\b/g,''))
    const {byDay,subjectLine}=dailyRate(q)
    if(!byDay&&subjectLine!==q)return {mode:'unsupported',invalidRate:true,q}
    const overAll=/\b(?:todos los (?:origenes|paises)|cualquier (?:origen|pais)|todo el mundo|sin importar (?:el )?(?:origen|pais)|incluyendo (?:china|donghua)|de cualquier pais)\b/.test(q)
    const country=overAll?'all':/\b(?:chinas?|chinos?|donghua)\b/.test(q)?'cn':/\b(?:japon|japones(?:as?|es)?)\b/.test(q)?'jp':''
    const saved=/\b(?:mi lista|mis guardad[ao]s)\b/.test(q)
    const inCatalog=/\b(?:en neko|del catalogo de neko|disponibles? aqui|(?:pueda|puedo) ver aqui)\b/.test(q)
    const picks=!inCatalog&&/\b(?:de (?:las dos|los dos|estas|estos|esas|esos|las opciones|tus propuestas|ellas|ellos|las que|los que)|entre (?:esas|estas|las dos|los dos)|cual de|cada una|cada uno|de las que me (?:diste|recomendaste))\b/.test(q)
    const episode=/\b(?:capitulos?|episodios?|caps?|eps?)\b/.test(q)
    const total=/\b(?:maraton|en ver|en terminar|en acabar|verla entera|verlo entero|duracion total|horas en total|tiempo total|horas (?:para|de)|cuanto tardaria|cuantas horas (?:dura|tomaria|necesito|lleva|son|tardaria)|cuanto (?:demoraria|tardaria|tardo)|de principio a fin)\b/.test(q)
    const strongest=/\b(?:mas|menos|mayor|menor|record|top|maximo|minimo|primera serie|primer anime|primera pelicula|mas antigua|mas viejo)\b/.test(q)
    const personal=/\b(?:recomiend\w*|sugiere\w*|me recomiendas|para mi|me gustaria|que puedo ver|quiero algo|que me guste|mis gustos|me sugieres|puedo seguir|que tengo en mi lista|que veo|ayudarme a elegir|elegir que ver)\b/.test(q)
    const cost=/\b(?:cost[oae]|cuesta|presupuesto|invirtieron|inversion|recaudacion|recaudo|costaron)\b/.test(q)
    const unavailable=/\b(?:doblajes?|doblador\w*|reparto|director(?:a|es)?|dirigio|voces?|actores?|autor(?:a|es)?|escribio|creador(?:a|es)?|creo (?:el anime|la serie)|banda sonora|compuso|cuanto gana|premios?|taquilla|relleno|manga tiene|temporadas? tiene|cuantas temporadas|(?:mas|menos) temporadas|(?:mas|menos) (?:vistas|seguidores|fans|ventas|popularidad)|(?:cuantos|mas) (?:volumenes|tomos)|record de audiencia|cuando (?:sale|se estrena|va a salir|vuelve|estrenan)|proximo episodio)\b/.test(q)
    const question=/^(?:(?:y|pero|entonces) )?(?:cual(?:es)?|quien(?:es)?|que|cuant[oa]s?|cuando|donde|en que|como|por que|hay algun|es cierto|es verdad|de que|a que|tiene|existe)\b/.test(q)||/[¿?]/.test(message)
    if((cost||unavailable)&&(question||cost||strongest))return {mode:'unsupported',q,budget:cost}
    if(/\b(?:por que|de que (?:va|trata)|como (?:puedes|funciona)|que (?:te parece|opinas|tal|hay para ver)|mejor nota|mejor calificad\w*|que (?:tengo|puedo) (?:guardar|seguir)|tendencia\w*|de moda|popular ahora|en auge)\b/.test(q)&&!episode)return
    const askedFormat=followFormat(normalized)
    if(prior&&/\b(?:de donde (?:sale|viene|sacaste|vienen|salen)|que (?:fuente|fuentes)|como (?:lo )?(?:calculaste|contaste|sabes)|por que (?:ese recuento|esa cifra))\b/.test(q))
      return {mode:'lookup',explain:true,metric:prior.metric,format:prior.format,genres:prior.genres||[],order}
    const abridged=prior&&/^(?:y |ahora |pero |solo |contando |incluyendo )/.test(q)
    const years=/\b(?:en que ano|de que ano|de cuando|cuando (?:se )?(?:estreno|emitio|salio|lanzo|empezo|comenzo)|fecha de estreno|ano de estreno|mas (?:antigu[ao]s?|viej[oa]s?|reciente[s]?|nuev[ao]s?)|primera serie|primer anime|primera pelicula|se estreno primero)\b/.test(q)
    const runtime=/\b(?:cuanto dura|duracion|cuantos minutos|(?:mas|menos) minutos|mas dura|menos dura|duraba|dura cada|dura un|dura mas|dura menos|minutos por|tiempo por)\b/.test(q)
    const length=/\b(?:mas|menos) (?:larg[ao]s?|cort[ao]s?|extens[ao]s?)\b/.test(q)
    const attribute=/\b(?:estudio (?:hizo|produjo|animo|es|realizo)|quien (?:animo|produjo)|estudio de animacion)\b/.test(q)?'studio':
      /\b(?:de que genero|que generos?|de que tipo)\b/.test(q)?'genres':
      /\b(?:sigue en emision|sigue saliendo|esta en emision|ya termino|termino ya|esta terminada|esta finalizada)\b/.test(q)?'status':''
    const totalQuestion=total&&(question||/^duracion total de /.test(q))||byDay>0
    const semantic=question&&!order.length&&!byDay&&!/^cuantas horas (?:tomaria|tardaria|necesito|lleva|dura) /.test(q)&&!personal&&!episode&&!years&&!runtime&&!attribute&&
      (/\b(?:ocuparia|ocupa|llevaria|ocupa(?:do|da)|invertiria|tiempo|horas|me lleva|me tomaria|maraton)\b/.test(q)&&
       /\b(?:mas|menos|todo|toda|complet\w*|principio a fin|verla|verlo|maraton)\b/.test(q))
    if(!prior&&!episode&&!attribute&&!semantic&&!years&&!totalQuestion&&!length&&
      (/^cual dura (?:mas|menos)$/.test(q)||/^cuanto dura (?:la|el) (?:prim\w*|segund\w*|tercer\w*|cuart\w*)$/.test(q)))return
    if(personal&&!episode&&!totalQuestion&&!years&&!attribute)return
    if(!question&&!strongest&&!episode&&!attribute&&!abridged&&!totalQuestion&&!/^(?:duracion(?: total)?|ano de estreno|fecha de estreno) (?:de|del) /.test(q))return
    const limit=!byDay&&episodeBounds(q)
    // “Una serie con capítulos de 20 minutos” sets a time budget.
    // “¿Cuánto dura un capítulo?” requests a duration from the index.
    const filters=T.plan(message)
    if(!byDay&&!limit&&!years&&!attribute&&!totalQuestion&&
       (filters.minutes||filters.minMinutes)&&!/\b(?:cuantos minutos dura|cuanto dura|duracion|mas minutos|menos minutos)\b/.test(q))return
    const relative=q.match(/\b(mas|menos) (?:episodios|capitulos|caps|eps) que (.+)$/)
    const claim=!byDay&&q.match(/^(?:(?:es verdad|es cierto) que )?(.+?) (?:tiene|tuvo|lleva) (?:exactamente )?(\d{1,5}) (?:episodios?|capitulos?|eps?|caps?)(?: (?:verdad|cierto))?$/)
    const verify=claim&&!/\b(?:serie|que|cual|alguna|algun|anime)\b/.test(claim[1])
    const shorter=prior&&/^(?:y |pero )?(?:el |la )?(?:(?:que|cual) )?(?:tiene |con )?(?:mas|menos)(?: de todas)?$/.test(q)
    const requestedSeason=seasons[q.match(/\b(invierno|primavera|verano|otono)\b/)?.[1]]
    const bound=requestedSeason||order.length||country||askedFormat||inCatalog||saved||filters.genres.length||
      /\b(?:terminad[oa]s?|terminaron|terminado|en emision|finalizad[oa]s?|del estudio|de la productora|de estudio|(?:del?|en) (?:19|20)\d\d)\b/.test(q)
    const follow=shorter||abridged&&bound
    const metric=byDay?'episodes':years?'year':totalQuestion?'totalMinutes':
      runtime||length&&askedFormat==='movie'?'minutes':episode||length?'episodes':attribute?'year':follow?prior.metric:''
    const routine=/\b(?:elijo|eliges|puedo hacer|puedes hacer|recomiendas|recomendarias|me conviene|que vemos|perfil|puedo ver|mis gustos|como estas|te gusta|me aconsejas|cual ver|prefieres|te quedas|ayudas|piensas|opinas|puedes ayudar|sugieres|vale la pena|por cual|dime mas|explica|que es mika)\b/.test(q)
    if(!metric&&!semantic&&prior&&!bound&&/^y (?:para |con |de )?[\p{L}\d]/u.test(q)&&!routine&&!personal&&
       !/^y (?:que|quien|si|cual|cuant\w+|cuando|como|puedes|por|por que|sin|con mas|con menos|algo|otra?|ahora|mas|menos|me|mis?|tu|haz|busca|guarda|reproduce|abre|gracias|tambien|hay|en)\b/.test(q)){
      const next=subject(q.replace(/^y (?:para |con |de )?/,''))
      if(next)return {mode:'lookup',metric:prior.metric,format:prior.format,direction:'desc',origin:'all',names:[next],order:[],genres:[],q}
    }
    if(!metric&&!semantic){
      if(!question||routine||personal||/^(?:hola|gracias|ayuda|buenas|otra|otro|algo como|compara)/.test(q))return
      if(!/^(?:(?:y|pero) )?(?:quien|que|cuantos?|cuantas?|cuando|cual|donde|de que|en que|es verdad|es cierto|existe|como se)\b/.test(q))return
      return {mode:'interpret',q,semantic:true,metric:'',order:[],names:[],format:askedFormat||'series',direction:'desc',origin:country||'jp'}
    }
    const reverse=/\b(?:menos|menor|mas (?:cort[ao]s?|antigu[ao]s?|viej[ao]s?)|primer anime|primera (?:serie|pelicula)|estreno primero|minimo)\b/.test(q.replace(/\bal menos\b/g,''))
    const direction=reverse?'asc':strongest?'desc':(follow&&prior?.direction)||'desc'
    const previousGenre=prior?.genres||[]
    const genres=filters.genres.length?filters.genres:follow?previousGenre:[]
    const status=/\b(?:finalizad[ao]s?|terminad[ao]s?|concluid[ao]s?|terminaron|finalizaron)\b/.test(q)?'finished':
      /\b(?:en emision|siguen emitiendose)\b/.test(q)?'ongoing':follow?prior.status||'':''
    const year=Number(q.match(/\b(?:del?|en) ((?:19|20)\d\d)\b/)?.[1]||(follow&&prior.year)||0)
    const season=requestedSeason||(follow&&prior.season)||''
    const studio=q.match(/\b(?:del estudio|de la productora|de estudio) (.+)$/)?.[1]?.slice(0,65)||(follow&&prior.studio)||''
    const quotes=[...message.matchAll(/[«"“]([^«»"“”]{1,120})[»"”]/g)].map(m=>m[1])
    const generic=strongest&&!picks&&!order.length||!!limit
    const names=subjects(subjectLine,order,quotes,verify&&claim,limit,generic)
    const inheritedFormat=(follow||picks||order.length)&&prior?.format
    const series=metric==='episodes'||metric==='totalMinutes'||strongest&&!names.length
    const format=askedFormat||inheritedFormat||(series?'series':'any')
    const scopeFollow=!!(follow&&prior.mode==='rank'&&!order.length&&!names.length)
    const scoped=!!(prior&&prior.mode==='compare'&&(shorter||/^cual (?:dura|tiene) (?:mas|menos)\b/.test(q))&&!names.length)
    const mode=names.length>1||picks&&!scopeFollow&&!order.length||scoped||order.length>1||saved?'compare':
      names.length||order.length||byDay?'lookup':generic||follow||semantic?'rank':'lookup'
    const query={mode,metric,direction,format,origin:country||(follow&&prior?.origin)||'jp',names,order,genres,status,year,season,studio,
      q,semantic,attribute,byDay,saved,picks,follow:!!follow,claim:verify?Number(claim[2]):undefined}
    if(relative&&metric==='episodes'&&!saved&&!inCatalog){
      const against=subject(relative[2])
      const explicit=quotes.length>1||/^(?!que |cual |hay |y |dime )(.+?) tiene (?:mas|menos) (?:episodios|capitulos) que /.exec(q)
      if(explicit&&against){
        query.mode='compare'
        if(quotes.length<2)query.names=[subject(explicit[1]),against]
      }else{
        query.mode='rank'
        query.relative={name:against,order}
        query.names=[]
        query.order=[]
      }
    }
    if(format==='movie'&&metric==='totalMinutes')query.metric='minutes'
    if(mode==='rank'&&direction==='asc'&&metric==='episodes'&&!status&&!limit)query.status='finished'
    if(mode==='rank'&&(inCatalog||scopeFollow&&prior.inCatalog)){
      query.inCatalog=true
      if(!country&&!prior?.inCatalog)query.origin='all'
    }
    if(scopeFollow&&prior.metric===metric&&!limit){
      query.min=prior.min
      query.max=prior.max
    }
    if(limit&&!verify)Object.assign(query,limit)
    return query
  }
  function choose(matches,requested){
    const rows=list(matches).filter(r=>r?.title&&int(r.id)&&P.safe(r)&&!T.upcoming(r)&&
      (!requested?.year||Number(requested.year)===r.year)&&
      (!requested?.idMal||!r.idMal||Number(requested.idMal)===r.idMal)&&
      (!requested?.type||!T.format(requested)||T.format(requested)===T.format(r)))
    const exact=rows.filter(r=>r.exact)
    let set=exact.length?exact:rows
    const confident=set.filter(r=>r.sources>=2&&(r.idMal||r.anilist))
    if(confident.length)set=confident
    if(set.length>1&&set.some(x=>x.year!==set[0].year||x.episodes!==set[0].episodes||x.type!==set[0].type))return {ambiguous:set}
    return {doc:set[0]}
  }
  function select(history,query){
    if(query.names.length||query.mode==='rank')return []
    const last=history.at(-1)
    const options=list(last?.items).map(row=>row.item).filter(safe)
    if(query.order.length){
      const target=query.order.map(i=>i===4?options.at(-1):options[i])
      return target.every(Boolean)?target:[]
    }
    if(query.mode==='compare')return options
    if(last?.ratings?.reference?.item)return [last.ratings.reference.item]
    if(last?.ratingTarget&&safe(last.ratingTarget))return [last.ratingTarget]
    if(last?.plan?.intent==='search'&&options.length>1){
      const direct=options.filter(x=>key(x.title)===key(last.plan.query))
      if(direct.length===1)return direct
      const exact=list(last.items).filter(r=>r.reason===uiText('Coincide con tu búsqueda')&&safe(r.item))
      if(exact.length===1)return [exact[0].item]
    }
    if(last?.layout==='compare')return options.slice(last.selected||0,(last.selected||0)+1)
    if(options.length===1||last?.facts?.mode==='rank'&&(query.byDay||/\b(?:esa|ese|verla|verlo|hacerlo)\b/.test(query.q)))return options.slice(0,1)
    return []
  }
  function make(doc,query,known,pack){
    const value=int(doc[query.metric])
    if(!value||!P.safe(doc)||!int(doc.id)||!doc.title)return
    const {episodes,minutes,year,status}=doc
    const series=T.format(doc)==='series'
    const local=known.find(x=>x?.source!=='index'&&safe(x)&&
      (!x.year||year===Number(x.year))&&(!T.format(x)||T.format(x)===T.format(doc))&&
      (!x.idMal||!doc.idMal||Number(x.idMal)===doc.idMal)&&
      (key(x.title)===key(doc.title)||x.idMal&&Number(x.idMal)===doc.idMal))
    const meta={year:String(year||''),type:series?uiText('Serie'):T.format(doc)==='movie'?uiText('Película'):doc.type,
      genres:list(doc.genres),runtime:minutes?minutes+' min':'',studio:doc.studios?.[0]}
    const item=local?pack({...meta,...local,year:local.year||meta.year,runtime:meta.runtime||local.runtime,
        genres:meta.genres.length?meta.genres:local.genres}):
      {...meta,source:'index',slug:'ref-'+doc.id,title:doc.title,image:artwork(doc.picture)}
    if(!safe(item))return
    const reason=[query.metric!=='episodes'&&series&&episodes?episodeCount(episodes,doc.multiSegment):'',
      !['minutes'].includes(query.metric)&&minutes?duration(minutes)+(series?(doc.multiSegment?uiText(' por emisión'):uiText(' por episodio')):''):'',
      doc.multiSegment?uiText('Emisiones con varios segmentos'):'',
      doc.conflict&&['episodes','totalMinutes'].includes(query.metric)?uiText('Las fuentes discrepan en el recuento'):''].filter(Boolean).join(' · ')
    return {item,value,year:int(year),episodes:int(episodes),minutes:int(minutes),status,
      reason,conflict:!!doc.conflict,multiSegment:!!doc.multiSegment,studio:meta.studio}
  }
  const describeValue=(metric,r)=>{
    if(metric==='episodes')return episodeCount(r.value,r.multiSegment)
    if(metric==='year')return String(r.value)
    return duration(r.value)
  }
  function answer(query,items,report){
    const first=items[0]
    const name=title(first.item.title)
    const num=describeValue(query.metric,first)
    if(query.claim!==undefined)return (first.value===query.claim?uiText('Sí, '):uiText('No, '))+name+(first.status==='ongoing'?uiText(' figuraba con '):uiText(' tiene '))+num+(first.status==='ongoing'?uiText(' en la fecha del índice.'):'.')
    if(query.attribute==='studio')return first.studio?
      uiText('El estudio de animación de ')+name+uiText(' es ')+first.studio.replace(/^./,s=>s.toUpperCase()).replace(/\.$/,'')+'.':
      (english?'The entry for ':uiText('La ficha de '))+name+uiText(' no identifica el estudio de animación.')
    if(query.attribute==='genres'){
      const genres=list(first.item.genres).map(tag)
      if(!genres.length)return uiText('No tengo géneros confirmados para ')+name+'.'
      if(genres.length===1)return uiText('El género de ')+name+uiText(' es ')+genres[0]+'.'
      return uiText('Los géneros de ')+name+uiText(' son ')+join(genres)+'.'
    }
    if(query.attribute==='status')return name+({ongoing:uiText(' figuraba en emisión'),finished:uiText(' figuraba como finalizada')}[first.status]||uiText(' no tenía un estado confirmado'))+uiText(' en la fecha del índice.')
    if(query.mode==='rank')return describeRank(query,items,report,name,num)
    if(query.mode==='compare'&&items.length>1)return describeComparison(query,items,name,num)
    if(query.byDay>0)return uiText('Con ')+episodeCount(query.byDay,first.multiSegment)+uiText(' al día, completar ')+episodeCount(first.episodes,first.multiSegment)+uiText(' de ')+name+uiText(' te tomaría ')+unit(Math.ceil(first.episodes/query.byDay),uiText('día'),uiText('días'))+'.'
    const open=first.status==='ongoing'
    if(query.metric==='year')return name+uiText(' se estrenó en ')+num+'.'
    if(query.metric==='minutes')return name+uiText(' dura aproximadamente ')+num+(T.format(first.item)==='series'?(first.multiSegment?uiText(' por emisión.'):uiText(' por episodio.')):'.')
    if(query.metric==='totalMinutes'&&T.format(first.item)==='movie')return name+uiText(' dura aproximadamente ')+num+'.'
    if(query.metric==='totalMinutes')return (english?'Watching ':uiText('Ver '))+name+uiText(' te tomaría aproximadamente ')+num+uiText(' sin pausas.')
    return name+(open?uiText(' tenía '):uiText(' tiene '))+num+(open?uiText(' en la fecha del índice y seguía en emisión.'):'.')+
      (first.multiSegment?uiText(' Una emisión puede incluir varias historias.'):'')
  }
  // In English the origin and release status precede the noun, and “series”
  // has the same singular and plural. Keep the measurement outside the filters.
  function englishRank(query,checked,first,name,num,bounds){
    const movie=query.format==='movie',desc=query.direction==='desc'
    const status=({finished:'completed',ongoing:'currently airing'})[query.status]
    const origin=({jp:'Japanese',cn:'Chinese'})[query.origin]
    const category=movie?(checked===1?'movie':'movies'):'series'
    const season=Object.values(seasons).includes(query.season)?query.season:''
    const period=[season,query.year].filter(Boolean).join(' ')
    const filters=[status,origin,category,query.genres.length?'in '+join(query.genres.map(g=>tag(g).toLowerCase())):'',
      period?'released in '+period:'',query.studio?'by '+query.studio.replace(/(^| )\p{L}/gu,s=>s.toUpperCase()):''].filter(Boolean).join(' ')
    const group=number(checked)+' '+filters
    if(query.reference){
      const reference=title(query.reference.title)+' ('+number(query.reference.episodes)+')'
      return 'I found '+group+' with '+episodeDifference(desc)+' episodes than '+reference+'. '+name+' is listed with '+num+'.'
    }
    if(bounds&&query.metric==='episodes')return 'I found '+group+' '+bounds+'. '+name+' is listed with '+num+'.'
    const scope=query.inCatalog?'the local catalog':"Neko's index"
    if(checked===1){
      const detail=query.metric==='year'?'premiered in ':query.metric==='episodes'?'has ':'runs for '
      const suffix=query.metric==='minutes'&&!movie?(first.multiSegment?' per broadcast':' per episode'):''
      return name+' '+detail+num+suffix+'. It was the only '+filters+' I could verify in '+scope+'.'
    }
    const sample=' I checked '+group+' in '+scope+'.'
    if(query.metric==='year')return name+(desc?' premiered most recently, in ':' premiered first, in ')+num+'.'+sample
    if(query.metric==='episodes')return name+' has '+num+', the '+(desc?'most':'fewest')+' in this group.'+sample
    const metric=query.metric==='totalMinutes'?'estimated total runtime':movie?'runtime':first.multiSegment?'broadcast runtime':'episode runtime'
    return name+(desc?' has the longest ':' has the shortest ')+metric+' ('+num+').'+sample
  }
  function spanishRank(query,checked,name,num,bounds){
    const desc=query.direction==='desc'
    const japanese=query.origin==='jp',category=query.format==='movie'?uiText('película'):'serie'
    const period=({spring:'primavera',summer:'verano',fall:uiText('otoño'),winter:'invierno'})[query.season]
    const season=period?uiText(' de ')+period:''
    const studio=query.studio?uiText(' del estudio ')+query.studio.replace(/(^| )\p{L}/gu,s=>s.toUpperCase()):''
    const qualifier=(query.genres.length?uiText(' de ')+join(query.genres.map(g=>g.toLowerCase())):'')+
      season+(query.year?uiText(' de ')+query.year:'')+studio
    const kind=category+(japanese?uiText(' japonesa'):query.origin==='cn'?uiText(' china'):'')+
      (query.status==='finished'?uiText(' finalizada'):query.status==='ongoing'?uiText(' en emisión'):'')
    const relation=query.metric==='episodes'?(desc?uiText('con más episodios'):uiText('con menos episodios')):
      query.metric==='year'?(desc?uiText('más reciente'):uiText('más antigua')):
      query.metric==='totalMinutes'?(desc?uiText('con más horas de visionado'):uiText('con menos horas de visionado')):(desc?uiText('más larga'):uiText('más corta'))
    const plural=category+'s'+(japanese?uiText(' japonesas'):query.origin==='cn'?uiText(' chinas'):'')+
      (query.status==='finished'?uiText(' finalizadas'):query.status==='ongoing'?uiText(' en emisión'):'')
    const group=unit(checked,kind,plural)+qualifier
    return query.reference?
      uiText('Encontré ')+group+
        uiText(' con ')+episodeDifference(desc)+uiText(' episodios que ')+title(query.reference.title)+' ('+number(query.reference.episodes)+'). '+
        name+uiText(' figura con ')+num+'.':
      bounds&&query.metric==='episodes'?
        uiText('Encontré ')+group+' '+bounds+'. '+name+uiText(' figura con ')+num+'.':
      uiText('La ')+kind+qualifier+' '+relation+(query.inCatalog?uiText(' entre las fichas locales que pude comprobar es '):uiText(' del índice es '))+name+
        (query.metric==='year'?uiText(', estrenada en ')+num+'.':uiText(', con ')+num+(query.metric==='totalMinutes'?uiText(' estimadas'):'')+'.')
  }
  function describeRank(query,items,report,name,num){
    const first=items[0],desc=query.direction==='desc'
    const {min,max}=query
    const bounds=min!==undefined&&max!==undefined?
      (min===max?uiText('con exactamente ')+episodeCount(min):uiText('de entre ')+number(min)+uiText(' y ')+episodeCount(max)):
      min!==undefined?uiText('con al menos ')+episodeCount(min):max!==undefined?uiText('con hasta ')+episodeCount(max):''
    const checked=int(report.checked)||items.length
    const prefix=english?englishRank(query,checked,first,name,num,bounds):spanishRank(query,checked,name,num,bounds)
    let note=''
    if(first.multiSegment&&query.metric==='episodes')note=uiText(' Cada emisión reúne varios segmentos.')
    if(items[1]?.value===first.value&&!query.min&&!query.max)note+=uiText(' Hay un empate en el primer puesto.')
    if(report.alternateLeader?.title&&report.alternateLeader.episodes>first.value&&query.metric==='episodes'&&desc)
      note+=uiText(' Al incluir todos los orígenes, ')+title(report.alternateLeader.title)+uiText(' figura con ')+episodeCount(report.alternateLeader.episodes)+'.'
    else if(first.status==='ongoing')note+=uiText(' La serie seguía en emisión en la fecha del índice.')
    return prefix+note
  }
  function describeComparison(query,items,name,num){
    const [a,b]=items,desc=query.direction==='desc'
    if(items.length>2&&!query.saved)return (desc?uiText('En orden descendente, '):uiText('En orden ascendente, '))+
      join(items.map(r=>title(r.item.title)+' ('+describeValue(query.metric,r)+')'))+'.'
    const dated=items.some(r=>r.status==='ongoing')&&['episodes','totalMinutes'].includes(query.metric)
    const label=query.saved?(dated?uiText('De tu lista y según el índice, '):uiText('De tu lista, ')):(dated?uiText('Según el corte del índice, '):'')
    if(query.metric==='episodes'&&a.multiSegment!==b.multiSegment)return label+name+uiText(' figura con ')+num+uiText(' y ')+title(b.item.title)+uiText(' con ')+describeValue(query.metric,b)+'.'+uiText(' Una emisión puede reunir varias historias.')
    if(a.value===b.value){
      const tie=query.metric==='year'?uiText(' se estrenaron el mismo año, en '):uiText(' empatan con ')
      return label+name+uiText(' y ')+title(b.item.title)+tie+num+'.'
    }
    const delta=Math.abs(a.value-b.value)
    const difference=query.metric==='episodes'?episodeCount(delta,a.multiSegment):query.metric==='year'?unit(delta,uiText('año'),uiText('años')):duration(delta)
    if(query.metric==='year')return label+name+uiText(' se estrenó en ')+num+', '+difference+(desc?uiText(' después de '):uiText(' antes de '))+title(b.item.title)+'.'
    const suffix=query.metric==='minutes'&&items.every(r=>T.format(r.item)==='series')?uiText(' por episodio'):''
    if(english){
      const deltaUnit=query.metric==='episodes'?(desc?' more than ':' fewer than '):(desc?' longer than ':' shorter than ')
      return label+name+(query.metric==='episodes'?' has ':' runs for ')+num+suffix+', '+difference+deltaUnit+title(b.item.title)+'.'
    }
    return label+name+(query.metric==='episodes'?uiText(' tiene '):uiText(' dura '))+num+suffix+', '+difference+(desc?uiText(' más que '):uiText(' menos que '))+title(b.item.title)+'.'

  }
  async function resolve({request:query,history,call,live,status,pack,known,state,interpreted}){
    const plan={...T.plan(''),intent:'facts',format:query.format||'any',genres:query.genres||[]}
    const reply=(answer,facts,items=[])=>({answer,items,facts,plan,layout:'facts',selected:0,interpreted})
    if(query.invalidRate)return reply(uiText('Para calcular los días necesito un ritmo de al menos un episodio al día. ¿Cuántos quieres ver?'))
    if(query.max!==undefined&&query.max<(query.min||0))return reply(uiText('El límite superior del intervalo es menor que el inferior. ¿Qué rango de episodios quieres usar?'))
    if(query.explain){
      const previous=history.at(-1)
      const rows=list(previous?.items).filter(r=>safe(r?.item))
      const lead=rows[query.order[0]===4?rows.length-1:query.order[0]??0]
      if(!lead||!previous?.facts)return reply(uiText('Necesito la ficha para explicar ese cálculo.'))
      const f=previous.facts
      const formula=f.metric==='totalMinutes'&&lead.episodes&&lead.minutes&&T.format(lead.item)==='series'?
        uiText(' Multipliqué ')+episodeCount(lead.episodes,lead.multiSegment)+uiText(' por ')+duration(lead.minutes)+'.':''
      const note=lead.conflict?uiText(' La ficha tiene recuentos o estados distintos. Usé la edición con más identificadores y referencias, sin sumar duplicados.'):''
      const source=uiText('Consulté la ficha de ')+title(lead.item.title)+uiText(' en el índice local de Neko, preparado con Anime Offline Database.')+
        formula+note+uiText(' La fecha de la tarjeta indica el corte de los datos.')
      return reply(source,{...f,mode:'lookup',checked:1},[lead])
    }
    if(!metrics.includes(query.metric)||!modes.includes(query.mode))return reply(query.budget?
      uiText('No tengo una fuente verificada para el presupuesto de producción por episodio.'):
      uiText('No tengo ese dato verificado. Puedo consultar episodios, duración, año de estreno, géneros, estudio y valoraciones.'))
    const batch=query.saved||query.inCatalog
    const selected=query.saved?list(state.saved).filter(safe):query.inCatalog?
      Array.from(new Map(known().filter(x=>safe(x)&&x.source!=='index'&&x.source!=='official'&&!x.hidden&&
        x.title&&x.slug&&(!T.format(x)||query.format==='any'||T.format(x)===query.format))
        .map(x=>[key(x.title)+'|'+(x.year||''),x])).values()).slice(0,200):select(history,query)
    const terms=query.names.length?query.names:selected.map(x=>x.title)
    if(!terms.length&&query.inCatalog)return reply(uiText('Aún no hay suficientes fichas locales para comprobarlo.'))
    if(!terms.length&&query.mode!=='rank'){
      if(query.saved)return reply(uiText('No encontré series guardadas en tu lista para comparar.'))
      return reply(query.mode==='compare'?uiText('¿Qué dos títulos quieres comparar?'):uiText('¿De qué título quieres saberlo? Dime el nombre o su posición en la lista.'))
    }
    if(!live())return
    status(uiText('Comprobando las fichas en el índice de Neko…'),'search')
    const {metric,direction,format,origin,genres}=query
    if(query.relative){
      const base=query.relative
      const ref=base.name?null:select(history,{...query,mode:'lookup',order:base.order})[0]
      const name=base.name||ref?.title
      if(!name)return reply(uiText('¿Con qué serie quieres comparar el número de episodios? Dime el nombre o la posición de su ficha.'))
      try{
        const lookup={op:'facts',metric,format:'series',origin:'all',names:[name]}
        const source=JSON.parse(await call('knowledge',JSON.stringify(lookup)))
        if(!live())return
        const {doc}=choose(globalThis.NekoStorySearch?.withEditions(source.matches?.[0],name,'series')||source.matches?.[0],ref)
        if(!int(doc?.episodes))return reply(uiText('No pude verificar cuántos episodios tiene ')+title(name)+uiText('. Prueba con el título de una edición concreta.'))
        query.reference={title:doc.title,episodes:doc.episodes}
        if(direction==='desc')query.min=doc.episodes+1
        else query.max=doc.episodes-1
      }catch{return reply(uiText('No pude comprobar el número de episodios de la serie de referencia.'))}
    }
    const fields={op:'facts',metric,direction,format,origin:terms.length?'all':origin}
    if(!terms.length){
      Object.assign(fields,{genres:genres||[],min:query.min,max:query.max})
      for(const k of ['year','status','season','studio'])if(query[k])fields[k]=query[k]
    }
    let report,docs=[]
    const max=batch?200:4
    try{
      for(let i=0;i<Math.max(1,Math.min(terms.length,max));i+=8){
        const names=terms.slice(i,i+8)
        const value=await call('knowledge',JSON.stringify({...fields,names}))
        if(!live())return
        report=JSON.parse(value)
        if(!report?.date||!Array.isArray(report.items))throw Error(uiText('Índice no disponible'))
        if(!names.length)docs=report.items
        else for(const [at,term] of names.entries()){
          const results=report.matches?.[at]
          const hit=choose(globalThis.NekoStorySearch?.withEditions(results,term,format)||results,selected[i+at])
          if(!hit.doc){
            if(batch)continue
            if(hit.ambiguous)return reply(uiText('Hay varias ediciones de ')+title(term)+uiText('. ¿Cuál buscas? Encontré ')+join(hit.ambiguous.slice(0,3).map(r=>title(r.title)+(r.year?' ('+r.year+')':'')))+'.')
            return reply(uiText('No pude identificar ')+title(term)+uiText(' en ese formato. Prueba con el título completo o elige su ficha en una búsqueda.'))
          }
          const d=hit.doc
          if(batch&&(query.status&&query.status!==d.status||query.year&&query.year!==d.year||query.season&&query.season!==d.season||
            query.genres?.some(g=>!d.genres?.includes(g))||query.inCatalog&&origin!=='all'&&d.origin!==origin||
            query.studio&&!d.studios?.some(s=>fold(s).includes(query.studio))||
            d[metric]<(query.min??0)||d[metric]>(query.max??Infinity)))continue
          docs.push(d)
        }
      }
    }catch{return reply(uiText('No pude consultar el índice de Neko. Puedes intentarlo de nuevo en un momento.'))}
    const catalog=[...selected,...known()].filter(safe)
    const unique=new Map(docs.map(d=>[d.id,d]))
    const rows=[...unique.values()].map(d=>make(d,query,catalog,pack)).filter(Boolean)
    if(terms.length&&!batch&&rows.length<terms.length)return reply(uiText('No tengo datos suficientes para comparar esas ediciones con la misma medida.'))
    if(!rows.length&&query.reference)return reply(uiText('No encontré series en esta selección con ')+episodeDifference(direction==='desc')+uiText(' episodios que ')+title(query.reference.title)+' ('+number(query.reference.episodes)+').')
    if(!rows.length)return reply(uiText('No encontré fichas con datos verificables para esas condiciones.'))
    if(terms.length)rows.sort((a,b)=>(a.value-b.value)*(direction==='asc'?1:-1))
    const items=rows.slice(0,4)
    const facts={mode:query.mode,metric,direction,format,origin,genres,
      byDay:query.byDay||undefined,attribute:query.attribute||undefined,
      status:query.status,studio:query.studio,year:query.year,season:query.season,min:query.min,max:query.max,inCatalog:query.inCatalog,source:query.inCatalog?uiText('Catálogo de Neko'):uiText('Índice Neko'),date:report.date,
      checked:terms.length?rows.length:report.checked}
    let prose=answer(query,items,{...report,checked:facts.checked})
    if(query.inCatalog)prose+=uiText(' La selección depende del catálogo cargado. La reproducción se comprueba al abrir la ficha.')
    if(query.saved&&rows.length<terms.length)prose+=uiText(' Pude verificar ')+rows.length+uiText(' de ')+terms.length+uiText(' fichas guardadas.')
    return reply(prose,facts,items)
  }
  async function interpret(request,message,previous,call){
    const context=previous?.facts?.metric||''
    const result=JSON.parse(await call('companion',JSON.stringify({message,previous:context,
      options:[],genres:[],tastes:[],mode:'measurement'})))
    const action={maximum:'rank',minimum:'rank',lookup:'lookup',compare:'compare'}[result.operation]
    const attribute=['studio','genres','status'].includes(result.metric)?result.metric:''
    const metric=attribute?'year':result.metric
    if(!metrics.includes(metric)||!action){
      if(request.metric)throw Error(uiText('No se obtuvo una medida utilizable'))
      return {...request,mode:'unsupported'}
    }
    if(request.metric&&request.metric!==metric)throw Error(uiText('La medida interpretada no coincide con los datos solicitados'))
    const mode=request.mode==='interpret'||!request.metric?action:request.mode
    const literal=String(result.title||'').trim()
    const names=request.names?.length?request.names:mode==='lookup'&&literal&&request.q.includes(fold(literal))?[literal]:[]
    if(attribute&&mode!=='lookup')return {...request,mode:'unsupported'}
    if(mode==='lookup'&&!names.length&&!previous?.items?.length)return {...request,mode:'unsupported'}
    return {...request,metric,mode,names,attribute,genres:request.genres||[],
      direction:result.operation==='minimum'?'asc':request.direction||'desc'}
  }
  globalThis.NekoFacts=Object.freeze({parse,resolve,restore,validIndex,artwork,interpret})
})()
