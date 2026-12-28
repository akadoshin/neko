;(()=>{
  'use strict'
  const types='heart laugh wow cry hug fire kiss blush sleepy nervous cool dizzy'.split(' ')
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
    const names=api.en?['Love it','So funny','Wow','Tears','Hug','Epic','Kiss','Blushing','Sleepy','Nervous','Cool','Dizzy']:
      ['Me encanta','Qué risa','Asombro','Llanto','Abrazo','Épico','Beso','Me sonrojé','Tengo sueño','Qué nervios','Qué estilo','Me mareé']
    const button=(name,label,fn,visible=false)=>{
      const b=node('button')
      b.type='button'
      b.title=label;b.setAttribute('aria-label',label)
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
    const compound=(item)=>item.title+' · '+item.number
    const noItem=()=>api.notice(t('Abre un episodio compatible para empezar.','Open an eligible episode to start.'))
    const retry=()=>api.notice(t('No se pudo conectar. Vuelve a intentarlo.','Could not connect. Please try again.'))
    const fail=r=>{
      if(r?.error==='already_live')return api.notice(t('La sala ya está abierta en otro dispositivo.','This room is already open on another device.'))
      if(r?.error==='rate_limited')return api.notice(t('Espera unos segundos.','Wait a few seconds.'))
      if(r?.error==='room_unavailable')return api.notice(t('La sala o invitación ya no está disponible.','This room or invitation is no longer available.'))
      retry()
    }
    const privacy=t('El servidor de Neko coordina la sala. El chat es temporal. Se comparte el episodio y tu nombre de perfil.',
      'The Neko server coordinates this room. Chat is temporary. Your episode and profile name are shared.')
    let current=null,banner=null,dialog=null,latest=null,generation=0,opening=false
    const ignored=new Set()
    async function request(op,body){
      // Strip undefined optional metadata before crossing the WKWebView bridge.
      try{return await api.request(JSON.parse(JSON.stringify({op:'watch.'+op,...body})))}catch{return {ok:false,error:'offline'}}
    }
    // Keep prompts modal only for explicit actions. Incoming invites never steal focus.
    function prompt(title,description,actions,content){
      dialog?.close()
      const d=node('dialog','prompt'),buttons=node('div','choices')
      dialog=d
      const h=node('h2','',title)
      h.id='njw-heading'
      d.setAttribute('aria-labelledby',h.id)
      d.append(api.icon('duo',55),h,node('p','',description))
      if(content)d.append(content)
      for(const [text,fn] of actions){
        const b=button('',text,async()=>{
          if(b.disabled)return
          for(const option of buttons.children)option.disabled=true
          try{
            if(await fn()!==false&&d.open)d.close()
          }catch{retry()}finally{for(const option of buttons.children)option.disabled=false}
        })
        buttons.append(b)
      }
      buttons.append(button('',t('Cancelar','Cancel'),()=>d.close()))
      d.append(buttons)
      d.onkeydown=e=>e.stopPropagation()
      d.onclose=()=>{if(d===dialog)dialog=null;d.remove()}
      document.body.append(d);d.showModal()
    }
    function clearBanner(){banner?.remove();banner=null}
    function inbox(watch){
      latest=watch
      // Receipts are private to the participating profile, including the undo action.
      if(watch&&Array.isArray(watch.recent)){
        const local=api.state()?.sharedProgress||[]
        const shown=new Set(watch.recent.map(r=>r.recordId))
        watch.recent.push(...local.filter(r=>!shown.has(r.id)&&current?.room?.turn!==r.id&&valid(r.item))
          .slice(-8).reverse().map(r=>({recordId:r.id,item:r.item,local:true})))
      }
      const row=[...(watch?.invites||[]),...(watch?.pending||[])].find(v=>!ignored.has(v.room)&&valid(v.item))
      if(current||!row||api.nativeActive()){clearBanner();return false}
      if(banner?.dataset.room===row.room)return true
      clearBanner()
      const b=node('aside','invite')
      b.dataset.room=row.room;b.setAttribute('role','status')
      const name=row.type==='receipt'?t('¿Lo vieron juntos?','Did you watch together?'):t('Invitación de ','Invitation from ')+row.name
      b.append(api.icon('duo',34),button('',name,()=>open(row)),
        button('close',t('Ver después','Later'),()=>{ignored.add(row.room);clearBanner()}))
      document.body.append(b);banner=b
      return true
    }
    async function decline(row){
      const epoch=generation
      const r=await request(row.type==='receipt'?'reject':'decline',{room:row.room,device:device()})
      if(epoch!==generation)return
      if(!r?.ok)return fail(r)
      ignored.add(row.room);clearBanner();api.refresh()
    }
    function edit(row,accept){
      if(!valid(row.item))return noItem()
      if(!remember())return api.notice(t('El historial está en pausa.','Watch history is paused.'))
      const host=node('div','range'),start=node('input'),end=node('input'),total=node('input')
      function field(n,name,value,readOnly=false){
        const caption=node('label','',name)
        n.type='number';n.min='0';n.max='86399';n.inputMode='numeric';n.value=integer(value)||''
        n.readOnly=readOnly;caption.append(n);host.append(caption)
      }
      field(start,t('Desde (s)','From (s)'),row.start||0);start.value=String(integer(row.start))
      field(end,t('Hasta (s)','To (s)'),row.seconds||row.duration)
      field(total,t('Duración (s)','Duration (s)'),row.duration,accept)
      const warning=node('p','warning')
      host.append(warning)
      const epoch=generation
      prompt(accept?t('¿Qué parte viste con ','What did you watch with ')+row.name+'?':t('La vimos juntos','We watched together'),
        compound(row.item)+' · '+(accept?t('Confirma solo lo que viste.','Confirm only what you watched.'):
          t('La otra persona debe confirmar antes de registrar el episodio.','The other viewer must confirm before it counts.')),
        [[accept?t('Registrar en mi perfil','Add to my history'):t('Pedir confirmación','Ask to confirm'),async()=>{
          const a=Number(start.value),b=Number(end.value),d=Number(total.value)
          if(!(a>=0&&a<b&&b<=d&&d<86400)){warning.textContent=t('Revisa el intervalo y la duración.','Check the times and duration.');return false}
          const r=await request(accept?'accept':'propose',{room:row.room,peer:row.peer,item:project(row.item),start:a,seconds:b,duration:d})
          if(epoch!==generation)return
          if(!r?.ok){fail(r);return false}
          if(accept&&!api.progress(r.progress)){
            await request('undo',{room:row.room})
            api.notice(t('No se pudo guardar el avance.','Could not save progress.'));return
          }
          if(accept){ignored.add(row.room);clearBanner()}
          api.notice(accept?t('Avance guardado.','Progress saved.'):t('Solicitud enviada.','Request sent.'));api.refresh()
        }],...(accept?[[t('No la vi','I did not watch'),()=>decline(row)]]:[])],host)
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
    function start(mode,peers,item,seconds=0){
      if(current)return show()
      if(!valid(item))return noItem()
      if(api.nativeActive())return api.notice(t('Sal primero de la sala actual.','Leave your current room first.'))
      const selected=api.playing()
      const at=same(selected,project(item))&&same(latestPulse,project(item))?latestPulse.seconds:seconds
      const payload={mode,peers,item:project(item),seconds:integer(at)}
      const actions=[]
      if(remember())actions.push([t('Invitar y guardar avance','Invite and save progress'),()=>enter('start',payload,true)])
      actions.push([t('Invitar sin guardar mi avance','Invite without saving my progress'),()=>enter('start',payload,false)])
      prompt(mode==='sofa'?t('Una pantalla','One screen'):t('Sala compartida','Shared room'),compound(item)+' · '+privacy,actions)
    }
    function open(row){
      if(row.type==='receipt')return edit(row,true)
      if(current)return show()
      if(!valid(row.item))return noItem()
      if(api.nativeActive())return api.notice(t('Sal primero de la sala actual.','Leave your current room first.'))
      const live=latest?.live?.some(v=>v.room===row.room)
      const companion=row.mode==='sofa'&&(!live||latest?.live?.find(v=>v.room===row.room)?.companion)
      if(companion&&api.playing())return api.notice(t('Cierra tu vídeo para usar solo el mando.','Close your video to use the remote.'))
      const options=[]
      if(remember())options.push([t('Guardar desde que entre','Save from when I join'),()=>enter('join',{room:row.room},true)])
      options.push([t('Acompañar sin guardar','Join without saving'),()=>enter('join',{room:row.room},false)])
      if(!live)options.push([t('Rechazar','Decline'),()=>decline(row)])
      prompt(companion?t('Usar solo el mando','Use the remote only'):t('Entrar en la sala','Join room'),
        compound(row.item)+' · '+(companion?t('Aquí no se abrirá otro vídeo. ','No second video will open. '):'')+privacy,options)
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
    async function enter(op,payload,consent){
      if(current||opening)return
      opening=true
      const epoch=generation,id=NekoSharedProgress.identifier()
      try{
        const r=await request(op,{...payload,device:id,consent:consent&&remember()})
        if(epoch!==generation)return
        if(!r?.ok||!r.state){fail(r);return false}
        clearBanner()
        const s=current={device:id,profile:api.profile(),room:r.state,seq:0,queue:Promise.resolve(),seen:new Set(),
          busy:0,ended:false,expanded:false,muted:false,latest:0,status:'',savedAt:0}
        const room=s.room
        s.companion=room.mode==='sofa'&&room.host!==room.me
        s.expanded=s.companion
        s.ui=mount(s)
        api.refresh()
        if(!await prepare(s))return
        if(validSession(s)){render(s);schedule(s,0)}
      }finally{opening=false}
    }
    async function prepare(s){
      s.ended=false
      if(s.companion)return true
      s.preparing=true
      let ready=false
      try{
        if(valid(s.room.item))ready=same(api.playing(),s.room.item)||await api.play(s.room.item,s.room.seconds)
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
      return v.readyState<2||v.readyState===2&&v.ahead<.15&&v.duration-v.seconds>.3
    }
    function atTarget(s){
      const v=s.pulse
      if(s.ended)return (v?.duration||s.room.duration)-s.room.seconds<=.4
      return !stalled(s)&&v?.mode==='media'&&!v.seeking&&Math.abs(v.seconds-Math.min(v.duration,s.room.seconds))<.4
    }
    function synchronize(s,force=false){
      const r=s.room
      if(s.companion||s.preparing||!validSession(s))return
      if(s.ended){
        if(!r.seekRevision||atTarget(s))return
        s.ended=false
      }
      if(r.holding==='edition'){
        api.sync({seconds:s.pulse?.seconds||0,paused:true,speed:r.speed,force:false});return
      }
      const stop=held(r)||s.offline||document.hidden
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
      api.sync({seconds:at,speed:r.speed,paused:!!stop,force})
      if(r.seekRevision&&atTarget(s))nudge(s,65)
    }
    function nudge(s,delay){
      s.nextPulse=Math.min(s.nextPulse??Infinity,performance.now()+delay)
      if(!s.busy)schedule(s)
    }
    function schedule(s,delay){
      clearTimeout(s.timer)
      if(!validSession(s)||document.hidden)return
      const interval=s.offline?3600:s.room.holding==='loading'&&performance.now()-s.loadingAt<6000?650:
        s.room.paused&&!s.room.holding?1300:1050
      const due=Math.min(delay??interval,s.nextPulse===undefined?Infinity:s.nextPulse-performance.now())
      s.timer=setTimeout(()=>{if(validSession(s))post(s,'poll')},Math.max(0,due))
    }
    function post(s,op,values={}){
      if(!validSession(s)||s.busy>4&&op==='chat')return
      const seeking=op==='control'&&values.action==='seek'
      if(seeking)s.lastSeek=values
      clearTimeout(s.timer);s.busy++
      const turn=s.room.turn
      s.queue=s.queue.then(async()=>{
        if(!validSession(s)||turn!==s.room.turn||seeking&&s.lastSeek!==values)return
        s.nextPulse=undefined
        const sample=s.pulse,r=s.room,start=performance.now()
        const data={room:r.room,device:s.device,seq:++s.seq,turn,...values}
        if(op==='poll'&&r.consent&&!remember()){op='consent';data.consent=false}
        if(!s.companion){
          if(sample?.mode==='media'||s.ended)data.duration=sample?.duration||r.duration
          data.waiting=stalled(s)
          if(typeof sample?.seeking==='boolean'&&Number.isInteger(sample.readyState))data.syncSeek=true
          if(r.seekRevision&&atTarget(s))data.seekReady=r.seekRevision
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
          if(result?.error==='episode_changed')return
          if(result?.error==='bad_watch'||result?.error==='rate_limited'){fail(result);return}
          s.offline=true
          synchronize(s);render(s);return
        }
        const next=result.state
        if(!next||next.room!==r.room)return
        if(s.offline||held(r)&&!held(next))s.align=true
        if(next.speed!==r.speed&&s.pulse?.speed!==next.speed)s.rateChanged=true
        s.rtt=performance.now()-start
        s.offline=false
        if(next.holding==='loading'&&r.holding!=='loading')s.loadingAt=performance.now()
        if(held(next)||held(r)||next.revision!==r.revision||!s.runningSince)s.runningSince=performance.now()
        if(next.turn!==r.turn){
          saveProgress(s,next.previous,true)
          s.room=next;s.pulse=null;s.seen.clear();s.ui.log.replaceChildren()
          if(!await prepare(s))return
        }else{
          s.room=next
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
      }).catch(()=>{if(validSession(s))retry()}).finally(()=>{
        s.busy--
        if(s.busy===0&&validSession(s))schedule(s)
      })
      return s.queue
    }
    function pulse(sample){
      latestPulse=sample
      const s=current
      if(!s||s.companion||s.preparing)return
      if(sample?.privateVideo||sample?.mode==='external'||sample?.mode==='error'||
        sample?.slug&&!same(sample,s.room.item)){
        close();api.notice(t('La reproducción cambió. Saliste de la sala.','Playback changed. You left the room.'));return
      }
      const prior=s.pulse,wasWaiting=stalled(s)
      s.pulse=sample
      if(sample.seeking&&!prior?.seeking)s.seekingAt=performance.now()
      if(sample.mode==='media'&&(!prior||prior.mode!=='media'))synchronize(s,true)
      if(wasWaiting!==stalled(s)||prior?.mode!==sample.mode||prior?.seeking&&!sample.seeking)nudge(s,85)
      else if(sample.seeking&&!prior?.seeking)nudge(s,240)
    }
    function control(action){
      const s=current
      if(!s||s.companion||s.preparing)return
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
      if(!s||s.companion||s.preparing)return
      s.ended=true
      saveProgress(s,s.room.progress,true)
      expand(s,true);post(s,'poll')
    }
    function finish(s){
      if(current!==s)return
      clearTimeout(s.timer)
      if(!s.companion&&!s.preparing&&!s.ended&&same(api.playing(),s.room.item))
        api.sync({seconds:s.pulse?.seconds??s.room.seconds,paused:true,speed:s.room.speed,force:false})
      current=null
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
    function show(){if(current)expand(current,true)}
    document.addEventListener('visibilitychange',()=>{
      if(!current)return
      if(document.hidden){
        saveProgress(current,current.room.progress,true)
        post(current,'control',{action:'pause'})
      }else schedule(current,0)
    })


    function mount(s){
      const panel=node('aside','dock'),bar=node('div','bar'),body=node('div','body')
      const status=node('strong','status'),title=node('b','title'),roster=node('div','roster')
      const play=button('play',t('Reproducir','Play'),()=>post(s,'control',{action:s.room.paused?'play':'pause'}))
      const chat=button('duo',t('Abrir chat y controles','Open chat and controls'),()=>expand(s,!s.expanded))
      const move=button('swing',t('Cambiar de lado','Switch sides'),()=>{
        s.left=!s.left;s.position=null;position(s)
      })
      const quit=button('close',t('Salir de la sala','Leave room'),()=>prompt(t('¿Salir de la sala?','Leave this room?'),
        s.room.host===s.room.me?t('La sala se cerrará para todos.','This closes the room for everyone.'):
          t('Tu perfil dejará de registrar el avance.','Your profile will stop recording progress.'),
        [[t('Salir','Leave'),()=>close()]]))
      const grip=node('div','grip')
      grip.title=t('Arrastra para mover','Drag to move')
      grip.append(node('span','dots'),status)
      bar.append(grip,play,chat,move,quit)
      let drag
      grip.onpointerdown=e=>{
        if(s.expanded||e.button!==0)return
        const r=panel.getBoundingClientRect()
        drag={x:e.clientX-r.left,y:e.clientY-r.top,id:e.pointerId}
        grip.setPointerCapture(e.pointerId)
      }
      grip.onpointermove=e=>{
        if(!drag||drag.id!==e.pointerId)return
        s.position={x:e.clientX-drag.x,y:e.clientY-drag.y}
        position(s)
      }
      grip.onlostpointercapture=()=>drag=null
      const reactionBar=node('div','palette'),second=button('more',t('Más reacciones','More reactions'),()=>{
        s.page=!s.page
        palette()
        second.focus({preventScroll:true})
      })
      function palette(){
        const first=s.page?6:0
        second.setAttribute('aria-label',s.page?t('Reacciones anteriores','Previous reactions'):t('Más reacciones','More reactions'))
        second.title=second.getAttribute('aria-label')
        second.replaceChildren(api.icon(s.page?'swing':'more',20))
        const controls=types.slice(first,first+6).map((value,i)=>{
          const b=button('',names[first+i],()=>post(s,'chat',{type:'reaction',text:value}))
          b.replaceChildren(sticker(value))
          return b
        })
        reactionBar.replaceChildren(...controls,second)
      }
      palette()
      const actions=node('div','actions'),vote=button('next',t('Siguiente','Next'),()=>{
        const own=s.room.members.find(v=>v.id===s.room.me)
        const next=api.next?.(s.room.item)
        if(s.room.me===s.room.host&&!own.vote&&!valid(next))return api.notice(t('No hay otro episodio disponible.','No next episode is available.'))
        post(s,'vote',{yes:!own.vote,next:valid(next)?project(next):null})
      },true)
      const mute=button('eye',t('Ocultar reacciones','Hide reactions'),()=>{
        s.muted=!s.muted
        mute.replaceChildren(api.icon(s.muted?'eyeOff':'eye',20))
        mute.title=s.muted?t('Mostrar reacciones','Show reactions'):t('Ocultar reacciones','Hide reactions')
        mute.setAttribute('aria-label',mute.title)
      })
      const credit=button('history',t('Historial','History'),()=>{
        if(!remember())return
        saveProgress(s,s.room.progress,true)
        post(s,'consent',{consent:!s.room.consent})
      })
      const seek=button('back10',t('Pedir repetir diez segundos','Ask to replay ten seconds'),()=>post(s,'chat',{type:'again'}))
      const scene=button('bookmark',t('Marcar escena en el chat','Mark this scene in chat'),()=>post(s,'chat',{type:'scene'}))
      actions.append(button('pause',t('Ya vuelvo','Be right back'),()=>post(s,'control',{action:'away'}),true),seek,scene,mute,credit)
      const log=node('div','log'),form=node('form','form'),field=node('input')
      field.maxLength=240;field.autocomplete='off';field.placeholder=t('Escribe al grupo…','Message the room…')
      field.setAttribute('aria-label',field.placeholder)
      const send=button('right',t('Enviar','Send'),null)
      send.type='submit';send.onclick=null
      form.append(field,send)
      form.onsubmit=async e=>{
        e.preventDefault()
        const text=field.value.trim()
        if(!text||!validSession(s)||send.disabled)return
        send.disabled=true
        try{
          const size=s.seen.size
          await post(s,'chat',{type:'chat',text})
          if(s.seen.size>size&&field.value.trim()===text)field.value=''
        }finally{send.disabled=false}
      }
      log.setAttribute('role','log')
      log.setAttribute('aria-label',t('Chat temporal','Temporary chat'))
      const update=button('down',t('Mensajes nuevos','New messages'),()=>{
        log.scrollTop=log.scrollHeight;update.hidden=true
      },true)
      log.onscroll=()=>{if(log.scrollTop+log.clientHeight>=log.scrollHeight-10)update.hidden=true}
      update.hidden=true
      body.append(title,roster,actions,vote,log,update,form)
      panel.append(bar,reactionBar,body)
      panel.setAttribute('aria-label',t('Sala compartida','Shared room'))
      panel.onkeydown=e=>{
        e.stopPropagation()
        if(e.key==='Escape'){e.preventDefault();expand(s,false);chat.focus({preventScroll:true})}
      }
      const resize=()=>position(s)
      window.addEventListener('resize',resize)
      const ui={panel,play,chat,move,title,status,roster,body,reactionBar,log,vote,credit,update,cleanup:()=>{
        window.removeEventListener('resize',resize);panel.remove()
      }}
      s.ui=ui
      document.body.append(panel)
      expand(s,s.expanded)
      return ui
    }
    function position(s){
      const {panel,move}=s.ui
      const open=s.expanded
      panel.classList.toggle('njw-wide',open)
      panel.classList.toggle('njw-start',!!s.left)
      document.body.classList.toggle('njw-expanded',open&&!s.companion)
      document.body.classList.toggle('njw-left',open&&!s.companion&&!!s.left)
      move.hidden=open&&(s.companion||innerWidth<740&&innerHeight>innerWidth)
      panel.classList.toggle('njw-companion',s.companion)
      panel.style.left='';panel.style.top='';panel.style.right=''
      if(!open&&s.position){
        const pad=side=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa'+side))||0
        const safeX=pad('l')+8,top=pad('t')+8,limit=Math.max(top,innerHeight*.65-panel.offsetHeight)
        panel.style.right='auto'
        panel.style.left=Math.round(Math.max(safeX,Math.min(innerWidth-panel.offsetWidth-pad('r')-8,s.position.x)))+'px'
        panel.style.top=Math.round(Math.max(top,Math.min(limit,s.position.y)))+'px'
      }
    }
    function expand(s,value){
      const u=s.ui
      s.expanded=value
      u.body.hidden=!value
      u.chat.setAttribute('aria-expanded',String(value))
      u.chat.title=value?t('Minimizar','Minimize'):t('Abrir chat y controles','Open chat and controls')
      u.chat.setAttribute('aria-label',u.chat.title)
      u.chat.replaceChildren(api.icon(value?'down':'duo',value?20:30))
      if(value){u.chat.removeAttribute('data-unread');u.log.scrollTop=u.log.scrollHeight}
      position(s)
    }
    function messages(s,r){
      const {log,chat,update}=s.ui
      for(const message of r.messages){
        if(s.seen.has(message.key))continue
        const mine=message.id===r.me
        if(!mine&&!s.companion&&message.at>(s.pulse?.seconds??0)+1.5)continue
        s.seen.add(message.key)
        const tail=log.scrollTop+log.clientHeight>=log.scrollHeight-15
        const row=node('div','line'),tag=node('span','by',message.name+' · '+clock(message.at))
        row.append(tag)
        if(mine)row.classList.add('njw-mine')
        if(message.type==='reaction'&&types.includes(message.text)){
          const value=message.text,image=sticker(value)
          image.setAttribute('role','img');image.setAttribute('aria-label',names[types.indexOf(value)]);image.removeAttribute('aria-hidden')
          row.append(image)
          if(!s.muted&&!s.companion&&r.seconds-message.at<4){
            api.react(value)
            if(s.lastReaction&&message.time-s.lastReaction.time<1100&&s.lastReaction.id!==message.id){
              if(!matchMedia('(prefers-reduced-motion: reduce)').matches)api.react('hug')
            }
            s.lastReaction=message
          }
        }else if(message.type==='chat')row.append(node('p','',message.text))
        else if(message.type==='away')row.append(node('p','',t('Ya vuelvo','Be right back')))
        else{
          const rewind=message.type==='again'
          const jump=button(rewind?'back10':'bookmark',rewind?t('¿Repetimos 10 s?','Replay 10 s?'):t('Volver a la escena','Return to scene'),
            ()=>post(s,'control',{action:'seek',seconds:Math.max(0,message.at-(rewind?10:0))}),true)
          row.append(jump)
        }
        log.append(row)
        if(log.childElementCount>48)log.firstChild.remove()
        if(!mine&&!s.expanded)chat.dataset.unread='1'
        if(tail||mine)log.scrollTop=log.scrollHeight
        else update.hidden=false
      }
      if(s.seen.size>112)s.seen=new Set(r.messages.filter(m=>s.seen.has(m.key)).map(m=>m.key))
    }
    function render(s){
      const u=s.ui,r=s.room
      const reasons={away:t('Reconectando','Reconnecting'),alone:t('Esperando','Waiting'),
        edition:t('Otra edición','Different cut'),loading:t('Cargando','Loading')}
      const on=s.offline?t('Sin conexión','Offline'):reasons[r.holding]||
        (r.paused?t('En pausa','Paused'):t('Juntos','Together'))
      const elapsed=clock(r.seconds)
      u.status.textContent=on+' · '+elapsed
      u.title.textContent=compound(r.item)
      if(u.play.dataset.state!==String(r.paused)){
        u.play.title=r.paused?t('Reproducir para todos','Play for everyone'):t('Pausar para todos','Pause for everyone')
        u.play.setAttribute('aria-label',u.play.title)
        u.play.replaceChildren(api.icon(r.paused?'play':'pause',20));u.play.dataset.state=String(r.paused)
      }
      u.play.disabled=s.offline||!r.duration||r.holding==='edition'||r.seconds>=r.duration
      u.roster.textContent=r.members.map(v=>v.name+(v.joined&&!v.away?'':' …')).join('  /  ')
      const canVote=r.duration>0&&r.seconds>=r.duration-10&&!['film','single','movie'].includes(r.item.presentation)&&
        (r.host!==r.me||valid(api.next?.(r.item)))
      u.vote.hidden=!canVote
      if(canVote){
        const ready=r.members.filter(v=>v.joined),on=ready.find(v=>v.id===r.me)?.vote
        u.vote.setAttribute('aria-pressed',String(!!on))
        const label=(on?t('Retirar voto','Cancel vote'):t('Siguiente','Next episode'))+' · '+ready.filter(v=>v.vote).length+'/'+ready.length
        if(u.vote.textContent!==label){u.vote.replaceChildren(api.icon('next',20),node('span','',label));u.vote.setAttribute('aria-label',label)}
        if(!s.voting){expand(s,true);s.voting=true}
      }else s.voting=false
      u.credit.disabled=!remember()
      u.credit.setAttribute('aria-pressed',String(r.consent))
      u.credit.title=r.consent?t('Dejar de guardar mi avance','Stop saving my progress'):t('Guardar desde ahora','Save from now on')
      u.credit.setAttribute('aria-label',u.credit.title)
      messages(s,r)
    }
    return {active,start,open,decline,inbox,retrospective,undo,pulse,control,ended,show,close,reset,
      getResume:item=>latest?.markers?.find(row=>same(item,row.item))?.seconds||0}
  }
})()
