async function testBuffer(){
  function countWrites(v){
    let value=v.currentTime
    const writes=[]
    Object.defineProperty(v,'currentTime',{configurable:true,get:()=>value,set:t=>{value=t;writes.push(t)}})
    return writes
  }
  const change=at=>{
    const control=q('.np-progress')
    control.value=at
    control.dispatchEvent(new Event('input'))
  }
  await test('Un vídeo de cuatro minutos se descarta antes de emitir progreso y se retoma la copia válida',async()=>{
    const reported=[],started=[]
    run({},{number:1151,info:{runtime:'24 min'},resume:515,
      airVideo:v=>{
        v.duration=seen.length?1440:240
        v.addEventListener('playing',()=>started.push(v.duration))
      },report:(_,pos,total)=>reported.push(total)})
    await ready('B')
    assert(media().currentTime===515&&started.join()==='1440'&&!reported.includes(240),'Se mostró la pista rechazada o se perdió el punto de inicio')
    assert(nekoRoutes.rejected('jk/1/a',{source:'jk',number:'1151',slug:'local'}),'El fallo no se vinculó al episodio')
    assert(!nekoRoutes.read('jk/1/a'),'Se confundió un recurso incorrecto con una red lenta')
  })
  await test('No se usa un vídeo de muestra aunque coincida la duración',async()=>{
    run({},{airVideo:v=>Object.defineProperty(v,'currentSrc',{value:seen.length?'https://media.invalid/program.mp4':'https://media.invalid/demo.mp4'})})
    await ready('B')
    assert(clicks.join()==='B','Cambio de copia incorrecto')
  })
  await test('Una serie de episodios breves puede durar cuatro minutos',async()=>{
    run({},{info:{runtime:'4 min'},airVideo:v=>v.duration=240})
    await ready('A')
    assert(!clicks.length&&media().duration===240,'Se excluyó un formato corto legítimo')
  })
  await test('Si todas son muestras no se reproduce ninguna ni se inicia un ciclo',async()=>{
    const reports=[]
    run({},{info:{duration:'24 min por episodio'},airVideo:v=>v.duration=240,report:(...args)=>reports.push(args)})
    await ensure(()=>mode()==='error','Se aceptó un vídeo incompatible')
    assert(!reports.length&&clicks.join()==='B'&&q('.np-message').textContent.includes('no coincide'),'Se alteró el historial o se repitió un intento')
  })
  await test('Los metadatos tardíos también descartan una duración incompatible',async()=>{
    run({},{info:{runtime:'22 min'},stuck:'A'})
    await ensure(()=>!!media(),'No se creó la primera copia')
    const v=media()
    v.readyState=1;v.duration=240
    v.dispatchEvent(new Event('loadedmetadata'))
    await ready('B')
    assert(v.paused,'La muestra sigue sonando')
  })
  await test('Agrupa seis saltos fuera del búfer y conserva el último punto',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=180
    const writes=countWrites(v)
    for(let i=0;i<6;i++)q('.np-forward').click()
    assert(q('.np-progress').value==='240'&&writes.length===0,'El reloj o la cola no siguieron la ráfaga')
    await ensure(()=>writes.length>0,'No se ejecutó la orden')
    assert(writes.join()==='240'&&!v.paused,'Se solicitaron tramos intermedios')
  })
  await test('Distingue la espera del salto de un corte justo después de reanudar',async()=>{
    run();await ready('A')
    const v=media()
    change(116)
    v.seeking=true
    v.dispatchEvent(new Event('seeking'))
    v.dispatchEvent(new Event('waiting'))
    tick(460)
    v.seeking=false
    v.dispatchEvent(new Event('seeked'))
    v.currentTime=116.2
    v.dispatchEvent(new Event('timeupdate'))
    tick(200)
    v.dispatchEvent(new Event('waiting'))
    tick(530)
    v.dispatchEvent(new Event('playing'))
    q('.np-settings').click()
    assert(q('.np-health .np-stat:nth-child(4) strong').textContent==='1','Se perdió el corte posterior o se contabilizó dos veces')
  })
  await test('Un salto ya cargado es inmediato y un arrastre cancela el salto pendiente',async()=>{
    run();await ready('A')
    const v=media(),writes=countWrites(v)
    q('.np-forward').click()
    assert(writes.join()==='10','El tramo cargado esperó sin necesidad')
    v.currentTime=60
    q('.np-forward').click()
    change(251)
    await delay(220)
    assert(v.currentTime===251&&!writes.includes(70),'Se aplicó el salto antiguo')
  })
  await test('Los intervalos de búfer remotos sobreviven al salto y las señales obsoletas no cambian el cursor',async()=>{
    run({},{hl:true})
    await ensure(()=>mode()==='media','No hay visor remoto')
    const f=q('.np-episode'),bar=q('.np-progress')
    const ranges=[[0,36],[70,125],[184,195]]
    sendSynthetic(f,'progress',{ranges,seekId:0})
    const initial=bar.style.getPropertyValue('--np-ranges')
    assert(initial.split('transparent').length===7,'Faltan tramos o se rellenaron huecos')
    change(81)
    sendSynthetic(f,'timeupdate',{currentTime:20,seekId:0,ranges:[[0,36]]})
    assert(+bar.value===81&&initial===bar.style.getPropertyValue('--np-ranges'),'Respuesta anterior revirtió el salto')
    sendSynthetic(f,'seeked',{currentTime:81,seekId:1,ranges,buffered:125})
    q('.np-settings').click()
    assert(q('.np-health .np-stat:nth-child(3) strong').textContent.includes('44,0'),'Se contó un hueco como tiempo de reproducción')
    sendSynthetic(f,'progress',{currentTime:81,seekId:1,ranges:[[70,125]],buffered:125})
    assert(bar.style.getPropertyValue('--np-ranges').split('transparent').length===3,'Se fingió que seguía disponible un tramo descartado')
  })
  await test('El visor remoto también descarta un vídeo de cuatro minutos',async()=>{
    run({},{hl:true,connectedOnly:'A',info:{runtime:'24 min'}})
    await ensure(()=>q('.np-player')?.dataset.connected,'Sin conexión al visor')
    sendSynthetic(q('.np-episode'),'playing',{duration:240})
    await ensure(()=>mode()==='media'&&q('.np-episode').dataset.testHost==='B','No se sustituyó el visor')
    assert(hosts.join()==='A,B','Se probaron rutas repetidas')
  })
  await test('Un salto sin datos elige antes una ruta probada y conserva el destino',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    tick(6300)
    await ready('B')
    assert(media().currentTime===401,'Se perdió la posición de búsqueda')
  })
  await test('Un salto con datos en curso no abandona la conexión',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    v.buffered={length:1,start:()=>400,end:()=>407}
    tick(6300)
    assert(media()===v&&server()==='A','Se cambió de ruta mientras llegaban datos')
  })
  await test('Un salto de seis segundos no se reinicia en otra copia que tarda once en abrir',async()=>{
    run({A:[1080,1],B:[720,11]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    tick(6300)
    assert(!clicks.length&&media()===v,'Se abandonó antes de tiempo por una ruta más lenta')
    tick(5100)
    await ready('B')
    assert(media().currentTime===401,'Se perdió el destino al agotarse el margen')
  })
  const coldSeek=(at=615)=>{
    const v=media()
    v.seeking=true
    change(at)
    v.dispatchEvent(new Event('seeking'))
    return v
  }
  await test('Sin historial, un salto explícito en vacío prueba otra copia y conserva el segundo exacto',async()=>{
    run();await ready('A')
    coldSeek()
    tick(7400)
    assert(!clicks.length,'Cambio prematuro')
    tick(900)
    await ready('B')
    assert(media().currentTime===615&&clicks.join()==='B','Se perdió el destino')
    coldSeek(716)
    tick(12500)
    assert(mode()==='media'&&clicks.join()==='B','Se abandonó la última ruta o se creó un ciclo')
  })
  await test('Sin historial, la elección de calidad modifica la tolerancia del salto',async()=>{
    for(const [priority,limit] of [['smooth',6500],['quality',11000]]){
      run({},{priority});await ready('A')
      coldSeek()
      tick(limit-800)
      assert(!clicks.length,'Plazo demasiado corto en '+priority)
      tick(950)
      await ready('B')
      assert(media().currentTime===615,'Se perdió el destino en '+priority)
    }
  })
  await test('Sin historial se respeta incluso una fracción de segundo recién recibida, la pausa y la ruta única',async()=>{
    run();await ready('A')
    const v=coldSeek()
    v.buffered={length:1,start:()=>615,end:()=>615.08}
    v.dispatchEvent(new Event('progress'))
    tick(9500)
    assert(!clicks.length&&media()===v,'Se descartó una franja recién recibida')
    v.pause()
    coldSeek(700)
    tick(12500)
    assert(!clicks.length&&v.paused,'Se reanudó o cambió estando en pausa')
    run({},{onlyNativeA:true});await ready('A')
    coldSeek()
    tick(12100)
    assert(!clicks.length&&mode()==='media','Se abandonó la única fuente')
  })
  await test('Arranque sin historial ni datos conserva doce segundos de margen y cambia tras dieciséis',async()=>{
    run({},{stuck:'A',airVideo:v=>v.buffered={length:0}})
    await ensure(()=>media()?.dataset.host==='A','No se montó la primera copia')
    tick(12500)
    assert(!clicks.length,'Se interrumpió un inicio normal')
    tick(4100)
    await ready('B')
    assert(clicks.join()==='B','No se recuperó el arranque vacío')
  })
  async function interruptRepeatedly(track,base=201){
    for(let i=0;i<4;i++){
      track.currentTime=base+i
      track.dispatchEvent(new Event('waiting'))
      tick(600)
      track.dispatchEvent(new Event('playing'))
      tick(1000)
    }
    assert(!clicks.length,'Se cambió la ruta con pocos cortes')
    track.currentTime=base+4
    track.dispatchEvent(new Event('waiting'))
    tick(400)
  }
  await test('Una sucesión de cortes breves permite recuperar el mismo punto con una alternativa probada',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    await interruptRepeatedly(media())
    await ready('B')
    assert(media().currentTime===205&&clicks.join()==='B','Cambio de posición o más de una recuperación')
  })
  await test('Los cortes breves no justifican un reinicio más lento ni cambiar justo al acabar',async()=>{
    run({A:[1080,1],B:[720,7]});await ready('A')
    await interruptRepeatedly(media())
    assert(!clicks.length,'El cambio costaba más tiempo que las pausas')
    run({A:[1080,1],B:[720,2]});await ready('A')
    await interruptRepeatedly(media(),1405)
    assert(!clicks.length,'Se reinició el episodio en su último segundo')
  })
  await test('La preferencia de calidad evita bajar resolución por pequeños cortes',async()=>{
    run({A:[1080,1],B:[720,2]},{priority:'quality'});await ready('A')
    media().videoHeight=1080
    await interruptRepeatedly(media())
    assert(!clicks.length,'Se ignoró la preferencia de calidad')
  })
  await test('La reserva descarta el archivo corto y prepara el episodio correcto',async()=>{
    const prior=globalThis.NekoPlan
    const row={source:'jk',slug:'local',number:'1151',runtime:'24 min'}
    globalThis.nekoRoutes=NekoRouting.book()
    globalThis.NekoPlan={open:()=>({take:async()=>row})}
    const reserve=NekoStandby.create(document.body)
    let t
    try{
      clicks=[];seen=[];hosts=[]
      config={airVideo:v=>v.duration=seen.length?1440:240}
      reserve.prepare(row,0,'next')
      await ensure(()=>reserve.ready(),'No quedó lista la segunda copia')
      t=reserve.claim(row,0)?.transport
      assert(t?.media?.duration===1440&&t.media.paused&&t.media.muted&&t.key==='jk/1/b','Reserva inválida')
    }finally{reserve.clear();t?.host.remove();globalThis.NekoPlan=prior}
  })
}
