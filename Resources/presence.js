;(()=>{
  'use strict'

  const list=v=>Array.isArray(v)?v:[]
  const modes=['hidden','online','available','watching']
  const node=(tag,cls,...parts)=>{
    const n=document.createElement(tag)
    if(cls)n.className='nlv-'+cls
    n.append(...parts.filter(Boolean))
    return n
  }
  const box=(cls,...parts)=>node('div',cls,...parts)
  const span=(cls,value)=>node('span',cls,value)
  const itemKey=r=>r&&[r.source||'jk',r.slug,String(r.number)].join('/')
  const fresh=()=>({people:[],incoming:[],outgoing:[]})

  // Only the active page may opt in. Changing accounts, reloading or moving
  // to another device must never silently publish playback on that device.
  function create({api,tr,icon,safe,metadata,part,portrait,cover,contact,getData,request,work,
    message,errorText,repaint,valid,back,close,openVisibility,openAudience,friendName}){
    let device,mode='hidden',known=false,current=fresh(),epoch=0,revision=0,expiry
    let sequence=0,confirmed=0
    let audience=null,canSelect=false
    let published='',sentAt=0,inFlight='',sending,lastActivity='',needsClear=false
    const newDevice=()=>globalThis.NekoSharedProgress?.identifier?.()||globalThis.crypto?.randomUUID?.()
    const linked=()=>api.isLinked()&&!api.isLocked?.()
    const foreground=()=>!document.hidden&&globalThis.nekoUsageForeground!==false
    const supported=()=>known&&!!device&&linked()
    const options={
      hidden:[tr('Invisible','Invisible'),'duoSleepy',tr('Puedes ver a tus amigos sin mostrar tu estado.','See friends without sharing your status.')],
      online:[tr('En línea','Online'),'duoCool',tr('Solo se ve que estás en Neko.','Only show that you’re on Neko.')],
      available:[tr('Me apunto','Up for a show'),'duoHug',tr('Diles que quieres ver algo o jugar a Flechazo.','Let friends know you’re up for a show or Sparks.')],
      watching:[tr('Compartir lo que veo','Share what I watch'),'duoWow',tr('Muestra el título y el episodio. Tú decides quién se une.','Show the title and episode. You decide who joins.')]
    }
    function playing(){
      const a=api.activity?.(),r=a?.item
      if(!r||api.state?.()?.remember===false||!safe(r)||r.blocked||!/^\d{1,6}(\.\d{1,3})?$/.test(String(r.number)))return
      const {source,slug,number,title,year,presentation}=metadata(r,true)||{}
      if(!source||!slug||!number||!title)return
      return {item:{source,slug,number,title:title.slice(0,160),...(year&&{year}),...(presentation&&{presentation})},
        canAsk:a.canAsk===true&&!api.watch?.()?.active?.()&&!api.nativeActive?.(),seconds:a.seconds}
    }
    function activity(){
      if(!foreground()||!linked()||mode==='hidden')return {device,status:'hidden'}
      // An explicit selection must never widen when the service changes
      // or the final selected contact goes away.
      if(audience&&(!canSelect||!audience.size))return {device,status:'hidden'}
      const scope=audience?{device,audience:[...audience]}:{device}
      if(mode!=='watching')return {...scope,status:mode}
      const a=playing()
      return a?{...scope,status:'watching',item:a.item,canAsk:a.canAsk}:{...scope,status:'online'}
    }
    function reset(){
      clearTimeout(expiry)
      epoch++;revision++
      mode='hidden';known=false;current=fresh();device=newDevice()
      sequence=confirmed=0
      audience=null;canSelect=false
      inFlight=published=lastActivity='';sentAt=0;needsClear=false;sending=null
    }
    reset()
    // Snapshot TTLs are relative. Never use a friend's wall clock or persist
    // their last title. Expiry removes stale buttons even on a failed poll.
    const signature=()=>JSON.stringify(current,(k,v)=>k==='until'?undefined:v)
    function expire(){
      if(audience)for(const id of audience)if(!contact(id))audience.delete(id)
      let next=Infinity
      const now=Date.now()
      for(const k of Object.keys(current)){
        current[k]=current[k].filter(row=>{
          if(row.until<=now||!contact(row.idForPeer))return false
          next=Math.min(next,row.until)
          return true
        })
      }
      clearTimeout(expiry)
      if(next<Infinity)expiry=setTimeout(()=>{
        const prev=signature()
        expire()
        if(signature()!==prev)repaint()
      },Math.max(20,next-now+5))
    }
    function receive(result,at=Date.now()){
      const data=result?.presence
      if(!device||!linked())return false
      if(!Array.isArray(data?.people)){
        if(!known)return false
        // A directory without presence cannot confirm any sharing. Keep
        // the device sequence so a later retry can clear its last status.
        clearTimeout(expiry)
        revision++;inFlight='';sending=null
        needsClear=needsClear||mode!=='hidden'
        known=canSelect=false;mode='hidden';current=fresh()
        return true
      }
      const previous=known&&signature(),previousScope=canSelect
      known=true
      canSelect=data.canSelect===true
      current=fresh()
      for(const [key,field] of [['people','id'],['incoming','from'],['outgoing','to']]){
        for(const row of list(data[key])){
          if(!row||!contact(row[field])||!Number.isFinite(row.ttl)||row.ttl<=0)continue
          const {ttl,...copy}=row
          if(key==='people'){
            if(!['online','watching','available'].includes(copy.status))continue
            if(copy.status!=='watching'||!copy.item||!safe(copy.item)){
              if(copy.status==='watching')copy.status='online'
              delete copy.item;delete copy.token;copy.canAsk=false
            }
          }
          current[key].push({...copy,idForPeer:row[field],until:at+Math.min(ttl,key==='people'?75000:120000)})
        }
      }
      expire()
      return signature()!==previous||previousScope!==canSelect
    }
    const find=(key,id)=>current[key].find(r=>r.idForPeer===id&&r.until>Date.now())
    const person=id=>supported()&&find('people',id)
    const incoming=()=>supported()&&mode==='watching'&&foreground()&&playing()?.canAsk?
      current.incoming.filter(n=>n.until>Date.now()&&contact(n.from)&&(!audience||audience.has(n.from))):[]
    const outgoing=()=>supported()?current.outgoing.filter(n=>n.until>Date.now()&&contact(n.to)):[]
    // Piggyback on the existing conditional state poll. Stationary playback
    // produces no per-frame writes. Only transitions need a separate call.
    function stateFields(){
      const fields=device?{device}:{}
      if(!supported()||inFlight||mode==='hidden'&&!needsClear)return fields
      const a=activity()
      if(needsClear||JSON.stringify(a)!==published||Date.now()-sentAt>=24000)fields.activity={...a,seq:++sequence}
      return fields
    }
    function acknowledge(a,at){
      if(a?.device!==device||a.seq<=confirmed)return
      const {seq,...state}=a
      const previous=published
      confirmed=seq
      published=JSON.stringify(state);sentAt=at
      if(a.status==='hidden')needsClear=false
      return previous!==published
    }
    async function send(force=false){
      if(!supported())return false
      const a=activity(),key=JSON.stringify(a)
      if(!force&&(mode==='hidden'&&!needsClear||key===published&&!inFlight&&!needsClear))return true
      if(key===inFlight)return sending
      const id=++revision,at=Date.now()
      inFlight=key
      const update={...a,seq:++sequence}
      sending=request({op:'presence',device,activity:update}).then(result=>{
        if(id!==revision||!supported())return false
        inFlight=''
        if(!result?.ok)return false
        const changed=receive(result,at)
        if(!supported()){if(changed)repaint();return false}
        if(acknowledge(update,at)||changed)repaint()
        return true
      })
      return sending
    }
    function activityChanged(){
      const a=mode==='watching'&&activity()
      const stamp=a?.status==='watching'?itemKey(a.item):''
      if(stamp!==lastActivity||!a?.canAsk){
        lastActivity=stamp
        if(current.incoming.length){current.incoming=[];repaint()}
      }
      return send()
    }
    function leave(){
      if(!supported()||mode==='hidden')return
      mode='hidden';needsClear=true
      return send(true)
    }
    function setMode(value,selection=audience){
      if(!supported()||!modes.includes(value))return
      const before=epoch
      const picking=valid('audience')
      work(async()=>{
        if(picking)audience=selection
        const localOnly=picking&&value==='hidden'&&!needsClear
        mode=value;needsClear=value==='hidden'&&!localOnly
        if(value!=='watching')current.incoming=[]
        lastActivity=value==='watching'?itemKey(playing()?.item)||'':''
        const saved=localOnly||await send(true)
        if(before!==epoch)return
        if(!saved){
          mode='hidden';needsClear=true
          await send()
          if(before!==epoch)return
        }
        if(valid(picking?'audience':'visibility'))back()
        repaint()
        if(!saved)message(tr('Quedaste invisible aquí. Si no hay conexión, tu estado anterior caduca en 75 s.',
          'You’re invisible here. Offline, your previous status expires within 75 seconds.'),true)
      })
    }
    function mutate(body){
      const before=epoch
      work(async()=>{
        const at=Date.now()
        const result=await request({...body,device})
        if(before!==epoch||!supported())return
        if(!result?.ok){
          await send(true)
          if(before===epoch)message(['expired','not_found','unavailable','forbidden','room_unavailable','conflict'].includes(result?.error)?
            tr('Esta actividad ya cambió. Revisa quién está disponible.','This activity changed. Check who’s available.'):errorText(result||{}),true)
          return
        }
        receive(result,at);repaint()
      })
    }
    function approve(row){
      const a=playing()
      if(!a?.canAsk||!incoming().some(n=>n.id===row.id))return activityChanged()
      const requestKey={id:row.id,device},title=itemKey(a.item),before=epoch
      const ready=()=>{
        const live=playing()
        return before===epoch&&live?.canAsk&&itemKey(live.item)===title&&
          incoming().some(n=>n.id===row.id)
      }
      close()
      api.watch().start('group',[row.from],a.item,a.seconds||0,{request:requestKey,ready,name:contact(row.from).name})
    }
    const dismiss=row=>mutate({op:'joinDismiss',id:row.id})
    const button=(cls,title,action,glyph,hide=false)=>{
      const b=node('button',cls,glyph&&icon(glyph,19),!hide&&span('',title))
      b.type='button';b.setAttribute('aria-label',title)
      b.addEventListener('click',e=>{e.stopPropagation();if(supported())action()})
      return b
    }
    const statusName=r=>r?.status==='watching'?tr('Viendo ahora','Watching now'):r&&options[r.status]?.[0]
    function visibility(){
      const state=activity().status
      const name=statusName({status:state}),glyph=options[state][1]
      const title=tr('Mi estado','My status')
      let hint=tr('Elige qué compartir','Choose what to share')
      if(mode!=='hidden'){
        if(state==='hidden')hint=audience&&(!canSelect||!audience.size)?
          tr('Elige quién puede verte','Choose who can see you'):tr('En pausa en segundo plano','Paused in the background')
        else if(mode==='watching'&&state==='online')hint=tr('Ahora sin mostrar el título','Title hidden for now')
        else if(audience)hint=tr('Solo los contactos elegidos','Selected contacts only')
        else hint=tr('Amigos y hogar','Friends and household')
      }
      const b=button('visibility',title,openVisibility)
      const tag=span('value',name)
      const label=span('label',node('strong','',title))
      label.append(node('small','',hint))
      b.replaceChildren(icon(glyph,36),label,tag,icon('right',15))
      b.setAttribute('aria-label',tr('Mi estado · ','My status · ')+name)
      b.setAttribute('aria-description',hint)
      b.dataset.mode=mode
      b.dataset.status=state
      return b
    }
    function settings(){
      const who=box('intro',portrait(getData().me,54),box('introText',
        node('strong','',tr('Tú decides','Your call')),
        span('',tr('Cada sesión empieza en invisible. Tu elección solo se aplica en este dispositivo.',
          'Each session starts invisible. Your choice applies only to this device.'))))
      let people
      if(canSelect&&getData().contacts.length){
        const title=tr('Compartir con','Share with')
        const label=audience?([...audience].map(id=>contact(id)?.name).filter(Boolean).join(', ')||tr('Nadie','Nobody')):
          tr('Amigos y hogar','Friends and household')
        people=button('audience',title,openAudience,'viewers')
        people.append(span('value',label),icon('right',15))
        people.setAttribute('aria-label',title+' · '+label)
      }
      const choices=box('modes')
      for(const value of modes){
        const [title,glyph,hint]=options[value]
        const b=button('mode',title,()=>setMode(value))
        b.replaceChildren(icon(glyph,42),box('copy',node('strong','',title),span('',hint)),icon('check',21))
        b.dataset.liveMode=value;b.setAttribute('aria-pressed',String(value===mode))
        b.setAttribute('aria-description',hint)
        choices.append(b)
      }
      const note=box('privacy',icon('shield',18),span('',tr('Los títulos privados, las descargas y lo que ves sin historial quedan ocultos.',
        'Private titles, downloads and viewing with history off stay hidden.')))
      return box('settings',who,people,choices,note)
    }
    function audienceSettings(){
      let selected=audience&&new Set(audience)
      const everyone=button('everyone',tr('Todos mis amigos y perfiles del hogar','All friends and household profiles'),()=>{
        selected=null
        update()
      },'viewers')
      const note=box('privacy',icon('shield',18),span('',tr(
        'Para compartir solo con algunas personas, elige sus perfiles. Esta elección se aplica a todos tus estados visibles.',
        'Pick individual profiles to share only with them. Your choice applies to every visible status.')))
      const list=box('audienceList',everyone)
      const entries=getData().contacts.map(p=>{
        const label=friendName(p)
        const b=button('viewer',label,()=>{
          selected??=new Set()
          if(selected.has(p.id))selected.delete(p.id)
          else selected.add(p.id)
          update()
        })
        b.dataset.peer=p.id
        b.replaceChildren(portrait(p,36),box('copy',node('strong','',label),
          span('',p.household?tr('Hogar','Household'):tr('Amistad','Friend'))),icon('check',20))
        return b
      })
      const save=button('save',tr('Guardar selección','Save selection'),()=>{
        if(canSelect&&(!selected||selected.size))setMode(mode,selected)
      },'check')
      function update(){
        everyone.setAttribute('aria-pressed',String(selected===null))
        for(const b of entries)b.setAttribute('aria-pressed',String(!!selected?.has(b.dataset.peer)))
        save.disabled=selected?.size===0
      }
      everyone.append(icon('check',20))
      list.append(...entries)
      update()
      return box('picker',note,list,box('saveBar',save))
    }
    function invitations(){
      const out=box('requests')
      for(const row of incoming()){
        const p=contact(row.from)
        const line=box('request',portrait(p,40),box('copy',node('strong','',p.name),span('',tr('Quiere ver contigo','Wants to watch with you'))))
        line.append(button('approve',tr('Invitar','Invite'),()=>approve(row),'duo'),
          button('decline',tr('Rechazar','Decline'),()=>dismiss(row),'close'))
        out.append(line)
      }
      for(const row of outgoing()){
        const p=contact(row.to)
        out.append(box('request',portrait(p,40),box('copy',node('strong','',p.name),span('',tr('Esperando invitación','Waiting for invite'))),
          button('withdraw',tr('Cancelar solicitud','Cancel request'),()=>dismiss(row),'close')))
      }
      return out
    }
    const invite=id=>list(getData().watch?.invites).find(n=>n.from===id&&n.mode==='group'&&
      (!n.expiresAt||n.expiresAt>Date.now())&&(n.lobby&&n.item==null||safe(n.item)))
    function joinButton(id){
      const latest=invite(id)
      if(!latest)return
      return button('join',tr('Unirme','Join'),()=>{
        const available=invite(id)
        if(available?.room!==latest.room)return
        close();api.watch().open(available)
      },'duo')
    }
    function row(p,detail=false){
      const r=person(p.id),inv=invite(p.id),pending=find('outgoing',p.id)
      if(inv&&!inv.item){
        const info=box('copy',node('strong','',tr('Te invita a su sala','You’re invited')),
          span('',tr('Elijan juntos qué ver','Pick a title together')))
        return box('playing',icon('duo',42),info,joinButton(p.id))
      }
      const item=inv?.item||r?.item
      if(!item)return
      const kind=part(item)||(['film','movie'].includes(item.presentation)?tr('Película','Movie'):'')
      const meta=[kind,item.year,inv?tr('Te ha invitado','You’re invited'):detail&&statusName(r)].filter(Boolean)
      const info=box('copy',node('strong','',item.title),meta.length&&span('',meta.join(' · ')))
      const line=box('playing',cover(item),info)
      if(inv)line.append(joinButton(p.id))
      else if(pending)line.append(button('withdraw',tr('Cancelar solicitud','Cancel request'),()=>dismiss(pending),'close'))
      else if(r?.canAsk&&r.token&&!p.muted)line.append(button('ask',tr('Pedir unirme','Ask to join'),()=>{
        if(person(p.id)?.token===r.token)mutate({op:'joinAsk',peer:p.id,token:r.token})
      },'duo'))
      return line
    }
    function badge(p){
      const r=person(p.id)
      if(!r)return
      const b=span('status',statusName(r))
      b.dataset.status=r.status
      if(r.status==='watching')b.prepend(box('signal',...Array.from({length:4},()=>node('i'))))
      return b
    }
    return {reset,supported,receive,acknowledge,stateFields,activityChanged,visibility,settings,invitations,
      incoming,outgoing,person,row,badge,leave,expire,invite,audienceSettings,
      awaitingInvite:()=>supported()&&foreground()&&(outgoing().length>0||mode==='watching'&&!!playing()?.canAsk)}
  }
  globalThis.NekoPresence=create
})()
