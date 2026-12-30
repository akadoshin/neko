;(()=>{
  'use strict'
  const tr=(es,en)=>globalThis.NekoLocale?.english?en:es
  const face=(size,mood='idle')=>NekoAvatars.mika(null,size,mood)
  const safe=row=>!row?.privateVideo&&!!globalThis.NekoMikaGoals?.safe(row)
  const focus=node=>{if(node?.isConnected&&!node.closest('[hidden],[inert]'))node.focus({preventScroll:true})}

  function connect(api){
    const {studio,agent,el,btn,state,bar}=api
    const owner=globalThis.profileBook?.active,session=globalThis.nekoSession
    const current=()=>owner===globalThis.profileBook?.active&&session===globalThis.nekoSession&&!api.locked()
    const allowed=()=>current()&&state.assistantAI===true&&state.mikaAgent!==false
    const mode=()=>state.mikaPresence||'balanced'
    const reference=()=>allowed()&&safe(api.context())?api.context():null
    const scope=()=>{
      const context=allowed()&&!api.context()?api.scope():null
      return context?{...context,rows:context.rows.filter(safe)}:null
    }
    const anchor=bar.querySelector('#askMika')
    const dock=el('aside','mp-dock'),status=el('span','mp-status')
    dock.id='mika-dock'
    dock.classList.toggle('mp-mobile',!!globalThis.nekoPhone)
    dock.hidden=true
    dock.setAttribute('aria-label','Mika')
    status.setAttribute('role','status')
    status.setAttribute('aria-atomic','true')
    document.body.append(dock,status)
    const seen=new Set()
    let chatView,panelView,titleButton,flight,speech,timer,returnTimer
    let line,priority,listing,phase='idle',silent=false,minutes=0
    const canClose=()=>panelView?.options.canClose?.()!==false
    const button=()=>titleButton?.isConnected?titleButton:anchor
    const selected=()=>!dock.hidden&&!dock.inert
    const labels=()=>({
      thinking:tr('Mika está pensando','Mika is thinking'),
      ready:tr('Mika respondió','Mika replied'),
      error:tr('Mika necesita tu atención','Mika needs your attention'),
      idle:tr('Preguntar a Mika','Ask Mika')
    })
    function badge(){
      const unread=!selected()||!!panelView
      const value=unread?phase:'idle'
      for(const b of [anchor,titleButton]){
        if(!b)continue
        const label=selected()&&!panelView?tr('Minimizar a Mika','Minimize Mika'):labels()[value]
        b.setAttribute('aria-expanded',String(selected()))
        b.setAttribute('aria-controls',dock.id)
        b.setAttribute('aria-label',label)
        b.title=label+(!globalThis.nekoPhone?' (⌘J)':'')
        b.dataset.mika=value
        const actor=b.querySelector('.nv-mika')
        if(actor)NekoAvatars.react(actor,({thinking:'think',ready:'happy',error:'oops'})[value]||'idle')
      }
      const name=anchor.querySelector('span')
      if(name)name.textContent=value==='ready'?tr('Leer','Read'):value==='thinking'?'Mika…':'Mika'
    }
    function chatStatus(value){
      if(!current())return
      const before=phase
      phase=selected()&&!panelView&&value!=='thinking'?'idle':value
      badge()
      status.textContent=phase==='ready'||phase==='error'?labels()[phase]:''
      if(before==='thinking'&&phase==='ready'&&mode()!=='quiet'&&!api.busy()&&!selected()&&!document.hidden&&!studio.active){
        const b=button()
        if(!b.isConnected||b.closest('[inert]')||document.querySelector('dialog:modal'))return
        if(!api.reduce())b.animate?.([{transform:'scale(1)'},{transform:'scale(1.12) rotate(-4deg)'},{transform:'scale(1)'}],{duration:430})
        if(!titleButton&&!bar.querySelector('#searchbox.expanded')){
          b.dataset.reply=tr('Ya te respondí','Your reply is ready')
          clearTimeout(returnTimer)
          returnTimer=setTimeout(()=>delete b.dataset.reply,4600)
        }
      }
    }
    function viewport(){
      if(!globalThis.nekoPhone||dock.hidden)return
      const v=window.visualViewport
      const keyboard=globalThis.nekoKeyboardVisible?.(v)??(v&&v.scale===1&&innerHeight-v.height>100)
      dock.classList.toggle('mp-keyboard',!!keyboard)
      dock.style.setProperty('--mp-vh',(v?.height||innerHeight)+'px')
      dock.style.setProperty('--mp-y',(v?.offsetTop||0)+'px')
    }
    if(globalThis.nekoPhone){
      visualViewport?.addEventListener('resize',viewport)
      visualViewport?.addEventListener('scroll',viewport)
      window.addEventListener('resize',viewport)
      let grab=null
      dock.addEventListener('touchstart',e=>{
        grab=e.touches.length===1&&!e.target.closest('button,input,select')&&
          e.target.closest('.ns-chat-head,.mp-panel>header')?e.touches[0]:null
      },{passive:true})
      const release=e=>{
        const start=grab
        grab=null
        dock.style.removeProperty('translate')
        if(!start||e.type==='touchcancel'||!selected())return
        const touch=e.changedTouches[0]
        if(!touch)return
        const distance=touch.clientY-start.clientY
        if(distance>56&&distance>Math.abs(touch.clientX-start.clientX)*1.5)back()
      }
      dock.addEventListener('touchmove',e=>{
        if(!grab)return
        if(e.touches.length!==1){grab=null;dock.style.removeProperty('translate');return}
        if(!api.reduce())dock.style.translate='0 '+Math.min(70,Math.max(0,e.touches[0].clientY-grab.clientY)*.56)+'px'
      },{passive:true})
      for(const name of ['touchend','touchcancel'])dock.addEventListener(name,release)
    }
    // Transform the surface itself. Cloning a live conversation would duplicate IDs and private text.
    function morph(enter,source){
      flight?.cancel()
      if(document.hidden||api.reduce()||!dock.animate)return
      const to=dock.getBoundingClientRect(),from=source?.getBoundingClientRect()
      if(!to.width||!to.height)return
      const x=(from?.width?from.left+from.width/2:to.right-30)-to.left
      const y=(from?.height?from.top+from.height/2:to.top)-to.top
      const clamp=(n,max)=>Math.min(max-20,Math.max(20,n))
      const cx=clamp(x,to.width),cy=clamp(y,to.height)
      // Open a window in the page, keeping the text at its reading size throughout.
      const mask=(radius,round)=>{
        const edges=[cy,to.width-cx,to.height-cy,cx].map(n=>Math.max(0,n-radius)+'px')
        return 'inset('+edges.join(' ')+' round '+round+'px)'
      }
      const start={clipPath:mask(18,20),opacity:.18,transform:'translate('+(x-cx)+'px,'+(y-cy)+'px)'}
      const slit={clipPath:mask(75,32),opacity:1,transform:'translateY(0)'}
      const end={clipPath:mask(Math.max(to.width,to.height),16),transform:'translateY(0)',opacity:1}
      flight=dock.animate(enter?[start,{...slit,offset:.24},end]:[end,start],
        {duration:enter?420:210,easing:enter?'cubic-bezier(.14,.63,.2,1)':'cubic-bezier(.44,0,.77,.32)'})
      return flight
    }
    let tick
    function clockPreview(){
      clearTimeout(tick)
      const slider=dock.querySelector('.mp-duration input')
      if(!slider||document.hidden||!selected()||panelView||!current())return
      slider.dispatchEvent(new Event('mp-clock'))
      tick=setTimeout(clockPreview,60010-Date.now()%60000)
    }
    document.addEventListener('visibilitychange',()=>{
      // WebKit suspends animation completion while the host window is occluded.
      if(document.hidden){
        flight?.cancel()
        if(dock.inert)dock.hidden=true
      }
      clockPreview()
    })
    function show(kind){
      quietTitle()
      delete anchor.dataset.reply
      const first=!selected()
      const origin=document.activeElement?.matches?.('.mp-action,.mp-title,#askMika')?document.activeElement:button()
      dock.inert=false
      dock.hidden=false
      dock.dataset.surface=kind
      viewport()
      if(first)morph(true,origin)
      clockPreview()
      document.body.classList.add('mp-visible')
      titleButton?.closest('.sheet')?.setAttribute('aria-owns',dock.id)
      revealLine()
      badge()
    }
    function hide(){
      if(!selected())return
      dock.style.removeProperty('translate')
      clearTimeout(tick)
      dock.inert=true
      titleButton?.closest('.sheet')?.removeAttribute('aria-owns')
      document.body.classList.remove('mp-visible')
      const end=()=>{if(!selected())dock.hidden=true}
      const animation=morph(false,button())
      if(animation)animation.onfinish=end
      else end()
      revealLine()
      badge()
    }
    function hideChat(){
      if(!panelView)hide()
      if(!chatView?.node.isConnected)chatView=null
    }
    function chat(view){
      if(!current()||api.busy()||!canClose()){view.minimize();return false}
      api.prepare()
      panelView?.node.close()
      chatView=view
      if(view.node.parentNode!==dock)dock.append(view.node)
      view.node.inert=false
      show('chat')
      return true
    }
    function panel(options){
      if(!allowed()||!canClose())return false
      if(studio.active||document.querySelector('dialog:modal'))return null
      const previous=panelView?.previous||document.activeElement
      panelView?.node.close()
      const node=el('div','mp-panel')
      panelView={node,options,previous}
      node.setAttribute('role','region')
      node.setAttribute('open','')
      node.open=true
      if(chatView)chatView.node.inert=true
      node.close=()=>{
        if(!node.open)return
        node.open=false
        node.removeAttribute('open')
        node.remove()
        if(panelView?.node===node)panelView=null
        node.dispatchEvent(new Event('close'))
        queueMicrotask(()=>{
          if(panelView||!selected())return
          if(studio.chatOpen&&chatView){
            chatView.node.inert=false
            show('chat')
            chatStatus(phase)
          }else hide()
          focus(previous?.isConnected?previous:button())
        })
      }
      dock.append(node)
      show(options.kind)
      return node
    }
    function minimize(){
      if(!canClose())return
      panelView?.node.close()
      if(studio.chatOpen)studio.minimize()
      hide()
    }
    function toggle(){
      if(!current()||api.busy()||!canClose())return
      if(panelView){
        panelView.node.close()
        if(studio.chatOpen)return
      }else if(studio.chatOpen){minimize();return}
      studio.open('chat')
    }
    function back(){
      if(!selected()||studio.active||document.querySelector('dialog:modal'))return false
      if(!canClose())return true
      if(panelView?.options.back)panelView.options.back()
      else if(panelView)panelView.node.close()
      else minimize()
      return true
    }
    function key(event){
      if(!selected())return false
      if(event.key==='Escape'){
        if(!event.repeat&&!back())return false
        event.preventDefault()
        return true
      }
      if(event.key==='Tab'&&titleButton){
        const items=[...dock.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
          .filter(n=>n.tabIndex>=0&&!n.disabled&&!n.closest('[inert]')&&n.getClientRects().length)
        const first=items[0],last=items.at(-1)
        const target=event.target
        if(first&&(target===titleButton&&!event.shiftKey||target===first&&event.shiftKey||target===last&&!event.shiftKey)){
          event.preventDefault()
          focus(target===titleButton?first:titleButton)
          return true
        }
      }
      return dock.contains(event.target)
    }
    function quietTitle(){
      clearTimeout(timer)
      speech?.remove()
      speech=null
    }
    function leaveTitle(){
      quietTitle()
      titleButton=null
      revealLine()
    }
    function title(container,item){
      leaveTitle()
      if(!allowed()||!safe(item))return
      const b=titleButton=btn('mp-title',labels().idle,toggle,'',0,false)
      b.append(face(31))
      container.append(b)
      revealLine()
      badge()
      if(mode()!=='companion'||silent||seen.has('title')||selected()||!state.assistantCloud&&!minutes)return
      timer=setTimeout(()=>{
        if(!b.isConnected||b!==titleButton||selected()||!reference()||document.hidden||phase!=='idle'||
           b.closest('.backdrop')?.scrollTop>20||!allowed()||mode()!=='companion')return
        seen.add('title')
        speech=btn('mp-speech',minutes?tr('Plan de ','Plan · ')+minutes+' min':state.learning?tr('¿Va con mis gustos?','Is it my kind of show?'):
          tr('¿De qué trata?','What’s it about?'),()=>{
            const message=speech.textContent
            quietTitle()
            if(minutes)plan(item)
            else studio.open('chat',message)
          })
        b.before(speech)
        const retreat=()=>{
          if(speech?.matches(':focus,:hover'))timer=setTimeout(retreat,1200)
          else quietTitle()
        }
        timer=setTimeout(retreat,6500)
      },1800)
    }
    function revealLine(){
      for(const entry of [line,listing]){
        if(!entry)continue
        entry.hidden=!entry.childElementCount||silent||mode()==='quiet'||!allowed()
        entry.inert=selected()||!!titleButton
        entry.classList.toggle('mp-hush',entry.inert)
      }
    }
    function offer(slot,idea){
      if(!slot)return
      slot.replaceChildren()
      if(idea&&allowed()&&!silent&&mode()!=='quiet'){
        const action=btn('mp-action',idea.text+' · '+idea.label,idea.action,'',0,false)
        const actor=slot===listing?api.icon('clock',18):face(40,idea.kind==='recap'?'curious':'idle')
        const words=el('span','mp-words',idea.text)
        const cta=el('strong','',idea.label)
        cta.append(api.icon('right',15))
        action.append(actor,words,cta)
        if(slot!==listing)action.onpointerenter=e=>{if(e.pointerType==='mouse'&&!api.reduce())NekoAvatars.react(actor,'wink')}
        slot.append(action)
        if(idea.timed)slot.append(clock(action))
        slot.append(btn('mp-dismiss',tr('Ocultar sugerencias por esta sesión','Hide suggestions for this session'),()=>{
          silent=true
          idea.dismiss?.()
          quietTitle()
          revealLine()
          focus(button())
        },'close',15,false))
      }
      revealLine()
    }
    function clock(action){
      const label=tr('Tiempo disponible en minutos','Available time in minutes')
      const field=el('label','mp-budget')
      const input=el('input')
      input.type='number'
      input.min=1
      input.max=1440
      input.step=1
      input.inputMode='numeric'
      input.setAttribute('aria-label',label)
      input.placeholder='—'
      input.value=minutes||''
      input.oninput=()=>{
        const ok=input.validity.valid
        action.disabled=!ok
        input.setAttribute('aria-invalid',String(!ok))
        if(ok)minutes=Number(input.value)
      }
      input.onkeydown=e=>{
        if(e.key==='Enter'&&input.reportValidity()){
          e.preventDefault()
          input.blur()
          action.click()
        }
        if(e.key==='Escape'){
          e.preventDefault()
          input.value=minutes||''
          input.oninput()
          focus(action)
        }
      }
      field.title=label
      field.append(api.icon('clock',16),input,el('span','','min'))
      return field
    }
    function plan(row){
      if(!allowed())return
      if(!minutes)return agent.open({},row)
      if(!row){
        const filters=scope()
        return agent.open({action:'watch',minutes,...(filters?{source:'results',scope:filters}:{})})
      }
      agent.open({action:'watch',explicit:true,minutes},row)
    }
    function hint(next){
      priority=next
      if(!line)return true
      let idea=next
      if(!idea&&allowed()&&mode()!=='quiet'){
        const row=state.remember&&api.continuing().find(safe)
        const left=row&&!row.advance&&row.seconds>0&&row.duration>row.seconds?Math.ceil((row.duration-row.seconds)/60):0
        if(row||mode()==='companion'){
          const resume=left?tr('Te quedan '+left+' min de ','You have '+left+' min left of ')+row.title:
            row?tr('¿Seguimos con ','Continue with ')+row.title+'?':tr('¿Cuánto tiempo tienes hoy?','How much time do you have?')
          idea={text:resume,timed:true,label:tr('Armar plan','Plan a session'),action:()=>plan(row||undefined)}
        }
      }
      offer(line,idea)
      return true
    }
    function home(zone){
      line=el('div','mp-line')
      line.hidden=true
      zone.append(line)
    }
    function results(page){
      if(!page?.querySelector('.ne')||!allowed())return
      if(!listing||listing.parentNode!==page){
        listing=el('div','mp-line mp-results')
        page.querySelector('.ne').after(listing)
      }
      const rows=page.local
      const minimum=mode()==='companion'?1:8
      let count=0
      const enough=mode()!=='quiet'&&api.filtered()&&Array.isArray(rows)&&rows.some(row=>safe(row)&&++count>=minimum)
      if(listing.dataset.active===String(!!enough))return
      listing.dataset.active=String(!!enough)
      offer(listing,enough?{text:tr('Con estos filtros','With these filters'),
        label:tr('Planear con Mika','Plan with Mika'),action:()=>plan()}:null)
    }
    function navigate(){
      line=priority=listing=null
      if(globalThis.nekoPhone&&selected()&&!document.documentElement.classList.contains('pad-split'))minimize()
    }
    function planTogether(id,selection,leave){
      if(!allowed()||api.busy()||!canClose()||
        !globalThis.nekoTogether?.mikaPeers?.().some(person=>person.id===id))return false
      const {format,minutes,genre}=selection
      leave()
      return agent.open({action:'watch',audience:'pair',source:'shared',minutes,format,include:genre?[genre]:[]},undefined,id)
    }
    function reset(){
      quietTitle()
      clearTimeout(returnTimer)
      delete anchor.dataset.reply
      panelView?.node.close()
      studio.resetChat()
      chatView=null
      phase='idle'
      minutes=0
      priority=null
      line?.replaceChildren()
      listing?.replaceChildren()
      hide()
      status.textContent=''
      badge()
    }
    function refresh(){
      const choices=document.querySelector('.ns-controls .mp-modes')
      if(choices)choices.disabled=!allowed()
      if(mode()==='quiet')delete anchor.dataset.reply
      if(!allowed())quietTitle()
      if(!state.assistantAI||!current())reset()
      else if(!allowed())panelView?.node.close()
      hint(priority)
      if(listing)delete listing.dataset.active
      results(api.main.querySelector('.catalog'))
      badge()
    }
    function preferences(controls){
      const field=el('fieldset','mp-modes')
      field.append(el('legend','',tr('Mika contigo','Mika by your side')))
      const entries=[
        ['quiet',tr('Discreta','Quiet'),tr('Solo cuando la llamas.','Only when you ask.')],
        ['balanced',tr('Equilibrada','Balanced'),tr('Te ayuda a retomar series, planes y búsquedas.','Helps you pick up series, plans and searches.')],
        ['companion',tr('Compañera','Companion'),tr('También te da ideas al explorar y abrir una ficha.','Also offers ideas as you explore and open titles.')]
      ]
      const detail=el('p')
      const update=()=>{
        detail.textContent=entries.find(([value])=>value===mode())[2]
        field.disabled=!allowed()
      }
      for(const [value,label] of entries){
        const choice=el('label'),radio=el('input')
        radio.type='radio'
        radio.name='mikaPresence'
        radio.value=value
        radio.checked=mode()===value
        radio.onchange=()=>{
          if(!radio.checked)return
          state.mikaPresence=value
          silent=false
          seen.clear()
          api.persist()
          update()
          refresh()
        }
        choice.append(radio,el('span','',label))
        field.append(choice)
      }
      field.append(detail)
      controls.append(field)
      update()
    }
    badge()
    return {chat,chatStatus,panel,hideChat,back,key,toggle,minimize,reference,scope,home,hint,results,
      title,leaveTitle,navigate,planTogether,preferences,refresh,reset,allowed,mode,get visible(){return selected()}}
  }
  globalThis.NekoMikaPresence=Object.freeze({connect})
})()
