;(() => {
  'use strict'
  const id=row=>[row.source||'jk',row.slug,String(row.number)].join(':')
  const prefs=row=>[nekoRoutes.priority,nekoRoutes.trackFor(row.source||'jk')].join('/')
  const valid=row=>/^[a-z0-9._-]+$/i.test(row.slug)&&/[a-z0-9]/i.test(row.slug)&&/^\d+(\.\d+)?$/.test(String(row.number))
  // Published runtime in minutes. History records observed seconds
  // and may describe the very file we need to reject.
  function bounds(row,owner=row){
    const minutes=ep=>Catalog.runtimeMinutes?.(ep?.runtime)||Catalog.runtimeMinutes?.(ep?.duration)||0
    const lookup=ep=>globalThis.NekoExplore?.indexed?.(ep)
    const expected=minutes(owner)||minutes(lookup(owner))||minutes(row)||(owner!==row?minutes(lookup(row)):0)
    const kind=owner.presentation||Catalog.presentation?.(owner)
    const split=kind==='parts'||!Number.isInteger(Number(row.number))
    // Intros and credits vary by edition. Reject only large discrepancies
    // and avoid imposing a published runtime cap on specials.
    const floor=!split&&expected>0?Math.min(900,Math.floor(expected*30)):0
    // Unknown duration is not proof of a short. Require more than a
    // typical ad break unless the catalog actually indicates a short.
    return {minDuration:floor||(split?60:120),maxDuration:36000}
  }
  function wrong(media,limits){
    if(globalThis.NekoMediaCheck)return NekoMediaCheck.mismatch(media,limits.minDuration,limits.maxDuration)
    const d=media?.duration
    return media?.readyState>=1&&Number.isFinite(d)&&d>0&&(d<limits.minDuration||d>limits.maxDuration)
  }
  function measured(media,limits){
    return media?.readyState>=1&&Number.isFinite(media.duration)&&media.duration>0&&
      !media.error&&!media.ended&&!wrong(media,limits)
  }
  function choose(doc,limits){
    if(globalThis.NekoMediaCheck)return NekoMediaCheck.choose(doc,limits.minDuration,limits.maxDuration)
    return doc.querySelector('video.dplayer-video-current,video.vjs-tech')||doc.querySelector('video')
  }
  function wrongEpisode(doc,row){
    try{
      const url=new URL(doc.URL)
      const path=url.pathname.match(/^\/([^/]+)\/(\d+(?:\.\d+)?)\/?$/)
      return url.hostname==='jkanime.net'&&!!path&&(path[1]!==row.slug||Number(path[2])!==Number(row.number))
    }catch{return false}
  }
  const access=frame=>{try{return frame.contentDocument}catch{return null}}
  // WebKit may keep isConnected true for a video whose document is
  // no longer in the iframe. Verify the full chain before promoting it.
  function attached(t){
    if(!t?.frame.isConnected)return false
    if(!t.media)return true
    if(!t.media.isConnected||t.media.error||t.media.ended)return false
    let doc=t.media.ownerDocument
    for(let depth=0;doc&&depth<=4;depth++){
      const frame=doc.defaultView?.frameElement
      if(!frame?.isConnected||access(frame)!==doc)return false
      if(frame===t.frame)return true
      doc=frame.ownerDocument
    }
    return false
  }
  const allowed=NekoRouting.canPrefetch
  const enough=seconds=>seconds>=2*(globalThis.nekoPlaybackSpeed?.()||1)
  function silence(media){
    if(!media.muted)media.muted=true
    if(!media.paused)media.pause()
  }
  // Keep the connected iframe under its current parent on activation or WebKit will reload it.
  function conceal({host,stage,frame}){
    host.inert=true
    host.className='neko-reserve'
    host.setAttribute('aria-hidden','true')
    stage.className='neko-stage'
    frame.className='neko-buffer'
    frame.dataset.nekoStandby=''
    for(const n of Array.from(stage.children))if(n!==frame)n.remove()
  }
  function display({host,stage,frame}){
    host.inert=false
    host.className='playerHost instant'
    host.removeAttribute('aria-hidden')
    stage.className='np-player'
    frame.className='np-episode'
    delete frame.dataset.nekoStandby
  }
  // Preloading and playback share the same candidates and quality rules.
  function servers(doc){
    const language=doc?.querySelector('#deflang')
    const unique=new Map()
    const rank=b=>Number(b.classList.contains('mode_normal'))*2+Number(b.classList.contains('active'))
    for(const button of doc?.querySelectorAll('.servers')||[]){
      if(language?.value&&Array.from(button.classList).some(c=>c.startsWith('lg_'))&&!button.classList.contains('lg_'+language.value))continue
      const name=button.textContent.trim().toLowerCase(),before=unique.get(name)
      if(name&&(!before||rank(button)>rank(before)))unique.set(name,button)
    }
    return {language,servers:[...unique.values()]}
  }
  const candidates=(row,{language,servers})=>servers.map(button=>({
    series:row.slug,key:NekoRouting.key('jk',language?.value||'1',button.textContent.trim()),
    native:button.classList.contains('mode_normal'),active:button.classList.contains('active'),click:()=>button.click()
  }))
  function stage(s,container,{active,guard,abandon,ready,clear}){
    let poll
    s.events.signal.addEventListener('abort',()=>clearTimeout(poll),{once:true})
    const host=document.createElement('div'),panel=document.createElement('section'),frame=document.createElement('iframe')
    const t=s.transport={host,stage:panel,frame}
    frame.allow="autoplay 'none'"
    frame.tabIndex=-1
    panel.append(frame)
    host.append(panel)
    conceal(t)
    container.append(host)
    let ranked=false,started=Date.now(),previous=null
    const positioned=new WeakMap()
    function mediaIn(doc){
      let child=doc.querySelector('#video_box iframe.player_conte, #video_box iframe')
      for(let depth=0;child&&depth<4;depth++){
        const page=access(child)
        if(!page)return undefined
        const media=choose(page,s.limits)
        if(media)return media
        child=page.querySelector('iframe[src]:not([src="about:blank"]):not([hidden])')
      }
      return null
    }
    function switchTo(next,doc){
      const media=t.media||mediaIn(doc)
      previous=media?{media,src:media.currentSrc}:null
      t.key=next.key
      t.switching=true
      t.media=null
      started=Date.now()
      next.click()
      poll=setTimeout(probe,170)
    }
    const alternate=doc=>{
      clearTimeout(poll)
      if(t.key)s.failed.add(t.key)
      const next=s.failed.size<=1&&nekoRoutes.replacement(candidates(s.current,servers(doc)),s.failed,false,s.current)
      if(!next){abandon(s);return}
      switchTo(next,doc)
    }
    const probe=()=>{
      if(!active()||s.transport!==t)return
      clearTimeout(poll)
      if(!s.download&&(!allowed()||s.prefs!==prefs(s.row))){clear();return}
      const doc=access(frame)
      if(doc?.readyState!=='loading'&&doc?.querySelector('#video_box')){
        if(wrongEpisode(doc,s.current)){abandon(s);return}
        if(!ranked){
          const available=servers(doc)
          const lang=available.language?.selectedOptions[0]
          if(lang&&lang.value!=='1'&&!/sub[.t]/i.test(lang.text)){abandon(s);return}
          const rows=candidates(s.current,available)
          const best=nekoRoutes.automatic(rows,s.current)[0]
          if(!best&&rows.some(row=>row.active&&nekoRoutes.rejected(row.key,s.current))){abandon(s);return}
          if(best){
            ranked=true
            started=Date.now()
            t.key=best.key
            if(!best.active){switchTo(best,doc);return}
          }
        }
        const media=mediaIn(doc)
        if(media===undefined&&!t.switching){abandon(s);return}
        // A server button can change before its iframe is replaced. Do not
        // promote the old movie or attribute its runtime to the new route.
        if(media&&(previous?.media!==media||previous.src!==media.currentSrc)){
          previous=null
          t.switching=false
          if(t.media!==media){
            t.media=media
            guard(s,media)
            media.preload=s.download?'metadata':'auto'
          }
          if(wrong(media,s.limits)){
            if(t.key)nekoRoutes.reject(t.key,s.current)
            alternate(doc)
            return
          }
          if(media.error){
            if(t.key)s.failed.add(t.key)
            abandon(s)
            return
          }
          if(s.download&&measured(media,s.limits)&&attached(t)&&media.muted&&media.paused){
            const candidate=media.ownerDocument.defaultView?.nekoSaveCandidate?.current(media)
            if(candidate&&candidate.reason!=='waiting'){
              if(candidate.reason==='direct'||candidate.reason==='protected'){
                s.download({...candidate,expectedSeconds:media.duration})
                return
              }
              alternate(doc)
              return
            }
          }
          if(!s.download&&media.readyState>=1&&Number.isFinite(media.duration)&&!media.seeking&&Math.abs(media.currentTime-s.at)>.65){
            if(s.at>=media.duration-.5){abandon(s);return}
            const resource=media.currentSrc||''
            if(positioned.get(media)!==resource){
              positioned.set(media,resource)
              media.currentTime=s.at
            }
          }
          if(!s.download&&ready())return
        }
      }
      const elapsed=Date.now()-started
      const noFrame=!t.media||t.media.readyState<2
      if(elapsed>(s.download?4700:14000)&&t.key&&!s.failed.size&&doc&&noFrame){
        alternate(doc)
        return
      }
      if(Date.now()-started>20000&&noFrame){
        if(t.key)s.failed.add(t.key)
        abandon(s)
        return
      }
      poll=setTimeout(probe,225)
    }
    frame.addEventListener('load',probe,{signal:s.events.signal})
    frame.src='https://jkanime.net/'+s.current.slug+'/'+s.current.number+'/'
    poll=setTimeout(probe,170)
  }
  function create(container){
    let slot=null,expiry=0,poll=0
    function stop(){
      clearTimeout(expiry)
      clearTimeout(poll)
      slot?.events.abort()
    }
    function clear(reason){
      if(!slot||reason&&slot.reason!==reason)return
      stop()
      slot.transport?.host.remove()
      slot=null
    }
    // Keep the plan until it expires to avoid retrying on each timeupdate.
    function abandon(s){
      if(slot!==s)return
      clearTimeout(poll)
      s.events.abort()
      s.transport?.host.remove()
      s.transport=null
    }
    function reserve(row,at,reason,lifetime){
      clear()
      slot={row,at,reason,failed:new Set(),key:id(row),prefs:prefs(row),events:new AbortController(),until:Date.now()+lifetime}
      expiry=setTimeout(()=>clear(),lifetime)
      return slot
    }
    function compatible(row,at){
      if(!slot||Date.now()>=slot.until||!allowed()||slot.prefs!==prefs(row)||Math.abs(slot.at-at)>1.5)return false
      if(slot.key===id(row))return NekoRouting.sameEpisode(slot.row,row)
      return String(slot.row.number)===String(row.number)&&Catalog.equivalent(slot.row,row)
    }
    function guard(s,media){
      const mute=()=>{if(slot===s)silence(media)}
      for(const name of ['play','playing','volumechange'])media.addEventListener(name,mute,{signal:s.events.signal})
      media.addEventListener('error',()=>{
        if(slot===s&&s.transport?.media===media){
          if(s.transport.key)s.failed.add(s.transport.key)
          abandon(s)
        }
      },{signal:s.events.signal})
      mute()
    }
    function stageRemote(s){
      const item=s.current
      const lang=item.preferredLanguage||nekoRoutes.trackFor(item.source)
      const entries=NekoRouting.entries(item.source,lang,item.embeds?.[lang])
      const link=nekoRoutes.automatic(entries.map(entry=>({...entry,series:item.slug,native:true})),item).find(entry=>!s.failed.has(entry.key))
      if(!link||!NekoRouting.preferredHost(link.host))return
      const host=document.createElement('div'),panel=document.createElement('section'),frame=document.createElement('iframe')
      const token=crypto.randomUUID(),origin=new URL(link.url).origin
      const t=s.transport={host,stage:panel,frame,remote:{lang,url:link.url,key:link.key},key:link.key}
      frame.name='neko-standby'
      frame.allow="autoplay 'none'"
      frame.tabIndex=-1
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation')
      frame.referrerPolicy='strict-origin-when-cross-origin'
      panel.append(frame)
      host.append(panel)
      conceal(t)
      const prepare=()=>{if(slot===s)frame.contentWindow?.postMessage({channel:'neko/control',token,type:'prepare',value:s.at,...s.limits},origin)}
      const options={signal:s.events.signal}
      const retry=()=>{
        if(slot!==s||s.transport!==t)return
        s.failed.add(link.key)
        abandon(s)
        if(s.failed.size===1&&s.reason==='next'&&allowed()&&s.prefs===prefs(s.row)){
          s.events=new AbortController()
          stageRemote(s)
        }
      }
      // An embedded viewer can load its page without replying to prepare.
      // Try at most one alternate while there is still time to buffer it.
      poll=setTimeout(retry,16000)
      frame.addEventListener('load',prepare,options)
      window.addEventListener('message',e=>{
        const info=e.data
        if(slot!==s||e.source!==frame.contentWindow||e.origin!==origin||info?.channel!=='neko/video')return
        if(info.type==='ready'){prepare();return}
        if(info.token!==token)return
        const mismatch=info.reason==='mismatch'||info.readyState>=1&&wrong(info,s.limits)
        if(info.type==='error'||mismatch){
          if(mismatch)nekoRoutes.reject(link.key,item)
          retry()
          return
        }
        if(!measured(info,s.limits)||!Number.isFinite(info.currentTime)){t.ahead=0;return}
        if(!info.muted||!info.paused){abandon(s);return}
        t.ahead=info.readyState>=3&&!info.seeking&&Math.abs(info.currentTime-s.at)<1.5&&
          Number.isFinite(info.buffered)&&info.buffered<=info.duration+.5?info.buffered-info.currentTime:0
        if(t.ahead>0)clearTimeout(poll)
      },options)
      frame.src=link.url
      container.append(host)
    }
    function ready(){
      const t=slot?.transport
      if(!attached(t))return false
      if(t.remote)return enough(t.ahead)
      const media=t.media
      return !!(media&&measured(media,slot.limits)&&media.paused&&media.muted&&!media.seeking&&
        media.readyState>=3&&enough(NekoRouting.ahead(media))&&Math.abs(media.currentTime-slot.at)<1.5)
    }
    // The plan remains useful for playback even if there is no room for
    // another viewer. A viewer failure does not authorize rebuilding it.
    function withdraw(){
      const s=slot
      if(s?.reason!=='next'||s.events.signal.aborted)return
      s.withdrawn=true
      abandon(s)
    }
    function stageCurrent(s){
      const current=s.current
      if(!current||s.withdrawn||slot!==s)return
      s.limits=bounds(current,s.row)
      if(current.source==='jk'&&valid(current)&&nekoRoutes.trackFor('jk')==='SUB')stage(s,container,{active:()=>slot===s,guard,abandon,ready,clear})
      else if(['av','tio','hl'].includes(current.source)&&valid(current))stageRemote(s)
    }
    function prepare(row,at,reason){
      if(!allowed()||!valid(row)||!['jk','av','tio','hl','ht'].includes(row.source||'jk'))return false
      if(compatible(row,at)){
        if(slot.withdrawn&&reason==='next'){
          slot.withdrawn=false
          slot.events=new AbortController()
          stageCurrent(slot)
        }
        return ready()
      }
      if(reason==='resume'&&slot?.reason==='held')return false
      const s=reserve(row,at,reason,reason==='next'?90000:43000)
      s.plan=NekoPlan.open(row)
      s.pending=s.plan.take().then(current=>{
        if(slot!==s)return current
        if(!allowed()||s.prefs!==prefs(row)){clear();return current}
        if(!current){abandon(s);return null}
        s.current=current
        stageCurrent(s)
        return current
      }).catch(()=>{abandon(s);return s.current||null})
      return false
    }
    function park(row,at,current,plan,transport){
      const s=reserve(row,at,'held',90000)
      Object.assign(s,{current,plan,transport,limits:bounds(current,row)})
      conceal(transport)
      if(transport.media)guard(s,transport.media)
    }
    function claim(row,at){
      const s=slot
      if(!compatible(row,at)){clear();return null}
      const t=s.transport
      if(t&&(t.switching||!attached(t)||t.media&&wrong(t.media,s.limits)||t.key&&nekoRoutes.rejected(t.key,s.current)))abandon(s)
      stop()
      slot=null
      return s
    }
    for(const event of ['offline','pagehide','neko-network-policy'])window.addEventListener(event,()=>clear())
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
    navigator.connection?.addEventListener?.('change',()=>clear())
    return {clear,withdraw,prepare,claim,park,ready,busy:()=>!!slot,canPrepare:allowed}
  }
  // Race at most two verified alternatives. Give the preferred copy a head
  // start and remove losing frames even on screen changes or timeouts.
  async function tvEdition(links,duration,signal){
    if(signal.aborted||!links.length)return null
    if(links.length===1||!NekoRouting.canPrefetch()){
      for(const link of links){
        if(signal.aborted)break
        const copy=await tvCopy(link,duration,signal)
        if(copy)return copy
      }
      return null
    }
    const group=new AbortController(),cancel=()=>group.abort()
    signal.addEventListener('abort',cancel,{once:true})
    try{
      const results=links.slice(0,2).map(async(link,i)=>{
        if(i)await new Promise(resolve=>setTimeout(resolve,400))
        const copy=await tvCopy(link,duration,group.signal)
        if(!copy)throw new Error('Incompatible edition')
        return copy
      })
      return await Promise.any(results)
    }catch{return null}
    finally{signal.removeEventListener('abort',cancel);cancel()}
  }
  // Only a direct, castable copy can
  // replace the local edition. Never forward a manifest, blob or protected URL.
  function tvCopy(link,duration,signal){
    if(signal.aborted||!Number.isFinite(duration)||duration<=0)return null
    const tolerance=Math.max(3,Math.min(24,duration*.015))
    return probeLink(link,{minDuration:Math.max(1,duration-tolerance),maxDuration:duration+tolerance},signal,true)
  }
  function probeLink(link,{minDuration,maxDuration},signal,forTV=false){
    if(signal.aborted)return null
    const request=forTV?'tvSource':'downloadSource'
    return new Promise(resolve=>{
      const origin=new URL(link.url).origin,token=crypto.randomUUID(),nonce=crypto.randomUUID()
      const frame=document.createElement('iframe')
      frame.hidden=true
      frame.name='neko-standby'
      frame.allow="autoplay 'none'"
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation')
      frame.referrerPolicy='strict-origin-when-cross-origin'
      const events=new AbortController(),options={signal:events.signal}
      const finish=result=>{clearTimeout(timer);events.abort();frame.remove();resolve(result)}
      const timer=setTimeout(()=>finish(null),forTV?11000:6500)
      const post=(type,value)=>frame.contentWindow?.postMessage({channel:'neko/control',token,type,value,minDuration,maxDuration},origin)
      const prepare=()=>post(forTV?'prepareTV':'prepareDownload',0)
      let sent=false
      signal.addEventListener('abort',()=>finish(null),{...options,once:true})
      frame.addEventListener('load',prepare,options)
      window.addEventListener('message',e=>{
        const info=e.data
        if(e.source!==frame.contentWindow||e.origin!==origin||info?.channel!=='neko/video')return
        if(info.type==='ready'){prepare();return}
        if(info.token!==token)return
        if(info.type==='error'){finish(null);return}
        const matches=Number.isFinite(info.duration)&&info.duration>=minDuration&&info.duration<=maxDuration
        if(info.type===request){
          if(sent&&info.nonce===nonce){
            const copy=nekoSaveCandidate.checked(info,forTV)
            if(forTV)finish(matches&&copy.reason==='direct'?{...copy,expected:info.duration}:null)
            else finish(matches&&['direct','protected'].includes(copy.reason)?{...copy,expectedSeconds:info.duration}:null)
          }
          return
        }
        if(!sent&&matches&&info.readyState>=1&&info.paused&&info.muted){sent=true;post(request,nonce)}
      },options)
      frame.src=link.url
      document.body.append(frame)
    })
  }
  // Manual downloads never claim a prepared player, seek, request playback
  // permission, or promote an unverified viewer into an active session.
  function probePage(current,limits,signal){
    return new Promise(resolve=>{
      const events=new AbortController()
      const finish=result=>{
        if(events.signal.aborted)return
        clearTimeout(timer)
        events.abort()
        s.transport?.host.remove()
        resolve(result)
      }
      const s={current,limits,events,download:finish,failed:new Set()}
      const timer=setTimeout(()=>finish(null),9500)
      signal.addEventListener('abort',()=>finish(null),{signal:events.signal})
      try{
        stage(s,document.body,{
          active:()=>!events.signal.aborted,guard:(_,media)=>silence(media),abandon:()=>finish(null)
        })
      }catch{finish(null)}
    })
  }
  async function download(row,signal){
    if(signal.aborted||!valid(row)||!['jk','av','tio','hl','ht'].includes(row.source||'jk'))return null
    const plan=NekoPlan.open(row)
    const visited=new Set()
    let language=''
    for(let i=0;i<3&&!signal.aborted;i++){
      const current=await plan.take(language)
      if(!current||signal.aborted||!valid(current)||String(current.number)!==String(row.number))return null
      language||=current.preferredLanguage||nekoRoutes.trackFor(current.source)
      const limits=bounds(current,row)
      if(current.source==='jk'&&language==='SUB'){
        const copy=await probePage(current,limits,signal)
        if(copy)return {...copy,edition:current}
      }else if(['av','tio','hl','ht'].includes(current.source)){
        const links=NekoRouting.entries(current.source,language,current.embeds?.[language])
          .filter(link=>!visited.has(link.url)).map(link=>({...link,series:current.slug,native:true}))
        for(const link of nekoRoutes.automatic(links,current).slice(0,2)){
          if(signal.aborted)return null
          visited.add(link.url)
          const copy=await probeLink(link,limits,signal)
          if(copy)return {...copy,edition:current}
        }
      }
    }
    return null
  }
  globalThis.NekoStandby={create,download,servers,candidates,display,bounds,wrong,measured,choose,wrongEpisode,tvEdition}
})()
