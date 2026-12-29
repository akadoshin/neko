#if !CHECKS || HANDSET_CHECKS
import Foundation
import CryptoKit

struct RemoteKey {
    let mailbox:String
    private let key:SymmetricKey
    init(_ seed:SymmetricKey) {
        func derive(_ purpose:String)->SymmetricKey {
            HKDF<SHA256>.deriveKey(inputKeyMaterial:seed,info:Data(("Neko.Remote.1/"+purpose).utf8),outputByteCount:32)
        }
        mailbox=derive("address").withUnsafeBytes{$0.map{String(format:"%02x",$0)}.joined()}
        key=derive("packets")
    }
    func seal(_ value:RemotePacket)throws->Data {
        let data=try JSONEncoder().encode(value)
        guard data.count<=16356,let sealed=try AES.GCM.seal(data,using:key).combined else{throw URLError(.dataLengthExceedsMaximum)}
        return sealed
    }
    func open(_ data:Data)throws->RemotePacket {
        guard (29...16384).contains(data.count) else{throw URLError(.badServerResponse)}
        let decoded=try AES.GCM.open(AES.GCM.SealedBox(combined:data),using:key)
        return try JSONDecoder().decode(RemotePacket.self,from:decoded)
    }
}

struct RemoteLine:Codable,Equatable,Identifiable {
    var id:String, name:String, text:String, mine:Bool, sticker:String?
}
struct RemoteState:Codable,Equatable {
    var session:UUID, screen:String, title:String, label:String
    var position:Int, duration:Int, buffer:Int, paused:Bool, waiting:Bool
    var next=false, previous=false, overlay=false, shared=false, voted=false, canVote=false
    var guest=false, room=false, canSave=false, canChat=false
    var slug:String?, source:String?, number:String?, sticker:String?, sequence:Int?
    var messages=[RemoteLine]()
    var valid:Bool {
        (1...86400).contains(duration) && (0...duration).contains(position) && (0...86400).contains(buffer)
        && title.count<=160 && label.count<=160 && screen.count<=160 && messages.count<=12
    }
    var visitor:RemoteState {
        var s=self
        s.canSave=false;s.guest=true;s.slug=nil;s.source=nil;s.number=nil
        s.messages=[];s.room=false;s.canVote=false;s.next=false;s.previous=false
        return s
    }
}
struct RemotePacket:Codable {
    enum Op:String,Codable {case hello,state,done,ack,play,pause,seek,next,previous,react,chat,pin,away,back,transfer,stop,share}
    var action:Op
    var sender:UUID
    var id=UUID()
    var sent=Date()
    var session:UUID?
    var state:RemoteState?
    var reply:UUID?
    var text:String?
    var position:Int?
    var ok:Bool?
    var fresh:Bool {abs(sent.timeIntervalSinceNow)<12 && (text?.count ?? 0)<=240}
}

private final class RemotePolicy:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void){completionHandler(nil)}
}

// The app holds both ends of the protocol. No queued commands after reconnect.
@MainActor final class RemoteWire {
    var received:((RemotePacket)->Void)?
    var joined:(()->Void)?
    var disconnected:(()->Void)?
    private var task:Task<Void,Never>?
    private var ws:URLSessionWebSocketTask?
    private var key:RemoteKey?
    private var ready=false
    private var seen=[UUID]()
    private let session:URLSession
    var address:String?{key?.mailbox}
    init() {
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieStorage=nil
        config.urlCredentialStorage=nil
        config.urlCache=nil
        config.timeoutIntervalForResource=6*3600
        session=URLSession(configuration:config,delegate:RemotePolicy(),delegateQueue:nil)
    }
    deinit{task?.cancel();ws?.cancel();session.invalidateAndCancel()}
    func close(){
        task?.cancel();task=nil
        ws?.cancel(with:.goingAway,reason:nil);ws=nil
        ready=false;key=nil;seen.removeAll()
    }
    func connect(_ key:RemoteKey) {
        if address==key.mailbox && task != nil {return}
        close()
        self.key=key
        #if HANDSET_CHECKS
        let url=URL(string:ProcessInfo.processInfo.environment["NEKO_REMOTE_URL"] ?? "ws://127.0.0.1:8817/v1")!
        #else
        let url=URL(string:"wss://neko-remote.akadoshingames.co/v1")!
        #endif
        var request=URLRequest(url:url)
        request.setValue("Bearer "+key.mailbox,forHTTPHeaderField:"Authorization")
        let session=self.session
        task=Task { [weak self] in
            var backoff=1
            while !Task.isCancelled {
                let socket=session.webSocketTask(with:request)
                socket.maximumMessageSize=16384
                self?.ws=socket
                socket.resume()
                let heartbeat=Task {
                    while !Task.isCancelled {
                        do{try await Task.sleep(for:.seconds(25));socket.sendPing {if $0 != nil {socket.cancel()}}}
                        catch{socket.cancel();return}
                    }
                }
                do {
                    while !Task.isCancelled {
                        let event=try await socket.receive()
                        guard let self,self.ws===socket,!Task.isCancelled else{break}
                        switch event {
                        case .string("ready"),.string("peer"):
                            backoff=1;self.ready=true;self.joined?()
                        case .data(let data):
                            guard let p=try? key.open(data),p.fresh,!self.seen.contains(p.id) else{continue}
                            if self.seen.count>=512{self.seen.removeFirst(128)}
                            self.seen.append(p.id)
                            self.received?(p)
                        default:break
                        }
                    }
                }catch{}
                heartbeat.cancel()
                socket.cancel(with:.goingAway,reason:nil)
                guard self?.ws===socket,!Task.isCancelled else{return}
                self?.ready=false;self?.disconnected?()
                try? await Task.sleep(for:.seconds(backoff))
                backoff=min(25,backoff*2)
            }
        }
    }
    @discardableResult func send(_ value:RemotePacket)->Bool {
        guard ready,let ws,let data=try? key?.seal(value) else{return false}
        ws.send(.data(data)){[weak ws] error in if error != nil {ws?.cancel()}}
        return true
    }
}
#endif
