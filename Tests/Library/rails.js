const q=(s,d=document)=>d.querySelector(s)
const qa=(s,d=document)=>[...d.querySelectorAll(s)]
const delay=(ms=90)=>new Promise(r=>setTimeout(r,ms))
const lines=[]
const check=(label,ok,info='')=>lines.push((ok?'OK ':'FAIL ')+label+' '+info)
const index=()=>Number(document.activeElement?.closest('[data-rail-index]')?.dataset.railIndex)
const move=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
async function runAll(){
 try{
  const main=q('#main')
  const row=name=>q('.'+name+' .strip')
  const count=qa('.strip .tile').length, size=qa('.strip>*').length
  const shape=()=>qa('.strip').map(s=>[s.scrollWidth,s.offsetHeight])
  const before=shape(),initialHeight=main.scrollHeight
  const inView=async s=>{main.scrollTop+=s.getBoundingClientRect().top-125;await delay(140)}
  const xOf=(s,i)=>s.children[i].offsetLeft-s.firstElementChild.offsetLeft
  const scrollToCard=async(s,i)=>{
    s.scrollLeft=xOf(s,i)
    // Scroll and intersection notifications can land in different frames.
    const end=performance.now()+600
    do {
      await delay(20)
    }while(performance.now()<end&&!q('.frame img',s.children[i]))
    const n=s.children[i]
    if(Math.abs(s.scrollLeft-xOf(s,i))>1.5||!n.matches('.tile')||!q('.frame img',n)){
      throw Error('Unstable scrolling in '+i+' '+s.scrollLeft+'/'+xOf(s,i)+' '+n.outerHTML.substring(0,180))
    }
  }
  check('Home bounds mounted card count',count<40&&size===558,count+'/'+size)
  check('Home avoids loading distant images',!requests.some(u=>/^(recent|donghua|ovas|top)-/.test(u)),requests.length)
  const stage=async s=>{
    await inView(s)
    let max=0
    for(const i of [60,8,105,27,75]){
      await scrollToCard(s,i)
      const mounted=qa('.tile',s).length
      max=Math.max(max,mounted)
    }
    check('Maintain limits when jumping in '+s.parentNode.className,max<18,max)
  }
  await stage(row('issue-latest'))
  const r=row('issue-latest')
  const target=r.hitAt(75)
  target.focus({preventScroll:true})
  move('ArrowRight')
  check('Right arrow on distant card',index()===76,index())
  move('ArrowDown')
  check('Card actions are reachable',document.activeElement.matches('.save'))
  move('Escape')
  move('End')
  await delay()
  check('End reaches the last card',index()===119&&r.scrollWidth-r.clientWidth-r.scrollLeft<2,index()+' '+r.scrollLeft)
  move('Home')
  await delay()
  check('Home returns to the first card',index()===0&&r.scrollLeft<2,index()+' '+r.scrollLeft)
  move('ArrowRight')
  move('ArrowLeft')
  check('Left arrow in first group',index()===0,index())
  q('.issue-latest .rail-next').click()
  await delay()
  check('Advance by group',r.scrollLeft>r.clientWidth/2,r.scrollLeft)
  q('.issue-latest .rail-prev').click()
  await delay()
  check('Return by group',r.scrollLeft<2,r.scrollLeft)
  await stage(row('issue-recent'))
  await stage(row('issue-ovas'))
  await stage(row('issue-donghua'))
  check('Stable dimensions with and without cards',JSON.stringify(before)===JSON.stringify(shape()),JSON.stringify(shape()))
  const active=row('issue-donghua')
  const snapshot=()=>JSON.stringify({h:main.scrollHeight,y:main.scrollTop,rows:q('.rows').offsetTop,heads:qa('.rail').map(el=>[el.offsetTop,el.offsetHeight]),hero:q('.billboard').offsetHeight})
  const original=snapshot()
  check('Restoring carousels preserves total height',main.scrollHeight===initialHeight,main.scrollHeight)
  const position=[main.scrollTop,active.scrollLeft]
  nekoCommand('saved')
  await delay()
  nekoCommand('back')
  await delay(5)
  check('Geometry matches on return',original===snapshot(),snapshot())
  await delay(180)
  check('Layout remains stable after observer',original===snapshot(),snapshot())
  const after=[main.scrollTop,row('issue-donghua').scrollLeft]
  check('Back retains both scroll offsets',position.every((n,i)=>Math.abs(n-after[i])<2),position+' '+after)
  check('Back mounts the destination immediately',!!q('.frame img',row('issue-donghua').children[75]))
  const prior=row('resumeZone')
  await inView(prior)
  await scrollToCard(prior,42)
  const old=prior.scrollLeft
  const remove=q('[aria-label="Quitar de Seguir viendo"]',prior.children[42])
  remove.focus({preventScroll:true})
  remove.click()
  await delay(120)
  const fresh=row('resumeZone')
  check('Removing a distant episode preserves focus',index()===42&&q('.hit',fresh.children[42])?.dataset.slug==='history-43',index()+' '+q('.hit',fresh.children[42])?.dataset.slug)
  check('Rebuilding the row preserves scrolling',Math.abs(fresh.scrollLeft-old)<2,fresh.scrollLeft+'/'+old)
  const undo=q('#notice.visible button')
  check('Removing an episode offers Undo',undo?.textContent==='Deshacer',undo?.textContent)
  undo?.click()
  await delay(120)
  const restored=row('resumeZone')
  check('Undo restores the exact episode and keyboard focus',index()===42&&q('.hit',restored.children[42])?.dataset.slug==='history-42',index())
  check('Undo preserves horizontal scroll',Math.abs(restored.scrollLeft-old)<2,restored.scrollLeft+'/'+old)
  check('No runtime errors',!errors.length,errors.join(','))
 }catch(e){lines.push('FAIL '+String(e)+' '+e.stack.split('\n')[0])}
 lines.push(await newsChecks())
 return lines.join('\n')
}
