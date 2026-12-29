;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const format=item=>item?.presentation||Catalog.presentation(item||{})
  const solo=kind=>kind==='film'||kind==='single'
  const title=(item,kind=format(item))=>{
    if(kind==='film'||kind==='parts')return uiText('Película')
    if(kind==='single'){
      const type=String(item.type||item.format||'').toUpperCase()
      if(/^OVA|^ONA/.test(type))return type.slice(0,3)
      return /CORTO|SHORT/.test(type)?uiText('Corto'):uiText('Especial')
    }
    return ''
  }
  const part=(item,short=false)=>{
    const kind=format(item)
    if(solo(kind))return title(item,kind)
    if(!item.number)return ''
    return (kind==='parts'?uiText('Parte '):short?'E':uiText('Episodio '))+item.number
  }
  const action=(item,watch,finished=false,compact=false)=>{
    const kind=format(item)
    if(solo(kind)){
      if(finished)return uiText('Volver a ver')
      if(watch&&!watch.restart)return uiText('Continuar')
      return kind==='film'?uiText('Ver película'):uiText('Reproducir')
    }
    if(!watch)return kind==='parts'?uiText('Ver parte ')+(item.number||'1'):uiText('Reproducir')
    const text=watch.restart?uiText('Reproducir'):watch.advance?uiText('Siguiente'):uiText('Continuar')
    if(compact&&!watch.advance&&!watch.restart)return text
    return text+' · '+part({...watch,presentation:kind},true)
  }
  // Listings publish a text duration. Only the player knows the actual number of seconds.
  const minutes=Catalog.runtimeMinutes
  const duration=Catalog.runtimeLabel
  function timing(show,mark,finished,rate=1,now=new Date()){
    const actual=Number(mark?.duration)
    const seconds=actual>0&&actual<=86400?actual:minutes(show.duration)*60
    if(!seconds)return null
    const watched=!finished&&mark?.seconds>0&&mark.seconds<seconds?mark.seconds:0
    const left=seconds-watched
    const speed=rate>=0.5&&rate<=2?rate:1
    const end=new Date(now.getTime()+1000*left/speed)
    const tomorrow=now.toDateString()!==end.toDateString()
    const time=[end.getHours(),end.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':')
    return {runtime:duration(Math.max(1,Math.round(seconds/60))),remaining:duration(Math.max(1,Math.round(left/60))),
      percent:100*watched/seconds,speed,end:time,tomorrow}
  }
  // A calendar day is not an instant. Keep its printed date in the publisher's calendar.
  function releaseDate(value){
    if(typeof value==='string'){
      const iso=value.trim().match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:T\d\d:.*)?$/)
      if(!iso)return null
      value={year:+iso[1],month:iso[2]&&+iso[2],day:iso[3]&&+iso[3]}
    }
    const {year,month,day}=value||{}
    if(!Number.isInteger(year)||year<1900||year>2099)return null
    if(month==null)return day==null?{year}:null
    if(!Number.isInteger(month)||month<1||month>12)return null
    if(day==null)return {year,month}
    if(!Number.isInteger(day)||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())return null
    return {year,month,day}
  }
  const dayKey=({year,month=1,day=1})=>Date.UTC(year,month-1,day)
  const today=now=>Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())
  function announced(show,now=new Date()){
    const date=releaseDate(show.premiereDate)
    return globalThis.NekoTaste.upcoming(show)||/^(?:NOT_YET_RELEASED|Not yet released|Coming soon)$/i.test(show.status)||
      !!(date&&dayKey(date)>today(now))
  }
  // This fallback supplies timing only. It must never merge editions or select a stream.
  async function premiereMedia(show,entries,search){
    const platforms=globalThis.NekoPlatforms
    if(!platforms.safe(show))return null
    const day=releaseDate(show.premiereDate)
    const compatible=entry=>{
      const date=releaseDate(entry.startDate)
      return !day?.day||!date?.day||dayKey(day)===dayKey(date)
    }
    const exact=platforms.match(show,entries)
    if(exact)return compatible(exact)?exact:null
    const title=show.title?.split(/[:：]/)[0]?.trim()
    if(!day?.day||!title||title===show.title||title.length<6||title.length>100||show.title.length<36)return null
    const base=platforms.describe(show)
    if(!base.kind)return null
    const name=platforms.name(show.title).key
    // Accept a single small spelling change inside a long title with the same release day.
    function near(value){
      const other=platforms.name(value).key
      if(other.length<32||Math.abs(name.length-other.length)>2||name.replace(/\D/g,'')!==other.replace(/\D/g,''))return false
      let start=0,end=0
      const size=Math.min(name.length,other.length)
      while(start<size&&name[start]===other[start])start++
      while(end<size-start&&name.at(-end-1)===other.at(-end-1))end++
      return start>=6&&end>=6&&Math.max(name.length,other.length)-start-end<=2
    }
    const results=await search(title)
    const match=platforms.match(show,results)
    if(match)return compatible(match)?match:null
    const candidates=results.filter(entry=>{
      if(!platforms.safe(entry)||!releaseDate(entry.startDate)?.day||!compatible(entry))return false
      const other=platforms.describe(entry)
      if(other.kind!==base.kind||other.season!==base.season||other.part!==base.part||
        show.idMal&&entry.idMal&&String(show.idMal)!==String(entry.idMal))return false
      return [entry.title?.romaji,entry.title?.english].some(near)
    })
    return candidates.length===1?candidates[0]:null
  }
  function premiereTime(show,media){
    const local=releaseDate(show.premiereDate)||releaseDate(String(show.year||''))
    const remote=releaseDate(media?.startDate)
    if(local&&remote&&(local.year!==remote.year||
        local.month&&remote.month&&local.month!==remote.month||
        local.day&&remote.day&&local.day!==remote.day))return local
    const date=local?.day?local:remote?.month?remote:local||remote
    const next=media?.nextAiringEpisode
    // Episode two and later never establish the premiere of this edition.
    // A pass reopened from Home may already have a confirmed first broadcast.
    // Revalidate the cached instant against the current edition and release date.
    const at=next==null?show.airAt:next.episode===1&&Number.isSafeInteger(next.airingAt)?next.airingAt*1000:null
    if(!Number.isSafeInteger(at)||at<=0)return date
    const when=new Date(at)
    if(!Number.isFinite(+when)||when.getUTCFullYear()<1900||when.getUTCFullYear()>2099)return date
    // A calendar date in the source region can fall on an adjacent UTC day.
    if(date){
      const end=date.day?dayKey(date)+86400000:Date.UTC(date.year,date.month||12,1)
      if(at<dayKey(date)-14*3600000||at>=end+12*3600000)return date
    }
    return {at}
  }

  function premierePass({el,btn,icon,profile,row,alert,isSaved,save,manage,check}){
    const en=globalThis.NekoLocale?.english
    const lang=en?'en-US':'es'
    const pass=el('section','nprem')
    const caption=en?'Premiere pass':'Pase de estreno'
    pass.setAttribute('aria-label',caption+' · '+profile.name)
    const art=el('div','nprem-print')
    art.setAttribute('aria-hidden','true')
    const portrait=NekoAvatars.draw(profile.avatar,profile.color,112,true)
    const holder=el('strong','',profile.name)
    const dial=el('i','nprem-dial')
    art.append(dial,portrait,el('i','nprem-spark'),holder)
    let copy=el('div','nprem-copy')
    const label=el('span','nprem-label',caption)
    const number=el('strong','nprem-date')
    const note=el('span','nprem-note')
    copy.append(label,number,note)
    const controls=el('div','nprem-controls')
    const action=btn('nprem-save','',()=>isSaved()?manage():save())
    const list=btn('nprem-lists',en?'Manage lists':'Organizar listas',manage,'down',16,false)
    list.setAttribute('aria-haspopup','dialog')
    if(alert)controls.append(alert)
    controls.append(action,list)
    const stub=el('div','nprem-stub')
    stub.setAttribute('aria-hidden','true')
    stub.append(el('i',''),el('b','','NEKO'))
    pass.append(art,copy,controls,stub)
    action.dataset.save=row.slug
    action.refreshList=()=>{
      const added=isSaved()
      if(pass.classList.contains('nprem-saved')===added&&action.hasAttribute('data-ready'))return
      const text=added?(en?'In My List':'En Mi lista'):alert?(en?'Save':'Guardar'):(en?'Add to My List':'Guardar en Mi lista')
      action.replaceChildren(icon(added?'check':'addList',19),el('span','',text))
      action.setAttribute('aria-label',added?(en?'In My List · Manage lists':'En Mi lista · Organizar listas'):text)
      action.setAttribute('aria-haspopup',added?'dialog':'false')
      list.hidden=added
      pass.classList.toggle('nprem-saved',added)
      action.dataset.ready=''
    }
    action.refreshList()
    let timer,scheduled,closed=false,calendar=false,checked=false
    async function refresh(){
      if(closed||copy.hasAttribute('aria-busy'))return
      checked=true
      copy.setAttribute('aria-busy','true')
      note.textContent=en?'Checking availability…':'Comprobando disponibilidad…'
      try{await check()}finally{
        copy.removeAttribute('aria-busy')
        note.textContent=en?'Check for video again':'Volver a comprobar el vídeo'
      }
    }
    function switchTime(){
      if(scheduled.at<=Date.now())return refresh()
      calendar=!calendar
      render()
    }
    function render(){
      clearTimeout(timer)
      if(closed)return
      const now=new Date()
      dial.classList.remove('nprem-final')
      const {at,year,month,day}=scheduled||{}
      const waiting=en?'Waiting for the video':'Esperando el vídeo'
      const display=(kind,value,sub)=>{
        pass.dataset.precision=kind
        number.textContent=value
        note.textContent=sub
      }
      if(at){
        const when=new Date(at)
        const date=when.toLocaleDateString(lang,{day:'numeric',month:'short',year:'numeric'})
        const time=when.toLocaleTimeString(lang,{hour:'2-digit',minute:'2-digit',hourCycle:en?'h12':'h23'})
        const local=when.toLocaleTimeString(lang,{hour:'2-digit',minute:'2-digit',hourCycle:en?'h12':'h23',timeZoneName:'short'})
        if(copy.tagName!=='BUTTON'){
          const toggle=btn('nprem-copy','',switchTime)
          toggle.replaceChildren(label,number,note)
          copy.replaceWith(toggle)
          copy=toggle
        }
        function mode(text,glyph,hint){
          label.replaceChildren(text,icon(glyph,15))
          copy.setAttribute('aria-label',hint)
          copy.title=hint
        }
        const tick=()=>{
          if(closed||document.hidden)return
          const ms=at-Date.now()
          if(ms<=0){
            dial.classList.remove('nprem-final')
            const retry=en?'Check for video again':'Volver a comprobar el vídeo'
            number.removeAttribute('role')
            mode(en?'Air time reached':'Hora de emisión', 'refresh',waiting+' · '+retry)
            display('aired',waiting,retry)
            if(!checked)refresh()
            return
          }
          if(calendar){
            timer=setTimeout(tick,Math.min(ms,3600000))
            return
          }
          const seconds=Math.ceil(ms/1000), days=Math.floor(seconds/86400)
          if(seconds<=60){
            dial.classList.add('nprem-final')
            dial.style.setProperty('--hand',seconds*6+'deg')
          }
          const digits=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]
          const unit=en?(days===1?' day ':' days '):(days===1?' día ':' días ')
          number.textContent=(days?days+unit:'')+digits.map(n=>String(n).padStart(2,'0')).join(':')
          timer=setTimeout(tick,ms%1000+12)
        }
        if(calendar){
          number.removeAttribute('role')
          mode(en?'Local air time':'Emisión local','clock',en?'Show countdown':'Ver cuenta atrás')
          display('day',date,local+' · AniList')
        }else{
          mode(en?'Airs in':'Emisión en','year',date+' · '+local+' · '+(en?'Show local air time':'Ver hora local'))
          pass.dataset.precision='time'
          note.textContent=date+' · '+time+' · AniList'
          number.setAttribute('role','timer')
        }
        tick()
        return
      }
      if(!year||year<now.getFullYear()){
        display('unknown',en?'Coming soon':'Próximamente',en?'Date to be announced':'Fecha por anunciar')
      }else if(!month){
        display('year',String(year),en?'Exact date to be announced':'Fecha exacta por anunciar')
      }else{
        const date=new Date(dayKey(scheduled))
        const opts={timeZone:'UTC',month:day?'short':'long',year:'numeric',...(day&&{day:'numeric'})}
        const text=date.toLocaleDateString(lang,opts)
        const passed=day?dayKey(scheduled)<=today(now):year===now.getFullYear()&&month<now.getMonth()+1
        display(day?'day':'month',text,passed?waiting:day?(en?'Air time to be announced':'Hora por confirmar'):(en?'Day to be announced':'Día por confirmar'))
      }
    }
    function update(media){
      scheduled=premiereTime(row,media)
      if(scheduled?.at)row.airAt=scheduled.at
      else delete row.airAt
      checked=scheduled?.at<=Date.now()
      render()
    }
    update()
    document.addEventListener('visibilitychange',render)
    return {pass,update,destroy(){
      closed=true
      document.removeEventListener('visibilitychange',render)
      clearTimeout(timer)
      pass.remove()
    }}
  }
  globalThis.NekoCinema={format,solo,title,part,action,timing,minutes,announced,premiereMedia,premiereTime,premierePass}
})()
