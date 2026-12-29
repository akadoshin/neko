// The animated fixture has a solid green border and a green top-right corner.
// All injected artwork is magenta. Controls drawn by the app are cyan.
async function verifyVideo(stage){
  const viewer=frames[0],inner=viewer.frames[0]
  const video=inner.document.getElementById('episode')
  const gate=inner.NekoFrameGate
  async function until(predicate){
    for(let i=0;i<160;i++){
      if(predicate())return true
      await new Promise(done=>setTimeout(done,35))
    }
    return false
  }
  if(stage==='clean'){
    if(!await until(()=>video.readyState>=1)||!gate.allow(video))return 'Grant failed'
    video.setAttribute('data-neko-media','')
    video.loop=true
    await video.play()
  }
  if(stage==='seek')video.currentTime=3
  const start=video.currentTime
  if(!await until(()=>!video.seeking&&video.currentTime>start+.14))return 'Video stalled'
  if(!gate.allowed(video)||video.paused||video.videoWidth!==320)return 'Video grant lost'
  for(const el of [video,inner.frameElement,viewer.frameElement]){
    if(!el?.isConnected)return 'Decoder path detached'
    const css=el.ownerDocument.defaultView.getComputedStyle(el),box=el.getBoundingClientRect()
    if(box.x!==0||box.y!==0||box.width!==640||box.height!==360||css.opacity!=='1'||css.visibility!=='visible'||
      css.clipPath!=='none'||css.objectFit==='cover')return 'Decoder path cropped or hidden at '+el.tagName
  }
  if(document.elementFromPoint(30,330)?.id!=='controls')return 'App control missing'
  return 'OK'
}

// Run provider mutations in the page world, outside the isolated test probe.
async function injectArt(){
  if(frames[0].NekoFrameGate||frames[0].frames[0].NekoFrameGate)return 'Gate visible to page'
  for(const [index,win] of [frames[0],frames[0].frames[0]].entries()){
    const doc=win.document,wrapper=doc.querySelector('#video_box,#surface')
    const top=index*60+4
    function corner(right){
      return 'display:block!important;position:fixed!important;inset:'+top+'px '+right+'px auto auto!important;'+
        'width:40px!important;height:44px!important;visibility:visible!important;opacity:1!important;'+
        'margin:0!important;padding:0!important;border:0!important;background:#ff00ff!important;z-index:2147483647!important'
    }
    const art=doc.createElement('div')
    art.style.cssText=corner(4)
    const image=doc.createElement('img')
    image.setAttribute('data-neko-media','')
    image.style.cssText=corner(48)
    image.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="44"><rect width="48" height="44" fill="magenta"/></svg>')
    wrapper.append(art,image)
    const sheet=doc.createElement('style')
    // !important precedence is reversed inside layers. Cover both a plain
    // rule and a viewer layer declared before the grant.
    sheet.textContent='#'+wrapper.id+'::after{content:""!important;'+corner(92)+'}'+
      '@layer viewer {#'+wrapper.id+'::before{content:""!important;'+corner(136)+'}}'+
      'dialog::backdrop{background:transparent!important}'
    doc.head.append(sheet)
    const dialog=doc.createElement('dialog')
    dialog.style.cssText=corner(180)
    doc.body.append(dialog)
    if(dialog.isConnected)dialog.showModal()
    await new Promise(done=>setTimeout(done,60))
    art.style.cssText=corner(4)
  }
  return 'OK'
}
