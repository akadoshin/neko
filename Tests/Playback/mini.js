async function checkMini(size,scene,embeddedCSS){
    const host=q('#host'),small=size<800
    document.body.classList.toggle('mini',small)
    document.body.classList.toggle('neko-duo',scene==='juntos')
    host.className='playerHost'
    const label='Una historia muy larga con dos hermanos en busca de un secreto que cambió su mundo'
    const actions={duo:()=>{},cast:()=>{},airVideo:scene==='transmitir'?mockOutput:undefined,info:{title:label,prev:'2',next:'4'},autoplay:true,prepare:(_,ok)=>ok}
    const box=n=>n.getBoundingClientRect()
    const inFrame=n=>{
        const r=box(n)
        assert(r.width>0&&r.height>0&&r.left>=-.5&&r.top>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,
            'Fuera de la ventana '+n.className+' '+JSON.stringify(r))
        if(small&&n.matches('button,input'))assert(r.top>=26||r.left>=innerWidth-162,'Bajo la zona de arrastre '+n.className)
    }
    const visible=selector=>{
        const n=q(selector)
        assert(n,'Falta '+selector)
        inFrame(n)
        return n
    }
    assert(innerWidth===size,'No se redimensionó la ventana')
    if(scene==='error')actions.stuck='A'
    if(scene==='descargas')actions.download=()=>{}
    if(scene==='cine')actions.info={title:label,presentation:'film'}
    if(scene==='cargando')actions.stuck='A'
    run({},actions)
    if(scene==='error'||scene==='cargando')await ensure(()=>media()?.dataset.host==='A','No se creó el visor de prueba')
    else await ready('A')
    const v=media()
    const doc=q('.np-episode').contentDocument
    const style=doc.createElement('style')
    style.textContent=embeddedCSS
    doc.documentElement.classList.add('neko-embedded')
    doc.head.append(style)
    v.style.setProperty('background','linear-gradient(115deg,#342347,#704557 42%,#d09273 78%,#61344d)','important')
    v.currentTime=734.8
    v.buffered.end=()=>750
    v.dispatchEvent(new Event('timeupdate'))
    switch(scene){
    case 'transmitir':{
        const trigger=visible('.np-cast')
        trigger.click()
        const box=visible('.np-outputs')
        for(const selector of ['.np-airplay','.np-outputs-more','.np-output-close'])visible(selector)
        assert(box.open&&box.scrollWidth<=box.clientWidth+1&&box.scrollHeight<=box.clientHeight+1,'El menú se desborda')
        assert(document.activeElement===q('.np-airplay'),'Falta el foco del selector')
        return 'OK     '+scene+' en '+innerWidth+' × '+innerHeight
    }
    case 'juntos':{
        for(const detail of ['heart','laugh','wow'])window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail}))
        const stickers=document.querySelectorAll('.np-reaction')
        assert(stickers.length===3,'Faltan reacciones')
        for(const n of stickers){
            inFrame(n)
            assert(box(n).top>box(q('.np-top')).bottom&&box(n).bottom<innerHeight*.67,'Reacción sobre los controles o los subtítulos')
        }
        if(small)assert(!q('.np-duo').offsetWidth,'Botón duplicado en miniatura')
        else assert(!q('.np-outside-duo').offsetWidth,'Botón duplicado en ventana')
        break
    }
    case 'intro':{
        const intro=q('.np-player')
        intro.classList.add('np-intro')
        intro.dataset.mode='loading'
        const header=q('.np-top')
        header.replaceChildren(q('.np-back'),q('.np-title'),q('.np-outside-mini'))
        visible('.np-loading')
        visible('.np-back')
        visible('.np-outside-mini')
        break
    }
    case 'alerta':{
        dispose()
        host.innerHTML='<div class="status"><h2>Este episodio no está disponible</h2><p>Puedes volver a la ficha o intentar cargarlo de nuevo.</p><button class="action white">Reintentar</button></div><button class="circle quick-exit"></button>'
        q('.status').prepend(nekoIcon('refresh',40))
        q('.quick-exit').append(nekoIcon('back',23))
        visible('.quick-exit')
        visible('.status h2')
        visible('.status .action')
        return 'OK     '+scene+' en '+innerWidth+' × '+innerHeight
    }
    case 'descargas':
    case 'ajustes':
        q('.np-settings').click()
        visible('.np-panel')
        visible('.np-close')
        if(scene==='descargas'){
            if(size>=920)visible('.np-save')
            else assert(!q('.np-save').offsetWidth,'Se duplicó el control de descarga en una ventana estrecha')
            const save=visible('.np-download')
            visible('.np-download .glyph-download')
            assert(save.scrollWidth<=save.clientWidth+1&&save.scrollHeight<=save.clientHeight+1,'Se cortó el nombre de Descargas')
        }
        assert(q('.np-panel').scrollWidth<=q('.np-panel').clientWidth,'Desbordamiento horizontal en ajustes')
        break
    case 'error':
        fail()
        await ready('B')
        fail()
        await ensure(()=>mode()==='error','Falta el estado de error')
        break
    case 'cargando':
        assert(mode()==='loading','No se mantuvo la espera')
        visible('.np-loading')
        break
    case 'siguiente':
        v.currentTime=v.duration-4
        v.buffered.end=()=>v.duration
        v.dispatchEvent(new Event('timeupdate'))
        visible('.np-cancel')
        assert(box(q('.np-countdown')).bottom<=box(q('.np-bottom')).top,'El aviso se cruza con la barra')
        break
    case 'final':
    case 'cine':
        config.autoplay=false
        v.currentTime=v.duration
        v.ended=true
        v.dispatchEvent(new Event('ended'))
        assert(mode()==='ended','No se vio el cierre')
        break
    case 'pausa':
        v.pause()
        assert(q('.np-big').offsetWidth===0,'Dos botones de pausa')
        break
    }
    if(scene!=='ajustes'&&scene!=='descargas'){
        if(small)visible('.np-outside-mini')
        if(mode()==='media'){
            assert(q('#video_box iframe',doc).offsetWidth===innerWidth&&q('#video_box iframe',doc).offsetHeight===innerHeight,'El visor no ocupa toda la ventana')
            const controls=['.np-cast','.np-progress','.np-time','.np-mute','.np-next','.np-play']
            if(!small)controls.push('.np-duo','.np-mini','.np-fullscreen')
            else controls.push('.np-outside-duo','.np-outside-mini','.np-settings')
            const positions=controls.map(selector=>box(visible(selector)))
            if(scene==='vídeo'){
                const label=q('.np-title span')
                assert(label.scrollWidth<=label.clientWidth+1,'Se cortó el número de episodio')
            }
            assert(positions.every((r,i)=>positions.slice(i+1).every(b=>
                r.right<=b.left+.5||b.right<=r.left+.5||r.bottom<=b.top+.5||b.bottom<=r.top+.5)),'Controles superpuestos')
            assert(q('.np-episode').offsetWidth===innerWidth&&q('.np-episode').offsetHeight===innerHeight,'Se recortó el vídeo')
        }
        if(scene==='final'||scene==='cine'||scene==='error'){
            visible('.np-primary')
            if(q('.np-secondary'))visible('.np-secondary')
        }
    }
    return 'OK     '+scene+' en '+innerWidth+' × '+innerHeight
}
