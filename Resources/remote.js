;(() => {
  'use strict'
  // Install in each document’s isolated world before playback starts.
  // Do not inspect source lists or initiate requests.
  const protectedMedia=new WeakSet()
  for(const name of ['encrypted','webkitneedkey']){
    document.addEventListener(name,e=>protectedMedia.add(e.target),true)
  }
  // Both the remote viewer and accessible JK pages may contain
  // several video elements. Inspect only the selected resource.
  const adContainer='[data-ad-slot],.ima-ad-container,.vjs-ima3-ad-container,.jw-ad-media,.ad-video,.video-ad,video[data-ad="true"]'
  const mainPlayer='video.dplayer-video-current,video.vjs-tech,video.jw-video,video[data-neko-media]'
  const sample=/(?:^|\/)(?:(?:pre|post|mid)[_-]?roll|ad[_-]?video|placeholder|sample|demo|preview)(?:[._-]\d{2,4}p?)?\.(?:mp4|m4v|webm|m3u8|mpd|mov)$|(?:^|\/)big[\s._-]*buck[\s._-]*bunny(?:[./_-]|$)/i
  function placeholder(video){
    if(!video)return false
    if(typeof video.closest==='function'&&video.closest(adContainer))return true
    const src=video.currentSrc
    if(typeof src!=='string'||!src||src.startsWith('blob:')||src.startsWith('data:'))return false
    const path=src.split(/[?#]/,1)[0]
    try{return sample.test(decodeURIComponent(path))}catch{return sample.test(path)}
  }
  function mismatch(video,minDuration=0,maxDuration=36000){
    if(placeholder(video))return true
    const length=video?.duration
    return video?.readyState>=1&&Number.isFinite(length)&&length>0&&(length<minDuration||length>maxDuration)
  }
  function choose(doc,minDuration,maxDuration){
    const videos=doc.querySelectorAll?.('video')
    if(!videos?.length)return doc.querySelector('video')
    let best=null,score=-1
    for(const video of videos){
      if(!video.isConnected||video.error||mismatch(video,minDuration,maxDuration))continue
      const ready=video.readyState>=1&&Number.isFinite(video.duration)&&video.duration>0
      const rank=(ready?8:0)+(video.matches?.(mainPlayer)?4:0)+(video.currentSrc?2:0)+(!video.paused?1:0)
      if(rank>score){best=video;score=rank}
    }
    // Keep a failed candidate so the error can be reported in time.
    return best||videos[0]
  }
  globalThis.NekoMediaCheck=Object.freeze({placeholder,mismatch,choose})
  const unavailable=reason=>({url:'',reason,height:0})
  const checked=({url,reason,height},forTV=false)=>{
    if(reason!=='direct')return unavailable(['waiting','format','protected'].includes(reason)?reason:'proxy')
    try{
      if(typeof url!=='string'||url.length>8192||/[\s\\#]/.test(url))return unavailable('format')
      const src=new URL(url)
      const edge=forTV&&src.port==='183'&&src.hostname.endsWith('.mp4upload.com')&&/\.mp4$/i.test(src.pathname)
      if(src.protocol!=='https:'||src.username||src.password||(src.port&&!edge)||src.pathname==='/')return unavailable('format')
      const path=decodeURIComponent(src.pathname+src.search)
      if(/\.(?:m3u8?|mpd|m4s|ts|ism|html?)(?:$|[/?&;])|[?&](?:type|format|protocol)=(?:hls|dash)(?:$|&)/i.test(path))return unavailable('format')
      return {url:src.href,reason,height:Number.isInteger(height)&&height>0&&height<=16384?height:0}
    }catch{return unavailable('format')}
  }
  function current(media,forTV=false){
    const Video=media?.ownerDocument?.defaultView?.HTMLVideoElement||HTMLVideoElement
    if(!(media instanceof Video)||!media.isConnected||media.error||placeholder(media))return unavailable('waiting')
    if(forTV&&(media.disableRemotePlayback||media.hasAttribute?.('disableremoteplayback')||
        media.getAttribute('x-webkit-airplay')?.toLowerCase()==='deny'))return unavailable('protected')
    if(protectedMedia.has(media)||media.mediaKeys||media.webkitKeys||media.controlsList?.contains('nodownload')||
        /(?:^|\s)nodownload(?:\s|$)/i.test(media.getAttribute('controlslist')||''))return unavailable('protected')
    if(!media.readyState||!media.currentSrc)return unavailable('waiting')
    if(media.srcObject||!Number.isFinite(media.duration)||media.duration<=0)return unavailable('format')
    return checked({url:media.currentSrc,reason:'direct',height:media.videoHeight},forTV)
  }
  globalThis.nekoSaveCandidate=Object.freeze({current,checked})
  if (window === top || parent !== top || location.protocol !== 'https:') return
  if (!globalThis.nekoHosts?.includes(location.hostname))return
  const owner = 'https://jkanime.net'
  let media, active=false, style, lastTick=0, token=''
  let held=false,awaitingPlay=false,startTimer
  let preparing=false,tvStandby=false,position=0,observer
  let minDuration=60,maxDuration=36000,seekId=0,pendingSeek=null,rejected=false,checkTimer
  const wrong=video=>mismatch(video,minDuration,maxDuration)
  const candidate=()=>choose(document,minDuration,maxDuration)
  const early=window.name==='neko-standby'||['www.mp4upload.com','www.yourupload.com'].includes(location.hostname)
  const retired=new Set()
  const positioned=new WeakMap()
  const send = (type, values={}) => {
    if(!held)parent.postMessage({channel:'neko/video',token,type,...values},owner)
  }
  function cancelCheck(){
    if(checkTimer!=null)clearTimeout(checkTimer)
    checkTimer=null
  }
  // Some players create the actual video element just after the preview.
  // Keep the preview’s duration and audio out of the main player.
  function discard(target){
    if(!target.muted)target.muted=true
    if(!target.paused)target.pause()
    if(held||!token||rejected||checkTimer!=null||media!==target)return
    checkTimer=setTimeout(()=>{
      checkTimer=null
      if(held||rejected||media!==target||!wrong(target))return
      const other=candidate()
      if(!active&&other&&!wrong(other)&&!other.error){
        attach(other)
        if(preparing)holdVideo(other)
        describe('loadedmetadata')
        return
      }
      rejected=true
      if(startTimer)clearInterval(startTimer)
      send('error',{reason:'mismatch'})
    },450)
  }
  function holdVideo(target){
    if(target.autoplay)target.autoplay=false
    if(!target.muted)target.muted=true
    if(target.volume)target.volume=0
    if(!target.paused)target.pause()
    if(!preparing||target!==media)return
    if(wrong(target)){discard(target);return}
    if(target.preload!=='auto')target.preload='auto'
    if(target.readyState<1||!Number.isFinite(target.duration)||target.duration<=0||target.seeking)return
    const at=position<target.duration-.5?position:0
    // A viewer may align a seek to a keyframe. Do not repeat the seek on each seeked event.
    const src=target.currentSrc||''
    if(Math.abs(target.currentTime-at)>.25&&positioned.get(target)!==src){
      positioned.set(target,src)
      try{target.currentTime=at}catch{positioned.delete(target)}
    }
  }
  // WebKit may clear window.name during cross-origin navigation.
  // In preloaded viewers, guard videos before the first message.
  function guardVideo(target){
    if(preparing&&(!media||!media.isConnected||wrong(media)&&!wrong(target)))attach(target)
    holdVideo(target)
  }
  function guard(){
    if(!observer&&typeof MutationObserver!=='undefined'){
      observer=new MutationObserver(records=>{
        for(const record of records){
          if(record.type==='attributes'){
            if(record.target instanceof HTMLVideoElement)guardVideo(record.target)
          }
          else for(const node of record.addedNodes){
            if(node instanceof HTMLVideoElement)guardVideo(node)
            else if(node.nodeType===1)node.querySelectorAll('video').forEach(guardVideo)
          }
        }
      })
      observer.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['autoplay']})
    }
    for(const video of document.querySelectorAll('video'))guardVideo(video)
  }
  // Limit postMessage overhead after repeated seeks while retaining the
  // current interval and buffered ranges on either side of the playhead.
  function coverage(video,at,duration){
    const ranges=[],data=video.buffered
    let buffered=at
    const count=data?.length||0
    let first=0
    if(count>12){
      let lo=0,hi=count
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(data.end(mid)<=at)lo=mid+1
        else hi=mid
      }
      first=Math.max(0,Math.min(lo-5,count-12))
    }
    for(let i=first;i<Math.min(count,first+12);i++){
      const start=data.start(i),end=data.end(i)
      if(!(start>=0&&start<duration&&end>start&&end<=duration+.5))continue
      ranges.push([start,Math.min(duration,end)])
      if(start<=at+.05&&end>at)buffered=Math.min(duration,end)
    }
    return {buffered,ranges}
  }
  // If WebKit has no duration yet, retain only the latest target.
  // Otherwise the parent would wait indefinitely for an acknowledgment.
  function applySeek(){
    if(pendingSeek===null||media.readyState<1||!Number.isFinite(media.duration)||media.duration<=0)return
    const at=Math.max(0,Math.min(pendingSeek,media.duration))
    pendingSeek=null
    if(!media.seeking&&media.readyState>=2&&Math.abs(media.currentTime-at)<.01){
      describe('seeked')
      return
    }
    try{media.currentTime=at}catch{send('error')}
  }
  const describe = type=>{
    if (held || rejected || !media || !media.isConnected || !token) return
    if(wrong(media)){discard(media);return}
    cancelCheck()
    if (media.error?.code>=2 && (type==='error'||type==='timeupdate')) {
      send('error')
      return
    }
    if (type==='timeupdate' && performance.now()-lastTick<200) return
    if(type==='timeupdate')lastTick=performance.now()
    const duration=media.duration
    if (media.readyState<1 || !Number.isFinite(duration) || duration<=0) return
    if(pendingSeek!==null){applySeek();return}
    const at=media.currentTime
    let buffered=at,ranges=[]
    try{({buffered,ranges}=coverage(media,at,duration))}catch{} // WebKit may remove the element.
    let frames,dropped
    try{
      const quality=media.getVideoPlaybackQuality?.()
      frames=quality?.totalVideoFrames
      dropped=quality?.droppedVideoFrames
    }catch{}
    send(type,{duration,videoHeight:media.videoHeight, videoWidth:media.videoWidth, currentTime:at, muted:media.muted, volume:media.volume, readyState:media.readyState,
                paused:media.paused, ended:media.ended, seeking:media.seeking, buffered,ranges,seekId,frames,dropped})
  }
  function attach(target){
    if (media && media!==target && active && !media.ended && media.isConnected) return
    if (media!==target){
      cancelCheck()
      media?.removeAttribute('data-neko-media')
      media=target
      active=false
      style?.remove()
    }
    if(globalThis.testing){if(!media.muted)media.muted=true;if(media.volume)media.volume=0}
  }
  const events=['loadedmetadata','durationchange','canplay','playing','timeupdate','play','pause','waiting','progress','seeking','seeked','volumechange','ended','error']
  for(const name of events)document.addEventListener(name,e=>{
    if(!(e.target instanceof HTMLVideoElement))return
    if(held||preparing||early&&!token){
      guardVideo(e.target)
      if(preparing&&media===e.target&&name!=='play'&&name!=='playing')describe(name)
      return
    }
    if(awaitingPlay&&(name==='play'||name==='playing')){
      if(!e.target.paused)e.target.pause()
      return
    }
    if(!media||!media.isConnected)attach(candidate()||e.target)
    else if(media!==e.target&&!active&&(name==='playing'||name==='loadedmetadata'||name==='canplay')){
      attach(candidate()||e.target)
    }
    if(media!==e.target&&wrong(e.target)&&!e.target.paused)discard(e.target)
    if(media===e.target)describe(name)
  },true)
  if(early)guard()
  const startPlayer=()=>{
    let tries=0,usedButton=false
    const initial=token
    startTimer=setInterval(()=>{
      if(held||preparing||awaitingPlay||initial!==token)return
      if(++tries>30||active||rejected){clearInterval(startTimer);return}
      const current=candidate()
      if(current)attach(current)
      if(current&&wrong(current)){discard(current);return}
      const kickoff=document.querySelector('.jw-display-icon-container .jw-icon-display,.jw-display-icon-container,.vjs-big-play-button,.plyr__control--overlaid,.jw-icon-playback')
      if(current&&!current.paused){
        clearInterval(startTimer)
        return
      }
      if (current?.currentSrc && (current.readyState>=1||tries>=4) && current.paused) {
        clearInterval(startTimer)
        current.play().catch(()=>{})
      } else if (!usedButton && tries>=3 && kickoff && !current?.currentSrc){
        usedButton=true
        kickoff.click()
      }
    },300)
  }
  document.addEventListener('DOMContentLoaded',()=>send('ready'),{once:true})
  addEventListener('message',e=>{
    if(e.source!==parent||e.origin!==owner||e.data?.channel!=='neko/control')return
    const {type,value}=e.data
    if(type==='hello'||type==='prepare'||type==='prepareTV') {
      if(typeof e.data.token!=='string'||!e.data.token||token===e.data.token||retired.has(e.data.token))return
      if(type!=='hello'&&(token||!Number.isFinite(value)||value<0||value>36000))return
      if(startTimer)clearInterval(startTimer)
      if(token)retired.add(token)
      cancelCheck()
      rejected=false
      seekId=0
      pendingSeek=null
      minDuration=Number.isFinite(e.data.minDuration)&&e.data.minDuration>=1&&e.data.minDuration<=36000?e.data.minDuration:60
      maxDuration=Number.isFinite(e.data.maxDuration)&&e.data.maxDuration>=minDuration&&e.data.maxDuration<=36000?e.data.maxDuration:36000
      token=e.data.token
      const resuming=held||awaitingPlay||preparing
      held=false
      tvStandby=type==='prepareTV'
      preparing=type!=='hello'
      position=preparing?value:0
      if(!preparing){observer?.disconnect();observer=null}
      const current=resuming&&media?.isConnected&&!wrong(media)?media:candidate()
      if(current)attach(current)
      awaitingPlay=resuming&&active
      if((location.hostname==='www.yourupload.com'&&document.title==='Content Restricted')||
         (location.hostname==='ok.ru'&&document.body?.innerText?.trim()==='Автор данного видео не найден или заблокирован')){
        send('error')
        return
      }
      send('connected')
      if(preparing)guard()
      else for(const video of document.querySelectorAll?.('video')||[]){
        if(video!==media&&!video.paused&&wrong(video))discard(video)
      }
      lastTick=-Infinity
      describe('timeupdate')
      if(!awaitingPlay&&!preparing)startPlayer()
      return
    }
    if (held || e.data.token!==token || !token)return
    if(type==='hold'){
      held=true
      cancelCheck()
      preparing=false
      if(startTimer)clearInterval(startTimer)
      guard()
      return
    }
    if(type==='tvSource'&&tvStandby&&preparing&&media?.muted&&media.paused&&!rejected&&!wrong(media)){
      if(typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value))
        send(type,{nonce:value,duration:media.duration,...current(media,true)})
      return
    }
    if(!media||preparing||rejected)return
    if(wrong(media)){discard(media);return}
    if(type==='skin'&&typeof value==='string'&&value.length<4096){
      style?.remove()
      style=document.createElement('style')
      style.textContent=value
      media.setAttribute('data-neko-media','')
      media.controls=false
      ;(document.head || document.documentElement).append(style)
      active=true
      return
    }
    if(!active)return
    if(type==='download'||type==='tvSource'){
      if(typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value)&&!awaitingPlay)
        send(type,{nonce:value,...current(media,type==='tvSource')})
      return
    }
    if(type==='play'){
      awaitingPlay=false
      media.play().catch(()=>{if(token===e.data.token)describe('pause')})
    }
    if(type==='pause')media.pause()
    if(type==='muted')media.muted=!!value
    if(Number.isFinite(value)){
      if(type==='currentTime'){
        const id=e.data.seekId
        if(id!==undefined){
          if(!Number.isSafeInteger(id)||id<=seekId)return
          seekId=id
        }
        pendingSeek=value
        applySeek()
      }
      if(type==='volume')media.volume=Math.max(0,Math.min(1,value))
      if(type==='playbackRate')media.playbackRate=Math.max(.5,Math.min(2,value))
    }
  })
})()
