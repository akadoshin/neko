;(()=>{
  'use strict'

  // Keep the active profile, drafts and invitations in this page's lifetime.
  // Account authentication, key agreement and room secrets stay in Swift.
  const list=x=>Array.isArray(x)?x:[]
  const text=(x,n=180)=>typeof x==='string'?x.trim().slice(0,n):''
  const normalize=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const rowKey=r=>(r.source||'jk')+'/'+r.slug
  const episode=n=>/^\d{1,6}(?:\.\d{1,3})?$/.test(String(n))
  const same=(a,b)=>rowKey(a)===rowKey(b)||globalThis.Catalog?.equivalent?.(a,b)
  const clock=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
  const runtime=item=>globalThis.NekoTaste?.runtime(item)||0
  const solo=r=>['film','single'].includes(r.presentation)||globalThis.NekoCinema?.format(r)==='film'
  const node=(tag,cls='',value='')=>{
    const n=document.createElement(tag)
    if(cls)n.className='nsx-'+cls
    if(value)n.textContent=value
    return n
  }
  function div(cls,...children){
    const n=node('div',cls)
    n.append(...children.filter(Boolean))
    return n
  }
  function labelOnly(n,title,hint=true){
    if(hint)n.title=title
    n.setAttribute('aria-label',title)
    return n
  }
  function shareable(r){
    return !!r&&/^(jk|av|tio)$/.test(r.source||'jk')&&typeof r.slug==='string'&&
      /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(r.slug)&&text(r.title)!==''&&
      !r.isAdult&&!r.adult&&!r.hidden&&!r.privateVideo&&!r.private&&!r.offline&&!r.local&&
      (!globalThis.NekoPlatforms||NekoPlatforms.safe(r))&&
      (!globalThis.NekoTaste||NekoTaste.allowed(r))
  }
  // Use a whitelist instead of serializing a catalog or history object.
  function metadata(r,withPart=false){
    if(!shareable(r))return null
    const value={source:r.source||'jk',slug:r.slug,title:text(r.title)}
    const length=runtime(r)
    if(length)value.runtime=length+' min'
    if(text(r.type,40))value.type=text(r.type,40)
    if(/^\d{4}$/.test(r.year))value.year=String(r.year)
    if(/^[1-9]\d{0,12}$/.test(r.id))value.id=String(r.id)
    if(['film','series','single','parts'].includes(r.presentation))value.presentation=r.presentation
    if(withPart&&episode(r.number))value.number=String(r.number)
    if(Array.isArray(r.genres))value.genres=[...new Set(r.genres.map(g=>text(g,40)).filter(Boolean))].slice(0,16)
    return value
  }
  // Use only shared information. No private likes, hidden votes, watched
  // episodes or personal explanations are sent to a model or a friend.
  function tonight(items,budget,format,genre,limit=3){
    const shared=items.filter(r=>shareable(r)&&!r.archived)
    const votes=shared.filter(r=>r.match)
    const genres=[...new Set(votes.flatMap(r=>list(r.genres)))]
    const candidates=shared.filter(r=>(!budget||runtime(r)>0&&runtime(r)<=budget)&&
      (!format||(format==='movie')===solo(r))&&(!genre||list(r.genres).includes(genre)))
    const ranked=globalThis.NekoTaste?.rank(candidates,{genres,ratingsOnline:false,learning:false},
      {intent:'recommend',format:format||'any',minutes:budget},null,candidates.length)||[]
    const weight=r=>{
      const order=ranked.findIndex(x=>same(x.item,r))
      return Number(!!r.match)*4+Number(!!r.reserved)*2+(order<0?0:1/(order+1))
    }
    return candidates.map(item=>({item,weight:weight(item),common:list(item.genres).find(g=>genres.includes(g))}))
      .sort((a,b)=>b.weight-a.weight).slice(0,limit)
  }

  // The public route carries a revocable share handle, never a stable friend ID.
  // Keep accepting private fragments and legacy one-use codes in the reader.
  const currentCode=value=>/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/.test(value)
  const displayID=id=>currentCode(id)?id.slice(0,5)+'-'+id.slice(5):id
  const handleCode=value=>typeof value==='string'&&/^[A-F0-9]{32}$/.test(value)
  const sharePath=/^https:\/\/neko\.akadoshingames\.co\/friend\/([a-fA-F0-9]{32})\/?(?:\?lang=(?:es|en))?$/
  const friendLink=handle=>handleCode(handle)?'https://neko.akadoshingames.co/friend/'+handle:''
  function parseFriend(value){
    if(typeof value!=='string'||value.length>220)return ''
    let raw=value.trim()
    const handle=sharePath.exec(raw)
    if(handle)return handle[1].toUpperCase()
    const url=/^(?:neko-pocket:\/\/friend\/|https:\/\/neko\.akadoshingames\.co\/#friend\/)([a-zA-Z0-9-]+)$/.exec(raw)
    if(url)raw=url[1]
    else{
      if(raw.includes('://')||/^neko1-/i.test(raw))return ''
      const tag=/^[^#\/\x00-\x1F]{0,64}#([a-zA-Z0-9 -]+)$/.exec(raw)
      if(tag)raw=tag[1]
    }
    if(!/^[a-zA-Z0-9 -]+$/.test(raw))return ''
    const id=raw.toUpperCase().replace(/[ -]/g,'')
    return currentCode(id)||handleCode(id)?id:''
  }
  function connect(api){
    const {en}=api
    const glyphs={
      code:'M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M14 14h3v3h4 M21 13v1 M14 20h3 M21 21h-.5',
      copy:'M9 8l11-.6-.6 13-11 .6z M5 16H3.4L4 3.5 15 3v1.5',
      share:'M8 9l4-5 4 4 M12 4l-.4 11 M6 11H4l-.5 10 16.5-.5.5-10H18',
      addFriend:'M4 20q.5-5.7 6-5.7t6 5.7 M14.1 7.6a4.1 4.1 0 1 1-8.2 0 4.1 4.1 0 1 1 8.2 0 M16 12h6 M19.3 9l-.6 6'
    }
    const icon=(name,size)=>{
      if(!Object.hasOwn(glyphs,name))return api.icon(name,size)
      const make=(tag,attrs)=>{
        const n=document.createElementNS('http://www.w3.org/2000/svg',tag)
        for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v)
        return n
      }
      const svg=make('svg',{class:'glyph glyph-'+name,width:size,height:size,viewBox:'0 0 24 24','aria-hidden':'true',focusable:'false'})
      svg.append(make('path',{d:glyphs[name],fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'}))
      return svg
    }
    const tr=(es,english)=>en?english:es
    const formatDate=time=>new Date(time).toLocaleString(en?'en-US':'es-CO',{dateStyle:'medium',timeStyle:'short'})
    const genreName=g=>globalThis.NekoLocale?.text?.(g)||g
    const safe=item=>shareable(item)&&api.allowed(item)
    const localProfiles=()=>list(api.local?.())
    const button=(title,glyph,action,style='action',visible=true)=>{
      const b=node('button',style)
      b.type='button'
      if(glyph)b.append(icon(glyph,19))
      if(visible&&title)b.append(node('span','',title))
      if(title)labelOnly(b,title,!visible)
      b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();action(e)})
      return b
    }
    const mini=(title,glyph,action)=>button(title,glyph,action,'mini',false)
    const press=(b,value)=>{b.setAttribute('aria-pressed',String(value));return b}
    const profileColor=()=>globalThis.profileBook?.profiles?.find(p=>p.id===api.profile())?.color
    const portrait=(p,size=42)=>globalThis.NekoAvatars?.draw(p?.avatar,p===data.me?profileColor():p?.color,size)||icon('user',size)
    function illustration(person,reaction='duo',size=90){
      const art=div('art',person&&portrait(person,size),reaction&&div('bubble',icon(reaction,person?46:78)))
      art.setAttribute('aria-hidden','true')
      if(reaction)art.append(node('i','spark'))
      if(person){
        const color=person===data.me?profileColor():person.color
        const palette=globalThis.NekoAvatars
        const tone=palette?.colors?.[color]||palette?.colors?.[palette.defaultColor(person.avatar)]
        if(tone)art.style.setProperty('--print',tone)
      }
      return art
    }
    const desc=value=>node('p','desc',value)
    const heading=value=>node('h3','section',value)
    const info=(title,sub)=>div('info',node('strong','',title),sub&&node('small','',sub))
    const strip=(...buttons)=>div('buttons',...buttons)
    const empty=(glyph,title,sub)=>div('empty',glyph.startsWith('duo')?illustration(null,glyph):icon(glyph,44),node('strong','',title),sub&&desc(sub))
    const actionRow=(label,glyph,action,detail='')=>{
      const row=button('',glyph,action,'option')
      row.append(info(label,detail),icon('right',17))
      labelOnly(row,label,false)
      return row
    }
    const avatarRow=(person,sub)=>div('line',portrait(person),info(person.name,sub))
    function cover(item){
      const box=div('poster',icon('mascot',26))
      const src=api.poster(item)
      if(src&&typeof src==='string'){
        const img=node('img')
        img.alt=''
        img.loading='lazy'
        img.addEventListener('error',()=>img.remove(),{once:true})
        img.src=src
        box.append(img)
      }
      return box
    }
    const part=r=>!solo(r)&&episode(r.number)?tr('Episodio ','Episode ')+r.number:''
    const subtitle=r=>[part(r)||r.year,runtime(r)?runtime(r)+' min':'',list(r.genres).slice(0,2).map(genreName).join(' · ')].filter(Boolean).join(' · ')
    const titleRow=(item,sub=subtitle(item))=>div('line',cover(item),info(item.title,sub))
    function account(friendCode=''){
      // Keep only the selected public title during this profile's sign-in.
      // Returning to the picker still requires an explicit recipient choice.
      const owner=api.profile(),tab=frame?.tab
      const item=source&&safe(source)?metadata(source,true):null
      const returnTo=tab==='inbox'||tab==='lists'||tab==='people'&&item?()=>{
        if(api.profile()===owner&&api.isLinked()&&!api.isLocked?.())open(item,{tab})
      }:undefined
      close()
      api.account({friendCode,returnTo})
    }
    const detail=item=>{close();api.detail(item)}
    const inactive=()=>({contacts:[],blocked:[],requests:[],sent:[],inbox:[],watch:{}})
    const conflict=tr('Cierra el vídeo actual para compartir otro título.','Close your current video to share another title.')
    const missing=tr('No se encontró esa edición. Abre su ficha y elige un episodio.','Could not find that edition. Open its details and choose an episode.')
    const offline=tr('No se pudo conectar. Conservamos la última vista.','Could not connect. Showing the last update.')
    let data=inactive(),loaded=false,root=null,scroller=null,status=null,homeNode=null,banner=null,seen=''
    let scope=0,view=0,profile='',pollTimer,stack=[],frame=null,call=null,expiryTimer
    const silenced=new Set(),announced=new Set()
    let waiting=false,fault='',queue=Promise.resolve(),started=false,source=null,alertTimer
    const alertTitle=tr('Avisos de sala','Room alerts')
    const lists=new Map(),plans=new Map()
    const contact=id=>data.contacts.find(x=>x.id===id)
    const marker=id=>[contact(id)?.marker,...list(data.watch?.markers).filter(x=>x.peer===id)]
      .filter(x=>x&&safe(x.item)).sort((a,b)=>(b.at||0)-(a.at||0))[0]
    const who=id=>contact(id)?.name||tr('Otro perfil','Another profile')
    const active=()=>!!root?.open
    const live=globalThis.NekoPresence?.({api,tr,icon,portrait,cover,safe,metadata,part,contact,
      getData:()=>data,request,work,message,errorText:r=>errorText(r),back,close,openVisibility:()=>go({tab:'visibility'}),
      openAudience:()=>go({tab:'audience'}),friendName,
      valid:id=>active()&&frame.tab===id,repaint:liveChanged})
    function liveChanged(){
      refreshBadge()
      renderHome()
      if(active()&&['people','inbox','rooms','pair'].includes(frame?.tab))paint(true)
    }
    function message(value,bad=false){
      if(!active()){api.notice(value);return}
      status.classList.toggle('nsx-error',bad)
      status.hidden=!value
      status.textContent=value
    }
    const errorText=result=>{
      switch(result.error||result.code){
        case 'self':return tr('Ese es tu propio ID. Introduce el de tu amigo.','That’s your own ID. Enter your friend’s instead.')
        case 'conflict':return tr('La lista cambió en otro dispositivo. Actualizamos la vista, vuelve a intentarlo.','Another device changed this list. We refreshed it. Try again.')
        case 'expired':case 'not_found':case 'invalid_code':return tr('El código o la invitación ya no está disponible. Pide otro.','This code or invitation is unavailable. Ask for another one.')
        case 'blocked':case 'muted':case 'forbidden':case 'unavailable':return tr('Ese perfil no está disponible para esta acción.','This profile is unavailable for that action.')
        case 'rate':case 'rate_limited':return tr('Demasiadas acciones seguidas. Espera un momento.','Too many actions in a row. Please wait a moment.')
        case 'limit':case 'full':return tr('Se alcanzó el límite. Quita una entrada para continuar.','Limit reached. Remove an entry to continue.')
        case 'missing':case 'unauthorized':return tr('Vuelve a conectar tu cuenta desde este perfil.','Reconnect your account from this profile.')
        case 'locked':return tr('Desbloquea tu cuenta para ver tus contactos.','Unlock your account to see your friends.')
        case 'invalid':case 'invalid_request':case 'invalid_payload':return tr('Revisa los datos e inténtalo de nuevo.','Check these details and try again.')
        case 'busy':return tr('Termina tu sesión actual antes de abrir otra.','End your current session before opening another one.')
        default:return result.message||offline
      }
    }
    function request(body){
      const id=scope
      const run=async()=>{
        if(id!==scope||profile!==api.profile())return null
        let response
        try{response=await api.request(body)}catch{response={ok:false,error:'offline'}}
        if(id!==scope||profile!==api.profile())return null
        return response||{ok:false,error:'offline'}
      }
      queue=queue.then(run,run)
      return queue
    }
    function apply(next){
      if(!Array.isArray(next?.contacts))return
      const changed=loaded&&next.version!==data.version
      // Only the expiring directory owns live titles, tokens and requests.
      const {presence,...snapshot}=next
      data={...inactive(),...snapshot}
      loaded=true
      fault=''
      live?.expire()
      const ids=new Set(data.contacts.map(p=>p.id))
      // Keep only the list used by the open flow across a version change.
      // Old actions must not remain clickable while a new list loads.
      for(const id of lists.keys()){
        if(!ids.has(id)||changed&&id!==frame?.peer&&!stack.some(page=>page.peer===id))lists.delete(id)
      }
      api.verifyPeer?.(data.contacts)
      api.watch()?.inbox?.(data.watch||{},data)
      refreshBadge()
      renderHome()
    }
    function pollLater(){
      clearTimeout(pollTimer)
      if(started&&!document.hidden&&!api.isLocked?.())pollTimer=setTimeout(()=>refresh(false),active()||live?.awaitingInvite()?3000:data.contacts.length?5000:16000)
    }
    async function refresh(force=true){
      const id=scope
      clearTimeout(pollTimer)
      if(api.isLocked?.()){
        if(frame?.tab==='alerts'){clearTimeout(alertTimer);frame={tab:'alerts'};view++}
        live?.reset()
        clearCall()
        refreshBadge();renderHome()
        if(active())paint(true)
        return
      }
      if(!api.isLinked()||document.hidden&&!force){
        if(loaded&&!api.isLinked())changed()
        else pollLater()
        return
      }
      if(waiting){pollLater();return}
      const page=view
      const previous=loaded,previousCode=data.me?.friendCode,previousFault=fault
      const at=Date.now(),fields=live?.stateFields()||{}
      const response=await request({op:'state',...fields,...(!force&&data.version!=null?{version:data.version}:{})})
      if(!response||id!==scope||api.isLocked?.())return
      if(!response.ok&&['unauthorized','missing','revoked'].includes(response.error)){
        live?.reset()
        clearCall()
        api.watch()?.inbox?.({})
        data=inactive();lists.clear();loaded=false;api.verifyPeer?.([])
        banner?.remove();renderHome();refreshBadge()
        if(active()){frame={tab:'people'};stack=[];source=null}
      }
      if(!response.ok)fault=errorText(response)
      else if(!response.unchanged)apply(response)
      else fault=''
      renderCall()
      const changedActivity=response.ok&&live?.receive(response,at)
      const acknowledged=response.ok&&fields.activity&&live?.supported()&&live.acknowledge(fields.activity,at)
      const newActivity=changedActivity||acknowledged
      if(newActivity){refreshBadge();renderHome()}
      if(active()&&view===page&&!waiting){
        if(frame.peer&&!contact(frame.peer)&&loaded){
          frame={tab:'people'};stack=[];paint()
        }else if(['visibility','audience'].includes(frame.tab)&&!live?.supported()){
          frame={tab:'people'};stack=[];paint()
        }else if(frame.tab==='alerts'){
          if(!document.hidden&&(!frame.checkedAt||Date.now()-frame.checkedAt>(frame.code?8000:60000)))await updateAlerts()
        }else if(!previous||['people','rooms','lists','inbox'].includes(frame.tab)){
          if(!response.unchanged||previousFault!==fault||newActivity&&frame.tab!=='lists')paint(true)
        }else if(frame.tab==='pair'&&newActivity&&response.unchanged){
          paint(true)
        }else if(['code','identity'].includes(frame.tab)&&previousCode!==data.me?.friendCode){
          paint(true)
        }else if(['pair','picks','deck'].includes(frame.tab)&&frame.peer&&!response.unchanged){
          const peer=frame.peer,before=lists.get(peer)
          const row=await request({op:'list',peer})
          if(id!==scope)return
          if(!row||!contact(peer)){pollLater();return}
          if(row.ok&&Array.isArray(row.items)&&lists.get(peer)===before){
            lists.set(peer,row)
            if(active()&&page===view&&!waiting){
              // Keep the current card, gesture and focus alive during a remote vote.
              if(frame.controller)frame.controller.update(row)
              else if(before?.revision!==row.revision||frame.tab==='pair')paint(true)
            }
          }else if(!row.ok&&active()&&page===view)message(errorText(row),true)
        }
      }
      if(id===scope)pollLater()
    }
    function start(){
      if(started)return
      started=true;profile=api.profile()
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden){clearTimeout(pollTimer);live?.activityChanged();banner?.remove();clearCall()}
        else{
          if(frame?.tab==='alerts')frame.checkedAt=0
          refresh()
        }
      })
      window.addEventListener('neko-usage-foreground',event=>{
        if(event.detail&&frame?.tab==='alerts')frame.checkedAt=0
        if(live?.supported())live.activityChanged()
        if(!document.hidden&&api.isLinked()&&!api.isLocked?.())refresh(false)
      })
      window.addEventListener('online',()=>refresh())
      window.addEventListener('pagehide',()=>{clearTimeout(pollTimer);live?.leave()})
      refresh()
    }
    function changed(){
      // A URL can arrive before the native account has finished restoring.
      // Preserve a link through initial account restoration, never across profiles.
      const restore=profile===api.profile()&&api.isLinked()
      const incoming=restore&&frame?.tab==='code'&&frame.prefill?
        {tab:'code',prefill:frame.prefill,review:frame.review}:
        restore&&frame?.tab==='inbox'&&frame.fromAlert?{tab:'inbox',fromAlert:true}:null
      scope++
      plans.clear()
      clearCall();silenced.clear();announced.clear()
      live?.reset()
      waiting=false
      close()
      profile=api.profile()
      data=inactive();lists.clear();loaded=false;fault='';seen=''
      banner?.remove();banner=null
      api.watch()?.inbox?.({},data)
      renderHome()
      refreshBadge()
      if(incoming)open(null,incoming)
      else if(started)refresh()
    }
    async function work(action){
      if(waiting)return
      const id=scope
      waiting=true
      root?.setAttribute('aria-busy','true')
      if(active())message('')
      try{await action()}catch{if(id===scope)message(offline,true)}
      finally{
        if(id===scope){
          waiting=false
          root?.removeAttribute('aria-busy')
          pollLater()
        }
      }
    }
    function change(op,args={},done){
      const page=view
      return work(async()=>{
        const result=await request({op,...args})
        if(!result)return
        if(!result.ok){
          if(page===view)message(errorText(result),true)
          if(op==='accept'&&['expired','not_found','forbidden'].includes(result.error)){
            silenced.add(args.id)
            clearCall()
            setTimeout(()=>refresh(),0)
          }
          return
        }
        if(op==='accept'){
          silenced.add(args.id)
          clearCall()
        }
        apply(result)
        if(page===view){
          if(done)done(result)
          else paint(true)
        }
        if(!result.contacts)setTimeout(()=>refresh(),0)
      })
    }
    function close(){
      if(!root)return false
      view++
      const old=root
      clearTimeout(alertTimer)
      frame?.controller?.destroy()
      root=null;frame=null;stack=[];source=null
      lists.clear()
      old.close();old.remove()
      queueMicrotask(renderCall)
      pollLater()
      return true
    }
    // A panel can repaint while contacts sync. Remember a logical control
    // rather than a DOM node, including repeated actions in a shared list.
    const controlName=el=>el.getAttribute('aria-label')||el.textContent
    const controls=()=>[...root.querySelectorAll('button,input,select,summary')]
    function position(){
      const el=document.activeElement
      if(!root.contains(el)||!el.matches('button,input,select,summary'))return {scroll:scroller?.scrollTop||0}
      const label=controlName(el)
      const related=controls().filter(n=>controlName(n)===label)
      return {scroll:scroller?.scrollTop||0,label,index:related.indexOf(el),
        selection:el?.tagName==='INPUT'&&el.selectionStart!=null?[el.selectionStart,el.selectionEnd]:null}
    }
    function back(){
      if(!active())return false
      if(frame.controller?.back())return true
      if(!stack.length)return close()
      clearTimeout(alertTimer)
      frame.controller?.destroy()
      frame=stack.pop();view++
      paint(false,frame.returnPoint)
      return true
    }
    function go(next,replace=false){
      if(!active())return
      frame?.controller?.destroy()
      if(frame)delete frame.controller
      if(!replace&&frame){
        frame.returnPoint=position()
        stack.push(frame)
      }
      frame=next;view++
      paint()
    }
    function open(item=api.playing(),target={tab:item?'rooms':'people'}){
      if(root)close()
      if(!started)start()
      if(profile!==api.profile())changed()
      if(!item&&target.tab==='rooms')item=api.playing()
      source=safe(item)?item:null
      root=node('dialog','social')
      root.setAttribute('aria-labelledby','nsx-heading')
      root.addEventListener('cancel',e=>{e.preventDefault();back()})
      root.addEventListener('keydown',e=>{
        e.stopPropagation()
        if(e.key==='Escape'&&!e.isComposing){
          e.preventDefault()
          if(!e.repeat)back()
        }else frame?.controller?.key(e)
      })
      root.addEventListener('close',e=>{if(e.target===root)close()})
      root.addEventListener('click',e=>{
        if(e.target!==root)return
        const r=root.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
      })
      document.body.append(root)
      root.showModal()
      if(target.tab==='code')stack.push({tab:'people'})
      go(target)
      banner?.remove()
      if(api.isLinked())refresh()
      else pollLater()
    }
    const count=()=>data.requests.filter(r=>!r.outgoing).length+data.inbox.length+list(data.watch?.invites).length+list(data.watch?.pending).length+(live?.incoming().length||0)
    function clearCall(){
      clearTimeout(expiryTimer)
      call?.remove();call=null
    }
    function invitations(){
      const rows=[...list(data.watch?.invites).filter(r=>r.lobby&&r.item==null||safe(r.item)),
        ...data.inbox.filter(n=>n.kind==='invite'),...list(live?.incoming())]
      return rows.filter(r=>contact(r.from)&&!contact(r.from).muted&&(!r.expiresAt||r.expiresAt>Date.now()))
    }
    const joinLabel=()=>api.playing()?tr('Cambiar y unirme','Switch and join'):tr('Unirme','Join')
    function renderCall(){
      if(!started||!loaded||profile!==api.profile()||document.hidden||api.isLocked?.()||
        !api.isLinked()||api.nativeActive?.()||api.watch()?.active?.()){
        clearCall();return
      }
      const rows=invitations(),ids=new Set(rows.map(r=>r.room||r.id))
      for(const set of [silenced,announced])for(const key of set)if(!ids.has(key))set.delete(key)
      const next=rows.find(r=>!silenced.has(r.room||r.id)&&!api.watch()?.snoozed?.(r.room))
      if(!next||document.querySelector('.njw-prompt[open]')){clearCall();return}
      const id=next.room||next.id,person=contact(next.from)
      if(!announced.has(id)){
        announced.add(id)
        api.attention?.()
      }
      if(active()&&frame?.tab==='inbox'){clearCall();return}
      const direct=next.kind==='invite'
      const action=direct?joinLabel():tr('Revisar','Review')
      if(call?.dataset.key===id&&call.isConnected&&call.parentElement===(active()?root:document.body)&&
        call.dataset.action===action)return
      clearCall()
      banner?.remove()
      const subject=next.room&&next.item?next.item.title:next.room||direct?
        tr('Ver juntos','Watch together'):tr('Quiere ver contigo','Wants to join you')
      const from=friendName(person)
      const heading=next.room||direct?tr('Invitación de ','Invitation from ')+from:from
      const later=()=>{
        silenced.add(id)
        clearCall()
        renderCall()
      }
      const respond=async()=>{
        if(waiting||entry!==call||!invitations().some(r=>(r.room||r.id)===id))return
        if(next.room){
          close()
          api.watch().open(next)
          return
        }
        if(!direct)return open(null,{tab:'inbox'})
        join.disabled=true
        try{
          if(action!==joinLabel()){renderCall();return}
          await change('accept',{id},close)
        }finally{join.disabled=false}
      }
      const join=button(action,direct?'duo':'right',respond,'answer')
      labelOnly(join,heading+' · '+action,false)
      const text=info(heading,subject)
      text.setAttribute('role','status')
      text.setAttribute('aria-atomic','true')
      const entry=call=div('call',illustration(person,'duoHug',48),text,join,
        mini(tr('Ver después en Actividad','See later in Activity'),'close',later))
      entry.dataset.key=id
      entry.dataset.action=action
      if(active())root.insertBefore(entry,scroller)
      else document.body.append(entry)
      const deadline=next.expiresAt||next.until
      if(deadline)expiryTimer=setTimeout(()=>{renderCall();refresh()},Math.max(0,deadline-Date.now())+50)
    }
    function refreshBadge(){
      const pending=count()
      const online=data.contacts.filter(c=>live?.person(c.id)).length
      for(const b of document.querySelectorAll('[data-social-open]')){
        if(pending)b.dataset.socialCount=String(pending)
        else delete b.dataset.socialCount
        if(online)b.dataset.socialLive=online>99?'99+':String(online)
        else delete b.dataset.socialLive
        const summary=[online&&tr('En línea','Online')+' · '+online,pending&&tr('Pendientes','Pending')+' · '+pending].filter(Boolean).join(' · ')
        if(summary)b.setAttribute('aria-description',summary)
        else b.removeAttribute('aria-description')
        if(!globalThis.nekoPhone)b.title=[b.getAttribute('aria-label'),summary].filter(Boolean).join(' · ')
      }
      renderCall()
      const next=data.inbox.find(n=>n.kind!=='invite')||data.requests.find(x=>!x.outgoing)
      if(call||api.isLocked?.()){banner?.remove();return}
      if(!next||active()||document.hidden||next.id===seen){
        if(!next||active())banner?.remove()
        return
      }
      banner?.remove()
      seen=next.id
      const info=next.kind==='sparkInvite'?tr('Flechazo con ','Sparks with ')+who(next.from):
        next.kind==='share'?tr('Te compartieron un título','Someone shared a title'):
        next.kind==='schedule'?tr('Nueva propuesta de horario','New watch time proposed'):
        tr('Solicitud de amistad','Friend request')
      banner=div('banner',button(info,'duo',()=>open(null,{tab:'inbox'}),'notice'),
        mini(tr('Ocultar aviso','Hide notification'),'close',()=>banner.remove()))
      banner.setAttribute('role','status')
      document.body.append(banner)
      const box=banner
      setTimeout(()=>box.remove(),8000)
    }
    function renderHome(){
      if(!homeNode)return
      const rows=data.contacts.filter(c=>c.pinned&&(marker(c.id)||list(c.preview).some(safe)))
      const stamp=JSON.stringify(rows.map(c=>[c.id,c.name,c.avatar,c.preview,marker(c.id)]))
      if(homeNode.dataset.rendered===stamp)return
      homeNode.dataset.rendered=stamp
      homeNode.hidden=!rows.length
      homeNode.replaceChildren()
      for(const c of rows){
        const m=marker(c.id)
        const header=button(tr('Con ','With ')+c.name,'',()=>open(null,{tab:'pair',peer:c.id}),'railTitle')
        header.prepend(portrait(c,31))
        header.append(icon('right',15))
        const items=div('rail')
        if(m){
          const play=button(tr('Continuar juntos','Continue together'),'play',()=>open(m.item,{tab:'watch',peer:c.id,selected:[c.id],seconds:m.seconds}),'resume')
          play.prepend(cover(m.item))
          play.append(info(m.item.title,[part(m.item),clock(m.seconds)].filter(Boolean).join(' · ')))
          items.append(play)
        }
        for(const r of list(c.preview).filter(r=>safe(r)&&(!m||!same(r,m.item)))){
          const tile=button(r.title,'',()=>open(r,{tab:'watch',peer:c.id,selected:[c.id]}),'cover',false)
          tile.append(cover(r),info(r.title,r.match?tr('Les gusta a ambos','Both picked this'):subtitle(r)))
          items.append(tile)
        }
        homeNode.append(header,items)
      }
    }
    function home(parent){
      homeNode=div('home')
      parent.append(homeNode)
      renderHome()
      return homeNode
    }
    function reserved(item){
      return safe(item)?data.contacts.filter(c=>list(c.reserved).some(r=>same(r,item))).map(c=>c.name):[]
    }

    // Mika receives a projected shared list in this web view only. A friend's
    // activity, the owner's progress and unconfirmed private votes never supply
    // a shared start position. Only watch markers (both opted in) qualify.
    const mikaReady=()=>api.profile()===profile&&globalThis.profileBook?.active===profile&&!api.isLocked?.()&&api.state()?.assistantAI!==false&&api.state()?.mikaAgent!==false
    const onSofa=id=>typeof id==='string'&&id.startsWith('local:')
    function mikaPeers(){
      if(!mikaReady())return []
      const peers=api.isLinked()?data.contacts.map(p=>({id:p.id,name:friendName(p)})):[]
      const local=localProfiles()
      for(const p of local){
        const duplicate=local.some(v=>v.id!==p.id&&normalize(v.name)===normalize(p.name))
        const name=duplicate?p.name+' · '+p.id.slice(-4):p.name
        peers.push({id:'local:'+p.id,name:name+tr(' · Aquí',' · Here'),local:true})
      }
      return peers
    }
    function sharedMarks(id,snapshot=data){
      if(!mikaReady()||api.state()?.remember===false)return []
      const rows=onSofa(id)?[api.bookmark?.(id.slice(6))]:list(snapshot.watch?.markers).filter(m=>m.peer===id)
      return rows.filter(m=>m&&safe(m.item)&&episode(m.item.number)&&Number.isFinite(m.seconds)&&m.seconds>0)
        .sort((a,b)=>(b.at||0)-(a.at||0))
    }
    async function mikaPicks(id,options={}){
      const owner=scope
      if(!mikaPeers().some(p=>p.id===id))return []
      const result=onSofa(id)?{ok:true,items:[]}:await request({op:'list',peer:id})
      if(!result?.ok||owner!==scope||!mikaPeers().some(p=>p.id===id))return []
      const rows=list(result.items).filter(safe)
      // An explicitly reserved title can start a first shared viewing. Keep
      // only its public metadata, never its private episode or resume point.
      const explicit=options.reservation
      if(safe(explicit)&&!rows.some(r=>rowKey(r)===rowKey(explicit)))rows.push(metadata(explicit))
      const marks=sharedMarks(id)
      for(const m of marks)if(!rows.some(r=>rowKey(r)===rowKey(m.item)))rows.push(m.item)
      const canonical=value=>normalize(globalThis.NekoTaste?.genre(value)||value)
      const include=list(options.include).map(canonical),exclude=list(options.exclude).map(canonical)
      const candidates=rows.filter(r=>{
        const genres=list(r.genres).map(canonical)
        return include.every(g=>genres.includes(g))&&!exclude.some(g=>genres.includes(g))
      })
      const picks=tonight(candidates,0,options.format,options.genre,rows.length)
      const selected=new Map()
      const choices=[]
      for(const {item} of picks){
        const key=rowKey(item)
        if(selected.has(key))continue
        const m=marks.find(mark=>rowKey(mark.item)===key&&(!mark.item.year||!item.year||Number(mark.item.year)===Number(item.year)))
        const checkpoint=m?{number:String(m.item.number),seconds:Math.floor(m.seconds)}:null
        const duration=runtime(item)
        if(options.minutes>0&&duration*60-(checkpoint?.seconds||0)>options.minutes*60)continue
        const selection=Object.freeze({})
        selected.set(key,selection)
        choices.push({item:metadata(item),checkpoint,selection})
      }
      plans.set(id,{selected,revision:result.revision})
      return choices
    }
    function mikaInvite(id,plan){
      const queue=globalThis.NekoMikaWatch
      const who=mikaPeers().find(p=>p.id===id)
      const ready=()=>queue?.valid(plan,id)&&safe(plan.item)&&!api.nativeActive?.()&&!api.watch()?.active()&&
        mikaPeers().some(p=>p.id===id&&p.name===who?.name)
      if(!who||!ready())return false
      const owner=scope,original=plans.get(id),marker=queue.checkpoint(plan)
      const key=rowKey(plan.item)
      const match=snapshot=>!marker||sharedMarks(id,snapshot).some(m=>rowKey(m.item)===key&&
        (!m.item.year||!plan.item.year||Number(m.item.year)===Number(plan.item.year))&&
        String(m.item.number)===marker.number&&Math.floor(m.seconds)===marker.seconds)
      if(!match(data)||plan.selection&&original?.selected.get(key)!==plan.selection)return false
      const start=plan.entries[0]
      const last=plan.entries.at(-1).item
      const estimate=(plan.estimated?'≈ ':'')+plan.used+' min'
      const brief=(start.seconds?tr('Desde ','From ')+clock(start.seconds)+' · ':'')+estimate+
        (plan.entries.length>1?tr(' · Hasta el episodio ',' · Through episode ')+last.number:'')
      const approval={name:who.name,summary:brief,plan,
        ready:async()=>{
          if(scope!==owner||!ready()||original&&plans.get(id)!==original)return false
          if(onSofa(id))return match(data)
          const state=await request({op:'state'})
          if(!state?.ok||!list(state.contacts).some(p=>p.id===id&&p.name===contact(id)?.name)||!match(state))return false
          if(original?.selected.has(key)){
            const fresh=await request({op:'list',peer:id})
            if(!fresh?.ok||fresh.revision!==original.revision)return false
          }
          return scope===owner&&ready()&&(!original||plans.get(id)===original)
        }}
      if(who.local)api.sofa(plan.item,id.slice(6),start.seconds,approval)
      else api.watch().start('group',[id],plan.item,start.seconds,approval)
      return true
    }

    // A shared-list draft contains just the public title and one recipient.
    // The title stays on this device until the final review button is pressed.
    function mikaSave(id,item){
      const person=contact(id)
      if(waiting||!mikaReady()||!api.isLinked()||!person||!safe(item))return false
      open(metadata(item),{tab:'review',peer:id,name:friendName(person),expires:Date.now()+10*60*1000})
      return true
    }
    function reviewSave(person){
      const review=frame,item=source,peer=person.id,owner=scope
      const current=()=>scope===owner&&frame===review&&active()&&mikaReady()&&api.isLinked()&&
        review.expires>Date.now()&&contact(peer)&&friendName(contact(peer))===review.name&&safe(item)
      const expired=tr('La selección cambió. Vuelve a elegir el título y la persona.','Selection changed. Pick the title and person again.')
      if(!current()){scroller.append(desc(expired));return}
      scroller.append(avatarRow({...person,name:review.name},tr('Lista compartida','Shared list')),titleRow(item))
      const snapshot=lists.get(peer)
      if(!snapshot){
        if(review.fault){
          scroller.append(desc(review.fault),button(tr('Reintentar','Retry'),'refresh',()=>{review.fault='';paint(true)}))
          return
        }
        scroller.append(desc(tr('Revisando la lista…','Checking the list…')))
        if(!review.reading){
          review.reading=true
          request({op:'list',peer}).then(result=>{
            review.reading=false
            if(!current())return
            if(result?.ok)lists.set(peer,result)
            else review.fault=errorText(result||{})
            paint(true)
          })
        }
        return
      }
      const existing=rows=>list(rows).find(r=>NekoMatchCatalog.same(item,r))
      const showList=row=>go({tab:'pair',peer,filter:row.archived?'archive':'all',listRequested:true},true)
      const entry=existing(snapshot.items)
      if(entry){
        scroller.append(desc(entry.archived?tr('Ya está en el archivo compartido.','Already in the shared archive.'):
          tr('Ya lo tienen en la lista.','Already on your list.')),
          strip(button(tr('Ver lista','View list'),'library',()=>showList(entry),'primary')))
        return
      }
      scroller.append(desc(tr('Solo se añade el título. Tu progreso no se incluye en la lista.',
        'Only the title is added. Your progress stays off the list.')))
      const confirm=()=>work(async()=>{
        const check=await request({op:'state'})
        if(frame!==review)return
        if(!check?.ok){message(errorText(check||{}),true);return}
        if(!current()||!list(check.contacts).some(p=>p.id===peer&&p.name===person.name)){
          message(expired,true);return
        }
        const response=await request({op:'add',peer,item:metadata(item),revision:snapshot.revision})
        // Adding a title is idempotent. After a timeout, reconcile with a read
        // before presenting another action. Never repeat an uncertain write.
        const result=response?.ok?response:current()?await request({op:'list',peer}):null
        if(!current())return
        if(!result?.ok){
          message(tr('No pude comprobar el cambio. Revisa la lista antes de volver a intentarlo.',
            'Could not verify the change. Check your list before trying again.'),true)
          return
        }
        lists.set(peer,result)
        const row=existing(result.items)
        if(!row){paint(true);message(response?.ok?expired:errorText(response||{}),true);return}
        showList(row)
        frame.addedNotice=tr('En la lista con ','On your list with ')+review.name
        message(frame.addedNotice)
        setTimeout(()=>refresh(),0)
      })
      scroller.append(strip(button(tr('Cancelar','Cancel'),'close',close),
        button(tr('Añadir a la lista compartida','Add to shared list'),'addList',confirm,'primary')))
    }

    function resumeRoom(){
      if(!api.resumeRoom||!api.nativeActive?.()&&!api.watch()?.active?.())return false
      close()
      api.resumeRoom()
      return true
    }
    function paint(keep=false,restore=null){
      if(!root)return
      frame.controller?.destroy()
      delete frame.controller
      const prior=keep?position():restore
      const {tab,peer}=frame,p=contact(peer)
      const sections={people:tr('Amigos','Friends'),lists:tr('Listas','Lists'),rooms:tr('Ver juntos','Watch together'),inbox:tr('Actividad','Activity')}
      const title={...sections,
        alerts:alertTitle,visibility:tr('Mi estado','My status'),
        audience:tr('Compartir con','Share with'),
        code:tr('Añadir amigo','Add a friend'),identity:tr('Mi ID de amigo','My friend ID'),rotate:tr('Cambiar mi ID','Change my ID'),
        pair:p&&friendName(p),settings:tr('Opciones de amistad','Friend settings'),
        remove:frame.block?tr('Bloquear perfil','Block profile'):tr('Quitar vínculo','Remove connection'),watch:tr('Ver juntos','Watch together'),
        review:tr('Revisar título','Review title'),add:frame.create?tr('Crear lista compartida','Create shared list'):tr('Añadir a nuestra lista','Add to our list'),schedule:tr('Proponer hora','Suggest a time'),
        deck:tr('Flechazo','Sparks'),picks:tr('Mika para dos','Mika for two'),choose:tr('Elegir título','Choose a title')
      }[tab]
      const h=node('h2','',title||sections.people)
      h.id='nsx-heading'
      const head=div('head')
      const top=Object.hasOwn(sections,tab)
      if(top){
        h.className='nsx-sr'
        const tabs=div('tabs')
        tabs.setAttribute('role','group')
        tabs.setAttribute('aria-label',tr('Amigos, listas y salas','Friends, lists and rooms'))
        for(const [id,label] of Object.entries(sections)){
          if(id==='inbox'&&!api.isLinked()&&tab!=='inbox')continue
          const b=press(button(label,'',()=>{
            if(id==='rooms'&&resumeRoom())return
            if(tab===id){refresh();return}
            stack=[]
            go({tab:id},true)
            // Keep the freshly drawn controls alive through pointer-up when
            // the server already agrees with the visible inbox version.
            if(id==='inbox')refresh(!!fault)
          },'tab'),tab===id)
          if(id==='rooms')b.classList.add('nsx-roomTab')
          if(id==='inbox'&&count()){
            b.append(node('span','count',count()>99?'99+':count()+''))
            b.setAttribute('aria-label',label+' · '+count())
          }
          tabs.append(b)
        }
        head.append(h,icon('duo',42),tabs)
      }else{
        if(stack.length)head.append(mini(tr('Volver','Back'),'right',back))
        else head.append(icon('duo',43))
        if(p&&tab==='pair')head.append(portrait(p,36))
        head.append(h)
        if(tab==='pair')head.append(mini(tr('Opciones de esta persona','Contact options'),'gear',()=>go({tab:'settings',peer})))
      }
      head.append(mini(tr('Cerrar','Close'),'close',close))
      root.classList.toggle('nsx-child',!top&&!!stack.length)
      root.classList.toggle('nsx-top',top)
      scroller=div('scroll')
      scroller.classList.toggle('nsx-arrive',!keep&&root.dataset.page!==tab)
      root.dataset.page=tab
      status=node('div','status')
      status.hidden=true
      status.setAttribute('role','status')
      root.replaceChildren(head)
      root.append(status,scroller)
      const locked=api.isLocked?.()
      if(keep&&!locked&&frame.addedNotice)message(frame.addedNotice)
      const localChoice=!peer&&(tab==='choose'||tab==='deck')
      if(locked&&!localChoice)scroller.append(div('line',desc(errorText({error:'locked'})),
        button(tr('Mi cuenta','My account'),'shield',()=>account(frame.prefill),'route')))
      else if(!localChoice&&fault&&api.isLinked())scroller.append(div('line',desc(fault),button(tr('Reintentar','Retry'),'refresh',()=>refresh())))
      if(locked&&tab!=='rooms'&&!localChoice){
        scroller.append(button(tr('Ver juntos sin cuenta','Watch together without an account'),'cinema',()=>resumeRoom()||go({tab:'rooms'},true),'route'))
      }else if(peer&&!p)scroller.append(empty('user',tr('El vínculo ya no está disponible.','This link is no longer available.')))
      else switch(tab){
        case 'visibility':if(live?.supported())scroller.append(live.settings());else people();break
        case 'audience':if(live?.supported())scroller.append(live.audienceSettings());else people();break
        case 'people':people();break
        case 'lists':sharedLists();break
        case 'rooms':rooms();break
        case 'identity':identity();break
        case 'rotate':rotate();break
        case 'inbox':
          if(!api.isLinked())linkedMessage()
          else{
            inbox()
            scroller.prepend(actionRow(alertTitle,'ringing',()=>go({tab:'alerts'})))
          }
          break
        case 'alerts':alerts();break
        case 'code':codes();break
        case 'pair':pair(p);break
        case 'review':reviewSave(p);break
        case 'deck':deck(p);break
        case 'settings':settings(p);break
        case 'remove':remove(p);break
        case 'watch':watch(p);break
        case 'schedule':schedule(p);break
        case 'choose':case 'add':picker(p);break
        case 'picks':picks(p);break
      }
      renderCall()
      scroller.scrollTop=prior?.scroll||0
      if(root.open){
        const found=prior?.index>=0&&controls().filter(n=>controlName(n)===prior.label)[prior.index]
        if(found&&!found.disabled&&!found.closest('[hidden]')){
          found.focus({preventScroll:true})
          if(prior.selection&&found.tagName==='INPUT')found.setSelectionRange(...prior.selection)
        }else{
          h.tabIndex=-1
          h.focus({preventScroll:true})
        }
      }
    }
    function setItem(item,next){
      source=item
      go(next)
    }
    const ownID=()=>currentCode(data.me?.friendCode)?data.me.friendCode:''
    function friendName(person){
      const duplicate=[...data.contacts,...data.requests].some(x=>x.id!==person.id&&normalize(x.name)===normalize(person.name))
      return duplicate?person.name+' · '+person.id.slice(-4).toUpperCase():person.name
    }
    function linkedMessage(forLists=false){
      const card=div('intro',illustration(null,'duoHug'),
        forLists?info(tr('Listas compartidas','Shared lists'),
          tr('Conecta tu perfil para crear una lista con un amigo. Ambos podrán añadir títulos y elegir qué ver.','Connect your profile to start a list with a friend. Both of you can add titles and choose what to watch.')):
        info(tr('Tu perfil, tus amigos','Your profile, your friends'),
          tr('Conecta tu perfil para tener un ID de amigo y ver quién está en línea. Tú eliges si compartes tu estado.','Connect your profile to get a friend ID and see who’s online. You choose whether to share your status.')))
      scroller.append(card,strip(
        button(tr('Conectar mi perfil','Connect my profile'),'cloudShelf',()=>account(),'primary'),
        button(tr('Tengo un ID','I have an ID'),'addFriend',()=>go({tab:'code'}))))
    }
    function showSource(){
      if(!source)return
      const change=button(tr('Cambiar título','Change title'),'nib',()=>go({tab:'choose'}),'route')
      change.querySelector('span').textContent=tr('Cambiar','Change')
      scroller.append(div('selected',titleRow(source),change))
    }
    function pending(){
      const rows=data.requests.filter(r=>!r.outgoing)
      if(!rows.length)return
      const notice=button('','',()=>go({tab:'inbox'},true),'pending')
      notice.append(portrait(rows[0],38),info(rows.length===1?tr('Solicitud de amistad','Friend request'):
        tr('Solicitudes de amistad','Friend requests')+' · '+rows.length,rows.slice(0,3).map(friendName).join(' · ')),icon('right',19))
      scroller.append(notice)
    }
    function people(){
      showSource()
      if(!api.isLinked()){
        linkedMessage()
        scroller.append(button(tr('Ver juntos sin cuenta','Watch together without an account'),'cinema',()=>resumeRoom()||go({tab:'rooms'},true),'route'))
        return
      }
      if(!loaded&&!fault){scroller.append(desc(tr('Buscando perfiles…','Finding profiles…')));return}
      if(!source&&live?.supported())scroller.append(live.visibility())
      else if(!source&&live&&loaded&&!fault){
        const retry=button(tr('Reintentar','Retry'),'refresh',()=>refresh())
        retry.classList.add('nsx-retryStatus')
        scroller.append(div('line',desc(tr('Los estados no están disponibles ahora.','Live status is unavailable right now.')),retry))
      }
      if(ownID()&&!source)scroller.append(profileID())
      pending()
      if(live?.incoming().length)scroller.append(live.invitations())
      const headingRow=div('line',heading(source?tr('Compartir con','Share with'):tr('Mis contactos','My contacts')))
      if(source&&ownID())headingRow.append(mini(tr('Mi ID de amigo','My friend ID'),'code',()=>go({tab:'identity'})))
      headingRow.append(button(tr('Añadir amigo','Add a friend'),'addFriend',()=>go({tab:'code'}),'primary'))
      scroller.append(headingRow)
      if(data.contacts.length)contacts(false)
      else if(loaded&&!data.requests.length)scroller.append(empty('duoHug',tr('Una lista para dos','A list for two'),
        tr('Comparte tu ID o añade el de tu amigo. Cuando acepte podrán elegir juntos qué ver.','Share your ID or add your friend’s. Once they accept, you can pick what to watch together.')))
      if(data.requests.some(r=>r.outgoing))scroller.append(button(tr('Ver solicitudes enviadas','View sent requests'),'clock',()=>go({tab:'inbox'},true),'route'))
      if(data.blocked.length){
        const listBox=node('details','local')
        listBox.append(node('summary','',tr('Personas bloqueadas','Blocked people')))
        for(const p of data.blocked){
          const row=avatarRow(p)
          row.append(button(tr('Desbloquear','Unblock'),'shield',()=>change('unblock',{peer:p.id})))
          listBox.append(row)
        }
        scroller.append(listBox)
      }
    }
    function sharedLists(){
      if(!api.isLinked()){linkedMessage(true);return}
      if(!loaded){
        if(!fault)scroller.append(desc(tr('Buscando listas…','Finding lists…')))
        return
      }
      const friends=data.contacts
      const addFriend=button(tr('Añadir amigo','Add a friend'),'addFriend',()=>go({tab:'code'}),friends.length?'route':'primary')
      if(!friends.length){
        scroller.append(empty('duoHug',tr('Listas compartidas','Shared lists'),tr(
          'Añade a un amigo o comparte tu enlace. Cuando acepte, podrán guardar títulos en una lista para los dos.',
          'Add a friend or send your link. Once they accept, both of you can save titles to a shared list.')))
        scroller.append(strip(addFriend,ownID()&&button(tr('Mi QR y enlace','My QR and link'),'code',()=>go({tab:'identity'}))))
        pending()
        if(data.requests.some(r=>r.outgoing))scroller.append(button(tr('Ver solicitudes enviadas','View sent requests'),'clock',()=>go({tab:'inbox'},true),'route'))
        return
      }
      if(source)showSource()
      else scroller.append(div('shelfIntro',illustration(null,'duoHug'),
        info(tr('Listas compartidas','Shared lists'),tr(
          'Una por amigo. Elige con quién y añade el primer título. Los dos podrán editarla.',
          'One per friend. Pick someone and add the first title. Both of you can edit the list.'))))
      // The directory carries only a compact summary. An older service may not
      // include totals. Never infer an empty list from a missing pinned preview.
      const rows=friends.map(person=>{
        const items=lists.get(person.id)?.items
        const active=items?items.filter(r=>!r.archived):null
        const count=active?.length??person.listSize
        const archived=items?items.length>count:person.hasArchive
        const known=(active||list(person.preview)).filter(safe)
        return {person,count,archived,known,empty:count===0&&!archived}
      }).sort((a,b)=>Number(a.empty)-Number(b.empty)||Number(b.person.pinned)-Number(a.person.pinned)||a.person.name.localeCompare(b.person.name))
      const directory=div('directory')
      const render=()=>{
        const query=normalize(frame.search)
        let group=''
        directory.replaceChildren()
        for(const {person:p,count,archived,known,empty:blank} of rows){
          const name=friendName(p),peer=p.id
          if(query&&!normalize(name).includes(query))continue
          const label=source?tr('¿Con quién lo guardas?','Who will you save it with?'):blank?tr('¿Con quién empiezas?','Who will you start with?'):tr('Tus listas','Your lists')
          if(label!==group){directory.append(heading(label));group=label}
          const stored=source&&known.some(r=>NekoMatchCatalog.same(r,source))
          const context=count===0&&archived?tr('Ver archivo','View archive'):
            count>0?count+(count===1?tr(' título',' title'):tr(' títulos',' titles')):
            p.household?tr('Mi hogar','Household'):tr('Amigos','Friends')
          const openList=()=>go({tab:'pair',peer,filter:count===0&&archived?'archive':'all'})
          const pick=()=>go({tab:'add',peer,create:blank,fromLists:true})
          const entry=button('','',blank&&!source?pick:openList,'person')
          entry.append(portrait(p,45),info(name,stored?tr('Ya está en la lista','Already saved'):context))
          if(known.length&&!source){
            const covers=div('previews',...known.slice(0,3).map(cover))
            covers.setAttribute('aria-hidden','true')
            entry.append(covers)
          }
          const openLabel=tr('Abrir lista con ','Open list with ')+name
          if(blank&&!source){
            entry.append(div('startList',icon('addList',18),node('span','',tr('Crear lista','Start list'))))
            labelOnly(entry,tr('Crear lista con ','Start list with ')+name,false)
          }else{
            entry.append(icon('right',15))
            labelOnly(entry,openLabel,false)
          }
          entry.setAttribute('aria-description',context)
          let add
          if(!stored&&(!blank||source)){
            add=button(source?tr('Añadir','Add'):tr('Añadir título','Add title'),'addList',
              source?()=>addItem(p,source):pick,source?'primary':'route')
            labelOnly(add,tr('Añadir a la lista con ','Add to list with ')+name,false)
          }
          directory.append(div('directoryRow',entry,add))
        }
        if(!group)directory.append(empty('search',tr('Sin coincidencias','No matches')))
      }
      if(rows.length>6){
        const search=node('input','field')
        search.type='search';search.maxLength=70;search.value=frame.search||''
        search.placeholder=tr('Buscar por nombre','Find by name')
        labelOnly(search,search.placeholder,false)
        search.oninput=()=>{frame.search=search.value;render()}
        scroller.append(div('catalogSearch',icon('search',19),search))
      }
      render()
      scroller.append(directory,addFriend)
    }
    function isLive(){
      const live=api.playing()
      return !!(source&&safe(live)&&rowKey(live)===rowKey(source)&&(!source.number||String(source.number)===String(live.number)))
    }
    function contacts(compact){
      const incoming=new Map(invitations().filter(n=>n.kind==='invite').map(n=>[n.from,n]))
      const rank=p=>(incoming.has(p.id)||live?.invite(p.id)?6:0)+(live?.person(p.id)?3:0)+Number(p.pinned)
      const sorted=[...data.contacts].sort((a,b)=>rank(b)-rank(a)||a.name.localeCompare(b.name))
      const body=div('roster')
      const filter=sorted.length>8?node('input','field'):null
      const online=sorted.filter(p=>live?.person(p.id)).length
      if(!compact&&online){
        const toggle=press(button(tr('En línea','Online')+' · '+online,'viewers',()=>{
          frame.onlineOnly=!frame.onlineOnly
          toggle.setAttribute('aria-pressed',String(!!frame.onlineOnly))
          render()
        },'online'),!!frame.onlineOnly)
        scroller.append(toggle)
      }else{
        frame.onlineOnly=false
        if(!compact&&sorted.length&&!fault&&live?.supported()){
          const quiet=div('quiet',icon('viewers',19),node('span','',tr(
            'Nadie comparte su estado ahora. Aun así puedes invitar a tus amigos.',
            'Nobody is sharing their status right now. You can still invite friends.')))
          scroller.append(quiet)
        }
      }
      const render=()=>{
        const query=normalize(filter?.value)
        body.replaceChildren()
        for(const p of sorted){
          const name=friendName(p)
          if(frame.onlineOnly&&!live?.person(p.id))continue
          if(query&&!normalize(name).includes(query))continue
          const m=marker(p.id)
          const top=button('','',()=>go({tab:'pair',peer:p.id}),'person')
          const sub=[p.household?tr('Hogar','Household'):'',p.muted?tr('En silencio','Muted'):'',tr('Nuestra lista','Our list')].filter(Boolean).join(' · ')
          const badge=live?.badge(p)
          const summary=info(name,badge?null:m?tr('Juntos · ','Together · ')+m.item.title+' · '+clock(m.seconds):sub)
          if(badge){summary.append(badge);top.setAttribute('aria-description',badge.textContent)}
          top.append(portrait(p,44),summary)
          labelOnly(top,tr('Nuestra lista con ','Our list with ')+name,false)
          top.append(icon('right',15))
          const pin=press(mini((p.pinned?tr('Desfijar a ','Unpin '):tr('Fijar a ','Pin '))+name,'fullStar',
            ()=>change('pin',{peer:p.id,value:!p.pinned})),p.pinned)
          const direct=incoming.get(p.id),action=joinLabel()
          const invite=direct?button(action,'duo',()=>{
            if(!invitations().some(n=>n.id===direct.id)||action!==joinLabel())return paint(true)
            change('accept',{id:direct.id},close)
          },'primary'):button(tr('Invitar','Invite'),'duo',()=>goWatch(p))
          invite.setAttribute('aria-label',direct?action+' · '+name:tr('Invitar a ','Invite ')+name)
          const activity=!direct&&!compact&&live?.supported()&&live.row(p)
          let actions=!activity&&invite
          if(!direct&&!compact&&!source&&!activity){
            const sparks=button(tr('Flechazo','Sparks'),'duoHeart',()=>go({tab:'deck',peer:p.id}),'playSpark')
            labelOnly(sparks,tr('Jugar a Flechazo con ','Play Sparks with ')+name)
            actions=div('peerActions',sparks,invite)
          }
          const entry=div('entry',div('line',top,!compact&&pin,actions))
          entry.dataset.peer=p.id
          if(badge)entry.dataset.live=badge.dataset.status
          if(activity)entry.append(activity)
          if(source&&!compact){
            const inList=list(p.preview).some(i=>same(i,source))||list(lists.get(p.id)?.items).some(i=>!i.archived&&same(i,source))
            entry.append(strip(activity&&invite,button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)),
              button(inList?tr('Nuestra lista','Our list'):tr('Añadir a la lista','Add to our list'),inList?'inList':'addList',
                ()=>inList?go({tab:'pair',peer:p.id}):addItem(p,source))))
          }
          body.append(entry)
        }
        if(!body.childElementCount)body.append(empty('search',tr('Sin coincidencias','No matches')))
      }
      if(filter){
        filter.type='search';filter.maxLength=70
        filter.placeholder=tr('Buscar por nombre','Find by name')
        labelOnly(filter,filter.placeholder)
        filter.value=frame.filterText||''
        filter.oninput=()=>{frame.filterText=filter.value;render()}
        scroller.append(filter)
      }
      render()
      scroller.append(body)
    }
    function startRoom(launch){
      const item=source,page=view
      work(async()=>{
        const selected=item&&!episode(item.number)?await api.resolve(item):item
        if(page!==view)return
        if(item&&(!safe(selected)||!episode(selected.number))){message(missing,true);return}
        if(api.stageRoom?.(selected)===false){message(conflict,true);return}
        close();launch()
      })
    }
    function rooms(){
      const linked=api.isLinked()&&!api.isLocked?.()
      if(source)showSource()
      else{
        const choose=button(tr('Elegir qué ver','Choose a title'),'search',()=>go({tab:'choose'}),'search')
        choose.append(icon('right',17))
        scroller.append(choose)
      }
      const launch=api.roomLink||(!linked&&api.quick)
      const options=div('roomTools')
      const action=(label,glyph,run)=>options.append(button(label,glyph,()=>{close();run()},'route'))
      if(launch){
        const start=button(tr('Crear sala privada','Create private room'),'',()=>startRoom(launch),'launch')
        start.prepend(illustration(null,'duo'))
        start.append(icon('right',22))
        options.append(start)
      }
      if(api.temporary)action(tr('Entrar con enlace o QR','Join by link or QR'),'code',api.temporary)
      if(linked&&api.quick&&data.contacts.some(c=>c.household))options.append(button(
        tr('Invitar al hogar','Invite household'),'duo',()=>startRoom(api.quick),'route'))
      if(linked&&data.contacts.length>1)options.append(button(tr('Crear grupo','Create a group'),'user',
        ()=>go({tab:'watch',mode:'group',selected:[]}),'route'))
      const routes=options.querySelectorAll('.nsx-route')
      if(routes.length%2===1)routes[routes.length-1].classList.add('nsx-whole')
      if(options.childElementCount)scroller.append(options)
      if(linked&&data.contacts.length){
        scroller.append(heading(tr('Invitar a un amigo','Invite a friend')))
        contacts(true)
      }
      const local=localProfiles()
      if(local.length){
        const box=node('details','local')
        box.open=frame.localOpen??(!linked||!data.contacts.length||!source)
        const top=node('summary','',tr('En esta pantalla','On this screen'))
        top.prepend(icon('cinema',19));top.append(icon('down',16))
        box.append(top,desc(tr('Un solo vídeo. Cada persona decide si guarda su progreso.','One video. Each viewer decides whether to save progress.')))
        for(const p of local){
          const pick=button(p.name,'',()=>source?startLocal(p,source):go({tab:'choose',local:p.id}),'person')
          pick.prepend(portrait(p))
          pick.append(icon('right',16))
          box.append(pick)
          const m=!source&&api.bookmark?.(p.id)
          if(m&&safe(m.item)){
            const resume=button('','',()=>startLocal(p,m.item,m.seconds),'resume')
            resume.append(cover(m.item),info(tr('Continuar con ','Continue with ')+p.name,
              [m.item.title,part(m.item),clock(m.seconds)].filter(Boolean).join(' · ')),icon('play',20))
            box.append(resume)
          }
        }
        box.ontoggle=()=>{if(box.isConnected&&frame?.tab==='rooms')frame.localOpen=box.open}
        scroller.append(box)
      }
      if(api.canUndo?.())scroller.append(button(tr('Deshacer último registro','Undo last record'),'history',()=>{close();api.undoLast?.()},'route'))
      if(!api.isLocked?.()&&(!linked||loaded&&!data.contacts.length))scroller.append(button(linked?tr('Añadir amigo','Add a friend'):tr('Conectar mi perfil','Connect my profile'),
        'addFriend',()=>linked?go({tab:'code'}):account(),'route'))
    }
    async function copy(value,label){
      const page=view
      try{
        await navigator.clipboard.writeText(value)
        if(view===page)message(label)
        return
      }catch{}
      if(view!==page||!active())return
      const input=node('input','field')
      input.readOnly=true
      input.value=value
      labelOnly(input,tr('Texto para copiar','Text to copy'))
      scroller.prepend(input)
      input.focus();input.select();input.setSelectionRange(0,value.length)
      try{
        if(document.execCommand('copy')){input.remove();message(label);return}
      }catch{}
      message(tr('El texto está seleccionado. Elige Copiar.','Text selected. Choose Copy.'))
    }
    const copyID=id=>copy(displayID(id),tr('ID copiado.','ID copied.'))
    const previewNote=tr('El enlace muestra tu nombre y avatar. Tú decides qué solicitudes aceptar.',
      'Your link shows your name and avatar. You choose which requests to accept.')
    function offerLink(event,id,method){
      if(!event.isTrusted||!id||id!==ownID()||!api.isLinked()||api.isLocked?.())return
      const page=view
      const live=()=>page===view&&active()&&api.isLinked()&&!api.isLocked?.()
      const color=profileColor()??0
      work(async()=>{
        message(tr('Preparando tu enlace…','Preparing your link…'))
        const result=await request({op:'friendLink',code:id,color})
        if(!live()||!result)return
        if(result.error==='conflict'){
          const fresh=await request({op:'state'})
          if(fresh?.ok)apply(fresh)
          if(live()){
            paint(true)
            message(tr('Tu ID cambió en otro dispositivo. Vuelve a compartirlo.','Your ID changed on another device. Share it again.'),true)
          }
          return
        }
        const url=friendLink(result.handle)
        if(!result.ok||!url||id!==ownID()){
          message(result.ok?offline:errorText(result),true)
          return
        }
        // A Worker round trip may outlive WebKit's transient clipboard/share grant.
        const issued=await api.outputFriend?.(method,result.handle)
        if(!live())return
        message('')
        if(issued?.error==='changed'||issued?.error==='locked')return
        const copied=tr('Enlace copiado.','Link copied.')
        if(issued?.ok){
          if(method==='copy')message(copied)
          return
        }
        if(method==='share'&&navigator.share){
          try{await navigator.share({title:'Neko',url});return}
          catch(error){if(error.name==='AbortError'||!live())return}
        }
        if(method==='share'){
          message(tr('No se pudo abrir el menú. Usa Copiar enlace.','The share menu couldn’t open. Use Copy link.'),true)
          return
        }
        await copy(url,copied)
      })
    }
    function profileID(){
      const id=ownID(),me=data.me
      const own=button('','',()=>copyID(id),'myCode')
      const name=node('span','',me.name)
      name.dir='auto'
      const number=node('strong','',displayID(id))
      number.append(icon('copy',17))
      own.append(illustration(me,null,61),div('codeText',node('small','',tr('Mi ID de amigo','My friend ID')),name,number))
      labelOnly(own,tr('Copiar mi ID de amigo','Copy my friend ID')+' · '+displayID(id))
      const show=mini(tr('Mi QR y enlace','My QR and link'),'code',()=>go({tab:'identity'}))
      show.append(node('span','',tr('QR y enlace','QR & link')))
      return div('passport',own,show)
    }
    function identity(){
      const id=ownID()
      if(!id){scroller.append(desc(tr('Actualizando tu ID…','Refreshing your ID…')));return}
      const qr=div('qr')
      const name=node('strong','',data.me.name)
      name.dir='auto'
      const tag=button(displayID(id),'copy',()=>copyID(id),'idValue')
      labelOnly(tag,tr('Copiar ID','Copy ID')+' · '+displayID(id))
      const ticket=div('ticket',div('holder',illustration(data.me),name,tag),qr)
      const my=div('idSheet',ticket,desc(previewNote))
      const share=(api.outputFriend||navigator.share)&&button(tr('Compartir','Share'),'share',e=>offerLink(e,id,'share'),'primary')
      my.append(strip(share,button(tr('Copiar enlace','Copy link'),'copy',e=>offerLink(e,id,'copy'),share?'action':'primary')))
      scroller.append(my,button(tr('Cambiar mi ID','Change my ID'),'refresh',()=>go({tab:'rotate',id}),'route'))
      if(api.showQR)Promise.resolve().then(()=>api.showQR('neko-pocket://friend/'+id,qr)).catch(()=>qr.remove())
      else qr.remove()
    }
    function rotate(){
      scroller.append(avatarRow(data.me,displayID(frame.id)),
        desc(tr('Dejarán de funcionar el ID, el enlace y el QR anteriores. Conservarás a tus amigos, tus listas y las solicitudes pendientes.',
          'Your old ID, link and QR will stop working. You’ll keep your friends, lists and pending requests.')))
      const run=()=>{
        const page=view,id=frame.id
        work(async()=>{
          const result=await request({op:'rotate',code:id})
          if(!result)return
          if(result.ok)apply(result)
          else if(result.error==='conflict'){
            const fresh=await request({op:'state'})
            if(fresh?.ok)apply(fresh)
          }else{if(page===view)message(errorText(result),true);return}
          if(page===view){
            back()
            message(result.ok?tr('ID actualizado.','ID updated.'):tr('El ID ya se cambió en otro dispositivo.','The ID already changed on another device.'))
          }
        })
      }
      scroller.append(strip(button(tr('Cancelar','Cancel'),'close',back),button(tr('Generar nuevo ID','Generate new ID'),'refresh',run,'primary')))
    }
    function codes(){
      const current=frame
      const field=node('input','field')
      field.type='text';field.autocomplete='off';field.spellcheck=false;field.maxLength=220
      field.setAttribute('autocapitalize','characters')
      field.enterKeyHint='send'
      const title=tr('ID o enlace de tu amigo','Friend ID or link')
      field.placeholder=tr('Pega el enlace o escribe el ID','Paste link or enter ID')
      field.value=frame.prefill||''
      const incoming=parseFriend(field.value)
      if(currentCode(incoming))field.value=displayID(incoming)
      labelOnly(field,title)
      const inputLabel=node('label','fieldTitle',title)
      inputLabel.htmlFor=field.id='nsx-add'
      const warning=tr('Usa un ID de amigo o su enlace. Para vincular dispositivos, ve a Cuenta y sincronización.',
        'Use a friend ID or link. To link devices, go to Account and sync.')
      const setError=value=>{
        field.setAttribute('aria-invalid','true')
        message(value,true)
        field.focus()
      }
      const recipient=div('recipient')
      recipient.hidden=true
      recipient.setAttribute('aria-live','polite')
      const linked=api.isLinked()
      const manualHint=linked?
        tr('Tu amigo verá tu nombre y avatar. Podrá aceptar o rechazar tu solicitud.',
          'Your friend will see your name and avatar. They can accept or decline your request.'):
        tr('El ID de amigo sirve para enviar una solicitud de amistad. Para vincular otro dispositivo, usa Cuenta y sincronización.',
          'Use a friend ID to send a friend request. To link another device, use Account and sync.')
      const hint=desc(manualHint)
      hint.id='nsx-friend-hint'
      field.setAttribute('aria-describedby',hint.id)
      const edit=button(tr('Usar otro ID','Use another ID'),'nib',()=>{
        field.value=''
        update()
        field.focus()
      },'route')
      edit.hidden=true
      function showEntry(){
        recipient.hidden=edit.hidden=true
        inputLabel.hidden=inputRow.hidden=false
        hint.textContent=manualHint
        send.disabled=false
      }
      async function review(){
        const code=parseFriend(field.value)
        if(!current.review||!handleCode(code)||api.isLocked?.())return
        inputLabel.hidden=inputRow.hidden=true
        edit.hidden=recipient.hidden=false
        const invitation=tr('Invitación de amistad','Friend invitation')
        if(!api.isLinked()){
          recipient.replaceChildren(illustration(null,'duoHug'),node('strong','',invitation))
          hint.textContent=tr('Conecta tu perfil para revisar la invitación. Solo se enviará una solicitud si tú lo decides.',
            'Connect your profile to review the invitation. You decide whether to send a request.')
          return
        }
        recipient.replaceChildren(desc(tr('Comprobando la invitación…','Checking the invitation…')))
        send.disabled=true
        // Only a complete shared URL or a native handoff merits a lookup.
        // An unknown handle can still be an older, single-use invitation.
        const pending=current.lookup??=request({op:'friendPreview',code})
        const person=await pending
        if(!field.isConnected||current!==frame||pending!==current.lookup||parseFriend(field.value)!==code||api.isLocked?.())return
        send.disabled=false
        if(!person?.ok||!person.name){showEntry();return}
        const name=node('strong','',person.name)
        name.dir='auto'
        recipient.replaceChildren(illustration(person),name,node('small','',invitation))
      }
      const update=()=>{
        showEntry()
        current.lookup=null
        field.removeAttribute('aria-invalid')
        if(status?.classList.contains('nsx-error'))message('')
        if(/^(?:neko1-|neko-pocket:\/\/(?:pair|device)\/)/i.test(field.value.trim())){
          field.value='';setError(warning)
        }
        send.disabled=!field.value.trim()
        current.prefill=field.value
        current.review=sharePath.test(field.value.trim())
        if(current.review)review()
      }
      field.oninput=update
      const submit=()=>{
        if(send.disabled)return
        const value=parseFriend(field.value)
        if(!value){setError(warning);return}
        if(ownID()===value){setError(errorText({error:'self'}));return}
        if(!api.isLinked()){account(value);return}
        const page=view
        work(async()=>{
          const result=await request({op:'request',code:value})
          if(!result)return
          if(!result.ok){
            if(page!==view)return
            if(result.error==='conflict')message(tr('Ya son amigos o hay una solicitud pendiente. Revisa Actividad.',
              'Already friends or a request is pending. Check Activity.'),true)
            else {showEntry();setError(errorText(result))}
            return
          }
          apply(result)
          if(page===view){
            stack=[];go({tab:'inbox'},true)
            message(tr('Solicitud enviada. Espera a que tu amigo la acepte.','Request sent. Your friend needs to accept it.'))
          }
        })
      }
      field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)submit()})
      const scan=api.scanQR&&mini(tr('Leer un QR','Read a QR code'),'code',async()=>{
        try{
          const value=await api.scanQR()
          if(value&&field.isConnected){
            const id=parseFriend(value)
            if(!id){setError(warning);return}
            field.value=sharePath.test(value.trim())?value.trim():displayID(id)
            update();field.focus()
          }
        }catch{if(field.isConnected)setError(tr('No se leyó el QR. Escribe el ID o pega el enlace.','Couldn’t read the QR. Enter an ID or paste a link.'))}
      })
      const inputRow=div('inputRow',field,scan)
      const send=button(linked?tr('Enviar solicitud','Send request'):tr('Conectar y continuar','Connect and continue'),linked?'addFriend':'cloudShelf',submit,'primary')
      send.disabled=!field.value.trim()
      scroller.append(recipient,inputLabel,inputRow,hint,send,edit)
      if(ownID()){
        const share=button(tr('Compartir enlace','Share link'),'share',e=>offerLink(e,ownID(),'share'),'route')
        share.querySelector('span').textContent=tr('Compartir','Share')
        scroller.append(div('own',div('line',heading(tr('Mi ID de amigo','My friend ID')),share),profileID(),desc(previewNote)))
      }
      if(current.review)review()
    }
    async function updateAlerts(op='pushStatus'){
      if(frame?.tab!=='alerts'||!api.isLinked()||api.isLocked?.()||frame.busy)return
      const page=view,state=frame
      state.busy=op
      if(op!=='pushStatus'){message('');paint(true)}
      const result=await request({op})
      if(!result||page!==view||state!==frame||api.isLocked?.())return
      state.busy=null
      state.checkedAt=Date.now()
      if(!result.ok){
        state.error=result.error==='unavailable'?tr('Los avisos no están disponibles ahora.','Room alerts are unavailable right now.'):errorText(result)
        paint(true)
        return
      }
      const {code,expiresAt,count}=result
      const previous=state.count,changed=state.error||state.enabled!==result.enabled||state.pending!==result.pending||previous!==count
      state.error=''
      if(Number.isInteger(count)&&count>=0)state.count=count
      if(typeof result.enabled==='boolean')state.enabled=result.enabled
      if(typeof result.pending==='boolean')state.pending=result.pending
      if(!state.pending&&!state.count)state.confirm=false
      if(op==='pushPair'){
        if(!/^[A-Z0-9]{12}$/.test(code)||!Number.isSafeInteger(expiresAt)||expiresAt<=Date.now()){
          state.error=tr('No se recibió un código válido.','No valid code was received.')
        }else{
          state.code=code
          state.pending=true
          state.expiresAt=expiresAt
          clearTimeout(alertTimer)
          alertTimer=setTimeout(()=>{
            if(page!==view||frame?.tab!=='alerts')return
            delete frame.code
            frame.pending=false
            frame.confirm=false
            paint(true)
            message(tr('El código venció. Puedes crear otro.','The code expired. You can create another.'))
          },Math.min(expiresAt-Date.now(),600000))
        }
      }else if(op==='pushRevoke'||state.code&&result.pending===false){
        clearTimeout(alertTimer)
        delete state.code
        state.confirm=false
        paint(true)
        if(op==='pushRevoke')message(tr('Avisos desactivados en todos los dispositivos.','Alerts turned off on all devices.'))
        else if(count>previous)message(tr('Dispositivo conectado.','Device connected.'))
        return
      }
      if(changed||op!=='pushStatus')paint(true)
    }
    function alerts(){
      const state=frame,phone=!!globalThis.nekoPhone
      const current=()=>active()&&state===frame&&api.isLinked()&&!api.isLocked?.()&&profile===api.profile()
      scroller.append(div('intro',illustration(null,'duoHug'),
        info(tr('Invitaciones para ','Invitations for ')+api.profileName(),
          tr('Recibe un aviso aunque Neko esté cerrado. Los avisos no incluyen nombres ni títulos.',
             'Get notified even when Neko is closed. Alerts never show names or titles.'))))
      if(state.error)scroller.append(desc(state.error))
      if(!state.checkedAt&&!Number.isInteger(state.count)){
        scroller.append(desc(tr('Consultando dispositivos…','Checking devices…')))
        if(!state.busy)queueMicrotask(()=>{if(current())updateAlerts()})
        return
      }
      const action=(label,glyph,fn,style='action')=>{
        const b=button(label,glyph,()=>{if(current()&&!state.busy)fn()},style)
        b.disabled=!!state.busy
        return b
      }
      if(!Number.isInteger(state.count)){
        scroller.append(action(tr('Reintentar','Retry'),'refresh',()=>updateAlerts()))
        return
      }
      if(state.confirm){
        scroller.append(heading(tr('¿Desactivar todos los avisos de sala?','Turn off all room alerts?')),
          desc(tr('Este perfil dejará de enviar avisos a todos sus dispositivos. Se anularán los códigos pendientes.',
             'This profile will stop sending alerts to all devices. Pending codes will expire.')),
          strip(action(tr('Cancelar','Cancel'),'close',()=>{state.confirm=false;paint(true)}),
            action(tr('Desactivar todos','Turn off all'),'bell',()=>updateAlerts('pushRevoke'),'danger')))
        return
      }
      if(state.enabled===false)scroller.append(desc(tr('Los avisos no están disponibles ahora.','Room alerts are unavailable right now.')))
      else if(!state.error){
        const how=phone?
          tr('En Safari, toca Compartir y Añadir a inicio. Abre el nuevo icono, pega tu código y permite los avisos.',
            'In Safari, tap Share and Add to Home Screen. Open the new icon, paste your code and allow notifications.'):
          tr('Abre la página de avisos en Safari, pega tu código y permite las notificaciones.',
            'Open the alerts page in Safari, paste your code and allow notifications.')
        const output=async method=>{
          const result=await api.roomAlerts(method,method==='copy'?state.code:undefined)
          if(!current())return
          if(method==='copy')message(result.ok?tr('Código copiado.','Code copied.'):
            tr('No se pudo copiar. Revisa el código e inténtalo de nuevo.','Could not copy. Check the code and try again.'),!result.ok)
          else if(!result.ok)message(tr('Abre neko.akadoshingames.co/alerts/ en Safari.','Open neko.akadoshingames.co/alerts/ in Safari.'),true)
        }
        if(state.code){
          const until=new Date(state.expiresAt).toLocaleTimeString(en?'en-US':'es-CO',{hour:'numeric',minute:'2-digit'})
          const code=node('code','alert-code',state.code.match(/.{4}/g).join(' '))
          scroller.append(div('alert-pass',code,desc(tr('Un solo uso · vence a las ','Single use · expires at ')+until)),
            strip(action(tr('Copiar código','Copy code'),'copy',()=>output('copy'),'primary'),
              action(tr('Abrir avisos','Open alerts'),'external',()=>output('open'))),desc(how),
            desc(tr('Úsalo solo en tu dispositivo.','Use it only on your own device.')))
        }else{
          if(state.pending)scroller.append(desc(tr('Ya hay un código pendiente. Crear otro anula el anterior.',
            'A code is pending. Creating another will invalidate it.')))
          scroller.append(desc(how),action(tr('Crear código','Create code'),'code',()=>updateAlerts('pushPair'),'primary'))
        }
      }
      const label=state.count===1?tr('1 dispositivo conectado','1 connected device'):
        state.count+' '+tr('dispositivos conectados','connected devices')
      scroller.append(div('alert-devices',node('strong','',label),
        action(tr('Actualizar','Refresh'),'refresh',()=>updateAlerts())))
      if(state.count||state.pending)scroller.append(action(tr('Desactivar en todos los dispositivos','Turn off on all devices'),'bell',
        ()=>{state.confirm=true;paint(true)},'danger'))
    }
    function inbox(){
      const feed=data.watch||{},viewer=api.watch()
      if(live?.incoming().length||live?.outgoing().length)scroller.append(live.invitations())
      const requests=[...data.requests].sort((a,b)=>Number(a.outgoing)-Number(b.outgoing))
      let previous=null
      for(const p of requests){
        if(p.outgoing!==previous)scroller.append(heading(p.outgoing?tr('Solicitudes enviadas','Sent requests'):tr('Solicitudes de amistad','Friend requests')))
        previous=p.outgoing
        const actions=p.outgoing?[]:[button(tr('Aceptar','Accept'),'check',()=>change('approve',{peer:p.id}),'primary')]
        actions.push(button(p.outgoing?tr('Cancelar','Cancel'):tr('Rechazar','Decline'),'close',()=>change('decline',{peer:p.id})))
        if(!p.outgoing){
          if(frame.blockRequest===p.id){
            actions.splice(0,actions.length,
              button(tr('Cancelar','Cancel'),'close',()=>{frame.blockRequest=null;paint(true)}),
              button(tr('Confirmar bloqueo','Confirm block'),'shield',()=>change('block',{peer:p.id}),'danger'))
          }else actions.push(button(tr('Bloquear','Block'),'shield',()=>{frame.blockRequest=p.id;paint(true)},'danger'))
        }
        const note=frame.blockRequest===p.id?tr('Se rechazará su solicitud y se bloqueará este perfil.','This will decline the request and block this profile.'):
          p.outgoing?tr('Esperando respuesta','Awaiting response'):tr('Quiere ser tu amigo','Wants to be your friend')
        const requestRow=div('entry',avatarRow({...p,name:friendName(p)},note),strip(...actions))
        requestRow.classList.add('nsx-request')
        scroller.append(requestRow)
      }
      if(viewer)for(const key of ['invites','live','pending','recent']){
        const rows=list(feed[key])
        if(!rows.length)continue
        scroller.append(heading(({invites:tr('Salas','Rooms'),live:tr('En curso','In progress'),pending:tr('La vimos juntos','Watched together'),recent:tr('Progreso reciente','Recent progress')})[key]))
        for(const row of rows){
          const header=safe(row.item)?titleRow(row.item,row.name||part(row.item)):info(row.name||tr('Sala','Room'),
            row.lobby?tr('Elijan juntos en la sala','Pick together in the room'):'')
          const handle=async choice=>{close();await viewer[choice](row)}
          scroller.append(div('entry',header,key==='recent'?
            strip(button(tr('Deshacer','Undo'),'history',()=>handle('undo'))):
            strip(button(key==='live'?tr('Volver a la sala','Return to room'):tr('Revisar','Review'),'duo',()=>handle('open'),'primary'),
              key!=='live'&&button(tr('Rechazar','Decline'),'close',()=>handle('decline')))))
        }
      }
      for(const outgoing of [false,true]){
        const rows=outgoing?data.sent:data.inbox
        if(rows.length)scroller.append(heading(outgoing?tr('Enviadas','Sent'):tr('Recibidas','Received')))
        for(const n of rows){
          const p=contact(outgoing?n.to:n.from)
          if(!p)continue
          const item=safe(n.item)?n.item:null
          const fields=[]
          if(n.kind==='sparkInvite'){
            const openRound=()=>{
              const round={day:n.day,round:n.round,format:n.format,invited:true}
              const join=()=>go({tab:'deck',peer:p.id,round})
              if(outgoing)join()
              else change('dismiss',{id:n.id},join)
            }
            const title=tr('Flechazo','Sparks')+' · '+(n.format==='movie'?tr('Películas','Movies'):
              n.format==='series'?tr('Series','Series'):tr('Todo','All'))
            fields.push(button(tr('Abrir ronda','Open round'),'duoHeart',openRound,'primary'),
              button(outgoing?tr('Cancelar','Cancel'):tr('Descartar','Dismiss'),'close',()=>change('dismiss',{id:n.id})))
            scroller.append(div('entry',avatarRow(p,title),strip(...fields)))
            continue
          }
          if(!outgoing){
            if(n.kind==='invite'){
              const label=joinLabel()
              fields.push(button(label,'duo',()=>label===joinLabel()?change('accept',{id:n.id},close):paint(true),'primary'))
            }
            if(item)fields.push(button(tr('Abrir ficha','Details'),'right',()=>detail(item)))
            if(n.kind==='schedule'){
              fields.push(button(tr('Invitar ahora','Invite now'),'duo',()=>{source=item;goWatch(p)}))
            }
            if(n.kind!=='share')fields.push(button(tr('Otra hora','Another time'),'clock',()=>go({tab:'schedule',peer:p.id,item,respond:n.id})))
          }
          fields.push(button(outgoing?tr('Cancelar','Cancel'):tr('Descartar','Dismiss'),'close',()=>change('dismiss',{id:n.id})))
          const sub=n.kind==='schedule'?formatDate(n.at):n.kind==='share'?tr('Ficha de anime','Shared title'):tr('Ver juntos','Watch together')
          scroller.append(div('entry',avatarRow(p,sub),item&&titleRow(item),strip(...fields)))
        }
      }
      if(!scroller.childElementCount)scroller.append(empty('duoSleepy',tr('Estás al día','You’re all caught up'),tr('Aquí aparecen tus invitaciones, fichas y planes.','Your invitations, shared titles and plans appear here.')))
    }
    function schedule(p){
      const input=node('input','field')
      const local=date=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)
      input.type='datetime-local';input.min=local(new Date(Date.now()+60000))
      input.max=local(new Date(Date.now()+89*86400000))
      input.value=local(new Date(Date.now()+3600000))
      input.id='nsx-date'
      const label=node('label','fieldTitle',tr('Fecha y hora local','Local date and time'))
      label.htmlFor=input.id
      const presets=div('times')
      const propose=(date,title)=>{
        const choice=button(title,'',()=>{
          input.value=local(date())
          updateTime()
        },'route')
        presets.append(choice)
      }
      propose(()=>new Date(Date.now()+30*60000),tr('En 30 min','In 30 min'))
      propose(()=>new Date(Date.now()+60*60000),tr('En una hora','In an hour'))
      propose(()=>{const d=new Date();d.setDate(d.getDate()+1);d.setHours(20,0,0,0);return d},tr('Mañana, 8 p. m.','Tomorrow, 8 PM'))
      const when=desc('')
      when.setAttribute('aria-live','polite')
      const updateTime=()=>{
        if(status.classList.contains('nsx-error'))message('')
        const date=new Date(input.value)
        when.textContent=Number.isFinite(+date)?date.toLocaleString(en?'en-US':'es-CO',
          {weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):''
      }
      input.oninput=updateTime
      updateTime()
      labelOnly(input,tr('Hora local','Local time'))
      const item=frame.item===undefined?source:frame.item
      const send=()=>{
        const at=new Date(input.value).getTime()
        if(!Number.isFinite(at)||at<=Date.now()||!input.validity.valid){
          message(tr('Elige una hora futura en los próximos 89 días.','Choose a future time within 89 days.'),true);return
        }
        const body={peer:p.id,at}
        if(safe(item))body.item=metadata(item,true)
        const old=frame.respond
        change('schedule',body,()=>{
          if(old)request({op:'dismiss',id:old}).then(()=>refresh())
          go({tab:'inbox'},true);message(tr('Propuesta enviada.','Proposal sent.'))
        })
      }
      scroller.append(avatarRow(p,item?[item.title,part(item)].filter(Boolean).join(' · '):tr('Plan para dos','Watch together')))
      scroller.append(label,div('date',icon('clock',21),input),presets,when,
        button(tr('Proponer esta hora','Suggest this time'),'clock',send,'primary'))
    }
    function settings(p){
      const peer=p.id
      const toggle=(row,checked)=>{
        row.setAttribute('role','switch')
        row.setAttribute('aria-checked',String(!!checked))
        const mark=div('switch',icon(checked?'check':'remove',14))
        mark.setAttribute('aria-hidden','true')
        row.lastElementChild.replaceWith(mark)
        return row
      }
      const visibility=actionRow(tr('Fijar en mi inicio','Pin to Home'),
        'fullStar',()=>change('pin',{peer,value:!p.pinned}),tr('Acceso rápido a nuestra lista','Quick access to our list'))
      const sound=actionRow(tr('Silenciar invitaciones','Mute invitations'),
        p.muted?'volume':'mute',()=>change('mute',{peer,value:!p.muted}))
      scroller.append(avatarRow(p,p.household?tr('Mi hogar','Household'):tr('Cuenta independiente','Separate account')),
        div('options',toggle(visibility,p.pinned),toggle(sound,p.muted),
          actionRow(tr('Proponer hora','Suggest a time'),'clock',()=>go({tab:'schedule',peer}))))
      const manage=div('options')
      if(!p.household)manage.append(actionRow(tr('Quitar vínculo','Remove connection'),'remove',()=>go({tab:'remove',peer})))
      const block=actionRow(tr('Bloquear','Block'),'shield',()=>go({tab:'remove',peer,block:true}))
      block.classList.add('nsx-critical')
      manage.append(block)
      scroller.append(manage)
    }
    function remove(p){
      const block=frame.block
      scroller.append(avatarRow(p,block?tr('Este perfil no podrá invitarte.','This profile won’t be able to invite you.'):tr('Dejarán de ser amigos.','You will no longer be friends.')),
        desc(tr('Se cancelarán las invitaciones y el acceso a su espacio compartido. El historial personal se conserva.','Invitations and access to your shared space will end. Individual history stays intact.')))
      const cached=lists.get(p.id)
      if(!cached)loadList(p)
      else if(cached.items.length)scroller.append(button(tr('Copiar los títulos a Mi lista','Copy titles to My List'),'addList',()=>work(async()=>{
        await api.save(cached.items.filter(safe).map(r=>metadata(r)))
        message(tr('Copia personal guardada.','Personal copy saved.'))
      })))
      scroller.append(strip(button(tr('Cancelar','Cancel'),'close',back),button(block?tr('Confirmar bloqueo','Confirm block'):tr('Confirmar desvinculación','Confirm removal'),block?'shield':'remove',()=>change(block?'block':'remove',{peer:p.id},()=>{
        stack=[];go({tab:'people'},true)
      }),'danger')))
    }

    async function loadList(p){
      const id=view
      const result=await request({op:'list',peer:p.id})
      if(!result||!active()||id!==view||!contact(p.id))return
      if(!result.ok){message(errorText(result),true);return}
      lists.set(p.id,result)
      paint(true)
    }
    function writeList(p,op,fields,done){
      const page=view
      return work(async()=>{
        const prior=lists.get(p.id)
        const args={op,peer:p.id,...fields}
        if(prior&&op!=='add')args.revision=prior.revision
        const result=await request(args)
        if(!result)return
        if(result.ok){
          lists.set(p.id,result)
          if(page===view){
            if(done)done(result)
            else paint(true)
          }
          setTimeout(()=>refresh(),0)
        }else if(page===view){
          if(result.error==='conflict')await loadList(p)
          if(page===view)message(errorText(result),true)
        }
      })
    }
    function addItem(p,item){
      if(!safe(item))return
      writeList(p,'add',{item:metadata(item)},result=>{
        const row=result.items.find(r=>NekoMatchCatalog.same(item,r))
        const archived=row?.archived
        if(frame.fromLists||frame.tab==='people'||frame.tab==='lists'){
          go({tab:'pair',peer:p.id,filter:archived?'archive':'all',listRequested:true},!!frame.fromLists)
        }else if(frame.tab==='add'){
          const parent=stack[stack.length-1]
          if(parent?.tab==='pair')parent.filter=archived?'archive':'all'
          back()
        }
        else paint(true)
        if(frame.tab==='pair'){
          const entry=row&&[...scroller.querySelectorAll('.nsx-shared')].find(n=>n.dataset.key===row.key)
          entry?.scrollIntoView({block:'nearest'})
        }
        const saved=archived?tr('Ya está archivado. Puedes restaurarlo en Archivo.','Already archived. Restore it in Archive.'):tr('En la lista con ','On your list with ')+friendName(p)
        // A successful write triggers an immediate state refresh. Keep the
        // confirmation in its original view across that repaint only.
        const current=frame
        current.addedNotice=saved
        message(saved)
        setTimeout(()=>{
          delete current.addedNotice
          if(current===frame&&status.textContent===saved)message('')
        },3600)
      })
    }
    function sendTitle(p){
      if(!safe(source))return
      change('share',{peer:p.id,item:metadata(source)},()=>message(tr('Ficha enviada a ','Title sent to ')+p.name))
    }
    function pair(p){
      const peer=p.id,group=lists.get(peer),m=marker(peer)
      const activity=live?.supported()&&live.row(p,true)
      if(activity)scroller.append(activity)
      if(m){
        const resume=button('','',()=>setItem(m.item,{tab:'watch',peer,selected:[peer],seconds:m.seconds}),'resume')
        resume.append(cover(m.item),info(tr('Continuar juntos','Continue together'),[m.item.title,part(m.item),clock(m.seconds)].filter(Boolean).join(' · ')),icon('play',22))
        scroller.append(resume)
      }
      if(!frame.listRequested){
        frame.listRequested=true
        loadList(p)
      }
      if(!group){
        scroller.append(desc(tr('Cargando la lista…','Loading list…')),button(tr('Actualizar','Refresh'),'refresh',()=>loadList(p)))
        return
      }
      const all=group.items.filter(safe)
      const filter=frame.filter||'all'
      const rows=all.filter(r=>filter==='archive'?r.archived:!r.archived&&(filter==='reserved'?r.reserved:filter==='matches'?r.match:true))
      const selected=source&&rows.find(r=>!r.archived&&same(r,source))
      if(source&&!selected&&!rows.some(r=>r.archived&&same(r,source))){
        const inList=all.some(r=>same(r,source)&&!r.archived)
        scroller.append(div('entry',titleRow(source),strip(button(tr('Invitar','Invite'),'duo',()=>goWatch(p),'primary'),
          !inList&&button(tr('Añadir','Add'),'addList',()=>addItem(p,source)),
          button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)))))
      }
      scroller.append(deckLink({peer},Array.isArray(group.sparks)?
        tr('Deslicen en privado y descubran coincidencias.','Swipe privately to find your matches.'):
        tr('Elijan juntos entre los títulos de su lista.','Find matches in your shared list.')))
      const tabs=div('tabs')
      tabs.classList.add('nsx-listFilters')
      tabs.setAttribute('role','group')
      tabs.setAttribute('aria-label',tr('Filtrar lista','Filter list'))
      for(const [key,label] of [['all',tr('Nuestra lista','Our list')],['matches',tr('Ambos','Matches')],['reserved',tr('Reservadas','Reserved')],['archive',tr('Archivo','Archive')]]){
        tabs.append(press(button(label,'',()=>{frame.filter=key;frame.tools='';paint(true)},'tab'),key===filter))
      }
      scroller.append(strip(button(tr('Añadir título','Add title'),'plus',()=>go({tab:'add',peer}),'primary'),
        button(tr('Mika para dos','Mika for two'),'glint',()=>go({tab:'picks',peer})),
        !source&&button(tr('Invitar','Invite'),'duo',()=>goWatch(p))),tabs)
      const note=filter==='reserved'?tr('Neko te avisa antes de seguir sin tu compañía.','Neko reminds you before you continue alone.'):
        tr('Tu voto es privado. Solo se muestran las coincidencias.','Your vote is private. Only matches are revealed.')
      if(filter!=='archive'&&rows.length)scroller.append(div('note',icon(filter==='reserved'?'bookmark':'eyeOff',16),desc(note)))
      if(frame.undo){
        const undo=frame.undo
        scroller.append(div('line',desc(tr('Título retirado','Title removed')),button(tr('Deshacer','Undo'),'history',()=>{
          frame.undo=null
          addItem(p,undo)
        })))
      }
      if(!rows.length)scroller.append(empty('duoSleepy',filter==='matches'?tr('Aún no hay coincidencias','No matches yet'):
        filter==='all'?tr('¿Qué quieren ver?','What do you want to watch?'):tr('Todavía no hay títulos','No titles yet'),
        filter==='all'?tr('Añade títulos aquí o desde sus fichas.','Add titles here or from a title’s details.'):null))
      for(const [index,r] of rows.entries()){
        const modify=(op,value)=>writeList(p,op,{key:r.key,value})
        const title=button('','',()=>detail(r),'person')
        const target=selected===r?source:r
        const caption=info(r.title,subtitle(target))
        if(r.match||r.reserved){
          const flags=div('flags')
          if(r.match)flags.append(div('flag',icon('duoHeart',22),node('span','',tr('¡Coincidencia!','It’s a match!'))))
          if(r.reserved)flags.append(div('flag',icon('bookmark',16),node('span','',tr('Reservada','Reserved'))))
          caption.append(flags)
        }
        title.append(cover(r),caption)
        const more=mini(tr('Opciones de ','Options for ')+r.title,'more',()=>{
          frame.tools=frame.tools===r.key?'':r.key
          paint(true)
        })
        more.setAttribute('aria-expanded',String(frame.tools===r.key))
        const buttons=strip()
        if(!r.archived){
          buttons.append(press(button(r.vote?tr('Mi elección','My pick'):tr('Ver hoy','Watch today'),r.vote?'check':'heart',()=>modify('vote',!r.vote)),r.vote),
            button(tr('Ver juntos','Watch together'),'duo',()=>setItem(target,{tab:'watch',peer,selected:[peer]})))
        }else buttons.append(button(tr('Restaurar','Restore'),'history',()=>modify('archive',false)))
        buttons.append(more)
        const line=div('entry',title,buttons)
        line.classList.add('nsx-shared')
        line.dataset.key=r.key
        if(frame.tools===r.key){
          const extras=strip()
          if(selected===r)extras.append(button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)))
          if(!r.archived){
            extras.append(press(button(r.reserved?tr('Quitar reserva','Remove reservation'):tr('Reservar','Reserve'),'bookmark',()=>modify('reserve',!r.reserved)),r.reserved),
              button(tr('Archivar','Archive'),'folder',()=>modify('archive',true)))
            if(index>0)extras.append(button(tr('Subir','Move up'),'order',()=>writeList(p,'move',{key:r.key,before:rows[index-1].key})))
            if(index<rows.length-1)extras.append(button(tr('Bajar','Move down'),'down',()=>writeList(p,'move',{key:r.key,before:rows[index+2]?.key||null})))
          }
          extras.append(button(tr('Quitar','Remove'),'clear',()=>writeList(p,'drop',{key:r.key},()=>{frame.undo=r;paint(true)}),'danger'))
          line.append(div('tools',desc(r.by?tr('Propuso ','Added by ')+(r.by===peer?p.name:api.profileName()):tr('Flechazo de ambos','Mutual spark')),extras))
        }
        scroller.append(line)
      }
    }
    function picks(p){
      const rows=lists.get(p.id)?.items.filter(safe)||[]
      const genres=[...new Set(rows.filter(r=>!r.archived).flatMap(r=>list(r.genres)))]
      const presence=globalThis.nekoMikaPresence
      const actor=globalThis.NekoAvatars?.mika?.(profileColor(),49,rows.length?'happy':'curious')
      const intro=div('line',actor||portrait({avatar:7,color:4},49),info(tr('¿Qué vemos hoy?','What should we watch?'),tr('Según su lista, reservas y coincidencias.','Based on your shared list, reservations and matches.')))
      scroller.append(intro)
      const controls=div('filters')
      function select(label,field,options){
        const s=node('select','field')
        labelOnly(s,label)
        for(const [id,name] of options){
          const opt=node('option','',name);opt.value=id
          opt.selected=String(id)===String(frame[field]||'');s.append(opt)
        }
        s.onchange=()=>{frame[field]=s.value;paint(true)}
        controls.append(div('select',s,icon('down',15)))
      }
      select(tr('Tiempo disponible','Time available'),'minutes',[['',tr('Sin límite','Any runtime')],...[15,25,45,90,120].map(n=>[n,'≤ '+n+' min'])])
      select(tr('Formato','Format'),'format',[['',tr('Formato','Format')],['series',tr('Series','Shows')],['movie',tr('Películas','Movies')]])
      select(tr('Género','Genre'),'genre',[['',tr('Género','Genre')],...genres.map(g=>[g,genreName(g)])])
      scroller.append(controls)
      const best=tonight(rows,+frame.minutes||0,frame.format,frame.genre)
      if(best.length&&!source&&presence?.allowed()&&mikaPeers().some(person=>person.id===p.id)){
        const plan=button(tr('Armar plan','Plan a session'),'clock',()=>{
          if(!presence.planTogether(p.id,{minutes:+frame.minutes||0,format:frame.format||'',genre:frame.genre||''},close))
            refresh()
        })
        intro.append(plan)
      }
      for(const [i,{item,common}] of best.entries()){
        const why=item.match?tr('Los dos la eligieron','You both picked it'):item.reserved?tr('La reservaron para verla juntos','You saved this to watch together'):
          common?tr('Comparte un género de sus coincidencias · ','A genre you both voted for · ')+genreName(common):tr('En su lista compartida','On your shared list')
        const title=button('','',()=>detail(item),'person')
        const caption=info(item.title,subtitle(item))
        caption.append(div('reason',icon(item.match?'duoHeart':item.reserved?'bookmark':'glint',20),node('span','',why)))
        title.append(cover(item),caption)
        const pick=div('entry',node('strong','number',String(i+1).padStart(2,'0')),title,
          button(tr('Ver juntos','Watch together'),'duo',()=>setItem(item,{tab:'watch',peer:p.id,selected:[p.id]})))
        pick.classList.add('nsx-pick')
        scroller.append(pick)
      }
      if(!best.length)scroller.append(empty('search',tr('No hay opciones con estos filtros','No options with these filters'),tr('Prueba otro tiempo o agrega títulos a su lista.','Try another runtime or add titles to your list.')))
    }
    function deckLink(target,hint){
      const entry=button('','',()=>go({tab:'deck',...target}),'sparkLink')
      const art=div('sparkArt',icon('duoHeart',46),icon('glint',17))
      const description=info(tr('Flechazo','Sparks'),hint)
      description.lastElementChild.id='nsx-sparkHint'
      labelOnly(entry,tr('Flechazo','Sparks'),false)
      entry.setAttribute('aria-describedby','nsx-sparkHint')
      entry.append(art,description,icon('right',20))
      return entry
    }
    // All votes go through the existing per-profile queue. Never send the
    // catalog object, personal history, artwork URLs or local pass decisions.
    async function deckVote(p,item,value){
      const page=view,peer=p.id
      if(waiting||!safe(item)||!contact(peer)||!api.isLinked()||api.isLocked?.())return
      let updated
      await work(async()=>{
        const list=lists.get(peer)
        const row=list?.items.find(r=>NekoMatchCatalog.same(r,item))
        if(!list||row?.archived||item.key&&row?.key!==item.key||!row&&!Array.isArray(list.sparks)){
          message(errorText({error:'conflict'}),true)
          return
        }
        const body=row?{op:'vote',peer,key:row.key,value,revision:list.revision}:
          {op:'spark',peer,item:metadata(item),value}
        const result=await request(body)
        if(!result||!contact(peer))return
        if(result.ok&&Array.isArray(result.items)){
          lists.set(peer,result)
          if(page===view)updated=result
          else if(active()&&frame.peer===peer&&frame.tab==='pair')paint(true)
        }else if(page===view){
          if(result.error==='conflict')await loadList(p)
          if(page===view)message(result.error==='limit'&&!row?
            tr('Revisa tus votos y el espacio de su lista antes de continuar.','Review your picks and your shared list capacity before continuing.'):errorText(result),true)
        }
      })
      return updated
    }
    function deck(p){
      const peer=p?.id,group=lists.get(peer)
      if(peer&&!group){
        if(!frame.listRequested){frame.listRequested=true;loadList(p)}
        scroller.append(button(tr('Actualizar','Refresh'),'refresh',()=>loadList(p)))
        return
      }
      const partner=frame.local&&localProfiles().find(x=>x.id===frame.local)
      if(frame.local&&!partner){scroller.append(desc(missing));return}
      const mine=globalThis.profileBook?.profiles.find(x=>x.id===profile)
      const me=peer?data.me:mine||{name:api.profileName()}
      const state=api.state(),current=frame,page=view
      const select=item=>{
        if(page!==view||!safe(item))return
        if(peer){
          const active=lists.get(peer)?.items.find(r=>r.match&&!r.archived&&NekoMatchCatalog.same(r,item))
          if(!active){message(errorText({error:'conflict'}),true);return}
          setItem(source&&same(active,source)?source:active,{tab:'watch',peer,selected:[peer]})
        }else if(partner)startLocal(partner,item)
        else{
          back()
          if(frame?.tab==='choose')chooseTitle(item)
        }
      }
      current.controller=NekoMatchDeck.mount({
        root,scroller,session:current.session??={},me,partner:p||partner,group,invitation:current.round,
        hasInvite:({format,day,round})=>data.sent.some(n=>n.kind==='sparkInvite'&&n.to===peer&&
          n.format===format&&n.day===day&&n.round===round),
        invite:async({format,day,round})=>{
          let delivered=false
          await change('sparkInvite',{peer,format,day,round},()=>{delivered=true})
          return delivered
        },
        catalog:globalThis.NekoExplore?.index()||[],blocked:list(state.dislikes),avoid:list(state.avoidGenres),
        safe,poster:api.poster,portrait,icon,tr,genreName,solo,runtime,select,
        vote:(item,value)=>deckVote(p,item,value),
        onAdd:()=>go({tab:'add',peer}),exit:back,
        valid:()=>active()&&page===view&&current===frame&&profile===api.profile()
      })
    }
    function chooseTitle(r,p){
      if(!safe(r))return
      if(frame.onPick){
        const pick=frame.onPick
        close()
        pick(r)
        return
      }
      if(frame.tab==='add'){addItem(p,r);return}
      if(frame.local){
        const companion=localProfiles().find(x=>x.id===frame.local)
        if(companion)startLocal(companion,r)
        return
      }
      source=r
      back()
    }
    function picker(p){
      const adding=frame.tab==='add'
      const chosen=r=>chooseTitle(r,p)
      if(adding&&p)scroller.append(div('recipientHint',portrait(p,40),info(
        tr('Con ','With ')+friendName(p),tr('El título que elijas se guardará para ambos.','The title you choose will be saved for both of you.'))))
      if(frame.onPick)scroller.append(heading(frame.suggest?
        tr('Elige un título para proponerlo en la sala.','Pick a title to suggest to the room.'):
        tr('Toda la sala empezará el vídeo contigo.','The room will start this video with you.')))
      if(!adding&&!frame.suggest){
        const hint=p?tr('Descubre qué ver con ','Find a match with ')+friendName(p):
          frame.local?tr('Pásense el dispositivo y elijan en secreto.','Pass the device and pick in secret.'):
          tr('Desliza hasta encontrar qué ver.','Swipe to pick a title.')
        scroller.append(deckLink({peer:p?.id,local:frame.local},hint))
      }
      const search=node('input','field')
      search.type='search';search.maxLength=120;search.placeholder=tr('Buscar en el catálogo','Search catalog')
      labelOnly(search,search.placeholder)
      const results=div('results')
      const state=api.state()
      const candidates=[source,frame.onPick?null:api.playing(),...list(state.saved),...(state.remember===false?[]:list(state.history).slice(0,25))].filter(safe)
      const render=()=>{
        const query=normalize(search.value)
        const recommend=(adding||frame.suggest)&&!query&&!candidates.length
        const pool=query||recommend?[...candidates,...(globalThis.NekoExplore?.index()||[])]:candidates
        const keys=new Set(),rows=[]
        for(const r of pool){
          if(query&&![r.title,...list(r.aliases)].some(t=>normalize(t).includes(query)))continue
          if(!safe(r)||keys.has(rowKey(r)))continue
          keys.add(rowKey(r));rows.push(r)
          if(rows.length>=24)break
        }
        results.replaceChildren()
        if(!query&&rows.length)results.append(heading(recommend?tr('Del catálogo','From the catalog'):tr('De tu biblioteca','From your library')))
        for(const r of rows){
          const exists=adding&&p&&list(lists.get(p.id)?.items||p.preview).some(i=>!i.archived&&NekoMatchCatalog.same(i,r))
          const choose=button('','',()=>chosen(r),'person')
          choose.append(cover(r),info(r.title,exists?tr('Ya está en la lista','Already saved'):subtitle(r)),icon(exists?'inList':adding?'plus':'right',18))
          if(exists)choose.disabled=true
          if(adding&&!exists)labelOnly(choose,tr('Añadir ','Add ')+r.title,false)
          results.append(choose)
        }
        if(!rows.length)results.append(empty('search',query?tr('Sin resultados','No results'):tr('Busca una serie o película','Look up a show or movie')))
      }
      let timer
      search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(search.isConnected)render()},120)}
      render()
      const searchBox=div('catalogSearch',icon('search',19),search)
      scroller.append(searchBox,results)
      // Only read a full list once its owner is selected. Keep the current
      // search text, focus and keyboard while existing entries are marked.
      if(adding&&p&&!frame.create&&!lists.has(p.id)){
        request({op:'list',peer:p.id}).then(result=>{
          if(!result?.ok||!search.isConnected||!contact(p.id))return
          lists.set(p.id,result)
          render()
        })
      }
      if(matchMedia('(hover:hover) and (pointer:fine)').matches)queueMicrotask(()=>{
        if(search.isConnected&&document.activeElement?.id==='nsx-heading')search.focus({preventScroll:true})
      })
    }
    function goWatch(p){
      if(resumeRoom())return
      if(!source&&safe(api.playing()))source=api.playing()
      go({tab:'watch',peer:p.id,selected:[p.id]})
    }
    function startLocal(profile,item,seconds=0){
      const page=view
      work(async()=>{
        const selected=episode(item.number)?item:await api.resolve(item)
        if(!selected)throw Error()
        if(view!==page)return
        close()
        await api.sofa(selected,profile.id,seconds)
      })
    }
    function watch(p){
      const item=source
      const mode=frame.mode||'remote'
      const ids=(frame.selected||[]).filter(contact)
      const seconds=frame.seconds||0
      const title=item?titleRow(item,[subtitle(item),seconds?tr('Juntos en ','Together at ')+clock(seconds):''].filter(Boolean).join(' · ')):
        div('later',icon('duoHug',48),info(tr('Elijan juntos','Pick together'),
          tr('Invita ahora y decidan qué ver en la sala.','Invite now and decide what to watch in the room.')))
      if(item&&!isLive())title.append(mini(tr('Elegir después','Choose later'),'close',()=>{source=null;frame.seconds=0;paint(true)}))
      const options=div('tabs')
      options.classList.add('nsx-modes')
      options.setAttribute('role','group')
      options.setAttribute('aria-label',tr('Cómo vamos a ver','How to watch'))
      for(const [key,glyph,name] of [['remote','signal',tr('A distancia','Remote')],['sofa','cinema',tr('Una pantalla','One screen')],['group','duo',tr('Grupo','Group')]]){
        if(key==='remote'&&!p)continue
        if(key==='group'&&data.contacts.length<2&&mode!=='group')continue
        options.append(press(button(name,glyph,()=>{frame.mode=key;paint(true)},'tab'),mode===key))
      }
      scroller.append(title)
      if(!item){
        const choose=button(tr('Elegir un título ahora','Pick a title now'),'search',()=>go({tab:'choose'}),'route')
        const last=p&&marker(p.id)
        scroller.append(strip(choose,last&&button(tr('Retomar ','Resume ')+last.item.title+' · '+clock(last.seconds),'history',()=>{
          source=last.item;frame.seconds=last.seconds;paint(true)
        })))
      }else scroller.append(desc(tr('El vídeo esperará a que se unan.','The video will wait for others to join.')))
      scroller.append(options)
      let groupCount,roster
      if(mode==='remote'){
        scroller.append(avatarRow(p,tr('Cada uno con su pantalla y sus subtítulos.','Each of you uses your own screen and subtitles.')))
      }else{
        groupCount=div('guests',icon('viewers',21),node('span','',ids.length+' / 3'))
        groupCount.setAttribute('role','status')
        groupCount.setAttribute('aria-label',tr('Invitados seleccionados','Guests selected'))
        const label=tr('Elige hasta tres personas','Choose up to three guests')
        roster=div('guestsList')
        roster.setAttribute('role','group')
        roster.setAttribute('aria-label',label)
        scroller.append(heading(label),
          desc(mode==='sofa'?tr('Un solo vídeo. Cada persona elige si guarda su avance.','One video. Each viewer chooses whether to save progress.'):
            tr('Cada persona reproduce el vídeo en su dispositivo.','Everyone watches on their own device.')))
        for(const friend of data.contacts){
          const checked=ids.includes(friend.id)
          const b=press(button(friendName(friend),'',()=>{
            frame.selected=checked?ids.filter(id=>id!==friend.id):[...ids,friend.id]
            paint(true)
          },'person'),checked)
          b.prepend(portrait(friend,35))
          b.append(icon(checked?'check':'plus',18))
          b.disabled=!checked&&ids.length>=3
          roster.append(b)
        }
      }
      const direct=mode==='remote'&&p.publicKey
      const privacy=direct?tr('Chat cifrado entre ambos.','End-to-end encrypted chat.'):
        tr('Los mensajes temporales pasan por el servidor de Neko.','Temporary messages go through Neko’s server.')
      const submit=button(mode==='remote'?tr('Invitar a ','Invite ')+p.name:tr('Crear sala','Create room'),'duo',()=>{
        const page=view
        work(async()=>{
          const peers=mode==='remote'?[p.id]:ids.filter(contact)
          if(!peers.length){message(tr('Elige al menos un perfil.','Select at least one profile.'),true);return}
          const resolved=item&&!episode(item.number)?await api.resolve(item):item
          if(page!==view)return
          if(item&&(!safe(resolved)||!episode(resolved.number))){message(missing,true);return}
          if(direct){
            if(api.stageRoom?.(resolved,seconds)===false){message(conflict,true);return}
            const response=await request({op:'invite',peer:p.id,publicKey:p.publicKey})
            if(!response?.ok){
              api.clearStage?.()
              if(response&&page===view)message(errorText(response),true)
              return
            }
            apply(response)
            if(page===view)close()
            api.notice(response.merged?tr('Se invitaron a la vez. Ya comparten sala.','You invited each other. You’re in one room.'):
              tr('Invitación enviada a ','Invitation sent to ')+p.name)
            setTimeout(()=>refresh(),0)
          }else{
            close()
            const roomItem=resolved?metadata(resolved,true):null
            if(roomItem)for(const key of ['prev','next'])if(episode(resolved[key]))roomItem[key]=String(resolved[key])
            await api.watch().start(mode==='remote'?'group':mode,peers,roomItem,seconds)
          }
        })
      },'primary')
      submit.disabled=mode!=='remote'&&!ids.length
      const note=div('note',icon(direct?'shield':'info',16),desc(privacy))
      if(groupCount){
        scroller.append(note,roster)
        root.append(div('groupConfirm',groupCount,submit))
        return
      }
      const footer=div('inviteActions',note,submit)
      scroller.append(footer)
      if(item&&mode==='remote'&&p){
        const matched=list(api.state().history).find(r=>same(r,item)&&(!item.number||String(item.number)===String(r.number))&&r.duration>0)
        const seen=api.state().remember!==false&&matched
        const receipt=seen&&button(tr('La vimos juntos','We watched it together'),'history',()=>{
          close();api.watch().retrospective(p.id,metadata(seen,true),seen.seconds,seen.duration)
        })
        footer.append(strip(button(tr('Proponer hora','Suggest a time'),'clock',()=>go({tab:'schedule',peer:p.id,item}),'route'),receipt))
      }
    }
    return {
      open,start,changed,home,refresh,renderCall,back,close,isOpen:active,reserved,mikaPeers,mikaPicks,mikaInvite,mikaSave,hasPeer:id=>!!contact(id),
      canPublish:item=>!!live&&safe(item)&&!item.blocked,
      activityChanged:()=>live?.activityChanged(),
      share:item=>{if(safe(item))open(item,{tab:'people'})}
    }
  }
  globalThis.NekoSocial=connect
  if(typeof module!=='undefined'&&module.exports)module.exports={shareable,metadata,tonight,connect,parseFriend,displayID,friendLink}
})()
