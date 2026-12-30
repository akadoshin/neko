;(()=>{
  'use strict'
  const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
  const same=(a,b)=>!!(a&&b&&(a.source||'jk')===b.source&&a.slug===b.slug&&String(a.number)===b.number)
  const integer=n=>Number.isFinite(n)?Math.max(0,Math.min(86399,Math.floor(n))):0
  const node=(tag,kind,text)=>{
    const n=document.createElement(tag)
    if(kind)n.className='njw-'+kind
    if(text!=null)n.textContent=text
    return n
  }
  globalThis.NekoWatch=api=>{
    const t=(es,en)=>api.en?en:es
    const {types,names}=NekoWatchStickers(api.en)
    const button=(name,label,fn,visible=false)=>{
      const b=node('button')
      b.type='button'
      if(name&&!visible)b.title=label
      b.setAttribute('aria-label',label)
      if(name)b.append(api.icon(name,20))
      if(!name||visible)b.append(node('span','',label))
      b.onclick=fn
      return b
    }
    const sticker=value=>api.icon('duo'+value[0].toUpperCase()+value.slice(1),33)
    const remember=()=>api.state()?.remember!==false
    const valid=item=>!!item&&api.allowed(item)&&['jk','av','tio'].includes(item.source||'jk')&&
      /^\d{1,6}(?:\.\d{1,3})?$/.test(item.number??'')&&!item.private&&!item.privateVideo&&!item.hidden&&!item.isAdult&&!item.adult&&
      !item.local&&!item.offline&&!(Array.isArray(item.genres)&&item.genres.some(g=>/^(adultos?|hentai|18\+)$/i.test(g)))
    const project=item=>({
      source:item.source||'jk',slug:item.slug,title:String(item.title||'').trim().slice(0,160),
      number:String(item.number),id:item.id==null?undefined:String(item.id),year:Number(item.year)||undefined,
      presentation:item.presentation,prev:item.prev?String(item.prev):undefined,next:item.next?String(item.next):undefined
    })
    const part=item=>['film','movie','single'].includes(item.presentation)?'':
      (item.presentation==='parts'?t('Parte ','Part '):t('Episodio ','Episode '))+item.number
    const chooseLater=t('Por elegir','Pick together')
    const compound=item=>item?[item.title,part(item)].filter(Boolean).join(' · '):chooseLater
    const canOpen=row=>valid(row?.item)||row?.lobby===true&&row.item==null
    const hasCompany=r=>r.members.some(v=>v.id!==r.host&&v.joined&&!v.away&&v.online!==false)
    const noItem=()=>api.notice(t('Abre un episodio compatible para empezar.','Open an eligible episode to start.'))
    const retry=()=>api.notice(t('No se pudo conectar. Vuelve a intentarlo.','Could not connect. Please try again.'))
    const fail=r=>{
      if(r?.error==='waiting_for_guest')return api.notice(t('Espera a que alguien se una para empezar.','Wait for someone to join before starting.'))
      if(r?.error==='upgrade_required')return api.notice(t('Actualicen Neko para elegir un título en la sala.','Update Neko to pick a title in the room.'))
      if(r?.error==='invitation_conflict')return api.notice(t('Hay otra invitación en Actividad. Revísala antes de crear una sala.','Review the other invitation in Activity before creating a room.'))
      if(r?.error==='already_live')return api.notice(t('La sala ya está abierta en otro dispositivo.','This room is already open on another device.'))
      if(r?.error==='rate_limited')return api.notice(t('Espera unos segundos.','Wait a few seconds.'))
      if(r?.error==='room_unavailable')return api.notice(t('La sala o invitación ya no está disponible.','This room or invitation is no longer available.'))
      retry()
    }
    const privacy=t('Quien crea la sala elige los vídeos. Se comparte tu nombre y el chat se borra al cerrar la sala.',
      'The host picks what everyone watches. Your name is shared and chat clears when the room closes.')
    let current=null,banner=null,dialog=null,latest=null,generation=0,opening=false
    const ignored=new Set(),uncertain=new WeakSet()
    async function request(op,body){
      // Strip undefined optional metadata before crossing the WKWebView bridge.
      try{return await api.request(JSON.parse(JSON.stringify({op:'watch.'+op,...body})))}catch{return {ok:false,error:'offline'}}
    }
    // Keep prompts modal only for explicit actions. Incoming invites never steal focus.
    function prompt(title,description,actions,content,item,cancelLabel=t('Cancelar','Cancel'),later){
      dialog?.close()
      const d=node('dialog','prompt'),buttons=node('div','choices')
      dialog=d
      const h=node('h2','',title),header=node('header','prompt-head')
      // Focus context first. A long title must not scroll out of sight or
      // open a software keyboard before the viewer chooses an action.
      h.id='njw-heading';h.tabIndex=-1;h.autofocus=true
      d.setAttribute('aria-labelledby',h.id)
      const emblem=node('span','emblem')
      emblem.setAttribute('aria-hidden','true')
      emblem.append(api.icon('duo',68))
      header.append(emblem,h)
      d.append(header)
      if(item){
        const subject=node('div','subject')
        subject.append(node('strong','',item.title))
        if(part(item))subject.append(node('span','',part(item)))
        d.append(subject)
      }
      if(description){
        const context=node('p','',description)
        context.id='njw-context'
        d.setAttribute('aria-describedby',context.id)
        d.append(context)
      }
      if(content)d.append(content)
      for(const [text,fn,glyph] of actions){
        const b=button(glyph||'',text,async()=>{
          if(b.disabled)return
          d.setAttribute('aria-busy','true')
          for(const option of buttons.children)option.disabled=true
          try{
            if(await fn()!==false&&d.open)d.close()
          }catch{retry()}finally{
            d.removeAttribute('aria-busy')
            for(const option of buttons.children)option.disabled=false
          }
        },true)
        buttons.append(b)
      }
      d.oncancel=e=>{if(d.hasAttribute('aria-busy'))e.preventDefault()}
      buttons.append(button('',cancelLabel,()=>{d.close();later?.()}))
      d.append(buttons)
      d.onkeydown=e=>e.stopPropagation()
      d.onclose=()=>{
        if(d===dialog){
          dialog=null
          if(banner)banner.hidden=false
          api.social?.()?.renderCall?.()
        }
        d.remove()
      }
      if(banner)banner.hidden=true
      document.body.append(d);d.showModal()
    }
    function clearBanner(){banner?.remove();banner=null}
    function inbox(watch,directory){
      latest=watch
      // Receipts are private to the participating profile, including the undo action.
      if(watch&&Array.isArray(watch.recent)){
        const local=api.state()?.sharedProgress||[]
        const shown=new Set(watch.recent.map(r=>r.recordId))
        watch.recent.push(...local.filter(r=>!shown.has(r.id)&&current?.room?.turn!==r.id&&valid(r.item))
          .slice(-8).reverse().map(r=>({recordId:r.id,item:r.item,local:true})))
      }
      // The social surface owns the single invitation shown across navigation.
      const standalone=!directory||!api.social?.()?.renderCall
      if(!standalone&&(watch?.invites?.length||directory.inbox?.some(n=>n.kind==='invite'))){clearBanner();return false}
      const row=[...(watch?.invites||[]),...(watch?.pending||[])].find(v=>!ignored.has(v.room)&&canOpen(v))
      if(current||!row||api.nativeActive()){clearBanner();return false}
      if(banner?.dataset.room===row.room)return true
      clearBanner()
      const b=node('aside','invite')
      b.dataset.room=row.room;b.setAttribute('role','status')
      const name=row.type==='receipt'?t('¿Lo viste con ','Did you watch with ')+row.name+'?':t('Invitación de ','Invitation from ')+row.name
      const review=button('',name,()=>open(row))
      review.append(node('small','',compound(row.item)),api.icon('right',17))
      review.setAttribute('aria-label',name+' · '+compound(row.item))
      const emblem=node('span','emblem')
      emblem.append(api.icon('duo',43))
      b.append(emblem,review,
        button('close',t('Ver después','Later'),()=>{ignored.add(row.room);clearBanner()}))
      b.hidden=!!dialog?.open
      document.body.append(b);banner=b
      return true
    }
    async function decline(row){
      const epoch=generation
      const r=await request(row.type==='receipt'?'reject':'decline',{room:row.room,device:NekoSharedProgress.identifier()})
      if(epoch!==generation)return
      if(!r?.ok)return fail(r)
      ignored.add(row.room);clearBanner();api.refresh()
    }
    function edit(row,accept){
      if(!valid(row.item))return noItem()
      if(!remember())return api.notice(t('El historial está en pausa.','Watch history is paused.'))
      const host=node('div','range'),start=node('input'),end=node('input'),total=node('input')
      const readTime=n=>{
        const text=n.value.trim()
        if(!/^\d{1,5}(?::[0-5]\d){0,2}$/.test(text))return NaN
        return text.split(':').reduce((sum,part)=>sum*60+Number(part),0)
      }
      function field(n,name,value,readOnly=false){
        const caption=node('label','',name)
        n.type='text';n.maxLength=8;n.value=clock(integer(value));n.spellcheck=false
        n.onfocus=()=>n.select()
        n.onblur=()=>{
          const seconds=readTime(n)
          if(Number.isFinite(seconds)&&seconds<86400)n.value=clock(seconds)
        }
        n.readOnly=readOnly;caption.append(n);host.append(caption)
      }
      field(start,t('Desde','From'),row.start||0)
      field(end,t('Hasta','To'),row.seconds||row.duration)
      field(total,t('Duración','Duration'),row.duration,accept)
      const warning=node('p','warning')
      warning.id='njw-time-error'
      warning.setAttribute('role','alert')
      function clearIssue(){
        warning.textContent=''
        for(const field of [start,end,total]){
          field.removeAttribute('aria-invalid')
          field.removeAttribute('aria-describedby')
        }
      }
      host.addEventListener('input',clearIssue)
      function invalid(input,message){
        clearIssue()
        warning.textContent=message
        input.setAttribute('aria-invalid','true')
        input.setAttribute('aria-describedby',warning.id)
        input.focus()
        return false
      }
      host.append(node('small','',t('Minutos y segundos (1:30) o segundos (90).','Minutes and seconds (1:30) or seconds (90).')),warning)
      const epoch=generation
      prompt(accept?t('¿Qué parte viste con ','What did you watch with ')+row.name+'?':t('La vimos juntos','We watched together'),
        accept?t('Confirma solo lo que viste.','Confirm only what you watched.'):
          t('La otra persona debe confirmar antes de registrar el episodio.','The other viewer must confirm before it counts.'),
        [[accept?t('Registrar en mi perfil','Add to my history'):t('Pedir confirmación','Ask to confirm'),async()=>{
          const a=readTime(start),b=readTime(end),d=readTime(total)
          for(const field of [start,end,total]){
            const value=readTime(field)
            if(!field.readOnly&&!(value>=0&&value<86400))
              return invalid(field,t('Usa segundos o un tiempo como 1:30.','Enter seconds or a time like 1:30.'))
          }
          if(!(d>0&&d<86400))return invalid(accept?end:total,t('Revisa la duración del vídeo.','Check the video duration.'))
          if(a>=d)return invalid(start,t('El inicio debe ser anterior al final del vídeo.','Start before the video ends.'))
          if(a>=b||b>d)return invalid(end,t('El final debe quedar después del inicio y dentro del vídeo.','End after the start and within the video.'))
          const r=await request(accept?'accept':'propose',{room:row.room,peer:row.peer,item:project(row.item),start:a,seconds:b,duration:d})
          if(epoch!==generation)return
          if(!r?.ok){fail(r);return false}
          if(accept&&!api.progress(r.progress)){
            await request('undo',{room:row.room})
            api.notice(t('No se pudo guardar el avance.','Could not save progress.'));return
          }
          if(accept){ignored.add(row.room);clearBanner()}
          api.notice(accept?t('Avance guardado.','Progress saved.'):t('Solicitud enviada.','Request sent.'));api.refresh()
        },'history'],...(accept?[[t('No la vi','I did not watch'),()=>decline(row)]]:[])],host,row.item)
    }
    const retrospective=(peer,item,seconds,duration)=>edit({peer,item,seconds:seconds||item?.seconds,duration:duration||item?.duration},false)
    function undo(row){
      const epoch=generation
      prompt(t('Deshacer el registro','Undo watch history'),compound(row.item),[[t('Deshacer','Undo'),async()=>{
        const r=row.local?{ok:true}:await request('undo',{room:row.room,recordId:row.recordId})
        if(epoch!==generation)return
        if(!r?.ok)return fail(r)
        const saved=api.progress({room:row.room,recordId:row.recordId,undo:true})
        api.notice(saved?t('Registro deshecho.','Entry undone.'):t('No se modificó tu avance posterior.','Later progress was left intact.'))
        api.refresh()
      }]])
    }
    function start(mode,peers,item,seconds=0,approval=null){
      if(current)return show()
      if(item!=null&&!valid(item)||!item&&approval)return noItem()
      if(api.nativeActive())return api.notice(t('Sal primero de la sala actual.','Leave your current room first.'))
      const episode=item?project(item):null
      const startNow=async consent=>{
        const opened=dialog,epoch=generation
        if(approval&&(uncertain.has(approval.plan)||!await approval.ready()||dialog!==opened||!opened.open||epoch!==generation||current||api.nativeActive()||!valid(item))){
          api.notice(t('La solicitud o el episodio ya cambió.','The request or episode has changed.'))
          return true
        }
        const at=!approval?.plan&&same(api.playing(),episode)&&same(latestPulse,episode)?latestPulse.seconds:seconds
        const payload={mode,peers,item:episode,seconds:episode?integer(at):0}
        if(approval?.request)payload.joinRequest=approval.request
        return enter('start',payload,consent,approval?.plan)
      }
      const actions=[]
      if(remember())actions.push([t('Invitar y guardar mi avance','Invite and save my progress'),()=>startNow(true),'history'])
      actions.push([t('Invitar sin guardar','Invite without saving'),()=>startNow(false),'eyeOff'])
      prompt(approval?t('Invitar a ','Invite ')+approval.name:mode==='sofa'?t('Una pantalla','One screen'):t('Sala compartida','Shared room'),
        (mode==='sofa'?t('El vídeo se verá en este dispositivo. ','The video will play on this device. '):'')+
        (approval?.summary?approval.summary+'. ':'')+(item?t('Tú das la señal cuando se unan. ','You start playback once they join. '):
          t('Pueden conversar antes de elegir un título. ','Chat before picking a title. '))+privacy,actions,null,item)
    }
    function open(row){
      if(row.type==='receipt')return edit(row,true)
      if(current)return show()
      if(!canOpen(row))return noItem()
      if(api.nativeActive())return api.notice(t('Sal primero de la sala actual.','Leave your current room first.'))
      const live=latest?.live?.some(v=>v.room===row.room)
      const companion=row.mode==='sofa'&&(!live||latest?.live?.find(v=>v.room===row.room)?.companion)
      if(companion&&api.playing())return api.notice(t('Cierra tu vídeo para usar solo el mando.','Close your video to use the remote.'))
      const options=[]
      if(remember())options.push([t('Entrar y guardar mi avance','Join and save my progress'),()=>enter('join',{room:row.room},true),'history'])
      options.push([t('Entrar sin guardar','Join without saving'),()=>enter('join',{room:row.room},false),'eyeOff'])
      if(!live)options.push([t('Rechazar invitación','Decline invitation'),()=>decline(row),'close'])
      const title=live?t('Volver a la sala','Rejoin room'):t('Ver con ','Watch with ')+row.name
      prompt(title,(companion?t('Este dispositivo será tu mando. El vídeo seguirá en la otra pantalla. ',
        'Use this device as a remote. The video stays on the other screen. '):'')+privacy,options,null,row.item,
        live?undefined:t('Más tarde','Later'),live?undefined:()=>{
          ignored.add(row.room)
          if(banner?.dataset.room===row.room)clearBanner()
        })
    }

    let latestPulse=null
    const active=()=>!!current
    const validSession=s=>current===s&&s.profile===api.profile()
    const held=r=>r.paused||!!r.holding
    function saveProgress(s,record,force=false){
      if(!record||!remember()||s.profile!==api.profile()||!s.room.consent)return
      const now=Date.now()
      const key=record.recordId+'-'+record.seconds
      if(s.lastKey===key||!force&&s.lastSaved&&s.lastSaved>now-15000)return
      if(api.progress(record)){s.lastKey=key;s.lastSaved=now}
    }
    async function enter(op,payload,consent,plan=null){
      if(current||opening)return
      opening=true
      const epoch=generation,id=NekoSharedProgress.identifier()
      try{
        const r=await request(op,{...payload,lobby:true,device:id,countdown:true,consent:consent&&remember()})
        if(epoch!==generation)return
        if(!r?.ok||!r.state){
          if(plan&&(!r||r.error==='offline'||r.ok)){
            uncertain.add(plan)
            // A lost acknowledgment can still leave a working room and an
            // invitation. Refresh the inbox and never submit this plan twice.
            const snapshot=await api.request({op:'state'}).catch(()=>null)
            if(epoch!==generation)return
            const hosted=snapshot?.watch?.live?.some(row=>row.from===snapshot.me?.id&&same(plan.item,row.item))
            api.refresh()
            api.notice(hosted?t('La sala ya existe. Ábrela en Ver juntos.','A room already exists. Open it in Watch Together.'):
              t('No pude confirmar la invitación. Revisa Ver juntos antes de reenviarla.',
                'I could not verify the invitation. Check Watch Together before resending.'))
            return
          }
          fail(r)
          if(['invitation_conflict','room_unavailable','already_live','upgrade_required'].includes(r?.error)){api.refresh();return}
          return false
        }
        if(op==='start'&&r.state.lobby!==true){
          const {room,turn}=r.state
          await request('leave',{room,device:id,seq:1,turn})
          api.notice(t('El servidor aún no admite salas de espera.','The server does not support waiting rooms yet.'))
          api.refresh()
          return
        }
        if(r.merged){
          plan=null
          api.notice(t('Se invitaron a la vez. Ya comparten sala.','You invited each other. You’re in one room.'))
        }
        if(!plan)globalThis.NekoMikaWatch?.clear()
        if(plan){
          const state=r.state
          const member=payload.peers[0]
          const accepted=state.host===state.me&&same(plan.item,state.item)&&state.members?.some(m=>m.id===member)
          if(!accepted||!globalThis.NekoMikaWatch?.start(plan,member)){
            await request('leave',{room:state.room,device:id,seq:1,turn:state.turn})
            api.notice(t('El plan cambió. Se cerró la sala.','The plan changed. The room was closed.'))
            return
          }
        }
        clearBanner();dialog?.close()
        const s=current={device:id,profile:api.profile(),room:r.state,seq:0,queue:Promise.resolve(),
          busy:0,ended:false,expanded:false,muted:false,pollBudget:14,budgetAt:performance.now()}
        const room=s.room
        api.roomChanged?.()
        s.companion=room.mode==='sofa'&&room.host!==room.me
        s.expanded=s.companion||!!room.lobby
        if(room.lobby&&api.playing())api.pause?.()
        s.ui=mount(s)
        render(s)
        api.refresh()
        if(!room.lobby&&!await prepare(s,!!plan))return
        if(validSession(s)){render(s);schedule(s,0)}
      }finally{opening=false}
    }
    async function prepare(s,reload=false){
      s.ended=false;s.runningMedia=false
      s.refillUntil=0;s.seekingAt=0;s.seekIssued=0;s.waitSent=undefined;s.rangesSeen=false
      s.fastUntil=0;s.seekAt=-Infinity;s.sentReady=0
      if(s.companion)return true
      s.preparing=true
      let ready=false
      try{
        if(valid(s.room.item))ready=!reload&&same(api.playing(),s.room.item)||await api.play(s.room.item,s.room.seconds,reload)
      }catch{}finally{s.preparing=false}
      if(!validSession(s))return false
      if(!ready){
        await close()
        api.notice(t('No encontré esa edición en este dispositivo.','That cut is unavailable on this device.'))
        return false
      }
      s.pulse=same(latestPulse,s.room.item)?latestPulse:null
      synchronize(s,true)
      return true
    }
    function stalled(s){
      const v=s.pulse
      if(s.companion||s.ended)return false
      if(!v||v.mode!=='media'||v.waiting)return true
      if(v.seeking)return !!s.room.seekRevision||performance.now()-s.seekingAt>=220
      // iOS defers the first frame until play. Only accept metadata for
      // a fresh paused load, never for a seek or a previously buffered cut.
      if(globalThis.nekoPhone&&v.paused&&v.readyState===1&&!s.rangesSeen&&!s.room.seekRevision&&
         !s.runningMedia&&performance.now()>=s.refillUntil)return false
      if(v.readyState<2||v.readyState===2&&v.ahead<.15&&v.duration-v.seconds>.3)return true
      // WebKit can decode one frame from a tiny range and report readyState 4
      // while the contiguous stream is empty. If this decoder exposes ranges,
      // wait for the first usable one before acknowledging a cold jump.
      return performance.now()<s.refillUntil&&v.ahead+.05<Math.min(.8*s.room.speed,v.duration-v.seconds)
    }
    function atTarget(s){
      const v=s.pulse
      if(s.ended)return (v?.duration||s.room.duration)-s.room.seconds<=.4
      return !stalled(s)&&v?.mode==='media'&&!v.seeking&&Math.abs(v.seconds-Math.min(v.duration,s.room.seconds))<(v.tv?1.06:.4)
    }
    function synchronize(s,force=false){
      const r=s.room
      if(r.lobby||s.companion||s.preparing||s.browsing||!validSession(s))return
      if(s.ended){
        if(!r.seekRevision||atTarget(s))return
        s.ended=false
      }
      if(r.holding==='edition'){
        api.sync({seconds:s.pulse?.seconds||0,paused:true,speed:r.speed,force:false,waiting:true});return
      }
      const stop=held(r)||s.offline||(document.hidden&&!s.pulse?.tv)
      // WebKit can report the requested time and HAVE_ENOUGH_DATA throughout
      // a remote seek. Re-seeking while it fetches the range cancels the read.
      if(r.seekRevision){
        if(s.seekIssued===r.seekRevision&&s.pulse?.seeking)return
        // A newer jump supersedes even an in-flight seek to an unavailable
        // range. Only suppress repeated assignments for the same revision.
        force=!atTarget(s)
        s.seekIssued=r.seekRevision
      }
      const at=stop?r.seconds:r.seconds+Math.min(.55,(s.rtt||0)/2000)*r.speed
      // Immediately after a hold, a small RTT correction can throw away the
      // first decoded frame and start a new byte range. Let rate sync take it.
      if(!stop&&s.pulse?.paused&&Math.abs(at-s.pulse.seconds)<.2)force=false
      api.sync({seconds:at,speed:r.speed,paused:!!stop,force,waiting:!!r.holding||s.offline})
      if(r.seekRevision&&atTarget(s))nudge(s,16)
    }
    function nudge(s,delay){
      s.nextPulse=Math.min(s.nextPulse??Infinity,performance.now()+delay)
      if(!s.busy)schedule(s)
    }
    function schedule(s,delay){
      clearTimeout(s.timer)
      if(!validSession(s)||document.hidden&&!s.pulse?.tv)return
      const now=performance.now(),r=s.room
      const counting=r.holding==='countdown'&&!s.offline
      const interval=s.offline?3600:counting?Math.max(60,Math.min(490,s.countdownUntil-now)):
        r.holding==='loading'?(now-s.seekAt<1350&&!r.seekRevision?280:970):
        now<s.fastUntil?420:r.paused&&!r.holding?1350:950
      const due=Math.min(delay??interval,(s.nextPulse??Infinity)-now)
      // Burst for acknowledgements, then back off. Budget includes commands
      // but never delays a human action or a disconnect.
      const floor=counting?0:(1-s.pollBudget)*760-(now-s.budgetAt)
      s.timer=setTimeout(()=>{if(validSession(s))post(s,'poll')},Math.max(0,due,floor))
    }
    function post(s,op,values={}){
      if(!validSession(s))return
      if(s.busy>4&&['chat','react'].includes(op)){fail({error:'rate_limited'});return}
      const seeking=op==='control'&&values.action==='seek'
      if(seeking)s.lastSeek=values
      clearTimeout(s.timer);s.busy++
      const turn=s.room.turn
      s.queue=s.queue.then(async()=>{
        if(!validSession(s)||turn!==s.room.turn||seeking&&s.lastSeek!==values)return
        s.nextPulse=undefined
        const sample=s.pulse,r=s.room,start=performance.now()
        s.pollBudget=Math.max(0,Math.min(14,s.pollBudget+(start-s.budgetAt)/760)-1)
        s.budgetAt=start
        // The budget may expire while a command waits in the room queue.
        // Withdraw an outstanding vote before the next poll can commit it.
        if(r.me===r.host&&(op==='vote'&&values.yes||op==='poll'&&r.members.some(m=>m.id===r.me&&m.vote))&&
            globalThis.NekoMikaWatch?.allows(r.item,true,values.next||r.next)===false){
          op='vote';values={yes:false}
        }
        const data={room:r.room,device:s.device,seq:++s.seq,turn,since:r.seq||0,...values}
        if(op==='poll'&&r.consent&&!remember()){op='consent';data.consent=false}
        if(!s.companion&&!r.lobby){
          if(sample?.tv){
            data.casting=true
            const next=api.next?.(r.item)
            if(valid(next))data.receiverNext=String(next.number)
          }else data.casting=false
          if(sample?.mode==='media'||s.ended)data.duration=sample?.duration||r.duration
          data.waiting=stalled(s)
          s.waitSent=data.waiting
          if(typeof sample?.seeking==='boolean'&&Number.isInteger(sample.readyState))data.syncSeek=true
          if(r.seekRevision&&atTarget(s))data.seekReady=r.seekRevision
          s.sentReady=data.seekReady
          data.ended=s.ended
          if(op==='poll'&&sample?.paused&&!s.ended&&!data.waiting&&!held(r)&&start-s.runningSince>3000){
            data.stopped=true;data.revision=r.revision
          }
        }
        // Stop locally if the network disappears mid-request instead of
        // playing through a transport timeout disconnected from the group.
        const watchdog=setTimeout(()=>{
          if(!validSession(s))return
          s.offline=true
          synchronize(s);render(s)
        },3500)
        const result=await request(op,data)
        clearTimeout(watchdog)
        if(!validSession(s))return
        if(!result?.ok){
          if(['room_unavailable','forbidden','unauthorized','revoked','denied'].includes(result?.error)){
            saveProgress(s,r.progress,true)
            finish(s);api.notice(t('La sala se cerró.','The room closed.'));return
          }
          if(['waiting_for_guest','upgrade_required','missing_item'].includes(result?.error)){
            fail(result);nudge(s,0);return
          }
          if(result?.error==='receiver_busy'){
            api.notice(t('Para cambiar de título, vuelvan de la TV al reproductor de Neko.','Switch back from TV to Neko to change titles.'))
            return
          }
          if(['break_unavailable','reply_unavailable'].includes(result?.error)){
            api.notice(result.error==='reply_unavailable'?t('Ese mensaje ya no está en el chat. Conservé tu texto.','That message expired. Your draft is still here.'):
              t('El aviso ya terminó.','That break has already ended.'))
            delete r.seq
            nudge(s,0)
            return
          }
          if(result?.error==='episode_changed'){nudge(s,0);return}
          if(result?.error==='bad_watch'||result?.error==='rate_limited'){fail(result);return}
          s.offline=true
          synchronize(s);render(s);return
        }
        let next=result.state
        if(!next||next.room!==r.room)return
        if(next.base!==undefined){
          if(next.base!==r.seq||next.seq!==data.seq||next.turn!==r.turn){
            delete r.seq;nudge(s,16);return
          }
          const {base,...delta}=next
          next={...r,...delta,progress:delta.progress&&{...delta.progress,item:r.item,duration:r.duration,room:r.room,recordId:r.turn}}
        }
        if(s.offline||held(r)&&!held(next))s.align=true
        if(next.speed!==r.speed&&s.pulse?.speed!==next.speed)s.rateChanged=true
        s.rtt=performance.now()-start
        s.countdownUntil=next.countdownMs?performance.now()+Math.max(0,next.countdownMs-s.rtt/2):0
        s.offline=false
        if(next.seekRevision&&next.seekRevision!==r.seekRevision)s.seekAt=performance.now()
        if(!next.holding&&(r.holding||r.revision!==next.revision))s.fastUntil=performance.now()+1350
        if(held(next)||held(r)||next.revision!==r.revision||!s.runningSince)s.runningSince=performance.now()
        if(next.turn!==r.turn){
          saveProgress(s,next.previous,true)
          clearTimeout(s.seekCheck)
          s.room=next;s.pulse=null;s.browsing=false
          if(r.lobby)api.refresh()
          if((s.autoOpen||r.lobby&&!s.companion)&&document.activeElement!==s.ui.field)expand(s,false)
          if(!await prepare(s,true))return
        }else{
          s.room=next
          if(s.browsing&&(next.seekRevision||!held(next))&&!api.playing()){
            s.browsing=false
            if(!await prepare(s))return
          }
          saveProgress(s,next.progress,op==='control'||held(next)!==held(r)||s.ended)
        }
        if(!validSession(s))return
        if(s.busy===1){
          // A poll may observe the release later than its peers. Align this
          // single paused frame first, then let the player smooth normal drift.
          synchronize(s,!!(s.rateChanged||s.align&&!held(next)&&s.pulse?.paused))
          s.align=false;s.rateChanged=false
        }
        render(s)
        return true
      }).catch(()=>{if(validSession(s))retry()}).finally(()=>{
        s.busy--
        if(s.busy===0&&validSession(s))schedule(s)
      })
      return s.queue
    }
    function pulse(sample){
      latestPulse=sample
      const s=current
      if(!s||s.companion||s.preparing||s.room.lobby)return
      if(sample?.privateVideo||sample?.mode==='external'||sample?.mode==='error'||
        sample?.slug&&!same(sample,s.room.item)){
        close();api.notice(t('La reproducción cambió. Saliste de la sala.','Playback changed. You left the room.'));return
      }
      const prior=s.pulse,now=performance.now()
      s.pulse=sample
      if(sample.mode==='media'&&!sample.paused&&sample.readyState>=2)s.runningMedia=true
      if(sample.mode==='media'&&Number.isFinite(sample.seconds)&&!sample.seeking)s.ui.timer.textContent=clock(sample.seconds)
      if(sample.seeking&&!prior?.seeking){
        s.seekingAt=now;s.refillUntil=0
        clearTimeout(s.seekCheck)
        if(!s.room.seekRevision)s.seekCheck=setTimeout(()=>{
          if(validSession(s)&&s.pulse?.seeking&&!s.waitSent)nudge(s,0)
        },230)
      }
      if(!sample.seeking&&prior?.seeking)clearTimeout(s.seekCheck)
      const cold=prior?.seeking&&s.room.seekRevision&&s.rangesSeen&&!sample.ahead
      if(!sample.seeking&&(cold||prior?.seeking&&now-s.seekingAt>=220||prior?.waiting&&!sample.waiting)){
        // Bound the wait on opaque streams. A later user seek cancels it.
        s.refillUntil=now+(cold?16000:1450)
      }
      if(sample.ahead>=.8*s.room.speed){s.rangesSeen=true;s.refillUntil=0}
      if(sample.mode==='media'&&(!prior||prior.mode!=='media'))synchronize(s,true)
      if(s.room.seekRevision&&s.room.seekRevision!==s.sentReady&&atTarget(s))nudge(s,16)
      else if(!sample.seeking&&stalled(s)!==s.waitSent)nudge(s,stalled(s)?85:20)
    }
    function control(action){
      const s=current
      if(!s||s.companion||s.preparing)return
      if(s.room.lobby){
        if(action.type==='play'){api.pause?.();show()}
        return
      }
      if(action.type==='play'&&s.room.holding==='countdown')return
      if(['play','pause','seek','rate'].includes(action.type)){
        if(action.type==='play'&&action.seconds===0&&s.ended){
          s.ended=false
          post(s,'control',{action:'seek',seconds:0})
        }
        if(action.type==='seek')s.ended=false
        return post(s,'control',{action:action.type,seconds:action.seconds,speed:action.speed})
      }
    }
    function ended(){
      const s=current
      if(!s||s.companion||s.preparing||s.room.lobby)return
      s.ended=true
      saveProgress(s,s.room.progress,true)
      if(!s.expanded){expand(s,true);s.autoOpen=true}
      post(s,'poll')
    }
    function finish(s){
      if(current!==s)return
      clearTimeout(s.timer);clearTimeout(s.seekCheck)
      if(!s.companion&&!s.preparing&&!s.ended&&same(api.playing(),s.room.item))
        api.sync({seconds:s.pulse?.seconds??s.room.seconds,paused:true,speed:s.room.speed,force:false})
      current=null
      api.roomChanged?.()
      globalThis.NekoMikaWatch?.clear()
      s.ui.cleanup()
      document.body.classList.remove('njw-expanded','njw-left')
      api.refresh()
    }
    function close(){
      const s=current
      if(!s)return
      const r=s.room,epoch=generation
      saveProgress(s,r.progress,true)
      finish(s)
      return request('leave',{room:r.room,device:s.device,seq:++s.seq,turn:r.turn}).then(result=>{
        if(epoch===generation&&result?.progress)saveProgress(s,result.progress,true)
      })
    }
    function reset(){
      generation++;opening=false;latestPulse=null;latest=null;ignored.clear();clearBanner();dialog?.close()
      if(current)finish(current)
    }
    const mini=()=>document.body.classList.contains('mini')
    function show(){
      if(!current)return
      if(mini())api.mini?.()
      expand(current,true)
    }
    document.addEventListener('visibilitychange',()=>{
      if(!current)return
      if(document.hidden&&!current.pulse?.tv){
        saveProgress(current,current.room.progress,true)
        if(!current.room.lobby)post(current,'control',{action:'pause'})
      }else schedule(current,0)
    })


    function mount(s){
      const panel=node('aside','dock'),bar=node('div','bar'),body=node('div','body')
      const status=node('strong','status'),title=node('div','title'),roster=node('div','roster')
      const phase=node('span'),timer=node('time')
      phase.setAttribute('aria-live','polite')
      status.append(phase,timer)
      body.id='njw-room-controls'
      const play=button('play',t('Reproducir','Play'),()=>s.breaks.returning()?s.breaks.open(play):post(s,'control',{action:s.room.paused?'play':'pause'}))
      const chat=button('duo',t('Abrir chat y controles','Open chat and controls'),()=>expand(s,!s.expanded))
      chat.setAttribute('aria-controls',body.id)
      play.className='njw-play'
      chat.className='njw-chat'
      const move=button('back',t('Cambiar de lado','Switch sides'),()=>{
        s.left=panel.getBoundingClientRect().left+panel.offsetWidth/2>innerWidth/2
        s.position=null;position(s)
      })
      const quit=button('close',t('Salir de la sala','Leave room'),()=>prompt(t('¿Salir de la sala?','Leave this room?'),
        s.room.host===s.room.me?t('La sala se cerrará para todos.','This closes the room for everyone.'):
          t('Tu perfil dejará de registrar el avance.','Your profile will stop recording progress.'),
        [[t('Salir','Leave'),()=>close()]]))
      move.className='njw-swap'
      const grip=node('div','grip')
      grip.append(node('span','dots'),api.icon('duo',37),status)
      bar.append(grip,play,chat,move,quit)
      let drag,moved=false
      grip.onpointerdown=e=>{
        if(s.expanded||e.button!==0)return
        const r=panel.getBoundingClientRect()
        moved=false
        drag={x:e.clientX-r.left,y:e.clientY-r.top,id:e.pointerId,startX:e.clientX,startY:e.clientY}
        grip.setPointerCapture(e.pointerId)
      }
      grip.onpointermove=e=>{
        if(!drag||drag.id!==e.pointerId)return
        if(!moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<4)return
        moved=true
        s.position={x:e.clientX-drag.x,y:e.clientY-drag.y}
        position(s)
      }
      grip.onlostpointercapture=()=>drag=null
      grip.onclick=()=>{if(!s.expanded&&!moved)expand(s,true)}
      grip.onkeydown=e=>{
        if(s.expanded)return
        if(e.key==='Enter'||e.key===' '){
          e.preventDefault();expand(s,true);chat.focus({preventScroll:true});return
        }
        const delta={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowDown:[0,24],ArrowUp:[0,-24]}[e.key]
        if(!delta)return
        e.preventDefault()
        const rect=panel.getBoundingClientRect()
        s.position={x:rect.left+delta[0],y:rect.top+delta[1]}
        position(s)
      }
      const pageSize=6
      const reactionBar=node('div','palette'),second=button('right',t('Más reacciones','More reactions'),()=>{
        s.page=!s.page
        palette()
        second.focus({preventScroll:true})
      })
      reactionBar.setAttribute('role','group')
      reactionBar.setAttribute('aria-label',t('Reacciones','Reactions'))
      second.className='njw-page'
      const illustration=node('div','illustration'),cats=api.icon('duo',130)
      illustration.setAttribute('aria-hidden','true')
      illustration.append(cats)
      function previewSticker(value){
        if(!illustration.isConnected||illustration.dataset.preview===(value||''))return
        illustration.dataset.preview=value||''
        illustration.replaceChildren(value?sticker(value):cats)
      }
      function navigatePalette(e,index){
        if(e.ctrlKey||e.metaKey||e.altKey)return
        const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:types.length-1}[e.key]
        if(!Number.isInteger(target))return
        e.preventDefault()
        const next=(target+types.length)%types.length
        if(Boolean(s.page)!==(next>=pageSize)){
          s.page=next>=pageSize
          palette()
        }
        reactionBar.children[next%pageSize].focus({preventScroll:true})
      }
      function palette(){
        previewSticker()
        const first=s.page?pageSize:0
        second.setAttribute('aria-label',s.page?t('Reacciones anteriores','Previous reactions'):t('Más reacciones','More reactions'))
        second.title=second.getAttribute('aria-label')
        second.replaceChildren(api.icon(s.page?'left':'right',19))
        const controls=types.slice(first,first+pageSize).map((value,i)=>{
          const b=button('',names[first+i],()=>post(s,'chat',{type:'reaction',text:value}))
          b.onkeydown=e=>navigatePalette(e,first+i)
          b.onpointerenter=e=>{if(e.pointerType==='mouse')previewSticker(value)}
          b.onfocus=()=>{if(b.matches(':focus-visible'))previewSticker(value)}
          b.onpointerleave=b.onblur=()=>previewSticker()
          b.removeAttribute('title')
          b.replaceChildren(sticker(value))
          return b
        })
        reactionBar.replaceChildren(...controls,second)
      }
      palette()
      const pick=button('search',t('Elegir otro título','Pick another title'),()=>pickTitle(s),true)
      pick.className='njw-pick'
      const actions=node('div','actions'),vote=button('next',t('Siguiente','Next'),()=>{
        const own=s.room.members.find(v=>v.id===s.room.me)
        const next=api.next?.(s.room.item)
        if(s.room.me===s.room.host&&!own.vote&&globalThis.NekoMikaWatch?.allows(s.room.item,true,next)===false)
          return api.notice(t('Este era el último episodio del plan. Puedes elegir otro para la sala.','Your plan ends here. Pick another title to continue.'))
        if(s.room.me===s.room.host&&!own.vote&&!valid(next))return api.notice(t('No hay otro episodio disponible.','No next episode is available.'))
        post(s,'vote',{yes:!own.vote,next:valid(next)?project(next):null})
      },true)
      const mute=button('eye',t('Ocultar mensajes y reacciones flotantes','Hide floating messages and reactions'),()=>{
        s.muted=!s.muted;s.messages.mute()
        mute.firstChild.replaceWith(api.icon(s.muted?'eyeOff':'eye',20))
        mute.setAttribute('aria-pressed',String(!s.muted))
        mute.title=s.muted?t('Mostrar mensajes y reacciones flotantes','Show floating messages and reactions'):t('Ocultar mensajes y reacciones flotantes','Hide floating messages and reactions')
        mute.setAttribute('aria-label',mute.title)
      })
      const credit=button('history',t('Historial','History'),()=>{
        if(!remember())return
        saveProgress(s,s.room.progress,true)
        post(s,'consent',{consent:!s.room.consent})
      })
      const seek=button('back10',t('Pedir repetir diez segundos','Ask to replay ten seconds'),()=>post(s,'chat',{type:'again'}))
      const scene=button('bookmark',t('Marcar escena en el chat','Mark this scene in chat'),()=>post(s,'chat',{type:'scene'}))
      const away=button('',t('Ya vuelvo','Be right back'))
      const more=button('more',t('Más opciones de sala','More room options'),()=>menu.toggle(more,options))
      more.className='njw-more'
      const options=node('div','options')
      for(const [control,label] of [[away,t('Ya vuelvo','Be right back')],[seek,t('Repetir','Replay')],
        [scene,t('Marcar','Mark')],[more,t('Más','More')]]){
        control.dataset.caption=label
        actions.append(control)
      }
      for(const [control,label] of [[mute,t('Avisos flotantes','Floating messages')],[credit,t('Guardar mi progreso','Save my progress')]]){
        control.append(node('span','',label))
        options.append(control)
      }
      if(!s.companion&&api.checkIn){
        const check=button('duoSleepy',t('Avisos de sueño','Sleep check-ins'),()=>api.checkIn.settings())
        check.className='njw-check-in'
        check.append(node('span','',t('Avisos de sueño','Sleep check-ins')))
        check.setAttribute('aria-haspopup','dialog')
        options.append(check)
      }
      mute.setAttribute('aria-pressed','true')
      const remote=node('div','remote'),slider=node('input'),elapsed=node('span'),total=node('span')
      slider.type='range';slider.min='0';slider.max='1';slider.step='1'
      slider.setAttribute('aria-label',t('Posición para todos','Playback position for everyone'))
      const preview=()=>{
        const seconds=Number(slider.value)
        elapsed.textContent=clock(seconds)
        slider.setAttribute('aria-valuetext',elapsed.textContent)
        slider.style.setProperty('--njw-value',(seconds/Number(slider.max)*100)+'%')
      }
      slider.oninput=()=>{s.preview=true;preview()}
      slider.onpointercancel=()=>{s.preview=false;render(s)}
      slider.onchange=async()=>{
        try{await post(s,'control',{action:'seek',seconds:Number(slider.value)})}
        finally{s.preview=false;if(validSession(s))render(s)}
      }
      remote.append(slider,elapsed,total)
      const log=node('div','log'),form=node('form','form'),field=node('input')
      field.maxLength=240;field.autocomplete='off';field.placeholder=t('Escribe al grupo…','Message the room…')
      field.enterKeyHint='send'
      field.setAttribute('aria-label',field.placeholder)
      const quick=button('bolt',t('Frases rápidas','Quick phrases'),()=>menu.toggle(quick,phrases))
      quick.className='njw-quick'
      const phrases=node('div','phrases')
      for(const [image,es,en] of [
        ['duoWow','¿Viste eso?','Did you see that?'],['duoLaugh','¡No puedo con esto!','I can’t stop laughing!'],
        ['duoHeart','Me encanta ver esto contigo','I love watching this with you'],
        ['duoHug','¿Vemos otro?','One more episode?'],['duoSleepy','¿Lo dejamos aquí?','Call it a night?']
      ]){
        const text=t(es,en)
        phrases.append(button(image,text,()=>{
          const result=[field.value.trim(),text].filter(Boolean).join(' ')
          if(result.length>field.maxLength){api.notice(t('No cabe la frase completa.','The full phrase won’t fit.'));return}
          menu.close()
          field.value=result
          field.oninput()
          field.focus({preventScroll:true})
          field.setSelectionRange(result.length,result.length)
        },true))
      }
      const menu=NekoWatchMenu({panel,options,phrases,more,quick,t,button})
      const send=button('sendChat',t('Enviar','Send'),null)
      send.className='njw-send'
      const length=node('span','remaining')
      length.hidden=true
      send.type='submit';send.onclick=null
      send.disabled=true
      let sending=false
      field.oninput=()=>{
        length.hidden=field.value.length<200
        length.textContent=String(field.maxLength-field.value.length)
        send.disabled=sending||!field.value.trim()
      }
      // Keep the keyboard anchored until the tap lands. Blurring on pointerdown
      // can move the composer out from under the pointer in WebKit.
      form.onpointerdown=e=>{
        if(e.button===0&&document.activeElement===field&&e.target.closest('button'))e.preventDefault()
      }
      form.append(quick,field,length,send)
      form.onsubmit=async e=>{
        e.preventDefault()
        const text=field.value.trim(),replyTo=s.messages.replyTo()
        if(!text||!validSession(s)||send.disabled||sending)return
        sending=true
        field.oninput()
        form.setAttribute('aria-busy','true')
        try{
          const delivered=await post(s,'chat',{type:'chat',text,...(replyTo?{replyTo}:{})})
          if(delivered&&field.value.trim()===text&&replyTo===s.messages.replyTo())field.value=''
          if(delivered&&replyTo===s.messages.replyTo())s.messages.cancelReply()
          if(!delivered&&validSession(s)&&s.offline)retry()
        }finally{
          sending=false
          form.removeAttribute('aria-busy')
          field.oninput()
        }
      }
      log.setAttribute('role','log')
      log.setAttribute('aria-label',t('Chat temporal','Temporary chat'))
      const greeting=node('div','greeting'),hint=node('span','hint')
      greeting.append(illustration,node('strong','headline',t('Prueba una reacción','Try a reaction')),hint)
      log.append(greeting)
      const reason=node('p','reason')
      reason.hidden=true
      const update=button('down',t('Mensajes nuevos','New messages'),()=>{
        const focused=document.activeElement===update
        update.hidden=true;log.scrollTop=log.scrollHeight
        if(focused)field.focus({preventScroll:true})
      },true)
      update.className='njw-latest'
      log.onscroll=()=>{if(log.scrollTop+log.clientHeight>=log.scrollHeight-10)update.hidden=true}
      update.hidden=true
      const heading=node('div','heading'),identity=node('div','identity')
      identity.append(title,roster)
      heading.append(identity)
      const lobby=node('section','lobby'),lobbyText=node('p','lobby-text')
      lobbyText.setAttribute('role','status')
      const begin=button('duo',t('Empezar juntos','Start together'),async()=>{
        if(!validSession(s)||!s.room.lobby||s.beginning||!hasCompany(s.room))return
        if(!s.room.item){pickTitle(s);return}
        s.beginning=true;render(s)
        try{await post(s,'begin')}finally{s.beginning=false;if(validSession(s))render(s)}
      },true)
      begin.className='njw-begin'
      const choose=button('search',t('Cambiar título','Change title'),()=>pickTitle(s))
      choose.className='njw-repick'
      const row=node('div','lobby-actions')
      row.append(begin,choose)
      lobby.append(lobbyText,row)
      lobby.hidden=true
      body.append(heading,lobby)
      if(s.companion)body.append(remote)
      const choices=node('div','choices-row')
      choices.append(vote)
      options.prepend(pick)
      body.append(actions,choices,reason,log,update,reactionBar,form)
      panel.append(bar,body)
      panel.setAttribute('aria-label',t('Sala compartida','Shared room'))
      panel.onkeydown=e=>{
        e.stopPropagation()
        if(e.key==='Escape'&&!e.isComposing){
          e.preventDefault()
          if(menu.close(true)||s.messages.cancelReply())return
          if(document.activeElement===field&&panel.classList.contains('njw-typing')){field.blur();return}
          expand(s,false);chat.focus({preventScroll:true})
        }
      }
      const resize=()=>position(s)
      window.addEventListener('resize',resize)
      const changedSize=()=>{resize();s.messages.expanded()}
      window.addEventListener('neko-mini',changedSize)
      window.visualViewport?.addEventListener('resize',resize)
      window.visualViewport?.addEventListener('scroll',resize)
      field.onfocus=field.onblur=resize
      const stage=NekoWatchStage(api)
      let idleTimer,playing=false
      const wake=()=>{
        clearTimeout(idleTimer)
        panel.classList.remove('njw-idle')
        if(playing&&!s.expanded)idleTimer=setTimeout(()=>panel.classList.add('njw-idle'),3500)
      }
      for(const event of ['pointerenter','pointermove','pointerdown','focusin','keydown','focusout','pointerleave'])
        panel.addEventListener(event,wake)
      const playback=on=>{if(on!==playing){playing=on;wake()}}
      const ui={panel,play,chat,wake,playback,stage,pick,move,menu,form,grip,title,phase,timer,roster,body,reactionBar,log,greeting,hint,vote,credit,reason,update,field,
        lobby,lobbyText,begin,choose,remote,seek,scene,away,
        slider,total,preview,cleanup:()=>{
        window.removeEventListener('resize',resize)
        window.removeEventListener('neko-mini',changedSize)
        window.visualViewport?.removeEventListener('resize',resize)
        window.visualViewport?.removeEventListener('scroll',resize)
        clearTimeout(idleTimer)
        document.body.style.removeProperty('--njw-visible')
        menu.close();s.breaks.destroy();stage.destroy();s.messages.destroy()
        panel.remove()
      }}
      s.ui=ui
      s.breaks=NekoWatchBreak({s,api,t,post,clock,trigger:away,button})
      s.messages=NekoWatchMessages({s,api,node,button,t,types,names,sticker,clock,post,show})
      document.body.append(panel)
      expand(s,s.expanded)
      return ui
    }
    function position(s){
      const {panel,move,field}=s.ui
      const open=s.expanded&&!mini()
      panel.classList.toggle('njw-wide',open)
      panel.classList.toggle('njw-start',!!s.left)
      const moveLeft=s.position&&!open?s.position.x+panel.offsetWidth/2>innerWidth/2:!s.left
      move.classList.toggle('njw-move-right',!moveLeft)
      document.body.classList.toggle('njw-expanded',open&&!s.companion)
      document.body.classList.toggle('njw-left',open&&!s.companion&&!!s.left)
      move.hidden=open&&(s.companion||innerWidth<740&&innerHeight>innerWidth)
      panel.classList.toggle('njw-companion',!!s.companion)
      panel.style.left='';panel.style.top='';panel.style.right=''
      const viewport=window.visualViewport
      const typing=open&&viewport&&document.activeElement===field&&Math.abs(viewport.scale-1)<.01
      const keyboard=typing?Math.max(0,document.documentElement.clientHeight-viewport.height-viewport.offsetTop,innerHeight-viewport.height-viewport.offsetTop):0
      panel.style.setProperty('--njw-keyboard',keyboard+'px')
      panel.classList.toggle('njw-typing',keyboard>40)
      // Use one measurement for both panes. The caption area at the bottom
      // of the frame must remain visible when a quoted draft opens the keyboard.
      if(keyboard>40)document.body.style.setProperty('--njw-visible',viewport.height+'px')
      else document.body.style.removeProperty('--njw-visible')
      if(!open&&s.position){
        panel.style.right='auto'
        // The iPhone insets may themselves be max(env(...), ...), not pixels.
        panel.style.left='clamp(calc(var(--sal,0px) + 8px), '+Math.round(s.position.x)+'px, calc(100vw - var(--sar,0px) - '+(panel.offsetWidth+8)+'px))'
        panel.style.top='clamp(calc(var(--sat,0px) + 8px), '+Math.round(s.position.y)+'px, calc(100dvh - var(--sab,0px) - '+(panel.offsetHeight+8)+'px))'
      }
    }
    function expand(s,value){
      const u=s.ui
      s.expanded=value;s.autoOpen=false;u.wake();u.menu.close()
      u.body.hidden=!value
      u.grip.tabIndex=value?-1:0
      if(value){
        u.grip.removeAttribute('role');u.grip.removeAttribute('aria-label')
        u.grip.removeAttribute('title')
      }else{
        const label=t('Abrir sala. Arrastra o usa las flechas para mover.','Open room. Drag or use arrow keys to move.')
        u.grip.title=label
        u.grip.setAttribute('role','button')
        u.grip.setAttribute('aria-label',label)
      }
      u.chat.setAttribute('aria-expanded',String(value))
      u.chat.title=value?t('Minimizar','Minimize'):t('Abrir chat y controles','Open chat and controls')
      u.chat.setAttribute('aria-label',u.chat.title)
      u.chat.replaceChildren(api.icon(value?'down':'duo',value?20:30))
      s.messages.expanded()
      position(s)
      if(value)u.log.scrollTop=u.log.scrollHeight
    }
    function render(s){
      const u=s.ui,r=s.room
      u.stage.render(s)
      u.playback(!s.offline&&!s.ended&&!s.preparing&&!held(r))
      const lobby=!!r.lobby,host=r.host===r.me,company=hasCompany(r)
      u.panel.classList.toggle('njw-waiting',lobby)
      u.lobby.hidden=!lobby
      u.play.hidden=u.remote.hidden=u.seek.hidden=u.scene.hidden=u.away.hidden=lobby
      u.timer.hidden=lobby
      if(lobby){
        const hostName=r.members.find(m=>m.id===r.host)?.name||t('El anfitrión','The host')
        const who=r.members.find(m=>m.id!==r.host)?.name
        const line=!host?hostName+t(' dará la señal de inicio.',' will start playback.'):
          !company?(who&&r.members.length===2?t('Invitación enviada a ','Invitation sent to ')+who+'. ':t('Invitaciones enviadas. ','Invitations sent. '))+
            t('El vídeo espera hasta que se unan.','Playback waits until someone joins.'):
          r.item?t('Ya pueden empezar. El vídeo se abrirá en sincronía.','Ready to start. Playback will open in sync.'):
            t('Ya tienes compañía. Elige qué ver juntos.','You have company. Pick something to watch.')
        if(u.lobbyText.textContent!==line)u.lobbyText.textContent=line
        u.begin.hidden=!host||!company
        u.choose.hidden=!host||!company||!r.item||!api.social
        u.begin.disabled=u.choose.disabled=!!(s.offline||s.changing||s.beginning)
        const label=r.item?t('Empezar juntos','Start together'):t('Elegir qué ver','Pick a title')
        if(u.begin.getAttribute('aria-label')!==label){
          u.begin.setAttribute('aria-label',label)
          u.begin.replaceChildren(api.icon(r.item?'duo':'search',23),node('span','',label))
        }
        if(company&&!s.company&&host&&!s.expanded&&!mini())expand(s,true)
        s.company=company
      }
      u.pick.hidden=lobby||r.me!==r.host||!r.features?.change||!api.social||!!s.pulse?.tv
      u.pick.disabled=!!(s.changing||s.offline||s.preparing)
      const reasons={countdown:t('¡Listos!','Ready!'),away:t('Reconectando','Reconnecting'),alone:t('Esperando','Waiting'),
        edition:t('Otra edición','Different cut'),loading:t('Cargando','Loading')}
      const on=s.offline?t('Sin conexión','Offline'):lobby?(company?t('En la sala','In room'):t('Esperando','Waiting')):s.browsing?t('En la sala','In room'):reasons[r.holding]||
        (r.paused?t('En pausa','Paused'):t('Juntos','Together'))
      const localTime=s.pulse?.seconds
      const elapsed=clock(!s.companion&&Number.isFinite(localTime)&&!s.pulse.seeking&&Math.abs(localTime-r.seconds)<1.5?localTime:r.seconds)
      if(u.phase.textContent!==on)u.phase.textContent=on
      u.timer.textContent=elapsed
      const hints={
        countdown:t('Empezamos juntos en unos segundos.','Starting together in a few seconds.'),
        away:t('La sala espera a quien perdió la conexión.','Waiting for a viewer to reconnect.'),
        alone:t('Enviamos tu invitación. La sala está lista.','Invitation sent. Your room is ready.'),
        edition:t('Los vídeos tienen distinta duración. Elijan la misma edición.','The videos have different lengths. Choose the same cut.'),
        loading:t('Seguimos cuando todos estén listos.','Playback resumes when everyone is ready.')
      }
      const hint=s.offline?t('Intentando recuperar la conexión…','Trying to reconnect…'):hints[r.holding]||
        t('Elige un gato de abajo o escribe al grupo.','Pick a cat below or message the room.')
      if(u.greeting.parentNode&&u.hint.textContent!==hint)u.hint.textContent=hint
      u.panel.classList.toggle('njw-hold',!!(s.offline||r.holding))
      if(u.title.title!==compound(r.item)){
        u.title.title=compound(r.item)
        u.title.replaceChildren(node('strong','',r.item?.title||chooseLater))
        if(r.item&&part(r.item))u.title.append(node('span','',part(r.item)))
      }
      if((u.play.dataset.state!=='break'||!s.breaks.returning())&&u.play.dataset.state!==String(r.paused)){
        u.play.title=r.paused?t('Reproducir para todos','Play for everyone'):t('Pausar para todos','Pause for everyone')
        u.play.setAttribute('aria-label',u.play.title)
        u.play.replaceChildren(api.icon(r.paused?'play':'pause',20));u.play.dataset.state=String(r.paused)
      }
      u.play.disabled=s.offline||!r.duration||r.holding==='edition'||r.seconds>=r.duration
      const roster=r.members.map(v=>[v.id,v.name,v.joined,v.away,v.avatar,v.break?.key])
      const signature=JSON.stringify(roster)
      if(s.roster!==signature){
        s.roster=signature
        const partner=r.members.length===2&&r.members.find(v=>v.id!==r.me&&v.joined)
        u.field.placeholder=partner&&partner.name.length<=12?
          t('Mensaje para ','Message ')+partner.name+'…':r.members.length>2?t('Escribe al grupo…','Message the room…'):t('Escribe un mensaje…','Write a message…')
        u.field.setAttribute('aria-label',u.field.placeholder)
        u.roster.replaceChildren(...r.members.map(v=>{
          const present=v.joined&&!v.away
          const name=node('span',present?'present':'absent')
          const portrait=Number.isInteger(v.avatar)&&globalThis.NekoAvatars?.draw(v.avatar,v.color,24,true)
          if(portrait){portrait.setAttribute('aria-hidden','true');name.append(portrait)}
          name.append(node('bdi','',v.name))
          if(v.break){
            name.dataset.break='true'
            name.append(NekoWatchBreakArt('cup',17))
          }
          name.title=v.name+' · '+(v.break?t('Vuelve pronto','Be right back'):present?t('En la sala','In the room'):v.joined?t('Reconectando','Reconnecting'):t('Invitación enviada','Invited'))
          name.setAttribute('aria-label',name.title)
          return name
        }))
      }
      if(s.companion&&!s.preview){
        u.slider.disabled=s.offline||!r.duration||r.holding==='edition'
        u.slider.max=String(Math.max(1,Math.floor(r.duration)))
        u.slider.value=String(Math.floor(r.seconds))
        u.total.textContent=r.duration?clock(r.duration):'–:––'
        u.preview()
      }
      const withinPlan=!lobby&&(r.me!==r.host||globalThis.NekoMikaWatch?.allows(r.item,true,api.next?.(r.item))!==false||r.members.some(m=>m.id===r.me&&m.vote))
      const canVote=withinPlan&&r.duration>0&&r.seconds>=r.duration-10&&!['film','single','movie'].includes(r.item.presentation)&&
        (r.host===r.me?valid(api.next?.(r.item)):!!(r.next||r.item.next||valid(api.next?.(r.item))||s.companion&&!r.features?.change))
      u.vote.hidden=!canVote
      if(canVote){
        const ready=r.members.filter(v=>v.joined),on=ready.find(v=>v.id===r.me)?.vote
        u.vote.setAttribute('aria-pressed',String(!!on))
        const label=(on?t('Retirar voto','Cancel vote'):t('Siguiente','Next episode'))+' · '+ready.filter(v=>v.vote).length+'/'+ready.length
        if(u.vote.textContent!==label){u.vote.replaceChildren(api.icon('next',20),node('span','',label));u.vote.setAttribute('aria-label',label)}
      }
      u.credit.disabled=!remember()
      u.credit.setAttribute('aria-pressed',String(r.consent))
      u.credit.title=r.consent?t('Dejar de guardar mi avance','Stop saving my progress'):t('Guardar desde ahora','Save from now on')
      u.credit.setAttribute('aria-label',u.credit.title)
      s.breaks.render()
      s.messages.render(r)
      // Preserve actionable connection guidance once the first chat hides the illustration.
      const explain=!u.greeting.parentNode&&(s.offline||!!reasons[r.holding])
      u.reason.hidden=!explain
      if(explain&&u.reason.textContent!==hint)u.reason.textContent=hint
    }
    function browse(){
      const s=current
      if(s?.room.lobby){expand(s,false);return true}
      if(!s||!s.room.features?.change||s.preparing||s.companion)return false
      if(!s.ended&&(!s.room.duration||s.room.seconds<s.room.duration-10))return false
      if(!s.ended)post(s,'control',{action:'pause'})
      s.browsing=true
      expand(s,false);render(s)
      api.notice(s.room.me===s.room.host?t('Sigues en la sala. Elige qué ver juntos.','Still in the room. Pick what to watch together.'):
        t('Sigues en la sala. El próximo vídeo se abrirá aquí.','Still in the room. The next video will open here.'))
      return true
    }
    function ending(following){
      const s=current
      if(!s||s.companion)return
      const r=s.room
      if(r.me!==r.host)return {icon:'duo',label:t('Abrir sala','Open room'),run:show,guest:true}
      if(!following&&r.features?.change&&api.social&&!s.pulse?.tv)
        return {icon:'search',label:t('Elegir para la sala','Pick for the room'),run:()=>pickTitle(s)}
    }
    function pickTitle(s){
      if(!validSession(s))return
      const turn=s.room.turn
      api.social().open(null,{tab:'choose',onPick:item=>{
        if(validSession(s)&&turn===s.room.turn)return change(item)
      }})
    }
    async function change(item){
      const s=current
      if(!s||s.changing||s.preparing)return false
      const r=s.room
      if(r.me!==r.host){
        api.notice(t('Quien creó la sala elige el vídeo.','The host chooses the video.'))
        return false
      }
      if(r.lobby&&!hasCompany(r)){
        show();fail({error:'waiting_for_guest'});return false
      }
      if(!r.features?.change||!item||!api.allowed(item)){
        api.notice(t('No se puede cambiar a ese vídeo en esta sala.','This room cannot switch to that video.'))
        return false
      }
      s.changing=true;render(s)
      try{
        const target=item.number?item:await api.resolve(item)
        if(!validSession(s)||r.turn!==s.room.turn)return false
        if(!valid(target)){noItem();return false}
        const changed=await post(s,'change',{item:project(target),seconds:0})
        if(!changed&&validSession(s)&&s.offline)retry()
        return !!changed
      }catch{if(validSession(s))retry();return false}
      finally{s.changing=false;if(validSession(s))render(s)}
    }
    function voteNext(remote=false){
      if(!current||current.preparing)return false
      const vote=current.ui?.vote
      const enabled=!!(vote&&!vote.disabled&&!vote.hidden&&!current.offline)
      if(enabled)vote.click()
      if(!remote)show()
      return enabled
    }
    function tvStatus(){
      const s=current
      if(!s||!validSession(s)||s.preparing||s.companion)return {}
      const members=s.room.members.filter(m=>m.joined)
      const vote=s.ui?.vote
      const entry=members.find(m=>m.id===s.room.me)?.break
      return {onBreak:!!entry,resumeBreak:!!entry?.canResume,canVote:!!(vote&&!vote.hidden&&!vote.disabled&&!s.offline),
        voted:!!members.find(m=>m.id===s.room.me)?.vote,
        votes:members.filter(m=>m.vote).length,count:members.length,
        react:!s.offline&&s.busy<=4}
    }
    function tvLines(){
      const s=current
      if(!s||!validSession(s)||s.companion||!tvStatus().react)return []
      return (s.room.messages||[]).filter(m=>(m.type==='chat'||m.type==='reaction'||m.type==='away')&&
        (!m.turn||s.room.turn===m.turn)&&(m.id===s.room.me||m.type==='away'||m.returned||m.at<=(s.pulse?.seconds??s.room.seconds)+1.5))
        .slice(-8).map(m=>({id:String(m.key),mine:m.id===s.room.me,name:m.name,
          text:m.type==='away'?t('Ya vuelvo','Be right back'):m.returned?t('Ya volví','I’m back'):m.text,
          ...(m.type==='reaction'?{sticker:m.text}:{})}))
    }
    async function tvChat(data){
      const s=current
      if(!s||!tvStatus().react)return false
      const entry=s.room.members.find(m=>m.id===s.room.me)?.break
      if(data.type==='returned')return !!entry&&(await post(s,'control',{action:'back',key:entry.key,
        resume:!!entry.canResume&&data.text==='resume',language:api.en?'en':'es'}))===true
      if(data.type==='away')return !entry&&(s.room.paused||data.text==='notify'?await post(s,'chat',{type:'away'}):await post(s,'control',{action:'away'}))===true
      if(typeof data.text!=='string'||!data.text.trim()||data.text.length>240)return false
      return (await post(s,'chat',{type:'chat',text:data.text.trim()}))===true
    }
    async function tvReact(value){
      const s=current
      if(!types.includes(value)||!tvStatus().react)return false
      return (await post(s,'chat',{type:'reaction',text:value}))===true
    }
    // The device token outlives an episode turn but changes on every join.
    function viewing(){
      const s=current
      if(!s||s.room.lobby||s.companion||!validSession(s))return null
      return {key:s.device,shared:s.room.mode==='sofa',
        ready:!s.preparing&&!s.offline&&!s.ended&&!s.room.holding&&s.room.members.some(m=>m.joined&&m.id!==s.room.me)}
    }
    return {active,snoozed:room=>ignored.has(room),host:()=>!!current&&current.room.me===current.room.host,viewing,change,browse,ending,voteNext,tvStatus,tvReact,tvLines,tvChat,start,open,decline,inbox,retrospective,undo,pulse,control,ended,show,close,reset,
      getResume:item=>latest?.markers?.find(row=>same(item,row.item))?.seconds||0}
  }
})()
