import Foundation
import CryptoKit

struct DuoInvitation:Codable {
    let room:String
    let key:Data
    let expires:Int
    var address:String
    var remote:Bool
    private static let prefix="NEKO-DUO-1."
    static func make(address:String="",remote:Bool=false)->Self {
        let key=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0)}
        return Self(room:UUID().uuidString.lowercased().replacingOccurrences(of:"-",with:""),key:key,
                    expires:Int(Date().timeIntervalSince1970)+600,address:address,remote:remote)
    }
    var validTime:Bool {
        let now=Int(Date().timeIntervalSince1970)
        return expires>now && expires<=now+660
    }
    var text:String {
        guard let data=try? JSONEncoder().encode(self) else{return ""}
        return Self.prefix+data.base64EncodedString()
    }
    private static let linkPrefix="neko-pocket://room/"
    // Keep the relay protocol and older pasted invitations unchanged. The link
    // is delivered directly between apps, never through the public website.
    static func link(_ invitation:String)->String {
        guard invitation.hasPrefix(prefix) else{return ""}
        let payload=String(invitation.dropFirst(prefix.count))
        return linkPrefix+payload.replacingOccurrences(of:"+",with:"-")
            .replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
    @MainActor static func parse(_ str:String)->Self? {
        var code=str.trimmingCharacters(in:.whitespacesAndNewlines)
        if code.hasPrefix(linkPrefix){
            guard code.utf8.count<=1800 else{return nil}
            let payload=String(code.dropFirst(linkPrefix.count))
            guard payload.range(of:"^[A-Za-z0-9_-]+$",options:.regularExpression) != nil else{return nil}
            code=prefix+payload.replacingOccurrences(of:"-",with:"+").replacingOccurrences(of:"_",with:"/") +
                String(repeating:"=",count:(4-payload.utf8.count%4)%4)
        }
        guard code.utf8.count<=1800,code.hasPrefix(prefix),
              let bytes=Data(base64Encoded:String(code.dropFirst(prefix.count))),
              let v=try? JSONDecoder().decode(Self.self,from:bytes),v.validTime,v.key.count==32,
              v.room.range(of:"^[0-9a-f]{32}$",options:.regularExpression) != nil,v.room.utf8.count==32,
              v.address.utf8.count<=400 else{return nil}
        if v.remote {guard DuoRelay.valid(v.address) else{return nil}}
        else {
            guard DuoLocal.endpoint(v.address) != nil else{return nil}
            #if !CHECKS
            guard !v.address.hasPrefix("127.") else{return nil}
            #endif
        }
        return v
    }
}

