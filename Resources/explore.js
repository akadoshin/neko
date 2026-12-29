;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=globalThis.NekoTaste
  const formats={series:'Series',movie:uiText('Películas'),ova:'OVA',ona:'ONA',special:uiText('Especiales')}
  const airings={finished:uiText('Finalizado'),ongoing:uiText('En emisión'),upcoming:uiText('Por estrenar')}
  const seasons={winter:uiText('Invierno'),spring:uiText('Primavera'),summer:uiText('Verano'),fall:uiText('Otoño')}
  const orders={personal:uiText('Para mí'),rating:uiText('Mejor valoradas'),yearDesc:uiText('Más recientes'),yearAsc:uiText('Más antiguas'),short:uiText('Menos episodios'),long:uiText('Más episodios'),brief:uiText('Menor duración'),name:uiText('Título A–Z'),reverse:uiText('Título Z–A')}
  const ranges={from:[1900,2099],to:[1900,2099],minEpisodes:[1,99999],maxEpisodes:[1,99999],maxMinutes:[1,720],score:[1,10]}
  const list=x=>Array.isArray(x)?x:[]
  const norm=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const compact=x=>norm(x).replaceAll(' ','')
  const safe=x=>typeof x==='string'&&!T.privateMessage(x)?x.trim().slice(0,120):''
  const key=r=>(r.source||'jk')+':'+r.slug
  const has=f=>Object.keys(f).length>0
  const unique=items=>[...new Set(items)]
  const titleSort=new Intl.Collator(globalThis.NekoLocale?.english?'en-US':'es',{numeric:true,sensitivity:'base'}).compare
  const formatOf=x=>({tv:'series',serie:'series',series:'series',anime:'series',animes:'series','tv short':'series',movie:'movie',pelicula:'movie',peliculas:'movie',ova:'ova',ovas:'ova',ona:'ona',onas:'ona',special:'special',especial:'special',especiales:'special'})[norm(x)]||''
  const airOf=x=>/^(finalizad|terminad|finished|complet)/.test(norm(x))?'finished':/^(en emision|emision|ongoing|airing|releasing)$/.test(norm(x))?'ongoing':/estren|proxim|not yet released/.test(norm(x))?'upcoming':''
  function clean(src={}){
    const f={}
    if(!src||typeof src!=='object')return f
    for(const k of ['title','studio'])if(safe(src[k]))f[k]=safe(src[k])
    if(typeof src.letter==='string'&&/^[a-z0-9#]$/i.test(src.letter))f.letter=src.letter.toLowerCase()
    for(const [k,set] of Object.entries({format:formats,air:airings,season:seasons,sort:orders})){
      if(typeof src[k]==='string'&&Object.hasOwn(set,src[k]))f[k]=src[k]
    }
    for(const k of ['exclude','include','themes']){
      const valid=k==='themes'?T.themes:T.genres
      const values=valid.filter(x=>list(src[k]).includes(x)&&!(k==='include'&&f.exclude?.includes(x)))
      if(values.length)f[k]=values
    }
    if(f.include?.length>1&&src.match==='any')f.match='any'
    for(const [k,[min,max]] of Object.entries(ranges)){
      const n=Number(src[k])
      if(n>=min&&n<=max&&(k==='score'||Number.isInteger(n)))f[k]=k==='score'?Math.round(n*10)/10:n
    }
    for(const k of ['unseen','saved'])if(src[k]===true)f[k]=true
    return f
  }
  const invalid=f=>f.from>f.to?uiText('El año inicial supera al final.'):f.minEpisodes>f.maxEpisodes?uiText('El mínimo de episodios supera al máximo.'):
    f.format==='movie'&&(f.minEpisodes||f.maxEpisodes||['short','long'].includes(f.sort))?uiText('Quita el criterio de episodios para buscar películas.'):''
  const restore=rows=>unique(list(rows).slice(0,12).map(clean).filter(f=>has(f)&&!invalid(f)).map(f=>JSON.stringify(f))).slice(0,8).map(s=>JSON.parse(s))

  // Index annotations never change a live listing's path, edition or cover.
  let snapshot
  function catalog(){
    if(!snapshot){
      const rows=globalThis.NekoExploreIndex?.rows()||[]
      snapshot=new Map(rows.map(row=>[key(row),{...row,indexed:true}]))
    }
    return snapshot
  }
  // Mika can look up any locally indexed title even when a provider is
  // offline. Build this map on the first exact lookup, independently of taste.
  let names
  function lookupTitle(title){
    const term=compact(title)
    if(!term)return []
    if(!names){
      names=new Map()
      for(const item of catalog().values()){
        const titles=[item.title,item.originalTitle,...list(item.aliases),...list(item.synonyms)]
        for(const name of new Set(titles.filter(Boolean).map(compact))){
          if(!name)continue
          const bucket=names.get(name)
          if(bucket)bucket.push(item)
          else names.set(name,[item])
        }
      }
    }
    return names.get(term)?.slice()||[]
  }
  const cache=new WeakMap()
  function describe(item){
    if(cache.has(item))return cache.get(item)
    const genres=unique(list(item.genres).map(T.genre).filter(Boolean))
    const themes=list(item.themes).filter(t=>T.themes.includes(t))
    const title=norm(item.title),studio=norm(item.studio)
    const names=unique([title,item.originalTitle,...list(item.aliases),...list(item.synonyms)].filter(Boolean).map(compact))
    const tags=norm([...genres,...themes,...list(item.motifs)].join(' '))
    const total=Number(item.total),score=Number(item.reception?.score)
    const record={item,title,studio,names,tags,genres,themes,format:formatOf(item.type||item.format),air:airOf(item.status),
      year:Number(item.year)||0,total:Number.isInteger(total)&&total>0?total:0,minutes:T.runtime(item),score:score>0&&score<=10?score:0}
    cache.set(item,record)
    return record
  }
  function collect(live,state,decorate=x=>x,scoped=false){
    const source=catalog()
    const rows=scoped?new Map():new Map(source)
    for(const x of live){
      if(!x?.title||!x.slug||x.source==='index'||x.source==='official')continue
      const id=key(x),old=rows.get(id)||source.get(id)
      const item=decorate(x)
      const priorKind=old&&formatOf(old.type||old.format),kind=formatOf(item.type||item.format)
      if(!old||(old.year&&item.year&&Number(old.year)!==Number(item.year))||(kind&&priorKind&&kind!==priorKind)){
        rows.set(id,item)
        continue
      }
      const joined={...old,...item}
      for(const k of ['year','type','status','studio','runtime','total','reception','poster'])if(!item[k])joined[k]=old[k]
      for(const k of ['genres','themes','aliases'])joined[k]=unique([...list(old[k]),...list(item[k])])
      rows.set(id,joined)
    }
    const records=[...rows.values()].map(describe)
    return engine(records,state)
  }
  // A spelling suggestion allows one edit or transposition. Never apply it automatically.
  function nearName(a,b){
    if(a.length<5||a.length>64||Math.abs(a.length-b.length)>1)return false
    let i=0
    while(i<a.length&&a[i]===b[i])i++
    if(a.length===b.length)return a.slice(i+1)===b.slice(i+1)||
      a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2)
    return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1)
  }
  function engine(records,state={}){
    const taste=T.analyze(state)
    const weights=new Map(taste.genres.map(g=>[g.name,g.weight]))
    const top=Math.max(...weights.values(),1)
    const matcher=T.createMatcher()
    const favorites=matcher.index(list(state.saved))
    const avoided=matcher.index(list(state.dislikes))
    const seen=T.watched(state)
    const privateSeen=matcher.index(state.rememberHL===false?[]:list(state.history).filter(r=>['hl','ht'].includes(r.source)&&(r.completed||r.seconds>=2)))
    const profile=new WeakMap()
    function affinity(r){
      if(profile.has(r))return profile.get(r)
      const genres=r.genres.filter(g=>weights.has(g))
      const topics=r.themes.filter(t=>taste.topics.includes(t))
      const studio=r.studio&&taste.studios.some(s=>norm(s)===r.studio)
      const blocked=avoided.has(r.item)||!T.allowed(r.item)||list(state.avoidGenres).length&&
          (!r.genres.length||r.genres.some(g=>state.avoidGenres.includes(g)))
      const value=blocked?-1:genres.reduce((s,g)=>s+weights.get(g)/top,0)/Math.sqrt(Math.max(1,r.genres.length))+
        topics.length*.16+(studio?.18:0)+(state.preferredFormat===r.format?.12:0)
      const result={value,reason:[...genres.map(uiText),...topics.map(uiText),studio?r.item.studio:''].filter(Boolean).slice(0,2).join(' · ')}
      profile.set(r,result)
      return result
    }
    const prepared=f=>{
      const phrase=norm(f.title),title=compact(f.title),words=phrase.split(' '),studio=norm(f.studio)
      return r=>{
        if(f.format&&f.format!==r.format||f.air&&f.air!==r.air||f.season&&f.season!==r.item.releaseSeason)return 0
        if(f.letter&&(f.letter==='#'?!/^\d/.test(r.title):!r.title.startsWith(f.letter)))return 0
        if(f.from&&r.year<f.from||f.to&&(!r.year||r.year>f.to))return 0
        if(f.minEpisodes||f.maxEpisodes||['short','long'].includes(f.sort)){
          if(!r.total||r.format==='movie'||f.minEpisodes>r.total||f.maxEpisodes<r.total)return 0
        }
        if((f.maxMinutes||f.sort==='brief')&&(!r.minutes||f.maxMinutes<r.minutes))return 0
        if((f.score||f.sort==='rating')&&(!r.score||r.score<f.score))return 0
        if((f.sort==='yearAsc'||f.sort==='yearDesc')&&!r.year)return 0
        if(studio&&!r.studio.includes(studio))return 0
        if(f.include&&!f.include[f.match==='any'?'some':'every'](g=>r.genres.includes(g)))return 0
        if(f.exclude&&(!r.genres.length||f.exclude.some(g=>r.genres.includes(g))))return 0
        if(f.themes&&!f.themes.every(t=>r.themes.includes(t)))return 0
        if(f.saved&&!favorites.has(r.item)||f.unseen&&(seen(r.item)||privateSeen.has(r.item)))return 0
        if(f.sort==='personal'&&affinity(r).value<0)return 0
        if(!title)return 1
        if(r.names[0]===title)return 7
        if(r.names.includes(title))return 6
        if(r.names[0]?.startsWith(title))return 5
        if(r.names.some(n=>n.includes(title)))return 4
        if(words.every(w=>r.title.includes(w)))return 3
        if(title.length>=3&&r.studio.includes(phrase))return 2
        return title.length>=3&&words.every(w=>(' '+r.tags+' ').includes(' '+w+' '))?1:0
      }
    }
    const compareBy={
      personal:(a,b)=>affinity(b).value-affinity(a).value||b.score-a.score,
      rating:(a,b)=>b.score-a.score,yearDesc:(a,b)=>b.year-a.year,yearAsc:(a,b)=>a.year-b.year,
      short:(a,b)=>a.total-b.total,long:(a,b)=>b.total-a.total,brief:(a,b)=>a.minutes-b.minutes,
      name:(a,b)=>titleSort(a.title,b.title),reverse:(a,b)=>titleSort(b.title,a.title)
    }
    function query(input,preview=false){
      const f=clean(input)
      if(invalid(f))return []
      const match=prepared(f),rank=new Map(),results=[]
      for(const r of records){
        const relevance=match(r)
        if(relevance){results.push(r);if(f.title)rank.set(r,relevance)}
      }
      const compare=compareBy[f.sort]
      if(!preview&&(compare||f.title))results.sort((a,b)=>compare?.(a,b)||rank.get(b)-rank.get(a)||0)
      const items=results.map(r=>r.item)
      // Reuse the edition control without displacing the player's alternatives.
      const merged=globalThis.Catalog&&items.some(r=>r.source!=='jk')?Catalog.merge([items],false,false):items
      if(preview)return merged
      return merged.map(item=>{
        const r=describe(item),parts=[]
        if(f.score||f.sort==='rating')parts.push(+r.score.toFixed(2)+'/10')
        if(f.from||f.to||f.season||f.sort?.startsWith('year'))parts.push(r.year)
        if(f.minEpisodes||f.maxEpisodes||['short','long'].includes(f.sort))parts.push(r.total+' ep.')
        if(f.maxMinutes||f.sort==='brief')parts.push(r.minutes+' min')
        if(f.studio)parts.push(item.studio)
        if(f.sort==='personal')parts.push(affinity(r).reason)
        if(!parts.length)parts.push(...r.genres.filter(g=>f.include?.includes(g)),...r.themes.filter(t=>f.themes?.includes(t)))
        const metric=f.sort==='rating'||f.score?{kind:'rating',glyph:'fullStar',text:r.score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','),source:item.reception?.label||uiText('Valoraciones de Neko')}:
          f.sort==='short'||f.sort==='long'?{kind:'episodes',glyph:'episodes',text:r.total+' ep.'}:
          f.sort==='brief'?{kind:'minutes',glyph:'clock',text:r.minutes+' min'}:
          f.sort?.startsWith('year')?{kind:'year',glyph:'year',text:String(r.year)}:null
        const reason=parts.filter(Boolean).join(' · ')
        return reason?{...item,recommendationReason:reason,exploreMetric:metric}:item
      })
    }
    function suggestions(filters){
      const f=clean(filters),choices=[]
      if(f.title){
        const term=compact(f.title)
        const accepts=prepared({...f,title:''})
        for(const r of records){
          if(!T.allowed(r.item)||!r.names.some(x=>nearName(term,x))||!accepts(r))continue
          const title=safe(r.item.title)
          if(title&&!choices.some(c=>c.next.title===title))choices.push({text:title,next:{...f,title}})
          if(choices.length===2)break
        }
        if(choices.length)return choices
      }
      const offer=(text,next)=>{
        if(!has(next)||invalid(next))return
        const count=query(next,true).length
        if(count)choices.push({text,next,count})
      }
      if(f.include?.length>1&&!f.match)offer(uiText('Cualquier género'),{...f,match:'any'})
      for(const tag of labels(f)){
        if(choices.length>=3)break
        if(['title','exclude','match','saved','unseen','sort'].includes(tag.field))continue
        offer(uiText('Quitar «')+tag.text+'»',remove(f,tag))
      }
      return choices
    }
    function predicate(input){
      const f=clean(input),accept=prepared(f)
      if(invalid(f))return ()=>false
      return item=>!!accept(describe(item))
    }
    const decades=unique(records.map(r=>Math.floor(r.year/10)*10).filter(year=>year>=ranges.from[0]&&year+9<=ranges.to[1]))
      .sort((a,b)=>a-b).slice(-5)
    return {query,suggestions,predicate,taste,decades,studios:unique(records.map(r=>r.item.studio).filter(Boolean)).sort(titleSort)}
  }


  // The model proposes tags. Preserve explicit bounds, negations and operators exactly.
  function interpret(text,model={}){
    text=globalThis.NekoLocale?.intent(text)??text
    const p=norm(text),hint=T.plan(text),out=clean(model)
    const format=p.match(/\b(series?|peliculas?|ovas?|onas?|especiales?|pelis?|cine|largometrajes?)\b/)?.[1]
    if(format)out.format=formatOf(format)||'movie'
    if(/\b(?:finalizad|terminad|acabada|complet|concluid)\w*\b/.test(p))out.air='finished'
    else if(/\b(en emision|en curso|al aire|emitiendose)\b/.test(p))out.air='ongoing'
    if(/\b(?:que no (?:he |haya )?visto|sin (?:ver|empezar)|no vistas?|no he visto|no vi|que nunca vi|sin empezar)\b/.test(p))out.unseen=true
    if(/\bmi lista\b/.test(p))out.saved=true
    if(/mejor (?:valorad|calificad|puntuad)|mejores notas|por (?:nota|puntuacion|valoracion)/.test(p))out.sort='rating'
    else if(/mas (?:nuev|reciente)/.test(p))out.sort='yearDesc'
    else if(/mas antigu/.test(p))out.sort='yearAsc'
    else if(/(?:con )?mas (?:episodios|capitulos)/.test(p))out.sort='long'
    else if(/menos (?:episodios|capitulos)/.test(p))out.sort='short'
    else if(/mis gustos|para mi|mi perfil/.test(p))out.sort='personal'
    if(out.format==='movie'&&out.sort==='short')out.sort='brief'
    const raw=text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[–—-]/g,' a ')
    const years=raw.match(/\b(?:19|20)\d{2}\b/g)?.map(Number)||[]
    if(years.length){
      delete out.from;delete out.to
      const y=years[0]
      if(years.length>1){out.from=y;out.to=years[1]}
      else if(/\b(?:desde|a partir de|del?) (?:el )?(?:19|20)\d\d en adelante\b/.test(p)||/\b(?:desde|a partir de) (?:el )?\d{4}/.test(p))out.from=y
      else if(/\bhasta (?:el )?\d{4}/.test(p))out.to=y
      else if(/\bantes de[l]? \d{4}/.test(p))out.to=y-1
      else if(/\b(?:despues de[l]?|posterior(?:es)? al?|tras) \d{4}/.test(p))out.from=y+1
      else if(y%10===0&&/\b(?:anos|decada de(?: los)?)\s+\d{4}\b/.test(p)){out.from=y;out.to=y+9}
      else out.from=out.to=y
    }
    else {
      const decade=p.match(/\b(?:anos|decada de(?: los)?|los) ((?:19|20)?\d0)(?:s)?\b/)
      if(decade){
        const n=+decade[1]
        const year=n>=1900?n:(n<=new Date().getFullYear()%100?2000:1900)+n
        out.from=year;out.to=year+9
      }
    }
    const episode=raw.match(/\b(?:(entre|de)\s+)?(?:(menos de|mas de|hasta|maximo(?: de)?|al menos|minimo(?: de)?|como mucho)\s+)?(\d{1,5})(?:\s+(?:y|a)\s+(\d{1,5}))?\s*(?:episodios?|caps?|capitulos?|eps?)\b/)
    if(episode){
      delete out.minEpisodes;delete out.maxEpisodes
      const [, ,op,a,b]=episode
      if(b){out.minEpisodes=+a;out.maxEpisodes=+b}
      else if(op==='mas de'||op==='al menos'||op?.startsWith('minimo'))out.minEpisodes=+a+(op==='mas de'?1:0)
      else if(op)out.maxEpisodes=+a-(op==='menos de'?1:0)
      else if(/\b\d+ (?:episodios|capitulos) o menos/.test(p))out.maxEpisodes=+a
      else if(/\b\d+ (?:episodios|capitulos) o mas/.test(p))out.minEpisodes=+a
      else out.minEpisodes=out.maxEpisodes=+a
    }
    if(hint.minutes&&/\b(?:minutos?|mins?|horas?|h)\b/.test(p))out.maxMinutes=hint.minutes
    const rating=raw.match(/\b(?:nota|puntuacion|valoracion|calificacion|rating)(?: minima?| de| desde| al menos| superior a| mayor a)*\s+(\d{1,2}(?:[.,]\d)?)/)
    if(rating)out.score=Number(rating[1].replace(',','.'))
    const include=hint.genres.length?hint.genres:list(out.include)
    const exclude=unique([...hint.avoid,...list(out.exclude)]).filter(x=>!hint.genres.includes(x))
    out.include=include;out.exclude=exclude
    out.themes=unique([...list(out.themes),...list(hint.themes)])
    out.match=/\b(?:o|u|cualquiera)\b/.test(p.replace(/\bo (?:menos|mas)\b/g,''))?'any':'all'
    const quote=text.match(/[«“"]([^»”"]+)[»”"]/)
    if(quote)out.title=quote[1]
    else if(out.title&&(!p.includes(norm(out.title))||has(clean({...out,title:''}))&&/^(?:anime|series?|peliculas?|pelis?|ovas?|onas?|especiales?)$/.test(norm(out.title))))delete out.title
    if(out.studio&&!p.includes(norm(out.studio)))delete out.studio
    return clean(out)
  }
  function combine(base,patch){
    const merged={...base,...patch}
    if(patch.include||patch.exclude){
      merged.include=unique([...list(base.include),...list(patch.include)]).filter(x=>!patch.exclude?.includes(x))
      merged.exclude=unique([...list(base.exclude),...list(patch.exclude)]).filter(x=>!patch.include?.includes(x))
    }
    if(patch.themes)merged.themes=unique([...list(base.themes),...patch.themes])
    return clean(merged)
  }
  function labels(f){
    const out=[]
    const put=(field,text,value)=>out.push({field,text,value})
    if(f.title)put('title','«'+f.title+'»')
    if(f.letter)put('letter',uiText('Inicial ')+f.letter.toUpperCase())
    if(f.format)put('format',formats[f.format])
    if(f.air)put('air',airings[f.air])
    for(const g of list(f.include))put('include',uiText(g),g)
    if(f.match==='any')put('match',uiText('Cualquiera de los elegidos'))
    for(const g of list(f.exclude))put('exclude',uiText('Sin ')+uiText(g),g)
    for(const g of list(f.themes))put('themes',uiText(g),g)
    if(f.studio)put('studio',uiText('Estudio · ')+f.studio)
    if(f.season)put('season',seasons[f.season])
    if(f.from||f.to)put('years',f.from===f.to?String(f.from):f.from&&f.to?f.from+' – '+f.to:f.from?uiText('Desde ')+f.from:uiText('Hasta ')+f.to)
    const a=f.minEpisodes,b=f.maxEpisodes
    if(a||b)put('episodes',(a===b?a:a&&b?a+' – '+b:a?uiText('Desde ')+a:uiText('Hasta ')+b)+' ep.')
    if(f.maxMinutes)put('maxMinutes',uiText('Hasta ')+f.maxMinutes+' min')
    if(f.score)put('score',uiText('Nota ≥ ')+String(f.score).replace('.',globalThis.NekoLocale?.english?'.':','))
    if(f.unseen)put('unseen',uiText('Sin empezar'))
    if(f.saved)put('saved',uiText('Mi lista'))
    if(f.sort)put('sort',orders[f.sort])
    return out
  }
  function remove(f,{field,value}){
    const next={...f}
    if(field==='years'){delete next.from;delete next.to}
    else if(field==='episodes'){delete next.minEpisodes;delete next.maxEpisodes}
    else if(value)next[field]=next[field].filter(v=>v!==value)
    else delete next[field]
    return clean(next)
  }
  function translate(current,filters){
    const f={},scope={}
    for(const [k,v] of Object.entries(current)){
      if(!v)continue
      const label=filters[k]?.find(o=>o.value===v)?.label||v
      if(k==='letra')f.letter=v
      if(k==='tipo')f.format=formatOf(v)||formatOf(label)
      if(k==='estado')f.air=airOf(v)||airOf(label)
      if(k==='fecha')f.from=f.to=Number(v)
      if(k==='genero'){
        const g=T.genre(label)||T.genre(v)
        if(g)f.include=[g]
        else scope.label=label
      }
      if(k==='filtro'&&v==='popularidad')scope.order=label
    }
    if(current.filtro==='nombre')f.sort=current.orden==='asc'?'name':'reverse'
    else if(current.orden&&!current.filtro)f.sort='yearAsc'
    return {f:clean(f),scope:Object.values(scope).join(' · ')}
  }

  // Arrow keys follow the actual row even when labels reflow.
  function steer(event){
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const origin=event.target.closest('button')
    if(!origin)return
    const buttons=[...event.currentTarget.querySelectorAll('button:not(:disabled)')].filter(b=>b.offsetWidth)
    const i=buttons.indexOf(origin)
    if(i<0)return
    const key=event.key
    let next
    if(key==='ArrowDown'||key==='ArrowUp'){
      const direction=key==='ArrowDown'?1:-1
      const row=buttons.filter(b=>(b.offsetTop-origin.offsetTop)*direction>12)
      if(!row.length)return
      const top=(direction>0?row[0]:row.at(-1)).offsetTop
      const center=b=>b.offsetLeft+b.offsetWidth*.5
      const gap=b=>Math.abs(center(origin)-center(b))
      next=row.filter(b=>Math.abs(b.offsetTop-top)<12).sort((a,b)=>gap(a)-gap(b))[0]
    }else next=({ArrowLeft:buttons[i-1],ArrowRight:buttons[i+1],Home:buttons[0],End:buttons.at(-1)})[key]
    if(!next)return
    event.preventDefault()
    next.focus()
  }
  function mount(api){
    const {page,main,controls,state,current,initial,el,btn,icon,options}=api
    const id=api.profileID
    const phone=!!globalThis.nekoPhone
    const filterLabel=phone?(globalThis.NekoLocale?.english?'Filters':'Filtros'):uiText('Combinar filtros')
    let data,live=[],extra=[],filters=clean(initial),draft=null,scope='',seq=0,remote=0,dead=false,pending=false
    let frame=0,preview=0,beforeEdit=null
    const host=el('div','ne'),form=el('form','ne-form'),query=el('input','ne-query')
    const notice=el('div','ne-message'),saved=el('div','ne-bookmarks')
    const chosen=el('div','ne-chosen'),actions=el('div','ne-actions'),panel=el('div','ne-panel')
    const count=el('span','ne-count'),quick=el('div','ne-quick'),meta=el('div','ne-meta')
    const heading=page.querySelector('.section-heading')
    const label=(node,text)=>{node.setAttribute('aria-label',text);return node}
    const say=text=>{
      notice.hidden=!text
      if(text)notice.replaceChildren(icon('info',16),el('span','',text))
      else notice.replaceChildren()
      refresh()
    }
    const signal=(b,yes)=>b.setAttribute('aria-pressed',String(yes))
    const total=n=>n+(n===1?uiText(' título'):uiText(' títulos'))
    const isActive=()=>has(filters)
    const base=()=>translate(current,api.meta.filters)
    const refresh=()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{if(!dead)api.resize()})
    }
    const database=()=>{
      if(!data){
        const library=scope?[]:[...list(state.saved),...api.home(),...extra]
        data=collect([...library,...live],state,api.decorate,!!scope)
      }
      return data
    }
    function change(values,info=''){
      completion.close()
      const next=clean(values)
      if(invalid(next)){say(invalid(next));return}
      stop()
      if(!has(next)&&has(current)){api.reset();return}
      if(!isActive()&&base().scope){scope=base().scope;data=null}
      if(next.title!==filters.title){
        remote++;query.removeAttribute('aria-busy')
        if(extra.length){extra=[];data=null}
      }
      const search=next.title&&next.title!==filters.title
      filters=next
      close()
      query.value=next.title||''
      say(info)
      render()
      project(true)
      if(search)more(next.title)
    }
    function project(rewind=false){
      let rows=isActive()?database().query(filters):null
      if(rows&&!filters.sort&&!filters.title&&!scope&&state.prioritizeCR)rows=api.priority(rows)
      count.hidden=!rows
      count.textContent=rows?total(rows.length):''
      if(rewind)main.scrollTop=0
      api.display(rows,filters)
      if(rows&&!rows.length){
        const box=page.querySelector('.status')
        if(box){
          box.querySelector('.ne-ideas')?.remove()
          const ideas=database().suggestions(filters)
          const spelling=ideas.length&&!ideas[0].count
          box.querySelector('h2').textContent=spelling?uiText('¿Buscabas este título?'):uiText('No encontré coincidencias')
          box.querySelector('p').textContent=spelling?uiText('Encontré un nombre parecido. Conservé tus filtros.'):
            ideas.length?uiText('Puedes recuperar resultados con uno de estos cambios.'):uiText('Prueba a quitar una condición o ampliar el intervalo.')
          box.classList.toggle('ne-similar',!!spelling)
          if(ideas.length){
            const strip=el('div','ne-ideas')
            for(const {text,next,count} of ideas){
              const b=btn('ne-idea',text+(count?' · '+total(count):''),()=>change(next),count?'filter':'search',16)
              strip.append(b)
            }
            box.querySelector('button')?.before(strip)
          }
        }
      }
      refresh()
    }
    const marks={title:'search',letter:'letter',format:'type',air:'status',match:'related',themes:'genre',
      studio:'studio',season:'year',years:'year',episodes:'episodes',maxMinutes:'clock',score:'fullStar',
      unseen:'eyeOff',saved:'bookmark',sort:'sort'}
    function chips(){
      chosen.replaceChildren()
      if(scope)chosen.append(el('span','ne-scope',scope))
      for(const tag of labels(filters)){
        const symbol=marks[tag.field]||nekoGenreIcon(tag.value)
        const b=btn('ne-chip',tag.text,()=>change(remove(filters,tag)),symbol,16)
        b.dataset.kind=tag.field
        b.append(icon('close',13))
        b.title=uiText('Quitar ')+tag.text
        chosen.append(label(b,b.title))
      }
      if(phone&&chosen.querySelectorAll('.ne-chip').length>3){
        const extra=[...chosen.querySelectorAll('.ne-chip')].slice(2)
        const disclose=btn('ne-extra','',()=>reveal(extra[0].hidden),'down',16)
        function reveal(open){
          for(const b of extra)b.hidden=!open
          const text=open?(globalThis.NekoLocale?.english?'Show less':'Ver menos'):
            '+'+extra.length+(globalThis.NekoLocale?.english?' filters':' filtros')
          disclose.lastChild.textContent=text
          disclose.setAttribute('aria-expanded',String(open))
          label(disclose,text)
          refresh()
        }
        chosen.append(disclose)
        reveal(false)
      }
      chosen.hidden=!chosen.childElementCount
    }
    function bookmarks(){
      saved.replaceChildren()
      saved.hidden=!state.exploreSaved.length
      if(saved.hidden)return
      saved.append(icon('bookmark',17))
      for(const row of state.exploreSaved){
        const title=labels(row).map(t=>t.text).join(' · ')
        const wrap=el('div','ne-bookmark')
        const open=btn('ne-saved',title,()=>{
          if(base().scope)api.replaceScope(row)
          else change(row)
        })
        open.title=title
        signal(open,JSON.stringify(row)===JSON.stringify(filters))
        wrap.append(open,btn('ne-forget',uiText('Olvidar ')+title,()=>{
          state.exploreSaved=state.exploreSaved.filter(x=>x!==row)
          api.persist();render();refresh()
        },'close',14,false))
        saved.append(wrap)
      }
    }
    const clear=btn('ne-clear',uiText('Limpiar'),()=>change({}),'clear',16)
    const save=btn('ne-save',uiText('Guardar filtros'),()=>{
      if(state.exploreSaved.length>=8){say(uiText('Tienes ocho búsquedas guardadas. Quita una para hacer espacio.'));return}
      state.exploreSaved=restore([filters,...state.exploreSaved])
      api.persist();render();refresh()
    },'bookmark',17)
    function render(){
      const on=isActive()
      const active=document.activeElement
      const group=[quick,chosen,saved].find(node=>node.contains(active))
      const index=group?[...group.querySelectorAll('button')].indexOf(active):-1
      chips();bookmarks()
      controls.hidden=on||!controls.childElementCount
      actions.hidden=!on
      const pinned=state.exploreSaved.some(row=>JSON.stringify(row)===JSON.stringify(filters))
      save.disabled=pinned||!!scope
      save.title=scope?uiText('Este criterio depende del catálogo en vivo.'):uiText('Guardar esta combinación en tu perfil')
      save.lastChild.textContent=pinned?uiText('Guardado'):uiText('Guardar filtros')
      save.setAttribute('aria-label',save.lastChild.textContent)
      save.firstChild.replaceWith(icon(pinned?'check':'bookmark',17))
      clear.hidden=!on
      quick.replaceChildren()
      const taste=T.analyze(state)
      const personal=btn('ne-pick',uiText('Para mí'),()=>{
        const f=effective()
        change({...f,sort:f.sort==='personal'?'':'personal'})
      },'glint',17)
      signal(personal,filters.sort==='personal')
      personal.title=taste.summary
      const unseen=btn('ne-pick',uiText('Sin empezar'),()=>change({...effective(),unseen:!filters.unseen}),'eyeOff',17)
      signal(unseen,!!filters.unseen)
      unseen.title=uiText('Ocultar los títulos con progreso guardado')
      if(taste.genres.length||taste.topics.length||taste.studios.length||state.preferredFormat!=='any')quick.append(personal)
      if(state.remember||state.rememberHL)quick.append(unseen)
      const shuffle=btn('ne-dice',uiText('Abrir una ficha al azar'),()=>{
        const pool=page.local.filter(T.allowed)
        if(!pool.length){say(uiText('No hay fichas disponibles para el sorteo.'));return}
        api.open(pool[Math.floor(Math.random()*pool.length)],shuffle)
      },'dice',21,false)
      if(phone)shuffle.append(el('span','',globalThis.NekoLocale?.english?'Random':'Al azar'))
      quick.append(shuffle)
      if(index>=0){
        const options=group.querySelectorAll('button:not([hidden])')
        ;(options[Math.min(index,options.length-1)]||toggle).focus({preventScroll:true})
      }else if(active===clear&&!on)toggle.focus({preventScroll:true})
      else if(active===save&&pinned)saved.querySelector('.ne-saved[aria-pressed=true]')?.focus({preventScroll:true})
      meta.hidden=!on
      if(on)meta.textContent=scope?uiText('Se filtran las fichas cargadas de ')+scope+'.':
        (filters.score||filters.sort==='rating'?uiText('Notas sobre 10 · Anime Offline Database (jul. 2026) y valoraciones disponibles. '):
          filters.sort==='personal'?taste.summary+' ':'')+uiText('Solo fichas con datos para estos filtros.')
    }
    function effective(){
      if(draft)return draft
      if(!isActive())return base().f
      return filters
    }
    function close(){
      clearTimeout(preview)
      if(pending)stop()
      draft=null;panel.hidden=true;panel.replaceChildren()
      query.onchange=null
      host.classList.remove('editing')
      toggle.setAttribute('aria-expanded','false')
      label(toggle,uiText('Combinar filtros'))
      toggle.lastChild.textContent=filterLabel
      toggle.firstChild.replaceWith(icon('filter',19))
      if(beforeEdit){
        query.value=beforeEdit.text
        main.scrollTop=beforeEdit.scroll
        beforeEdit=null
      }
    }
    function open(){
      completion.close()
      stop()
      say('')
      scope=base().scope
      beforeEdit={text:query.value,scroll:main.scrollTop}
      draft=structuredClone(effective())
      if(!draft.match)draft.match='all'
      if(query.value.trim()&&safe(query.value))draft.title=safe(query.value)
      panel.hidden=false
      host.classList.add('editing')
      toggle.setAttribute('aria-expanded','true')
      label(toggle,uiText('Cerrar filtros'))
      toggle.lastChild.textContent=uiText(phone?'Cerrar':'Cerrar filtros')
      toggle.firstChild.replaceWith(icon('close',17))
      drawPanel()
      if(phone&&innerHeight<480){
        const top=document.getElementById('bar').getBoundingClientRect().bottom
        main.scrollTop+=Math.max(0,panel.getBoundingClientRect().top-top-8)
      }
      refresh()
    }
    const toggle=btn('ne-toggle',uiText('Combinar filtros'),()=>{if(draft){close();refresh()}else open()},'filter',19)
    toggle.lastChild.textContent=filterLabel
    panel.id='ne-panel'
    toggle.setAttribute('aria-controls',panel.id)
    toggle.setAttribute('aria-expanded','false')
    const interpretButton=btn('ne-interpret','Mika',()=>search(true),'mascot',22)
    interpretButton.title=uiText('Interpretar una frase y convertirla en filtros')
    const submit=btn('ne-go',uiText('Buscar en Explorar'),()=>{},'search',20,false)
    submit.type='submit'
    const erase=btn('ne-erase',uiText('Borrar búsqueda'),()=>{
      query.value=''
      query.dispatchEvent(new Event('input',{bubbles:true}))
      query.focus({preventScroll:true})
    },'close',18,false)
    function mikaBusy(waiting){
      const text=waiting?uiText('Cancelar'):'Mika'
      if(waiting)interpretButton.setAttribute('aria-busy','true')
      else interpretButton.removeAttribute('aria-busy')
      label(interpretButton,waiting?uiText('Cancelar interpretación de Mika'):uiText('Mika · Interpretar una frase como filtros'))
      const A=globalThis.NekoAvatars
      const face=waiting?A?.mika?.(null,24,'think'):A?.cameo?.(null,24)
      interpretButton.replaceChildren(face||icon('mascot',22),el('span','',text))
      if(waiting)interpretButton.append(icon('close',18))
    }
    mikaBusy(false)
    function post(value){
      return globalThis.webkit.messageHandlers.explorePlan.postMessage({profileID:id,session:globalThis.nekoSession,value})
    }
    function stop(){
      ++seq
      if(!pending)return
      pending=false
      post('stop').catch(()=>{})
      page.dataset.ai='cancelled'
      mikaBusy(false)
      say('')
    }
    const applyInvalid=()=>panel.querySelector('.ne-apply')?.disabled
    async function search(withMika,forceTitle=false){
      completion.close()
      if(pending){stop();return}
      const text=query.value.trim()
      const cleanRange=text.replace(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})\b/g,uiText('$1 a $2'))
      if(text&&(!compact(text)||T.privateMessage(cleanRange))){
        say(uiText('Escribe un título o filtros sin enlaces ni datos privados.'));return
      }
      if(draft&&applyInvalid()){say(uiText('Corrige los límites antes de buscar.'));return}
      const f={...effective()}
      delete f.title
      // Enter recognizes compound requests. An exact catalog name retains literal search.
      if(!withMika&&!forceTitle&&text&&/\b(?:sin|entre|desde|hasta|menos de|mas de|nota|episodios|capitulos|minutos|que no haya visto)\b/.test(norm(text))&&
           /\b(?:series?|peliculas?|animes?|ovas?|onas?|episodios|capitulos|generos?)\b/.test(norm(text))){
        const full=compact(text)
        withMika=![...catalog().values()].some(row=>describe(row).names.includes(full))
      }
      if(!withMika){
        if(!text&&!isActive()&&!draft){query.focus();return}
        change({...f,title:text});return
      }
      if(!text){query.focus();say(uiText('Prueba con «Series de fantasía sin romance, hasta 13 episodios».'));return}
      const version=++seq
      const available=state.assistantAI&&globalThis.companionStatus==='available'&&globalThis.webkit?.messageHandlers?.explorePlan
      let model={}
      page.dataset.ai='busy'
      if(available){
        pending=true
        mikaBusy(true)
        say(uiText('Mika está interpretando los filtros en este Mac…'))
        try{
          const reply=await post(JSON.stringify({text,genres:T.genres,themes:T.themes}))
          model=JSON.parse(reply)||{}
        }catch{}
        if(dead||version!==seq)return
        pending=false
        mikaBusy(false)
      }
      const ok=model.status==='ok'
      page.dataset.ai=ok?'ok':'manual'
      const plan=interpret(text,ok?model:{})
      const request=' '+norm(text)+' '
      if(!plan.studio){
        const studio=database().studios.filter(x=>norm(x).length>=4&&request.includes(' '+norm(x)+' '))
          .sort((a,b)=>b.length-a.length)[0]
        if(studio&&(!plan.title||norm(plan.title)===norm(studio))){
          plan.studio=studio
          delete plan.title
        }
      }
      if(!has(plan)){
        say(uiText('No identifiqué filtros seguros. Usa la lupa para buscar ese título o abre «Combinar filtros».'))
        return
      }
      const next=combine(f,plan)
      if(invalid(next)){say(invalid(next));return}
      change(next,ok?uiText('Mika · «')+text+'»':state.assistantAI?uiText('Sin respuesta del modelo local. Se aplicaron los criterios explícitos.'):uiText('IA desactivada en tu perfil. Se aplicaron los criterios explícitos.'))
    }
    async function more(title){
      if(title.length<2||scope||T.privateMessage(title))return
      const rev=++remote
      query.setAttribute('aria-busy','true')
      try{
        const result=await Catalog.list({q:title},'all')
        if(dead||rev!==remote||filters.title!==title)return
        if(result.items.length){
          const anchor=api.anchor()
          extra=result.items;data=null;project()
          if(anchor&&main.scrollTop>50)api.restore(anchor)
        }
      }catch{
        if(!dead&&rev===remote&&filters.title===title)say(uiText('No se pudieron ampliar los resultados en línea. Se muestran las coincidencias locales.'))
      }finally{if(!dead&&rev===remote)query.removeAttribute('aria-busy')}
    }
    function drawPanel(){
      panel.replaceChildren()
      const top=el('div','ne-editor'),left=el('div','ne-facets'),right=el('div','ne-fields')
      const bottom=el('div','ne-bottom'),feedback=el('span','ne-preview')
      const cancel=btn('ne-cancel',uiText('Cancelar'),()=>{close();toggle.focus({preventScroll:true});refresh()},'close',15)
      const apply=btn('ne-apply',uiText('Aplicar'),()=>{
        if(!verify()){
          if(query.value&&!safe(query.value)){say(uiText('Usa nombres sin enlaces ni datos privados.'));return}
          change(draft)
          toggle.focus({preventScroll:true})
        }
      },'check',18)
      const inputs=[]
      const verify=()=>{
        for(const input of inputs){
          if(!input.validity.valid)return input.getAttribute('aria-label')+uiText(' · usa un valor entre ')+input.min+uiText(' y ')+input.max+'.'
          if(input.value&&input.type==='text'&&!safe(input.value))return uiText('Usa solo el nombre del estudio.')
        }
        return invalid(clean(draft))
      }
      const decades=label(el('div','ne-decades'),uiText('Elegir una década de estreno'))
      decades.setAttribute('role','group')
      const update=()=>{
        if(pending)stop()
        for(const b of decades.querySelectorAll('button')){
          const year=Number(b.dataset.decade)
          signal(b,+draft.from===year&&+draft.to===year+9)
        }
        const error=verify()
        for(const input of inputs){
          const field=input.dataset.field
          const range=(field==='from'||field==='to')&&draft.to&&+draft.from>+draft.to
          const episodes=field.endsWith('Episodes')&&draft.maxEpisodes&&+draft.minEpisodes>+draft.maxEpisodes
          const wrong=Boolean(error&&(!input.validity.valid||range||episodes||field==='studio'&&input.value&&!safe(input.value)))
          input.setAttribute('aria-invalid',String(wrong))
          if(wrong)input.setAttribute('aria-describedby',feedback.id)
          else input.removeAttribute('aria-describedby')
        }
        apply.disabled=!!error
        feedback.classList.toggle('error',!!error)
        clearTimeout(preview)
        if(error){feedback.textContent=error;return}
        preview=setTimeout(()=>{
          const f=clean(draft)
          feedback.textContent=has(f)?total(database().query(f,true).length):uiText('Catálogo en vivo')
        },85)
      }
      function group(name,glyph){
        const row=el('div','ne-subhead')
        row.append(icon(glyph,17),el('strong','',name))
        return row
      }
      const title=group(uiText('Géneros'),'genre')
      const match=btn('ne-match','',()=>{
        draft.match=draft.match==='any'?'all':'any'
        operator();update()
      },'swing',16)
      function operator(){
        match.lastChild.textContent=draft.match==='any'?uiText('Cualquiera'):uiText('Todos a la vez')
        signal(match,draft.match==='any')
        label(match,uiText('Combinar géneros · ')+match.lastChild.textContent)
      }
      operator();title.append(match)
      const genres=label(el('div','ne-tags'),uiText('Géneros'))
      genres.setAttribute('role','group')
      genres.onkeydown=steer
      const modes=label(el('div','ne-modes'),uiText('Géneros'))
      modes.setAttribute('role','group')
      modes.onkeydown=steer
      let mode='include'
      const counts={}
      function drawGenres(){
        match.hidden=list(draft.include).length<2
        for(const key of ['include','exclude']){
          const n=list(draft[key]).length
          const {button,text,name}=counts[key]
          text.textContent=name+(n?' · '+n:'')
          label(button,text.textContent)
          signal(button,key===mode)
        }
        for(const b of genres.children){
          const g=b.dataset.genre
          const state=list(draft.include).includes(g)?'include':list(draft.exclude).includes(g)?'exclude':''
          if(b.dataset.selection!==state){
            b.dataset.selection=state
            b.firstChild.replaceWith(icon(state==='include'?'check':state==='exclude'?'eyeOff':nekoGenreIcon(g),17))
          }
          signal(b,state===mode)
          const action=state===mode?uiText('Quitar '):mode==='include'?uiText('Incluir '):uiText('Excluir ')
          b.title=action+uiText(g)
          label(b,uiText(g)+(state==='include'?uiText(' · incluido'):state==='exclude'?uiText(' · excluido'):''))
        }
      }
      for(const [key,name,glyph] of [['include',uiText('Incluir'),'check'],['exclude',uiText('Excluir'),'eyeOff']]){
        const button=btn('ne-mode',name,()=>{mode=key;drawGenres()},glyph,16)
        button.dataset.mode=key
        counts[key]={button,text:button.lastChild,name}
        modes.append(button)
      }
      for(const g of T.genres){
        const b=btn('ne-tag',uiText(g),event=>{
          const target=event.shiftKey?'exclude':mode
          const clear=list(draft[target]).includes(g)
          for(const key of ['include','exclude'])draft[key]=list(draft[key]).filter(x=>x!==g)
          if(!clear)draft[target].push(g)
          drawGenres();update()
        },nekoGenreIcon(g),17)
        b.dataset.genre=g
        genres.append(b)
      }
      drawGenres()
      const topics=el('details','ne-topics')
      const summary=el('summary')
      summary.append(icon('related',17),el('strong','',uiText('Temas')),el('span','ne-counter'),icon('down',15))
      const tags=el('div','ne-tags')
      tags.onkeydown=steer
      function topicsCount(){summary.querySelector('span').textContent=list(draft.themes).map(uiText).join(' · ')||uiText('Opcional')}
      for(const name of T.themes){
        const b=btn('ne-tag',uiText(name),()=>{
          const prev=list(draft.themes)
          draft.themes=prev.includes(name)?prev.filter(x=>x!==name):[...prev,name]
          signal(b,draft.themes.includes(name));topicsCount();update()
        })
        b.dataset.theme=name
        signal(b,list(draft.themes).includes(name));tags.append(b)
      }
      topicsCount()
      topics.open=!!draft.themes?.length
      topics.ontoggle=refresh
      topics.append(summary,tags)
      left.append(title,modes,genres,topics)
      function dropdown(name,set,k,sym){
        const slot=el('div','ne-select')
        function draw(focus){
          const opts=Object.entries({'':name,...set}).map(([value,label])=>({value,label}))
          const b=options(name,opts,draft[k]||'',v=>{draft[k]=v;draw(true);update()})
          b.prepend(icon(sym,16))
          label(b,name+' · '+b.textContent)
          if(draft[k])b.classList.add('applied')
          slot.replaceChildren(b)
          if(focus)b.focus({preventScroll:true})
        }
        draw();return slot
      }
      function field(k,name,placeholder){
        const input=el('input')
        input.type=k==='studio'?'text':'number'
        if(k==='studio'){
          input.maxLength=90;input.setAttribute('list','ne-studios')
        }else{
          const [min,max]=ranges[k]
          input.min=min;input.max=max;input.step=k==='score'?.1:1
        }
        label(input,name)
        input.placeholder=placeholder
        input.dataset.field=k
        input.value=draft[k]||''
        input.oninput=()=>{draft[k]=input.value;update()}
        input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();apply.click()}}
        inputs.push(input);return input
      }
      function pair(title,...elements){
        const wrap=el('div','ne-pair')
        const heading=el('strong','',title)
        const symbol={from:'year',minEpisodes:'episodes',maxMinutes:'clock',score:'fullStar',studio:'studio'}[elements[0].dataset.field]
        if(symbol)heading.prepend(icon(symbol,14))
        wrap.append(heading,...elements)
        return wrap
      }
      const studios=el('datalist');studios.id='ne-studios'
      for(const value of database().studios)studios.append(new Option(value))
      right.append(dropdown(uiText('Formato'),formats,'format','type'),dropdown(uiText('Estado'),airings,'air','status'),
        dropdown(uiText('Temporada'),seasons,'season','year'),dropdown(uiText('Ordenar por'),orders,'sort','sort'),
        pair(uiText('Año de estreno'),field('from',uiText('Año inicial'),uiText('Desde')),field('to',uiText('Año final'),uiText('Hasta'))),
        pair(uiText('Episodios'),field('minEpisodes',uiText('Mínimo de episodios'),uiText('Mín.')),field('maxEpisodes',uiText('Máximo de episodios'),uiText('Máx.'))),
        pair(uiText('Duración máxima'),field('maxMinutes',uiText('Minutos por episodio o película'),uiText('Minutos'))),
        pair(uiText('Nota mínima'),field('score',uiText('Nota sobre diez'),uiText('De 1 a 10'))),
        pair(uiText('Estudio'),field('studio',uiText('Estudio de animación'),uiText('Nombre'))),studios)
      const flags=el('div','ne-flags')
      for(const [key,name,sym] of [['saved',uiText('Mi lista'),'bookmark'],['unseen',uiText('Sin empezar'),'eyeOff']]){
        if(key==='unseen'&&!state.remember&&!state.rememberHL)continue
        const b=btn('ne-flag',name,()=>{draft[key]=!draft[key];signal(b,draft[key]);update()},sym,15)
        signal(b,!!draft[key]);flags.append(b)
      }
      right.append(flags)
      feedback.id='ne-preview'
      feedback.setAttribute('role','status')
      decades.onkeydown=steer
      if(database().decades.length){
        decades.append(el('span','',uiText('Década')))
        for(const year of database().decades){
          const b=btn('ne-era',String(year),()=>{
            const remove=b.getAttribute('aria-pressed')==='true'
            for(const [name,value] of [['from',year],['to',year+9]]){
              const input=inputs.find(field=>field.dataset.field===name)
              draft[name]=input.value=remove?'':String(value)
            }
            update()
          })
          b.dataset.decade=year
          b.title=uiText('Estrenos de ')+year+' a '+(year+9)
          decades.append(label(b,b.title))
        }
      }
      top.append(left,right)
      const reset=btn('ne-reset',uiText('Restablecer'),()=>{
        draft={};query.value='';drawPanel();refresh()
        panel.querySelector('.ne-reset')?.focus({preventScroll:true})
      },'refresh',15)
      bottom.append(reset,decades,feedback,cancel,apply)
      panel.append(top,bottom)
      query.onchange=()=>{if(draft)update()}
      update()
    }


    label(query,uiText('Buscar por título, alias, estudio o tema'))
    query.placeholder=uiText('Título, alias, estudio o tema…')
    quick.onkeydown=chosen.onkeydown=steer
    query.type='search';query.maxLength=120;query.autocomplete='off'
    query.spellcheck=false
    query.value=filters.title||''
    query.oninput=()=>{
      stop()
      say('')
      if(draft){draft.title=safe(query.value);query.onchange?.()}
      else if(!query.value&&filters.title)change({...filters,title:''})
    }
    query.onkeydown=e=>{
      if(!e.defaultPrevented&&!e.isComposing&&e.keyCode!==229&&e.key==='Escape'&&!draft&&!pending){
        e.preventDefault()
        query.value=''
        if(filters.title)change({...filters,title:''})
        else query.blur()
      }
    }
    const completion=api.autocomplete.bind(query,{
      local:true,anchor:form,disabled:()=>pending||!!draft,
      context:()=>{
        const f=clean({...effective(),title:'',sort:''})
        const matches=has(f)?database().predicate(f):null
        const scoped=base().scope?new Set(live.map(key)):null
        const accept=matches||scoped?item=>(!scoped||scoped.has(key(item)))&&(!matches||matches(item)):null
        return {live:extra,accept}
      },
      literal:(text,force)=>search(false,force),
      widen:text=>{
        if(base().scope)api.replaceScope({title:text})
        else change({title:text})
      },
      filter:()=>search(true)
    })
    form.onsubmit=e=>{e.preventDefault();completion.submit()}
    form.append(submit,query,erase,interpretButton)
    const line=el('div','ne-line')
    line.append(form)
    actions.append(save,clear)
    heading.append(count)
    if(phone){
      heading.append(toggle)
      host.append(line,quick)
    }else{
      line.append(toggle)
      heading.append(quick)
      host.append(line)
    }
    const tags=el('div','ne-summary')
    tags.append(chosen,actions)
    notice.setAttribute('role','status')
    count.setAttribute('role','status')
    panel.hidden=notice.hidden=count.hidden=true
    host.append(notice,panel,tags,controls,saved,meta)
    page.prepend(heading,host)
    const escape=e=>{
      if(e.key!=='Escape'||e.isComposing||e.keyCode===229||e.defaultPrevented||!api.foreground()||!draft&&!pending)return
      e.preventDefault()
      if(pending)stop()
      else{close();toggle.focus({preventScroll:true});refresh()}
    }
    document.addEventListener('keydown',escape)
    return {
      applyPhrase(text){
        query.value=text
        return search(true)
      },
      profileChanged(){
        data=null
        if(!state.assistantAI)stop()
        if(draft)return
        render()
        if(filters.saved||filters.unseen||filters.sort==='personal'||filters.score||filters.sort==='rating')project()
        else refresh()
      },
      get active(){return isActive()},
      get editing(){return !!draft||pending},
      update(rows,restore=false){
        live=rows;data=null
        if(restore){scope=base().scope;render()}
        else controls.hidden=isActive()||!controls.childElementCount
        if(isActive()){
          project()
          if(restore&&filters.title)more(filters.title)
        }
      },
      destroy(){
        completion.destroy()
        dead=true;stop();remote++
        document.removeEventListener('keydown',escape)
        clearTimeout(preview);cancelAnimationFrame(frame)
      }
    }
  }
  globalThis.NekoExplore=Object.freeze({lookupTitle,indexed:row=>catalog().get(key(row)),index:()=>[...catalog().values()],clean,restore,invalid,describe,engine,collect,interpret,combine,labels,remove,mount})
})()
