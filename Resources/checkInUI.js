;(()=>{
  'use strict'
  const el=(tag,part,text)=>{
    const node=document.createElement(tag)
    node.className='nci-'+part
    if(text!=null)node.textContent=text
    return node
  }
  const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  globalThis.NekoCheckInUI=({en,icon,respond,configure})=>{
    const t=(es,enText)=>en?enText:es
    const host=()=>document.fullscreenElement||document.body
    const quietLabel=t('Sin avisos en esta sesión','Skip check-ins this session')
    const question=shared=>t(shared?'¿Siguen despiertos?':'¿Sigues despierto?','Still awake?')
    let overlay=null,editor=null
    function button(part,glyph,label,click,iconOnly=false){
      const b=el('button',part)
      b.type='button'
      if(glyph)b.append(icon(glyph,19))
      if(iconOnly){
        b.setAttribute('aria-label',label)
        b.title=label
      }else b.append(el('span','label',label))
      b.onclick=click
      return b
    }
    function moon(){
      const art=el('span','moon')
      art.setAttribute('aria-hidden','true')
      art.append(icon('duoSleepy',54),el('i','dream','Z'),el('i','star'),el('i','glow'))
      return art
    }
    // The compact dock can be dragged anywhere. Keep its controls usable
    // without moving the prompt every time the playback controls fade.
    function followDock(card){
      const dock=document.querySelector('.njw-dock')
      if(!dock)return ()=>{}
      // Portrait rooms have a dedicated feed below the video. Reserve space
      // there without moving the focused button into the chat's key handler.
      const slot=el('div','slot')
      slot.setAttribute('aria-hidden','true')
      dock.querySelector('.njw-log')?.before(slot)
      let x=0,y=0,height=0
      function place(){
        const a=card.getBoundingClientRect(),b=dock.getBoundingClientRect()
        if(height!==a.height){
          height=a.height
          slot.style.flexBasis=height+'px'
        }
        const area=slot.getBoundingClientRect()
        const left=card.offsetLeft,top=card.offsetTop,space=6
        let dx=0,dy=0
        if(area.height){
          dx=area.left+(area.width-a.width)/2-left
          dy=area.top+(area.height-a.height)/2-top
        }else if(b.width&&b.height&&left+a.width>b.left-space&&left<b.right+space&&top+a.height>b.top-space&&top<b.bottom+space){
          if(b.left>=a.width+space*2)dx=b.left-a.width-space-left
          else if(innerWidth-b.right>=a.width+space*2)dx=b.right+space-left
          else if(b.bottom+a.height+space*2<=innerHeight)dy=b.bottom+space-top
          else if(b.top>=a.height+space*2)dy=b.top-a.height-space-top
        }
        if(x!==dx||y!==dy){
          x=dx;y=dy
          card.style.translate=x+'px '+y+'px'
        }
      }
      let frame=0
      const resized=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;place()})}
      const size=new ResizeObserver(resized),move=new MutationObserver(place)
      size.observe(card);size.observe(dock);size.observe(slot)
      move.observe(dock,{attributes:true,attributeFilter:['class','style']})
      window.addEventListener('resize',place)
      place()
      return ()=>{
        cancelAnimationFrame(frame)
        size.disconnect();move.disconnect()
        window.removeEventListener('resize',place)
        slot.remove()
      }
    }
    function hide(){
      if(!overlay)return
      const {card,unwatch,previous}=overlay
      const restore=card.contains(document.activeElement)
      overlay=null
      unwatch()
      card.remove()
      if(restore&&previous?.isConnected)previous.focus({preventScroll:true})
    }
    function show({id,phase,shared}){
      const previous=overlay?.previous||document.activeElement
      const focused=overlay?.card.contains(document.activeElement)
      hide()
      const paused=phase==='paused'
      const card=el('aside','overlay'),header=el('div','head'),copy=el('div','copy')
      const title=el('h2','title',paused?t('En pausa','Paused'):question(shared))
      const line=el('p','note',paused?t('Seguimos cuando quieran.','Continue when you’re ready.'):
        t(shared?'Pausa en ':'La sala se pausa en ',shared?'Pausing in ':'Room pauses in '))
      const timer=el('time','timer')
      timer.setAttribute('role','timer')
      if(!paused)line.append(timer)
      card.setAttribute('aria-label',t('Ver juntos','Watch together'))
      title.setAttribute('role','alert')
      title.setAttribute('aria-atomic','true')
      if(!paused)title.setAttribute('aria-label',title.textContent+' '+t('Sin respuesta, pausaremos en un minuto.','If you don’t reply, we’ll pause in one minute.'))
      copy.append(title,line)
      header.append(moon(),copy)
      const row=el('div','row'),extra=el('div','extra')
      extra.hidden=true
      card.append(header,row,extra)
      const answer=value=>()=>{
        if(overlay?.card===card)respond(id,value)
      }
      const main=paused?button('primary','play',t('Reanudar','Resume'),answer('resume')):
        button('primary','check',t(shared?'Aquí estamos':'Sigo aquí',shared?'We’re here':'I’m here'),answer('here'))
      const later=paused?button('secondary','pause',t('Dejar en pausa','Stay paused'),answer('dismiss')):
        button('secondary','clock',t('10 min más','10 more min'),answer('later'))
      row.append(main,later)
      // Use a short caption when the phone keyboard leaves only one row.
      function compact(b,text){
        b.dataset.short=text
        b.setAttribute('aria-label',b.textContent)
      }
      compact(main,'')
      compact(later,paused?'':'10')
      let more,back
      function expand(open){
        extra.hidden=!open
        row.hidden=open
        back.hidden=!open
        more.setAttribute('aria-expanded',String(open))
        ;(open?extra.firstChild:more).focus({preventScroll:true})
      }
      if(!paused){
        more=button('more','more',t('Más opciones','More options'),()=>expand(true),true)
        more.setAttribute('aria-expanded','false')
        back=button('back','close',t('Cerrar opciones','Close options'),()=>expand(false),true)
        back.hidden=true
        header.append(back)
        row.append(more)
        extra.append(
          button('choice','pause',t(shared?'Pausar':'Pausar la sala',shared?'Pause':'Pause room'),answer('pause')),
          button('choice','duoSleepy',quietLabel,answer('off')),
          button('choice','eyeOff',t('No volver a preguntar','Don’t ask again'),()=>{
            if(overlay?.card===card)configure(0,false)
          }))
        compact(extra.children[0],t('Pausar','Pause'))
        compact(extra.children[1],t('Esta sesión','This session'))
        compact(extra.children[2],t('Nunca','Never'))
      }
      card.onkeydown=event=>{
        event.stopPropagation()
        if(event.key==='Escape'){
          event.preventDefault()
          if(event.repeat)return
          if(!extra.hidden)expand(false)
          else later.click()
        }else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
          event.preventDefault()
          const buttons=[...card.querySelectorAll('button')].filter(b=>b.offsetWidth)
          const dir=event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1
          buttons[(buttons.indexOf(event.target)+dir+buttons.length)%buttons.length]?.focus()
        }
      }
      document.querySelector('.npk-dialog[open] .npk-dismiss')?.click()
      host().append(card)
      // Give keyboard viewers a direct path without interrupting a chat,
      // moving focus from a control, or consuming the player's shortcuts.
      const tab=e=>{
        if(e.key!=='Tab'||e.defaultPrevented||e.shiftKey||!e.target.matches?.('.np-player,body.watching'))return
        e.preventDefault()
        ;(extra.hidden?main:extra.firstChild).focus({preventScroll:true})
      }
      window.addEventListener('keydown',tab)
      const detach=followDock(card)
      overlay={id,phase,shared,card,previous,timer,unwatch(){detach();window.removeEventListener('keydown',tab)}}
      if(focused)main.focus({preventScroll:true})
    }
    function render(state){
      if(!state){hide();return}
      if(state.id!==overlay?.id||state.phase!==overlay.phase||state.shared!==overlay.shared)show(state)
      if(state.phase==='asking'){
        const seconds=Math.max(0,Math.ceil(state.seconds))
        if(overlay.seconds===seconds)return
        overlay.seconds=seconds
        overlay.timer.textContent=clock(seconds)
        overlay.card.classList.toggle('nci-soon',seconds<=10)
      }
    }
    function settings({interval,muted,active,remaining}){
      if(editor?.open)return
      const d=el('dialog','editor'),head=el('div','head'),copy=el('div','copy')
      editor=d
      const title=el('h2','title',question(false))
      title.id='nci-title';title.tabIndex=-1;title.autofocus=true
      const intro=el('p','intro',t('Si no respondes en un minuto, la reproducción se pausa para todos.',
        'If you don’t respond within a minute, playback pauses for everyone.'))
      intro.id='nci-intro'
      d.setAttribute('aria-labelledby',title.id)
      d.setAttribute('aria-describedby',intro.id)
      copy.append(el('span','kicker',t('Ver juntos','Watch together')),title)
      head.append(moon(),copy,button('back','close',t('Cerrar','Close'),()=>d.close(),true))
      d.append(head,intro)
      const group=el('fieldset','group')
      group.append(el('legend','legend',t('Minutos entre avisos','Minutes between check-ins')))
      const track=el('div','track'),mute=el('label','mute'),box=el('input','box')
      box.type='checkbox'
      box.checked=!!active&&muted
      mute.append(box,icon('check',16),el('span','label',quietLabel))
      const status=el('p','status')
      const scope=t('Solo para tu perfil en este dispositivo.','Only for your profile on this device.')
      let selected=interval
      function update(){
        mute.hidden=!active||!selected
        const unchanged=selected===interval&&active&&selected&&!muted&&!box.checked&&Number.isFinite(remaining)&&remaining>0
        status.textContent=unchanged?t('Próximo aviso en ','Next check-in in ')+Math.ceil(remaining/60)+' min. '+scope:scope
      }
      for(const value of [15,30,45,60,90,0]){
        const option=el('label','step'),radio=el('input','radio')
        radio.type='radio';radio.name='check-in-interval';radio.value=String(value)
        if(value)radio.setAttribute('aria-label',value+t(' minutos',' minutes'))
        radio.checked=selected===value
        radio.onchange=()=>{selected=value;update()}
        option.append(radio,el('span','minute',value||t('Nunca','Never')))
        track.append(option)
      }
      box.onchange=update
      group.append(track)
      update()
      const done=button('primary','check',t('Guardar','Save'),()=>{
        configure(selected,!!(active&&selected&&box.checked))
        d.close()
      })
      d.append(group,mute,status,done)
      d.onkeydown=e=>e.stopPropagation()
      d.onclick=e=>{
        if(e.target!==d)return
        const box=d.getBoundingClientRect()
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)d.close()
      }
      d.onclose=()=>{if(editor===d)editor=null;d.remove()}
      host().append(d)
      d.showModal()
    }
    function destroy(){
      hide()
      editor?.close()
      editor?.remove()
      editor=null
    }
    return {render,settings,destroy}
  }
})()
