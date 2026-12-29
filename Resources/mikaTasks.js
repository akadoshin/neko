;(()=>{
  'use strict'
  const limit=32,localLimit=8,lifetime=2*60*60*1000
  const kinds=['preference','weekly','release','complete','reserve','wifi','handoff']
  const mustPick=['release','complete','reserve','handoff']
  const tr=(es,en)=>globalThis.NekoLocale?.english?en:es
  const language=()=>globalThis.NekoLocale?.english?'en':'es'
  const list=value=>Array.isArray(value)?value:[]
  const day=date=>[date.getFullYear(),date.getMonth()+1,date.getDate()].join('-')
  const weekday=date=>date.getDay()||7
  const value=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max?v:0
  const ep=v=>['string','number'].includes(typeof v)&&/^\d{1,6}(?:\.\d{1,3})?$/.test(v)&&Number(v)>0?String(v):''
  const flavors=values=>[...new Set(list(values).map(v=>typeof v==='string'&&NekoTaste.genre(v)).filter(Boolean))]
  const idOK=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v)
  const validText=v=>typeof v==='string'&&v.length<=180&&v.trim()&&!/[\p{Cc}\p{Cs}\p{Cf}<>]|https?:|neko1-/iu.test(v)&&!NekoTaste.privateMessage(v)
  const edition=(a,b)=>!!a&&!!b&&a.slug===b.slug&&(a.source||'jk')===(b.source||'jk')&&
    !(a.year&&b.year&&String(a.year)!==String(b.year))
  const wifi=()=>globalThis.nekoTaskWifi===true&&globalThis.nekoLimitPrefetch===false
  const number=row=>value(Number(ep(row?.number)),1,999999)
  const canonical=data=>Array.isArray(data)?data.map(canonical):data&&typeof data==='object'?
    Object.fromEntries(Object.keys(data).sort().map(k=>[k,canonical(data[k])])):data
  const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b))
  // Use public edition fields only. Even a deliberately sent handoff carries
  // neither an account address nor the URL, transcript or viewing history.
  function title(row,handoff=false){
    if(!row||!['jk','av','tio'].includes(row.source||'jk')||row.local||row.offline||row.private||row.privateVideo||
      row.hidden||typeof row.slug!=='string'||!/^[a-zA-Z0-9_.-]{1,180}$/.test(row.slug)||!/[a-z0-9]/i.test(row.slug)||
      /^neko1-/i.test(row.slug)||!validText(row.title)||!NekoTaste.allowed(row)||globalThis.NekoPlatforms&&!NekoPlatforms.safe(row))return null
    const item={source:row.source||'jk',slug:row.slug,title:row.title.trim()}
    if(/^\d{4}$/.test(row.year))item.year=String(row.year)
    if(['series','film','single','parts'].includes(row.presentation))item.presentation=row.presentation
    if(validText(row.type)&&row.type.length<=36)item.type=row.type
    if(['av','tio'].includes(item.source)&&/^[1-9]\d{0,9}$/.test(row.id))item.id=String(row.id)
    if(handoff&&ep(row.number)){
      item.number=ep(row.number)
      if(Number.isFinite(row.seconds)&&row.seconds>=1&&row.seconds<86400)item.seconds=Math.floor(row.seconds)
    }
    return item
  }
  function draft(goal={},item){
    const rule=goal.action==='handoff'?'handoff':goal.rule
    if(!kinds.includes(rule))return null
    const selection=['weekly','reserve'].includes(rule)&&goal.audience==='pair'?'pair':'solo'
    const exclude=flavors(goal.exclude)
    const fields={
      rule,audience:rule==='reserve'?'pair':selection,
      weekday:['weekly','preference','reserve'].includes(rule)?value(goal.weekday,1,7):0,
      minutes:value(goal.minutes,1,1440),format:['series','movie'].includes(goal.format)?goal.format:'',
      include:flavors(goal.include).filter(g=>!exclude.includes(g)),exclude,
      source:['catalog','saved','continue','shared'].includes(goal.source)?goal.source:''
    }
    if(fields.audience==='pair'){
      fields.source='shared'
      fields.include=[];fields.exclude=[]
    }else if(fields.source==='shared')fields.source=''
    if(rule!=='preference'&&item){
      const row=title(item,rule==='handoff')
      if(!row)return null
      fields.item=row
    }
    if(!fields.item&&mustPick.includes(rule))return null
    if(rule==='release'||rule==='reserve')fields.after=Math.max(value(goal.after,1,999999),number(item))
    if(rule==='weekly')fields.lastDay=typeof goal.lastDay==='string'&&/^\d{4}-\d{1,2}-\d{1,2}$/.test(goal.lastDay)?goal.lastDay:''
    return fields
  }
  const useful=row=>row&&(row.rule!=='weekly'||row.weekday)&&(row.rule!=='preference'||row.minutes||row.format||row.include.length||row.exclude.length)
  function clean(rows,transfer=false,expired=false){
    const seen=new Set(),valid=[]
    let local=0
    for(const row of list(rows)){
      if(!idOK(row?.id)||seen.has(row.id)||!value(row.updated,1,Date.now()+3600000)||transfer&&row.rule==='wifi')continue
      const fields=draft(row,row.item)
      if(!useful(fields))continue
      if(fields.rule==='wifi'?local>=localLimit:valid.length-local>=limit)continue
      if(fields.rule==='handoff'){
        if(!value(row.expires,1,row.updated+lifetime)||!expired&&row.expires<=Date.now())continue
        fields.expires=row.expires
      }
      valid.push({...fields,id:row.id,updated:row.updated,paused:row.paused===true})
      if(fields.rule==='wifi')local++
      seen.add(row.id)
    }
    return valid
  }
  const project=rows=>clean(rows,true)
  const validTransfer=rows=>Array.isArray(rows)&&rows.length<=limit&&same(clean(rows,true,true),rows)
  function restoreState(original){
    const rows=clean(original.mikaTasks).filter(t=>t.rule!=='handoff'||original.remember!==false)
    return {mikaTasks:rows,mikaOutgoing:rows.find(t=>t.rule==='handoff'&&t.id===original.mikaOutgoing)?.id||''}
  }
  function clearProgress(state){
    const rows=list(state.mikaTasks).filter(r=>r.rule!=='handoff')
    const changed=rows.length!==state.mikaTasks?.length||!!state.mikaOutgoing
    state.mikaOutgoing=''
    state.mikaTasks=rows
    return changed
  }
  const apply=(state,remote)=>[
    ...project(remote).filter(t=>t.rule!=='handoff'||state.remember!==false),
    ...clean(state.mikaTasks).filter(t=>t.rule==='wifi')
  ]
  function resolve(a,b){
    if(a.updated!==b.updated)return a.updated>b.updated?a:b
    if(a.paused!==b.paused)return a.paused?a:b
    return JSON.stringify(canonical(a))>=JSON.stringify(canonical(b))?a:b
  }
  function preferences(rows,date=new Date()){
    const votes=new Map()
    let format='',minutes=0
    const active=rows.filter(t=>!t.paused&&t.rule==='preference'&&(!t.weekday||t.weekday===weekday(date)))
    for(const task of active.sort((a,b)=>Number(!!a.weekday)-Number(!!b.weekday)||a.updated-b.updated)){
      if(task.format)format=task.format
      if(task.minutes)minutes=task.minutes
      for(const g of task.include)votes.set(g,true)
      for(const g of task.exclude)votes.set(g,false)
    }
    return {include:[...votes.keys()].filter(g=>votes.get(g)),exclude:[...votes.keys()].filter(g=>!votes.get(g)),format,minutes}
  }
  function completed(row){
    return /^(?:finalizad[oa]s?|complet[oa]s?|terminad[oa]s?|concluid[oa]s?|finished(?: airing)?|completed|ended)$/i.test(String(row?.status||'').trim())
  }
  function signal(task,entries,date,ctx){
    if(task.paused||task.weekday&&task.weekday!==weekday(date))return null
    const {rule,item}=task
    const goal={action:rule==='wifi'?'download':'watch',audience:task.audience,minutes:task.minutes,
      include:[...task.include],exclude:[...task.exclude],format:task.format,source:task.source}
    const match=entries.filter(r=>edition(item,r)&&title(r))
    let tick='',label=''
    if(rule==='weekly'&&task.lastDay!==day(date)){
      tick=day(date)
      label=task.audience==='pair'?tr('Preparar la sesión juntos','Plan your time together'):tr('Preparar el plan de hoy','Make today’s plan')
    }
    if(rule==='wifi'&&ctx.wifi){
      label=tr('Ya hay wifi · Revisar descargas','Wi-Fi is available · Review downloads')
      goal.wifi=true
    }
    if(rule==='handoff'&&ctx.linked&&ctx.sent!==task.id&&task.expires>date.getTime()){
      label=tr('Recibir plan','Review handoff')
      goal.handoff=true
    }
    if(rule==='complete'&&match.some(completed))label=tr('Serie completa','Series complete')
    if(rule==='release'||rule==='reserve'){
      const last=match.reduce((n,r)=>Math.max(n,number(r)),0)
      if(last>task.after){
        tick=String(last)
        if(rule==='release')goal.releasedNumber=tick
        label=(rule==='reserve'?tr('Para ver juntos','For both of you'):tr('Nuevo episodio','New episode'))+' · '+last
      }
    }
    if(!label)return null
    return {goal,item:item?{...item}:undefined,label:label+(item?' · '+item.title:''),tick}
  }

  const names=()=>({
    weekly:tr('Plan semanal','Weekly plan'),wifi:tr('Descargas con wifi','Wi-Fi downloads'),
    preference:tr('Mis preferencias','My preferences'),reserve:tr('Reservar para dos','Keep for two'),
    release:tr('Nuevos episodios','New episodes'),complete:tr('Temporada completa','Season complete'),
    handoff:tr('Continuar en otro dispositivo','Continue on another device')
  })
  const dayName=n=>new Date(2024,0,n,12).toLocaleDateString(language(),{weekday:'long'})
  const genres=rows=>rows.map(g=>globalThis.NekoLocale?.text?.(g)||g).join(', ')
  const formatText=f=>f==='movie'?tr('Películas','Movies'):f==='series'?tr('Series','Series'):''
  const sourceText=s=>({saved:tr('Mi lista','My List'),shared:tr('Lista compartida','Shared list'),
    continue:tr('Seguir viendo','Continue watching'),catalog:tr('Catálogo','Catalog')})[s]||''
  const describe=t=>[t.item?.title,t.weekday?dayName(t.weekday):'',t.audience==='pair'&&t.rule!=='reserve'?tr('En pareja','Together'):'',
    formatText(t.format),t.minutes?t.minutes+' min':'',genres(t.include),
    t.exclude.length?tr('Evitar ','Avoid ')+genres(t.exclude):'',t.item?.number?tr('Ep. ','Ep. ')+t.item.number:'',
    t.item?.seconds?Math.floor(t.item.seconds/60)+':'+String(t.item.seconds%60).padStart(2,'0'):'',
    t.rule==='handoff'&&t.expires?tr('Caduca a las ','Expires at ')+new Date(t.expires).toLocaleTimeString(language(),{hour:'2-digit',minute:'2-digit'}):''
  ].filter(Boolean).join(' · ')
  const ruleText=()=>({
    weekly:tr('En el día elegido, Mika te ofrecerá preparar una sesión al abrir Inicio.','Open Home on the chosen day for a session suggestion.'),
    reserve:tr('Se aparta de tus sugerencias individuales. Seguirás pudiendo reproducirla. No se envía nada a otra persona.',
      'This title stays out of your solo suggestions. You can still play it. Nothing is sent to anyone else.'),
    wifi:tr('Al conectarte a wifi sin restricciones, Mika te propondrá una descarga en este dispositivo. Tú confirmas los archivos.',
      'On unrestricted Wi-Fi, Mika will offer a download draft on this device. You choose which files to download.'),
    preference:tr('Mika aplicará estos criterios a tus próximos planes individuales. Puedes pausarlos o cambiarlos.',
      'Mika will use these criteria in future solo plans. You can pause or edit them.'),
    release:tr('Busca nuevos episodios al actualizar el catálogo. El aviso aparece en Inicio.','Look for new episodes on catalog refresh. The notice appears on Home.'),
    complete:tr('Te avisaré en Inicio cuando la ficha de esta edición figure como finalizada.',
      'Get a notice on Home when this edition is marked as complete.'),
    handoff:tr('Este plan estará disponible durante dos horas en los dispositivos sincronizados con este perfil. El vídeo no se inicia solo.',
      'This plan will be available for two hours on devices synced to this profile. Playback will not start automatically.')
  })
  function connect(api){
    const {state,el,btn,icon,shelf}=api
    const session=globalThis.nekoSession,profileID=globalThis.profileBook?.active
    const owner=()=>session===globalThis.nekoSession&&profileID===globalThis.profileBook?.active
    const enabled=()=>owner()&&state.assistantAI!==false&&state.mikaAgent!==false&&api.enabled?.()!==false
    const linked=()=>!!api.linked?.()&&!api.account?.()?.status?.locked
    const eligible=()=>enabled()&&linked()&&state.remember!==false
    const valid=()=>clean(state.mikaTasks)
    function fail(message){
      if(!owner())return false
      if(dialog?.open){
        const alert=dialog.querySelector('.nmt-error')
        alert.textContent=message
        alert.hidden=false
        alert.scrollIntoView({block:'nearest'})
      }else api.notice?.(message)
      return false
    }
    const changed=()=>{if(owner())api.onChange?.()}
    const expired=()=>tr('La selección cambió. Vuelve a abrirla.','Selection changed. Open it again.')
    const blocked=()=>tr('Activa Mika y los encargos en Privacidad.','Turn on Mika and tasks in Privacy.')
    const handoffRequired=()=>tr('Para enviar el plan, conecta y desbloquea tu perfil y activa el historial.',
      'Connect and unlock this profile and enable history to hand off this plan.')
    const dismissed=new Set(),cache=new Map(),pending=new Set()
    let entries=[],dialog=null,saving=false,opening=false,generation=0
    const checks=row=>['release','reserve','complete'].includes(row.rule)
    const key=item=>item.source+':'+item.slug+':'+(item.year||'')
    function observed(){
      return entries.concat([...cache.values()].flatMap(v=>v.rows))
    }
    function latest(item){
      return observed().reduce((n,r)=>edition(item,r)?Math.max(n,number(r)):n,0)
    }
    // Consult only editions the viewer explicitly chose to track. A count
    // announced for a future season is never treated as a published episode.
    const network=()=>enabled()&&!!globalThis.Catalog?.series&&!globalThis.nekoLimitPrefetch&&
      !globalThis.document?.hidden&&globalThis.navigator?.onLine!==false
    const fresh=id=>Date.now()-(cache.get(id)?.time||0)<30*60*1000
    async function probe(item,consent=()=>true){
      if(!network()||!consent())return
      const id=key(item)
      if(pending.has(id)||fresh(id))return
      pending.add(id)
      const rows=[]
      try{
        const show=await Catalog.series(item.slug,item.source)
        if(!network()||!consent()||!title(show)||!edition(item,show))return
        rows.push({...item,status:show.status})
        const first=await Catalog.episodes(show,1)
        const pages=[first]
        if(network()&&consent()&&value(first.pages,2,2000))pages.push(await Catalog.episodes(show,first.pages))
        for(const page of pages)for(const row of list(page.items))
          if(number(row)&&(!row.slug||row.slug===item.slug)&&(!row.source||row.source===item.source))
            rows.push({...item,number:row.number})
      }catch{/* Keep any verified season status even if episode retrieval failed. */}
      finally{
        pending.delete(id)
        if(enabled()&&consent()){
          const before=due()?.label
          cache.set(id,{time:Date.now(),rows:rows.length?rows:cache.get(id)?.rows||[]})
          if(before!==due()?.label)changed()
        }
      }
    }
    // Two in-flight checks at most. Re-read the active profile before scheduling
    // each edition so deleting or pausing a task also withdraws pending work.
    function schedule(){
      if(!network()||pending.size>=2)return
      const watching=t=>!t.paused&&checks(t)
      for(const t of valid().filter(watching)){
        if(pending.size>=2)break
        const id=key(t.item)
        if(pending.has(id)||fresh(id))continue
        const consent=()=>valid().some(r=>watching(r)&&key(r.item)===id)
        void probe(t.item,consent).then(schedule)
      }
    }
    function refresh(rows){
      if(!enabled()){entries=[];cache.clear();return null}
      if(Array.isArray(rows))entries=rows.filter(r=>title(r))
      schedule()
      return due()
    }
    const token=(t,event)=>t.id+':'+t.updated+':'+event.tick
    const check=t=>signal(t,observed(),new Date(),{linked:eligible(),sent:state.mikaOutgoing,wifi:wifi()})
    function due(){
      if(!enabled())return null
      const priority=['handoff','wifi','complete','reserve','release','weekly']
      for(const t of valid().sort((a,b)=>priority.indexOf(a.rule)-priority.indexOf(b.rule))){
        const event=check(t)
        if(!event||dismissed.has(token(t,event)))continue
        const dismiss=()=>{dismissed.add(token(t,event));changed()}
        return {label:event.label,open:()=>openDue(t,event),dismiss}
      }
      return null
    }
    async function openDue(task,event){
      if(opening||saving)return false
      const validNow=()=>enabled()&&valid().some(t=>same(t,task)&&same(check(t),event))
      if(!validNow())return fail(expired())
      opening=true
      close()
      try{
        const ready=await api.open(event.goal,event.item)
        if(ready===false||!validNow())return false
        const next={...task,updated:Date.now()}
        if(task.rule==='weekly')next.lastDay=event.tick
        else if(task.rule==='release'||task.rule==='reserve')next.after=Number(event.tick)
        else return await commit(task,null)
        return await commit(task,next)
      }catch{return fail(tr('No pude abrir el plan.','Could not open this plan.'))}
      finally{opening=false}
    }
    async function commit(old,next){
      if(!owner()||saving)return false
      if(next&&next.paused===false&&!enabled())return fail(blocked())
      if(next?.rule==='handoff'&&!eligible())return fail(handoffRequired())
      const current=valid()
      if(old&&!current.some(t=>same(t,old)))return fail(expired())
      let rows=current.filter(t=>t.id!==old?.id)
      if(next){
        const duplicate=rows.find(t=>same(draft(t,t.item),draft(next,next.item)))
        if(duplicate)return fail(tr('Ya hay un encargo igual en tu perfil.','Your profile already has this task.'))
        if(next.rule==='handoff'&&rows.some(t=>t.id===state.mikaOutgoing&&t.rule==='handoff'))
          return fail(tr('Ya tienes un envío pendiente. Puedes eliminarlo en Mis encargos antes de enviar otro.',
            'A handoff is pending. Delete it in My tasks before sending another one.'))
        const max=next.rule==='wifi'?localLimit:limit
        if(rows.filter(t=>(t.rule==='wifi')===(next.rule==='wifi')).length>=max)
          return fail(tr('Elimina un encargo para guardar otro.','Delete a task to make room for another.'))
        rows.push(next)
      }
      const sent=next?.rule==='handoff'?next.id:state.mikaOutgoing===old?.id?'':state.mikaOutgoing
      const previous={mikaTasks:state.mikaTasks,mikaOutgoing:state.mikaOutgoing}
      const bridge=globalThis.webkit?.messageHandlers?.nekoAccount
      const turn=generation
      const form=dialog?.open?dialog:null
      const controls=form?[...form.querySelectorAll(':is(button,input,select):enabled')]:[]
      form?.setAttribute('aria-busy','true')
      for(const control of controls)control.disabled=true
      saving=true
      try{
        const changes={mikaTasks:rows,mikaOutgoing:sent||''}
        Object.assign(state,changes)
        const value=shelf.encode()
        Object.assign(state,previous)
        const result=await bridge.postMessage({action:'persist',profileID,session,value})
        if(!owner()||turn!==generation)return false
        if(result?.ok!==true)throw Error()
        if(state.mikaTasks!==previous.mikaTasks)return fail(expired())
        Object.assign(state,changes)
        api.account?.()?.changed?.()
        if(!api.account?.())api.persist?.()
        changed()
        return true
      }catch{
        if(owner()&&state.mikaTasks===rows)Object.assign(state,previous)
        return fail(tr('No se pudo guardar el cambio.','Could not save this change.'))
      }finally{
        saving=false
        form?.removeAttribute('aria-busy')
        for(const control of controls)control.disabled=false
      }
    }
    const close=()=>{if(!saving&&dialog?.open)dialog.close()}
    const stop=()=>{generation++;if(dialog?.open)dialog.close()}
    function sheet(label,done,returnTo){
      if(saving)return
      const turn=generation
      const canClose=()=>!saving
      const back=typeof returnTo==='function'?()=>{
        if(dialog!==root||!root.open||saving)return
        if(owner()&&turn===generation)returnTo()
        if(root.open)root.close()
      }:undefined
      const panel=globalThis.nekoMikaPresence?.panel?.({title:label,kind:done?'task':'tasks',back,canClose})
      if(panel===false)return
      if(!panel)close()
      const root=panel||el('dialog','nc-dialog')
      root.classList.add('nmt-dialog')
      if(panel){root.classList.add('ma-docked');root.setAttribute('open','')}
      const finish=panel&&back?back:close
      const head=el('header'),title=el('h2','',label),body=el('div','nc-body'),foot=el('footer')
      root.setAttribute('aria-label',label)
      if(panel)title.tabIndex=-1
      const guide=panel&&!back&&globalThis.NekoAvatars?.mika(null,36)
      head.append(panel&&back?btn('ma-icon ma-back',tr('Volver','Back'),back,'left',18,false):guide||icon('glint',26),
        title,btn(panel?'nc-x ma-icon':'nc-x',tr('Cerrar','Close'),close,'close',20,false))
      const alert=el('p','nmt-error')
      alert.setAttribute('role','alert')
      alert.hidden=true
      root.append(head,body,alert,foot)
      const resize=()=>{
        const v=window.visualViewport
        if(globalThis.nekoPhone&&v&&v.scale===1){
          root.style.setProperty('--nc-height',v.height+'px')
          root.style.setProperty('--nc-top',v.offsetTop+'px')
          root.classList.toggle('nmt-short',v.height<300)
        }
      }
      root.addEventListener('keydown',e=>{if(!panel||e.key!=='Escape')e.stopPropagation()})
      root.addEventListener('cancel',e=>{if(saving)e.preventDefault()})
      root.addEventListener('close',()=>{
        if(dialog===root)dialog=null
        if(!panel){
          window.visualViewport?.removeEventListener('resize',resize)
          window.visualViewport?.removeEventListener('scroll',resize)
          root.remove()
        }
        done?.(false)
      },{once:true})
      const open=()=>{
        dialog=root
        if(panel){title.focus({preventScroll:true});return}
        document.body.append(root)
        window.visualViewport?.addEventListener('resize',resize)
        window.visualViewport?.addEventListener('scroll',resize)
        resize();root.showModal()
      }
      return {root,body,foot,open,finish,panel}
    }
    function select(body,caption,values,selected,change){
      const row=el('label','nmt-control'),field=el('select')
      row.append(el('span','',caption),field)
      row.append(icon('down',15))
      for(const [v,text] of values){
        const option=el('option','',text)
        option.value=String(v)
        field.append(option)
      }
      field.value=String(selected)
      field.onchange=()=>change(field.value)
      body.append(row)
    }
    function review(goal={},item,old,returnTo){
      if(!enabled())return Promise.resolve(fail(blocked()))
      const request=goal.action==='handoff'?goal:{...goal,rule:goal.rule||'preference'}
      const proposal=draft(request,item)
      if(!proposal)return Promise.resolve(fail(tr('Elige una edición pública disponible en Neko.','Choose a public edition available in Neko.')))
      const {rule}=proposal
      if(rule==='handoff'&&!eligible())return Promise.resolve(fail(handoffRequired()))
      const stamp=Date.now(),account=api.account?.()?.status?.memberID
      return new Promise(resolve=>{
        const editor=sheet(names()[rule],resolve,returnTo)
        if(!editor)return resolve(false)
        const {body,foot,open,root,finish}=editor
        if(proposal.item)body.append(el('strong','nmt-title',describe({...proposal,minutes:0,weekday:0,format:'',include:[],exclude:[],audience:'solo'})))
        body.append(el('p','nmt-help',ruleText()[rule]))
        if(['weekly','reserve','preference'].includes(rule)){
          const options=Array.from({length:7},(_,i)=>[i+1,dayName(i+1)])
          if(rule==='weekly'&&!proposal.weekday)options.unshift([0,tr('Selecciona un día','Choose a day')])
          if(rule!=='weekly')options.unshift([0,tr('Todos los días','Every day')])
          select(body,tr('Día','Day'),options,proposal.weekday,v=>{proposal.weekday=Number(v);update()})
        }
        if(rule==='weekly'){
          select(body,tr('Sesión','Session'),[['solo',tr('Individual','Solo')],['pair',tr('En pareja','Together')]],proposal.audience,v=>{
            proposal.audience=v
            proposal.source=v==='pair'?'shared':''
            update()
          })
        }
        if(['preference','weekly','wifi','handoff'].includes(rule)){
          const row=el('label','nmt-control'),field=el('input')
          field.type='number';field.min='1';field.max='1440';field.placeholder=tr('Sin límite','No limit')
          field.value=proposal.minutes?String(proposal.minutes):''
          field.oninput=()=>{proposal.minutes=field.valueAsNumber||0;update()}
          row.append(el('span','',tr('Minutos','Minutes')),field)
          body.append(row)
          if(!proposal.item){
            select(body,tr('Formato','Format'),[['',tr('Cualquiera','Any')],['series',formatText('series')],['movie',formatText('movie')]],
              proposal.format,v=>{proposal.format=v;update()})
            if(rule==='preference'||proposal.audience==='solo'){
              const panel=el('details','nmt-genres')
              const label=el('summary','',tr('Géneros','Genres'))
              panel.append(label)
              for(const name of NekoTaste.genres){
                const selected=proposal.include.includes(name)?'include':proposal.exclude.includes(name)?'exclude':''
                select(panel,genres([name]),[['',tr('Sin preferencia','Any')],['include',tr('Incluir','Include')],['exclude',tr('Evitar','Avoid')]],selected,v=>{
                  for(const group of ['include','exclude'])proposal[group]=proposal[group].filter(g=>g!==name)
                  if(v)proposal[v].push(name)
                  update()
                })
              }
              body.append(panel)
            }
          }
        }
        if(checks(proposal)){
          const row=el('p','nmt-origin')
          body.append(row)
          const refresh=()=>{
            proposal.after=Math.max(proposal.after||0,latest(proposal.item))
            if(rule!=='complete')row.textContent=proposal.after?tr('A partir del episodio ','After episode ')+proposal.after:
              tr('El próximo aviso partirá de la primera entrega verificada.','Alerts will start with the first verified release.')
          }
          refresh()
          const current=()=>root.open||valid().some(t=>checks(t)&&!t.paused&&edition(t.item,proposal.item))
          if(pending.size<2)queueMicrotask(()=>probe(proposal.item,current).then(()=>{if(root.open)refresh()}))
        }
        const summary=el('p','nmt-summary')
        const privacy=rule==='wifi'?tr('Solo en este dispositivo.','This device only.'):
          tr('Solo para tu perfil. Se sincroniza al vincularlo.','Only for your profile. Syncs when linked.')
        body.append(summary,el('p','nmt-origin',privacy))
        const cancel=btn('nc-action',tr('Cancelar','Cancel'),finish,'close',17)
        const accept=btn('nc-primary',rule==='handoff'?tr('Enviar plan','Send plan'):tr('Guardar','Save'),async()=>{
          if(accept.disabled||!root.open||saving)return
          if(!enabled()||api.account?.()?.status?.memberID!==account||Date.now()-stamp>10*60*1000){
            root.close();fail(expired());return
          }
          if(!old&&rule==='handoff'&&state.remember===false){root.close();fail(handoffRequired());return}
          const updated=Date.now()
          const next={...draft(proposal,proposal.item),id:old?.id||NekoLibrary.newID(),
            updated,paused:old?.paused||false}
          if(rule==='handoff')next.expires=updated+lifetime
          if(!useful(next))return
          accept.disabled=true
          cancel.disabled=true
          const success=await commit(old,next)
          if(success){
            resolve(true)
            if(root.open)finish()
            if(!old)api.notice?.(rule==='handoff'?tr('Plan guardado. Pendiente de sincronización.','Plan saved. Waiting for sync.'):
              tr('Encargo guardado.','Task saved.'))
          }else{accept.disabled=false;cancel.disabled=false}
        },rule==='handoff'?'share':'check',19)
        function update(){
          const valid=draft(proposal,proposal.item)
          const description=valid?describe({...valid,item:undefined}):''
          summary.textContent=[description,sourceText(valid?.source)].filter(Boolean).join(' · ')
          summary.hidden=!summary.textContent
          const panel=body.querySelector('.nmt-genres')
          if(panel)panel.hidden=proposal.audience==='pair'
          accept.disabled=!useful(valid)||!!body.querySelector('input:invalid')
        }
        update()
        foot.append(cancel,accept)
        open()
      })
    }
    function manage(returnTo){
      if(!owner())return
      const turn=generation
      const manager=sheet(tr('Memoria y encargos','Memory and tasks'),null,returnTo)
      if(!manager)return
      const {body,foot,open,root,finish,panel}=manager
      const edit=async(goal,task)=>{
        if(!root.open||saving)return
        const back=()=>{if(owner()&&turn===generation)manage(returnTo)}
        await review(goal,task?.item,task,panel?back:undefined)
        if(!panel)back()
      }
      const paint=()=>{
        body.replaceChildren()
        const rows=valid()
        body.append(el('p','nmt-help',enabled()?
          tr('Tú eliges qué recordar. Los avisos aparecen en Inicio al abrir o actualizar Neko.','You choose what to remember. Notices appear on Home when you open or refresh Neko.'):
          blocked()))
        const create=el('div','nmt-add')
        if(enabled()){
          for(const rule of ['preference','weekly','wifi']){
            const add=btn('nc-action',names()[rule],()=>edit({rule}),
              rule==='wifi'?'download':rule==='weekly'?'clock':'glint',18)
            create.append(add)
          }
          body.append(create)
        }
        if(!rows.length)return
        for(const task of [...rows].reverse()){
          const section=el('section','nmt-row')
          const description=describe(task)
          const info=el('div','nmt-copy')
          const sent=task.rule==='handoff'&&task.id===state.mikaOutgoing
          const heading=sent?tr('Plan para otro dispositivo','Plan for another device'):names()[task.rule]
          info.append(el('strong','',heading))
          if(description)info.append(el('p','',description))
          const event=enabled()&&check(task)
          if(task.paused)info.append(el('small','',tr('En pausa','Paused')))
          const group=el('div','nmt-controls')
          const control=(text,run,icon)=>{
            const button=btn('nc-action',text,run,icon,17)
            button.setAttribute('aria-label',text+' · '+heading+(description?' · '+description:''))
            return button
          }
          if(event)group.append(control(tr('Revisar','Review'),()=>openDue(task,event),'right'))
          if(task.rule!=='handoff'&&enabled()){
            group.append(control(tr('Editar','Edit'),()=>edit(task,task),'profilePen'))
            group.append(control(task.paused?tr('Reactivar','Resume'):tr('Pausar','Pause'),async()=>{
              const paused=!task.paused
              if(await commit(task,{...task,paused,updated:Date.now()})&&root.open){
                paint()
                body.querySelector('[data-task="'+task.id+'"] .nmt-controls button')?.focus()
              }
            },task.paused?'play':'pause'))
          }
          const remove=control(tr('Eliminar','Delete'),()=>{
            const back=control(tr('Cancelar','Cancel'),()=>{paint();body.querySelector('[data-task="'+task.id+'"] .nmt-controls button:last-child')?.focus()},'close')
            const confirm=control(tr('Confirmar eliminación','Confirm deletion'),async()=>{
              if(await commit(task,null)&&root.open){
                paint()
                body.querySelector('button')?.focus()
              }
            },'clear')
            confirm.classList.add('nmt-danger')
            group.replaceChildren(back,confirm)
            back.focus()
          },'clear')
          group.append(remove)
          section.dataset.task=task.id
          section.append(info,group)
          body.append(section)
        }
      }
      paint()
      foot.append(btn('nc-primary',tr('Listo','Done'),finish,'check',18))
      open()
    }
    const networkChanged=()=>{if(enabled()&&valid().some(t=>t.rule==='wifi'&&!t.paused))changed()}
    globalThis.addEventListener?.('neko-network-policy',networkChanged)
    // Projected on restore and sync. Avoid decoding every task for every catalog row.
    const reserved=item=>enabled()&&list(state.mikaTasks).some(t=>t?.rule==='reserve'&&!t.paused&&
      (edition(t.item,item)||globalThis.Catalog?.equivalent?.(t.item,item)))
    return {review,manage,refresh,due,reserved,preferences:()=>preferences(enabled()?valid():[]),
      close:stop,get active(){return !!dialog?.open||saving}}
  }
  globalThis.NekoMikaTasks=Object.freeze({connect,restoreState,clearProgress,apply,resolve,limit,validTransfer,project,
    preferences,draft,signal,title})
})()
