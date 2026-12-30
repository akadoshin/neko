// One coordinator per web view. Session and profile are captured together so
// an old page cannot replay an operation against a new profile.
;(()=>{
  'use strict'
  const same=(a,b)=>a&&b&&(a.source||'jk')===(b.source||'jk')&&a.slug===b.slug&&String(a.number)===String(b.number)
  // Invitation markers and guest receipts do not contain a player's media
  // URLs, watch history or credentials. Preserve just the edition metadata.
  function project(item){
    const out={source:item.source||'jk',slug:item.slug,number:String(item.number),title:item.title.slice(0,160)}
    if(/^[1-9]\d{0,9}$/.test(item.id))out.id=String(item.id)
    if(/^\d{4}$/.test(item.year))out.year=String(item.year)
    if(['film','series','parts','single'].includes(item.presentation))out.presentation=item.presentation
    return out
  }
  // The receiver is a playback endpoint, not another participant. It reports
  // observations to the existing room. Only the room may set its shared clock.
  globalThis.NekoTVRoom=function(id,env){
    const session=globalThis.nekoSession,profile=globalThis.profileBook?.active
    const own=()=>!closed&&session===globalThis.nekoSession&&profile===globalThis.profileBook?.active
    const room=()=>globalThis.nekoTogether
    let closed=false,last=null,target=null,pending=null,finish=false,sticker='',sequence=0
    let issued=-Infinity,requested=-Infinity,lastControl=-Infinity,lastTime=-1,movedAt=-1
    let sofaCommand=null
    const now=()=>performance.now()
    const kind=()=>env.available===false?'solo':room()?.tvMode?.()||'solo'
    const online=()=>['watch','paired'].includes(kind())
    const sync=e=>{
      const d=e.detail
      if(!own()||!online()||!Number.isFinite(d?.seconds)||d.seconds<0||typeof d.paused!=='boolean')return
      target={seconds:d.seconds,paused:d.paused,force:d.force===true,waiting:!!d.waiting,time:now()}
      if(d.speed!==1&&now()-requested>3000){
        requested=now()
        env.control({type:'rate',speed:1,seconds:last?.seconds||0,paused:!!last?.paused})
      }
    }
    const reaction=e=>{
      if(own()&&online()&&globalThis.nekoIsSticker?.(e.detail)){sticker=e.detail;sequence++}
    }
    window.addEventListener('neko-sync',sync)
    window.addEventListener('neko-duo-reaction',reaction)
    function end(result){
      if(!pending)return
      clearTimeout(pending.timer)
      pending.resolve(result)
      pending=null
    }
    function clear(){
      sofaCommand=null
      last=null;target=null;finish=false;issued=-Infinity;lastControl=-Infinity;lastTime=-1;movedAt=-1
      sticker='';sequence++
    }
    function close(resume){
      if(closed)return
      const current=own()
      closed=true
      end(false)
      window.removeEventListener('neko-sync',sync)
      window.removeEventListener('neko-duo-reaction',reaction)
      if(globalThis.nekoTVSession===bridge)delete globalThis.nekoTVSession
      if(current)env.end(resume)
    }
    function advance(item){
      if(!own()||!online()||pending||!env.adjacent(item))return Promise.resolve(false)
      return new Promise(resolve=>{
        pending={resolve,timer:setTimeout(()=>end(false),65000)}
        env.change(id)
      })
    }
    function action(data){
      if(env.available===false)return false
      if(data.type==='checkIn')return !pending&&!!room()?.checkIn?.respond(data.id,data.value)
      if(data.type==='room'){room()?.open();return true}
      if(data.type==='pin')return !!last&&!pending&&!!env.pin?.(last.seconds)
      if(['chat','away','returned'].includes(data.type))return kind()==='watch'&&room()?.tvChat?.(data)
      if(!online())return false
      if(data.type==='reaction'){
        if(!last||pending||kind()!=='watch'||!globalThis.nekoIsSticker?.(data.value))return false
        return room()?.tvReact?.(data.value)??false
      }
      if(data.type==='vote')return !pending&&kind()==='watch'&&!!room()?.tvVote?.(true)
      if(data.type==='next'||data.type==='previous'){
        if(data.type==='next'&&kind()==='watch')room().tvVote()
        else room()?.open()
        return true
      }
      if(!last||pending)return true
      if(!['play','pause','seek'].includes(data.type))return false
      const seconds=data.type==='seek'?data.seconds:last.seconds
      if(!Number.isFinite(seconds)||seconds<0||seconds>last.duration)return true
      // Ignore a stale room snapshot while the host acknowledges this input.
      target=null
      lastControl=now()
      env.control({type:data.type,seconds,speed:1,paused:data.type==='seek'?last.paused:data.type==='pause'})
      return true
    }
    function tick(d){
      if(!Number.isFinite(d.seconds)||!Number.isFinite(d.duration)||d.duration<=0||
        d.seconds<0||d.seconds>d.duration+1||typeof d.paused!=='boolean')return null
      const time=now(),elapsed=last?(time-last.time)/1000:0
      if(!online()){target=null;sticker=''}
      if(lastTime!==d.seconds||d.paused||d.seeking||movedAt<0){lastTime=d.seconds;movedAt=time}
      const waiting=!!d.waiting||(!d.paused&&!d.ended&&time-movedAt>2700)
      const sample={mode:d.ended?'ended':'media',tv:true,paused:d.paused||!!d.ended,
        seconds:Math.min(d.seconds,d.duration),duration:d.duration,speed:1,
        seeking:!!d.seeking,waiting,readyState:waiting?2:4,ahead:Math.max(0,d.ahead||0)}
      const previous=last
      last={...sample,time}
      // Respect the physical remote without echoing our own corrections.
      if(previous&&online()&&!d.commanded&&!waiting&&!pending&&!d.seeking&&!d.ended&&
          !previous.waiting&&!previous.seeking&&elapsed<2.5&&time-lastControl>950){
        if(previous.paused!==sample.paused&&(!target||target.paused!==sample.paused)){
          action({type:sample.paused?'pause':'play'})
        }else if(Math.abs(sample.seconds-previous.seconds)>elapsed+2){
          action({type:'seek',seconds:sample.seconds})
        }
      }
      env.pulse(sample)
      if(d.ended&&!finish){finish=true;room()?.ended()}
      if(!d.ended)finish=false
      const reply={mode:kind(),sticker,sequence,available:env.available!==false,waiting:!!target?.waiting}
      if(sofaCommand){
        if(kind()!=='sofa'||d.ended||sample.paused===sofaCommand.paused||time>sofaCommand.until)sofaCommand=null
        else if(!d.seeking&&!d.commanded)reply.paused=sofaCommand.paused
      }
      if(d.remote){
        reply.record=env.record?.()
        if(kind()==='watch')reply.lines=room()?.tvLines?.()
      }
      if(d.display){
        const book=globalThis.profileBook
        const user=book?.profiles?.find(p=>p.id===profile)
        const index=n=>Number.isInteger(n)?n:-1
        const chapters=env.chapters?.()
        const chapter=n=>/^\d{1,6}(?:\.\d{1,3})?$/.test(String(n))?String(n):''
        reply.display={avatar:index(user?.avatar),color:index(user?.color),
          previous:chapter(chapters?.previous),next:chapter(chapters?.next),...room()?.tvStatus?.()}
        const prompt=kind()!=='solo'&&room()?.checkIn?.status()
        if(prompt)reply.display.checkIn={id:prompt.id,phase:prompt.phase,seconds:prompt.seconds,shared:!!prompt.shared}
      }
      if(!online()||!target||pending||d.seeking||d.ended)return reply
      if(time-lastControl<650&&!target.force&&!target.waiting)return reply
      // A host can go several seconds between broadcasts. Never seek back
      // to an expired running timestamp after the receiver starts moving.
      const age=Math.max(0,(time-target.time)/1000)
      if(!target.paused&&!target.force&&age>2.5&&!sample.paused)return reply
      const drift=target.seconds+(target.paused?0:Math.min(1.25,age))-sample.seconds
      if(Math.abs(drift)>(target.force?1.05:2.4)&&time-issued>2200){
        reply.seek=Math.max(0,Math.min(sample.duration-1,target.seconds))
        reply.paused=target.paused
        issued=time;target.force=false
      }else if(target.paused!==sample.paused&&(!waiting||target.paused))reply.paused=target.paused
      return reply
    }
    const bridge={id,advance,close,clear,commit(){clear();end(true)},cancel(){end(false)},
      checkInTransport(paused){
        if(!own()||pending||!last||finish||last.mode!=='media')return false
        if(kind()==='sofa'){
          sofaCommand={paused,until:now()+5000}
          return true
        }
        return online()&&action({type:paused?'pause':'play'})
      },
      receive(key,command,data){
        if(key!==id||!own())return null
        if(command==='tick')return tick(data)
        if(command==='input')return action(data)
        if(command==='pending')return !!pending
        return null
      }}
    return bridge
  }
  globalThis.NekoTogether=env=>{
    const {state,shelf,allowed,notice,icon,en,account}=env
    const t=(es,eng)=>en?eng:es
    const session=globalThis.nekoSession,profileID=globalThis.profileBook?.active
    const current=()=>session===globalThis.nekoSession&&profileID===globalThis.profileBook?.active
    const local=()=>(globalThis.profileBook?.profiles||[]).filter(row=>row.id!==profileID)
    const progress=NekoSharedProgress.connect(env)
    const checkIn=NekoCheckIn.connect({...env,current,transport:(paused,tv)=>{
      if(tv)return globalThis.nekoTVSession?.checkInTransport?.(paused)===true
      if(!env.playing())return false
      window.dispatchEvent(new CustomEvent('neko-transport',{detail:paused?'pause':'play'}))
      return true
    }})
    let peer='',paired=false,seat=null,track=null,linked=false,locked=false,queue=Promise.resolve()
    let trackItem=null,recording=false,lastShared=null,accepted=null
    let activeEpisode=null,staged=null,nativeWaiting=false,pendingInvite=null
    let roomRevision=0,nativeHost=false,nativeGuest=false
    const waiting=()=>nativeWaiting||(!paired&&!!pendingInvite)||
      (paired&&!nativeActive&&!nativeFollow&&env.holding?.()===true)
    // Keep the host's pick on this device. Sharing an invitation must never
    // open a player, transmit a title, or reuse a different playing episode.
    const clearStage=()=>{staged=null}
    function stageRoom(item,seconds=0){
      if(!current()||watch.active()||seat||peer||paired||waiting())return false
      const live=env.playing()
      if(!live&&env.hasPlayer?.()||item&&!allowed(item)||live&&(!item||!same(item,live)))return false
      staged=item&&!live?{item,seconds,expires:Date.now()+600000}:null
      return true
    }
    function pickForPair(after){
      // A completed episode can stay mounted while its host chooses. A
      // selection for a prior ticket cannot replace a new playing video.
      const eligible=()=>after ? after===nativeEndTicket : !env.playing()
      if(!current()||!paired||!nativeFollow||!eligible())return
      const revision=roomRevision
      social.open(null,{tab:'choose',onPick:item=>{
        if(current()&&revision===roomRevision&&paired&&nativeFollow&&eligible()&&allowed(item))env.pick(item)
      }})
    }
    const activity=()=>{
      const item=env.playing()
      if(!activeEpisode||!same(activeEpisode.item,item)||!current()||!social.canPublish?.(item)||!state.remember||
        seat||paired||peer||waiting()||watch.active())return null
      return activeEpisode
    }
    function publish(next=null){
      const transition=next?!same(activeEpisode?.item,next.item):!!activeEpisode
      activeEpisode=next
      if(transition)social.activityChanged?.()
    }
    async function send(action,fields){
      try{
        if(current()){
          const r=await window.webkit.messageHandlers.nekoAccount.postMessage({session,profileID,action,...fields})
          if(current()&&r)return r
        }
      }catch{}
      return {ok:false,error:'offline'}
    }
    async function request(body){
      if(locked&&!['qr','localRead','localAck','localStore'].includes(body.op))return {ok:false,error:'locked'}
      const join=body.op==='accept',invite=body.op==='invite'
      if((join||invite)&&(watch.active()||seat||peer||paired||nativeWaiting||pendingInvite))return {ok:false,error:'busy'}
      // The first offer can arrive on either side of the native reply. Bind
      // consent to the player the viewer saw when they chose this invitation.
      if(join||invite)pendingInvite={player:env.playing(),peer:invite?body.peer:'',until:Date.now()+90000}
      try{
        const r=await send('social',{body})
        if(r.error==='locked')account?.pauseForUnlock?.()
        if((join||invite&&r.merged)&&r.ok){
          clearStage()
          accepted=pendingInvite
          accepted.peer=r.from||accepted.peer
          social.close()
        }
        return r
      }finally{
        if(join||invite)pendingInvite=null
      }
    }
    // Maintain ordering even if the final pause and leave occur in one frame.
    function enqueue(body){
      queue=queue.then(()=>request(body)).then(r=>{
        if(!r.ok&&body.op==='localStore')notice(t('No se guardó el avance del acompañante.','Could not save guest progress.'))
      })
    }
    async function restore(){
      const r=await request({op:'localRead'})
      if(!r.ok||!r.rows?.length||!current())return
      for(const row of r.rows)progress(row)
      if((await send('persist',{value:shelf.encode()})).ok)
        await request({op:'localAck',ids:r.rows.map(row=>row.recordId)})
    }
    function choose(title,body,options,person){
      const dialog=document.createElement('dialog')
      dialog.className='nt-confirm'
      const heading=document.createElement('h2'),copy=document.createElement('p')
      // Announce the decision without preselecting a guest's consent.
      heading.id='nt-question';heading.tabIndex=-1;heading.autofocus=true
      copy.id='nt-context';copy.textContent=body
      dialog.setAttribute('aria-labelledby',heading.id)
      dialog.setAttribute('aria-describedby',copy.id)
      const header=document.createElement('header'),art=document.createElement('div')
      art.className='nt-stamp'
      art.setAttribute('aria-hidden','true')
      const avatar=person&&globalThis.NekoAvatars?.draw(person.avatar,person.color,56)
      if(person){
        const tone=globalThis.NekoAvatars?.colors[person.color]
        if(tone)dialog.style.setProperty('--print',tone)
        const label=document.createElement('small')
        label.textContent=t('En esta pantalla','On this screen')
        const name=document.createElement('bdi')
        name.textContent=title
        heading.append(label,name)
      }else heading.textContent=title
      art.append(avatar||icon('duo',72))
      const cancel=document.createElement('button')
      cancel.type='button';cancel.className='nt-cancel';cancel.title=t('Cancelar','Cancel')
      cancel.setAttribute('aria-label',cancel.title)
      cancel.append(icon('close',19))
      cancel.onclick=()=>dialog.close('')
      header.append(art,heading,cancel)
      const actions=document.createElement('div')
      actions.className='nt-decisions'
      for(const [value,label,glyph] of options){
        const b=document.createElement('button'),caption=document.createElement('span')
        b.type='button';caption.textContent=label;b.onclick=()=>dialog.close(value)
        b.append(icon(glyph,21),caption)
        actions.append(b)
      }
      dialog.append(header,copy,actions)
      dialog.addEventListener('keydown',e=>e.stopPropagation())
      dialog.addEventListener('click',e=>{
        if(e.target!==dialog)return
        const bounds=dialog.getBoundingClientRect()
        if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)dialog.close('')
      })
      document.body.append(dialog)
      return new Promise(resolve=>{
        dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue)}
        dialog.showModal()
      })
    }
    async function confirmSolo(item){
      const names=social.reserved(item)
      if(!names.length)return true
      const response=await choose(t('Reservado para ver juntos','Saved to watch together'),
        t('Lo planeaste con ','You planned this with ')+new Intl.ListFormat(en?'en':'es').format(names)+'.',
        [['invite',t('Invitar ahora','Invite now'),'viewers'],['solo',t('Ver por mi cuenta','Watch on my own'),'user']])
      if(response==='invite')social.share(item)
      return response==='solo'
    }
    function refresh(){
      document.body.classList.toggle('neko-duo',!!(watch.active()||paired))
      const cloud=watch.viewing?.()
      checkIn.session(seat||cloud?.key||(paired?'paired':null),!!(seat||cloud?.shared))
    }
    async function play(item,seconds=0,reload=false){
      if(!allowed(item)||!current())return false
      if(reload||!same(env.playing(),item))await env.launch(item,Number.isFinite(seconds)?Math.max(0,seconds):0)
      else if(seconds>0)api.sync({seconds,paused:false,speed:1,force:true})
      return same(env.playing(),item)
    }
    async function sofa(item,id,seconds=0,approval=null){
      const p=local().find(r=>r.id===id)
      if(!p||seat||paired||peer||watch.active()||!allowed(item))return
      const preview=approval?item.title+(item.presentation==='film'||item.presentation==='single'?'':t(' · Episodio ',' · Episode ')+item.number)+' · '+approval.summary+'. ':''
      const consent=await choose(p.name,preview+t('¿Quieres guardar el avance de esta sesión en tu perfil?','Save your progress for this session to your profile?'),
        [['save',t('Guardar mi avance','Save my progress'),'bookmark'],['visit',t('Solo acompañar','Just watch'),'cinema']],p)
      if(!consent||!current())return
      if(!approval)globalThis.NekoMikaWatch?.clear()
      if(approval&&(!await approval.ready()||!globalThis.NekoMikaWatch?.start(approval.plan,'local:'+id))){
        notice(t('El plan cambió. Revísalo de nuevo.','The plan changed. Review it again.'))
        return
      }
      if(!await play(item,seconds,!!approval)){
        if(approval)globalThis.NekoMikaWatch?.clear()
        notice(t('No se pudo abrir el episodio.','Could not open this episode.'))
        return
      }
      if(!current()||!local().some(row=>row.id===id))return
      seat={id,name:p.name,save:consent==='save'}
      refresh()
      publish()
      notice(t('En esta pantalla con ','Sharing this screen with ')+p.name)
    }
    function flush(){
      track?.cut()
      track=null;trackItem=null
    }
    function stop(switching=false,browse=false){
      checkIn.suspend()
      publish()
      flush()
      lastShared=null
      if(!switching){
        if(seat)globalThis.NekoMikaWatch?.clear()
        seat=null
        if(watch.active()){
          if(browse&&watch.browse())return
          watch.close()
        }
        checkIn.session(null)
      }
    }
    let nativeStage,nativeFeed,nativeFollow=false,nativeActive=false,nativeShared=false
    let nativeDecisions=false,nativeEndTicket=''
    function room(e){
      if(paired&&(e.kind==='chat'||e.kind==='reaction')){
        const name=e.mine?t('Tú','You'):e.name||t('Tu pareja','Partner')
        nativeFeed??=NekoWatchFloats({api:{icon,en},open:env.native})
        nativeFeed.push({type:e.kind,name,text:e.value||e.text,mine:e.mine,reply:e.reply,combo:e.combo})
        return
      }
      if(e.kind==='pick'){pickForPair(e.after);return}
      if(e.kind==='peer'){
        if(peer!==e.id){
          flush()
          if(peer)enqueue({op:'end',peer})
        }
        peer=e.id||''
        if(!peer)accepted=null
      }else if(e.kind==='room'){
        if(paired!==!!e.paired)globalThis.NekoMikaWatch?.clear()
        if(paired&&!e.paired||seat&&e.paired)flush()
        else if(paired&&e.holding===false)track?.cut()
        // A host can start resolving an episode before it has a ticket. A
        // later room or a change of host must invalidate that selection.
        if(paired!==!!e.paired||nativeWaiting!==!!e.waiting||nativeHost!==!!e.host)roomRevision++
        nativeHost=e.host===true
        nativeWaiting=e.waiting===true
        paired=e.paired===true
        nativeFollow=paired&&e.follow===true
        nativeActive=paired&&e.active===true
        nativeShared=paired&&e.continuing===true
        nativeDecisions=paired&&e.decisions===true
        nativeEndTicket=nativeDecisions&&e.canPick===true?e.ticket:''
        nativeGuest=paired&&(e.blockPick===true||!nativeHost&&(nativeShared||e.automatic===true))
        if(!paired&&!nativeWaiting)clearStage()
        if(paired&&staged){
          const selection=staged
          clearStage()
          if(e.host===true&&nativeFollow&&!e.ticket&&current()&&selection.expires>Date.now()&&
            !env.playing()&&allowed(selection.item)){
            env.pick({...selection.item,jumpTime:selection.seconds})
          }
        }
        if(!paired||!e.ticket){
          nativeStage?.destroy();nativeStage=null
          nativeFeed?.destroy();nativeFeed=null
        }else if(e.countdown>0&&!globalThis.nekoTVSession){
          nativeStage??=NekoWatchStage({en})
          nativeStage.render({room:{turn:e.ticket,holding:'countdown'},countdownUntil:performance.now()+e.countdown*1000})
        }else nativeStage?.render(e.active?{room:{turn:e.ticket,paused:false}}:null)
        if(paired){seat=null;if(watch.active())watch.close()}
      }
      social.renderCall?.()
      if(peer||paired||nativeWaiting)publish()
      refresh()
    }
    // A closing player can report one last solo position after its room
    // disappears. Do not let that position replace the interval-based record.
    function tracking(item,seconds){
      if(seat||watch.active()||paired&&env.holding())return true
      if(!item)return false
      if(lastShared&&same(item,lastShared.item)&&Math.abs(seconds-lastShared.seconds)<1.1)return true
      lastShared=null
      return false
    }
    function pulse(sample){
      if(!current())return
      const item=env.playing()
      if(tracking()&&allowed(item)&&same(item,sample)&&Number.isFinite(sample.seconds)){
        lastShared={item,seconds:sample.seconds}
      }
      watch.pulse(sample)
      const together=seat||(paired&&env.holding())||watch.viewing?.()?.ready
      if(together&&(!document.hidden||sample.tv)&&same(item,sample)&&allowed(item)){
        checkIn.pulse(sample,item)
      }else checkIn.suspend()
      const visible=sample.mode==='media'&&sample.paused===false&&!sample.privateVideo&&state.remember&&
        !seat&&!peer&&!paired&&!waiting()&&!watch.active()&&same(item,sample)&&social.canPublish?.(item)
      publish(visible?{item,canAsk:true,seconds:sample.seconds}:null)
      if(!seat&&!(paired&&env.holding())){track?.cut();return}
      if(!allowed(item)||!same(item,sample)||sample.privateVideo){
        flush()
        if(seat)globalThis.NekoMikaWatch?.clear()
        seat=null;refresh();return
      }
      if(trackItem&&(!same(trackItem,item)||recording!==!!state.remember))flush()
      if(!state.remember&&!seat?.save)return
      if(!track){
        const guest=seat,target=peer
        recording=!!state.remember
        const edition=project(item)
        const localItem={...edition}
        for(const key of ['prev','next'])if(/^\d{1,6}(\.\d{1,3})?$/.test(item[key]))localItem[key]=String(item[key])
        trackItem=localItem
        track=NekoSharedProgress.tracker(localItem,receipt=>{
          if(!current())return
          const {seconds}=receipt
          if(guest?.save)enqueue({op:'localStore',profile:guest.id,receipt})
          if(!recording||!state.remember)return
          if(guest?.save)state.sharedBookmarks=[{profile:guest.id,item:localItem,seconds},
            ...(state.sharedBookmarks||[]).filter(r=>r.profile!==guest.id)].slice(0,7)
          const previous=state.sharedProgress
          progress(receipt)
          if(guest?.save&&state.sharedProgress===previous)env.persist()
          if(target)enqueue({op:'marker',peer:target,item:edition,seconds,at:Date.now()})
        })
      }
      track.pulse(sample)
    }
    function ending(following){
      if(watch.active())return watch.ending(following)
      if(!nativeShared)return
      if(nativeDecisions)return {icon:'duo',label:t('Decidir en la sala','Decide together'),run:open,guest:true}
      if(!nativeFollow)return {icon:'duo',label:t('Abrir sala','Open room'),run:open,guest:true}
      const revision=roomRevision
      if(!following)return {
        icon:'search',label:t('Elegir para los dos','Pick for both'),
        run:()=>social.open(null,{tab:'choose',onPick:item=>{
          if(current()&&revision===roomRevision&&nativeFollow&&nativeShared)env.pick(item)
        }})
      }
    }
    async function open(){
      if(watch.active())return watch.show()
      if(seat){
        const guest=seat
        const choice=await choose(guest.name,guest.save
          ?t('Este perfil guarda el avance de la sesión.','This profile is saving progress for this session.')
          :t('Estás viendo sin guardar el avance en este perfil.','You’re watching without saving progress to this profile.'),
          [['reminders',t('Avisos de sueño','Sleep check-ins'),'duoSleepy'],
            ['end',t('Terminar sesión juntos','End shared session'),'viewers']],local().find(p=>p.id===guest.id))
        if(choice==='reminders'&&seat===guest)checkIn.settings()
        if(choice==='end'&&seat===guest){flush();globalThis.NekoMikaWatch?.clear();seat=null;refresh();notice(t('Sesión finalizada','Session ended'))}
        return
      }
      if(paired||peer||waiting())return env.native()
      social.open()
    }
    async function showQR(value,parent,label=t('Código de amistad','Friend code')){
      const r=await request({op:'qr',value})
      if(!r.ok){parent.remove();return}
      const img=new Image()
      img.alt=label;img.src=r.src;img.className='nt-qr'
      parent.replaceChildren(img)
    }
    function scanQR(){
      return new Promise((resolve,reject)=>{
        const input=document.createElement('input')
        input.type='file';input.accept='image/*'
        input.oncancel=()=>resolve('')
        input.onchange=async()=>{
          const f=input.files[0]
          if(!f)return resolve('')
          if(f.size>9000000)return reject(Error())
          const reader=new FileReader()
          reader.onerror=()=>reject(Error())
          reader.onload=async()=>{
            const r=await request({op:'qr',image:String(reader.result).split(',')[1]})
            if(r.ok)resolve(r.value);else reject(Error())
          }
          reader.readAsDataURL(f)
        }
        input.click()
      })
    }
    const api={...env,play,request,activity,local,sofa,showQR,scanQR,stageRoom,clearStage,checkIn,
      roomChanged:()=>{
        roomRevision++
        if(!watch.active())queueMicrotask(()=>{if(current())env.checkLoad?.()})
      },
      pause:()=>window.dispatchEvent(new CustomEvent('neko-transport',{detail:'pause'})),
      refresh:()=>{
        if(watch.active())publish()
        refresh();social.refresh()
      },progress,temporary:env.native,
      profile:()=>profileID,profileName:()=>globalThis.profileBook?.profiles.find(r=>r.id===profileID)?.name||'Neko',
      outputFriend:(method,handle)=>send('friendOutput',{method,handle}),
      roomAlerts:(method,code)=>send('roomAlerts',code?{method,code}:{method}),
      state:()=>state,isLinked:()=>linked,isLocked:()=>locked,account:({friendCode:code,returnTo}={})=>{
        const panel=env.settings()
        if(panel&&account){
          const resume=()=>{
            if(!current()||!panel.open||!account.status.linked||account.status.locked||account.status.busy)return
            release()
            panel.close()
            if(code)friendCode(code)
            else if(returnTo)returnTo()
            else social.open(null,{tab:'people'})
          }
          let unsubscribe
          const release=()=>{unsubscribe?.();panel.removeEventListener('close',release)}
          panel.addEventListener('close',release,{once:true})
          unsubscribe=account.subscribe(()=>queueMicrotask(resume))
        }
      },watch:()=>watch,social:()=>social,resumeRoom:open,
      bookmark:id=>state.remember&&state.sharedBookmarks?.find(r=>r.profile===id&&allowed(r.item)),
      canUndo:()=>!!(state.remember&&state.sharedProgress?.length&&!track&&!watch.active()),
      undoLast:async()=>{
        const row=state.sharedProgress?.at(-1)
        if(!row||!await choose(t('Deshacer mi avance','Undo my progress'),row.item.title,
          [['undo',t('Deshacer solo en mi perfil','Undo for my profile only'),'history']]))return
        notice(progress({undo:true,recordId:row.id})?t('Registro deshecho.','Entry undone.'):
          t('Se conservó tu avance posterior.','Kept your newer progress.'))
      },
      nativeActive:()=>!!(peer||paired||seat||waiting()),
      sync:detail=>window.dispatchEvent(new CustomEvent('neko-sync',{detail})),
      react:detail=>window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail}))}
    const watch=NekoWatch(api),social=NekoSocial(api)
    social.start()
    account?.subscribe(s=>{
      const paused=locked
      locked=!!(s.linked&&s.locked)
      if(locked&&!paused||linked&&!s.linked)globalThis.NekoMikaWatch?.clear()
      if(linked===!!s.linked){
        if(paused!==locked)social.refresh()
        return
      }
      linked=!!s.linked
      if(!linked){clearStage();stop();watch.reset()}
      social.changed()
    })
    function friendCode(value){
      if(!current()||!/^(?:[A-F0-9]{32}|[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10})$/.test(value))return
      social.open(null,{tab:'code',prefill:value,review:value.length===32})
    }
    restore()
    window.addEventListener('pagehide',()=>{stop();checkIn.destroy()},{once:true})
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){track?.cut();if(!globalThis.nekoTVSession)checkIn.suspend()}
    })
    return {open,ending,following:()=>nativeFollow,waiting,guest:()=>nativeGuest,roomRevision:()=>roomRevision,change:watch.change,
      mikaPeers:social.mikaPeers,mikaPicks:social.mikaPicks,mikaInvite:social.mikaInvite,
      mikaSave:social.mikaSave,mikaHost:watch.host,
      canQueue:item=>!!(current()&&env.allowed(item)),
      queue:async item=>!!(current()&&env.allowed(item)&&(await send('queueForTV',{
        title:item.title,source:item.source||'jk',slug:item.slug})).ok),
      checkIn,friendCode,showQR,scanQR,people:()=>social.open(null,{tab:'people'}),
      roomActivity:()=>{if(current())social.open(null,{tab:'inbox',fromAlert:true})},
      rooms:(item=null)=>seat||paired||peer||waiting()||watch.active()?open():social.open(item,{tab:'rooms'}),
      lists:(item=null)=>social.open(item,{tab:'lists'}),reserved:social.reserved,home:social.home,share:social.share,back:social.back,isOpen:social.isOpen,
      pulse,stop,room,confirmSolo,allowed,joining:()=>{
        const grant=pendingInvite||accepted
        if(!grant||grant.used||grant.peer&&grant.peer!==peer)return false
        grant.used=true
        accepted=null
        return current()&&grant.player===env.playing()&&grant.until>Date.now()
      },
      active:()=>!!(seat||watch.active()),tracking,
      waitForRoom:()=>watch.active()||waiting()||paired&&!nativeActive&&(nativeFollow||nativeGuest),
      tvMode:()=>watch.active()?'watch':paired?'paired':seat?'sofa':'solo',
      tvVote:remote=>watch.voteNext(remote),
      tvReact:value=>watch.tvReact(value),
      tvLines:()=>watch.tvLines(),tvChat:data=>watch.tvChat(data),
      tvStatus:()=>{
        if(watch.active())return watch.tvStatus()
        const guest=seat&&(globalThis.profileBook?.profiles||[]).find(p=>p.id===seat.id)
        return guest?{guest:guest.avatar,guestColor:guest.color}:{}
      },
      control:info=>{if(info.type==='seek')track?.cut();if(watch.active()){watch.control(info);return true}return false},
      ended:()=>{checkIn.suspend();publish();track?.flush();if(watch.active())watch.ended()}}
  }
})()
