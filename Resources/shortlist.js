;(()=>{
  'use strict'
  const T=NekoTaste
  const list=v=>Array.isArray(v)?v:[]
  const genres=row=>[...new Set(list(row.genres).map(T.genre).filter(Boolean))]
  const safe=row=>T.allowed(row)&&row.source!=='official'&&!row.hidden&&!T.upcoming(row)&&
    (!globalThis.NekoPlatforms||NekoPlatforms.safe(row))&&!T.privateMessage(row.title)&&
    !/\b(?:hentai|adultos?|porn[oó]|xxx|ecchi)\b|\+\s*18\b/i.test(row.title)
  const format={series:'Serie',movie:'Película'}
  const family=row=>T.family(row).replace(/\s+(?:movie|film|episode|vs|ova|gaiden)\b.*$/,'')||row.slug
  const done=item=>!item.dismissed&&!item.restart&&(item.completed===true||
    item.duration>0&&item.seconds>=Math.max(item.duration*.85,item.duration-12))
  function collect(api){
    const {radar,state,knowledge}=api
    const home=api.data()||{}
    const popular=list(home.top).map((r,i)=>({...r,homeRank:i+1}))
    const feed=['gallery','featured','latest','recent','ovas','donghua'].flatMap(field=>list(home[field]))
    const trending=state.ratingsOnline!==false?radar?.trends()||[]:[]
    const starters=globalThis.NekoHome?.suggestions?.()||globalThis.NekoStarters?.rows()||[]
    const rows=[],idx=T.createMatcher().index()
    const seen=new Set()
    const put=(raw,decorate)=>{
      if(!safe(raw))return
      const id=(raw.source||'jk')+':'+raw.slug
      if(seen.has(id))return
      seen.add(id)
      const card=decorate?knowledge?.decorate(raw)||raw:raw
      const row=state.ratingsOnline===false?card:radar?.decorate(card)||card
      if(!safe(row))return
      const at=idx.first(row)
      if(at<0){
        const value={...row,number:''}
        idx.put(value,rows.length)
        rows.push(value)
      }else{
        const old=rows[at]
        for(const k of ['homeRank','directoryRank','trendRank','reception','studio','year','runtime','type']){
          if(!old[k]&&row[k])old[k]=row[k]
        }
        for(const k of ['genres','themes'])if(!old[k]?.length&&row[k]?.length)old[k]=row[k]
      }
    }
    // El directorio conserva el formato y los géneros cuando la portada solo indica el episodio.
    for(const item of starters)put(item,false)
    for(const item of [...trending,...popular,...feed]){
      const id=(item?.source||'jk')+':'+item?.slug
      if(item?.homeRank||item?.trendRank)seen.delete(id)
      put(item,true)
    }
    if(state.learning!==false){
      if(state.remember!==false)for(const row of list(state.history).filter(done))put(row,true)
      for(const row of list(state.saved))put(row,true)
    }
    return rows
  }
  function rank(rows,data,state,mode='mix'){
    const context=T.createMatcher()
    const blocked=context.index(list(state.dislikes).filter(safe))
    const liked=context.index(data.likes.filter(safe))
    const learned=state.learning!==false
    const completed=context.index(learned&&state.remember!==false?list(state.history).filter(row=>safe(row)&&done(row)):[])
    const saved=context.index(learned?list(state.saved).filter(safe):[])
    const matchGenre=new Set(data.genres),avoid=new Set(data.avoid)
    const active=data.likes.filter(safe).slice(0,16)
    const anchors=active.map(row=>({row,genres:genres(row),themes:T.subjects(row)}))
    const excluded=context.index(),pool=[]
    for(const row of rows){
      if(!safe(row)||blocked.has(row)||liked.has(row)||excluded.has(row))continue
      excluded.put(row,pool.length)
      const g=genres(row),kind=T.format(row)
      if(avoid.size&&(!g.length||g.some(x=>avoid.has(x))))continue
      if(data.format!=='any'&&kind!==data.format)continue
      const hits=g.filter(x=>matchGenre.has(x))
      const trend=state.ratingsOnline!==false&&Number.isInteger(row.trendRank)&&row.trendRank>0&&row.trendRank<=24
      if(mode==='trends'&&!trend)continue
      if(mode==='popular'&&!row.homeRank&&!row.directoryRank)continue
      const topics=anchors.length?T.subjects(row):[]
      const watched=completed.has(row),bookmarked=saved.has(row)
      let affinity=0,reason=''
      for(const a of anchors){
        const sameGenre=g.filter(v=>a.genres.includes(v))
        const theme=topics.filter(v=>a.themes.includes(v))
        const studio=row.studio&&a.row.studio===row.studio
        const points=Math.min(3,sameGenre.length)*1.3+Math.min(2,theme.length)*2.3+(studio?2.4:0)
        if(points>affinity){
          affinity=points
          reason=theme[0]||sameGenre[0]||''
        }
      }
      if(mode==='related'&&affinity<3.6)continue
      const rank=Number(row.directoryRank)||0
      const popularity=rank?10/Math.sqrt(1+rank/22):0
      const publicScore=state.ratingsOnline!==false&&row.reception?.votes>0&&row.reception?.score>0?Math.min(2,row.reception.score/5):0
      const current=trend?6+(25-row.trendRank)/5:0
      const known=watched?13:bookmarked?4:0
      const match=hits.length?24+Math.min(3,hits.length-1)*4:0
      const coverage=hits.length/Math.max(1,g.length)
      const continuation=/(?:\d+(?:nd|th|rd) season|season [2-9]|season ii|part [2-9]|-hen\b|movie [2-9]|vs\. |final season|\b[2-9]$)/i.test(row.title)
      const score=match+coverage*7+known+affinity*(mode==='related'?3:1.18)+
        Math.max(popularity,row.homeRank?7/Math.sqrt(row.homeRank):0)+publicScore+current-
        (continuation?5:0)+(kind==='series'&&data.format==='any'?3.5:0)
      // Solo las posiciones actuales de Atlas se identifican como tendencia.
      const subtitle=watched?'Ya la viste':mode==='related'&&reason?reason:
        hits[0]||reason||(trend?'En tendencia':bookmarked?'En tu lista':g[0]||format[kind]||'Del catálogo')
      pool.push({item:row,score,hits,subtitle,trend,watched,kind,family:family(row)})
    }
    // Si se conocen coincidencias, no rellenar una petición concreta con otros géneros.
    const focused=matchGenre.size&&pool.some(r=>r.hits.length)&&mode==='mix'
    const eligible=focused?pool.filter(r=>r.hits.length):pool
    // Al descubrir una saga, favorecer la serie anterior a sus películas. Solo
    // comparar candidatas válidas de la misma familia, sin imponer un catálogo.
    if(data.format==='any'&&mode==='mix'){
      const firstYear=new Map()
      for(const r of eligible){
        const year=Number(r.item.year)
        if(r.kind==='series'&&year>0)firstYear.set(r.family,Math.min(firstYear.get(r.family)??Infinity,year))
      }
      for(const r of eligible){
        if(r.kind==='movie'&&!r.watched&&firstYear.get(r.family)<Number(r.item.year))r.score-=5
      }
    }
    return eligible.sort((a,b)=>b.score-a.score)
  }
  function choose(pool,seen=new Set(),count=5){
    const usedGenres=new Map(),usedFamilies=new Set(),result=[]
    const unseen=pool.filter(r=>!seen.has(r.family))
    if(!unseen.length)return []
    while(result.length<count){
      let winner,value=-Infinity
      for(const r of unseen){
        if(usedFamilies.has(r.family))continue
        const repeats=r.hits.length?Math.min(...r.hits.map(g=>usedGenres.get(g)||0)):0
        const extra=r.hits.length?(repeats?Math.max(-12,5-6*repeats):14):0
        const sameStudio=r.item.studio&&result.some(x=>x.item.studio===r.item.studio)
        const s=r.score+extra-(sameStudio?1.6:0)
        if(s>value){winner=r;value=s}
      }
      if(!winner)break
      const first=[...winner.hits].sort((a,b)=>(usedGenres.get(a)||0)-(usedGenres.get(b)||0))[0]
      if(first)usedGenres.set(first,1+(usedGenres.get(first)||0))
      usedFamilies.add(winner.family)
      result.push(first&&winner.hits.includes(winner.subtitle)?{...winner,subtitle:first}:winner)
    }
    return result
  }
  function surprise(rows,current,state){
    const banned=T.createMatcher().index(list(state.dislikes).filter(safe))
    const avoided=new Set(state.avoidGenres)
    const fits=row=>{
      if(!safe(row)||banned.has(row))return false
      const tags=genres(row)
      return !avoided.size||tags.length>0&&!tags.some(g=>avoided.has(g))
    }
    const choices=rows.filter(fits).filter(row=>!current||!T.same(row,current)&&family(row)!==family(current))
    const byFormat=choices.filter(row=>T.format(row)===state.preferredFormat)
    const preferred=byFormat.length>=2?byFormat:choices
    const focused=preferred.filter(row=>genres(row).some(g=>state.genres.includes(g)))
    return focused.length>=2?focused:preferred
  }
  globalThis.NekoShortlist=Object.freeze({collect,rank,choose,surprise,safe,genres,family})
})()
