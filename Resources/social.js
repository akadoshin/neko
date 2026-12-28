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
  function labelOnly(n,title){
    n.title=title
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
  function tonight(items,budget,format,genre){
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
      .sort((a,b)=>b.weight-a.weight).slice(0,3)
  }

  function connect(api){
    const {icon,en}=api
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
      if(title)labelOnly(b,title)
      b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();action(e)})
      return b
    }
    const mini=(title,glyph,action)=>button(title,glyph,action,'mini',false)
    const press=(b,value)=>{b.setAttribute('aria-pressed',String(value));return b}
    const portrait=(p,size=42)=>globalThis.NekoAvatars?.draw(p?.avatar,p?.color??p?.avatar,size)||icon('user',size)
    const desc=value=>node('p','desc',value)
    const heading=value=>node('h3','section',value)
    const info=(title,sub)=>div('info',node('strong','',title),sub&&node('small','',sub))
    const strip=(...buttons)=>div('buttons',...buttons)
    const empty=(glyph,title,sub)=>div('empty',icon(glyph,44),node('strong','',title),sub&&desc(sub))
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
    const account=()=>{close();api.account()}
    const detail=item=>{close();api.detail(item)}
    const inactive=()=>({contacts:[],blocked:[],requests:[],sent:[],inbox:[],watch:{}})
    const missing=tr('No se encontró esa edición. Abre su ficha y elige un episodio.','Could not find that edition. Open its details and choose an episode.')
    const offline=tr('No se pudo conectar. Conservamos la última vista.','Could not connect. Showing the last update.')
    let data=inactive(),loaded=false,root=null,scroller=null,status=null,homeNode=null,banner=null,seen=''
    let scope=0,view=0,profile='',pollTimer,expiryTimer,code=null,stack=[],frame=null
    let waiting=false,fault='',queue=Promise.resolve(),started=false,source=null
    const lists=new Map()
    const contact=id=>data.contacts.find(x=>x.id===id)
    const marker=id=>[contact(id)?.marker,...list(data.watch?.markers).filter(x=>x.peer===id)]
      .filter(x=>x&&safe(x.item)).sort((a,b)=>(b.at||0)-(a.at||0))[0]
    const who=id=>contact(id)?.name||tr('Otro perfil','Another profile')
    const active=()=>!!root?.open
    function message(value,bad=false){
      if(!active()){api.notice(value);return}
      status.classList.toggle('nsx-error',bad)
      status.hidden=!value
      status.textContent=value
    }
    const errorText=result=>{
      switch(result.error||result.code){
        case 'conflict':return tr('La lista cambió en otro dispositivo. Actualizamos la vista, vuelve a intentarlo.','Another device changed this list. We refreshed it. Try again.')
        case 'expired':case 'not_found':case 'invalid_code':return tr('El código o la invitación ya no está disponible. Pide otro.','This code or invitation is unavailable. Ask for another one.')
        case 'blocked':case 'muted':case 'forbidden':case 'unavailable':return tr('Ese perfil no está disponible para esta acción.','This profile is unavailable for that action.')
        case 'rate':case 'rate_limited':return tr('Demasiadas acciones seguidas. Espera un momento.','Too many actions in a row. Please wait a moment.')
        case 'limit':case 'full':return tr('Se alcanzó el límite. Quita una entrada para continuar.','Limit reached. Remove an entry to continue.')
        case 'missing':case 'unauthorized':return tr('Vuelve a conectar tu cuenta desde este perfil.','Reconnect your account from this profile.')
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
      if(code&&list(next.requests).some(r=>!r.outgoing&&!data.requests.some(x=>x.id===r.id)))code=null
      data={...inactive(),...next}
      loaded=true
      fault=''
      const ids=new Set(data.contacts.map(p=>p.id))
      for(const id of lists.keys())if(!ids.has(id))lists.delete(id)
      api.verifyPeer?.(data.contacts)
      api.watch()?.inbox?.(data.watch||{},data)
      refreshBadge()
      renderHome()
    }
    function pollLater(){
      clearTimeout(pollTimer)
      if(started&&!document.hidden)pollTimer=setTimeout(()=>refresh(false),active()?5500:16000)
    }
    async function refresh(force=true){
      const id=scope
      clearTimeout(pollTimer)
      if(!api.isLinked()||document.hidden&&!force){
        if(loaded&&!api.isLinked())changed()
        else pollLater()
        return
      }
      if(waiting){pollLater();return}
      const page=view
      const previous=loaded,hadCode=!!code
      const response=await request({op:'state',...(!force&&data.version!=null?{version:data.version}:{})})
      if(!response||id!==scope)return
      if(!response.ok&&['unauthorized','missing','revoked'].includes(response.error)){
        data=inactive();lists.clear();loaded=false;code=null;api.verifyPeer?.([])
        banner?.remove();renderHome();refreshBadge()
        if(active()){frame={tab:'people'};stack=[];source=null}
      }
      if(!response.ok)fault=errorText(response)
      else if(!response.unchanged)apply(response)
      else fault=''
      if(active()&&view===page&&!waiting){
        if(frame.peer&&!contact(frame.peer)&&loaded){
          frame={tab:'people'};stack=[];paint()
        }else if(!previous||['people','inbox'].includes(frame.tab)){
          if(!response.unchanged||fault)paint(true)
        }else if(frame.tab==='code'&&hadCode&&!code){
          go({tab:'inbox'},true)
        }else if(['pair','picks'].includes(frame.tab)&&!response.unchanged){
          const before=lists.get(frame.peer)
          const row=await request({op:'list',peer:frame.peer})
          if(id!==scope||!row)return
          if(row.ok&&Array.isArray(row.items)&&(!before||before.revision!==row.revision||frame.tab==='pair')){
            lists.set(frame.peer,row)
            if(active()&&page===view&&!waiting)paint(true)
          }else if(!row.ok)message(errorText(row),true)
        }
      }
      if(id===scope)pollLater()
    }
    function start(){
      if(started)return
      started=true;profile=api.profile()
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)clearTimeout(pollTimer)
        else refresh()
      })
      window.addEventListener('online',()=>refresh())
      window.addEventListener('pagehide',()=>clearTimeout(pollTimer))
      refresh()
    }
    function changed(){
      scope++
      waiting=false
      close()
      profile=api.profile()
      data=inactive();lists.clear();loaded=false;fault='';seen='';code=null
      banner?.remove();banner=null
      api.watch()?.inbox?.({},data)
      renderHome()
      refreshBadge()
      if(started)refresh()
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
        if(!result.ok){if(page===view)message(errorText(result),true);return}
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
      clearTimeout(expiryTimer)
      const old=root
      root=null;frame=null;stack=[];source=null
      old.close();old.remove()
      pollLater()
      return true
    }
    function back(){
      if(!active())return false
      if(!stack.length)return close()
      frame=stack.pop();view++
      paint()
      return true
    }
    function go(next,replace=false){
      if(!active())return
      if(!replace&&frame)stack.push(frame)
      frame=next;view++
      paint()
    }
    function open(item=api.playing(),target={tab:'people'}){
      if(active())close()
      if(!started)start()
      if(profile!==api.profile())changed()
      source=safe(item)?item:null
      root=node('dialog','social')
      root.setAttribute('aria-labelledby','nsx-heading')
      root.addEventListener('cancel',e=>{e.preventDefault();back()})
      root.addEventListener('keydown',e=>e.stopPropagation())
      root.addEventListener('click',e=>{
        if(e.target!==root)return
        const r=root.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
      })
      document.body.append(root)
      root.showModal()
      go(target)
      banner?.remove()
      if(api.isLinked())refresh()
      else pollLater()
    }
    const count=()=>data.requests.filter(r=>!r.outgoing).length+data.inbox.length+list(data.watch?.invites).length+list(data.watch?.pending).length
    function refreshBadge(){
      const pending=count()
      for(const b of document.querySelectorAll('[data-social-open]')){
        if(pending)b.dataset.socialCount=String(pending)
        else delete b.dataset.socialCount
      }
      const next=data.inbox.find(n=>n.kind==='invite')||data.inbox[0]||data.requests.find(x=>!x.outgoing)
      if(!next||active()||document.hidden||next.id===seen){
        if(!next||active())banner?.remove()
        return
      }
      banner?.remove()
      seen=next.id
      const info=next.kind==='invite'?tr('Invitación de ','Invitation from ')+who(next.from):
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

    function paint(keep=false){
      if(!root)return
      clearTimeout(expiryTimer)
      const scroll=keep?scroller?.scrollTop:0
      const focus=keep&&root.contains(document.activeElement)?document.activeElement?.getAttribute('aria-label'):null
      const {tab,peer}=frame,p=contact(peer)
      const title={
        people:tr('Personas','People'),inbox:tr('Actividad','Activity'),code:tr('Añadir a alguien','Add a friend'),
        pair:p?.name,settings:p?.name,remove:p?.name,watch:tr('Ver juntos','Watch together'),
        add:tr('Añadir a nuestra lista','Add to our list'),schedule:tr('Proponer hora','Suggest a time'),
        picks:tr('Mika para dos','Mika for two'),choose:tr('Elegir título','Choose a title')
      }[tab]
      const h=node('h2','',title||tr('Personas','People'))
      h.id='nsx-heading'
      const head=div('head')
      if(stack.length)head.append(mini(tr('Volver','Back'),'right',back))
      else head.append(icon('duo',45))
      if(p&&['pair','settings','remove'].includes(tab))head.append(portrait(p,36))
      head.append(h)
      if(tab==='pair')head.append(mini(tr('Opciones de esta persona','Contact options'),'gear',()=>go({tab:'settings',peer})))
      if(tab==='people'&&api.isLinked())head.append(mini(tr('Añadir a alguien','Add a friend'),'plus',()=>go({tab:'code'})))
      head.append(mini(tr('Cerrar','Close'),'close',close))
      root.classList.toggle('nsx-child',!!stack.length)
      scroller=div('scroll')
      status=node('div','status')
      status.hidden=true
      status.setAttribute('role','status')
      root.replaceChildren(head)
      if(['people','inbox'].includes(tab)&&api.isLinked()){
        const tabs=div('tabs')
        for(const [id,text,glyph] of [['people',tr('Personas','People'),'user'],['inbox',tr('Actividad','Activity')+(count()?' · '+count():''),'clock']]){
          tabs.append(press(button(text,glyph,()=>go({tab:id},true),'tab'),tab===id))
        }
        tabs.append(mini(tr('Actualizar','Refresh'),'refresh',()=>refresh()))
        root.append(tabs)
      }
      root.append(status,scroller)
      if(fault&&api.isLinked())scroller.append(div('line',desc(fault),button(tr('Reintentar','Retry'),'refresh',()=>refresh())))
      if(peer&&!p)scroller.append(empty('user',tr('El vínculo ya no está disponible.','This link is no longer available.')))
      else switch(tab){
        case 'people':people();break
        case 'inbox':inbox();break
        case 'code':codes();break
        case 'pair':pair(p);break
        case 'settings':settings(p);break
        case 'remove':remove(p);break
        case 'watch':watch(p);break
        case 'schedule':schedule(p);break
        case 'choose':case 'add':picker(p);break
        case 'picks':picks(p);break
      }
      scroller.scrollTop=scroll||0
      if(root.open){
        const found=focus&&[...root.querySelectorAll('[aria-label]')].find(n=>n.getAttribute('aria-label')===focus)
        if(found)found.focus({preventScroll:true})
        else if(!keep){
          h.tabIndex=-1
          h.focus({preventScroll:true})
        }
      }
    }
    function setItem(item,next){
      source=item
      go(next)
    }
    function people(){
      const local=localProfiles(),linked=api.isLinked()
      if(source){
        scroller.append(div('selected',titleRow(source),mini(tr('Cambiar título','Change title'),'shuffle',()=>go({tab:'choose'}))))
      }else scroller.append(button(tr('Elegir qué ver','Choose a title'),'search',()=>go({tab:'choose'}),'search'))
      if(local.length){
        const box=node('details','local')
        box.open=!data.contacts.length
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
            box.open=true
            const resume=button('','',()=>startLocal(p,m.item,m.seconds),'resume')
            resume.append(cover(m.item),info(tr('Continuar con ','Continue with ')+p.name,
              [m.item.title,part(m.item),clock(m.seconds)].filter(Boolean).join(' · ')),icon('play',20))
            box.append(resume)
          }
        }
        if(frame.localOpen!=null)box.open=frame.localOpen
        box.ontoggle=()=>{if(box.isConnected&&frame?.tab==='people')frame.localOpen=box.open}
        scroller.append(box)
      }
      const live=linked&&source&&api.quick&&api.playing()
      const quick=live&&same(live,source)&&(!source.number||String(source.number)===String(live.number))&&
        data.contacts.some(c=>c.household)&&button(tr('Invitar al hogar','Invite household'),'duo',()=>{close();api.quick()})
      const group=linked&&data.contacts.length>1&&button(tr('Crear grupo','Create a group'),'duo',
        ()=>source?go({tab:'watch',mode:'group',selected:[]}):go({tab:'choose',group:true}))
      if(quick||group||api.temporary||api.canUndo?.()){
        const temp=api.temporary&&button(tr('Sala temporal','Temporary room'),'signal',()=>{close();api.temporary()})
        const undo=api.canUndo?.()&&button(tr('Deshacer último registro','Undo last record'),'history',()=>{close();api.undoLast?.()})
        scroller.append(strip(quick,group,temp,undo))
      }
      if(!linked){
        scroller.append(empty('duoHug',tr('Conecta tu perfil','Connect your profile'),tr('Invita a personas de tu hogar y de otras cuentas. Mantén privada tu clave.','Invite people from your household and other accounts. Keep your recovery key private.')),
          button(tr('Cuenta y sincronización','Account and sync'),'platforms',account,'primary'))
        return
      }
      if(!loaded&&!fault){scroller.append(desc(tr('Buscando perfiles…','Finding profiles…')));return}
      const contacts=[...data.contacts].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name))
      if(!contacts.length&&loaded)scroller.append(empty('duo',tr('Tu próxima noche de anime','Your next anime night'),tr('Conecta ambos perfiles en Neko o intercambia un código de un solo uso. Cada persona conserva su historial.','Open Neko on both profiles or exchange a one-time code. Everyone keeps their own history.')))
      for(const p of contacts){
        const m=marker(p.id)
        const top=button('','',()=>go({tab:'pair',peer:p.id}),'person')
        const sub=[p.household?tr('Mi hogar','Household'):tr('Amistad','Friend'),p.muted?tr('En silencio','Muted'):''].filter(Boolean).join(' · ')
        top.append(portrait(p,46),info(p.name,m?m.item.title+' · '+clock(m.seconds):sub))
        labelOnly(top,tr('Nuestra lista con ','Our list with ')+p.name)
        const pin=press(mini((p.pinned?tr('Desfijar a ','Unpin '):tr('Fijar a ','Pin '))+p.name,'fullStar',()=>change('pin',{peer:p.id,value:!p.pinned})),p.pinned)
        const invite=button(source?tr('Invitar','Invite'):tr('Ver juntos','Watch'),'duo',()=>goWatch(p),'action')
        invite.setAttribute('aria-label',tr('Invitar a ','Invite ')+p.name)
        const row=div('line',top,pin,invite)
        const body=div('entry',row)
        if(source){
          const inList=list(p.preview).some(i=>same(i,source))||list(lists.get(p.id)?.items).some(i=>!i.archived&&same(i,source))
          body.append(strip(button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)),
            button(inList?tr('Nuestra lista','Our list'):tr('Añadir a la lista','Add to our list'),inList?'inList':'addList',()=>inList?go({tab:'pair',peer:p.id}):addItem(p,source))))
        }
        scroller.append(body)
      }
      scroller.append(button(tr('Añadir a alguien','Add a friend'),'plus',()=>go({tab:'code'}),'action'))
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
    function codes(){
      const field=node('input','field')
      field.type='text';field.autocomplete='off';field.spellcheck=false;field.maxLength=80
      field.placeholder=tr('Código de amistad','Friend code')
      field.value=frame.prefill||''
      field.oninput=()=>{frame.prefill=field.value}
      labelOnly(field,field.placeholder)
      const submit=()=>{
        const value=field.value.trim().replace(/^neko-pocket:\/\/friend\//i,'').toUpperCase().replace(/[\s-]/g,'')
        if(!/^[0-9A-F]{32}$/.test(value)){
          message(tr('Escribe el código de amistad de 32 caracteres. Nunca uses tu clave de cuenta.','Enter the 32-character friend code. Never enter your account key.'),true)
          return
        }
        change('request',{code:value},()=>{go({tab:'inbox'},true);message(tr('Solicitud enviada. La otra persona debe aceptarla.','Request sent. The other person must approve it.'))})
      }
      field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)submit()})
      scroller.append(heading(tr('Tengo un código','I have a code')),field,
        strip(button(tr('Enviar solicitud','Send request'),'right',submit,'primary'),
          api.scanQR&&button(tr('Escanear QR','Scan QR'),'fullscreen',async()=>{
            try{const value=await api.scanQR();if(value&&field.isConnected){field.value=value;field.focus()}}
            catch{message(tr('Usa el código escrito.','Use the written code instead.'),true)}
          })),heading(tr('Invitar desde mi perfil','Invite from my profile')),
        desc(tr('Comparte este código en privado. Revisa el nombre en Actividad antes de aceptar.','Share the code privately. Check the name in Activity before approving.')))
      if(code&&code.expiresAt>Date.now()){
        const current=code
        const input=node('input','field');input.readOnly=true;input.value=current.code
        labelOnly(input,tr('Tu código de un uso','Your one-time code'))
        input.onclick=()=>input.select()
        const qr=div('qr')
        scroller.append(qr,div('line',input,button(tr('Copiar','Copy'),'list',async()=>{
          input.select()
          try{
            if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(current.code)
            else if(!document.execCommand('copy'))throw Error()
            message(tr('Código copiado.','Code copied.'))
          }catch{message(tr('Selecciona el código y pulsa Copiar.','Select the code and choose Copy.'))}
        })),button(tr('Copiar enlace','Copy link'),'external',async()=>{
          const link='neko-pocket://friend/'+current.code
          try{
            if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(link)
            else{
              input.value=link;input.select()
              if(!document.execCommand('copy'))throw Error()
            }
            message(tr('Enlace copiado.','Link copied.'))
          }catch{input.value=link;input.select();return}
          input.value=current.code
        }),desc(tr('Un solo uso · Vence el ','Single use · Expires ')+formatDate(current.expiresAt)))
        Promise.resolve().then(()=>api.showQR?.(current.code,qr)).catch(()=>qr.remove())
        expiryTimer=setTimeout(()=>{if(active()&&frame.tab==='code')paint()},Math.max(1,current.expiresAt-Date.now()+100))
      }
      scroller.append(button(code&&code.expiresAt>Date.now()?tr('Reemplazar código','Replace code'):tr('Crear mi código','Create my code'),'plus',()=>change('code',{},r=>{code=r;paint(true)})))
    }
    function inbox(){
      const feed=data.watch||{},viewer=api.watch()
      if(data.requests.length)scroller.append(heading(tr('Solicitudes','Requests')))
      for(const p of data.requests){
        const actions=p.outgoing?[]:[button(tr('Aceptar','Accept'),'check',()=>change('approve',{peer:p.id}),'primary')]
        actions.push(button(p.outgoing?tr('Cancelar','Cancel'):tr('Rechazar','Decline'),'close',()=>change('decline',{peer:p.id})))
        if(!p.outgoing)actions.push(button(tr('Bloquear','Block'),'shield',()=>change('block',{peer:p.id})))
        scroller.append(div('entry',avatarRow(p,p.outgoing?tr('Esperando respuesta','Awaiting response'):tr('Quiere conectar','Wants to connect')),strip(...actions)))
      }
      if(viewer)for(const key of ['invites','live','pending','recent']){
        const rows=list(feed[key])
        if(!rows.length)continue
        scroller.append(heading(({invites:tr('Salas','Rooms'),live:tr('En curso','In progress'),pending:tr('La vimos juntos','Watched together'),recent:tr('Progreso reciente','Recent progress')})[key]))
        for(const row of rows){
          const header=safe(row.item)?titleRow(row.item,row.name||part(row.item)):info(row.name||tr('Sala','Room'))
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
          if(!outgoing){
            if(n.kind==='invite')fields.push(button(api.playing()?tr('Cambiar y unirme','Switch and join'):tr('Unirme','Join'),'duo',
              ()=>change('accept',{id:n.id},close),'primary'))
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
      scroller.append(avatarRow(p,tr('Tu hora local','Your local time')))
      if(item)scroller.append(titleRow(item))
      scroller.append(input,button(tr('Proponer esta hora','Suggest this time'),'clock',send,'primary'))
    }
    function settings(p){
      const peer=p.id
      scroller.append(avatarRow(p,p.household?tr('Mi hogar','Household'):tr('Cuenta independiente','Separate account')),
        press(button(p.pinned?tr('Quitar de mi inicio','Unpin from Home'):tr('Fijar en mi inicio','Pin to Home'),'fullStar',()=>change('pin',{peer,value:!p.pinned})),p.pinned),
        press(button(p.muted?tr('Recibir invitaciones','Allow invitations'):tr('Silenciar invitaciones','Mute invitations'),'mute',()=>change('mute',{peer,value:!p.muted})),p.muted),
        button(tr('Proponer hora','Suggest a time'),'clock',()=>go({tab:'schedule',peer})))
      if(!p.household)scroller.append(button(tr('Quitar vínculo','Remove connection'),'remove',()=>go({tab:'remove',peer})))
      scroller.append(button(tr('Bloquear','Block'),'shield',()=>go({tab:'remove',peer,block:true}),'danger'))
    }
    function remove(p){
      const block=frame.block
      scroller.append(avatarRow(p),desc(tr('Se cancelarán las invitaciones y el acceso a su espacio compartido. El historial personal se conserva.','Invitations and access to your shared space will end. Individual history stays intact.')))
      const cached=lists.get(p.id)
      if(!cached)loadList(p)
      else if(cached.items.length)scroller.append(button(tr('Copiar los títulos a Mi lista','Copy titles to My List'),'addList',()=>work(async()=>{
        await api.save(cached.items.filter(safe).map(r=>metadata(r)))
        message(tr('Copia personal guardada.','Personal copy saved.'))
      })))
      scroller.append(button(block?tr('Confirmar bloqueo','Confirm block'):tr('Confirmar desvinculación','Confirm removal'),block?'shield':'remove',()=>change(block?'block':'remove',{peer:p.id},()=>{
        stack=[];go({tab:'people'},true)
      }),'danger'))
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
        const archived=result.items.find(r=>r.archived&&same(item,r))
        if(frame.tab==='add')back()
        else if(frame.tab==='people')go({tab:'pair',peer:p.id})
        else paint(true)
        message(archived?tr('Ya está archivado. Puedes restaurarlo en Archivo.','Already archived. Restore it in Archive.'):tr('En la lista con ','On your list with ')+p.name)
      })
    }
    function sendTitle(p){
      if(!safe(source))return
      change('share',{peer:p.id,item:metadata(source)},()=>message(tr('Ficha enviada a ','Title sent to ')+p.name))
    }
    function pair(p){
      const peer=p.id,group=lists.get(peer),m=marker(peer)
      if(source){
        const inList=group?.items.some(r=>same(r,source)&&!r.archived)
        scroller.append(div('entry',titleRow(source),strip(button(tr('Invitar','Invite'),'duo',()=>goWatch(p),'primary'),
          !inList&&button(tr('Añadir','Add'),'addList',()=>addItem(p,source)),
          button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)))))
      }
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
      const tabs=div('tabs')
      for(const [key,label] of [['all',tr('Nuestra lista','Our list')],['matches',tr('Ambos','Matches')],['reserved',tr('Reservadas','Reserved')],['archive',tr('Archivo','Archive')]]){
        tabs.append(press(button(label,'',()=>{frame.filter=key;paint()},'tab'),key===filter))
      }
      scroller.append(strip(button(tr('Añadir título','Add title'),'plus',()=>go({tab:'add',peer}),'primary'),
        button(tr('Mika para dos','Mika for two'),'glint',()=>go({tab:'picks',peer})),
        !source&&button(tr('Invitar','Invite'),'duo',()=>goWatch(p))),tabs)
      const note=filter==='reserved'?tr('Neko te avisa antes de seguir sin tu compañía.','Neko reminds you before you continue alone.'):
        tr('Tu voto es privado. Solo se muestran las coincidencias.','Your vote is private. Only matches are revealed.')
      if(filter!=='archive')scroller.append(desc(note))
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
        title.append(cover(r),info(r.title,[r.match?tr('¡Coincidencia!','It’s a match!'):'',r.reserved?tr('Reservada','Reserved'):'',subtitle(r)].filter(Boolean).join(' · ')))
        const more=mini(tr('Opciones de ','Options for ')+r.title,'more',()=>{
          frame.tools=frame.tools===r.key?'':r.key
          paint(true)
        })
        more.setAttribute('aria-expanded',String(frame.tools===r.key))
        const buttons=strip()
        if(!r.archived){
          buttons.append(press(button(r.vote?tr('Mi elección','My pick'):tr('Ver hoy','Watch today'),r.vote?'check':'heart',()=>modify('vote',!r.vote)),r.vote),
            button(tr('Ver juntos','Watch together'),'duo',()=>setItem(r,{tab:'watch',peer,selected:[peer]})))
        }else buttons.append(button(tr('Restaurar','Restore'),'history',()=>modify('archive',false)))
        buttons.append(more)
        const line=div('entry',title,buttons)
        if(frame.tools===r.key){
          const extras=strip()
          if(!r.archived){
            extras.append(press(button(r.reserved?tr('Quitar reserva','Remove reservation'):tr('Reservar','Reserve'),'bookmark',()=>modify('reserve',!r.reserved)),r.reserved),
              button(tr('Archivar','Archive'),'folder',()=>modify('archive',true)))
            if(index>0)extras.append(button(tr('Subir','Move up'),'order',()=>writeList(p,'move',{key:r.key,before:rows[index-1].key})))
            if(index<rows.length-1)extras.append(button(tr('Bajar','Move down'),'down',()=>writeList(p,'move',{key:r.key,before:rows[index+2]?.key||null})))
          }
          extras.append(button(tr('Quitar','Remove'),'clear',()=>writeList(p,'drop',{key:r.key},()=>{frame.undo=r;paint(true)}),'danger'))
          line.append(desc(tr('Propuso ','Added by ')+(r.by===peer?p.name:api.profileName())),extras)
        }
        scroller.append(line)
      }
    }
    function picks(p){
      const rows=lists.get(p.id)?.items.filter(safe)||[]
      const genres=[...new Set(rows.filter(r=>!r.archived).flatMap(r=>list(r.genres)))]
      scroller.append(div('line',portrait({avatar:7,color:4},49),info(tr('¿Qué vemos hoy?','What should we watch?'),tr('Solo uso su lista, reservas y coincidencias.','I only use your shared list, reservations and matches.'))))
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
      for(const [i,{item,common}] of best.entries()){
        const why=item.match?tr('Los dos la eligieron','You both picked it'):item.reserved?tr('La reservaron para verla juntos','You saved this to watch together'):
          common?tr('Comparte un género de sus coincidencias · ','A genre you both voted for · ')+genreName(common):tr('En su lista compartida','On your shared list')
        const title=button('','',()=>detail(item),'person')
        title.append(cover(item),info(item.title,subtitle(item)))
        scroller.append(div('entry',div('line',node('strong','number',String(i+1).padStart(2,'0')),title),
          desc(why),strip(button(tr('Ver juntos','Watch together'),'duo',()=>setItem(item,{tab:'watch',peer:p.id,selected:[p.id]})))))
      }
      if(!best.length)scroller.append(empty('search',tr('No hay opciones con estos filtros','No options with these filters'),tr('Prueba otro tiempo o agrega títulos a su lista.','Try another runtime or add titles to your list.')))
    }
    function picker(p){
      const adding=frame.tab==='add'
      const chosen=r=>{
        if(adding){addItem(p,r);return}
        if(frame.local){
          const companion=localProfiles().find(x=>x.id===frame.local)
          if(companion)startLocal(companion,r)
          return
        }
        source=r
        if(frame.group)go({tab:'watch',mode:'group',selected:[]},true)
        else if(p)go({tab:'watch',peer:p.id,selected:[p.id]},true)
        else back()
      }
      const search=node('input','field')
      search.type='search';search.maxLength=120;search.placeholder=tr('Buscar en el catálogo','Search catalog')
      labelOnly(search,search.placeholder)
      const results=div('results')
      const state=api.state()
      const candidates=[source,api.playing(),...list(state.saved),...(state.remember===false?[]:list(state.history).slice(0,25))].filter(safe)
      const render=()=>{
        const query=normalize(search.value)
        const pool=query?[...candidates,...(globalThis.NekoExplore?.index()||[])]:candidates
        const keys=new Set(),rows=[]
        for(const r of pool){
          if(query&&![r.title,...list(r.aliases)].some(t=>normalize(t).includes(query)))continue
          if(!safe(r)||keys.has(rowKey(r)))continue
          keys.add(rowKey(r));rows.push(r)
          if(rows.length>=24)break
        }
        results.replaceChildren()
        if(!query&&rows.length)results.append(heading(tr('De tu biblioteca','From your library')))
        for(const r of rows){
          const choose=button('','',()=>chosen(r),'person')
          choose.append(cover(r),info(r.title,subtitle(r)),icon(adding?'plus':'right',18))
          results.append(choose)
        }
        if(!rows.length)results.append(empty('search',query?tr('Sin resultados','No results'):tr('Busca una serie o película','Look up a show or movie')))
      }
      let timer
      search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(search.isConnected)render()},120)}
      render()
      scroller.append(search,results)
    }
    function goWatch(p){
      const m=marker(p.id)
      if(!source&&m)setItem(m.item,{tab:'watch',peer:p.id,selected:[p.id],seconds:m.seconds})
      else if(!source)go({tab:'choose',peer:p.id})
      else go({tab:'watch',peer:p.id,selected:[p.id]})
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
      if(!item){scroller.append(desc(missing));return}
      const mode=frame.mode||'remote'
      const ids=frame.selected||[]
      const seconds=frame.seconds||0
      const title=titleRow(item,[subtitle(item),seconds?tr('Juntos en ','Together at ')+clock(seconds):''].filter(Boolean).join(' · '))
      const options=div('tabs')
      for(const [key,glyph,name] of [['remote','signal',tr('A distancia','Remote')],['sofa','cinema',tr('Una pantalla','One screen')],['group','duo',tr('Grupo','Group')]]){
        if(key==='remote'&&!p)continue
        if(key==='group'&&data.contacts.length<2&&mode!=='group')continue
        options.append(press(button(name,glyph,()=>{frame.mode=key;paint()},'tab'),mode===key))
      }
      scroller.append(title,options)
      if(mode==='remote'){
        scroller.append(avatarRow(p,tr('Solo este perfil','Just this profile')))
        if(p.publicKey)scroller.append(desc(tr('Cada persona usa su reproductor y sus propios subtítulos. Chat cifrado entre ambos.','Each viewer uses their own player and subtitles. Your chat is end-to-end encrypted.')))
        else scroller.append(desc(tr('La sala compartida usa el servidor de Neko para los mensajes temporales.','The shared room uses Neko’s server for temporary messages.')))
      }else{
        scroller.append(desc(mode==='sofa'?tr('Un vídeo, hasta tres acompañantes. Cada persona decide si registra el progreso.','One video, up to three companions. Everyone decides whether to save progress.'):
          tr('Hasta tres invitados. Cada uno reproduce su propia copia.','Up to three guests. Each plays their own copy.')))
        scroller.append(desc(tr('Los mensajes temporales pasan por el servidor de Neko.','Temporary messages go through Neko’s server.')))
        for(const friend of data.contacts){
          const checked=ids.includes(friend.id)
          const b=press(button(friend.name,'',()=>{
            frame.selected=checked?ids.filter(id=>id!==friend.id):[...ids,friend.id]
            paint(true)
          },'person'),checked)
          b.prepend(portrait(friend,35))
          if(checked)b.append(icon('check',19))
          b.disabled=!checked&&ids.length>=3
          scroller.append(b)
        }
      }
      const submit=button(mode==='remote'?tr('Invitar a ','Invite ')+p.name:tr('Crear sala','Create room'),'duo',()=>{
        const page=view
        work(async()=>{
          const peers=mode==='remote'?[p.id]:ids.filter(contact)
          if(!peers.length){message(tr('Elige al menos un perfil.','Select at least one profile.'),true);return}
          const resolved=episode(item.number)?item:await api.resolve(item)
          if(page!==view)return
          if(!safe(resolved)||!episode(resolved.number)){message(missing,true);return}
          if(mode==='remote'&&p.publicKey){
            const live=api.playing()
            if(!live||!same(live,resolved)||String(live.number)!==String(resolved.number)){
              if(await api.play(resolved,seconds)===false){message(missing,true);return}
            }
            if(page!==view)return
            const response=await request({op:'invite',peer:p.id,publicKey:p.publicKey})
            if(!response)return
            if(!response.ok){message(errorText(response),true);return}
            apply(response);close();api.notice(tr('Invitación enviada a ','Invitation sent to ')+p.name)
            setTimeout(()=>refresh(),0)
          }else{
            close()
            const roomItem=metadata(resolved,true)
            for(const key of ['prev','next'])if(episode(resolved[key]))roomItem[key]=String(resolved[key])
            await api.watch().start(mode==='remote'?'group':mode,peers,roomItem,seconds)
          }
        })
      },'primary')
      submit.disabled=mode!=='remote'&&!ids.length
      scroller.append(submit)
      if(p){
        const matched=list(api.state().history).find(r=>same(r,item)&&(!item.number||String(item.number)===String(r.number))&&r.duration>0)
        const seen=api.state().remember!==false&&matched
        const receipt=seen&&button(tr('La vimos juntos','We watched it together'),'history',()=>{
          close();api.watch().retrospective(p.id,metadata(seen,true),seen.seconds,seen.duration)
        })
        scroller.append(strip(button(tr('Proponer hora','Suggest a time'),'clock',()=>go({tab:'schedule',peer:p.id,item})),receipt))
      }
    }
    return {
      open,start,changed,home,refresh,back,close,isOpen:active,reserved,hasPeer:id=>!!contact(id),
      share:item=>{if(safe(item))open(item)}
    }
  }
  globalThis.NekoSocial=connect
  if(typeof module!=='undefined'&&module.exports)module.exports={shareable,metadata,tonight,connect}
})()
