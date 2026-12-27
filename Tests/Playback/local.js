let disposeLocal
async function checkLocal(url,scene){
    const q=s=>document.querySelector(s)
    const assert=(ok,why)=>{if(!ok)throw Error(why)}
    const until=async(cond,why)=>{
        for(let i=0;i<85;i++){
            if(cond())return
            await new Promise(done=>setTimeout(done,60))
        }
        throw Error(why+' · '+q('.np-player')?.dataset.mode+' · '+q('video')?.error?.code)
    }
    const send=(type,detail)=>window.dispatchEvent(new CustomEvent(type,{detail}))
    if(disposeLocal){
        assert(!disposeLocal(true)&&!q('video'),'Se conservó un vídeo local oculto')
        disposeLocal=null
    }
    document.body.classList.remove('mini','neko-duo')
    const item={source:'local',slug:'file-abcd',title:'Vídeo importado',number:'1',presentation:'single'}
    if(scene==='episodio')Object.assign(item,{title:'Viaje al amanecer',presentation:'series',source:'hl',prev:'1',number:'2',next:'3'})
    const saves=[],progress=[],events=[],episodes=[],external=[]
    let casts=0,back=0,duo=0
    const unexpected=()=>external.push(true)
    disposeLocal=mountPlayer(q('#host'),item,{
        offlineURL:scene==='error'?url.replace(/\/video\/./,'/video/'+(url.split('/').pop()[0]==='0'?'1':'0')):url,
        icon:nekoIcon,resume:()=>12,autoplay:()=>true,progress:(_,seconds)=>progress.push(seconds),
        back:()=>back++,download:data=>saves.push(data),cast:()=>casts++,duo:()=>duo++,
        mini:()=>{document.body.classList.toggle('mini');send('neko-mini')},
        pulse:event=>events.push(event),play:next=>episodes.push(next),art:'https://jkanime.net/no.jpg',
        prepare:unexpected,metadata:unexpected,park:unexpected,details:unexpected,discard:unexpected,fallback:unexpected
    })
    const video=q('video.np-episode')
    assert(video&&!q('iframe')&&!q('.np-poster').src&&!external.length,'Se consultó un visor o una portada')
    if(scene==='error'){
        await until(()=>q('.np-player').dataset.mode==='error','Falta el estado de error')
        q('.np-primary').click()
        assert(back===1&&!external.length&&!video.hasAttribute('src'),'Se consultó una alternativa remota')
        return 'OK     Sin conexión · error de lectura local y Volver'
    }
    await until(()=>video.currentTime>12.2&&video.videoHeight===360&&video.getVideoPlaybackQuality().totalVideoFrames>0,'Sin decodificación o reanudación')
    assert(q('.np-quality').textContent==='Sin conexión'&&q('.np-details').textContent==='Descargas','Estado local ausente')
    q('.np-cast').click()
    q('.np-duo').click()
    q('.np-mini').click()
    assert(casts===1&&duo===1&&document.body.classList.contains('mini'),'Controles de salida, Dúo o miniatura inactivos')
    if(scene==='mini'){
        const tag=q('.np-title span')
        assert(tag.textContent==='Local'&&tag.scrollWidth<=tag.clientWidth+1,'La etiqueta del archivo quedó cortada')
        assert(!q('.np-save')&&innerWidth===320&&video.clientWidth===innerWidth,'Controles duplicados o vídeo recortado')
        return 'OK     Sin conexión · miniatura local y etiqueta a 320 px'
    }
    q('.np-settings').click()
    assert(!q('[data-group=priority]')&&!q('[data-group=language]')&&q('[data-group=speed]'),'Se ofrecieron servidores')
    q('.np-download').click()
    q('.np-outside-mini').click()
    send('neko-download')
    q('.np-details').click()
    assert(saves.length===3&&saves.every(s=>s.reason==='library'&&!s.url),'El token salió del vídeo')
    document.body.classList.add('neko-duo')
    send('neko-sync',{force:true,paused:true,seconds:25,speed:1.5})
    await until(()=>video.paused&&video.currentTime>=24.9&&video.playbackRate===1.5&&progress.includes(25),'Faltan posición, velocidad o pausa')
    assert(!external.length&&events.some(e=>e.mode==='media'&&e.speed===1.5),'Se resolvió un proveedor o faltan pulsos')
    send('neko-transport','next')
    if(scene==='episodio'){
        assert(episodes.length===1&&episodes[0].number==='3','Se omitió el siguiente episodio local')
        send('neko-transport','previous')
        assert(episodes[1]?.number==='1','Se omitió el episodio local previo')
        send('neko-sync',{force:true,paused:false,seconds:39.5,speed:1.5})
        await until(()=>episodes.length===3,'No avanzó automáticamente')
        assert(episodes[2]?.number==='3'&&!external.length,'Precarga remota o continuación incorrecta')
    }else assert(!episodes.length&&!q('.np-next'),'Se ofreció un episodio en una película')
    return 'OK     Sin conexión · H.264, reanudar, avance, velocidad, Dúo, miniatura, salidas y progreso · '+scene
}
