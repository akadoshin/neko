const pop=qa.pop()
const lists=qa.nodes('.na-pop').filter(qa.shown)
const field=d(qa.current)
const active=field?.getAttribute('aria-activedescendant')||''
const options=qa.all(), ids=options.map(x=>x.id)
const chosen=options.filter(n=>n.getAttribute('aria-selected')==='true')
const slugs=options.map(n=>n.dataset.slug).filter(Boolean)
const pane=pop?.getBoundingClientRect()
const list=pop?.matches('[role=listbox]')?pop:pop?.querySelector('[role=listbox]')
const rect=n=>n.getBoundingClientRect()
const within=(r,b)=>r.left>=b.left-1.5&&r.right<=b.right+1.5&&r.top>=b.top-1.5&&r.bottom<=b.bottom+1.5
const clipped=n=>!within(rect(n),{left:0,top:0,right:innerWidth,bottom:innerHeight})
const selected=chosen[0]
const poster=d('.results.na-story .na-feature .hit img')
const ready=qa.nodes('.grid .hit:not([data-source=hl]):not([data-source=ht]), .na-feature .hit')
const names=options.map(x=>x.dataset.kind)
const choice=options.find(x=>x.dataset.slug)
const rows=d('.discovery')?.local||[]
const checks=rows.filter(x=>!x.genres?.includes('Fantasía')||x.genres?.includes('Romance')||!(+x.year>=2010&&+x.year<=2025))
const validItems=options.every(x=>x.id&&x.getAttribute('role')==='option'&&x.getAttribute('aria-selected')&&
  (x.getAttribute('aria-label')||x.innerText.trim()))
const automatic=list&&field?.getAttribute('aria-expanded')==='true'&&field.getAttribute('aria-autocomplete')==='list'&&
  field.getAttribute('aria-controls')===list.id&&field.getAttribute('role')==='combobox'
const visible=selected?within(rect(selected),rect(pop.querySelector('.na-list')||pop)):true
const selectedSync=active?chosen.length===1&&selected.id===active:!chosen.length
const current=field?.value||''
const sensitive=/https?:|@|[0-9]{7}/i.test(current)
return JSON.stringify({
  storyTitle:poster?.closest('.hit')?.dataset.slug||d('.results.na-story')?.local?.[0]?.slug||'',
  storyVisible:!!(poster?.naturalWidth&&qa.shown(poster)&&!clipped(poster)&&
    rect(poster).width>25&&rect(poster).height>40&&rect(poster).top>=rect(d('#bar')).bottom-1&&
    +getComputedStyle(poster).opacity>.85),
  width:innerWidth,height:innerHeight,route:document.body.dataset.section,detail:d('.sheet')?.dataset.slug||'',
  current:qa.current,focus:field===document.activeElement,query:sensitive?'[privado]':current,
  count:options.length,menus:lists.length,engine:pop?.dataset.vector||'',slugs,kinds:names,
  first:choice?.dataset.slug||'',suggested:options.filter(x=>x.dataset.kind==='semantic').map(x=>x.dataset.slug||''),
  selected:selected?.dataset.slug||selected?.dataset.kind||'',selectedSync,selectedVisible:visible,
  selectedIndex:options.indexOf(selected),accessible:!pop||!!(automatic&&validItems&&new Set(ids).size===ids.length),
  grouping:field?.getAttribute('aria-controls')||'',
  menuClipped:!!pop&&(clipped(pop)||pop.scrollWidth>pop.clientWidth+2||options.some(n=>rect(n).right>pane.right+2||rect(n).left<pane.left-2)),
  overflow:Math.max(0,d('#main').scrollWidth-innerWidth,document.documentElement.scrollWidth-innerWidth),
  vector:qa.vector||[],images:options.filter(x=>x.querySelector('img')?.naturalWidth>0).length,
  marked:options.filter(n=>n.dataset.saved==='true').map(n=>n.dataset.slug),
  results:d('.results')?.local?.length||0,hits:ready.slice(0,12).map(x=>x.dataset.slug),filtered:rows.length,filterErrors:checks.length,
  chips:qa.nodes('.ne-chip').map(n=>n.innerText.trim()),requested:{...qa.tally},
  privateImages:[...document.images].filter(img=>img.currentSrc&&/hentaila|hentai[.]tv/.test(img.currentSrc)).length
})
