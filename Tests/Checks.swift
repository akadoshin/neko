#if CHECKS
import SwiftUI
import WebKit

@MainActor enum Checks {
    static var checks=0
    static var failed=0
    static func note(_ text:String) {FileHandle.standardOutput.write(Data((text+"\n").utf8))}
    static func expect(_ ok:Bool,_ label:String) {
        checks+=1
        if !ok { failed+=1 }
        note((ok ? "OK   ":"ERROR ")+label)
    }
    static func run(_ b:Browser) async {
        if ProcessInfo.processInfo.environment["NEKO_HL"] == "1" { await HLCases.run(b); return }
        func pause(_ ms:Int) async {try? await Task.sleep(for:.milliseconds(ms))}
        func js(_ expression:String) async -> Any? {
            do {
                return try await b.view.callAsyncJavaScript("return (\(expression))",arguments:[:],in:nil,contentWorld:b.world)
            } catch { return nil }
        }
        @discardableResult func until(_ test:String,_ label:String, seconds:Int=10) async -> Bool {
            for _ in 0..<(seconds*5){
                if (await js("!!(\(test))") as? Bool) == true {expect(true,label);return true}
                await pause(200)
            }
            expect(false,label)
            return false
        }
        func click(_ selector:String) async {
            _ = await js("document.querySelector(\(String(decoding:try! JSONEncoder().encode(selector),as:UTF8.self)))?.click()")
        }
        func press(_ key:String) async {
            _ = await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'\(key)',bubbles:true,cancelable:true}))")
        }
        func command(_ key:String) async {
            _ = await js("globalThis.nekoCommand('\(key)')")
            await pause(250)
        }
        for _ in 0..<100 {
            if b.ready || b.error != nil { break }
            await pause(100)
        }
        expect(b.ready && b.strict && b.error==nil,"Inicio con protección activa")
        guard await until("document.querySelector('.hero-copy') && document.querySelectorAll('.wide-rail .hit').length > 0","Portada y episodios") else {exit(1)}
        let integrated = "!document.querySelector('#changeSource,.source-menu,.provider-list,.other-platforms,.provider-open,.provider-out,.np-other-players,[data-group=servers]')"
        let onlyCrunchyroll = "!document.querySelector('.sheet a[href],.sheet button:not(.roll-open) .glyph-external,.sheet .edition:not(.channel-strip .edition)') && [...document.querySelectorAll('.sheet .roll-open')].every(b=>b.getAttribute('aria-label')?.includes('Crunchyroll'))"
        let episodes = "[...document.querySelectorAll('.sheet .chapter')]"
        let unique = "\(episodes).length>0 && new Set(\(episodes).map(b=>b.dataset.number)).size===\(episodes).length"
        let frame="document.querySelector('.np-episode')"
        let media="globalThis.nekoTestMedia()"
        let local="document.querySelector('.np-player')?.dataset.source==='jk'"
        func watchMedia() async {
            let installed = await js("""
                (()=>{
                    if (!globalThis.testing) return false
                    let source, token, last
                    addEventListener('message',event=>{
                        const frame=document.querySelector('.np-episode')
                        if(!frame || frame.contentWindow!==event.source || event.origin!==new URL(frame.src).origin)return
                        const info=event.data
                        if(info?.channel!=='neko/video'||!info.token)return
                        if(info.type==='connected'){source=frame;token=info.token;last=null}
                        if(frame===source&&info.token===token&&Number.isFinite(info.duration)&&Number.isFinite(info.currentTime))last=info
                    })
                    globalThis.nekoTestMedia=()=>{
                        const frame=document.querySelector('.np-episode')
                        if(!frame)return null
                        if(frame===source&&frame.closest('[data-connected=yes]'))return last
                        let child=frame.contentDocument?.querySelector('#video_box iframe')
                        for(let i=0;child&&i<4;i++){
                            const video=child.contentDocument?.querySelector('video[data-neko-media]')
                            if(video)return video
                            child=child.contentDocument?.querySelector('iframe[src]:not([hidden])')
                        }
                        return null
                    }
                    return true
                })()
                """)
            expect(installed as? Bool == true,"Observar el vídeo elegido automáticamente por Neko")
        }
        await until("\(integrated) && document.querySelector('#profile') && document.querySelector('#resumeQuick')?.hidden && typeof globalThis.NekoPlan?.open==='function' && typeof globalThis.NekoGrid==='function'", "Catálogo integrado sin selector de fuentes ni historial previo")
        if ProcessInfo.processInfo.environment["NEKO_KANOJO"] == "1" {
            await watchMedia()
            await command("search")
            _=await js("(()=>{const input=document.querySelector('#query'); input.value='Kanojo no Tomodachi';input.dispatchEvent(new Event('input'));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));return true})()")
            let match=".grid .hit[data-source=jk][data-slug=kanojo-no-tomodachi]"
            guard await until("document.querySelector('\(match)')","Encontrar Kanojo no Tomodachi en JKAnime",seconds:20) else {exit(1)}
            await click(match)
            let sheet=".backdrop:not(.closing) .sheet[data-source=jk][data-slug=kanojo-no-tomodachi]"
            func checkEpisode(_ n:Int) async -> Bool {
                let playing="""
                    (()=>{
                        const v=\(media), frame=\(frame)
                        const correct=\(local)?frame?.src.endsWith('/kanojo-no-tomodachi/\(n)/'):
                            frame?.hasAttribute('sandbox') && nekoHosts.includes(new URL(frame.src).hostname)
                        return correct && /kanojo no tomodachi/i.test(frame.title) && frame.title.endsWith(' · Episodio \(n)') &&
                            document.querySelector('.np-player')?.dataset.mode==='media' && document.querySelector('.np-panel')?.hidden &&
                            (\(local)?v?.hasAttribute('data-neko-media')&&!v.controls:!!frame.closest('[data-connected=yes]')) &&
                            v?.muted && !v.paused && v.currentTime>1.5 && v.videoHeight>0 && \(integrated)
                    })()
                """
                guard await until(playing,"E\(n) avanza en Neko con selección automática y audio silenciado",seconds:65) else {return false}
                let height=await js("\(media)?.videoHeight") as? Int ?? 0
                let label=await js("document.querySelector('.np-player')?.dataset.source") as? String ?? ""
                note("E\(n) · \(height)p · \(label)")
                return true
            }
            for n in 1...11 {
                let selector=sheet+" .chapter[data-number=\"\(n)\"]"
                guard await until("document.querySelector('\(selector)')","Ficha con E\(n)",seconds:20) else {exit(1)}
                await until("\(unique) && \(integrated) && \(onlyCrunchyroll)", "E\(n) disponible una sola vez sin elegir servidores")
                await click(n==1 ? sheet+" .detail-copy .action.white" : selector)
                guard await checkEpisode(n) else {exit(1)}
                if n < 11 {
                    await click(".np-play")
                    await command("back")
                    await pause(220)
                }
            }
            let hidden=await js("document.hidden") as? Bool == true
            _=await js("""
                (()=>{
                    const bar=document.querySelector('.np-progress'), video=\(media)
                    globalThis.nekoEnd11=false
                    if(video?.addEventListener){
                        video.addEventListener('ended',()=>{globalThis.nekoEnd11=true},{capture:true,once:true})
                    }else{
                        const frame=\(frame)
                        const listener=event=>{
                            if(event.source!==frame.contentWindow||event.origin!==new URL(frame.src).origin||
                                event.data?.channel!=='neko/video'||event.data?.type!=='ended'||event.data.token!==video?.token)return
                            globalThis.nekoEnd11=true
                            removeEventListener('message',listener)
                        }
                        addEventListener('message',listener)
                    }
                    bar.value=Number(bar.max)-5
                    bar.dispatchEvent(new Event('input'))
                    return true
                })()
                """)
            if !hidden {
                await until("document.querySelector('.np-countdown [role=timer]') && \(frame)?.title.endsWith(' · Episodio 11') && !globalThis.nekoEnd11","Avisar antes de terminar E11 mientras sigue visible",seconds:20)
            }
            guard await until("globalThis.nekoEnd11","El E11 emite su fin real",seconds:35) else {exit(1)}
            if hidden {
                expect(await js("!document.querySelector('.np-countdown') && !!document.querySelector('.np-finale .np-primary')") as? Bool == true,"Sin avance automático en segundo plano")
                await click(".np-finale .np-primary")
            } else {
                expect(await js("!document.querySelector('.np-countdown,.np-finale .np-primary')") as? Bool == true,"Sin espera adicional tras terminar E11")
            }
            guard await checkEpisode(12) else {exit(1)}
            await click(".np-play")
            await command("back")
            note("Pruebas: \(checks). Fallos: \(failed).")
            exit(failed==0 ? 0:1)
        }
        await until("!document.querySelector('#jk_thread, #jkcomments, iframe, header.header, .page-content, #modal')","Sin comentarios ni interfaz del sitio")
        await until("document.querySelectorAll('.nk-ranking .nk-contender .hit').length > 0","Clasificación con puestos y ficha destacada")
        await until("document.querySelector('.brand svg g') && document.querySelector('#profile .neko-avatar')?.clientWidth>0 && document.querySelector('.hero-art img')?.naturalWidth>0","Logotipo, avatar y portada")
        await until("document.querySelector('.hero-art .scene img')?.src.startsWith('https://cdn.jkdesa.com/') && document.querySelector('.hero-art .cutaway img')?.naturalWidth>0 && ![...document.images].some(img=>img.src.startsWith('neko-art:'))","Dos fotogramas de la fuente sin arte generado")
        await until("document.querySelectorAll('nav .glyph').length===4 && document.querySelector('.hero-copy .glyph-play .flick') && [...document.querySelectorAll('.meta .glyph path')].every(n=>getComputedStyle(n).display!=='none')","Iconos de navegación, reproducción y metadatos visibles")
        let dots="[...document.querySelectorAll('.positions .dot')]"
        let active="\(dots).findIndex(dot=>dot.getAttribute('aria-current')==='true')"
        let indicators="\(dots).length>1 && \(dots).every(dot=>dot.matches('button') && !dot.hidden && dot.offsetWidth>0) && \(dots).filter(dot=>dot.getAttribute('aria-current')==='true').length===1"
        let title="document.querySelector('.hero-title')?.textContent"
        await until("document.querySelector('.hero-copy .action.dark') && \(indicators)","Episodios e indicadores visibles con un único destacado activo")
        let before=await js(title) as? String
        let index=await js(active) as? Int ?? -1
        await click(".turn .arrow:last-child")
        await until("\(active)===(\(index)+1)%\(dots).length && document.querySelectorAll('.hero-title').length===1","Avanzar al siguiente destacado")
        expect(await js(title) as? String != before,"Cambiar el título de la portada")
        _=await js("\(dots)[\(index)]?.click()")
        await until("\(active)===\(index) && \(indicators) && document.querySelectorAll('.hero-title').length===1","Seleccionar el indicador anterior sin ocultarlo")
        expect(await js(title) as? String == before,"Recuperar el título original")
        await click(".pause-slides")
        await until("document.querySelector('.pause-slides')?.title==='Reanudar destacados'","Pausar la rotación")
        await click(".pause-slides")
        await until("document.querySelector('.pause-slides')?.title==='Pausar destacados'","Reanudar la rotación")
        _=await js("\(dots)[\(index)].focus({preventScroll:true})")
        await press("ArrowRight")
        await until("\(active)===(\(index)+1)%\(dots).length","Cambiar de destacado con el teclado")
        await press("ArrowLeft")
        await until("\(active)===\(index) && document.querySelectorAll('.slide').length===1","Volver al destacado inicial y retirar el anterior")
        let strip="document.querySelector('.issue-latest .strip')"
        let hits="\(strip).querySelectorAll('.hit')"
        await until("\(strip).scrollWidth>\(strip).clientWidth && \(hits).length>1","Fila de episodios con desplazamiento horizontal")
        await click(".issue-latest .rail-head .rail-next")
        await until("\(strip).scrollLeft>10","Avanzar en la fila de episodios")
        await pause(550)
        await click(".issue-latest .rail-head .rail-prev")
        await until("Math.abs(\(strip).scrollLeft)<2","Volver al principio de la fila")
        _=await js("\(hits)[0].focus({preventScroll:true})")
        await press("ArrowRight")
        await until("document.activeElement===\(hits)[1]","Mover el foco a la siguiente tarjeta con la flecha derecha")
        await press("ArrowDown")
        await until("document.activeElement===\(hits)[1].closest('.tile').querySelector('.tile-actions .save')","Abrir las acciones de la segunda tarjeta con la flecha abajo")
        _=await js("document.querySelector('#main').scrollTo({top:120,behavior:'instant'})")
        await click(".issue-latest .rail-head .rail-next")
        await until("\(strip).scrollLeft>10","Avanzar en la fila antes de salir de Inicio")
        await pause(600)
        let start=Int((await js("Math.round(\(strip).scrollLeft)") as? NSNumber)?.intValue ?? -100)
        await click("nav [data-route=news]")
        await until("document.querySelector('nav [data-route=news][aria-current=page]') && document.querySelector('.tabs .tab') && document.querySelector('#profile') && \(integrated)","Cambiar de vista desde el menú de navegación")
        await command("back")
        await until("document.querySelector('nav [data-route=home][aria-current=page]') && \(strip) && Math.abs(document.querySelector('#main').scrollTop-120)<2","Volver a Inicio y recuperar la posición de lectura")
        await until("Math.abs(\(strip).scrollLeft-\(start))<2","Recuperar la posición horizontal al volver")
        await click(".issue-latest .rail-head .rail-prev")
        await until("Math.abs(\(strip).scrollLeft)<2","Volver a los episodios iniciales")
        await click(".issue-latest .tile-actions .save")
        await until("document.querySelector('.issue-latest .tile-actions .save').getAttribute('aria-pressed')==='true'","Guardar desde una tarjeta")
        await click(".issue-latest .tile-actions .save")
        let episodeDetails=".issue-latest .tile-actions .circle:not(.save)"
        _=await js("document.querySelector('\(episodeDetails)')?.focus({preventScroll:true})")
        await click(episodeDetails)
        await until("document.querySelector('.sheet .chapter')","Ficha desde un estreno")
        await command("back")
        await until("document.activeElement===document.querySelector('\(episodeDetails)')","Recuperar el foco en la tarjeta que abrió la ficha")
        await click(".hero-copy .save")
        await command("saved")
        await until("document.querySelectorAll('.library').length===1","Guardar título")
        await until("document.querySelector('.favorites .section-heading .glyph-library') && document.querySelector('.library .frame img')?.naturalWidth>0","Icono de Mi lista y póster original")
        let librarySearch="document.querySelector('.favorites .nf-search input[type=search]')"
        await until("\(librarySearch)?.offsetWidth>0 && document.querySelector('.nf-switch [data-filter=all][aria-pressed=true]') && document.querySelector('.nf-sort [aria-haspopup=listbox]')","Controles de Mi lista disponibles")
        _=await js("(()=>{const q=\(librarySearch);q.focus();q.value='zz-sin-coincidencias-980461';q.dispatchEvent(new Event('input',{bubbles:true}))})()")
        await until("!document.querySelector('.favorites .library') && document.querySelector('.favorites .status:not([hidden]) button')?.offsetWidth>0","Búsqueda vacía en Mi lista sin borrar lo guardado")
        await press("Escape")
        await until("\(librarySearch)?.value==='' && document.querySelectorAll('.favorites .library').length===1 && !document.querySelector('.favorites .status:not([hidden])')","Limpiar búsqueda con Escape y recuperar la tarjeta")
        await click(".library .save")
        await until("document.querySelector('.favorites.no-items .status button')?.offsetWidth>0 && !document.querySelector('.favorites .library')","Quitar de Mi lista")
        await command("browse")
        await until("document.querySelectorAll('.filters .dropdown').length>=4 && document.querySelectorAll('.grid .tile').length>0","Catálogo")
        await until("document.querySelector('.discovery .section-heading .glyph-catalog') && [...document.querySelectorAll('.filters .dropdown')].every(b=>b.querySelectorAll('svg').length>1)","Iconos del catálogo y los filtros")
        await click(".discovery .ne-toggle")
        await until("document.querySelector('.ne-toggle[aria-expanded=true]') && document.querySelectorAll('.ne-panel .ne-select .dropdown').length===4 && document.querySelector('.ne-panel .ne-apply')?.offsetWidth>0","Abrir el panel de filtros combinados")
        await click(".ne-panel [data-genre='Acción']")
        await click(".ne-panel [data-genre='Fantasía']")
        await click(".ne-panel [data-genre='Romance']")
        await click(".ne-panel [data-genre='Romance']")
        await until("document.querySelectorAll('.ne-panel [data-genre][aria-pressed=true]').length===2 && document.querySelector('.ne-panel [data-genre=Romance][aria-pressed=mixed]') && !document.querySelector('.ne-apply').disabled","Dos géneros requeridos y uno excluido")
        await click(".ne-panel .ne-apply")
        await until("""
            (()=>{
                const page=document.querySelector('.discovery')
                return page.local.length>0 && page.querySelectorAll('.ne-chip[data-kind=include]').length===2 &&
                    page.querySelector('.ne-chip[data-kind=exclude]') && page.querySelector('.grid .hit') &&
                    page.local.every(row=>row.genres?.includes('Acción')&&row.genres.includes('Fantasía')&&!row.genres.includes('Romance'))
            })()
            ""","Comprobar los resultados de toda la combinación de géneros")
        await click(".ne-clear")
        await until("!document.querySelector('.ne-chip') && document.querySelector('.filters:not([hidden]) .dropdown')?.offsetWidth>0","Volver a los filtros rápidos sin criterios residuales")
        await click(".filters .dropdown")
        await click(".menu-item:nth-child(2)")
        await until("document.querySelector('.applied') && document.querySelector('.grid .tile')","Filtrar el catálogo")
        await command("search")
        _=await js("(()=>{const q=document.querySelector('#query'); q.value='Naruto';q.dispatchEvent(new Event('input'));q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()")
        await until("document.querySelector('.grid .hit')?.dataset.slug==='naruto'","Búsqueda con coincidencia exacta")
        await click("[data-slug=naruto]")
        let ordered="\(unique) && \(episodes).every((node,i,list)=>!i||Number(node.dataset.number)>Number(list[i-1].dataset.number))"
        let continuous="document.querySelector('.sheet .ep-grid.windowed[role=list]') && !document.querySelector('.sheet .ep-tools .dropdown,.sheet .ep-page,.sheet .ep-arrow,.sheet .ep-footer')"
        let accessible="\(episodes).every(n=>Number(n.parentNode.getAttribute('aria-posinset'))===Number(n.dataset.number)&&Number(n.parentNode.getAttribute('aria-setsize'))===Number(document.querySelector('.sheet .detail-count').textContent))"
        await until("\(continuous) && \(episodes)[0]?.dataset.number==='1' && \(ordered) && \(accessible)","Ficha continua con episodios en orden y posición accesible")
        await until("document.querySelector('.detail-copy .white')?.textContent==='Reproducir' && \(integrated) && \(onlyCrunchyroll) && document.querySelector('.grid .hit[data-slug=naruto]')?.closest('.tile').querySelector('[aria-label=Reproducir]')","Reproducción directa desde el catálogo o la ficha")
        await until("document.querySelectorAll('.grid .hit[data-slug=naruto]').length===1 && document.querySelectorAll('.sheet .ep-grid').length===1 && !document.querySelector('.sheet .edition')","Evitar fichas, listas y alternativas duplicadas para Naruto")
        if ProcessInfo.processInfo.environment["NEKO_PLATFORMS"] == "1" {
            await until("document.querySelector('.detail-copy .roll-open')?.getAttribute('aria-label')?.includes('Crunchyroll') && \(ordered) && \(continuous)","Naruto mantiene el acceso oficial junto a sus episodios")
            await until("!document.querySelector('.np-player,.sheet .roll-open.primary-out') && !!document.querySelector('.sheet .white:not(.roll-open)')","La alternativa oficial conserva Reproducir en la ficha local")
            await until("document.querySelectorAll('.sheet .roll-open').length===1 && document.querySelectorAll('.sheet .glyph-external').length===1 && \(onlyCrunchyroll) && \(integrated)","Una única salida a Crunchyroll, sin abrir otra plataforma")
        }
        _=await js("""
            (()=>{
                const root=document.querySelector('.backdrop')
                const grid=root.querySelector('.ep-grid')
                const style=getComputedStyle(grid)
                const columns=style.gridTemplateColumns.split(' ').length
                const stride=parseFloat(getComputedStyle(grid.firstElementChild).height)+parseFloat(style.rowGap)
                const top=root.scrollTop+grid.getBoundingClientRect().top+(Math.floor(16/columns)-1)*stride
                root.scrollTo({top,behavior:'instant'})
                globalThis.episodeTop=root.scrollTop
            })()
            """)
        let ep17="document.querySelector('.sheet .chapter[data-number=\"17\"]')"
        await until("\(ep17) && \(ordered) && \(continuous) && \(integrated) && \(onlyCrunchyroll) && \(accessible)","Desplazar la ficha carga el E17 sin cambiar de vista ni duplicar episodios")
        await until("Math.abs(document.querySelector('.backdrop').scrollTop-globalThis.episodeTop)<2 && \(episodes).some(node=>node.dataset.number==='16')","E16 y E17 conservan su posición al completar la carga")
        let seen=".sheet .seen-toggle[data-number=\"17\"]"
        let toggle="document.querySelector('\(seen)')"
        await until("\(toggle)?.getAttribute('aria-pressed')==='false' && document.querySelectorAll('.sheet .seen-toggle').length===\(episodes).length","Cada episodio tiene un control para marcarlo como visto")
        await click(seen)
        await until("\(toggle)?.getAttribute('aria-pressed')==='true' && \(ep17).querySelector('small')?.textContent==='Visto' && document.activeElement===\(toggle) && document.querySelector('#resumeQuick:not([hidden])')?.getAttribute('aria-label')?.endsWith('E18')","Marcar el E17 y ofrecer el E18 sin iniciar un vídeo")
        await click(seen)
        await until("\(toggle)?.getAttribute('aria-pressed')==='false' && !\(ep17).querySelector('.progress') && document.querySelector('#resumeQuick')?.hidden && !document.querySelector('.np-player')","Deshacer la marca sin añadir progreso ni iniciar el reproductor")
        await click(".ep-edge[aria-label='Ver últimos episodios']")
        await until("""
            (()=>{
                const total=Number(document.querySelector('.sheet .detail-count')?.textContent)
                const rows=\(episodes)
                return total>32 && rows.length<total && rows.at(-1)===document.activeElement &&
                    Number(rows.at(-1)?.dataset.number)===total && \(ordered) && \(accessible) && \(continuous)
            })()
            ""","Saltar al final solo monta las filas cercanas y enfoca el último episodio")
        _=await js("document.querySelector('.backdrop').scrollBy({top:-innerHeight*1.5,behavior:'instant'})")
        await until("Number(\(episodes).at(-1)?.dataset.number)<Number(document.querySelector('.sheet .detail-count')?.textContent) && \(ordered) && \(accessible)","Cargar los episodios previos al desplazarse hacia arriba")
        await click(".ep-edge[aria-label='Ver primeros episodios']")
        await until("document.activeElement===\(episodes)[0] && document.activeElement.dataset.number==='1' && \(continuous)","Volver al inicio de la misma lista")
        _=await js("(()=>{const input=document.querySelector('.ep-search');input.value='3';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()")
        await until("document.activeElement.matches('.chapter.jumped') && document.activeElement.dataset.number==='3' && \(unique) && \(integrated)","Ir al episodio 3 con el teclado sin cambiar de ficha")
        await until("!document.querySelector('#jk_thread,#jkcomments,.resenas,.anime-tabs')","Ficha sin comentarios")
        await command("back")
        await command("news")
        await until("document.querySelectorAll('.tabs .tab').length>=3","Categorías de novedades")
        await click(".tabs .tab:last-child")
        await until("document.querySelector('.tabs .tab:last-child.active') && document.querySelector('.grid .tile')","Cambiar categoría")
        await command("home")
        await click(".poster-rail .more-link")
        await until("document.querySelector('.tab.active')?.dataset.section==='recent'","Ver todas las novedades de catálogo")
        await command("home")
        await until("\(integrated) && document.querySelector('.issue-latest .hit[data-source=jk]') && document.querySelector('.issue-latest .hit:not([data-source=jk])')","Descubrir títulos en una sola cartelera")
        _=await js("document.querySelector('#shuffle').focus({preventScroll:true})")
        await click("#shuffle")
        let surprise=".backdrop.surprise:not(.closing) .sheet[data-source][data-slug]"
        let reroll="\(surprise) button.reroll"
        await until("document.querySelector('\(surprise) .chapter') && \(integrated) && \(onlyCrunchyroll) && \(unique)","Serie al azar con episodios integrados",seconds:20)
        await until("document.querySelector('\(reroll)')?.getAttribute('aria-label')==='Otra serie'","Acción para elegir otra serie dentro de la ficha")
        let slug="document.querySelector('\(surprise)')?.dataset.slug"
        let firstPick=await js(slug) as? String ?? ""
        let firstSlug=String(decoding:try! JSONEncoder().encode(firstPick),as:UTF8.self)
        await click(reroll)
        await until("document.querySelector('\(surprise) .chapter') && \(slug) && \(slug)!==\(firstSlug)","Cambiar de serie sin repetir la anterior",seconds:20)
        let savePick="\(surprise) .detail-copy .save"
        await click(savePick)
        await until("document.querySelector('\(savePick)')?.getAttribute('aria-pressed')==='true'","Guardar la nueva serie desde la misma ficha")
        await click(savePick)
        await click("\(surprise) .detail-previous")
        await until("document.querySelector('\(surprise) .chapter') && \(slug)===\(firstSlug)","Recuperar la propuesta anterior")
        _=await js("(()=>{document.querySelector('\(reroll)').click();globalThis.nekoCommand('back');return true})()")
        await pause(500)
        await until("\(slug)===\(firstSlug) && document.querySelector('\(reroll)')?.getAttribute('aria-busy')===null","Cancelar sin cambiar de serie")
        await press("Escape")
        await until("!document.querySelector('.backdrop') && document.activeElement===document.querySelector('#shuffle')","Cerrar con Esc y devolver el foco al dado")
        await click("#profile")
        await until("document.querySelector('#profile')?.getAttribute('aria-expanded')==='true' && document.querySelector('.settings [data-key=artwork][role=switch]')?.getAttribute('aria-checked')==='false' && !document.querySelector('img[data-private][src]') && \(integrated)","Preferencias en el perfil y portadas privadas ocultas")
        await click("[data-key=motion]")
        await until("document.documentElement.classList.contains('still')","Animaciones opcionales")
        let activePane=".settings [role=tabpanel]:not([hidden])"
        _=await js("document.querySelector('.nf-categories [role=tab][aria-selected=true]')?.focus()")
        await press("End")
        await until("document.activeElement.matches('.nf-categories [role=tab][aria-selected=true]') && document.querySelector('\(activePane) [data-key=artwork][aria-checked=false]')?.offsetWidth>0 && document.querySelector('\(activePane) [data-key=remember]')?.offsetWidth>0","Abrir Privacidad con el teclado y comprobar los controles visibles")
        await click(activePane+" [data-key=remember]")
        await until("document.querySelector('[data-key=remember]').getAttribute('aria-checked')==='false'","Desactivar historial")
        await click(activePane+" [data-key=remember]")
        await until("document.querySelector('[data-key=remember]')?.getAttribute('aria-checked')==='true'","Reactivar historial")
        _=await js("document.querySelector('.nf-categories [role=tab][aria-selected=true]')?.focus()")
        await press("Home")
        await until("document.querySelector('\(activePane) [data-key=motion]')?.offsetWidth>0","Volver a General con el teclado")
        await click(activePane+" [data-key=motion]")
        await command("back")
        await until("!document.querySelector('.settings')","Cerrar preferencias")
        await until("window.open('https://example.invalid/')===null","Bloquear ventana emergente")
        if let ep=ProcessInfo.processInfo.environment["NEKO_PLAY"], ep=="1" || ep=="2" {
            await watchMedia()
            let jk=".wide-rail .hit[data-source=jk]"
            let list = ep=="1" ? jk+"[data-slug=black-clover-2nd-season]" : jk
            let found=await js("!!document.querySelector('\(list)')") as? Bool == true
            let firstRow="document.querySelector('.issue-latest').getBoundingClientRect().top"
            let top=await js(firstRow) as? Double ?? -1000
            let launch=found ? list:jk
            guard await until("document.querySelector('\(launch)')","Episodio de JKAnime disponible para la prueba") else {exit(1)}
            await click(launch)
            await until("document.querySelector('.np-loading .glyph-mascot') && document.querySelector('.np-back')","Carga con la mascota y botón para volver")
            let doc="\(frame)?.contentDocument"
            let movie=media
            await until("(\(local)?\(doc)?.querySelector('#video_box iframe'):\(frame)?.hasAttribute('sandbox') && nekoHosts.includes(new URL(\(frame).src).hostname)) && \(integrated)","Reproductor integrado",seconds:22)
            await until("!performance.getEntriesByType('resource').some(r=>r.initiatorType==='fetch' && r.name===\(frame).src)","Una sola navegación de episodio sin consulta duplicada")
            let live="document.querySelector('.np-player')?.dataset.mode==='media' && \(movie)?.currentTime>1 && \(movie).muted && !\(movie).paused"
            if await until(live,"Reproducción real en silencio",seconds:52) {
                if await js(local) as? Bool == true {
                    await until("!!\(doc) && !\(doc).querySelector('#jk_thread,#jkcomments,iframe[src*=comentario]')","Reproducción sin comentarios")
                    await until("!\(doc).defaultView.performance.getEntriesByType('resource').some(e=>/agl003[.]com|eruptcapone[.]com|api[/]comentarios/.test(e.name))","Sin recursos publicitarios detectados")
                    await until("\(movie)?.hasAttribute('data-neko-media') && !\(movie).controls","Controles originales desactivados")
                } else {
                    await until("\(frame)?.closest('[data-connected=yes]') && \(frame).sandbox.contains('allow-scripts') && !\(frame).sandbox.contains('allow-popups') && !\(frame).sandbox.contains('allow-top-navigation')","Reproducción conectada en un marco aislado sin ventanas externas")
                    await until("!document.querySelector('#jk_thread,#jkcomments,iframe[src*=comentario]') && !performance.getEntriesByType('resource').some(e=>/agl003[.]com|eruptcapone[.]com|api[/]comentarios/.test(e.name))","Interfaz sin comentarios ni recursos publicitarios detectados")
                }
                await until("document.querySelector('.np-play .glyph') && document.querySelector('.np-panel')?.hidden && \(integrated)","Controles de Neko sin selector de servidor")
                await click(".np-play")
                await until("\(movie)?.paused","Pausa")
                let seconds=await js("\(movie)?.currentTime") as? Double ?? 0
                await click(".np-forward")
                await until("\(movie)?.currentTime>\(seconds+8)","Saltar diez segundos")
                await click(".np-quality")
                await until("document.querySelector('.np-health .np-stat strong')?.textContent===\(movie).videoHeight+'p' && \(movie).videoHeight>0","Resolución recibida en vídeo")
                let priorities="[...document.querySelectorAll('[data-group=priority] button')]"
                let automatic="\(integrated) && document.querySelector('.np-route-summary strong')?.textContent==='Automática'"
                await until("document.querySelectorAll('.np-health .np-stat').length===4 && \(priorities).map(b=>b.textContent).join(',')==='Auto,Calidad,Fluidez'","Cuatro mediciones y tres preferencias de reproducción")
                await until("\(priorities)[0]?.getAttribute('aria-pressed')==='true' && \(automatic)","Modo Auto sin elegir servidor")
                for (index,mode) in [(2,"Calidad"),(3,"Fluidez"),(1,"Auto")] {
                    await click("[data-group=priority] button:nth-child(\(index))")
                    await until("\(priorities).filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent).join()==='\(mode)' && \(automatic) && \(movie)?.paused","Prioridad \(mode) sin abrir servidores ni interrumpir la pausa")
                }
                await until("document.querySelectorAll('[data-group=speed] button').length===7 && document.querySelector('[data-group=speed] [aria-pressed=true]')?.textContent==='1×'","Velocidad inicial y siete opciones disponibles")
                await until("[...document.querySelectorAll('.np-group h3')].every(n=>n.querySelector('.glyph')) && \(priorities).every(n=>n.querySelector('.glyph') && n.querySelector('span').offsetHeight<25)","Iconos de reproducción y preferencias legibles")
                await click(".np-close")
                await pause(1300)
            }
            await command("back")
            await until("!document.querySelector('.np-episode')","Cerrar reproductor")
            await until("document.querySelector('.resumeZone .hit')","Seguir viendo")
            await until("document.querySelector('#resumeQuick:not([hidden]) .glyph-history') && document.querySelector('#resumeQuick').getAttribute('aria-label').endsWith('E'+document.querySelector('\(launch)').dataset.number)","Atajo para retomar el episodio actual")
            await until("Math.abs(\(firstRow)-\(top))<2 && document.activeElement===document.querySelector('\(launch)')","Conservar la fila y el foco al insertar Seguir viendo")
            await until("document.querySelector('\(launch) .progress span')?.style.width","Actualizar el progreso en la tarjeta de origen")
            await until("document.querySelector('.compact .tile-label small').getBoundingClientRect().bottom < document.querySelector('.compact .tile-actions').getBoundingClientRect().top","Separar los controles de los minutos restantes")
        }
        note("Pruebas: \(checks). Fallos: \(failed).")
        exit(failed==0 ? 0:1)
    }
}
#endif
