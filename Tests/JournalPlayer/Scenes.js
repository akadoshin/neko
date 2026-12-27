// El montaje, el editor, los controles y el lector de subtítulos son los de la app.
// El vídeo local es el H.264 generado por el banco de reproducción sin red.
const state={history:[],saved:[],likes:[],dislikes:[],genres:[],avoidGenres:[],prefetch:false}
let writes=0,tracking=true,jump
const journal=NekoJournal.connect({el,btn,icon,state,remember:()=>tracking,notice:s=>post('notice',s),
  persist:()=>writes++,sameShow:(a,b)=>a.slug===b.slug,completed:()=>false,preferred:()=>null,
  continuing:()=>[],cover:()=>'',pic:()=>el('span'),play:r=>{jump=r}})
const sceneTest=async url=>{
  const v=mount(url,4,'series',true)
  await until(()=>mode()==='media'&&v.currentTime>4.1&&!v.paused&&v.getVideoPlaybackQuality().totalVideoFrames>1,'Se reproducen fotogramas H.264 antes de abrir Escenas')
  click('play')
  await until(()=>v.paused,'El vídeo queda en pausa para guardar la marca')
  const open=async()=>{
    click('settings')
    const button=q('.np-panel .nj-button')
    if(!button||!button.clientWidth)throw Error('No se renderizó el acceso a escenas')
    button.scrollIntoView({block:'center',behavior:'instant'})
    button.click()
    await delay(80)
    if(!q('dialog.nj[open]')||!q('.np-panel').hidden)throw Error('No se abrió el editor en lugar de los ajustes')
  }
  const action=label=>{
    const control=[...document.querySelectorAll('.nj button')].find(b=>b.textContent.includes(label))
    if(!control)throw Error('Falta '+label)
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
    panel.scrollWidth<=panel.clientWidth+1,'Diálogo visible, accesible y ajustado al reproductor')
  const launch=q('.np-panel .nj-launch'),head=q('.nj-head'),cross=q('.nj-close')
  test(parseFloat(getComputedStyle(launch).borderRadius)<=10&&['flex-start','flow-start'].includes(getComputedStyle(launch).justifyContent)&&
    launch.querySelector('.glyph-right'),'Escenas conserva la fila de ajustes, sin óvalo y con indicador de apertura')
  test(head.getBoundingClientRect().right-cross.getBoundingClientRect().right<26&&cross.clientWidth>=40&&
    !!q('.nj-context')&&!!q('.nj-timeline'),'Cierre en el extremo derecho y contexto de la marca')
  test(!q('.nj input[type=number]')&&q('.nj-offset').hidden&&
    getComputedStyle(q('.nj-pick input')).opacity==='0'&&q('.nj-pick').clientWidth>=110,
    'Selector propio, sin controles de desfase o borrado en vacío ni campos numéricos del navegador')
  field.focus()
  test(document.activeElement===field&&getComputedStyle(field).outlineStyle==='none'&&
    (!field.matches(':focus')||getComputedStyle(field).boxShadow!=='none'),
    'El campo recibe el foco sin un segundo anillo del sistema')
  field.value='Vuelta a casa'
  field.dispatchEvent(new KeyboardEvent('keydown',{key:'k',bubbles:true,cancelable:true}))
  test(v.paused,'Escribir en el nombre de la escena no activa el reproductor')
  action('Guardar escena')
  await delay(90)
  const pin=state.journal.pins[0]
  test(pin?.label===field.value&&pin.time===Math.floor(v.currentTime)&&pin.row.number==='1'&&writes===1&&
    !q('dialog.nj')&&last('notice')==='Escena guardada','Se conserva el episodio y la posición de la escena')
  await open()
  const intro=q('.nj [aria-label="Fin de la apertura en segundos"]')
  intro.value='0:65'
  action('Usar este punto')
  test(intro.getAttribute('aria-invalid')==='true'&&q('.nj-warning').textContent&&writes===1,
    'Un minuto mal formado deja el diálogo abierto con un aviso propio')
  intro.value='40'
  action('Usar este punto')
  test(intro.getAttribute('aria-invalid')==='true'&&writes===1,'El salto debe quedar antes del final del vídeo')
  intro.value='0:10'
  q('.nj-step .glyph-plus').parentElement.click()
  test(intro.value==='0:11'&&!q('.nj-warning').textContent,'El botón de suma admite minutos y segundos y retira el aviso')
  intro.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}))
  test(intro.value==='0:10'&&v.paused,'Las flechas ajustan el punto sin activar el reproductor')
  intro.value='12'
  action('Usar este punto')
  await delay(90)
  test(!q('.nj-skip').hidden&&writes===2,'La edición ofrece el salto de apertura configurado')
  q('.nj-skip').click()
  await until(()=>v.currentTime===12&&!v.seeking&&q('.nj-skip').hidden,'Saltar la apertura conserva la pausa y oculta el botón')
  await open()
  test(q('.nj-step input').value==='0:12','La edición recuerda el salto en minutos y segundos')
  action('Quitar salto')
  await delay(90)
  goto(4)
  await until(()=>!v.seeking&&v.currentTime===4&&q('.nj-skip').hidden,'La opción de salto se puede quitar')
  await open()
  const subtitle=q('.nj-subtitle')
  test((await file('vacío.srt','')).includes('No encontré')&&subtitle.hidden&&q('.nj-offset').hidden,
    'Sin una pista válida solo se muestra el aviso de carga')
  const result=await file('prueba.srt','1\r\n00:00:03,100 --> 00:00:06,500\r\n<b>¡Hola!</b>\nSegunda línea\n\n2\n00:00:10,000 --> 00:00:13,000\nHasta mañana')
  test(result.startsWith('2 ')&&!subtitle.hidden&&subtitle.textContent==='¡Hola!\nSegunda línea'&&!subtitle.children.length,'SRT de dos líneas, sin importar etiquetas como HTML')
  const offset=q('.nj [aria-label="Desfase en segundos"]')
  test(!q('.nj-offset').hidden&&q('.nj-details .nj-info').textContent==='prueba.srt','Se identifica la pista al completar la carga')
  offset.value='-0,2'
  offset.dispatchEvent(new Event('change'))
  q('.nj-offset .glyph-plus').parentElement.click()
  test(offset.value==='-0,1'&&!subtitle.hidden,'Se admite coma decimal y se avanza en décimas de segundo')
  offset.value='301'
  offset.dispatchEvent(new Event('change'))
  test(offset.getAttribute('aria-invalid')==='true'&&!subtitle.hidden,'El desfase incorrecto no se aplica')
  offset.value='2.5'
  offset.dispatchEvent(new Event('change'))
  test(subtitle.hidden,'Un desfase positivo retrasa el texto')
  await closeDialog()
  goto(7)
  await until(()=>!v.seeking&&!subtitle.hidden&&subtitle.textContent.startsWith('¡Hola!'),'Los subtítulos siguen la posición desplazada')
  await open()
  test(q('.nj-details .nj-info').textContent==='prueba.srt'&&q('.nj-offset input').value==='2,5','El nombre y el desfase sobreviven al cierre del editor')
  const status=await file('otro.vtt','WEBVTT\n\n00:04.000 --> 00:06.000 align:start\nViento del sur\n')
  test(status.startsWith('1 ')&&subtitle.textContent==='Viento del sur','WebVTT con minutos y ajustes de posición')
  test((await file('mal.srt','vacío')).includes('No encontré')&&subtitle.textContent==='Viento del sur'&&
    q('.nj-details .nj-info').textContent==='otro.vtt','Una sustitución fallida muestra el error y conserva la pista en uso')
  test((await file('grande.vtt','x'.repeat(2500001))).includes('demasiado grande'),'Se rechazan archivos que superan el límite')
  await file('otro.vtt','WEBVTT\n\n00:04.000 --> 00:06.000\nUna línea')
  action('Quitar subtítulos')
  await delay(90)
  test(subtitle.hidden&&!q('dialog.nj'),'Quitar subtítulos actualiza la pantalla')
  await open()
  test(q('.nj-offset').hidden&&q('.nj-offset input').value==='0,0'&&!q('.nj-details .nj-info').title,'Quitar borra el nombre y el desfase')
  await closeDialog()
  close(v)
  journal.open(pin.row,{episodes:()=>[pin.row]})
  action('Descargas')
  action('Guardar al reproducir')
  test(journal.auto(pin.row)&&!journal.auto({...pin.row,source:'local'})&&!journal.auto({...pin.row,adult:true}),'La descarga automática se habilita para una sola serie apta')
  globalThis.nekoLimitPrefetch=true
  test(!journal.auto(pin.row),'La red restringida impide guardar automáticamente')
  globalThis.nekoLimitPrefetch=false
  tracking=false
  test(!journal.auto(pin.row),'La preferencia de historial se respeta')
  tracking=true
  action('Desactivar para esta serie')
  test(!journal.auto(pin.row),'La descarga automática se puede desactivar')
  await closeDialog()
  journal.open()
  action('Escenas')
  test(q('.nj-card').textContent.includes('Vuelta a casa'),'La escena aparece en la bitácora')
  q('.nj-card').click()
  await delay(90)
  test(jump?.jumpTime===pin.time,'La tarjeta solicita retomar el instante marcado')
  const again=mount(url,0,'series',true,jump.jumpTime)
  await until(()=>mode()==='media'&&again.currentTime>=pin.time&&again.currentTime<pin.time+1&&!again.paused,'La marca reabre el vídeo real en el punto elegido')
  close(again)
  journal.open()
  action('Escenas');action('Quitar escena')
  test(!state.journal.pins.length&&!q('.nj-card'),'Eliminar una marca actualiza la bitácora')
  test(document.activeElement===q('.nj-tabs [aria-pressed=true]'),'Eliminar la única escena devuelve el foco a Escenas')
  action('Sincronizar')
  const profile=JSON.stringify({format:'neko-journal-1',saved:[],history:[]})
  await file('perfil.json',profile)
  test(!!q('.nj-merge'),'Se puede revisar un perfil válido antes de combinar')
  await file('grande.json','x'.repeat(6000001))
  test(!q('.nj-merge'),'Un archivo demasiado grande invalida la confirmación del perfil anterior')
  await file('perfil.json',profile)
  await file('dañado.json','{')
  test(!q('.nj-merge'),'Un archivo dañado no puede importar el perfil anterior')
  await closeDialog()
  const movie=mount(url,0,'film',true)
  await until(()=>mode()==='media','Reproducción de una película del catálogo')
  await open()
  test(q('.nj-scene')&&!q('.nj input[aria-label^="Fin de la apertura"]')&&q('.nj input[type=file]'),
    'En películas se marcan escenas sin ofrecer saltos de apertura de serie')
  await closeDialog()
  close(movie)
  const hidden=mount(url,0,'film')
  await until(()=>mode()==='media','Reproducción privada para comprobar opciones')
  await open()
  test(!q('.nj [aria-label="Nombre de la escena"]')&&!q('.nj input[aria-label^="Fin de la apertura"]')&&q('.nj input[type=file]'),'Un fichero privado permite subtítulos sin guardar su identidad')
  await closeDialog()
  close(hidden)
}
