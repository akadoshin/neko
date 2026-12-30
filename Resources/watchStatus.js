;(()=>{
  'use strict'
  // Connection, player and explicit plans are independent. A heartbeat
  // establishes reachability only, never attention or willingness to watch.
  const online=m=>!!m?.joined&&!m.away&&m.online!==false
  function describe(m,{offline,lobby,companion,finished}){
    if(offline)return 'unknown'
    if(!m.joined)return 'invited'
    if(!online(m))return 'reconnecting'
    if(m.break)return 'away'
    if(m.intent==='done')return 'done'
    if(m.intent==='choose')return 'choose'
    if(m.vote)return 'next'
    if(m.mismatch)return 'mismatch'
    if(!lobby&&!companion&&(m.waiting||!m.ready))return 'loading'
    if(m.ended||finished&&companion)return 'finished'
    return 'connected'
  }
  function create({s,api,t,node,button,post,render,prompt,change,valid,project,compound,current}){
    const {panel,roster,vote,field,choices,grip,menu,timer,phase}=s.ui
    const states={
      unknown:t('Sin datos','Unknown'),invited:t('Invitación enviada','Invited'),
      connected:t('En la sala','In the room'),reconnecting:t('Sin conexión','Disconnected'),
      away:t('Ya vuelvo','Be right back'),loading:t('Cargando','Loading'),mismatch:t('Otra edición','Different cut'),
      done:t('Hasta aquí','Done for today'),choose:t('Otra cosa','Something else'),
      next:t('Otro episodio','One more'),finished:t('Terminó','Finished')
    }
    let previous,turn,manual=false,pending=false,lastEnd=false,headerKey,proposalsKey
    const plan=node('section','plan'),rosterLabel=t('Personas en la sala','People in the room')
    const intro=node('div','plan-intro')
    const planTitle=node('strong','plan-title',t('¿Seguimos?','One more?'))
    const explanation=node('p','plan-copy'),suggestions=node('div','suggestions')
    const folded=node('small','partner'),live=node('span','status-live')
    live.setAttribute('role','status')
    live.setAttribute('aria-atomic','true')
    roster.setAttribute('role','group')
    roster.setAttribute('aria-label',rosterLabel)
    timer.after(folded)
    panel.append(live)
    plan.setAttribute('aria-label',t('Decidir qué ver después','Decide what to watch next'))
    plan.id='njw-next-plan'
    const expand=button('down',t('¿Qué vemos después?','What should we watch next?'),()=>toggle(!manual))
    expand.setAttribute('aria-controls',plan.id)
    expand.className='njw-plan-toggle'
    expand.append(node('span','',t('Después','Up next')))
    s.ui.identity.append(expand)
    const choose=button('duoHug',t('Otra cosa','New title'),()=>send('choose'),true)
    const done=button('duoSleepy',t('Hasta aquí','I’m done'),()=>send('done'),true)
    choose.dataset.intent='choose';done.dataset.intent='done'
    vote.dataset.intent='next'
    const offer=button('search',t('Proponer un título','Suggest a title'),propose,true)
    offer.className='njw-suggest'
    const collapse=button('down',t('Ocultar opciones','Hide choices'),()=>toggle(false))
    intro.append(planTitle,collapse)
    choices.before(plan)
    choices.append(choose,done)
    plan.append(intro,choices,explanation,suggestions,offer)
    const shortcut=button('duoHug',t('¿Qué vemos después?','What should we watch next?'),()=>{
      menu.close();toggle(true)
    },true)
    s.ui.options.prepend(shortcut)
    function toggle(show){
      manual=show
      render(s)
      if(show){
        const first=choices.querySelector('button:not([hidden]):enabled')
        first?.focus({preventScroll:true})
        plan.scrollIntoView({block:'nearest'})
      }else{
        const target=expand.offsetWidth?expand:s.ui.chat
        target.focus({preventScroll:true})
      }
    }
    function changeText(element,text){
      if(element.textContent!==text)element.textContent=text
    }
    function own(){return s.room.members.find(m=>m.id===s.room.me)}
    function stopRequested(){
      return s.room.members.find(m=>m.id!==s.room.me&&m.intent==='done'&&online(m))
    }
    function waitingForBreak(){
      const r=s.room
      return r.duration>0&&(s.ended||r.seconds>=r.duration||r.members.some(m=>m.ended))&&
        r.members.some(m=>online(m)&&m.break)
    }
    function explainStop(){
      if(waitingForBreak())return t('El siguiente vídeo esperará a que termine el descanso.','The next video will wait until the break is over.')
      const peer=stopRequested()
      return (peer?peer.name:t('Alguien','Someone'))+t(' termina aquí. La sala sigue abierta.',' is done for today. The room stays open.')
    }
    async function send(intent,proposal){
      if(!current(s)||s.offline||pending||s.changing||!s.room.features?.intent)return
      if(own()?.intent===intent&&!proposal)intent=''
      const task={}
      pending=task;render(s)
      try{
        const result=await post(s,'intent',{intent,...(proposal?{proposal}:null)})
        if(result&&pending===task&&current(s))manual=true
      }finally{
        if(pending===task){pending=false;if(current(s))render(s)}
      }
    }
    function propose(){
      if(!current(s)||!api.social||s.offline||pending)return
      const scope=s.room.turn
      api.social().open(null,{tab:'choose',suggest:true,onPick:async item=>{
        if(!current(s)||s.room.turn!==scope||s.offline||!api.allowed(item))return
        let target
        try{target=item.number?item:await api.resolve(item)}catch{}
        if(!current(s)||s.room.turn!==scope||s.offline)return
        if(!valid(target))return api.notice(t('No encontré un vídeo que se pueda compartir.','No shareable video was found.'))
        prompt(t('¿Proponerlo en la sala?','Suggest it to the room?'),
          t('Los demás verán el título. El vídeo actual seguirá igual.','Everyone will see this title. Playback will stay as it is.'),
          [[t('Proponer','Suggest'),()=>{if(current(s)&&s.room.turn===scope)return send('choose',project(target))},'sendChat']],null,target)
      }})
    }
    function review(id,proposal){
      const scope=s.room.turn
      const fresh=()=>current(s)&&s.room.turn===scope&&s.room.host===s.room.me&&
        s.room.members.some(m=>m.id===id&&online(m)&&m.intent==='choose'&&JSON.stringify(m.proposal)===JSON.stringify(proposal))
      if(!fresh()||!valid(proposal))return
      prompt(t('¿Cambiar para todos?','Switch for everyone?'),
        t('La sala dejará este vídeo y empezará el nuevo en sincronía.','The room will leave this video and start the new one together.'),
        [[t('Cambiar para todos','Switch for everyone'),()=>{
          if(fresh())return change(proposal)
          api.notice(t('La propuesta cambió. Revisa la sala.','The suggestion changed. Check the room.'))
        },'duo']],null,proposal)
    }
    function drawSuggestions(r,canChange){
      const rows=r.members.filter(m=>m.intent==='choose'&&online(m)&&valid(m.proposal))
      const key=JSON.stringify([canChange,rows.map(m=>[m.id,m.name,m.proposal])])
      if(proposalsKey===key)return
      proposalsKey=key
      suggestions.hidden=!rows.length
      suggestions.replaceChildren(...rows.map(m=>{
        const title=compound(m.proposal)
        const row=node('div','proposal'),details=node('div')
        details.append(node('small','',m.id===r.me?t('Tu propuesta','Your suggestion'):m.name+t(' propone',' suggests')),
          node('strong','',title))
        row.append(details)
        if(canChange){
          const start=button('right',t('Revisar ','Review ')+title,()=>review(m.id,m.proposal))
          start.append(node('span','',t('Revisar','Review')))
          row.append(start)
        }
        return row
      }))
    }
    function paint({lobby,canVote,on,elapsed}){
      const r=s.room,mine=own(),modern=r.features?.intent&&!lobby
      const peers=r.members.filter(m=>m.id!==r.me),connected=peers.filter(online)
      const finished=!lobby&&(s.ended||r.duration>0&&r.seconds>=r.duration-.1)
      const nearing=!lobby&&r.duration>0&&r.seconds>=r.duration-10
      if(turn!==r.turn){
        turn=r.turn;manual=false;lastEnd=false;pending=false;headerKey=proposalsKey=undefined
      }
      if(finished&&!lastEnd)manual=true
      if(lastEnd&&!nearing)manual=false
      lastEnd=finished
      const rows=r.members.map(m=>{
        const kind=describe(m,{offline:s.offline,lobby,companion:r.mode==='sofa'&&m.id!==r.host,finished})
        return {m,kind,label:states[kind]}
      })
      const head=JSON.stringify(rows.map(({m,kind})=>[m.id,m.name,m.avatar,m.color,kind,m.break?.key]))
      if(headerKey!==head){
        headerKey=head
        const partner=peers.length===1&&peers[0].joined&&peers[0]
        field.placeholder=partner&&partner.name.length<=12?t('Mensaje para ','Message ')+partner.name+'…':
          peers.length>1?t('Escribe al grupo…','Message the room…'):t('Escribe un mensaje…','Write a message…')
        field.setAttribute('aria-label',field.placeholder)
        roster.replaceChildren(...rows.map(({m,kind,label})=>{
          const person=node('span',online(m)&&!s.offline?'present':'absent')
          person.dataset.state=kind
          const portrait=Number.isInteger(m.avatar)&&globalThis.NekoAvatars?.draw(m.avatar,m.color,26,true)
          if(portrait){portrait.setAttribute('aria-hidden','true');person.append(portrait)}
          const names=node('span','who')
          names.append(node('bdi','',m.id===r.me?t('Tú','You'):m.name),node('small','',label))
          person.append(names)
          person.title=m.name+' · '+label
          if(kind==='away'){person.dataset.break='true';person.append(NekoWatchBreakArt('cup',16))}
          return person
        }))
        const left=previous?.filter(m=>m.joined&&!r.members.some(other=>other.id===m.id))||[]
        if(left.length)api.notice(left.map(m=>m.name).join(', ')+t(' · Ya no está en la sala',' · No longer in the room'))
        const description=rows.filter(v=>v.m.id!==r.me).map(v=>v.m.name+' · '+v.label).join('. ')
        if(previous)changeText(live,description)
        previous=r.members
        s.ui.wake()
      }
      const others=rows.filter(v=>v.m.id!==r.me)
      const primary=['reconnecting','away','mismatch','done','loading','choose','next','finished']
        .map(kind=>others.find(v=>v.kind===kind)).find(Boolean)
      const highlight=!!(primary&&!s.offline&&!lobby)
      folded.hidden=!highlight
      timer.hidden=lobby||highlight
      if(highlight){
        changeText(folded,primary.m.name+' · '+primary.label)
        folded.dataset.state=primary.kind
      }
      changeText(timer,elapsed)
      changeText(phase,finished&&!s.offline&&!r.holding?t('Fin','Finished'):on)
      if(!s.expanded){
        const info=primary&&!s.offline?primary.m.name+' · '+primary.label+'. ':''
        const label=info+t('Abrir sala. Arrastra o usa las flechas para mover.','Open room. Drag or use arrow keys to move.')
        if(grip.title!==label){grip.title=label;grip.setAttribute('aria-label',label)}
      }
      const conflict=stopRequested()
      const interrupted=!!(s.offline||!connected.length||peers.some(m=>m.joined&&!online(m)))
      const freezes=!!(pending||s.offline||s.changing||s.preparing)
      expand.hidden=shortcut.hidden=!modern
      expand.setAttribute('aria-expanded',String(!!manual))
      plan.hidden=modern?!manual:!canVote
      plan.classList.toggle('njw-legacy',!modern)
      panel.classList.toggle('njw-planning',!plan.hidden&&!!modern)
      panel.classList.toggle('njw-finale',!!(finished&&modern))
      intro.hidden=explanation.hidden=choose.hidden=done.hidden=!modern
      vote.hidden=!canVote
      vote.disabled=freezes||!mine?.vote&&!!(modern&&(mine?.break||interrupted||conflict))
      if(canVote){
        const name=mine?.vote?t('Retirar voto','Cancel vote'):t('Siguiente','Next episode')
        const joined=r.members.filter(m=>m.joined)
        const label=name+' · '+joined.filter(m=>m.vote).length+'/'+joined.length
        const text=modern?(mine?.vote?t('Quitar voto','Undo vote'):t('Siguiente','Next')):label
        if(vote.textContent!==text)vote.replaceChildren(api.icon('next',22),node('span','',text))
        vote.setAttribute('aria-pressed',String(!!mine?.vote));vote.setAttribute('aria-label',label)
      }
      if(!modern){offer.hidden=suggestions.hidden=true;return}
      choose.disabled=done.disabled=freezes||!!mine?.break
      choose.setAttribute('aria-pressed',String(mine?.intent==='choose'))
      done.setAttribute('aria-pressed',String(mine?.intent==='done'))
      const another=connected.find(m=>m.intent==='choose')
      const voted=connected.filter(m=>m.vote)
      const ready=voted.length===connected.length&&connected.length>0
      const planOpen=another||mine?.intent==='choose'
      offer.hidden=!(api.social&&planOpen)
      offer.disabled=freezes||!!mine?.break
      const canChange=r.host===r.me&&!s.pulse?.tv&&r.features.change&&!interrupted&&!conflict&&!waitingForBreak()&&!freezes
      drawSuggestions(r,canChange)
      const ownDone=mine?.intent==='done'
      changeText(planTitle,nearing?t('¿Seguimos?','One more?'):t('Después de esto','After this'))
      const line=s.offline?t('Reconectando con la sala…','Reconnecting to the room…'):
        interrupted?t('Esperando a que se conecten.','Waiting for everyone to connect.'):
        mine?.break?t('Marca tu regreso para continuar.','Check back in to continue.'):
        ownDone?t('Tu plan es terminar aquí. Puedes seguir en el chat.','You’re done for today. You can stay in the chat.'):
        conflict?explainStop():
        peers.some(m=>m.break)?t('Esperando a que vuelvan de la pausa.','Waiting for everyone to return.'):
        another&&!mine?.intent?another.name+t(' prefiere otro título. Puedes proponer uno.',' would prefer another title. Suggest one below.'):
        planOpen?t('Pueden proponer títulos. Quien creó la sala decide cuándo cambiar.','Suggest titles here. The host decides when to switch.'):
        mine?.vote&&ready?t('Esperando a que las pantallas estén listas.','Waiting for the screens to be ready.'):
        mine?.vote?t('Ya votaste. Falta la decisión de ','Your vote is in. Waiting for ')+connected.filter(m=>!m.vote).map(m=>m.name).join(', ')+'.':
        canVote&&ready?(voted.length===1?voted[0].name+t(' quiere seguir. ',' wants to continue. '):t('Solo faltas tú. ','Everyone else is ready. '))+
          t('Si eliges Siguiente, empiezan juntos.','Choose Next to start together.'):
        canVote?t('El siguiente empieza cuando todos voten por él.','The next episode starts when everyone votes for it.'):
        nearing?t('Pueden elegir otro título o terminar por hoy.','Pick another title or call it a day.'):
        t('Comparte tu plan sin interrumpir el vídeo.','Share your plans without interrupting playback.')
      changeText(explanation,line)
    }
    return {paint,preventSwitch:()=>!!stopRequested()||waitingForBreak(),explainStop,open:()=>toggle(true)}
  }
  globalThis.NekoWatchStatus=create
})()
