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
    await test('Casting · message and external viewers only open the panel',async()=>{
        for(const external of [true,false]){
            const {calls,states}=setup({hl:true,source:'ht',connectedOnly:external?'A':'',duo:()=>{},info:{next:'5',prev:'3'}})
            await ensure(()=>mode()===(external?'external':'media'),'Viewer failed to open')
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
