;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const list=v=>Array.isArray(v)?v:[]
  const num=n=>/^\d{1,5}(\.\d{1,3})?$/.test(String(n))
  const id=r=>(r.source||'jk')+'/'+r.slug
  const clean=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const text=(s,n=180)=>typeof s==='string'?s.slice(0,n).trim():''
  const safe=r=>r&&typeof r.slug==='string'&&/[a-z0-9]/i.test(r.slug)&&/^(jk|tio|av|yt)$/.test(r.source||'jk')&&/^[\w.-]{1,290}$/.test(r.slug)&&!!text(r.title)&&!r.isAdult&&!r.adult
  const stamp=t=>Number.isFinite(t)&&t>0&&t<=Date.now()+3600000?t:0
  const seconds=n=>Number.isFinite(n)&&n>=0&&n<86400?n:0
  const two=n=>String(Math.floor(n)).padStart(2,'0')
  const clock=t=>(t>=3600?Math.floor(t/3600)+':'+two(t/60%60):Math.floor(t/60))+':'+two(t%60)
  const reduced=r=>({source:r.source||'jk',slug:r.slug,title:text(r.title),type:text(r.type,50),year:text(String(r.year||''),4),genres:list(r.genres).map(s=>text(s,40)).filter(Boolean).slice(0,12),
    ...(num(r.number)?{number:String(r.number),seconds:seconds(r.seconds),duration:seconds(r.duration),seenAt:stamp(r.seenAt),completed:r.completed===true,next:num(r.next)?String(r.next):''}:{})})
  const keys=v=>list(v).filter(k=>typeof k==='string'&&/^(jk|tio|av|yt)\/[\w.-]{1,290}$/.test(k)).slice(0,200)
  function restore(x){
    return {auto:keys(x?.auto),intros:Object.fromEntries(Object.entries(x?.intros||{}).filter(([k,v])=>keys([k]).length&&Number.isInteger(v)&&v>0&&v<=600).slice(-200)),
      pins:list(x?.pins).filter(p=>safe(p?.row)&&num(p.row.number)&&seconds(p.time)===p.time).slice(0,300).map(p=>({row:reduced(p.row),time:p.time,label:text(p.label,80)}))}
  }
  function subtitles(data){
    const time=s=>s.replace(',','.').split(':').reduce((a,n)=>a*60+Number(n),0)
    const cues=[]
    for(const block of data.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/)){
      const parts=block.trim().split('\n')
      const line=parts.findIndex(s=>s.includes('-->'))
      if(line<0)continue
      const range=parts[line].match(/^\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})\s+-->\s+((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})(?:\s.*)?$/)
      if(!range)continue
      const start=time(range[1]),end=time(range[2]),value=parts.slice(line+1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g,'').slice(0,512).trim()
      if(value&&end>start&&end<86400)cues.push({start,end,value})
      if(cues.length===15000)break
    }
    return cues.sort((a,b)=>a.start-b.start)
  }
  function activeCue(cues,at){
    let l=0,r=cues.length
    while(l<r){const m=(l+r)>>1;if(cues[m].start<=at)l=m+1;else r=m}
    return cues.slice(Math.max(0,l-4),l).filter(c=>c.end>at).map(c=>c.value).join('\n')
  }
  function saga(show,index){
    const root=s=>clean(s.split(/[:：]/)[0]).replace(/\s+(?:\d+(?:st|nd|rd|th)?(?: season)?|season \d+|movie|pelicula|ova|final season|ii|iii|iv)$/,'').trim()
    const name=root(show.title),byID=new Map(index.map(row=>[id(row),row])),out=new Map()
    const push=row=>{if(safe(row))out.set(id(row),{...byID.get(id(row)),...row})}
    if(name.length>=4)for(const row of index)if(root(row.title)===name)push(row)
    for(const row of list(show.seriesLinks))push(row)
    push(show)
    return [...out.values()].sort((a,b)=>(+a.year||9999)-(+b.year||9999)||a.title.localeCompare(b.title,'es',{numeric:true})).slice(0,100)
  }
  function yearStats(history,year){
    const rows=history.filter(h=>stamp(h.seenAt)&&new Date(h.seenAt).getFullYear()===year)
    const titles=new Map(),genres=new Map()
    let duration=0,finished=0
    for(const row of rows){
      titles.set(id(row),(titles.get(id(row))||0)+1)
      for(const g of list(row.genres))genres.set(g,(genres.get(g)||0)+1)
      duration+=Math.min(seconds(row.seconds),seconds(row.duration)||seconds(row.seconds))
      if(row.completed||row.duration>0&&row.seconds>=Math.max(row.duration-12,row.duration*.85))finished++
    }
    return {rows,titles:titles.size,finished,minutes:Math.floor(duration/60),genres:[...genres].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([s])=>s)}
  }
  function tonight(rows,budget){
    let room=budget
    const result=[],used=new Set()
    for(const row of rows){
      const minutes=Math.ceil(row.minutes)
      if(minutes>room||!(minutes>0)||used.has(id(row)))continue
      result.push({...row,minutes});used.add(id(row));room-=minutes
      if(result.length===5)break
    }
    return result
  }
  function snapshot(state,remember){
    const valid=row=>safe(row)&&remember(row)
    const serialize=rows=>list(rows).filter(safe).map(reduced)
    return {format:'neko-journal-1',date:Date.now(),saved:serialize(state.saved),history:serialize(state.history.filter(valid)),likes:serialize(state.likes),
      dislikes:serialize(state.dislikes),genres:state.genres,avoidGenres:state.avoidGenres,pins:restore(state.journal).pins.filter(p=>valid(p.row))}
  }
  function merge(state,input,remember){
    if(input?.format!=='neko-journal-1'||!Array.isArray(input.saved)||!Array.isArray(input.history))throw Error(uiText('Archivo de perfil incorrecto.'))
    const combine=(a,b,key)=>{
      const m=new Map(a.map(r=>[key(r),r]))
      for(const row of b){
        const old=m.get(key(row))
        if(!old||stamp(row.seenAt)>stamp(old.seenAt))m.set(key(row),row)
      }
      return [...m.values()]
    }
    const collect=k=>list(input[k]).slice(0,10000).filter(safe).map(reduced)
    const next={...state}
    next.saved=combine(state.saved,collect('saved'),id)
    const choice=new Set([...state.likes,...state.dislikes].map(id))
    for(const key of ['likes','dislikes'])next[key]=combine(state[key],collect(key).filter(r=>!choice.has(id(r))),id).slice(0,200)
    const taken=new Set([...state.genres,...state.avoidGenres])
    for(const key of ['genres','avoidGenres'])next[key]=[...new Set([...state[key],...list(input[key]).map(x=>text(x,40)).filter(g=>g&&!taken.has(g))])].slice(0,64)
    next.history=combine(state.history,collect('history').filter(r=>r.number&&remember(r)),r=>id(r)+'/'+r.number).sort((a,b)=>stamp(b.seenAt)-stamp(a.seenAt))
    const pins=restore({pins:input.pins}).pins.filter(p=>remember(p.row))
    next.journal={...state.journal,pins:combine(state.journal.pins,pins,p=>id(p.row)+'/'+p.row.number+'/'+p.time).slice(0,300)}
    if(new TextEncoder().encode(JSON.stringify(next)).length>=5900000)throw Error(uiText('El perfil combinado supera el espacio disponible.'))
    return next
  }
  function connect(api){
    const {el,btn,icon,state,pack,persist,pic,cover,remember,sameShow,completed,shelf}=api
    state.journal??=restore()
    const enabled=row=>safe(row)&&remember(row)&&!globalThis.nekoLimitPrefetch&&state.journal.auto.includes(id(row))
    const action=(label,fn,glyph='glint')=>btn('nj-button',label,fn,glyph,18)
    const hint=s=>el('p','nj-info',s)
    function modal(title,host=document.body){
      const d=el('dialog','nj'),head=el('div','nj-head'),body=el('div','nj-body')
      head.append(icon('mascot',34),el('h2','',title),btn('nj-close',uiText('Cerrar'),()=>d.close(),'close',19,false))
      d.setAttribute('aria-label',title)
      d.append(head,body);host.append(d)
      d.onclose=()=>d.remove()
      d.addEventListener('keydown',e=>e.stopPropagation())
      d.onclick=e=>{if(e.target===d&&e.clientX>=0){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()}}
      d.showModal()
      return {d,head,body}
    }
    function picker(accept,limit,fn){
      const profile=accept.includes('json')
      const pick=el('label','nj-pick'),file=el('input'),feedback=hint('')
      file.type='file';file.accept=accept
      const label=profile?uiText('Importar perfil'):uiText('Elegir archivo')
      file.setAttribute('aria-label',profile?label:uiText('Cargar subtítulos'))
      const fail=reason=>{
        feedback.classList.add('nj-error')
        feedback.textContent=reason
      }
      pick.append(icon('folder',19),el('span','',label),file)
      feedback.setAttribute('role','status')
      let revision=0
      file.onchange=async()=>{
        const f=file.files?.[0]
        if(!f)return
        const ticket=++revision
        const current=()=>ticket===revision&&file.isConnected&&file.closest('dialog')?.open
        file.closest('.nj-body')?.querySelector('.nj-merge')?.remove()
        file.value=''
        feedback.classList.remove('nj-error')
        feedback.textContent=''
        if(f.size>limit){fail(uiText('El archivo es demasiado grande. Máximo ')+(limit/1000000).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO')+' MB.');return}
        try{
          const value=await f.text()
          if(current())fn(value,feedback,f.name,fail)
        }catch{if(current())fail(uiText('No pude leer este archivo. Comprueba el formato.'))}
      }
      return [pick,feedback]
    }
    function selectBox(field){
      const box=el('div','nj-select')
      box.append(field,icon('down',15))
      return box
    }
    function stepper({label,initial,min,max,unit,apply}){
      const signed=unit==='delay',step=signed ? 0.1 : 1
      const box=el('div','nj-step'),input=el('input'),warning=el('p','nj-warning')
      warning.setAttribute('role','alert')
      input.type='text';input.inputMode=signed?'decimal':'numeric'
      input.setAttribute('aria-label',label)
      input.setAttribute('aria-description',signed?uiText('Los valores positivos retrasan los subtítulos y los negativos los adelantan.'):uiText('Escribe minutos y segundos separados por dos puntos o el total en segundos.'))
      input.placeholder=signed?'0,0':'m:ss'
      input.maxLength=9
      const format=n=>signed?n.toFixed(1).replace('.',globalThis.NekoLocale?.english?'.':','):clock(n)
      function read(){
        const raw=input.value.trim()
        if(!raw)return NaN
        if(signed)return /^[+-]?(?:\d+(?:[.,]\d?)?|[.,]\d)$/.test(raw)?Number(raw.replace(',','.')):NaN
        const parts=raw.match(/^(\d{1,2}):([0-5]\d)$/)
        return parts?+parts[1]*60+Number(parts[2]):/^\d+$/.test(raw)?+raw:NaN
      }
      const valid=n=>Number.isFinite(n)&&n>=min&&n<=max
      function write(n){
        input.value=valid(n)?format(n):''
        input.removeAttribute('aria-invalid')
        warning.textContent=''
      }
      function commit(){
        const n=read()
        if(!valid(n)){
          input.setAttribute('aria-invalid','true')
          warning.textContent=signed?uiText('Indica un desfase entre −300 y 300 s, con un decimal como máximo.'):uiText('Escribe un tiempo de 0:01 a ')+clock(max)+uiText(' o el total en segundos.')
          return null
        }
        write(n)
        apply?.(n)
        return n
      }
      function move(direction){
        const n=read()
        const value=valid(n)?n:(valid(initial)?initial:0)
        write(Math.min(max,Math.max(min,Math.round((value+direction*step)*10)/10)))
        commit()
      }
      const less=btn('nj-nudge',signed?uiText('Adelantar 0,1 segundos'):uiText('Restar un segundo'),()=>move(-1),'remove',16,false)
      const more=btn('nj-nudge',signed?uiText('Retrasar 0,1 segundos'):uiText('Sumar un segundo'),()=>move(1),'plus',16,false)
      input.onkeydown=e=>{
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(e.key==='ArrowUp'?1:-1)}
        if(signed&&e.key==='Enter'){e.preventDefault();if(commit()!==null)input.blur()}
      }
      input.oninput=()=>{input.removeAttribute('aria-invalid');warning.textContent=''}
      input.onchange=commit
      input.onfocus=()=>input.select()
      box.append(less,input,more)
      write(initial)
      return {box,warning,commit,input}
    }
    const known=()=>NekoExplore.index().filter(safe)
    function accountPanel(container){
      const account=api.account?.()
      if(!account)return
      const section=el('section','nj-account'),title=el('h3'),status=hint(''),body=el('div','nj-account-options')
      const label=el('span'),art=el('span','nj-emblem')
      art.setAttribute('aria-hidden','true')
      art.append(icon('platforms',32),icon('glint',17))
      const local=id=>globalThis.profileBook?.profiles?.find(p=>p.id===id)
      const profile=()=>local(globalThis.profileBook?.active)
      const copy=(en,es)=>globalThis.NekoLocale?.english?en:es
      const access=copy('Your key unlocks every profile. Only share it with people you trust.','La clave da acceso a todos los perfiles. Compártela solo con personas de confianza.')
      let credentials=null,roster=null,selected=null,feedback='',revision=0,timeout=0
      function forget(){
        credentials=roster=selected=null
        clearTimeout(timeout)
        revision++
      }
      async function browse(fields={},note=''){
        const token=++revision
        const found=await account.run('members',fields)
        if(!alive||token!==revision||!found||document.hidden)return
        credentials=fields
        roster=found
        feedback=note
        selected=null
        clearTimeout(timeout)
        if(fields.key)timeout=setTimeout(()=>render('',false),90000)
        render(found.household?'members':'combine')
      }
      title.append(art,label)
      status.setAttribute('role','status')
      section.setAttribute('aria-label',uiText('Cuenta Neko'))
      section.append(title,status,body)
      container.append(section)
      let previous='',expiry=0,mode='',alive=true
      const command=(name,fn,glyph,style='')=>{
        const n=action(name,()=>{if(!account.status.busy)fn()},glyph)
        if(style)n.classList.add(style)
        return n
      }
      const row=(...buttons)=>{
        const r=el('div','nj-actions')
        r.append(...buttons)
        body.append(r)
      }
      const hide=()=>{
        clearTimeout(expiry)
        for(const field of body.querySelectorAll('input,textarea'))field.value=''
      }
      const render=(page='',focus=true)=>{
        hide()
        if(!['members','combine','add','new'].includes(page))forget()
        mode=page
        body.replaceChildren()
        const accountState=account.status
        const cancel=command(uiText('Volver'),()=>render(),'close')
        const name=profile()?.name||uiText('este perfil')
        const about=uiText('Se cifran la lista, gustos, filtros sin texto y ajustes de catálogo y avance de «')+name+'».'
        const rememberText=!state.remember?uiText(' Historial y escenas en pausa.'):
          uiText(' También progreso, escenas y aperturas.')+(state.learning?uiText(' Mika recuerda lo que dejas pendiente.'):uiText(' El aprendizaje está desactivado aquí.'))
        if(!accountState.ready){
          if(accountState.code)row(command(uiText('Reintentar'),()=>account.run('status'),'refresh'))
        }else if(page==='link'){
          body.append(el('strong','',copy('Find your profiles','Encuentra tus perfiles')),hint(access))
          const input=el('input','nj-file')
          input.type='password'
          input.autocapitalize='none';input.autocomplete='off';input.spellcheck=false
          input.setAttribute('autocorrect','off')
          input.placeholder=uiText('Pega la clave de tu otro equipo')
          input.setAttribute('aria-label',uiText('Clave de recuperación'))
          input.maxLength=96
          body.append(input)
          const submit=command(copy('See profiles','Ver perfiles'),()=>{
            const key=input.value.trim()
            if(!/^neko1-[\w-]{43}$/.test(key)){
              input.setAttribute('aria-invalid','true')
              status.textContent=uiText('Introduce la clave completa que empieza por neko1-.')
              input.setCustomValidity(status.textContent)
              input.reportValidity()
              input.focus()
              return
            }
            input.value=''
            browse({key})
          },'user','nj-primary')
          input.oninput=()=>{input.setCustomValidity('');input.removeAttribute('aria-invalid')}
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,cancel)
        }else if(['create','add','upgrade'].includes(page)){
          const create=page==='create',upgrade=page==='upgrade'
          const title=create?uiText('Crear cuenta'):upgrade?copy('Enable shared profiles','Activar perfiles compartidos'):copy('Add a separate profile','Añadir un perfil independiente')
          body.append(el('strong','',title),hint(about+rememberText),hint(access))
          if(create)body.append(hint(uiText('Guarda una copia privada de la clave del llavero. Sin ella ni un equipo conectado no podrás recuperar la cuenta.')))
          body.append(hint(uiText('Los cambios y borrados llegan a todos tus equipos. Chats, vídeos, claves, permisos y títulos para adultos quedan fuera.')))
          const input=el('input','nj-file')
          input.value=name;input.maxLength=24;input.autocomplete='off'
          const caption=copy('Name on this account','Nombre en la cuenta')
          input.setAttribute('aria-label',caption)
          body.append(hint(caption),input)
          const submit=command(create?uiText('Crear y sincronizar'):title,()=>{
            if(!input.value.trim()){input.focus();return}
            account.run(create?'create':upgrade?'household':'addMember',{...credentials,name:input.value.trim()})
          },'check','nj-primary')
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,cancel)
        }else if(page==='new'){
          body.append(el('strong','',copy('A profile for someone else','Un perfil para otra persona')),
            hint(copy('They can choose it on their own device with your account key. Their library starts empty.','Podrá elegirlo en su dispositivo con la clave de la cuenta. Su biblioteca empieza vacía.')),hint(access))
          const input=el('input','nj-file')
          input.placeholder=uiText('Nombre')
          input.setAttribute('aria-label',input.placeholder)
          input.autocomplete='off';input.maxLength=24
          const faces=el('div','nj-faces')
          const labels=NekoAvatars.labels
          const available=labels.findIndex((_,index)=>!roster.members.some(m=>m.avatar===index))
          let avatar=available<0?roster.members.length%labels.length:available
          const pick=index=>{
            avatar=index
            Array.from(faces.children).forEach((face,i)=>face.setAttribute('aria-pressed',String(i===avatar)))
          }
          labels.forEach((label,i)=>{
            const face=btn('nj-face',label,()=>pick(i),'',0,false)
            face.append(NekoAvatars.draw(i,i,40))
            faces.append(face)
          })
          pick(avatar)
          body.append(input,faces)
          const submit=command(uiText('Crear perfil'),async()=>{
            const name=input.value.trim()
            if(!name){input.focus();return}
            const result=await account.run('createMember',{name,avatar,color:avatar})
            if(!result||!alive||mode!=='new')return
            if(result.skipped)browse({},copy('Created on your account. Choose Bring missing profiles here to add it locally.','Creado en tu cuenta. Elige Traer perfiles a este equipo para añadirlo aquí.'))
            else browse({},copy('Profile created. You’re still using ','Perfil creado. Sigues usando ')+profile().name+'.')
          },'plus','nj-primary')
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,command(uiText('Volver'),()=>render('members'),'close'))
        }else if(page==='members'){
          const linked=accountState.linked
          body.append(el('strong','',linked?copy('Profiles on this account','Perfiles de la cuenta'):copy('Which profile is yours?','¿Cuál es tu perfil?')))
          body.append(hint(linked?copy('Press Watch Together during playback. Other profiles can join from Neko on their device.','Pulsa Ver juntos durante la reproducción. Los demás perfiles pueden unirse desde Neko en su dispositivo.'):
            copy('Choose yours to sync it, or add a new one to keep your lists and progress separate.','Elige el tuyo para sincronizarlo o añade uno nuevo para mantener las listas y el progreso por separado.')))
          if(feedback){
            const result=hint(feedback)
            result.setAttribute('role','status')
            body.append(result)
          }
          const list=el('div','nj-household')
          for(const member of roster.members){
            const own=member.id===accountState.memberID,here=local(member.localProfileID)
            const clickable=!linked&&!here
            const tile=el(clickable?'button':'div','nj-member')
            if(own)tile.setAttribute('aria-current','true')
            if(clickable)tile.onclick=()=>{if(!account.status.busy){selected=member;render('combine')}}
            const caption=el('span')
            const status=el('small','',own?copy('Active profile','Perfil activo'):here?
              copy('On this device','En este equipo')+(here.name===member.name?'':' · '+here.name):linked?copy('In the cloud','En la nube'):copy('Use this profile','Usar este perfil'))
            if(own||here||linked)status.prepend(icon(own?'check':here?'platforms':'cloudShelf',15))
            caption.append(el('b','',member.name),status)
            tile.append(NekoAvatars.draw(member.avatar,member.color,50),caption)
            if(clickable)tile.append(icon('right',17))
            list.append(tile)
          }
          body.append(list)
          if(linked){
            if(roster.members.some(m=>!m.localProfileID))row(command(copy('Bring missing profiles here','Traer perfiles a este equipo'),async()=>{
              const result=await account.run('importMembers')
              if(result&&alive&&mode==='members')browse({},copy('Added ','Añadidos ')+result.added+(result.skipped?copy(' · Skipped ',' · Omitidos ')+result.skipped:''))
            },'platforms','nj-primary'))
            const member=roster.member
            if(member&&['name','color','avatar'].some(k=>profile()?.[k]!==member[k])){
              row(command(copy('Use my local name and avatar','Usar mi nombre y avatar locales'),async()=>{
                const result=await account.run('updateMember',{rosterRevision:roster.rosterRevision})
                if(result&&alive&&mode==='members')browse({},copy('Profile updated','Perfil actualizado'))
              },'user'))
            }
            if(roster.members.length<8&&globalThis.profileBook.profiles.length<8){
              row(command(uiText('Crear perfil'),()=>render('new'),'plus'),cancel)
            }else row(cancel)
          }else{
            if(roster.members.length<8)row(command(copy('Add my own profile','Añadir mi propio perfil'),()=>render('add'),'plus','nj-primary'),cancel)
            else row(cancel)
          }
        }else if(page==='combine'){
          const target=selected?selected.name:copy('the original profile','el perfil original')
          body.append(el('strong','',copy('Sync “'+name+'” with “'+target+'”?','¿Sincronizar «'+name+'» con «'+target+'»?')),
            hint(uiText('Se unirán las listas y se usarán los ajustes de la cuenta y el progreso más reciente.')),hint(access))
          if(!selected)body.append(hint(copy('To keep your data separate, enable shared profiles on the original device first.','Para mantener tus datos separados, activa los perfiles compartidos en el dispositivo original primero.')))
          row(command(uiText('Vincular y combinar'),()=>account.run(selected?'selectMember':'link',
            {...credentials,...(selected?{memberID:selected.id}:{})}),'check','nj-primary'),
            command(uiText('Volver'),()=>render(selected?'members':''),'close'))
        }else if(page==='erase'||page==='unlink'){
          const erase=page==='erase'
          body.append(el('strong','',erase?uiText('¿Eliminar la cuenta de todos tus equipos?'):uiText('¿Desconectar «')+name+'»?'),
            hint(erase?uiText('La copia de la nube se borrará definitivamente y la clave dejará de funcionar. Las bibliotecas locales se conservan.'):copy('Your local library and other profiles stay on this device. Keep a copy of your key.','La biblioteca local y los otros perfiles seguirán en este equipo. Conserva una copia de la clave.')))
          if(erase)body.append(hint(copy('This erases all profiles on this account, including other people’s data.','Se borrarán todos los perfiles de la cuenta, incluidos los datos de otras personas.')))
          row(cancel,command(erase?uiText('Eliminar definitivamente'):copy('Disconnect this profile','Desconectar este perfil'),()=>account.run(page,{confirm:true,all:erase}),'clear','nj-danger'))
        }else if(page==='reveal'){
          body.append(hint(access+copy(' Hidden after 45 seconds.',' Se ocultará en 45 segundos.')))
          const field=el('textarea','nj-file nj-secret')
          field.rows=globalThis.nekoPhone||window.innerWidth<560?3:2
          field.readOnly=true;field.autocomplete='off';field.spellcheck=false
          field.setAttribute('aria-label',uiText('Clave privada de recuperación'))
          field.onclick=()=>field.select()
          body.append(field)
          if(!globalThis.nekoPhone)body.append(hint(uiText('El portapapeles universal del Mac puede compartir la clave con tus otros equipos.')))
          row(command(uiText('Copiar clave'),()=>account.run('copy'),'deck','nj-primary'),command(uiText('Ocultar'),()=>render(),'eyeOff'))
          account.run('reveal').then(key=>{
            if(!alive||!field.isConnected||mode!=='reveal'||document.hidden)return
            if(!key){render();return}
            field.value=key
            expiry=setTimeout(()=>render('',false),45000)
            field.focus();field.select()
          })
        }else if(accountState.linked){
          body.append(hint(about+rememberText))
          row(accountState.household?command(copy('Account profiles','Perfiles de la cuenta'),()=>browse(),'user','nj-primary'):
            command(copy('Enable shared profiles','Activar perfiles compartidos'),()=>render('upgrade'),'user','nj-primary'))
          row(command(uiText('Sincronizar ahora'),()=>account.run('sync'),'refresh'),
            command(uiText('Ver clave privada'),()=>render('reveal'),'eye'))
          row(command(uiText('Desconectar'),()=>render('unlink'),'platforms','nj-quiet'),
            command(uiText('Eliminar cuenta'),()=>render('erase'),'clear','nj-quiet'))
        }else{
          body.append(el('strong','',copy('One account, separate profiles','Una cuenta, perfiles separados')),
            hint(copy('Keep your own list, progress and preferences on Mac and iPhone. Invite each other to watch together.','Conserva tu lista, avance y gustos en Mac y iPhone. Invítense a ver juntos.')))
          for(const source of accountState.sources||[]){
            const owner=local(source)
            if(owner)row(command(copy('Join the account of ','Unirme a la cuenta de ')+owner.name,()=>browse({source}),'duo','nj-primary'))
          }
          row(command(uiText('Crear cuenta'),()=>render('create'),'plus','nj-primary'),command(uiText('Ya tengo una clave'),()=>render('link'),'shield'))
        }
        if(focus){
          const prompt=body.querySelector('strong')
          if(prompt)prompt.tabIndex=-1
          ;(prompt||body.querySelector('button'))?.focus({preventScroll:true})
          section.scrollIntoView({block:'start',behavior:'instant'})
        }
      }
      const update=info=>{
        const position=[info.ready,info.linked,info.household,info.memberID,info.sources,!info.ready&&!!info.code].join('-')
        const last=info.updated?new Date(info.updated).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):''
        section.dataset.linked=String(info.linked)
        label.textContent=info.linked?uiText('Cuenta de ')+(profile()?.name||'Neko'):uiText('Cuenta Neko')
        status.classList.toggle('nj-error',!!info.code)
        status.textContent=info.busy?(mode==='reveal'?uiText('Accediendo al llavero…'):uiText('Actualizando…')):info.message||
          (info.linked?(last?uiText('Última sincronización · ')+last:uiText('Primera sincronización pendiente')):uiText('Solo en este equipo'))
        if(previous!==position){previous=position;render('',false)}
        for(const button of body.querySelectorAll('button'))button.setAttribute('aria-disabled',String(info.busy))
      }
      const off=account.subscribe(update)
      const conceal=()=>{if(mode==='reveal'||credentials?.key&&document.hidden)render('',false);else if(mode==='link'&&document.hidden)hide()}
      document.addEventListener('visibilitychange',conceal)
      window.addEventListener('blur',conceal)
      return ()=>{
        alive=false;hide();forget();off()
        document.removeEventListener('visibilitychange',conceal)
        window.removeEventListener('blur',conceal)
      }
    }
    function open(show=null,ctx=null,sync=false){
      const {d,body}=modal(show?uiText('Ruta de saga'):uiText('Mi bitácora'))
      const tabs=el('div','nj-tabs'),content=el('section','nj-page')
      tabs.setAttribute('role','group')
      tabs.setAttribute('aria-label',show?uiText('Secciones de la saga'):uiText('Secciones de la bitácora'))
      globalThis.NekoWelcome?.navigate(tabs)
      body.before(tabs)
      body.append(content)
      let revision=0,budget=60,leave
      d.addEventListener('close',()=>leave?.(),{once:true})
      function tab(label,draw,glyph){
        const b=action(label,()=>{
          for(const c of tabs.children)c.setAttribute('aria-pressed',String(c===b))
          leave?.();leave=null
          body.scrollTop=0
          content.setAttribute('aria-label',label)
          content.replaceChildren()
          draw(++revision)
        },glyph)
        tabs.append(b)
      }
      function card(row,subtitle,run){
        const b=el('button','nj-card'),col=el('span','')
        b.type='button';col.append(el('strong','',row.title),el('small','',subtitle))
        if(row.slug)b.append(pic(cover(row),'',true))
        b.append(col,icon(run?'play':'right',20))
        b.onclick=()=>{d.close();if(run)run();else api.details(row)}
        content.append(b)
      }
      const index=known(),byID=new Map(index.map(r=>[id(r),r]))
      const tracked=[...state.saved,...state.history].filter(safe)
      if(show){
        tab(uiText('Versiones'),()=>{
          const list=saga(show,index)
          content.append(hint(uiText('Por año de estreno. Las películas y otras adaptaciones se muestran por separado. Puedes elegir por dónde seguir.')))
          const rows=state.history.filter(r=>sameShow(r,show)&&remember(r))
          const done=rows.filter(completed)
          if(rows.length){
            const next=api.preferred(show)
            content.append(el('strong','nj-stat',done.length+(done.length===1?uiText(' episodio completo'):uiText(' episodios completos'))+(next?(next.seconds?uiText(' · Retoma el '):uiText(' · Sigue el '))+next.number:'')))
            if(state.assistantAI&&done.length){
              const nums=done.map(r=>+r.number).sort((a,b)=>a-b)
              let through=0
              for(const n of nums)if(n===through+1)through++
              if(through&&NekoTaste.format(show)==='series'&&safe(show))content.append(action(uiText('Recordar sin spoilers'),()=>{
                d.close()
                const following=ctx.episodes().some(row=>Number(row.number)===through+1)
                api.ask(uiText('Recuerda lo ocurrido en «')+show.title+uiText('» hasta el episodio ')+through+uiText(', sin spoilers.'),
                  {...pack(show),recap:{through,following}})
              }))
            }
          }
          for(const r of list){
            const status=sameShow(show,r)?uiText('En pantalla'):api.preferred(r)?uiText('Continuar'):state.history.some(x=>sameShow(x,r)&&completed(x))?uiText('Con progreso'):''
            card(r,[r.year,r.type||uiText('Edición'),status].filter(Boolean).join(' · '))
          }
        },'related')
        if(remember(show))tab(uiText('Avance'),()=>{
          const episodes=ctx.episodes().filter(r=>num(r.number))
          if(!episodes.length){content.append(hint(uiText('Espera a que se carguen los episodios y vuelve a abrir la ficha.')));return}
          const field=el('select','nj-file')
          field.setAttribute('aria-label',uiText('Último episodio visto'))
          for(const r of episodes)field.add(new Option(uiText('Episodio ')+r.number,r.number))
          field.value=String(api.preferred(show)?.number||episodes[0].number)
          content.append(hint(uiText('Marca los episodios anteriores y el que elijas. Puedes deshacerlo antes de cerrar.')),selectBox(field))
          const save=action(uiText('Marcar hasta aquí'),()=>{
            const end=episodes.findIndex(r=>r.number===field.value)
            if(end<0)return
            const before=state.history.slice()
            const keys=new Set(episodes.slice(0,end+1).map(r=>String(r.number)))
            const others=before.filter(h=>!keys.has(String(h.number))||!sameShow(h,show))
            const next=episodes.slice(0,end+1).reverse().map(r=>({...api.historyRecord(r),seenAt:Date.now(),completed:true,dismissed:false}))
            if(new TextEncoder().encode(JSON.stringify([...next,...others])).length>5000000){content.append(hint(uiText('No hay espacio suficiente para este cambio.')));return}
            const update=rows=>{shelf.reset(rows);persist();api.refresh();ctx.refresh()}
            update([...next,...others]);field.disabled=true
            save.replaceWith(action(uiText('Deshacer'),()=>{update(before);tabs.children[1].click()},'history'))
            content.append(hint(uiText('Marcados hasta el episodio ')+field.value+'.'))
          },'check')
          content.append(save)
        },'eye')
        if(safe(show)&&remember(show))tab(uiText('Descargas'),()=>{
          const draw=()=>{
            const active=state.journal.auto.includes(id(show))
            content.replaceChildren(hint(uiText('Al reproducir un episodio de esta serie en una red sin restricciones, Neko guardará automáticamente el archivo directo si la fuente lo permite. No se incluyen canales externos ni vídeos protegidos. Usa esta opción solo para copias autorizadas.')),
              action(active?uiText('Desactivar para esta serie'):uiText('Guardar al reproducir'),()=>{
                state.journal.auto=active?state.journal.auto.filter(k=>k!==id(show)):[id(show),...state.journal.auto].slice(0,200)
                persist();draw()
              },active?'check':'download'))
          };draw()
        },'download')
      }else{
        tab(uiText('Esta noche'),()=>{
          const plan=el('div','nj-input')
          const slider=el('input'),label=el('output')
          slider.type='range';slider.min=10;slider.max=240;slider.step=5;slider.value=budget;slider.setAttribute('aria-label',uiText('Tiempo disponible en minutos'))
          const candidates=[],seen=new Set()
          for(const r of [...api.continuing(),...state.saved,...index.filter(r=>state.genres?.some(g=>r.genres?.includes(g))&&!state.avoidGenres?.some(g=>r.genres?.includes(g)))]){
            if(!safe(r)||seen.has(id(r))||!r.number&&state.history.some(h=>id(h)===id(r)&&completed(h))||state.dislikes.some(h=>id(h)===id(r)))continue
            seen.add(id(r))
            const meta={...byID.get(id(r)),...r}
            const minutes=r.duration>0?(r.duration-(r.seconds||0))/60:NekoTaste.runtime(meta)
            if(minutes>0)candidates.push({...meta,minutes})
            if(candidates.length>=120)break
          }
          const draw=()=>{
            slider.style.setProperty('--budget',((slider.value-slider.min)/(slider.max-slider.min))*100+'%')
            budget=+slider.value;label.textContent=budget+' min'
            slider.setAttribute('aria-valuetext',budget+uiText(' minutos'))
            while(content.lastChild&&content.lastChild!==plan)content.lastChild.remove()
            const rows=tonight(candidates,budget)
            content.append(hint(rows.length?uiText('Un episodio o película por título. El cálculo usa el tiempo restante o la duración de la ficha.'):uiText('Prueba con más tiempo o guarda títulos con duración en Mi lista.')))
            for(const r of rows)card(r,(r.number?uiText('Episodio ')+r.number+' · ':'')+r.minutes+' min',r.number?()=>api.play(r):null)
          }
          slider.oninput=draw;plan.append(label,slider);content.append(plan);draw()
        },'clock')
        tab(uiText('Calendario'),async ticket=>{
          const last=api.now().filter(safe)
          function recent(){
            if(last.length)content.append(el('h3','',uiText('Recién publicados')))
            for(const row of last.slice(0,16))card(row,[row.date,row.number?uiText('Episodio ')+row.number:''].filter(Boolean).join(' · '))
          }
          const info=hint(state.ratingsOnline?uiText('Consultando emisiones…'):uiText('Las consultas en línea están desactivadas.'))
          content.append(info)
          if(!state.ratingsOnline){recent();return}
          try{
            const events=JSON.parse(await window.webkit.messageHandlers.trends.postMessage({value:'calendar',profileID:globalThis.profileBook?.active,session:globalThis.nekoSession}))
            if(revision!==ticket||!d.open)return
            const upcoming=list(events).filter(row=>row.date*1000>Date.now())
            info.textContent=upcoming.length?uiText('Próximas emisiones en tu hora local · AniList. La disponibilidad puede variar.'):uiText('No hay próximas emisiones confirmadas.')
            const matches=new Map([...index,...tracked].map(r=>[clean(r.title),r]))
            let day=''
            for(const row of upcoming){
              const when=new Date(row.date*1000),key=when.toLocaleDateString(globalThis.NekoLocale?.english?'en-US':'es',{weekday:'long',day:'numeric',month:'long'})
              if(day!==key){day=key;content.append(el('h3','',key))}
              const item=matches.get(clean(row.name))
              const sub=when.toLocaleTimeString(globalThis.NekoLocale?.english?'en-US':'es',{hour:'2-digit',minute:'2-digit'})+' · Ep. '+row.episode
              card(item||{title:row.name},sub+(item&&tracked.includes(item)?uiText(' · En tu perfil'):''),item?null:()=>api.search(row.name))
            }
          }catch{if(revision!==ticket)return;info.textContent=uiText('Sin conexión al calendario. Puedes consultar los últimos estrenos.')}
          recent()
        },'year')
        tab(uiText('Escenas'),()=>{
          const pins=state.journal.pins.filter(p=>remember(p.row))
          if(!pins.length)content.append(hint(uiText('En los ajustes del reproductor, guarda una escena para volver aquí.')))
          for(const [index,p] of pins.entries()){
            card(p.row,NekoCinema.part(p.row)+' · '+clock(p.time)+' · '+p.label,()=>api.play({...p.row,jumpTime:p.time}))
            const cardNode=content.lastElementChild,line=el('div','nj-pin')
            const remove=action(uiText('Quitar escena'),()=>{
              state.journal.pins=state.journal.pins.filter(x=>x!==p)
              persist()
              const next=(line.nextElementSibling||line.previousElementSibling)?.querySelector('.nj-card')
              line.remove()
              if(!next)tabs.children[2].click()
              ;(next||tabs.children[2]).focus()
            },'clear')
            remove.setAttribute('aria-label',uiText('Quitar escena ')+(index+1)+' · '+p.row.title+' · '+p.label)
            remove.title=uiText('Quitar escena')
            cardNode.replaceWith(line)
            line.append(cardNode,remove)
          }
        },'bookmark')
        tab(uiText('Mi año'),()=>{
          const years=[...new Set([new Date().getFullYear(),...state.history.filter(h=>safe(h)&&remember(h)&&stamp(h.seenAt)).map(h=>new Date(h.seenAt).getFullYear())])]
          const select=el('select','nj-file')
          select.setAttribute('aria-label',uiText('Año'))
          for(const y of years)select.add(new Option(y,y))
          const yearBox=selectBox(select)
          content.append(yearBox)
          const draw=()=>{
            const stats=yearStats(state.history.filter(h=>safe(h)&&remember(h)),+select.value)
            while(content.lastChild!==yearBox)content.lastChild.remove()
            content.append(el('strong','nj-stat',stats.titles+(stats.titles===1?uiText(' título'):uiText(' títulos'))+' · '+stats.finished+(stats.finished===1?uiText(' reproducción completa'):uiText(' reproducciones completas'))),hint(uiText('Progreso acumulado en el historial con fecha, ')+stats.minutes+' min. '+stats.genres.join(' · ')))
            const used=new Set()
            for(const row of stats.rows)if(!used.has(id(row))){used.add(id(row));card(row,[row.year,row.type].filter(Boolean).join(' · '))}
          }
          select.onchange=draw;draw()
        },'history')
        tab(uiText('Sincronizar'),()=>{
          leave=accountPanel(content)
          content.append(el('h3','nj-files',uiText('Transferir por archivo')),hint(uiText('Exporta un archivo privado con tu progreso, lista, escenas y gustos. Al importarlo, puedes revisar el resumen antes de combinar los perfiles. Se conserva el progreso más reciente.')),hint(uiText('El archivo contiene datos personales. Excluye claves, conversaciones, vídeos y títulos para adultos.')),
            action(uiText('Exportar perfil'),()=>api.export(JSON.stringify(snapshot(state,remember))),'download'),
            ...picker('.json,application/json',6000000,(str,feedback)=>{
              const input=JSON.parse(str),next=merge(state,input,remember)
              const saved=next.saved.length,history=next.history.length
              feedback.textContent=uiText('Al combinar tendrás ')+saved+(saved===1?uiText(' título guardado'):uiText(' títulos guardados'))+uiText(' y ')+history+(history===1?uiText(' registro de progreso.'):uiText(' registros de progreso.'))
              const confirm=action(uiText('Combinar con este perfil'),()=>{
                try{
                  const current=merge(state,input,remember)
                  Object.assign(state,current);shelf.reset(current.history);persist();api.refresh();d.close();api.notice(uiText('Perfil combinado'))
                }catch{feedback.textContent=uiText('El perfil cambió. Vuelve a comprobar el espacio disponible.')}
              },'check')
              confirm.classList.add('nj-merge');content.append(confirm)
            }))
        },'refresh')
      }
      const chosen=sync?tabs.lastChild:tabs.firstChild
      chosen.click()
      if(sync){
        tabs.scrollLeft=tabs.scrollWidth
        chosen.focus({preventScroll:true})
        d.addEventListener('close',()=>document.getElementById('profile')?.focus(),{once:true})
      }
    }
    function sceneEditor(body,d,row,instant,length){
      const rail=el('div','nj-timeline')
      rail.append(icon('clock',18),el('strong','',clock(instant)))
      if(length){
        const track=el('span','nj-track')
        track.style.setProperty('--position',Math.min(100,instant/length*100)+'%')
        rail.append(track,el('span','',clock(length)))
      }
      const scene=el('form','nj-scene')
      const input=el('input','nj-file')
      input.placeholder=uiText('Nombre (opcional)')
      input.maxLength=80
      input.setAttribute('aria-label',uiText('Nombre de la escena'))
      const save=action(uiText('Guardar escena'),()=>{
        state.journal.pins.unshift({row:reduced(row),time:instant,label:input.value.trim()||uiText('Escena')})
        state.journal.pins.length=Math.min(300,state.journal.pins.length)
        persist();d.close();api.notice(uiText('Escena guardada'))
      },'bookmark')
      save.classList.add('nj-primary')
      scene.onsubmit=e=>{e.preventDefault();save.click()}
      scene.append(input,save)
      body.append(rail,scene)
    }
    function introEditor(body,d,row,instant,length,refresh){
      const max=length?Math.min(600,Math.ceil(length)-1):600
      if(max<1)return
      const key=id(row),saved=state.journal.intros[key]
      const intro=el('section','nj-section'),title=el('h3'),rowBox=el('div','nj-choices')
      title.append(icon('next',20),el('span','',uiText('Fin de la apertura')))
      const timer=stepper({label:uiText('Fin de la apertura en segundos'),initial:saved??instant,min:1,max})
      const save=action(saved?uiText('Actualizar salto'):uiText('Usar este punto'),()=>{
        const value=timer.commit()
        if(value===null){timer.input.focus();return}
        state.journal.intros[key]=value
        persist();refresh();d.close()
      },'check')
      timer.input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();save.click()}})
      rowBox.append(timer.box,save)
      if(saved){
        const remove=action(uiText('Quitar salto'),()=>{
          delete state.journal.intros[key];persist();refresh();d.close()
        },'clear')
        remove.classList.add('nj-remove')
        rowBox.append(remove)
      }
      intro.append(title,hint(uiText('El salto se aplica a cada episodio de esta edición.')),rowBox,timer.warning)
      body.append(intro)
    }
    function playback(row){
      return {mount:({panel,player,seek,time,duration,close,offline})=>{
        const canMark=safe(row)&&remember(row)&&num(row.number)
        const overlay=el('div','nj-subtitle'),skip=action(uiText('Saltar apertura'),()=>seek(state.journal.intros[id(row)]),'next')
        skip.classList.add('nj-skip');skip.hidden=true;overlay.hidden=true
        player.append(overlay,skip)
        let cues=[],offset=0,filename=''
        const update=t=>{
          const value=cues.length?activeCue(cues,t-offset):''
          if(value!==overlay.textContent)overlay.textContent=value
          overlay.hidden=!value
          const end=canMark?state.journal.intros[id(row)]:0
          skip.hidden=!(t>=0&&end>t+1&&end<duration()&&!globalThis.nekoMini)
        }
        const title=canMark?uiText('Escenas y subtítulos'):uiText('Subtítulos')
        const toggle=btn('np-button nj-button nj-launch',title,()=>{
          close()
          const {body,d,head}=modal(title,player)
          d.classList.add('nj-editor')
          if(canMark){
            const instant=Math.floor(seconds(time())),length=seconds(duration())
            const subtitle=el('small','nj-context'),part=NekoCinema.part(row)
            subtitle.append(el('span','',row.title))
            if(part)subtitle.append(el('span','',' · '+part))
            subtitle.title=subtitle.textContent
            head.querySelector('h2').append(subtitle)
            sceneEditor(body,d,row,instant,length)
            if(!NekoCinema.solo(NekoCinema.format(row)))introEditor(body,d,row,instant,length,()=>update(time()))
          }
          const section=el('section','nj-section'),line=el('div','nj-import'),details=el('div','nj-details')
          const heading=el('h3'),name=hint(''),tools=el('div','nj-offset')
          heading.append(icon('subtitles',20),el('span','',uiText('Subtítulos locales')))
          const delay=stepper({label:uiText('Desfase en segundos'),initial:offset,min:-300,max:300,unit:'delay',
            apply:n=>{offset=n;update(time())}})
          const remove=action(uiText('Quitar subtítulos'),()=>{
            cues=[];filename='';offset=0;update(time());d.close()
          },'clear')
          remove.classList.add('nj-remove')
          const draw=()=>{
            name.textContent=filename||uiText('SRT o WebVTT')
            name.title=filename
            pick.querySelector('span').textContent=filename?uiText('Cambiar archivo'):uiText('Elegir archivo')
            pick.querySelector('input').setAttribute('aria-label',filename?uiText('Cambiar subtítulos'):uiText('Cargar subtítulos'))
            tools.hidden=!cues.length
          }
          const [pick,status]=picker('.srt,.vtt,text/vtt,text/plain',2500000,(str,out,file,fail)=>{
            const next=subtitles(str)
            if(!next.length){
              fail(uiText('No encontré subtítulos válidos.')+(cues.length?uiText(' Se mantiene el archivo anterior.'):''))
              return
            }
            cues=next
            filename=file
            draw();update(time())
            out.textContent=cues.length+(cues.length===1?uiText(' subtítulo cargado.'):uiText(' subtítulos cargados.'))
          })
          details.append(heading,name);line.append(details,pick)
          const group=el('div','nj-choices')
          group.append(delay.box,remove)
          tools.append(hint(uiText('Desfase en segundos · − adelanta, + retrasa')),group,delay.warning)
          draw()
          section.append(line,status,tools)
          body.append(section)
        },'subtitles',20)
        toggle.append(icon('right',15))
        panel.append(toggle)
        return {update,auto:()=>!offline&&enabled(row)}
      }}
    }
    return {open,playback,auto:enabled}
  }
  globalThis.NekoJournal=Object.freeze({connect,restore,subtitles,activeCue,yearStats,saga,tonight,snapshot,merge})
})()
