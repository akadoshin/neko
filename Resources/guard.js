;(() => {
  'use strict'
  if(window===top)return
  // Installed at document start in WebKit's isolated world. A frame on
  // another origin cannot read the outer frame or its standby attribute.
  // All frames start closed, including those that never get a player bridge.
  let outer
  try{
    let frame=window
    while(frame.parent!==top)frame=frame.parent
    // WebKit reports a blocked frame access even inside a try block. A
    // third-party viewer cannot inspect our element and uses the bridge.
    const owner=window.location?.ancestorOrigins?.[0]
    if(frame!==window||!owner||owner===window.location.origin)outer=frame.frameElement
  }catch{}
  const staged=()=>outer?.hasAttribute('data-neko-standby')
  const hidden=new WeakMap(),tracked=new WeakSet()
  const properties=[['transition-property','none'],['opacity','0']]
  let grant
  const blocked=media=>globalThis.NekoMediaCheck?.placeholder(media)===true
  const eligible=media=>media instanceof HTMLVideoElement&&media.ownerDocument===document&&
    media.isConnected&&!media.error&&!staged()&&media.readyState>=1&&
    Number.isFinite(media.duration)&&media.duration>0&&!blocked(media)

  // Keep media in layout while the viewer loads metadata. Do not depend on
  // selectors or a DOM attribute that an embedded page can copy to another ad.
  function conceal(media){
    const style=media.style
    // Eliminate fades when a previously visible element is repurposed.
    if(!hidden.has(media))hidden.set(media,properties.map(([key])=>[key,style.getPropertyValue(key),style.getPropertyPriority(key)]))
    for(const [key,value] of properties){
      if(style.getPropertyValue(key)!==value||style.getPropertyPriority(key)!=='important')
        style.setProperty(key,value,'important')
    }
    if(!media.muted)media.muted=true
    if(media.autoplay)media.autoplay=false
    // Some players need a muted play() to fetch the initial metadata.
    if(!media.paused&&(grant||staged()||media.readyState>=1||!(media instanceof HTMLVideoElement)||blocked(media)))media.pause()
  }
  // Keep only the path from the selected video to the app's frame. The
  // provider can add overlays at any depth, even outside the video document.
  // Never change the top document, which owns Neko's controls and subtitles.
  function isolate(video){
    const layers=[]
    let leaf=video
    while(leaf?.ownerDocument?.documentElement){
      const doc=leaf.ownerDocument,view=doc.defaultView
      if(!view||view===top)break
      layers.push(isolateLayer(doc,leaf))
      if(view.parent===top)break
      try{leaf=view.frameElement}catch{break}
    }
    return ()=>{for(const release of layers)release()}
  }
  function isolateLayer(doc,leaf){
    const path=new Map(),saved=new Map()
    const css=doc.createElement('style')
    // A layer's important declarations take precedence over unlayered
    // provider CSS, including pseudo-elements on the video's own ancestors.
    const rules=`@layer {
      *::before,*::after,dialog::backdrop,[popover]::backdrop {
        content:none!important;display:none!important;opacity:0!important;background:none!important
      }
      dialog[open],[popover]:popover-open {display:none!important}
    }`
    const hiddenStyle={'transition-property':'none',display:'none',opacity:'0','pointer-events':'none',visibility:'hidden','clip-path':'inset(100%)'}
    const surfaceStyle={'transition-property':'none',opacity:'1',visibility:'visible',display:'block',
      position:'fixed',top:'0px',left:'0px',width:'100vw',height:'100vh',
      'max-width':'none','max-height':'none','min-width':'0px','min-height':'0px',
      'box-sizing':'border-box','box-shadow':'none','background-image':'none',
      transform:'none',filter:'none',overflow:'hidden','clip-path':'none',
      margin:'0px',padding:'0px','border-width':'0px','border-radius':'0px',
      'object-fit':'contain','object-position':'50% 50%','text-shadow':'none',color:'transparent'}
    function paint(node,values){
      if(!node.style)return
      if(!saved.has(node))saved.set(node,Object.keys(values).map(k=>[k,node.style.getPropertyValue(k),node.style.getPropertyPriority(k)]))
      for(const [key,value] of Object.entries(values)){
        if(node.style.getPropertyPriority(key)!=='important'||node.style.getPropertyValue(key)!==value)
          node.style.setProperty(key,value,'important')
      }
    }
    function mask(node){
      if(node===css||/^(HEAD|SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT)$/.test(node.tagName))return
      paint(node,hiddenStyle)
    }
    function dismiss(node){
      if(path.has(node)||!node.matches)return
      if(node.matches('dialog[open]'))node.close?.()
      if(node.hasAttribute('popover')&&node.hidePopover)try{node.hidePopover()}catch{}
    }
    function watch(){
      observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['style','open','popover']})
    }
    // The tree is shallow. Observe changes along it rather than forcing
    // layout or scanning the full player page on a timer.
    function refresh(){
      observer.disconnect()
      if(css.textContent!==rules)css.textContent=rules
      // Important rules in the first layer win, even when the viewer
      // declared its own layers before we measured the video.
      if(doc.documentElement.firstChild!==css)doc.documentElement.prepend(css)
      path.clear()
      for(let node=leaf;node;node=node.parentElement)path.set(node,node.parentElement)
      for(const [node,parent] of path){
        paint(node,surfaceStyle)
        if(parent)for(const other of parent.children)if(other!==node)mask(other)
      }
      for(const node of doc.querySelectorAll('dialog[open],[popover]'))dismiss(node)
      for(const node of saved.keys())if(!node.isConnected)saved.delete(node)
      watch()
    }
    const observer=new MutationObserver(records=>{
      if(!leaf.isConnected)return
      if(doc.documentElement.firstChild!==css||records.some(({type,target,attributeName})=>type==='childList'?
        path.has(target)||target===css:attributeName!=='style')){refresh();return}
      // Player bars often animate via inline styles. Reapply protection only
      // to the touched nodes without walking the viewer on each frame.
      const dirty=new Set()
      for(const {type,target} of records)if(type==='attributes'&&saved.has(target))dirty.add(target)
      if(!dirty.size)return
      observer.disconnect()
      for(const node of dirty)paint(node,path.has(node)?surfaceStyle:hiddenStyle)
      watch()
    })
    const prevent=e=>{
      if(e.newState==='open'&&!path.has(e.target)&&e.target.hasAttribute?.('popover'))e.preventDefault()
    }
    doc.addEventListener('beforetoggle',prevent,true)
    refresh()
    return ()=>{
      observer.disconnect()
      doc.removeEventListener('beforetoggle',prevent,true)
      css.remove()
      for(const [node,values] of saved)for(const [k,v,priority] of values){
        if(v)node.style.setProperty(k,v,priority)
        else node.style.removeProperty(k)
      }
    }
  }
  function revoke(media){
    if(grant?.media===media){
      grant.release()
      grant=undefined
    }
    if(!(media instanceof HTMLMediaElement))return
    conceal(media)
    if(!media.paused)media.pause()
  }
  function allow(media,onInvalidated){
    if(!eligible(media)){
      revoke(media)
      return false
    }
    if(grant)revoke(grant.media)
    grant={media,src:media.currentSrc,attribute:media.getAttribute('src'),object:media.srcObject,onInvalidated}
    const original=hidden.get(media)
    if(original){
      hidden.delete(media)
      for(const [key,value,priority] of original.reverse()){
        if(value)media.style.setProperty(key,value,priority)
        else media.style.removeProperty(key)
      }
    }
    // Until the first frame arrives a viewer can still paint its own poster.
    // Neko already provides the loading artwork outside this document.
    if(media.hasAttribute?.('poster'))media.removeAttribute('poster')
    grant.release=isolate(media)
    // The player owns the user's muted flag, volume and play/pause state.
    return true
  }
  function allowed(media){
    return !!grant&&grant.media===media&&grant.src===media.currentSrc&&
      grant.attribute===media.getAttribute('src')&&grant.object===media.srcObject&&eligible(media)
  }
  // An audio element can keep playing after a viewer removes it. Detached
  // element events no longer reach the document capture listeners.
  function detached(event){
    if(event.target.isConnected)return
    if(grant?.media===event.target)check(event.target)
    else revoke(event.target)
  }
  function check(media){
    if(!(media instanceof HTMLMediaElement))return
    if(!tracked.has(media)){
      tracked.add(media)
      for(const name of ['play','playing','volumechange'])media.addEventListener(name,detached)
    }
    if(grant?.media!==media){conceal(media);return}
    if(allowed(media)){
      if(media.hasAttribute?.('poster'))media.removeAttribute('poster')
      return
    }
    const {onInvalidated}=grant
    revoke(media)
    if(typeof onInvalidated==='function')queueMicrotask(()=>{
      if(grant?.media!==media)onInvalidated(media)
    })
  }
  globalThis.NekoFrameGate=Object.freeze({allow,revoke,allowed})
  const inspect=e=>check(e.target)
  for(const name of ['loadstart','emptied','loadedmetadata','durationchange','play','playing','volumechange','canplay','timeupdate','ended','progress','pause','seeking'])
    document.addEventListener(name,inspect,true)
  const observer=new MutationObserver(records=>{
    // Watchers run before paint. Inspect each changed element once per
    // delivery, even if a viewer writes a burst of styles and attributes.
    const dirty=new Set()
    for(const record of records){
      const node=record.target
      if(record.type==='childList'){
        for(const added of record.addedNodes){
          if(added instanceof HTMLMediaElement)dirty.add(added)
          else if(added.nodeType===1&&added.childElementCount!==0)
            for(const media of added.querySelectorAll('video,audio'))dirty.add(media)
        }
        if(grant&&(!grant.media.isConnected||node===grant.media))dirty.add(grant.media)
      }else if(node instanceof HTMLMediaElement)dirty.add(node)
      else if(grant&&record.attributeName!=='style'&&(node.parentElement===grant.media||node.contains(grant.media)))dirty.add(grant.media)
    }
    for(const media of dirty)check(media)
  })
  observer.observe(document,{childList:true,subtree:true,attributes:true,
    attributeFilter:['autoplay','src','poster','style','class','data-ad-slot','data-ad','data-ad-playing','data-ad-break','data-ad-video']})
  document.querySelectorAll('video,audio').forEach(check)
  addEventListener('pagehide',event=>{
    if(!event.persisted)observer.disconnect?.()
    if(grant)revoke(grant.media)
  })
})()
