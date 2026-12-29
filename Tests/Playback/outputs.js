// Only replace the interface to the system picker.
// WebKit provides the DOM, nested iframes, mounting and controls.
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
    await test('Casting · cancelling an alternate search cannot stop or take over the player',async()=>{
        let search,finish
        setup({nativeCast:true,tvLinks:(_,signal)=>{
            search=signal
            return new Promise(resolve=>{finish=resolve})
        }})
        await ready('A')
        const control=globalThis.nekoTVControl
        const request=control('source','alternate')
        assert(search&&!search.aborted,'No alternate lookup for a manifest')
        control('release','alternate')
        assert(search.aborted&&await request===null,'Cancelled lookup is still alive')
        finish([])
        assert(control('hold','alternate')===null,'Cancelled lookup took media control')
    })
    await test('Casting · Mac targets Neko first, keeps AirPlay available and restores progress',async()=>{
        const {calls}=setup({nativeCast:true,airVideo:v=>{
            mockOutput(v)
            v.currentSrc='https://a3.mp4upload.com:183/watch/episode.mp4'
        }})
        await ready('A')
        q('.np-cast').click()
        assert(!open()&&calls.length===1,'Cast button bypassed the native panel')
        const invoke=globalThis.nekoTVControl
        const source=await invoke('source','one')
        assert(source?.reason==='direct'&&source.expected>0,'Media was not handed to the native picker')
        assert(invoke('hold','other')===null,'Another request can pause the player')
        assert(Number.isFinite(invoke('hold','one'))&&media().paused,'The Mac should pause before sending')
        assert(q('.np-handoff .np-primary')===document.activeElement&&!q('.np-handoff.np-connected'),'Premature connection or missing remote focus')
        assert(!q('.np-top').offsetWidth&&!q('.np-bottom').offsetWidth&&!q('.np-big').offsetWidth,'Local controls remained active')
        const before=media().currentTime
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'l'}))
        window.dispatchEvent(new CustomEvent('neko-transport',{detail:'forward'}))
        assert(media().currentTime===before,'A local shortcut changed the TV handoff position')
        q('.np-handoff .np-primary').click()
        assert(calls.length===2&&!open(),'TV handoff did not open the native remote')
        assert(invoke('sync','one',29)&&q('.np-handoff.np-connected'),'Missing transfer confirmation')
        assert(invoke('release','one',33)&&!q('.np-handoff')&&q('.np-bottom').offsetWidth,'Local player was not restored')
        assert(media().currentTime===33&&invoke('release','one',9)===null,'Replayed TV callback')
        show()
        assert(open(),'AirPlay disappeared from the native route')
    })
    await test('Casting · iframe TV source needs a current nonce, and cannot answer a download',async()=>{
        const {calls}=setup({hl:true,nativeCast:true})
        await ensure(()=>mode()==='media','No active media')
        const frame=q('.np-episode')
        const invoke=globalThis.nekoTVControl
        const request=invoke('source','tv')
        const nonce=String(token)
        const url='https://a3.mp4upload.com:183/stream/one.mp4'
        const reply={url,reason:'direct',height:1080}
        sendSynthetic(frame,'tvSource',{nonce:'other',...reply,url:'https://other.invalid/episode.mp4'})
        sendSynthetic(frame,'tvSource',{nonce,token:'old',...reply,url:'https://old.invalid/episode.mp4'})
        sendSynthetic(frame,'download',{nonce,...reply})
        sendSynthetic(frame,'tvSource',{nonce,...reply})
        const result=await request
        assert(result?.url===url&&result.expected===1240,'Wrong iframe or transfer ticket')
        run()
        assert(invoke('hold','tv')===null,'Old player can pause a different episode')
    })
    await test('Casting · leave the player, report progress while browsing, then resume on Mac',async()=>{
        const saved=[],returned=[],closed=[]
        setup({nativeCast:true,report:seconds=>saved.push(seconds),tvClosed:id=>closed.push(id),
          tvDone:(resume,seconds)=>returned.push([resume,seconds]),airVideo:v=>{
            mockOutput(v);v.currentSrc='https://example.invalid/video.mp4'
          }})
        await ready('A')
        const openTV=globalThis.nekoTVControl
        assert((await openTV('source','current'))?.reason==='direct','No playable media')
        openTV('hold','current')
        assert(openTV('browse')===true,'TV could not detach')
        dispose(false);dispose=null
        const background=globalThis.nekoTVControl
        assert(closed.length===0&&background!==openTV,'Back stopped the TV')
        assert(!background('sync','old',99),'An old session can report time')
        assert(background('sync','current',77)&&saved.at(-1)===77,'Lost progress in catalog')
        assert(background('resume','current',79)&&returned.length===1&&returned[0][0]&&returned[0][1]===79,'Incorrect resume position')
        assert(!globalThis.nekoTVControl,'Residual background controller')
    })
    await test('Casting · a shared room remains on the TV while browsing and rejects late commands',async()=>{
        const events=[]
        setup({nativeCast:true,tvAttach:id=>events.push(['attach',id]),tvRelease:(id,resume)=>events.push(['release',id,resume]),
          airVideo:v=>{mockOutput(v);v.currentSrc='https://example.invalid/room.mp4'}})
        await ready('A')
        document.body.classList.add('neko-duo')
        try{
          const invoke=globalThis.nekoTVControl
          assert((await invoke('source','room'))?.reason==='direct','The room blocked direct casting')
          assert(Number.isFinite(invoke('hold','room'))&&events.length===1,'No room attachment')
          invoke('hold','room')
          assert(events.length===1,'Duplicate attachment')
          assert(invoke('browse'),'Room could not browse')
          dispose(false);dispose=null
          const detached=globalThis.nekoTVControl
          assert(detached('sync','room',41)&&!detached('release','stale',40),'Session continuity failed')
          assert(detached('resume','room',44)&&events.length===2&&events[1][2],'Session did not resume')
          assert(!detached('sync','room',65),'Released controller still writes history')
        }finally{document.body.classList.remove('neko-duo')}
    })
    await test('Casting · only this receiver can commit a prepared chapter',async()=>{
        const saved=[],changes=[]
        setup({nativeCast:true,report:n=>saved.push(n),tvChapter:async direction=>({expected:56,direction}),
          tvCommit:()=>{changes.push(true);return true},airVideo:v=>{
            mockOutput(v);v.currentSrc='https://example.invalid/video.mp4'
          }})
        await ready('A')
        const openTV=globalThis.nekoTVControl
        assert((await openTV('source','here'))?.reason==='direct','No source')
        openTV('hold','here')
        openTV('browse')
        dispose(false);dispose=null
        const remote=globalThis.nekoTVControl
        assert(!remote('next','old')&&!remote('commit','here'),'Wrong receiver')
        assert((await remote('next','here')).direction==='next','Next unavailable')
        remote('cancelChapter','here')
        assert(!remote('commit','here')&&!changes.length,'Cancelled episode took over')
        assert((await remote('previous','here')).direction==='previous','Previous unavailable')
        assert(remote('commit','here')&&!remote('commit','here')&&changes.length===1,'Repeated commit')
        assert(remote('sync','here',80)&&saved.at(-1)===56,'Progress kept old duration')
        remote('release','here',34)
    })
    await test('Casting · hide control without native panel',async()=>{
        run({}, {airVideo:mockOutput}); await ready('A')
        show()
        assert(q('.np-cast').hidden&&!open()&&!media().requests,'Shown an option without support')
    })
    await test('Casting · Mac menu prepares picker without starting AirPlay',async()=>{
        const {calls,states}=setup(); await ready('A')
        const v=media(),trigger=q('.np-cast')
        assert(trigger.title.includes('Transmitir')&&trigger.querySelector('.glyph-sendScreen'),'Label or icon missing')
        assert(trigger.getAttribute('aria-keyshortcuts')==='Meta+Shift+T','Shortcut missing')
        q('.np-settings').click()
        show()
        assert(hidden()&&open()&&trigger.getAttribute('aria-expanded')==='true','The panels were not alternated')
        assert(!calls.length&&JSON.stringify(states)==='[[false,true]]'&&!v.requests,'Output opened without user action')
        assert(document.activeElement===q('.np-airplay'),'The focus is not on AirPlay')
        state(v)
        assert(q('.np-airplay').innerText.includes('disponibles')&&!v.requests,'Stale availability')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'k'}))
        assert(open()&&!v.paused,'The menu interfered with playback')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
        assert(!open()&&document.activeElement===trigger&&trigger.getAttribute('aria-expanded')==='false','Escape did not return focus')
        trigger.click()
        q('.np-outputs-more').click()
        assert(!open()&&!v.requests&&JSON.stringify(calls)==='[[]]','Panel failed to open with empty data')
    })
    await test('Casting · pair, switch and return via receiver events',async()=>{
        const {calls,states}=setup();await ready('A')
        const v=media(),button=q('.np-cast')
        button.click()
        q('.np-airplay').click()
        assert(v.requests===1&&states.length===1,'An unconfirmed connection was announced')
        change(v,true);change(v,true)
        assert(!open()&&button.title.includes('Cambiar')&&q('.np-air-output'),'Active State absent')
        button.click()
        assert(q('.np-airplay').innerText.includes('Mac'),'Not indicated how to return')
        q('.np-airplay').click()
        change(v,false)
        assert(!open()&&v.requests===2&&!q('.np-air-output')&&!calls.length,'Disconnection is pending')
        assert(JSON.stringify(states)==='[[false,true],[true,true],[false,true]]','Duplicate or inconsistent events')
    })
    await test('Casting · local URLs, restrictions and missing APIs use native panel',async()=>{
        for(const configure of [v=>v.currentSrc='blob:local',v=>v.currentSrc='file:///ruta',
            v=>v.disableRemotePlayback=true,v=>v.webkitWirelessVideoPlaybackDisabled=true,
            v=>v.setAttribute('x-webkit-airplay','deny'),v=>v.webkitShowPlaybackTargetPicker=null]){
            const {calls,states}=setup({airVideo:v=>{mockOutput(v);configure(v)}})
            await ready('A')
            q('.np-cast').click()
            assert(!open()&&!media().requests&&!states.length&&JSON.stringify(calls)==='[[]]','An incompatible option was forced')
        }
    })
    await test('Casting · extending the window opens the Mac remote',async()=>{
        const {calls}=setup()
        await ready('A')
        try{
            const cast=q('.np-cast')
            document.body.classList.add('neko-tv')
            window.dispatchEvent(new Event('neko-full'))
            cast.click()
            assert(cast.title.includes('Mando')&&calls.length===1&&!open(),'Remote did not receive control')
            show()
            assert(open()&&!media().requests,'The Mac panel could not display the AirPlay selection')
            q('.np-output-close').click()
            document.body.classList.remove('neko-tv')
            window.dispatchEvent(new Event('neko-full'))
            cast.click()
            assert(cast.title.includes('Transmitir')&&open()&&calls.length===1,'Video Selector Not Restored')
        }finally{document.body.classList.remove('neko-tv')}
    })
    await test('Casting · lost capability closes dialog and restores panel',async()=>{
        const {states,calls}=setup()
        await ready('A')
        const v=media()
        show()
        v.currentSrc='blob:local'
        v.dispatchEvent(new Event('emptied'))
        assert(!open()&&JSON.stringify(states)==='[[false,true],[false,false]]','Compatibility change hidden')
        show()
        assert(calls.length===1&&!v.requests,'An obsolete output was accessible')
    })
    await test('Casting · picker failure keeps other displays accessible',async()=>{
        const {calls}=setup()
        await ready('A')
        media().webkitShowPlaybackTargetPicker=()=>{throw Error('Missing destination')}
        show()
        q('.np-airplay').click()
        assert(open()&&q('.np-airplay').innerText.includes('No se pudo'),'Missing Recovery Message')
        q('.np-outputs-more').click()
        assert(!open()&&calls.length===1,'The failure left the user locked')
    })
    await test('Casting · standard remote API and user cancellation',async()=>{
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
        assert(open()&&!requests,'An order was sent before the gesture')
        q('.np-airplay').click()
        await delay(5)
        assert(!open()&&requests===1&&states.length===1,'Cancel did not close the dialog')
        const r=media().remote
        r.state='connected'
        r.dispatchEvent(new Event('connect'))
        r.state='disconnected'
        r.dispatchEvent(new Event('disconnect'))
        assert(JSON.stringify(states)==='[[false,true],[true,true],[false,true]]','The receiver’s status was lost')
    })
    await test('Casting · an old route prompt cannot change a reopened picker',async()=>{
        let finish,requests=0
        setup({airVideo:v=>{
            mockOutput(v)
            v.webkitShowPlaybackTargetPicker=null
            v.remote=Object.assign(new EventTarget(),{state:'disconnected',prompt:()=>{
                requests++
                return new Promise(resolve=>{finish=resolve})
            }})
        }})
        await ready('A')
        show()
        q('.np-airplay').click()
        q('.np-airplay').click()
        assert(requests===1&&q('.np-airplay').getAttribute('aria-busy')==='true','Duplicate target prompt')
        q('.np-output-close').click()
        show()
        finish()
        await delay(5)
        assert(open()&&!q('.np-airplay').hasAttribute('aria-busy'),'An old prompt dismissed the new selector')
    })
    await test('Casting · message and external viewers only open the panel',async()=>{
        for(const external of [true,false]){
            const {calls,states}=setup({hl:true,source:'ht',connectedOnly:external?'A':'',duo:()=>{},info:{next:'5',prev:'3'}})
            await ensure(()=>mode()===(external?'loading':'media')&&q('.np-player').dataset.connected==='yes','Viewer failed to connect')
            const trigger=q('.np-cast')
            assert(trigger.offsetWidth&&trigger.getBoundingClientRect().right<innerWidth,'Cast button hidden')
            trigger.click()
            assert(!open()&&JSON.stringify(calls)==='[[]]'&&!states.length,'Direct output outside local environment')
        }
    })
    await test('Casting · exit clears media and session observers',async()=>{
        const {calls,states}=setup()
        await ready('A')
        const v=media()
        change(v,true)
        show()
        dispose()
        change(v,false)
        change(v,true)
        show()
        assert(!calls.length&&JSON.stringify(states)==='[[false,true],[true,true],[false,false]]','Session left obsolete events')
    })
}
