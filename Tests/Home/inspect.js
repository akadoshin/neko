const root=d('.homepage')
const all=(s,el=root)=>[...el.querySelectorAll(s)]
const text=el=>el?.textContent.trim()||''
const slide=root.querySelector('.slide:not(.out)')
const title=slide.querySelector('.hero-title')
const box=el=>el.getBoundingClientRect()
const rect=el=>el?['left','top','right','bottom'].map(k=>Math.round(box(el)[k])):[]
const rails=all('.rail').map(row=>{
  const strip=row.querySelector('.strip')
  const mounted=all('.tile',strip).sort((a,b)=>+a.dataset.railIndex-+b.dataset.railIndex)
  return {
    label:row.getAttribute('aria-label'),kind:row.className,total:strip.children.length,
    loaded:mounted.length,
    cards:mounted.filter(t=>t.querySelector('.hit')?.dataset.source!=='hl'&&t.querySelector('.hit')?.dataset.source!=='ht')
      .map(t=>({index:+t.dataset.railIndex,title:text(t.querySelector('.tile-name')),slug:t.querySelector('.hit').dataset.slug,why:text(t.querySelector('.poster-why'))}))
  }
})
const controls=all('.slide:not(.out) .actions button,.nh-adjust,.nh-refresh,.nh-scope,.nh-step,.nh-why,.rail-head button')
const clipped=controls.filter(el=>{
  if(box(el).width<1)return false
  const index=el.closest('.nh-index.overflows')
  if(index&&el.matches('.nh-scope')){
    const strip=index.querySelector('.nh-lenses')
    if(box(strip).left<0||box(strip).right>innerWidth||box(el).width>box(strip).width)return true
    if(box(el).left<box(strip).left-1)return !index.querySelector('.nh-step:first-child:enabled')
    if(box(el).right>box(strip).right+1)return !index.querySelector('.nh-step:last-child:enabled')
  }
  return box(el).left<-2||box(el).right>innerWidth+2
}).map(el=>el.className)
const overlap=(el,other)=>el&&other&&box(el).right>box(other).left&&box(el).left<box(other).right&&box(el).bottom>box(other).top&&box(el).top<box(other).bottom
const actions=slide.querySelector('.actions')
const controlsRow=d('.nh-controls')
const first=root.querySelector('.rail .rail-head')
const scene=slide.querySelector('.hero-art .scene img')
const fit=scene&&getComputedStyle(scene).objectFit
const sceneType=scene?.naturalWidth>0&&scene.naturalWidth>scene.naturalHeight*1.26?'landscape':
  scene?.naturalWidth>0&&scene.naturalHeight>scene.naturalWidth&&fit==='contain'&&scene.classList.contains('nh-upright')?'portrait':'missing'
return JSON.stringify({
  sceneType,fit,engine:root.dataset.engine||'legacy',hero:title.getAttribute('aria-label'),slug:slide.dataset.slug,
  meta:all('.meta span',slide).map(text).join(' · '),why:text(slide.querySelector('.nh-why span')),origin:slide.querySelector('.nh-why')?.title||'',
  movie:/película/i.test(text(slide.querySelector(".actions .white"))),hidden:document.hidden,scope:text(root.querySelector('.nh-scope[aria-pressed=true]')),choices:all('.nh-scope').map(text),art:all('.hero-art img',slide).map(x=>[x.naturalWidth,x.naturalHeight,x.parentElement.className]),images:all('.hero-art img',slide).map(x=>x.naturalWidth),
  slides:all('.positions button').map(x=>x.getAttribute('aria-label')),
  actions:rect(actions),controls:rect(controlsRow),first:rect(first),overlap:!!(overlap(actions,first)||overlap(actions,controlsRow)),
  privateImages:[...document.images].filter(x=>x.currentSrc&&/hentaila|hentai[.]tv/.test(x.currentSrc)).length,
  noLabel:all('button').filter(x=>!(x.getAttribute('aria-label')||x.innerText.trim()||x.title)).length,
  clipped,width:innerWidth,height:innerHeight,overflow:Math.max(0,d('#main').scrollWidth-d('#main').clientWidth),
  rails
})
