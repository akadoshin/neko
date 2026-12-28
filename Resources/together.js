// One coordinator per web view. Session and profile are captured together so
// an old page cannot replay an operation against a new profile.
;(()=>{
  'use strict'
  const same=(a,b)=>a&&b&&(a.source||'jk')===(b.source||'jk')&&a.slug===b.slug&&String(a.number)===String(b.number)
  const project=item=>({source:item.source||'jk',slug:item.slug,number:String(item.number),title:item.title.slice(0,160)})
  globalThis.NekoTogether=env=>{
    const {state,shelf,allowed,notice,icon,en,account}=env
    const t=(es,eng)=>en?eng:es
    const session=globalThis.nekoSession,profileID=globalThis.profileBook?.active
    const current=()=>session===globalThis.nekoSession&&profileID===globalThis.profileBook?.active
    const local=()=>(globalThis.profileBook?.profiles||[]).filter(row=>row.id!==profileID)
    const progress=NekoSharedProgress.connect(env)
    let peer='',paired=false,seat=null,track=null,linked=false,joining=false,queue=Promise.resolve()
    let lastSent='',accepted=null,pendingCode=''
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
      const join=body.op==='accept'
      if((join||body.op==='invite')&&(watch.active()||seat||peer||paired))return {ok:false,error:'busy'}
      if(join)joining=true
      try{
        const r=await send('social',{body})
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
    function choose(title,body,options){
      const dialog=document.createElement('dialog')
      dialog.className='nt-confirm'
      const heading=document.createElement('h2'),copy=document.createElement('p')
      heading.id='nt-question';heading.textContent=title;copy.textContent=body
      dialog.setAttribute('aria-labelledby',heading.id)
      dialog.append(icon('duo',38),heading,copy)
      for(const [value,label] of options.concat([['',t('Cancelar','Cancel')]])){
        const b=document.createElement('button')
        b.type='button';b.textContent=label;b.onclick=()=>dialog.close(value)
        dialog.append(b)
      }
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
        t('Lo planeaste con ','You planned this with ')+names.join(', ')+'.',
        [['invite',t('Invitar ahora','Invite now')],['solo',t('Ver por mi cuenta','Watch on my own')]])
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
      const consent=await choose(p.name,t('¿Quieres guardar en tu perfil lo que veamos desde ahora?','Save what we watch from now on to your profile?'),
        [['save',t('Guardar mi avance','Save my progress')],['visit',t('Solo acompañar','Just watch')]])
      if(!consent||!current())return
      if(!await play(item,seconds)){notice(t('No se pudo abrir el episodio.','Could not open this episode.'));return}
      seat={id,name:p.name,save:consent==='save'}
      notice(t('En esta pantalla con ','Sharing this screen with ')+p.name)
    }
    function flush(){
      track?.cut()
      track=null;lastSent=''
    }
    function stop(switching=false){
      flush()
      if(!switching){
        seat=null
        if(watch.active())watch.close()
      }
    }
    function room(e){
      if(e.kind==='peer'){
        if(peer&&peer!==e.id){flush();enqueue({op:'end',peer})}
        peer=e.id||''
        if(!peer)accepted=null
      }else if(e.kind==='room'){
        if(paired&&!e.paired)flush()
        paired=e.paired===true
        if(paired){seat=null;if(watch.active())watch.close()}
      }
      refresh()
    }
    function pulse(sample){
      watch.pulse(sample)
      if(!seat&&!(peer&&paired&&env.holding()))return
      const item=env.playing()
      if(!allowed(item)||!same(item,sample)||sample.privateVideo){flush();seat=null;return}
      if(!track){
        const guest=seat,target=peer
        track=NekoSharedProgress.tracker(project(item),receipt=>{
          const key=JSON.stringify(receipt.intervals)
          if(key===lastSent||!current())return
          lastSent=key
          const {item,seconds}=receipt
          if(guest?.save)enqueue({op:'localStore',profile:guest.id,receipt})
          if(!state.remember)return
          if(guest?.save)state.sharedBookmarks=[{profile:guest.id,item,seconds},...(state.sharedBookmarks||[]).filter(r=>r.profile!==guest.id)].slice(0,7)
          progress(receipt)
          if(target)enqueue({op:'marker',peer:target,item,seconds,at:Date.now()})
        })
      }
      track.pulse(sample)
    }
    async function open(){
      if(watch.active())return watch.show()
      if(seat){
        const guest=seat
        const choice=await choose(guest.name,t('Compartiendo esta pantalla.','Sharing this screen.'),
          [['end',t('Terminar sesión juntos','End shared session')]])
        if(choice==='end'&&seat===guest){flush();seat=null;notice(t('Sesión finalizada','Session ended'))}
        return
      }
      if(paired||peer)return env.native()
      social.open()
    }
    async function showQR(value,parent){
      const r=await request({op:'qr',value})
      if(!r.ok){parent.remove();return}
      const img=new Image()
      img.alt=t('Código de amistad','Friend code');img.src=r.src;img.className='nt-qr'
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
    const api={...env,play,request,local,sofa,showQR,scanQR,refresh:()=>{refresh();social.refresh()},progress,temporary:env.native,
      profile:()=>profileID,profileName:()=>globalThis.profileBook?.profiles.find(r=>r.id===profileID)?.name||'Neko',
      state:()=>state,isLinked:()=>linked,account:env.settings,watch:()=>watch,social:()=>social,
      bookmark:id=>state.remember&&state.sharedBookmarks?.find(r=>r.profile===id&&allowed(r.item)),
      canUndo:()=>!!(state.remember&&state.sharedProgress?.length&&!track&&!watch.active()),
      undoLast:async()=>{
        const row=state.sharedProgress?.at(-1)
        if(!row||!await choose(t('Deshacer mi avance','Undo my progress'),row.item.title,
          [['undo',t('Deshacer solo en mi perfil','Undo for my profile only')]]))return
        notice(progress({undo:true,recordId:row.id})?t('Registro deshecho.','Entry undone.'):
          t('Se conservó tu avance posterior.','Kept your newer progress.'))
      },
      nativeActive:()=>!!(peer||paired||seat),
      sync:detail=>window.dispatchEvent(new CustomEvent('neko-sync',{detail})),
      react:detail=>window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail}))}
    const watch=NekoWatch(api),social=NekoSocial(api)
    social.start()
    account?.subscribe(s=>{
      if(linked===!!s.linked)return
      linked=!!s.linked
      if(!linked){stop();watch.reset()}
      social.changed()
      if(linked&&pendingCode)friendCode(pendingCode)
    })
    function friendCode(value){
      if(!current()||!/^[A-F0-9]{32}$/.test(value))return
      pendingCode=linked?'':value
      if(!linked){social.open(null);return}
      social.open(null,{tab:'code',prefill:value})
    }
    restore()
    window.addEventListener('pagehide',()=>stop(),{once:true})
    return {open,friendCode,reserved:social.reserved,home:social.home,share:social.share,back:social.back,isOpen:social.isOpen,
      pulse,stop,room,confirmSolo,allowed,joining:()=>{
        const allowed=joining||peer&&accepted&&accepted.player===env.playing()&&accepted.until>Date.now()
        accepted=null
        return !!allowed
      },
      active:()=>!!(seat||watch.active()),tracking:()=>!!(seat||watch.active()||peer&&paired&&env.holding()),
      control:info=>{if(info.type==='seek')track?.cut();if(watch.active()){watch.control(info);return true}return false},
      ended:()=>{track?.flush();if(watch.active())watch.ended()}}
  }
})()
