;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const list=value=>Array.isArray(value)?value:[]
  const text=value=>typeof value==='string'?value.trim():''
  const unique=values=>[...new Set(values)]
  const minutes=n=>Number.isInteger(n)&&n>0&&n<=720?n:0
  const label=n=>globalThis.Catalog?.runtimeLabel?.(n)||n+' min'
  const duration=item=>minutes(NekoTaste.runtime(item))
  const year=item=>/^(19|20)\d\d$/.test(String(item.year))?String(item.year):''
  const studio=item=>text(item.studio).slice(0,90)
  function format(item){
    const type=text(item.type||item.format)
    const kind=NekoTaste.format(item)
    if(kind==='movie')return uiText('Película')
    if(/^(ova|ona)$/i.test(type))return type.toUpperCase()
    if(kind==='series')return uiText('Serie')
    if(kind==='special')return /^(corto|short)$/i.test(type)?uiText('Corto'):uiText('Especial')
    return ''
  }
  const episode=item=>NekoTaste.format(item)==='series'
  const runtime=item=>{
    const n=duration(item)
    return n?label(n)+(episode(item)?uiText(' por episodio'):''):''
  }
  const clean=values=>unique(list(values).map(NekoTaste.genre).filter(Boolean))
  const genres=values=>unique(list(values).map(text).filter(Boolean).map(s=>NekoTaste.genre(s)||s.slice(0,40)))
  function criteria(turn){
    const plan=turn.plan||{}
    const from=turn.criteria||plan
    const chosen=clean(from.genres).slice(0,3)
    const omitted=clean(from.avoid).filter(g=>!chosen.includes(g)).slice(0,2)
    const themes=unique(list(from.themes).filter(t=>NekoTaste.themes.includes(t)))
    const excluded=unique(list(plan.avoidThemes).filter(t=>NekoTaste.themes.includes(t)))
    const sports=key=>unique(list(plan[key]).filter(g=>NekoTaste.sports?.includes(g)))
    const chips=chosen.length>1&&plan.anyGenre===true?[['genre',chosen.map(uiText).join(uiText(' o '))]]:chosen.map(title=>['heart',uiText(title)])
    if(from.format==='movie'||from.format==='series')chips.push(from.format==='movie'?['cinema',uiText('Películas')]:['episodes','Series'])
    for(const g of unique([...omitted,...excluded,...sports('avoidSports')]))chips.push(['eyeOff',uiText('Sin ')+uiText(g).toLowerCase()])
    for(const name of sports('sports'))chips.push(['bolt',uiText(name)[0].toUpperCase()+uiText(name).slice(1)])
    for(const topic of themes)if(!excluded.includes(topic))chips.push(['genre',uiText(topic)])
    if(!chips.length&&(plan.intent==='taste'||turn.layout==='taste')){
      const shared=new Map()
      for(const row of list(turn.items)){
        for(const g of clean(row?.item?.genres))shared.set(g,(shared.get(g)||0)+1)
      }
      for(const [g,count] of [...shared].sort((a,b)=>b[1]-a[1])){
        if(count>=2&&chips.length<3)chips.push(['genre',uiText(g)+' · '+count+uiText(' de ')+turn.items.length])
      }
    }
    return chips.slice(0,6)
  }
  const names=Object.freeze({
    compare:uiText('Comparación'),focus:uiText('Detalle de la elección'),time:uiText('Tiempo disponible'),trending:uiText('Tendencias'),
    taste:uiText('Tus preferencias'),continue:uiText('Continuar viendo'),saved:uiText('Tu lista'),search:uiText('Resultados de búsqueda'),
    similar:uiText('Títulos similares'),recommend:uiText('Recomendaciones'),ratings:uiText('Calificaciones'),facts:uiText('Datos de catálogo')
  })
  const points=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{minimumFractionDigits:1,maximumFractionDigits:2})
  const votes=new Intl.NumberFormat(globalThis.NekoLocale?.english?'en-US':'es-CO')
  const day=new Intl.DateTimeFormat(globalThis.NekoLocale?.english?'en-US':'es-CO',{day:'numeric',month:'short',year:'numeric'})
  const ballots=n=>Number.isSafeInteger(n)&&n>0?votes.format(n)+(n===1?uiText(' voto'):uiText(' votos')):''
  const hundredths=n=>Math.round(n*100)
  const validScore=n=>Number.isFinite(n)&&n>0&&n<=10&&Math.abs(hundredths(n)-n*100)<1e-7
  function channels(row){
    const known=new Set()
    return list(row.sources).filter(r=>{
      if(!/^[a-z][a-z0-9_-]{0,19}$/.test(text(r?.key))||!text(r.label)||r.label.length>45||
        typeof r.used!=='boolean'||!validScore(r.value)||known.has(r.key))return false
      known.add(r.key)
      return true
    }).slice(0,8).sort((a,b)=>Number(b.used)-Number(a.used))
  }
  function showRatings({el,icon,shell,grid,items,ratings,make,badge,meter,relevant}){
    const {mode,source,reference:ref,fetchedAt,stale}=ratings
    const individual=mode==='score'||mode==='reviews'
    const single=individual&&ref&&items.length===1&&items[0].score===ref.score&&items[0].item.title===ref.title
    const higher=mode==='higher'
    const view=({score:'score',reviews:'reviews',compare:'scores',top:'leaderboard',tied:'ties',higher:'benchmark',affinity:'affinity'})[mode]
    Object.assign(shell.dataset,{mode,source,view})
    shell.setAttribute('aria-label',uiText('Calificaciones de ')+source+uiText(' sobre diez'))
    const stamp=Number.isSafeInteger(fetchedAt)&&fetchedAt>=946684800&&fetchedAt<4102444800?day.format(fetchedAt*1000):''
    const label=el('div','mk-rating-source')
    label.append(badge('fullStar',source,'mk-label'))
    const details=[stale?uiText('Datos guardados'):'',stamp].filter(Boolean).join(' · ')
    if(details)label.append(el('span','mk-rating-date',details))
    shell.append(label)
    const genres=mode==='top'&&ratings.byGenre?unique(list(ratings.profileGenres).map(NekoTaste.genre).filter(Boolean)):[]
    if(genres.length){
      shell.dataset.scope='profile'
      const group=el('div','mk-preferences')
      const caption=ratings.learned?uiText('Según tu actividad'):uiText('Tus géneros')
      group.setAttribute('role','group')
      group.setAttribute('aria-label',caption+uiText(' · Basta con que coincida uno'))
      group.append(el('span','mk-preference-title',caption))
      for(const genre of genres){
        const tag=el('span','mk-preference',uiText(genre))
        tag.dataset.genre=genre
        tag.prepend(icon(globalThis.nekoGenreIcon(genre),15))
        group.append(tag)
      }
      shell.append(group)
    }
    function score(n,delta){
      const stat=el('div','mk-score')
      const line=el('div','mk-score-line')
      line.append(el('strong','mk-rating-value',points.format(n)),el('span','','/10'))
      stat.dataset.score=String(n)
      if(individual)stat.style.backgroundImage='conic-gradient(var(--accent) '+(10*n)+'%, var(--line) 0)'
      stat.append(line)
      if(delta>0)stat.append(el('span','mk-delta','+'+points.format(delta/100)))
      else if(delta===0)stat.append(el('span','mk-tie',uiText('Empate')))
      return stat
    }
    function sourceList(rows,name){
      const disclosure=el('details','mk-sources')
      disclosure.open=individual
      const used=rows.filter(r=>r.used)
      const toggle=el('summary','mk-sources-toggle')
      const amount=(used.length<rows.length?used.length+uiText(' de '):'')+(rows.length===1?uiText('1 fuente'):rows.length+uiText(' fuentes'))
      toggle.setAttribute('aria-label',uiText('Desglose de ')+name+' · '+amount)
      toggle.append(badge('signal',amount,'mk-sources-count'))
      const preview=el('span','mk-sources-mini')
      for(const r of used.slice(0,3)){
        const tag=el('span','mk-source-preview',r.label)
        tag.append(el('b','',points.format(r.value)))
        preview.append(tag)
      }
      toggle.append(preview,icon('down',15))
      const body=el('div','mk-sources-body')
      for(const r of rows){
        const line=el('div','mk-source-row')
        Object.assign(line.dataset,{key:r.key,used:String(r.used)})
        const title=el('div','mk-source-title')
        title.append(el('span','',r.label))
        const detail=text(r.detail).slice(0,110)
        const scope=r.used?'':r.reference?uiText('Solo referencia'):uiText('Fuera del cálculo')
        const note=[detail,scope].filter(Boolean).join(' · ')
        if(note)title.append(el('small','mk-source-note',note))
        const figure=el('span','mk-source-value',points.format(r.value))
        line.append(title,meter(r.value*10),figure,el('span','mk-source-votes',ballots(r.votes)))
        body.append(line)
      }
      if(rows.some(r=>r.key==='imdb'))body.append(el('small','mk-credit','Information courtesy of IMDb (https://www.imdb.com).'))
      disclosure.append(toggle,body)
      return disclosure
    }
    function reviewSample(sample){
      if(sample?.source!=='MyAnimeList'||!Number.isSafeInteger(sample.count)||sample.count<1||
        !Number.isFinite(sample.median)||sample.median<0||sample.median>10)return
      const group=el('div','mk-review-sample')
      group.setAttribute('role','group')
      group.setAttribute('aria-label',uiText('Muestra de reseñas de MyAnimeList, fuera del cálculo de la nota'))
      const count=sample.count+(sample.count===1?uiText(' reseña'):uiText(' reseñas'))+uiText(' de MyAnimeList')
      group.append(badge('deck',count,'mk-sample-caption'),
        el('span','mk-sample-median',uiText('Mediana ')+points.format(sample.median)+'/10'))
      if(sample.count>1&&Number.isFinite(sample.spread)&&sample.spread>=0&&sample.spread<=10){
        group.append(el('span','mk-sample-spread',uiText('Diferencia máxima ')+points.format(sample.spread)))
      }
      const seen=new Set()
      const topics=el('div','mk-sample-topics')
      const candidates=list(sample.topics).filter(t=>text(t?.name)&&t.name.length<=45&&
        Number.isSafeInteger(t.count)&&t.count>0&&t.count<=sample.count)
      for(const t of candidates.sort((a,b)=>b.count-a.count)){
        const name=text(t.name),key=name.toLowerCase()
        if(seen.has(key))continue
        seen.add(key)
        const tag=el('span','mk-sample-topic',name)
        Object.assign(tag.dataset,{name,count:String(t.count)})
        tag.append(el('b','',String(t.count)))
        topics.append(tag)
        if(seen.size===3)break
      }
      if(seen.size){
        topics.prepend(el('span','mk-sample-heading',uiText('Menciones en la muestra')))
        group.append(topics)
      }
      return group
    }
    function evidence(card,row,rows){
      const affinity=text(row.affinity).slice(0,160)
      const meta=genres.length&&card.querySelector('.ns-open small')
      if(affinity&&meta&&meta.textContent.endsWith(affinity))meta.classList.add('mk-affinity')
      else if(affinity)card.append(badge('glint',affinity,'mk-affinity'))
      const p=row.panel
      let review
      if(p&&Number.isSafeInteger(p.count)&&p.count>=3&&Number.isFinite(p.median)&&p.median>=0&&p.median<=10){
        review=el('div','mk-review-panel')
        const range=Number.isFinite(p.spread)&&p.spread>=0&&p.spread<=10
        review.append(badge('deck',p.count+uiText(' reseñas de AniList'),'mk-review-caption'),
          el('span','',uiText('Mediana ')+points.format(p.median)+'/10'))
        if(range)review.append(el('span','',uiText('Diferencia máxima ')+points.format(p.spread)))
      }
      const sample=mode==='reviews'?reviewSample(row.reviewSample):null
      if(review&&sample){
        const group=el('div','mk-review-pair')
        group.append(review,sample)
        card.append(group)
      }else if(review||sample)card.append(review||sample)
      if(rows.length)card.append(sourceList(rows,row.item?.title||row.title))
    }
    function cardFor(row,anchor=false){
      const rows=channels(row)
      const feature=anchor||individual||genres.length&&!ratings.missingLeader&&row.score===items[0]?.score
      const item=row.item
      const metadata=[format(item),year(item)||year(row)]
      if(genres.length)metadata.push(genres.filter(g=>list(item.genres).map(NekoTaste.genre).includes(g)).map(uiText).join(' · '))
      else if(!rows.length)metadata.push(ballots(row.votes))
      else if(feature)metadata.push(runtime(item)||relevant(item).slice(0,2).join(' · '))
      else metadata.push(relevant(item).slice(0,2).join(' · '))
      const info=metadata.filter(Boolean).join(' · ')
      const card=make(row,'',info)
      const delta=!anchor&&(higher||mode==='tied')?hundredths(row.score)-hundredths(ref.score):undefined
      const open=card.querySelector('.ns-open')
      if(anchor){
        card.className='mk-reference mk-feature'
        open.querySelector('strong')?.classList.add('mk-reference-title')
      }else{
        if(feature)card.classList.add('mk-feature')
        card.dataset.score=String(row.score)
      }
      open.after(score(row.score,delta))
      const comparison=anchor?uiText('Referencia'):higher?points.format(delta/100)+uiText(' por encima de ')+ref.title:mode==='tied'?uiText('Empate con ')+ref.title:''
      open.setAttribute('aria-description',[info,points.format(row.score)+uiText(' sobre diez en ')+source,comparison].filter(Boolean).join('. '))
      evidence(card,row,rows)
      return card
    }
    if(ref&&!single){
      if(NekoTaste.allowed(ref.item)&&ref.item.title===ref.title)shell.append(cardFor(ref,true))
      else {
        const reference=el('div','mk-reference')
        const info=el('div','mk-reference-info')
        const rows=channels(ref)
        info.append(el('strong','mk-reference-title',ref.title))
        const summary=[year(ref),!rows.length&&ballots(ref.votes)].filter(Boolean).join(' · ')
        if(summary)info.append(el('small','',summary))
        reference.append(info,score(ref.score))
        evidence(reference,ref,rows)
        shell.append(reference)
      }
    }
    for(const row of items)grid.append(cardFor(single?{...ref,...row,votes:row.votes||ref.votes}:row))
  }

  function ratingRows(turn){
    const data=turn?.ratings
    if(!data||!['higher','tied','score','top','compare','affinity','reviews'].includes(data.mode)||data.scale!==10||
        !text(data.source)||data.source.length>60||/[<>\p{Cc}]/u.test(data.source))return null
    const ref=data.reference
    if(ref&&(!text(ref.title)||!validScore(ref.score))||!ref&&['higher','tied'].includes(data.mode))return null
    const items=list(turn.items)
    if(items.length>4)return null
    const rows=items.filter(r=>{
      if(!text(r?.item?.title)||!validScore(r.score))return false
      if(data.mode==='higher')return hundredths(r.score)>hundredths(ref.score)
      if(data.mode==='tied')return hundredths(r.score)===hundredths(ref.score)
      return true
    })
    return ref||rows.length?rows:null
  }
  const factKinds=Object.freeze({
    episodes:['episodes',uiText('Más episodios'),uiText('Menos episodios'),uiText('Episodios')],
    year:['year',uiText('Más reciente'),uiText('Más antigua'),uiText('Año de estreno')],
    minutes:['clock',uiText('Mayor duración'),uiText('Menor duración'),uiText('Duración')],
    totalMinutes:['clock',uiText('Mayor duración total'),uiText('Menor duración total'),uiText('Duración total')]
  })
  const validFact=n=>Number.isSafeInteger(n)&&n>0&&n<100000000
  function factsAvailable(data,items){
    if(!data||!Object.hasOwn(factKinds,data.metric)||!['rank','lookup','compare'].includes(data.mode)||
       !['asc','desc'].includes(data.direction)||!text(data.source)||data.source.length>70)return false
    return items.every(r=>validFact(r.value)&&NekoTaste.allowed(r.item)&&
      (data.metric!=='year'||year({year:r.value})))
  }
  function episodeUnit(row,n){
    if(row.multiSegment)return n===1?uiText('emisión'):uiText('emisiones')
    return n===1?uiText('episodio'):uiText('episodios')
  }
  function factMeasure(row,metric){
    const n=row.value
    if(metric==='year')return [String(n),uiText('estreno')]
    if(metric==='episodes')return [votes.format(n),episodeUnit(row,n)]
    if(metric==='totalMinutes')return [label(n),uiText('en total')]
    return [votes.format(n),episode(row.item)?uiText('min por ')+episodeUnit(row,1):'min']
  }
  function factView(data,rows){
    if(data.mode==='rank')return 'ranking'
    if(rows.length===2)return 'duel'
    if(rows.length>2)return 'comparison'
    if(data.metric==='episodes'&&validFact(data.byDay)&&data.byDay<=999&&rows[0]?.episodes===rows[0]?.value)return 'pace'
    if(data.metric==='totalMinutes')return 'runtime'
    if(data.metric==='year'&&!data.attribute)return 'calendar'
    return 'profile'
  }
  function schedule({el,icon,badge,row,initial,onPace}){
    const count=row.episodes
    const card=el('div','mk-pace')
    const controls=el('div','mk-pace-controls')
    const days=el('output','mk-pace-days'),speed=el('span','mk-pace-rate')
    const caption=el('span','mk-pace-length'),stepper=el('div','mk-stepper')
    const total=el('div','mk-pace-total')
    const unit=episodeUnit(row,2)
    controls.append(el('span','mk-pace-name',unit[0].toUpperCase()+unit.slice(1)+uiText(' al día')),stepper)
    const limit=Math.min(999,Math.max(initial,count))
    let speedNow=initial
    const button=(direction,action,glyph,hint)=>{
      const b=el('button','mk-pace-'+action)
      b.type='button'
      b.setAttribute('aria-label',hint)
      b.append(icon(glyph,17))
      b.onclick=()=>update(speedNow+direction)
      return b
    }
    const down=button(-1,'down','remove',uiText('Reducir el ritmo diario'))
    const up=button(1,'up','plus',uiText('Aumentar el ritmo diario'))
    stepper.append(down,speed,up)
    total.append(days,caption)
    total.setAttribute('aria-live','polite')
    total.setAttribute('aria-atomic','true')
    const week=el('div','mk-pace-week')
    week.setAttribute('aria-label',uiText('Primeros días de visionado'))
    week.setAttribute('role','list')
    function update(n){
      if(n<1||n>limit)return
      const d=Math.ceil(count/n)
      const time=minutes(row.minutes)
      down.disabled=n===1
      up.disabled=n===limit
      speed.textContent=String(n)
      days.dataset.days=String(d)
      days.replaceChildren(el('b','',votes.format(d)),el('span','',d===1?uiText('día'):uiText('días')))
      const last=count-(d-1)*n
      const daily=time?label(time*Math.min(n,count))+(d===1?uiText(' en total'):uiText(' al día')):''
      caption.textContent=[daily,last!==n&&d>1?uiText('Último día · ')+last+' '+episodeUnit(row,last):''].filter(Boolean).join(' · ')
      const windows=[]
      for(let i=0;i<Math.min(7,d);i++){
        const first=i*n+1,end=Math.min(first+n-1,count)
        const range=first===end?String(first):first+'–'+end
        const cell=el('div','mk-day')
        cell.setAttribute('role','listitem')
        cell.setAttribute('aria-label',uiText('Día ')+(i+1)+', '+episodeUnit(row,end-first+1)+' '+range)
        cell.append(el('small','',uiText('Día ')+(i+1)),el('b','',range))
        windows.push(cell)
      }
      week.replaceChildren(...windows)
      if(onPace&&speedNow!==n)onPace(n===initial?'':uiText('Con ')+n+' '+episodeUnit(row,n)+uiText(' al día, ver ')+votes.format(count)+' '+episodeUnit(row,count)+uiText(' de «')+row.item.title+uiText('» te tomaría ')+votes.format(d)+(d===1?uiText(' día.'):uiText(' días.')))
      speedNow=n
    }
    card.append(controls,total,week)
    update(initial)
    return card
  }
  function pairSummary(metric,items,el,badge){
    const [left,right]=items
    const bar=el('div','mk-versus')
    bar.append(badge('deck',uiText('Comparación'),'mk-label'))
    const comparable=metric!=='episodes'||!!left.multiSegment===!!right.multiSegment
    if(comparable){
      const diff=Math.abs(left.value-right.value)
      const unit=metric==='episodes'?episodeUnit(left,diff):metric==='year'?(diff===1?uiText('año'):uiText('años')):''
      const amount=unit?votes.format(diff)+' '+unit:label(diff)
      bar.append(el('span','mk-gap',diff?amount+uiText(' de diferencia'):uiText('Empate')))
    }
    return bar
  }
  function indexCard({el,icon,pic,searchTitle},item,info,reason){
    const card=el('article','ns-pick')
    const face=el('div','ns-open'),title=el('span')
    title.append(el('strong','',item.title),el('small','',info))
    if(reason)title.append(el('span','ns-reason',reason))
    if(pic&&item.image)face.append(pic(item.image,'',true))
    const initial=item.title.match(/[\p{L}\p{N}]/u)?.[0]
    const fallback=el('div','mk-fact-art',initial?.toLocaleUpperCase(globalThis.NekoLocale?.english?'en-US':'es')||'')
    fallback.setAttribute('aria-hidden','true')
    face.append(fallback)
    face.append(title)
    card.append(face)
    if(typeof searchTitle==='function'){
      const action=el('button','mk-fact-search')
      action.type='button'
      action.append(icon('search',15),el('span','',uiText('Buscar en Neko')))
      action.setAttribute('aria-label',uiText('Buscar en Neko · ')+item.title)
      action.onclick=()=>searchTitle(item)
      card.append(action)
    }
    return card
  }
  function showFacts({facts,items,el,icon,shell,grid,badge,make,spotlight,pic,searchTitle,meter,onPace}){
    const {mode,metric,direction,checked,source,date}=facts
    const view=factView(facts,items)
    const [glyph,desc,asc,caption]=factKinds[metric]
    const header=el('div','mk-fact-source')
    const scope=validFact(checked)&&mode==='rank'?' · '+votes.format(checked)+(checked===1?uiText(' título'):uiText(' títulos')):''
    header.append(badge(glyph,source+scope,'mk-label'))
    Object.assign(shell.dataset,{view,mode,metric,direction,source,checked:String(validFact(checked)?checked:0)})
    if(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))){
      shell.dataset.date=date
      const stamp=el('time','mk-fact-date',day.format(new Date(date+'T12:00:00')))
      stamp.dateTime=date
      header.append(stamp)
    }
    shell.append(header)
    const pair=view==='duel'
    if(pair)shell.append(pairSummary(metric,items,el,badge))
    if(view==='comparison')shell.append(badge(glyph,uiText('Comparación · ')+caption,'mk-label mk-chart-heading'))
    const measure=items.length>1&&view!=='ranking'&&metric!=='year'&&
      (metric!=='episodes'||items.every(r=>!!r.multiSegment===!!items[0].multiSegment))
    const max=Math.max(...items.map(r=>r.value))
    items.forEach((row,i)=>{
      const {item}=row
      const [amount,unit]=factMeasure(row,metric)
      const count=metric!=='episodes'&&episode(item)&&validFact(row.episodes)?
        votes.format(row.episodes)+' '+episodeUnit(row,row.episodes):''
      const cost=!['minutes','totalMinutes'].includes(metric)&&minutes(row.minutes)?
        label(row.minutes)+(episode(item)?(globalThis.NekoLocale?.english?' per ':uiText(' por '))+episodeUnit(row,1):''):''
      const status=episode(item)?({ongoing:uiText('En emisión'),finished:uiText('Finalizada')})[row.status]:''
      const info=[format(item),metric!=='year'&&(year(row)||year(item)),status].filter(Boolean).join(' · ')
      const reason=text(row.reason)||[count,cost].filter(Boolean).join(' · ')
      const index=item.source==='index'
      const card=index?indexCard({el,icon,pic,searchTitle},item,info,reason):make(row,reason,info)
      Object.assign(card.dataset,{value:String(row.value),kind:index?'index':'local'})
      const face=card.querySelector('.ns-open')
      const stat=el('div','mk-fact-stat')
      stat.append(el('strong','mk-fact-value',amount),el('span','mk-fact-unit',unit))
      if(measure)stat.append(meter(100*row.value/max))
      face.after(stat)
      const details=[info,amount+' '+unit,reason].filter(Boolean).join('. ')
      if(index)card.setAttribute('aria-label',item.title+'. '+details)
      else face.setAttribute('aria-description',details)
      if(view==='ranking'){
        if(!i)spotlight(card,glyph,direction==='asc'?asc:desc)
      }else if(view==='pace'){
        card.append(schedule({el,icon,badge,row,initial:facts.byDay,onPace}))
      }else if(view==='profile'||view==='calendar'||view==='runtime'){
        const attribute=({studio:['studio',uiText('Estudio de animación'),text(row.studio)||studio(item)],
          genres:['genre',uiText('Géneros'),genres(item.genres).slice(0,8).map(uiText).join(' · ')],
          status:['status',uiText('Estado en el índice'),status]})[facts.attribute]
        const subject=metric==='episodes'&&row.multiSegment?uiText('Emisiones'):caption
        if(Array.isArray(attribute)){
          const mark=el('div','mk-attribute')
          const value=attribute[2]||uiText('Sin confirmar')
          mark.append(badge(attribute[0],attribute[1],'mk-label'),el('strong','mk-attribute-value',value.replace(/^./,s=>s.toUpperCase())))
          card.append(mark)
          card.dataset.attribute=facts.attribute
        }else card.querySelector('.ns-open>span')?.prepend(badge(glyph,subject,'mk-label'))
        if(view==='runtime'&&minutes(row.minutes)&&row.episodes>1&&row.episodes*row.minutes===row.value){
          card.dataset.formula='true'
          const formula=el('div','mk-runtime-sum')
          formula.append(badge('episodes',votes.format(row.episodes)+' '+episodeUnit(row,row.episodes),'mk-count'),
            el('span','mk-times','×'),badge('clock',label(row.minutes),'mk-length'))
          formula.setAttribute('aria-label',uiText('Cálculo de duración sin pausas'))
          card.append(formula)
        }
      }
      grid.append(card)
    })
  }
  function choose(turn){
    const items=list(turn?.items),plan=turn?.plan||{}
    if(turn?.layout==='ratings')return ratingRows(turn)?'ratings':null
    if(!items.length||items.length>4||items.some(row=>!text(row?.item?.title)))return null
    if(turn.route==='identify')return 'search'
    if(turn.layout==='facts')return factsAvailable(turn.facts,items)?'facts':null
    if(turn.layout==='compare')return items.length>=2?'compare':null
    if(turn.layout==='focus'&&items.length===1)return 'focus'
    if(plan.intent==='continue')return 'continue'
    if((minutes(plan.minutes)||minutes(plan.minMinutes))&&items.some(row=>duration(row.item)))return 'time'
    if(plan.trending===true)return 'trending'
    if(turn.layout==='taste')return 'taste'
    if(['taste','search','saved','similar','recommend'].includes(plan.intent))return plan.intent
    return null
  }
  function budget(plan){
    const min=minutes(plan.minMinutes),bound=minutes(plan.minutes)
    const strict=bound&&plan.exclusive===true
    const max=bound+(strict?1:0)
    const title=!max?uiText('Desde ')+label(min):!min?(strict?uiText('Menos de '):uiText('Hasta '))+label(max):
      min===max&&!strict?uiText('Duración · ')+label(min):uiText('De ')+label(min)+uiText(' a ')+(strict?uiText('menos de '):'')+label(max)
    return {min,max,bound,title}
  }
  function pending(item,rows){
    if(!rows)return item
    return rows.find(c=>c.slug===item.slug&&(c.source||'jk')===(item.source||'jk'))
  }
  function resumeInfo(mark){
    if(!mark||mark.restart||mark.completed||mark.dismissed)return null
    const {seconds,duration,number}=mark
    const valid=Number.isFinite(seconds)&&Number.isFinite(duration)&&seconds>=2&&seconds<duration&&duration<=86400
    if(!valid&&!mark.advance)return null
    const part=mark.presentation==='parts'
    const solo=mark.presentation==='single'||!part&&NekoTaste.format(mark)==='movie'
    const n=!solo&&/^\d{1,6}(\.\d{1,2})?$/.test(String(number))?String(number):''
    const name=n?(part?uiText('Parte '):uiText('Episodio '))+n:''
    if(mark.advance){
      if(solo)return null
      return {caption:name||(part?uiText('Siguiente parte'):uiText('Siguiente episodio')),action:part?uiText('Ver parte'):uiText('Ver episodio'),progress:0}
    }
    const left=Math.ceil((duration-seconds)/60)
    return {caption:[name,label(left)+uiText(' por ver')].filter(Boolean).join(' · '),action:uiText('Reanudar'),progress:100*seconds/duration}
  }
  function selectionTools(shell,el,icon,posters){
    const control=el('button','mk-arrange')
    control.type='button'
    function show(enabled){
      shell.dataset.display=enabled?'covers':'list'
      const title=enabled?uiText('Mostrar como lista'):uiText('Mostrar portadas')
      control.title=title
      control.setAttribute('aria-label',title)
      control.replaceChildren(icon(enabled?'list':'gallery',16),el('span','',enabled?uiText('Lista'):uiText('Portadas')))
    }
    control.onclick=()=>show(shell.dataset.display!=='covers')
    show(posters)
    return control
  }
  function render({turn,el,icon,result,continuing,play,pic,searchTitle,onPace}){
    const kind=choose(turn)
    if(!kind)return null
    const shell=el('div','mk-scene mk-'+kind),items=kind==='ratings'?ratingRows(turn):turn.items
    const wanted=clean(turn.plan?.genres)
    function relevant(item){
      const tags=genres(item.genres)
      return unique([...wanted.filter(g=>tags.includes(g)),...tags]).map(uiText)
    }
    const view=({continue:'resume',time:'budget',taste:'taste',recommend:'selection',focus:'detail',compare:'compare'})[kind]
    if(view)shell.dataset.view=view
    shell.setAttribute('role','group')
    shell.setAttribute('aria-label',names[kind])
    const grid=el('div','ns-picks')
    grid.dataset.count=String(items.length)
    const badge=(name,caption,cls)=>{
      const node=el('span',cls)
      node.append(icon(name,14),el('span','',caption))
      return node
    }
    const meter=(percent)=>{
      const bar=el('div','mk-meter'),ink=el('span')
      ink.style.width=Math.min(100,Math.max(0,percent))+'%'
      bar.setAttribute('aria-hidden','true')
      bar.append(ink)
      return bar
    }
    function make(row,reason=text(row.reason),info){
      const card=result({...row,reason})
      const face=card.querySelector('.ns-open')
      const meta=card.querySelector('.ns-open small')
      const item=row.item
      const description=info??[format(item),year(item),runtime(item)].filter(Boolean).join(' · ')
      if(meta)meta.textContent=description
      else if(description){
        const title=face.querySelector('strong')
        if(title)title.after(el('small','',description))
      }
      if(description||reason)face.setAttribute('aria-description',[description,reason].filter(Boolean).join('. '))
      return card
    }
    function spotlight(card,glyph,caption){
      card.classList.add('mk-spot')
      card.querySelector('.ns-open>span').prepend(badge(glyph,caption,'mk-label'))
    }
    if(kind==='search'&&turn.route==='identify'){
      shell.dataset.view='clues'
      shell.setAttribute('aria-label',uiText('Coincidencias con tu descripción'))
      items.forEach((row,i)=>{
        const item=row.item
        const info=[format(item),year(item),runtime(item)].filter(Boolean).join(' · ')
        const card=item.source==='index'?indexCard({el,icon,pic,searchTitle},item,info,row.reason):make(row)
        card.dataset.kind=item.source==='index'?'index':'local'
        const caption=items.length>1?(i?uiText('Otra versión'):uiText('Versión anterior')):uiText('Posible coincidencia')
        const mark=badge(items.length>1?'year':'search',caption,'mk-label')
        card.querySelector('.ns-open>span:last-child')?.prepend(mark)
        grid.append(card)
      })
    }else if(kind==='facts'){
      showFacts({facts:turn.facts,items,el,icon,shell,grid,badge,make,spotlight,pic,searchTitle,meter,onPace})
    }else if(kind==='ratings'){
      // Version 7.6 stored the entry separately for each turn. Restoring its cover
      // must preserve the historical score and avoid opening a different edition.
      let ratings=turn.ratings
      const ref=ratings.reference,target=turn.ratingTarget
      if(ref&&!ref.item&&NekoTaste.allowed(target)&&target.title===ref.title&&
         (!year(ref)||!year(target)||year(ref)===year(target))){
        ratings={...ratings,reference:{...ref,item:target}}
      }
      showRatings({el,icon,shell,grid,items,ratings,make,badge,meter,relevant})
    }else if(kind==='compare'){
      const picked=Number.isInteger(turn.selected)?turn.selected:-1
      const details=[
        [uiText('Formato'),format],[uiText('Año'),year],[uiText('Duración'),runtime],
        [uiText('Géneros'),item=>relevant(item).slice(0,3).join(' · ')],[uiText('Estudio'),studio]
      ].filter(([,value])=>items.some(row=>value(row.item)))
      items.forEach((row,i)=>{
        const card=make(row,''),chosen=!turn.unmatched&&i===picked
        if(chosen)card.classList.add('mk-selected')
        const choice=turn.routing?.answerSource==='provider'?uiText('Mika recomienda'):uiText('Cumple el criterio')
        const tag=badge(chosen?'glint':'deck',chosen?choice:uiText('Opción ')+(i+1),'mk-label')
        const facts=el('dl','mk-facts')
        for(const [name,value] of details){
          const field=el('div','mk-field')
          field.append(el('dt','',name),el('dd','',value(row.item)||uiText('Sin datos')))
          facts.append(field)
        }
        card.prepend(tag)
        card.querySelector('.ns-open').after(facts)
        grid.append(card)
      })
    }else if(kind==='time'){
      const {min,max,bound,title}=budget(turn.plan)
      shell.append(badge('clock',title,'mk-label'))
      for(const row of items){
        const cost=duration(row.item)
        const reason=text(row.reason).replace(/ · \d+ min( por episodio| per episode)?$/,'')
        const card=make(row,reason,[format(row.item),year(row.item),!cost?uiText('Duración desconocida'):''].filter(Boolean).join(' · '))
        if(cost){
          const time=el('div','mk-budget')
          const gap=max-cost
          const exceeds=bound&&cost>bound
          const caption=cost<min?uiText('Por debajo del mínimo'):!max?uiText('Cumple el mínimo'):exceeds?
            gap===0?uiText('Alcanza el límite excluido'):uiText('Excede el límite en ')+label(-gap):gap===0?uiText('Tiempo justo'):
            label(gap)+(gap===1||gap===60?uiText(' libre'):uiText(' libres'))
          const description=episode(row.item)?uiText('Un episodio · ')+label(cost):label(cost)
          time.append(el('span','',description))
          if(max)time.append(meter(cost*100/max))
          if(cost<min||exceeds)time.classList.add('mk-exceeds')
          time.append(el('span','',caption))
          card.append(time)
        }
        grid.append(card)
      }
    }else if(kind==='continue'){
      const live=typeof continuing==='function'?()=>list(continuing()).filter(NekoTaste.allowed):null
      const rows=live?.()
      for(const row of items){
        const mark=pending(row.item,rows)
        const state=resumeInfo(mark)
        const length=state?.progress?label(Math.ceil(mark.duration/60))+(episode(mark)?uiText(' por episodio'):''):runtime(row.item)
        const card=make(row,state?'':rows?uiText('Sin progreso pendiente'):text(row.reason),
          [format(row.item),year(row.item),length].filter(Boolean).join(' · '))
        if(state){
          const block=el('div','mk-resume')
          const caption=badge(state.progress?'history':'next',state.caption,'mk-remains')
          block.append(caption)
          if(state.progress)block.append(meter(state.progress))
          if(live&&typeof play==='function'){
            const button=el('button','mk-go')
            button.type='button'
            button.setAttribute('aria-label',state.action+' · '+row.item.title+' · '+state.caption)
            button.append(icon('playRing',16),el('span','',state.action))
            button.onclick=()=>{
              const latest=pending(row.item,live())
              if(resumeInfo(latest))play(latest)
              else block.replaceChildren(badge('history',uiText('Sin progreso pendiente'),'mk-remains'))
            }
            block.append(button)
          }
          card.append(block)
        }
        grid.append(card)
      }
    }else{
      if(['taste','recommend','similar','saved'].includes(kind)){
        const chips=criteria(turn)
        const switchable=kind==='recommend'&&items.length>1
        if(switchable||chips.length&&!(kind==='taste'&&chips.every(([,label])=>/ · \d de \d$/.test(label)))){
          const tags=el('div','mk-criteria')
          for(const [name,caption] of chips)tags.append(badge(name,caption,'mk-chip'))
          if(switchable)tags.append(selectionTools(shell,el,icon,turn.plan?.alternatives===true||
            turn.plan?.format==='movie'&&items.every(r=>NekoTaste.format(r.item)==='movie')))
          shell.append(tags)
        }
      }
      if(kind==='taste'){
        const hits=new Map()
        for(const {item} of items)for(const tag of relevant(item))hits.set(tag,1+(hits.get(tag)||0))
        const repeated=[...hits].filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,3)
        if(repeated.length){
          const panel=el('div','mk-signal-map')
          panel.append(badge('signal',uiText('En esta selección'),'mk-label'))
          for(const [name,n] of repeated){
            const line=el('div','mk-common')
            line.append(el('span','',name),meter(100*n/items.length),el('span','',n+uiText(' de ')+items.length))
            panel.append(line)
          }
          shell.append(panel)
        }
      }
      items.forEach((row,i)=>{
        const item=row.item
        let reason=text(row.reason)
        if(kind==='trending')reason=reason.replace( /^(?:Tendencia en AniList|Trending on AniList) · /,'')
        if(!i&&reason&&text(turn.answer).toLowerCase().includes(reason.toLowerCase())){
          if(kind==='focus')reason=''
          if(kind==='recommend')reason=relevant(item).slice(0,3).join(' · ')
        }
        if(kind==='saved')reason=relevant(item).slice(0,2).join(' · ')
        const exact=kind==='search'&&reason===uiText('Coincide con tu búsqueda')
        if(kind==='search')reason=[studio(item),...relevant(item).slice(0,2)].filter(Boolean).join(' · ')
        const card=make(row,reason)
        if(!i){
          if(kind==='trending')spotlight(card,'flame',uiText('Para empezar'))
          if(kind==='recommend'){
            const label=turn.plan?.profileOnly?uiText('Para ti'):
              turn.routing?.answerSource==='provider'?uiText('Mi elección'):uiText('Del catálogo de Neko')
            spotlight(card,'glint',label)
          }
          if(kind==='similar')spotlight(card,'related',uiText('En la misma línea'))
          if(kind==='focus'){
            card.classList.add('mk-inspect')
            card.querySelector('.ns-open>span').prepend(badge('bookmark',uiText('Tu selección'),'mk-label'))
          }
          if(exact)spotlight(card,'search',uiText('Coincide con tu búsqueda'))
        }
        if(kind==='focus'){
          const tags=el('div','mk-criteria')
          if(studio(item))tags.append(badge('studio',studio(item),'mk-chip'))
          for(const genre of relevant(item).slice(0,3))tags.append(badge('genre',uiText(genre),'mk-chip'))
          if(tags.children.length)card.append(tags)
        }
        grid.append(card)
      })
    }
    shell.append(grid)
    globalThis.NekoDiscovery?.decorate({kind,turn,items,el,icon,shell,grid,badge,meter,relevant,format,year,runtime})
    return shell
  }
  globalThis.NekoScenes=Object.freeze({render,choose,criteria})
})()
