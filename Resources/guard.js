;(() => {
  'use strict'
  if(window===top)return
  // El documento de reserva de JK y sus vídeos del mismo origen deben nacer en pausa.
  let outer
  try{
    let frame=window
    while(frame.parent!==top)frame=frame.parent
    outer=frame.frameElement
  }catch{return}
  if(!outer?.hasAttribute('data-neko-standby'))return
  const guard=e=>{
    if(!outer.hasAttribute('data-neko-standby'))return
    const media=e.target
    if(!(media instanceof HTMLMediaElement))return
    if(media.autoplay)media.autoplay=false
    if(!media.muted)media.muted=true
    if(!media.paused)media.pause()
  }
  for(const name of ['loadstart','loadedmetadata','play','playing','volumechange'])document.addEventListener(name,guard,true)
})()
