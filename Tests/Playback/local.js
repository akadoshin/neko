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
        assert(!disposeLocal(true)&&!q('video'),'A hidden local video was kept')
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
    assert(video&&!q('iframe')&&!q('.np-poster').src&&!external.length,'Viewer or cover requested')
    if(scene==='error'){
        await until(()=>q('.np-player').dataset.mode==='error','Missing error state')
        q('.np-primary').click()
        assert(back===1&&!external.length&&!video.hasAttribute('src'),'A remote alternative was consulted')
        return 'OK     Offline · local read error and Back'
    }
    await until(()=>video.currentTime>12.2&&video.videoHeight===360&&video.getVideoPlaybackQuality().totalVideoFrames>0,'No decoding or resume')
    assert(q('.np-quality').textContent==='Sin conexión'&&q('.np-details').textContent==='Descargas','Local State not present')
    if(scene!=='mini'){
        const frames=()=>video.getVideoPlaybackQuality().totalVideoFrames
        const start=video.currentTime,before=frames()
        const key=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
        q('.np-settings').click()
        q('.np-pocket').click()
        assert(q('.npk-dialog[open]')&&q('.np-panel').hidden&&document.querySelectorAll('.npk-entry').length===6,'Missing pocket')
        q('[data-tool=marathon]').click()
        assert(q('.npk-result').textContent!=='—'&&!!q('.npk-pair:not([hidden]) .npk-field')===(scene==='episodio'),'Session length or film presentation')
        await until(()=>video.currentTime>start+.2&&frames()>before,'Pocket interrupted playback')
        assert(!video.paused&&q('video')===video,'Pocket replaced the media')
        key('Escape')
        assert(q('[data-tool=numbers]'),'Failed to go back to the pocket')
        q('[data-tool=numbers]').click()
        q('.npk-cta').click()
        assert(q('.npk-money input').value==='10000'&&q('.npk-result').textContent==='—','Offline amount or rate')
        q('.npk-manual').open=true
        q('.npk-manual input').value='12,5'
        q('.npk-manual input').dispatchEvent(new Event('input'))
        assert(q('.npk-result').textContent==='125.000','Manual rate was ignored')
        q('.npk-swap').click()
        assert(q('.npk-result').textContent==='10.000','Manual reverse rate')
        q('.npk-dismiss').click()
        assert(!q('.npk-dialog')&&document.activeElement===q('.np-settings'),'Pocket did not restore focus')
        key('b')
        q('[data-tool=words]').click()
        const input=q('.npk-finder input')
        input.focus()
        input.value='ohayo'
        input.dispatchEvent(new Event('input'))
        key('k')
        assert(q('.npk-jp')?.textContent==='おはよう'&&!video.paused,'Typing controlled the movie or no result')
        key('Escape')
        key('Escape')
        assert(!q('.npk-dialog')&&!external.length,'Failed to close pocket')
    }
    q('.np-cast').click()
    q('.np-duo').click()
    q('.np-mini').click()
    assert(casts===1&&duo===1&&document.body.classList.contains('mini'),'Output, Duo or floating controls inactive')
    if(scene==='mini'){
        const tag=q('.np-title span')
        assert(tag.textContent==='Local'&&tag.scrollWidth<=tag.clientWidth+1,'The file tag was cut')
        assert(!q('.np-save')&&innerWidth===320&&video.clientWidth===innerWidth,'Duplicate controls or clipped video')
        return 'OK     Offline · floating player and 320 px label'
    }
    q('.np-settings').click()
    assert(!q('[data-group=priority]')&&!q('[data-group=language]')&&q('[data-group=speed]'),'Servers offered')
    q('.np-download').click()
    q('.np-outside-mini').click()
    send('neko-download')
    q('.np-details').click()
    assert(saves.length===3&&saves.every(s=>s.reason==='library'&&!s.url),'Token leaked outside the video')
    document.body.classList.add('neko-duo')
    send('neko-sync',{force:true,paused:true,seconds:25,speed:1.5})
    await until(()=>video.paused&&video.currentTime>=24.9&&video.playbackRate===1.5&&progress.includes(25),'Missing position, speed or pause')
    assert(!external.length&&events.some(e=>e.mode==='media'&&e.speed===1.5),'Provider resolved or missing pulses')
    send('neko-transport','next')
    if(scene==='episodio'){
        assert(episodes.length===1&&episodes[0].number==='3','The next local episode was omitted')
        send('neko-transport','previous')
        assert(episodes[1]?.number==='1','The previous local episode was omitted')
        send('neko-sync',{force:true,paused:false,seconds:39.5,speed:1.5})
        await until(()=>episodes.length===3,'No automatic advance')
        assert(episodes[2]?.number==='3'&&!external.length,'Remote preload or incorrect continuation')
    }else assert(!episodes.length&&!q('.np-next'),'An episode was offered in a film')
    return 'OK     Offline · H.264, resume, advance, speed, Duo, floating player, outputs and progress · '+scene
}
