// Las pruebas sustituyen solo la frontera con el selector del sistema.
// El DOM, los iframes anidados, el montaje y los controles son los de WebKit.
function mockOutput(v){
    const value=initial=>({value:initial,writable:true,configurable:true})
    Object.defineProperties(v,{
        currentSrc:value('https://ejemplo.invalid/episodio.m3u8'),
        webkitShowPlaybackTargetPicker:value(function(){this.requests++}),
        webkitCurrentPlaybackTargetIsWireless:value(false),
        webkitWirelessVideoPlaybackDisabled:value(false),
        disableRemotePlayback:value(false),
        remote:value(null),
        requests:value(0)
    })
}
async function testOutputs(){
    const setup=options=>{
        const states=[],calls=[]
        run({},{
            ...options,cast:(...args)=>calls.push(args),airVideo:options?.airVideo||mockOutput,
            airplay:(active,capable)=>states.push([active,capable])
        })
        return {states,calls}
    }
    const show=()=>window.dispatchEvent(new Event('neko-cast'))
    const change=(v,active)=>{
        v.webkitCurrentPlaybackTargetIsWireless=active
        v.dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged'))
    }
    const state=v=>{
        const ev=new Event('webkitplaybacktargetavailabilitychanged')
        ev.availability='available'
        v.dispatchEvent(ev)
    }
    const open=()=>q('.np-outputs').open
    await test('Transmitir · sin panel nativo no aparece el control',async()=>{
        run({}, {airVideo:mockOutput}); await ready('A')
        show()
        assert(q('.np-cast').hidden&&!open()&&!media().requests,'Se mostró una opción sin soporte')
    })
    await test('Transmitir · el menú del Mac prepara el selector sin abrir AirPlay automáticamente',async()=>{
        const {calls,states}=setup(); await ready('A')
        const v=media(),trigger=q('.np-cast')
        assert(trigger.title.includes('Transmitir')&&trigger.querySelector('.glyph-sendScreen'),'Etiqueta o icono ausente')
        assert(trigger.getAttribute('aria-keyshortcuts')==='Meta+Shift+T','Falta el atajo')
        q('.np-settings').click()
        show()
        assert(hidden()&&open()&&trigger.getAttribute('aria-expanded')==='true','No se alternaron los paneles')
        assert(!calls.length&&JSON.stringify(states)==='[[false,true]]'&&!v.requests,'Se abrió una salida sin pulsación')
        assert(document.activeElement===q('.np-airplay'),'El foco no está en AirPlay')
        state(v)
        assert(q('.np-airplay').innerText.includes('disponibles')&&!v.requests,'Disponibilidad sin actualizar')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'k'}))
        assert(open()&&!v.paused,'El menú interfirió con la reproducción')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
        assert(!open()&&document.activeElement===trigger&&trigger.getAttribute('aria-expanded')==='false','Escape no devolvió el foco')
        trigger.click()
        q('.np-outputs-more').click()
        assert(!open()&&!v.requests&&JSON.stringify(calls)==='[[]]','No se abrió el panel vacío de datos')
    })
    await test('Transmitir · asociar, cambiar y volver con eventos del receptor',async()=>{
        const {calls,states}=setup();await ready('A')
        const v=media(),button=q('.np-cast')
        button.click()
        q('.np-airplay').click()
        assert(v.requests===1&&states.length===1,'Se anunció una conexión sin confirmación')
        change(v,true);change(v,true)
        assert(!open()&&button.title.includes('Cambiar')&&q('.np-air-output'),'Estado activo ausente')
        button.click()
        assert(q('.np-airplay').innerText.includes('Mac'),'No se indica cómo volver')
        q('.np-airplay').click()
        change(v,false)
        assert(!open()&&v.requests===2&&!q('.np-air-output')&&!calls.length,'La desconexión quedó pendiente')
        assert(JSON.stringify(states)==='[[false,true],[true,true],[false,true]]','Eventos duplicados o inconsistentes')
    })
    await test('Transmitir · una URL local, políticas restrictivas o falta de API usan el panel nativo',async()=>{
        for(const configure of [v=>v.currentSrc='blob:local',v=>v.currentSrc='file:///ruta',
            v=>v.disableRemotePlayback=true,v=>v.webkitWirelessVideoPlaybackDisabled=true,
            v=>v.setAttribute('x-webkit-airplay','deny'),v=>v.webkitShowPlaybackTargetPicker=null]){
            const {calls,states}=setup({airVideo:v=>{mockOutput(v);configure(v)}})
            await ready('A')
            q('.np-cast').click()
            assert(!open()&&!media().requests&&!states.length&&JSON.stringify(calls)==='[[]]','Se forzó una opción incompatible')
        }
    })
    await test('Transmitir · al extender la ventana el acceso abre el mando del Mac',async()=>{
        const {calls}=setup()
        await ready('A')
        try{
            const cast=q('.np-cast')
            document.body.classList.add('neko-tv')
            window.dispatchEvent(new Event('neko-full'))
            cast.click()
            assert(cast.title.includes('Mando')&&calls.length===1&&!open(),'El control no llegó al mando')
            show()
            assert(open()&&!media().requests,'El panel del Mac no pudo mostrar la selección de AirPlay')
            q('.np-output-close').click()
            document.body.classList.remove('neko-tv')
            window.dispatchEvent(new Event('neko-full'))
            cast.click()
            assert(cast.title.includes('Transmitir')&&open()&&calls.length===1,'No se restauró el selector de vídeo')
        }finally{document.body.classList.remove('neko-tv')}
    })
    await test('Transmitir · la pérdida de capacidad cierra el diálogo y vuelve al panel',async()=>{
        const {states,calls}=setup()
        await ready('A')
        const v=media()
        show()
        v.currentSrc='blob:local'
        v.dispatchEvent(new Event('emptied'))
        assert(!open()&&JSON.stringify(states)==='[[false,true],[false,false]]','Se ocultó un cambio de compatibilidad')
        show()
        assert(calls.length===1&&!v.requests,'Quedó accesible una salida obsoleta')
    })
    await test('Transmitir · fallo del selector con acceso a las demás pantallas',async()=>{
        const {calls}=setup()
        await ready('A')
        media().webkitShowPlaybackTargetPicker=()=>{throw Error('Sin destino')}
        show()
        q('.np-airplay').click()
        assert(open()&&q('.np-airplay').innerText.includes('No se pudo'),'Falta el mensaje de recuperación')
        q('.np-outputs-more').click()
        assert(!open()&&calls.length===1,'El fallo dejó al usuario encerrado')
    })
    await test('Transmitir · API remota estándar y cancelación de la persona',async()=>{
        let requests=0
        const {states}=setup({airVideo:v=>{
            mockOutput(v)
            v.webkitShowPlaybackTargetPicker=null
            v.remote=Object.assign(new EventTarget(),{state:'disconnected',prompt:async()=>{
                requests++
                throw new DOMException('Cancelado','NotAllowedError')
            }})
        }})
        await ready('A')
        show()
        assert(open()&&!requests,'Se envió una orden antes del gesto')
        q('.np-airplay').click()
        await delay(5)
        assert(!open()&&requests===1&&states.length===1,'Cancelar no cerró el diálogo')
        const r=media().remote
        r.state='connected'
        r.dispatchEvent(new Event('connect'))
        r.state='disconnected'
        r.dispatchEvent(new Event('disconnect'))
        assert(JSON.stringify(states)==='[[false,true],[true,true],[false,true]]','El estado del receptor se perdió')
    })
    await test('Transmitir · un visor por mensajes y un visor externo solo abren el panel',async()=>{
        for(const external of [true,false]){
            const {calls,states}=setup({hl:true,source:'ht',connectedOnly:external?'A':'',duo:()=>{},info:{next:'5',prev:'3'}})
            await ensure(()=>mode()===(external?'external':'media'),'No se abrió el visor')
            const trigger=q('.np-cast')
            assert(trigger.offsetWidth&&trigger.getBoundingClientRect().right<innerWidth,'Botón de envío oculto')
            trigger.click()
            assert(!open()&&JSON.stringify(calls)==='[[]]'&&!states.length,'Salida directa fuera del medio local')
        }
    })
    await test('Transmitir · salir limpia los observadores del medio y la sesión',async()=>{
        const {calls,states}=setup()
        await ready('A')
        const v=media()
        change(v,true)
        show()
        dispose()
        change(v,false)
        change(v,true)
        show()
        assert(!calls.length&&JSON.stringify(states)==='[[false,true],[true,true],[false,false]]','La sesión dejó eventos obsoletos')
    })
}
