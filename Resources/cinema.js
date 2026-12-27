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
  globalThis.NekoCinema={format,solo,title,part,action,timing,minutes}
})()
