#if !CHECKS
import SwiftUI
import CryptoKit

func handsetText(_ es:String,_ en:String)->String {NekoLanguage.isEnglish ? en:es}

@MainActor final class Handset:ObservableObject {
    @Published private(set) var state:RemoteState?
    @Published var expanded=false
    @Published var notice=""
    @Published private(set) var invitation:URL?
    @Published private(set) var guestName=""
    @Published private(set) var guestPresent=false
    @Published private(set) var hosting=false
    @Published private(set) var privateRoom=false
    @Published private(set) var connected=false
    private weak var browser:Browser?
    private let owner=RemoteWire(),visitor=RemoteWire()
    private let device=UUID()
    private var profile=""
    @Published private(set) var picks=[RemotePick]()
    private var lastPublished=false
    private func availability(){
        let present=state != nil || hosting
        guard present != lastPublished,let browser,browser.ready else{return}
        lastPublished=present
        browser.view.callAsyncJavaScript("globalThis.nekoHandsetActive=enabled",
            arguments:["enabled":present],in:nil,in:browser.world,completionHandler:nil)
    }
    private func insert(_ pick:RemotePick)->Bool {
        guard pick.valid,hosting else{return false}
        if picks.contains(where:{$0.id==pick.id}) {return true}
        guard picks.count<6 else{return false}
        picks.append(pick)
        return true
    }
    func enqueue(_ pick:RemotePick)async->Bool {
        guard pick.valid else{return false}
        if hosting{return insert(pick)}
        return await withCheckedContinuation { continuation in
            submit(.enqueue,pick:pick){ok in continuation.resume(returning:ok)}
        }
    }
    func details(_ pick:RemotePick){
        guard pick.valid,let browser,!browser.watching else{return}
        expanded=false
        browser.view.callAsyncJavaScript("globalThis.nekoOpenQueued?.(item)",
            arguments:["item":["title":pick.title,"source":pick.source,"slug":pick.slug]],in:nil,in:browser.world,completionHandler:nil)
    }
    func discard(_ item:RemotePick){
        if hosting{picks.removeAll{$0.id==item.id}}else{submit(.dequeue,pick:item)}
    }
    private var active:RemoteState?
    private let knock=RemoteWire()
    private var guestKey:RemoteInvitation?
    private var proposed:RemoteKey?
    private var listenersUntil=Date.distantPast
    private var waitingLink:URL?
    private var visiting=false
    private var accepted:UUID?
    private var requested:UUID?
    private var pending=[UUID:(Bool)->Void]()
    private var last=Date.distantPast
    private var lastSent=Date.distantPast
    private var lastGreeting=Date.distantPast
    private var lastInvite=Date.distantPast
    @Published private var localMessages=[RemoteLine]()
    var conversation:[RemoteLine]{localMessages}
    func tellGuest(_ text:String){
        guard guestPresent,!text.isEmpty else{return}
        localMessages.append(RemoteLine(id:UUID().uuidString,name:"Neko",text:String(text.prefix(240)),mine:true,sticker:nil))
        localMessages=Array(localMessages.suffix(8));broadcast(force:true)
    }
    private var lastSticker:(String,Date,Bool)?
    private var monitor:Task<Void,Never>?
    private var cancelNotice:Task<Void,Never>?
    private var resumeOpen=false
    @Published var showHelp=false
    var operate:((RemotePacket)async->Bool)?
    var didChange:((RemoteState?)->Void)?
    var latest:RemoteState?{active}
    var paired:Bool{owner.address != nil}
    var isVisitor:Bool{visiting}
    deinit{monitor?.cancel();cancelNotice?.cancel()}

