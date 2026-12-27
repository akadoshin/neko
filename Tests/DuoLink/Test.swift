import Foundation

@MainActor private final class Probe {
    let link:DuoLink
    var invitations:[String]=[]
    var events:[String]=[]
    var messages:[Data]=[]
    var reasons:[String]=[]

    init(host:Bool,invitation:DuoInvitation) {
        link=DuoLink(host:host,invitation:invitation)
        link.onReady={ [weak self] code in
            self?.events.append("ready")
            self?.invitations.append(code)
        }
        link.onPair={ [weak self] in self?.events.append("pair") }
        link.onMessage={ [weak self] msg in
            self?.events.append("message")
            self?.messages.append(msg)
        }
        link.onClose={ [weak self] reason in
            self?.events.append("closed")
            self?.reasons.append(reason)
        }
    }
}

@main @MainActor private struct Test {
    static var count=0
    static func check(_ ok:Bool,_ label:String) {
        guard ok else {print("FALLO",label);exit(1)}
        count+=1
        print("OK",label)
    }

    static func wait(_ label:String,until ready:()->Bool) async throws {
        for _ in 0..<500 {
            if ready() {return}
            try await Task.sleep(for:.milliseconds(10))
        }
        print("FALLO",label)
        exit(1)
    }

    static func invitations() {
        let base=DuoInvitation.make(address:"192.168.1.3:41000")
        let now=Int(Date().timeIntervalSince1970)
        let parsed=DuoInvitation.parse(" \n"+base.text+"\n ")
        check(parsed?.address==base.address && parsed?.expires==base.expires &&
              parsed?.room==base.room && parsed?.key==base.key && parsed?.remote==false,
              "La invitación conserva sala, clave, dirección y caducidad al copiarse")
        func rejected(_ expires:Int?=nil,room:String?=nil,key:Data?=nil,
                      address:String?=nil,remote:Bool=false)->Bool {
            let invalid=DuoInvitation(room:room ?? base.room,key:key ?? base.key,
                                      expires:expires ?? base.expires,address:address ?? base.address,remote:remote)
            return DuoInvitation.parse(invalid.text)==nil
        }
        check(rejected(now-1) && rejected(now) && rejected(now+900),"Caducidad y límites de vigencia")
        check(rejected(room:"sala") && rejected(key:Data(repeating:7,count:31)) &&
              rejected(key:Data(repeating:7,count:33)),"Sala y longitud de clave inválidas")
        check(["","NEKO-DUO-1.","NEKO-DUO-1.???",String(base.text.dropFirst()),String(repeating:"n",count:1801)]
            .allSatisfy{DuoInvitation.parse($0)==nil},"Código vacío, incompleto o demasiado largo")
        check(["localhost:5000","192.168.0.1:22","192.168.0.1:65536","192.168.0.1:06000",
               "203.0.113.12:2000","192.168.0.1:6000/duo"].allSatisfy{rejected(address:$0)},
              "Se rechazan direcciones TCP inválidas sin contactar la red")
        check(rejected(remote:true) && rejected(address:"wss://duo.example/duo") &&
              rejected(address:"ws://duo.example/duo",remote:true),"Se distingue el transporte de la invitación")
    }

    static func room(_ relay:String?,shortLived:Bool=false) async throws -> (Probe,DuoInvitation) {
        var codeData=DuoInvitation.make(address:relay ?? "",remote:relay != nil)
        if shortLived {
            codeData=DuoInvitation(room:codeData.room,key:codeData.key,expires:Int(Date().timeIntervalSince1970)+2,
                                   address:codeData.address,remote:codeData.remote)
        }
        let host=Probe(host:true,invitation:codeData)
        host.link.start()
        host.link.start()
        try await wait("El anfitrión no anunció su dirección"){ !host.events.isEmpty }
        guard host.events==["ready"],let code=host.invitations.first,
              let invitation=DuoInvitation.parse(code) else {print("FALLO al crear la sala");exit(1)}
        check((relay.map{invitation.address==$0} ?? invitation.address.hasPrefix("127.0.0.1:")) &&
              invitation.remote==(relay != nil) && !host.link.paired,"Una sola invitación en loopback")
        return (host,invitation)
    }

    static func pair(_ relay:String?,shortLived:Bool=false) async throws -> (Probe,Probe) {
        let (host,invitation)=try await room(relay,shortLived:shortLived)
        host.link.send(Data("antes de emparejar".utf8))
        let guest=Probe(host:false,invitation:invitation)
        guest.link.start()
        guest.link.send(Data("antes de autenticar".utf8))
        try await wait("Las dos instancias no se emparejaron") {
            (host.link.paired && guest.link.paired) || !host.reasons.isEmpty || !guest.reasons.isEmpty
        }
        check(host.link.paired && guest.link.paired && host.events==["ready","pair"] &&
              guest.events==["pair"],"Emparejamiento mutuo una sola vez y sin mensajes prematuros")
        return (host,guest)
    }

