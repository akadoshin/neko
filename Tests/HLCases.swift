#if CHECKS
import SwiftUI
import WebKit

@MainActor enum HLCases {
    static func run(_ b: Browser) async {
        func js(_ expression: String, _ args: [String: Any] = [:]) async -> Any? {
            try? await b.view.callAsyncJavaScript("return (\(expression))", arguments:args,
                                                 in:nil, contentWorld:b.world)
        }
        @discardableResult func check(_ test: String, _ label: String, _ args: [String: Any] = [:]) async -> Bool {
            let ok = await js(test, args) as? Bool == true
            Checks.expect(ok, label)
            return ok
        }
        @discardableResult func until(_ test: String, _ label: String) async -> Bool {
            for _ in 0..<100 {
                if b.ready, await js("!!(\(test))") as? Bool == true {
                    Checks.expect(true, label)
                    return true
                }
                if b.error != nil { break }
                try? await Task.sleep(for:.milliseconds(200))
            }
            Checks.expect(false, label)
            return false
        }
        func click(_ selector: String) async {
            _ = await js("document.querySelector(selector)?.click()", ["selector":selector])
        }
        func command(_ key: String) async {
            _ = await js("globalThis.nekoCommand(key)", ["key":key])
        }
        func search(_ value: String) async {
            await command("search")
            _ = await js("""
                (() => {
                    const q = document.querySelector('#query')
                    q.value = text
                    q.dispatchEvent(new Event('input', {bubbles:true}))
                    q.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter',bubbles:true,cancelable:true}))
                })()
                """, ["text":value])
        }
        func finish() -> Never {
            Checks.note("Pruebas: \(Checks.checks). Fallos: \(Checks.failed).")
            exit(Checks.failed == 0 ? 0 : 1)
        }

        let origin = "location.origin === 'https://jkanime.net'"
        let integrated = "!document.querySelector('#changeSource,.source-menu,.edition,.provider-list,.other-platforms,.provider-open,.provider-out,.np-other-players,[data-group=servers]')"
        let hidden = "document.querySelector('.settings [data-key=artwork][role=switch]')?.getAttribute('aria-checked') === 'false'"
        let clean = "!document.querySelector('iframe,video,.np-player,#jk_thread,#jkcomments,#disqus_thread')"
        let privateImages = "document.querySelector('img[data-private]') && !document.querySelector('img[data-private][src]')"
        let remember = "document.querySelector('.settings [data-key=remember]')?.getAttribute('aria-checked')"
        let rememberHL = "document.querySelector('.settings [data-key=rememberHL]')?.getAttribute('aria-checked')"
        let selected = "document.querySelector('.sheet[data-source=hl]')"
        let library = "document.querySelectorAll('.library .hit')"

        guard await until("\(origin) && \(integrated) && typeof globalThis.nekoCommand === 'function' && ['jk','hl','av','tio','ht','yt'].every(key=>Catalog.adapters.has(key))",
                          "Iniciar el catálogo completo sin elegir fuentes") else { finish() }
        _ = await js("void(globalThis.sameDocument = document)")
        Checks.expect(b.strict, "Protección inicial activa")
        await check("""
            (() => {
                const prior = (title,seconds) => ({
                    saved:[{slug:'coincidencia',title}],
                    history:[{slug:'coincidencia',number:'1',seconds,duration:1200,title}]
                })
                const state = NekoLibrary.restoreState({},prior('Serie A',17),prior('Serie B',39))
                return state.saved.length === 2 && state.history.length === 2 &&
                    state.saved.some(x=>x.source==='jk' && x.title==='Serie A') &&
                    state.saved.some(x=>x.source==='hl' && x.title==='Serie B') &&
                    state.history.some(x=>x.source==='jk' && x.seconds===17) &&
                    state.history.some(x=>x.source==='hl' && x.seconds===39)
            })()
            """, "Conservar guardados y progreso de dos series con el mismo identificador")
        await check("""
            (() => {
                const a = NekoLibrary.restoreState({}, {remember:false}, {historyVersion:2,remember:true})
                const b = NekoLibrary.restoreState({}, {remember:true}, {historyVersion:2,remember:false})
                const c = NekoLibrary.restoreState({saved:[],history:[]},{saved:[{slug:'eliminada'}]},{history:[{slug:'eliminada'}]})
                return !a.remember && a.rememberHL && b.remember && !b.rememberHL &&
                       !c.saved.length && !c.history.length
            })()
            """, "Respetar las dos preferencias de historial y las eliminaciones posteriores a la migración")
        guard await until("""
            [...document.querySelectorAll('.rail')].some(row =>
                row.querySelector('.tile[data-source=jk] .hit[data-source=jk]') &&
                row.querySelector('.tile[data-source=hl] .hit[data-source=hl]'))
            """, "Compartir una misma fila entre las dos fuentes") else { finish() }
        await check("!!(\(privateImages)) && \(clean)", "Inicio sin imágenes privadas, reproductores ni comentarios")
        await click("#profile")
        await check("\(hidden) && document.querySelector('#profile')?.getAttribute('aria-expanded')==='true'", "Abrir preferencias con las portadas privadas ocultas")
        await check("\(remember) === 'true' && \(rememberHL) === 'true'", "Progreso activado en ambas fuentes")
        await click(".settings [data-key=rememberHL]")
        await check("\(remember) === 'true' && \(rememberHL) === 'false'", "Desactivar solo el progreso de HentaiLA")
        await command("back")
        await check("document.activeElement===document.querySelector('#profile') && \(integrated) && !!(\(privateImages))",
                    "Volver al perfil sin revelar portadas ni abrir un selector")
        let saveJK = ".issue-latest .tile-actions .save[data-source=jk]"
        guard await until("document.querySelector('\(saveJK)')", "Acceso rápido para guardar una serie de JKAnime"),
              let initial = await js("document.querySelector('\(saveJK)').dataset.save") as? String else { finish() }
        await click(saveJK)
        await until("document.querySelector('\(saveJK)')?.getAttribute('aria-pressed')==='true'", "Guardar una serie de JKAnime")

        await search("Natsuzuma")
        await until("document.querySelector('.results .grid .hit[data-source=hl][data-slug=natsuzuma]') && \(integrated)",
                    "Encontrar un título de HentaiLA con la búsqueda común")
        await search("https://hentaila.com/media/shachiku-cinderella/1")
        guard await until("""
            \(selected)?.querySelector('.save[data-source=hl][data-save=shachiku-cinderella]') &&
            \(selected)?.querySelector('.chapter[data-number="1"]') &&
            !document.querySelector('dialog[open]') && \(integrated) && \(origin)
            """, "Abrir la ficha del episodio desde un enlace sin confirmación ni cambio de catálogo") else { finish() }
        await check("\(clean) && !!(\(privateImages)) && !document.querySelector('.sheet .glyph-external,.sheet .roll-open,.sheet a[href]')", "Ficha privada sin reproducción ni saltos a otras aplicaciones")
        await check("!document.querySelector('.sheet .seen-toggle') && document.querySelector('#resumeQuick')?.hidden", "El historial desactivado no propone guardar ni retomar estos episodios")
        await check("""
            (()=>{
                const rows=[...document.querySelectorAll('.sheet .chapter')].map(n=>n.dataset.number)
                const wrappers=[...document.querySelectorAll('.sheet .ep-grid.windowed .chapter-wrap')]
                const count=Number(document.querySelector('.sheet .detail-count')?.textContent)
                return rows[0]==='1' && rows.length===new Set(rows).size && !!document.querySelector('.sheet .detail-copy .action.white') &&
                    !document.querySelector('.sheet .ep-footer,.sheet .ep-tools .dropdown,.sheet .ep-arrow') &&
                    wrappers.length>0 && wrappers.every((w,i)=>w.getAttribute('role')==='listitem' &&
                        +w.getAttribute('aria-posinset')===i+1 && +w.getAttribute('aria-setsize')===count)
            })()
            """, "Lista continua de episodios sin duplicados, con posición accesible y reproducción directa")
        await check("""
            (async () => {
                const item = await globalThis.Catalog.episode('shachiku-cinderella','1','hl')
                const servers = item?.embeds?.SUB
                if (item?.slug !== 'shachiku-cinderella' || String(item.number) !== '1' ||
                    !Array.isArray(servers) || !servers.length) return false
                return servers.every(entry => {
                    const src = new URL(entry.url)
                    return src.protocol === 'https:' && !src.username && !src.password &&
                        typeof entry.server === 'string' && entry.server.trim().length > 0
                })
            })()
            """, "Consultar servidores HTTPS del episodio sin iniciar reproducción")
        await check("""
            (async()=>{
                const item=await Catalog.episode('shachiku-cinderella','1','hl')
                return Object.values(item.embeds).flat().some(row=>{
                    const url=new URL(row.url)
                    return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
                        nekoHosts.includes(url.hostname)&&/^\\/(?:play\\/|embed\\/|embed-|e\\/)[a-z0-9._-]+\\/?$/i.test(url.pathname)
                })
            })()
            ""","Al menos un servidor del episodio coincide con la lista y las rutas de Neko")
        await check(clean, "Consultar servidores no crea vídeos ni marcos")
        await click(".sheet[data-source=hl] .save[data-save=shachiku-cinderella]")
        await command("back")
        await command("saved")
        let mixed = """
            \(library).length === 2 && document.querySelector('.library .hit[data-source=jk]') &&
            document.querySelector('.library .hit[data-source=hl][data-slug=shachiku-cinderella]')
            """
        guard await until(mixed, "Mostrar los dos guardados en una misma lista") else { finish() }
        await check("document.querySelector('.library .hit[data-source=jk]')?.dataset.slug === original",
                    "El guardado inicial conserva su identificador", ["original":initial])
        await check("\(integrated) && !!(\(privateImages)) && \(origin) && globalThis.sameDocument === document",
                    "Mi lista conserva la privacidad y no necesita elegir una fuente")
        await click("#profile")
        await check("\(hidden) && \(remember) === 'true' && \(rememberHL) === 'false'", "Conservar los ajustes independientes en Mi lista")
        await command("back")
        await command("home")
        await until("document.querySelector('.issue-latest .hit[data-source=jk]') && document.querySelector('.issue-latest .hit[data-source=hl]') && \(integrated)",
                    "Ver todas las novedades al salir de Mi lista")
        await command("saved")
        await until(mixed, "Conservar ambos guardados al volver a la lista común")
        await click(".library .save[data-source=hl]")
        await until("\(library).length === 1 && document.querySelector('.library .hit[data-source=jk]') && !document.querySelector('img[data-private]')",
                    "Quitar un guardado sin alterar la otra fuente")

        await click("#profile")
        await check("""
            (()=>{
                const pref=document.querySelector('.settings [data-key=artwork]')
                if(!pref || !(\(hidden)) || document.querySelector('img[data-private]'))return false
                const preview=document.createElement('img')
                preview.dataset.private='data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%228%22%20height=%228%22/%3E'
                document.body.append(preview)
                try{
                    pref.click()
                    const shown=pref.getAttribute('aria-checked')==='true'&&preview.src===preview.dataset.private
                    pref.click()
                    return shown && \(hidden) && !preview.hasAttribute('src') && \(library).length===1
                }finally{
                    if(pref.getAttribute('aria-checked')==='true')pref.click()
                    preview.remove()
                }
            })()
            """, "Mostrar y ocultar una portada de prueba en Preferencias sin afectar los guardados")
        await command("back")
        await command("browse")
        await until("document.querySelector('.discovery .grid .hit[data-source=jk]') && document.querySelector('.discovery .grid .hit[data-source=hl]') && \(integrated)",
                    "Explorar ambas fuentes en una sola cuadrícula")
        await check("!!(\(privateImages)) && \(clean)", "Explorar mantiene ocultas las imágenes privadas")
        await command("settings")
        await check("\(hidden) && \(remember) === 'true' && \(rememberHL) === 'false'", "La navegación conserva la privacidad y el historial")
        await click(".settings [data-key=rememberHL]")
        await check("\(remember) === 'true' && \(rememberHL) === 'true'", "Reactivar el progreso de HentaiLA")
        await command("back")
        await command("home")
        await until("document.querySelector('.issue-latest .hit[data-source=hl]') && document.querySelector('.issue-latest .hit[data-source=jk]')","Episodios de ambas fuentes al volver a Inicio")
        await check("""
            (async()=>{
                if(!globalThis.testing)return false
                const player=globalThis.mountPlayer, episode=Catalog.episode, backups=Catalog.backups
                const calls=[], resumed=[]
                try{
                    NekoPlan.clear()
                    Catalog.backups=async()=>[]
                    Catalog.episode=async(slug,number,source)=>({slug,number,source,title:'Prueba',
                       embeds:{SUB:[{server:'Prueba',url:'https://www.mp4upload.com/embed-prueba'}]}})
                    globalThis.mountPlayer=(_,item,api)=>{
                        calls.push(item.source)
                        resumed.push(api.resume(item))
                        api.progress(item,322,1210)
                        return ()=>{}
                    }
                    for(const source of ['hl','jk']){
                        document.querySelector('.issue-latest .hit[data-source='+source+']').click()
                        for(let i=0;i<60&&calls.at(-1)!==source;i++)await new Promise(r=>setTimeout(r,40))
                        if(calls.at(-1)!==source||!(\(integrated)))return false
                        nekoCommand('back')
                    }
                    const continued=[...document.querySelectorAll('.resumeZone .hit')].map(hit=>hit.dataset.source)
                    const quick=document.querySelector('#resumeQuick:not([hidden])')
                    if(!quick||continued.join(',')!=='jk,hl')return false
                    quick.click()
                    for(let i=0;i<60&&calls.length<3;i++)await new Promise(r=>setTimeout(r,40))
                    nekoCommand('back')
                    return calls.join(',')==='hl,jk,jk' && resumed.join(',')==='0,0,322' && \(integrated)
                }finally{
                    NekoPlan.clear()
                    Catalog.backups=backups
                    Catalog.episode=episode
                    globalThis.mountPlayer=player
                }
            })()
            ""","Unir el progreso de dos fuentes y reanudar el último episodio desde el atajo")
        await click(".resumeZone .tile[data-source=jk] button[aria-label='Quitar de Seguir viendo']")
        await until("""
            document.querySelectorAll('.resumeZone .hit').length===1 &&
            document.querySelector('.resumeZone .hit[data-source=hl]') &&
            document.querySelector('.issue-latest .hit[data-source=jk] .progress') &&
            document.querySelector('#resumeQuick:not([hidden])')
            """, "Retirar un episodio de Seguir viendo conserva la otra serie y el avance de la tarjeta original")
        await check("!performance.getEntriesByType('resource').some(r=>r.name.startsWith('https://cdn.hentaila.com/') || r.name.startsWith('https://hentai.tv/uploads/'))",
                    "No descargar portadas privadas por defecto")
        await check("!performance.getEntriesByType('resource').some(r=>/[./](adtng|tsyndicate|googletagmanager)[.]com[/]/i.test(r.name))",
                    "Sin solicitudes a anunciantes conocidos")
        await check("\(integrated) && \(clean) && \(origin) && globalThis.sameDocument === document", "Una sola interfaz sin vídeo ni comentarios")
        Checks.expect(!b.watching && b.strict, "Final sin reproducción y con protección activa")
        finish()
    }
}
#endif
