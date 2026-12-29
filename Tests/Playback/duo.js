async function testDuo(){
    const emit=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}))
    const sync=(seconds,changes={})=>emit('neko-sync',{seconds,paused:false,speed:1,force:false,...changes})
    const react=name=>emit('neko-duo-reaction',name)
    const connected=value=>document.body.classList.toggle('neko-duo',value)
    const testInRoom=(label,exercise)=>test('Watch together · '+label,async()=>{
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
    await testInRoom('a small paused seek survives the pending pause alignment',async({options,pulses,actions})=>{
        run({},options)
        await ready('A')
        const v=media()
        sync(11.79,{paused:true})
        v.seeking=true
        v.dispatchEvent(new Event('seeking'))
        sync(12,{paused:true,force:true})
        assert(v.currentTime===11.79,'Aborted a nearby range')
        v.seeking=false
        v.buffered.end=()=>12.1
        v.dispatchEvent(new Event('seeked'))
        assert(v.paused&&v.currentTime===12&&!actions.length,'Lost the last paused seek')
        const count=pulses.length
        v.buffered.end=()=>13
        v.dispatchEvent(new Event('progress'))
        assert(pulses.length===count+1&&pulses.at(-1).ahead===1,'Heartbeat hid the final buffer update')
    })
    await testInRoom('settle a large correction once inside a continuous buffer',async({options,actions})=>{
        run({},options)
        await ready('A')
        const v=media()
        sync(12)
        sync(11.4)
        assert(v.currentTime===11.4,'Local correction missed the requested frame')
        sync(10.7)
        assert(v.currentTime===11.4&&!actions.length,'Repeated a correction')
        sync(29.9)
        sync(30.6)
        assert(v.currentTime===29.9,'Follow-up correction fetched a new range')
    })
    await testInRoom('report actual motion before the next heartbeat on a stale range',async({options,pulses})=>{
        run({},options)
        await ready('A')
        const v=media()
        v.currentTime=48
        v.seeking=true
        v.dispatchEvent(new Event('seeking'))
        v.seeking=false
        v.dispatchEvent(new Event('seeked'))
        assert(!pulses.at(-1).waiting,'A decoded quick seek reported a false wait')
        v.dispatchEvent(new Event('playing'))
        const count=pulses.length
        v.currentTime=48.25
        v.dispatchEvent(new Event('timeupdate'))
        assert(pulses.length===count+1&&pulses.at(-1).seconds===48.25,'Playback motion was suppressed')
        v.currentTime=48.5
        v.dispatchEvent(new Event('timeupdate'))
        assert(pulses.length===count+1,'Repeated motion triggered extra heartbeats')
    })
    await testInRoom('standard, floating and out-of-room access',async({options,actions,panels})=>{
        connected(false)
        run({},options)
        await ready('A')
        const v=media()
        const button=q('.np-duo')
        assert(button.title==='Ver juntos (⌘⇧J)'&&button.querySelector('.glyph-duo'),'Room access missing')
        button.click()
        q('.np-mini').click()
        q('.np-outside-duo').click()
        assert(panels()===2,'Failed to open in both sizes')
        q('.np-play').click()
        sync(70)
        react('heart')
        assert(!actions.length&&v.paused&&v.currentTime===0&&!q('.np-reaction'),'There was activity in a disconnected room')
        connected(true)
        sync(70)
        assert(v.currentTime===70&&!v.paused&&!actions.length,'Floating player missed shared position')
        dispose()
        sync(110)
        assert(v.currentTime===70,'A closed player received synchronization')
    })
    await testInRoom('compatible playback without unsupported controls',async({options,panels,actions,pulses})=>{
        run({},{...options,hl:true,source:'ht',connectedOnly:'A',info:{next:'4',prev:'2'}})
        await ensure(()=>mode()==='loading'&&q('.np-player').dataset.connected==='yes','Missing gated viewer')
        assert(!q('.np-episode').dataset.verified&&q('.np-episode').inert,'Exposed viewer controls')
        const entry=q('.np-outside-duo')
        assert(entry.offsetWidth&&entry.getBoundingClientRect().right<=innerWidth,'Missing button in compatible mode')
        entry.click()
        const count=pulses.length
        sync(99,{paused:true,speed:2,force:true})
        react('hug')
        assert(panels()===1&&q('.glyph-duoHug')&&!actions.length&&pulses.length===count,'Viewer changed without video controls')
    })
    await testInRoom('integrated viewer commands and media acknowledgements without echoes',async({options,actions,pulses})=>{
        run({},{...options,hl:true,source:'av'})
        await ensure(()=>mode()==='media','Viewer video missing')
        const frame=q('.np-episode')
        const requests=[]
        frame.contentWindow.postMessage=packet=>requests.push(packet)
        sync(170,{speed:1.25,paused:true})
        assert(requests.map(x=>x.type).join()==='playbackRate,currentTime,pause'&&requests[1].value===170,'Shared pause missing in integrated viewer')
        sendSynthetic(frame,'pause',{currentTime:170,paused:true})
        sync(170)
        assert(requests.at(-1).type==='play','Integrated viewer failed to resume')
        sendSynthetic(frame,'playing',{currentTime:170})
        sendSynthetic(frame,'waiting',{currentTime:170,readyState:2})
        assert(pulses.at(-1).waiting,'Integrated viewer wait not detected')
        sendSynthetic(frame,'playing',{currentTime:171})
        assert(!actions.length&&!pulses.at(-1).waiting,'Acknowledgements generated commands or left viewer waiting')
    })
    await testInRoom('long numbering and runtime at fractional speed',async({options})=>{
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
            assert(fits,'Bar overflow at '+(info.presentation||'serie')+' ('+full.right+' of '+innerWidth+')')
        }
    })
    await testInRoom('iPhone keeps 1x and only corrects clock drift in buffered video',async({options,actions})=>{
        run({},options)
        await ready('A')
        const before=globalThis.nekoPhone
        try{
            globalThis.nekoPhone=true
            const v=media()
            v.currentTime=12
            sync(12.15)
            assert(v.currentTime===12&&v.playbackRate===1,'Small clock error restarted the decoder')
            v.buffered.end=()=>12.4
            sync(12.45)
            assert(v.currentTime===12&&v.playbackRate===1,'Clock correction requested unbuffered video')
            v.buffered.end=()=>20
            sync(12.45)
            assert(v.currentTime>=12.45&&v.currentTime<=12.65&&v.playbackRate===1,'Buffered catch-up did not preserve normal speed')
            const corrected=v.currentTime
            sync(corrected+.48)
            assert(v.currentTime===corrected,'Second update interrupted the local correction')
            sync(9,{paused:true,force:true})
            assert(v.currentTime===9&&v.paused&&!actions.length,'Explicit user seek was changed or echoed')
        }finally{globalThis.nekoPhone=before}
    })
    await testInRoom('drift, pause, speed and forced correction without echo',async({options,actions,pulses})=>{
        run({},options)
        await ready('A')
        const v=media()
        v.currentTime=80
        sync(80.15)
        assert(v.currentTime===80&&v.playbackRate===1,'Unnecessary rate switch near the shared clock')
        sync(81.14)
        assert(v.currentTime===80&&v.playbackRate===1.05&&pulses.at(-1).speed===1,'Clock adjustment changed user speed or sought')
        sync(81.16)
        assert(v.currentTime===81.16&&v.playbackRate===1,'Major drift not corrected')
        sync(81.18,{force:true})
        assert(v.currentTime===81.16,'Echo restarted the previous seek')
        sync(81.31,{force:true})
        assert(v.currentTime===81.31,'Forced correction not applied')
        sync(81.36,{paused:true})
        assert(v.paused&&v.currentTime===81.31,'Unnecessary position change while paused')
        sync(81.5,{paused:true,speed:1.5})
        assert(v.paused&&v.currentTime===81.5&&v.playbackRate===1.5&&pulses.at(-1).speed===1.5,'No pause syncing')
        q('.np-settings').click()
        sync(92,{speed:.75})
        assert(!v.paused&&v.currentTime===92&&v.playbackRate===.75,'Failed to return to shared time')
        assert(q('[data-group=speed] [aria-pressed=true]').innerText.includes('0,75'),'Panel does not reflect speed')
        sync(92)
        assert(!actions.length,'Remote command triggered local echo')
    })
    await testInRoom('a metadata-only guest waits for data and applies only the latest target',async({options,pulses})=>{
        run({},{...options,startPaused:true,airVideo:v=>v.readyState=1})
        await ensure(()=>mode()==='media','Missing paused guest')
        const v=media()
        sync(38,{paused:true,force:true})
        sync(50,{paused:true,force:true})
        assert(!v.currentTime&&v.paused,'Seek sent to WebKit before the first sample')
        v.readyState=3
        v.dispatchEvent(new Event('canplay'))
        assert(v.currentTime===50&&v.paused&&pulses.at(-1).readyState===3,'Guest lost the latest shared target')
    })
    await testInRoom('a slow seek can starve with full readyState and no waiting event',async({options,pulses})=>{
        run({},options)
        await ready('A')
        const v=media()
        v.seeking=true
        v.dispatchEvent(new Event('seeking'))
        assert(pulses.at(-1).seeking&&!pulses.at(-1).waiting,'Short seek interrupted the other viewer')
        await ensure(()=>pulses.at(-1).waiting,'Slow seek did not put the room on hold')
        const pos=v.currentTime
        sync(pos+3)
        assert(v.currentTime===pos,'A periodic clock cancelled the pending seek')
        v.seeking=false
        v.dispatchEvent(new Event('seeked'))
        assert(!pulses.at(-1).waiting&&!pulses.at(-1).seeking,'Room still waiting after the seek')
    })
    await testInRoom('reject invalid messages and those received during loading',async({options,actions})=>{
        run({},options)
        sync(100,{paused:true,speed:2})
        await ready('A')
        const v=media()
        for(const changes of [{seconds:-1},{seconds:NaN},{seconds:Infinity},{seconds:'88'},
            {speed:1.12},{speed:'1'},{speed:3},{paused:1},{force:'sí'},{force:null}])sync(100,changes)
        for(const payload of [null,{},[],true])emit('neko-sync',payload)
        assert(!v.paused&&v.currentTime===0&&v.playbackRate===1&&!actions.length,'Malformed command accepted')
    })
    await testInRoom('sleep settings appear during a session and resume is never a toggle',async({options,actions})=>{
        let active=false,opened=0
        options.checkIn=()=>({active:()=>active,settings:()=>opened++})
        run({},options)
        await ready('A')
        q('.np-settings').click()
        assert(q('.np-check-in').hidden,'Sleep controls appeared before a room existed')
        q('.np-close').click()
        active=true
        q('.np-settings').click()
        assert(!q('.np-check-in').hidden,'Missing sleep check-in button')
        q('.np-check-in').click()
        assert(opened===1&&q('.np-panel').hidden,'The interval editor must replace the settings panel')
        emit('neko-transport','pause')
        emit('neko-transport','play')
        emit('neko-transport','play')
        assert(!media().paused&&actions.map(a=>a.type).join()==='pause,play,play','A second resume paused the room')
    })
    await testInRoom('local controls, keyboard and timer share intent only',async({options,actions})=>{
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
        assert(actions.map(a=>a.type).join()==='pause,play,seek,pause,rate,rate','Commands missing or media echo')
        assert(actions[0].paused&&!actions[1].paused&&actions[2].seconds===45.5&&actions[3].paused,'Previous position or pause sent')
        assert(actions[4].speed===1.25&&actions[4].paused&&actions[5].speed===1,'The chosen speed was not shared')
    })
    await testInRoom('one send per drag, cancellation or keyboard change',async({options,actions})=>{
        run({},options)
        await ready('A')
        const slider=q('.np-progress')
        slider.dispatchEvent(new PointerEvent('pointerdown',{clientX:60}))
        for(let i=1;i<=100;i++){
            slider.value=i
            slider.dispatchEvent(new Event('input'))
        }
        sync(800,{force:true})
        assert(!actions.length&&media().currentTime===0,'Video moved before gesture release')
        window.dispatchEvent(new PointerEvent('pointerup'))
        slider.dispatchEvent(new Event('change'))
        slider.dispatchEvent(new PointerEvent('pointerdown'))
        slider.value=150
        slider.dispatchEvent(new Event('input'))
        window.dispatchEvent(new PointerEvent('pointercancel'))
        assert(actions.length===1&&actions[0].seconds===100&&media().currentTime===100,'Sent multiple seeks or confirmed a canceled seek')
        slider.value=102
        slider.dispatchEvent(new Event('input'))
        slider.dispatchEvent(new Event('change'))
        assert(actions.length===2&&actions[1].seconds===102,'Duplicate keyboard seek')
    })
    await testInRoom('real wait and immediate recovery without pulse storms',async({options,pulses,actions})=>{
        run({},options)
        await ready('A')
        const v=media()
        assert(pulses.every(p=>p.waiting===false),'A speculative wait was announced')
        const count=pulses.length
        v.readyState=2
        for(let i=0;i<10;i++)v.dispatchEvent(new Event('waiting'))
        assert(pulses.length===count+1&&pulses.at(-1).waiting,'The start of the wait was not announced once')
        v.readyState=4
        v.dispatchEvent(new Event('playing'))
        assert(pulses.length===count+2&&!pulses.at(-1).waiting,'No immediate recovery was announced')
        v.dispatchEvent(new Event('waiting'))
        v.pause()
        assert(pulses.at(-1).paused&&!pulses.at(-1).waiting&&!actions.length,'Natural pause retained wait or generated a command')
    })
    await testInRoom('accessible bounded temporary reactions with reduced motion',async({options,actions})=>{
        run({},options)
        await ready('A')
        const rack=q('.np-reactions')
        const active=document.activeElement
        for(const type of ['heart','laugh','wow','cry','hug','fire','kiss','blush','sleepy','nervous','cool','dizzy']){
            react(type)
            const sticker=rack.lastElementChild
            assert(sticker?.dataset.reaction===type&&sticker.getAttribute('aria-label')&&!q('.glyph-info',sticker),'Reaction without icon or name')
            assert(getComputedStyle(sticker).animationName==='none','Motion preference ignored')
        }
        for(const bad of ['<script>','__proto__',{},[],null,42,'unknown'])react(bad)
        assert(rack.childElementCount===3&&rack.firstElementChild.dataset.reaction==='nervous','Accepted duplicates or arbitrary text')
        assert(document.activeElement===active&&!actions.length,'The reaction took focus or affected controls')
        await ensure(()=>rack.childElementCount===0,'Reduced-motion reaction remained on screen',3000)
    })
}
