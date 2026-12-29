#if os(macOS)
import Foundation
import CryptoKit
import Security

/// Local display and session-scoped controls. The TV never joins the account.
@MainActor final class TVBrowser {
    private let root:URL
    private let showTitles:()->Bool
    private let key="/"+UUID().uuidString+"/"
    private var opener:Task<Void,Never>?
    private var listener:TVRelay?
    private weak var fragments:TVRelay?
    private var document=Data()
    private var lastReport=Date.distantPast
    private var generation=0,revision=0
    private var autoplay=true
    private var caption=""
    private var length=0
    private var status="TRANSITIONING"
    private var current=0
    private var seekTarget:Int?
    private var seekRevision=0,acknowledged=0
    private var low=0,high=0
    private(set) var painted=0
    private(set) var displayTime=0.0
    private(set) var width=0
    private(set) var blocked=false
    private(set) var reports=0
    private(set) var displayFrames=0
    private(set) var pageOpened=false
    private(set) var media=""
    private(set) var ahead=0
    private(set) var waiting=true
    var sticker=""
    var stickerID=0
    enum Input:Equatable {
        case play,pause,seek(Int),previous,next,react(String),replay
        case checkIn(id:Int,value:String)
    }
    // The TV only sees the local viewer's current question, never preferences,
    // profile identifiers or the other participants' answers.
    struct CheckIn {
        let id:Int,seconds:Int,phase:String,shared:Bool
        init?(_ raw:Any?) {
            guard let data=raw as? [String:Any],
                  let key=data["id"] as? NSNumber,CFGetTypeID(key) != CFBooleanGetTypeID(),
                  let id=key as? Int,(1...9_007_199_254_740_991).contains(id),
                  let time=data["seconds"] as? NSNumber,CFGetTypeID(time) != CFBooleanGetTypeID(),
                  let seconds=time as? Int,(0...60).contains(seconds),
                  let phase=data["phase"] as? String,phase=="asking" || phase=="paused" else{return nil}
            self.id=id;self.seconds=seconds;self.phase=phase
            shared=data["shared"] as? Bool==true
        }
        var payload:[String:Any] {["id":id,"seconds":seconds,"phase":phase,"shared":shared]}
        func accepts(_ choice:String,id:Int)->Bool {
            guard self.id==id else{return false}
            return phase=="paused" ? ["resume","dismiss"].contains(choice):
                ["here","later","off","pause"].contains(choice)
        }
    }
    var checkIn:CheckIn?
    static let stickers="heart laugh wow cry hug fire kiss blush sleepy nervous cool dizzy".split(separator:" ").map(String.init)
    var onInput:((Input)->Bool)?
    var controls=[String:Any]()
    var offset=0
    private var serial=0,feedback=0
    private var feedbackCode=""
    func notify(_ code:String){feedback+=1;feedbackCode=code}
    var together=false
    var partnerWaiting=false
    var ready:Bool {Date().timeIntervalSince(lastReport)<6}
    init(root:URL,showTitles:@escaping ()->Bool = {UserDefaults.standard.object(forKey:"showNekoTitles") as? Bool != false}){
        self.root=root
        self.showTitles=showTitles
    }
    func open(_ tv:TVRenderer) async throws ->String {
        let file=root.appendingPathComponent("TVReceiver.html")
        var html=try String(contentsOf:file,encoding:.utf8)
        func resource(_ name:String)throws ->String{
            try String(contentsOf:root.appendingPathComponent(name),encoding:.utf8)
        }
        // An interrupted connection must still leave a working, branded screen.
        // The TV receives only the bundled artwork, never any account records.
        let font=root.appendingPathComponent("barlow.woff2")
        let barlow=(try? Data(contentsOf:font)) ?? (try? Data(contentsOf:root.deletingLastPathComponent().appendingPathComponent("Web/assets/barlow.woff2")))
        // Loading the whole tray as individual requests can starve the media
        // connection on TV browsers. Reuse the same artwork for received notes.
        let art=try Self.stickers.map { name in
            try Data(contentsOf:root.appendingPathComponent("duo-"+name+".svg")).base64EncodedString()
        }
        let gallery=String(decoding:try JSONEncoder().encode(art),as:UTF8.self)
        let fields=["{{stickers}}":gallery,"{{session}}":key,"{{language}}":NekoLanguage.current,
                    "{{style}}":try resource("TVRemote.css"),"{{controls}}":try resource("TVRemote.js"),
                    "{{avatars}}":try resource("avatars.js"),"{{font}}":barlow?.base64EncodedString() ?? "",
                    "{{mark}}":try Data(contentsOf:root.appendingPathComponent("mark.svg")).base64EncodedString()]
        for (name,value) in fields {html=html.replacingOccurrences(of:name,with:value)}
        document=Data(html.utf8)
        let relay=try TVRelay(file:file,receiver:tv,page:{[weak self] path in await self?.request(path)})
        listener=relay
        let url=try await relay.open()
        guard let base=URL(string:url),let port=base.port else{throw TVFailure.changed}
        return "http://\(tv.local):\(port)"
    }
    func present(on tv:TVRenderer,address:String) {
        guard let base=URL(string:address),base.scheme=="http",let port=base.port,
              address=="http://"+tv.local+":"+String(port),!pageOpened else{return}
        opener?.cancel()
        opener=Task { [weak self] in
            guard (try? await tv.state()).map({["STOPPED","NO_MEDIA_PRESENT"].contains($0)})==true,
                  self?.pageOpened==false,!Task.isCancelled else{return}
            await TVLaunch.open(tv,address)
        }
    }
    func close(){onInput=nil;controls=[:];checkIn=nil;opener?.cancel();opener=nil;listener?.stop();listener=nil;fragments=nil;media="";caption="";sticker=""}
    func load(_ url:String,title:String,duration:Int,playing:Bool=true,fragments:TVRelay?=nil){
        self.fragments=fragments
        media=url;caption=title;length=duration;autoplay=playing
        serial=0;offset=0;controls=[:];checkIn=nil;feedbackCode=""
        generation+=1;revision+=1;current=0;ahead=0;status="TRANSITIONING";waiting=true
        seekTarget=nil;seekRevision=0;acknowledged=0;low=0;high=0
        displayTime=0;width=0;painted=0;blocked=false;displayFrames=0
    }
    func transport()throws ->(String,TVRenderer.Position){
        guard ready else{throw TVFailure.timedOut}
        if status=="ERROR"{throw TVFailure.unsupported}
        return (status,.init(url:media,second:current,duration:length))
    }
    func canSeek(_ second:Int)->Bool {
        ready && !media.isEmpty && second>=low && second<high && second<length
    }
    // Prefer the decoder's buffered range. A failed or unacknowledged seek
    // falls back to a fresh range in the same playback session.
    func seek(_ second:Int,owner:String,paused:Bool) async throws ->Bool {
        guard canSeek(second),owner==media else{return false}
        autoplay = !paused
        seekTarget=second
        seekRevision+=1;revision+=1
        let ticket=seekRevision
        defer {if ticket==seekRevision {seekTarget=nil}}
        for _ in 0..<26 {
            try await Task.sleep(for:.milliseconds(55))
            guard owner==media,seekRevision==ticket else{throw TVFailure.changed}
            if acknowledged==ticket && abs(displayTime-Double(second))<0.55 && !waiting &&
                status==(paused ? "PAUSED_PLAYBACK":"PLAYING") {return true}
        }
        return false
    }
    func control(_ command:TVRenderer.Action,owner:String)throws{
        guard owner==media else{throw TVFailure.changed}
        switch command {
        case .play:autoplay=true
        case .pause:autoplay=false
        case .stop:close()
        case .seek:throw TVFailure.unsupported
        }
        revision+=1
    }
    // A command travels with the next clock report. A retry can repeat its
    // sequence number, but it cannot repeat a vote, seek or reaction.
    private func apply(_ parts:[Substring]){
        guard parts.count==17,let n=Int(parts[14]),n>0,n<=2147483647,n==serial+1,
              let value=Int(parts[16]) else{return}
        let command:Input
        switch (parts[15],value) {
        case ("play",0):command = .play
        case ("pause",0):command = .pause
        case ("next",0):command = .next
        case ("previous",0):command = .previous
        case ("replay",0):command = .replay
        case ("seek",0..<(length+offset)):command = .seek(value)
        case ("react",Self.stickers.indices):command = .react(Self.stickers[value])
        case let (action,id) where together && action.hasPrefix("checkIn-"):
            let answer=String(action.dropFirst("checkIn-".count))
            guard checkIn?.accepts(answer,id:id)==true else{serial=n;notify("unavailable");return}
            command = .checkIn(id:id,value:answer)
        default:serial=n;notify("unavailable");return
        }
        serial=n
        if onInput?(command) != true {notify("unavailable")}
    }
    private func request(_ path:String) async ->(String,Data)? {
        guard listener != nil else{return nil}
        if path=="/"{pageOpened=true;opener?.cancel();opener=nil;return ("text/html; charset=utf-8",document)}
        guard path.hasPrefix(key) else{return nil}
        let parts=path.dropFirst(key.count).split(separator:"/")
        if parts.count==3,parts[0]=="media",Int(parts[1])==generation,
           let at=Int64(parts[2]),at>=0,let file=fragments {
            let item=await file.fragment(at:at)
            return fragments===file ? item:nil
        }
        guard (parts.count==14 || parts.count==17),parts[0]=="status",let version=Int(parts[1]),
              let ms=Int(parts[6]),(0...86401000).contains(ms),
              let start=Int(parts[7]),let end=Int(parts[8]),start>=0,start<=end,end<=86401,
              let ack=Int(parts[9]),let stamp=Int(parts[10]),let w=Int(parts[11]),(0...8192).contains(w),
              let frames=Int(parts[12]),frames>=0,["0","1"].contains(parts[13]),
              let at=Int(parts[2]),(0...86401).contains(at),let buffer=Int(parts[3]),(0...86401).contains(buffer),
              ["idle","paused","playing","ended","error"].contains(parts[4]),["0","1"].contains(parts[5]) else{return nil}
        lastReport=Date()
        reports+=1
        if version==generation,!media.isEmpty {
            current=min(length,at);ahead=min(length-current,buffer);waiting=parts[5]=="1"
            displayTime=min(Double(length),Double(ms)/1000)
            low=start;high=min(length,end);width=w;displayFrames=frames;blocked=parts[13]=="1"
            if ack==seekRevision {acknowledged=ack}
            if stamp==stickerID {painted=stamp}
            switch parts[4] {
            case "paused":status="PAUSED_PLAYBACK"
            case "playing":status="PLAYING"
            case "ended":status=current>=length-3 ? "STOPPED":"ERROR"
            case "error":status="ERROR"
            default:break
            }
            apply(parts)
        }
        // The setting may have changed since load() or the last room tick.
        let visible=showTitles()
        var panel=controls
        panel["checkIn"]=together ? checkIn?.payload:nil
        if !visible {
            for key in ["title","label","next","previous"] {panel.removeValue(forKey:key)}
        }
        let payload:[String:Any]=["version":generation,"revision":revision,"play":autoplay,"url":media,"fragments":fragments != nil,
            "console":panel,"offset":offset,"remote":onInput != nil,"receipt":serial,"notice":feedback,"message":feedbackCode,
            "jump":seekTarget ?? -1,"seek":seekRevision,
            "title":visible ? caption:"Neko","length":length,"party":together,"waiting":partnerWaiting,
            "art":Self.stickers.firstIndex(of:sticker) ?? -1,
            "sticker":sticker.isEmpty ? "":String(stickerID)]
        guard let data=try? JSONSerialization.data(withJSONObject:payload) else{return nil}
        return ("application/json",data)
    }
}

