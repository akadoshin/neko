const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const all=(sel,n=document)=>[...n.querySelectorAll(sel)]
const main=d('#main'),checks={}
const box=n=>n.getBoundingClientRect()
const hit=n=>{
  if(!n?.isConnected||!n.offsetWidth)return false
  const r=box(n)
  return !!(r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
    n.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
}
const key=k=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,cancelable:true,bubbles:true}))
const active=()=>document.activeElement
const title=()=>all('.library .tile-name').map(n=>n.textContent)
const type=s=>{
  const n=d('.nf-search input')
  n.focus()
  n.value=s
  n.dispatchEvent(new Event('input',{bubbles:true}))
}
const filters=key=>d('.nf-switch [data-filter="'+key+'"]')
const tabs=()=>all('.nf-categories button')
const cycle=async()=>{
  const cover=d('.library .hit')
  cover.focus()
  cover.click()
  await wait(270)
  checks.details=d('.sheet')?.dataset.slug===cover.dataset.slug
  d('.close-details')?.click()
  await wait(320)
  checks.focus=active()===cover
  active().blur()
}
if(area==='library'){
  if(!d('.favorites'))nekoCommand('saved')
  await wait(650)
  checks.list=title().length>=8&&all('.library .nf-active').length===2
  checks.tools=all('.nf-tools button:not([hidden]),.nf-search input').every(hit)
  checks.art=all('.library .frame img').every(n=>getComputedStyle(n).objectFit==='contain')
  checks.labels=all('.library .hit').every(n=>n.getAttribute('aria-label')&&n.getAttribute('aria-description'))
  checks.duplicate=title().length===new Set(title()).size
  const hits=all('.library .hit')
  hits[0].focus()
  key('ArrowDown')
  checks.down=active()===hits[getComputedStyle(d('.favorites .grid')).gridTemplateColumns.split(' ').length]
  key('ArrowUp')
  checks.up=active()===hits[0]
  main.scrollTop=0
  await cycle()
  const sort=d('.nf-sort button')
  sort.click()
  await wait(300)
  checks.menu=all('.menu-item').length===3&&all('.menu-item').every(hit)
  key('End')
  checks.end=active()===all('.menu-item').at(-1)
  key('Home')
  key('ArrowDown')
  active().click()
  await wait(350)
  const order=title()
  const collator=new Intl.Collator('es',{sensitivity:'base',numeric:true})
  checks.sort=order.every((t,i)=>!i||collator.compare(order[i-1],t)<=0)
  d('.nf-sort button').click()
  d('.menu-item').click()
  active().blur()
  await wait(410)
}else if(area==='filter'){
  filters('movies').click()
  checks.films=!!title().length&&all('.library').every(n=>['film','parts'].includes(n.dataset.presentation))
  filters('all').focus()
  key('ArrowRight')
  checks.keyboard=active()===filters('continue')&&title().length===2
  type('Náruto')
  checks.search=title().length===1&&title()[0]==='Naruto'&&hit(d('.nf-clear'))
  key('Escape')
  checks.clear=title().length===2&&!!d('.favorites')
  filters('new').click()
  checks.unseen=!title().includes('Naruto')&&!!title().length
  filters('continue').click()
  active().blur()
  await wait(430)
}else if(area==='preferences'){
  if(!d('.settings'))nekoCommand('settings')
  await wait(420)
  checks.dialog=d('.settings')?.getAttribute('role')==='dialog'
  checks.nav=tabs().length===4&&tabs().every(hit)&&hit(d('.nf-close'))
  checks.account=all('.nf-sidebar .ns-settings-links button,.ns-settings-user').every(hit)
  tabs()[0].focus()
  for(let i=0;i<4;i++){
    const pane=d('.nf-pane:not([hidden])')
    await wait(280)
    checks['tab'+i]=active()===tabs()[i]&&pane.id===active().getAttribute('aria-controls')&&box(pane).right<=innerWidth&&pane.scrollWidth<=pane.clientWidth+1
    const controls=all('button:not([disabled]),select',pane).filter(b=>b.offsetWidth)
    checks['targets'+i]=!!controls.length&&controls.every(b=>{
      b.scrollIntoView({block:'nearest',behavior:'instant'})
      return hit(b)
    })
    key('ArrowDown')
  }
  await wait(320)
  checks.wrap=active()===tabs()[0]
}else if(area==='privacy'){
  tabs()[3].click()
  await wait(370)
  checks.content=hit(d('[data-key=rememberHL]'))&&hit(d('[data-key=remember]'))&&hit(d('.nf-close'))
  checks.switches=all('.nf-pane [role=switch]').every(n=>n.getAttribute('aria-label')&&/^(true|false)$/.test(n.getAttribute('aria-checked')))
}else if(area==='empty'){
  if(d('.settings')){
    d('.nf-close').click()
    checks.closed=!d('.settings')&&active()===d('#profile')
  }
  type('zzzsincoincidencias')
  await wait(180)
  checks.none=title().length===0&&hit(d('.favorites .status button'))
  d('.favorites .status button').click()
  checks.reset=!!title().length&&active()===d('.nf-search input')
  type('Marte y sus lunas')
  await wait(250)
}
checks.width=main.scrollWidth<=main.clientWidth+1
return JSON.stringify({checks,ready:true,privateImages:[...document.images].some(img=>/hentaila|hentai[.]tv/.test(img.currentSrc))})
