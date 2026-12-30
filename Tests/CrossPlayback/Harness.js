// Only the catalog and embed locations point at fixtures. All media, time,
// buffering and room events come from WKWebView and the production transport.
;(()=>{
  const q=(s,d=document)=>d?.querySelector(s)
  const errors=[]
  addEventListener('error',e=>errors.push(e.message))
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  const frameSource=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src')
  Object.defineProperty(HTMLIFrameElement.prototype,'src',{...frameSource,set(value){
    const part=/^https:\/\/jkanime\.net\/local\/([34])\/$/.exec(value)?.[1]
    if(this.matches('.np-episode')&&part)value='/episode'+location.search+'&part='+part
    frameSource.set.call(this,value)
  }})
  const media=()=>q('video',q('#video_box iframe',q('.np-episode')?.contentDocument)?.contentDocument)
  const mode=()=>q('.np-player')?.dataset.mode
  const host=q('#host'),handedOff=false,solo=false,offline=null,stopAfterEpisode=false,autoNext=()=>true
  const channelSession=null,studio={active:false,welcome:false},channel=()=>false
  // The production player accepts an optional analytics client. Local
  // playback fixtures must run with telemetry disabled on both platforms.
  const usage=null
  const record={title:'Neko playback test',slug:'local',source:'jk',number:'3',next:'4'}
  const follow={...record,number:'4',next:'',prev:'3'}
  let roomItem=record,playing=null,player=null,dispose
  const origin=item=>item.source
  const same=(a,b)=>origin(a)===origin(b)&&a.slug===b.slug
  const deskTitle=item=>({title:item.title,label:nekoPlayerLabel(item)})
  const post=(action,value)=>window.webkit.messageHandlers.playback.postMessage({action,value:value??null})
  const state={prefetch:false},reserve={clear:()=>{}}
  const syncHistory=true,remember=()=>progressState.remember
  let duoHolding=false,duoTicket='',duoIdentity='',duoLoad=0
  // Build an independent set of production callbacks on every mount. In
  // particular, the host decides whether to follow only after joining.
  function bindings(record,duoTransition=''){
    const recovery=null,shared=false,together=globalThis.nekoTogether
    const manual=!shared&&!recovery&&!duoTransition
    __DUO_LOAD__
    __DUO_IDENTITY__
    return {tvAttach,
      __DUO_WAIT__,
      __DUO_PAUSE__,
      __DUO_OUTPUT__
    }
  }
  __DUO_INPUT__
  const pathOK=row=>row.slug===record.slug
  const Catalog={series:async()=>({...record}),episode:async(_,part)=>part==='4'?follow:record}
  const playItem=(item,recovery,fromStart,offline,transition)=>{
    const localAdvance=!transition&&playing===record&&item.number==='4'
    if(offline||recovery||(!localAdvance&&(!fromStart||transition!==duoTicket))||
       item.slug!==record.slug||item.number!==(playing?'4':'3'))throw Error('Unexpected episode transition')
    startPlayback(item.number==='4'?follow:record,transition)
  }
  __PROGRESS__
  globalThis.startTV=()=>{
    player=host
    playing=record
    bindings(record).tvAttach('physical')
    globalThis.tvStatus=observation=>nekoTVSession.receive('physical','tick',observation)
    globalThis.tvAction=data=>nekoTVSession.receive('physical','input',data)
  }
  globalThis.startPlayback=(item=record,transition='')=>{
    if(dispose){
      dispose(false)
      nekoTogether.stop(true)
      ++duoLoad
      duoIdentity=''
    }
    player=host
    roomItem=playing=item
    globalThis.nekoRoutes=NekoRouting.book()
    dispose=mountPlayer(host,item,{icon:nekoIcon,resume:()=>0,autoplay:()=>false,progress:()=>{},back:()=>{},details:()=>{},
      play:target=>playItem(target),finished:()=>nekoTogether.ended(),...bindings(item,transition)})
  }
  const seek=seconds=>{
    const s=q('.np-progress')
    s.value=seconds
    for(const event of ['input','change'])s.dispatchEvent(new Event(event))
  }
  globalThis.exercise=op=>{
    if(op==='checkIn'){
      // Age only the personal viewing clock. Neither the room nor the media
      // receive synthetic positions. Exercise the real phone buttons.
      const check=nekoTogether.checkIn,now=performance.now()
      check.suspend()
      for(let n=0;n<=2700;n+=3)
        check.pulse({mode:'media',seconds:n,duration:3600,paused:false},record,now-(2700-n)*1000)
      q('.nci-more').click()
      q('.nci-extra .nci-choice').click()
    }
    if(op==='checkInResume'){
      if(nekoTogether.checkIn.status()?.phase!=='paused')throw Error('Missing pause acknowledgement')
      q('.nci-overlay .nci-primary').click()
    }
    if(op==='toggle')q('.np-play').click()
    if(op==='pauseSeek'){q('.np-play').click();seek(12)}
    if(op==='seek')seek(12)
    if(op==='stall')seek(52)
    if(op==='undoSeek')seek(19)
    if(op==='ending')seek(media().duration-2)
    if(op==='follow')q('.np-finale .np-primary').click()
    if(op==='drift')media().currentTime+=6
  }
  globalThis.captureFrame=()=>{
    const v=media(),canvas=document.createElement('canvas')
    canvas.width=v.videoWidth
    canvas.height=v.videoHeight
    canvas.getContext('2d').drawImage(v,0,0)
    return canvas.toDataURL('image/png').split(',')[1]
  }
  let observing=null,presented=0,mediaTime=0
  globalThis.inspectPlayback=()=>{
    const v=media(),end=v?.buffered?.length?v.buffered.end(v.buffered.length-1):0
    if(v?.requestVideoFrameCallback&&v!==observing){
      observing=v;presented=0;mediaTime=0
      const note=(_,frame)=>{if(observing===v){presented++;mediaTime=frame.mediaTime;v.requestVideoFrameCallback(note)}}
      v.requestVideoFrameCallback(note)
    }
    return JSON.stringify({
      time:Date.now()/1000,ready:mode()==='media'&&v?.videoWidth===480&&v.videoHeight===270,
      frames:Math.max(presented,v?.getVideoPlaybackQuality?.().totalVideoFrames??0,v?.webkitDecodedFrameCount??0),
      presented,mediaTime,
      part:playing?.number||'',countdown:q('.nws-digit')?.textContent||'',follow:v?.currentSrc?.includes('/follow.mp4')||false,
      paired:document.body.classList.contains('neko-duo'),holding:duoHolding,
      seconds:v?.currentTime??0,paused:v?.paused??true,rate:v?.playbackRate??1,
      end,waits:v?.dataset.waits|0,seeking:!!v?.seeking,state:v?.readyState??0,mode:mode()||'',
      errors
    })
  }
})()
