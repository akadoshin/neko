// Use the real app mount, editor, controls and subtitle reader.
// The offline playback harness generates this local H.264 video.
const state={history:[],saved:[],likes:[],dislikes:[],genres:[],avoidGenres:[],prefetch:false}
let writes=0,tracking=true,jump
const journal=NekoJournal.connect({el,btn,icon,state,remember:()=>tracking,notice:s=>post('notice',s),
  persist:()=>writes++,sameShow:(a,b)=>a.slug===b.slug,completed:()=>false,preferred:()=>null,
  continuing:()=>[],cover:()=>'',pic:()=>el('span'),play:r=>{jump=r}})
const sceneTest=async url=>{
  const v=mount(url,4,'series',true)
  await until(()=>mode()==='media'&&v.currentTime>4.1&&!v.paused&&v.getVideoPlaybackQuality().totalVideoFrames>1,'H.264 frames play before opening Scenes')
  click('play')
  await until(()=>v.paused,'Video pauses to save the bookmark')
  const open=async()=>{
    click('settings')
    const button=q('.np-panel .nj-button')
    if(!button||!button.clientWidth)throw Error('Scene controls did not render')
    button.scrollIntoView({block:'center',behavior:'instant'})
    button.click()
    await delay(80)
    if(!q('dialog.nj[open]')||!q('.np-panel').hidden)throw Error('Expected the editor instead of settings')
  }
  const action=label=>{
    const control=[...document.querySelectorAll('.nj button')].find(b=>b.textContent.includes(label))
    if(!control)throw Error('Missing '+label)
    control.scrollIntoView({block:'nearest',behavior:'instant'});control.click()
  }
  const file=async(name,source)=>{
    const dt=new DataTransfer()
    dt.items.add(new File([source],name,{type:'text/plain'}))
    const input=q('.nj input[type=file]')
    input.files=dt.files
    input.dispatchEvent(new Event('change',{bubbles:true}))
    await delay(150)
    return q('.nj [role=status]').textContent
  }
  const closeDialog=async()=>{q('.nj-close').click();await delay(90)}
  await open()
  const panel=q('.nj'),field=q('.nj [aria-label="Nombre de la escena"]')
  test(!!field&&panel.clientWidth>200&&panel.getBoundingClientRect().bottom<=innerHeight+1&&
    panel.scrollWidth<=panel.clientWidth+1,'Visible accessible dialog fits the player')
  const launch=q('.np-panel .nj-launch'),head=q('.nj-head'),cross=q('.nj-close')
  test(parseFloat(getComputedStyle(launch).borderRadius)<=10&&['flex-start','flow-start'].includes(getComputedStyle(launch).justifyContent)&&
    launch.querySelector('.glyph-right'),'Scenes retains settings row and opening indicator without oval')
  test(head.getBoundingClientRect().right-cross.getBoundingClientRect().right<26&&cross.clientWidth>=40&&
    !!q('.nj-context')&&!!q('.nj-timeline'),'Close button at far right with bookmark context')
  test(!q('.nj input[type=number]')&&q('.nj-offset').hidden&&
    getComputedStyle(q('.nj-pick input')).opacity==='0'&&q('.nj-pick').clientWidth>=110,
    'Custom picker hides empty offset and removal controls and native number fields')
  field.focus()
  test(document.activeElement===field&&getComputedStyle(field).outlineStyle==='none'&&
    (!field.matches(':focus')||getComputedStyle(field).boxShadow!=='none'),
    'Focus has one ring without a second system outline')
  field.value='Vuelta a casa'
  field.dispatchEvent(new KeyboardEvent('keydown',{key:'k',bubbles:true,cancelable:true}))
  test(v.paused,'Editing scene name does not activate player controls')
  action('Guardar escena')
  await delay(90)
  const pin=state.journal.pins[0]
  test(pin?.label===field.value&&pin.time===Math.floor(v.currentTime)&&pin.row.number==='1'&&writes===1&&
    !q('dialog.nj')&&last('notice')==='Escena guardada','Scene stores episode and position')
  await open()
  const intro=q('.nj [aria-label="Fin de la apertura en segundos"]')
  intro.value='0:65'
  action('Usar este punto')
  test(intro.getAttribute('aria-invalid')==='true'&&q('.nj-warning').textContent&&writes===1,
    'Malformed minutes keep the dialog open with inline feedback')
  intro.value='40'
  action('Usar este punto')
  test(intro.getAttribute('aria-invalid')==='true'&&writes===1,'Skip point must precede video end')
  intro.value='0:10'
  q('.nj-step .glyph-plus').parentElement.click()
  test(intro.value==='0:11'&&!q('.nj-warning').textContent,'Add button accepts minutes and seconds and clears warning')
  intro.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}))
  test(intro.value==='0:10'&&v.paused,'Arrow keys adjust position without triggering playback')
  intro.value='12'
  action('Usar este punto')
  await delay(90)
  test(!q('.nj-skip').hidden&&writes===2,'Edition offers configured opening skip')
  q('.nj-skip').click()
  await until(()=>v.currentTime===12&&!v.seeking&&q('.nj-skip').hidden,'Skipping opening preserves pause and hides button')
  await open()
  test(q('.nj-step input').value==='0:12','Edition remembers skip in minutes and seconds')
  action('Quitar salto')
  await delay(90)
  goto(4)
  await until(()=>!v.seeking&&v.currentTime===4&&q('.nj-skip').hidden,'Skip option can be removed')
  await open()
  const subtitle=q('.nj-subtitle')
  test((await file('vacío.srt','')).includes('No encontré')&&subtitle.hidden&&q('.nj-offset').hidden,
    'Without a valid track only the loading notice appears')
  const result=await file('prueba.srt','1\r\n00:00:03,100 --> 00:00:06,500\r\n<b>¡Hola!</b>\nSegunda línea\n\n2\n00:00:10,000 --> 00:00:13,000\nHasta mañana')
  test(result.startsWith('2 ')&&!subtitle.hidden&&subtitle.textContent==='¡Hola!\nSegunda línea'&&!subtitle.children.length,'Two-line SRT without HTML interpretation')
  const offset=q('.nj [aria-label="Desfase en segundos"]')
  test(!q('.nj-offset').hidden&&q('.nj-details .nj-info').textContent==='prueba.srt','Track identified after loading')
  offset.value='-0,2'
  offset.dispatchEvent(new Event('change'))
  q('.nj-offset .glyph-plus').parentElement.click()
  test(offset.value==='-0,1'&&!subtitle.hidden,'Decimal comma and tenth-second increments supported')
  offset.value='301'
  offset.dispatchEvent(new Event('change'))
  test(offset.getAttribute('aria-invalid')==='true'&&!subtitle.hidden,'Invalid offset ignored')
  offset.value='2.5'
  offset.dispatchEvent(new Event('change'))
  test(subtitle.hidden,'Positive offset delays text')
  await closeDialog()
  goto(7)
  await until(()=>!v.seeking&&!subtitle.hidden&&subtitle.textContent.startsWith('¡Hola!'),'Subtitles follow shifted position')
  await open()
  test(q('.nj-details .nj-info').textContent==='prueba.srt'&&q('.nj-offset input').value==='2,5','Name and offset survive closing editor')
  const status=await file('otro.vtt','WEBVTT\n\n00:04.000 --> 00:06.000 align:start\nViento del sur\n')
  test(status.startsWith('1 ')&&subtitle.textContent==='Viento del sur','WebVTT with minutes and position settings')
  test((await file('mal.srt','vacío')).includes('No encontré')&&subtitle.textContent==='Viento del sur'&&
    q('.nj-details .nj-info').textContent==='otro.vtt','Failed replacement reports error and preserves active track')
  test((await file('grande.vtt','x'.repeat(2500001))).includes('demasiado grande'),'Oversized files rejected')
  await file('otro.vtt','WEBVTT\n\n00:04.000 --> 00:06.000\nUna línea')
  action('Quitar subtítulos')
  await delay(90)
  test(subtitle.hidden&&!q('dialog.nj'),'Removing subtitles updates display')
  await open()
  test(q('.nj-offset').hidden&&q('.nj-offset input').value==='0,0'&&!q('.nj-details .nj-info').title,'Removal clears name and offset')
  await closeDialog()
  close(v)
  journal.open(pin.row,{episodes:()=>[pin.row]})
  action('Descargas')
  action('Guardar al reproducir')
  test(journal.auto(pin.row)&&!journal.auto({...pin.row,source:'local'})&&!journal.auto({...pin.row,adult:true}),'Automatic download applies to one eligible series')
  globalThis.nekoLimitPrefetch=true
  test(!journal.auto(pin.row),'Constrained networks prevent automatic saving')
  globalThis.nekoLimitPrefetch=false
  tracking=false
  test(!journal.auto(pin.row),'History preference respected')
  tracking=true
  action('Desactivar para esta serie')
  test(!journal.auto(pin.row),'Automatic download can be disabled')
  await closeDialog()
  journal.open()
  action('Escenas')
  test(q('.nj-card').textContent.includes('Vuelta a casa'),'Scene appears in journal')
  q('.nj-card').click()
  await delay(90)
  test(jump?.jumpTime===pin.time,'Card requests resume from bookmark')
  const again=mount(url,0,'series',true,jump.jumpTime)
  await until(()=>mode()==='media'&&again.currentTime>=pin.time&&again.currentTime<pin.time+1&&!again.paused,'Bookmark opens real video at selected time')
  close(again)
  journal.open()
  action('Escenas');action('Quitar escena')
  test(!state.journal.pins.length&&!q('.nj-card'),'Deleting bookmark updates journal')
  test(document.activeElement===q('.nj-tabs [aria-pressed=true]'),'Removing only scene returns focus to Scenes')
  action('Sincronizar')
  const profile=JSON.stringify({format:'neko-journal-1',saved:[],history:[]})
  await file('perfil.json',profile)
  test(!!q('.nj-merge'),'Valid profiles support review before merge')
  await file('grande.json','x'.repeat(6000001))
  test(!q('.nj-merge'),'Oversized files invalidate previous profile confirmation')
  await file('perfil.json',profile)
  await file('dañado.json','{')
  test(!q('.nj-merge'),'Corrupt files cannot import previous profile')
  await closeDialog()
  const movie=mount(url,0,'film',true)
  await until(()=>mode()==='media','Catalog movie playback')
  await open()
  test(q('.nj-scene')&&!q('.nj input[aria-label^="Fin de la apertura"]')&&q('.nj input[type=file]'),
    'Movies support scene bookmarks without series intro skips')
  await closeDialog()
  close(movie)
  const hidden=mount(url,0,'film')
  await until(()=>mode()==='media','Private playback to verify settings')
  await open()
  test(!q('.nj [aria-label="Nombre de la escena"]')&&!q('.nj input[aria-label^="Fin de la apertura"]')&&q('.nj input[type=file]'),'Private files support subtitles without saving identity')
  await closeDialog()
  close(hidden)
}
