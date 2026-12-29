async function testDownloads(){
    const ask=()=>window.dispatchEvent(new Event('neko-download'))
    const link='https://media.invalid/copia.mp4?ttl=120'
    const direct=v=>Object.defineProperty(v,'currentSrc',{value:link,writable:true,configurable:true})
    const setup=params=>{
        const calls=[]
        run({},{airVideo:direct,...params,download:data=>calls.push(data)})
        return calls
    }
    await test('Journal · auto-download once per episode after eight seconds',async()=>{
        __NEKO_TOOLS__
        const icon=nekoIcon,cinema=NekoCinema,player=q('#host'),host=player,handedOff=false,offline=null,kind='series'
        const duoDetails={source:'jk',slug:'local',number:'3'}
        const record={...duoDetails,title:'Serie local de prueba',presentation:'series'},playing=record
        const state={},usage=null,events=[],post=(type,payload)=>events.push({type,payload})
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
        assert(!events.length,'Automatic download without the user enabling it')
        state.journal.auto=['jk/local']
        v=await start()
        update(v,7)
        assert(!events.length,'The copy was requested before the playback threshold')
        globalThis.nekoLimitPrefetch=true
        update(v,8)
        assert(!events.length,'The limited-use network did not allow the download')
        globalThis.nekoLimitPrefetch=false
        update(v,9)
        update(v,10)
        assert(events.length===1&&events[0].type==='automaticDownload'&&events[0].payload.url===link&&
            events[0].payload.expectedSeconds===v.duration&&events[0].payload.number==='3'&&!events[0].payload.hidden,'Expected one request for the authorized file')
        const protectedMedia=await start()
        protectedMedia.setAttribute('controlslist','nodownload')
        update(protectedMedia,10)
        assert(events.length===1,'Attempted to transfer player')
        const adaptive=await start()
        adaptive.currentSrc='https://media.invalid/demo.m3u8'
        update(adaptive,10)
        assert(events.length===1,'Attempted to save HLS playlist as direct file')
    })
    await test('Downloads · buffer pauses and releases network use with headroom',async()=>{
        const pulses=[]
        setup({protectStream:busy=>pulses.push(busy)})
        await ready('A')
        const v=media()
        let end=20
        v.buffered={length:1,start:()=>0,end:()=>end}
        const update=n=>{end=n;v.dispatchEvent(new Event('timeupdate'));return pulses.at(-1)}
        assert(!update(20)&&update(2)&&update(8)&&!update(15),'Incorrect pause and recovery thresholds')
        v.seeking=true;v.dispatchEvent(new Event('seeking'))
        assert(pulses.at(-1),'Download could compete during seek')
        v.seeking=false;v.dispatchEvent(new Event('seeked'))
        assert(!pulses.at(-1),'Buffer not released after seek')
    })
    await test('Downloads · explicit action on active video only',async()=>{
        const calls=setup()
        await ready('A')
        assert(!calls.length,'Video sent at startup')
        q('.np-settings').click()
        assert(q('.np-download').title.includes('Descargar'),'Title missing')
        q('.np-download').click()
        assert(hidden()&&calls.length===1&&calls[0].url===link&&calls[0].reason==='direct'&&calls[0].height===720&&calls[0].expectedSeconds===media().duration,'Incorrect direct link')
        const renewed='https://media.invalid/firma?id=a'
        media().currentSrc=renewed
        ask()
        assert(calls[1]?.reason==='waiting'&&!calls[1].url,'A substituted URL inherited permission')
        const refreshed=setup({airVideo:v=>{direct(v);v.currentSrc=renewed}})
        await ready('A')
        q('.np-save').click()
        assert(refreshed[0]?.url===renewed,'The freshly verified link was not used')
        dispose()
        ask()
        assert(refreshed.length===1,'Removed player received a command')
    })
    await test('Downloads · adaptive formats, local scheme, credentials and keys',async()=>{
        let calls
        const deny=reason=>{
            ask()
            const value=calls.pop()
            assert(value?.url===''&&value.reason===reason&&value.height===0,'URL disclosed or wrong reason reported · '+reason)
        }
        for(const url of ['blob:null/abc','data:audio/mp4,','http://media.invalid/a.mp4','https://media.invalid:8765/a.mp4',
            'https://user:password@media.invalid/f.mp4','file:///a.mov','https://media.invalid/a.M3U8?x=y',
            'https://media.invalid/a.mpd','https://media.invalid/chunk.m4s','https://media.invalid/?format=hls',
            'https://media.invalid/dl?src=test%2Em3u8','https://media.invalid/show?type=dash','https://media.invalid/file.html']){
            calls=setup({airVideo:v=>{direct(v);v.currentSrc=url}})
            await ready('A')
            deny('format')
        }
        calls=setup()
        await ready('A')
        const v=media()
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
    await test('Downloads · verify remote viewer responses',async()=>{
        const calls=setup({hl:true})
        await ensure(()=>mode()==='media','Viewer missing')
        const frame=q('.np-episode')
        const reply={url:link,reason:'direct',height:720}
        sendSynthetic(frame,'download',reply)
        ask()
        const nonce=String(token)
        ask()
        assert(String(token)===nonce,'Two requests created')
        const data={channel:'neko/video',token:frame.dataset.token,type:'download',nonce,...reply}
        for(const ev of [{source:window,origin:'https://a.invalid'},{source:frame.contentWindow,origin:'https://b.invalid'}])
            window.dispatchEvent(new MessageEvent('message',{data,...ev}))
        sendSynthetic(frame,'download',{nonce,token:'otro',...reply})
        sendSynthetic(frame,'download',{nonce:'otro',...reply})
        assert(!calls.length,'Unrelated response accepted')
        sendSynthetic(frame,'download',{nonce,...reply})
        sendSynthetic(frame,'download',{nonce,...reply})
        assert(calls.length===1&&calls[0].url===link&&calls[0].height===720&&calls[0].expectedSeconds===1240,'Expected single-use response')
        ask()
        sendSynthetic(frame,'download',{nonce:String(token),...reply,url:'file:///a.mp4'})
        assert(calls[1].reason==='format'&&!calls[1].url,'Local file from viewer accepted')
        ask()
        sendSynthetic(frame,'download',{nonce:String(token),...reply,reason:'protected'})
        assert(calls[2].reason==='protected'&&!calls[2].url,'Viewer block ignored')
        ask()
        await ensure(()=>calls[3]?.reason==='proxy','Request did not expire',2700)
        sendSynthetic(frame,'download',{nonce:String(token),...reply})
        assert(calls.length===4&&!calls[3].url,'An expired link was received')
    })
    await test('Downloads · invalid local tokens stay offline',async()=>{
        const calls=setup({offlineURL:'https://media.invalid/falso.mp4',hl:true})
        assert(mode()==='error'&&!hosts.length&&!q('iframe')&&!q('video').hasAttribute('src'),'A server was consulted')
        ask()
        assert(calls[0].reason==='library'&&!calls[0].url,'Library not opened')
    })
    await test('Downloads · unauthorized local files keep IDs private',async()=>{
        setup({source:'local',info:{presentation:'single'}})
        assert(mode()==='error'&&!hosts.length&&!q('iframe')&&!q('video').hasAttribute('src'),'A local identifier was sent')
    })
}
