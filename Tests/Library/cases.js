const q=s=>document.querySelector(s)
const click=s=>{
  const node=q(s)
  if(!node)throw Error('Missing '+s)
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
  lines.push((match?'OK ':'FAIL ')+label+(match?'':' · got '+JSON.stringify(value)+' · expected '+JSON.stringify(expected)))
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
  check('Download requests the active player file once',requests,1)
  const url='https://cdn.example.com/video.mp4?sig=SOLO_DESCARGA'
  const start=messages.length
  control.download({reason:'direct',url,height:1080,expectedSeconds:1331.5,cookie:'NO_COPIAR',headers:{Authorization:'NO_COPIAR'}})
  const direct=messages.at(-1)
  check('Verify file duration when transfer completes',direct.value.expectedSeconds,1331.5)
  check('Only the download bridge receives direct URL and episode ID',
    [direct.action,direct.value.source,direct.value.slug,direct.value.number,direct.value.height,direct.value.url===url,direct.value.hidden],
    ['download','jk','tercera','3',1080,true,false])
  for(const reason of ['protected','format','waiting','proxy']){
    control.download({reason,url})
    const {action,value}=messages.at(-1)
    check('Unavailable downloads omit URL · '+reason,[action,value.reason,value.url],['download',reason,''])
  }
  control.download({reason:'library',url})
  check('Existing downloads open the library',messages.at(-1).action,'downloads')
  check('Bridge discards unrelated headers and credentials without logging signatures',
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
    check('Outside playback Download opens the library',messages.at(-1).action,'downloads')
    const video=packet(own,1,'mov')
    nekoOffline(video)
    check('Bridge playback requires an index',!!played,false)
    nekoOffline({kind:'index',items:copies,prefer:true})
    for(const url of ['file:///tmp/archivo.mp4','https://cdn.example.com/p.mp4',video.url+'?token=otro',video.url+'.m3u8'])
      nekoOffline({...video,url})
    for(const patch of [{number:'2'},{slug:'otro'},{source:'jk'},{id:uuid(999)}])
      nekoOffline({...video,item:{...own,...patch}})
    check('Player rejects external paths and metadata mismatches',!!played,false)
    click('.resumeZone .hit[data-slug=tercera]')
    check('Prefer Downloads directs Continue Watching to local IDs without streaming',
      [!!played,messages.at(-1).action,messages.at(-1).value],[false,'localPlay',{id:third.id,restart:false}])
    nekoOffline(packet(third,2))
    const {item,api}=played
    check('Resume local playback at latest profile position with the contiguous next episode',
      [item.source,item.number,item.prev,item.next,api.resume(),api.offlineURL===packet(third,2).url],
      ['jk','3','','4',331,true])
    check('Offline mode avoids standby, server changes and remote preloading',
      [api.prepare('4',true),api.park({},331),!!api.fallback,api.art],[false,false,false,''])
    api.progress(item,331,600)
    const previous=snapshots()
    const mark=previous.history.find(row=>row.slug==='tercera'&&row.number==='3')
    check('Local playback updates history without storing local ID or URL',
      [mark?.source,mark?.seconds,JSON.stringify(mark).includes(third.id),JSON.stringify(mark).includes('neko-media:')],
      ['jk',331,false,false])
    api.play({number:'4'})
    check('Next requests the exact copy',[messages.at(-1).action,messages.at(-1).value],['localPlay',{id:fourth.id,restart:false}])
    nekoOffline(packet(fourth,3,'m4v'))
    check('Retain local position for episodes absent from history',played.api.resume(),fourth.seconds)
    check('Gaps and unrelated episodes cannot appear as neighbors',[played.item.prev,played.item.next],['3',''])
    played.api.play({number:'5'})
    check('Missing episodes open library without external playback',messages.at(-1).action,'downloads')
    nekoOffline({...packet(other,4),restart:true})
    played.api.pulse({seconds:0,mode:'media'})
    check('Private copies retain source and hide panel titles',
      [played.item.source,messages.at(-1).value.privateVideo,messages.at(-1).value.title],['hl',true,'Vídeo privado'])
    nekoOffline(video)
    check('Imports preserve local origin and individual progress',
      [played.item.source,played.item.prev,played.item.next,played.api.resume()],['local','','',52])
    played.api.pulse({seconds:65,mode:'media'})
    check('Imported videos hide file names',
      [messages.at(-1).value.privateVideo,messages.at(-1).value.title,messages.at(-1).value.label],[true,'Vídeo privado',''])
    nekoCommand('save')
    played.api.progress(played.item,65,600)
    check('Import progress belongs to the local session',
      [messages.at(-1).action,messages.at(-1).value],['localProgress',{id:own.id,seconds:65,lease:video.lease}])
    played.api.download({reason:'direct',url:video.url})
    check('Saving an open copy navigates to Downloads without duplication',messages.at(-1).action,'downloads')
    nekoOffline({...packet(own,5),restart:true})
    check('Restarting an import ignores saved time',played.api.resume(),0)
    check('Local playback avoids plan and catalog queries',calls,[])
    nekoCommand('back')
    check('Each switch and exit closes its session once',
      messages.slice(start).filter(m=>m.action==='localClosed').map(m=>m.value),[2,3,4,1,5].map(n=>uuid(200+n)))
    check('Exit returns control to the library',[!!played,document.body.classList.contains('watching')],[false,false])
    check('Personal files preserve series bookmarks and history',snapshots(),previous)
    check('Profiles retain no playback URLs or temporary permissions',
      /neko-media:|5ed30eb0-a6e6-42d2-8447-00000000020|Título privado|SOLO_DESCARGA/.test(JSON.stringify(stored())),false)
  }finally{
    for(const reset of restore)reset()
    if(played)nekoCommand('back')
    nekoOffline({kind:'index',items:[],prefer:false})
    await wait()
  }
}

