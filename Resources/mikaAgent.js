;(()=>{
  'use strict'
  const G=NekoMikaGoals,W=NekoMikaWatch,T=NekoTaste
  const tr=(es,en)=>globalThis.NekoLocale?.english?en:es
  const label=(n)=>n+' min'
  const tag=g=>globalThis.NekoLocale?.tag(g)??g
  const identity=r=>(r.source||'jk')+'/'+r.slug
  const same=(a,b)=>a&&b&&identity(a)===identity(b)&&(!a.year||!b.year||Number(a.year)===Number(b.year))
  const pair=g=>g.audience==='pair'&&g.action!=='remember'
  const sharing=g=>pair(g)&&g.action==='list'
  const people=g=>(current()?.mikaPeers?.()||[]).filter(p=>!sharing(g)||!p.local)
  const current=()=>globalThis.nekoTogether
  const inRoom=()=>!!(current()?.active?.()||current()?.following?.()||current()?.guest?.()||
    current()?.tvMode?.()&&current().tvMode()!=='solo')
  const defaults=()=>({action:'watch',source:'catalog',format:'',minutes:0,include:[],exclude:[],audience:'solo',deadlineHHMM:''})
  const wait=async(p,ms)=>{
    let timer
    try{return await Promise.race([p,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})])}
    catch{return null}finally{clearTimeout(timer)}
  }
  // Observations only. No provider may construct an episode, URL or playback permission.
  async function resolve(pick,goal,api,live,chosen){
    const row=pick.item
    if(!G.safe(row)||!live())return null
    const index=NekoExplore.indexed(row)
    const ref=same(index,row)?{...index,...row,indexed:true,year:row.year||index.year,type:row.type||index.type}:row
    const show=await Catalog.openIndexed(ref)
    // The catalog only returns a substitute after verifying a unique match,
    // year and cut. A checkpoint or shared approval is edition-specific.
    const other=G.safe(show)&&identity(show)!==identity(row)&&!pair(goal)&&!goal.handoff&&!goal.releasedNumber&&
      !api.preferred(row)&&ref.indexed&&ref.year&&String(ref.year)===String(show.year)&&Catalog.matches?.(ref,show)
    if(!live()||!G.safe(show)||!same(show,row)&&!other)return null
    const first=await Catalog.episodes(show,1)
    if(!first?.items?.length||!live())return null
    const shared=pair(goal)
    const resume=shared||chosen?null:goal.handoff?row:api.preferred(show)
    const saved=resume&&same(show,resume)&&(!goal.releasedNumber||String(resume.number)===goal.releasedNumber)?resume:null
    const checkpoint=shared&&!chosen?pick.checkpoint:null
    const number=String(chosen||checkpoint?.number||goal.releasedNumber||saved?.number||first.items[0].number)
    const pages=Number(first.pages)||Math.ceil(Number(show.total||first.total||0)/first.items.length)
    const page=first.items.some(r=>String(r.number)===number)?1:Math.max(1,Math.ceil(+number/first.items.length))
    if(!Number.isFinite(page)||page>Math.max(1,pages))return null
    let episodes=page===1?first.items:(await Catalog.episodes(show,page))?.items
    if(!live()||!episodes?.some(r=>String(r.number)===number))return null
    const estimate=T.runtime(show)||T.runtime(ref)
    const deadline=G.until(goal.deadlineHHMM)
    if(deadline<0)return {reason:'expired'}
    const available=goal.minutes||(deadline?Math.max(0,deadline-Date.now())/60000:0)
    const target=goal.count||Math.min(64,Math.ceil(available/(estimate||1))+1)
    for(let n=page+1;live()&&n<=Math.min(page+3,pages)&&episodes.filter(r=>+r.number>=+number).length<target;n++){
      const more=await Catalog.episodes(show,n)
      if(!more?.items?.length)break
      episodes=episodes.concat(more.items)
    }
    if(!live())return null
    const item=api.withFormat({...api.pack(show),number},show)
    if(estimate)item.runtimeMinutes=estimate
    if(saved?.duration&&Number.isFinite(saved.duration))item.durationSeconds=saved.duration
    const opts={item,episodes,minutes:goal.minutes||0,count:goal.count||0,deadline,
      pair:shared,peer:shared?pick.peer:'',selection:pick.selection,checkpoint,acknowledged:!!chosen,
      seconds:shared?0:Math.max(0,Math.floor(saved?.seconds||0))}
    const plan=W.plan(opts)
    // An explicit solo choice can offer a reminder instead of a fitting queue.
    // The original failed plan never becomes playable. Verify a single entry
    // independently and recheck the resume point before taking the action.
    let reminder
    if(plan?.reason==='time'&&goal.action==='watch'&&goal.explicit&&goal.fixed&&!shared&&!other&&
      !goal.handoff&&!goal.releasedNumber&&!goal.count&&!deadline&&!chosen&&(!resume||saved)&&
      Number.isInteger(opts.minutes)&&opts.minutes>0&&opts.minutes<=1440){
      const single=W.plan({...opts,minutes:0,count:1})
      if(single?.entries.length===1)reminder={single,minutes:opts.minutes,resumed:!!saved}
    }
    return {plan,reason:plan?.reason||(!plan?'missing':''),number,checkpoint,show,reminder}
  }
  function connect(api){
    const {state,el,btn,tasks}=api
    const profile=globalThis.profileBook?.active,session=globalThis.nekoSession
    const enabled=()=>state.assistantAI===true&&state.mikaAgent!==false&&session===globalThis.nekoSession&&
      profile===globalThis.profileBook?.active&&!api.locked?.()
    const online=()=>enabled()&&state.assistantCloud!==false
    const turns=new WeakMap()
    let memory=null,dialog=null,serial=0,epoch=0,dismissed=false,expiry=0
    const valid=m=>enabled()&&m&&memory===m&&m.until>Date.now()&&m.cloud===state.assistantCloud&&m.owner===api.member?.()
    const previous=()=>valid(memory)?memory:null
    const input=text=>G.signals(text,previous()?.goal)
    function arrange(text,call){
      const slot=input(text)
      if(!online()||globalThis.companionStatus!=='available'||!slot.action||slot.asks||text.length>380)return
      return Promise.resolve().then(()=>call('explorePlan',JSON.stringify({operation:'arrange',text,genres:T.genres,themes:[]})))
        .then(JSON.parse).catch(()=>null)
    }
    const prior=()=>previous()?.goal.action
    const close=()=>{serial++;dialog?.close();dialog=null}
    const refresh=()=>home(document.querySelector('.homepage .rows'))
    function forget(){
      close();memory=null;clearTimeout(expiry);epoch++;refresh()
    }
    function reset(){
      dismissed=true
      forget();tasks.close();W.clear()
    }
    function save(goal,choices=[],peer=''){
      close()
      const m=memory={goal,choices,offered:choices.slice(0,4),peer,until:Date.now()+30*60000,cloud:state.assistantCloud,
        owner:api.member?.()}
      clearTimeout(expiry)
      expiry=setTimeout(()=>{if(memory===m)forget()},30*60000)
      dismissed=false
      refresh()
      return m
    }
    function homeState(){
      if(!enabled())return state
      const pref=tasks.preferences()
      const avoidGenres=[...new Set([...state.avoidGenres,...pref.exclude])]
      return {...state,avoidGenres,genres:[...new Set([...pref.include,...state.genres])].filter(g=>!avoidGenres.includes(g)),
        preferredFormat:pref.format||state.preferredFormat}
    }
    function recap(row){
      const through=G.through(row,api)
      if(!through||!online()||!state.remember||state.ratingsOnline===false)return
      api.ask(tr('Recuérdame el último episodio que terminé','Recap the last episode I finished'),
        {...api.pack(row),recap:{through,following:+row.number===through+1}})
    }
    function home(rows){
      if(!rows)return
      rows.querySelector('.ma-return')?.remove()
      const presence=globalThis.nekoMikaPresence
      if(!enabled()||dismissed)return presence?.hint?.(null)
      const m=previous(),due=!m&&tasks.due()
      let hint=m?{kind:'plan',text:[m.choices[0]?.item?.title||tr('Tu plan','Your plan'),m.goal.minutes&&label(m.goal.minutes)].filter(Boolean).join(' · '),
        label:actionLabel(m.goal),action:()=>review(m)}:
        due&&{kind:'task',text:due.label,label:tr('Revisar','Review'),action:due.open}
      if(!hint&&online()&&state.ratingsOnline!==false&&state.remember){
        const item=api.continuing().find(r=>G.safe(r)&&G.through(r,api)>0)
        const at=Number(item&&state.history.find(r=>same(item,r))?.seenAt)
        if(item&&at&&Date.now()-at>7*86400000)hint={kind:'recap',text:item.title,label:tr('Recordar','Recap'),action:()=>recap(item)}
      }
      if(!hint)return presence?.hint?.(null)
      hint.dismiss=()=>{
        if(!enabled()||previous()!==m)return
        dismissed=true
        if(hint.kind==='task')due.dismiss?.()
      }
      if(presence?.hint?.(hint))return
      const line=el('div','ma-return')
      line.append(btn('ma-link',hint.kind==='task'?hint.text:hint.label+' · '+hint.text,hint.action,'glint',18),
        btn('ma-icon',tr('Ocultar por ahora','Hide for now'),()=>{hint.dismiss();line.remove()},'close',16,false))
      rows.querySelector('.resumeZone')?.after(line)
    }
    function pool(goal){
      if(goal.source==='saved')return state.saved
      if(goal.source==='continue'||goal.action==='recap')return api.continuing()
      if(goal.source==='results')return goal.scope?.rows||[]
      const data=api.data()||{}
      return [...api.continuing(),...state.saved,...(data.featured||[]),...(data.latest||[]),...(data.top||[]),...(data.gallery||[]),...NekoExplore.index()]
    }
    function scope(goal,screen=api.scope?.()){
      if(pair(goal)||goal.changed||goal.source!=='catalog'||!['watch','list','download'].includes(goal.action))return
      if(!screen)return
      goal.source='results'
      goal.scope=screen
      const f=screen.filters
      goal.format ||= f.format||''
      goal.exclude=[...new Set([...goal.exclude,...(f.exclude||[])])]
    }
    async function candidates(goal,peer,live){
      if(pair(goal)){
        if(!peer)return []
        const list=await current()?.mikaPicks?.(peer,goal)
        return live()?(list||[]).filter(p=>G.safe(p.item)&&(!goal.reservation||same(p.item,goal.reservation))).map(p=>({...p,peer})):[]
      }
      const found=goal.keywords?await wait(api.suggest?.(goal.keywords,goal.format||'any'),650):null
      if(!live())return []
      const semantic=new Set((found?.items||[]).map(r=>identity(r.item||r)))
      let all=pool(goal)
      if(goal.air)all=all.filter(r=>r.air===goal.air||goal.air==='finished'&&/finalizad|concluid|finished|completed/i.test(r.status||''))
      if(goal.minutes&&goal.action!=='list'){
        const ongoing=new Set(state.remember?api.continuing().filter(G.safe).map(identity):[])
        all=all.filter(row=>{
          const n=T.runtime(row)
          return !n||n<=goal.minutes||ongoing.has(identity(row))
        })
      }
      await new Promise(done=>setTimeout(done,0))
      if(!live())return []
      const ranked=G.rank(all,goal,api,semantic)
      if(goal.source==='catalog'&&goal.action!=='list'&&ranked.length){
        const sources=new Set([ranked[0].source||'jk'])
        const alternatives=G.rank(all.filter(r=>!r.indexed&&!sources.has(r.source||'jk')),goal,api,semantic)
        for(const item of alternatives){
          const source=item.source||'jk'
          if(sources.has(source)||ranked.some(r=>T.same(r,item)))continue
          sources.add(source)
          ranked.splice(sources.size-1,0,item)
        }
      }
      if(!goal.keywords&&goal.source==='catalog'){
        const verified=new Set([...(api.data()?.latest||[]),...api.continuing()].filter(G.safe).map(identity))
        ranked.sort((a,b)=>Number(verified.has(identity(b)))-Number(verified.has(identity(a))))
      }
      return ranked.map(item=>({item}))
    }
    function open(goal={},item,peer){
      if(!enabled()||item&&!G.safe(item))return false
      const g={...defaults(),...goal}
      if(peer!==undefined&&(!pair(g)||typeof peer!=='string'||!peer||!people(g).some(p=>p.id===peer)))return false
      if(!goal.action)globalThis.NekoUsage?.hit('mika')
      if(!item&&g.action==='watch'&&!goal.action){
        scope(g)
        if(g.source!=='results'){
          const preferred=tasks.preferences()
          Object.assign(g,preferred,{minutes:goal.minutes??preferred.minutes})
        }
      }
      if(g.action==='remember'&&(!['release','complete','reserve'].includes(g.rule)||item))return tasks.review(g,item)
      if(pair(g)&&!sharing(g)&&item)g.reservation=item
      if(item){g.fixed=true;g.explicit=!!(!goal.action||goal.explicit)}
      const m=save(g,item&&(!pair(g)||sharing(g))?[{item}]:[],peer)
      return review(m)
    }
    async function interpret({text,local,rows,advice,live,reference=api.context?.(),scope:origin}){
      if(!online()||!advice.routing?.managed)return
      const prev=previous(),token=epoch
      const slots=input(text)
      const model=advice.agent===1?advice.goal:null
      if(!slots.action&&!model?.action)return
      const device=!model&&advice.localTask?await wait(advice.localTask,120):null
      if(!online()||!live()||token!==epoch||previous()!==prev)return
      const goal=G.combine({text,prior:prev?.goal,local:local||T.plan(text),device,model,preference:tasks.preferences()})
      if(!goal)return
      if(goal.source==='results'&&goal.edited)goal.scope=prev?.goal.scope
      else if(!goal.edited)scope(goal,origin)
      const filters=NekoExplore.interpret(text)
      goal.air=filters.air||(goal.edited&&!goal.changed&&prev?.goal.air)||''
      const result=answer=>({question:text,answer,items:[],layout:'empty',route:'agent',plan:{...T.plan(''),intent:'recommend'},
        routing:advice.routing,engine:'catalog',orchestrated:false})
      if(['stop','scene'].includes(goal.action))return result(tr('Durante el episodio, toca a Mika en el reproductor.',
        'During the episode, select Mika in the player.'))
      const peers=pair(goal)?people(goal):[]
      const peer=peers.find(p=>p.id===prev?.peer&&goal.edited)?.id||(peers.length===1?peers[0].id:'')
      const mine=()=>live()&&online()&&epoch===token&&prev===previous()
      const recent=pair(goal)&&!sharing(goal)||goal.changed?[]:rows.map(r=>r.item).filter(G.safe)
      const named=(!pair(goal)||sharing(goal))&&!goal.changed?pool(goal).filter(r=>G.safe(r)&&G.contains(slots.q,r.title)&&G.fold(r.title).length>2):[]
      const matches=named.sort((a,b)=>b.title.length-a.title.length).filter((r,i,a)=>r.title.length===a[0].title.length&&a.findIndex(v=>same(v,r))===i)
      if(matches.length>1)return result(tr('Hay varias ediciones. Abre la ficha que quieres usar.','Several editions match. Open the one you want.'))
      const identified=matches[0]
      let choices=[]
      const standing=goal.action==='remember'&&!['reserve','release','complete'].includes(goal.rule)
      const demonstrative=/\b(esa|este|esta|este titulo|that one|this one|this|guardala|guardalo)\b/.test(slots.q)
      const fixed=identified||(!goal.changed&&(!pair(goal)||sharing(goal))&&demonstrative&&!goal.another&&!goal.edited&&(reference||prev?.choices[0]?.item||recent[0]))
      if(goal.ordinal){
        const selected=(prev?.offered?.length&&!goal.changed&&prev.goal.audience===goal.audience?prev.offered:recent.map(item=>({item})))[goal.ordinal-1]
        if(!selected||pair(goal)&&!sharing(goal)&&selected.peer!==peer)return result(tr('No veo esa opción. ¿Qué título quieres usar?','Which title should I use? That option is unavailable.'))
        choices=[selected]
      }else if(fixed&&G.safe(fixed))choices=[{item:fixed}]
      else if(sharing(goal))return result(tr('¿Qué título quieres añadir a la lista compartida?','Which title should I add to the shared list?'))
      else if(!standing){
        choices=await wait(candidates(goal,peer,mine),6500)||[]
        if(!mine())return
        const first=prev?.choices[0]?.item
        if(goal.another&&first)choices=choices.filter(r=>!same(r.item,first))
        else if(goal.edited&&!goal.changed&&first)choices.sort((a,b)=>Number(same(b.item,first))-Number(same(a.item,first)))
      }
      if(!mine())return
      if(!pair(goal)&&choices.length&&(fixed||goal.ordinal)&&goal.action!=='remember'){
        const selected=choices[0].item
        if(!G.rank([selected],goal,api).length||goal.source!=='catalog'&&!pool(goal).some(r=>same(r,selected)))
          return result(tr('Esa opción no cumple los filtros. ¿Qué quieres cambiar?','That choice conflicts with your filters. What should change?'))
      }
      goal.fixed=!!(goal.ordinal||fixed||goal.edited&&prev?.goal.fixed&&!goal.another)
      const m=save(goal,choices,peer)
      const parts=[pair(goal)?tr('Para dos','For two'):goal.source==='results'?tr('En tus resultados','In your results'):goal.source==='saved'?tr('Mi lista','My list'):tr('Tu plan','Your plan'),
        goal.minutes&&label(goal.minutes),goal.deadlineHHMM,goal.format&&tr(goal.format==='movie'?'Películas':'Series',goal.format==='movie'?'Movies':'Series'),
        ...goal.include.map(tag),...goal.exclude.map(g=>tr('Sin ','Without ')+tag(g))].filter(Boolean)
      if(model?.action)advice.routing.answerSource='mixed'
      const empty=!choices.length&&!standing&&(!pair(goal)||peer)
      const turn=result(empty?tr('No encontré títulos con esos filtros. ¿Cuál quieres cambiar?',
        'No titles fit these filters. Which one would you change?'):parts.join(' · '))
      turns.set(turn,m)
      return turn
    }
    const actionLabel=g=>({list:tr('Crear lista','Create list'),download:tr('Revisar descargas','Review downloads'),
      remember:tr('Revisar encargo','Review task'),handoff:tr('Enviar plan','Send plan'),recap:tr('Resumen','Recap')})[g.action]||
      (pair(g)?tr('Planear juntos','Plan together'):tr('Revisar plan','Review plan'))
    function render(turn){
      const m=turns.get(turn)
      if(!m)return null
      const holder=el('div','ma-inline')
      if(!valid(m))return null
      const row=m.choices[0]?.item
      if(row)holder.append(api.pic(api.cover(row),'',false),el('strong','',row.title))
      holder.append(btn('ma-link',actionLabel(m.goal),()=>review(m),'glint',17))
      return holder
    }
    const expired=()=>api.notice(tr('El plan cambió. Vuelve a abrirlo.','The plan changed. Open it again.'))
    const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s)%60).padStart(2,'0')
    function review(m){
      if(!valid(m)){expired();return false}
      const g=m.goal
      if(g.action==='remember'&&(!['reserve','release','complete'].includes(g.rule)||m.choices.length===1))return tasks.review(g,m.choices[0]?.item)
      const title=el('h2','',actionLabel(g))
      const focus=document.activeElement
      const panel=globalThis.nekoMikaPresence?.panel?.({kind:'plan',title:title.textContent})
      if(panel===false)return false
      if(!panel)close()
      const root=dialog=panel||el('dialog')
      root.classList.add('ma-plan')
      if(panel){root.classList.add('ma-docked');root.setAttribute('open','')}
      const head=el('header'),body=el('section'),footer=el('footer')
      title.tabIndex=-1
      title.autofocus=!panel
      root.setAttribute('aria-label',title.textContent)
      root.addEventListener('keydown',event=>{if(!panel||event.key!=='Escape')event.stopPropagation()})
      const guide=panel&&globalThis.NekoAvatars?.mika(null,36)
      const react=mood=>{if(guide)NekoAvatars.react(guide,mood)}
      head.append(guide||api.icon('glint',22),title,btn('ma-icon',tr('Cerrar','Close'),close,'close',18,false))
      root.append(head,body,footer)
      let delay
      root.addEventListener('close',()=>{
        clearTimeout(delay)
        if(root===dialog){dialog=null;serial++}
        if(!panel){
          root.remove()
          if(focus?.isConnected&&!dialog)focus.focus({preventScroll:true})
        }
      },{once:true})
      if(panel)title.focus({preventScroll:true})
      else{document.body.append(root);root.showModal()}
      const back=panel?()=>{if(valid(m))review(m)}:undefined
      const editTask=(goal,row)=>{
        if(!panel)close()
        tasks.review(goal,row,undefined,back)
      }
      const toolbar=el('div','ma-strip'),view=el('div','ma-view')
      view.setAttribute('aria-live','polite')
      const info=txt=>el('p','',txt)
      const fail=txt=>{react('curious');view.replaceChildren(info(txt))}
      const action=(name,handler,glyph='check')=>btn('ma-primary',name,handler,glyph,18)
      const option=(container,name,values,value,change)=>{
        const box=el('label'),input=el('select')
        box.append(el('span','',name),input)
        for(const [key,caption] of values)input.append(new Option(caption,key))
        input.value=value
        input.onchange=()=>change(input.value)
        container.append(box)
        return input
      }
      if(['watch','download','list'].includes(g.action)&&!g.handoff&&!g.wifi&&!sharing(g)){
        option(toolbar,tr('Plan','Plan'),[['solo',tr('Para mí','For me')],['pair',tr('En pareja','Together')],['download',tr('Viaje','Travel')],['list',tr('Lista','List')]],
          g.action==='watch'?g.audience:g.action,value=>{
            const changed=(value==='pair')!==pair(g)
            const next={...(changed?defaults():g),minutes:g.minutes,deadlineHHMM:g.deadlineHHMM,action:['list','download'].includes(value)?value:'watch',
              audience:value==='pair'?'pair':'solo'}
            if(value==='pair')next.source='shared'
            const keep=value!=='list'&&(!changed||value==='pair'&&g.explicit)
            open(next,keep?m.choices[0]?.item:null)
          })
      }
      const timed=['watch','download','handoff'].includes(g.action)
      if(timed){
        const time=el('label'),input=el('input')
        input.type='number';input.inputMode='numeric';input.min=0;input.max=1440;input.placeholder=tr('Opcional','Optional');input.value=g.minutes||''
        time.append(el('span','',tr('Minutos','Minutes')),input)
        toolbar.append(time)
        input.oninput=()=>{
          clearTimeout(delay);serial++;footer.replaceChildren()
          view.removeAttribute('aria-busy')
          react('idle')
          if(!input.validity.valid||!Number.isInteger(Number(input.value))){fail(tr('Usa entre 0 y 1440 minutos.','Use 0 to 1440 minutes.'));return}
          g.minutes=Number(input.value)
          schedule()
        }
        if(g.deadlineHHMM){
          const box=el('label'),end=el('input')
          end.type='time';end.value=g.deadlineHHMM
          end.oninput=()=>{g.deadlineHHMM=end.value;reload()}
          box.append(el('span','',tr('Hasta','Until')),end);toolbar.append(box)
        }
      }
      if(pair(g)){
        const peers=people(g)
        if(m.peer&&!peers.some(p=>m.peer===p.id)){
          m.peer=''
          if(!sharing(g))m.choices=[]
        }else if(!m.peer&&peers.length===1)m.peer=peers[0].id
        option(toolbar,tr('Con','With'),[['',tr('Elige a alguien','Choose someone')],...peers.map(p=>[p.id,p.name])],m.peer,id=>{
          m.peer=id;m.offered=[];if(!sharing(g))m.choices=[];reload()
        })
      }
      body.append(toolbar,view)
      const more=el('details'),summary=el('summary','',tr('Ajustar y guardar','Adjust and save'))
      more.append(summary)
      const tools=el('div','ma-tools')
      if(!pair(g)){
        const scopes=[['catalog',tr('Catálogo','Catalog')],['saved',tr('Mi lista','My list')],['continue',tr('Continuar','Continue')]]
        if(g.scope)scopes.unshift(['results',tr('Estos resultados','These results')])
        option(tools,tr('Buscar en','Search in'),scopes,g.source||'catalog',
          value=>{g.source=value;m.choices=[];m.offered=[];g.fixed=false;g.explicit=false;reload()})
        tools.append(btn('ma-link',tr('Ver filtros','View filters'),()=>{close();api.explore(g)},'search',16))
      }
      tools.append(btn('ma-link',tr('Mis encargos','My tasks'),()=>{if(!panel)close();tasks.manage(back)},'history',16),
        btn('ma-link',tr('Descartar plan','Discard plan'),forget,'close',16))
      more.append(tools);body.append(more)
      more.open=!!m.expanded
      more.ontoggle=()=>{if(root.open)m.expanded=more.open}
      function schedule(){
        clearTimeout(delay)
        delay=setTimeout(()=>{if(root.open)reload()},360)
      }
      const preview=(row,note)=>{
        const line=el('div','ma-feature'),copy=el('div')
        copy.append(el('strong','',row.title),info(note))
        line.append(api.pic(api.cover(row),'',false),copy)
        return line
      }
      function offerReminder({show,reminder:{single,minutes,resumed}},next){
        const {item,seconds}=single.entries[0]
        const allowed=()=>profile&&session&&W.remind&&!inRoom()&&!globalThis.nekoTVSession&&W.valid(single)&&
          !tasks.reserved?.(item)&&!current()?.reserved?.(item)?.length
        if(!allowed())return false
        const where=T.format(item)==='movie'?tr('Película','Movie'):'Ep. '+item.number
        const left=(single.estimated?'≈ ':'')+label(single.used)
        const remaining=tr('Faltan '+left,left+' left')
        const start=seconds?' · '+clock(seconds):''
        const note=el('div','ma-proof ma-reminder')
        note.append(api.icon('clock',17),el('span','',tr('Te aviso en ','I’ll remind you in ')+label(minutes)))
        view.replaceChildren(preview(show,where+start+' · '+remaining),note,
          info(tr('El tiempo cuenta mientras ves el video. Puedes cancelar el aviso en Mika.',
            'Only playback counts. You can cancel the reminder in Mika.')))
        next(tr('Ver con aviso','Watch with reminder'),async()=>{
          if(!allowed())return expired()
          const latest=api.preferred(show)
          if(!!latest!==resumed||latest&&(!same(latest,item)||String(latest.number)!==item.number||
            Math.floor(latest.seconds||0)!==seconds)){
            api.notice(tr('Tu progreso cambió. Revisa el punto de inicio.','Your progress changed. Review where to start.'))
            return reload()
          }
          if(!W.start(single))return expired()
          if(!W.remind(item,minutes)){W.clear();return expired()}
          forget();api.leave()
          try{await api.play({...item,jumpTime:seconds})}
          catch{
            if(!enabled()||!W.active(item))return
            W.clear()
            api.notice(tr('No pude iniciar la reproducción.','I couldn’t start playback.'))
          }
        },'play')
        return true
      }
      async function reload(chosen){
        clearTimeout(delay)
        tools.querySelectorAll('.ma-extra').forEach(b=>b.remove())
        const id=++serial
        const live=()=>root.open&&valid(m)&&serial===id
        footer.replaceChildren();view.replaceChildren()
        if(!live())return
        view.setAttribute('aria-busy','true')
        react('search')
        try{await showPlan(chosen,live)}
        catch{if(live())fail(tr('No pude abrir el plan.','Could not open the plan.'))}
        finally{
          if(root.open&&serial===id){
            view.removeAttribute('aria-busy')
            if(guide?.dataset.mood==='search')react(view.querySelector('.ma-proof')?'happy':'idle')
          }
        }
      }
      async function showPlan(chosen,live){
        if(toolbar.querySelector('input:invalid')){
          fail(tr('Usa entre 0 y 1440 minutos.','Use 0 to 1440 minutes.'))
          return
        }
        if(pair(g)&&!m.peer){
          fail(sharing(g)?tr('Elige a quién proponerle el título.','Choose who to share the title with.'):tr('Elige con quién ver. Solo usaré su lista compartida.','Choose who to watch with. Only your shared list will be used.'))
          footer.append(action(tr('Amigos','Friends'),()=>{close();api.leave();current()?.people?.()},'heart'))
          return
        }
        if(G.until(g.deadlineHHMM)<0){
          fail(tr('Elige una hora de hoy que aún no haya pasado.','Choose a time later today.'))
          return
        }
        view.append(info(tr('Revisando disponibilidad…','Checking availability…')))
        if(!m.choices.length){
          const found=await wait(candidates(g,m.peer,live),6500)
          if(!live())return
          m.choices=found||[];m.offered=m.choices.slice(0,4)
        }
        let pick=m.choices[0],row=pick?.item
        if(!row){
          fail(pair(g)?tr('No encontré un título compartido con esos filtros.','No shared title fits those filters.'):
            tr('No hay títulos que cumplan el plan. Prueba otros filtros.','No titles fit this plan. Try different filters.'))
          if(pair(g)){
            const label=el('label'),query=el('input'),matches=el('div','ma-tools')
            query.type='search';query.maxLength=100;query.autocomplete='off'
            label.append(el('span','',tr('Proponer otro título','Suggest another title')),query)
            view.append(label,matches)
            query.oninput=()=>{
              const term=G.fold(query.value)
              matches.replaceChildren()
              if(!live()||term.length<2)return
              const rows=NekoExplore.index().filter(r=>G.fold(r.title).includes(term)&&G.safe(r)&&!T.upcoming(r))
                .sort((a,b)=>a.title.length-b.title.length).slice(0,4)
              for(const item of rows)matches.append(btn('ma-link',item.title+(item.year?' · '+item.year:''),()=>{
                if(!live())return
                g.reservation=item;m.choices=[];m.offered=[];reload()
              },'plus',15))
              if(!rows.length)matches.append(info(tr('Prueba otro nombre.','Try another name.')))
            }
          }
          footer.append(action(pair(g)?tr('Lista compartida','Shared list'):tr('Explorar','Explore'),()=>{
            close();api.leave()
            if(pair(g))current()?.lists?.()
            else api.explore(g)
          },'search'))
          return
        }
        if(sharing(g)){
          view.replaceChildren(preview(row,people(g).find(p=>p.id===m.peer)?.name||''))
          footer.append(action(tr('Revisar con quién compartir','Review sharing'),()=>{
            if(!live()||!people(g).some(p=>p.id===m.peer))return expired()
            close();api.leave()
            if(!current()?.mikaSave?.(m.peer,row))expired()
          },'heart'))
          return
        }
        if(g.action==='list'){
          const rows=m.choices.map(p=>p.item)
          view.classList.add('ma-list')
          view.replaceChildren(...rows.map(item=>preview(item,[item.year,...(item.genres||[]).slice(0,2).map(tag)].filter(Boolean).join(' · '))))
          footer.append(action(tr('Editar lista','Edit list')+' · '+rows.length,()=>{
            if(!live())return
            close();api.leave();api.collections.draft(rows,'')
          },'library'))
          return
        }
        const another=btn('ma-link',tr('Otra opción','Another pick'),()=>{
          if(live()){m.choices.push(m.choices.shift());reload()}
        },'related',17)
        if(m.choices.length>1)footer.append(another)
        const next=(name,run,icon)=>footer.append(action(name,()=>{if(live())run();else expired()},icon))
        if(g.action==='recap'||g.action==='remember'){
          view.replaceChildren(preview(row,row.year||''))
          next(actionLabel(g),()=>{if(g.action==='recap'){close();recap(row)}else editTask(g,row)},'glint')
          return
        }
        let result=await wait(resolve(pick,g,api,live,chosen),8500)
        if(!live())return
        if(!result?.plan?.entries.length&&!pair(g)&&!g.fixed&&!chosen&&m.choices.length>1){
          const others=m.choices.slice(1,globalThis.nekoLimitPrefetch?2:4)
          const check=async other=>{
            const data=await wait(resolve(other,g,api,live),5500)
            if(!data?.plan?.entries.length)throw Error()
            return {other,data}
          }
          const fallback=await wait(Promise.any(others.map(check)),5700)
          if(!live())return
          if(fallback){
            pick=fallback.other;result=fallback.data;row=pick.item
            m.choices=[pick,...m.choices.filter(v=>v!==pick)]
          }
        }
        if(!live())return
        const plan=result?.plan
        if(!plan?.entries?.length){
          if(result?.reminder&&offerReminder(result,next))return
          const reason={duration:tr('Duración sin verificar','Runtime not verified'),time:tr('No cabe en ese tiempo','Not enough time'),
            checkpoint:tr('Confirmen dónde empezar','Confirm where to start'),expired:tr('La hora ya pasó','Deadline passed')}[result?.reason]||
            tr('No pude confirmar la edición o el episodio.','I couldn’t verify the edition or episode.')
          view.replaceChildren(preview(row,reason))
          if(result?.reason==='checkpoint'){
            const number=el('input')
            number.type='number';number.min=1;number.value=result.number;number.setAttribute('aria-label',tr('Episodio','Episode'))
            const field=el('label')
            field.append(el('span','',tr('Episodio inicial','First episode')),number);view.append(field)
            next(tr('Usar este episodio','Use this episode'),()=>{if(number.value&&number.checkValidity())reload(number.value)})
          }else next(tr('Ver ficha','Details'),()=>{close();api.leave();api.details(row)},'right')
          return
        }
        const first=plan.entries[0],last=plan.entries.at(-1)
        const stamp=first.seconds?' · '+clock(first.seconds):''
        const eps=T.format(row)==='movie'?tr('Película','Movie'):'Ep. '+plan.item.number+(last!==first?' – '+last.item.number:'')
        const minutes=(plan.estimated?'≈ ':'')+label(plan.used)
        const finish=new Date(Date.now()+plan.used*60000).toLocaleTimeString(globalThis.NekoLocale?.english?'en-US':'es-CO',{hour:'2-digit',minute:'2-digit'})
        const details=[eps+stamp,minutes,g.action==='watch'&&tr('Hasta las ','Until ')+finish].filter(Boolean)
        view.replaceChildren(preview(result.show||row,details.join(' · ')))
        const proof=el('div','ma-proof')
        const caption=g.action==='download'?tr('Confirma cada archivo disponible.','Confirm each available file.'):
          g.action==='handoff'?tr('El otro dispositivo deberá aceptar el plan.','The other device must accept the plan.'):
          last!==first?tr('Pausa después del episodio ','Stop after episode ')+last.item.number:tr('Pausa al terminar','Stop at the end')
        proof.append(api.icon('clock',17),el('span','',caption));view.append(proof)
        if(plan.entries.length>1&&plan.entries.length<=12){
          const track=el('div','ma-track')
          track.setAttribute('aria-hidden','true')
          for(const e of plan.entries){
            const segment=el('i')
            segment.style.flexGrow=String(e.duration-e.seconds)
            track.append(segment)
          }
          view.append(track)
        }
        if(plan.estimated)view.append(info(tr('Tiempo estimado según la ficha.','Estimated from the catalog runtime.')))
        if(pair(g)){
          next(tr('Revisar invitación','Review invite'),()=>{
            close();api.leave()
            if(!current()?.mikaInvite?.(m.peer,plan))expired()
          },'heart')
          return
        }
        if(g.action==='download'){
          next(tr('Preparar','Prepare')+' · '+plan.entries.length,async()=>{
            if(!W.valid(plan))return expired()
            footer.replaceChildren()
            const status=el('div','ma-downloads')
            view.append(status)
            for(const e of plan.entries){
              if(!live())return
              const out=info('Ep. '+e.item.number+' …')
              status.append(out)
              const outcome=await api.download(e.item,()=>live()&&W.valid(plan),g.wifi)
              if(!live())return
              out.textContent='Ep. '+e.item.number+' · '+(outcome?.label||outcome)
              if(outcome?.pending||navigator.onLine===false||g.wifi&&(!globalThis.nekoTaskWifi||globalThis.nekoLimitPrefetch))break
            }
            next(tr('Ver descargas','Open downloads'),()=>{close();api.downloads()},'download')
          },'download')
        }else if(g.action==='handoff'){
          next(tr('Revisar envío','Review handoff'),()=>editTask(g,{...plan.item,seconds:first.seconds}),'right')
        }else{
          next(tr('Empezar','Start'),()=>{
            if(inRoom())
              return fail(tr('Sal de la sala antes de empezar un plan individual.','Leave the room before starting a solo plan.'))
            if(!W.start(plan))return expired()
            forget();api.leave();api.play({...plan.item,jumpTime:first.seconds})
          },'play')
        }
        tools.querySelectorAll('.ma-extra').forEach(b=>b.remove())
        for(const [name,action,rule,icon] of [
          [tr('Otro dispositivo','Another device'),'handoff','','devices'],
          [tr('Reservar para dos','Keep for two'),'remember','reserve','heart'],
          [tr('Avisar de estrenos','New episode alerts'),'remember','release','bolt']]){
          tools.append(btn('ma-link ma-extra',name,()=>{
            if(!live()||!W.valid(plan))return expired()
            editTask({...g,action,rule},{...plan.item,seconds:first.seconds})
          },icon,16))
        }
      }
      reload()
      return true
    }
    function scene(body,row,modal,{inline=false}={}){
      if(!enabled()||!G.safe(row)||T.format(row)!=='series')return
      const box=el(inline?'div':'details','ma-pause'),actions=el('div','ma-tools')
      if(!inline)box.append(el('summary','',tr('Mika · Este episodio','Mika · This episode')))
      box.append(actions)
      body.append(box)
      const reply=el('p')
      reply.setAttribute('aria-live','polite')
      if(!current()?.guest?.()&&(current()?.tvMode?.()!=='watch'||current()?.mikaHost?.()))actions.append(btn('ma-link',tr('Parar al terminar','Stop after this'),()=>{
        if(modal.open&&box.isConnected&&enabled()&&W.stopAfter(row))modal.close()
      },'clock',16))
      if(online()&&state.ratingsOnline!==false&&+row.number>1&&G.through(row,api)>=+row.number-1&&!current()?.active?.()){
        const form=el('form'),question=el('input')
        question.maxLength=180
        question.placeholder=inline?tr('¿Ya lo había visto?','Have I seen this?'):tr('¿Ya conozco a este personaje?','Have I met this character?')
        question.setAttribute('aria-label',question.placeholder)
        let pending=false
        const live=()=>modal.open&&box.isConnected&&online()&&!current()?.active?.()
        const request=async message=>{
          if(!live()||pending)return
          pending=true
          box.setAttribute('aria-busy','true')
          reply.textContent=tr('Revisando episodios anteriores…','Checking earlier episodes…')
          const call=(key,value)=>window.webkit.messageHandlers[key].postMessage({profileID:profile,session,value})
          const r=await wait(Promise.resolve().then(()=>NekoMika.scene({
            reference:row,current:Number(row.number),message,call,live,state,pack:api.pack
          })),24000)
          pending=false
          box.removeAttribute('aria-busy')
          if(live())reply.textContent=r?.answer||r?.error||tr('No tengo evidencia suficiente.','There is not enough evidence.')
        }
        actions.append(btn('ma-link',tr('Resumen anterior','Prior recap'),()=>request(''),'history',16))
        form.append(question,btn('ma-icon',tr('Preguntar','Ask'),()=>{if(question.value.trim())request(question.value.trim())},'right',18,false))
        form.onsubmit=e=>{e.preventDefault();if(question.value.trim())request(question.value.trim())}
        box.append(el('small','',tr('Solo con datos del episodio ','Using only information from episode ')+(+row.number-1)),form)
      }
      if(!actions.childElementCount)box.remove()
      else box.append(reply)
    }
    return {open,review,enabled,online,input,prior,arrange,interpret,render,scene,home,refresh,homeState,forget,reset,
      resume:()=>previous()?review(memory):open({},api.context?.()),get active(){return !!dialog?.open}}
  }
  globalThis.NekoMikaAgent=Object.freeze({connect,resolve})
})()
