const wait=ms=>new Promise(r=>setTimeout(r,ms))
if(!d('.nh-shelf'))return JSON.stringify({shelf:false})
const results={shelf:true}
if(d('.nh-scope:nth-child(2)')){
  const label=d('.nh-scope:nth-child(2)').textContent
  const name=d('.nh-scope').textContent
  d('.nh-scope:nth-child(2)').click()
  await wait(65)
  results.focus=d('.nh-scope[aria-pressed=true]')?.textContent===label
  results.keyboardFocus=document.activeElement===d('.nh-scope[aria-pressed=true]')
  d('.nh-scope').click()
  await wait(130)
  results.restore=d('.nh-scope[aria-pressed=true]')?.textContent===name
}
for(const key of ['dislikes','likes']){
  const title=()=>d('.slide:not(.out) .hero-title').getAttribute('aria-label')
  const old=title()
  const vote=d('.slide:not(.out) .nh-feedback[data-vote="'+key+'"]')
  results[key+'Button']=!!vote
  if(!vote)continue
  vote.click()
  await wait(65)
  results[key+'Applied']=old!==title()
  d('.nh-adjust').click()
  await wait(55)
  const find=()=>[...document.querySelectorAll('.ns-data[data-key="'+key+'"] .ns-data-row')].find(r=>r.querySelector('.ns-title').textContent===old)
  const row=find()
  results[key+'Recorded']=!!row
  if(row){
    row.closest('details').open=true
    row.querySelector('.ns-icon').click()
    results[key+'Undo']=!find()
  }
  d('.ns-dismiss')?.click()
  await wait(95)
}
const rail=d('.nh-shelf')
const first=d('.nh-shelf .strip .hit')
const slide=()=>d('.slide:not(.out)').dataset.slug
if(d('.positions button:nth-child(2)')){
  const before=slide()
  d('.positions button:nth-child(2)').click()
  results.next=slide()!==before
  d('.positions button:first-child').click()
  results.previous=slide()===before
}
const main=d('#main')
main.scrollTo({top:rail.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop-92,behavior:'instant'})
await wait(300)
if(first&&rail.querySelector('.strip').children.length>1){
  first.focus({preventScroll:true})
  first.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))
  results.nextCard=document.activeElement.closest('.tile')?.dataset.railIndex==='1'
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}))
  results.firstCard=document.activeElement===first
  first.blur()
}
await wait(450)
results.visible=rail.getBoundingClientRect().top>=0&&rail.getBoundingClientRect().top<innerHeight
results.loaded=rail.querySelectorAll('.tile img.shown').length
return JSON.stringify(results)
