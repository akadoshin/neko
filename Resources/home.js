;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste,S=NekoShortlist
  const rows=v=>Array.isArray(v)?v:[]
  const unique=values=>[...new Set(values.filter(Boolean))]
  const id=r=>(r.source||'jk')+':'+r.slug
  const usable=item=>S.safe(item)&&['jk','av','tio','yt'].includes(item.source||'jk')
  const fields=['featured','gallery','latest','recent','top','ovas','donghua']
  const catalog=home=>fields.flatMap(k=>rows(home[k]))
  const permitted=(state,row)=>usable(row)&&(!state.avoidGenres.length||S.genres(row).length>0&&
    !S.genres(row).some(g=>state.avoidGenres.includes(g)))
  // Only public editions from the index are shared across profiles. Session rows
  // are merged on each visit and never saved in the directory cache.
  const facts=new WeakMap()
  let directory
  function archive(){
    if(directory)return directory
    const entries=new Map()
    const add=(item,rank)=>{
      const key=id(item),previous=entries.get(key)
      if(previous||!usable(item))return
      const row=Object.freeze({...item,indexed:true,number:''})
      const tags=row.genres?.every(g=>T.genres.includes(g))?row.genres:S.genres(row)
      facts.set(row,{tags,topics:row.themes||[],rank})
      entries.set(key,row)
    }
    const source=globalThis.NekoExplore?.index()||globalThis.NekoExploreIndex?.rows()||[]
    for(const [i,row] of source.entries())add(row,i+1)
    for(const row of globalThis.NekoStarters?.rows()||[])add(row,row.directoryRank)
    indexFamilies(entries)
    return directory=entries
  }
  const tagsOf=r=>facts.get(r)?.tags||S.genres(r)
  const topicsOf=r=>facts.get(r)?.topics||T.subjects(r)
  function combine(row,base){
    if(!base||row.year&&base.year&&String(row.year)!==String(base.year))return row
    const kind=T.format(row),other=T.format(base)
    if(kind&&other&&kind!==other)return row
    const result={...row}
    for(const k of ['year','type','runtime','poster','image','studio','total','summary','trendRank','reception',
        'directoryRank','status','releaseSeason','aliases','indexed']){
      if(!result[k]&&base[k])result[k]=base[k]
    }
    for(const k of ['themes','genres'])if(base[k]?.length)result[k]=unique([...rows(row[k]),...base[k]])
    return result
  }
  function archiveFilter(home){
    const allowed=Array.isArray(home.directorySources)?new Set(home.directorySources):null
    const missing=new Set(rows(home.missing))
    return origin=>allowed?allowed.has(origin):!missing.has(origin)
  }
  function inventory(home,regional,starters,trends,decorate,recent=[]){
    const source=starters===undefined?archive():new Map(starters.filter(usable).map(r=>[id(r),r]))
    const byID=new Map(),missing=new Set(rows(home.missing))
    const available=archiveFilter(home)
    function put(item,flag){
      if(!usable(item)||missing.has(item.source||'jk'))return
      const key=id(item),old=byID.get(key)
      const row=old?combine(old,item):combine({...item,number:''},source.get(key))
      byID.set(key,{...row,[flag]:true})
    }
    for(const r of catalog(home))put(r,'onFeed')
    for(const r of regional)put(r,'regional')
    for(const r of trends)put(r,'onRadar')
    for(const r of recent)if(!source.has(id(r))||byID.has(id(r)))put(r,'inSession')
    const out=[...byID.values()].map(decorate).filter(usable)
    for(const [key,item] of source){
      if(byID.has(key))continue
      const origin=item.source||'jk'
      if(!available(origin))continue
      if(facts.has(item))out.push(item)
      else{
        const card=decorate({...item,indexed:true,number:''})
        if(usable(card))out.push(card)
      }
    }
    return out
  }
  // A stratified sample supplies the onboarding picker so the radar doesn’t need
  // to scan thousands of indexed aliases on every form edit.
  let preview
  function suggestions(){
    if(preview)return preview
    const result=new Map(),counts=new Map()
    for(const row of globalThis.NekoStarters?.rows()||[])result.set(id(row),row)
    for(const row of archive().values()){
      const format=T.format(row)
      if(!['series','movie'].includes(format))continue
      const groups=tagsOf(row).map(g=>g+'|'+format)
      if(groups.some(k=>(counts.get(k)||0)<(format==='series'?56:22))){
        for(const k of groups)counts.set(k,(counts.get(k)||0)+1)
        if(!result.has(id(row)))result.set(id(row),row)
      }
    }
    return preview=Object.freeze([...result.values()])
  }

  function signals(state,decorate){
    const allow=state.learning!==false
    const select=items=>rows(items).filter(usable).map(decorate).filter(r=>permitted(state,r))
    const profile={genres:state.genres,avoidGenres:state.avoidGenres,preferredFormat:state.preferredFormat,
      learning:allow,remember:allow&&state.remember!==false,ratingsOnline:state.ratingsOnline,
      likes:select(state.likes),dislikes:rows(state.dislikes).filter(T.allowed),
      saved:allow?select(state.saved):[],history:allow&&state.remember!==false?select(state.history):[]}
    return {profile,analysis:T.analyze(profile)}
  }
  const root=r=>S.family(r).replace(/\s+[2-9]$/,'')
    .replace(/\s+(?:first|second|third|fourth|fifth|sixth|final|\d+(?:st|nd|rd|th)) stage\b.*$/,'')
  const siblings=r=>facts.get(r)?.family||directory?.get(id(r))&&facts.get(directory.get(id(r)))?.family||root(r)
  // A sequel may use a first-season alias as its base title.
  // Grouping by family adds variety to Home. Routes and history retain the edition.
  function indexFamilies(entries){
    const compact=t=>t.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
    const later=[],targets=new Set(),names=new Map()
    for(const row of entries.values()){
      const fact=facts.get(row)
      fact.family=root(row)
      fact.part=sequel(row)
      if(fact.part&&T.format(row)==='series'){
        const key=compact(fact.family)
        if(key.length>=6){later.push([row,key]);targets.add(key)}
      }
    }
    for(const row of entries.values()){
      const fact=facts.get(row)
      if(fact.part||T.format(row)!=='series')continue
      for(const alias of rows(row.aliases)){
        const key=compact(alias)
        if(!targets.has(key))continue
        const current=names.get(key)
        if(!names.has(key))names.set(key,row)
        else if(current&&facts.get(current).family!==fact.family)names.set(key,null)
      }
    }
    for(const [row,key] of later){
      const base=names.get(key)
      if(base&&+base.year<=+row.year)facts.get(row).family=facts.get(base).family
    }
  }
  const readable=words=>words.slice(0,2).map(uiText).join(uiText(' y ')).toLowerCase()
  // This only reorders existing families that have already passed
  // the Home filters and the local NekoTaste assessment.
  function catalogLinks(state,profile,analysis){
    const graph=globalThis.NekoTypeahead?.graph
    if(!state.assistantAI||!profile.learning||!profile.ratingsOnline||!graph?.build)return null
    const result=new Map(),used=new Set()
    const blocked=new Set(profile.dislikes.map(siblings))
    for(const row of profile.history){
      if(row.dismissed||row.restart||row.leftAt&&!row.completed&&row.seconds<row.duration*.25)blocked.add(siblings(row))
    }
    for(const seed of analysis.seeds.slice(0,12)){
      const family=siblings(seed)
      if(!family||used.has(family)||blocked.has(family)||seed.title.length>52)continue
      const links=graph.related(seed)
      if(!links.length)continue
      used.add(family)
      for(const [n,neighbor] of links.slice(0,8).entries()){
        if(siblings(neighbor)===family||blocked.has(siblings(neighbor)))continue
        const key=id(neighbor)
        // Matches across seasons or signals do not accumulate.
        const bonus=2.8/(1+n*.28+(used.size-1)*.15)
        if((result.get(key)?.bonus||0)<bonus)result.set(key,{seed,neighbor,bonus})
      }
      if(used.size===6)break
    }
    return result
  }
  function affinity(row,analysis,profile){
    const item=row.item,genres=tagsOf(item),themes=topicsOf(item)
    const tags=unique([...profile.genres,...analysis.genres.map(g=>g.name)]).filter(g=>genres.includes(g))
    const shared=analysis.topics.filter(t=>themes.includes(t))
    const related=seed=>seed&&siblings(seed)!==siblings(item)&&seed.title!==item.title
    const reference=analysis.seeds.slice(0,12).filter(related).map(seed=>{
      const overlaps=tags.filter(g=>S.genres(seed).includes(g))
      const topic=T.subjects(seed).filter(t=>themes.includes(t))
      const studio=item.studio&&item.studio===seed.studio
      const score=overlaps.length+topic.length+Number(!!studio)*2
      return {seed,score,overlaps,topic,studio}
    }).sort((a,b)=>b.score-a.score)[0]
    let reason=row.reason,link=''
    if(related(row.catalogSeed)){
      link=row.catalogSeed.title
      reason=uiText('Afinidad con «')+link+'»'
    }else if(reference?.score>=2&&reference.seed.title.length<=52){
      const {seed,studio,overlaps,topic}=reference
      const subject=studio?uiText('Del mismo estudio que'):overlaps.length?uiText('Comparte ')+readable(overlaps)+uiText(' con'):uiText('También trata de ')+readable(topic)+uiText(', como')
      reason=subject+' «'+seed.title+'»'
      link=seed.title
    }else if(tags.length)reason=uiText('Por tu interés en ')+readable(tags)
    else if(shared.length)reason=uiText('Por tu interés en ')+readable(shared)
    return {...item,recommendationReason:reason,affinityTags:tags,affinityThemes:shared,affinitySeed:link}
  }
  function brief(item,genres,themes){
    const top=(labels,preferred,count)=>unique([...preferred.filter(s=>labels.includes(s)),...labels]).slice(0,count)
    return {title:item.title.slice(0,90).trim(),genres:top(S.genres(item),genres,5),themes:top(T.subjects(item),themes,4)}
  }
  // Closing an episode does not mark an unfinished season as complete.
  function unfinished(profile){
    const seen=new Set(),active=new Set()
    for(const r of profile.history){
      if(seen.has(id(r))||T.format(r)==='movie'||!(r.completed||r.seconds>=2))continue
      seen.add(id(r))
      const done=r.completed||r.duration>0&&r.seconds>=Math.max(r.duration-12,r.duration*.85)
      if(!done||r.next||Number(r.total)>Number(r.number))active.add(siblings(r))
    }
    return active
  }
  const sequel=r=>{
    const {season,part}=NekoPlatforms.name(r.title)
    return season>1||part>1||/\b(?:movie|pel[ií]cula|film|parte?|chapter|vol\.?)\s*(?:[2-9]\d*|ii+|iv)\b|\b(?:second|third|fourth|fifth|sixth|final)\s+(?:season|stage)\b/i.test(r.title)
  }
  function strongest(rows,analysis,profile){
    if(profile.genres.length||analysis.seeds.length<2)return []
    const support=new Map(),coverage=new Map()
    for(const r of rows)for(const label of tagsOf(r))coverage.set(label,(coverage.get(label)||0)+1)
    for(const r of analysis.seeds)for(const label of S.genres(r))support.set(label,(support.get(label)||0)+1)
    const evidence=analysis.genres.filter(({name})=>coverage.has(name)&&support.get(name)>=2&&!analysis.cooled.includes(name))
      .map(({name,weight})=>({name,score:weight*Math.log(1+rows.length/coverage.get(name))}))
      .sort((a,b)=>b.score-a.score)
    return evidence.filter(t=>t.score>=evidence[0].score*.8).slice(0,2).map(r=>r.name)
  }
  // Balance the top spots without applying the chat card limit to
  // the entire section. Other families remain available for rows.
  function arrange(pool,profile,core,scope,previous,links,cooled){
    const preferred=r=>profile.preferredFormat!=='any'&&T.format(r)===profile.preferredFormat
    const wanted=scope?[scope]:profile.genres.length?profile.genres:core
    const best=new Map()
    for(const row of pool){
      const r=row.item
      const cached=facts.get(r)
      const family=siblings(r)
      const part=cached?cached.part??=sequel(r):sequel(r)
      const rank=cached?.rank||r.directoryRank
      const score=Number(r.reception?.score)||0
      const rating=score>0?Math.min(3,Math.max(-3,(score-7)*1.6)):0
      const central=core.some(g=>row.tags.includes(g))
      const episodes=T.format(r)==='series'
      const priority=row.score+rating+(rank?2.1/Math.sqrt(1+rank/140):0)+
        (r.onFeed?1:0)+(r.regional?0.8:0)+(central?5:0)+(episodes?0.9:0)-
        (part?9:0)-(T.format(r)==='special'?4:0)
      if(!best.has(family)||best.get(family).priority<priority)best.set(family,{...row,family,priority,part})
    }
    if(links?.size)for(const row of best.values()){
      const hit=links.get(id(row.item))
      if(!hit||row.tags.some(g=>cooled.includes(g))||
          Number(row.item.year)!==Number(hit.neighbor.year)||T.format(row.item)!==T.format(hit.neighbor))continue
      row.priority+=hit.bonus
      row.catalogSeed=hit.seed
    }
    const ordered=[...best.values()].sort((a,b)=>b.priority-a.priority)
    const rest=previous.size?ordered.filter(r=>!previous.has(r.family)):[]
    const head=rest.length?rest:ordered
    const draft=head.slice(0,80)
    for(const g of wanted){
      const hit=head.find(x=>x.tags.includes(g)&&!x.part)
      if(hit&&!draft.includes(hit))draft.push(hit)
    }
    const front=[],covered=new Set(),studios=new Set()
    for(let i=0;i<24&&draft.length;i++){
      let top=-Infinity,at=0
      for(let j=0;j<draft.length;j++){
        const row=draft[j]
        const extra=row.tags.some(g=>wanted.includes(g)&&!covered.has(g))
        const value=row.priority+(extra&&i?8:0)-(studios.has(row.studio)?2:0)
        if(value>top){top=value;at=j}
      }
      const [row]=draft.splice(at,1)
      front.push(row)
      row.tags.forEach(g=>covered.add(g))
      if(row.studio)studios.add(row.studio)
    }
    const ranked=unique([...front,...head,...ordered])
    const primary=head.filter(row=>preferred(row.item))
    let basis=ranked.filter(row=>!row.part&&(!primary.length||preferred(row.item)))
    if(!basis.length)basis=primary.length?primary:ranked
    const focused=scope?[]:basis.filter(r=>core.some(g=>r.tags.includes(g)))
    let choices=focused.length>=2?focused:basis
    if(previous.size){
      const fresh=choices.filter(r=>!previous.has(r.family))
      choices=fresh.length?fresh:primary.length?primary:head
    }
    return {ranked,choices:choices.slice(0,16),preferred:primary.map(r=>r.item)}
  }
  function prepare({state,home,excludeItem,regional=[],trends=[],recent=[],decorate=r=>r,starters,scope='',previous=new Set()}){
    state={genres:[],avoidGenres:[],preferredFormat:'any',...state}
    const enrich=r=>decorate(starters===undefined?combine(r,archive().get(id(r))):r)
    const {profile,analysis}=signals(state,enrich)
    const excluded=T.createMatcher().index(profile.dislikes)
    const barred=new Set(profile.dislikes.map(siblings))
    const pending=unfinished(profile)
    const visible=r=>!excludeItem?.(r)&&!excluded.has(r)&&!barred.has(siblings(r))&&
      (!profile.avoidGenres.length||permitted(state,enrich(r)))
    const available=!!(analysis.genres.length||analysis.topics.length||analysis.studios.length||profile.preferredFormat!=='any')
    const cold=()=>{
      const seen=T.createMatcher().index(),slides=[]
      const from=rows(home.featured).length?home.featured:home.localOnly?suggestions():home.latest
      for(const r of rows(from)){
        if(!r?.title||!r.slug||r.hidden||r.source==='official'||T.upcoming(r)||!visible(r)||seen.has(r))continue
        if(available&&pending.has(siblings(r)))continue
        seen.put(r,slides.length)
        slides.push(r)
        if(slides.length===6)break
      }
      return {slides,items:[],modes:[],scope:'',personal:false,available,visible}
    }
    if(!available)return cold()
    const inventoryRows=inventory(home,regional,starters,state.ratingsOnline?trends:[],decorate,profile.learning?recent:[])
    const valid=inventoryRows.filter(r=>{
      const tags=tagsOf(r)
      if(profile.avoidGenres.length&&(!tags.length||tags.some(g=>profile.avoidGenres.includes(g))))return false
      if(!barred.size&&!pending.size)return true
      const root=siblings(r)
      return !barred.has(root)&&!pending.has(root)
    })
    const core=strongest(valid,analysis,profile)
    const requested=unique(profile.genres).filter(g=>T.genres.includes(g)&&!profile.avoidGenres.includes(g))
    const interests=unique([...requested,...core,...analysis.genres.map(g=>g.name)])
      .filter(g=>!analysis.cooled.includes(g))
    // Less common genres can still appear even if they miss the top spots.
    const eligible=T.homePool(valid,profile,facts)
    const counts=new Map()
    for(const row of eligible)for(const g of row.tags)counts.set(g,(counts.get(g)||0)+1)
    const modes=interests.filter(g=>counts.has(g))
    if(!modes.includes(scope))scope=''
    const active=scope?[scope]:requested
    const pool=active.length?eligible.filter(r=>r.tags.some(g=>active.includes(g))):eligible
    if(!pool.length)return cold()
    const sorted=arrange(pool,profile,core,scope,previous,catalogLinks(state,profile,analysis),analysis.cooled)
    const items=sorted.ranked.map(row=>row.item),choices=sorted.choices.map(row=>row.item)
    const metadata=new Map(sorted.ranked.map(row=>[row.item,row]))
    const card=item=>{
      const row=metadata.get(item)
      return row.view??=affinity(row,analysis,profile)
    }
    const genres=unique([scope,...modes])
    const topics=analysis.topics.slice(0,5)
    const input=state.assistantAI&&choices.length?{genres,themes:topics,format:profile.preferredFormat,
      seeds:analysis.seeds.slice(0,4).map(r=>brief(r,genres,topics)),
      choices:choices.map((r,i)=>({...brief(r,genres,topics),id:i+1,format:T.format(r),year:String(r.year||'')}))}:null
    return {items,choices,input,scope,visible,preferred:sorted.preferred,personal:true,available,
      modes,genres,topics,counts,requested,card,previous}
  }
  // The model suggests references, never routes. Check the theme against all three entries
  // before reserving them. The local fallback looks for overlaps in the same eligible pool.
  function triptych(plan,first,proposal){
    const {items,choices,card}=plan
    if(items.length<14)return null
    const labels=r=>unique([...topicsOf(r),...tagsOf(r)])
    function resolve(group,title){
      const common=labels(group[0]).filter(t=>group.slice(1).every(r=>labels(r).includes(t)))
      if(!common.length)return null
      const genre=common.filter(t=>T.genres.includes(t))
      const subject=common.filter(t=>!T.genres.includes(t))
      const words=unique([...plan.topics.filter(t=>common.includes(t)),...subject,...genre]).slice(0,2)
      const filter={include:genre.slice(0,2),themes:subject.slice(0,1),sort:'personal'}
      if(plan.scope&&!filter.include.includes(plan.scope))filter.include.unshift(plan.scope)
      const subjectLine=words.map(uiText).join(' · ')
      const localTitle=words.length===2?uiText(words[0])+uiText(' y ')+uiText(words[1]).toLowerCase():uiText('Tres historias de ')+uiText(words[0]).toLowerCase()
      return {title:title||localTitle,engine:title?'apple':'local',subject:subjectLine,
        cards:group.map(card),filter,group}
    }
    if(proposal&&typeof proposal.title==='string'){
      const title=proposal.title.trim()
      const ids=rows(proposal.picks)
      if(title.length>=3&&title.length<=48&&!/[<>{}\r\n\u0000-\u001f]|https?:|www\./i.test(title)&&
          ids.length===3&&new Set(ids).size===3&&ids.every(n=>Number.isSafeInteger(n)&&n>0&&n<=choices.length&&choices[n-1]!==first)){
        const curated=resolve(ids.map(n=>choices[n-1]),title)
        if(curated)return curated
      }
    }
    const candidates=items.slice(0,48).filter(r=>r!==first)
    const groups=new Map()
    for(const item of candidates){
      const all=labels(item)
      for(let i=0;i<all.length;i++){
        for(const other of ['',...all.slice(i+1)]){
          const key=[all[i],other].sort().join('|')
          if(!groups.has(key))groups.set(key,[])
          const group=groups.get(key)
          if(group.length<3)group.push(item)
        }
      }
    }
    let best,score=-Infinity
    for(const [key,group] of groups){
      if(group.length!==3)continue
      const words=key.split('|').filter(Boolean)
      const value=words.length*24+words.filter(w=>plan.genres.includes(w)||plan.topics.includes(w)).length*5-
        group.reduce((sum,r)=>sum+candidates.indexOf(r),0)
      if(value>score){best=group;score=value}
    }
    return best?resolve(best):null
  }
  function compose(plan,result){
    if(!plan.personal)return {...plan,shelves:[],engine:'starter'}
    const {items,choices,preferred,scope,card}=plan
    const allowed=n=>Number.isSafeInteger(n)&&n>0&&n<=choices.length
    const lead=result?.lead
    const selected=result?.status==='ok'&&plan.input&&allowed(lead)&&
      (!preferred.length||preferred.includes(choices[lead-1]))?
      unique([lead,...rows(result.picks).filter(allowed)]).slice(0,6).map(i=>choices[i-1]):[]
    const engine=selected.length?'apple':'local'
    const order=unique([...selected,...items])
    const first=selected[0]||choices[0]
    const focus=selected.length&&[...tagsOf(first),...topicsOf(first)].includes(result.focus)&&
      [...plan.genres,...plan.topics].includes(result.focus)?result.focus:''
    const count=Math.min(5,Math.ceil(choices.length/2),Math.max(1,Math.floor(items.length/5)))
    const collection=triptych(plan,first,engine==='apple'&&result.collection)
    const reserved=new Set(collection?.group)
    const front=unique([first,...selected.slice(1,5),...choices]).filter(r=>!reserved.has(r)).slice(0,count)
    const slides=front.map(r=>({...card(r),modelPick:selected.includes(r),number:''}))
    const remaining=new Set(order.filter(r=>!front.includes(r)&&!reserved.has(r)))
    const shelves=[]
    function take(key,title,glyph,accept,limit=16,min=5,filter,sort){
      const cards=[]
      for(const r of remaining)if(accept(r)){
        cards.push(r)
        if(!sort&&cards.length===limit)break
      }
      if(cards.length<min)return
      if(sort){
        const seen=item=>Number(plan.previous.has(siblings(item)))
        cards.sort((a,b)=>seen(a)-seen(b)||sort(a,b))
        cards.length=Math.min(cards.length,limit)
      }
      for(const r of cards)remaining.delete(r)
      const lane={key,title,glyph,cards:cards.map(card),filter}
      shelves.push(lane)
      return lane
    }
    const genres=scope?[scope]:plan.requested.filter(g=>plan.modes.includes(g))
    const base=genres.length?{include:genres,match:'any'}:{}
    const chosen=scope?uiText('Más de ')+uiText(scope).toLowerCase():uiText('Elegidos para ti')
    take('picks',chosen,'glint',()=>true,16,1,{...base,sort:'personal'})
    // Reserve less common categories first. Their display order follows the profile.
    if(!scope){
      const groups=genres.length>1?genres:!genres.length?plan.modes.slice(0,3):[]
      const grouped=[]
      for(const g of [...groups].sort((a,b)=>plan.counts.get(a)-plan.counts.get(b))){
        const lane=take('interest-'+g,uiText('Más de ')+uiText(g).toLowerCase(),'genre',r=>tagsOf(r).includes(g),16,4,{include:[g],sort:'personal'})
        if(lane)grouped.push(lane)
      }
      const rank=lane=>groups.indexOf(lane.filter.include[0])
      grouped.sort((a,b)=>rank(a)-rank(b))
      if(grouped.length)shelves.splice(1,grouped.length,...grouped)
    }
    // Find overlaps among the entries left after reserving each genre.
    const pairPool=unique([scope,...plan.requested,...plan.modes]).slice(0,8)
    if(pairPool.length>1&&remaining.size>50){
      const matches=new Map()
      for(const r of [...remaining].slice(0,180)){
        const present=pairPool.filter(g=>tagsOf(r).includes(g))
        for(const [i,a] of present.entries())for(const b of present.slice(i+1)){
          if(scope&&a!==scope)continue
          const name=uiText(a)+uiText(' y ')+uiText(b).toLowerCase()
          const pair=matches.get(name)||{name,include:[a,b],total:0}
          pair.total++
          matches.set(name,pair)
        }
      }
      const pair=[...matches.values()].filter(p=>p.total>=8&&p.name!==collection?.title).sort((a,b)=>b.total-a.total)[0]
      if(pair){
        const lane=take('blend',pair.name,'shuffle',r=>pair.include.every(g=>tagsOf(r).includes(g)),14,8,
          {include:pair.include,sort:'personal'})
        if(lane)shelves.splice(1,0,...shelves.splice(-1))
      }
    }
    if(shelves.length<8){
      const seeds=new Map()
      for(const r of [...remaining].slice(0,72)){
        const seed=card(r).affinitySeed
        if(seed)seeds.set(seed,(seeds.get(seed)||0)+1)
      }
      const seed=[...seeds].sort((a,b)=>b[1]-a[1])[0]?.[0]
      if(seed&&seeds.get(seed)>=5)take('seed',uiText('En la línea de «')+seed+'»','related',r=>card(r).affinitySeed===seed)
    }
    const genreOnly=scope||genres.length===1
    const room=()=>shelves.length<(genreOnly?9:8)+Number(shelves.some(s=>s.key==='blend'))
    const score=r=>Number(r.reception?.score)||0
    const series=r=>T.format(r)==='series'
    const recent=new Date().getFullYear()-2
    if(room())take('rating',uiText('Entre las mejor valoradas'),'fullStar',r=>score(r)>=7.5,18,5,
      {...base,sort:'rating',score:7.5},(a,b)=>score(b)-score(a))
    if(room())take('short',uiText('Series de hasta 13 episodios'),'episodes',r=>series(r)&&r.total>0&&r.total<=13&&r.type!=='ONA',18,5,
      {...base,format:'series',maxEpisodes:13,sort:'personal'})
    if(room())take('recent',uiText('De los últimos tres años'),'year',r=>Number(r.year)>=recent,16,5,
      {...base,from:recent,sort:'yearDesc'})
    if(room())take('cinema',uiText('Cine para ti'),'cinema',r=>T.format(r)==='movie',16,5,
      {...base,format:'movie',sort:'personal'})
    if(room())take('classic',uiText('Antes de 2010'),'year',r=>Number(r.year)>0&&Number(r.year)<2010,16,5,
      {...base,to:2009,sort:'personal'})
    const complements=unique([focus,...plan.genres,...plan.topics])
    for(const word of complements){
      if(!room())break
      if(genres.includes(word))continue
      const genre=T.genres.includes(word)
      if(genre&&!scope&&genres.length>1)continue
      const test=r=>(genre?tagsOf(r):topicsOf(r)).includes(word)
      const phrase=genre?uiText('También de '):uiText('Historias de ')
      take('also-'+word,phrase+uiText(word).toLowerCase(),genre?'genre':'deck',test,16,6,
        {...(genre?{include:unique([...genres,word])}:{...base,themes:[word]}),sort:'personal'})
    }
    if(room())take('series',uiText('Más series para descubrir'),'deck',series,22,5)
    if(room())take('other',uiText('Otras historias para ti'),'compass',()=>true,22,4)
    const shown=new Set([...slides,...reserved,...shelves.flatMap(s=>s.cards)].map(siblings))
    return {...plan,slides,shelves,engine,focus,selected,shown,collection}
  }

  // Keep six plans in memory per session. Each key includes the profile and its exact batch.
  function scheduler(send){
    const cache=new Map()
    let task,epoch=0
    function stop(){
      epoch++
      if(task)send('stop').catch(()=>{})
      task=null
    }
    function read(key){
      const hit=cache.get(key)
      if(!hit||hit.expires<=Date.now()){cache.delete(key);return null}
      return hit.value
    }
    function request(key,input){
      const previous=read(key)
      if(previous)return Promise.resolve(previous)
      if(task?.key===key)return task.promise
      stop()
      const turn=epoch
      const promise=send(input).then(raw=>JSON.parse(raw)).catch(()=>null).then(value=>{
        if(epoch!==turn)return null
        task=null
        const accepted=value?.status==='ok'&&Number.isInteger(value.lead)&&value.lead>0&&value.lead<=input.choices.length
        const decision=accepted?{status:'ok',lead:value.lead,picks:rows(value.picks).slice(0,6),focus:value.focus,collection:value.collection}:{status:'unavailable'}
        if(value?.status==='cancelled')return null
        if(cache.size>=6)cache.delete(cache.keys().next().value)
        cache.set(key,{value:decision,expires:Date.now()+(accepted?1800000:60000)})
        return decision
      })
      task={key,promise}
      return promise
    }
    return {request,read,stop,clear(){stop();cache.clear()}}
  }
  let orderedArchive
  function localRanking(home,visible,source){
    const available=archiveFilter(home)
    const families=new Set(),result=[]
    const ordered=entries=>[...entries].filter(row=>{
      const score=Number(row.reception?.score)
      return score>0&&score<=10&&(facts.has(row)||usable(row))
    }).sort((a,b)=>b.reception.score-a.reception.score||(Number(a.year)||Infinity)-(Number(b.year)||Infinity))
    // Only the order of public entries persists. Filters belong to the active profile.
    const candidates=source?ordered(source):(orderedArchive??=ordered(archive().values()))
    for(const row of candidates){
      const origin=row.source||'jk'
      if(!available(origin)||T.upcoming(row)||!(origin==='jk'||row.poster||row.image))continue
      const family=siblings(row)
      if(families.has(family)||!visible(row))continue
      families.add(family)
      result.push(row)
      if(result.length===10)break
    }
    return result
  }
  globalThis.NekoHome=Object.freeze({catalog,prepare,compose,scheduler,signals,inventory,suggestions,localRanking,
    describe:r=>combine(r,archive().get(id(r)))})
})()