    static func exchange(_ relay:String?) async throws {
        let (waiting,unused)=try await room(relay,shortLived:true)
        defer {waiting.link.close()}
        let (host,guest)=try await pair(relay,shortLived:true)
        defer {host.link.close();guest.link.close()}
        let outbound=[Data("⏸ pausa · 01:24".utf8),Data([0,255,0]),Data((0..<6000).map{UInt8(truncatingIfNeeded:$0)})]
        let inbound=(0..<16).map{Data("reacción \($0) 💜".utf8)}
        for item in outbound {host.link.send(item)}
        for item in inbound {guest.link.send(item)}
        try await wait("Faltaron mensajes en el enlace") {
            host.messages.count>=inbound.count && guest.messages.count>=outbound.count
        }
        check(host.messages==inbound && guest.messages==outbound,
              "Mensajes de texto y binarios íntegros y ordenados en ambos sentidos")
        guest.link.send(Data(repeating:0,count:6001))
        let maxPacket=Data(repeating:255,count:6000)
        guest.link.send(maxPacket)
        try await wait("No llegó el mensaje del tamaño máximo") {
            host.messages.count>inbound.count || !guest.reasons.isEmpty || !host.reasons.isEmpty
        }
        check(host.messages==inbound+[maxPacket] && host.link.paired && guest.link.paired,
              "Se omiten 6001 bytes y se conservan 6000 bytes incluso con Base64 de barras")
        try await Task.sleep(for:.milliseconds(2150))
        try await wait("La invitación caducada sigue esperando"){!waiting.reasons.isEmpty}
        check(waiting.events==["ready","closed"] && DuoInvitation.parse(unused.text)==nil,
              "La invitación sin usar caduca y se cierra la espera")
        check(!host.link.invitation.validTime && host.link.paired && guest.link.paired,
              "Vencer el código de entrada no interrumpe una sesión activa")
        let resumed=Data("▶ continuar".utf8)
        host.link.send(resumed)
        try await wait("No se reanudó el intercambio"){guest.messages.last==resumed}
        check(host.messages==inbound+[maxPacket] && guest.messages==outbound+[resumed],
              "Los mensajes de mantenimiento no llegan al chat ni alteran la secuencia")
        guest.link.close()
        guest.link.close()
        guest.link.start()
        try await wait("El anfitrión no recibió el cierre"){!host.reasons.isEmpty}
        check(!host.link.paired && !guest.link.paired && host.reasons.count==1 &&
              !host.reasons[0].isEmpty && guest.reasons.isEmpty,
              "El invitado cierra una vez y el anfitrión recibe el aviso")
    }

    static func wrongKey(_ relay:String?) async throws {
        let (host,invitation)=try await room(relay)
        let other=DuoInvitation(room:invitation.room,key:DuoInvitation.make().key,expires:invitation.expires,
                                address:invitation.address,remote:invitation.remote)
        let guest=Probe(host:false,invitation:other)
        defer {host.link.close();guest.link.close()}
        guest.link.start()
        try await wait("Una clave distinta debe cerrar el enlace") {
            !host.reasons.isEmpty && !guest.reasons.isEmpty
        }
        check(host.events==["ready","closed"] && guest.events==["closed"] &&
              !host.link.paired && !guest.link.paired && !host.reasons[0].isEmpty && !guest.reasons[0].isEmpty,
              "Con otra clave no hay emparejamiento ni entrega de mensajes")
    }

    static func run(_ relay:String?) async throws {
        print(relay==nil ? "TCP local" : "Relevo WebSocket local")
        try await exchange(relay)
        try await wrongKey(relay)
        let (host,guest)=try await pair(relay)
        defer {host.link.close();guest.link.close()}
        host.link.close()
        try await wait("El invitado no recibió el cierre"){!guest.reasons.isEmpty}
        check(host.events==["ready","pair"] && guest.events==["pair","closed"] &&
              !host.link.paired && !guest.link.paired,"El invitado detecta la salida del anfitrión")
    }

    static func main() async throws {
        invitations()
        try await run(nil)
        if CommandLine.arguments.count>1 {
            guard let port=UInt16(CommandLine.arguments[1]),port>=1024 else {exit(2)}
            try await run("ws://127.0.0.1:\(port)/duo")
        }
        print("DuoLink · \(count) comprobaciones superadas")
    }
}
