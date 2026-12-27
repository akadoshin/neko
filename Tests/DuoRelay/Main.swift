import Foundation

@main @MainActor struct Main {
    static var passed = 0
    static func check(_ ok:Bool,_ message:String) {
        if !ok { print("FALLO",message); exit(1) }
        passed += 1
        print("OK",message)
    }
    static func wait(_ message:String, _ condition:()->Bool) async throws {
        for _ in 0..<400 {
            if condition() {break}
            try await Task.sleep(for:.milliseconds(10))
        }
        check(condition(),message)
    }
    static func main() async throws {
        guard CommandLine.arguments.count == 2 else {exit(2)}
        let base="ws://127.0.0.1:"+CommandLine.arguments[1]+"/duo"
        let id=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()
        let host=DuoRelay(), guest=DuoRelay(), third=DuoRelay()
        let valid=["wss://cine.example","wss://cine.example:8443/cine/duo/",base]
        check(valid.allSatisfy { DuoRelay.valid($0) },"Direcciones permitidas")
        let invalid=["ws://cine.example","wss://","wss://user:pass@cine.example/duo","wss://cine.example/?token=x",
                     "wss://cine.example/#clave","wss://cine.example/../duo","wss://cine.example/%2F",
                     "wss://cine.example:65536","wss://cine.example:0","wss://cine.example//duo","http://cine.example"]
        check(invalid.allSatisfy { !DuoRelay.valid($0) },"Direcciones inválidas")
        var a=[String](),b=[String](),c=[String](),gotA=[Data](),gotB=[Data]()
        host.onEvent={ kind,data in a.append(kind);if let data {gotA.append(data)} }
        guest.onEvent={ kind,data in b.append(kind);if let data {gotB.append(data)} }
        third.onEvent={ kind,_ in c.append(kind) }
        third.connect(base,room:"wrong")
        check(c==["error"],"Rechazo local de un identificador no válido")
        c.removeAll()
        host.connect(base,room:id)
        try await wait("La primera instancia espera en el relevo local"){a==["waiting"]}
        guest.connect(base,room:id)
        try await wait("Las dos instancias llegan a la misma sala"){a==["waiting","connected"] && b==["connected"]}
        third.connect(base,room:id)
        try await wait("Un tercer cliente no desplaza a la pareja"){c==["error"]}
        let sent=(0..<18).map {Data([UInt8($0),0xff,0x00])}
        let reply=Data(repeating:0x7a,count:12288)
        for frame in sent {host.send(frame)}
        guest.send(reply)
        try await wait("Se conservan orden, bytes y tamaño máximo en ambos sentidos"){gotA == [reply] && gotB == sent}
        guest.close()
        try await wait("Cerrar un extremo avisa al otro"){a.last=="closed"}
        check(!b.contains("closed") && !a.contains("error"),"El cierre voluntario es silencioso")
        a.removeAll();b.removeAll()
        host.connect(base,room:id)
        try await wait("La sala se libera al desconectar"){a==["waiting"]}
        guest.connect(base,room:id)
        try await wait("Reconexión tras cierre sin eventos obsoletos"){a==["waiting","connected"] && b==["connected"]}
        guest.send(Data(repeating:0xff,count:12289))
        try await wait("Un mensaje excesivo cancela la sala"){a.last=="closed" && b.last=="error"}
        host.close();guest.close();third.close()
        print("Pruebas de DuoRelay superadas",passed)
    }
}
