// A visual countdown only. The room clock always owns playback.
;(()=>{
  'use strict'
  const box=(part,text)=>{
    const n=document.createElement('div')
    n.className='nws-'+part
    if(text)n.textContent=text
    return n
  }
  function cast(members){
    const viewers=(members||[]).filter(v=>v.joined!==false&&!v.away)
    const portraits=[]
    for(let i=0;i<Math.min(4,Math.max(2,viewers.length));i++){
      const v=viewers[i],avatar=Number.isInteger(v?.avatar)?v.avatar:i
      const face=globalThis.NekoAvatars?.draw(avatar,v?.color,96)
      if(face)portraits.push(face)
    }
    return portraits
  }
  function wing(side,faces){
    const n=box(side)
    n.append(box('trail'),...faces)
    return n
  }
  globalThis.NekoWatchStage=({en})=>{
    let scene,until=0,timer
    const cue=en?'Starting in':'Empezamos en'
    function mount(host,room){
      const layer=box('stage'),arena=box('arena'),number=box('number')
      const faces=cast(room.members),guest=faces.splice(Math.ceil(faces.length/2))
      arena.setAttribute('aria-hidden','true')
      arena.append(wing('left',faces),number,wing('right',guest),box('cue',cue))
      const status=box('announcement')
      status.setAttribute('role','status')
      layer.append(arena,status)
      const top=host.querySelector(':scope > .np-top'),bottom=host.querySelector(':scope > .np-bottom')
      const dock=document.querySelector('.njw-dock')
      host.insertBefore(layer,top)
      // Keep the clock in the visible picture when the chat moves, the
      // device rotates or the toolbar grows to accommodate larger text.
      function resize(){
        const height=host.clientHeight,width=host.clientWidth
        let head=top?.offsetHeight?top.offsetTop+top.offsetHeight:0
        let foot=bottom?.offsetHeight?height-bottom.offsetTop:0
        const gap=height-head-foot
        if(dock?.offsetHeight&&!dock.classList.contains('njw-wide')){
          const bounds=host.getBoundingClientRect(),bar=dock.getBoundingClientRect()
          const above=bar.top-bounds.top-head,below=bounds.bottom-foot-bar.bottom
          const radius=Math.min(width*.18,gap*.45,192)
          if(Math.max(above,below)>52&&Math.max(above,below)<gap/2+radius+4){
            if(above>below)foot=bounds.bottom-bar.top+4
            else head=bar.bottom-bounds.top+4
          }
        }
        const available=Math.max(0,height-head-foot),compact=available<130
        layer.style.paddingBlock=head+'px '+foot+'px'
        layer.classList.toggle('nws-compact',compact)
        arena.style.fontSize=Math.min(width*.28,available*(compact?.84:.7),304)+'px'
      }
      const size=new ResizeObserver(resize)
      for(const el of [host,top,bottom,dock])if(el)size.observe(el)
      const move=new MutationObserver(resize)
      if(dock)move.observe(dock,{attributes:true,attributeFilter:['style','class']})
      resize()
      scene={layer,number,status,size,move,turn:room.turn}
    }
    function destroy(){
      clearTimeout(timer)
      scene?.size.disconnect()
      scene?.move.disconnect()
      scene?.layer.remove()
      scene=null
    }
    function finish(){
      if(!scene||scene.done)return
      clearTimeout(timer)
      if(document.documentElement.classList.contains('still')||matchMedia('(prefers-reduced-motion: reduce)').matches)return destroy()
      scene.done=true
      scene.layer.classList.add('nws-exit')
      timer=setTimeout(destroy,300)
    }
    function tick(){
      const left=until-performance.now()
      if(left<=0)return finish()
      const next=Math.min(3,Math.ceil(left/1000))
      if(!scene.value||scene.value>next){
        if(!scene.value)scene.status.textContent=cue+' '+next
        scene.value=next
        scene.number.replaceChildren(box('digit',String(next)))
      }
      timer=setTimeout(tick,Math.max(1,left-(next-1)*1000))
    }
    function render(s){
      const room=s?.room
      if(!room||s.offline||s.companion||document.hidden||s.ended)return destroy()
      if(room.holding!=='countdown'){
        if(!room.holding&&!room.paused&&scene?.turn===room.turn)return finish()
        return destroy()
      }
      const now=performance.now()
      until=Number.isFinite(s.countdownUntil)?s.countdownUntil:now+room.countdownMs
      if(!Number.isFinite(until)||until<=now)return finish()
      const host=document.querySelector('.np-player')||document.querySelector('.playerHost')||document.body
      if(!scene||scene.layer.parentNode!==host||scene.turn!==room.turn){
        destroy()
        mount(host,room)
      }
      if(scene.done)return
      clearTimeout(timer)
      tick()
    }
    return {render,destroy}
  }
})()
