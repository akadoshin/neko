import Foundation

@MainActor private final class Screen {
    let room = DuoRoom()
    var output = [[String: Any]]()
    var notifications = 0

    init() {
        room.display = { [weak self] in self?.output.append($0) }
        room.notify = { [weak self] in self?.notifications += 1 }
    }

    func events(_ kind: String) -> [[String: Any]] {
        output.filter { $0["kind"] as? String == kind }
    }
    var sync: [String: Any] { events("sync").last ?? [:] }
    var stopped: Bool? { sync["paused"] as? Bool }
    var time: Double { sync["seconds"] as? Double ?? -1 }
    var rate: Double? { sync["speed"] as? Double }
    var forced: Bool { sync["force"] as? Bool == true }

    func pulse(_ seconds: Double = 40, duration: Double = 1440, episode: String = "7",
               source: String = "jk", slug: String = "orbita", hidden: Bool = false,
               paused: Bool = true, waiting: Bool = false, speed: Double = 1, next: String = "") {
        room.input("pulse", [
            "mode": "media", "seconds": seconds, "duration": duration, "paused": paused,
            "waiting": waiting, "speed": speed, "source": source, "slug": slug, "number": episode,
            "privateVideo": hidden, "title": "Órbita", "label": "Episodio " + episode, "duoNext":next,
            "stream": "https://example.invalid/personal"
        ] as [String: Any])
    }

    func finish(_ episode:String,_ next:String){
        room.input("pulse", ["mode":"ended","paused":true,"seconds":1440.0,"source":"jk","slug":"orbita",
                             "number":episode,"duoNext":next] as [String:Any])
    }

    func action(_ kind: String, _ seconds: Double, speed: Double = 1, paused: Bool = false) {
        room.input("duoAction", [
            "type": kind, "seconds": seconds, "speed": speed, "paused": paused
        ] as [String: Any])
    }
}

@main @MainActor private struct Test {
    static var passed = 0

    static func check(_ ok: Bool, _ name: String, line: UInt = #line) {
        guard ok else {
            print("FALLO en línea \(line) · \(name)")
            exit(1)
        }
        passed += 1
        print("OK · \(name)")
    }

    static func until(_ name: String, _ condition: () -> Bool, line: UInt = #line) async throws {
        for _ in 0..<400 {
            if condition() { break }
            try await Task.sleep(for: .milliseconds(10))
        }
        check(condition(), name, line: line)
    }

