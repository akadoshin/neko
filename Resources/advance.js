;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)

  // The video owns the clock. This notification never starts playback.
  globalThis.nekoAdvance=({player,icon,next,parts,cancel})=>{
    const node=(tag,cls,text)=>{
      const n=document.createElement(tag)
      if(cls)n.className='np-'+cls
      if(text)n.textContent=text
      return n
    }
    const notice=node('aside','countdown')
    const copy=node('div','upcoming')
    const heading=node('span','upcoming-label')
    const number=node('b')
    const check=node('span','prepared',parts&&!globalThis.NekoLocale?.english?uiText('Lista'):uiText('Listo'))
    check.prepend(icon('check',14))
    heading.append(number,check)
    heading.setAttribute('role','status')
    const timer=node('strong')
    timer.setAttribute('role','timer')
    timer.setAttribute('aria-live','off')
    const detail=node('span','upcoming-time',uiText('Empieza en '))
    detail.append(timer)
    copy.append(heading,detail)
    const stop=node('button','cancel',uiText('Cancelar'))
    stop.classList.add('np-button')
    stop.type='button'
    stop.setAttribute('aria-label',uiText('Cancelar reproducción automática'))
    stop.setAttribute('aria-keyshortcuts','Escape')
    stop.title=uiText('Cancelar reproducción automática (Esc)')
    stop.append(node('kbd','','Esc'))
    stop.addEventListener('click',event=>{
      event.stopPropagation()
      cancel()
    })
    notice.setAttribute('aria-label',parts?uiText('Siguiente parte'):uiText('Siguiente episodio'))
    notice.append(icon('autoNext',24),copy,stop)

    function hide(){
      if(!notice.parentNode)return
      if(stop===document.activeElement)player.focus({preventScroll:true})
      notice.remove()
    }
    function update(secondsLeft,ready){
      const id=next()
      if(!id||!Number.isFinite(secondsLeft)||secondsLeft<=0||secondsLeft>6)return hide()
      const label=(parts?uiText('Parte '):uiText('Episodio '))+id
      if(number.textContent!==label)number.textContent=label
      const remain=Math.ceil(secondsLeft)+' s'
      if(timer.textContent!==remain)timer.textContent=remain
      const pending=!ready
      if(check.hidden!==pending)check.hidden=pending
      notice.style.setProperty('--np-remaining',String(secondsLeft/6))
      if(!notice.parentNode)player.append(notice)
    }
    return {update,hide}
  }
})()
