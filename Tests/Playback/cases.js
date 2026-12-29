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
    await ensure(()=>mode()==='media'&&server()===name&&media()?.dataset.host===name,'Failed to start '+name)
    assert(hidden(),'Unexpected Menu')
    assert(media().muted,'Simulated media not muted')
}
async function test(name,fn){
    const before=errors.length
    try{
        await fn()
        assert(errors.length===before,'Interface Error')
        lines.push('OK     '+name+' | '+report())
    }catch(err){lines.push('FAIL  '+name+' | '+String(err))}
    finally{dispose?.();dispose=null}
}
function automaticOnly(){
    assert(!q('[data-group=servers],.np-other-players'),'Selector or provider visible')
    assert(!options().some(t=>['Manual','A','B','C','D'].includes(t)),'Visible manual selection')
    assert(!q('.np-panel').innerText.includes('proveedor'),'Visible provider')
    assert(q('[data-group=priority]').querySelectorAll('button').length===3,'Wrong priorities')
}
async function runAll(){
    await test('Startup without history',async()=>{
        run();await ready('A')
        assert(!clicks.length,'Unnecessary change')
    })
    await test('Open the best current-language option automatically',async()=>{
        run({A:[720,5],B:[1080,2],C:[2160,1]});await ready('B')
        assert(clicks.join()==='B','Incorrect changes')
    })
    await test('Unstable servers yield to stable ones',async()=>{
        run({A:[1080,9,28],B:[720,1]});await ready('B')
    })
    await test('Switch without menus, restore position and stop when options run out',async()=>{
        run();await ready('A')
        media().currentTime=51
        media().dispatchEvent(new Event('timeupdate'))
        fail();await ready('B')
        assert(Math.abs(media().currentTime-51)<.1,'Switch lost playback position')
        fail()
        await delay(380)
        assert(clicks.join()==='B'&&mode()==='error'&&hidden(),'A route was repeated or a selector opened')
    })
    await test('Failure of the best option returns to the original',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        fail();await ready('A')
        assert(clicks.join()==='B,A','Incorrect changes')
    })
    await test('Preferences never open a server list',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        for(const preference of ['Calidad','Fluidez','Auto']){
            clickChoice(preference);automaticOnly()
            assert(q('[data-group=priority] button[aria-pressed=true]')?.innerText.trim()===preference,'Preference not selected')
        }
        q('.np-close').click()
        fail();await ready('A')
        assert(clicks.join()==='B,A','Automatic switching interrupted')
    })
    await test('Select a compatible option when none is active',async()=>{
        run({A:[720,4],B:[1080,2]},{defaultActive:false});await ready('B')
    })
    await test('Recover blocked startup with a reliable server',async()=>{
        run({A:[1080,2],B:[720,4]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','Missing initial simulated video')
        await delay(170)
        tick(19200)
        await ready('B')
        assert(clicks.join()==='B','Unanticipated recovery')
    })
    await test('Avoid premature switching to unknown servers',async()=>{
        run({A:[1080,2]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','Missing Video Sample')
        await delay(170)
        tick(19200)
        await delay(130)
        assert(clicks.length===0&&hidden(),'An unknown option was chosen ahead of time')
    })
    await test('Sustained stalls preserve playback time',async()=>{
        run({A:[1080,2],B:[720,4]})
        await ready('A')
        const v=media()
        v.currentTime=86
        v.readyState=2
        v.dispatchEvent(new Event('waiting'))
        tick(13500)
        await ready('B')
        assert(Math.abs(media().currentTime-86)<.1,'Position not retained')
    })
    await test('Switch to Smoothness without interrupting playback',async()=>{
        run({A:[1080,8],B:[720,1]},{priority:'quality'})
        await ready('A')
        const current=media()
        current.currentTime=53
        q('.np-settings').click()
        clickChoice('Fluidez')
        q('.np-close').click()
        await ready('A')
        assert(media()===current&&media().currentTime===53&&!clicks.length,'The video was restarted by changing the preference')
        assert(nekoRoutes.priority==='smooth','Preference not retained')
        run({A:[1080,8],B:[720,1]},{priority:nekoRoutes.priority,number:4})
        await ready('B')
    })
    await test('Priority or audio changes clear previous standby and preserve position',async()=>{
        let discarded=0
        run({},{handleLanguage:true,discard:()=>{discarded++}})
        await ready('A')
        media().currentTime=35
        q('.np-settings').click()
        clickChoice('Fluidez')
        assert(discarded===1&&media().currentTime===35,'Priority change retained stale standby')
        clickChoice('Fluidez')
        assert(discarded===1,'Standby discarded without priority change')
        clickChoice('Doblado')
        await ready('C')
        assert(discarded===2&&media().currentTime===35,'Lost position or stale language reservation')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('A')
    })
    await test('Opening the monitor via its indicator keeps it open',async()=>{
        run();await ready('A')
        q('.np-quality').click()
        await delay(120)
        assert(!hidden(),'Monitor closed')
    })
    await test('Auto starts selected and connection details hide provider names',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        automaticOnly()
        assert(q('[data-group=priority] button[aria-pressed=true]')?.innerText.trim()==='Auto','Auto missing as initial option')
        assert(q('.np-route-summary strong')?.textContent==='Automática','Active server shown')
    })
    await test('Signal panel shows geometry and retains adjustment controls',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-quality').click()
        assert(!hidden(),'Quality panel did not open')
        assert(q('.np-quality').innerText.includes('1080p'),'Incorrect resolution indicator')
        assert(q('.np-health').innerText.includes('1080p'),'Incorrect resolution indicator in the panel')
        assert(document.activeElement===q('[data-group=priority] [aria-pressed=true]'),'Missing priority focus')
        assert(['Auto','Calidad','Fluidez'].every(t=>options().includes(t)),'Incomplete filters')
        assert(!!q('[data-group=speed]'),'Missing speed control')
        assert(!q('[data-group=servers]'),'Unrequested Server Menu')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
        assert(hidden()&&document.activeElement===q('.np-quality'),'Missing shortcut focus after closing')
        window.dispatchEvent(new KeyboardEvent('keydown',{key:'i'}))
        assert(document.activeElement===q('[data-group=priority] [aria-pressed=true]'),'Quality shortcut misses priority')
    })
    await test('Recovery preserves playback speed',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        q('.np-settings').click()
        clickChoice('1,5×')
        q('.np-close').click()
        fail();await ready('A')
        assert(media().playbackRate===1.5,'The playback speed was lost')
        q('.np-settings').click()
        clickChoice('1×')
    })
    await test('Language persists across episodes',async()=>{
        run({A:[720,5],B:[1080,2]},{handleLanguage:true});await ready('B')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ready('C')
        run({A:[720,5],B:[1080,2]},{handleLanguage:true,number:4});await ready('C')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('B')
    })
    await test('Unmeasured external players cannot join automatic recovery',async()=>{
        run({A:[720,5],B:[1080,2]},{hasExternal:true});await ready('B')
        fail();await ready('A')
        fail();await delay(320)
        assert(mode()==='error'&&clicks.join()==='B,A','External player chosen or attempt repeated')
        assert(transitions.length===0,'Unexpected external menu or controls during the change')
    })
    await test('Same-language duplicates are tried once',async()=>{
        run({A:[720,5],B:[1080,2]},{duplicate:true});await ready('B')
        fail();await ready('A')
        fail();await delay(130)
        assert(mode()==='error'&&clicks.join()==='B,A','A duplicate was tried again')
    })
    await test('The second source starts with its best option and switches on failure',async()=>{
        run({A:[720,5],B:[1080,2]},{hl:true})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','Failed to start B on second source')
        assert(hidden()&&hosts.join()==='B','Picker opened or unnecessary media loaded')
        sendSynthetic(ep,'error')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','Recovery with A on second source failed')
        assert(hidden()&&hosts.join()==='B,A','Picker opened or repeated load')
        sendSynthetic(ep,'error')
        await delay(240)
        assert(mode()==='error'&&hidden()&&hosts.join()==='B,A','Unable to open message')
    })
    await test('An unmeasured native route replaces an unmeasured external player',async()=>{
        run({},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        assert(hosts.join()==='D,A'&&clicks.join()==='A'&&transitions.length===0,'Wrong selection or transition from active external player')
    })
    await test('Native 720p replaces an active external player with recorded 1080p',async()=>{
        run({A:[720,3],D:[1080,2]},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        assert(hosts.join()==='D,A'&&clicks.join()==='A'&&transitions.length===0,'External history took priority')
    })
    await test('A sole native option retains priority and hides external controls',async()=>{
        run({},{hasExternal:true,onlyNativeA:true,initial:'D',lockExternal:true})
        await ready('A')
        q('.np-settings').click()
        automaticOnly()
        q('.np-close').click()
        fail();await delay(150)
        assert(clicks.join()==='A'&&mode()==='error','External resource')
    })
    await test('Winning routes are reassessed for each episode',async()=>{
        run({A:[720,5],B:[1080,2]});await ready('B')
        run({A:[1080,1],B:[720,2]},{number:4});await ready('A')
        q('.np-settings').click()
        automaticOnly()
    })
    await test('A sole external JK route shows Auto status without external controls or selectors',async()=>{
        run({},{hasExternal:true,noNative:true,initial:'D',lockExternal:true})
        await ensure(()=>server()==='D'&&q('#video_box iframe',q('.np-episode').contentDocument),'External player missing')
        await delay(160)
        tick(4000)
        await ensure(()=>mode()==='error','Controlled error not shown')
        assert(hidden()&&transitions.length===0&&clicks.length===0,'Selector or external player activated')
    })
    await test('Connected HL without video tries another server even without history',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        const ep=q('.np-episode')
        await ensure(()=>ep.dataset.testHost==='A'&&q('.np-player').dataset.connected==='yes','Initial connection not confirmed')
        await delay(80)
        assert(mode()==='loading'&&hidden()&&!transitions.length,'Selector or external player activated on connection')
        tick(25200)
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','Recovery on B failed after 24 s')
        await delay(100)
        assert(hidden()&&!transitions.length&&hosts.join()==='A,B','Selector or external player visible during recovery')
    })
    await test('Cross-catalog recovery preserves actual language and position',async()=>{
        const requests=[]
        run({},{hasExternal:true,onlyNativeA:true,handleLanguage:true,fallback:(...args)=>{requests.push(args);return false}})
        await ready('A')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ready('C')
        media().currentTime=121
        media().dispatchEvent(new Event('timeupdate'))
        fail();await delay(125)
        assert(requests.length===1&&requests[0].join()==='121,false,DUB','Language or position lost')
        assert(nekoRoutes.language==='DUB'&&mode()==='error','Preference was not kept or language changed')
        q('.np-settings').click()
        clickChoice('Subtítulos')
        await ready('A')
    })
    await test('Errors with no fallback hide third-party controls',async()=>{
        run({},{hasExternal:true,noNative:true,initial:'D',lockExternal:true})
        await ensure(()=>server()==='D'&&q('#video_box iframe',q('.np-episode').contentDocument),'External player missing')
        await delay(160)
        tick(4000)
        await ensure(()=>mode()==='error','Controlled error not shown')
        q('.np-settings').click()
        automaticOnly()
        assert(!clicks.length,'External selection made')
    })
    await test('Restoring position without frames keeps the recovery deadline',async()=>{
        run({A:[1080,2],B:[720,4]},{stuck:'A',resume:57})
        await ensure(()=>media()?.dataset.host==='A','Initial video missing')
        const v=media()
        v.readyState=1
        v.dispatchEvent(new Event('loadedmetadata'))
        await delay(30)
        v.dispatchEvent(new Event('timeupdate'))
        tick(26000)
        await ready('B')
        assert(media().currentTime===57,'Switch lost resume position')
    })
    await test('Seeking to zero and switching servers preserves position',async()=>{
        const log=[]
        run({A:[1080,2],B:[720,4]},{report:t=>log.push(t)})
        await ready('A')
        const v=media()
        v.currentTime=66
        v.dispatchEvent(new Event('timeupdate'))
        const p=q('.np-progress')
        p.value=0;p.dispatchEvent(new Event('input'))
        p.dispatchEvent(new Event('change'))
        assert(v.currentTime===0&&log.join()==='66,0','Explicit restart was not saved once')
        fail()
        await ready('B')
        assert(media().currentTime===0,'Jumped back to previous point after seeking to zero')
    })
    await test('Closing Auto settings after video failure restores playback',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        q('.np-settings').click()
        fail()
        assert(!hidden()&&server()==='A','Interaction with the panel was interrupted')
        // The user waits in the panel before a new attempt exists.
        tick(45000)
        assert(!hidden()&&server()==='A','Waiting closed the settings panel')
        q('.np-close').click()
        await ready('B')
    })
    await test('Cross-catalog recovery stays paused until manual resume',async()=>{
        const requests=[]
        run({},{onlyNativeA:true,fallback:(...args)=>{requests.push(args);return false}})
        await ready('A')
        media().currentTime=134
        media().dispatchEvent(new Event('timeupdate'))
        q('.np-play').click()
        assert(media().paused,'The original episode was not paused')
        fail()
        await ensure(()=>mode()==='error','No attempt was made to recover in another catalogue')
        assert(requests.length===1&&requests[0].join()==='134,true,SUB','Requesting another copy lost pause')
        const [resume,startPaused]=requests[0],log=[]
        run({},{resume,startPaused,report:t=>log.push(t)})
        await ready('A')
        assert(media().paused&&media().currentTime===134&&!log.length,'New copy started automatically or lost position')
        window.dispatchEvent(new CustomEvent('neko-transport',{detail:'forward'}))
        assert(media().paused&&log.join()==='144','Manual seek while paused lost')
        q('.np-play').click()
        assert(!media().paused,'Could not resume after paused recovery')
    })
    await test('Paused integrated copies reject late viewer starts',async()=>{
        run({},{hl:true,source:'av',resume:134,startPaused:true})
        await ensure(()=>mode()==='media','Missing integrated copy')
        const frame=q('.np-episode'),requests=[]
        frame.contentWindow.postMessage=packet=>requests.push(packet.type)
        sendSynthetic(frame,'playing',{currentTime:134})
        assert(requests.join()==='pause','Integrated viewer started without permission')
        sendSynthetic(frame,'pause',{currentTime:134,paused:true})
        q('.np-play').click()
        assert(requests.join()==='pause,play','Integrated viewer failed to resume')
    })
    await test('Automatic recovery preserves pause and supports resume',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        q('.np-play').click()
        assert(media().paused,'Not paused')
        fail()
        await ready('B')
        assert(media().paused,'Pause undone')
        q('.np-play').click()
        assert(!media().paused,'Playback failed after switching')
    })
    await test('A timeupdate after waiting clears the stall without another playing event',async()=>{
        run({A:[1080,2],B:[720,4]});await ready('A')
        const v=media()
        v.readyState=2
        v.dispatchEvent(new Event('waiting'))
        const buffering=q('.np-buffering')
        assert(buffering.getAttribute('role')==='status'&&buffering.getAttribute('aria-label')&&
            buffering.querySelector('.glyph-loading[aria-hidden="true"]'),'Missing accessible rebuffering state')
        assert(!buffering.offsetWidth,'A brief stall flashed the loading indicator immediately')
        tick(2100)
        v.currentTime+=1; v.readyState=4
        v.dispatchEvent(new Event('timeupdate'))
        await delay(420)
        assert(!q('.np-player').classList.contains('np-wait'),'Waiting indicator stuck')
    })
    await test('New episodes never inherit previous and next numbers',async()=>{
        run({}, {info:{prev:'2',next:'4'}});await ready('A')
        q('.np-next').click()
        assert(config.dest.number==='4'&&!config.dest.next&&!config.dest.prev,'Stale navigation '+JSON.stringify(config.dest))
    })
    await test('Changing preferences during a deferred failure preserves recovery',async()=>{
        run();await ready('A')
        q('.np-settings').click()
        fail()
        clickChoice('Calidad')
        assert(!hidden()&&server()==='A','Settings closed prematurely')
        q('.np-close').click()
        await ready('B')
        fail()
        await delay(110)
        assert(mode()==='error'&&clicks.join()==='B','A failed option was repeated')
    })
    await test('Hidden window failures recover on return',async()=>{
        run();await ready('A')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        fail()
        assert(server()==='A'&&mode()!=='error','Automatic change attempted while hidden')
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        await ready('B')
    })
    await test('Transient zero positions preserve progress',async()=>{
        const log=[]
        run({},{report:t=>log.push(t)})
        await ready('A')
        const v=media()
        v.currentTime=18
        v.dispatchEvent(new Event('timeupdate'))
        v.currentTime=0
        fail()
        await ready('B')
        assert(media().currentTime===18&&!log.includes(0),'Lost progress without explicit restart')
    })
    await test('Confirmed failures before metadata trigger immediate fallback',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        const frame=q('.np-episode')
        await ensure(()=>q('.np-player').dataset.connected==='yes','Initial greeting missing')
        const unavailable={duration:NaN,readyState:0,currentTime:0}
        sendSynthetic(frame,'error',{...unavailable,token:'obsoleto'})
        assert(hosts.join()==='A','Accepted unrelated failure')
        sendSynthetic(frame,'error',unavailable)
        await ensure(()=>mode()==='media'&&frame.dataset.testHost==='B','Video did not recover')
        assert(hidden()&&!transitions.length&&hosts.join()==='A,B','Unexpected opening or additional retry')
    })
    await test('Long pauses do not force a video change',async()=>{
        run();await ready('A')
        tick(800)
        q('.np-play').click()
        tick(45000)
        assert(media().paused&&server()==='A'&&mode()==='media','Pause treated as a stall')
        q('.np-play').click()
        assert(!media().paused,'Episode failed to resume')
    })
    await test('Frozen frames without a waiting event recover once',async()=>{
        run();await ready('A')
        media().currentTime=47
        media().dispatchEvent(new Event('timeupdate'))
        tick(1000)
        tick(14500)
        await ready('B')
        assert(clicks.join()==='B'&&media().currentTime===47,'Position lost or recovery repeated')
    })
    await test('Unresponsive seeks have a dedicated deadline and retain the latest target',async()=>{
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
        assert(!clicks.length,'Used first seek timer')
        tick(6500)
        await ready('B')
        assert(media().currentTime===96&&clicks.join()==='B','Last destination not recovered')
    })
    await test('Three recent waits allow earlier proven fallback',async()=>{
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
        assert(media().currentTime===124&&clicks.join()==='B','Fallback lost position')
    })
    await test('Three brief stalls never select unverified alternatives',async()=>{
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
        assert(!clicks.length,'Interrupted playback for untested route')
    })
    await test('Connections without frames have a deadline and automatic fallback',async()=>{
        run({},{hl:true,source:'av',connectedOnly:'A'})
        const ep=q('.np-episode')
        await ensure(()=>q('.np-player').dataset.connected==='yes','Initial connection missing')
        tick(7000)
        assert(hosts.join()==='A','The attempt ran out too soon')
        tick(3600)
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','The alternative was not initiated')
        assert(hidden()&&hosts.join()==='A,B'&&!transitions.length,'Picker appeared or duplicate load')
    })
    await test('Reject duplicate copies and unauthorized links before navigation',async()=>{
        const link={url:'https://a.invalid/embed/demo'}
        const embeds={SUB:[{url:'https://notallowed.invalid/embed/video'},link,{url:link.url+'#fragment'},{url:'https://b.invalid/embed/demo'}]}
        run({},{hl:true,source:'tio',embeds})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','The first valid video was not started')
        sendSynthetic(ep,'error')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='B','Independent fallback failed to start')
        assert(hosts.join()==='A,B','Unsupported or repeated address opened')
    })
    await test('Honor effective language and preserve it across a single retry',async()=>{
        const requests=[]
        run({},{hl:true,source:'av',info:{preferredLanguage:'DUB'},fallback:(...args)=>{requests.push(args);return true}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='C','The requested track was not set up')
        sendSynthetic(ep,'timeupdate',{currentTime:61})
        sendSynthetic(ep,'error')
        sendSynthetic(ep,'error')
        tick(45000)
        assert(hosts.join()==='C'&&requests.length===1&&requests[0].join()==='61,false,DUB','Repeated retrying or loss of audio')
    })
    await test('Changing copy language updates anime preference and recovery',async()=>{
        const requests=[]
        run({},{hl:true,source:'av',fallback:(...args)=>{requests.push(args);return false}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','Episode failed to start')
        q('.np-settings').click()
        clickChoice('Doblado')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='C','Dubbed audio not selected')
        assert(nekoRoutes.language==='DUB'&&nekoRoutes.trackFor('tio')==='DUB'&&nekoRoutes.trackFor('hl')==='SUB','Preferences mixed')
        sendSynthetic(ep,'error')
        assert(requests[0]?.[2]==='DUB'&&hosts.join()==='A,C','Recovered in a different language')
    })
    await test('Integrated video keeps settings and offers no external page',async()=>{
        run({},{hl:true,source:'ht',openOriginal:()=>{throw Error('Unrelated link')}})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media'&&ep.dataset.testHost==='A','The integrated video was not connected')
        q('.np-settings').click()
        automaticOnly()
        assert(!q('.np-player a,.np-player [title*="navegador"]'),'Offered to open a browser')
    })
    await test('Save remote frame measurements only after playback',async()=>{
        run({},{hl:true})
        const ep=q('.np-episode')
        await ensure(()=>mode()==='media','The video was not started')
        assert(!nekoRoutes.read('hl/sub/a.invalid'),'Quality inferred before playback')
        sendSynthetic(ep,'timeupdate',{frames:400,dropped:16,currentTime:21})
        tick(4500)
        dispose();dispose=null
        const result=nekoRoutes.read('hl/sub/a.invalid')
        assert(result?.mean===720&&Math.abs(result.loss-.04)<.001,'Resolution or frame loss not recorded')
    })
    await test('Movies omit episode navigation, shortcuts and erroneous auto-advance',async()=>{
        const info={presentation:'film',type:'Película',year:'2016'}
        const opening=nekoLoader(nekoIcon,info)
        assert(opening.getAttribute('role')==='status'&&opening.querySelector('.glyph-loading .glyph-mascot'),
            'Startup should announce a single status with the Neko mark')
        assert(opening.textContent==='Cargando película…','Startup used series terminology before lookup')
        assert(!/episodio/i.test(nekoLoader(nekoIcon,{}).textContent),'An episode without data is announced')
        run({},{autoplay:true,number:1,info,metadata:item=>Object.assign(item,{next:'2',prev:'3',title:'Título actualizado'})})
        await ready('A')
        assert(q('.np-title span').textContent==='Película · 2016','Missing format and year')
        assert(q('.np-episode').title==='Título actualizado · Película · 2016','Wrong accessible title')
        assert(q('.np-details .glyph-cinema')&&q('.np-details').title==='Ver ficha','Missing details control')
        assert(!q('.np-prev,.np-next,.np-outside-next,.np-outside-prev'),'Episode controls shown for a movie')
        for(const key of ['n','p'])window.dispatchEvent(new KeyboardEvent('keydown',{key}))
        assert(!config.dest,'The keyboard opened another part')
        q('.np-details').click()
        assert(config.opened?.number==='1','Player opened wrong details')
        media().dispatchEvent(new Event('ended'))
        assert(!q('.np-countdown,.np-number')&&q('.np-credits')&&!config.dest,'Unexpected countdown or episodic ending')
        assert(!/episodio|capítulo/i.test(q('.np-player').textContent),'Text from a series appears')
    })
    await test('Long movie titles at completion, replay and return to details',async()=>{
        const reports=[]
        run({},{number:1,resume:830,info:{presentation:'film',title:'Una historia con un título especialmente largo para la pantalla final de una película'},report:t=>reports.push(t)})
        assert(q('.np-loading span').textContent==='Retomando la película…','Wrong resume label')
        await ready('A')
        assert(media().currentTime===830,'Wrong resume time')
        const finish=()=>{
            media().currentTime=media().duration
            media().ended=true
            media().dispatchEvent(new Event('ended'))
        }
        finish()
        const box=q('.np-credits')?.getBoundingClientRect()
        assert(box?.top>=q('.np-top').getBoundingClientRect().bottom&&box?.bottom<=innerHeight,'Title and actions overflow')
        assert(document.activeElement===q('.np-finale .np-primary'),'The main button does not receive the focus')
        assert(q('.np-kicker').textContent==='Fin de la película'&&reports.at(-1)===1410,'Wrong end or progress')
        q('.np-credits .np-secondary').click()
        assert(mode()==='media'&&media().currentTime===0&&reports.at(-1)===0,'Failed to return to start')
        finish()
        q('.np-credits .np-primary').click()
        assert(config.opened?.presentation==='film','Primary action does not open details')
    })
    await test('Estimated finish time adjusts to pause, speed and position',async()=>{
        run({},{info:{presentation:'film'}})
        await ready('A')
        const label=()=>q('.np-estimate').textContent
        const initial=label()
        assert(/^Termina (mañana )?a las \d\d:\d\d$/.test(initial),'Missing estimated finish time')
        q('.np-play').click()
        assert(label()==='Quedan 24 min','Incorrect pause time')
        q('.np-settings').click()
        clickChoice('2×')
        assert(nekoPlaybackSpeed()===2&&label()==='Quedan 12 min','The estimate does not match the speed')
        clickChoice('1×')
        q('.np-close').click()
        q('.np-progress').value='1359'
        q('.np-progress').dispatchEvent(new Event('input'))
        assert(label()==='Queda 1 min','Estimate ignores timeline seek')
        q('.np-play').click()
        assert(label().startsWith('Termina ')&&label()!==initial,'Finish time absent after resuming')
    })
    await test('Standalone special in an integrated viewer without episode links',async()=>{
        run({},{hl:true,source:'ht',connectedOnly:'A',autoplay:true,info:{presentation:'single',type:'OVA',prev:'2',next:'4'}})
        await ensure(()=>q('.np-player').dataset.connected==='yes','The viewer was not integrated')
        assert(mode()==='loading'&&getComputedStyle(q('.np-episode')).opacity==='0','An unverified viewer became visible')
        assert(!q('.np-outside-next,.np-outside-prev,.np-prev,.np-next')&&q('.np-outside-full'),'Incorrect viewer controls')
        assert(q('.np-title span').textContent==='OVA'&&!/episodio/i.test(q('.np-player').textContent),'Wrong label in OVA')
        const frame=q('.np-episode')
        sendSynthetic(frame,'playing')
        assert(mode()==='loading'&&frame.inert&&!frame.dataset.verified,'Playback without a grant')
        sendSynthetic(frame,'screened',{token:'expired'})
        assert(mode()==='loading','Old verification trusted')
        sendSynthetic(frame,'screened')
        assert(mode()==='media'&&frame.dataset.verified,'Confirmed video missing')
        sendSynthetic(frame,'ended',{ended:true,paused:true,currentTime:1240})
        assert(q('.np-credits')&&!q('.np-countdown,.np-number')&&!config.dest,'Advanced to another video')
        assert(q('.np-kicker').textContent==='Fin de la OVA','The closure does not reflect the special format')
    })
    await test('Multipart movies keep actual parts and finish without episode counts',async()=>{
        run({},{number:1,info:{presentation:'parts',next:'2'}})
        await ready('A')
        assert(q('.np-title span').textContent==='Parte 1'&&q('.np-details').title==='Ver partes','Not presented as a part')
        assert(q('.np-next').title==='Siguiente parte (N)'&&!/episodio/i.test(q('.np-player').textContent),'Incorrect progress')
        media().dispatchEvent(new Event('ended'))
        assert(q('.np-kicker').textContent==='Siguiente parte'&&q('.np-number').textContent==='02','Missing next part indicator')
        q('.np-primary').click()
        assert(config.dest?.presentation==='parts'&&config.dest?.number==='2','Incorrect destination')
        run({},{number:2,info:{presentation:'parts',prev:'1'},autoplay:true})
        await ready('A')
        media().dispatchEvent(new Event('ended'))
        assert(q('.np-credits')&&q('.np-kicker').textContent==='Fin de la película'&&!q('.np-countdown,.np-number'),'Final part failed to reach movie end')
        assert(q('.np-secondary').textContent==='Repetir parte','Part replay announced as full movie')
    })
    await test('Episodes ending in hidden windows await user choice',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        media().dispatchEvent(new Event('ended'))
        assert(mode()==='ended'&&!q('.np-countdown')&&!config.dest,'Advanced in background')
        q('.np-finale .np-primary').click()
        assert(config.dest?.number==='4','Missing button to continue')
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
    await test('Floating windows retain their document and support keyboard return',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        const v=media(),frame=q('.np-episode')
        try{
            v.currentTime=197.5
            q('.np-mini').click()
            assert(document.body.classList.contains('mini')&&q('.np-outside-mini .glyph-expandVideo'),'Floating player inactive')
            assert(q('.np-outside-mini').offsetWidth&&!q('.np-mini').offsetWidth,'Missing Return button')
            q('.np-settings').click()
            esc()
            assert(hidden()&&document.body.classList.contains('mini'),'Escape closed more than the panel')
            esc()
            assert(!document.body.classList.contains('mini')&&v===media()&&frame===q('.np-episode'),'Recreated the viewer')
            assert(!v.paused&&v.currentTime===197.5&&!clicks.length,'Transition restarted video')
            q('.np-mini').click()
            atEnd(5)
            assert(!q('.np-cancel').hasAttribute('aria-keyshortcuts'),'Cancel announces a conflicting shortcut')
            esc()
            assert(q('.np-cancel')?.getAttribute('aria-keyshortcuts')==='Escape','Return lost prompt or shortcut')
            q('.np-cancel').click()
            ended()
            assert(!config.dest,'Cancel failed to stop advance')
        }finally{document.body.classList.remove('mini')}
    })
    await test('Remote controls the active video and disconnects on close',async()=>{
        run({},{info:{next:'4',prev:'2'}})
        await ready('A')
        const v=media()
        v.currentTime=22.5
        transport('rewind')
        assert(v.currentTime===12.5,'Incorrect rewind')
        transport('forward')
        assert(v.currentTime===22.5,'Incorrect progress')
        transport('pause')
        transport('pause')
        assert(v.paused,'Pausing twice restarted playback')
        transport('toggle')
        assert(!v.paused,'It did not resume')
        transport('previous')
        assert(config.dest.number==='2','Missing the previous episode')
        transport('next')
        assert(config.dest.number==='4','Next episode missing')
        dispose()
        transport('previous')
        assert(config.dest.number==='4','Closed player responded')
    })
    await test('Status bar updates stay at 1 Hz during playback',async()=>{
        const pulses=[]
        run({},{pulse:x=>pulses.push(x)})
        await ready('A')
        assert(pulses.at(-1).mode==='media'&&!pulses.at(-1).paused,'Playback status missing')
        const count=pulses.length
        for(let i=0;i<12;i++)atEnd(200-i)
        assert(pulses.length===count,'Messages were repeated unchanged')
        tick(1020)
        atEnd(170)
        assert(pulses.length===count+1&&pulses.at(-1).seconds===1240&&pulses.at(-1).duration===1410,'Wrong position or frequency')
        transport('pause')
        assert(pulses.at(-1).paused,'Lack of immediate change of state')
        transport('rewind')
        media().dispatchEvent(new Event('seeked'))
        assert(pulses.at(-1).paused&&pulses.at(-1).seconds===1230,'The chosen pause position is missing')
        transport('toggle')
        ended()
        assert(pulses.at(-1).mode==='ended'&&pulses.at(-1).paused,'The state of the end is missing')
    })
    await test('Episode timer clears after the advance decision',async()=>{
        let finished=0
        run({},{autoplay:false,info:{next:'4'},finished:()=>{finished++;config.autoplay=true}})
        await ready('A')
        atEnd(4)
        ended()
        ended()
        assert(finished===1&&!config.dest&&mode()==='ended','Advanced after timer elapsed or notified twice')
    })
    await test('Prompts retain focus, follow playback and confirm only ready standby',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        const player=q('.np-player')
        const test=nekoAdvance({player,icon:nekoIcon,next:()=>'4',parts:false,cancel(){test.hide()}})
        player.focus()
        test.update(7,false)
        assert(!q('.np-countdown'),'Premature warning')
        test.update(5.8,false)
        assert(q('.np-prepared').hidden&&document.activeElement===player,'Incomplete reservation or stolen focus')
        const stop=q('.np-cancel')
        stop.focus()
        test.update(2.3,true)
        assert(!q('.np-prepared').hidden&&q('.np-countdown [role=timer]').textContent==='3 s','Standby did not update status')
        assert(document.activeElement===stop&&document.querySelectorAll('.np-countdown').length===1,'Doubled the warning or lost focus')
        const rect=stop.getBoundingClientRect()
        assert(rect.top>=q('.np-top').getBoundingClientRect().bottom-1&&rect.bottom<innerHeight/2&&rect.right<=innerWidth,'The button covers other controls or is out of sight')
        stop.click()
        assert(!q('.np-countdown')&&document.activeElement===player,'No focus returned')
    })
    await test('Hiding a window during the prompt cancels advance for that episode',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        atEnd()
        assert(q('.np-countdown'),'The initial counter failed')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        assert(!q('.np-countdown')&&!config.dest,'The counter is still active')
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        atEnd(1)
        ended()
        assert(mode()==='ended'&&!config.dest,'Advanced when window returned')
    })
    await test('Foreground prompts precede completion and the next episode starts on ended',async()=>{
        run({},{autoplay:true,info:{next:'4'}})
        await ready('A')
        atEnd(8)
        assert(!q('.np-countdown')&&!config.dest,'The warning appeared before the last six seconds')
        atEnd()
        assert(q('.np-countdown [role=timer]')?.textContent==='6 s'&&q('.np-countdown b')?.textContent==='Episodio 4','Missing advance notice with the correct number')
        atEnd(.18)
        assert(!config.dest&&mode()==='media','The end of the video was omitted')
        ended()
        assert(config.dest?.number==='4'&&!q('.np-countdown'),'Added a wait after ended')
    })
    for(const method of ['clic','Esc']){
        await test('Cancel with '+method+' preserves the ending and allows manual advance',async()=>{
            run({},{autoplay:true,info:{next:'4'}})
            await ready('A')
            atEnd(3)
            if(method==='clic')q('.np-cancel').click()
            else window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}))
            atEnd(1)
            assert(!q('.np-countdown')&&!config.dest,'A cancelled notice was reactivated')
            ended()
            assert(mode()==='ended'&&!config.dest,'Cancellation ignored')
            q('.np-finale .np-primary').click()
            assert(config.dest?.number==='4','Manual advance unavailable')
        })
    }
    await test('Disabled auto-advance shows no prompt and selects no new video',async()=>{
        run({},{autoplay:false,info:{next:'4'}})
        await ready('A')
        atEnd()
        assert(!q('.np-countdown'),'Offered to advance with setting off')
        ended()
        assert(mode()==='ended'&&!config.dest,'Episode changed')
    })
    await test('Multipart movies retain the part number until the actual end',async()=>{
        run({},{autoplay:true,number:1,info:{next:'2',presentation:'parts'}})
        await ready('A')
        atEnd()
        assert(q('.np-countdown b')?.textContent==='Parte 2'&&!config.dest,'Missing movie continuation notice')
        ended()
        assert(config.dest?.number==='2','Did not advance to part two')
    })
    await test('Low buffer prioritizes current video',async()=>{
        const intents=[]
        run({},{autoplay:true,info:{next:'4'},prepare:(number,buffer)=>{intents.push([number,buffer]);return buffer}})
        await ready('A')
        atEnd(65)
        assert(!intents.length,'The preload started too soon')
        atEnd(31)
        assert(!intents.length,'Links requested with empty buffer')
        media().buffered.end=()=>media().currentTime+5
        atEnd(30)
        assert(intents.length===1&&intents[0][0]==='4'&&!intents[0][1],'Video not requested despite buffer headroom')
        media().buffered.end=()=>media().duration
        atEnd(23)
        assert(intents.at(-1)[1]&&!q('.np-countdown'),'Silent preparation failed')
        atEnd()
        assert(q('.np-prepared')?.hidden===false,'The video was not indicated to be ready')
    })
    await test('Standby stops before stalls and resumes once the ending is covered',async()=>{
        let loading=false,removed=0,starts=0,margin=13
        run({},{autoplay:true,info:{next:'4'},prepare:(_,video)=>{
            if(video&&!loading){starts++;loading=true}
            return loading
        },discard:keepPlan=>{if(keepPlan&&loading)removed++;loading=false}})
        await ready('A')
        media().buffered.end=()=>media().currentTime+margin
        atEnd(36)
        assert(loading,'Standby failed to start with spare bandwidth')
        margin=9
        atEnd(31)
        assert(!loading&&removed===1,'Kept loading despite sustained drop')
        margin=17
        atEnd(28)
        atEnd(25)
        assert(starts===1,'Download oscillated without covering remaining playback')
        atEnd(17)
        assert(loading&&starts===2,'Standby not restored after buffering to end')
        media().dispatchEvent(new Event('seeking'))
        assert(!loading&&removed===2,'Seek retained previous load')
        atEnd(8)
        media().pause()
        assert(!loading&&removed===3,'Pause did not cancel load')
    })
    await test('macOS restrictions stop preloading without disabling auto-advance',async()=>{
        let active=false
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>active=v,discard:()=>{active=false}})
        await ready('A')
        media().buffered.end=()=>media().duration
        atEnd()
        assert(active&&!q('.np-prepared').hidden,'No preparation reported')
        try{
            globalThis.nekoLimitPrefetch=true
            window.dispatchEvent(new Event('neko-network-policy'))
            atEnd(4)
            assert(!active&&q('.np-prepared').hidden&&!media().paused,'Restricted network not respected')
            ended()
            assert(config.dest?.number==='4','Requested episode failed to advance')
        }finally{globalThis.nekoLimitPrefetch=false}
    })
    await test('Opening settings cannot mark unstarted standby as active',async()=>{
        let loading=false,margin=15
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>loading=v})
        await ready('A')
        media().buffered.end=()=>media().currentTime+margin
        q('.np-settings').click()
        atEnd(36)
        margin=8
        q('.np-close').click()
        atEnd(35)
        assert(!loading,'Maintenance threshold used for startup')
        margin=14
        atEnd(34)
        assert(loading,'The preload opportunity was not recovered')
    })
    await test('At 2× the panel and standby report effective seconds',async()=>{
        const intents=[]
        run({},{autoplay:true,info:{next:'4'},prepare:(_,v)=>{intents.push(v);return v}})
        await ready('A')
        try{
            media().buffered.end=()=>media().currentTime+18
            q('.np-settings').click()
            clickChoice('2×')
            assert(q('.np-health').innerText.includes('9,0 s'),'The unadjusted margin was indicated at 2×')
            q('.np-close').click()
            atEnd(60)
            assert(intents.length===1&&!intents[0],'Preloaded with only 9 seconds effective')
        }finally{
            if(hidden())q('.np-settings').click()
            clickChoice('1×')
        }
    })
    await test('Leaving and resuming preserves document and fractional position',async()=>{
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
        assert(dispose(true),'Session not retained')
        dispose=null
        assert(frame.isConnected&&old.paused&&old.muted&&!q('.np-episode')&&q('#host').inert,'Active after exit')
        held=cache.claim(row,51)
        assert(held?.transport?.frame===frame&&!cache.busy(),'Standby lost')
        run({},{transport:held.transport,resume:51})
        await ready('A')
        assert(media()===old&&frame.contentDocument===doc&&media().currentTime===51.73&&!hosts.length,'The video was re-loaded or repositioned')
        assert(!media().paused&&!q('#host').inert,'Resumption blocked')
        tick(4200)
        dispose();dispose=null
        const sample=nekoRoutes.read('jk/1/a')
        assert(sample?.mean===720&&sample.load===null,'Resumption skewed server latency')
    })
    await test('Failed preparation leaves the connection available as a last resort',async()=>{
        const failedPreparation=new Set(['jk/1/a'])
        run({},{failedPreparation})
        await ready('B')
        run({},{failedPreparation,onlyNativeA:true})
        await ready('A')
    })
    await test('Background startup preserves the recovery deadline',async()=>{
        run({A:[1080,1],B:[720,1]},{stuck:'A'})
        await ensure(()=>media()?.dataset.host==='A','The first connection was not started')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        tick(30000)
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        tick(80)
        await delay(170)
        assert(server()==='A'&&!clicks.length&&mode()==='loading','WebKit suspension penalized')
        tick(24500)
        await ready('B')
    })
    await test('Canplay links remote viewers before their first frame',async()=>{
        run({},{hl:true,connectedOnly:'A'})
        await ensure(()=>q('.np-player')?.dataset.connected,'Viewer not connected')
        const frame=q('.np-episode')
        sendSynthetic(frame,'canplay',{currentTime:0,paused:false})
        sendSynthetic(frame,'screened',{currentTime:0,paused:false})
        await ensure(()=>mode()==='media','The only video signal ready was ignored')
    })
    const row={source:'jk',slug:'local',number:'4'}
    const reserve=NekoStandby.create(document.body)
    let takes=0
    globalThis.NekoPlan={open:()=>({take:async()=>{takes++;return row}})}
    await test('One paused preparation promotes without reloading',async()=>{
        config={};takes=0;hosts=[];seen=[]
        globalThis.nekoRoutes=NekoRouting.book()
        for(let i=0;i<12;i++)reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No paused episode prepared')
        const slot=reserve.claim(row,0)
        const {transport}=slot
        const {host,frame,media:old}=transport
        try{
            assert(old.paused&&old.muted&&host.inert&&host.getAttribute('aria-hidden')==='true','Standby audible or selectable')
            assert(takes===1&&hosts.length===1,'Repeated preparations')
            run({},{number:4,transport})
            await ready('A')
            assert(frame===q('.np-episode')&&media()===old&&!old.paused&&!hosts.length,'Doubled the load')
        }finally{dispose?.();dispose=null;host.remove()}
    })
    await test('Removing the viewer reuses the plan while selection is pending',async()=>{
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        try{
            reserve.prepare(row,0,'next')
            reserve.withdraw()
            await delay(80)
            assert(!q('.neko-buffer')&&reserve.busy(),'Late result reactivated standby')
            reserve.prepare(row,0,'next')
            await ensure(()=>reserve.ready(),'Plan not reused after buffer recovery')
            const child=q('.neko-buffer').contentDocument.querySelector('#video_box iframe')
            const prepared=child.contentDocument.querySelector('video')
            prepared.buffered.end=()=>prepared.currentTime+.4
            assert(!reserve.ready(),'Marked ready with 0.4 seconds of video')
            reserve.withdraw()
            const slot=reserve.claim(row,0)
            assert(takes===1&&slot.current===row&&!slot.transport,'Repeated selection or active viewer left behind')
        }finally{reserve.clear()}
    })
    await test('Native signals revoke standby and stop new downloads',async()=>{
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>reserve.ready(),'Missing standby')
            globalThis.nekoLimitPrefetch=true
            window.dispatchEvent(new Event('neko-network-policy'))
            reserve.prepare(row,0,'resume')
            assert(!reserve.busy()&&!q('.neko-buffer')&&takes===1,'Active preloading remained')
        }finally{globalThis.nekoLimitPrefetch=false;reserve.clear()}
    })
    await test('Missing metadata triggers fallback within the same reservation',async()=>{
        config={stuck:'A'};hosts=[];seen=[];takes=0
        const now=Date.now
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>seen.includes('A'),'The first copy was not attempted')
            await delay(260)
            assert(!reserve.ready(),'Ready indicator without data')
            Date.now=()=>now()+15000
            await ensure(()=>reserve.ready(),'No alternative was attempted')
            const slot=reserve.claim(row,0)
            try{
                assert(takes===1&&hosts.join(',')==='A,B'&&slot.transport.media.dataset.host==='B','The preparation was repeated or mixed')
                assert(slot.transport.media.paused&&slot.transport.media.muted,'Playback started early')
            }finally{slot?.transport?.host.remove()}
        }finally{Date.now=now;config={};reserve.clear()}
    })
    await test('Metadata without frames also triggers standby fallback',async()=>{
        config={stuck:'A'};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        const now=Date.now
        try{
            reserve.prepare(row,0,'next')
            await ensure(()=>seen.includes('A'),'The test video did not arrive')
            const doc=q('.neko-buffer').contentDocument
            q('video',q('#video_box iframe',doc).contentDocument).readyState=1
            await delay(260)
            Date.now=()=>now()+15000
            await ensure(()=>reserve.ready(),'Metadata-only connection blocked standby')
            const slot=reserve.claim(row,0)
            try{assert(takes===1&&hosts.join(',')==='A,B'&&slot.transport.media.paused,'There were repeated requests or audio')}
            finally{slot?.transport?.host.remove()}
        }finally{Date.now=now;config={};reserve.clear()}
    })
    await test('Different identifiers invalidate standby even with matching path and number',async()=>{
        const item={...row,id:'123',episodeId:'9'}
        config={};hosts=[];seen=[];takes=0
        globalThis.nekoRoutes=NekoRouting.book()
        reserve.prepare(item,0,'next')
        await ensure(()=>reserve.ready(),'Standby not ready')
        const slot=reserve.claim({...item,episodeId:'10'},0)
        try{assert(!slot&&!q('.neko-buffer'),'Recovered another episode document')}
        finally{slot?.transport?.host.remove();reserve.clear()}
    })
    await test('Standby without its video document cannot be promoted',async()=>{
        globalThis.nekoRoutes=NekoRouting.book()
        config={};hosts=[];seen=[];takes=0
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'Standby not started')
        const frame=q('.neko-buffer')
        q('#video_box iframe',frame.contentDocument).remove()
        assert(!reserve.ready(),'Discarded document marked ready')
        const slot=reserve.claim(row,0)
        try{
            assert(!slot?.transport&&slot?.current===row&&takes===1,'Stale frame retained or prepared plan lost')
        }finally{slot?.transport?.host.remove();reserve.clear()}
    })
    await test('New routes retain cold startup after standby failure',async()=>{
        config={};hosts=[];seen=[]
        globalThis.nekoRoutes=NekoRouting.book()
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'The episode was not prepared')
        const {transport}=reserve.claim(row,0)
        try{
            run({},{number:4,transport})
            await ready('A')
            fail()
            await ready('B')
            tick(4800)
            dispose();dispose=null
            const a=nekoRoutes.read('jk/1/a'),b=nekoRoutes.read('jk/1/b')
            assert(a?.cooling&&b?.mean===1080&&Number.isFinite(b.load),'Failed standby indistinguishable from fresh startup')
        }finally{dispose?.();dispose=null;transport.host.remove()}
    })
    await test('Standby network failure cannot cause retry loops',async()=>{
        takes=0;hosts=[]
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'No standby loaded for failure test')
        const frame=q('.neko-buffer')
        q('video',q('#video_box iframe',frame.contentDocument).contentDocument).dispatchEvent(new Event('error'))
        for(let i=0;i<20;i++)reserve.prepare(row,0,'next')
        await delay(80)
        assert(takes===1&&!q('.neko-buffer')&&!reserve.ready(),'Broken viewer recreated')
        const slot=reserve.claim(row,0)
        assert(slot?.current===row&&!slot.transport,'The links obtained were discarded')
    })
    await test('Resume verifies position and episode and releases standby when hidden',async()=>{
        takes=0;hosts=[]
        reserve.prepare(row,12,'resume')
        await ensure(()=>reserve.ready(),'Saved position seek not prepared')
        assert(!reserve.claim(row,31)&&!q('.neko-buffer'),'Wrong position used')
        reserve.prepare(row,0,'next')
        await ensure(()=>reserve.ready(),'The episode was not re-prepared')
        assert(!reserve.claim({...row,number:'7'},0)&&!q('.neko-buffer'),'Played a different episode')
        reserve.prepare(row,0,'next')
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        await delay(80)
        assert(!reserve.busy()&&!q('.neko-buffer'),'A late result reactivated the load')
        config.hidden=false
    })
    reserve.clear()
    await testDuo()
    await testOutputs()
    await testDownloads()
    await testBuffer()
    await testRecovery()
    return lines.join('\n')
}

