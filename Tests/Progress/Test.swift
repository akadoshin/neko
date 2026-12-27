import AppKit
import WebKit

#if !CHECKS
#error("Este banco usa perfiles de prueba y requiere CHECKS")
#endif

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}

private final class Window:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState {.visible}
}

private struct Failure:Error,CustomStringConvertible {
    let description:String
    init(_ text:String){description=text}
}

@main @MainActor private struct Test {
    static var passed=0
    static func run() async throws {
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let root=area.appendingPathComponent("library",isDirectory:true)
        let b=Browser(),controller=OfflineController(root:root)
        let window=Window(contentRect:NSRect(x:-9500,y:-9500,width:1010,height:620),styleMask:.borderless,backing:.buffered,defer:false)
        window.contentView=b.view
        window.alphaValue=0
        window.ignoresMouseEvents=true
        window.orderBack(nil)
        defer {
            controller.shutdown()
            window.orderOut(nil)
            let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
            UserDefaults(suiteName:suite)?.removePersistentDomain(forName:suite)
        }
        let content=b.view.configuration.userContentController
        for key in ["nekoCatalog","availability","ratings","platforms","trends","secondOpinion","leaderboard"] {
            content.removeScriptMessageHandler(forName:key,contentWorld:b.world)
        }
        controller.attach(b)
        func script(_ code:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:b.world)
        }
        func until(_ name:String,_ ready:() async throws->Bool) async throws {
            for _ in 0..<130 {
                if try await ready(){
                    passed+=1
                    print("OK",name)
                    return
                }
                if let error=b.error {throw Failure(error)}
                try await Task.sleep(for:.milliseconds(65))
            }
            let state=try? await script("""
                return JSON.stringify({mode:document.querySelector('.np-player')?.dataset.mode,
                  body:document.body.className,reason:document.querySelector('.playerHost')?.innerText?.slice(0,350),
                  seconds:document.querySelector('video')?.currentTime,error:document.querySelector('video')?.error?.code})
                """)
            print("Estado",state ?? "sin respuesta","reproductor",b.watching,"progreso",controller.shelf?.clips.first?.seconds ?? -1)
            throw Failure(name)
        }
        let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
        guard let defaults=UserDefaults(suiteName:suite) else{throw Failure("Falta el perfil de prueba")}
        func start() async throws {
            b.start(force:true)
            try await until("Interfaz en sesión nueva"){b.ready}
        }
        let fields="""
        const {report,watched,preferred,state,shelf,completed,continuing}=testHistory
        const row=(n,source='jk')=>({source,slug:'serie-larga',title:'Serie larga',number:String(n),next:String(n+1),presentation:'series',type:'Serie',year:'2017',genres:['Aventura']})
        """
        func js(_ check:String) async throws ->Bool {
            try await script(fields+"\nreturn Boolean("+check+")") as? Bool == true
        }
        func stored()->[String:Any]{
            guard let bytes=defaults.data(forKey:"shelfUnified") else{return [:]}
            return (try? JSONSerialization.jsonObject(with:bytes) as? [String:Any]) ?? [:]
        }
        try await start()
        _=try await script(fields+"\nstate.learning=false;state.remember=true;state.rememberHL=true;state.saved=[row(1)]")
        var previous=0
        for total in [200,201,500,1000]{
            _=try await script(fields+"\nfor(let n=\(previous+1); n<=\(total);n++)report(row(n),1440,1440)")
            try await until("Persisten \(total) episodios en el perfil") {
                let snap=stored()
                let recent=snap["history"] as? [Any] ?? []
                let archive=snap["progressV1"] as? [String:Any]
                let older=archive?["episodes"] as? [Any] ?? []
                return recent.count==200 && recent.count+older.count==total
            }
            try await until("El primero y el último siguen marcados en \(total)"){
                try await js("completed(watched(row(1))) && completed(watched(row(\(total)))) && state.history.length===\(total)")
            }
            previous=total
        }
        print("Bytes con mil episodios",defaults.data(forKey:"shelfUnified")?.count ?? 0)
        try await start()
        try await until("Se recuperan las mil posiciones y el orden tras recargar WebKit"){
            try await js("state.history.length===1000 && state.history.every((r,i)=>String(1000-i)===r.number && completed(watched(row(1000-i))))")
        }
        try await until("Solo hay una tarjeta de continuación y enlaza con el 1001"){
            try await js("continuing().length===1 && preferred(row(1))?.number==='1001'")
        }
        _=try await script(fields+"\nreport(row(1),41,1440);report(row(1),77,1440);report(row(1,'hl'),111,1440)")
        try await until("La revisión de un episodio antiguo no duplica la marca y separa los catálogos"){
            try await js("state.history.length===1001 && watched(row(1)).seconds===77 && watched(row(1,'hl')).seconds===111")
        }
        try await until("Llegó el último cambio a la capa nativa"){(stored()["history"] as? [[String:Any]])?.first?["seconds"] as? Int == 111}
        _=try b.changeProfile(#"{"action":"create","active":"main","name":"Prueba secundaria"}"#)
        try await until("Un perfil nuevo no tiene registros ni favoritos ajenos"){
            guard b.ready,b.libraryProfile != "main" else{return false}
            return try await js("!watched(row(1)) && !state.history.length && !state.saved.length")
        }
        let other=b.libraryProfile
        _=try b.changeProfile("{\"action\":\"switch\",\"active\":\"\(other)\",\"id\":\"main\"}")
        try await until("Se restauran los episodios, los dos puntos exactos y el favorito"){
            guard b.ready,b.libraryProfile=="main" else{return false}
            return try await js("state.history.length===1001 && state.saved.length===1 && watched(row(1)).seconds===77 && watched(row(1,'hl')).seconds===111 && completed(watched(row(2)))")
        }
        b.command("settings")
        try await until("Permite borrar progreso"){try await js("document.querySelector('.clear-history')?.disabled===false")}
        _=try await script("const q=document.querySelector('.clear-history');q.click();q.click()")
        try await until("Se eliminan el historial reciente y el compactado"){
            let snap=stored()
            return (snap["history"] as? [Any])?.isEmpty==true && snap["progressV1"]==nil && (snap["saved"] as? [Any])?.count==1
        }
        try await start()
        try await until("No hay resurrección del progreso tras reiniciar"){
            try await js("state.history.length===0 && !watched(row(1)) && !watched(row(700)) && state.saved.length===1")
        }
        print("Progress · \(passed) comprobaciones superadas")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {try await run();exit(0)}catch{print("FALLO",error);exit(2)}
        }
        app.run()
    }
}