const socialButton=label=>[...document.querySelectorAll('.nsx-social button')].find(b=>b.getAttribute('aria-label')===label)
async function checkCollections(){
  const title='Fin de semana'
  const field='.nc-dialog[open] .nc-name',done='.nc-dialog[open] footer .nc-primary'
  const setName=value=>{
    q(field).value=value
    q(field).dispatchEvent(new Event('input'))
  }
  const before=snapshots()
  click('.nc-create')
  setName('   ')
  check('Blank list names cannot be submitted',q(done).disabled,true)
  setName('  '+title+'  ')
  const pickerSearch=q('.nc-dialog[open] .nc-search input')
  pickerSearch.value='no matching title available'
  pickerSearch.dispatchEvent(new Event('input'))
  check('The list picker can be cleared without losing its name',!!q('.nc-entries .nc-explain'),true)
  click('.nc-dialog[open] .nf-clear')
  check('Clearing restores focus and the original name',[pickerSearch.value,document.activeElement===pickerSearch,q(field).value],['',true,'  '+title+'  '])
  const first='.nc-dialog[open] .nc-entries .nc-option'
  click(first)
  click(done)
  const current=()=>stored().collections
  const group=current()[0]
  check('Select an existing bookmark and create a named list in one step',
    [group.name,group.keys.length,q('.nc-switcher').textContent,before.saved.length],[title,1,title,stored().saved.length])
  const input=q('.nf-search input')
  check('The count belongs to the current collection',q('.nf-byline span').textContent,'1 título')
  input.value='no matching title available'
  input.dispatchEvent(new Event('input'))
  check('Filter count is visible and scoped to this list',q('.nf-byline span').textContent,'0 de 1 título')
  click('.nf-search .nf-clear')
  check('Clearing a filter keeps the selected collection and restores the count',
    [input.value,document.activeElement===input,q('.nf-byline span').textContent,q('.nc-switcher').textContent],['',true,'1 título',title])
  click('.nc-create')
  setName('FIN DE SEMANA')
  check('A duplicate list name offers feedback',[q(done).disabled,q(field).getAttribute('aria-invalid')],[true,'true'])
  nekoCommand('back')
  click('.nc-group>.nc-action:last-child')
  setName('Viernes')
  click(done)
  check('Rename preserves membership and identity',current(),[{...group,name:'Viernes'}])
  click('.nc-switcher')
  click('.nc-dialog[open] .nc-option')
  check('All saved titles are available again',q('.nc-switcher').textContent,'Todo lo guardado')
  click('.tile:has(.hit[data-slug=anilist-1]) .nc-organize')
  click('.nc-dialog[open] footer .nc-action')
  check('Removing a grouped title requires confirmation',!!q('.nc-dialog[open] .nc-danger'),true)
  nekoCommand('back')
  check('Cancel preserves the list and favorites',[current()[0].keys,snapshots()],[group.keys,before])
  click('.nc-switcher')
  click('.nc-dialog[open] .nc-option:nth-child(2)')
  click('.nc-group>.nc-action:last-child')
  click('.nc-dialog[open] footer .nc-action')
  click('.nc-dialog[open] .nc-danger')
  check('Delete only removes the group, never the saved titles or progress',[current(),snapshots()],[[],before])
  click('.nc-create')
  setName('Noche de cine')
  click(done)
  check('Creating an empty list reveals Add titles without a covering toast',
    [!!q('#nc-confirmation'),!!q('#notice.visible'),q('.favorites .status button')?.textContent], [true,false,'Añadir títulos'])
  check('An empty collection puts its own action before secondary library tools',
    !!q('.favorites .status + .nc-commands .nc-create.nc-action'),true)
  click('.favorites .status button')
  check('Add titles edits the new collection',q(field).value,'Noche de cine')
  click('.nc-dialog[open] footer .nc-action')
  click('.nc-dialog[open] .nc-danger')
  click('.nc-shared')
  check('Shared list action opens the corresponding social tab',socialButton('Listas')?.getAttribute('aria-pressed'),'true')
  socialButton('Cerrar').click()
  await wait()
}
async function checkUnlinkedFriends(){
  const start=messages.length
  check('Friends is a visible named primary destination',q('#bar nav [data-social-open] span')?.textContent,'Amigos')
  click('.nav-downloads')
  check('Downloads opens from Home without starting a player',messages.at(-1).action,'downloads')
  click('[data-social-open]')
  check('A separate installation can open Friends before linking a profile',
    [nekoTogether.isOpen(),socialButton('Amigos')?.getAttribute('aria-pressed'),!!socialButton('Conectar mi perfil'),
      !!socialButton('Tengo un ID'),!!q('.nsx-passport')],[true,'true',true,true,false])
  socialButton('Tengo un ID')?.click()
  check('Adding a friend distinguishes friendship from device pairing',
    [!!q('#nsx-add'),q('.nsx-social')?.textContent.includes('Para vincular otro dispositivo, usa Cuenta y sincronización'),
      !!socialButton('Conectar y continuar'),!!socialButton('Enviar solicitud')],[true,true,true,false])
  socialButton('Cerrar')?.click()
  await nekoDuo({kind:'friendCode',code:'ACD3F59KWP'})
  check('A friend link opens review on an unlinked device with no automatic invitation',
    [q('#nsx-add')?.value,!!socialButton('Conectar y continuar'),messages.slice(start).some(r=>r.action.startsWith('duo'))],
    ['ACD3F-59KWP',true,false])
  socialButton('Cerrar')?.click()
  await nekoDuo({kind:'roomActivity'})
  check('An alert link opens activity without joining, sharing or enabling notifications',
    [q('.nsx-social')?.dataset.page,!!socialButton('Conectar mi perfil'),messages.slice(start).some(r=>r.action.startsWith('duo'))],
    ['inbox',true,false])
  socialButton('Cerrar')?.click()
}

