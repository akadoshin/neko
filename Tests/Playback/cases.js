const lines=[]
const report=()=>[mode(),server(),hidden(),media()?.dataset.host,media()?.currentTime,clicks.join(','),hosts.join(','),seen.join(','),errors.join(',')].join(' / ')
function assert(value,why){if(!value)throw Error(why+' | '+report())}
async function ensure(cond,why,ms=1600){
    const start=Date.now()
    do {
        if(cond())return
        await delay(50)
    }while(Date.now()-start<ms)
    assert(false,why)
}
async function ready(name){
    await ensure(()=>mode()==='media'&&server()===name&&media()?.dataset.host===name,'No arrancó '+name)
    assert(hidden(),'Menú inesperado')
    assert(media().muted,'El medio simulado no se silenció')
}
async function test(name,fn){
    const before=errors.length
    try{
        await fn()
        assert(errors.length===before,'Error en la interfaz')
        lines.push('OK     '+name+' | '+report())
    }catch(err){lines.push('FALLO  '+name+' | '+String(err))}
    finally{dispose?.();dispose=null}
}
function automaticOnly(){
    assert(!q('[data-group=servers],.np-other-players'),'Selector o proveedor visible')
    assert(!options().some(t=>['Manual','A','B','C','D'].includes(t)),'Selección manual visible')
    assert(!q('.np-panel').innerText.includes('proveedor'),'Proveedor visible')
    assert(q('[data-group=priority]').querySelectorAll('button').length===3,'Prioridades incorrectas')
}
async function runAll(){
    await test('Inicio sin historial',async()=>{
        run();await ready('A')
        assert(!clicks.length,'Cambio innecesario')
    })
    await test('La mejor opción del idioma actual se abre sola',async()=>{
        run({A:[720,5],B:[1080,2],C:[2160,1]});await ready('B')
        assert(clicks.join()==='B','Cambios incorrectos')
    })
    await test('Un servidor inestable cede el paso al estable',async()=>{
        run({A:[1080,9,28],B:[720,1]});await ready('B')
    })
    await test('Cambiar sin abrir menús, recuperar posición y no volver atrás al agotarse las opciones',async()=>{
        run();await ready('A')
        media().currentTime=51
        media().dispatchEvent(new Event('timeupdate'))
        fail();await ready('B')
        assert(Math.abs(media().currentTime-51)<.1,'Cambio sin conservar punto de reproducción')
        fail()
        await delay(380)
        assert(clicks.join()==='B'&&mode()==='error'&&hidden(),'Se repitió una ruta o se abrió un selector')
    })
    await test('Fallo de la mejor opción vuelve a la opción original',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        fail();await ready('A')
        assert(clicks.join()==='B,A','Cambios incorrectos')
    })
    await test('Las preferencias nunca abren una lista de servidores',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        for(const preference of ['Calidad','Fluidez','Auto']){
            clickChoice(preference);automaticOnly()
            assert(q('[data-group=priority] button[aria-pressed=true]')?.innerText.trim()===preference,'La preferencia no se seleccionó')
        }
        q('.np-close').click()
        fail();await ready('A')
        assert(clicks.join()==='B,A','Se interrumpió el cambio automático')
    })
    await test('Sin opción activa, se pulsa una opción compatible',async()=>{
        run({A:[720,4],B:[1080,2]},{defaultActive:false});await ready('B')
    })
    await test('Recuperar un arranque bloqueado con un servidor fiable',async()=>{
        run({A:[1080,2],B:[720,4]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','Falta el vídeo simulado inicial')
        await delay(170)
        tick(19200)
        await ready('B')
        assert(clicks.join()==='B','Recuperación no prevista')
    })
    await test('Evitar el cambio precipitado a un servidor desconocido',async()=>{
        run({A:[1080,2]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','Falta la muestra de vídeo')
        await delay(170)
        tick(19200)
        await delay(130)
        assert(clicks.length===0&&hidden(),'Se eligió una opción desconocida antes de tiempo')
    })
    await test('Una interrupción sostenida conserva el segundo de reproducción',async()=>{
        run({A:[1080,2],B:[720,4]})
        await ready('A')
        const v=media()
        v.currentTime=86
        v.readyState=2
        v.dispatchEvent(new Event('waiting'))
        tick(13500)
        await ready('B')
        assert(Math.abs(media().currentTime-86)<.1,'No se conservó la posición')
    })
    await test('Cambiar a Fluidez sin perder la reproducción actual',async()=>{
        run({A:[1080,8],B:[720,1]},{priority:'quality'})
        await ready('A')
        const current=media()
        current.currentTime=53
        q('.np-settings').click()
        clickChoice('Fluidez')
        q('.np-close').click()
        await ready('A')
        assert(media()===current&&media().currentTime===53&&!clicks.length,'Se reinició el vídeo al cambiar la preferencia')
        assert(nekoRoutes.priority==='smooth','No se conservó la preferencia')
        run({A:[1080,8],B:[720,1]},{priority:nekoRoutes.priority,number:4})
        await ready('B')
    })
    await test('Cambiar de prioridad o audio retira la reserva anterior sin perder la posición',async()=>{
        let discarded=0
        run({},{handleLanguage:true,discard:()=>{discarded++}})
        await ready('A')
        media().currentTime=35
        q('.np-settings').click()
        clickChoice('Fluidez')
        assert(discarded===1&&media().currentTime===35,'La prioridad no liberó la reserva obsoleta')
        clickChoice('Fluidez')
        assert(discarded===1,'Se descartó la reserva sin cambiar la prioridad')
        clickChoice('Doblado')
        await ready('C')
        assert(discarded===2&&media().currentTime===35,'Se perdió la posición o no se actualizó la reserva de idioma')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('A')
    })
    await test('La apertura del monitor mediante indicador no se cierra instantáneamente',async()=>{
        run();await ready('A')
        q('.np-quality').click()
        await delay(120)
        assert(!hidden(),'Se cerró el monitor')
    })
    await test('Auto está seleccionado al inicio y la conexión no revela el nombre del proveedor',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        automaticOnly()
        assert(q('[data-group=priority] button[aria-pressed=true]')?.innerText.trim()==='Auto','Falta Auto como opción inicial')
        assert(q('.np-route-summary strong')?.textContent==='Automática','Se mostró el servidor activo')
    })
    await test('Panel de señal indica geometría y mantiene los controles de ajuste',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-quality').click()
        assert(!hidden(),'No abre calidad')
        assert(q('.np-quality').innerText.includes('1080p'),'Indicador de resolución incorrecto')
        assert(q('.np-health').innerText.includes('1080p'),'Indicador de resolución incorrecto en el panel')
        assert(['Auto','Calidad','Fluidez'].every(t=>options().includes(t)),'Filtros incompletos')
        assert(!!q('[data-group=speed]'),'Falta velocidad')
        assert(!q('[data-group=servers]'),'Menú de servidores no solicitado')
    })
    await test('La recuperación conserva la velocidad elegida',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        clickChoice('1,5×')
        q('.np-close').click()
        fail();await ready('A')
        assert(media().playbackRate===1.5,'Se perdió la velocidad de reproducción')
        q('.np-settings').click()
        clickChoice('1×')
    })
    await test('El idioma elegido se recuerda al cambiar de episodio',async()=>{
        run({A:[720,5],B:[1080,2]},{handleLanguage:true});await ready('B')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ready('C')
        run({A:[720,5],B:[1080,2]},{handleLanguage:true,number:4});await ready('C')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('B')
    })
    await test('Un externo no medido queda fuera de la recuperación automática',async()=>{
        run({A:[720,5],B:[1080,2]},{hasExternal:true});await ready('B')
        fail();await ready('A')
        fail();await delay(320)
        assert(mode()==='error'&&clicks.join()==='B,A','Se escogió el externo o se repitió un intento')
        assert(transitions.length===0,'Menú o controles externos inesperados durante el cambio')
    })
    await test('Un duplicado del mismo idioma solo se intenta una vez',async()=>{
        run({A:[720,5],B:[1080,2]},{duplicate:true});await ready('B')
        fail();await ready('A')
        fail();await delay(130)
        assert(mode()==='error'&&clicks.join()==='B,A','Se volvió a intentar un duplicado')
    })
    await test('La segunda fuente arranca con la mejor opción y cambia al fallar',async()=>{
        run({A:[720,5],B:[1080,2]},{hl:true})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','No arrancó B de la segunda fuente')
        assert(hidden()&&hosts.join()==='B','Se abrió un selector o cargó un medio innecesario')
        sendSynthetic(ep,'error')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','No recuperó con A de la segunda fuente')
        assert(hidden()&&hosts.join()==='B,A','Se abrió un selector o se repitió la carga')
        sendSynthetic(ep,'error')
        await delay(240)
        assert(mode()==='error'&&hidden()&&hosts.join()==='B,A','Bucle al agotar la segunda fuente')
    })
    await test('Un nativo sin historial sustituye a un externo activo sin historial',async()=>{
        run({},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        assert(hosts.join()==='D,A'&&clicks.join()==='A'&&transitions.length===0,'Selección o transición incorrecta frente a un externo activo')
    })
    await test('Un nativo de 720p sustituye al externo activo con historial de 1080p',async()=>{
        run({A:[720,3],D:[1080,2]},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        assert(hosts.join()==='D,A'&&clicks.join()==='A'&&transitions.length===0,'Se priorizó el historial del externo')
    })
    await test('Una opción nativa única conserva la prioridad y oculta los controles ajenos',async()=>{
        run({},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        q('.np-settings').click()
        automaticOnly()
        q('.np-close').click()
        fail();await delay(150)
        assert(clicks.join()==='A'&&mode()==='error','Se recurrió al externo')
    })
    await test('La ruta ganadora en un episodio no se impone al siguiente',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        run({A:[1080,1],B:[720,2]},{number:4});await ready('A')
        q('.np-settings').click()
        automaticOnly()
    })
    await test('Con solo un externo en JK, Auto informa sin abrir controles ajenos ni selector',async()=>{
        run({},{hasExternal:true,noNative:true,initial:'D',lockExternal:true})
        await ensure(()=>server()==='D'&&q('#video_box iframe',q('.np-episode').contentDocument),'No llegó el externo')
        await delay(160)
        tick(4000)
        await ensure(()=>mode()==='error','No se muestra el error controlado')
        assert(hidden()&&transitions.length===0&&clicks.length===0,'Se activó un selector o un externo')
    })
    await test('HL conectado sin vídeo pasa al servidor alternativo aunque no haya historial',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        const ep=q('.np-episode')
        await ensure(()=>ep.dataset.testHost==='A'&&q('.np-player').dataset.connected==='yes','No se confirmó la conexión inicial')
        await delay(80)
        assert(mode()==='loading'&&hidden()&&!transitions.length,'Se activó un selector o externo al conectar')
        tick(25200)
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','No se recuperó en B al superar los 24 s')
        await delay(100)
        assert(hidden()&&!transitions.length&&hosts.join()==='A,B','Se mostró el selector o el externo al recuperar')
    })
    await test('La recuperación entre catálogos conserva el idioma y la posición reales',async()=>{
        const requests=[]
        run({},{hasExternal:true,onlyNativeA:true,handleLanguage:true,fallback:(...args)=>{requests.push(args);return false}})
        await ready('A')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ready('C')
        media().currentTime=121
        media().dispatchEvent(new Event('timeupdate'))
        fail();await delay(125)
        assert(requests.length===1&&requests[0].join()==='121,false,DUB','Se perdió el idioma o la posición')
        assert(nekoRoutes.language==='DUB'&&mode()==='error','No se guardó la preferencia o se cambió el idioma')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('A')
    })
    await test('El error sin alternativas tampoco muestra controles ajenos',async()=>{
        run({},{hasExternal:true,noNative:true,initial:'D',lockExternal:true})
        await ensure(()=>server()==='D'&&q('#video_box iframe',q('.np-episode').contentDocument),'No llegó el externo')
        await delay(160)
        tick(4000)
        await ensure(()=>mode()==='error','No se muestra el error controlado')
        q('.np-settings').click()
        automaticOnly()
        assert(!clicks.length,'Se hizo una selección externa')
    })
    await test('Restaurar la posición sin recibir fotogramas no anula el plazo de recuperación',async()=>{
        run({A:[1080,2],B:[720,4]},{stuck:'A',resume:57})
        await ensure(()=>media()?.dataset.host==='A','Falta vídeo inicial')
        const v=media()
        v.readyState=1
        v.dispatchEvent(new Event('loadedmetadata'))
        await delay(30)
        v.dispatchEvent(new Event('timeupdate'))
        tick(26000)
        await ready('B')
        assert(media().currentTime===57,'El cambio perdió el segundo de reanudación')
    })
    await test('Volver al segundo cero y cambiar de servidor conserva la posición',async()=>{
        const log=[]
        run({A:[1080,2],B:[720,4]},{report:t=>log.push(t)})
        await ready('A')
        const v=media()
        v.currentTime=66
        v.dispatchEvent(new Event('timeupdate'))
        const p=q('.np-progress')
        p.value=0;p.dispatchEvent(new Event('input'))
        p.dispatchEvent(new Event('change'))
        assert(v.currentTime===0&&log.join()==='66,0','El reinicio explícito no se guardó una sola vez')
        fail()
        await ready('B')
        assert(media().currentTime===0,'Salto al punto anterior al volver a cero')
    })
    await test('Cerrar ajustes en Auto tras un error de vídeo recupera la reproducción',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        q('.np-settings').click()
        fail()
        assert(!hidden()&&server()==='A','Se interrumpió la interacción con el panel')
        // El usuario espera en el panel. El nuevo intento aún no se ha creado.
        tick(45000)
        assert(!hidden()&&server()==='A','La espera cerró el panel de ajustes')
        q('.np-close').click()
        await ready('B')
    })
    await test('La recuperación entre catálogos respeta la pausa hasta que yo reanude',async()=>{
        const requests=[]
        run({},{onlyNativeA:true,fallback:(...args)=>{requests.push(args);return false}})
        await ready('A')
        media().currentTime=134
        media().dispatchEvent(new Event('timeupdate'))
        q('.np-play').click()
        assert(media().paused,'No quedó pausado el episodio original')
        fail()
        await ensure(()=>mode()==='error','No se intentó recuperar en otro catálogo')
        assert(requests.length===1&&requests[0].join()==='134,true,SUB','Se perdió la pausa al pedir otra copia')
        const [resume,startPaused]=requests[0],log=[]
        run({},{resume,startPaused,report:t=>log.push(t)})
        await ready('A')
        assert(media().paused&&media().currentTime===134&&!log.length,'La nueva copia arrancó sola o perdió la posición')
        window.dispatchEvent(new CustomEvent('neko-transport',{detail:'forward'}))
        assert(media().paused&&log.join()==='144','No se conservó el avance manual mientras seguía en pausa')
        q('.np-play').click()
        assert(!media().paused,'No se pudo reanudar tras recuperar en pausa')
    })
    await test('Una copia integrada en pausa rechaza el arranque tardío del visor',async()=>{
        run({},{hl:true,source:'av',resume:134,startPaused:true})
        await ensure(()=>mode()==='media','No se montó la copia integrada')
        const frame=q('.np-episode'),requests=[]
        frame.contentWindow.postMessage=packet=>requests.push(packet.type)
        sendSynthetic(frame,'playing',{currentTime:134})
        assert(requests.join()==='pause','El visor integrado arrancó sin autorización')
        sendSynthetic(frame,'pause',{currentTime:134,paused:true})
        q('.np-play').click()
        assert(requests.join()==='pause,play','No se reanudó el visor integrado')
    })
    await test('La recuperación automática conserva la pausa y permite reanudar',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        q('.np-play').click()
        assert(media().paused,'No pausado')
        fail()
        await ready('B')
        assert(media().paused,'Se deshizo la pausa')
        q('.np-play').click()
        assert(!media().paused,'No se pudo reproducir después del cambio')
    })
    await test('Continuar tras waiting con timeupdate limpia el bloqueo si no llega otro playing',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        const v=media()
        v.readyState=2
        v.dispatchEvent(new Event('waiting'))
        tick(2100)
        v.currentTime+=1; v.readyState=4
        v.dispatchEvent(new Event('timeupdate'))
        await delay(420)
        assert(!q('.np-player').classList.contains('np-wait'),'Se mantiene el indicador de espera')
    })
    await test('Un episodio nuevo no puede heredar los números de anterior y siguiente del viejo',async()=>{
        run({}, {info:{prev:'2',next:'4'}});await ready('A')
        q('.np-next').click()
        assert(config.dest.number==='4'&&!config.dest.next&&!config.dest.prev,'Navegación obsoleta '+JSON.stringify(config.dest))
    })
    await test('Cambiar la preferencia en un fallo aplazado no interrumpe la recuperación',async()=>{
        run();await ready('A')
        q('.np-settings').click()
        fail()
        clickChoice('Calidad')
        assert(!hidden()&&server()==='A','Se cerraron los ajustes prematuramente')
        q('.np-close').click()
        await ready('B')
        fail()
        await delay(110)
        assert(mode()==='error'&&clicks.join()==='B','Se repitió una opción fallida')
    })
    await test('Un fallo con la ventana oculta se recupera al volver',async()=>{
        run();await ready('A')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        fail()
        assert(server()==='A'&&mode()!=='error','Se intentó cambiar estando oculto')
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        await ready('B')
    })
    await test('Una posición cero transitoria no borra el progreso',async()=>{
        const log=[]
        run({},{report:t=>log.push(t)})
        await ready('A')
        const v=media()
        v.currentTime=18
        v.dispatchEvent(new Event('timeupdate'))
        v.currentTime=0
        fail()
        await ready('B')
        assert(media().currentTime===18&&!log.includes(0),'Se perdió el progreso pese a no haber solicitado el reinicio')
    })
    await test('Un fallo confirmado antes de recibir metadatos activa la alternativa inmediata',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        const frame=q('.np-episode')
        await ensure(()=>q('.np-player').dataset.connected==='yes','Falta el saludo inicial')
        const unavailable={duration:NaN,readyState:0,currentTime:0}
        sendSynthetic(frame,'error',{...unavailable,token:'obsoleto'})
        assert(hosts.join()==='A','Se aceptó un error ajeno al intento activo')
        sendSynthetic(frame,'error',unavailable)
        await ensure(()=>mode()==='media'&&frame.dataset.testHost==='B','No recuperó el vídeo')
        assert(hidden()&&!transitions.length&&hosts.join()==='A,B','Apertura inesperada o reintentos adicionales')
    })
    await test('Una pausa prolongada no obliga a cambiar de vídeo',async()=>{
        run();await ready('A')
        tick(800)
        q('.np-play').click()
        tick(45000)
        assert(media().paused&&server()==='A'&&mode()==='media','Una pausa se interpretó como un bloqueo')
        q('.np-play').click()
        assert(!media().paused,'No reanudó el episodio')
    })
    await test('Una imagen congelada sin evento de espera se recupera una sola vez',async()=>{
        run();await ready('A')
        media().currentTime=47
        media().dispatchEvent(new Event('timeupdate'))
        tick(1000)
        tick(14500)
        await ready('B')
        assert(clicks.join()==='B'&&media().currentTime===47,'Se perdió el segundo o se repitió la recuperación')
    })
    await test('Un salto sin respuesta tiene plazo propio y conserva el último destino',async()=>{
        run()
        await ready('A')
        const v=media()
        v.seeking=true
        v.currentTime=76
        v.dispatchEvent(new Event('seeking'))
        tick(12000)
        v.currentTime=96
        v.dispatchEvent(new Event('seeking'))
        tick(12000)
        assert(!clicks.length,'Se usó el reloj del primer salto')
        tick(6500)
        await ready('B')
        assert(media().currentTime===96&&clicks.join()==='B','No se recuperó el último destino')
    })
    await test('La tercera espera reciente permite antes una alternativa probada',async()=>{
        run({A:[1080,1],B:[720,2]})
        await ready('A')
        const v=media()
        v.currentTime=120
        for(let i=0;i<2;i++){
            v.dispatchEvent(new Event('waiting'))
            tick(1800)
            v.currentTime+=2
            v.dispatchEvent(new Event('playing'))
        }
        v.dispatchEvent(new Event('waiting'))
        tick(4700)
        await ready('B')
        assert(media().currentTime===124&&clicks.join()==='B','La alternativa no conservó el segundo')
    })
    await test('Una alternativa sin evidencia no se elige por tres cortes breves',async()=>{
        run()
        await ready('A')
        const v=media()
        v.currentTime=120
        for(let i=0;i<3;i++){
            v.dispatchEvent(new Event('waiting'))
            tick(4700)
            v.currentTime++
            v.dispatchEvent(new Event('playing'))
        }
        assert(!clicks.length,'Se interrumpió para probar una ruta desconocida')
    })
    await test('La conexión sin fotogramas tiene un plazo y una alternativa automática',async()=>{
        run({},{hl:true,source:'av',connectedOnly:'A'})
        const ep=q('.np-episode')
        await ensure(()=>q('.np-player').dataset.connected==='yes','Falta la conexión inicial')
        tick(7000)
        assert(hosts.join()==='A','Se agotó el intento demasiado pronto')
        tick(3600)
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','No se inició la alternativa')
        assert(hidden()&&hosts.join()==='A,B'&&!transitions.length,'Apareció un selector o se cargó dos veces')
    })
    await test('Una copia repetida y un enlace no autorizado se descartan antes de navegar',async()=>{
        const link={url:'https://a.invalid/embed/demo'}
        const embeds={SUB:[{url:'https://notallowed.invalid/embed/video'},link,{url:link.url+'#fragment'},{url:'https://b.invalid/embed/demo'}]}
        run({},{hl:true,source:'tio',embeds})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','No se inició el primer vídeo válido')
        sendSynthetic(ep,'error')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','No arrancó la alternativa independiente')
        assert(hosts.join()==='A,B','Se abrió una dirección no admitida o repetida')
    })
    await test('El idioma efectivo de una copia prevalece y se conserva en un solo reintento',async()=>{
        const requests=[]
        run({},{hl:true,source:'av',info:{preferredLanguage:'DUB'},fallback:(...args)=>{requests.push(args);return true}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='C','No se montó la pista solicitada')
        sendSynthetic(ep,'timeupdate',{currentTime:61})
        sendSynthetic(ep,'error')
        sendSynthetic(ep,'error')
        tick(45000)
        assert(hosts.join()==='C'&&requests.length===1&&requests[0].join()==='61,false,DUB','Reintento repetido o pérdida de audio')
    })
    await test('Cambiar el idioma en una copia actualiza la preferencia de anime y la recuperación',async()=>{
        const requests=[]
        run({},{hl:true,source:'av',fallback:(...args)=>{requests.push(args);return false}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','No arrancó el episodio')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='C','No se seleccionó Doblado')
        assert(nekoRoutes.language==='DUB'&&nekoRoutes.trackFor('tio')==='DUB'&&nekoRoutes.trackFor('hl')==='SUB','Se mezclaron preferencias')
        sendSynthetic(ep,'error')
        assert(requests[0]?.[2]==='DUB'&&hosts.join()==='A,C','Se recuperó en otro idioma')
    })
    await test('El vídeo integrado no ofrece abrir una página externa ni cede los ajustes',async()=>{
        run({},{hl:true,source:'ht',openOriginal:()=>{throw Error('Enlace ajeno')}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','No se conectó el vídeo integrado')
        q('.np-settings').click()
        automaticOnly()
        assert(!q('.np-player a,.np-player [title*="navegador"]'),'Se ofreció abrir un navegador')
    })
    await test('Las métricas del fotograma remoto solo se guardan tras reproducir',async()=>{
        run({},{hl:true})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media','No se inició el vídeo')
        assert(!nekoRoutes.read('hl/sub/a.invalid'),'Se infirió la calidad antes de reproducir')
        sendSynthetic(ep,'timeupdate',{frames:400,dropped:16,currentTime:21})
        tick(4500)
        dispose();dispose=null
        const result=nekoRoutes.read('hl/sub/a.invalid')
        assert(result?.mean===720&&Math.abs(result.loss-.04)<.001,'No se registró la resolución o la pérdida de fotogramas')
    })
    await test('Película sin episodios, atajos de navegación ni avance por datos erróneos',async()=>{
        const info={presentation:'film',type:'Película',year:'2016'}
        assert(nekoLoader(nekoIcon,info).textContent==='Cargando película…','El inicio previo a la consulta usa lenguaje de serie')
        assert(!/episodio/i.test(nekoLoader(nekoIcon,{}).textContent),'Se anuncia un episodio sin datos')
        run({},{autoplay:true,number:1,info,metadata:item=>Object.assign(item,{next:'2',prev:'3',title:'Título actualizado'})})
        await ready('A')
        assert(q('.np-title span').textContent==='Película · 2016','Falta el formato y año')
        assert(q('.np-episode').title==='Título actualizado · Película · 2016','Título accesible incorrecto')
        assert(q('.np-details .glyph-cinema')&&q('.np-details').title==='Ver ficha','Falta el acceso a la ficha')
        assert(!q('.np-prev,.np-next,.np-outside-next,.np-outside-prev'),'Controles de episodios en una película')
        for(const key of ['n','p'])window.dispatchEvent(new KeyboardEvent('keydown',{key}))
        assert(!config.dest,'El teclado abrió otra parte')
        q('.np-details').click()
        assert(config.opened?.number==='1','El reproductor no abrió la ficha correcta')
        media().dispatchEvent(new Event('ended'))
        assert(!q('.np-countdown,.np-number')&&q('.np-credits')&&!config.dest,'Hubo cuenta atrás o fin episódico')
        assert(!/episodio|capítulo/i.test(q('.np-player').textContent),'Aparece texto de una serie')
    })
    await test('Fin de la película con título largo, repetición y vuelta a la ficha',async()=>{
        const reports=[]
        run({},{number:1,resume:830,info:{presentation:'film',title:'Una historia con un título especialmente largo para la pantalla final de una película'},report:t=>reports.push(t)})
        assert(q('.np-loading span').textContent==='Retomando la película…','Etiqueta de reanudación incorrecta')
        await ready('A')
        assert(media().currentTime===830,'No se retomó el minuto correcto')
        const finish=()=>{
            media().currentTime=media().duration
            media().ended=true
            media().dispatchEvent(new Event('ended'))
        }
        finish()
        const box=q('.np-credits')?.getBoundingClientRect()
        assert(box?.top>=q('.np-top').getBoundingClientRect().bottom&&box?.bottom<=innerHeight,'El título y las acciones se salen del espacio disponible')
        assert(document.activeElement===q('.np-finale .np-primary'),'El botón principal no recibe el foco')
        assert(q('.np-kicker').textContent==='Fin de la película'&&reports.at(-1)===1410,'Fin o progreso incorrectos')
        q('.np-credits .np-secondary').click()
        assert(mode()==='media'&&media().currentTime===0&&reports.at(-1)===0,'No volvió al principio')
        finish()
        q('.np-credits .np-primary').click()
        assert(config.opened?.presentation==='film','La acción principal no abre la ficha')
    })
    await test('La hora estimada se adapta a la pausa, velocidad y posición',async()=>{
        run({},{info:{presentation:'film'}})
        await ready('A')
        const label=()=>q('.np-estimate').textContent
        const initial=label()
        assert(/^Termina (mañana )?a las \d\d:\d\d$/.test(initial),'No se muestra la hora prevista')
        q('.np-play').click()
        assert(label()==='Quedan 24 min','Tiempo incorrecto en pausa')
        q('.np-settings').click()
        clickChoice('2×')
        assert(nekoPlaybackSpeed()===2&&label()==='Quedan 12 min','La estimación no se adapta a la velocidad')
        clickChoice('1×')
        q('.np-close').click()
        q('.np-progress').value='1359'
        q('.np-progress').dispatchEvent(new Event('input'))
        assert(label()==='Queda 1 min','La estimación no sigue la búsqueda en la línea de tiempo')
        q('.np-play').click()
        assert(label().startsWith('Termina ')&&label()!==initial,'No reaparece la hora tras reanudar')
    })
    await test('Especial unitario en un visor integrado sin enlaces de capítulo',async()=>{
        run({},{hl:true,source:'ht',connectedOnly:'A',autoplay:true,info:{presentation:'single',type:'OVA',prev:'2',next:'4'}})
        await ensure(()=>mode()==='external','El visor no se integró')
        assert(!q('.np-outside-next,.np-outside-prev,.np-prev,.np-next')&&q('.np-outside-full'),'Controles del visor incorrectos')
        assert(q('.np-title span').textContent==='OVA'&&!/episodio/i.test(q('.np-player').textContent),'Etiqueta incorrecta en la OVA')
        const frame=q('.np-episode')
        sendSynthetic(frame,'playing')
        sendSynthetic(frame,'ended',{ended:true,paused:true,currentTime:1240})
        assert(q('.np-credits')&&!q('.np-countdown,.np-number')&&!config.dest,'Pasó a otro vídeo')
        assert(q('.np-kicker').textContent==='Fin de la OVA','El cierre no refleja el formato especial')
    })
    await test('Las películas divididas conservan las partes reales y terminan sin contar episodios',async()=>{
        run({},{number:1,info:{presentation:'parts',next:'2'}})
        await ready('A')
        assert(q('.np-title span').textContent==='Parte 1'&&q('.np-details').title==='Ver partes','No se presenta como parte')
        assert(q('.np-next').title==='Siguiente parte (N)'&&!/episodio/i.test(q('.np-player').textContent),'Avance incorrecto')
        media().dispatchEvent(new Event('ended'))
        assert(q('.np-kicker').textContent==='Siguiente parte'&&q('.np-number').textContent==='02','No se indica la parte siguiente')
        q('.np-primary').click()
        assert(config.dest?.presentation==='parts'&&config.dest?.number==='2','Destino incorrecto')
        run({},{number:2,info:{presentation:'parts',prev:'1'},autoplay:true})
        await ready('A')
        media().dispatchEvent(new Event('ended'))
        assert(q('.np-credits')&&q('.np-kicker').textContent==='Fin de la película'&&!q('.np-countdown,.np-number'),'La última parte no llega al fin de la película')
        assert(q('.np-secondary').textContent==='Repetir parte','La repetición de la parte se anuncia como película completa')
    })
    await test('Un episodio terminado con la ventana oculta espera la decisión del usuario',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        media().dispatchEvent(new Event('ended'))
        assert(mode()==='ended'&&!q('.np-countdown')&&!config.dest,'Avanzó en segundo plano')
        q('.np-finale .np-primary').click()
        assert(config.dest?.number==='4','Falta el botón para continuar')
    })
    const atEnd=(left=5.75)=>{
        const video=media()
        video.currentTime=video.duration-left
        video.dispatchEvent(new Event('timeupdate'))
    }
    const ended=()=>{
        const video=media()
        video.currentTime=video.duration
        video.ended=true
        video.dispatchEvent(new Event('ended'))
    }
    const transport=detail=>window.dispatchEvent(new CustomEvent('neko-transport',{detail}))
    const esc=()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}))
    await test('La ventana flotante conserva el mismo documento y ofrece regreso por teclado',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        const v=media(),frame=q('.np-episode')
        try{
            v.currentTime=197.5
            q('.np-mini').click()
            assert(document.body.classList.contains('mini')&&q('.np-outside-mini .glyph-expandVideo'),'No se activó la miniatura')
            assert(q('.np-outside-mini').offsetWidth&&!q('.np-mini').offsetWidth,'Falta el botón de regreso')
            q('.np-settings').click()
            esc()
            assert(hidden()&&document.body.classList.contains('mini'),'Escape no cerró solo el panel')
            esc()
            assert(!document.body.classList.contains('mini')&&v===media()&&frame===q('.np-episode'),'Se volvió a crear el visor')
            assert(!v.paused&&v.currentTime===197.5&&!clicks.length,'Se reinició el vídeo en la transición')
            q('.np-mini').click()
            atEnd(5)
            assert(!q('.np-cancel').hasAttribute('aria-keyshortcuts'),'Cancelar anuncia un atajo ocupado')
            esc()
            assert(q('.np-cancel')?.getAttribute('aria-keyshortcuts')==='Escape','El regreso perdió el aviso o su atajo')
            q('.np-cancel').click()
            ended()
            assert(!config.dest,'Cancelar no detuvo el avance')
        }finally{document.body.classList.remove('mini')}
    })
    await test('El mando controla el vídeo activo y se desconecta al cerrarlo',async()=>{
        run({},{info:{next:'4',prev:'2'}})
        await ready('A')
        const v=media()
        v.currentTime=22.5
        transport('rewind')
        assert(v.currentTime===12.5,'Retroceso incorrecto')
        transport('forward')
        assert(v.currentTime===22.5,'Avance incorrecto')
        transport('pause')
        transport('pause')
        assert(v.paused,'Dos pausas lo reiniciaron')
        transport('toggle')
        assert(!v.paused,'No se reanudó')
        transport('previous')
        assert(config.dest.number==='2','Falta el episodio anterior')
        transport('next')
        assert(config.dest.number==='4','Falta el episodio siguiente')
        dispose()
        transport('previous')
        assert(config.dest.number==='4','Respondió un reproductor cerrado')
    })
    await test('Los estados de la barra se limitan a 1 Hz durante la reproducción',async()=>{
        const pulses=[]
        run({},{pulse:x=>pulses.push(x)})
        await ready('A')
        assert(pulses.at(-1).mode==='media'&&!pulses.at(-1).paused,'Falta el estado de reproducción')
        const count=pulses.length
        for(let i=0;i<12;i++)atEnd(200-i)
        assert(pulses.length===count,'Se repitieron mensajes sin cambios')
        tick(1020)
        atEnd(170)
        assert(pulses.length===count+1&&pulses.at(-1).seconds===1240&&pulses.at(-1).duration===1410,'Posición o frecuencia incorrecta')
        transport('pause')
        assert(pulses.at(-1).paused,'Falta el cambio de estado inmediato')
        transport('rewind')
        media().dispatchEvent(new Event('seeked'))
        assert(pulses.at(-1).paused&&pulses.at(-1).seconds===1230,'Falta la posición elegida en pausa')
        transport('toggle')
        ended()
        assert(pulses.at(-1).mode==='ended'&&pulses.at(-1).paused,'Falta el estado del final')
    })
    await test('El temporizador de un episodio se consume después de decidir el avance',async()=>{
        let finished=0
        run({},{autoplay:false,info:{next:'4'},finished:()=>{finished++;config.autoplay=true}})
        await ready('A')
        atEnd(4)
        ended()
        ended()
        assert(finished===1&&!config.dest&&mode()==='ended','Se avanzó tras consumir el temporizador o se avisó dos veces')
    })
    await test('El aviso conserva el foco, sigue al vídeo y solo confirma una reserva lista',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        const player=q('.np-player')
        const test=nekoAdvance({player,icon:nekoIcon,next:()=>'4',parts:false,cancel(){test.hide()}})
        player.focus()
        test.update(7,false)
        assert(!q('.np-countdown'),'Aviso prematuro')
        test.update(5.8,false)
        assert(q('.np-prepared').hidden&&document.activeElement===player,'Reserva incompleta o foco robado')
        const stop=q('.np-cancel')
        stop.focus()
        test.update(2.3,true)
        assert(!q('.np-prepared').hidden&&q('.np-countdown [role=timer]').textContent==='3 s','La reserva no actualizó el estado')
        assert(document.activeElement===stop&&document.querySelectorAll('.np-countdown').length===1,'Se duplicó el aviso o se perdió el foco')
        const rect=stop.getBoundingClientRect()
        assert(rect.top>=q('.np-top').getBoundingClientRect().bottom-1&&rect.bottom<innerHeight/2&&rect.right<=innerWidth,'El botón tapa otros controles o queda fuera de vista')
        stop.click()
        assert(!q('.np-countdown')&&document.activeElement===player,'No se devolvió el foco')
    })
    await test('Ocultar la ventana durante el aviso cancela el avance de este episodio',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        atEnd()
        assert(q('.np-countdown'),'Faltó el contador inicial')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        assert(!q('.np-countdown')&&!config.dest,'El contador sigue activo')
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        atEnd(1)
        ended()
        assert(mode()==='ended'&&!config.dest,'Avanzó al recuperar la ventana')
    })
    await test('En primer plano el aviso precede al final y el siguiente episodio se inicia en ended',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        atEnd(8)
        assert(!q('.np-countdown')&&!config.dest,'El aviso apareció antes de los últimos seis segundos')
        atEnd()
        assert(q('.np-countdown [role=timer]')?.textContent==='6 s'&&q('.np-countdown b')?.textContent==='Episodio 4','Falta el aviso previo con el número correcto')
        atEnd(.18)
        assert(!config.dest&&mode()==='media','Se omitió el final del vídeo')
        ended()
        assert(config.dest?.number==='4'&&!q('.np-countdown'),'Se añadió una espera después de ended')
    })
    for(const method of ['clic','Esc']){
        await test('Cancelar con '+method+' conserva el final y permite avanzar a mano',async()=>{
            run({},{autoplay:true,info:{next:'4'}})
            await ready('A')
            atEnd(3)
            if(method==='clic')q('.np-cancel').click()
            else window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}))
            atEnd(1)
            assert(!q('.np-countdown')&&!config.dest,'Se reactivó un aviso cancelado')
            ended()
            assert(mode()==='ended'&&!config.dest,'Se ignoró la cancelación')
            q('.np-finale .np-primary').click()
            assert(config.dest?.number==='4','No permite avanzar a mano')
        })
    }
    await test('Con el avance desactivado no se muestra un aviso ni se elige otro vídeo',async()=>{
        run({},{autoplay:false,info:{next:'4'}})
        await ready('A')
        atEnd()
        assert(!q('.np-countdown'),'Se ofreció avanzar con el ajuste apagado')
        ended()
        assert(mode()==='ended'&&!config.dest,'Cambió de episodio')
    })
    await test('Una película en varias partes conserva el número de parte hasta el final real',async()=>{
        run({},{autoplay:true,number:1,info:{next:'2',presentation:'parts'}})
        await ready('A')
        atEnd()
        assert(q('.np-countdown b')?.textContent==='Parte 2'&&!config.dest,'Falta el aviso de continuación de la película')
        ended()
        assert(config.dest?.number==='2','No pasó a la segunda parte')
    })
    await test('El vídeo actual tiene prioridad si quedan pocos datos en el búfer',async()=>{
        const intents=[]
        run({},{autoplay:true,info:{next:'4'},prepare:(number,buffer)=>{intents.push([number,buffer]);return buffer}})
        await ready('A')
        atEnd(65)
        assert(!intents.length,'La precarga empezó demasiado pronto')
        atEnd(31)
        assert(!intents.length,'Se pidieron enlaces con el búfer vacío')
        media().buffered.end=()=>media().currentTime+5
        atEnd(30)
        assert(intents.length===1&&intents[0][0]==='4'&&!intents[0][1],'Se pidió vídeo sin margen')
        media().buffered.end=()=>media().duration
        atEnd(23)
        assert(intents.at(-1)[1]&&!q('.np-countdown'),'Faltó la preparación silenciosa')
        atEnd()
        assert(q('.np-prepared')?.hidden===false,'No se indicó que el vídeo estaba listo')
    })
    await test('Se retira la reserva antes del corte y solo vuelve al cubrir el final',async()=>{
        let loading=false,removed=0,starts=0,margin=13
        run({},{autoplay:true,info:{next:'4'},prepare:(_,video)=>{
            if(video&&!loading){starts++;loading=true}
            return loading
        },discard:keepPlan=>{if(keepPlan&&loading)removed++;loading=false}})
        await ready('A')
        media().buffered.end=()=>media().currentTime+margin
        atEnd(36)
        assert(loading,'No empezó la reserva en una conexión holgada')
        margin=9
        atEnd(31)
        assert(!loading&&removed===1,'Siguió cargando a pesar de la caída sostenida')
        margin=17
        atEnd(28)
        atEnd(25)
        assert(starts===1,'Osciló la descarga sin cubrir el tramo pendiente')
        atEnd(17)
        assert(loading&&starts===2,'Faltó la reserva al completarse el final')
        media().dispatchEvent(new Event('seeking'))
        assert(!loading&&removed===2,'El salto mantuvo una carga anterior')
        atEnd(8)
        media().pause()
        assert(!loading&&removed===3,'La pausa no retiró la carga')
    })
    await test('La restricción de macOS detiene solo la precarga y mantiene el avance automático',async()=>{
        let active=false
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>active=v,discard:()=>{active=false}})
        await ready('A')
        media().buffered.end=()=>media().duration
        atEnd()
        assert(active&&!q('.np-prepared').hidden,'No se informó de la preparación')
        try{
            globalThis.nekoLimitPrefetch=true
            window.dispatchEvent(new Event('neko-network-policy'))
            atEnd(4)
            assert(!active&&q('.np-prepared').hidden&&!media().paused,'No se respetó la red restringida')
            ended()
            assert(config.dest?.number==='4','Se impidió avanzar al episodio solicitado')
        }finally{globalThis.nekoLimitPrefetch=false}
    })
    await test('Abrir ajustes no hace pasar una reserva sin iniciar por activa',async()=>{
        let loading=false,margin=15
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>loading=v})
        await ready('A')
        media().buffered.end=()=>media().currentTime+margin
        q('.np-settings').click()
        atEnd(36)
        margin=8
        q('.np-close').click()
        atEnd(35)
        assert(!loading,'Se usó el umbral de mantenimiento para empezar')
        margin=14
        atEnd(34)
        assert(loading,'No se recuperó la oportunidad de precarga')
    })
    await test('A 2× el panel y la reserva cuentan los segundos efectivos',async()=>{
        const intents=[]
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>{intents.push(v);return v}})
        await ready('A')
        try{
            media().buffered.end=()=>media().currentTime+18
            q('.np-settings').click()
            clickChoice('2×')
            assert(q('.np-health').innerText.includes('9,0 s'),'Se indicó el margen sin ajustar a 2×')
            q('.np-close').click()
            atEnd(60)
            assert(intents.length===1&&!intents[0],'Se precargó con solo 9 segundos efectivos')
        }finally{
            if(hidden())q('.np-settings').click()
            clickChoice('1×')
        }
    })
    await test('Salir y reanudar conserva el documento y la posición fraccionaria',async()=>{
        let held
        const cache=NekoStandby.create(document.body)
        const row={slug:'local',source:'jk',number:'3'}
        run({},{park:(transport,at)=>{
            cache.park(row,at,row,{},transport)
            return true
        }})
        await ready('A')
        const frame=q('.np-episode'),old=media(),doc=frame.contentDocument
        old.currentTime=51.73
        old.dispatchEvent(new Event('timeupdate'))
        assert(dispose(true),'No se conservó la sesión')
        dispose=null
        assert(frame.isConnected&&old.paused&&old.muted&&!q('.np-episode')&&q('#host').inert,'Siguió activo al salir')
        held=cache.claim(row,51)
        assert(held?.transport?.frame===frame&&!cache.busy(),'Se perdió la reserva')
        run({},{transport:held.transport,resume:51})
        await ready('A')
        assert(media()===old&&frame.contentDocument===doc&&media().currentTime===51.73&&!hosts.length,'Se recargó o reposicionó el vídeo')
        assert(!media().paused&&!q('#host').inert,'Reanudación bloqueada')
        tick(4200)
        dispose();dispose=null
        const sample=nekoRoutes.read('jk/1/a')
        assert(sample?.mean===720&&sample.load===null,'La reanudación sesgó la latencia del servidor')
    })
    await test('La conexión fallida durante la preparación queda disponible como último recurso',async()=>{
        const failedPreparation=new Set(['jk/1/a'])
        run({},{failedPreparation})
        await ready('B')
        run({},{failedPreparation,onlyNativeA:true})
        await ready('A')
    })
    await test('Dejar el arranque en segundo plano no consume el plazo de recuperación',async()=>{
        run({A:[1080,1],B:[720,1]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','No se inició la primera conexión')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        tick(30000)
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        tick(80)
        await delay(170)
        assert(server()==='A'&&!clicks.length&&mode()==='loading','Se penalizó la suspensión de WebKit')
        tick(24500)
        await ready('B')
    })
    await test('El evento canplay permite enlazar un visor remoto antes de su primer fotograma',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        await ensure(()=>q('.np-player')?.dataset.connected,'No se conectó el visor')
        const frame=q('.np-episode')
        sendSynthetic(frame,'canplay',{currentTime:0,paused:false})
        await ensure(()=>mode()==='media','Se ignoró la única señal de vídeo listo')
    })
    const row={source:'jk',slug:'local',number:'4'}
    const reserve=NekoStandby.create(document.body)
    let takes=0
    globalThis.NekoPlan={open:()=>({take:async()=>{takes++;return row}})}
    await test('Una sola preparación en pausa y promoción sin recargar el visor',async()=>{
        config={};takes=0;hosts=[];seen=[]
        globalThis.nekoRoutes=NekoRouting.book()
        for(let i=0;i<12;i++)reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No se preparó el episodio en pausa')
        const slot=reserve.claim(row,0)
        const {transport}=slot
        const {host,frame,media:old}=transport
        try{
            assert(old.paused&&old.muted&&host.inert&&host.getAttribute('aria-hidden')==='true','Reserva audible o seleccionable')
            assert(takes===1&&hosts.length===1,'Preparaciones repetidas')
            run({},{number:4,transport})
            await ready('A')
            assert(frame===q('.np-episode')&&media()===old&&!old.paused&&!hosts.length,'Se duplicó la carga')
        }finally{dispose?.();dispose=null;host.remove()}
    })
    await test('Retirar el visor reutiliza el plan incluso si la selección aún no terminó',async()=>{
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        try{
            reserve.prepare(row,0,'next')
            reserve.withdraw()
            await delay(80)
            assert(!q('.neko-buffer')&&reserve.busy(),'Un resultado tardío reactivó la reserva')
            reserve.prepare(row,0,'next')
            await ensure(()=>reserve.ready(),'No se reutilizó el plan al recuperar margen')
            const child=q('.neko-buffer').contentDocument.querySelector('#video_box iframe')
            const prepared=child.contentDocument.querySelector('video')
            prepared.buffered.end=()=>prepared.currentTime+.4
            assert(!reserve.ready(),'Listo con cuatro décimas de vídeo')
            reserve.withdraw()
            const slot=reserve.claim(row,0)
            assert(takes===1&&slot.current===row&&!slot.transport,'Se repitió la selección o quedó un visor activo')
        }finally{reserve.clear()}
    })
    await test('Una señal nativa revoca la reserva en curso y evita nuevas descargas',async()=>{
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>reserve.ready(),'Falta la reserva')
            globalThis.nekoLimitPrefetch=true
            window.dispatchEvent(new Event('neko-network-policy'))
            reserve.prepare(row,0,'resume')
            assert(!reserve.busy()&&!q('.neko-buffer')&&takes===1,'Quedó precarga activa')
        }finally{globalThis.nekoLimitPrefetch=false;reserve.clear()}
    })
    await test('Si una conexión no entrega metadatos se prepara una alternativa en la misma reserva',async()=>{
        config={stuck:'A'};hosts=[];seen=[];takes=0
        const now=Date.now
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>seen.includes('A'),'No se intentó la primera copia')
            await delay(260)
            assert(!reserve.ready(),'Indicador listo sin datos')
            Date.now=()=>now()+15000
            await ensure(()=>reserve.ready(),'No se intentó la alternativa')
            const slot=reserve.claim(row,0)
            try{
                assert(takes===1&&hosts.join(',')==='A,B'&&slot.transport.media.dataset.host==='B','Se repitió o mezcló la preparación')
                assert(slot.transport.media.paused&&slot.transport.media.muted,'Se reprodujo antes de tiempo')
            }finally{slot?.transport?.host.remove()}
        }finally{Date.now=now;config={};reserve.clear()}
    })
    await test('Una reserva con metadatos sin fotogramas también intenta la siguiente alternativa',async()=>{
        config={stuck:'A'};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        const now=Date.now
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>seen.includes('A'),'No llegó el vídeo de prueba')
            const doc=q('.neko-buffer').contentDocument
            q('video',q('#video_box iframe',doc).contentDocument).readyState=1
            await delay(260)
            Date.now=()=>now()+15000
            await ensure(()=>reserve.ready(),'La conexión que solo aportó metadatos bloqueó la reserva')
            const slot=reserve.claim(row,0)
            try{assert(takes===1&&hosts.join(',')==='A,B'&&slot.transport.media.paused,'Hubo solicitudes repetidas o audio')}
            finally{slot?.transport?.host.remove()}
        }finally{Date.now=now;config={};reserve.clear()}
    })
    await test('Una reserva de otro identificador se descarta aunque coincidan ruta y número',async()=>{
        const item={...row,id:'123',episodeId:'9'}
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        reserve.prepare(item,0,'next')
        await ensure(()=>reserve.ready(),'No quedó lista la reserva')
        const slot=reserve.claim({...item,episodeId:'10'},0)
        try{assert(!slot&&!q('.neko-buffer'),'Se recuperó el documento de otro episodio')}
        finally{slot?.transport?.host.remove();reserve.clear()}
    })
    await test('No se promociona una reserva que perdió el documento de vídeo',async()=>{
        globalThis.nekoRoutes=NekoRouting.book()
        config={};hosts=[];seen=[];takes=0
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No se inició la reserva')
        const frame=q('.neko-buffer')
        q('#video_box iframe',frame.contentDocument).remove()
        assert(!reserve.ready(),'Se indicó listo en un documento descartado')
        const slot=reserve.claim(row,0)
        try{
            assert(!slot?.transport&&slot?.current===row&&takes===1,'Se conservó el marco obsoleto o se perdió el plan ya preparado')
        }finally{slot?.transport?.host.remove();reserve.clear()}
    })
    await test('Tras fallar una reserva, la nueva ruta sí conserva el arranque en frío',async()=>{
        config={};hosts=[];seen=[]
        globalThis.nekoRoutes=NekoRouting.book()
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No se preparó el episodio')
        const {transport}=reserve.claim(row,0)
        try{
            run({},{number:4,transport})
            await ready('A')
            fail()
            await ready('B')
            tick(4800)
            dispose();dispose=null
            const a=nekoRoutes.read('jk/1/a'),b=nekoRoutes.read('jk/1/b')
            assert(a?.cooling&&b?.mean===1080&&Number.isFinite(b.load),'No se distinguió la reserva fallida del arranque nuevo')
        }finally{dispose?.();dispose=null;transport.host.remove()}
    })
    await test('Un fallo de red en la reserva no produce reintentos en bucle',async()=>{
        takes=0;hosts=[]
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No se cargó la reserva para la prueba de error')
        const frame=q('.neko-buffer')
        q('video',q('#video_box iframe',frame.contentDocument).contentDocument).dispatchEvent(new Event('error'))
        for(let i=0;i<20;i++)reserve.prepare(row,0,'next')
        await delay(80)
        assert(takes===1&&!q('.neko-buffer')&&!reserve.ready(),'Se recreó un visor averiado')
        const slot=reserve.claim(row,0)
        assert(slot?.current===row&&!slot.transport,'Se descartaron los enlaces obtenidos')
    })
    await test('Reanudar exige posición y episodio correctos. Ocultar libera la reserva',async()=>{
        takes=0;hosts=[]
        reserve.prepare(row,12,'resume')
        await ensure(()=>reserve.ready(),'No se adelantó el salto al segundo guardado')
        assert(!reserve.claim(row,31)&&!q('.neko-buffer'),'Se usó una posición incorrecta')
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No se volvió a preparar el episodio')
        assert(!reserve.claim({...row,number:'7'},0)&&!q('.neko-buffer'),'Se reprodujo otro episodio')
        reserve.prepare(row,0,'next')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        await delay(80)
        assert(!reserve.busy()&&!q('.neko-buffer'),'Un resultado tardío reactivó la carga')
        config.hidden=false
    })
    reserve.clear()
    await testDuo()
    await testOutputs()
    await testDownloads()
    await testBuffer()
    return lines.join('\n')
}