// Route the connection using the address and identifier. The key appears
// only in the invitation the user shares privately.
@MainActor final class DuoLink {
    private let local=DuoLocal()
    private let relay=DuoRelay()
    private let challenge=UUID()
    private var partner:UUID?
    private var tx:UInt64=0,rx:UInt64=0
    private var opened=false,closed=false
    private var timeout:Task<Void,Never>?
    private var lastReceived=ProcessInfo.processInfo.systemUptime
    private(set) var invitation:DuoInvitation
    private(set) var paired=false
    let host:Bool
    var onReady:((String)->Void)?
    var onPair:(()->Void)?
    var onMessage:((Data)->Void)?
    var onClose:((String)->Void)?
    private struct Frame:Codable {
        let from:UUID
        let to:UUID?
        let content:Data?
    }
    init(host:Bool,invitation:DuoInvitation) {
        self.host=host
        self.invitation=invitation
    }
    deinit {timeout?.cancel()}
    func start(){
        guard !opened,!closed else{return}
        opened=true
        let listener:(String,Data?)->Void={ [weak self] event,value in self?.process(event,value) }
        timeout=Task { @MainActor [weak self] in
            while !Task.isCancelled {
                do{try await Task.sleep(for:.seconds(2))}catch{return}
                guard let self,!self.closed else{return}
                let silence=ProcessInfo.processInfo.systemUptime-self.lastReceived
                if !self.paired && !self.invitation.validTime {self.end(NekoLanguage.text("This invitation expired. Create another room."));return}
                if self.paired {
                    if silence>16 {self.end(NekoLanguage.text("Connection lost. Create a new invitation."));return}
                    self.send(nil)
                } else if (self.tx>0 || !self.host) && silence>18 {
                    self.end(NekoLanguage.text("No response. Check your network or request another invitation."));return
                }
            }
        }
        if invitation.remote {
            relay.onEvent=listener
            relay.connect(invitation.address,room:invitation.room)
        }else{
            local.onEvent=listener
            if host {local.host()} else {local.join(invitation.address)}
        }
    }
    func close(){
        guard !closed else{return}
        closed=true
        paired=false
        timeout?.cancel()
        local.onEvent=nil
        relay.onEvent=nil
        local.close()
        relay.close()
    }
    private func end(_ reason:String){
        guard !closed else{return}
        close()
        onClose?(reason)
    }
    private func process(_ event:String,_ data:Data?){
        guard !closed else{return}
        switch event {
        case "address":
            guard host,let data,let s=String(data:data,encoding:.utf8) else{return}
            invitation.address=s
            guard DuoInvitation.parse(invitation.text) != nil else{end(NekoLanguage.text("No compatible local network found."));return}
            onReady?(invitation.text)
        case "waiting":if host {onReady?(invitation.text)} else {end(NekoLanguage.text("This room is no longer available. Ask for a new invitation."))}
        case "connected":
            guard invitation.validTime,tx==0 else{end(NekoLanguage.text("Invitation expired."));return}
            lastReceived=ProcessInfo.processInfo.systemUptime
            send(nil)
        case "data":
            guard let data,receive(data) else{end(NekoLanguage.text("Couldn't verify the other person. Create another invitation."));return}
        case "closed":end(NekoLanguage.text("The other person disconnected. The room is closed."))
        case "error":end(invitation.remote ? NekoLanguage.text("Couldn't connect to the relay. Check its address and your invitation.") : NekoLanguage.text("Couldn't connect. Check your local network and permissions in Settings."))
        default:break
        }
    }
    private func context(_ sender:Bool,_ seq:UInt64)->Data {
        Data("neko.duo.1/\(invitation.room)/\(sender ? 1:0)/\(seq)".utf8)
    }
    func send(_ payload:Data?){
        guard opened,!closed,payload==nil || paired,(payload?.count ?? 0)<=6000 else{return}
        let frame=Frame(from:challenge,to:partner,content:payload)
        do{
            let encoder=JSONEncoder()
            encoder.outputFormatting=[.withoutEscapingSlashes]
            let encrypted=try ChaChaPoly.seal(encoder.encode(frame),using:SymmetricKey(data:invitation.key),authenticating:context(host,tx))
            tx+=1
            if invitation.remote {relay.send(encrypted.combined)} else {local.send(encrypted.combined)}
        }catch{end(NekoLanguage.text("Couldn't secure the message."))}
    }
    private func receive(_ data:Data)->Bool {
        guard data.count<=12288,let box=try? ChaChaPoly.SealedBox(combined:data),
              let opened=try? ChaChaPoly.open(box,using:SymmetricKey(data:invitation.key),authenticating:context(!host,rx)),
              let frame=try? JSONDecoder().decode(Frame.self,from:opened),frame.from != challenge else{return false}
        lastReceived=ProcessInfo.processInfo.systemUptime
        rx+=1
        guard let partner else{
            guard frame.to==nil,frame.content==nil else{return false}
            self.partner=frame.from
            send(nil)
            return true
        }
        guard partner==frame.from,frame.to==challenge else{return false}
        if !paired {
            guard frame.content==nil,invitation.validTime else{return false}
            paired=true
            onPair?()
        }else if let payload=frame.content {
            guard payload.count<=6000 else{return false}
            onMessage?(payload)
        }
        return true
    }
}