async function checkDuoPlayer(control){
  const synced=[]
  const onSync=e=>synced.push(e.detail)
  const reactions=()=>Array.from(document.querySelectorAll('.nwm-pop'),el=>el.dataset.kind)
  const room={kind:'room',paired:true,holding:true,ticket:'abc'}
  const sync={kind:'sync',identity:'jk/tercera/3',seconds:91.5,speed:1.25,paused:false,force:true}
  const reaction={kind:'reaction',value:'heart',identity:sync.identity,ticket:room.ticket}
  const action={type:'seek',seconds:126,speed:1.25,paused:true}
  window.addEventListener('neko-sync',onSync)
  try{
    control.duo()
    check('An active player opens Watch Together with a direct route to Friends',
      [nekoTogether.isOpen(),socialButton('Ver juntos')?.getAttribute('aria-pressed'),!!socialButton('Amigos')],[true,'true',true])
    socialButton('Entrar con enlace o QR')?.click()
    check('An unlinked profile can join a native room by link or QR',
      [messages.at(-1).action,nekoTogether.isOpen()],['duoJoin',false])
    control.duo()
    socialButton('Crear sala privada')?.click()
    await wait()
    check('A private room can be created without sending an invitation to the household',
      [messages.at(-1).action,nekoTogether.isOpen()],['duoLink',false])
    const mark=messages.length
    await nekoDuo({kind:'invite',name:'<i>Guest</i>',id:'old'})
    const stale=document.querySelector('.nj-join')
    check('The invitation only requests attention and renders names as text',
      [messages.slice(mark).map(m=>m.action),document.querySelector('.nj-inviter strong').textContent.includes('<i>Guest</i>'),!!document.querySelector('.nj-inviter i')],[['duoAttention'],true,false])
    await nekoDuo({kind:'invite',name:'Partner',id:'new'})
    stale.click()
    check('A replaced invitation cannot accept another room',messages.slice(mark).map(m=>m.action),['duoAttention','duoAttention'])
    document.querySelector('.nj-dismiss').click()
    check('Dismiss applies to just the visible invitation',[messages.at(-1).action,messages.at(-1).value],['duoDismiss','new'])
    await nekoDuo({kind:'invite',name:'Partner',id:'final'})
    document.querySelector('.nj-join').click()
    check('One click accepts the current invitation',[messages.at(-1).action,messages.at(-1).value,!!document.querySelector('.nj-invite')],['duoAccept','final',false])
    await nekoDuo({kind:'invite',name:'Partner',id:'withdrawn'})
    await nekoDuo({kind:'invite',id:''})
    check('Withdrawn invitations disappear',!!document.querySelector('.nj-invite'),false)
    await nekoDuo(room)
    check('Synced sessions suspend auto-advance without changing preferences',
      [document.body.classList.contains('neko-duo'),control.autoplay(),stored().autoNext],[true,false,true])
    control.duoAction(action)
    check('Player actions preserve time and speed',
      [messages.at(-1).action,messages.at(-1).value],['duoAction',action])
    for(const identity of ['jk/tercera/2','jk/otra/3','av/tercera/3',''])await nekoDuo({...sync,identity})
    check('Other sources, series and episodes cannot move playback time',synced,[])
    await nekoDuo(sync)
    check('Only the current episode receives all four synchronization fields',
      synced.map(({seconds,speed,paused,force})=>[seconds,speed,paused,force]),[[91.5,1.25,false,true]])
    for(const overrides of [{value:'unknown'},{ticket:'previous'},{ticket:''},{identity:'jk/tercera/2'},{identity:null}]){
      await nekoDuo({...reaction,...overrides})
    }
    check('Unknown, unbound and stale reactions stay off the video',reactions(),[])
    await nekoDuo(reaction)
    check('A reaction appears once in the shared overlay',reactions(),['heart'])
    await nekoDuo({...reaction,value:'kiss',mine:true})
    check('The newest reaction replaces the first',reactions(),['kiss'])
    const note={kind:'chat',text:'<i>text</i>',identity:sync.identity,ticket:room.ticket}
    await nekoDuo({...note,ticket:'previous'})
    check('Stale room text stays out of the player',!!document.querySelector('.nwm-note'),false)
    await nekoDuo(note)
    check('Incoming chat floats as plain text',
      [document.querySelector('.nwm-speech')?.textContent,!!document.querySelector('.nwm-speech i')],[note.text,false])
    await nekoDuo({...room,holding:false})
    await nekoDuo(sync)
    check('Unsynced rooms have no control over advancement or position',[control.autoplay(),synced.length],[true,1])
    await nekoDuo({kind:'room',paired:false})
    await nekoDuo(sync)
    await nekoDuo(reaction)
    check('Leaving disables rooms and discards pending reactions and adjustments',
      [document.body.classList.contains('neko-duo'),control.autoplay(),synced.length,reactions().length,!!document.querySelector('.nwm-note')],[false,true,1,0,false])
  }finally{
    window.removeEventListener('neko-sync',onSync)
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
    check('Rooms reject expired codes, unrelated sources and invalid paths before catalog access',
      [requests,!!played,officialVisits()],[[],false,visits])
    const pending=nekoDuo({...open,slug:'duo-pendiente'})
    await nekoDuo({...room,ticket:'nueva'})
    resolvePending(fake('duo-pendiente'))
    await pending
    check('Old invitations cannot start playback after room changes',!!played,false)
    await nekoDuo(room)
    const failures=()=>messages.filter(m=>m.action==='duoError').length
    const before=failures()
    for(const slug of ['duo-privado','duo-genero','duo-incorrecto'])await nekoDuo({...open,slug})
    check('Private or unrelated cards are rejected with panel feedback',[!!played,failures()-before],[false,3])
    globalThis.nekoHosts=['video.invalid']
    for(const source of ['jk','av','tio']){
      if(source!=='jk')Catalog.adapters.set(source,{
        ...adapter(source),
        episode:async(slug,number)=>({...fake(slug,source),number,embeds:{SUB:[{url:'https://video.invalid/embed-prueba'}]}})
      })
      const slug='duo-prueba-'+source
      requests.length=0
      await nekoDuo({...open,slug,source})
      check('Invitation for '+source+' resolves local details and opens the exact episode from zero',
        [requests[0],played?.item.source,played?.item.slug,played?.item.number,played?.api.resume()],
        [[slug,source],source,slug,'3',0])
      if(played)nekoCommand('back')
      await wait()
    }
    check('Video invitations never launch external links or channels',officialVisits(),visits)
  }finally{
    await nekoDuo({kind:'room',paired:false})
    Catalog.series=series
    if(hosts===undefined)delete globalThis.nekoHosts
    else globalThis.nekoHosts=hosts
    for(const [key,value] of adapters)if(value)Catalog.adapters.set(key,value);else Catalog.adapters.delete(key)
    Catalog.reset()
  }
}
async function checkLobbyPlayback(){
  const idle={kind:'room',paired:false}
  const waiting={...idle,waiting:true,host:true,holding:true,automatic:true}
  const host={...waiting,waiting:false,paired:true,follow:true}
  const guest={...host,follow:false,host:false,holding:false}
  const play=()=>click('.resumeZone .hit')
  const adapterBefore=Catalog.adapters.get('av'),open=NekoPlan.open
  const visits=officialVisits()
  try{
    for(const [phase,event] of [
      ['inviting',waiting],['connecting',{...waiting,host:false}],['awaiting the host',guest],
      ['counting down',{...guest,automatic:false,holding:true,ticket:'starting'}]
    ]){
      await nekoDuo(event)
      const before=messages.length
      play()
      check('Manual play returns to the lobby while '+phase,
        [!!played,messages.slice(before).map(m=>m.action)],[false,['duoJoin']])
    }
    await nekoDuo(idle)
    Catalog.adapters.set('av',adapter('av'))
    let complete
    NekoPlan.open=item=>({canRetry:()=>true,take:()=>new Promise(resolve=>{complete=(changes={})=>resolve({...item,...changes})})})
    await nekoDuo(host)
    play()
    const loading=!!q('.playerHost')
    await nekoDuo(idle)
    check('Leaving removes the loading player without waiting for the network',[loading,!!q('.playerHost')],[true,false])
    await nekoDuo(host)
    complete()
    await wait()
    check('A new host session cannot inherit a previous room pick',[!!played,!!q('.playerHost')],[false,false])
    await nekoDuo(idle)
    play()
    await nekoDuo(waiting)
    complete()
    await wait()
    check('An earlier solo request cannot autoplay while an invitation is pending',[!!played,!!q('.playerHost')],[false,false])
    await nekoDuo(host)
    for(const replacement of [{source:'yt'},{isAdult:true}]){
      play()
      complete(replacement)
      await wait()
      check('Lobby rejects incompatible provider fallback '+JSON.stringify(replacement),
        [!!played,!!q('.playerHost .status'),officialVisits()],[false,true,visits])
      nekoCommand('back')
      await wait()
    }
    play()
    await nekoDuo(host)
    complete()
    await wait()
    check('Repeated room events preserve the selected episode behind a pause gate',
      [played?.api.startPaused,played?.api.waitForRoom()],[true,true])
    const switched=played?.api.fallback?.(23,false)
    complete()
    await wait()
    check('A retry cannot bypass the countdown or lose the requested position',
      [switched,played?.api.startPaused,played?.api.resume()],[true,true,23])
  }finally{
    if(q('.playerHost'))nekoCommand('back')
    await nekoDuo(idle)
    NekoPlan.open=open
    if(adapterBefore)Catalog.adapters.set('av',adapterBefore)
    else Catalog.adapters.delete('av')
  }
}
async function runAll(){
try{
  await checkUnlinkedFriends()
  const migrated=NekoLibrary.restoreState({}, {saved:[{slug:'serie'}]}, {saved:[{slug:'serie'}]})
  check('Migration preserves both sources for a shared ID',migrated.saved.map(x=>x.source),['jk','hl'])
  check('Home combines both catalogs',!!q('.issue-latest .hit[data-source=hl]')&&!!q('.issue-latest .hit[data-source=jk]'),true)
  check('Continue Watching suggests E3 after completed E2 and partial E1',q('.resumeZone .hit[data-slug=serie]')?.dataset.number,'3')
  check('Completing E1 allows E2',q('.resumeZone .hit[data-slug=otra]')?.dataset.number,'2')
  check('Featured title also suggests E3',q('.hero-copy .white')?.textContent,'Siguiente · E3')
  check('Crunchyroll matches follow Continue Watching',!!q('.resumeZone + .roll-rail'),true)
  check('Regional picks link to integrated catalog series',cardIds('.roll-rail'),['jk:serie'])
  check('JKAnime matches show country and season',
    [q('.roll-rail .roll-country')?.textContent,q('.roll-rail .roll-tag')?.textContent],['Colombia','T1'])
  check('Crunchyroll rows follow progress order',cardIds('.resumeZone'),['jk:serie','jk:otra','jk:tercera'])
  check('Home retains releases from both sources',cardIds('.issue-latest'),['jk:serie','jk:otra','jk:tercera','hl:lista'])
  const card=q('.resumeZone .hit[data-slug=serie]').closest('.tile')
  card.querySelector('[aria-label="Quitar de Seguir viendo"]').click()
  check('Removing from Continue Watching hides the series',!!q('.resumeZone .hit[data-slug=serie]'),false)
  check('Removing from Continue Watching preserves E2 history',stored().history?.some(v=>v.slug==='serie'&&v.number==='2'),true)
  check('E1 release retains progress bar',!!q('.issue-latest [data-slug=serie] .progress'),true)
  click('.hero-copy .dark')
  await wait()
  check('Details retain watched status for E2',q('.chapter[data-number="2"] .chapter-label small')?.textContent,'Visto')
  check('Details retain E1 progress',!!q('.chapter[data-number="1"] .progress'),true)
  check('Details suggest E3',q('.detail-copy .white')?.textContent,'Siguiente · E3')
  check('Crunchyroll remains alongside Neko playback and episode list',
    [!!q('.sheet .roll-open:not(.primary-out)'),!!q('.detail-copy .white:not(.roll-open)'),q('.sheet .chapter')?.closest('[aria-setsize]')?.getAttribute('aria-setsize')],
    [true,true,'18'])
  check('Both platforms fit minimum width with accessible labels',detailButtonsFit(),true)
  check('Home and details open official sites only on request',officialVisits(),[])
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
  check('Queries include both verified IDs and exclude history',
    ratingCalls.map(row=>[row.provider,row.mal,row.anilist,row.movie,Object.keys(row).length]),
    [['mal',777,8921,false,4],['imdb',777,8921,false,4]])
  check('Pending responses never block playback or other ratings',
    [q('.review-toggle')?.getAttribute('aria-busy'),q('.review-mark strong')?.textContent,!!q('.detail-copy .white')],['true','8,2 / 10',true])
  click('.review-toggle')
  check('Comparison expands votes without opening another site',[!!q('.reviews.expanded'),q('.review-entry[data-kind=mal] .review-votes')?.textContent,officialVisits()], [true,'9.435 votos',[]])
  releaseIMDb(JSON.stringify({id:'tt1234567',score:8.8,scale:10,votes:100210,scope:'series',date:'2026-01-02'}))
  await wait()
  check('Late IMDb data updates the open breakdown',
    [q('.review-toggle')?.getAttribute('aria-expanded'),q('.review-mark strong')?.textContent,document.querySelectorAll('.review-entry').length],['true','8,4 / 10',3])
  check('Ratings fit minimum width',q('.reviews').scrollWidth<=q('.reviews').clientWidth,true)
  nekoCommand('back')
  check('Back collapses ratings and preserves details and focus',
    [q('.review-toggle')?.getAttribute('aria-expanded'),q('.review-toggle')===document.activeElement,!!q('.chapter')],['false',true,true])
  delete webkit.messageHandlers.ratings
  // Mounted row count depends on the height of the introduction and journal.
  const mounted=new Set()
  const readEpisodes=()=>{
    for(const chapter of document.querySelectorAll('.sheet .chapter'))mounted.add(Number(chapter.dataset.number))
  }
  readEpisodes()
  press('.sheet .chapter','End')
  for(let attempt=0;attempt<40&&!q('.chapter[data-number="18"]');attempt++)await wait()
  readEpisodes()
  check('Both episode pages remain keyboard accessible with all rows',
    [...mounted].sort((a,b)=>a-b),Array.from({length:18},(_,i)=>i+1))
  press('.sheet .chapter','Home')
  q('.backdrop').scrollTop=0
  await wait()
  const beforeVisit=snapshots()
  click('.sheet .roll-open')
  await wait()
  check('The official link opens once in the browser',officialVisits(),[['provider',nekoSeriesCO[0].url]])
  check('Opening Crunchyroll preserves progress and bookmarks',snapshots(),beforeVisit)
  check('The link leaves details on the next episode without parallel playback',
    [!!played,q('.detail-copy .white')?.textContent],[false,'Siguiente · E3'])
  click('.detail-copy .white')
  await wait()
  check('Primary play still opens E3 in Neko',
    [played?.item.source,played?.item.slug,played?.item.number,officialVisits().length],['jk','serie','3',1])
  nekoCommand('back')
  await wait()
  nekoCommand('back')
  await checkOffline()
  const book=globalThis.profileBook
  globalThis.profileBook={active:'recovering'}
  const recovered=(changes={})=>window.dispatchEvent(new CustomEvent('neko-recovered',{detail:{
    profileId:'recovering',source:'jk',slug:'tercera',number:'3',seconds:337,duration:600,...changes
  }}))
  const recoverButton=()=>q('#notice.visible .nc-now')
  recovered({profileId:'other'})
  recovered({source:'hl'})
  recovered({seconds:Infinity})
  recovered({slug:'../other'})
  check('Only this profile can recover a valid public position',!!recoverButton(),false)
  recovered()
  check('A restored shell offers a choice without autoplay',[!!played,recoverButton()?.textContent],[false,'Reanudar'])
  globalThis.profileBook.active='other'
  recoverButton()?.click()
  check('Switching profiles revokes a pending resume',!!played,false)
  globalThis.profileBook.active='recovering'
  recovered()
  recoverButton()?.click()
  await wait()
  check('Resume uses the interrupted episode and latest pulse, ahead of disk history',
    [played?.item.slug,played?.item.number,played?.api.resume(played.item)],['tercera','3',337])
  recovered()
  check('An old recovery cannot interrupt playback',!!recoverButton(),false)
  nekoCommand('back')
  globalThis.profileBook=book
  await wait()
  click('.resumeZone .hit[data-slug=tercera]')
  check('Resume supplies the saved position',played.api.resume(played.item),331)
  const control=played.api
  const transport=[]
  const listen=e=>transport.push(e.detail)
  window.addEventListener('neko-transport',listen)
  nekoCommand('toggle')
  nekoCommand('forward')
  window.removeEventListener('neko-transport',listen)
  check('Panel controls reach the player',transport,['toggle','forward'])
  control.mini()
  check('Neko bridge requests the floating player',messages.at(-1).action,'mini')
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  const now=messages.at(-1)
  check('Eligible solo playback offers recovery',now.value.canRecover,true)
  control.cast()
  check('Screen picker requests exclude video data',[messages.at(-1).action,messages.at(-1).value],['cast',''])
  control.airplay(true,true)
  check('AirPlay sends only status and compatibility',[messages.at(-1).action,messages.at(-1).value],['airplay',{active:true,compatible:true}])
  let openedPicker=0,fullEvents=0
  const pickTV=()=>openedPicker++,didResize=()=>fullEvents++
  window.addEventListener('neko-cast',pickTV)
  window.addEventListener('neko-full',didResize)
  nekoCommand('pickAirPlay')
  nekoCommand('tvOn')
  check('Request the video menu and activate the TV window',[openedPicker,fullEvents,document.body.matches('.neko-tv.full')],[1,1,true])
  nekoCommand('tvOff')
  check('Exit returns the window to Mac',[fullEvents,document.body.matches('.neko-tv,.full')],[2,false])
  window.removeEventListener('neko-cast',pickTV)
  window.removeEventListener('neko-full',didResize)
  check('Panel shows active episode position',[now.action,now.value.seconds,now.value.label],['pulse',331,'E3'])
  check('Player pulse identifies episode and privacy status',
    [now.value.source,now.value.slug,now.value.number,now.value.privateVideo],['jk','tercera','3',false])
  checkDownload(control)
  await checkDuoPlayer(control)
  const previousSource=played.item.source
  played.item.source='hl'
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  check('Private catalog titles stay out of the panel',[messages.at(-1).value.title,messages.at(-1).value.label],['Vídeo privado',''])
  check('Room panel receives the private video flag',messages.at(-1).value.privateVideo,true)
  control.download({reason:'direct',url:'https://cdn.example.com/private.mp4'})
  check('Download bridge marks private content and omits label',
    [messages.at(-1).value.hidden,messages.at(-1).value.label],[true,''])
  played.item.source=previousSource
  const oldGenres=played.item.genres
  played.item.genres=['Adultos']
  control.pulse({seconds:331,duration:600,speed:1,mode:'media',paused:false})
  check('Sensitive genres also hide details',[messages.at(-1).value.title,messages.at(-1).value.privateVideo],['Vídeo privado',true])
  played.item.genres=oldGenres
  nekoCommand('sleepEnd')
  check('Timer suspends auto-advance',control.autoplay(),false)
  control.finished()
  check('End timer preserves previous preference',[messages.at(-1).action,control.autoplay()],['sleepDone',true])
  played.api.progress(played.item,0,600)
  nekoCommand('back')
  const countPulse=messages.length
  control.cast()
  control.airplay(true,true)
  control.download({reason:'direct',url:'https://cdn.example.com/old.mp4'})
  control.pulse({seconds:500,mode:'media'})
  control.duoAction({type:'play',seconds:500,speed:1,paused:false})
  check('Closed details cannot update the status bar',messages.length,countPulse)
  check('Returning to zero prevents E2 resume from Continue Watching',!!q('.resumeZone .hit[data-slug=tercera]'),false)
  click('.issue-recent .hit[data-slug=tercera]')
  await wait()
  check('Returning to zero retains E3 as preferred episode',q('.detail-copy .white')?.textContent,'Reproducir · E3')
  click('.detail-copy .white')
  check('Reopening starts E3 at zero',[played.item.number,played.api.resume(played.item)],['3',0])
  nekoCommand('back')
  await wait()
  nekoCommand('back')

  await checkDuoInvitations()
  await checkLobbyPlayback()
  nekoCommand('saved')
  await checkCollections()
  const copy={id:'test',source:'jk',slug:'serie',number:'3'}
  nekoOffline({kind:'index',items:[copy,null,{...copy,id:''},{...copy,slug:'../video'},{...copy,number:3}],prefer:false})
  check('My List counts valid index entries only',q('.nf-downloads strong')?.textContent,'Descargas · 1')
  click('.nf-downloads')
  check('My List header opens Downloads',messages.at(-1).action,'downloads')
  nekoOffline({kind:'index',items:[],prefer:false})
  check('My List immediately reflects the empty index',q('.nf-downloads strong')?.textContent,'Descargas')
  const episodes=JKCatalog.episodes
  Catalog.reset()
  JKCatalog.episodes=async()=>{throw Error('Connection interrupted')}
  click('.library .hit[data-slug=anilist-1]')
  await wait()
  check('Connection failures during episode verification allow retry',q('.sheet .status h2')?.textContent,'No se pudo buscar la serie')
  check('Failed attempts preserve bookmarks',stored().saved[0],alias)
  JKCatalog.episodes=episodes
  click('.sheet .status .white')
  await wait()
  check('International bookmarks resolve within the catalog',q('.sheet')?.dataset.slug,'serie')
  check('Save recognizes the bookmark',q('.detail-copy .save')?.getAttribute('aria-pressed'),'true')
  check('Saving retains the original bookmark position',[stored().saved[0].slug,stored().saved[0].legacyBookmarks],['serie',[alias]])
  nekoCommand('back')
  nekoCommand('home')
  await wait()
  check('Home recognizes the same saved entry as My List',q('.hero-copy .save')?.getAttribute('aria-pressed'),'true')
  click('.hero-copy .save')
  check('Home removes saved entries without duplication',stored().saved.some(row=>['serie','anilist-1'].includes(row.slug)),false)
  nekoCommand('saved')
  click('.library .hit[data-slug=anilist-2]')
  await wait()
  check('Merge duplicate series bookmarks while preserving other seasons',stored().saved.map(v=>v.slug),['otra','anilist-3'])
  check('Merge retains episode and previous bookmark',[stored().saved[0].number,stored().saved[0].legacyBookmarks],['4',[secondAlias]])
  nekoCommand('save')
  check('⌘D removes the resolved bookmark without duplication',stored().saved,[anotherSeason])
  nekoCommand('back')
  click('.library .hit[data-slug=anilist-3]')
  await wait()
  check('Another season cannot replace the bookmark',q('.sheet')?.dataset.slug,'anilist-3')
  nekoCommand('back')
  const copies=['edicion-a','edicion-b'].map(slug=>({...fake(slug),title:anotherSeason.title}))
  const editions={list:async()=>({items:copies}),series:async slug=>copies.find(x=>x.slug===slug),episodes}
  check('Two playable matches prevent automatic migration',await NekoPlatforms.inCatalog([anotherSeason],[],'',editions),[])
  nekoCommand('home')
  await wait()

  submit('https://jkanime.net/serie/17/')
  await wait()
  check('Explicit links take precedence over history',q('.chapter.jumped')?.dataset.number,'17')
  nekoCommand('reload')
  await wait()
  check('⌘R retains link target',q('.detail-copy .white')?.textContent,'Reproducir · E17')
  check('⌘R preserves position and selection',q('.chapter.jumped')?.dataset.number,'17')
  check('Reload retains the Crunchyroll option',!!q('.sheet .roll-open'),true)
  const beforePaste=snapshots()
  click('.sheet .roll-open')
  check('Opening the external service from E17 preserves selection and history',
    [q('.chapter.jumped')?.dataset.number,snapshots(),!!played],['17',beforePaste,false])
  click('.detail-copy .white')
  await wait()
  check('Pasted episodes play in Neko even for Crunchyroll series',
    [played?.item.source,played?.item.number,officialVisits().length],['jk','17',2])
  nekoCommand('back')
  await wait()
  nekoCommand('back')
  submit('https://hentaila.com/media/lista/28')
  await wait()
  check('Links allow nonconsecutive numbering',q('.chapter.jumped')?.dataset.number,'28')
  check('The other catalog omits Crunchyroll alternatives',!!q('.sheet .roll-open'),false)
  click('.ep-tools .ep-edge')
  await wait()
  check('First returns to episode 1',q('.chapter')?.dataset.number,'1')
  entered('.ep-search','22')
  await wait()
  check('Search finds E22 among 18 episodes',q('.chapter.jumped')?.dataset.number,'22')
  entered('.ep-search','17')
  await wait()
  check('Search rejects absent numbers next to the input',[q('.ep-error').textContent.includes('no aparece'),q('.ep-search').getAttribute('aria-invalid'),q('.chapter.jumped')?.dataset.number],[true,'true','22'])
  nekoCommand('back')
  submit('https://jkanime.net/lenta/2/')
  press('#query','Escape')
  releaseSlow()
  await wait()
  check('Escape cancels pending links',!!q('.sheet'),false)
  if(q('.sheet'))nekoCommand('back')

  const beforePreference=snapshots()
  const initialLatest=cardIds('.issue-latest')
  nekoCommand('settings')
  click('#nf-tab-1')
  const sleepLink='.nf-pane:not([hidden]) .nj-link[aria-haspopup=dialog]'
  check('Playback offers check-ins before entering a room',!!q(sleepLink)?.offsetWidth,true)
  for(const [previous,next] of [[45,0],[0,45]]){
    click(sleepLink)
    check('Sleep preferences restore '+previous+' without a session mute',
      [q('.nci-editor[open] .nci-radio:checked')?.value,q('.nci-editor[open] .nci-mute')?.hidden],[String(previous),true])
    click('.nci-editor[open] .nci-radio[value="'+next+'"]')
    click('.nci-editor[open] .nci-primary')
    await wait()
    check('Check-in interval persists '+next+' on the active profile',[stored().checkInInterval,!!q('.nci-editor[open]')],[next,false])
  }
  click('#nf-tab-2')
  const priority='[data-key=prioritizeCR]'
  check('Regional priority starts enabled',q(priority)?.getAttribute('aria-checked'),'true')
  click(priority)
  check('Disabling priority persists in settings', [q(priority)?.getAttribute('aria-checked'),stored().prioritizeCR],['false',false])
  nekoCommand('back')
  await wait()
  check('Disabling priority preserves all releases',cardIds('.issue-latest').sort(),initialLatest.sort())
  check('Disabling priority removes the regional Home row',!!q('.roll-rail'),false)
  check('Priority changes retain watched episodes and favorites',snapshots(),beforePreference)
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Details retain Neko and the official link with priority disabled',
    [!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)'),!!q('.chapter')],[true,true,true])
  nekoCommand('back')
  nekoCommand('settings')
  click(priority)
  check('Reactivating priority preserves library data',[stored().prioritizeCR,snapshots()],[true,beforePreference])
  check('Initial account region is Colombia',q('select.roll-region')?.value,'CO')
  click('#nf-tab-2')
  {
    const region=q('select.roll-region')
    check('Readable country selector links to availability note',
      [region.offsetHeight>=36,document.getElementById(region.getAttribute('aria-describedby'))===q('.roll-credit')],[true,true])
  }
  await changeCountry('MX')
  nekoCommand('back')
  await wait()
  check('Colombian offers require local verification for priority in Mexico',!!q('.roll-rail .hit[data-slug=serie]'),false)
  check('Region changes preserve series from both catalogs',cardIds('.issue-latest').sort(),initialLatest)
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Other regions retain Neko playback and optional Crunchyroll link',
    [!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)'),!!q('.chapter')],[true,true,true])
  nekoCommand('back')
  nekoCommand('settings')
  check('Preferences retains Mexico on reopen',q('select.roll-region')?.value,'MX')
  await changeCountry('CO')
  nekoCommand('back')
  await wait()
  check('Returning to Colombia restores priority series',cardIds('.roll-rail'),['jk:serie'])
  check('Region changes never open sites or modify progress and favorites',[officialVisits().length,snapshots()],[2,beforePreference])

  nekoCommand('settings')
  click('[data-key=remember]')
  check('Disabling history removes progress bars',!!q('.issue-latest .progress'),false)
  check('Other source history stays active',stored().rememberHL,true)
  click('[data-key=remember]')
  check('Reactivating history restores progress',!!q('.issue-latest .progress'),true)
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
      check('Default data saver tip',tip(),'save')
      check('Compact panel fits without overflow',measured(),[true,true,true,true])
      click('.nt-more')
      check('Canceling skips save',[tip(),stored()],['pause',previous])
      click('.nt-apply')
      check('Pausing after an episode affects only auto-advance',[stored(),q('[data-key=autoNext]').getAttribute('aria-checked')],[{...previous,autoNext:false},'false'])
      check('Accessible undo',q('.nt-apply').getAttribute('aria-label'),'Deshacer')
      click('.nt-apply')
      check('Undo preserves other settings',[tip(),stored()],['save',previous])
      click('.nt-apply')
      check('Data saver updates its switch',[stored(),q('[data-key=prefetch]').getAttribute('aria-checked')],[{...previous,prefetch:false},'false'])
      click('[data-key=prefetch]')
      check('Manual changes are preserved',[tip(),stored(),q('.nt-apply').getAttribute('aria-label')],['save',previous,'Desactivar precarga'])
      const stale=q('.nt-apply')
      nekoCommand('back')
      stale.click()
      check('Dismissed tips cannot save changes',stored(),previous)
      for(let i=0;i<4;i++)nekoRoutes.record('av/1/sample',{at:Date.now()-100+i,play:180,load:2,height:1080,wait:6,cuts:4,fail:false})
      nekoCommand('settings')
      check('Simulated stalls suggest prioritizing smoothness',tip(),'smooth')
      click('.nt-apply')
      check('Smoothness preserves other preferences',[nekoRoutes.priority,stored()],['smooth',previous])
      click('.nt-apply')
      check('Undoing Smoothness restores priority',nekoRoutes.priority,'auto')
      click('[data-key=remember]')
      check('No prior session suggestions without progress',tip(),'save')
      click('[data-key=remember]')
      check('Restoring progress reactivates analysis',tip(),'smooth')
      nekoRoutes.clear()
      nekoCommand('back')
      nekoCommand('settings')
      check('Clearing metrics removes stall advice',tip(),'save')
    }finally{
      for(const [key,descriptor] of savedNetwork){
        if(descriptor)Object.defineProperty(navigator,key,descriptor)
        else delete navigator[key]
      }
    }
  }
  check('Preloading is available after refresh',q('[data-key=prefetch]')?.getAttribute('aria-checked'),'true')
  click('[data-key=prefetch]')
  check('Data saver preserves catalog-specific auto-advance',[stored().prefetch,stored().autoNext,stored().autoNextHL],[false,true,false])
  click('[data-key=prefetch]')
  check('Reactivating preload requires no history changes',stored().prefetch,true)
  click('[data-key=ratingsOnline]')
  check('Disabling external ratings persists',stored().ratingsOnline,false)
  nekoCommand('back')
  const callsBefore=platformQueries.length
  click('.issue-recent .hit[data-slug=serie]')
  await new Promise(resolve=>setTimeout(resolve,305))
  check('Disabled ratings trigger no queries',
    [q('.reviews')?.hidden,platformQueries.length-callsBefore,!!q('.chapter')],[true,0,true])
  nekoCommand('back')
  nekoCommand('settings')
  click('[data-key=ratingsOnline]')
  check('Reactivating ratings preserves preload',[stored().ratingsOnline,stored().prefetch],[true,true])
  click('[data-key=autoNext]')
  click('[data-key=autoNextHL]')
  check('Autoplay persists per source',[stored().autoNext,stored().autoNextHL],[false,true])
  click('[aria-label="Borrar progreso"]')
  check('First click preserves history',stored().history.length>0,true)
  click('[aria-label="Confirmar borrado"]')
  check('Clearing history removes the bar card',messages.filter(m=>m.action==='deskResume').at(-1)?.value,null)
  check('Confirmation clears history via the native channel',[messages.at(-1).action,stored().history],['clearProgress',[]])
  check('Empty history hides quick access',q('#resumeQuick').hidden,true)
  check('Clearing refreshes the cover',!!q('.resumeZone .hit, .issue-latest .progress'),false)
  for(const key of ['jk','hl']){
    const saved=[{slug:'guardado'}]
    nekoImport[key]={history:[sample('serie',1)],saved}
    check(key+' remains absent from merged history',NekoLibrary.restoreState(initialState,nekoImport.jk,nekoImport.hl).history,[])
    nekoCommand('settings')
    check(key+' allows independent legacy history deletion',q('[aria-label="Borrar progreso"]').disabled,false)
    click('[aria-label="Borrar progreso"]')
    const count=messages.filter(m=>m.action==='clearProgress').length
    click('[aria-label="Confirmar borrado"]')
    check(key+' disappears on confirmation while preserving favorites',[nekoImport[key].history,nekoImport[key].saved],[[],[{slug:'guardado'}]])
    check(key+' reports deletion to the app',messages.filter(m=>m.action==='clearProgress').length,count+1)
  }
  nekoCommand('settings')
  check('No history remains to clear',q('[aria-label="Borrar progreso"]').disabled,true)
  nekoCommand('back')

  const savedHome=JKCatalog.home
  JKCatalog.home=async()=>{throw Error('Offline')}
  nekoCommand('reload')
  await wait()
  check('Partial availability appears without listing servers',q('#profile').title.includes('Catálogo parcial'),true)
  check('The other source remains visible',!!q('.issue-latest [data-source=hl]'),true)
  check('Colombian picks avoid claiming local availability during JKAnime failure',!!q('.roll-rail'),false)
  JKCatalog.home=savedHome
  nekoCommand('reload')
  await wait()
  check('Recovery dismisses the notice',q('#profile').classList.contains('partial'),false)

  const seriesJK=JKCatalog.series
  const listJK=JKCatalog.list
  const beforeEmpty=snapshots()
  JKCatalog.series=async slug=>slug==='serie'?{...fake('serie'),total:0}:seriesJK(slug)
  JKCatalog.episodes=async(show,n)=>show.slug==='serie'?{items:[],total:0,pages:1}:episodes(show,n)
  Catalog.reset()
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Linked details without episodes offer Crunchyroll',
    [!!q('.sheet .roll-open.primary-out'),!!q('.sheet .chapter'),!!q('.detail-copy .white:not(.roll-open)')],[true,false,false])
  check('Missing episodes never launch the browser automatically',[officialVisits().length,!!played],[2,false])
  click('.sheet .roll-open')
  check('External entries without episodes preserve library and keep player closed',
    [officialVisits().at(-1),snapshots(),!!played],[['provider',nekoSeriesCO[0].url],beforeEmpty,false])
  nekoCommand('back')
  JKCatalog.series=seriesJK
  JKCatalog.episodes=async()=>{throw Error('Offline test')}
  Catalog.reset()
  click('.issue-recent .hit[data-slug=serie]')
  await wait()
  check('Network errors retain Neko playback and offer retry',
    [!!q('.detail-copy .white:not(.roll-open)'),!!q('.sheet-main .status button'),officialVisits().length],[true,true,3])
  JKCatalog.episodes=episodes
  click('.sheet-main .status button')
  await wait()
  check('Retry restores Neko episodes and the official alternative',
    [!!q('.chapter'),!!q('.sheet .roll-open'),!!q('.detail-copy .white:not(.roll-open)')],[true,true,true])
  nekoCommand('back')
  submit('otra')
  await wait()
  check('Exact local matches outrank partial priority titles',q('.grid .hit')?.dataset.slug,'otra')
  submit('serie')
  await wait()
  const localHits=cardIds('.grid')
  click('.results .platform-search')
  await wait()
  check('International search avoids duplicating Neko editions',cardIds('.grid'),localHits)
  const queries=[]
  JKCatalog.list=async request=>{queries.push(request.q);return listJK(request)}
  await chooseRemote()
  check('International results retain all local titles and add one external edition',
    [cardIds('.grid').filter(s=>!s.startsWith('official:')).sort(),document.querySelectorAll(officialCard).length],
    [localHits.slice().sort(),1])
  check('Adding external results never opens links or starts playback',[officialVisits().length,!!played],[3,false])
  queries.length=0
  click(officialCard)
  await wait()
  check('Opening external results rechecks titles in JKAnime',queries.includes(remoteTitle),true)
  check('Missing integrated matches offer the official link without opening it',
    [!!q('.sheet .roll-open.primary-out'),!!q('.detail-copy .white:not(.roll-open)'),!!played,officialVisits().length],[true,false,false,3])
  check('External detail controls fit minimum width',detailButtonsFit(),true)
  const beforeRemote=snapshots()
  click('.sheet .roll-open')
  check('External series use their own Crunchyroll addresses',officialVisits().at(-1),['provider',remoteURL])
  check('Links never create watched episodes, saved entries or local playback',[snapshots(),!!played],[beforeRemote,false])
  click('.sheet .save')
  check('The list picker waits for confirmation and keeps private saves separate from sharing',
    [!!q('.nc-dialog[open]'),!!q('.nc-dialog .nc-share'),snapshots()],[true,false,beforeRemote])
  click('.nc-dialog[open] .nc-primary')
  const externalBookmark=stored().saved.find(row=>row.title===remoteTitle)
  check('My List accepts series without local episodes',externalBookmark?.source,'official')
  nekoCommand('back')
  nekoCommand('saved')
  await wait()
  const bookmarkSelector='.library .hit[data-slug="'+externalBookmark?.slug+'"]'
  click(bookmarkSelector)
  await wait()
  check('Reopening a bookmark retains the official link',!!q('.sheet .roll-open'),true)
  nekoCommand('back')
  const localReplacement={...fake('orbit-zero'),title:remoteTitle,id:'4212'}
  JKCatalog.list=async request=>request.q===remoteTitle?{items:[localReplacement],page:1,pages:1,filters:{}}:listJK(request)
  JKCatalog.series=async slug=>slug===localReplacement.slug?localReplacement:seriesJK(slug)
  Catalog.reset()
  click(bookmarkSelector)
  await wait()
  check('Returning Neko episodes restore details and primary playback',
    [q('.sheet')?.dataset.source,!!q('.chapter'),!!q('.detail-copy .white:not(.roll-open)')],['jk',true,true])
  check('Local editions replace external bookmarks without duplicates or lost favorites',
    stored().saved.map(row=>row.slug),[localReplacement.slug,...beforeRemote.saved.map(row=>row.slug)])
  check('Availability checks never reopen Crunchyroll',officialVisits().length,4)
  nekoCommand('back')
  JKCatalog.list=listJK
  JKCatalog.series=seriesJK
  Catalog.reset()
  nekoCommand('home')
  await wait()

  const ratingsBefore=snapshots()
  let finishOld
  webkit.messageHandlers.ratings={postMessage:async raw=>{
    if(JSON.parse(raw).provider==='mal')throw Error('Offline')
    return new Promise(resolve=>{finishOld=resolve})
  }}
  click('.issue-recent .hit[data-slug=serie]')
  await new Promise(resolve=>setTimeout(resolve,330))
  check('Provider failure leaves received ratings visible',
    [q('.review-mark strong')?.textContent,typeof finishOld,!!q('.chapter')],['8,4 / 10','function',true])
  nekoCommand('back')
  const beforePrivate=platformQueries.length
  click('.issue-recent .hit[data-source=hl]')
  await wait()
  check('Second title belongs to the other catalog',q('.sheet')?.dataset.source,'hl')
  finishOld(JSON.stringify({id:'tt1234567',score:9.2,scale:10,votes:22,scope:'series'}))
  await new Promise(resolve=>setTimeout(resolve,290))
  check('Late IMDb responses never update the next card',!!q('.sheet .review-entry[data-kind=imdb]'),false)
  check('Private entries skip rating networks',platformQueries.length,beforePrivate)
  check('Comparison preserves progress and favorites',snapshots(),ratingsBefore)
  if(played)nekoCommand('back')
  if(q('.sheet'))nekoCommand('back')
  delete webkit.messageHandlers.ratings
  const platforms=webkit.messageHandlers.platforms
  const originalLookup=platforms.postMessage
  let deliver
  platforms.postMessage=title=>title==='otra'?new Promise(resolve=>{deliver=resolve}):originalLookup(title)
  click('.issue-recent .hit[data-slug=otra]')
  await wait()
  check('Slow availability checks never delay Neko episodes',
    [typeof deliver,!!q('.chapter'),!!q('.detail-copy .white')],['function',true,true])
  nekoCommand('back')
  click('.issue-recent .hit[data-slug=tercera]')
  await wait()
  deliver(JSON.stringify({data:{Page:{media:[linkedTitle(9932,'otra',remoteURL)]}}}))
  await wait()
  check('Closed detail responses cannot affect the next title',
    [q('.sheet')?.dataset.slug,!!q('.sheet .roll-open'),!!q('.chapter')],['tercera',false,true])
  platforms.postMessage=originalLookup
  nekoCommand('back')

  submit('serie')
  await wait()
  submit('https://jkanime.net/serie/17/')
  await wait()
  check('Pasting a link from results opens details',q('.sheet')?.dataset.slug,'serie')
  nekoCommand('back')
  check('Closing details restores results and text',[!!q('.results'),q('#query').value,q('#searchbox').classList.contains('expanded')],[true,'serie',true])
  nekoCommand('back')
  await wait()
  nekoCommand('search')
  q('#query').value='otra'
  q('#query').dispatchEvent(new Event('input'))
  nekoCommand('settings')
  await new Promise(resolve=>setTimeout(resolve,450))
  check('Deferred search keeps Preferences open',!!q('.settings'),true)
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
  check('Optional regional query checks the specific season',lookups,[{region:'CO',season:1,title:'otra'}])
  check('Offers without exact addresses allow Crunchyroll search and Neko playback',
    [q('.sheet .roll-open span')?.textContent,!!q('.detail-copy .white'),!!q('.chapter'),officialVisits().length],
    ['Buscar en Crunchyroll',true,true,4])
  nekoCommand('back')
  globalThis.tmdbConfigured=false
  delete webkit.messageHandlers.availability
  check('UI omits catalog selectors and other platform buttons',!!q('#changeSource,.source-menu,.other-platforms,.provider-open,.provider-out'),false)
  check('New releases include both catalogs',!!q('.issue-latest [data-source=jk]')&&!!q('.issue-latest [data-source=hl]'),true)
  check('Optional Crunchyroll access remains',!!q('.roll-rail'),true)
  check('Official links open only on explicit actions',
    officialVisits(),[...Array.from({length:3},()=>['provider',nekoSeriesCO[0].url]),['provider',remoteURL]])
  const alt={...fake('serie','av'),entries:sequence.filter(n=>n!=='2').map(number=>({number})),total:17}
  Catalog.adapters.set('av',{
    series:async()=>alt, list:async()=>({items:[alt],page:1,pages:1}),
    episodes:async(show,page=1)=>({items:show.entries.slice((page-1)*16,page*16).map(ep=>({...show,...ep})),total:17,pages:2}),
    episode:async()=>{throw Error('No copy available')}
  })
  Catalog.reset()
  submit('https://animeav1.com/media/serie')
  const numbers=()=>[...document.querySelectorAll('.chapter')].map(b=>b.dataset.number)
  // The virtual grid mounts nearby rows only. Use the keyboard to visit
  // all 18 positions including those initially outside the viewport.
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
  check('Fill a numbering gap with verified E2 without duplicating E3',
    [q('.detail-count')?.textContent,mergedNumbers,q('.chapter.jumped')?.dataset.number],['18',sequence,'1'])
  click('.ep-edge[aria-label="Ver últimos episodios"]')
  await wait()
  check('Latest episodes appear once without pagination',[
    numbers().slice(-2),new Set(numbers()).size===numbers().length,!!q('.ep-tools .dropdown,.ep-page,.ep-arrow'),q('.chapter.jumped')?.dataset.number
  ],[['17','18'],true,false,'18'])
  click('.ep-edge[aria-label="Ver primeros episodios"]')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Marking the middle episode watched avoids playback',[q('.detail-copy .white')?.innerText,!!played],['Siguiente · E2',false])
  check('History retains verified destination after catalog switches',stored().history[0]?.following?.source,'jk')
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Undo clears the mark and retains details',[q('.seen-toggle[data-number="1"]')?.getAttribute('aria-pressed'),!!q('.sheet')],['false',true])
  click('.chapter[data-number="1"]')
  await wait()
  check('Missing copies automatically switch to the same episode',[played?.item.source,played?.item.number,played?.item.next],['jk','1','2'])
  played.api.progress(played.item,93,600)
  nekoCommand('back')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  click('.seen-toggle[data-number="1"]')
  await wait()
  check('Undoing a mark preserves exact playback position',stored().history[0].seconds,93)
  nekoCommand('back')
  await wait()
  nekoCommand('resume')
  await wait()
  check('Shortcut uses shared progress without requesting a source',[played?.item.number,played?.api.resume()],['1',93])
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
  check('Integrated video opens a session with title, token and position',[session?.title,!!session?.token,session?.resume],['constelacion · Episodio 1',true,0])
  nekoChannel({...session,type:'progress',duration:900,seconds:95})
  nekoChannel({...session,type:'progress',duration:900,seconds:301,token:'caducado'})
  check('Prior sessions cannot change history',stored().history[0]?.seconds,95)
  nekoChannel({...session,type:'closed',duration:900,seconds:97})
  await wait()
  check('Closing integrated playback updates Continue Watching',q('#resumeQuick').title.includes('constelacion'),true)
  click('.detail-copy .white')
  const resumed=messages.filter(m=>m.action==='watchProvider').at(-1)?.value
  check('New sessions resume the same video at the exact position',[resumed?.resume,resumed?.token!==session?.token],[97,true])
  nekoChannel({...resumed,type:'ended',duration:900,seconds:900})
  nekoChannel({...resumed,type:'closed',duration:900,seconds:899})
  await wait()
  check('Integrated video completion prepares the next episode',q('.detail-copy .white')?.innerText,'Siguiente · E2')
  check('Integrated sessions never open browsers',officialVisits().filter(row=>row[0]!=='watchProvider').length,4)
  if(globalThis.checkLists)await checkLists()
  if(globalThis.checkCinema)await checkCinema()
  nekoCommand('home')
  await wait()
  nekoCommand('profile')
  check('Profile panel opens with statistics',document.querySelectorAll('.ns-stat b').length,4)
  check('Activity occupies one row',new Set([...document.querySelectorAll('.ns-stat')].map(n=>n.offsetTop)).size,1)
  check('Profile displays a vector avatar',q('.ns-id .neko-avatar')?.tagName,'svg')
  click('.ns-link[data-tab=manage]')
  check('The chooser marks exactly one active profile',document.querySelectorAll('.ns-face[aria-current=true]').length,1)
  check('The chooser does not duplicate the sidebar shortcuts',document.querySelectorAll('.ns-switch').length,0)
  const activeName=q('.ns-face[aria-current=true] span').textContent
  click('.ns-edit-mode')
  check('Editing uses a nib instead of switching profiles',!!q('.ns-modifying .ns-face .glyph-nib'),true)
  click('.ns-face[aria-current=true]')
  check('The editor loads the selected name',q('.ns-name').value,activeName)
  click('.ns-editor .ns-quiet')
  check('Cancel returns to the chooser without saving',q('.ns-face[aria-current=true] span').textContent,activeName)
  click('.ns-face[aria-current=true]')
  if(globalThis.checkProfile)await checkProfile()
  click('.ns-edit-genres')
  click('.ns-tags button[data-genre="Acción"][data-key="genres"]')
  check('Genre choice persists',stored().genres,['Acción'])
  click('.nr-interview')
  check('Onboarding opens at step one',q('.nw-dialog').dataset.step,'0')
  click('.nw-tag[data-genre="Aventura"]')
  click('.nw-skip')
  check('Skipping preserves previous preferences',stored().genres,['Acción'])
  await checkWelcome()
  click('.nr-interview')
  click('.nw-tag[data-genre="Aventura"]')
  click('.nw-next')
  check('Favorites exclude mature entries',[...document.querySelectorAll('.nw-card')].every(b=>NekoTaste.allowed(b.item)),true)
  click('.nw-next')
  click('.nw-format[data-format="movie"]')
  click('.nw-avoid[data-genre="Terror"]')
  click('.nw-next')
  check('Drafts require confirmation before saving',stored().preferredFormat,'any')
  check('Review settings before saving',q('.nw-dialog').dataset.step,'3')
  click('.nw-save')
  check('Onboarding saves all fields together',[stored().onboardingDone,stored().preferredFormat,stored().genres,stored().avoidGenres],[true,'movie',['Acción','Aventura'],['Terror']])
  click('.ns-outline')
  {
    const selected=()=>q('.nv-picker .nv-current').textContent
    const original=selected(),color=q('.ns-colors button[aria-pressed=true]')
    const seen=new Set()
    for(const tab of document.querySelectorAll('.nv-sets button')){
      tab.click()
      const group=document.querySelectorAll('.ns-avatars button')
      check('Each collection shows eight cats',group.length,8)
      for(const face of group)if(face.querySelector('.nv-cat g[class]'))seen.add(face.getAttribute('aria-label'))
    }
    check('All avatar names and animated drawings are available',seen.size,24)
    check('Browsing keeps the profile selection',selected(),original)
    click('.ns-avatars button[data-avatar="23"]')
    check('The last avatar is independent of the profile color',[selected(),color.getAttribute('aria-pressed')],['Toast','true'])
    click('.nv-set')
    click('.ns-preview')
    check('Replay reveals the selected character',q('.ns-avatars button[aria-pressed=true]')?.dataset.avatar,'23')
    click('.nv-roll')
    check('The dice always picks a different character',selected()!=='Toast',true)
  }
  check('Editor offers eight colors',document.querySelectorAll('.ns-colors button').length,8)
  {
    const input=q('.ns-name')
    const initial=input.value
    for(const text of ['', '   ']){
      input.value=text
      q('.ns-editor').requestSubmit()
      const note=document.getElementById(input.getAttribute('aria-describedby'))
      check('Blank names show inline feedback and regain focus',
        [input.getAttribute('aria-invalid'),!!note?.textContent,document.activeElement===input],['true',true,true])
      input.value=initial
      input.dispatchEvent(new Event('input'))
      check('Correcting the name clears warnings without saving',[input.hasAttribute('aria-invalid'),note?.textContent],[false,''])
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
  check('Catalog mode responds with the requested title first',q('.ns-open strong')?.textContent,'serie')
  check('Conversation persists',stored().conversation?.length,1)
  click('.ns-pick button[data-vote=likes]')
  check('Positive feedback persists',stored().likes.map(x=>x.slug),['serie'])
  click('.ns-pick button[data-vote=dislikes]')
  check('Feedback types are mutually exclusive',[stored().likes.length,stored().dislikes.map(x=>x.slug)],[0,['serie']])
  click('.ns-open')
  await wait()
  check('Card opens details within Neko',q('.sheet:not([inert])')?.dataset.slug,'serie')
  click('.nr-read')
  check('An empty analysis explains why it has no reading',q('.nr-reader .nr-empty').innerText,'Aún no tengo suficiente información sobre este título.')
  check('No empty disclosure, spinner or remote prompt on a blank title',
    [q('.nr-context').hidden,!!q('.nr-reader .nr-deepen'),q('.nr-quote').getAttribute('aria-busy')],[true,false,'false'])
  check('The analysis trigger identifies the open inline reader',
    q('.nr-read').getAttribute('aria-controls'),q('.nr-reader').id)
  click('.nr-read')
  check('Analysis collapses',!!q('.nr-reader'),false)
  nekoCommand('back')
  await wait()
  check('Back restores chat',q('.ns-companion:not([hidden]) .ns-input')!=null,true)
  click('.ns-chat-privacy')
  click('[data-key=rememberChat]')
  check('Disabling storage deletes conversation',stored().conversation,[])
  click('[data-tab=chat]')
  await ask('Mi teléfono es «300 555 0101»')
  check('Mika skips messages containing phone numbers',q('.ns-question')===null,true)
  await ask('Busca «serie»')
  check('Temporary chat replies without saving',[!!q('.ns-answer'),stored().conversation.length],[true,0])
  click('.ns-chat-privacy')
  click('[data-key=rememberChat]')
  click('[data-tab=chat]')
  check('Reactivating storage never restores temporary turns',[!!q('.ns-answer'),stored().conversation.length],[false,0])
  nekoCommand('back')
  check('Closing releases library focus',[q('#bar').inert,q('#main').inert],[false,false])
  check('No JavaScript errors',errors,[])
}catch(err){lines.push('Error '+String(err)+' '+String(err.stack)+' '+JSON.stringify(errors))}
return lines.join('\n')
}