// A one-shot browser launch for the selected TV. Other TVs can always use
// the address on screen. Never retain a remote-control session or a TV token.
private final class TVLaunch:NSObject,URLSessionTaskDelegate {
    private let host:String
    init(_ host:String){self.host=host}
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void) {
        completionHandler(nil)
    }
    func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,
                    completionHandler:@escaping (URLSession.AuthChallengeDisposition,URLCredential?)->Void) {
        let space=challenge.protectionSpace
        // SmartView uses a vendor CA and device certificate, not a public
        // Internet name. Scope the trust decision to this socket and chain.
        guard space.host==host,space.port==8002,space.authenticationMethod==NSURLAuthenticationMethodServerTrust,
              let trust=space.serverTrust,let chain=SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              chain.count==2,SecCertificateCopySubjectSummary(chain[0]) as String?=="SmartViewSDK",
              SHA256.hash(data:SecCertificateCopyData(chain[1]) as Data).map({String(format:"%02x",$0)}).joined()=="5c09f3b0f9a4c0badfdb58ff6b84303c8087f37acb5a8d1cc4206f420e8c8762",
              SecTrustSetAnchorCertificates(trust,[chain[1]] as CFArray)==errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust,true)==errSecSuccess,
              SecTrustSetPolicies(trust,SecPolicyCreateBasicX509())==errSecSuccess,
              SecTrustEvaluateWithError(trust,nil) else{
            completionHandler(.cancelAuthenticationChallenge,nil);return
        }
        completionHandler(.useCredential,URLCredential(trust:trust))
    }
    static func open(_ tv:TVRenderer,_ address:String) async {
        guard TVRenderer.sameLAN(tv.host)==tv.local,
              let info=URL(string:"http://"+tv.host+":8001/api/v2/"),
              let endpoint=URL(string:"wss://"+tv.host+":8002/api/v2/channels/samsung.remote.control?name=TmVrbw%3D%3D") else{return}
        let config=URLSessionConfiguration.ephemeral
        config.urlCredentialStorage=nil;config.httpCookieStorage=nil;config.urlCache=nil;config.connectionProxyDictionary=[:]
        let session=URLSession(configuration:config,delegate:TVLaunch(tv.host),delegateQueue:nil)
        defer{session.invalidateAndCancel()}
        do {
            let (bytes,res)=try await session.bytes(for:URLRequest(url:info,timeoutInterval:1.8))
            guard (res as? HTTPURLResponse)?.statusCode==200 else{return}
            var data=Data()
            for try await byte in bytes {guard data.count<32768 else{return};data.append(byte)}
            guard let service=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                  service["name"] as? String==tv.name,service["type"] as? String=="Samsung SmartTV",
                  let device=service["device"] as? [String:Any],device["OS"] as? String=="Tizen",
                  device["PowerState"] as? String=="on",!Task.isCancelled else{return}
            let socket=session.webSocketTask(with:endpoint)
            socket.maximumMessageSize=32768
            let expiry=Task {
                do{try await Task.sleep(for:.seconds(44))}catch{return}
                socket.cancel()
            }
            defer{expiry.cancel();socket.cancel(with:.normalClosure,reason:nil)}
            try await withTaskCancellationHandler {
                socket.resume()
                for _ in 0..<8 {
                    let msg=try await socket.receive()
                    let raw:Data
                    switch msg {
                    case .data(let value):raw=value
                    case .string(let value):raw=Data(value.utf8)
                    @unknown default:return
                    }
                    guard let note=try JSONSerialization.jsonObject(with:raw) as? [String:Any],
                          let event=note["event"] as? String,!Task.isCancelled else{return}
                    if event=="ms.channel.unauthorized" || event=="ms.channel.timeOut" {return}
                    guard event=="ms.channel.connect" else{continue}
                    let launch=["action_type":"NATIVE_LAUNCH","appId":"org.tizen.browser","metaTag":address]
                    let params:[String:Any]=["event":"ed.apps.launch","to":"host","data":launch]
                    let body=try JSONSerialization.data(withJSONObject:["method":"ms.channel.emit","params":params])
                    try Task.checkCancellation()
                    try await socket.send(.string(String(decoding:body,as:UTF8.self)))
                    try await Task.sleep(for:.seconds(2))
                    return
                }
            } onCancel:{socket.cancel()}
        }catch{return}
    }
}
#endif
