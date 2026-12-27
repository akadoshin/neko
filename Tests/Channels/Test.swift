import SwiftUI
import WebKit

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static let video = "https://www.youtube.com/watch?v=80npsOIuT5U"
    static let list = "https://www.youtube.com/playlist?list=PLhLIuhReJ4ce51VlQOdpiNu-5HWucZY6F"
    static var total = 0

    static func check(_ value:Bool, _ label:String) {
        guard value else { print("ERROR",label); exit(1) }
        print("OK",label)
        total += 1
    }

    static func wait(_ ready:() -> Bool) async throws {
        for _ in 0..<180 {
            if ready() { return }
            try await Task.sleep(for:.milliseconds(125))
        }
        throw URLError(.timedOut)
    }

    static func local() async throws {
        let b = Browser()
        b.start()
        try await wait { b.ready || b.error != nil }
        check(b.ready,"Arranque aislado")
        let wrong = [video+"&a=b",video+"/",video+"#other",video.replacingOccurrences(of:"youtube.com",with:"youtube.com.example"),
                     "https://www.crunchyroll.com/series/ABCDEF123/example","https://www.netflix.com/title/882233"]
        check(wrong.allSatisfy { Browser.ChannelRequest($0) == nil && ChannelVideo(URL(string:$0)!) == nil },
              "Solo se aceptan vídeos y listas identificados para reproducción integrada")
        check(Browser.ChannelRequest(["url":list,"resume":90])?.resume == 0, "Una lista no comparte progreso con un episodio")
        let request:[String:Any] = ["url":video,"resume":94.8,"token":"first","startPaused":true]
        b.handle("screen",value:"player")
        b.handle("watchProvider",value:request)
        check(b.activeChannel == nil,"Evitar audio en paralelo con el reproductor principal")
        b.handle("screen",value:"home")
        b.handle("watchProvider",value:request)
        guard let first = b.activeChannel else { throw URLError(.badURL) }
        check(first.resume == 94 && b.watching, "Recuperar la posición indicada")
        check(first.startPaused && b.desk.current?.paused == true && b.desk.current?.seconds == 94,
              "El mando del Mac conserva la pausa y la posición al cambiar de catálogo")
        b.channelEvent(first,type:"progress",seconds:99,duration:468)
        b.channelEvent(first,type:"paused",seconds:.nan,duration:-10)
        b.handle("watchProvider",value:["url":video,"token":"second"])
        guard let second = b.activeChannel else { throw URLError(.badURL) }
        check(!second.startPaused && b.desk.current?.paused == false, "La pausa no se hereda al abrir otro vídeo")
        b.handle("closeChannel",value:first.token)
        b.channelEvent(first,type:"ended",seconds:467,duration:468)
        check(b.activeChannel?.id == second.id && second.id != first.id, "Ignorar eventos y cierres de una sesión anterior")
        b.channelEvent(second,type:"progress",seconds:12.5,duration:468)
        b.command("back")
        check(b.activeChannel == nil && !b.watching, "Volver a la app cierra la sesión")
        b.handle("watchProvider",value:["url":video,"token":"third"])
        guard let third = b.activeChannel else { throw URLError(.badURL) }
        b.channelEvent(third,type:"ended",seconds:467.6,duration:468)
        b.handle("closeChannel",value:"third")
        let valid = try await b.view.callAsyncJavaScript("""
            return JSON.stringify(globalThis.received)===JSON.stringify([
                ['progress','first',99,468],['paused','first',99,468],
                ['progress','second',12.5,468],['closed','second',12.5,468],['providerClosed'],
                ['ended','third',468,468],['closed','third',468,468],['providerClosed']
            ])
            """,arguments:[:],in:nil,contentWorld:b.world)
        check(valid as? Bool == true,"Enviar progreso, cierre y fin de episodio en orden y con posiciones válidas")
    }

    static func compact() async throws {
        guard let video = ChannelVideo(URL(string:video)!) else { throw URLError(.badURL) }
        let session = ChannelSession(video)
        let browser = Browser()
        browser.start()
        try await wait { browser.ready || browser.error != nil }
        browser.handle("watchProvider",value:["url":video.url.absoluteString,"token":"controls"])
        let api = """
            <script>
            let position=6,state=0,loads=0
            const YT={PlayerState:{PLAYING:1,PAUSED:2,BUFFERING:3,ENDED:0},
              Player:function(key,{events}) {
                loads++
                const notify=next=>{state=next;events.onStateChange({data:state,target:this})}
                this.getVideoUrl=()=>'\(video.url.absoluteString)'
                this.mute=()=>{}
                this.getCurrentTime=()=>position
                this.getDuration=()=>18
                this.getPlayerState=()=>state
                this.seekTo=at=>{position=at}
                this.pauseVideo=()=>notify(2)
                this.playVideo=()=>notify(1)
                events.onReady({target:this})
              }}
            onYouTubeIframeAPIReady()
            </script>
            """
        let restored = ChannelSession(video,resume:6,startPaused:true)
        defer { restored.stop() }
        let pausedHTML = video.document(origin:restored.origin,resume:6,generation:restored.generation,startPaused:true)
            .replacingOccurrences(of:#"<script src="https://www.youtube.com/iframe_api" onerror="unavailable()"></script>"#,with:api)
        guard !pausedHTML.contains("<script src") else { throw URLError(.unsupportedURL) }
        restored.view.loadHTMLString(pausedHTML,baseURL:restored.origin)
        try await wait { restored.phase == .paused }
        let untouched = try await restored.view.evaluateJavaScript("state===0 && position===6 && loads===1")
        check(untouched as? Bool == true, "La recuperación en pausa no arranca el visor ni por un instante")
        restored.transport("toggle")
        try await wait { restored.phase == .playing }
        check(restored.phase == .playing,"Reanudar el visor recuperado al pulsar el mando")
        let html=video.document(origin:session.origin,resume:0,generation:session.generation)
            .replacingOccurrences(of:#"<script src="https://www.youtube.com/iframe_api" onerror="unavailable()"></script>"#,with:api)
        guard !html.contains("<script src") else { throw URLError(.unsupportedURL) }
        session.transport("pause")
        session.view.loadHTMLString(html,baseURL:session.origin)
        try await wait { session.phase == .paused }
        check(session.phase == .paused,"La pausa durante el arranque se aplica cuando llega el primer estado")
        func surface(_ mini:Bool) -> ChannelView {
            ChannelView(session:session,title:String(repeating:"Canal de prueba ",count:16),mini:mini,
                        onMini:{browser.command("mini")},onClose:{browser.command("back")})
        }
        let window = NSWindow(contentRect:NSRect(x:-15000,y:0,width:860,height:550),
                              styleMask:.borderless,backing:.buffered,defer:false)
        let host = NSHostingView(rootView:surface(false))
        window.contentView = host
        window.orderBack(nil)
        defer { session.stop(); window.orderOut(nil) }
        try await wait { session.view.window === window }
        browser.command("toggle")
        try await wait { session.phase == .playing }
        browser.command("forward")
        let moved = try await session.view.evaluateJavaScript("position")
        check(moved as? Int == 16,"El transporte del canal adelanta diez segundos")
        browser.command("mini")
        host.rootView=surface(browser.mini)
        window.setContentSize(NSSize(width:424,height:239))
        try await wait { session.view.frame.width == 424 && session.view.frame.height <= 203 }
        check(session.view.frame.height >= 200 && session.view.window === window,
              "La barra compacta deja libre el vídeo y sus controles")
        let kept = try await session.view.evaluateJavaScript("position===16 && state===1 && loads===1")
        check(kept as? Bool == true && session.generation == 0,"La miniatura conserva el documento y el tiempo")
        browser.command("forward")
        let limit = try await session.view.evaluateJavaScript("position")
        check(limit as? Int == 18,"El salto se ajusta al final del vídeo")
        browser.command("rewind")
        browser.command("rewind")
        let start = try await session.view.evaluateJavaScript("position")
        check(start as? Int == 0,"Los saltos hacia atrás respetan el inicio")
        browser.command("toggle")
        try await wait { session.phase == .paused }
        browser.command("mini")
        host.rootView=surface(browser.mini)
        window.setContentSize(NSSize(width:860,height:550))
        try await wait { session.view.frame.width == 860 && session.view.frame.height > 470 }
        let paused = try await session.view.evaluateJavaScript("state===2 && loads===1")
        check(paused as? Bool == true && session.generation == 0,"Salir de la miniatura conserva la pausa")
        browser.command("toggle")
        try await wait { session.phase == .playing }
        browser.setSleep(15)
        browser.expireSleep()
        try await wait { session.phase == .paused }
        check(session.phase == .paused && browser.desk.sleep == 0,"El temporizador pausa el canal en la misma ventana")
        let stale = try await session.view.evaluateJavaScript("channelTransport('toggle', -1); state===2")
        check(stale as? Bool == true,"Descartar órdenes retrasadas de otra generación")
        session.stop()
        browser.command("toggle")
        let closed = try await session.view.evaluateJavaScript("state===2")
        check(closed as? Bool == true,"Una sesión cerrada ignora órdenes nuevas")
        browser.command("back")
    }

    static func playback() async throws {
        guard let video = ChannelVideo(URL(string:video)!) else { throw URLError(.badURL) }
        var signals = [(String,Double)]()
        let session = ChannelSession(video,resume:94) { type,seconds,_ in signals.append((type,seconds)) }
        let rect = NSRect(x:-15000,y:0,width:860,height:550)
        let window = NSWindow(contentRect:rect,styleMask:.borderless,backing:.buffered,defer:false)
        window.contentView = session.view
        window.orderBack(nil)
        defer { session.stop(); window.orderOut(nil) }
        session.load()
        session.load()
        session.load()
        try await wait { signals.contains { $0.0 == "progress" && $0.1 > 94 } }
        let muted = try await session.view.evaluateJavaScript("YT.get('video').isMuted()")
        check(muted as? Bool == true, "Vídeo silenciado en la prueba")
        _ = try await session.view.evaluateJavaScript("YT.get('video').pauseVideo();void 0")
        try await wait { signals.last?.0 == "paused" }
        let mark = signals.last!.1
        session.load()
        try await wait { signals.last?.0 == "progress" && signals.last!.1 >= mark-3 }
        check(mark > 94, "Retomar el episodio tras recargar")
        _ = try await session.view.evaluateJavaScript("YT.get('video').seekTo(YT.get('video').getDuration()-2,true);void 0")
        try await wait { signals.last?.0 == "ended" }
        check(signals.last!.1 > mark, "Detectar el fin del episodio")
    }

    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                try await local()
                try await compact()
                if ProcessInfo.processInfo.environment["NEKO_CHANNELS_PLAY"] == "1" { try await playback() }
                print("Pruebas de canales superadas",total)
                exit(0)
            } catch {
                print(error)
                exit(1)
            }
        }
        app.run()
    }
}
