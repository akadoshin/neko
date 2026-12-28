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
      if(title)labelOnly(b,title)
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
    const account=(friendCode='')=>{close();api.account({friendCode})}
    const detail=item=>{close();api.detail(item)}
    const inactive=()=>({contacts:[],blocked:[],requests:[],sent:[],inbox:[],watch:{}})
    const missing=tr('No se encontró esa edición. Abre su ficha y elige un episodio.','Could not find that edition. Open its details and choose an episode.')
    const offline=tr('No se pudo conectar. Conservamos la última vista.','Could not connect. Showing the last update.')
    let data=inactive(),loaded=false,root=null,scroller=null,status=null,homeNode=null,banner=null,seen=''
    let scope=0,view=0,profile='',pollTimer,stack=[],frame=null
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
      if(started&&!document.hidden&&!api.isLocked?.())pollTimer=setTimeout(()=>refresh(false),active()?5500:16000)
    }
    async function refresh(force=true){
      const id=scope
      clearTimeout(pollTimer)
      if(api.isLocked?.()){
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
      const previous=loaded,previousCode=data.me?.friendCode
      const response=await request({op:'state',...(!force&&data.version!=null?{version:data.version}:{})})
      if(!response||id!==scope||api.isLocked?.())return
      if(!response.ok&&['unauthorized','missing','revoked'].includes(response.error)){
        data=inactive();lists.clear();loaded=false;api.verifyPeer?.([])
        banner?.remove();renderHome();refreshBadge()
        if(active()){frame={tab:'people'};stack=[];source=null}
      }
      if(!response.ok)fault=errorText(response)
      else if(!response.unchanged)apply(response)
      else fault=''
      if(active()&&view===page&&!waiting){
        if(frame.peer&&!contact(frame.peer)&&loaded){
          frame={tab:'people'};stack=[];paint()
        }else if(!previous||['people','rooms','inbox'].includes(frame.tab)){
          if(!response.unchanged||fault)paint(true)
        }else if(['code','identity'].includes(frame.tab)&&previousCode!==data.me?.friendCode){
          paint(true)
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
      // A URL can arrive before the native account has finished restoring.
      // Keep that one form through initial linking, never across profiles.
      const incoming=profile===api.profile()&&api.isLinked()&&frame?.tab==='code'&&frame.prefill?
        {tab:'code',prefill:frame.prefill,review:frame.review}:null
      scope++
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
    function open(item=api.playing(),target={tab:item?'rooms':'people'}){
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
      if(target.tab==='code')stack.push({tab:'people'})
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
      const scroll=keep?scroller?.scrollTop:0
      const focused=keep&&root.contains(document.activeElement)?document.activeElement:null
      const focus=focused?.getAttribute('aria-label')
      const {tab,peer}=frame,p=contact(peer)
      const sections={people:tr('Amigos','Friends'),rooms:tr('Ver juntos','Watch together'),inbox:tr('Actividad','Activity')}
      const title={...sections,
        code:tr('Añadir amigo','Add a friend'),identity:tr('Mi ID de amigo','My friend ID'),rotate:tr('Cambiar mi ID','Change my ID'),
        pair:p?.name,settings:p?.name,remove:p?.name,watch:tr('Ver juntos','Watch together'),
        add:tr('Añadir a nuestra lista','Add to our list'),schedule:tr('Proponer hora','Suggest a time'),
        picks:tr('Mika para dos','Mika for two'),choose:tr('Elegir título','Choose a title')
      }[tab]
      const h=node('h2','',title||sections.people)
      h.id='nsx-heading'
      const head=div('head')
      const top=Object.hasOwn(sections,tab)
      if(top){
        h.className='nsx-sr'
        const tabs=div('tabs')
        tabs.setAttribute('role','group')
        tabs.setAttribute('aria-label',tr('Amigos y salas','Friends and rooms'))
        for(const [id,label] of Object.entries(sections)){
          if(id==='inbox'&&!api.isLinked())continue
          const b=press(button(label,'',()=>{
            if(tab===id){refresh();return}
            stack=[]
            go({tab:id},true)
            if(id==='inbox')refresh()
          },'tab'),tab===id)
          if(id==='inbox'&&count()){
            b.append(node('span','count',count()+''))
            b.setAttribute('aria-label',label+' · '+count())
          }
          tabs.append(b)
        }
        head.append(h,icon('duo',42),tabs)
      }else{
        if(stack.length)head.append(mini(tr('Volver','Back'),'right',back))
        else head.append(icon('duo',43))
        if(p&&['pair','settings','remove'].includes(tab))head.append(portrait(p,36))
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
      if(locked&&tab!=='choose')scroller.append(div('line',desc(errorText({error:'locked'})),
        button(tr('Mi cuenta','My account'),'shield',()=>account(frame.prefill),'route')))
      else if(fault&&api.isLinked())scroller.append(div('line',desc(fault),button(tr('Reintentar','Retry'),'refresh',()=>refresh())))
      if(locked&&tab!=='rooms'&&tab!=='choose'){
        scroller.append(button(tr('Ver juntos sin cuenta','Watch together without an account'),'cinema',()=>go({tab:'rooms'},true),'route'))
      }else if(peer&&!p)scroller.append(empty('user',tr('El vínculo ya no está disponible.','This link is no longer available.')))
      else switch(tab){
        case 'people':people();break
        case 'rooms':rooms();break
        case 'identity':identity();break
        case 'rotate':rotate();break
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
        if(found){
          found.focus({preventScroll:true})
          if(found.tagName==='INPUT'&&focused.selectionStart!=null)found.setSelectionRange(focused.selectionStart,focused.selectionEnd)
        }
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
    const ownID=()=>currentCode(data.me?.friendCode)?data.me.friendCode:''
    function friendName(person){
      const duplicate=[...data.contacts,...data.requests].some(x=>x.id!==person.id&&normalize(x.name)===normalize(person.name))
      return duplicate?person.name+' · '+person.id.slice(-4).toUpperCase():person.name
    }
    function linkedMessage(){
      const card=div('intro',illustration(null,'duoHug'),
        info(tr('Tu perfil, tus amigos','Your profile, your friends'),
          tr('Conecta tu perfil para obtener tu ID de amigo. Cada persona conserva su cuenta, su lista y su avance.','Connect your profile to get a friend ID. Each person keeps their own account, list and progress.')))
      scroller.append(card,strip(
        button(tr('Conectar mi perfil','Connect my profile'),'cloudShelf',()=>account(),'primary'),
        button(tr('Tengo un ID','I have an ID'),'addFriend',()=>go({tab:'code'}))))
    }
    function showSource(){
      if(source)scroller.append(div('selected',titleRow(source),mini(tr('Cambiar título','Change title'),'shuffle',()=>go({tab:'choose'}))))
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
        scroller.append(button(tr('Ver juntos sin cuenta','Watch together without an account'),'cinema',()=>go({tab:'rooms'},true),'route'))
        return
      }
      if(!loaded&&!fault){scroller.append(desc(tr('Buscando perfiles…','Finding profiles…')));return}
      if(ownID()&&!source)scroller.append(profileID())
      pending()
      const headingRow=div('line',heading(tr('Mis contactos','My contacts')))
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
    function isLive(){
      const live=api.playing()
      return !!(source&&safe(live)&&rowKey(live)===rowKey(source)&&(!source.number||String(source.number)===String(live.number)))
    }
    function contacts(compact){
      const sorted=[...data.contacts].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name))
      const body=div('roster')
      const filter=sorted.length>8?node('input','field'):null
      const render=()=>{
        const query=normalize(filter?.value)
        body.replaceChildren()
        for(const p of sorted){
          const name=friendName(p)
          if(query&&!normalize(name).includes(query))continue
          const m=marker(p.id)
          const top=button('','',()=>go({tab:'pair',peer:p.id}),'person')
          const sub=[p.household?tr('Hogar','Household'):'',p.muted?tr('En silencio','Muted'):'',tr('Nuestra lista','Our list')].filter(Boolean).join(' · ')
          top.append(portrait(p,44),info(name,m?m.item.title+' · '+clock(m.seconds):sub))
          labelOnly(top,tr('Nuestra lista con ','Our list with ')+name)
          const pin=press(mini((p.pinned?tr('Desfijar a ','Unpin '):tr('Fijar a ','Pin '))+name,'fullStar',
            ()=>change('pin',{peer:p.id,value:!p.pinned})),p.pinned)
          const invite=button(source?tr('Invitar','Invite'):tr('Ver juntos','Watch'),'duo',()=>{
            if(p.publicKey&&isLive())change('invite',{peer:p.id,publicKey:p.publicKey},()=>{
              close()
              api.notice(tr('Invitación enviada a ','Invitation sent to ')+name)
            })
            else goWatch(p)
          })
          invite.setAttribute('aria-label',tr('Invitar a ','Invite ')+name)
          const entry=div('entry',div('line',top,!compact&&pin,invite))
          if(source&&!compact){
            const inList=list(p.preview).some(i=>same(i,source))||list(lists.get(p.id)?.items).some(i=>!i.archived&&same(i,source))
            entry.append(strip(button(tr('Enviar ficha','Send title'),'external',()=>sendTitle(p)),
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
      const item=source
      if(!item){go({tab:'choose',launch:true});return}
      const page=view
      work(async()=>{
        if(!isLive()){
          const resolved=episode(item.number)?item:await api.resolve(item)
          if(page!==view)return
          if(!safe(resolved)||!episode(resolved.number)||!await api.play(resolved)){
            if(page===view)message(missing,true)
            return
          }
        }
        if(page!==view)return
        close();launch()
      })
    }
    function rooms(){
      const linked=api.isLinked()&&!api.isLocked?.(),live=isLive()
      if(source)showSource()
      else scroller.append(button(tr('Elegir qué ver','Choose a title'),'search',()=>go({tab:'choose'}),'search'))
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
      if(live&&linked&&api.quick&&data.contacts.some(c=>c.household))action(tr('Invitar al hogar','Invite household'),'duo',api.quick)
      if(linked&&data.contacts.length>1)options.append(button(tr('Crear grupo','Create a group'),'user',
        ()=>source?go({tab:'watch',mode:'group',selected:[]}):go({tab:'choose',group:true}),'route'))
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
      own.append(illustration(me,null,61),div('codeText',name,number))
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
      scroller.append(recipient,inputLabel,inputRow,hint,send,edit)
      if(ownID())scroller.append(heading(tr('Mi ID de amigo','My friend ID')),profileID(),desc(previewNote),
        button(tr('Compartir enlace','Share link'),'share',e=>offerLink(e,ownID(),'share'),'route'))
      if(current.review)review()
    }
    function inbox(){
      const feed=data.watch||{},viewer=api.watch()
      const requests=[...data.requests].sort((a,b)=>Number(a.outgoing)-Number(b.outgoing))
      let previous=null
      for(const p of requests){
        if(p.outgoing!==previous)scroller.append(heading(p.outgoing?tr('Solicitudes enviadas','Sent requests'):tr('Solicitudes de amistad','Friend requests')))
        previous=p.outgoing
        const actions=p.outgoing?[]:[button(tr('Aceptar','Accept'),'check',()=>change('approve',{peer:p.id}),'primary')]
        actions.push(button(p.outgoing?tr('Cancelar','Cancel'):tr('Rechazar','Decline'),'close',()=>change('decline',{peer:p.id})))
        if(!p.outgoing)actions.push(button(tr('Bloquear','Block'),'shield',()=>change('block',{peer:p.id})))
        scroller.append(div('entry',avatarRow({...p,name:friendName(p)},p.outgoing?tr('Esperando respuesta','Awaiting response'):tr('Quiere ser tu amigo','Wants to be your friend')),strip(...actions)))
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
        if(frame.launch){back();startRoom(api.roomLink||api.quick);return}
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
      share:item=>{if(safe(item))open(item,{tab:'people'})}
    }
  }
  globalThis.NekoSocial=connect
  if(typeof module!=='undefined'&&module.exports)module.exports={shareable,metadata,tonight,connect,parseFriend,displayID,friendLink}
})()
