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
  globalThis.NekoTogether=env=>{
    const {state,shelf,allowed,notice,icon,en,account}=env
    const t=(es,eng)=>en?eng:es
    const session=globalThis.nekoSession,profileID=globalThis.profileBook?.active
    const current=()=>session===globalThis.nekoSession&&profileID===globalThis.profileBook?.active
    const local=()=>(globalThis.profileBook?.profiles||[]).filter(row=>row.id!==profileID)
    const progress=NekoSharedProgress.connect(env)
    let peer='',paired=false,seat=null,track=null,linked=false,locked=false,joining=false,queue=Promise.resolve()
    let trackItem=null,recording=false,lastShared=null,accepted=null
    let activeEpisode=null
    const activity=()=>{
      const item=env.playing()
      if(!activeEpisode||!same(activeEpisode.item,item)||!current()||!social.canPublish?.(item)||!state.remember||
        seat||paired||peer||watch.active())return null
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
      const join=body.op==='accept'
      if((join||body.op==='invite')&&(watch.active()||seat||peer||paired))return {ok:false,error:'busy'}
      if(join)joining=true
      try{
        const r=await send('social',{body})
        if(r.error==='locked')account?.pauseForUnlock?.()
        if(join&&r.ok){
          accepted={player:env.playing(),until:Date.now()+90000}
          social.close()
        }
        return r
      }finally{if(join)joining=false}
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
    function refresh(){document.body.classList.toggle('neko-duo',!!(watch.active()||paired))}
    async function play(item,seconds=0){
      if(!allowed(item)||!current())return false
      if(!same(env.playing(),item))await env.launch(item,Number.isFinite(seconds)?Math.max(0,seconds):0)
      else if(seconds>0)api.sync({seconds,paused:false,speed:1,force:true})
      return same(env.playing(),item)
    }
    async function sofa(item,id,seconds=0){
      const p=local().find(r=>r.id===id)
      if(!p||seat||paired||peer||watch.active()||!allowed(item))return
      const consent=await choose(p.name,t('¿Quieres guardar el avance de esta sesión en tu perfil?','Save your progress for this session to your profile?'),
        [['save',t('Guardar mi avance','Save my progress'),'bookmark'],['visit',t('Solo acompañar','Just watch'),'cinema']],p)
      if(!consent||!current())return
      if(!await play(item,seconds)){notice(t('No se pudo abrir el episodio.','Could not open this episode.'));return}
      seat={id,name:p.name,save:consent==='save'}
      publish()
      notice(t('En esta pantalla con ','Sharing this screen with ')+p.name)
    }
    function flush(){
      track?.cut()
      track=null;trackItem=null
    }
    function stop(switching=false){
      publish()
      flush()
      lastShared=null
      if(!switching){
        seat=null
        if(watch.active())watch.close()
      }
    }
    function room(e){
      if(e.kind==='peer'){
        if(peer!==e.id){
          flush()
          if(peer)enqueue({op:'end',peer})
        }
        peer=e.id||''
        if(!peer)accepted=null
      }else if(e.kind==='room'){
        if(paired&&!e.paired||seat&&e.paired)flush()
        else if(paired&&e.holding===false)track?.cut()
        paired=e.paired===true
        if(paired){seat=null;if(watch.active())watch.close()}
      }
      if(peer||paired)publish()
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
      const visible=sample.mode==='media'&&sample.paused===false&&!sample.privateVideo&&state.remember&&
        !seat&&!peer&&!paired&&!watch.active()&&same(item,sample)&&social.canPublish?.(item)
      publish(visible?{item,canAsk:true,seconds:sample.seconds}:null)
      if(!seat&&!(paired&&env.holding())){track?.cut();return}
      if(!allowed(item)||!same(item,sample)||sample.privateVideo){flush();seat=null;return}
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
    async function open(){
      if(watch.active())return watch.show()
      if(seat){
        const guest=seat
        const choice=await choose(guest.name,guest.save
          ?t('Este perfil guarda el avance de la sesión.','This profile is saving progress for this session.')
          :t('Estás viendo sin guardar el avance en este perfil.','You’re watching without saving progress to this profile.'),
          [['end',t('Terminar sesión juntos','End shared session'),'viewers']],local().find(p=>p.id===guest.id))
        if(choice==='end'&&seat===guest){flush();seat=null;notice(t('Sesión finalizada','Session ended'))}
        return
      }
      if(paired||peer)return env.native()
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
    const api={...env,play,request,activity,local,sofa,showQR,scanQR,refresh:()=>{
      if(watch.active())publish()
      refresh();social.refresh()
    },progress,temporary:env.native,
      profile:()=>profileID,profileName:()=>globalThis.profileBook?.profiles.find(r=>r.id===profileID)?.name||'Neko',
      outputFriend:(method,handle)=>send('friendOutput',{method,handle}),
      state:()=>state,isLinked:()=>linked,isLocked:()=>locked,account:({friendCode:code}={})=>{
        const panel=env.settings()
        if(panel&&account){
          const resume=()=>{
            if(!current()||!panel.open||!account.status.linked||account.status.locked||account.status.busy)return
            release()
            panel.close()
            if(code)friendCode(code)
            else social.open(null,{tab:'people'})
          }
          let unsubscribe
          const release=()=>{unsubscribe?.();panel.removeEventListener('close',release)}
          panel.addEventListener('close',release,{once:true})
          unsubscribe=account.subscribe(()=>queueMicrotask(resume))
        }
      },watch:()=>watch,social:()=>social,
      bookmark:id=>state.remember&&state.sharedBookmarks?.find(r=>r.profile===id&&allowed(r.item)),
      canUndo:()=>!!(state.remember&&state.sharedProgress?.length&&!track&&!watch.active()),
      undoLast:async()=>{
        const row=state.sharedProgress?.at(-1)
        if(!row||!await choose(t('Deshacer mi avance','Undo my progress'),row.item.title,
          [['undo',t('Deshacer solo en mi perfil','Undo for my profile only'),'history']]))return
        notice(progress({undo:true,recordId:row.id})?t('Registro deshecho.','Entry undone.'):
          t('Se conservó tu avance posterior.','Kept your newer progress.'))
      },
      nativeActive:()=>!!(peer||paired||seat),
      sync:detail=>window.dispatchEvent(new CustomEvent('neko-sync',{detail})),
      react:detail=>window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail}))}
    const watch=NekoWatch(api),social=NekoSocial(api)
    social.start()
    account?.subscribe(s=>{
      const paused=locked
      locked=!!(s.linked&&s.locked)
      if(linked===!!s.linked){
        if(paused!==locked)social.refresh()
        return
      }
      linked=!!s.linked
      if(!linked){stop();watch.reset()}
      social.changed()
    })
    function friendCode(value){
      if(!current()||!/^(?:[A-F0-9]{32}|[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10})$/.test(value))return
      social.open(null,{tab:'code',prefill:value,review:value.length===32})
    }
    restore()
    window.addEventListener('pagehide',()=>stop(),{once:true})
    document.addEventListener('visibilitychange',()=>{if(document.hidden)track?.cut()})
    return {open,friendCode,showQR,scanQR,people:()=>social.open(null,{tab:'people'}),reserved:social.reserved,home:social.home,share:social.share,back:social.back,isOpen:social.isOpen,
      pulse,stop,room,confirmSolo,allowed,joining:()=>{
        const allowed=joining||peer&&accepted&&accepted.player===env.playing()&&accepted.until>Date.now()
        accepted=null
        return !!allowed
      },
      active:()=>!!(seat||watch.active()),tracking,
      control:info=>{if(info.type==='seek')track?.cut();if(watch.active()){watch.control(info);return true}return false},
      ended:()=>{publish();track?.flush();if(watch.active())watch.ended()}}
  }
})()
