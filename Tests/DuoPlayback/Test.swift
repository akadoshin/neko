import AppKit
import WebKit

#if !CHECKS
#error("Este banco debe usar la interfaz de retorno local")
#endif

private struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ message: String) { description = message }
}

private func page(localFile: Bool) throws -> String {
    func load(_ path: String) throws -> String {
        try String(contentsOfFile: path, encoding: .utf8)
    }
    let app = try load("Resources/app.js")
    func fragment(_ start: String, _ end: String) throws -> String {
        guard let a = app.range(of: start), let b = app.range(of: end, range: a.upperBound..<app.endIndex)
            else { throw Failure("No se encontró en app.js el enlace que empieza en \(start)") }
        return String(app[a.lowerBound..<b.lowerBound])
    }
    let harness = try load("Tests/DuoPlayback/Harness.js")
        .replacingOccurrences(of: "__DUO_IDENTITY__", with: fragment("const duoDetails=", "closeMovie=mountPlayer"))
        .replacingOccurrences(of: "__DUO_OUTPUT__", with: fragment("duo:()=>post('duo'),", "finished:finishTimer,"))
        .replacingOccurrences(of: "__DUO_INPUT__", with: fragment("globalThis.nekoDuo=", "globalThis.nekoCommand="))
    let scripts = try ["catalog", "platforms", "routing", "icons", "cinema", "advance", "standby", "player"]
        .map { try load("Resources/\($0).js") }
    var mock = try load("Tests/Playback/mock.js")
    if localFile {
        guard let a = mock.range(of:"const setupMedia="), let b = mock.range(of:"let token=0"),
              a.lowerBound < b.lowerBound else { throw Failure("No se encontró la fábrica de medios de prueba") }
        mock.replaceSubrange(a.lowerBound..<b.lowerBound, with: """
            const setupMedia=(frame,name)=>{
                const doc=frame.contentDocument,v=doc.createElement('video')
                v.muted=true
                v.defaultMuted=true
                v.playsInline=true
                v.dataset.host=name
                v.preload='auto'
                v.src=new URL('video.mp4',location.href).href
                v.addEventListener('error',()=>errors.push('Fallo de vídeo '+v.error?.code))
                doc.body.append(v)
                v.load()
            };
            """)
    }
    let source = (["const localFile=\(localFile)", mock] + scripts + [harness]).joined(separator: "\n;\n")
    return """
        <!DOCTYPE html><html class="still"><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src about:; media-src file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>\(try load("Resources/player.css"))</style></head>
        <body class="watching"><div id="host"></div><script>\(source)</script></body></html>
        """
}

private final class HiddenWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
}

private struct Video: Decodable {
    var ready: Bool, paired: Bool, holding: Bool, paused: Bool
    var seconds: Double, rate: Double, frames: Int, local: Bool
    var reactions: [String], errors: [String]
}

@MainActor private final class Screen: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    let room = DuoRoom()
    let view: WKWebView
    let window: NSWindow
    var loaded = false, blocked = 0, pulses = 0
    var actions = [String](), issues = [String]()

    let file: URL?
    init(html: String, file: URL?) {
        self.file = file
        let frame = NSRect(x: 0, y: 0, width: 920, height: 560)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = []
        view = WKWebView(frame: frame, configuration: config)
        window = HiddenWindow(contentRect: frame.offsetBy(dx: -9000, dy: -9000), styleMask: .borderless, backing: .buffered, defer: false)
        super.init()
        window.ignoresMouseEvents = true
        window.isExcludedFromWindowsMenu = true
        window.isRestorable = false
        window.alphaValue = 0
        window.contentView = view
        NotificationCenter.default.post(name: NSWindow.didChangeOcclusionStateNotification, object: window)
        view.navigationDelegate = self
        view.configuration.userContentController.add(self, name: "playback")
        room.display = { [weak self] event in
            self?.view.callAsyncJavaScript("await window.nekoDuo(event)", arguments: ["event": event], in: nil, in: .page) { [weak self] result in
                if case .failure(let error) = result { self?.issues.append(String(describing: error)) }
            }
        }
        if let file {
            view.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
        } else {
            view.loadHTMLString(html, baseURL: nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let allowed = action.request.url?.scheme == "about" ||
            (file != nil && action.request.url?.standardizedFileURL == file?.standardizedFileURL)
        if !allowed { blocked += 1 }
        decisionHandler(allowed ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded = true }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let data = message.body as? [String: Any],
              let action = data["action"] as? String,
              let value = data["value"] as? [String: Any] else { issues.append("Mensaje inválido"); return }
        if action == "duoAction" { actions.append(value["type"] as? String ?? "?") }
        else if action == "pulse" { pulses += 1 }
        else { issues.append("Mensaje inesperado \(action)"); return }
        room.input(action, value)
    }
    func run(_ script: String) async throws {
        _ = try await view.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .page)
    }
    func inspect() async throws -> Video {
        if !issues.isEmpty { throw Failure(issues.joined(separator: "\n")) }
        guard let json = try await view.evaluateJavaScript("inspectPlayback()") as? String else { throw Failure("Sin estado WebKit") }
        let video = try JSONDecoder().decode(Video.self, from: Data(json.utf8))
        if !video.errors.isEmpty { throw Failure(video.errors.joined(separator: "\n")) }
        return video
    }
    func close() {
        room.display = nil
        room.leave()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "playback")
        view.evaluateJavaScript("stopPlayback()", completionHandler: nil)
        window.orderOut(nil)
    }
}

