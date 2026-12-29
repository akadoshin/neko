;(()=>{
  'use strict'
  const tr=(es,en)=>globalThis.NekoLocale?.english?en:es
  const key=r=>(r.source||'jk')+':'+r.slug
  const limit=40,minute=60000,day=1440*minute
  const valid=r=>r&&['jk','av','tio'].includes(r.source||'jk')&&!r.hidden&&!r.private&&!r.privateVideo&&
    !r.offline&&!r.local&&typeof r.slug==='string'&&/^[a-zA-Z0-9_-][\w.-]{0,179}$/.test(r.slug)&&
    typeof r.title==='string'&&r.title.trim()&&r.title.length<=425&&!NekoTaste.privateMessage(r.title)&&NekoTaste.allowed(r)&&NekoPlatforms.safe(r)
  const unique=rows=>Array.from(new Map(rows.filter(valid).map(row=>[key(row),row])).values())
  function fields(r){
    const data={}
    if(typeof r.premiereDate==='string'&&/^\d{4}(-\d\d(-\d\d)?)?(T.*)?$/.test(r.premiereDate))
      data.premiereDate=r.premiereDate.slice(0,10)
    if(Number.isSafeInteger(r.airAt)&&r.airAt>0&&r.airAt<4102444800000)data.airAt=r.airAt
    return data
  }
  function restore(rows){
    if(!Array.isArray(rows))return []
    return unique(rows).slice(0,limit).map(r=>({
      source:r.source||'jk',slug:r.slug,title:r.title.trim(),...fields(r),
      ...(/^\d{1,10}$/.test(r.id)?{id:String(r.id)}:{}),
      ...(/^\d{4}$/.test(r.year)?{year:String(r.year)}:{}),
      ...(typeof r.type==='string'?{type:r.type.slice(0,48)}:{}),
      ...(['film','single','series','parts'].includes(r.presentation)?{presentation:r.presentation}:{})
    }))
  }
  function schedule(row){
    if(row.airAt)return row.airAt
    const date=NekoCinema.premiereTime(row)
    if(!date)return Infinity
    return new Date(date.year,(date.month||1)-1,date.day||1).getTime()
  }
  function caption(row,now=Date.now()){
    const lang=tr('es','en-US'),at=schedule(row)
    if(!Number.isFinite(at))return tr('Fecha por anunciar','Date to be announced')
    const {year,month,day}=NekoCinema.premiereTime(row)||{}
    if(!row.airAt&&!month)return year>=new Date(now).getFullYear()?String(year):tr('Fecha por anunciar','Date to be announced')
    if(!row.airAt&&!day)return new Date(at).toLocaleDateString(lang,{month:'long',year:'numeric'})
    if(row.airAt&&at<=now)return tr('Esperando el vídeo','Waiting for video')
    if(row.airAt&&at-now<3600000)return tr('Emisión en ','Airs in ')+Math.ceil((at-now)/minute)+' min'
    return new Date(at).toLocaleString(lang,{month:'short',day:'numeric',
      ...(row.airAt?{hour:'numeric',minute:'2-digit'}:{year:'numeric'})})
  }
  // Check the episode record and player page for this exact edition. Neither
  // advertised season sizes nor air dates imply that a video was published.
  async function verify(row,show,page,catalog=Catalog){
    const matches=item=>item&&key(item)===key(row)&&(!row.year||!item.year||String(row.year)===String(item.year))&&
      (!row.id||!item.id||String(row.id)===String(item.id))
    if(!matches(show)||!valid(show))return false
    const ep=page?.items?.find(r=>matches(r)&&Number(r.number)===1)
    if(!ep)return false
    const player=await catalog.episode(row.slug,'1',row.source||'jk')
    if(!matches(player)||Number(player.number)!==1||!NekoPlatforms.safe(player))return false
    if(show.id&&String(show.id)!==String(player.id))return false
    if(row.source==='av'||row.source==='tio')
      return Object.values(player.embeds||{}).some(list=>Array.isArray(list)&&list.some(entry=>entry?.url))
    return !!player.id
  }
  const sameEdition=(a,b)=>key(a)===key(b)&&(!a.id||!b.id||String(a.id)===String(b.id))&&
    (!a.year||!b.year||String(a.year)===String(b.year))
  function restoreSchedule(show,rows){
    const previous=rows.find(r=>sameEdition(r,show)&&r.airAt)
    if(!previous)return
    const at=NekoCinema.premiereTime({...show,airAt:previous.airAt})?.at
    if(at)show.airAt=at
  }
  function connect({state,persist,el,btn,icon,pic,cover,notice,open,busy,checking,available}){
    const session=globalThis.nekoSession,profileID=globalThis.profileBook?.active
    const live=()=>session===globalThis.nekoSession&&profileID===globalThis.profileBook?.active
    const following=r=>state.premieres.some(entry=>key(entry)===key(r))
    const saved=()=>state.saved.filter(r=>valid(r)&&(r.airAt||NekoCinema.announced(r)))
    const queue=()=>unique([...saved(),...state.premieres])
    const receipts=state.premiereReady
    const due=new Map(),jobs=new Map()
    let permission='',changing=false,scanning=false,timer,opening
    const native=async value=>{
      try{return await globalThis.webkit?.messageHandlers?.premieres?.postMessage({session,profileID,value})}catch{return null}
    }
    function action(row,small=false){
      if(!valid(row))return null
      const button=btn('nprem-alert','',()=>toggle(row))
      button.refresh=()=>{
        const enabled=following(row)
        const label=enabled?tr('Quitar aviso','Remove alert'):tr('Avisarme','Notify me')
        const help=enabled?label:tr('Avisarme cuando esté disponible','Notify me when available')
        button.title=help
        button.setAttribute('aria-label',help+' · '+row.title)
        button.setAttribute('aria-pressed',String(enabled))
        button.disabled=changing
        button.replaceChildren(icon(enabled?'ringing':'bell',20))
        if(!small)button.append(el('span','',enabled?tr('Siguiendo','Following'):label))
      }
      button.refresh()
      return button
    }
    function refresh(){
      if(!live())return
      for(const button of document.querySelectorAll('.nprem-alert'))button.refresh?.()
      render()
    }
    async function toggle(row){
      if(!live()||changing)return
      if(following(row)){
        state.premieres=state.premieres.filter(r=>key(r)!==key(row))
        if(!saved().some(r=>key(r)===key(row)))delete receipts[key(row)]
        persist();refresh();void native('sync')
        notice(tr('Aviso desactivado','Alert off'))
        return
      }
      if(state.premieres.length>=limit)return notice(tr('Ya sigues 40 estrenos. Quita un aviso para añadir otro.','You follow 40 premieres. Remove an alert to add another.'))
      changing=true
      refresh()
      const result=await native('enable')
      if(!live())return
      permission=result?.permission||'unavailable'
      changing=false
      state.premieres=restore([row,...state.premieres])
      persist();refresh();void native('sync')
      notice(permission==='allowed'?tr('Te avisaré cuando esté disponible.','I’ll notify you when it’s available.'):
        tr('Siguiendo en Inicio. Activa las notificaciones de Neko en Ajustes para recibir avisos.','Following on Home. Enable Neko notifications in Settings to receive alerts.'))
      void scan()
    }
    async function enableHere(){
      const result=await native('enable')
      if(!live())return
      permission=result?.permission||'unavailable'
      notice(permission==='allowed'?tr('Avisos activados en este dispositivo.','Alerts enabled on this device.'):
        tr('En Ajustes del sistema, abre Notificaciones y permite los avisos de Neko.','In system settings, open Notifications and allow alerts from Neko.'))
      render()
    }
    function render(){
      const anchor=document.querySelector('.homepage .resumeZone')
      if(!anchor)return
      const zone=anchor.parentElement.querySelector('.nprem-zone')||el('section','nprem-zone')
      const active=document.activeElement
      const focus=zone.contains(active)?active.closest('article')?.dataset.key:null
      const scroll=zone.querySelector('.nprem-strip')?.scrollLeft||0
      const now=Date.now()
      const ready=r=>receipts[key(r)]||0
      const entries=queue().filter(r=>!ready(r)||ready(r)>now-day*7&&!state.history.some(h=>key(h)===key(r)&&+h.number>=1))
        .sort((a,b)=>ready(b)-ready(a)||schedule(a)-schedule(b))
      if(!entries.length){zone.remove();return}
      if(!zone.isConnected)anchor.after(zone)
      zone.replaceChildren()
      const head=el('div','rail-head')
      const title=el('h2','',tr('Mis próximos estrenos','My upcoming premieres'))
      title.prepend(icon('year',22))
      head.append(title)
      const rail=el('div','nprem-strip')
      const move=sign=>rail.scrollBy({left:sign*rail.clientWidth*.8,behavior:document.documentElement.classList.contains('still')?'auto':'smooth'})
      const nav=el('div','rail-nav')
      nav.append(btn('arrow',tr('Anterior','Previous'),()=>move(-1),'left',18,false),btn('arrow',tr('Siguiente','Next'),()=>move(1),'right',18,false))
      head.append(nav)
      zone.append(head)
      if(permission==='denied'&&entries.some(r=>following(r)&&!ready(r))){
        const enable=btn('more-link nprem-device',tr('Activar avisos en este dispositivo','Enable alerts on this device'),enableHere,'bell',16)
        zone.append(enable)
      }
      zone.append(rail)
      for(const row of entries){
        const card=el('article','nprem-mini')
        card.dataset.key=key(row)
        const hit=btn('nprem-open','',()=>open(row))
        const label=ready(row)?tr('Ya disponible','Available now'):caption(row)
        hit.setAttribute('aria-label',row.title+' · '+label)
        card.classList.toggle('nprem-ready',!!ready(row))
        const text=el('span','')
        text.append(el('strong','',label),el('b','',row.title))
        hit.replaceChildren(pic(cover(row),'',true),text)
        card.append(hit)
        if(!ready(row)||following(row))card.append(action(row,true))
        rail.append(card)
        if(focus===key(row))card.querySelector(active.matches('.nprem-alert')?'.nprem-alert':'.nprem-open')?.focus({preventScroll:true})
      }
      rail.scrollLeft=scroll
      const bounds=()=>{
        nav.hidden=rail.scrollWidth<=rail.clientWidth+1
        nav.firstChild.disabled=rail.scrollLeft<1
        nav.lastChild.disabled=rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-1
      }
      rail.onscroll=bounds
      requestAnimationFrame(bounds)
    }
    async function probe(row,show,page){
      const id=key(row)
      if(jobs.has(id))return jobs.get(id)
      const task=(async()=>{
        try{
          show=show||await Catalog.series(row.slug,row.source||'jk')
          if(!live()||!queue().some(r=>key(r)===id))return
          const result=page||await Catalog.episodes(show,1,true)
          if(!await verify(row,show,result)||!live()||!queue().some(r=>key(r)===id)||receipts[id])return
          receipts[id]=Date.now()
          persist(true);render();available(row)
          if(following(row)){
            const result=await native('ready:'+id)
            if(live()&&result?.permission!=='allowed')notice(tr('Ya disponible · ','Available now · ')+row.title)
          }
        }catch{/* On a transient catalog failure retain the pass and retry later. */}
      })()
      jobs.set(id,task)
      try{await task}finally{jobs.delete(id)}
    }
    async function scan(){
      clearTimeout(timer)
      if(!live())return
      const rows=queue()
      for(const id of Object.keys(receipts))if(!rows.some(r=>key(r)===id))delete receipts[id]
      if(!rows.length)return
      const now=Date.now()
      let next=now+(rows.some(r=>r.airAt>now&&r.airAt-now<3600000)?minute:5*minute)
      for(const row of rows)if(row.airAt>now)next=Math.min(next,row.airAt)
      timer=setTimeout(scan,Math.max(1000,next-now))
      if(scanning||document.hidden||navigator.onLine===false||busy())return
      scanning=true
      try{
        render()
        // An open pass owns the first check at zero. Let retries use the
        // regular worker if the provider publishes the player later.
        const pending=rows.filter(r=>!(checking(r)&&r.airAt&&now-r.airAt<minute)&&!receipts[key(r)]&&(!r.airAt||r.airAt<=now)&&(!globalThis.nekoLimitPrefetch||following(r))&&
          (due.get(key(r))||0)<=now&&(!Number.isFinite(schedule(r))||schedule(r)<=now+day)).sort((a,b)=>Number(following(b))-Number(following(a))||schedule(a)-schedule(b))
        for(const row of pending.slice(0,4)){
          if(!live()||document.hidden||busy())break
          const at=schedule(row)
          due.set(key(row),now+(row.airAt&&now-at<3*3600000?5:30)*minute)
          await probe(row)
        }
      }finally{scanning=false}
    }
    async function wake(){
      if(!live())return
      const result=await native('sync')
      if(!live())return
      permission=result?.permission||''
      for(const row of state.premieres){
        const stamp=result?.ready?.[key(row)]
        if(Number.isFinite(stamp)&&stamp>0&&!receipts[key(row)]){
          receipts[key(row)]=stamp
          available(row)
        }
      }
      opening=result?.open||opening
      if(opening&&!busy()){
        const selected=state.premieres.find(row=>key(row)===opening)
        opening=null
        if(selected)open(selected)
      }
      refresh()
      void scan()
    }
    globalThis.nekoPremiereWake=wake
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void wake()})
    window.addEventListener('online',scan)
    return {action,render,wake,scan,
      restoreSchedule:show=>restoreSchedule(show,[...state.premieres,...saved()]),
      updateSchedule(show){
        if(!live())return
        let changed=false
        for(const row of [...state.premieres,...saved()]){
          if(!sameEdition(row,show))continue
          const date=fields(show).premiereDate||row.premiereDate
          if(row.airAt===show.airAt&&date===row.premiereDate)continue
          if(date)row.premiereDate=date
          if(show.airAt)row.airAt=show.airAt
          else delete row.airAt
          changed=true
        }
        if(changed){
          due.delete(key(show))
          persist();render();void native('sync');void scan()
        }
      },
      observe(show,page){
        const row=queue().find(r=>key(r)===key(show))
        if(row&&!receipts[key(row)]&&page?.items?.some(r=>+r.number===1))void probe(row,show,page)
      }}
  }
  globalThis.NekoPremieres={fields,restore,valid,verify,connect,schedule,caption,restoreSchedule}
})()
