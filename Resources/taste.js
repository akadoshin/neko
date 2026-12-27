;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const list=x=>Array.isArray(x)?x:[]
  const text=x=>typeof x==='string'?x.trim():''
  const fold=x=>text(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC')
  const plain=x=>fold(x).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const key=x=>plain(x).replace(/ /g,'')
  const unique=values=>[...new Set(values)]
  const topics={
    'Amistad':/\b(?:amistad(?:es)?|amig[oa]s|friendship|friends)\b/,
    'Familia':/\b(?:familias?|familiar(?:es)?|family|siblings|herman[oa]s)\b/,
    'Rivalidad':/\b(?:rival(?:idad(?:es)?|es|ry|s)?|enemigos|competencia)\b/,
    'Superación':/\b(?:superarse|superacion|esfuerzo|entrenamiento|training|coming of age)\b/,
    'Vida escolar':/\b(?:escuelas?|escolar(?:es)?|school|instituto|estudiantes?|academia|colegio|bachillerato|preparatoria|secundaria|high school|school club)\b/,
    'Viajes en el tiempo':/\b(?:time travel\w*|time loop|time leap|time slip|viaj\w* (?:en|a traves de|por) el tiempo|viajes? temporales?|bucles? temporales?|bucle temporal|maquina del tiempo|(?:viaj\w*|volv\w*|regres\w*|vuelv\w*|retroced\w*|reviv\w*|cambi\w*|alter\w*) (?:al|el|en el) (?:pasado|futuro)|retroced\w* en el tiempo|dia que se repite|repite\w* el mismo dia)\b/,
    'Otros mundos':/\b(?:isekai|otros? mundos?|reencarn\w*|other world|another world|reincarnation)\b/,
    'Supervivencia':/\b(?:supervivencia|sobreviv\w+|surviv\w+)\b/,
    'Investigación':/\b(?:detectives?|investiga\w*|murder mystery|asesinatos?|crimen(?:es)?)\b/,
    'Artes marciales':/\b(?:artes marciales|martial arts|ninjas?|samurais?|kung fu)\b/,
    'Magia':/\b(?:magia|mag[oa]s?|hechizos?|hechicer[oa]s?|magic|magical|witch)\b/,
    'Robots':/\b(?:mechas?|robots?|robotica)\b/,
    'Espacio':/\b(?:espacio exterior|naves? espaciales?|espacial(?:es)?|astronautas?|space|galaxias?)\b/,
    'Mundo laboral':/\b(?:mundo laboral|oficina|workplace|office|empresa|trabajo)\b/,
    'Cocina':/\b(?:cocin\w*|chefs?|recetas?|culinari\w*|gastronom\w*|restaurantes?|reposteria|cooking|gourmet)\b/,
    'Aventura histórica':/\b(?:historical|historica|medieval|antiguo japon)\b/,
    'Deportes de equipo':/\b(?:team sports|deportes? (?:de|en) equipo|voleibol|voley(?:bol)?|volley(?:ball)?|baloncesto|futbol|beisbol|baseball|basquet(?:bol)?|basket(?:ball)?|soccer)\b/
  }
  const sportWords={
    'voleibol':/\b(?:voleibol|voley(?:bol)?|volley(?:ball)?)\b/,
    'fútbol':/\b(?:futbol|soccer|football)\b/,
    'baloncesto':/\b(?:baloncesto|basquet(?:bol)?|basket(?:ball)?)\b/,
    'béisbol':/\b(?:beisbol|baseball)\b/
  }
  const sports=Object.freeze(Object.keys(sportWords))
  const sportsIn=desc=>sports.filter(k=>sportWords[k].test(desc))
  const otherSport=/\b(?:tennis|tenis|boxeo|boxing|natacion|swimming|badminton|cycling|ciclismo|golf|skating|patinaje|ping pong|hockey|rugby|futbol americano|american football|danza|baile|bailando|bailarin\w*|porristas?|animadoras?|cheerleading|vitores)\b/
  // Synopsis words support these signals independently of catalog
  // tags. The words do not retain their original order.
  const specific={
    'Hermanos':/\b(?:herman[ao]s?|gemel[oa]s?|melliz[oa]s?)\b/,
    'Otros mundos':/\b(?:isekai|reencarn\w*|tensei|invocad[ao]s?)\b/,
    'Terror':/\b(?:horror\w*|terror\w*|aterrador\w*|pesadillas?|maldici\w*|macabr\w*|devoran|ghouls?|espeluznant\w*)\b/,
    'Viajes en el tiempo':/\b(?:bucles?|temporal\w*|tiempo)\b.*\b(?:viaj\w*|pasado|temporales?|futuro|repet\w*)\b|\b(?:viaj\w*|pasado|temporales?|futuro|repet\w*)\b.*\b(?:bucles?|tiempo)\b/,
    'Cocina':topics.Cocina,'Magia':topics.Magia,'Investigación':topics.Investigación,
    'Espacio':topics.Espacio,'Robots':topics.Robots,'Supervivencia':topics.Supervivencia
  }
  let evidence
  function plotSignals(item){
    if(!globalThis.NekoPlotWords)return
    if(!evidence){
      evidence=new Map()
      for(const [,title,year,kind,,words] of NekoPlotWords()){
        const sport=sportsIn(words)
        const cues=Object.keys(specific).filter(k=>specific[k].test(words))
        const id=key(title)
        const records=evidence.get(id)||[]
        records.push({year,kind,cues,sport:sport.length||otherSport.test(words)?sport:null})
        evidence.set(id,records)
      }
    }
    const kind=format(item)
    const docs=evidence.get(key(item.title))?.filter(d=>(!item.year||Number(item.year)===d.year)&&(!kind||kind===d.kind))
    return docs?.length===1?docs[0]:undefined
  }
  function sportsOf(item) {
    const title=plain(item?.title),summary=plain(item?.summary)
    if(otherSport.test(title))return []
    // “Basket” may also mean a container. Sports tags need context
    // if a word is ambiguous or the sport is incidental.
    const tagged=canonical(item?.genres).includes('Deportes')
    const direct=sportsIn(tagged?title:title.replace(/\bbasket\b/g,' '))
    if(direct.length)return direct
    const named=sportsIn(summary.replace(/\b(?:american football|futbol americano)\b/g,' '))
    if(named.length||otherSport.test(summary))return named
    if(!tagged&&list(item?.genres).length)return []
    const indexed=sportsIn(plain([...list(item?.indexTerms),...list(item?.tags),...list(item?.genres),...list(item?.sports)].join(' ')))
    if(!indexed.length)return []
    const proof=plotSignals(item)?.sport
    return proof?indexed.filter(name=>proof.includes(name)):indexed.length===1?indexed:[]
  }
  const themes=Object.freeze(Object.keys(topics))
  const commonThemes=new Set(['Amistad','Superación','Familia','Vida escolar'])
  function subjects(row){
    const desc=plain([text(row?.summary).slice(0,1800),...list(row?.tags).slice(0,18),...list(row?.genres),...list(row?.indexTerms)].join(' '))
    return unique([...list(row?.themes).filter(t=>themes.includes(t)),...themes.filter(k=>topics[k].test(desc))])
  }
  const day=86400000
  const age=(timestamp,now)=>Number.isFinite(timestamp)&&timestamp>0?Math.max(0,(now-timestamp)/day):0
  function early(row,now){
    return row.leftAt>0&&(row.dismissed||age(row.leftAt,now)>=2)&&age(row.leftAt,now)<=30&&
      row.seconds>=60&&row.seconds<row.duration*.25&&!complete(row)&&!row.restart
  }
  function registerExit(row,viewed,now=Date.now()){
    if(!allowed(row)||row.completed||!(viewed>=60)||!(row.seconds>=60&&row.seconds<row.duration*.25)||
       row.restart||Number(row.number)>1&&format(row)!=='movie')return false
    row.leftAt=now
    return true
  }
  const genreAliases={
    'Acción':['action','peleas','combate','combates','batallas'],
    'Aventura':['aventuras','adventure','adventures'],
    'Comedia':['comedias','comedy','comico','comica','comicos','comicas','humor','divertida','divertido','risa','risas'],
    'Romance':['romances','romantico','romantica','romanticos','romanticas','amor'],
    'Fantasía':['fantasias','fantasy','fantastico','fantastica','magia'],
    'Drama':['dramas','dramatica','dramatico','dramaticas','dramaticos'],
    'Ciencia ficción':['ciencia ficcion','ciencia de ficcion','scifi','sci fi','science fiction'],
    'Misterio':['misterios','mystery','detectives'],
    'Deportes':['deporte','deportivo','deportiva','deportivos','deportivas','sport','sports'],
    'Terror':['horror','miedo'],
    'Sobrenatural':['supernatural','sobrenaturales'],
    'Recuentos de la vida':['slice of life','recuento de la vida','recuentos de vida','recuentos de lo cotidiano','vida cotidiana','cotidiano','cotidiana'],
    'Suspenso':['suspense','thriller','thrillers','intriga'],
    'Música':['music','musical','musicales']
  }
  const genres=Object.freeze(Object.keys(genreAliases))
  const labels=new Map(genres.flatMap(g=>[g,...genreAliases[g]].map(t=>[plain(t),g])))
  const canonical=values=>unique(list(values).map(v=>labels.get(plain(v))).filter(Boolean))
  const adult=row=>['hl','ht'].includes(row?.source)||!!row?.isAdult||!!row?.adult||
    list(row?.genres).some(g=>/^(hentai|adultos?|18|erotica)$/.test(plain(g)))
  const allowed=row=>!!text(row?.slug)&&!!text(row.title)&&!adult(row)
  const upcoming=row=>Number(row.year)>new Date().getFullYear()||
    /^(?:por estrenar|proximamente|proximo estreno|anunciad[oa]|sin estrenar|not yet aired|upcoming|por emitir)$/.test(plain(row.status))
  const source=row=>row.source||'jk'
  const identity=row=>source(row)+':'+row.slug
  const format=row=>{
    const type=key(row.format||row.type)
    if(/^(?:film|parts)$/.test(row.presentation)||/^(?:movie|peliculas?|film|largometraje)$/.test(type))return 'movie'
    if(/^(?:ova|especial|special|tvspecial|corto|short)$/.test(type)||row.presentation==='single')return 'special'
    return /^(?:tv|tvanime|tvshort|series?|tvseries|ona|animes?)$/.test(type)||row.presentation==='series'?'series':''
  }
  const fullName=value=>plain(value)
    .replace(/\s+(?:sub espanol|espanol latino|doblado|latino|tv)$/,'')
    .replace(/\b(\d+)(?:st|nd|rd|th|a)? (?:season|temporada)\b/g,'season $1')
    .replace(/\b(?:season|temporada|t|s) ?(\d+)\b/g,'season $1')
    .replace(/\b(?:parte?|cour) ?(\d+)\b/g,'part $1')
  // Use only to diversify suggestions. Identity, progress, and aliases
  // still distinguish seasons, parts, and formats.
  function familyName(row,normalized){
    const title=text(row?.title)
    const root=title.split(/[:：]\s+|!!+\s+|\s+[–—]\s+/u)[0]
    const name=root===title?normalized:key(root).length>=4?fullName(root):normalized
    return name.replace(/\s+(?:vs|versus|zoku hen|additional time)\b.*$/,'').replace(/\s+(?:(?:season|part|movie|pelicula) \d+|(?:\d+(?:st|nd|rd|th|da|ra|ta)?|second|third|fourth|final|segunda|tercera|cuarta) (?:season|temporada|part|parte|cour)|temporada final|ii|iii|iv)(?:\s.*)?$/,'')
  }
  const family=row=>familyName(row,fullName(row?.title))
  function describe(row){
    const title=fullName(row.title)
    const match=field=>String(row[field]||title.match(new RegExp('\\b'+field+' (\\d+)\\b'))?.[1]||'')
    return {name:title.replace(/ /g,''),season:match('season'),part:match('part'),kind:format(row),family:familyName(row,title),
      id:identity(row),private:adult(row),editions:list(row.editions),
      aliases:[row.originalTitle,...list(row.aliases),...list(row.synonyms)].map(key).filter(x=>x.length>=3)}
  }
  // Cache only during this analysis. No signals persist in the module across profile changes.
  function matching(directory){
    const memo=new WeakMap()
    function info(row){
      const index=directory?.get(row)
      if(index)return index.meta??=describe(row)
      if(!memo.has(row))memo.set(row,describe(row))
      return memo.get(row)
    }
    function same(a,b){
      if(!a?.slug||!b?.slug)return false
      if(source(a)===source(b))return a.slug===b.slug
      if(a.year&&b.year&&String(a.year)!==String(b.year))return false
      const x=info(a),y=info(b)
      if(x.private!==y.private||x.kind&&y.kind&&x.kind!==y.kind)return false
      if(x.part&&y.part&&x.part!==y.part||x.season&&y.season&&x.season!==y.season)return false
      if(a.idMal&&b.idMal)return String(a.idMal)===String(b.idMal)
      if(x.editions.includes(y.id)||y.editions.includes(x.id))return true
      if(x.season!==y.season||x.part!==y.part)return false
      return !!x.name&&(x.name===y.name||!!a.year&&!!b.year&&(x.aliases.includes(y.name)||y.aliases.includes(x.name)))
    }
    // The key limits the comparison set. same still resolves season, year, and format.
    function keys(row){
      const x=info(row)
      if(!x.keys){
        x.keys=new Set([x.id,...x.editions,'t:'+x.name,...x.aliases.map(v=>'t:'+v)])
        if(row.idMal)x.keys.add('m:'+row.idMal)
      }
      return x.keys
    }
    function index(rows=[]){
      const buckets=new Map()
      function put(row,position){
        const entry={row,position}
        for(const key of keys(row)){
          if(!buckets.has(key))buckets.set(key,[])
          buckets.get(key).push(entry)
        }
      }
      function first(row,check){
        if(!buckets.size)return -1
        let best=-1
        for(const key of keys(row)){
          const bucket=buckets.get(key)
          if(!bucket)continue
          for(const entry of bucket){
            if(best>=0&&entry.position>=best)continue
            if((!check||check(entry.row,entry.position))&&same(row,entry.row))best=entry.position
          }
        }
        return best
      }
      rows.forEach(put)
      return {put,first,has:row=>first(row)>=0}
    }
    return {info,same,index}
  }
  const complete=row=>row.completed===true||row.duration>0&&!row.restart&&row.seconds>=Math.max(row.duration-12,row.duration*.85)
  const validProgress=row=>row.completed===true||row.duration>0&&(row.seconds>=2||row.restart===true)
  function watched(state){
    return matching().index(state.remember===false?[]:list(state.history).filter(row=>allowed(row)&&validProgress(row))).has
  }
  const both=words=>words.length<2?words.join(''):words.slice(0,-1).join(', ')+uiText(' y ')+words.at(-1)
  function profile(state,index){
    const distinct=rows=>{
      const out=[],seen=index()
      for(const row of list(rows))if(allowed(row)&&!seen.has(row)){
        seen.put(row,out.length)
        out.push(row)
      }
      return out
    }
    const saved=distinct(state.saved),hidden=distinct(state.dislikes)
    const blocked=index(hidden).has
    const likes=distinct(state.likes).filter(row=>!blocked(row))
    const history=state.remember===false?[]:list(state.history).filter(row=>allowed(row)&&validProgress(row))
    const latest=distinct(history)
    const finishedByShow=index(),learned=index()
    let finished=0
    for(const row of history){
      if(complete(row)&&finishedByShow.first(row,other=>Number(other.number||1)===Number(row.number||1))<0){
        finishedByShow.put(row,finished++)
      }
    }
    const pending=latest.filter(row=>!row.dismissed&&!row.restart&&(!complete(row)||!!row.next&&format(row)!=='movie'))
    const seeds=[],weights=new Map(),studios=new Map(),topicWeights=new Map(),faded=new Map()
    const now=Date.now()
    const add=(map,value,points)=>map.set(value,(map.get(value)||0)+points)
    const ignored=new Set(canonical(state.avoidGenres))
    for(const g of canonical(state.genres))if(!ignored.has(g))add(weights,g,8)
    function learn(row,points){
      if(blocked(row)||learned.has(row))return
      learned.put(row,seeds.length)
      seeds.push(row)
      for(const g of canonical(row.genres))if(!ignored.has(g))add(weights,g,points)
      if(text(row.studio))add(studios,text(row.studio),points)
      for(const topic of subjects(row).slice(0,6))add(topicWeights,topic,points)
    }
    for(const row of likes)learn(row,6)
    if(state.learning!==false){
      for(const row of saved)learn(row,3)
      // Watching many episodes of one series is a single choice of genre.
      for(const row of latest){
        if(early(row,now)&&!learned.has(row)&&!blocked(row)){
          for(const g of canonical(row.genres))add(faded,g,1)
          continue
        }
        if((row.leftAt&&!complete(row)&&row.seconds<row.duration*.25)||row.dismissed||row.restart||!complete(row)&&row.seconds<Math.min(180,row.duration*.2))continue
        const recent=1/(1+age(row.seenAt,now)/60)
        learn(row,(complete(row)?3:row.seconds>=row.duration*.65?2:1)*recent)
      }
    }
    const sorted=map=>[...map.entries()].sort((a,b)=>b[1]-a[1])
    const favorites=sorted(weights).map(([name,weight])=>({name,weight}))
    const favoritesText=both(favorites.slice(0,3).map(g=>uiText(g.name).toLowerCase()))
    const summary=(!favoritesText&&ignored.size?uiText('Prefieres evitar ')+both([...ignored].map(g=>uiText(g).toLowerCase()))+'. ':'')+(favoritesText?(globalThis.NekoLocale?.english?'Your top '+(favorites.length===1?'genre is ':'genres are '):'En tu perfil '+(favorites.length===1?'destaca ':'destacan '))+favoritesText+'.':
      seeds.length?uiText('Puedo partir de ')+both(seeds.slice(0,2).map(row=>row.title))+uiText('. Elige géneros para afinar las sugerencias.'):
      uiText('Elige tus géneros favoritos o marca una serie que te guste para personalizar las recomendaciones.'))
    const cooled=sorted(faded).filter(([g,n])=>n>=2&&!ignored.has(g)&&!canonical(state.genres).includes(g)&&!likes.some(row=>canonical(row.genres).includes(g))).map(([g])=>g)
    return {saved,latest,likes,analysis:{genres:favorites,cooled,topics:sorted(topicWeights).map(([name])=>name).slice(0,6),studios:sorted(studios).map(([studio])=>studio),seeds,
      saved:saved.length,finished,inProgress:pending.length,likes:likes.length,dislikes:hidden.length,summary}}
  }
  const analyze=(state={})=>profile(state,matching().index).analysis

  const genre=value=>labels.get(plain(value))||''
  const findGenres=new RegExp('\\b(?:'+[...labels.keys()].sort((a,b)=>b.length-a.length).join('|')+')\\b','g')
  const hours=String.raw`(?:(?:\d{1,2}|una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\s*(?:horas?|horitas?|hrs?|h)(?=\b|\d))`
  const duration=String.raw`(?:(?:\d{1,3}|un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|veinticinco|treinta|cuarenta|cuarenta y cinco|cincuenta|sesenta|noventa)\s*(?:m|minutos?|mins?)\b)`
  const clock=new RegExp(String.raw`\b(?:`+hours+String.raw`(?:\s*(?:y )?(?:`+duration+String.raw`|[0-5]\d\b|media\b|cuarto\b))?|`+duration+String.raw`|media hor(?:a|ita)|(?:un |tres )?cuartos? de hora|hora y (?:media|cuarto))\b`,'g')
  const numbers={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,quince:15,veinte:20,veinticinco:25,treinta:30,cuarenta:40,'cuarenta y cinco':45,cincuenta:50,sesenta:60,noventa:90}
  function measure(token){
    if(/^media hor/.test(token))return 30
    if(/cuartos? de hora/.test(token))return token.startsWith('tres')?45:15
    const prefix=token.match(/^(\w+)?\s*?(?:horas?|horitas?|hrs?|h)(?=\b|\d)/)
    const h=prefix?Number(numbers[prefix[1]]||prefix[1]||1):0
    const tail=token.slice(prefix?.[0].length||0).replace(/^\s*(?:y )?/,'').replace(/\s*(?:minutos?|mins?|m)$/,'')
    return h*60+(tail==='media'?30:tail==='cuarto'?15:Number(numbers[tail]||tail||0))
  }
  function bounds(input){
    const q=input
      .replace(/\b(\d{1,2}):([0-5]\d)\s*(?:horas?|h)\b/g,'$1h$2min')
      .replace(/\b(\d{1,2})[,.]5\s*(?:h|horas?)\b/g,'$1h30min')
      .replace(/\b(entre|de|desde)\s+(\d{1,3}|una?|dos|tres|cuatro|diez|quince|veinte|treinta|cuarenta|sesenta|noventa)\s*(y|a|hasta)\s*(\d{1,3}|dos|tres|cuatro|quince|veinte|treinta|cuarenta|sesenta|noventa)\s*(minutos?|mins?|m|horas?|hrs?|h)\b/g,'$1 $2 $5 $3 $4 $5')
      .replace(/\b((?:mas|menos) de \w+ (horas?|minutos?|mins?|h) (?:pero |y )?(?:menos|mas) de (?:\d{1,3}|una?|dos|tres|cuatro|cinco|diez|quince|veinte|treinta|cuarenta|sesenta|noventa))(?=[.!?,;]|$)/g,'$1 $2')
    const times=[...q.matchAll(clock)]
    let minutes=0,minMinutes=0,exclusive=false
    for(const [i,hit] of times.entries()){
      const value=measure(hit[0])
      if(!Number.isInteger(value)||value<1||value>720)continue
      const before=q.slice(0,hit.index)
      const after=q.slice(hit.index+hit[0].length)
      const range=!i&&times.length>1&&/\b(?:entre|desde|de)\s*$/.test(before)&&/^\s*(?:y|hasta|a)\s*$/.test(q.slice(hit.index+hit[0].length,times[1].index))
      if(range||/\b(?:no menos de|al menos|como minimo|minim[oa]s?(?: de)?|desde|a partir de)\s*$/.test(before)||/^\s+(?:o mas|como minimo|en adelante)\b/.test(after))minMinutes=value
      else if(!/\bno mas de\s*$/.test(before)&&/\b(?:mas de|(?:mayor|superior)(?:es)? a)\s*$/.test(before))minMinutes=value+1
      else{
        exclusive=!/\bno menos de\s*$/.test(before)&&/\b(?:menos de|(?:menor|inferior)(?:es)? a|por debajo de)\s*$/.test(before)
        minutes=value-Number(exclusive)
      }
    }
    return {minutes,minMinutes,exclusive}
  }
  const timeLimit=q=>bounds(q).minutes
  // Remote searches require an explicit title. Never use an open-ended request as a query.
  const modelProse=value=>text(value).replace(/\b(diferencia|distinción|elemento|papel|aspecto|punto|idea|tema|parte|factor|rasgo|momento|es|son|resulta|pieza|rol|dato|concepto) clave\b(?!\s*(?:de (?:la )?api|[:=]))/gi,'$1 central').replace(/\bla clave (?:está|estaba|reside) en\b/gi,'el centro está en')
  const privateMessage=value=>/\b(?:contrasena|correo|telefono|celular|direccion|usuario|identificacion|tarjeta|password|documento|domicilio|clave|codigo de acceso|me llamo|mi nombre es|email|token|codigo de seguridad|cuenta bancaria|my name is|my phone|my address|my account|passphrase|security code|credit card|bank account)\b/.test(plain(value).replace(/\bun correo (?:de|del|con|que|misterioso|anonimo)\b/g,''))||
    /@|https?:\/\/|(?:\d[\s.-]*){7}|\b(?:neko1-[a-z0-9_-]{12,}|nekoguest\s+\S+|sk-[a-z0-9_-]{12,}|sess-[a-z0-9_-]{12,}|bearer\s+\S+|(?:neko_)?(?:openai|anthropic)_api_key\b|(?:api|secret|private)[_ -]?key\s*[=:])/i.test(text(value))
  function identificationFormat(input){
    const q=plain(input)
    return /\b(?:peli(?:cula)?|filme?|movie|largometraje)\b/.test(q)?'movie':/\b(?:serie|show|temporadas?)\b/.test(q)?'series':'any'
  }
  function identify(input){
    const q=plain(input)
    if(!q||privateMessage(input)||/^(?:busca(?:me)?|muestrame|algo como|parecid[oa]s? a|similar a|quiero ver)\s+[«"“]/i.test(input))return false
    const medium='(?:anime|animacion|manga|serie|show|peli(?:cula)?|filme?|movie|caricatura|dibujo(?:s animados)?)'
    const group='(?:un[ao]s?|un|dos|tres|cuatro|cinco|seis|siete)(?! (?:horas?|minutos?|capitulos?|episodios?|temporadas?)\\b)'
    if(/\b(?:(?:mas|menos) (?:capitulos|episodios|temporadas|larga|corta|antigua|popular|valorada)|(?:mejor|peor) (?:nota|calificad\w+|puntuad\w+|valorad\w+)|(?:capitulos|episodios) (?:tiene|hay)|en mi lista|mis gustos|mis generos)\b/.test(q))return false
    const named=/\b(?:como (?:se )?(?:ll?ama(?:ba)?|yama(?:ba)?|titul[ae](?:ba)?)|cual (?:es|era) (?:su|el) (?:titulo|nombre)|que nombre (?:tiene|tenia))\b/.test(q)
    if(/\b(?:protagonista|personaje|autor|autora|estudio|director|actor|actriz|villano|cancion) (?:de|del|en)\b/.test(q)&&/\bquien(?:es)? (?:es|era|son)\b/.test(q))return false
    if(named&&/\bcomo se llama (?:la |el )?(?:peli\w*|anime|serie)? ?(?:en (?:la|el) que|donde|sobre|de (?:una?|dos|los|las))\b/.test(q))return true
    if(named&&/\b(?:como (?:se )?(?:ll?ama(?:ba)?|yama(?:ba)?|titul[ae](?:ba)?)|cual (?:es|era) el nombre de) (?:el|la|los|las) (?!(?:anime|serie|peli\w*|obra|show|caricatura|dibujo)\b)\w+(?: \w+)? (?:de|del|en)\b/.test(q))return false
    if(named&&/\b(?:protagonista|autor|autora|estudio|director|creador|personaje|actor|villano|opening|ending|cancion|tema musical|segunda temporada) (?:de|del|en)\b/.test(q))return false
    if(named&&(!/\b(?:en ingles|en espanol|en japones|original|en latino)\b/.test(q)||/\b(?:donde|sobre|en (?:el|la) que)\b/.test(q)))return true
    if(/^(?:la vi|lo vi|vi (?:una?|hace)|me acuerdo de|recuerdo (?:una?|a |que una?))\b.*\b(?:hace anos|serie|peli\w*|anime|personaje|chic\w*|herman\w*|escena)\b/.test(q)&&!/\b(?:recomien\w*|algo como|parecid\w*|similar|otra como)\b/.test(q))return true
    if(/\b(?:recuerdo que (?:era|eran|habia|tenia|salia)|no (?:me )?(?:acuerdo|recuerdo|recuerdo bien|se) (?:de )?(?:como|cual|(?:el|del|su) (?:nombre|titulo))|(?:olvide|se me olvido|no encuentro) (?:su |el )?(?:titulo|nombre)|alguien recuerda|te suena (?:una?|la|el)|identific(?:a|ar|ame) (?:esta?|este|una?)|what (?:s|is|was) (?:the |that |this |an )?(?:anime|show|movie)|(?:name|title) of (?:an|the|this|that) anime|(?:looking for|remember) (?:an|this|that) anime)\b/.test(q))return true
    if(/\b(?:parecid[ao]s? a|similar(?:es)? a|como (?!se llama)|recomien\w*|para ver|buen[ao]s?|mejor|peor|mas (?:larg\w*|cort\w*)|esta mejor|puntua\w*|calificad\w*|para mi|tiene mas|tiene menos)\b/.test(q))return false
    if(new RegExp('^(?:'+medium+' (?:en (?:el|la) que|en que|donde|que trata de|del? '+group+')|en (?:que|cual) '+medium+' '+group+'|(?:trato de )?recordar el (?:nombre|titulo) de)\\b').test(q))return true
    if(new RegExp('(?:^| )(?:en )?(?:que|cual) '+medium+' (?:(?:era|es|sera) (?:es[ae]|est[ae]|(?:el|la) de|aquell[ao]|donde|en (?:la|el) que)|trata|tiene (?:un|una)|salen?|aparecen?|aparecian?|pasaba|hay|muestra)\\b').test(q)&&
      !/\b(?:mejor|peor|tiene mas|mas (?:larga|corta|vieja|nueva|popular|antigua)|de (?:estas|esas|mi)|me recomiendas|conviene|mayor|menor|favorit[oa]|mis gustos)\b/.test(q))return true
    if(new RegExp('(?:^| )(?:cual|que) (?:es|era|sera) (?:el |la )?'+medium+' (?:en (?:el|la) que|donde|del? (?:una?|dos|la|el|los|las)|(?:el|la) de|que (?:vi|tenia|trataba|trata|sale|aparece))\\b').test(q))return true
    if(/\b(?:recomien\w*|sugier\w*|similar a|parecid[ao]s? a|algo como|conoces algun|alguna? (?:serie|anime|pelicula) (?:para|sobre))\b/.test(q))return false
    return new RegExp('(?:^| )(?:busco|buscando|encontrar|vi|recuerdo|recuerdas|era|habia|hay|conoces|sabes|ubicas|busca(?:me)?|encuentra(?:me)?) (?:hace (?:tiempo|anos) )?(?:la |el |una? |esa? |ese |aquel |aquella )?'+medium+' (?:con '+group+'|en (?:el|la) que|donde|que (?:vi|tenia|trataba|trata|salen?|aparecen?|daban|iba)|del? (?:'+group+'|la|el|los|las)|del |sobre (?:'+group+'|la|el|los|las|herman[oa]s))\\b').test(q)
  }
  function titleFrom(input){
    if(privateMessage(input))return null
    const lower=fold(input)
    const similar=input.toLowerCase().match(/\b(?:como(?!\s+(?:(?:se|m[aá]xim[oa]|m[ií]nim[oa]|mucho|tope|para|de|unas?)\b|\d))|parecid[oa]s? a|similar(?:es)? a|al estilo de|me (?:gust[oó]|encant[oó]|gustaron|encantaron))\s+/)
    const command=lower.match(/^(?:[¿¡\s]*(?:mika[, ]+)?(?:por favor[, ]+|puedes |me )?)(?:busca(?:r(?:me)?|me)?|encuentra(?:me)?|quiero ver|muestrame|donde (?:puedo )?ver|tienes|hay)\s+/)
    const quotes=input.match(/["“«]([^"”»]+)["”»]/u)
    const prefix=similar||command
    if(!prefix&&(!quotes||quotes[0]!==input))return null
    const original=quotes?quotes[1]:input.slice(prefix.index+prefix[0].length)
    let query=quotes?original.trim():original.replace(/^(?:(?:un|una|el|la) (?:pel[ií]cula|serie|anime) (?:llamad[ao]|que se llame)|el anime|la (?:pel[ií]cula|serie)|la ficha de|anime llamado)\s+/i,'')
      .replace(/(?:\s+(?:por favor|en (?:mi lista|neko|el cat[aá]logo)|pero|sin violencia|de (?:menos de|hasta|m[aá]s de)|que (?:sea|tenga|dure))\b|[,?¿¡\n]|;\s+).*$/is,'')
      .replace(/\.+$/,'').trim()
    if(!quotes){
      // Preserve punctuation in titles like Steins;Gate or Haikyuu!!
      for(const m of query.matchAll(/\s+(?:con|sin|excepto|evitando)\s+/gi)){
        const suffix=plain(query.slice(m.index+m[0].length))
        if(suffix.match(findGenres)||themes.some(k=>topics[k].test(suffix))||sportsIn(suffix).length){
          query=query.slice(0,m.index).trim()
          break
        }
      }
    }
    const name=plain(query)
    if(!name||query.length>90||name.split(' ').length>11||/[@<>/\\=]|https?:|[\u0000-\u001f]/i.test(query))return null
    const term=name.replace(/^(?:un|una|el|los|las|la|mis|mi) /,'')
    const firstGenre=term.match(findGenres)?.[0]
    const properName=/^(?:[Dd]etective|[Rr]obot|[Mm]ago|[Nn]inja|[Ss]amurai) \p{Lu}/u.test(query)
    if(!quotes&&!properName&&(genre(term)||timeLimit(term)||firstGenre&&term.startsWith(firstGenre+' ')||themes.some(t=>topics[t].test(term))&&
      /^(?:amig[oa]s|amistad|magi[ao]|robots?|isekai|cocin\w*|mechas?|viajes? (?:en|por)|voleibol|voley|deportes?|futbol|baloncesto|beisbol|escuela|vida escolar|supervivencia|detectives?)\b/.test(term)||
      /^(?:romcoms?|historias?|series?|alg[uo]n[ao]?s?|opciones|pelis?|recomendaciones|aquell[ao]s?|animes?|nada|relaj\w*|tranquil\w*|interesante\w*|favorit[oa]s?|tendencias?|que|si|mis|lo que|segun|no|ni|cualquier|exclu\w*|maximo|minimo|entre)\b/.test(term)||/^(?:algo|otro|otra|lista|biblioteca|guardados?|series?|animes?|peliculas?|pelis?|que|donde|como|recomendaciones?|lo (?:siguiente|que)|para|me|todo|en|ver|de|con|sin|mas|buenas?|continuar|reanudar|puedo|puedes)\b/.test(term)||
       /\b(?:quiero|recomien|prefiero|gustos|favoritos)\w*\b/.test(term)))return null
    return {query,intent:similar?'similar':'search'}
  }
  function personalIntent(q){
    if(/\b(?:reanudar?|continuar?|seguir viendo|seguir con|que (?:(?:peliculas?|series?|animes?|capitulos?|episodios?) )?(?:estoy|estaba|venia|ando) viendo|(?:por )?donde (?:me )?(?:quede|iba)|(?:tengo|deje|llevo) (?:\w+ )?a (?:medias|medio ver)|pendientes?|retoma[r]?)\b/.test(q))return 'continue'
    if(/\b(?:que me gusta|cual(?:es)? (?:es|son) (?:mi|mis) (?:generos? favoritos?|gustos|preferencias)|que (?:generos|series) (?:me gustan|prefiero|veo mas|son mis favoritos)|(?:analiza|analisis|resumen|describe|como son|dime|conoces|conocer|descubre|explica).* (?:gustos|preferencias|historial|perfil)|mis estadisticas|que sabes de (?:mi|mis gustos|mis preferencias)|segun (?:mi perfil|mis gustos) que me gusta)\b/.test(q)||/^(?:mis gustos|mi perfil|mis preferencias|mi historial)$/.test(q))return 'taste'
    if(/\b(?:mi lista|guardad[oa]s?|mi biblioteca)\b/.test(q)&&!/\b(?:segun|basad[oa]|como)\b/.test(q))return 'saved'
    return ''
  }
  const removeGenre=new RegExp('\\bsin (?:filtrar|limitar) por (?:el genero )?('+findGenres.source+')','g')
  function criteriaText(sentence,released){
    // References to playback context are separate from plot themes.
    return plain(sentence.replace(/[,;]\s*(?=(?:(?:solo|unicamente) )?(?:una?|otras?) (?:pel[ií]cula|peli|serie|anime)\b)/g,uiText(' con ')))
      .replace(/\b(?:algo|ver|tarde|noche) entre amig[oa]s\b/g,' ')
      .replace(/\b(?:con|en|para|junto a) (?:(?:mis?|la|los|las|toda la) )?(?:amig[oa]s|familia|herman[ao]s)\b/g,' ')
      .replace(/\b(?:del|al|despues del|antes del) trabajo\b/g,' ')
      .replace(/\b(?:sin (?:limite|restriccion) de (?:tiempo|duracion)|sin (?:spoilers?|anuncios?|comentarios?|publicidad)|no importa (?:el genero|la duracion|cuanto dure)|no (?:mas|menos) de|al menos|como m(?:in|ax)imo|no solo|no me importa)\b/g,' ')
      .replace(removeGenre,(_,tag)=>{released.add(genre(tag));return ' '})
      .replace(/\b(?:romcoms?|rom coms?)\b/g,'comedia romantica')
      .replace(/\b(?:en|para) (?:formato )?(?=(?:(?:una?|unas?) )?(?:peliculas?|pelis?|series?|capitulos?|episodios?)\b)/g,uiText(' con '))
      .replace(/\b(?:no quiero (?:nada )?con|que no tenga(?: nada)? de|que no incluya|que no sea|nada de|cero|libre de|fuera de|a (?:excepcion|exclusion) de|en vez de|sin que (?:sea|tenga)|mejor no|no me (?:gustan?|interesa\w*)|no soporto|no quiero|no busco|prefiero evitar|evit(?:a|ar|ando|ame|emos)|no pongas|exclu(?:ye|ir)|descarta|quita|excepto|odio|detesto|menos(?! de )|ni|sin|no)\b/g,' sin ')
      .replace(/\b(?:que (?:sea|tenga|incluya)|prefiero|busco|quiero|pero|mejor|dame|muestrame|recomiendame|en cambio|con|incluye|anade|me gustan?|me encantan?|si quiero|si que tenga|si de)\b/g,uiText(' con '))
  }
  // An explicit constraint overrides context and carries over only to follow-up questions.
  function plan(message,previous=''){
    const input=text(globalThis.NekoLocale?.intent(message)??message).slice(0,420).normalize('NFC')
    if(identify(input))return {intent:'identify',query:'',genres:[],avoid:[],minutes:0,reply:'',format:identificationFormat(input)}
    const title=titleFrom(input)
    const sentence=fold(title?input.replace(title.query,' '):input)
    const q=plain(sentence)
    const follow=/^(?:y |pero |ahora )?(?:otr[ao]s?|mas|alguna otra|algo mas|dame (?:otra|otro|mas)|solo|unicamente|esta vez|mejor|sin|con|que (?:dure|sea|tenga)|de menos de|menos de|tambien|entre|de hasta|en cambio|ya no|nada de|ni|en vez de|de cualquier|aun mas|quita|por debajo de)\b/.test(q)||
      /^(?:y|ahora|pero) (?:si|no|de|que|una?|series?|peliculas?|pelis?|hasta|como maximo)\b/.test(q)
    const prior=follow&&previous?(typeof previous==='string'?plan(previous):previous):null
    const formats=new Map(),requested=new Map(),topicsAsked=new Map(),sportsAsked=new Map()
    const clearGenres=/\b(?:de cualquier genero|sin filtro de genero|no importa el genero)\b/.test(q)
    const clearTime=/\b(?:sin (?:limite|restriccion) de (?:tiempo|duracion)|no importa (?:la duracion|cuanto dure)|de cualquier duracion)\b/.test(q)
    const add=/\b(?:tambien|ademas|y con|que (?:incluya|tenga))\b/.test(q)
    const released=new Set()
    const criteria=criteriaText(sentence,released)
    let omit=false,eitherGenre=false,eitherTheme=false
    for(const part of criteria.split(/\b(sin|con)\b/)){
      if(part==='sin'){omit=true;continue}
      if(part==='con'){omit=false;continue}
      if(/\b(?:peliculas?|pelis?|largometrajes?|films?)\b/.test(part))formats.set('movie',!omit)
      if(/\b(?:series?|episodios?|capitulos?|temporadas?)\b/.test(part))formats.set('series',!omit)
      const tags=[...part.matchAll(findGenres)].filter(([word])=>!['magia','detectives'].includes(word))
      for(const [word] of tags)requested.set(genre(word),!omit)
      const foundSports=sportsIn(part)
      for(const sport of foundSports)sportsAsked.set(sport,!omit)
      const foundThemes=themes.filter(k=>topics[k].test(part))
      for(const topic of foundThemes){
        // “Sin fútbol” still allows volleyball and other sports.
        if(topic==='Deportes de equipo'&&foundSports.length&&!/\bdeportes? (?:de|en) equipo\b/.test(part))continue
        topicsAsked.set(topic,!omit)
      }
      if(!omit&&/\b(?:o|u)\b/.test(part)){
        if(tags.length>1&&/\b(?:o|u)\b/.test(part.slice(tags[0].index+tags[0][0].length,tags.at(-1).index)))eitherGenre=true
        if(foundThemes.length>1)eitherTheme=true
      }
    }
    const positive=map=>[...map].filter(([,on])=>on).map(([name])=>name)
    const inherit=(map,allow,block)=>{
      const wanted=positive(map)
      const exclude=unique([...list(block),...[...map].filter(([,on])=>!on).map(([name])=>name)]).filter(g=>!wanted.includes(g))
      const include=unique([...(wanted.length&&!add?[]:list(allow)),...wanted]).filter(g=>!exclude.includes(g))
      return [include,exclude]
    }
    const retained=values=>clearGenres?[]:canonical(values).filter(g=>!released.has(g))
    const [include,avoid]=inherit(requested,retained(prior?.genres),retained(prior?.avoid))
    const [tags,banned]=inherit(topicsAsked,prior?.themes,prior?.avoidThemes)
    const [sport,skip]=inherit(sportsAsked,prior?.sports,prior?.avoidSports)
    const choices=['series','movie'].filter(type=>formats.get(type)!==false)
    const format=choices.length===1?choices[0]:formats.size===1?[...formats.keys()][0]:'any'
    const bothFormats=formats.size?formats.get('series')&&formats.get('movie'):prior?.bothFormats
    const limit=bounds(sentence)
    const keep=!clearTime&&!limit.minutes&&!limit.minMinutes&&!limit.exclusive
    const minutes=limit.minutes||(keep&&prior?.minutes)||0
    const minimum=limit.minMinutes||(keep&&prior?.minMinutes)||0
    const result={intent:'recommend',query:'',genres:include,avoid,format:formats.size?format:prior?.format||'any',minutes,reply:''}
    if(minimum)result.minMinutes=minimum
    if(bothFormats)result.bothFormats=true
    if(limit.exclusive||keep&&prior?.exclusive)result.exclusive=true
    if(result.exclusive&&!minutes||minutes&&minimum>minutes||!choices.length)result.impossible=true
    if(include.length>1&&(eitherGenre||!positive(requested).length&&prior?.anyGenre))result.anyGenre=true
    if(tags.length)result.themes=tags
    if(tags.includes('Familia')&&/\bherman[ao]s\b/.test(criteria))result.siblings=true
    if(tags.length>1&&!eitherTheme&&(positive(topicsAsked).length||prior?.allThemes))result.allThemes=true
    if(banned.length)result.avoidThemes=banned
    if(sport.length)result.sports=sport
    if(skip.length)result.avoidSports=skip
    if(title)return {...result,...title}
    const personal=personalIntent(q)
    if(personal)result.intent=personal
    else if(prior?.query&&['search','similar'].includes(prior.intent)){
      result.intent='similar'
      result.query=prior.query
    }else if(prior?.intent==='saved'||prior?.intent==='continue')result.intent=prior.intent
    else if(!follow&&!include.length&&!avoid.length&&!minutes&&!minimum&&!formats.size&&!tags.length&&!banned.length&&!sport.length&&!skip.length&&!/\b(?:recom\w+|elige|sug\w+|algo|ver|veo|mirar|miro|sorprendeme|anime[s]?|descubrir|busca\w*|opciones|similar|para mi|como)\b/.test(q)&&
      !/\b(?:me (?:gustaria|apetece)|quisiera|quiero|necesito|tengo ganas de|busco)\s+(?:poder |volver a |un poco de )?(?:reir\w*|sonreir\w*|divertir\w*|alegrar\w*|animar\w*|llorar|emocionar\w*|desconectar|relajar\w*|sentir\w*|distraer\w*|reflexionar|asustar\w*|carcajadas)\b/.test(q)){
      result.intent='chat'
      result.reply=uiText('Puedo recomendarte una serie, buscar un título o analizar tus gustos. Prueba con «algo como Naruto» o «una película de misterio».')
    }
    return result
  }
  const runtime=item=>{
    for(const value of [item.runtime,item.runtimeMinutes]){
      const n=typeof value==='number'||/^\d{1,3}$/.test(text(value))?Number(value):0
      if(Number.isInteger(n)&&n>0&&n<=720)return n
      const parsed=globalThis.Catalog?.runtimeMinutes?.(value)||timeLimit(plain(value))
      if(parsed)return parsed
    }
    if(typeof item.duration==='number'){
      const minutes=item.seconds!=null?Math.ceil(item.duration/60):item.duration
      return Number.isInteger(minutes)&&minutes>0&&minutes<=720?minutes:0
    }
    return globalThis.Catalog?.runtimeMinutes?.(item.duration)||timeLimit(plain(item.duration))
  }

  // Apply the same check to the index, catalog, and comparisons.
  function constraints(request,state={}){
    const wanted=canonical(request.genres)
    const preferences=canonical(request.profileGenres)
    const personal=['recommend','similar','taste'].includes(request.intent||'recommend')
    const avoid=unique([...canonical(request.avoid),...(personal?canonical(state.avoidGenres).filter(g=>!wanted.includes(g)):[])])
    const valid=(rows,domain)=>list(rows).filter(t=>domain.includes(t))
    const desiredThemes=valid(request.themes,themes),banned=valid(request.avoidThemes,themes)
    const desiredSports=valid(request.sports,sports),skip=valid(request.avoidSports,sports)
    const kind=request.format||'any'
    const accepts=(item,tags,length,topic,type)=>{
      if(request.impossible||kind!=='any'&&type!==kind)return false
      if(request.minutes>0&&(!length||length>request.minutes)||request.minMinutes>0&&length<request.minMinutes)return false
      if(preferences.length&&!preferences.some(g=>tags.includes(g)))return false
      if(wanted.length&&!(request.anyGenre?wanted.some(g=>tags.includes(g)):wanted.every(g=>tags.includes(g))))return false
      if(avoid.length&&(!list(item.genres).length||avoid.some(g=>tags.includes(g))))return false
      if(desiredThemes.length&&!(request.allThemes?desiredThemes.every(t=>topic.includes(t)):desiredThemes.some(t=>topic.includes(t))))return false
      if(banned.length&&(banned.some(t=>topic.includes(t))||!topic.length&&!text(item.summary)&&!list(item.indexTerms).length))return false
      if(desiredSports.length||skip.length){
        const actual=sportsOf(item)
        if(desiredSports.length&&!desiredSports.some(s=>actual.includes(s))||skip.some(s=>actual.includes(s)))return false
        if(skip.length&&!actual.length&&tags.includes('Deportes')&&!text(item.summary))return false
      }
      return true
    }
    return {wanted,avoid,desiredThemes,desiredSports,accepts}
  }
  function matches(item,plan={},state={}){
    return !!item&&constraints(plan,state).accepts(item,canonical(item.genres),runtime(item),subjects(item),format(item))
  }
  // Tone signals only affect the order of options that already pass the filters.
  const moods=Object.freeze({
    calm:['Recuentos de la vida','Comedia','Música'],joy:['Comedia','Recuentos de la vida'],
    moving:['Drama','Romance'],tense:['Suspenso','Misterio','Terror'],
    curious:['Misterio','Ciencia ficción'],epic:['Aventura','Acción','Fantasía']
  })
  // Several seasons may list the franchise name as an alias.
  // Unless the user specifies a sequel, reserve the exact match
  // label for a match with the main edition.
  const searchKey=s=>key(text(s).replace(/×/g,'x').replace(/&amp;/gi,'&'))
  const baseKey=t=>searchKey(t.replace(/\s+\([^()\d]+\)$/u,''))
  const literalScore=20,aliasScore=16
  function titleRelevance(item,meta,query){
    const title=searchKey(item.title)
    if(title===query||meta.name===query)return literalScore
    if(meta.aliases.includes(query)){
      const extra=meta.season||meta.part||meta.family!==fullName(item.title)||title.startsWith(query)
      return extra?12:aliasScore
    }
    const names=[title,meta.name,...meta.aliases]
    if(names.some(n=>n.startsWith(query)))return 10
    if(!names.some(n=>n.includes(query)))return 0
    return plain(item.title).split(' ').includes(query)?5:1
  }
  function searchResults(pool,info){
    const kept=[]
    const sorted=pool.sort((a,b)=>b.score-a.score)
    // Deduplicate for display only. Library and player keys
    // retain the editions from each platform.
    const duplicate=(a,b)=>{
      if(a.year&&b.year&&Number(a.year)!==Number(b.year))return false
      if(a.idMal&&b.idMal&&Number(a.idMal)!==Number(b.idMal))return false
      const x=info(a),y=info(b)
      if(x.season!==y.season||x.part!==y.part)return false
      const sameName=searchKey(a.title)===searchKey(b.title)
      if(x.kind&&y.kind&&x.kind!==y.kind){
        // Some sources label every extra episode as TV.
        return sameName&&a.slug===b.slug&&!a.year&&!b.year&&
          (a.type==='TV'&&y.kind==='special'||b.type==='TV'&&x.kind==='special')
      }
      return source(a)!==source(b)&&(sameName||a.slug===b.slug&&baseKey(a.title)===baseKey(b.title))
    }
    for(const row of sorted){
      // A substring in the middle of a word cannot establish a connection
      // once the title or an exact translation has matched.
      if(row.score===1&&sorted[0].score>=aliasScore)break
      if(kept.some(old=>duplicate(row.item,old.item)))continue
      kept.push({item:row.item,score:row.score,reason:row.score>=aliasScore&&row.score===sorted[0].score?
        uiText('Coincide con tu búsqueda'):uiText('Título relacionado con la búsqueda')})
      if(kept.length===20)break
    }
    return kept
  }
  function discoveryFit({item,meta,tags,topic,watchedFamilies,wanted,desiredThemes,motifs,vibe}){
    let score=0
    // Favor an entry point into the story. Keep sequels visible
    // when the profile already knows the work or other matches are scarce.
    if((Number(meta.season)>1||Number(meta.part)>1)&&!watchedFamilies.has(meta.family))score-=13
    // One secondary tag among many genres should not outrank
    // a more specific match for the request.
    if(wanted.length)score-=Math.max(0,tags.length-wanted.length-2)*1.6
    if(desiredThemes.length){
      score-=Math.max(0,topic.length-desiredThemes.length-2)
      if(list(item.indexFocus).some(t=>!themes.includes(t)&&!genres.includes(t)&&!sports.includes(t)&&list(item.indexTerms).includes(t)))score+=10
    }
    if(motifs.length){
      const matched=plotSignals(item)?.cues||[]
      if(motifs.some(t=>matched.includes(t)||specific[t].test(plain(item.title+' '+text(item.summary)))))score+=12
    }
    if(vibe==='moving'&&(item.tragic||list(item.indexTerms).includes('drama triste y tragedia')))score+=12
    return score
  }
  // Home uses scores before Mika’s reply limit applies.
  // Only reuse public catalog metadata. Profile scores stay private.
  const homePool=(items,state,directory)=>scorePool(items,state,{profileOnly:true},null,0,directory)
  function rank(items,state={},request={},reference=null,limit=20){
    return scorePool(items,state,request,reference,limit)
  }
  function scorePool(items,state,request,reference,limit,directory){
    if(request.impossible)return []
    const {same,info,index}=matching(directory)
    const {saved,latest,likes,analysis}=profile(state,index)
    const {intent='recommend',format:kind='any',minutes=0}=request
    const personal=['recommend','similar','taste'].includes(intent)
    const {wanted,avoid,desiredThemes,desiredSports,accepts}=constraints(request,state)
    const soft=personal?canonical(request.prefer):[]
    const inferred=personal?canonical(request.inferredGenres).filter(g=>!avoid.includes(g)&&!wanted.includes(g)).slice(0,3):[]
    const vibe=personal&&Object.hasOwn(moods,request.vibe)?request.vibe:null
    const gentle=vibe==='calm'||vibe==='joy'||!vibe&&soft.includes('Comedia')
    const from=intent==='similar'&&allowed(reference)?reference:null
    const related=canonical(from?.genres),refStudio=key(from?.studio)
    const relThemes=from?subjects(from):[]
    const fromSports=from?sportsOf(from):[]
    const sportsReference=related.includes('Deportes')&&(fromSports.length||relThemes.includes('Deportes de equipo'))
    const avoidTragedy=gentle&&soft.length&&!from&&!wanted.some(g=>['Drama','Terror','Suspenso'].includes(g))
    const markedTragic=avoidTragedy?new Set(list(items).filter(item=>allowed(item)&&(item.tragic||list(item.indexTerms).includes('drama triste y tragedia'))).map(family)):null
    const weights=new Map(analysis.genres.map(g=>[g.name,g.weight]))
    const query=searchKey(request.query)
    if(intent==='search'&&!query||intent==='continue'&&state.remember===false)return []
    const fresh=personal&&!request.trending
    const watchedFamilies=fresh?new Set([...likes,...(state.learning!==false?latest:[])].map(family)):null
    const explicit=wanted.length||desiredThemes.length||desiredSports.length
    const motifs=[...wanted,...desiredThemes].filter(t=>Object.hasOwn(specific,t))
    if(request.siblings)motifs.push('Hermanos')
    const selected=new Set(canonical(state.genres).filter(g=>!avoid.includes(g)))
    const byProfile=personal&&request.profileOnly===true
    const focused=byProfile&&selected.size>0
    const priorFamilies=personal?new Set([...(byProfile?list(request.exclude):[]),...list(state.dislikes)].filter(allowed)
      .map(row=>family(row).replace(/ [2-9]$/,'')).filter(Boolean)):null
    const cover=personal&&!from&&!wanted.length&&!desiredThemes.length&&!soft.length&&!request.trending&&selected.size>1
    const favoriteByGenre=new Map()
    if(personal)for(const seed of likes){
      if(seed.hidden||privateMessage(seed.title)||seed.title.length>56)continue
      for(const g of canonical(seed.genres))if(!favoriteByGenre.has(g))favoriteByGenre.set(g,seed.title)
    }
    const skipped=[...(personal?list(state.dislikes):[]),...list(request.exclude)].filter(allowed)
    if(personal)skipped.push(...likes,...(state.learning!==false?latest:[]))
    const pool=[],omitted=index(skipped),inPool=index(),inList=intent==='saved'||personal&&state.learning!==false?index(saved):null
    for(const item of list(items)){
      const known=directory?.get(item)
      if(!known&&(!allowed(item)||item.hidden||personal&&upcoming(item))||omitted.has(item))continue
      const meta=info(item)
      if(priorFamilies?.size&&priorFamilies.has(meta.family.replace(/ [2-9]$/,'')))continue
      if(markedTragic?.has(meta.family))continue
      if(kind!=='any'&&meta.kind!==kind)continue
      if(intent==='saved'&&!inList.has(item))continue
      const tags=known?.tags||canonical(item.genres)
      if(focused&&!directory&&!tags.some(g=>selected.has(g)))continue
      const length=directory?0:runtime(item),topic=known?.topics||subjects(item)
      if(!accepts(item,tags,length,topic,meta.kind))continue
      const studio=text(item.studio)
      const matching=tags.filter(g=>weights.has(g)).sort((a,b)=>
        (focused&&Number(selected.has(b))-Number(selected.has(a)))||weights.get(b)-weights.get(a))
      const overlap=tags.filter(g=>related.includes(g))
      let score=0,reason=''
      if(intent==='search'){
        score=titleRelevance(item,meta,query)
        if(!score)continue
      }else if(intent==='saved')reason=uiText('En tu lista')
      else if(intent==='continue')reason=item.advance?uiText('Siguiente episodio'):uiText('Para seguir viendo')
      else{
        if(from){
          if(same(from,item)||meta.family&&meta.family.replace(/ [2-9]$/,'')===info(from).family.replace(/ [2-9]$/,''))continue
          const sameStudio=refStudio&&refStudio===key(studio)
          const linked=list(from.related).some(other=>same(item,other))
          const shared=topic.find(t=>relThemes.includes(t))
          if(!overlap.length&&!sameStudio&&!linked&&!shared)continue
          if(shared)score+=8
          score+=overlap.length*10+(sameStudio?7:0)+(linked?4:0)
          if(sportsReference){
            if(overlap.includes('Deportes')){
              score+=22
              const sport=fromSports.find(s=>sportsOf(item).includes(s))
              if(sport)score+=12
              reason=sport?uiText('También trata de ')+uiText(sport)+uiText(', como ')+from.title:uiText('Comparte deportes con ')+from.title
            }else if(!wanted.length&&!linked)continue
          }
          if(!reason){
            if(shared)reason=uiText('Comparte el tema «')+uiText(shared)+uiText('» con ')+from.title
            else if(overlap.length)reason=uiText('Comparte ')+both(overlap.slice(0,2).map(uiText)).toLowerCase()+uiText(' con ')+from.title
            else if(sameStudio)reason=uiText('Del mismo estudio que ')+from.title
            else reason=uiText('Relacionado en la ficha de ')+from.title
          }
        }
        const interest=topic.find(t=>analysis.topics.includes(t))
        const preferred=kind==='any'&&['series','movie'].includes(state.preferredFormat)&&meta.kind===state.preferredFormat
        const studioMatch=studio&&analysis.studios.includes(studio)
        // Affinity is independent of repetition penalties.
        // Trending alone cannot qualify a title for “For You”.
        if(byProfile&&!preferred&&!matching.length&&!interest&&!studioMatch)continue
        if(focused)reason=uiText('Por tu interés en ')+both(matching.filter(g=>selected.has(g)).slice(0,2).map(uiText)).toLowerCase()
        if(interest){
          score+=byProfile?(commonThemes.has(interest)?0.5:1.5):3
          if(!reason&&!matching.length)reason=uiText('Por tu interés en el tema «')+uiText(interest)+'»'
        }
        if(desiredSports.length&&!reason)reason=uiText('Deporte · ')+uiText(desiredSports.find(s=>sportsOf(item).includes(s)))
        if(desiredThemes.length&&!reason)reason=uiText('Tema · ')+uiText(topic.find(t=>desiredThemes.includes(t)))
        if(preferred){
          score+=byProfile?10:2
          if(!reason&&!matching.length)reason=meta.kind==='movie'?uiText('Elegiste películas como formato favorito'):uiText('Elegiste series como formato favorito')
        }
        if(!wanted.length&&tags.some(t=>analysis.cooled.includes(t)))score-=1.75
        // Reception and public activity only break ties between relevant matches.
        if(state.ratingsOnline!==false&&(matching.length||interest||wanted.length||from||preferred||studioMatch||request.trending)){
          const quality=item.reception
          if(quality?.score>=0&&quality.score<=10){
            const confidence=Math.min(1,Math.log10(1+Math.max(0,Number(quality.votes)||0))/4)
            score+=(quality.score-7)*.35*confidence*(quality.spread>=3 ? .5 : 1)
          }
          if(Number.isInteger(item.trendRank)&&item.trendRank>0&&item.trendRank<=24)score+=(25-item.trendRank)/40
        }
        if(wanted.length&&!reason){
          const extra=matching.filter(g=>!wanted.includes(g))
          reason=both([...wanted.filter(g=>tags.includes(g)),...extra].slice(0,3).map(uiText))
        }
        if(matching.length){
          // A secondary tag shared by many favorites should not displace
          // the genres the user chose during setup.
          const affinity=matching.slice(0,3).reduce((acc,g,i)=>acc+Math.min(weights.get(g),focused&&!selected.has(g)?3:14)/(1+i),0)
          score+=affinity*(explicit ? .45 : 1)
          if(!reason){
            const g=matching[0],sample=favoriteByGenre.get(g)
            reason=sample&&!selected.has(g)?uiText('Comparte ')+uiText(g).toLowerCase()+uiText(' con «')+sample+'»':
              uiText('Por tu interés en ')+both(matching.slice(0,2).map(uiText)).toLowerCase()
          }
        }
        if(studioMatch){
          score+=3
          if(!reason)reason=uiText('De ')+studio+uiText(', un estudio presente en tu perfil')
        }
        if(inList?.has(item)){
          score-=3
          if(!reason)reason=uiText('Para empezar algo de tu lista')
        }
        if(!reason&&tags.length)reason=both(tags.slice(0,2).map(uiText))
        if(!reason)reason=meta.kind==='movie'?uiText('Una película para descubrir'):meta.kind==='series'?uiText('Una serie para descubrir'):uiText('Para explorar el catálogo')
      }
      if(fresh)score+=discoveryFit({item,meta,tags,topic,watchedFamilies,wanted,desiredThemes,motifs,vibe})
      // Index position only breaks ties and sorts eligible candidates.
      if(personal&&Number.isInteger(item.indexRank)&&item.indexRank>0&&item.indexRank<=32){
        score+=8*12/(11+item.indexRank)
      }
      if(soft.length){
        const fit=soft.find(g=>tags.includes(g))
        if(fit){
          score+=30-soft.indexOf(fit)*2
          if(!wanted.length)reason=both([fit,...tags.filter(g=>g!==fit)].slice(0,2).map(uiText))
        }else if(tags.some(g=>['Terror','Suspenso'].includes(g)))score-=8
      }
      if(inferred.length&&inferred.some(g=>tags.includes(g)))score+=.75
      if(vibe){
        const affinity=moods[vibe].findIndex(g=>tags.includes(g))
        if(affinity>=0)score+=Math.max(1,7-affinity*2)
      }
      if(gentle){
        if(['Terror','Suspenso'].some(g=>tags.includes(g)&&!wanted.includes(g)))score-=24
        if(tags.includes('Drama')&&!wanted.includes('Drama'))score-=5
        if((item.tragic||list(item.indexTerms).includes('drama triste y tragedia'))&&!wanted.includes('Drama'))score-=32
        if(tags.includes('Recuentos de la vida'))score+=3
      }
      if(personal&&!request.trending&&state.ratingsOnline!==false&&Number.isInteger(item.trendRank)&&item.trendRank>0&&item.trendRank<=24)reason+=uiText(' · En tendencia en AniList')
      if(length&&(minutes>0||request.minMinutes>0))reason+=' · '+length+' min'+(meta.kind==='series'?uiText(' por episodio'):'')
      const group=cover?tags.filter(g=>selected.has(g)).sort().join(','):''
      const candidate={item,reason,score,tags,family:meta.family,studio,group}
      const duplicate=inPool.first(item,(old,i)=>pool[i].item===old)
      if(duplicate<0){
        inPool.put(item,pool.length)
        pool.push(candidate)
      }else if(item.source!=='official'&&(pool[duplicate].item.source==='official'||pool[duplicate].score<score)){
        pool[duplicate]=candidate
        inPool.put(item,duplicate)
      }
    }
    if(intent==='search')return searchResults(pool,info)
    if(!personal)return pool.sort((a,b)=>b.score-a.score).slice(0,20).map(({item,reason,score})=>({item,reason,score}))
    // Treat a trailing number as a possible sequel only when the original
    // title is also available. This has no effect on specific title searches.
    const bases=new Set(pool.filter(row=>info(row.item).name===key(row.family)).map(row=>row.family))
    for(const row of pool){
      const root=row.family.replace(/ [2-9]$/,'')
      if(!bases.has(root))continue
      row.family=root
      if(!request.trending&&info(row.item).name!==key(root))row.score-=2
    }
    if(directory)return pool
    const selection=[],families=new Set(),seenTags=new Map(),seenStudios=new Set(),seenGroups=new Map()
    const bump=(map,k)=>map.set(k,(map.get(k)||0)+1)
    const cap=Number.isInteger(limit)?Math.max(1,Math.min(56,limit)):20
    while(pool.length&&selection.length<cap){
      let top=-Infinity,index=-1
      for(const [i,row] of pool.entries()){
        if(families.has(row.family))continue
        const repeated=row.tags.reduce((n,g)=>n+(wanted.includes(g)?0:seenTags.get(g)||0),0)
        const newInterest=cover&&selection.length&&row.tags.some(g=>selected.has(g)&&!seenTags.has(g))
        const sameMix=Math.min(6,(seenGroups.get(row.group)||0)*3)
        const value=row.score+(newInterest?6:0)-sameMix-(seenStudios.has(row.studio)?2:0)-Math.min(7,repeated*1.8)
        if(value>top){top=value;index=i}
      }
      if(index<0)break
      const [next]=pool.splice(index,1)
      selection.push({item:next.item,reason:next.reason,score:top})
      if(next.family)families.add(next.family)
      if(next.group)bump(seenGroups,next.group)
      if(next.studio)seenStudios.add(next.studio)
      for(const g of next.tags)bump(seenTags,g)
    }
    return selection
  }
  globalThis.NekoTaste=Object.freeze({genres,genre,themes,subjects,sports,sportsOf,matches,registerExit,allowed,watched,upcoming,privateMessage,modelProse,identify,identificationFormat,analyze,plan,rank,homePool,runtime,format,family,createMatcher:matching,same:(a,b)=>matching().same(a,b)})
})()
