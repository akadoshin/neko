;(()=>{
  'use strict'

  const list=value=>Array.isArray(value)?value:[]
  const source=r=>r.source||'jk'
  const path=r=>source(r)+':'+r.slug
  const name=r=>String(r.title||'').normalize('NFKC').toLowerCase().replace(/[\s.-]+/gu,' ').trim()
  // Match the server's edition rules. A provider's numeric ID is only local
  // to that provider. A shared title keeps its original playback path.
  function same(a,b){
    if(!a?.slug||!b?.slug)return false
    if(source(a)===source(b))return a.slug===b.slug
    return !!a.year&&String(a.year)===String(b.year)&&!!a.title&&name(a)===name(b)&&
      (!a.presentation||!b.presentation||a.presentation===b.presentation)
  }
  function directory(items=[],crossSource=true){
    const paths=new Map(),editions=new Map()
    function add(item){
      if(!item?.slug)return
      paths.set(path(item),item)
      if(!crossSource||!item.year)return
      const id=item.year+'|'+name(item)
      if(!editions.has(id))editions.set(id,[])
      editions.get(id).push(item)
    }
    function find(item){
      return paths.get(path(item))||crossSource&&item.year&&editions.get(item.year+'|'+name(item))?.find(r=>same(item,r))
    }
    for(const r of items)add(r)
    return {add,find}
  }

  function eligible(item,safe){
    return !!item&&typeof item.title==='string'&&!!item.title.trim()&&
      ['jk','av','tio'].includes(source(item))&&typeof item.slug==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(item.slug)&&
      !item.private&&!item.privateVideo&&!item.local&&!item.offline&&!item.hidden&&!item.blocked&&!item.isAdult&&!item.adult&&
      !list(item.genres).some(g=>/^(?:adultos?|hentai|er[oó]tica|\+?18\+?)$/i.test(String(g).trim()))&&
      (safe?safe(item):globalThis.NekoTaste?.allowed?.(item)!==false)
  }
  const displayFields=['year','type','format','genres','themes','motifs','studio','runtime','total','status','reception','summary','poster','image']
  function fill(item,found,poster){
    if(!found||item===found||item.year&&found.year&&String(item.year)!==String(found.year))return item
    const out={...item}
    for(const key of displayFields){
      if((!out[key]||Array.isArray(out[key])&&!out[key].length)&&found[key])out[key]=found[key]
    }
    if(!out.poster&&poster&&source(item)!==source(found))out.poster=poster(found)
    return out
  }
  function enrich(item,catalog,poster){
    if(!eligible(item))return item
    const rows=list(catalog)
    const found=rows.find(r=>r?.slug===item.slug&&source(r)===source(item))||rows.find(r=>same(item,r))
    return eligible(found)?fill(item,found,poster):item
  }

  // An order-independent pair seed lets both screens deal the same catalog
  // without uploading the deck, either profile's history or their tastes.
  function hash(value,start=2166136261){
    let h=start
    for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619)
    h=Math.imul(h^(h>>>16),0x7feb352d)
    h=Math.imul(h^(h>>>15),0x846ca68b)
    return (h^(h>>>16))>>>0
  }
  const kind=r=>globalThis.NekoTaste?.format?.(r)||r.format||''
  const fits=(r,format)=>format==='all'||kind(r)===format
  const labels=r=>list(r.genres).filter(g=>typeof g==='string')
  function interests(items){
    const weights=new Map()
    let max=1
    for(const r of items){
      const weight=r.match?3:r.reserved?2:1
      for(const g of labels(r)){
        const value=(weights.get(g)||0)+weight
        weights.set(g,value)
        max=Math.max(max,value)
      }
    }
    return genres=>genres.reduce((n,g)=>n+(weights.get(g)||0)/max,0)/Math.sqrt(Math.max(genres.length,1))
  }

  // Cache only immutable features of the bundled explore index. Peer IDs,
  // decisions and scores depending on the shared list never enter this cache.
  const indexFeatures=new WeakMap()
  function features(item){
    if(indexFeatures.has(item))return indexFeatures.get(item)
    const key=path(item),genres=labels(item),format=kind(item)
    const root=globalThis.NekoTaste?.family?.(item)||name(item)
    const family=root.replace(/\s+(?:19\d\d|20\d\d|[2-9]|movie(?: \d+)?.*)$/,'')||root
    const sideStory=format==='special'||/^(?:ona|ova|special|especial)$/i.test(item.type)
    const sequel=/\b(?:(?:[2-9]|\d\d)(?:nd|rd|th)? season|season [2-9]|(?:part|parte) [2-9]|final season)\b/i.test(item.title)
    const rating=Number(item.reception?.score)
    const quality=rating>0&&rating<=10?Math.min(9,rating):6
    const base=quality-(sideStory?2:0)-(sequel?1.1:0)-(item.runtime?0:.35)
    const result={key,family,genres,base}
    if(item.indexed)indexFeatures.set(item,result)
    return result
  }

  const pageSize=12
  // Re-rank a bounded prefix for variety, so a franchise or studio cannot
  // crowd out comparable titles. Unselected editions stay in the pool.
  function deal(pool){
    const page=[],families=new Set(),studios=new Set(),genres=new Map()
    while(pool.length&&page.length<pageSize){
      let top=-Infinity,index=0
      for(let i=0;i<Math.min(pool.length,pageSize*4);i++){
        const entry=pool[i],{item,meta}=entry
        const repeated=meta.genres.reduce((n,g)=>n+(genres.get(g)||0),0)/Math.max(1,meta.genres.length)
        const score=entry.score-(families.has(meta.family)?10:0)-
          (item.studio&&studios.has(item.studio)?0.4:0)-.15*repeated
        if(score>top){top=score;index=i}
      }
      const [{item,meta}]=pool.splice(index,1)
      families.add(meta.family)
      studios.add(item.studio)
      for(const g of meta.genres)genres.set(g,(genres.get(g)||0)+1)
      page.push(item)
    }
    return page
  }

  function build({rows=[],sparks=[],blocked=[],seen=[],avoid=[],catalog=[],self='',peer='',safe,poster,
    format='all',round=0,day=Math.floor(Date.now()/86400000)}={}){
    // The caller's policy may depend on this device. Check it on every
    // displayed item and on any local row donating metadata to a list card.
    const local=list(catalog).filter(r=>eligible(r))
    const index=list(rows).length?directory(local):null
    const history=directory([...list(sparks),...list(blocked),...list(seen)])
    const avoided=new Set(list(avoid))
    const visible=item=>!history.find(item)&&(!avoided.size||list(item.genres).length>0&&
      !item.genres.some(g=>avoided.has(g)||avoided.has(globalThis.NekoTaste?.genre?.(g))))
    const listed=directory(),common=[],shared=[]
    for(const row of list(rows)){
      if(!row?.slug||listed.find(row))continue
      listed.add(row)
      if(!eligible(row,safe)||row.archived)continue
      const found=index.find(row)
      if(found&&safe&&!safe(found))continue
      const enriched=fill(row,found,poster)
      if(!eligible(enriched,safe))continue
      common.push(enriched)
      if(!row.match&&!row.vote&&visible(enriched)&&fits(enriched,format))shared.push(enriched)
    }
    const affinity=interests(common)
    const seed=hash([self,peer].sort().join('|')+'|'+day)
    const pool=[],firstYear=new Map()
    for(const item of local){
      if(item.archived||item.vote||item.match||globalThis.NekoTaste?.upcoming?.(item)||!fits(item,format))continue
      const meta=features(item)
      if(+item.year>0)firstYear.set(meta.family,Math.min(firstYear.get(meta.family)??Infinity,+item.year))
      const rotation=hash(meta.key,seed)/4294967296
      pool.push({item,meta,score:meta.base+Math.min(2,affinity(meta.genres))+3*rotation})
    }
    // Prefer an entry point when the catalog also holds later seasons.
    for(const row of pool)if(+row.item.year>firstYear.get(row.meta.family))row.score-=1.5
    pool.sort((a,b)=>b.score-a.score||(a.meta.key<b.meta.key?-1:a.meta.key>b.meta.key?1:0))
    // The bundled index is currently one provider. Skip constructing a
    // second index of normalized titles unless multiple sources are present.
    const mixed=local.some(item=>source(item)!==source(local[0]))
    const unique=directory([],mixed)
    const queue=pool.filter(({item})=>{
      if(unique.find(item))return false
      unique.add(item)
      return true
    })
    // Apply private decisions after assigning rounds. One friend's swipe
    // cannot shift a title onto the next page or reveal their choice.
    const start=Number.isSafeInteger(round)&&round>=0?round:0
    if(start*pageSize>=queue.length)return {shared,discover:[],nextRound:null}
    let discover=[],nextRound=null
    for(let page=0;queue.length;page++){
      const cards=deal(queue)
      if(page<start)continue
      const unseen=cards.filter(item=>!listed.find(item)&&visible(item)&&(!safe||safe(item)))
      if(!unseen.length)continue
      if(discover.length){nextRound=page;break}
      discover=unseen
    }
    return {shared,discover,nextRound}
  }

  globalThis.NekoMatchCatalog=Object.freeze({build,same,enrich})
})()
