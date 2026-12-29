async function runGateProbe(){
  const results=[]
  const check=(value,label)=>{
    if(!value)throw Error(label)
    results.push('OK '+label)
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function until(predicate,label){
    for(let i=0;i<175;i++){
      if(predicate()){check(true,label);return}
      await wait(40)
    }
    throw Error(label)
  }
  try{
    const frame=window.frames[0],doc=frame.document,gate=frame.NekoFrameGate
    const video=doc.querySelector('video')
    const held=v=>v.muted&&v.paused&&frame.getComputedStyle(v).opacity==='0'
    check(gate&&!window.NekoFrameGate,'Isolated world owns the subframe grant')
    await until(()=>video.readyState>=1&&held(video),'Autoplay is held until explicit approval')
    const poster='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>')
    video.poster=poster
    let invalidations=0
    check(gate.allow(video,()=>invalidations++),'Allow a connected video after metadata')
    check(!video.hasAttribute('poster'),'Clear the viewer poster before revealing the approved video')
    video.poster=poster
    await until(()=>!video.hasAttribute('poster'),'Reject poster replacements during playback')
    check(video.muted&&frame.getComputedStyle(video).opacity==='1','Only the player may unmute it')
    await video.play()
    await until(()=>video.currentTime>.2&&video.videoWidth===320,'Decode real video')
    const clip=doc.createElement('video'),audio=doc.createElement('audio')
    for(const media of [clip,audio]){
      media.setAttribute('data-neko-media','')
      media.autoplay=true
      media.src='/ads/preroll.mp4'
      media.preload='auto'
      doc.body.append(media)
      media.play().catch(()=>{})
    }
    await until(()=>[clip,audio].every(m=>m.readyState>=1&&held(m)),'Hold sibling video and audio even with a copied attribute')
    check(!gate.allow(clip)&&!gate.allow(audio)&&gate.allowed(video),'Reject ad addresses and audio without losing the approved stream')
    audio.remove()
    audio.muted=false
    audio.play().catch(()=>{})
    await wait(120)
    check(audio.paused&&audio.muted,'Silence media that is detached and restarted out of view')
    video.currentTime=2
    await until(()=>!video.seeking&&video.currentTime>2.25&&gate.allowed(video),'Keep a legitimate seek alive')
    video.style.transition='opacity 5s'
    video.src='/replacement.mp4'
    check(!gate.allowed(video),'Deny changed src before the next event')
    await until(()=>held(video)&&video.readyState>=1&&invalidations===1,'Revoke the old grant after a same-element source change')
    check(gate.allow(video,()=>invalidations++),'Permit an independently revalidated resource')
    await video.play()
    await until(()=>video.currentTime>.1&&gate.allowed(video),'Decode after reapproval')
    doc.body.setAttribute('data-ad-slot','active')
    await until(()=>held(video)&&invalidations===2,'Revoke on a late ad marker around an active video')
    doc.body.removeAttribute('data-ad-slot')
    const source=doc.createElement('source')
    source.src='/episode.mp4'
    const alternate=doc.createElement('video')
    alternate.preload='auto'
    alternate.playsInline=true
    alternate.append(source)
    doc.body.append(alternate)
    await until(()=>alternate.readyState>=1&&held(alternate),'Hold a video supplied through a source element')
    check(gate.allow(alternate,()=>invalidations++),'Allow a verified source-backed resource')
    await alternate.play()
    source.src='/ads/preroll.mp4'
    alternate.load()
    await until(()=>held(alternate)&&invalidations===3,'Revoke on source element reload before a replacement ad')
    results.push('COMPLETE')
  }catch(e){results.push('FAIL '+e.message)}
  return results.join('\n')
}
