;(()=>{
  const modal=document.querySelector('#operator')
  const title=modal.querySelector('h2')
  const content=modal.querySelector('.dialog-content')
  const notice=document.querySelector('#notice')
  const time=new Intl.DateTimeFormat('es-CO',{timeStyle:'medium',timeZone:'America/Bogota',hourCycle:'h23'})
  let busy=false,polling=false,auto=true,offline=false,epoch=0,synced=Date.now(),timer
  let alerts=false,lastSignals=new Set()
  const signalNames={
    feeds:'Publicación atrasada',monitor:'Monitor sin datos recientes',service:'Revisar servicios',
    errors:'Errores en la API',budget:'Presupuesto cerca del límite',exhausted:'Presupuesto agotado',
    forecast:'Revisar el gasto previsto',connection:'No se pudo actualizar el panel'
  }
  function sendAlerts(){
    if(!alerts)return
    const keys=new Set(all('[data-alert-key]').map(el=>el.dataset.alertKey).filter(key=>Object.hasOwn(signalNames,key)))
    if(offline)keys.add('connection')
    const fresh=[...keys].filter(key=>!lastSignals.has(key))
    lastSignals=keys
    if(!fresh.length)return
    try{
      const alert=new Notification('Neko Insights',{tag:'neko-monitor',body:fresh.map(key=>signalNames[key]).join(' · '),
        icon:'/assets/mark.svg'})
      alert.onclick=()=>{window.focus();alert.close()}
    }catch{alerts=false;notify('Este navegador no permite avisos. Las alertas seguirán en el panel.',true)}
  }
  async function toggleAlerts(){
    if(alerts){alerts=false;lastSignals.clear();notify('Avisos desactivados.')}
    else{
      try{alerts=await Notification.requestPermission()==='granted'}catch{alerts=false}
      if(alerts){
        notify('Recibirás avisos de nuevos problemas mientras esta pestaña siga abierta y en vivo.')
        sendAlerts()
      }else notify('El navegador no autorizó los avisos. Las alertas seguirán en el panel.',true)
    }
    paint()
  }
  const all=(selector,root=document)=>[...root.querySelectorAll(selector)]
  let nextCounts=0
  async function syncDownloads(){
    if(!auto||document.hidden||busy||modal.open||nextCounts>Date.now())return
    const at=Number(document.querySelector('#dashboard').dataset.downloads)
    if(at>Date.now()-900000)return
    nextCounts=Date.now()+300000
    try{
      const files=await publicSources.counts()
      if(!files||busy||modal.open||!auto||document.hidden)return
      const response=await request('/action',{action:'counts',files})
      if(response.ok)await poll()
    }catch{}
  }

  function notify(message,error=false){
    clearTimeout(timer)
    notice.classList.toggle('error',error)
    notice.hidden=false
    notice.querySelector('span').textContent=message
    if(!error&&!busy)timer=setTimeout(()=>notice.hidden=true,7500)
  }
  notice.querySelector('button').onclick=()=>notice.hidden=true

  function paint(){
    const bell=document.querySelector('[data-task=alerts]')
    bell.hidden=!('Notification' in window)
    bell.setAttribute('aria-pressed',String(alerts))
    bell.setAttribute('aria-label',alerts?'Desactivar avisos':'Activar avisos')
    bell.title=alerts?'Desactivar avisos':'Recibir avisos en este navegador mientras el panel esté abierto'
    const toggle=document.querySelector('[data-task=auto]')
    toggle.setAttribute('aria-pressed',String(auto))
    toggle.title=auto?'Pausar la actualización automática':'Reanudar la actualización automática'
    toggle.querySelector('b').textContent=!auto?'En pausa':offline?'Sin conexión':'En vivo'
    toggle.setAttribute('aria-label',toggle.querySelector('b').textContent+'. '+toggle.title)
    toggle.classList.toggle('offline',offline)
    document.querySelector('#sync-label').textContent=(offline?'Última lectura · ':auto?'Cada 20 s · ':'Última lectura · ')+time.format(synced)
    for(const b of all('[data-task]:not([data-task=auto])'))b.setAttribute('aria-disabled',String(busy))
  }

  function install(next,task){
    const old=document.querySelector('#dashboard')
    const anchor=all('section[id]',old).findLast(s=>s.getBoundingClientRect().top<=document.querySelector('header').offsetHeight+32)
    const top=anchor?.getBoundingClientRect().top
    const choices=all('.switch [aria-pressed=true]',old).map(b=>b.dataset.choice)
    const selected=document.activeElement
    const scope=selected.closest('section[id]')||old
    const focusKey=selected.matches('[data-task]')?'[data-task]':'a,button,summary,[tabindex]'
    const index=all(focusKey,scope).indexOf(selected)
    const key=scope.id
    // Keep interactive context within the same section when data moves.
    for(const group of all('section[id]',old)){
      const dest=next.querySelector('#'+group.id)
      if(!dest)continue
      for(const selector of ['details','.scroll','.chart']){
        const nodes=all(selector,dest)
        for(const [i,node] of all(selector,group).entries()){
          const other=nodes[i]
          if(!other)continue
          if(selector==='details')other.open=node.open
          else if(selector==='.scroll')other.dataset.scroll=node.scrollLeft
          else if(next.dataset.day===old.dataset.day){
            const bar=all('.bar',node).findIndex(b=>b.tabIndex===0)
            if(bar>=0)other.dataset.bar=bar
          }
        }
      }
    }
    old.replaceWith(next)
    initReport()
    for(const button of all('.switch button',next))if(choices.includes(button.dataset.choice))button.click()
    for(const chart of all('[data-bar]',next))all('.bar',chart)[Number(chart.dataset.bar)]?.click()
    for(const el of all('[data-scroll]',next))el.scrollLeft=Number(el.dataset.scroll)
    const probes=task==='sources'&&next.querySelector('#servicios .probes')?.closest('details')
    if(probes)probes.open=true
    if(index>=0){
      const dest=document.getElementById(key)
      const target=dest&&all(focusKey,dest)[index]
      if(target?.dataset.task===selected.dataset.task)target?.focus({preventScroll:true})
    }
    const replacement=anchor&&document.getElementById(anchor.id)
    if(replacement)window.scrollBy({top:replacement.getBoundingClientRect().top-top,behavior:'instant'})
    if(probes&&selected.dataset.task==='sources'){
      probes.querySelector('summary')?.focus({preventScroll:true})
      probes.scrollIntoView({block:'start',behavior:'instant'})
    }
    markSection()
  }

  async function request(url,data){
    // WebKit sends Origin: null for same-origin mode with no-referrer.
    // Pin the destination and keep the browser's default fetch mode so
    // the server can still require an exact Origin on every write.
    const target=new URL(url,location.origin)
    if(target.origin!==location.origin)throw Error('Invalid destination')
    const response=await fetch(target,{
      method:data?'POST':'GET',cache:'no-store',redirect:'error',
      headers:{'X-Neko-Console':'1',...(data?{'Content-Type':'application/json'}:{})},
      body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(data?60000:25000)
    })
    if(response.status===401){
      location.replace('/')
      throw Error()
    }
    return response
  }

  async function poll(task){
    if(!task&&(polling||busy||document.hidden&&(!alerts||Date.now()-synced<60000)||modal.open||!auto))return
    polling=true
    const ticket=++epoch
    try{
      const response=await request('/partial')
      if(!response.ok)throw Error()
      const doc=new DOMParser().parseFromString(await response.text(),'text/html')
      const next=doc.querySelector('#dashboard')
      if(!next?.querySelector('#sync-label')||next.querySelector('script,iframe,embed'))throw Error()
      if(ticket!==epoch||modal.open||(!task&&(document.hidden&&!alerts||!auto)))return
      install(next,task)
      synced=Date.now()
      offline=false
      sendAlerts()
      if(!task)void syncDownloads()
      return true
    }catch{
      if(ticket===epoch){offline=true;sendAlerts()}
      return false
    }finally{
      if(ticket===epoch){polling=false;paint()}
    }
  }

  async function execute(task,settings){
    if(busy)return
    busy=true
    epoch++
    polling=false
    paint()
    const data=task==='apply'?{action:'mika',settings}:['trends','calendar','both'].includes(task)?
      {action:'feeds',selection:task}:{action:task}
    const progress={logout:'Cerrando sesión…',mika:'Guardando los cambios…',community:'Revisando invitaciones…',sources:'Probando las fuentes desde el servidor…',
      checks:'Comprobando los servicios de Neko…',feeds:'Consultando los datos más recientes…',refresh:'Actualizando las cifras…'}
    notify(progress[data.action])
    let ok=false,message=''
    try{
      const logout=task==='logout'
      if(data.action==='feeds'){
        const bulletins=await publicSources.feeds(data.selection)
        if(bulletins)data.bulletins=bulletins
      }else if(data.action==='refresh'){
        const files=await publicSources.counts()
        if(files)data.files=files
      }
      const response=await request(logout?'/logout':'/action',logout?{}:data)
      if(logout&&response.ok){
        location.replace('/')
        return
      }
      const result=await response.json().catch(()=>null)
      ok=response.ok&&result?.ok===true
      message=result?.message||(response.status===409?'Hubo un conflicto. Revisa los valores actuales.':
        response.status===429?'Espera un momento antes de volver a intentarlo.':
        ok?'Acción completada.':'No se pudo completar la acción.')
    }catch{
      message='No se pudo confirmar el resultado. Revisa el historial antes de intentarlo de nuevo.'
    }
    if(task!=='logout'&&!await poll(task)){
      message+=' No se pudieron actualizar las cifras.'
      ok=false
    }
    busy=false
    paint()
    notify(message,!ok)
  }

  function open(task){
    const history=task==='history'
    const template=document.getElementById(history?'last-actions':'edit-limits')
    if(!template)return
    notice.hidden=true
    content.replaceChildren(template.content.cloneNode(true))
    title.textContent=history?'Historial de acciones':task==='limits'?'Límites de Mika':'Disponibilidad de Mika'
    if(!history)configure(task)
    modal.showModal()
    title.focus()
  }

  function configure(task){
    const form=content.querySelector('form')
    const review=content.querySelector('#review')
    const fields=all('input[type=number]',form)
    const paused=form.dataset.paused==='true'
    if(task==='pause'){
      form.querySelector('#limits-fields').hidden=true
      if(!paused){
        const active=form.querySelector('[value="0"][type=radio]')
        active.checked=false
        active.parentElement.hidden=true
      }
    }
    form.querySelector('[data-restore]').onclick=()=>fields.forEach(input=>input.value=input.max)
    const edit=()=>{
      form.hidden=false
      review.hidden=true
      title.focus()
    }
    review.querySelector('[data-edit]').onclick=edit
    form.onsubmit=event=>{
      event.preventDefault()
      const settings={revision:Number(form.dataset.revision),pauseMinutes:Number(form.elements.pauseMinutes.value)}
      const rows=review.querySelector('dl')
      rows.replaceChildren()
      function change(label,value){
        const row=document.createElement('div')
        row.append(document.createElement('dt'),document.createElement('dd'))
        row.firstChild.textContent=label
        row.lastChild.textContent=value
        rows.append(row)
      }
      for(const input of fields){
        const money=input.step==='0.01'
        const value=input.valueAsNumber
        settings[input.name]=Math.round(value*(money?100:1))
        if(value!==Number(input.defaultValue)){
          change(input.parentElement.firstChild.textContent,input.defaultValue+' → '+value.toFixed(money?2:0))
        }
      }
      if(paused||settings.pauseMinutes)change('IA en línea',settings.pauseMinutes?'Pausar '+settings.pauseMinutes+' min':'Reanudar ahora')
      const warning=form.querySelector('.warning-line')
      warning.textContent=rows.children.length?'':'No has realizado cambios.'
      if(!rows.children.length)return
      review.querySelector('.warning-line').textContent=fields.some(f=>f.valueAsNumber===0)?
        'Un límite en cero impide las consultas en línea para ese grupo o presupuesto.':''
      form.hidden=true
      review.hidden=false
      title.focus()
      review.querySelector('[data-task=apply]').onclick=()=>{
        modal.close()
        execute('apply',settings)
      }
    }
  }

  document.addEventListener('click',event=>{
    if(event.target.closest('[data-close]'))return modal.close()
    const task=event.target.closest('[data-task]')?.dataset.task
    if(!task||task==='apply')return
    if(task==='auto'){
      auto=!auto
      paint()
      if(auto)poll()
    }else if(!busy){
      if(task==='alerts')toggleAlerts()
      else if(['history','limits','pause'].includes(task))open(task)
      else if(['sources','refresh','checks','both','trends','calendar','logout','community'].includes(task))execute(task)
    }
  })
  modal.onclose=()=>{if(!modal.open)content.replaceChildren()}
  document.addEventListener('visibilitychange',()=>poll())
  window.addEventListener('pageshow',event=>{if(event.persisted)poll()})
  setInterval(()=>poll(),20000)
  paint()
  void syncDownloads()
})()