async function testRecovery(){
    const signal=online=>{
        config.online=online
        window.dispatchEvent(new Event(online?'online':'offline'))
    }
    await test('Protect the cold range while a room pauses for refilling',async()=>{
        const busy=[]
        document.body.classList.add('neko-duo')
        try{
            run({},{protectStream:v=>busy.push(v)})
            await ready('A')
            const v=media()
            v.buffered.end=()=>.15
            v.dispatchEvent(new Event('waiting'))
            v.pause()
            assert(busy.at(-1)===true,'Room pause restarted downloads')
            v.buffered.end=()=>14
            v.dispatchEvent(new Event('progress'))
            assert(busy.at(-1)===false&&v.paused,'Room refill did not release priority')
        }finally{document.body.classList.remove('neko-duo')}
    })
    await test('A growing range survives slow seeking and the old hard timeout',async()=>{
        run();await ready('A')
        const v=media()
        v.currentTime=100
        v.seeking=true
        v.dispatchEvent(new Event('seeking'))
        for(let i=1;i<=23;i++){
            v.buffered.end=()=>100+i*.07
            v.dispatchEvent(new Event('progress'))
            tick(1000)
        }
        assert(media()===v&&!clicks.length,'Discarded an active transfer')
        tick(4500)
        await ready('B')
    })
    await test('Repeated progress events with no new data cannot hide a dead connection',async()=>{
        run();await ready('A')
        const v=media()
        v.currentTime=29.5
        v.dispatchEvent(new Event('waiting'))
        for(let i=0;i<17;i++){
            v.dispatchEvent(new Event('progress'))
            tick(1000)
        }
        await ready('B')
    })
    await test('Ignore an overlapping offline and hidden interval without losing playback',async()=>{
        run();await ready('A')
        const v=media()
        v.currentTime=29.9
        v.dispatchEvent(new Event('waiting'))
        signal(false)
        tick(70000)
        config.hidden=true
        document.dispatchEvent(new Event('visibilitychange'))
        tick(30000)
        signal(true)
        tick(60000)
        config.hidden=false
        document.dispatchEvent(new Event('visibilitychange'))
        tick(100)
        assert(media()===v&&mode()==='media'&&!clicks.length,'Offline stall blamed the host')
        tick(21000)
        await ready('B')
    })
    await test('Do not restart an intentionally paused video when connectivity returns',async()=>{
        run();await ready('A')
        const v=media()
        q('.np-play').click()
        signal(false);tick(90000);signal(true)
        assert(media()===v&&v.paused&&!clicks.length,'Reconnected by losing a pause or range')
    })
    await test('A fatal offline failure retries once on reconnect at the saved position',async()=>{
        run();await ready('A')
        const v=media()
        v.currentTime=17
        v.dispatchEvent(new Event('timeupdate'))
        signal(false)
        v.dispatchEvent(new Event('error'))
        assert(mode()==='error'&&!clicks.length,'Offline failure hopped servers')
        signal(true)
        await ready('A')
        assert(media()!==v&&media().currentTime===17,'Reconnect lost the checkpoint')
        const next=media()
        signal(true)
        assert(media()===next,'Duplicate online event restarted playback')
    })
    await test('Closing settings completes a deferred reconnect without rejecting the route',async()=>{
        run();await ready('A')
        const v=media()
        q('.np-settings').click()
        signal(false)
        v.dispatchEvent(new Event('error'))
        signal(true)
        assert(!hidden()&&media()===v,'Reconnected under the open settings panel')
        q('.np-close').click()
        await ready('A')
        assert(media()!==v&&!clicks.length,'Reconnect was lost or penalized the route')
    })
    await test('Opening a new episode without a connection retries its silent iframe on return',async()=>{
        run({},{online:false,blankFrame:true})
        await delay(120)
        assert(mode()==='loading'&&q('.np-player').textContent.includes('Parece que no tienes conexión.'),'Missing offline state')
        config.blankFrame=false
        signal(true)
        await ready('A')
    })
}
