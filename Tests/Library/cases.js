const q=s=>document.querySelector(s)
const click=s=>{
  const node=q(s)
  if(!node)throw Error('No se encontró '+s)
  node.click()
}
const press=(s,key)=>q(s).dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
const entered=(s,v)=>{
  q(s).value=v
  q(s).dispatchEvent(new Event('input'))
  press(s,'Enter')
}
const submit=v=>{nekoCommand('search');entered('#query',v)}
const lines=[]
const check=(label,value,expected)=>{
  const match=JSON.stringify(value)===JSON.stringify(expected)
  lines.push((match?'OK ':'FALLO ')+label+(match?'':' · recibido '+JSON.stringify(value)+' · esperado '+JSON.stringify(expected)))
}
const stored=()=>JSON.parse(messages.filter(m=>['persist','clearProgress'].includes(m.action)).at(-1)?.value||'{}')
const wait=()=>new Promise(resolve=>setTimeout(resolve,30))
const officialVisits=()=>messages.filter(m=>['provider','watchProvider','searchCrunchyroll'].includes(m.action)).map(m=>[m.action,m.value])
const snapshots=()=>{
  const {saved,history}=stored()
  return {saved,history}
}
const cardIds=selector=>[...document.querySelectorAll(selector+' .hit')].map(b=>b.dataset.source+':'+b.dataset.slug)
const detailButtonsFit=()=>{
  const box=q('.sheet').getBoundingClientRect()
  const buttons=[...document.querySelectorAll('.sheet .detail-copy .actions button')]
  return buttons.length>1&&buttons.every(b=>{
    const r=b.getBoundingClientRect()
    return !!b.getAttribute('aria-label')&&r.width>0&&r.height>0&&r.left>=box.left&&r.right<=box.right&&
      r.top>=0&&r.bottom<=innerHeight&&b.scrollWidth<=b.clientWidth+1
  })
}
const changeCountry=async code=>{
  const field=q('select.roll-region')
  field.value=code
  field.dispatchEvent(new Event('change',{bubbles:true}))
  await wait()
}
const officialCard='.grid .hit[data-source=official]'
const chooseRemote=async()=>{
  submit(remoteTitle)
  await wait()
  click('.results .platform-search')
  await wait()
}
function checkDownload(control){
  let requests=0
  const listener=()=>requests++
  window.addEventListener('neko-download',listener)
  try{nekoCommand('download')}finally{window.removeEventListener('neko-download',listener)}
  check('El comando Descargar solicita el fichero del reproductor activo una vez',requests,1)
  const url='https://cdn.example.com/video.mp4?sig=SOLO_DESCARGA'
  const start=messages.length
  control.download({reason:'direct',url,height:1080,expectedSeconds:1331.5,cookie:'NO_COPIAR',headers:{Authorization:'NO_COPIAR'}})
  const direct=messages.at(-1)
  check('Contrastar la duración del archivo al terminar la transferencia',direct.value.expectedSeconds,1331.5)
  check('Solo el puente de descarga recibe la URL directa y la identificación del episodio',
    [direct.action,direct.value.source,direct.value.slug,direct.value.number,direct.value.height,direct.value.url===url,direct.value.hidden],
    ['download','jk','tercera','3',1080,true,false])
  for(const reason of ['protected','format','waiting','proxy']){
    control.download({reason,url})
    const {action,value}=messages.at(-1)
    check('Una descarga no disponible omite la URL · '+reason,[action,value.reason,value.url],['download',reason,''])
  }
  control.download({reason:'library',url})
  check('El reproductor abre la biblioteca cuando el fichero ya está guardado',messages.at(-1).action,'downloads')
  check('El puente descarta cabeceras y credenciales ajenas al enlace y no registra su firma',
    [JSON.stringify(messages.slice(start)).includes('NO_COPIAR'),JSON.stringify(messages.slice(start+1)).includes('SOLO_DESCARGA'),
      JSON.stringify(stored()).includes('SOLO_DESCARGA')],[false,false,false])
}

async function checkOffline(){
  const uuid=n=>'5ed30eb0-a6e6-42d2-8447-'+String(n).padStart(12,'0')
  const episode=(n,source='jk',slug='tercera',id=n)=>({
    id:uuid(id),source,slug,number:String(n),title:slug,isAdult:source==='hl',presentation:'series',seconds:52,duration:600
  })
  const own={...episode(1,'local','mi-video',11),title:'Título privado',presentation:'single'}
  const third=episode(3),fourth=episode(4),other=episode(2,'hl','tercera',12)
  const copies=[third,fourth,episode(6),other,episode(2,'jk','otra-serie',22),own]
    .map(({id,source,slug,number,presentation})=>({id,source,slug,number,presentation}))
  const packet=(item,id,ext='mp4')=>({kind:'play',item,url:'neko-media://video/'+uuid(100+id)+'.'+ext,lease:uuid(200+id)})
  const start=messages.length
  const calls=[],restore=[]
  for(const [obj,names] of [[NekoPlan,['warm','open']],[Catalog,['series','episode','episodes','openIndexed','editions','alternatives']]]){
    for(const name of names){
      const original=obj[name]
      restore.push(()=>{obj[name]=original})
      obj[name]=(...args)=>{calls.push(name);return original.apply(obj,args)}
    }
  }
  try{
    nekoCommand('download')
    check('Fuera del reproductor, el comando Descargar abre la biblioteca',messages.at(-1).action,'downloads')
    const video=packet(own,1,'mov')
    nekoOffline(video)
    check('Sin índice no se reproduce un vídeo recibido por el puente',!!played,false)
    nekoOffline({kind:'index',items:copies,prefer:true})
    for(const url of ['file:///tmp/archivo.mp4','https://cdn.example.com/p.mp4',video.url+'?token=otro',video.url+'.m3u8'])
      nekoOffline({...video,url})
    for(const patch of [{number:'2'},{slug:'otro'},{source:'jk'},{id:uuid(999)}])
      nekoOffline({...video,item:{...own,...patch}})
    check('El reproductor rechaza rutas ajenas y metadatos que no coinciden con el índice',!!played,false)
    click('.resumeZone .hit[data-slug=tercera]')
    check('Preferir descargas dirige Seguir viendo al ID local, sin abrir una transmisión',
      [!!played,messages.at(-1).action,messages.at(-1).value],[false,'localPlay',{id:third.id,restart:false}])
    nekoOffline(packet(third,2))
    const {item,api}=played
    check('Se reanuda la copia en la última posición del perfil con el siguiente episodio contiguo',
      [item.source,item.number,item.prev,item.next,api.resume(),api.offlineURL===packet(third,2).url],
      ['jk','3','','4',331,true])
    check('El modo sin conexión no activa reserva, cambio de servidor ni precarga remota',
      [api.prepare('4',true),api.park({},331),!!api.fallback,api.art],[false,false,false,''])
    api.progress(item,331,600)
    const previous=snapshots()
    const mark=previous.history.find(row=>row.slug==='tercera'&&row.number==='3')
    check('Una copia actualiza el historial sin guardar el identificador local ni su URL',
      [mark?.source,mark?.seconds,JSON.stringify(mark).includes(third.id),JSON.stringify(mark).includes('neko-media:')],
      ['jk',331,false,false])
    api.play({number:'4'})
    check('Siguiente solicita la copia exacta',[messages.at(-1).action,messages.at(-1).value],['localPlay',{id:fourth.id,restart:false}])
    nekoOffline(packet(fourth,3,'m4v'))
    check('Se conserva el punto local si el episodio ya no figura en el historial',played.api.resume(),fourth.seconds)
    check('Los huecos y episodios de otra serie o fuente no se ofrecen como vecinos',[played.item.prev,played.item.next],['3',''])
    played.api.play({number:'5'})
    check('Un episodio ausente abre la biblioteca sin cargar vídeo externo',messages.at(-1).action,'downloads')
    nekoOffline({...packet(other,4),restart:true})
    played.api.pulse({seconds:0,mode:'media'})
    check('Una copia privada conserva su fuente y oculta su título en el panel',
      [played.item.source,messages.at(-1).value.privateVideo,messages.at(-1).value.title],['hl',true,'Vídeo privado'])
    nekoOffline(video)
    check('La importación conserva el origen local y su propio progreso',
      [played.item.source,played.item.prev,played.item.next,played.api.resume()],['local','','',52])
    played.api.pulse({seconds:65,mode:'media'})
    check('Los vídeos importados no exponen el nombre del archivo',
      [messages.at(-1).value.privateVideo,messages.at(-1).value.title,messages.at(-1).value.label],[true,'Vídeo privado',''])
    nekoCommand('save')
    played.api.progress(played.item,65,600)
    check('El progreso de la importación se asocia a la sesión local',
      [messages.at(-1).action,messages.at(-1).value],['localProgress',{id:own.id,seconds:65,lease:video.lease}])
    played.api.download({reason:'direct',url:video.url})
    check('Guardar una copia abierta lleva a Descargas sin duplicar el archivo',messages.at(-1).action,'downloads')
    nekoOffline({...packet(own,5),restart:true})
    check('Reiniciar la importación ignora el tiempo guardado',played.api.resume(),0)
    check('La reproducción local no consulta el plan ni los catálogos',calls,[])
    nekoCommand('back')
    check('Cada cambio y la salida cierran una sola vez su sesión',
      messages.slice(start).filter(m=>m.action==='localClosed').map(m=>m.value),[2,3,4,1,5].map(n=>uuid(200+n)))
    check('Al salir se devuelve el control a la biblioteca',[!!played,document.body.classList.contains('watching')],[false,false])
    check('Los archivos propios no alteran marcadores ni historial de series',snapshots(),previous)
    check('No quedan URLs de reproducción ni permisos temporales en el perfil',
      /neko-media:|5ed30eb0-a6e6-42d2-8447-00000000020|Título privado|SOLO_DESCARGA/.test(JSON.stringify(stored())),false)
  }finally{
    for(const reset of restore)reset()
    if(played)nekoCommand('back')
    nekoOffline({kind:'index',items:[],prefer:false})
    await wait()
  }
}

