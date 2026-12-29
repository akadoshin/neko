#if os(macOS)
import Foundation

/// Optional local display for receivers whose built-in player cannot composite
/// stickers. The TV can only report its clock. It never joins the account.
@MainActor final class TVBrowser {
    private let root:URL
    private let key="/"+UUID().uuidString+"/"
    private var listener:TVRelay?
    private var document=Data()
    private var lastReport=Date.distantPast
    private var generation=0,revision=0
    private var autoplay=true
    private var caption=""
    private var length=0
    private var status="TRANSITIONING"
    private var current=0
    private(set) var media=""
    private(set) var ahead=0
    private(set) var waiting=true
    var sticker=""
    var stickerID=0
    var together=false
    var partnerWaiting=false
    var ready:Bool {Date().timeIntervalSince(lastReport)<6}
    init(root:URL){self.root=root}
    func open(_ tv:TVRenderer) async throws ->String {
        let file=root.appendingPathComponent("TVReceiver.html")
        let html=try String(contentsOf:file,encoding:.utf8)
        document=Data(html.replacingOccurrences(of:"{{session}}",with:key)
                          .replacingOccurrences(of:"{{language}}",with:NekoLanguage.current).utf8)
        let relay=try TVRelay(file:file,receiver:tv,page:{[weak self] path in await self?.request(path)})
        listener=relay
        let url=try await relay.open()
        guard let base=URL(string:url),let port=base.port else{throw TVFailure.changed}
        return "http://\(tv.local):\(port)"
    }
    func close(){listener?.stop();listener=nil;media="";caption="";sticker=""}
    func load(_ url:String,title:String,duration:Int,playing:Bool=true){
        media=url;caption=title;length=duration;autoplay=playing
        generation+=1;revision+=1;current=0;ahead=0;status="TRANSITIONING";waiting=true
    }
    func transport()throws ->(String,TVRenderer.Position){
        guard ready else{throw TVFailure.timedOut}
        if status=="ERROR"{throw TVFailure.unsupported}
        return (status,.init(url:media,second:current,duration:length))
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
    private func request(_ path:String)->(String,Data)? {
        guard listener != nil else{return nil}
        if path=="/"{return ("text/html; charset=utf-8",document)}
        guard path.hasPrefix(key) else{return nil}
        let parts=path.dropFirst(key.count).split(separator:"/")
        if parts.count==2,parts[0]=="sticker",!sticker.isEmpty,parts[1]==String(stickerID),
           sticker.utf8.allSatisfy({(97...122).contains($0)}),sticker.count<16,
           let data=try? Data(contentsOf:root.appendingPathComponent("duo-"+sticker+".svg")){
            return ("image/svg+xml",data)
        }
        guard parts.count==6,parts[0]=="status",let version=Int(parts[1]),
              let at=Int(parts[2]),(0...86401).contains(at),let buffer=Int(parts[3]),(0...86401).contains(buffer),
              ["idle","paused","playing","ended","error"].contains(parts[4]),["0","1"].contains(parts[5]) else{return nil}
        lastReport=Date()
        if version==generation,!media.isEmpty {
            current=min(length,at);ahead=min(length-current,buffer);waiting=parts[5]=="1"
            switch parts[4] {
            case "paused":status="PAUSED_PLAYBACK"
            case "playing":status="PLAYING"
            case "ended":status=current>=length-3 ? "STOPPED":"ERROR"
            case "error":status="ERROR"
            default:break
            }
        }
        let payload:[String:Any]=["version":generation,"revision":revision,"play":autoplay,"url":media,
            "title":caption,"length":length,"party":together,"waiting":partnerWaiting,
            "sticker":sticker.isEmpty ? "":String(stickerID)]
        guard let data=try? JSONSerialization.data(withJSONObject:payload) else{return nil}
        return ("application/json",data)
    }
}
#endif
