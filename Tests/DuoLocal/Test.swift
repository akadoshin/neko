import Foundation
import Network

@MainActor final class Probe {
    let link=DuoLocal()
    var events:[String]=[]
    var packets:[Data]=[]
    var address:String?
    init(){
        link.onEvent={ [weak self] kind,value in
            guard let self else{return}
            events.append(kind)
            if kind=="data",let value {packets.append(value)}
            if kind=="address",let value {address=String(decoding:value,as:UTF8.self)}
        }
    }
}

@main @MainActor struct Test {
    static var count=0
    static func check(_ ok:Bool,_ label:String){
        if !ok {print("FALLO",label);exit(1)}
        count+=1
        print("OK",label)
    }
    static func wait(_ label:String,until predicate:()->Bool) async throws {
        for _ in 0..<300 {
            if predicate() {return}
            try await Task.sleep(for:.milliseconds(10))
        }
        print("FALLO",label)
        throw URLError(.timedOut)
    }
    static func room() async throws -> Probe {
        let host=Probe()
        host.link.host()
        try await wait("Dirección local") {host.address != nil || host.events.contains("error")}
        check(host.address?.hasPrefix("127.0.0.1:")==true && host.events==["address"],"Escucha aislada en loopback")
        return host
    }
    static func run() async throws {
        let good=["10.2.3.4:1024","172.16.0.20:44333","172.31.254.10:65535","192.168.1.180:52313","127.0.0.1:2222"]
        let bad=["example.invalid:1000","10.0.0.2:65536","192.168.10.11:22","10.0.0.2:0",
                 "172.15.1.2:9000","172.32.1.2:9000","169.254.1.5:9000","::1:2315","127.00.0.1:2222",
                 "192.168.2.1:6500/path","127.0.0.1:8080\u{0}a","127.0.0.1:02020","8.8.8.8:2020","0.0.0.0:2020"]
        check(good.allSatisfy{DuoLocal.endpoint($0) != nil},"IPv4 privada y puerto local válidos")
        check(bad.allSatisfy{DuoLocal.endpoint($0)==nil},"Descartar destinos ambiguos, públicos y con DNS sin iniciar conexiones")
        let host=try await room()
        let guest=Probe()
        guest.link.join(host.address!)
        try await wait("Enlace de dos instancias") { host.events.contains("connected") && guest.events.contains("connected") }
        check(host.events==["address","connected"] && guest.events==["connected"],"Pareja conectada")
        let block=Data((0..<12288).map{UInt8($0%255)})
        let burst=[Data([0]),Data([0,255,0]),block]+(0..<20).map{Data("reacción \($0)".utf8)}
        for item in burst {guest.link.send(item)}
        host.link.send(block)
        try await wait("Ráfaga de ida y vuelta") {host.packets.count>=burst.count && guest.packets.count>0}
        check(host.packets==burst && guest.packets==[block],"Envío bidireccional íntegro, ordenado y con tramas de 1 a 12.288 bytes")
        let third=Probe()
        third.link.join(host.address!)
        try await Task.sleep(for:.milliseconds(250))
        check(!third.events.contains("connected"),"Sin tercera conexión activa")
        third.link.close()
        guest.link.send(Data([0x91]))
        try await wait("Mensaje tras rechazar tercero"){host.packets.last==Data([0x91])}
        check(host.events.filter{$0=="connected"}.count==1,"La primera conexión sigue activa")
        guest.link.close()
        try await wait("Cierre voluntario del visitante") {host.events.last=="closed"}
        check(host.events.suffix(2)==["data","closed"] && guest.events.last=="data","Cierre detectado una sola vez por la otra parte")
        host.link.close()
        let stale=Probe()
        for _ in 0..<4 { stale.link.host();stale.link.close() }
        stale.link.join("invalido")
        try await Task.sleep(for:.milliseconds(90))
        check(stale.events==["error"],"Las notificaciones de intentos cerrados se ignoran")
        let other=try await room()
        let client=Probe()
        client.link.join(other.address!)
        try await wait("Nueva sesión") {client.events.contains("connected") && other.events.contains("connected")}
        client.link.send(Data(repeating:1,count:12289))
        try await wait("Rechazo del exceso") {other.events.last=="closed"}
        check(client.events.last=="error" && other.packets.isEmpty,"Trama saliente demasiado grande no enviada")
        for header:[UInt8] in [[0,0,0,0],[0,0,48,1],[255,255,255,255]] {
            let target=try await room()
            guard let endpoint=DuoLocal.endpoint(target.address!) else{throw URLError(.badURL)}
            let peer=NWConnection(to:endpoint,using:.tcp)
            peer.start(queue:.main)
            try await wait("Apertura de prueba") {target.events.last=="connected"}
            peer.send(content:Data(header.prefix(2)),completion:.contentProcessed{_ in})
            try await Task.sleep(for:.milliseconds(30))
            peer.send(content:Data(header.suffix(2)),completion:.contentProcessed{_ in})
            try await wait("Validación de prefijo entrante") {target.events.last=="error"}
            check(target.packets.isEmpty,"Rechazo de prefijo entrante fuera de rango")
            peer.cancel()
        }
        print("Pruebas de transporte local superadas",count)
    }
    static func main() async {
        do {try await run()}catch{print("FALLO",error);exit(2)}
    }
}
