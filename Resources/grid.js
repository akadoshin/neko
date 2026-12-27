;(() => {
  'use strict'
  // El alto total mantiene la barra de desplazamiento. Solo las filas cercanas
  // tienen tarjetas, imágenes y controles de teclado en el documento.
  function NekoGrid({root,grid,count,render,key=i=>i,range,initial=0,overscan=2,totalKnown=true}){
    const nodes=new Map()
    let size=Math.max(0,count),columns=1,step=0,gap=0,origin=0,width=0,height=0,inset=0
    let frame=0,closed=false,from=-1,to=-1,notified='',force=false
    const clamp=i=>Math.max(0,Math.min(size-1,i))
    const row=i=>Math.floor(i/columns)
    const place=i=>origin+row(i)*step
    const firstVisible=()=>clamp(Math.max(0,Math.floor((root.scrollTop-origin)/step))*columns)
    const readingIndex=()=>clamp(Math.max(0,Math.floor((root.scrollTop-origin+inset+gap)/step))*columns)
    grid.classList.add('windowed')
    grid.setAttribute('role','list')
    function create(i,value){
      const node=render(i)
      node.setAttribute('role','listitem')
      node.setAttribute('aria-posinset',String(i+1))
      node.dataset.index=String(i)
      const entry={node,value}
      nodes.set(i,entry)
      return entry
    }
    function mount(start,end){
      const keep=new Set()
      for(let i=start;i<end;i++){
        const entry=nodes.get(i)
        if(entry&&!force&&entry.value===key(i))keep.add(i)
      }
      for(const [i,entry] of nodes){
        if(!keep.has(i)){
          entry.node.remove()
          nodes.delete(i)
        }
      }
      let before=null
      const setSize=String(totalKnown?size:-1)
      for(let i=end-1;i>=start;i--){
        const entry=nodes.get(i)||create(i,key(i))
        const node=entry.node
        if(node.getAttribute('aria-setsize')!==setSize)node.setAttribute('aria-setsize',setSize)
        if(node.parentNode!==grid)grid.insertBefore(node,before)
        before=node
      }
      force=false
    }
    function notify(start,end,visible,limit){
      if(!range)return
      const token=[start,end,visible,limit,size].join(':')
      if(notified===token)return
      notified=token
      queueMicrotask(()=>{
        if(!closed&&token===notified&&grid.isConnected)range(start,end,visible,limit)
      })
    }
    function measure(index){
      if(!size)return
      const style=getComputedStyle(grid)
      columns=Math.max(1,style.gridTemplateColumns.split(' ').length)
      gap=parseFloat(style.rowGap)||0
      if(!nodes.size){
        const i=clamp(index??0)
        grid.append(create(i,key(i)).node)
      }
      const sample=grid.firstElementChild
      const h=parseFloat(getComputedStyle(sample).height)||sample.offsetHeight
      if(h>0)step=h+gap
      width=grid.clientWidth
      height=root.clientHeight
      inset=parseFloat(getComputedStyle(root).scrollPaddingTop)||0
    }
    function sync(index=null,reflow=false,changed=false){
      if(closed||!grid.isConnected)return
      if(!size){
        mount(0,0)
        grid.style.height='0px'
        grid.style.paddingTop='0px'
        step=0;from=to=0
        notify(0,0,0,0)
        return
      }
      const top=root.scrollTop
      const nextOrigin=top+grid.getBoundingClientRect().top-root.getBoundingClientRect().top-root.clientTop
      const resized=reflow||!step||width!==grid.clientWidth||height!==root.clientHeight
      const anchor=resized&&step&&top>origin?readingIndex():-1
      const fraction=anchor<0?0:(top+inset-place(anchor))/step
      origin=nextOrigin
      if(resized)measure(index)
      if(!step||!width||!height)return
      if(resized||changed)grid.style.height=(Math.ceil(size/columns)*step-gap)+'px'
      if(index!=null){
        const center=place(clamp(index))+(step-gap-height)/2
        root.scrollTop=Math.max(0,center)
      }else if(anchor>=0){
        const next=place(anchor)+fraction*step-inset
        if(Math.abs(top-next)>1)root.scrollTop=Math.max(0,next)
      }
      const offset=root.scrollTop-origin
      const first=firstVisible()
      const limit=Math.min(size,Math.max(first+1,Math.ceil((offset+height)/step)*columns))
      const start=Math.max(0,(row(first)-overscan)*columns)
      const end=Math.min(size,(Math.ceil(limit/columns)+overscan)*columns)
      if(force||resized||changed||start!==from||end!==to){
        grid.style.paddingTop=row(start)*step+'px'
        mount(start,end)
        from=start;to=end
      }
      notify(start,end,first,limit)
    }
    function request(){
      if(frame||closed)return
      frame=requestAnimationFrame(()=>{frame=0;sync()})
    }
    function onKey(event){
      if(event.defaultPrevented||event.metaKey||event.altKey||event.ctrlKey)return
      const item=event.target.closest('[aria-posinset]')
      if(!item||!grid.contains(item))return
      const i=Number(item.dataset.index)
      if(event.key==='Tab'){
        if(event.shiftKey?i!==from||!from:i!==to-1||to>=size)return
        const controls=item.querySelectorAll('button:not(:disabled)')
        if(event.target!==controls[event.shiftKey?0:controls.length-1])return
      }else if(!event.target.matches('.hit,.chapter'))return
      const next=({Tab:i+(event.shiftKey?-1:1),ArrowLeft:i-1,ArrowRight:i+1,
        ArrowUp:i-columns,ArrowDown:i+columns,Home:0,End:size-1})[event.key]
      if(!Number.isInteger(next))return
      if(next<0||next>=size)return
      if(!nodes.has(next))sync(next)
      const node=nodes.get(next)?.node
      const targets=node?.querySelectorAll('button:not(:disabled)')
      if(!targets?.length)return
      event.preventDefault()
      const target=targets[event.key==='Tab'&&event.shiftKey?targets.length-1:0]
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
    }
    const observer=new ResizeObserver(request)
    observer.observe(grid)
    observer.observe(root)
    root.addEventListener('scroll',request,{passive:true})
    grid.addEventListener('keydown',onKey)
    sync(initial>0?initial:null)
    return {
      update(n=size,known=totalKnown){size=Math.max(0,n);totalKnown=known;sync(null,false,true)},
      jump(i){if(size&&Number.isInteger(i))sync(clamp(i))},
      refresh(){force=true;sync(null,true,true)},
      sync:()=>sync(),
      node:i=>nodes.get(i)?.node,
      anchor(){
        if(!size||!step||root.scrollTop<=origin)return null
        const i=readingIndex()
        return {index:i,offset:root.scrollTop-place(i),step,inset}
      },
      restore(point){
        if(!point||!size||!step)return
        const offset=point.step?(point.offset+point.inset)*step/point.step-inset:point.offset
        root.scrollTop=place(clamp(point.index))+offset
        sync()
      },
      destroy(){
        closed=true
        cancelAnimationFrame(frame)
        observer.disconnect()
        root.removeEventListener('scroll',request)
        grid.removeEventListener('keydown',onKey)
        nodes.clear()
      }
    }
  }
  globalThis.NekoGrid=NekoGrid
})()