    static func main() async throws {
        let a = Screen(), b = Screen()
        let host = a.room, guest = b.room
        defer { host.leave(); guest.leave() }
        guest.join("invitación rota")
        host.create(address: "http://example.org")
        check(host.phase == .idle && guest.phase == .idle && !host.status.isEmpty && !guest.status.isEmpty,
              "Se rechazan el código inválido y el servidor inseguro")
        a.pulse()
        host.create()
        try await until("La sala espera en loopback") {
            host.phase == .waiting && DuoInvitation.parse(host.invitation)?.address.hasPrefix("127.0.0.1:") == true
        }
        guest.join(host.invitation)
        try await until("Dos instancias emparejadas mediante TCP autenticado") {
            host.phase == .paired && guest.phase == .paired && host.latency != nil && guest.latency != nil
        }
        check(host.host && !guest.host && host.invitation.isEmpty && !host.remote && !guest.remote &&
              a.events("room").last?["paired"] as? Bool == true && b.events("room").last?["paired"] as? Bool == true,
              "Se oculta el código, se asignan los roles y se informa a ambos reproductores")
        check(host.current?.valid == true && host.current?.title == "Órbita",
              "Se conserva el vídeo que estaba abierto antes de crear la sala")
        b.pulse()
        guest.passTurn()
        check(!guest.host && host.host,"Solo quien elige puede ceder el turno")
        host.passTurn()
        try await until("Se pueden alternar los turnos sin crear una sala nueva") {guest.host && !host.host}
        guest.propose()
        try await until("La persona invitada puede proponer después de recibir el turno") {host.matches && guest.peerLoaded}
        guest.passTurn()
        check(guest.host && !host.host,"Una propuesta abierta conserva el turno")
        guest.withdraw()
        guest.passTurn()
        try await until("Al retirar la propuesta se puede devolver el turno") {host.host && !guest.host && host.offer == nil}
        guest.propose()
        check(guest.offer == nil && host.offer == nil, "Solo el anfitrión puede proponer")
        a.pulse(slug: "../../privado")
        host.propose()
        check(host.current == nil && host.offer == nil, "Se descarta un localizador inválido")
        a.pulse(hidden: true)
        host.propose()
        try await until("El invitado recibe la propuesta privada") { guest.offer != nil }
        let hidden = try JSONEncoder().encode(guest.offer!)
        let encoded = String(decoding: hidden, as: UTF8.self)
        check(guest.offer?.title == "Vídeo privado" && guest.offer?.part == "" && !guest.canOpen &&
              guest.offer?.source == nil && guest.offer?.slug == nil && guest.offer?.number == nil &&
              !encoded.contains("Órbita") && !encoded.contains("orbita") && !encoded.contains("personal"),
              "La propuesta privada oculta título, episodio, URL y localizador")
        guest.openOffer()
        check(b.events("open").isEmpty && guest.matches,
              "Archivo privado reconocible localmente sin apertura remota")
        host.withdraw()
        try await until("Retirar la propuesta limpia la sala") { guest.offer == nil && !host.holding }
        a.pulse(source: "privado")
        check(host.current?.shareable == false && host.current?.title == "Vídeo privado",
              "Un origen fuera del catálogo compartible también se oculta")

        b.pulse(episode: "8")
        a.pulse()
        host.propose()
        try await until("Una propuesta nueva detecta que la otra persona tiene otro episodio") {
            guest.canOpen && !guest.matches && !guest.wrongCut
        }
        check(a.stopped == true && host.holding && !guest.holding,
              "El anfitrión mantiene en pausa el vídeo propuesto")
        guest.toggleReady()
        check(!guest.meReady, "Un episodio distinto impide dar el visto bueno")
        guest.openOffer()
        let opened = b.events("open").last
        check(opened?["source"] as? String == "jk" && opened?["number"] as? String == "7" &&
              opened?["slug"] as? String == "orbita" && opened?["stream"] == nil &&
              (opened?["ticket"] as? String)?.isEmpty == false,
              "Abrir pide al reproductor local resolver el episodio sin compartir la URL")
        guest.input("pulse", ["mode": "error"])
        check(!guest.status.isEmpty && guest.canOpen, "Se puede reintentar una apertura fallida")
        guest.openOffer()
        b.pulse(duration: 1443.01)
        guest.toggleReady()
        check(guest.wrongCut && !guest.canOpen && !guest.meReady && !host.peerLoaded,
              "Se rechaza el mismo episodio con más de tres segundos de diferencia")
        b.pulse(120, duration: 1443)
        try await until("Se acepta el límite de tres segundos y se avisa al anfitrión") {
            guest.matches && host.peerLoaded && !guest.wrongCut
        }
        guest.toggleReady()
        try await until("Un solo visto bueno no inicia la reproducción") {
            host.peerReady && !host.meReady && host.countdown == 0 && !guest.active
        }
        host.toggleReady()
        try await until("La cuenta comienza en tres al estar ambos listos") {
            host.countdown == 3 && guest.countdown == 3
        }
        guest.toggleReady()
        try await until("Se puede cancelar la cuenta sin que arranque el vídeo") {
            host.countdown == 0 && guest.countdown == 0 && !host.meReady && !guest.meReady &&
            !host.peerReady && !guest.peerReady && !host.active && !guest.active
        }
        let start = ProcessInfo.processInfo.systemUptime
        host.toggleReady()
        guest.toggleReady()
        for n in [3, 2, 1] {
            try await until("Ambas cuentas muestran \(n)") { host.countdown == n && guest.countdown == n }
            check(a.stopped == true && b.stopped == true && a.time == 40 && b.time == 40,
                  "Durante la cuenta ambos esperan en la posición del anfitrión")
        }
        try await until("Se inicia la reproducción conjunta") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        check(ProcessInfo.processInfo.systemUptime - start >= 2.95 && host.countdown == 0 &&
              guest.countdown == 0 && a.sync["identity"] as? String == "jk/orbita/7" &&
              b.sync["identity"] as? String == "jk/orbita/7" && abs(a.time - b.time) < 0.6,
              "El inicio respeta tres segundos y la identidad de la propuesta")

        a.action("pause", 47, paused: true)
        try await until("La pausa del anfitrión se aplica a los dos") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true && b.time == 47
        }
        guest.togglePlayback()
        try await until("La otra persona puede reanudar la reproducción") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        b.action("pause", 53, paused: true)
        try await until("El invitado también puede pausar") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true && a.time == 53
        }
        b.action("seek", 412, paused: true)
        try await until("Un salto del invitado conserva la pausa y fuerza la posición") {
            a.forced && b.forced && a.time == 412 && b.time == 412 && host.paused && guest.paused
        }
        a.action("rate", 412, speed: 1.25, paused: true)
        try await until("El cambio de velocidad se refleja en los dos reproductores") {
            a.rate == 1.25 && b.rate == 1.25 && !a.forced && !b.forced
        }
        let firstCount = a.events("sync").count, secondCount = b.events("sync").count
        a.action("rate", 412, speed: 8)
        b.action("seek", 2000)
        b.action("seek", -1)
        a.pulse(412, speed: 1.25)
        b.pulse(412, speed: 1.25)
        try await Task.sleep(for: .milliseconds(180))
        check(a.events("sync").count == firstCount && b.events("sync").count == secondCount,
              "Los pulsos de confirmación y los controles inválidos no generan eco")
        guest.resync()
        try await until("La resincronización solicitada por el invitado fuerza una corrección para ambos") {
            a.forced && b.forced && a.time == 412 && b.time == 412
        }
        a.action("play", 412, speed: 1.25)
        try await until("El anfitrión reanuda a la velocidad acordada") {
            host.playingTogether && guest.playingTogether && a.rate == 1.25 && b.rate == 1.25
        }
        b.pulse(412, paused: false, waiting: true, speed: 1.25)
        try await until("Si el invitado carga, el anfitrión espera sin bloquear el búfer del invitado") {
            host.peerWaiting && guest.stalled && !host.playingTogether && !guest.playingTogether &&
            a.stopped == true && b.stopped == false && !host.paused && !guest.paused
        }
        b.pulse(412, paused: false, waiting: false, speed: 1.25)
        try await until("La recuperación del invitado reanuda a ambos") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        a.pulse(413, paused: false, waiting: true, speed: 1.25)
        try await until("Si espera el anfitrión, el invitado se detiene") {
            host.stalled && guest.peerWaiting && a.stopped == false && b.stopped == true
        }
        a.pulse(413, paused: false, waiting: false, speed: 1.25)
        try await until("Tras recuperar el búfer del anfitrión, se reanudan y conservan la velocidad") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false &&
            a.rate == 1.25 && b.rate == 1.25
        }

        b.pulse(413, paused: false, waiting: true, speed: 1.25)
        try await until("Una nueva espera del invitado detiene al anfitrión") {
            host.peerWaiting && guest.stalled && a.stopped == true
        }
        a.action("pause", 413, speed: 1.25, paused: true)
        try await until("Se acepta la pausa manual durante la espera") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true
        }
        b.pulse(413, paused: true, waiting: false, speed: 1.25)
        try await until("La recuperación del búfer no anula la pausa manual") {
            !host.peerWaiting && !guest.stalled && host.paused && guest.paused &&
            a.stopped == true && b.stopped == true
        }
        b.action("play", 413, speed: 1.25)
        try await until("Ambos pueden reanudar después de la pausa manual") {
            host.playingTogether && guest.playingTogether && a.rate == 1.25 && b.rate == 1.25
        }

        let loading = ["mode": "loading", "source": "jk", "slug": "orbita", "number": "7"]
        host.input("pulse",loading)
        try await until("Esperar al cambiar de proveedor del anfitrión sin soltar el episodio") {
            guest.peerWaiting && host.active && guest.active && b.stopped == true
        }
        a.pulse(414, paused: false, speed: 1.25)
        try await until("Revalidar la edición y sincronizar al recuperar la copia") {
            guest.playingTogether && host.playingTogether && a.forced && b.forced
        }
        guest.input("pulse",loading)
        try await until("Esperar una copia alternativa del invitado") {
            host.peerWaiting && guest.stalled && a.stopped == true
        }
        b.pulse(414, paused: false, speed: 1.25)
        try await until("El invitado vuelve a la misma posición") {
            guest.playingTogether && host.playingTogether && b.forced && !host.peerWaiting
        }
        host.chat("   \n ")
        a.pulse(415, paused: false, speed: 1.25)
        host.chat("  ¿Viste\u{202e} eso?  ")
        try await until("El chat se entrega una vez, limpio y con la posición del vídeo") {
            host.messages.count == 1 && guest.messages.count == 1 &&
            host.messages[0].mine && !guest.messages[0].mine && guest.messages[0].at == 415 &&
            guest.messages[0].text == "¿Viste eso?"
        }
        guest.chat(String(repeating: "x", count: 300))
        try await until("Los mensajes largos se acotan en los dos extremos") {
            host.messages.last?.text.count == 240 && guest.messages.last?.text.count == 240
        }
        let alerts = a.notifications
        guest.react(.heart)
        guest.react(.hug)
        try await until("El corazón aparece en la conversación y en ambos reproductores") {
            host.messages.last?.reaction == .heart && guest.messages.last?.reaction == .heart &&
            a.events("reaction").last?["value"] as? String == "heart" &&
            b.events("reaction").last?["value"] as? String == "heart" && a.notifications == alerts + 1
        }
        check(host.messages.count == 3 && guest.messages.count == 3, "Se filtran las reacciones consecutivas")
        guest.muted = true
        host.react(.fire)
        try await until("Silenciar la animación conserva el mensaje del otro") {
            guest.messages.last?.reaction == .fire && b.events("reaction").count == 1 &&
            a.events("reaction").count == 2
        }
        let note = guest.messages.first!
        check(guest.canReturn(to:note),"La marca está activa durante la misma propuesta")
        guest.returnTo(note)
        try await until("La marca vuelve a la misma escena en ambos Mac") {
            a.forced && b.forced && abs(a.time-415) < 0.1 && abs(b.time-415) < 0.1
        }
        guest.takeBreak()
        try await until("Ya vuelvo avisa y deja en pausa los dos reproductores") {
            host.paused && guest.paused && host.messages.last?.text.contains("Ya vuelvo") == true
        }
        b.pulse(episode: "8")
        try await until("Cambiar de episodio como invitado interrumpe la sincronización anterior") {
            !host.active && !guest.active && !host.peerLoaded && !guest.matches &&
            !host.meReady && !guest.meReady && a.stopped == true
        }
        a.pulse(episode: "8")
        try await until("Al cambiar el anfitrión, queda retirada la propuesta anterior") {
            host.offer == nil && guest.offer == nil && !host.holding && !guest.holding
        }
        host.propose()
        try await until("El episodio nuevo se reconoce con un identificador de propuesta distinto") {
            host.matches && guest.matches && host.peerLoaded &&
            (b.events("room").last?["ticket"] as? String) != (opened?["ticket"] as? String)
        }
        check(!guest.canReturn(to:note),"La marca de una propuesta anterior no afecta al nuevo episodio")
        host.setMarathon(true)
        check(!host.marathon,"No se puede activar el avance sin otro episodio disponible")
        a.pulse(episode:"8",next:"../9")
        check(host.nextNumber==nil,"No se admiten rutas como números de episodio")
        a.pulse(episode:"8",next:"9")
        b.pulse(episode:"8",next:"10")
        host.setMarathon(true)
        try await until("El consentimiento es bilateral y específico de la serie"){guest.peerNext=="9" && !guest.agreed}
        guest.setMarathon(true)
        try await until("Los dos catálogos deben coincidir sobre el siguiente episodio"){host.peerNext=="10" && !host.agreed}
        b.pulse(episode:"8",next:"9")
        try await until("Los dos aceptan avanzar"){host.agreed && guest.agreed}
        guest.setMarathon(false)
        try await until("Se puede retirar el consentimiento"){!host.agreed && !guest.agreed}
        guest.setMarathon(true)
        host.toggleReady()
        guest.toggleReady()
        try await until("Se sincroniza la reproducción antes del avance"){host.active && guest.active && host.agreed}
        a.finish("8","9")
        try await Task.sleep(for:.milliseconds(90))
        check(host.ended && !host.advancing && a.events("advance").isEmpty && b.events("advance").isEmpty,"Un final no adelanta la otra pantalla")
        b.finish("8","9")
        try await until("Ambos finales inician un solo cambio con destino validado"){
            host.advancing && guest.advancing && a.events("advance").count==1 && b.events("advance").count==1
        }
        let command=a.events("advance").first!
        check(command["number"] as? String=="9" && command["previous"] as? String=="jk/orbita/8" &&
              command["ticket"] as? String==b.events("advance").first?["ticket"] as? String &&
              a.events("room").last?["holding"] as? Bool==true,
              "El relevo identifica la sesión y mantiene desactivado el avance individual")
        b.pulse(0,episode:"9",next:"10")
        check(!guest.active && guest.advancing,"El dispositivo más rápido espera al otro en pausa")
        a.pulse(0,episode:"9",next:"10")
        try await until("Tras cargar ambos se verifica el montaje y se cuenta juntos"){host.countdown==3 && guest.countdown==3}
        try await until("El siguiente capítulo arranca a la vez sin otra intervención"){
            host.playingTogether && guest.playingTogether && !host.advancing && !guest.advancing &&
            host.agreed && guest.agreed && abs(a.time-b.time)<0.6
        }
        b.finish("9","10")
        a.finish("9","10")
        try await until("Se mantiene el consentimiento en el siguiente capítulo"){host.advancing && guest.advancing}
        a.pulse(0,episode:"10")
        b.pulse(0,duration:1401,episode:"10")
        try await until("Un montaje diferente cancela el avance en ambas pantallas, sin abandonar el chat"){
            !host.advancing && !guest.advancing && !host.active && !guest.active && !host.marathon && !guest.marathon &&
            !guest.messages.isEmpty && !host.holding && !guest.holding
        }
        guest.input("reset")
        try await until("Al cambiar de perfil se cierra la sala y se avisa al otro extremo") {
            host.phase == .idle && guest.phase == .idle && !host.status.isEmpty
        }
        check(host.messages.isEmpty && guest.messages.isEmpty && !guest.muted &&
              host.current == nil && guest.current == nil && host.offer == nil && guest.offer == nil &&
              a.events("room").last?["paired"] as? Bool == false &&
              b.events("room").last?["paired"] as? Bool == false,
              "El cierre borra el chat, preferencias de sesión y estado de los dos reproductores")
        print("DuoRoom · \(passed) comprobaciones superadas")
    }
}