async function checkDuoPlayer(control){
  const synced=[],reactions=[]
  const onSync=e=>synced.push(e.detail),onReaction=e=>reactions.push(e.detail)
  const room={kind:'room',paired:true,holding:true,ticket:'abc'}
  const sync={kind:'sync',identity:'jk/tercera/3',seconds:91.5,speed:1.25,paused:false,force:true}
  const reaction={kind:'reaction',value:'heart'}
  const action={type:'seek',seconds:126,speed:1.25,paused:true}
  window.addEventListener('neko-sync',onSync)
  window.addEventListener('neko-duo-reaction',onReaction)
  try{
    control.duo()
    check('Ver juntos solicita el panel nativo',messages.at(-1).action,'duo')
    await nekoDuo(room)
    check('La sesión sincronizada suspende el avance sin cambiar la preferencia',
      [document.body.classList.contains('neko-duo'),control.autoplay(),stored().autoNext],[true,false,true])
    control.duoAction(action)
    check('La acción del reproductor conserva el tiempo y la velocidad',
      [messages.at(-1).action,messages.at(-1).value],['duoAction',action])
    for(const identity of ['jk/tercera/2','jk/otra/3','av/tercera/3',''])await nekoDuo({...sync,identity})
    check('Otra fuente, serie o episodio no puede mover el reloj del vídeo',synced,[])
    await nekoDuo(sync)
    check('Solo el episodio actual recibe los cuatro campos de sincronización',
      synced.map(({seconds,speed,paused,force})=>[seconds,speed,paused,force]),[[91.5,1.25,false,true]])
    await nekoDuo({kind:'reaction',value:'desconocida'})
    await nekoDuo(reaction)
    check('Una reacción permitida llega una vez al vídeo',reactions,['heart'])
    await nekoDuo({...room,holding:false})
    await nekoDuo(sync)
    check('Una sala sin sincronización no controla el avance ni la posición',[control.autoplay(),synced.length],[true,1])
    await nekoDuo({kind:'room',paired:false})
    await nekoDuo(sync)
    await nekoDuo(reaction)
    check('Salir desactiva la sala y descarta reacciones y ajustes pendientes',
      [document.body.classList.contains('neko-duo'),control.autoplay(),synced.length,reactions.length],[false,true,1,1])
  }finally{
    window.removeEventListener('neko-sync',onSync)
    window.removeEventListener('neko-duo-reaction',onReaction)
    await nekoDuo({kind:'room',paired:false})
  }
}
async function checkDuoInvitations(){
  const room={kind:'room',paired:true,holding:true,ticket:'abc'}
  const open={kind:'open',ticket:'abc',source:'jk',slug:'duo-prueba',number:'3'}
  const visits=officialVisits(),requests=[],series=Catalog.series,hosts=globalThis.nekoHosts
  const adapters=new Map(['av','tio'].map(key=>[key,Catalog.adapters.get(key)]))
  let resolvePending
  Catalog.series=async(slug,source)=>{
    requests.push([slug,source])
    if(slug==='duo-pendiente')return new Promise(resolve=>{resolvePending=resolve})
    if(slug==='duo-privado')return {...fake(slug,source),isAdult:true}
    if(slug==='duo-genero')return {...fake(slug,source),genres:['Adultos']}
    if(slug==='duo-incorrecto')return fake('otra',source)
    return series(slug,source)
  }
  try{
    await nekoDuo(open)
    await nekoDuo(room)
    for(const change of [
      {ticket:'vencido'},{ticket:''},{source:'official'},{source:'yt'},{source:'hl'},{source:'ht'},
      {slug:'https://video.invalid/e/3'},{slug:'../otra'},{slug:'..'},{slug:'a'.repeat(181)},
      {number:'3?url=https://video.invalid'},{number:'-3'},{number:'1234567'},{number:'1.1234'},{number:3}
    ])await nekoDuo({...open,...change})
    check('La sala descarta códigos vencidos, fuentes ajenas y rutas inválidas antes de consultar el catálogo',
      [requests,!!played,officialVisits()],[[],false,visits])
    const pending=nekoDuo({...open,slug:'duo-pendiente'})
    await nekoDuo({...room,ticket:'nueva'})
    resolvePending(fake('duo-pendiente'))
    await pending
    check('La consulta de una invitación anterior no abre el reproductor tras el cambio de sala',!!played,false)
    await nekoDuo(room)
    const failures=()=>messages.filter(m=>m.action==='duoError').length
    const before=failures()
    for(const slug of ['duo-privado','duo-genero','duo-incorrecto'])await nekoDuo({...open,slug})
    check('Las fichas privadas o de otro título se rechazan y avisan al panel',[!!played,failures()-before],[false,3])
    globalThis.nekoHosts=['video.invalid']
    for(const source of ['jk','av','tio']){
      if(source!=='jk')Catalog.adapters.set(source,{
        ...adapter(source),
        episode:async(slug,number)=>({...fake(slug,source),number,embeds:{SUB:[{url:'https://video.invalid/embed-prueba'}]}})
      })
      const slug='duo-prueba-'+source
      requests.length=0
      await nekoDuo({...open,slug,source})
      check('La invitación de '+source+' resuelve su ficha local y abre el episodio exacto desde cero',
        [requests[0],played?.item.source,played?.item.slug,played?.item.number,played?.api.resume()],
        [[slug,source],source,slug,'3',0])
      if(played)nekoCommand('back')
      await wait()
    }
    check('Las invitaciones de vídeo no lanzan enlaces ni canales externos',officialVisits(),visits)
  }finally{
    await nekoDuo({kind:'room',paired:false})
    Catalog.series=series
    if(hosts===undefined)delete globalThis.nekoHosts
    else globalThis.nekoHosts=hosts
    for(const [key,value] of adapters)if(value)Catalog.adapters.set(key,value);else Catalog.adapters.delete(key)
    Catalog.reset()
  }
}
async function runAll(){
try{
  const migrated=NekoLibrary.restoreState({}, {saved:[{slug:'serie'}]}, {saved:[{slug:'serie'}]})
  check('La migración conserva las dos fuentes para un mismo identificador',migrated.saved.map(x=>x.source),['jk','hl'])
  check('Inicio combina los dos catálogos',!!q('.issue-latest .hit[data-source=hl]')&&!!q('.issue-latest .hit[data-source=jk]'),true)
  check('Seguir viendo propone E3 si E2 terminó y E1 quedó a medias',q('.resumeZone .hit[data-slug=serie]')?.dataset.number,'3')
  check('E1 completo permite avanzar a E2',q('.resumeZone .hit[data-slug=otra]')?.dataset.number,'2')
  check('El destacado propone el mismo E3',q('.hero-copy .white')?.textContent,'Siguiente · E3')
  check('Las coincidencias de Crunchyroll se muestran después de Seguir viendo',!!q('.resumeZone + .roll-rail'),true)
  check('La propuesta regional apunta a una serie del catálogo integrado',cardIds('.roll-rail'),['jk:serie'])
  check('La fila muestra el país y la temporada en la coincidencia de JKAnime',
    [q('.roll-rail .roll-country')?.textContent,q('.roll-rail .roll-tag')?.textContent],['Colombia','T1'])
  check('La fila de Crunchyroll respeta el orden del progreso',cardIds('.resumeZone'),['jk:serie','jk:otra','jk:tercera'])
  check('Inicio conserva los estrenos de ambas fuentes',cardIds('.issue-latest'),['jk:serie','jk:otra','jk:tercera','hl:lista'])
  const card=q('.resumeZone .hit[data-slug=serie]').closest('.tile')
  card.querySelector('[aria-label="Quitar de Seguir viendo"]').click()
  check('Quitar de Seguir viendo oculta la serie',!!q('.resumeZone .hit[data-slug=serie]'),false)
  check('Quitar de Seguir viendo conserva el registro de E2',stored().history?.some(v=>v.slug==='serie'&&v.number==='2'),true)
  check('El estreno de E1 conserva la barra',!!q('.issue-latest [data-slug=serie] .progress'),true)
  click('.hero-copy .dark')
  await wait()
  check('La ficha conserva E2 visto',q('.chapter[data-number="2"] .chapter-label small')?.textContent,'Visto')
  check('La ficha conserva el progreso de E1',!!q('.chapter[data-number="1"] .progress'),true)
  check('La ficha propone E3',q('.detail-copy .white')?.textContent,'Siguiente · E3')
  check('La alternativa de Crunchyroll convive con el botón de Neko y la lista de episodios',
    [!!q('.sheet .roll-open:not(.primary-out)'),!!q('.detail-copy .white:not(.roll-open)'),q('.sheet .chapter')?.closest('[aria-setsize]')?.getAttribute('aria-setsize')],
    [true,true,'18'])
  check('Los controles de ambas plataformas caben en la ventana mínima y tienen etiquetas accesibles',detailButtonsFit(),true)
  check('Ni Inicio ni la ficha lanzan un sitio oficial sin solicitarlo',officialVisits(),[])
  Object.assign(localSeries,{idMal:777,averageScore:84,stats:{scoreDistribution:[{score:90,amount:4762}]}})
  let releaseIMDb
  const ratingCalls=[]
  webkit.messageHandlers.ratings={postMessage:async raw=>{
    const request=JSON.parse(raw)
    ratingCalls.push(request)
    if(request.provider==='imdb')return new Promise(resolve=>{releaseIMDb=resolve})
    return JSON.stringify({id:777,year:2024,format:'TV',score:8,scale:10,votes:9435})
  }}
  await new Promise(resolve=>setTimeout(resolve,345))
  check('Las consultas incluyen los dos ID verificados y ningún dato del historial',
    ratingCalls.map(row=>[row.provider,row.mal,row.anilist,row.movie,Object.keys(row).length]),
    [['mal',777,8921,false,4],['imdb',777,8921,false,4]])
  check('Una respuesta pendiente no bloquea la reproducción ni las demás valoraciones',
    [q('.review-toggle')?.getAttribute('aria-busy'),q('.review-mark strong')?.textContent,!!q('.detail-copy .white')],['true','8,2 / 10',true])
  click('.review-toggle')
  check('La comparación despliega los votos sin abrir otro sitio',[!!q('.reviews.expanded'),q('.review-entry[data-kind=mal] .review-votes')?.textContent,officialVisits()], [true,'9.435 votos',[]])
  releaseIMDb(JSON.stringify({id:'tt1234567',score:8.8,scale:10,votes:100210,scope:'series',date:'2026-01-02'}))
  await wait()
  check('IMDb tardío actualiza el desglose sin cerrarlo',
    [q('.review-toggle')?.getAttribute('aria-expanded'),q('.review-mark strong')?.textContent,document.querySelectorAll('.review-entry').length],['true','8,4 / 10',3])
  check('Las puntuaciones caben en el ancho mínimo',q('.reviews').scrollWidth<=q('.reviews').clientWidth,true)
  nekoCommand('back')
  check('Volver repliega las notas y conserva la ficha y el foco',
    [q('.review-toggle')?.getAttribute('aria-expanded'),q('.review-toggle')===document.activeElement,!!q('.chapter')],['false',true,true])
  delete webkit.messageHandlers.ratings
  // El número de filas montadas depende del alto de la introducción y de la bitácora.
  const mounted=new Set()
  const readEpisodes=()=>{
    for(const chapter of document.querySelectorAll('.sheet .chapter'))mounted.add(Number(chapter.dataset.number))
  }
  readEpisodes()
  press('.sheet .chapter','End')
  for(let attempt=0;attempt<40&&!q('.chapter[data-number="18"]');attempt++)await wait()
  readEpisodes()
  check('Las dos páginas de episodios se alcanzan con el teclado sin perder ninguna fila',
    [...mounted].sort((a,b)=>a-b),Array.from({length:18},(_,i)=>i+1))
  press('.sheet .chapter','Home')
  q('.backdrop').scrollTop=0
  await wait()
  const beforeVisit=snapshots()
  click('.sheet .roll-open')
  await wait()
  check('El enlace oficial se abre una vez mediante el navegador',officialVisits(),[['provider',nekoSeriesCO[0].url]])
  check('Abrir Crunchyroll conserva el progreso y los marcadores',snapshots(),beforeVisit)
  check('El enlace deja la ficha en el siguiente episodio sin iniciar vídeo en paralelo',
    [!!played,q('.detail-copy .white')?.textContent],[false,'Siguiente · E3'])
  click('.detail-copy .white')
  await wait()
  check('El botón de reproducción principal sigue abriendo E3 en Neko',
    [played?.item.source,played?.item.slug,played?.item.number,officialVisits().length],['jk','serie','3',1])
  nekoCommand('back')
  await wait()
  nekoCommand('back')
  await checkOffline()
  click('.resumeZone .hit[data-slug=tercera]')
  check('Reanudar entrega la posición guardada',played.api.resume(played.item),331)
  const control=played.api
  const transport=[]
  const listen=e=>transport.push(e.detail)
  window.addEventListener('neko-transport',listen)
  nekoCommand('toggle')
  nekoCommand('forward')
  window.removeEventListener('neko-transport',listen)
  check('Los controles del panel llegan al reproductor',transport,['toggle','forward'])
  control.mini()
  check('La miniatura se solicita mediante el puente de Neko',messages.at(-1).action,'mini')
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  const now=messages.at(-1)
  control.cast()
  check('El selector de pantallas se solicita sin datos del vídeo',[messages.at(-1).action,messages.at(-1).value],['cast',''])
  control.airplay(true,true)
  check('AirPlay solo envía estado y compatibilidad',[messages.at(-1).action,messages.at(-1).value],['airplay',{active:true,compatible:true}])
  let openedPicker=0,fullEvents=0
  const pickTV=()=>openedPicker++,didResize=()=>fullEvents++
  window.addEventListener('neko-cast',pickTV)
  window.addEventListener('neko-full',didResize)
  nekoCommand('pickAirPlay')
  nekoCommand('tvOn')
  check('Se solicita el menú del vídeo y se activa la ventana de TV',[openedPicker,fullEvents,document.body.matches('.neko-tv.full')],[1,1,true])
  nekoCommand('tvOff')
  check('La salida devuelve la ventana al Mac',[fullEvents,document.body.matches('.neko-tv,.full')],[2,false])
  window.removeEventListener('neko-cast',pickTV)
  window.removeEventListener('neko-full',didResize)
  check('El panel muestra la posición del episodio en curso',[now.action,now.value.seconds,now.value.label],['pulse',331,'E3'])
  check('El pulso del reproductor identifica el episodio y su privacidad',
    [now.value.source,now.value.slug,now.value.number,now.value.privateVideo],['jk','tercera','3',false])
  checkDownload(control)
  await checkDuoPlayer(control)
  const previousSource=played.item.source
  played.item.source='hl'
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  check('El título de un catálogo privado no aparece en el panel',[messages.at(-1).value.title,messages.at(-1).value.label],['Vídeo privado',''])
  check('El panel de la sala recibe la marca de vídeo privado',messages.at(-1).value.privateVideo,true)
  control.download({reason:'direct',url:'https://cdn.example.com/private.mp4'})
  check('El puente de descarga marca el contenido privado y omite la etiqueta',
    [messages.at(-1).value.hidden,messages.at(-1).value.label],[true,''])
  played.item.source=previousSource
  const oldGenres=played.item.genres
  played.item.genres=['Adultos']
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  check('El género sensible también oculta la ficha',[messages.at(-1).value.title,messages.at(-1).value.privateVideo],['Vídeo privado',true])
  played.item.genres=oldGenres
  nekoCommand('sleepEnd')
  check('El temporizador suspende el avance',control.autoplay(),false)
  control.finished()
  check('El temporizador al final respeta la preferencia anterior',[messages.at(-1).action,control.autoplay()],['sleepDone',true])
  played.api.progress(played.item,0,600)
  nekoCommand('back')
  const countPulse=messages.length
  control.cast()
  control.airplay(true,true)
  control.download({reason:'direct',url:'https://cdn.example.com/old.mp4'})
  control.pulse({seconds:500,mode:'media'})
  control.duoAction({type:'play',seconds:500,speed:1,paused:false})
  check('Una ficha cerrada no puede actualizar la barra',messages.length,countPulse)
  check('Volver a cero evita retomar E2 desde Seguir viendo',!!q('.resumeZone .hit[data-slug=tercera]'),false)
  click('.issue-recent .hit[data-slug=tercera]')
  await wait()
  check('Volver a cero conserva E3 como episodio preferido',q('.detail-copy .white')?.textContent,'Reproducir · E3')
  click('.detail-copy .white')
  check('Al reabrir se inicia E3 en cero',[played.item.number,played.api.resume(played.item)],['3',0])
  nekoCommand('back')
  await wait()
  nekoCommand('back')

  await checkDuoInvitations()
  nekoCommand('saved')
  const copy={id:'test',source:'jk',slug:'serie',number:'3'}
  nekoOffline({kind:'index',items:[copy,null,{...copy,id:''},{...copy,slug:'../video'},{...copy,number:3}],prefer:false})
  check('Mi lista cuenta solo las entradas válidas del índice',q('.nf-downloads strong')?.textContent,'Descargas · 1')
  click('.nf-downloads')
  check('La cabecera de Mi lista abre Descargas',messages.at(-1).action,'downloads')
  nekoOffline({kind:'index',items:[],prefer:false})
  check('Mi lista refleja al instante el índice vacío',q('.nf-downloads strong')?.textContent,'Descargas')
  const episodes=JKCatalog.episodes
  Catalog.reset()
  JKCatalog.episodes=async()=>{throw Error('Conexión interrumpida')}
  click('.library .hit[data-slug=anilist-1]')
  await wait()
  check('Un fallo de conexión al confirmar los episodios permite reintentar',q('.sheet .status h2')?.textContent,'No se pudo buscar la serie')
  check('El intento fallido deja el marcador intacto',stored().saved[0],alias)
  JKCatalog.episodes=episodes
  click('.sheet .status .white')
  await wait()
  check('El marcador internacional se resuelve dentro del catálogo',q('.sheet')?.dataset.slug,'serie')
  check('El botón de guardado reconoce el marcador',q('.detail-copy .save')?.getAttribute('aria-pressed'),'true')
  check('El guardado conserva el marcador original en su posición',[stored().saved[0].slug,stored().saved[0].legacyBookmarks],['serie',[alias]])
  nekoCommand('back')
  nekoCommand('home')
  await wait()
  check('Inicio reconoce el mismo guardado que Mi lista',q('.hero-copy .save')?.getAttribute('aria-pressed'),'true')
  click('.hero-copy .save')
  check('El botón de Inicio elimina el guardado sin duplicarlo',stored().saved.some(row=>['serie','anilist-1'].includes(row.slug)),false)
  nekoCommand('saved')
  click('.library .hit[data-slug=anilist-2]')
  await wait()
  check('Los dos marcadores de la misma serie se unifican sin afectar a otra temporada',stored().saved.map(v=>v.slug),['otra','anilist-3'])
  check('La unión conserva el episodio y el marcador previo',[stored().saved[0].number,stored().saved[0].legacyBookmarks],['4',[secondAlias]])
  nekoCommand('save')
  check('⌘D quita el marcador resuelto sin duplicarlo',stored().saved,[anotherSeason])
  nekoCommand('back')
  click('.library .hit[data-slug=anilist-3]')
  await wait()
  check('Una temporada distinta no sustituye al marcador',q('.sheet')?.dataset.slug,'anilist-3')
  nekoCommand('back')
  const copies=['edicion-a','edicion-b'].map(slug=>({...fake(slug),title:anotherSeason.title}))
  const editions={list:async()=>({items:copies}),series:async slug=>copies.find(x=>x.slug===slug),episodes}
  check('Dos coincidencias reproducibles no permiten migrar automáticamente',await NekoPlatforms.inCatalog([anotherSeason],[],'',editions),[])
  nekoCommand('home')
  await wait()

  submit('https://jkanime.net/serie/17/')
  await wait()
  check('El enlace explícito prevalece sobre el historial',q('.chapter.jumped')?.dataset.number,'17')
  nekoCommand('reload')
  await wait()
  check('⌘R conserva el destino del enlace',q('.detail-copy .white')?.textContent,'Reproducir · E17')
  check('⌘R conserva la posición y la selección',q('.chapter.jumped')?.dataset.number,'17')
  check('La recarga conserva la alternativa de Crunchyroll',!!q('.sheet .roll-open'),true)
  const beforePaste=snapshots()
  click('.sheet .roll-open')
  check('Abrir el servicio externo desde E17 conserva la selección y su historial',
    [q('.chapter.jumped')?.dataset.number,snapshots(),!!played],['17',beforePaste,false])
  click('.detail-copy .white')
  await wait()
  check('El capítulo pegado se reproduce en Neko aunque la serie figure en Crunchyroll',
    [played?.item.source,played?.item.number,officialVisits().length],['jk','17',2])
  nekoCommand('back')
  await wait()
  nekoCommand('back')
  submit('https://hentaila.com/media/lista/28')
  await wait()
  check('El enlace acepta una numeración discontinua',q('.chapter.jumped')?.dataset.number,'28')
  check('El otro catálogo no recibe una alternativa de Crunchyroll',!!q('.sheet .roll-open'),false)
  click('.ep-tools .ep-edge')
  await wait()
  check('Primeros regresa al episodio 1',q('.chapter')?.dataset.number,'1')
  entered('.ep-search','22')
  await wait()
  check('El buscador encuentra E22 entre 18 episodios',q('.chapter.jumped')?.dataset.number,'22')
  entered('.ep-search','17')
  await wait()
  check('El buscador rechaza los números ausentes',q('#notice').textContent.includes('no aparece'),true)
  nekoCommand('back')
  submit('https://jkanime.net/lenta/2/')
  press('#query','Escape')
  releaseSlow()
  await wait()
  check('Escape cancela un enlace pendiente',!!q('.sheet'),false)
  if(q('.sheet'))nekoCommand('back')

  const beforePreference=snapshots()
  const initialLatest=cardIds('.issue-latest')
  nekoCommand('settings')
  const priority='[data-key=prioritizeCR]'
  check('La prioridad regional está activada inicialmente',q(priority)?.getAttribute('aria-checked'),'true')
  click(priority)
  check('La prioridad se puede desactivar y se conserva en los ajustes', [q(priority)?.getAttribute('aria-checked'),stored().prioritizeCR],['false',false])
  nekoCommand('back')
  await wait()
  check('Desactivar la prioridad conserva todos los estrenos',cardIds('.issue-latest').sort(),initialLatest.sort())
  check('Desactivar la prioridad retira la fila regional de Inicio',!!q('.roll-rail'),false)
  check('El cambio de prioridad conserva los episodios vistos y los favoritos',snapshots(),beforePreference)
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('La ficha conserva Neko y el enlace oficial aunque se desactive la prioridad',
    [!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)'),!!q('.chapter')],[true,true,true])
  nekoCommand('back')
  nekoCommand('settings')
  click(priority)
  check('Reactivar la prioridad conserva los datos de la biblioteca',[stored().prioritizeCR,snapshots()],[true,beforePreference])
  check('La región inicial de la cuenta es Colombia',q('select.roll-region')?.value,'CO')
  click('#nf-tab-2')
  {
    const region=q('select.roll-region')
    check('El selector de país se puede leer y enlaza la nota de disponibilidad',
      [region.offsetHeight>=36,document.getElementById(region.getAttribute('aria-describedby'))===q('.roll-credit')],[true,true])
  }
  await changeCountry('MX')
  nekoCommand('back')
  await wait()
  check('Una oferta de Colombia no recibe prioridad en México sin comprobación regional',!!q('.roll-rail .hit[data-slug=serie]'),false)
  check('Cambiar la región mantiene las series de los dos catálogos',cardIds('.issue-latest').sort(),initialLatest)
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('En otra región se conservan la reproducción en Neko y el enlace opcional a Crunchyroll',
    [!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)'),!!q('.chapter')],[true,true,true])
  nekoCommand('back')
  nekoCommand('settings')
  check('El selector conserva México al reabrir Preferencias',q('select.roll-region')?.value,'MX')
  await changeCountry('CO')
  nekoCommand('back')
  await wait()
  check('Volver a Colombia recupera las series prioritarias',cardIds('.roll-rail'),['jk:serie'])
  check('Los cambios de región no abren sitios ni alteran el progreso y los favoritos',[officialVisits().length,snapshots()],[2,beforePreference])

  nekoCommand('settings')
  click('[data-key=remember]')
  check('Desactivar el historial retira las barras de progreso',!!q('.issue-latest .progress'),false)
  check('El historial de la otra fuente sigue activo',stored().rememberHL,true)
  click('[data-key=remember]')
  check('Al reactivar el historial se recupera el progreso',!!q('.issue-latest .progress'),true)
  {
    const savedNetwork=['onLine','connection'].map(key=>[key,Object.getOwnPropertyDescriptor(navigator,key)])
    Object.defineProperties(navigator,{onLine:{configurable:true,value:true},connection:{configurable:true,value:undefined}})
    try{
      const tip=()=>q('.nt-advice').dataset.tip
      const measured=()=>{
        const card=q('.nt-advice'),a=card.getBoundingClientRect(),panel=q('.settings').getBoundingClientRect()
        return [a.left>=panel.left,a.right<=panel.right,card.scrollWidth<=card.offsetWidth+1,
          [...card.querySelectorAll('button:not([hidden])')].every(b=>b.scrollWidth<=b.offsetWidth+1)]
      }
      const previous=stored()
      check('Consejo de ahorro por defecto',tip(),'save')
      check('Sin desborde en panel pequeño',measured(),[true,true,true,true])
      click('.nt-more')
      check('Cambiar de idea no llama a guardar',[tip(),stored()],['pause',previous])
      click('.nt-apply')
      check('Pausar tras un episodio modifica únicamente el avance',[stored(),q('[data-key=autoNext]').getAttribute('aria-checked')],[{...previous,autoNext:false},'false'])
      check('Deshacer accesible',q('.nt-apply').getAttribute('aria-label'),'Deshacer')
      click('.nt-apply')
      check('Deshacer conserva los otros ajustes',[tip(),stored()],['save',previous])
      click('.nt-apply')
      check('Ahorrar datos actualiza el interruptor',[stored(),q('[data-key=prefetch]').getAttribute('aria-checked')],[{...previous,prefetch:false},'false'])
      click('[data-key=prefetch]')
      check('No se sobrescribe un cambio manual',[tip(),stored(),q('.nt-apply').getAttribute('aria-label')],['save',previous,'Desactivar precarga'])
      const stale=q('.nt-apply')
      nekoCommand('back')
      stale.click()
      check('Un consejo descartado no puede guardar cambios',stored(),previous)
      for(let i=0;i<4;i++)nekoRoutes.record('av/1/sample',{at:Date.now()-100+i,play:180,load:2,height:1080,wait:6,cuts:4,fail:false})
      nekoCommand('settings')
      check('Los cortes simulados sugieren priorizar la fluidez',tip(),'smooth')
      click('.nt-apply')
      check('Fluidez no cambia las demás preferencias',[nekoRoutes.priority,stored()],['smooth',previous])
      click('.nt-apply')
      check('Deshacer Fluidez restaura la prioridad',nekoRoutes.priority,'auto')
      click('[data-key=remember]')
      check('Sin progreso no hay consejo por sesiones anteriores',tip(),'save')
      click('[data-key=remember]')
      check('Recuperar progreso reactiva el análisis',tip(),'smooth')
      nekoRoutes.clear()
      nekoCommand('back')
      nekoCommand('settings')
      check('La limpieza de métricas retira el consejo de cortes',tip(),'save')
    }finally{
      for(const [key,descriptor] of savedNetwork){
        if(descriptor)Object.defineProperty(navigator,key,descriptor)
        else delete navigator[key]
      }
    }
  }
  check('La precarga está disponible al actualizar',q('[data-key=prefetch]')?.getAttribute('aria-checked'),'true')
  click('[data-key=prefetch]')
  check('Ahorrar datos conserva el avance por catálogo',[stored().prefetch,stored().autoNext,stored().autoNextHL],[false,true,false])
  click('[data-key=prefetch]')
  check('Reactivar la precarga no requiere cambiar el historial',stored().prefetch,true)
  click('[data-key=ratingsOnline]')
  check('Desactivar las valoraciones externas se guarda',stored().ratingsOnline,false)
  nekoCommand('back')
  const callsBefore=platformQueries.length
  click('.issue-recent .hit[data-slug=serie]')
  await new Promise(resolve=>setTimeout(resolve,305))
  check('Sin consultas para puntuar cuando la opción está apagada',
    [q('.reviews')?.hidden,platformQueries.length-callsBefore,!!q('.chapter')],[true,0,true])
  nekoCommand('back')
  nekoCommand('settings')
  click('[data-key=ratingsOnline]')
  check('Reactivar las valoraciones conserva la precarga',[stored().ratingsOnline,stored().prefetch],[true,true])
  click('[data-key=autoNext]')
  click('[data-key=autoNextHL]')
  check('La reproducción automática se guarda por fuente',[stored().autoNext,stored().autoNextHL],[false,true])
  click('[aria-label="Borrar progreso"]')
  check('El primer clic conserva el historial',stored().history.length>0,true)
  click('[aria-label="Confirmar borrado"]')
  check('Borrar el historial retira la tarjeta de la barra',messages.filter(m=>m.action==='deskResume').at(-1)?.value,null)
  check('Confirmar borra el historial a través del canal nativo',[messages.at(-1).action,stored().history],['clearProgress',[]])
  check('El acceso rápido desaparece al vaciar el historial',q('#resumeQuick').hidden,true)
  check('Tras borrar se actualiza la portada',!!q('.resumeZone .hit, .issue-latest .progress'),false)
  for(const key of ['jk','hl']){
    const saved=[{slug:'guardado'}]
    nekoImport[key]={history:[sample('serie',1)],saved}
    check(key+' no reaparece en el historial unificado',NekoLibrary.restoreState(initialState,nekoImport.jk,nekoImport.hl).history,[])
    nekoCommand('settings')
    check(key+' permite borrar el historial antiguo por separado',q('[aria-label="Borrar progreso"]').disabled,false)
    click('[aria-label="Borrar progreso"]')
    const count=messages.filter(m=>m.action==='clearProgress').length
    click('[aria-label="Confirmar borrado"]')
    check(key+' desaparece tras confirmar sin tocar los favoritos',[nekoImport[key].history,nekoImport[key].saved],[[],[{slug:'guardado'}]])
    check(key+' comunica el borrado a la aplicación',messages.filter(m=>m.action==='clearProgress').length,count+1)
  }
  nekoCommand('settings')
  check('Ya no hay historial por borrar',q('[aria-label="Borrar progreso"]').disabled,true)
  nekoCommand('back')

  const savedHome=JKCatalog.home
  JKCatalog.home=async()=>{throw Error('Fuera de línea')}
  nekoCommand('reload')
  await wait()
  check('El estado parcial se indica sin listar servidores',q('#profile').title.includes('Catálogo parcial'),true)
  check('La otra fuente sigue visible',!!q('.issue-latest [data-source=hl]'),true)
  check('La selección de Colombia no simula disponibilidad local durante un fallo de JKAnime',!!q('.roll-rail'),false)
  JKCatalog.home=savedHome
  nekoCommand('reload')
  await wait()
  check('Al recuperarse se retira el aviso',q('#profile').classList.contains('partial'),false)

  const seriesJK=JKCatalog.series
  const listJK=JKCatalog.list
  const beforeEmpty=snapshots()
  JKCatalog.series=async slug=>slug==='serie'?{...fake('serie'),total:0}:seriesJK(slug)
  JKCatalog.episodes=async(show,n)=>show.slug==='serie'?{items:[],total:0,pages:1}:episodes(show,n)
  Catalog.reset()
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Una ficha sin episodios y con enlace ofrece abrir Crunchyroll',
    [!!q('.sheet .roll-open.primary-out'),!!q('.sheet .chapter'),!!q('.detail-copy .white:not(.roll-open)')],[true,false,false])
  check('La ausencia de episodios no lanza el navegador automáticamente',[officialVisits().length,!!played],[2,false])
  click('.sheet .roll-open')
  check('La opción externa sin episodios respeta la biblioteca y no monta el reproductor',
    [officialVisits().at(-1),snapshots(),!!played],[['provider',nekoSeriesCO[0].url],beforeEmpty,false])
  nekoCommand('back')
  JKCatalog.series=seriesJK
  JKCatalog.episodes=async()=>{throw Error('Prueba sin conexión')}
  Catalog.reset()
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Un fallo de red mantiene la reproducción de Neko y ofrece reintentar',
    [!!q('.detail-copy .white:not(.roll-open)'),!!q('.sheet-main .status button'),officialVisits().length],[true,true,3])
  JKCatalog.episodes=episodes
  click('.sheet-main .status button')
  await wait()
  check('Reintentar recupera los episodios de Neko con la alternativa oficial',
    [!!q('.chapter'),!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)')],[true,true,true])
  nekoCommand('back')
  submit('otra')
  await wait()
  check('Una coincidencia local exacta gana a un título prioritario parcial',q('.grid .hit')?.dataset.slug,'otra')
  submit('serie')
  await wait()
  const localHits=cardIds('.grid')
  click('.results .platform-search')
  await wait()
  check('Una búsqueda internacional no duplica una edición disponible en Neko',cardIds('.grid'),localHits)
  const queries=[]
  JKCatalog.list=async request=>{queries.push(request.q);return listJK(request)}
  await chooseRemote()
  check('Los resultados internacionales conservan todos los títulos locales y agregan una sola edición externa',
    [cardIds('.grid').filter(s=>!s.startsWith('official:')).sort(),document.querySelectorAll(officialCard).length],
    [localHits.slice().sort(),1])
  check('Agregar resultados externos no abre enlaces ni inicia vídeos',[officialVisits().length,!!played],[3,false])
  queries.length=0
  click(officialCard)
  await wait()
  check('Al abrir un resultado externo se vuelve a comprobar el título en JKAnime',queries.includes(remoteTitle),true)
  check('La ficha sin coincidencia integrada ofrece el enlace oficial sin abrirlo',
    [!!q('.sheet .roll-open.primary-out'),!!q('.detail-copy .white:not(.roll-open)'),!!played,officialVisits().length],[true,false,false,3])
  check('Los controles de la ficha externa caben en la ventana mínima',detailButtonsFit(),true)
  const beforeRemote=snapshots()
  click('.sheet .roll-open')
  check('La serie externa usa su propia dirección de Crunchyroll',officialVisits().at(-1),['provider',remoteURL])
  check('Un enlace no crea capítulos vistos, guardados ni reproducción local',[snapshots(),!!played],[beforeRemote,false])
  click('.sheet .save')
  const externalBookmark=stored().saved.find(row=>row.title===remoteTitle)
  check('Mi lista admite un marcador de la serie sin episodios locales',externalBookmark?.source,'official')
  nekoCommand('back')
  nekoCommand('saved')
  await wait()
  const bookmarkSelector='.library .hit[data-slug="'+externalBookmark?.slug+'"]'
  click(bookmarkSelector)
  await wait()
  check('Al reabrir el marcador sigue disponible el enlace oficial',!!q('.sheet .roll-open'),true)
  nekoCommand('back')
  const localReplacement={...fake('orbit-zero'),title:remoteTitle,id:'4212'}
  JKCatalog.list=async request=>request.q===remoteTitle?{items:[localReplacement],page:1,pages:1,filters:{}}:listJK(request)
  JKCatalog.series=async slug=>slug===localReplacement.slug?localReplacement:seriesJK(slug)
  Catalog.reset()
  click(bookmarkSelector)
  await wait()
  check('Si la serie vuelve a tener capítulos en Neko se recuperan su ficha y su botón principal',
    [q('.sheet')?.dataset.source,!!q('.chapter'),!!q('.detail-copy .white:not(.roll-open)')],['jk',true,true])
  check('La edición local sustituye al marcador externo sin duplicarlo ni perder otros favoritos',
    stored().saved.map(row=>row.slug),[localReplacement.slug,...beforeRemote.saved.map(row=>row.slug)])
  check('La comprobación de disponibilidad no vuelve a abrir Crunchyroll',officialVisits().length,4)
  nekoCommand('back')
  JKCatalog.list=listJK
  JKCatalog.series=seriesJK
  Catalog.reset()
  nekoCommand('home')
  await wait()

  const ratingsBefore=snapshots()
  let finishOld
  webkit.messageHandlers.ratings={postMessage:async raw=>{
    if(JSON.parse(raw).provider==='mal')throw Error('Sin conexión')
    return new Promise(resolve=>{finishOld=resolve})
  }}
  click('.issue-recent .hit[data-slug=serie]')
  await new Promise(resolve=>setTimeout(resolve,330))
  check('Si falla una comunidad siguen visibles las notas que llegaron',
    [q('.review-mark strong')?.textContent,typeof finishOld,!!q('.chapter')],['8,4 / 10','function',true])
  nekoCommand('back')
  const beforePrivate=platformQueries.length
  click('.issue-recent .hit[data-source=hl]')
  await wait()
  check('La segunda ficha corresponde al otro catálogo',q('.sheet')?.dataset.source,'hl')
  finishOld(JSON.stringify({id:'tt1234567',score:9.2,scale:10,votes:22,scope:'series'}))
  await new Promise(resolve=>setTimeout(resolve,290))
  check('Una respuesta tardía no agrega IMDb a la ficha siguiente',!!q('.sheet .review-entry[data-kind=imdb]'),false)
  check('Una ficha privada no consulta las redes de puntuaciones',platformQueries.length,beforePrivate)
  check('La comparación no altera el progreso ni los favoritos',snapshots(),ratingsBefore)
  if(played)nekoCommand('back')
  if(q('.sheet'))nekoCommand('back')
  delete webkit.messageHandlers.ratings
  const platforms=webkit.messageHandlers.platforms
  const originalLookup=platforms.postMessage
  let deliver
  platforms.postMessage=title=>title==='otra'?new Promise(resolve=>{deliver=resolve}):originalLookup(title)
  click('.issue-recent .hit[data-slug=otra]')
  await wait()
  check('Una búsqueda lenta de disponibilidad no retrasa los capítulos de Neko',
    [typeof deliver,!!q('.chapter'),!!q('.detail-copy .white')],['function',true,true])
  nekoCommand('back')
  click('.issue-recent .hit[data-slug=tercera]')
  await wait()
  deliver(JSON.stringify({data:{Page:{media:[linkedTitle(9932,'otra',remoteURL)]}}}))
  await wait()
  check('La respuesta de una ficha cerrada no afecta al siguiente título',
    [q('.sheet')?.dataset.slug,!!q('.sheet .roll-open'),!!q('.chapter')],['tercera',false,true])
  platforms.postMessage=originalLookup
  nekoCommand('back')

  submit('serie')
  await wait()
  submit('https://jkanime.net/serie/17/')
  await wait()
  check('Pegar un enlace desde resultados abre la ficha',q('.sheet')?.dataset.slug,'serie')
  nekoCommand('back')
  check('Cerrar la ficha recupera los resultados y el texto',[!!q('.results'),q('#query').value,q('#searchbox').classList.contains('expanded')],[true,'serie',true])
  nekoCommand('back')
  await wait()
  nekoCommand('search')
  q('#query').value='otra'
  q('#query').dispatchEvent(new Event('input'))
  nekoCommand('settings')
  await new Promise(resolve=>setTimeout(resolve,450))
  check('La búsqueda aplazada mantiene abiertas las preferencias',!!q('.settings'),true)
  nekoCommand('home')
  await wait()
  const lookups=[]
  globalThis.tmdbConfigured=true
  webkit.messageHandlers.availability={postMessage:async raw=>{
    const {region,season,title}=JSON.parse(raw)
    lookups.push({region,season,title})
    return JSON.stringify({region,season,status:'direct'})
  }}
  click('.issue-recent .hit[data-slug=otra]')
  await wait()
  check('La consulta regional opcional verifica la temporada concreta',lookups,[{region:'CO',season:1,title:'otra'}])
  check('Una oferta sin dirección exacta permite buscar en Crunchyroll y conserva la reproducción en Neko',
    [q('.sheet .roll-open span')?.textContent,!!q('.detail-copy .white'),!!q('.chapter'),officialVisits().length],
    ['Buscar en Crunchyroll',true,true,4])
  nekoCommand('back')
  globalThis.tmdbConfigured=false
  delete webkit.messageHandlers.availability
  check('La interfaz no tiene selectores de catálogo ni botones de otras plataformas',!!q('#changeSource,.source-menu,.other-platforms,.provider-open,.provider-out'),false)
  check('Los títulos de ambos catálogos conviven en novedades',!!q('.issue-latest [data-source=jk]')&&!!q('.issue-latest [data-source=hl]'),true)
  check('Se conserva el acceso opcional a Crunchyroll',!!q('.roll-rail'),true)
  check('Los enlaces oficiales solo se han abierto mediante acciones explícitas',
    officialVisits(),[...Array.from({length:3},()=>['provider',nekoSeriesCO[0].url]),['provider',remoteURL]])
  const alt={...fake('serie','av'),entries:sequence.filter(n=>n!=='2').map(number=>({number})),total:17}
  Catalog.adapters.set('av',{
    series:async()=>alt, list:async()=>({items:[alt],page:1,pages:1}),
    episodes:async(show,page=1)=>({items:show.entries.slice((page-1)*16,page*16).map(ep=>({...show,...ep})),total:17,pages:2}),
    episode:async()=>{throw Error('Sin copia disponible')}
  })
  Catalog.reset()
  submit('https://animeav1.com/media/serie')
  const numbers=()=>[...document.querySelectorAll('.chapter')].map(b=>b.dataset.number)
  // La cuadrícula virtual monta solo las filas cercanas. Recorremos las 18
  // posiciones por teclado, incluidas las que inicialmente están fuera de vista.
  const mergedNumbers=[]
  const deadline=performance.now()+2200
  for(let i=1;i<=sequence.length;i++){
    const selector='.ep-grid [aria-posinset="'+i+'"][aria-setsize="'+sequence.length+'"] .chapter'+(i===1?'':'.jumped')
    while(!q(selector)&&performance.now()<deadline)await wait()
    const chapter=q(selector)
    if(!chapter)break
    mergedNumbers.push(chapter.dataset.number)
    press(selector,i<sequence.length?'ArrowRight':'Home')
  }
  check('Una ficha con un salto suma el E2 verificado y no duplica el E3',
    [q('.detail-count')?.textContent,mergedNumbers,q('.chapter.jumped')?.dataset.number],['18',sequence,'1'])
  click('.ep-edge[aria-label="Ver últimos episodios"]')
  await wait()
  check('Los últimos capítulos aparecen una sola vez y sin paginación',[
    numbers().slice(-2),new Set(numbers()).size===numbers().length,!!q('.ep-tools .dropdown,.ep-page,.ep-arrow'),q('.chapter.jumped')?.dataset.number
  ],[['17','18'],true,false,'18'])
  click('.ep-edge[aria-label="Ver primeros episodios"]')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Marcar como visto apunta al episodio intermedio y no abre el reproductor',[q('.detail-copy .white')?.innerText,!!played],['Siguiente · E2',false])
  check('El historial conserva el destino validado al cambiar de catálogo',stored().history[0]?.following?.source,'jk')
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Deshacer elimina la marca y mantiene la ficha',[q('.seen-toggle[data-number="1"]')?.getAttribute('aria-pressed'),!!q('.sheet')],['false',true])
  click('.chapter[data-number="1"]')
  await wait()
  check('Si falta una copia arranca automáticamente otra del mismo episodio',[played?.item.source,played?.item.number,played?.item.next],['jk','1','2'])
  played.api.progress(played.item,93,600)
  nekoCommand('back')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Deshacer una marca conserva el punto exacto de reproducción',stored().history[0].seconds,93)
  nekoCommand('back')
  await wait()
  nekoCommand('resume')
  await wait()
  check('El atajo usa el progreso compartido sin pedir origen',[played?.item.number,played?.api.resume()],['1',93])
  nekoCommand('back')
  await wait()
  Catalog.adapters.delete('av')
  Catalog.reset()
  const channelShow={...fake('constelacion','yt'),total:2,entries:[{number:'1'},{number:'2'}],tracks:{Latino:['test0000001','test0000002']}}
  globalThis.ChannelCatalog={
    find:()=>channelShow,
    video:(_,n)=>'https://www.youtube.com/watch?v='+channelShow.tracks.Latino[+n-1],
    list:()=>({items:[channelShow],pages:1,page:1}),
    series:async()=>channelShow,
    episodes:async()=>({items:channelShow.entries.map(ep=>({...channelShow,...ep})),total:2,pages:1})
  }
  Catalog.adapters.set('yt',ChannelCatalog)
  submit('constelacion')
  await wait()
  click('.grid .hit[data-source=yt]')
  await wait()
  click('.chapter')
  const session=messages.filter(m=>m.action==='watchProvider').at(-1)?.value
  check('El vídeo integrado abre una sesión con título, token y posición',[session?.title,!!session?.token,session?.resume],['constelacion · Episodio 1',true,0])
  nekoChannel({...session,type:'progress',duration:900,seconds:95})
  nekoChannel({...session,type:'progress',duration:900,seconds:301,token:'caducado'})
  check('Una sesión anterior no modifica el historial',stored().history[0]?.seconds,95)
  nekoChannel({...session,type:'closed',duration:900,seconds:97})
  await wait()
  check('El cierre del reproductor integrado actualiza Seguir viendo',q('#resumeQuick').title.includes('constelacion'),true)
  click('.detail-copy .white')
  const resumed=messages.filter(m=>m.action==='watchProvider').at(-1)?.value
  check('Una sesión nueva retoma el mismo vídeo en su posición exacta',[resumed?.resume,resumed?.token!==session?.token],[97,true])
  nekoChannel({...resumed,type:'ended',duration:900,seconds:900})
  nekoChannel({...resumed,type:'closed',duration:900,seconds:899})
  await wait()
  check('El fin del vídeo integrado prepara el episodio siguiente',q('.detail-copy .white')?.innerText,'Siguiente · E2')
  check('Las sesiones integradas nunca abren el navegador',officialVisits().filter(row=>row[0]!=='watchProvider').length,4)
  if(globalThis.checkLists)await checkLists()
  if(globalThis.checkCinema)await checkCinema()
  nekoCommand('home')
  await wait()
  nekoCommand('profile')
  check('El panel de perfil abre con estadísticas',document.querySelectorAll('.ns-stat b').length,4)
  check('La actividad ocupa una fila',new Set([...document.querySelectorAll('.ns-stat')].map(n=>n.offsetTop)).size,1)
  check('El perfil muestra un avatar vectorial',q('.ns-id .neko-avatar')?.tagName,'svg')
  if(globalThis.checkProfile)await checkProfile()
  click('.ns-chip')
  check('La elección de género persiste',stored().genres,['Acción'])
  click('.nr-interview')
  check('El asistente entra en el primer paso',q('.nw-dialog').dataset.step,'0')
  click('.nw-tag[data-genre="Aventura"]')
  click('.nw-skip')
  check('Omitir preserva los gustos anteriores',stored().genres,['Acción'])
  await checkWelcome()
  click('.nr-interview')
  click('.nw-tag[data-genre="Aventura"]')
  click('.nw-next')
  check('Los favoritos excluyen fichas de adultos',[...document.querySelectorAll('.nw-card')].every(b=>NekoTaste.allowed(b.item)),true)
  click('.nw-next')
  click('.nw-format[data-format="movie"]')
  click('.nw-avoid[data-genre="Terror"]')
  click('.nw-next')
  check('Un borrador no se guarda antes de confirmar',stored().preferredFormat,'any')
  check('Revisión con ajustes antes de guardar',q('.nw-dialog').dataset.step,'3')
  click('.nw-save')
  check('El asistente persiste todos los campos a la vez',[stored().onboardingDone,stored().preferredFormat,stored().genres,stored().avoidGenres],[true,'movie',['Acción','Aventura'],['Terror']])
  click('.ns-outline')
  check('Cada gato tiene una opción de avatar',document.querySelectorAll('.ns-avatars button').length,8)
  check('El editor ofrece ocho colores',document.querySelectorAll('.ns-colors button').length,8)
  {
    const input=q('.ns-name')
    const initial=input.value
    for(const text of ['', '   ']){
      input.value=text
      q('.ns-editor').requestSubmit()
      const note=document.getElementById(input.getAttribute('aria-describedby'))
      check('El nombre vacío o en blanco se explica en el campo y recupera el foco',
        [input.getAttribute('aria-invalid'),!!note?.textContent,document.activeElement===input],['true',true,true])
      input.value=initial
      input.dispatchEvent(new Event('input'))
      check('Corregir el nombre elimina el aviso sin guardar',[input.hasAttribute('aria-invalid'),note?.textContent],[false,''])
    }
  }
  nekoCommand('mika')
  const ask=async message=>{
    q('.ns-input').value=message
    q('.ns-form').requestSubmit()
    for(let j=0;j<30&&q('.ns-studio.thinking');j++)await wait()
    await wait()
  }
  await ask('Busca «serie»')
  check('El modo catálogo responde y la primera tarjeta corresponde al título',q('.ns-open strong')?.textContent,'serie')
  check('Se guarda la conversación',stored().conversation?.length,1)
  click('.ns-pick button[data-vote=likes]')
  check('Se guarda una señal positiva',stored().likes.map(x=>x.slug),['serie'])
  click('.ns-pick button[data-vote=dislikes]')
  check('Las dos señales son excluyentes',[stored().likes.length,stored().dislikes.map(x=>x.slug)],[0,['serie']])
  click('.ns-open')
  await wait()
  check('La tarjeta abre la ficha dentro de Neko',q('.sheet:not([inert])')?.dataset.slug,'serie')
  click('.nr-read')
  check('El análisis sin IA se identifica como datos de catálogo',q('.nr-engine').innerText,'Datos de catálogo')
  click('.nr-read')
  check('El análisis se repliega',!!q('.nr-reader'),false)
  nekoCommand('back')
  await wait()
  check('Volver recupera el chat',q('.ns-input')!=null,true)
  click('[data-tab=profile]')
  click('[data-key=rememberChat]')
  check('Desactivar el guardado elimina la conversación',stored().conversation,[])
  click('[data-tab=chat]')
  await ask('Mi teléfono es «300 555 0101»')
  check('Mika no procesa mensajes con teléfono',q('.ns-question')===null,true)
  await ask('Busca «serie»')
  check('El chat temporal responde sin persistir',[!!q('.ns-answer'),stored().conversation.length],[true,0])
  click('[data-tab=profile]')
  click('[data-key=rememberChat]')
  click('[data-tab=chat]')
  check('Reactivar el guardado no recupera turnos temporales',[!!q('.ns-answer'),stored().conversation.length],[false,0])
  nekoCommand('back')
  check('Cerrar libera el foco de la biblioteca',[q('#bar').inert,q('#main').inert],[false,false])
  check('Sin errores de JavaScript',errors,[])
}catch(err){lines.push('Error '+String(err)+' '+String(err.stack)+' '+JSON.stringify(errors))}
return lines.join('\n')
}
