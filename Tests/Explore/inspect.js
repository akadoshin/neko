const {all}=qa
const root=d('.discovery')
const box=el=>el.getBoundingClientRect()
const visible=el=>el&&box(el).width>1&&box(el).height>1
const controls=all('.discovery button,.discovery input,.discovery select').filter(visible)
const clipped=controls.filter(el=>box(el).left<-2||box(el).right>innerWidth+2).map(el=>el.className)
const rows=root?.local||[]
const hits=all('.discovery .grid .hit').filter(x=>!['ht','hl'].includes(x.dataset.source))
const labels=s=>all(s).filter(visible).map(x=>x.innerText.trim())
const finite=n=>Number.isFinite(+n)&&+n>0
const genres=(item,label)=>Array.isArray(item.genres)&&item.genres.includes(label)
const bad={
  all:rows.filter(x=>!genres(x,'Acción')||!genres(x,'Fantasía')).length,
  any:rows.filter(x=>!genres(x,'Acción')&&!genres(x,'Fantasía')).length,
  romance:rows.filter(x=>genres(x,'Romance')).length,
  fantasy:rows.filter(x=>!genres(x,'Fantasía')).length,
  dates:rows.filter(x=>!finite(x.year)||x.year<2010||x.year>2025).length,
  episodes:rows.filter(x=>!finite(x.total)||x.total>26).length,
  studio:rows.filter(r=>!String(r.studio).toLowerCase().includes('madho')).length,
  theme:rows.filter(r=>!r.themes?.includes('Magia')).length,
  rating:rows.filter(r=>!(r.reception?.score>=7&&r.reception.score<=10)).length,
  order:rows.filter((r,i)=>i&&r.reception?.score>rows[i-1].reception?.score).length,
  duplicate:rows.length-new Set(rows.map(row=>(row.source||'jk')+'/'+row.slug)).size
}
const count=d('.ne-count')?.innerText?.trim()||''
const heading=d('.catalog h1')
const key=el=>el.closest('.tile')?.dataset.index
const metric=el=>el.querySelector('.frame .ne-metric[data-kind="rating"]')
const onScreen=el=>visible(el)&&box(el).top>=65&&box(el).bottom<=innerHeight+1&&
  +getComputedStyle(el).opacity>.9&&getComputedStyle(el).visibility==='visible'
const validScore=hit=>{
  const expected=rows[+key(hit)]?.reception?.score
  const label=metric(hit)?.innerText.match(/\d{1,2},\d{2}/)?.[0]
  return label&&finite(expected)&&Math.abs(Number(label.replace(',','.'))-expected)<=.005001
}
const scoreBadges=hits.filter(validScore).length
const caption=hits[0]?.querySelector('.poster-caption')
const visibleScore=!!hits[0]&&!!validScore(hits[0])&&(onScreen(metric(hits[0]))||
  (onScreen(caption)&&caption.querySelector('.poster-why')?.innerText.includes('/10')))
const first=hits.find(el=>box(el).bottom>90&&box(el).top<innerHeight)
return JSON.stringify({
  ideaVisible:!!(d('.ne-idea')&&visible(d('.ne-idea'))&&box(d('.ne-idea')).bottom<=innerHeight-2),
  count:rows.length,label:count,visibleScore:!!visibleScore,scoreBadges,
  watched:rows.filter(x=>x.slug==='sousou-no-frieren').length,
  types:[...new Set(rows.map(x=>x.type))].filter(Boolean),
  sources:[...new Set(rows.map(x=>x.source||'jk'))],
  query:d('.ne-query')?.value||'',saved:labels('.ne-saved'),chips:labels('.ne-chip'),
  preview:labels('.ne-preview'),errorHint:labels('.ne-preview.error'),
  reasons:labels('.grid .poster-why').slice(0,8),
  match:labels('.ne-match'),panel:!!qa.open(),engine:root?.dataset.ai||'',
  bad,hits:hits.slice(0,16).map(el=>el.dataset.slug),
  loaded:hits.length,first:first&&key(first),scrollTop:d('#main').scrollTop,
  images:hits.filter(x=>x.closest('.tile')?.querySelector('img')?.naturalWidth).length,
  heading:heading?.innerText||'',explanation:labels('.status,.ne-empty,[role="status"]').slice(0,3),
  privateImages:[...document.images].filter(x=>x.currentSrc&&/hentaila|hentai[.]tv/.test(x.currentSrc)).length,
  noLabel:controls.filter(x=>!(x.getAttribute('aria-label')||x.getAttribute('aria-labelledby')||x.innerText.trim()||x.title||x.placeholder||x.labels?.length)).map(x=>x.className),
  clipped,width:innerWidth,height:innerHeight,overflow:Math.max(0,d('#main').scrollWidth-d('#main').clientWidth)
})
