async function testDownloads(){
    const ask=()=>window.dispatchEvent(new Event('neko-download'))
    const link='https://media.invalid/copia.mp4?ttl=120'
    const direct=v=>Object.defineProperty(v,'currentSrc',{value:link,writable:true,configurable:true})
    const setup=params=>{
        const calls=[]
        run({},{airVideo:direct,...params,download:data=>calls.push(data)})
        return calls
    }
    await test('Bitácora · descarga automática a partir del segundo 8, una vez por episodio',async()=>{
        __NEKO_TOOLS__
        const icon=nekoIcon,cinema=NekoCinema,player=q('#host'),host=player,handedOff=false,offline=null,kind='series'
        const duoDetails={source:'jk',slug:'local',number:'3'}
        const record={...duoDetails,title:'Serie local de prueba',presentation:'series'},playing=record
        const state={},events=[],post=(type,payload)=>events.push({type,payload})
        const journal=NekoJournal.connect({el,btn,icon,state,remember:()=>true})
        const bridge={__NEKO_DOWNLOAD__}
        const start=async()=>{
            run({},{...bridge,info:record,airVideo:direct,journal:journal.playback(record)})
            await ready('A')
            return media()
        }
        const update=(v,t)=>{v.currentTime=t;v.dispatchEvent(new Event('timeupdate'))}
        let v=await start()
        update(v,10)
        assert(!events.length,'Descarga automática sin que el usuario la habilitara')
        state.journal.auto=['jk/local']
        v=await start()
        update(v,7)
        assert(!events.length,'La copia se solicitó antes del umbral de reproducción')
        globalThis.nekoLimitPrefetch=true
        update(v,8)
        assert(!events.length,'La red de uso limitado no permitió la descarga')
        globalThis.nekoLimitPrefetch=false
        update(v,9)
        update(v,10)
        assert(events.length===1&&events[0].type==='automaticDownload'&&events[0].payload.url===link&&
            events[0].payload.expectedSeconds===v.duration&&events[0].payload.number==='3'&&!events[0].payload.hidden,'Falta la única solicitud para el archivo autorizado')
        const protectedMedia=await start()
        protectedMedia.setAttribute('controlslist','nodownload')
        update(protectedMedia,10)
        assert(events.length===1,'Se intentó una transferencia prohibida por el reproductor')
        const adaptive=await start()
        adaptive.currentSrc='https://media.invalid/demo.m3u8'
        update(adaptive,10)
        assert(events.length===1,'Se intentó guardar una lista HLS como archivo directo')
    })
    await test('Descargas · el búfer interrumpe y libera la red con margen',async()=>{
        const pulses=[]
        setup({protectStream:busy=>pulses.push(busy)})
        await ready('A')
        const v=media()
        let end=20
        v.buffered={length:1,start:()=>0,end:()=>end}
        const update=n=>{end=n;v.dispatchEvent(new Event('timeupdate'));return pulses.at(-1)}
        assert(!update(20)&&update(2)&&update(8)&&!update(15),'Umbrales de retirada y recuperación incorrectos')
        v.seeking=true;v.dispatchEvent(new Event('seeking'))
        assert(pulses.at(-1),'La descarga podía competir al adelantar')
        v.seeking=false;v.dispatchEvent(new Event('seeked'))
        assert(!pulses.at(-1),'No se liberó el búfer tras el salto')
    })
    await test('Descargas · solo tras pulsación y únicamente el vídeo activo',async()=>{
        const calls=setup()
        await ready('A')
        assert(!calls.length,'Se envió el vídeo al arrancar')
        q('.np-settings').click()
        assert(q('.np-download').title.includes('Descargar'),'Falta el título')
        q('.np-download').click()
        assert(hidden()&&calls.length===1&&calls[0].url===link&&calls[0].reason==='direct'&&calls[0].height===720&&calls[0].expectedSeconds===media().duration,'Enlace directo incorrecto')
        media().currentSrc='https://media.invalid/firma?id=a'
        ask()
        assert(calls[1]?.url===media().currentSrc,'Se conservó un enlace caducado')
        q('.np-save').click()
        assert(calls[2]?.url===media().currentSrc,'No respondió el botón de la barra')
        dispose()
        ask()
        assert(calls.length===3,'El reproductor desmontado recibió una orden')
    })
    await test('Descargas · formatos adaptativos, esquema local, credenciales y claves',async()=>{
        const calls=setup()
        await ready('A')
        const v=media()
        const deny=reason=>{
            ask()
            const value=calls.pop()
            assert(value?.url===''&&value.reason===reason&&value.height===0,'Se divulgó una URL o un motivo incorrecto · '+reason)
        }
        for(const url of ['blob:null/abc','data:audio/mp4,','http://media.invalid/a.mp4','https://media.invalid:8765/a.mp4',
            'https://user:password@media.invalid/f.mp4','file:///a.mov','https://media.invalid/a.M3U8?x=y',
            'https://media.invalid/a.mpd','https://media.invalid/chunk.m4s','https://media.invalid/?format=hls',
            'https://media.invalid/dl?src=test%2Em3u8','https://media.invalid/show?type=dash','https://media.invalid/file.html']){
            v.currentSrc=url
            deny('format')
        }
        v.currentSrc=''
        deny('waiting')
        v.currentSrc=link
        v.setAttribute('controlslist','nofullscreen nodownload')
        deny('protected')
        v.removeAttribute('controlslist')
        Object.defineProperty(v,'mediaKeys',{value:{},configurable:true})
        deny('protected')
        delete v.mediaKeys
        v.dispatchEvent(new Event('encrypted'))
        deny('protected')
    })
    await test('Descargas · verificación de la respuesta del visor remoto',async()=>{
        const calls=setup({hl:true})
        await ensure(()=>mode()==='media','Falta el visor')
        const frame=q('.np-episode')
        const reply={url:link,reason:'direct',height:720}
        sendSynthetic(frame,'download',reply)
        ask()
        const nonce=String(token)
        ask()
        assert(String(token)===nonce,'Se crearon dos solicitudes')
        const data={channel:'neko/video',token:frame.dataset.token,type:'download',nonce,...reply}
        for(const ev of [{source:window,origin:'https://a.invalid'},{source:frame.contentWindow,origin:'https://b.invalid'}])
            window.dispatchEvent(new MessageEvent('message',{data,...ev}))
        sendSynthetic(frame,'download',{nonce,token:'otro',...reply})
        sendSynthetic(frame,'download',{nonce:'otro',...reply})
        assert(!calls.length,'Se aceptó una respuesta ajena')
        sendSynthetic(frame,'download',{nonce,...reply})
        sendSynthetic(frame,'download',{nonce,...reply})
        assert(calls.length===1&&calls[0].url===link&&calls[0].height===720&&calls[0].expectedSeconds===1240,'No se consumió una sola respuesta')
        ask()
        sendSynthetic(frame,'download',{nonce:String(token),...reply,url:'file:///a.mp4'})
        assert(calls[1].reason==='format'&&!calls[1].url,'Se aceptó un archivo del visor')
        ask()
        sendSynthetic(frame,'download',{nonce:String(token),...reply,reason:'protected'})
        assert(calls[2].reason==='protected'&&!calls[2].url,'Se ignoró un bloqueo del visor')
        ask()
        await ensure(()=>calls[3]?.reason==='proxy','La solicitud no caducó',2700)
        sendSynthetic(frame,'download',{nonce:String(token),...reply})
        assert(calls.length===4&&!calls[3].url,'Se recibió un enlace caducado')
    })
    await test('Descargas · un token local inválido nunca lleva a Internet',async()=>{
        const calls=setup({offlineURL:'https://media.invalid/falso.mp4',hl:true})
        assert(mode()==='error'&&!hosts.length&&!q('iframe')&&!q('video').hasAttribute('src'),'Se consultó un servidor')
        ask()
        assert(calls[0].reason==='library'&&!calls[0].url,'No se abrió la biblioteca')
    })
    await test('Descargas · un archivo local sin permiso no envía su identificador a un proveedor',async()=>{
        setup({source:'local',info:{presentation:'single'}})
        assert(mode()==='error'&&!hosts.length&&!q('iframe')&&!q('video').hasAttribute('src'),'Se envió un identificador local')
    })
}
