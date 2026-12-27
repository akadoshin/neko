;(() => {
  const player=q('#host'),host=player,handedOff=false,solo=false,offline=null,stopAfterEpisode=false,autoNext=()=>true
  const record={title:'Prueba compartida',slug:'local',source:'jk',number:'3',next:'4'}
  const playing=record
  const origin=item=>item.source
  const deskTitle=item=>({title:item.title,label:nekoPlayerLabel(item)})
  const post=(action,value)=>window.webkit.messageHandlers.playback.postMessage({action,value:value??null})
  const reserve={clear:()=>{}}
  let duoHolding=false,duoTicket='',duoIdentity='',duoLoad=0
  __DUO_IDENTITY__
  const bridge={
    __DUO_OUTPUT__
  }
  __DUO_INPUT__

  // Las dos pantallas abren una segunda instancia del vídeo H.264 local.
  const pathOK=row=>row.slug==='local'
  const Catalog={series:async()=>({...record})}
  const playItem=(item,recovery,fromStart,offline,transition)=>{
    if(item.number!=='4'||!fromStart||transition!==duoTicket||offline||recovery)throw Error('Relevo incorrecto')
    record.number=duoDetails.number=item.number
    record.next=''
    duoIdentity='jk/local/'+item.number
    run({},{info:record,number:item.number,startPaused:true,...bridge})
  }

  let timer
  globalThis.startPlayback=seconds=>{
    run({},{info:record,resume:seconds,...bridge})
    if(localFile)return
    let last=performance.now()
    timer=setInterval(()=>{
      const t=performance.now(),delta=(t-last)/1000
      last=t
      const v=media()
      if(!v||v.paused||v.seeking||v.readyState<3||mode()!=='media')return
      v.currentTime+=delta*v.playbackRate
      v.dispatchEvent(new Event('timeupdate'))
    },50)
  }
  globalThis.inspectPlayback=()=>{
    const v=media()
    return JSON.stringify({
      ready:mode()==='media'&&!!v?.muted,
      frames:v?.getVideoPlaybackQuality?.().totalVideoFrames??0,
      local:!!v?.currentSrc.startsWith('file:')&&v.videoWidth===320&&v.videoHeight===180,
      paired:document.body.classList.contains('neko-duo'),
      holding:duoHolding,
      seconds:v?.currentTime??0,paused:v?.paused??true,rate:v?.playbackRate??1,
      reactions:[...document.querySelectorAll('.np-reaction')].map(node=>node.dataset.reaction),
      errors
    })
  }
  globalThis.stopPlayback=()=>{clearInterval(timer);dispose?.()}
})()
