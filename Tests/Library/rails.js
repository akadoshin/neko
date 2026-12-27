const q=(s,d=document)=>d.querySelector(s)
const qa=(s,d=document)=>[...d.querySelectorAll(s)]
const delay=(ms=90)=>new Promise(r=>setTimeout(r,ms))
const lines=[]
const check=(label,ok,info='')=>lines.push((ok?'OK ':'FALLO ')+label+' '+info)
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
  check('Inicio acota las tarjetas montadas',count<40&&size===558,count+'/'+size)
  check('Inicio no solicita imágenes fuera de la zona próxima',!requests.some(u=>/^(recent|donghua|ovas|top)-/.test(u)),requests.length)
  const stage=async s=>{
    await inView(s)
    let max=0
    for(const i of [60,8,105,27,75]){
      s.scrollLeft=xOf(s,i)
      // Las notificaciones de scroll e intersección se procesan en distintos fotogramas.
      const end=performance.now()+600
      do {
        await delay(20)
      }while(performance.now()<end&&!q('.frame img',s.children[i]))
      const mounted=qa('.tile',s).length
      max=Math.max(max,mounted)
      const n=s.children[i]
      if(Math.abs(s.scrollLeft-xOf(s,i))>1.5||!n.matches('.tile')||!q('.frame img',n)){
        throw Error('Desplazamiento inestable en '+i+' '+s.scrollLeft+'/'+xOf(s,i)+' '+n.outerHTML.substring(0,180))
      }
    }
    check('Conserva los límites al saltar en '+s.parentNode.className,max<18,max)
  }
  await stage(row('issue-latest'))
  const r=row('issue-latest')
  const target=r.hitAt(75)
  target.focus({preventScroll:true})
  move('ArrowRight')
  check('Flecha derecha sobre una tarjeta lejana',index()===76,index())
  move('ArrowDown')
  check('Acciones de la tarjeta alcanzables',document.activeElement.matches('.save'))
  move('Escape')
  move('End')
  await delay()
  check('Fin llega a la última tarjeta',index()===119&&r.scrollWidth-r.clientWidth-r.scrollLeft<2,index()+' '+r.scrollLeft)
  move('Home')
  await delay()
  check('Inicio vuelve a la primera tarjeta',index()===0&&r.scrollLeft<2,index()+' '+r.scrollLeft)
  move('ArrowRight')
  move('ArrowLeft')
  check('Flecha izquierda en el primer grupo',index()===0,index())
  q('.issue-latest .rail-next').click()
  await delay()
  check('Avanza por grupos',r.scrollLeft>r.clientWidth/2,r.scrollLeft)
  q('.issue-latest .rail-prev').click()
  await delay()
  check('Regresa por grupos',r.scrollLeft<2,r.scrollLeft)
  await stage(row('issue-recent'))
  await stage(row('issue-ovas'))
  await stage(row('issue-donghua'))
  check('Dimensiones estables con y sin tarjetas',JSON.stringify(before)===JSON.stringify(shape()),JSON.stringify(shape()))
  const active=row('issue-donghua')
  const snapshot=()=>JSON.stringify({h:main.scrollHeight,y:main.scrollTop,rows:q('.rows').offsetTop,heads:qa('.rail').map(el=>[el.offsetTop,el.offsetHeight]),hero:q('.billboard').offsetHeight})
  const original=snapshot()
  check('La altura total se conserva al restaurar carruseles',main.scrollHeight===initialHeight,main.scrollHeight)
  const position=[main.scrollTop,active.scrollLeft]
  nekoCommand('saved')
  await delay()
  nekoCommand('back')
  await delay(5)
  check('La geometría coincide al volver',original===snapshot(),snapshot())
  await delay(180)
  check('El diseño sigue estable tras el observador',original===snapshot(),snapshot())
  const after=[main.scrollTop,row('issue-donghua').scrollLeft]
  check('Volver conserva los dos desplazamientos',position.every((n,i)=>Math.abs(n-after[i])<2),position+' '+after)
  check('Volver materializa de inmediato el destino',!!q('.frame img',row('issue-donghua').children[75]))
  const prior=row('resumeZone')
  await inView(prior)
  prior.scrollLeft=xOf(prior,42)
  await delay()
  const old=prior.scrollLeft
  const remove=q('[aria-label="Quitar de Seguir viendo"]',prior.children[42])
  remove.focus({preventScroll:true})
  remove.click()
  await delay(120)
  const fresh=row('resumeZone')
  check('Se conserva el elemento con foco al quitar un episodio lejano',index()===42&&q('.hit',fresh.children[42])?.dataset.slug==='history-43',index()+' '+q('.hit',fresh.children[42])?.dataset.slug)
  check('Se conserva el desplazamiento al reconstruir la fila',Math.abs(fresh.scrollLeft-old)<2,fresh.scrollLeft+'/'+old)
  check('Sin errores de ejecución',!errors.length,errors.join(','))
 }catch(e){lines.push('FALLO '+String(e)+' '+e.stack.split('\n')[0])}
 lines.push(await newsChecks())
 return lines.join('\n')
}
