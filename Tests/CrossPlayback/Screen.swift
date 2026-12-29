import WebKit
#if os(iOS)
import SwiftUI
#else
import AppKit
#endif
#if !CHECKS || !ACCOUNT_CHECKS || !SOCIAL_CHECKS
#error("Requires the test-only loopback transports")
#endif

typealias JSON=[String:Any]
struct Failure:Error,CustomStringConvertible{
    let description:String
    init(_ description:String){self.description=description}
}
struct Snapshot:Decodable{
    let time:Double,ready:Bool,frames:Int,paired:Bool,holding:Bool,seconds:Double,paused:Bool,rate:Double
    let end:Double,waits:Int,seeking:Bool,state:Int,mode:String,errors:[String],presented:Int
    let mediaTime:Double
    let part:String,countdown:String,follow:Bool
    var running:Bool{ready && paired && holding && !paused && !seeking && state>=3 && frames>0}
}
#if os(macOS)
final class TestWindow:NSWindow{
    override var isVisible:Bool{true}
    override var occlusionState:NSWindow.OcclusionState{.visible}
}
#endif

@MainActor final class Screen:NSObject,WKNavigationDelegate,WKScriptMessageHandler,WKScriptMessageHandlerWithReply{
    let suite="neko.cross."+UUID().uuidString
    let page:WKWebView
    let room:DuoRoom
    let transport:TogetherTransport
    let account:NekoAccount
    let accountURL:URL
    let defaults:UserDefaults
    let dir:URL,storage:URL
    let profile:JSON
    var own="",issues=[String](),loaded=false,created=false
    var actions=[String]()
    let address:URL
    #if os(macOS)
    let window:TestWindow
    #endif
    init(dir:URL,api:String,web:String){
        self.dir=dir
        storage=FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defaults=UserDefaults(suiteName:suite)!
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback=[]
        #if os(iOS)
        config.allowsInlineMediaPlayback=true
        let tag="phone"
        #else
        let tag="mac"
        let frame=NSRect(x:-9000,y:-9000,width:980,height:620)
        window=TestWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        #endif
        address=URL(string:"http://127.0.0.1:\(web)/?\(tag)")!
        profile=["name":tag,"avatar":1,"color":2]
        page=WKWebView(frame:.zero,configuration:config)
        room=ProcessInfo.processInfo.environment["NEKO_CROSS_RELAY"]=="managed" ?
            DuoRoom() : DuoRoom(testRelay:"ws://127.0.0.1:\(api)/v1/duo")
        transport=TogetherTransport(room:room,endpoint:URL(string:"http://127.0.0.1:\(api)/v1/social")!)
        accountURL=URL(string:"http://127.0.0.1:\(api)/v1/account")!
        account=NekoAccount(defaults:defaults,url:accountURL,directory:storage,service:suite)
        super.init()
        #if os(macOS)
        window.ignoresMouseEvents=true
        window.isExcludedFromWindowsMenu=true
        window.isRestorable=false
        window.alphaValue=0
        window.contentView=page
        NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
        #endif
        page.navigationDelegate=self
        let controller=page.configuration.userContentController
        controller.add(self,name:"playback")
        controller.addScriptMessageHandler(self,contentWorld:.page,name:"nekoAccount")
        room.display={ [weak self] in self?.deliver($0) }
        transport.peerChanged={ [weak self] in self?.deliver(["kind":"peer","id":$0 ?? ""]) }
    }
    func deliver(_ data:JSON){
        page.callAsyncJavaScript("await window.nekoDuo(event)",arguments:["event":data],in:nil,in:.page){ [weak self] result in
            if case .failure(let error)=result{self?.issues.append(String(describing:error))}
        }
    }
    func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        let url=action.request.url
        let local=url?.scheme=="http" && url?.host==address.host && url?.port==address.port
        if !local && url?.scheme != "about" {issues.append("External navigation");decisionHandler(.cancel)}
        else {decisionHandler(.allow)}
    }
    func webView(_ view:WKWebView,didFinish navigation:WKNavigation!){loaded=true}
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame,let data=message.body as? JSON,let action=data["action"] as? String else{return}
        if action=="playbackBusy"{return}
        #if os(macOS)
        if action=="tvPulse",let packet=data["value"] as? JSON,packet["id"] as? String=="physical",
           let value=packet["sample"] as? JSON,value["tv"] as? Bool==true {
            room.input("pulse",value)
            return
        }
        #endif
        guard let value=data["value"] as? JSON,["pulse","duoAction"].contains(action)else{issues.append("Unexpected "+action);return}
        if action=="duoAction"{actions.append(value["type"] as? String ?? "?")}
        room.input(action,value)
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,
                               replyHandler:@escaping (Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,let data=message.body as? JSON,let body=data["body"] as? JSON,
              data["action"] as? String=="social",let op=body["op"] as? String else{replyHandler(["ok":true],nil);return}
        if op=="localRead"{replyHandler(["ok":true,"rows":[]],nil);return}
        Task{ @MainActor in
            do{replyHandler(try await self.social(op,body),nil)}
            catch{self.issues.append(String(describing:error));replyHandler(nil,"Social operation failed")}
        }
    }
    @discardableResult func auth(_ action:String,_ fields:JSON=[:])async throws->JSON{
        var input=fields;input["identity"]=profile;input["action"]=action
        let r=await account.handle(input,profile:"main",current:{true})
        guard r["ok"] as? Bool==true else{throw Failure(action+" "+(r["code"] as? String ?? "error"))}
        if action=="create"{created=true}
        return r
    }
    @discardableResult func social(_ op:String,_ fields:JSON=[:])async throws->JSON{
        guard let keys=try account.duoCredentials(profile:"main")else{throw Failure("No credentials")}
        var req=fields;req["op"]=op
        let closingMarker = op=="marker" && room.phase == .idle
        let r=await transport.request(req,keys:keys,profile:profile,current:{true})
        // Either client can close the server-side write window first. Only a
        // confirmed peer exit can explain a rejected final flush. Preserve the
        // real response and let the host verify the server bookmark afterwards.
        #if os(macOS)
        let localExit="mac-exit",peerExit="phone-exit"
        #else
        let localExit="phone-exit",peerExit="mac-exit"
        #endif
        if closingMarker, r["error"] as? String=="forbidden",
           let peer=fields["peer"] as? String, !peer.isEmpty,read(peerExit)==peer {
            try put("late-marker")
            return r
        }
        guard r["ok"] as? Bool==true else{throw Failure(op+" "+(r["error"] as? String ?? "error"))}
        if op=="end" {try put(localExit,own)}
        if let me=r["me"] as? JSON{own=me["id"] as? String ?? ""}
        return r
    }
    func load()async throws{
        page.load(URLRequest(url:address))
        for _ in 0..<160 where !loaded{try await sleep(50)}
        guard loaded else{throw Failure("WKWebView did not load")}
        _=try await snapshot()
    }
    func snapshot()async throws->(Snapshot,String){
        if !issues.isEmpty{throw Failure(issues.joined(separator:" "))}
        guard let json=try await page.evaluateJavaScript("inspectPlayback()") as? String else{throw Failure("No media snapshot")}
        let snap=try JSONDecoder().decode(Snapshot.self,from:Data(json.utf8))
        if !snap.errors.isEmpty{throw Failure(snap.errors.joined(separator:" "))}
        return (snap,json)
    }
    func eval(_ cmd:String)async throws{
        _=try await page.callAsyncJavaScript(cmd,arguments:[:],in:nil,contentWorld:.page)
    }
    func frame(_ file:URL)async throws{
        guard let png=try await page.evaluateJavaScript("captureFrame()") as? String,
              let bytes=Data(base64Encoded:png),bytes.count>1000 else{throw Failure("Missing video pixels")}
        try bytes.write(to:file,options:.atomic)
    }
    func sleep(_ ms:Int)async throws{try await Task.sleep(for:.milliseconds(ms))}
    func put(_ name:String,_ text:String="1")throws{
        try Data(text.utf8).write(to:dir.appendingPathComponent(name),options:.atomic)
    }
    func read(_ name:String)->String?{try? String(contentsOf:dir.appendingPathComponent(name),encoding:.utf8)}
    func take(_ name:String)async throws->String{
        for _ in 0..<400{
            if let error=read("error"){throw Failure("Peer: "+error)}
            if let text=read(name){
                try FileManager.default.removeItem(at:dir.appendingPathComponent(name))
                return text
            }
            try await sleep(40)
        }
        throw Failure("Timeout waiting for "+name)
    }
    func cleanup()async throws{
        room.display=nil;transport.peerChanged=nil
        room.leave();transport.reset()
        page.configuration.userContentController.removeScriptMessageHandler(forName:"playback")
        page.configuration.userContentController.removeScriptMessageHandler(forName:"nekoAccount",contentWorld:.page)
        defer{
            try? account.forget("main")
            defaults.removePersistentDomain(forName:suite)
            try? FileManager.default.removeItem(at:storage)
        }
        if created{try await auth("erase",["confirm":true,"all":true])}
    }
}

