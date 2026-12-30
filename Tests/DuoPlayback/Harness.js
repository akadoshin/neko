;(() => {
  const host=q('#host'),handedOff=false,solo=false,offline=null,stopAfterEpisode=false
  const state={autoNext:true,prefetch:false},standalone=()=>false,isHL=()=>false
  __AUTO_NEXT__
  const channelSession=null,studio={active:false,welcome:false},channel=()=>false
  const record={title:'Prueba compartida',slug:'local',source:'jk',number:'3',next:'4'}
  let roomItem=record,playing=null,player=null
  const origin=item=>item.source
  const deskTitle=item=>({title:item.title,label:nekoPlayerLabel(item)})
  const post=(action,value)=>window.webkit.messageHandlers.playback.postMessage({action,value:value??null})
  const usage=globalThis.NekoUsage,reserve={clear:()=>{}}
  const duoTransition='',recovery=null,shared=false,syncHistory=true,remember=()=>true
  let duoHolding=false,duoTicket='',duoIdentity='',duoLoad=0
  __PROGRESS__
  const together=globalThis.nekoTogether,manual=!shared&&!recovery&&!duoTransition
  __DUO_LOAD__
  __DUO_IDENTITY__
  const bridge={
    __DUO_WAIT__,
    __DUO_OUTPUT__
  }
  __DUO_INPUT__

  // Each episode opens a fresh instance of the local H.264 video.
  const pathOK=row=>row.slug==='local'
  const Catalog={series:async()=>({...record}),episode:async(slug,number,source)=>
    slug===record.slug && [record.number,record.next].includes(number) && source===record.source ? {...record,number}:null}
  const playItem=(item,recovery,fromStart,offline,transition)=>{
    if(!playing&&item.number==='3'&&fromStart&&!offline&&!recovery&&transition===duoTicket){
      startPlayback(0,true)
      return
    }
    if(item.number!==record.next||!fromStart||transition!==duoTicket||offline||recovery)throw Error('Incorrect relay')
    record.number=duoDetails.number=item.number
    state.autoNext=false
    record.next=item.number==='4'?'5':''
    duoIdentity='jk/local/'+item.number
    run({},{info:record,number:item.number,startPaused:true,...bridge})
  }

  let timer
  globalThis.startPlayback=(seconds,startPaused=false)=>{
    player=host
    playing=record
    run({},{info:record,resume:seconds,startPaused,...bridge})
    if(localFile)return
    let last=performance.now()
    timer=setInterval(()=>{
      const t=performance.now(),delta=(t-last)/1000
      last=t
      const v=media()
      if(!v||v.paused||v.seeking||v.readyState<3||mode()!=='media'||v.buffered.end(0)<=v.currentTime)return
      v.currentTime+=delta*v.playbackRate
      v.dispatchEvent(new Event('timeupdate'))
    },50)
  }
  // Offscreen WebKit can batch quality counters. Count real presentation
  // callbacks as well and reset the measurement on each new video element.
  let observing=null,presented=0
  globalThis.inspectPlayback=()=>{
    const v=media()
    if(v!==observing){
      observing=v;presented=0
      const note=()=>{if(observing===v){presented++;v.requestVideoFrameCallback(note)}}
      v?.requestVideoFrameCallback?.(note)
    }
    return JSON.stringify({
      ready:mode()==='media'&&!!v?.muted,
      frames:Math.max(presented,v?.getVideoPlaybackQuality?.().totalVideoFrames??0,v?.webkitDecodedFrameCount??0),
      local:!!v?.currentSrc.startsWith('file:')&&v.videoWidth===320&&v.videoHeight===180,
      paired:document.body.classList.contains('neko-duo'),
      holding:duoHolding,
      seconds:v?.currentTime??0,paused:v?.paused??true,rate:v?.playbackRate??1,
      reactions:[...document.querySelectorAll('.nwm-feed .nwm-pop')].map(node=>node.dataset.kind),
      errors
    })
  }
  globalThis.stopPlayback=()=>{clearInterval(timer);dispose?.()}
})()
