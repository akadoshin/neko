async function testDuo(){
    const emit=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}))
    const sync=(seconds,changes={})=>emit('neko-sync',{seconds,paused:false,speed:1,force:false,...changes})
    const react=name=>emit('neko-duo-reaction',name)
    const connected=value=>document.body.classList.toggle('neko-duo',value)
    const testInRoom=(label,exercise)=>test('Ver juntos · '+label,async()=>{
        const actions=[],pulses=[]
        let panels=0
        const options={duoAction:a=>actions.push(a),duo:()=>panels++,pulse:p=>pulses.push(p)}
        connected(true)
        try{
            await exercise({options,actions,pulses,panels:()=>panels})
        }finally{
            connected(false)
            document.body.classList.remove('mini')
        }
    })
    await testInRoom('acceso normal, miniatura y fuera de la sala',async({options,actions,panels})=>{
        connected(false)
        run({},options)
        await ready('A')
        const v=media()
        const button=q('.np-duo')
        assert(button.title==='Ver juntos (⌘⇧J)'&&button.querySelector('.glyph-duo'),'Falta el acceso de la sala')
        button.click()
        q('.np-mini').click()
        q('.np-outside-duo').click()
        assert(panels()===2,'No se abrió desde ambos tamaños')
        q('.np-play').click()
        sync(70)
        react('heart')
        assert(!actions.length&&v.paused&&v.currentTime===0&&!q('.np-reaction'),'Hubo actividad de una sala desconectada')
        connected(true)
        sync(70)
        assert(v.currentTime===70&&!v.paused&&!actions.length,'La miniatura no reanudó desde el punto compartido')
        dispose()
        sync(110)
        assert(v.currentTime===70,'Un reproductor cerrado recibió sincronización')
    })
    await testInRoom('reproducción compatible sin forzar mandos no disponibles',async({options,panels,actions,pulses})=>{
        run({},{...options,hl:true,source:'ht',connectedOnly:'A',info:{next:'4',prev:'2'}})
        await ensure(()=>mode()==='external','No arrancó el modo compatible')
        const entry=q('.np-outside-duo')
        assert(entry.offsetWidth&&entry.getBoundingClientRect().right<=innerWidth,'Falta el botón en modo compatible')
        entry.click()
        const count=pulses.length
        sync(99,{paused:true,speed:2,force:true})
        react('hug')
        assert(panels()===1&&q('.glyph-duoHug')&&!actions.length&&pulses.length===count,'Se alteró el visor sin control de vídeo')
    })
    await testInRoom('órdenes al visor integrado y confirmaciones del medio sin eco',async({options,actions,pulses})=>{
        run({},{...options,hl:true,source:'av'})
        await ensure(()=>mode()==='media','No llegó el vídeo del visor')
        const frame=q('.np-episode')
        const requests=[]
        frame.contentWindow.postMessage=packet=>requests.push(packet)
        sync(170,{speed:1.25,paused:true})
        assert(requests.map(x=>x.type).join()==='playbackRate,currentTime,pause'&&requests[1].value===170,'No se aplicó la pausa compartida al visor integrado')
        sendSynthetic(frame,'pause',{currentTime:170,paused:true})
        sync(170)
        assert(requests.at(-1).type==='play','No se reanudó el visor integrado')
        sendSynthetic(frame,'playing',{currentTime:170})
        sendSynthetic(frame,'waiting',{currentTime:170,readyState:2})
        assert(pulses.at(-1).waiting,'No se identificó una espera en el visor integrado')
        sendSynthetic(frame,'playing',{currentTime:171})
        assert(!actions.length&&!pulses.at(-1).waiting,'Las confirmaciones generaron órdenes o dejaron el visor esperando')
    })
    await testInRoom('controles con numeración y duración largas a velocidad fraccionaria',async({options})=>{
        for(const info of [{next:'1023',prev:'1021'},{presentation:'film'}]){
            run({},{...options,info})
            await ready('A')
            const v=media()
            q('.np-player').style.width='860px'
            v.duration=14380
            v.dispatchEvent(new Event('durationchange'))
            sync(12140,{speed:1.75})
            v.dispatchEvent(new Event('timeupdate'))
            const full=q('.np-fullscreen').getBoundingClientRect()
            const bar=q('.np-controls')
            const fits=full.right<=innerWidth&&bar.scrollWidth<=bar.clientWidth+1
            sync(12140)
            assert(fits,'Desbordamiento de la barra en '+(info.presentation||'serie')+' ('+full.right+' de '+innerWidth+')')
        }
    })
    await testInRoom('desfase, pausa, velocidad y corrección forzada sin eco',async({options,actions,pulses})=>{
        run({},options)
        await ready('A')
        const v=media()
        v.currentTime=80
        sync(81.14)
        assert(v.currentTime===80,'Salto por un desfase pequeño')
        sync(81.16)
        assert(v.currentTime===81.16,'No se corrigió un desfase importante')
        sync(81.18,{force:true})
        assert(v.currentTime===81.18,'No se aplicó la corrección forzada')
        sync(81.4,{paused:true})
        assert(v.paused&&v.currentTime===81.18,'Se desplazó al pausar sin necesidad')
        sync(81.5,{paused:true,speed:1.5})
        assert(v.paused&&v.currentTime===81.5&&v.playbackRate===1.5&&pulses.at(-1).speed===1.5,'No se sincronizó en pausa')
        q('.np-settings').click()
        sync(92,{speed:.75})
        assert(!v.paused&&v.currentTime===92&&v.playbackRate===.75,'No volvió al tiempo compartido')
        assert(q('[data-group=speed] [aria-pressed=true]').innerText.includes('0,75'),'El panel no refleja la velocidad')
        sync(92)
        assert(!actions.length,'Una orden remota generó un eco local')
    })
    await testInRoom('rechazo de mensajes inválidos y en carga',async({options,actions})=>{
        run({},options)
        sync(100,{paused:true,speed:2})
        await ready('A')
        const v=media()
        for(const changes of [{seconds:-1},{seconds:NaN},{seconds:Infinity},{seconds:'88'},
            {speed:1.12},{speed:'1'},{speed:3},{paused:1},{force:'sí'},{force:null}])sync(100,changes)
        for(const payload of [null,{},[],true])emit('neko-sync',payload)
        assert(!v.paused&&v.currentTime===0&&v.playbackRate===1&&!actions.length,'Entró una orden mal formada')
    })
    await testInRoom('controles locales, teclado y temporizador comparten solo la intención',async({options,actions})=>{
        run({},options)
        await ready('A')
        const v=media()
        v.currentTime=35.5
        q('.np-play').click()
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'k'}))
        emit('neko-transport','forward')
        emit('neko-transport','pause')
        q('.np-settings').click()
        clickChoice('1,25×')
        clickChoice('1×')
        q('.np-close').click()
        q('.np-volume').value=0
        q('.np-volume').dispatchEvent(new Event('input'))
        v.currentTime=50
        for(const type of ['playing','seeking','seeked','timeupdate','pause'])v.dispatchEvent(new Event(type))
        assert(actions.map(a=>a.type).join()==='pause,play,seek,pause,rate,rate','Faltan órdenes o hubo eco del medio')
        assert(actions[0].paused&&!actions[1].paused&&actions[2].seconds===45.5&&actions[3].paused,'Se envió la posición o pausa anterior')
        assert(actions[4].speed===1.25&&actions[4].paused&&actions[5].speed===1,'No se compartió la velocidad elegida')
    })
    await testInRoom('un envío por arrastre, cancelación y cambio por teclado',async({options,actions})=>{
        run({},options)
        await ready('A')
        const slider=q('.np-progress')
        slider.dispatchEvent(new PointerEvent('pointerdown',{clientX:60}))
        for(let i=1;i<=100;i++){
            slider.value=i
            slider.dispatchEvent(new Event('input'))
        }
        sync(800,{force:true})
        assert(!actions.length&&media().currentTime===0,'Un movimiento desplazó el vídeo antes de soltar')
        window.dispatchEvent(new PointerEvent('pointerup'))
        slider.dispatchEvent(new Event('change'))
        slider.dispatchEvent(new PointerEvent('pointerdown'))
        slider.value=150
        slider.dispatchEvent(new Event('input'))
        window.dispatchEvent(new PointerEvent('pointercancel'))
        assert(actions.length===1&&actions[0].seconds===100&&media().currentTime===100,'Se envió más de una búsqueda o se confirmó una cancelación')
        slider.value=102
        slider.dispatchEvent(new Event('input'))
        slider.dispatchEvent(new Event('change'))
        assert(actions.length===2&&actions[1].seconds===102,'Se duplicó la búsqueda por teclado')
    })
    await testInRoom('espera real y recuperación inmediata sin tormenta de pulsos',async({options,pulses,actions})=>{
        run({},options)
        await ready('A')
        const v=media()
        assert(pulses.every(p=>p.waiting===false),'Se anunció una espera especulativa')
        const count=pulses.length
        v.readyState=2
        for(let i=0;i<10;i++)v.dispatchEvent(new Event('waiting'))
        assert(pulses.length===count+1&&pulses.at(-1).waiting,'No se anunció el inicio de la espera una sola vez')
        v.readyState=4
        v.dispatchEvent(new Event('playing'))
        assert(pulses.length===count+2&&!pulses.at(-1).waiting,'No se anunció la recuperación inmediata')
        v.dispatchEvent(new Event('waiting'))
        v.pause()
        assert(pulses.at(-1).paused&&!pulses.at(-1).waiting&&!actions.length,'La pausa natural no limpió la espera o generó una orden')
    })
    await testInRoom('reacciones accesibles, acotadas y efímeras con movimiento reducido',async({options,actions})=>{
        run({},options)
        await ready('A')
        const rack=q('.np-reactions')
        const active=document.activeElement
        for(const type of ['heart','laugh','wow','cry','hug','fire']){
            react(type)
            const sticker=rack.lastElementChild
            assert(sticker?.dataset.reaction===type&&sticker.getAttribute('aria-label')&&!q('.glyph-info',sticker),'Reacción sin icono o nombre')
            assert(getComputedStyle(sticker).animationName==='none','La preferencia de movimiento se ignoró')
        }
        for(const bad of ['<script>','__proto__',{},[],null,42,'unknown'])react(bad)
        assert(rack.childElementCount===3&&rack.firstElementChild.dataset.reaction==='cry','Hubo duplicados o se admitió texto ajeno')
        assert(document.activeElement===active&&!actions.length,'La reacción tomó el foco o afectó los controles')
        await ensure(()=>rack.childElementCount===0,'La reacción sin movimiento se quedó en pantalla',3000)
    })
}