#if os(iOS)
extension Screen{
    func watch()async throws{
        try await load()
        try put("ready")
        let kind=try await take("kind")
        if kind=="household"{
            try await auth("addMember",["key":try await take("key")])
        }else{
            try await auth("create")
            try await social("request",["code":try await take("code")])
        }
        try await social("state")
        try put("registered",own)
        _=try await take("invite")
        let state=try await social("state")
        guard let letter=(state["inbox"] as? [JSON])?.first,let id=letter["id"] as? String else{throw Failure("No invitation")}
        try await social("accept",["id":id])
        for _ in 0..<1350{
            if read("stop") != nil {return}
            if let op=read("operation"){
                try FileManager.default.removeItem(at:dir.appendingPathComponent("operation"))
                if op=="react"{room.react(.heart)}
                else if op=="fire"{room.react(.fire)}
                else if op=="frame"{try await frame(dir.appendingPathComponent("frame.png"))}
                else if op=="progress"{
                    try await verifySavedEpisode()
                    if let json=try await page.evaluateJavaScript("inspectProgress()") as? String{
                        try put("history",json)
                    }
                }else{try await eval("exercise('\(op)')")}
            }
            let (_,json)=try await snapshot()
            try put("snapshot",json)
            try await sleep(65)
        }
        throw Failure("Host did not finish")
    }
}
private struct Browser:UIViewRepresentable{
    let page:WKWebView
    func makeUIView(context:Context)->WKWebView{page}
    func updateUIView(_ view:WKWebView,context:Context){}
}
@main @MainActor struct Phone:App{
    let client:Screen
    init(){
        let args=CommandLine.arguments
        client=Screen(dir:URL.documentsDirectory.appending(path:"test"),api:args[1],web:args[2])
    }
    var body:some Scene{
        WindowGroup{
            Browser(page:client.page).task{
                do{try await client.watch()}
                catch{try? client.put("error",String(describing:error))}
                do{try await client.cleanup()}
                catch{try? client.put("error",String(describing:error))}
                try? client.put("closed")
            }
        }
    }
}
#endif
