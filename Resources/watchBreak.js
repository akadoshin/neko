;(()=>{
  'use strict'

  // The room clock and a viewer's availability are independent. A notification
  // alone must never start a video or release somebody else's pause.
  globalThis.NekoWatchBreak=({s,api,t,post,clock,trigger,button})=>{
    const art=NekoWatchBreakArt
    const el=(tag,name,text)=>{
      const n=document.createElement(tag)
      n.className='nwb-'+name
      if(text!==undefined)n.textContent=text
      return n
    }
    const {panel,play}=s.ui
    const mine=()=>s.room.members.find(v=>v.id===s.room.me)
    let prompt,legacy,pending=false,lastKey
    function active(){
      if(s.room.features?.breaks)return mine()?.break
      if(legacy?.turn!==s.room.turn||legacy?.until<Date.now())legacy=null
      return legacy
    }
    function atEnd(){return s.ended||s.room.duration>0&&s.room.seconds>=s.room.duration}
    function available(){
      const r=s.room
      return !s.offline&&!s.preparing&&!s.changing&&!r.lobby&&
        (!atEnd()||r.features?.intent)&&r.holding!=='edition'
    }
    trigger.className='njw-break'
    trigger.setAttribute('aria-haspopup','dialog')
    trigger.replaceChildren(art('cup',25))
    trigger.onclick=()=>open(trigger)
    function close(restore=true){
      if(!prompt)return
      const {box,origin}=prompt
      prompt=null
      box.close()
      box.remove()
      if(restore&&panel.isConnected)(origin.offsetWidth&&!origin.disabled?origin:s.ui.chat).focus({preventScroll:true})
    }
    function open(origin){
      if(prompt||!available()||pending||document.querySelector('dialog[open]'))return
      const entry=active(),room=s.room
      const box=el('dialog','dialog'),head=el('div','head'),hero=el('div','hero')
      const title=el('h2','title'),info=el('p','info'),foot=el('div','foot')
      const cancel=button('close',t('Cancelar','Cancel'),()=>close())
      cancel.className='nwb-close'
      title.tabIndex=-1
      title.id='nwb-title'
      info.id='nwb-info'
      box.setAttribute('aria-labelledby',title.id)
      box.setAttribute('aria-describedby',info.id)
      const stamp=el('span','time',clock(room.seconds))
      stamp.prepend(api.icon('clock',14))
      hero.append(art(entry?'wave':'tea',193))
      head.append(stamp,cancel)
      function choice(primary){
        const b=button('', '',()=>submit(primary),true)
        b.className=primary?'nwb-primary':'nwb-secondary'
        return b
      }
      const primary=choice(true),secondary=choice(false)
      foot.append(primary,secondary)
      box.append(head,hero,title,info,foot)
      box.oncancel=e=>{e.preventDefault();close()}
      box.onkeydown=e=>{
        e.stopPropagation()
        if(e.key==='Escape'&&!e.isComposing){e.preventDefault();close()}
      }
      box.onclick=e=>{
        if(e.target!==box)return
        const b=box.getBoundingClientRect()
        if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
      }
      prompt={origin,box,stamp,info,title,primary,secondary,turn:room.turn,key:entry?.key}
      paint()
      ;(document.fullscreenElement||document.body).append(box)
      box.showModal()
      title.focus({preventScroll:true})
    }
    function paint(){
      if(!prompt||pending)return
      const {title,info,primary,secondary,box}=prompt
      const entry=active(),r=s.room
      if(!available()||prompt.turn!==r.turn||prompt.key!==entry?.key){close();return}
      const value=clock(r.seconds)
      if(prompt.stamp.lastChild.data!==value)prompt.stamp.lastChild.data=value
      const finished=atEnd()
      const canResume=!!(!finished&&entry?.canResume&&r.paused&&!r.holding)
      const alternative=entry?canResume:!finished&&!r.paused
      const waiting=entry&&r.paused&&!canResume&&r.members.some(v=>v.id!==r.me&&v.break)
      const signature=[!!entry,canResume,r.paused,!!waiting,!!finished].join('-')
      if(prompt.state===signature)return
      prompt.state=signature
      prompt.alternative=alternative
      box.dataset.mode=entry?'return':'away'
      title.textContent=entry?t('¿Ya estás de vuelta?','Back with us?'):r.paused?t('Vídeo en pausa','Video paused'):t('¿Hacemos una pausa?','Take a break?')
      info.textContent=entry?(canResume?t('Pueden seguir desde el mismo punto o quedarse en pausa.','Pick up where you left off or leave the video paused.'):
        waiting?t('Alguien más se tomó un descanso. El vídeo seguirá en pausa.','Someone else is taking a break. The video will stay paused.'):
        r.paused?t('Avisaremos que volviste. El vídeo seguirá en pausa.','Let everyone know you’re back. The video will stay paused.'):
          t('Avisaremos que volviste sin interrumpir el vídeo.','Let everyone know you’re back without interrupting playback.')):
        r.paused?t('Avisaremos en el chat que vuelves pronto. El vídeo seguirá en pausa.','We’ll tell the room you’ll be right back. The video will stay paused.'):
          t('Avisaremos en el chat que vuelves pronto. Tú eliges si el vídeo sigue.','We’ll tell the room you’ll be right back. You decide if the video keeps playing.')
      if(finished){
        title.textContent=entry?t('¿Ya volviste?','Are you back?'):t('¿Un descanso antes de seguir?','Taking a break?')
        info.textContent=entry?t('La sala sabrá que volviste. Tú eliges si quieres continuar.','Let the room know you’re back. You decide whether to continue.'):
          t('Avisaremos que vuelves pronto. El siguiente vídeo esperará.','We’ll let everyone know you’ll be back. The next video will wait.')
      }
      function label(b,glyph,value){
        b.replaceChildren(api.icon(glyph,20),el('span','label',value))
        b.setAttribute('aria-label',value)
      }
      if(entry)label(primary,canResume?'play':'duo',canResume?t('Reanudar juntos','Resume together'):t('Ya volví','I’m back'))
      else label(primary,alternative?'pause':'duo',alternative?t('Pausar y avisar','Pause and notify'):t('Avisar que ya vuelvo','Send a break notice'))
      secondary.hidden=!alternative
      if(alternative)label(secondary,entry?'pause':'play',entry?t('Seguir en pausa','Stay paused'):t('Que siga el vídeo','Keep playing'))
      if(secondary.hidden&&document.activeElement===secondary)title.focus({preventScroll:true})
    }
    async function submit(primary){
      const view=prompt
      if(!view||pending)return
      const {turn,key,alternative}=view
      const entry=active()
      if(key!==entry?.key||turn!==s.room.turn||!available()){close();return}
      const transport=primary&&alternative
      pending=true
      trigger.setAttribute('aria-disabled','true')
      view.primary.disabled=view.secondary.disabled=true
      view.box.setAttribute('aria-busy','true')
      view.info.textContent=t('Enviando el aviso…','Sending the notice…')
      const supported=s.room.features?.breaks
      try{
        let sent
        if(entry){
          sent=supported?await post(s,'control',{action:'back',key,resume:transport,language:api.en?'en':'es'}):
            await post(s,'chat',{type:'chat',text:t('Ya volví','I’m back')})
        }else{
          sent=transport?await post(s,'control',{action:'away'}):await post(s,'chat',{type:'away'})
        }
        if(!panel.isConnected||turn!==s.room.turn)return
        if(sent&&!supported)legacy=entry?null:{turn,key:'local',until:Date.now()+600000}
        if(sent&&entry&&transport&&s.room.paused)api.notice(t('La sala sigue en pausa. Confirmen antes de continuar.','The room is still paused. Check in before resuming.'))
        if(prompt===view){
          if(sent||s.offline||active()?.key!==key)close()
          else{
            view.box.removeAttribute('aria-busy')
            view.primary.disabled=view.secondary.disabled=false
            view.info.textContent=t('No se pudo enviar. Inténtalo otra vez.','Couldn’t send. Try again.')
          }
        }
      }finally{
        pending=false
        if(panel.isConnected)render()
      }
    }
    function render(){
      const entry=active()
      const on=!!entry
      trigger.disabled=!available()
      trigger.setAttribute('aria-disabled',String(pending||!available()))
      if(on!==lastKey){
        lastKey=on
        trigger.dataset.caption=on?t('Ya volví','I’m back'):t('Ya vuelvo','Be right back')
        trigger.title=on?t('Avisar que volví','Announce my return'):t('Ya vuelvo','Be right back')
        trigger.setAttribute('aria-label',trigger.title)
        panel.classList.toggle('nwb-out',on)
      }
      if(entry&&s.room.paused){
        play.title=t('Ya volví','I’m back')
        play.setAttribute('aria-label',play.title)
        play.setAttribute('aria-haspopup','dialog')
        if(!play.querySelector('.nwb-art'))play.replaceChildren(art('cup',26))
        play.dataset.state='break'
      }else play.removeAttribute('aria-haspopup')
      paint()
    }
    return {render,returning:()=>!!active()&&s.room.paused,open,destroy:()=>close(false)}
  }
})()
