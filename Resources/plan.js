;(() => {
  'use strict'
  const cache=new Map()
  const id=item=>(item.source||'jk')+':'+item.slug+':'+item.number
  const ttl=90000
  const language=ep=>nekoRoutes.trackFor?.(ep.source)||(['hl','ht'].includes(ep.source)?'SUB':nekoRoutes.language||'SUB')
  function prepare(item){
    const ready=[], tried=new Set(), requested=new Set(), used=new Set(), waiting=new Set()
    const created=Date.now(),initialTrack=language(item),initialPriority=nekoRoutes.priority
    const readyAt=new Map()
    function add(row){
      readyAt.set(id(row),Date.now())
      ready.push(row)
    }
    const format=item.presentation||Catalog.presentation?.(item)
    let pending=1, last=null
    function notify(){for(const wake of [...waiting])wake()}
    function offer(rows){
      for(const row of rows||[]){
        if(!row?.slug||String(row.number)!==String(item.number)||requested.has(id(row)))continue
        const source=row.source||'jk'
        requested.add(id(row))
        if(source==='jk'||source==='yt'||row.embeds&&row!==item){
          const resolved={...row,source}
          if(source==='yt'&&['Español','Latino'].includes(row.language))resolved.preferredLanguage='DUB'
          add(resolved)
          notify()
          continue
        }
        pending++
        Promise.resolve().then(()=>Catalog.episode(row.slug,row.number,source)).then(ep=>{
          if(ep?.embeds&&NekoRouting.sameEpisode(row,ep))add({...row,...ep})
        }).catch(()=>{}).finally(()=>{pending--;notify()})
      }
    }
    offer([item])
    Promise.resolve().then(()=>Catalog.backups(item,offer)).then(offer).catch(()=>{}).finally(()=>{pending--;notify()})
    function canonical(link){
      try{const url=new URL(link.url);url.hash='';return url.href}catch{return ''}
    }
    function rank(lang,strict){
      if(strict&&last){
        for(const entry of NekoRouting.entries(last.source,lang,last.embeds?.[lang]))used.add(lang+'|'+entry.url)
      }
      const options=ready.filter(ep=>!tried.has(id(ep)))
      const languages=strict?[lang]:[...new Set([lang,'SUB',...options.flatMap(r=>Object.keys(r.embeds||{}))])]
      const channels=options.filter(row=>row.source==='yt')
      for(const track of languages){
        const unique=options.map(ep=>{
          if(!used.size||!ep.embeds?.[track])return ep
          const links=ep.embeds[track].filter(link=>!!canonical(link)&&!used.has(track+'|'+canonical(link)))
          return {...ep,embeds:{...ep.embeds,[track]:links}}
        })
        const best=nekoRoutes.editions(unique,track,format)[0]
        if(best)return {...best,preferredLanguage:track}
        // The built-in channel may also offer the requested language. Only switch
        // tracks after checking every edition with the same episode number.
        const names=track==='SUB'?['Subtitulado']:track==='DUB'||track==='LAT'?['Latino','Español']:[]
        for(const ep of channels){
          const name=names.find(key=>ep.tracks?.[key]?.[Number(ep.number)-1])
          if(name)return {...ep,language:name,preferredLanguage:track}
          if(!ep.tracks&&ep.preferredLanguage===track)return ep
        }
      }
      if(!strict){
        return channels.find(ep=>!ep.tracks||ep.tracks[ep.language]?.[Number(ep.number)-1])
      }
    }
    function preferOther(lang,visited){
      if(!last?.embeds?.[lang]||!visited?.size)return false
      const blocked=new Set(NekoRouting.entries(last.source,lang,last.embeds[lang]).filter(entry=>visited.has(entry.key)).map(entry=>entry.url))
      if(!blocked.size)return false
      const left=ep=>({...ep,embeds:{...ep.embeds,[lang]:(ep.embeds?.[lang]||[]).filter(link=>{
        const url=canonical(link)
        return url&&!blocked.has(url)&&!used.has(lang+'|'+url)
      })}})
      const options=ready.filter(ep=>!tried.has(id(ep))||id(ep)===id(last)).map(ep=>ep.embeds?left(ep):ep)
      const best=nekoRoutes.editions(options,lang,format)[0]
      if(!best||id(best)===id(last))return false
      for(const url of blocked)used.add(lang+'|'+url)
      tried.delete(id(last))
      last=null
      return true
    }
    const canRetry=lang=>!!pending||!!rank(lang||'SUB',true)
    async function take(required=''){
      const priority=nekoRoutes.priority
      const grace=priority==='smooth'?110:priority==='quality'?950:480
      const start=Date.now(),limit=start+(tried.size?6000:14000)
      const track=required||language(item)
      let until=0
      while(true){
        const next=rank(track,!!required)
        const now=Date.now()
        if(next&&!until){
          const budget=!required&&next.preferredLanguage!==track?Math.max(1000,grace):
            nekoRoutes.fastStart(next,track)?110:grace
          const readySince=readyAt.get(id(next))
          const sameRequest=initialTrack===track&&initialPriority===priority
          const elapsed=sameRequest&&readySince!=null?Math.max(0,now-readySince):0
          until=now+Math.max(0,budget-elapsed)
        }
        if(!pending||now>=limit||next&&(tried.size||now>=until)){
          if(next){
            tried.add(id(next))
            last=next
          }
          return next||null
        }
        await new Promise(resolve=>{
          const wake=()=>{clearTimeout(timer);waiting.delete(wake);resolve()}
          const timer=setTimeout(wake,Math.max(0,Math.min(limit,until||limit)-now))
          waiting.add(wake)
        })
      }
    }
    // Read the verified episode pool without consuming the player's failover order.
    async function tvLinks(track,signal,activeURL){
      if(!track||!last||signal.aborted)return []
      const until=Date.now()+5500
      const links=()=>{
        const current=new Set(activeURL?[activeURL]:[])
        const choices=[]
        for(const ep of ready){
          if(!ep.embeds?.[track])continue
          for(const link of NekoRouting.entries(ep.source,track,ep.embeds[track])){
            if(!NekoRouting.preferredHost(link.host)||current.has(link.url)||nekoRoutes.rejected(link.key,ep))continue
            current.add(link.url)
            choices.push({...link,series:ep.slug,native:true})
          }
        }
        return choices.length?nekoRoutes.automatic(choices,item).slice(0,2):[]
      }
      while(pending&&!signal.aborted&&Date.now()<until&&!links().length){
        await new Promise(resolve=>{
          const wake=()=>{clearTimeout(timer);waiting.delete(wake);signal.removeEventListener('abort',wake);resolve()}
          const timer=setTimeout(wake,Math.max(1,until-Date.now()))
          waiting.add(wake)
          signal.addEventListener('abort',wake,{once:true})
        })
      }
      return signal.aborted?[]:links()
    }
    return {canRetry,preferOther,take,created,tvLinks}
  }
  function remove(key){
    const entry=cache.get(key)
    if(!entry)return
    clearTimeout(entry.timer)
    cache.delete(key)
    return entry
  }
  function clear(){
    for(const key of cache.keys())remove(key)
  }
  const enabled=NekoRouting.canPrefetch
  const fresh=(entry,item)=>entry&&NekoRouting.sameEpisode(entry.item,item)&&Date.now()-entry.plan.created<ttl
  function warm(item){
    if(!item?.number||!['jk','tio','av'].includes(item.source||'jk')||!['av','tio','yt'].some(key=>Catalog.adapters.has(key))||!enabled())return
    const key=id(item)
    if(fresh(cache.get(key),item))return
    remove(key)
    const plan=prepare(item)
    cache.set(key,{item,plan,timer:setTimeout(()=>remove(key),ttl)})
    if(cache.size>3)remove(cache.keys().next().value)
  }
  function open(item){
    const entry=remove(id(item))
    return enabled()&&fresh(entry,item)?entry.plan:prepare(item)
  }
  globalThis.addEventListener?.('pagehide',clear)
  globalThis.addEventListener?.('offline',clear)
  globalThis.addEventListener?.('neko-network-policy',clear)
  globalThis.document?.addEventListener?.('visibilitychange',()=>{if(document.hidden)clear()})
  globalThis.navigator?.connection?.addEventListener?.('change',clear)
  globalThis.NekoPlan={open,warm,clear}
})()