@main @MainActor private struct Test {
    static var count = 0
    static func check(_ value: Bool, _ name: String) throws {
        guard value else { throw Failure(name) }
        count += 1
        print("OK · \(name)")
    }
    static func run() async throws {
        let file = CommandLine.arguments.dropFirst().first.map { URL(fileURLWithPath:$0, isDirectory:true).appendingPathComponent("duo.html") }
        print(file == nil ? "Medios simulados" : "Reproducción local H.264")
        let html = try page(localFile: file != nil)
        if let file { try html.write(to:file, atomically:true, encoding:.utf8) }
        let a = Screen(html: html, file: file), b = Screen(html: html, file: file)
        let host = a.room, guest = b.room
        defer { a.close(); b.close() }
        for _ in 0..<150 where !a.loaded || !b.loaded { try await Task.sleep(for: .milliseconds(40)) }
        try check(a.loaded && b.loaded, "Dos documentos WebKit aislados y fuera de pantalla")
        try await a.run("startPlayback(5)")
        try await b.run("startPlayback(22)")
        @discardableResult func until(_ name: String, _ ready: (Video, Video) -> Bool) async throws -> (Video, Video) {
            let deadline = ProcessInfo.processInfo.systemUptime + 5
            while true {
                let x = try await a.inspect(), y = try await b.inspect()
                if ready(x, y) {
                    try check(true, name)
                    return (x, y)
                }
                if ProcessInfo.processInfo.systemUptime > deadline {
                    throw Failure("\(name) · \(x), \(y) · \(host.phase), \(guest.phase) · \(a.actions), \(b.actions)")
                }
                try await Task.sleep(for: .milliseconds(40))
            }
        }
        try await until("Dos medios silenciados emiten pulsos independientes") {
            $0.ready && $1.ready && $0.seconds >= 4.95 && $1.seconds >= 21.95 && a.pulses > 0 && b.pulses > 0
        }
        host.create()
        try await until("La sala escucha únicamente en 127.0.0.1") { _, _ in
            host.phase == .waiting && DuoInvitation.parse(host.invitation)?.address.hasPrefix("127.0.0.1:") == true
        }
        guest.join(host.invitation)
        try await until("Los dos reproductores reciben la conexión y reconocen el episodio") {
            $0.paired && $1.paired && host.current?.valid == true && guest.current == host.current
        }
        host.propose()
        try await until("La propuesta pausa al anfitrión y deja elegir al invitado") {
            $0.holding && $0.paused && !$1.holding && !$1.paused && guest.matches && host.peerLoaded
        }
        guest.toggleReady()
        try await until("El invitado que acepta queda en pausa") {
            $0.paused && $1.paused && $1.holding && host.peerReady
        }
        let start = ProcessInfo.processInfo.systemUptime
        host.toggleReady()
        for n in [3, 2, 1] {
            try await until("Cuenta compartida en \(n) con los dos vídeos en el mismo punto") {
                host.countdown == n && guest.countdown == n && $0.paused && $1.paused && abs($0.seconds - $1.seconds) < 0.12
            }
        }
        let (x, _) = try await until("Ambos reproductores arrancan tras la cuenta") {
            !$0.paused && !$1.paused && host.playingTogether && guest.playingTogether
        }
        try check(ProcessInfo.processInfo.systemUptime - start >= 2.95, "La cuenta espera tres segundos")
        try await until("Avance simultáneo sostenido") {
            $0.seconds - x.seconds > 1.3 && abs($0.seconds - $1.seconds) < 0.4
        }
        if file != nil {
            try await until("Ambos visores decodifican fotogramas reales de archivos locales H.264") {
                $0.local && $1.local && $0.frames > 10 && $1.frames > 10
            }
        }
        try await b.run("media().currentTime+=8")
        try await until("El pulso del anfitrión corrige una deriva de ocho segundos") {
            abs($0.seconds - $1.seconds) < 0.4 && $0.seconds < x.seconds + 6
        }
        try check(a.actions.isEmpty && b.actions.isEmpty, "La cuenta, el arranque y la corrección no producen órdenes de vuelta")
        try await b.run("q('.np-play').click()")
        try await until("La pausa del invitado alcanza a ambos") {
            $0.paused && $1.paused && host.paused && guest.paused
        }
        try await b.run("""
            const s=q('.np-progress')
            s.value=40
            s.dispatchEvent(new Event('input'))
            s.dispatchEvent(new Event('change'))
            """)
        try await until("Un solo salto lleva los dos vídeos al segundo 40 sin reanudar") {
            $0.seconds == 40 && $1.seconds == 40 && $0.paused && $1.paused
        }
        try await a.run("q('.np-settings').click();clickChoice('1,5×');q('.np-close').click()")
        try await until("La velocidad de la interfaz se aplica en los dos lados") {
            $0.rate == 1.5 && $1.rate == 1.5
        }
        try await a.run("window.dispatchEvent(new CustomEvent('neko-transport',{detail:'toggle'}))")
        try await until("Reanudar desde el mando mantiene la posición y la velocidad") {
            !$0.paused && !$1.paused && $0.seconds > 41 && abs($0.seconds - $1.seconds) < 0.4
        }
        if file == nil {
            try await b.run("media().readyState=2;media().dispatchEvent(new Event('waiting'))")
            try await until("Al vaciarse el búfer del invitado solo se pausa al anfitrión") {
                $0.paused && !$1.paused && host.peerWaiting && guest.stalled
            }
            try await b.run("media().readyState=4;media().dispatchEvent(new Event('playing'))")
            try await until("Los dos retoman al recuperarse el búfer") {
                !$0.paused && !$1.paused && !host.peerWaiting && !guest.stalled
            }
        }
        guest.react(.heart)
        try await until("Un corazón llega una vez a cada pantalla") {
            $0.reactions == ["heart"] && $1.reactions == ["heart"]
        }
        try await until("La reacción se retira y los relojes siguen juntos") {
            $0.reactions.isEmpty && $1.reactions.isEmpty && abs($0.seconds - $1.seconds) < 0.5
        }
        try check(a.actions == ["rate","play"] && b.actions == ["pause","seek"], "Solo las cuatro acciones manuales atravesaron el puente")
        try check(a.pulses < 60 && b.pulses < 60, "Pulsos sin bucles de realimentación")
        if file != nil {
            host.setMarathon(true)
            guest.setMarathon(true)
            try await until("Acuerdo explícito para continuar con el episodio 4") { _,_ in host.agreed && guest.agreed }
            try await a.run("q('.np-progress').value=74;q('.np-progress').dispatchEvent(new Event('input'))")
            try await until("Dos finales H.264 abren el capítulo siguiente en pausa") {
                host.current?.number=="4" && guest.current?.number=="4" && host.countdown>0 && guest.countdown>0 &&
                $0.holding && $1.holding && $0.paused && $1.paused
            }
            // La cuenta de tres segundos se mide por separado del contador de fotogramas
            // de WebKit, que puede actualizarse después del reloj de reproducción.
            func together(_ x: Video, _ y: Video) -> Bool {
                !x.paused && !y.paused && x.seconds>0.15 && y.seconds>0.15 &&
                host.playingTogether && guest.playingTogether && abs(x.seconds-y.seconds)<0.5
            }
            try await until("Se reanuda la reproducción sincronizada de las dos copias", together)
            try await until("Las dos pantallas decodifican el episodio nuevo y siguen sincronizadas") {
                together($0,$1) && $0.local && $1.local && $0.frames>1 && $1.frames>1
            }
        }
        guest.leave()
        try await until("Salir limpia ambas salas y la marca de sincronía") {
            !$0.paired && !$1.paired && !$0.holding && !$1.holding && host.phase == .idle && guest.phase == .idle
        }
        try await b.run("q('.np-progress').value=65;q('.np-progress').dispatchEvent(new Event('input'))")
        try await Task.sleep(for: .milliseconds(250))
        let left = try await a.inspect(), right = try await b.inspect()
        try check(left.seconds < 60 && right.seconds >= 65 && b.actions.count == 2, "Cada persona vuelve a controlar solo su reproductor")
        try check(a.blocked + b.blocked == 0 && a.issues.isEmpty && b.issues.isEmpty, "Cero navegaciones externas y errores de enlace")
        print("Pruebas superadas \(count)/\(count) · Pulsos \(a.pulses) y \(b.pulses)")
    }
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                try await run()
                exit(0)
            } catch {
                print("FALLO · \(error)")
                exit(1)
            }
        }
        app.run()
    }
}
