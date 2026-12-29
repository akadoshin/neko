// Room messages are ephemeral. Only the room snapshot owns reactions and text.
;(()=>{
  'use strict'
  const types='heart laugh wow cry hug fire kiss blush sleepy nervous cool dizzy'.split(' ')
  globalThis.NekoWatchStickers=en=>({types,names:en?
    ['Love it','So funny','Wow','Tears','Hug','Epic','Kiss','Blushing','Sleepy','Nervous','Cool','Dizzy']:
    ['Me encanta','Qué risa','Asombro','Llanto','Abrazo','Épico','Beso','Me sonrojé','Tengo sueño','Qué nervios','Qué estilo','Me mareé']})
  const make=(kind,tag='div',text)=>{
    const el=document.createElement(tag)
    el.className='nwm-'+kind
    if(text!=null)el.textContent=text
    return el
  }

  // The folded chat and the native local room share a picture-safe area.
  globalThis.NekoWatchFloats=({api,open})=>{
    const t=(es,en)=>api.en?en:es
    const {names}=NekoWatchStickers(api.en)
    const feed=make('feed')
    const timers=new Map()
    let last,frame=0
    const anchor=()=>document.fullscreenElement||document.body
    function remove(el){
      clearTimeout(timers.get(el))
      timers.delete(el)
      el.remove()
      if(!timers.size){
        observer.disconnect();resize.disconnect()
        feed.remove()
      }else requestPlacement()
    }
    function clear(){
      last=null
      for(const el of timers.keys())remove(el)
    }
    // Keep the lower third for subtitles. Reflow only while a note is
    // visible, including when someone moves the dock during a message.
    function place(){
      if(!timers.size)return
      if(feed.parentNode!==anchor())anchor().append(feed)
      const area=feed.getBoundingClientRect()
      if(!area.width||!area.height)return
      // In portrait, the expanded chat can shorten the player to a strip.
      const player=document.querySelector('.np-player')?.getBoundingClientRect()
      const bottom=player?.height?Math.min(area.bottom,player.top+player.height*.7):area.bottom
      const obstacles=[...document.querySelectorAll('.njw-dock,.nci-overlay,.np-player:not(.np-idle) .np-top,.np-player:not(.np-idle) .np-bottom')]
        .map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height)
      // Preserve reading order. Only prioritize the newest if space runs out.
      const tiles=[...feed.children],spots=[]
      for(const el of tiles){
        const w=el.offsetWidth,h=el.offsetHeight
        obstacles.sort((a,b)=>a.top-b.top)
        const points=[area.left,area.right-w].map(x=>{
          let y=area.top
          for(const box of obstacles){
            if(x+w+8>box.left&&x<box.right+8&&y+h+8>box.top&&y<box.bottom+8)y=box.bottom+8
          }
          return {x,y}
        })
        const spot=points[0].y<=points[1].y?points[0]:points[1]
        if(spot.y+h>bottom&&tiles.length>1){
          remove(tiles[0])
          return place()
        }
        spots.push({el,...spot,visible:spot.y+h<=bottom})
        obstacles.push({left:spot.x,top:spot.y,right:spot.x+w,bottom:spot.y+h})
      }
      for(const {el,x,y,visible} of spots){
        el.style.visibility=visible?'visible':'hidden'
        el.style.top=y-area.top+'px'
        el.style.left=x-area.left+'px'
      }
    }
    function requestPlacement(){
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;place()})
    }
    const observer=new MutationObserver(requestPlacement)
    const resize=new ResizeObserver(requestPlacement)
    function start(){
      feed.setAttribute('aria-live',document.querySelector('.njw-wide')?'off':'polite')
      anchor().append(feed)
      resize.observe(feed)
      observer.observe(document.body,{attributes:true,attributeFilter:['class'],childList:true})
      for(const el of document.querySelectorAll('.njw-dock,.nci-overlay,.np-player')){
        observer.observe(el,{attributes:true,attributeFilter:['style','class']})
        resize.observe(el)
      }
    }
    function push({name,avatar,color,text,type,mine,reply,id,key}){
      const reaction=type==='reaction'
      if(document.hidden||reaction&&!types.includes(text))return
      const label=mine?t('Tú','You'):name||t('En la sala','In the room')
      const tile=make(reaction?'pop':'note',open?'button':'div')
      if(key)tile.dataset.key=key
      if(open){
        tile.type='button';tile.tabIndex=-1
        tile.onpointerdown=e=>e.preventDefault()
        tile.onclick=()=>{clear();open()}
      }
      const by=make('author','bdi',label)
      const time=performance.now()
      let duration=4000
      if(reaction){
        const burst=make('burst','span')
        tile.dataset.kind=text
        burst.append(api.icon('duo'+text[0].toUpperCase()+text.slice(1),87),api.icon('glint',25),api.icon('glint',15))
        const previous=last?.text===text&&time-last.at<1600&&!reply?last:null
        const count=previous?previous.count+1:1
        if(previous&&previous.id!==(id||name))by.textContent=t('¡A la vez!','In sync!')
        if(count>1)burst.append(make('combo','strong','×'+count))
        last=reply?null:{text,at:time,id:id||name,count}
        tile.append(burst,by)
        if(reply)tile.append(make('reply','span',t('A tu mensaje','To your message')))
        tile.setAttribute('aria-label',by.textContent+' · '+names[types.indexOf(text)]+(reply?t(' a tu mensaje',' to your message'):''))
      }else{
        const copy=type==='chat'?text:type==='again'?t('¿Repetimos 10 s?','Replay 10 seconds?'):
          type==='scene'?t('Marcó esta escena','Marked this scene'):t('Ya vuelvo','Be right back')
        if(!copy)return
        const portrait=Number.isInteger(avatar)&&globalThis.NekoAvatars?.draw(avatar,color,43,true)
        const art=make('avatar','span')
        art.append(portrait||api.icon(type==='scene'?'bookmark':type==='again'?'back10':'duo',37))
        const speech=make('speech','span',copy)
        speech.dir='auto'
        tile.append(art,by,speech)
        duration=Math.min(9200,5000+copy.length*43)
      }
      // Never queue a backlog over the video. The log keeps all messages.
      if(reaction){
        const prior=feed.querySelector('.nwm-pop')
        if(prior)remove(prior)
      }else{
        const notes=feed.querySelectorAll('.nwm-note')
        if(notes.length>=2)remove(notes[0])
      }
      if(!timers.size)start()
      tile.style.setProperty('--nwm-stay',duration-300+'ms')
      feed.append(tile)
      timers.set(tile,setTimeout(()=>remove(tile),duration))
      requestPlacement()
    }
    function retain(keys){
      for(const el of timers.keys())if(el.dataset.key&&!keys.has(el.dataset.key))remove(el)
    }
    document.addEventListener('visibilitychange',clear)
    document.addEventListener('fullscreenchange',requestPlacement)
    return {push,clear,retain,destroy(){
      clear();cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange',clear)
      document.removeEventListener('fullscreenchange',requestPlacement)
    }}
  }

  globalThis.NekoWatchMessages=({s,api,node,button,t,names,sticker,clock,post,show})=>{
    const {chat,panel,log,greeting,update}=s.ui
    const feed=NekoWatchFloats({api,open:show})
    const entries=new Map(),unread=new Set()
    let arrival,picker,turn,received,initial=true
    const folded=()=>!s.expanded||document.body.classList.contains('mini')
    const from=id=>s.room.members.find(m=>m.id===id)
    function badge(){
      clearTimeout(arrival)
      if(!unread.size){
        chat.classList.remove('njw-arrival')
        chat.removeAttribute('data-unread')
        chat.setAttribute('aria-label',chat.title)
        return
      }
      chat.dataset.unread=String(unread.size)
      chat.setAttribute('aria-label',t('Abrir sala. Mensajes nuevos, ','Open room. New messages, ')+unread.size)
      chat.classList.add('njw-arrival')
      arrival=setTimeout(()=>chat.classList.remove('njw-arrival'),5000)
    }
    function signal(key){
      if(!folded()){update.hidden=false;return}
      unread.add(key)
    }
    function close(restore=false){
      if(!picker)return
      const {trigger,list,stop}=picker
      picker=null
      stop()
      list.remove()
      trigger.setAttribute('aria-expanded','false')
      if(restore&&trigger.isConnected)trigger.focus({preventScroll:true})
    }
    async function react(entry,value){
      const {row,key}=entry
      if(row.hasAttribute('aria-busy')||!entries.has(key))return
      close(true)
      row.setAttribute('aria-busy','true')
      try{
        await post(s,'react',{key,text:entry.selected===value?'':value})
      }finally{row.removeAttribute('aria-busy')}
    }
    function choose(entry){
      if(picker?.trigger===entry.trigger){close(true);return}
      close()
      const {trigger}=entry
      const list=make('picker')
      list.setAttribute('role','group')
      list.setAttribute('aria-label',trigger.getAttribute('aria-label'))
      trigger.setAttribute('aria-expanded','true')
      const keys=make('keys')
      const exit=button('close',t('Cerrar reacciones','Close reactions'),()=>close(true))
      const title=make('pickTitle','strong',t('Reaccionar','React'))
      list.append(title,exit,keys)
      for(const [i,value] of types.entries()){
        const selected=value===entry.selected
        const option=button('',selected?t('Quitar ','Remove ')+names[i]:names[i],()=>react(entry,value))
        option.replaceChildren(sticker(value))
        option.setAttribute('aria-pressed',String(selected))
        option.onpointerenter=option.onfocus=()=>{title.textContent=option.getAttribute('aria-label')}
        keys.append(option)
      }
      list.onkeydown=e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
        if(e.key==='Tab'){close(true);return}
        const index=[...keys.children].indexOf(e.target)
        const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6,Home:-index,End:types.length-index-1}[e.key]
        if(step==null||index<0)return
        e.preventDefault()
        keys.children[(index+types.length+step)%types.length].focus()
      }
      const outside=e=>{if(!list.contains(e.target)&&!trigger.contains(e.target))close()}
      const position=()=>{
        const rect=trigger.getBoundingClientRect(),parent=panel.getBoundingClientRect()
        const above=rect.top-parent.top-list.offsetHeight-3
        const y=above>=6?above:rect.bottom-parent.top+3
        list.style.top=Math.max(5,Math.min(y,panel.clientHeight-list.offsetHeight-5))+'px'
      }
      document.addEventListener('pointerdown',outside,true)
      document.addEventListener('focusin',outside,true)
      const resize=new ResizeObserver(position)
      resize.observe(panel)
      picker={trigger,list,stop(){
        resize.disconnect()
        document.removeEventListener('pointerdown',outside,true)
        document.removeEventListener('focusin',outside,true)
      }}
      panel.append(list)
      position()
      ;(keys.querySelector('[aria-pressed=true]')||keys.firstChild).focus({preventScroll:true})
    }
    function reactions(entry,m){
      const reactions=Array.isArray(m.reactions)?m.reactions.filter(x=>types.includes(x.text)):[]
      const signature=reactions.map(x=>x.id+'='+x.text).join(',')
      if(entry.signature===signature)return
      if(!entry.trigger){
        const trigger=button('heart',t('Reaccionar al mensaje de ','React to message from ')+m.name,()=>choose(entry))
        trigger.className='nwm-add'
        trigger.append(api.icon('plus',12))
        trigger.setAttribute('aria-expanded','false')
        entry.content.append(trigger)
        entry.trigger=trigger
        entry.votes=make('votes')
        entry.row.append(entry.votes)
      }
      // Only new reactions to my own message should interrupt the picture.
      if(entry.signature!==undefined&&m.id===s.room.me){
        const changed=reactions.find(x=>x.id!==s.room.me&&!entry.previous.some(y=>y.id===x.id&&y.text===x.text))
        const actor=changed&&from(changed.id)
        if(actor){
          if(folded())signal(m.key)
          if(!s.muted&&!s.companion&&!entry.prior)feed.push({type:'reaction',text:changed.text,name:actor.name,reply:true,key:m.key})
        }
      }
      entry.signature=signature
      entry.previous=reactions
      entry.selected=reactions.find(x=>x.id===s.room.me)?.text
      const groups=new Map()
      for(const {id,text} of reactions){
        if(!groups.has(text))groups.set(text,[])
        groups.get(text).push(id===s.room.me?t('Tú','You'):from(id)?.name)
      }
      const focused=entry.votes.contains(document.activeElement)?document.activeElement.dataset.value:null
      entry.votes.replaceChildren()
      for(const [value,who] of groups){
        const label=names[types.indexOf(value)]
        const choice=button('',label+' · '+who.filter(Boolean).join(', '),()=>react(entry,value))
        choice.title=choice.getAttribute('aria-label')
        choice.dataset.value=value
        choice.setAttribute('aria-pressed',String(entry.selected===value))
        choice.replaceChildren(sticker(value),make('count','span',who.length))
        entry.votes.append(choice)
      }
      if(focused)([...entry.votes.children].find(b=>b.dataset.value===focused)||entry.trigger).focus({preventScroll:true})
    }
    function append(m,mine){
      const row=node('div','line'),tag=node('span','by'),content=make('content')
      const entry={key:m.key,row,content,tag}
      const author=node('bdi','',mine?t('Tú','You'):m.name)
      if(mine){author.title=m.name;row.classList.add('njw-mine')}
      tag.append(author,node('time','',clock(m.at)))
      row.append(tag,content)
      if(m.type==='reaction'){
        const image=sticker(m.text),stamp=node('span','stamp')
        image.setAttribute('role','img')
        image.setAttribute('aria-label',names[types.indexOf(m.text)])
        image.removeAttribute('aria-hidden')
        stamp.append(image)
        content.append(stamp)
      }else if(m.type==='chat'||m.type==='away'){
        const line=node('p','',m.type==='chat'?m.text:t('Ya vuelvo','Be right back'))
        line.dir='auto'
        content.append(line)
      }else{
        const rewind=m.type==='again'
        const jump=button(rewind?'back10':'bookmark',rewind?t('¿Repetimos 10 s?','Replay 10 s?'):t('Volver a la escena','Return to scene'),
          ()=>{if(!m.turn||m.turn===s.room.turn)post(s,'control',{action:'seek',seconds:Math.max(0,m.at-(rewind?10:0))})},true)
        entry.jump=jump
        content.append(jump)
      }
      log.append(row)
      entries.set(m.key,entry)
      return entry
    }
    function render(r){
      const messages=r.messages||[]
      if(messages===received&&turn===r.turn)return
      if(turn&&turn!==r.turn){
        close();feed.clear()
      }
      turn=r.turn
      const tail=log.scrollTop+log.clientHeight>=log.scrollHeight-15
      const pending=unread.size
      const keys=new Set(messages.map(m=>m.key))
      feed.retain(keys)
      for(const [key,entry] of entries){
        if(keys.has(key))continue
        if(picker&&picker.trigger===entry.trigger)close()
        unread.delete(key);entries.delete(key);entry.row.remove()
      }
      let follow=tail,deferred=false
      for(const m of messages){
        if(m.type==='reaction'&&!types.includes(m.text))continue
        const prior=!!m.turn&&m.turn!==turn,mine=m.id===r.me
        let entry=entries.get(m.key)
        if(!entry){
          if(!prior&&!mine&&!s.companion&&m.at>(s.pulse?.seconds??r.seconds)+1.5){deferred=true;continue}
          greeting.remove()
          entry=append(m,mine)
          if(!prior&&!initial){
            if(!mine&&(folded()||!tail))signal(m.key)
            const fresh=(!r.serverNow||r.serverNow-m.time<11000)&&r.seconds-m.at<7
            if(fresh&&!s.muted&&!s.companion&&(m.type==='reaction'||!mine&&folded())){
              if(m.type==='reaction'&&s.pulse?.tv)api.react(m.text)
              const author=from(m.id)
              feed.push({...m,mine,avatar:author?.avatar,color:author?.color})
            }
            follow=follow||mine
          }
        }
        if(prior&&!entry.prior){
          entry.prior=true
          entry.tag.append(make('prior','span',t('Anterior','Previous')))
          if(entry.jump)entry.jump.disabled=true
        }
        if(r.features?.react)reactions(entry,m)
      }
      if(pending!==unread.size)badge()
      if(!entries.size&&!greeting.parentNode)log.append(greeting)
      if(follow)log.scrollTop=log.scrollHeight
      initial=false
      received=deferred?null:messages
    }
    function expanded(){
      close()
      if(!folded()){
        unread.clear();badge();feed.clear()
        update.hidden=true
      }
    }
    return {render,expanded,mute(){if(s.muted)feed.clear()},destroy(){
      close();clearTimeout(arrival);feed.destroy();entries.clear()
    }}
  }
})()
