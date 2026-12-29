;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  // Only this schema travels between devices. It excludes privacy settings, video paths
  // and credentials, even when migrating data from another client.
  const format='neko-account-1'
  const list=x=>Array.isArray(x)?x:[]
  const text=(x,n)=>typeof x==='string'?x.trim().slice(0,n):''
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const id=r=>(r.source||'jk')+'/'+r.slug
  const episode=r=>id(r)+'/'+r.number
  const pinKey=p=>episode(p.row)+'/'+p.time
  const safe=r=>typeof r?.slug==='string'&&/^[\w.-]{1,290}$/.test(r.slug)&&/[a-z0-9]/i.test(r.slug)&&
    ['jk','av','tio','yt'].includes(r.source||'jk')&&!!text(r.title,180)&&NekoTaste.allowed(r)
  const number=x=>typeof x==='string'||typeof x==='number'?(/^\d{1,6}(?:\.\d{1,3})?$/.test(x)?String(x):''):''
  const duration=x=>Number.isFinite(x)&&x>=0&&x<86400?x:0
  const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=Date.now()+3600000?t:0
  const watched=r=>safe(r)&&!!number(r.number)
  const genres=g=>[...new Set(list(g).map(x=>NekoTaste.genre(text(x,48))).filter(Boolean))]
  const show=r=>({
    source:r.source||'jk',slug:r.slug,title:text(r.title,180),type:text(r.type,50),year:text(String(r.year||''),4),
    genres:genres(r.genres),studio:text(r.studio,120),themes:list(r.themes).map(t=>text(t,48)).filter(Boolean).slice(0,12),
    runtime:text(r.runtime,60),
    ...(globalThis.NekoPremieres&&NekoPremieres.valid(r)&&(r.airAt||r.premiereDate||NekoTaste.upcoming(r))?
      {...NekoPremieres.fields(r),...(NekoTaste.upcoming(r)?{status:'NOT_YET_RELEASED'}:{})}:{}),
    ...(['film','single','parts','series'].includes(r.presentation)?{presentation:r.presentation}:{}),
    ...(/^[1-9]\d{0,5}$/.test(r.total)?{total:String(r.total)}:{}),
    ...(['av','tio'].includes(r.source)&&/^[1-9]\d{0,9}$/.test(r.id)?{id:String(r.id)}:{})
  })
  const progress=(r,learn)=>({
    ...show(r),number:number(r.number),next:number(r.next),prev:number(r.prev),
    seconds:duration(r.seconds),duration:duration(r.duration),seenAt:stamp(r.seenAt),
    completed:r.completed===true,restart:r.restart===true,dismissed:r.dismissed===true,
    ...(learn&&stamp(r.leftAt)?{leftAt:r.leftAt}:{}),...(learn&&duration(r.engaged)?{engaged:r.engaged}:{})
  })
  const object=entries=>Object.fromEntries(entries)
  const sceneName=s=>{
    const label=text(s,80)
    return /^neko1-/i.test(label)||NekoTaste.privateMessage(label)?'Escena':label
  }
  const filters=values=>globalThis.NekoExplore?.restore(list(values).filter(v=>!v?.title&&!v?.studio))||[]
  const privateProgress=['history','pins','intros']
  const taskSchema=()=>globalThis.NekoMikaTasks
  const error=(code,message)=>Object.assign(new Error(message),{code})
  const invalid=()=>error('invalid',uiText('Neko no reconoce esta versión de la copia. Actualiza la app antes de sincronizar.'))
  const collectionLimit=()=>error('limit',globalThis.NekoLocale?.english?
    'Combining these profiles would exceed the personal list limit. Remove a list and try again.':
    'Al combinar estos perfiles habría demasiadas listas personales. Elimina una lista y vuelve a intentarlo.')
  function capture(state){
    const journal=state.journal||{}
    const remember=state.remember!==false
    const saved=list(state.saved).filter(safe).map(show)
    return {
      format,preferredFormat:['movie','series'].includes(state.preferredFormat)?state.preferredFormat:'any',
      autoNext:state.autoNext!==false,prioritizeCR:state.prioritizeCR!==false,
      ...(typeof state.pocketCurrency==='string'&&/^[A-Z]{3}$/.test(state.pocketCurrency)&&state.pocketCurrency!=='JPY'
        ?{pocketCurrency:state.pocketCurrency}:{}),
      genres:genres(state.genres),avoidGenres:genres(state.avoidGenres),
      likes:list(state.likes).filter(safe).map(show),dislikes:list(state.dislikes).filter(safe).map(show),
      ...(globalThis.NekoPremieres&&Array.isArray(state.premieres)?{premieres:NekoPremieres.restore(state.premieres)}:{}),
      saved,exploreSaved:filters(state.exploreSaved),
      ...(taskSchema()&&Array.isArray(state.mikaTasks)?{mikaTasks:
        taskSchema().project(state.mikaTasks).filter(t=>remember||t.rule!=='handoff')}:{}),
      ...(Array.isArray(state.collections)?{collections:NekoLibrary.collections.restore(state.collections,saved,true)}:{}),
      history:remember?list(state.history).filter(watched).map(r=>progress(r,state.learning!==false)):[],
      pins:remember?list(journal.pins).filter(p=>watched(p?.row)&&duration(p.time)===p.time).map(p=>({
        row:{...show(p.row),number:number(p.row.number)},time:p.time,label:sceneName(p.label)})):[],
      intros:remember?object(Object.entries(journal.intros||{}).filter(([k,v])=>
        /^(jk|av|tio|yt)\/[\w.-]{1,290}$/.test(k)&&Number.isInteger(v)&&v>0&&v<=600).sort(([a],[b])=>a.localeCompare(b))):{}
    }
  }
  // History keeps individual episodes and shares metadata across the same edition.
  function encode(profile){
    const {history,pins,intros,...common}=profile
    const shows=[],index=new Map(),episodes=[]
    for(const r of history){
      const metadata=show(r),key=JSON.stringify(metadata)
      if(!index.has(key)){index.set(key,shows.length);shows.push(metadata)}
      episodes.push([index.get(key),r.number,r.next,r.prev,r.seconds,r.duration,r.seenAt,r.completed,r.restart,r.dismissed,r.leftAt||0,r.engaged||0])
    }
    const value={...common,shows,episodes,pins,intros}
    if(new TextEncoder().encode(JSON.stringify(value)).length>1100000)
      throw error('limit',uiText('Esta copia supera 1,1 MB. Tu biblioteca local sigue intacta. Puedes exportarla como archivo.'))
    return value
  }
  function decode(value){
    if(value===null)return capture({})
    if(!value||value.format!==format||!['shows','episodes','saved','likes','dislikes','genres','avoidGenres','pins','exploreSaved'].every(k=>Array.isArray(value[k]))||
        ('collections' in value&&(!Array.isArray(value.collections)||value.collections.length>NekoLibrary.collections.limit))||
        !value.intros||typeof value.intros!=='object'||Array.isArray(value.intros))throw invalid()
    const history=value.episodes.map(entry=>{
      if(!Array.isArray(entry)||entry.length!==12)throw invalid()
      const [i,number,next,prev,seconds,duration,seenAt,completed,restart,dismissed,leftAt,engaged]=entry
      if(!Number.isSafeInteger(i)||!safe(value.shows[i]))throw invalid()
      return {...value.shows[i],number,next,prev,seconds,duration,seenAt,completed,restart,dismissed,leftAt,engaged}
    })
    const clean=capture({...value,history,remember:true,learning:true,journal:{pins:value.pins,intros:value.intros}})
    if('premieres' in value&&(!Array.isArray(value.premieres)||clean.premieres?.length!==value.premieres.length))throw invalid()
    if('mikaTasks' in value&&(!taskSchema()||!taskSchema().validTransfer(value.mikaTasks)))throw invalid()
    if(clean.history.length!==history.length||['saved','likes','dislikes','pins'].some(k=>clean[k].length!==value[k].length))throw invalid()
    if(value.collections&&(clean.collections.length!==value.collections.length||clean.collections.some((row,i)=>{
      const input=value.collections[i]
      return input.id!==row.id||input.name!==row.name||!same(input.keys,row.keys)
    })))throw invalid()
    return clean
  }
  // Deletion wins concurrent edits. A more recent backward seek reflects the viewer's
  // intent and takes precedence over a numerically higher position.
  function rows(base,local,remote,key,choose=(a,b)=>a,equal=same){
    const map=xs=>new Map(xs.map(r=>[key(r),r]))
    const old=map(base),here=map(local),there=map(remote)
    const result=[]
    const left=[...here.keys()],right=[...there.keys()]
    const order=same([...old.keys()],right)?left:[...left.filter(k=>!there.has(k)),...right]
    for(const k of order){
      const b=old.get(k),l=here.get(k),r=there.get(k)
      if(b&&(!l||!r))continue
      const value=!l?r:!r?l:equal(l,b)?r:equal(r,b)?l:choose(l,r)
      if(value!==undefined)result.push(value)
    }
    return result
  }
  function combineCollections(base,local,remote,saved){
    // An older client's missing field says nothing about additions or deletions.
    // A new client deleting its last list explicitly writes an empty array.
    const prior=base.collections||[],byID=new Map(prior.map(row=>[row.id,row]))
    const combined=rows(prior,local.collections??prior,remote.collections??prior,row=>row.id,(a,b)=>{
      const old=byID.get(a.id)
      return {id:a.id,name:a.name===old?.name?b.name:a.name,
        keys:rows(old?.keys||[],a.keys,b.keys,k=>k)}
    })
    if(combined.length>NekoLibrary.collections.limit)throw collectionLimit()
    // Concurrent removal from My List takes precedence over a membership change.
    return NekoLibrary.collections.restore(combined,saved)
  }
  function combine(base,local,remote,first=false){
    const out={format}
    for(const k of ['preferredFormat','autoNext','prioritizeCR'])
      out[k]=first||local[k]===base[k]?remote[k]:local[k]
    // Clients predating Pocket omit this key. Missing data is not a reset.
    const currency=first||local.pocketCurrency===base.pocketCurrency
      ?remote.pocketCurrency||local.pocketCurrency:local.pocketCurrency||remote.pocketCurrency
    if(currency)out.pocketCurrency=currency
    const join=(k,key,choose)=>rows(base[k],local[k],remote[k],key,choose)
    const pair=(positive,negative,key,limit)=>{
      const votes=x=>[...x[positive].map(row=>({row,positive:true})),...x[negative].map(row=>({row,positive:false}))]
      const resolved=rows(votes(base),votes(local),votes(remote),v=>key(v.row),a=>a,(a,b)=>a?.positive===b?.positive)
      out[positive]=resolved.filter(v=>v.positive).map(v=>v.row)
      out[negative]=resolved.filter(v=>!v.positive).map(v=>v.row)
      if(out[positive].length>limit||out[negative].length>limit)throw error('limit',uiText('Hay demasiadas valoraciones para combinar los perfiles.'))
    }
    pair('genres','avoidGenres',g=>g,64)
    pair('likes','dislikes',id,200)
    out.saved=join('saved',id)
    if(globalThis.NekoPremieres&&(base.premieres||local.premieres||remote.premieres)){
      const prior=base.premieres||[]
      const merged=rows(prior,local.premieres??prior,remote.premieres??prior,id)
      if(merged.length>40)throw error('limit',globalThis.NekoLocale?.english?'Remove a premiere alert before combining profiles.':'Quita un aviso de estreno antes de combinar perfiles.')
      out.premieres=NekoPremieres.restore(merged)
    }
    if(taskSchema()&&(base.mikaTasks||local.mikaTasks||remote.mikaTasks)){
      const prior=base.mikaTasks||[]
      const merged=rows(prior,local.mikaTasks??prior,remote.mikaTasks??prior,row=>row.id,taskSchema().resolve)
      if(merged.length>taskSchema().limit)throw error('limit',globalThis.NekoLocale?.english?
        'Remove a Mika task before combining these profiles.':'Elimina un encargo de Mika antes de combinar los perfiles.')
      out.mikaTasks=taskSchema().project(merged)
    }
    if(base.collections||local.collections||remote.collections)
      out.collections=combineCollections(base,local,remote,out.saved)
    out.exploreSaved=join('exploreSaved',f=>JSON.stringify(f))
    out.history=join('history',episode,(a,b)=>stamp(a.seenAt)>=stamp(b.seenAt)?a:b).sort((a,b)=>b.seenAt-a.seenAt)
    out.pins=join('pins',pinKey)
    out.intros=object(rows(...[base,local,remote].map(x=>Object.entries(x.intros)),x=>x[0]).sort(([a],[b])=>a.localeCompare(b)))
    if(out.pins.length>300||Object.keys(out.intros).length>200||out.exploreSaved.length>8)
      throw error('limit',uiText('La combinación supera el límite de escenas, aperturas o filtros guardados. Revisa tu bitácora y vuelve a intentarlo.'))
    return out
  }
  // Revision checks compare serialized snapshots, including optional field order.
  const ordered=x=>({...capture({pocketCurrency:x.pocketCurrency,collections:x.collections?[]:undefined,premieres:x.premieres?[]:undefined,mikaTasks:x.mikaTasks?[]:undefined}),...x})
  function transaction(state,base,remote,first){
    const local=capture(state)
    // A device with paused history cannot read or acknowledge a sent playback position.
    // Keep the server copy untouched and omit it from this device's baseline until resume.
    const blind=state.remember===false&&taskSchema()&&local.mikaTasks
    const inputs=blind?{...local,mikaTasks:[...local.mikaTasks,...list(base.mikaTasks).filter(t=>t.rule==='handoff')]}:local
    const merged=ordered(combine(base,inputs,remote,first))
    const next={...merged},anchor={...merged},original={...local}
    if(state.remember===false){
      // While history is paused, neither import nor delete it. Keep the anchor at the
      // last version actually read, so deletions can be recognized when history resumes.
      for(const k of privateProgress){
        merged[k]=remote[k]
        next[k]=local[k]
        anchor[k]=original[k]=base[k]
      }
      if(blind)next.mikaTasks=anchor.mikaTasks=merged.mikaTasks.filter(t=>t.rule!=='handoff')
    }else if(state.learning===false){
      const last=new Map(remote.history.map(h=>[episode(h),h]))
      const prior=new Map(base.history.map(h=>[episode(h),h]))
      merged.history=merged.history.map(h=>{
        const r=last.get(episode(h))
        const previous=prior.get(episode(h))
        // Revoking permission removes signals already on this device. Never import signals
        // from a more recent playback on another device without permission.
        const revoke=previous&&(previous.engaged||previous.leftAt)&&same(previous,r)
        return r&&!revoke&&same(progress(r,false),progress(h,false))?r:progress(h,false)
      })
      next.history=anchor.history=merged.history.map(h=>progress(h,false))
    }
    return {local,merged,next,anchor,original}
  }
  // Rebuild covers from known identifiers to avoid importing URLs from another device.
  function artwork(row){
    if(row.source==='yt')return globalThis.ChannelCatalog?.find(row.slug)?.poster
    if(!/^[1-9]\d{0,9}$/.test(row.id))return
    if(row.source==='av')return 'https://cdn.animeav1.com/covers/'+row.id+'.jpg'
    if(row.source==='tio')return 'https://tioanime.com/uploads/portadas/'+row.id+'.jpg'
  }
  function apply(state,next,shelf){
    // Keep covers, relationships and local data out of the network format.
    const overlay=(rows,updates,key,valid,progressRows=false)=>{
      const saved=new Map(rows.filter(valid).map(row=>[key(row),row]))
      const updated=updates.map(row=>{
        const entry={...saved.get(key(row)),...row}
        if(!entry.poster&&artwork(row))entry.poster=artwork(row)
        if(progressRows)for(const field of ['leftAt','engaged'])if(!row[field])delete entry[field]
        return entry
      })
      return [...updated,...rows.filter(row=>!valid(row))]
    }
    const replacement=next.pocketCurrency?{pocketCurrency:next.pocketCurrency}:{}
    for(const k of ['preferredFormat','autoNext','prioritizeCR','genres','avoidGenres'])replacement[k]=next[k]
    for(const k of ['saved','likes','dislikes'])replacement[k]=overlay(state[k],next[k],id,safe)
    if(globalThis.NekoPremieres&&next.premieres)replacement.premieres=NekoPremieres.restore(next.premieres)
    if(taskSchema()&&next.mikaTasks){
      replacement.mikaTasks=taskSchema().apply(state,next.mikaTasks)
      if(!replacement.mikaTasks.some(t=>t.rule==='handoff'&&t.id===state.mikaOutgoing))replacement.mikaOutgoing=''
    }
    if(next.collections){
      const groups=NekoLibrary.collections
      const hidden=new Set(state.saved.filter(row=>!safe(row)).map(groups.key))
      const byID=new Map(next.collections.map(row=>[row.id,row]))
      for(const row of list(state.collections)){
        const retained=row.keys.filter(k=>hidden.has(k))
        const update=byID.get(row.id)
        if(!groups.transferable(row.name))byID.set(row.id,row)
        else if(retained.length)byID.set(row.id,update?{...update,keys:[...update.keys,...retained]}:{...row,keys:retained})
      }
      if(byID.size>groups.limit)throw collectionLimit()
      replacement.collections=groups.restore([...byID.values()],replacement.saved)
    }
    replacement.exploreSaved=[...next.exploreSaved,...list(state.exploreSaved).filter(f=>f.title||f.studio)]
    if(replacement.exploreSaved.length>8)throw error('limit',uiText('No hay espacio para más filtros. Quita uno de Explorar y vuelve a intentarlo.'))
    if(state.remember!==false){
      const existing=new Map(list(state.journal?.pins).map(p=>[pinKey(p),p]))
      const pins=next.pins.map(p=>{
        const old=existing.get(pinKey(p))
        return old&&sceneName(old.label)===p.label?old:p
      })
      replacement.journal={...state.journal,pins,intros:next.intros}
      replacement.history=overlay(state.history,next.history,episode,watched,true).sort((a,b)=>stamp(b.seenAt)-stamp(a.seenAt))
    }
    const previous=object(Object.keys(replacement).map(k=>[k,state[k]]))
    const set=changes=>{Object.assign(state,changes);if(changes.history)shelf.reset(changes.history)}
    set(replacement)
    const value=shelf.encode()
    if(new TextEncoder().encode(value).length>=6000000){
      set(previous)
      throw error('limit',uiText('El perfil combinado supera el espacio local disponible.'))
    }
    return {value,rollback:()=>set(previous)}
  }
  function connect(api,env=globalThis){
    const bridge=env.webkit?.messageHandlers?.nekoAccount
    const session=env.nekoSession,profileID=env.profileBook?.active
    if(!bridge||!profileID||!session)return null
    const {state,shelf}=api
    const current=()=>env.nekoSession===session&&env.profileBook?.active===profileID
    const available=()=>current()&&!env.document.hidden&&!api.busy?.()
    let info={linked:false,locked:false,household:false,sources:[],ready:false,busy:false,updated:0,message:'',code:''}
    let generation=0,failures=0,timer=0,dirty=false,disposed=false,pendingSave=false,checked=false
    let pairing=false
    const listeners=new Set()
    function notify(changes){
      info={...info,...changes}
      for(const listener of listeners)listener(info)
    }
    function pauseForUnlock(){
      if(!current()||disposed||!info.linked||info.locked)return
      env.clearTimeout(timer)
      notify({locked:true,code:'',message:''})
    }
    async function send(action,fields={}){
      const check=()=>{if(!current()||disposed)throw error('changed',uiText('El perfil cambió. Vuelve a abrir tu bitácora.'))}
      check()
      let result
      try{result=await bridge.postMessage({session,profileID,action,...fields})}
      catch{throw error('offline',uiText('No pude conectar con Neko. Los cambios locales se conservan.'))}
      check()
      if(!result?.ok){
        if(result?.code==='locked')pauseForUnlock()
        throw error(result?.code||'invalid',result?.message||uiText('No se pudo completar la operación.'))
      }
      return result
    }
    // A rendezvous is not a sync operation. Polling must not invalidate the
    // merge baseline or overwrite linked, dirty, and last-sync state.
    async function pair(action,fields={}){
      if(!['pairStart','pairJoin','pairPoll','pairApprove','pairCancel'].includes(action))
        throw error('invalid',uiText('No se pudo completar la operación.'))
      pairing=action!=='pairCancel'
      try{
        const result=await send(action,{...fields,action,session,profileID})
        if(result.pairState==='approved')pairing=false
        return result
      }finally{
        if(!pairing&&info.linked&&!info.busy)plan(1800)
      }
    }
    function plan(ms){
      env.clearTimeout(timer)
      if(!current()||disposed||env.document.hidden||info.locked)return
      if(info.ready&&!info.linked)return
      timer=env.setTimeout(()=>{
        if(pairing){plan(3000);return}
        if(!available()||info.busy){plan(15000);return}
        run(info.ready?'sync':'status',{},true)
      },ms)
    }
    async function reconcile(automatic){
      for(let attempt=0;attempt<3;attempt++){
        const pull=await send('pull')
        if(!available())return false
        if(automatic&&pull.unchanged&&checked&&!dirty&&!pendingSave)return true
        const at=generation
        const base=decode(pull.base),remote=decode(pull.remote)
        const tx=transaction(state,base,remote,!pull.base&&!!pull.remote)
        let revision=pull.revision
        const push=!pull.remote||!same(tx.merged,remote)
        if(push){
          try{
            const result=await send('push',{revision,data:encode(tx.merged)})
            revision=result.revision
          }catch(e){
            if(e.code==='conflict'&&attempt<2)continue
            throw e
          }
        }
        if(at!==generation||!available()){
          // Edits, playback or permission changes may occur between upload and acknowledgment.
          // The next merge starts from what was sent.
          if(push)await send('accept',{revision,data:encode(tx.original)})
          return false
        }
        const modified=!same(tx.next,tx.local)
        if(modified||pendingSave){
          const change=modified?apply(state,tx.next,shelf):null
          try{
            await send('persist',{value:change?.value||shelf.encode()})
            pendingSave=false
          }catch(e){
            if(at===generation)change?.rollback()
            else pendingSave=true
            throw e
          }
          api.refresh?.()
        }
        const custom=!same(tx.anchor,tx.merged)
        if(push||!pull.unchanged||custom){
          await send('accept',{revision,...(custom?{data:encode(tx.anchor)}:{})})
        }
        if(generation===at){dirty=false;checked=true}
        return true
      }
    }
    async function run(action,fields={},automatic=false){
      if(!current()||disposed||info.busy||info.locked&&(automatic||action==='sync'))return
      notify({busy:true,message:'',code:''})
      let next=150000
      try{
        if(action!=='sync'){
          const result=await send(action,fields)
          if(action==='pairSelect')pairing=false
          if(action==='reveal')return result.key
          if(action==='copy'){notify({message:uiText('Clave copiada. Guárdala en un lugar privado.')});return}
          if(result.profileBook){
            const book=JSON.parse(result.profileBook)
            if(book.active!==profileID)throw error('changed',uiText('El perfil cambió. Vuelve a abrir tu bitácora.'))
            Object.assign(env.profileBook,book)
            api.profilesChanged?.()
          }
          if(['members','updateMember','importMembers','createMember'].includes(action)){
            if(!checked||pendingSave||dirty)next=2800
            return result
          }
          // A cold launch can open the assistant before this profile's first status arrives.
          // An explicit link, switch, unlock or recovery must never adopt an existing chat.
          if(action==='status'&&!info.ready&&!info.locked&&result.linked===true&&
            !result.locked&&typeof result.memberID==='string'&&result.memberID){
            api.initialMember?.(result.memberID)
          }
          notify({linked:result.linked===true,locked:result.locked===true,household:result.household===true,cleanupPending:result.cleanupPending===true,
            sources:result.sources||[],memberID:result.memberID,updated:result.updated||0,ready:true})
          if(action==='cleanupKeys'){
            notify({message:info.cleanupPending?
              (globalThis.NekoLocale?.english?'Some old keys are still locked. You can try again.':'Quedan claves bloqueadas. Puedes volver a intentarlo.'):
              (globalThis.NekoLocale?.english?'Old keys removed.':'Claves anteriores eliminadas.')})
            next=1500
            return !info.cleanupPending
          }
          if(info.locked&&(info.linked||action==='unlock'))return false
          if(action==='unlock'){
            failures=0
            next=500
            return true
          }
          if(!info.linked){
            if(['unlink','erase'].includes(action)&&taskSchema()&&taskSchema().clearProgress(state)){
              await send('persist',{value:shelf.encode()})
              api.refresh?.()
            }
            dirty=pendingSave=checked=false
            if(action==='erase'||action==='unlink')
              notify({message:action==='erase'?uiText('Cuenta eliminada. Tu biblioteca local se conserva.'):uiText('Perfil desconectado. Tu biblioteca local se conserva.')})
            return
          }
          if(action==='status'){next=1200;return}
        }
        if(!info.linked)return
        if(!available()||!(await reconcile(automatic))){
          next=3500
          notify({message:uiText('Hay cambios pendientes. Se sincronizarán cuando esté disponible.')})
          return
        }
        failures=0
        const connected=['link','selectMember','pairSelect','addMember'].includes(action)
        const created=env.NekoLocale?.english?'Sync enabled. Keep a private backup of your recovery key.':
          'Sincronización activa. Guarda una copia privada de tu clave de recuperación.'
        notify({updated:Date.now(),message:action==='create'?created:connected?uiText('Perfil vinculado y sincronizado.'):''})
        if(dirty)next=3000
      }catch(e){
        next=Math.min(900000,15000*2**Math.min(failures++,6))
        if(['rate','limit','missing','revoked','invalid','storage'].includes(e.code))next=900000
        notify({code:e.code||'invalid',message:e.code?e.message:uiText('No pude actualizar la copia. Revisa tu conexión y vuelve a intentarlo.')})
      }finally{
        notify({busy:false})
        plan(next)
      }
    }
    const changed=()=>{
      generation++
      dirty=true
      if(!info.busy&&info.linked&&!failures)plan(2800)
    }
    const resume=()=>{if(!info.busy)plan(dirty?500:1800)}
    const stop=()=>{
      disposed=true
      env.clearTimeout(timer)
      env.document.removeEventListener('visibilitychange',resume)
      env.removeEventListener('online',resume)
      env.removeEventListener('focus',resume)
      listeners.clear()
    }
    env.document.addEventListener('visibilitychange',resume)
    env.addEventListener('online',resume)
    env.addEventListener('focus',resume)
    run('status')
    return {run,pair,changed,resume,stop,pauseForUnlock,get status(){return info},subscribe(fn){listeners.add(fn);fn(info);return ()=>listeners.delete(fn)}}
  }
  globalThis.NekoAccount=Object.freeze({capture,combine,encode,decode,transaction,apply,connect})
})()