    func attach(_ b:Browser) {
        browser=b;b.handset=self
        b.remoteChange={ [weak self] in self?.bind() }
        knock.joined={ [weak self] in
            guard let self,self.visiting,self.state==nil,let key=self.guestKey else{return}
            self.knock.send(RemotePacket(action:.hello,sender:self.device,publicKey:key.publicKey,
                text:String((self.browser?.libraryName ?? "Neko").prefix(32))))
        }
        knock.received={ [weak self] p in
            guard let self,self.hosting,self.invitation != nil,self.requested==nil,p.action == .hello,
                  let data=p.publicKey,let proposal=try? self.guestKey?.pair(with:data) else{return}
            self.proposed=proposal
            self.requested=p.sender
            self.guestName=String((p.text ?? "Neko").prefix(32))
            if self.guestName.isEmpty {self.guestName="Neko"}
        }
        for wire in [owner,visitor] {
            wire.joined={ [weak self,weak wire] in
                guard let self,let wire else{return}
                if self.hosting {
                    if wire === self.owner {self.discover()}
                    self.broadcast(force:true)
                }
                else {self.hello(wire)}
            }
            wire.disconnected={ [weak self,weak wire] in
                guard let self,wire === self.client else{return}
                self.connected=false
            }
            wire.received={ [weak self,weak wire] p in
                guard let self,let wire,p.sender != self.device else{return}
                self.receive(p,wire)
            }
        }
        bind()
    }
    private var client:RemoteWire {visiting ? visitor:owner}
    private func bind(){
        guard let browser else{return}
        let key=browser.ready ? browser.socialKeys.map{RemoteKey($0.agreement)}:nil
        let id=browser.ready ? browser.libraryProfile:""
        if profile != id || owner.address != key?.mailbox {
            finish();revoke();reset();owner.close()
            profile=id
        }
        if let key {owner.connect(key)}
        if browser.ready,let link=waitingLink {waitingLink=nil;open(link)}
    }
    func foreground(){
        if !hosting {
            if let state,Date().timeIntervalSince(last)>4 {connected=false;didChange?(state)}
            hello(client)
        }
    }
    private func reset(){
        connected=false;state=nil;expanded=false;resumeOpen=false;showHelp=false
        notice="";didChange?(nil);availability()
        let callbacks=pending;pending.removeAll()
        for f in callbacks.values {f(false)}
    }
    private func keepTime(){
        if monitor != nil{return}
        monitor=Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for:.seconds(1))
                guard let self,!Task.isCancelled else{return}
                let now=Date()
                if self.invitation != nil && now.timeIntervalSince(self.lastInvite)>120 {self.revoke()}
                if self.visiting && self.state==nil && now.timeIntervalSince(self.lastInvite)>125 {self.revoke()}
                if self.state != nil {
                    if now.timeIntervalSince(self.lastGreeting)>30 {self.hello(self.client)}
                    let lag=now.timeIntervalSince(self.last)
                    if lag>5 && now.timeIntervalSince(self.lastGreeting)>2 {self.connected=false;self.hello(self.client)}
                    if lag>17 {self.reset();if self.visiting {self.revoke()}}
                }
                if self.active==nil && self.state==nil && !self.visiting && self.invitation==nil {self.monitor=nil;return}
            }
        }
    }
    private func hello(_ channel:RemoteWire) {
        lastGreeting=Date()
        channel.send(RemotePacket(action:.hello,sender:device,text:channel === visitor ? String((browser?.libraryName ?? "Neko").prefix(32)):nil))
    }
    private func discover(){
        owner.send(RemotePacket(action:.discover,sender:device))
    }
    func offer(_ value:RemoteState){
        guard value.valid, !visiting else{return}
        if !hosting {reset();hosting=true;keepTime();discover()}
        if value.room != privateRoom {
            privateRoom=value.room
            if privateRoom {revoke()}
        }
        var value=value
        availability();value.picks=picks
        value.canChat=value.room || guestPresent
        if !value.room {value.messages=localMessages}
        let changed=value != active
        active=value
        if changed || Date().timeIntervalSince(lastSent)>2.0 {broadcast()}
    }
    private func broadcast(force:Bool=false){
        guard let active else{return}
        let now=Date()
        if !force && now.timeIntervalSince(lastSent)<0.35 {return}
        lastSent=now
        if listenersUntil>now {
            owner.send(RemotePacket(action:.state,sender:device,session:active.session,state:active))
        }
        if accepted != nil {
            var filtered=active.visitor
            filtered.messages=localMessages.map{var line=$0;line.mine = !line.mine;return line}
            visitor.send(RemotePacket(action:.state,sender:device,session:active.session,state:filtered))
        }
    }
    func finish(){
        guard let active else{return}
        let bye=RemotePacket(action:.done,sender:device,session:active.session)
        owner.send(bye);visitor.send(bye)
        self.active=nil;hosting=false;privateRoom=false;localMessages=[];lastSticker=nil;picks=[];availability();expanded=false
        revoke()
    }
    func invite(){
        guard hosting,!privateRoom,active?.canSave==true else{return}
        revoke()
        let invite=RemoteInvitation()
        let code=invite.publicKey.withUnsafeBytes{$0.map{String(format:"%02x",$0)}.joined()}
        invitation=URL(string:"neko-pocket://controller/"+code)
        lastInvite=Date()
        guestKey=invite
        knock.connect(RemoteKey(SymmetricKey(data:invite.publicKey)))
    }
    func accept(){
        guard let requested,invitation != nil,Date().timeIntervalSince(lastInvite)<120 else{return}
        guard let proposed else{return}
        knock.close();guestKey=nil
        accepted=requested;guestPresent=true;invitation=nil
        visitor.connect(proposed)
    }
    func revoke(){
        knock.close();guestKey=nil;proposed=nil
        if let active,accepted != nil {
            visitor.send(RemotePacket(action:.done,sender:device,session:active.session))
        }
        visitor.close();invitation=nil;accepted=nil;requested=nil;guestName="";guestPresent=false
        localMessages=[];lastSticker=nil
        if visiting {visiting=false;reset();hello(owner)}
    }
    @discardableResult func open(_ url:URL)->Bool {
        guard url.scheme=="neko-pocket",url.host=="controller" else{return false}
        let code=url.lastPathComponent
        if browser?.ready != true {waitingLink=url;return true}
        guard !hosting,browser?.watching==false,code.count==64,
              url.absoluteString=="neko-pocket://controller/"+code,
              code.utf8.allSatisfy({(48...57).contains($0)||(97...102).contains($0)}) else{return true}
        let bytes=Array(code.utf8)
        let seed=Data(stride(from:0,to:64,by:2).compactMap{UInt8(String(decoding:bytes[$0...$0+1],as:UTF8.self),radix:16)})
        guard seed.count==32 else{return true}
        let invite=RemoteInvitation()
        guard let pair=try? invite.pair(with:seed) else{return true}
        reset();revoke();guestKey=invite
        visiting=true;lastInvite=Date();resumeOpen=true;keepTime()
        visitor.connect(pair)
        knock.connect(RemoteKey(SymmetricKey(data:seed)))
        return true
    }
    private func receive(_ packet:RemotePacket,_ wire:RemoteWire) {
        let guest=wire === visitor
        if packet.action == .discover {
            if !guest && !hosting && !visiting {hello(owner)}
            return
        }
        if packet.action == .hello {
            if !guest {listenersUntil=Date().addingTimeInterval(80)}
            guard hosting,!guest || accepted==packet.sender else{return}
            broadcast(force:true)
            return
        }
        if packet.action == .ack,wire === client,let id=packet.reply {
            pending.removeValue(forKey:id)?(packet.ok==true)
            return
        }
        if !hosting {
            guard wire === client else{return}
            if packet.action == .done && state?.session==packet.session {
                reset();if visiting {revoke()}
            } else if packet.action == .state,let value=packet.state,value.valid,value.session==packet.session,
                      value.guest==guest,packet.sent.timeIntervalSince(last)>0 || state==nil {
                if guest {knock.close();guestKey=nil}
                last=packet.sent;connected=true;state=value;keepTime();availability()
                didChange?(value)
                if resumeOpen {expanded=true;resumeOpen=false;showHelp=false}
            }
            return
        }
        guard let active,active.session==packet.session,abs(packet.sent.timeIntervalSinceNow)<5,
              !guest || (packet.sender==accepted && [.play,.pause,.seek,.chat,.react,.away,.enqueue].contains(packet.action)) else{return}
        Task { [weak self,weak wire] in
            guard let self,let wire,self.active?.session==packet.session,!guest || packet.sender==self.accepted else{return}
            let ok=await self.execute(packet,guest)
            wire.send(RemotePacket(action:.ack,sender:self.device,session:packet.session,reply:packet.id,ok:ok))
        }
    }
    private func execute(_ p:RemotePacket,_ guest:Bool) async->Bool {
        guard let active,let operate else{return false}
        if p.action == .enqueue,let pick=p.pick{return insert(pick)}
        if p.action == .dequeue,let pick=p.pick,!guest{discard(pick);return true}
        if (p.action == .chat || p.action == .away) && !active.room {
            guard let visitorID=accepted else{return false}
            let text:String
            if p.action == .away {
                guard await operate(p),self.active?.session==p.session,accepted==visitorID else{return false}
                text=handsetText("Ya vuelvo","Be right back")
            }else{
                guard let message=p.text,!message.isEmpty else{return false}
                text=message
            }
            localMessages.append(RemoteLine(id:p.id.uuidString,name:guest ? guestName:"Neko",text:text,mine:!guest,sticker:nil))
            localMessages=Array(localMessages.suffix(8))
            return true
        }
        if guest && active.room {return false}
        if p.action == .react {
            guard active.canReact,active.room || guestPresent,let text=p.text else{return false}
            let now=Date()
            let hug=lastSticker.map{$0.2 != guest && now.timeIntervalSince($0.1)<1.1} ?? false
            lastSticker=(text,now,guest)
            if hug && !active.room {var both=p;both.text="hug";return await operate(both)}
        }
        return await operate(p)
    }
    func alert(_ text:String){
        cancelNotice?.cancel();notice=text
        cancelNotice=Task { [weak self] in
            do{try await Task.sleep(for:.seconds(3))}catch{return}
            self?.notice=""
        }
    }
    func show(){
        if state != nil || hosting {expanded=true}
        else {resumeOpen=true;showHelp=true;expanded=true;hello(client)}
    }
    func submit(_ op:RemotePacket.Op,text:String?=nil,position:Int?=nil,pick:RemotePick?=nil,completion:((Bool)->Void)?=nil){
        guard let state,connected,pending.count<6,op != .react || state.canReact else{completion?(false);return}
        let packet=RemotePacket(action:op,sender:device,session:state.session,pick:pick,text:text,position:position)
        let callback:(Bool)->Void={ [weak self] ok in
            if !ok {self?.alert(handsetText("No se confirmó la acción","Action not confirmed"))}
            else if op == .pin {self?.alert(handsetText("Escena guardada","Scene saved"))}
            completion?(ok)
        }
        pending[packet.id]=callback
        guard client.send(packet) else{pending.removeValue(forKey:packet.id)?(false);return}
        Task { [weak self] in
            try? await Task.sleep(for:.seconds(5))
            self?.pending.removeValue(forKey:packet.id)?(false)
        }
    }
    func transfer(){
        guard let state,state.canTransfer,let slug=state.slug,let source=state.source,let number=state.number,
              let browser,!browser.watching else{return}
        let profile=self.profile
        let item:[String:Any]=["source":source,"slug":slug,"title":state.title,"number":number,"jumpTime":state.position]
        Task {
            let started=try? await browser.view.callAsyncJavaScript("return await globalThis.nekoReceiveEpisode?.(item)",
                arguments:["item":item],in:nil,contentWorld:browser.world) as? Bool
            if started==true {
                for _ in 0..<120 where profile==self.profile && browser.watching && browser.desk.current?.mode != "media" {
                    try? await Task.sleep(for:.milliseconds(150))
                }
            }
            guard started==true,profile==self.profile,self.state?.session==state.session,
                  browser.watching,browser.desk.current?.mode=="media" else{
                alert(handsetText("El vídeo sigue en la TV","Still playing on the TV"));return
            }
            submit(.transfer)
            expanded=false
        }
    }
    func mika(){
        expanded=false
        browser?.command("mika")
    }
}
#endif
