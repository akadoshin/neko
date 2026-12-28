(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  // WKWebView can shrink both reported heights and pan the layout viewport.
  // The root stays full-height. A pinch zoom alone must not collapse controls.
  globalThis.nekoKeyboardVisible=viewport=>!!viewport&&Math.abs(viewport.scale-1)<.01&&
    Math.max(document.documentElement.clientHeight-viewport.height,
      window.innerHeight-viewport.height,viewport.offsetTop)>80
  const bar=document.getElementById('bar'), tools=bar.querySelector('.tools')
  const input=document.getElementById('query'), search=document.getElementById('search')
  input.setAttribute('autocorrect','off')
  input.setAttribute('autocapitalize','none')
  input.spellcheck=false
  input.enterKeyHint='search'
  input.setAttribute('aria-label',uiText('Buscar por título, trama o enlace'))
  search.title=uiText('Buscar')
  const button=(id,label)=>{
    const el=document.createElement('button')
    el.id=id;el.type='button';el.setAttribute('aria-label',label)
    return el
  }
  const close=button('phone-close-search',uiText('Cancelar búsqueda'))
  close.textContent=uiText('Cancelar')
  close.addEventListener('click',()=>{
    if (input.value) document.getElementById('clear').click()
    if (document.getElementById('searchbox').classList.contains('expanded')) search.click()
    input.blur()
  })
  tools.append(close)
  const duo=button('phone-duo',globalThis.NekoLocale?.english?'Friends & Watch Together':'Amigos y Ver juntos')
  duo.append(globalThis.nekoIcon('duo',23))
  duo.dataset.socialOpen=''
  duo.addEventListener('click',()=>globalThis.nekoTogether?globalThis.nekoTogether.open():window.webkit.messageHandlers.neko.postMessage({
    action:'duo',session:globalThis.nekoSession,profileID:globalThis.profileBook?.active
  }))
  tools.insertBefore(duo,document.getElementById('askMika'))
  const root=document.getElementById('main')
  bar.querySelector('nav').addEventListener('click',event=>{
    const tab=event.target.closest('button[aria-current]')
    if (!tab||document.getElementById('searchbox').classList.contains('expanded')) return
    event.stopPropagation()
    const instant=document.documentElement.classList.contains('still')||
      matchMedia('(prefers-reduced-motion: reduce)').matches||root.scrollTop>root.clientHeight*5
    root.scrollTo({top:0,behavior:instant?'instant':'smooth'})
  },true)
})()
