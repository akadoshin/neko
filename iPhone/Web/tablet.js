// Keep the same navigation, history and form nodes across rotation and window resizing.
;(() => {
  'use strict'
  if (!globalThis.nekoTablet) return
  const root = document.documentElement
  const bar = document.getElementById('bar')
  const nav = bar.querySelector('nav')
  const wide = matchMedia('(min-width:744px) and (min-height:540px)')
  const twoPanes = matchMedia('(min-width:980px) and (min-height:540px)')
  const en = globalThis.NekoLocale?.english
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'pad-toggle'
  toggle.setAttribute('aria-controls', nav.id ||= 'pad-sections')
  toggle.setAttribute('aria-keyshortcuts','Meta+Shift+L')
  const mark = document.createElementNS('http://www.w3.org/2000/svg','svg')
  mark.setAttribute('viewBox','0 0 32 30')
  mark.setAttribute('aria-hidden','true')
  for (const shape of ['M3 6 Q3 3 6 3 H29 L28 23 Q28 26 25 26 H3 Z M12 4 L11 25','M18 10 L23 14 L18 19']) {
    const path = document.createElementNS(mark.namespaceURI,'path')
    path.setAttribute('d',shape)
    mark.append(path)
  }
  toggle.append(mark)
  bar.prepend(toggle)
  let expanded = false
  function layout() {
    const open = expanded && wide.matches
    root.classList.toggle('pad-canvas', wide.matches)
    root.classList.toggle('pad-expanded', open)
    root.classList.toggle('pad-split', twoPanes.matches)
    toggle.hidden = !wide.matches
    const label = open ? (en ? 'Collapse sidebar' : 'Contraer barra lateral')
      : (en ? 'Expand sidebar' : 'Expandir barra lateral')
    toggle.title = label+' (⇧⌘L)'
    toggle.setAttribute('aria-label',label)
    toggle.setAttribute('aria-expanded',String(open))
  }
  const main = document.getElementById('main')
  let motion
  function setExpanded(value) {
    if (expanded === value) return
    motion?.cancel()
    const left = main.getBoundingClientRect().left
    expanded = value
    layout()
    const offset = left - main.getBoundingClientRect().left
    if (offset && !root.classList.contains('still') && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      motion = main.animate([{translate:offset+'px 0'},{translate:'0 0'}],
        {duration:320,easing:'cubic-bezier(.2,.8,.25,1)'})
    }
  }
  toggle.onclick = () => setExpanded(!expanded)
  wide.addEventListener('change',layout)
  twoPanes.addEventListener('change',layout)
  layout()
  const available = () => wide.matches && !bar.inert && !bar.closest('[inert]') &&
    !document.querySelector('dialog:modal,.playerHost,.backdrop,.ns-shade,.nw-shade') &&
    getComputedStyle(bar).visibility === 'visible'
  let start
  nav.addEventListener('touchstart',event=>{
    start = event.touches.length === 1 && available() ? event.touches[0] : null
  },{passive:true})
  nav.addEventListener('touchmove',event=>{ if (event.touches.length>1) start=null },{passive:true})
  nav.addEventListener('touchend',event=>{
    const first = start
    start = null
    if (!first || !available() || !event.changedTouches.length) return
    const last = event.changedTouches[0], dx = last.clientX-first.clientX
    if (Math.abs(dx)>44 && Math.abs(dx)>1.5*Math.abs(last.clientY-first.clientY)) {
      setExpanded(dx>0)
    }
  },{passive:true})
  nav.addEventListener('touchcancel',()=>{start=null})
  window.addEventListener('keydown',event=>{
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
        !(event.metaKey || event.ctrlKey) || !available()) return
    const key = event.key.toLowerCase()
    if (event.target.closest?.('input,textarea,[contenteditable=true]') && key!=='k') return
    const target = event.shiftKey ? (key==='l' ? toggle : key==='d' ? bar.querySelector('.nav-downloads') : null)
      : key==='k' ? bar.querySelector('#search') : key==='j' ? bar.querySelector('#askMika')
      : /^[1-5]$/.test(key) ? nav.querySelectorAll('button')[Number(key)-1] : null
    if (!target || target.disabled || target.hidden) return
    event.preventDefault()
    if (key==='k') globalThis.nekoCommand('search')
    else target.click()
  })
})()
