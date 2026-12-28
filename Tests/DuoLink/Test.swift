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
        guard ok else {print("FAIL",label);exit(1)}
        count+=1
        print("OK",label)
    }

    static func wait(_ label:String,until ready:()->Bool) async throws {
        for _ in 0..<500 {
            if ready() {return}
            try await Task.sleep(for:.milliseconds(10))
        }
        print("FAIL",label)
        exit(1)
    }

    static func invitations() {
        let base=DuoInvitation.make(address:"192.168.1.3:41000")
        let now=Int(Date().timeIntervalSince1970)
        let parsed=DuoInvitation.parse(" \n"+base.text+"\n ")
        check(parsed?.address==base.address && parsed?.expires==base.expires &&
              parsed?.room==base.room && parsed?.key==base.key && parsed?.remote==false,
              "The invitation retains room, key, address and expiration when copied")
        let url=DuoInvitation.link(base.text)
        let restored=DuoInvitation.parse(url)
        check(URL(string:url)?.absoluteString==url && !url.contains("=") && restored?.key==base.key &&
              restored?.room==base.room && restored?.expires==base.expires,"Link retains private invitation")
        check([url+"?open",url+"#preview",url+"/",url.replacingOccurrences(of:"room/",with:"pair/")].allSatisfy{
            DuoInvitation.parse($0)==nil
        },"Refuse altered links and foreign actions")
        func rejected(_ expires:Int?=nil,room:String?=nil,key:Data?=nil,
                      address:String?=nil,remote:Bool=false)->Bool {
            let invalid=DuoInvitation(room:room ?? base.room,key:key ?? base.key,
                                      expires:expires ?? base.expires,address:address ?? base.address,remote:remote)
            return DuoInvitation.parse(invalid.text)==nil
        }
        check(rejected(now-1) && rejected(now) && rejected(now+900),"Expiration and limits of validity")
        check(rejected(room:"sala") && rejected(key:Data(repeating:7,count:31)) &&
              rejected(key:Data(repeating:7,count:33)),"Invalid room and key length")
        check(["","NEKO-DUO-1.","NEKO-DUO-1.???",String(base.text.dropFirst()),String(repeating:"n",count:1801)]
            .allSatisfy{DuoInvitation.parse($0)==nil},"Empty, incomplete or too long code")
        check(["localhost:5000","192.168.0.1:22","192.168.0.1:65536","192.168.0.1:06000",
               "203.0.113.12:2000","192.168.0.1:6000/duo"].allSatisfy{rejected(address:$0)},
              "Invalid TCP addresses rejected without network contact")
        check(rejected(remote:true) && rejected(address:"wss://duo.example/duo") &&
              rejected(address:"ws://duo.example/duo",remote:true),"Transport is distinguished from invitation")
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
        try await wait("The host did not announce his address"){ !host.events.isEmpty }
        guard host.events==["ready"],let code=host.invitations.first,
              let invitation=DuoInvitation.parse(code) else {print("FAIL creating room");exit(1)}
        check((relay.map{invitation.address==$0} ?? invitation.address.hasPrefix("127.0.0.1:")) &&
              invitation.remote==(relay != nil) && !host.link.paired,"Single loopback invitation")
        return (host,invitation)
    }

    static func pair(_ relay:String?,shortLived:Bool=false) async throws -> (Probe,Probe) {
        let (host,invitation)=try await room(relay,shortLived:shortLived)
        host.link.send(Data("antes de emparejar".utf8))
        let guest=Probe(host:false,invitation:invitation)
        guest.link.start()
        guest.link.send(Data("antes de autenticar".utf8))
        try await wait("The two instances were not matched") {
            (host.link.paired && guest.link.paired) || !host.reasons.isEmpty || !guest.reasons.isEmpty
        }
        check(host.link.paired && guest.link.paired && host.events==["ready","pair"] &&
              guest.events==["pair"],"One mutual pairing without premature messages")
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
        try await wait("Messages missing from the link") {
            host.messages.count>=inbound.count && guest.messages.count>=outbound.count
        }
        check(host.messages==inbound && guest.messages==outbound,
              "Complete ordered text and binary frames in both directions")
        guest.link.send(Data(repeating:0,count:6001))
        let maxPacket=Data(repeating:255,count:6000)
        guest.link.send(maxPacket)
        try await wait("The message of maximum size did not arrive") {
            host.messages.count>inbound.count || !guest.reasons.isEmpty || !host.reasons.isEmpty
        }
        check(host.messages==inbound+[maxPacket] && host.link.paired && guest.link.paired,
              "Reject 6001 bytes and retain 6000 even with Base64 slashes")
        try await Task.sleep(for:.milliseconds(2150))
        try await wait("The expired invitation is still waiting"){!waiting.reasons.isEmpty}
        check(waiting.events==["ready","closed"] && DuoInvitation.parse(unused.text)==nil,
              "Unused invitations expire and stop waiting")
        check(!host.link.invitation.validTime && host.link.paired && guest.link.paired,
              "Entry code expiry preserves active sessions")
        let resumed=Data("▶ continuar".utf8)
        host.link.send(resumed)
        try await wait("No resumption of exchange"){guest.messages.last==resumed}
        check(host.messages==inbound+[maxPacket] && guest.messages==outbound+[resumed],
              "Maintenance messages do not reach the chat or alter the sequence")
        guest.link.close()
        guest.link.close()
        guest.link.start()
        try await wait("Host did not receive closure"){!host.reasons.isEmpty}
        check(!host.link.paired && !guest.link.paired && host.reasons.count==1 &&
              !host.reasons[0].isEmpty && guest.reasons.isEmpty,
              "Guest closes once and host receives notice")
    }

    static func wrongKey(_ relay:String?) async throws {
        let (host,invitation)=try await room(relay)
        let other=DuoInvitation(room:invitation.room,key:DuoInvitation.make().key,expires:invitation.expires,
                                address:invitation.address,remote:invitation.remote)
        let guest=Probe(host:false,invitation:other)
        defer {host.link.close();guest.link.close()}
        guest.link.start()
        try await wait("A different key must close the link") {
            !host.reasons.isEmpty && !guest.reasons.isEmpty
        }
        check(host.events==["ready","closed"] && guest.events==["closed"] &&
              !host.link.paired && !guest.link.paired && !host.reasons[0].isEmpty && !guest.reasons[0].isEmpty,
              "Key mismatch prevents pairing and message delivery")
    }

    static func run(_ relay:String?) async throws {
        print(relay==nil ? "TCP local" : "Local WebSocket relay")
        try await exchange(relay)
        try await wrongKey(relay)
        let (host,guest)=try await pair(relay)
        defer {host.link.close();guest.link.close()}
        host.link.close()
        try await wait("The guest did not receive the closure"){!guest.reasons.isEmpty}
        check(host.events==["ready","pair"] && guest.events==["pair","closed"] &&
              !host.link.paired && !guest.link.paired,"The guest detects the departure of the host")
    }

    static func main() async throws {
        invitations()
        try await run(nil)
        if CommandLine.arguments.count>1 {
            guard let port=UInt16(CommandLine.arguments[1]),port>=1024 else {exit(2)}
            try await run("ws://127.0.0.1:\(port)/duo")
        }
        print("DuoLink · \(count) checks passed")
    }
}
