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
    @Published private(set) var connected=false
    private weak var browser:Browser?
    private let owner=RemoteWire(),visitor=RemoteWire()
    private let device=UUID()
    private var profile=""
    private var active:RemoteState?
    private var offering=false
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
    var operate:((RemotePacket)async->Bool)?
    var didChange:((RemoteState?)->Void)?
    var latest:RemoteState?{active}
    var paired:Bool{owner.address != nil}
    var isVisitor:Bool{visiting}
    deinit{monitor?.cancel();cancelNotice?.cancel()}

    func attach(_ b:Browser) {
        browser=b
        b.remoteChange={ [weak self] in self?.bind() }
        for wire in [owner,visitor] {
            wire.joined={ [weak self,weak wire] in
                guard let self,let wire else{return}
                if self.hosting {self.broadcast(force:true)}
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
    }
    func foreground(){
        if !hosting {hello(client)}
    }
    private func reset(){
        connected=false;state=nil;expanded=false;resumeOpen=false
        notice="";didChange?(nil)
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
    func offer(_ value:RemoteState){
        guard value.valid, !visiting else{return}
        if !hosting {reset();hosting=true;keepTime()}
        var value=value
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
        owner.send(RemotePacket(action:.state,sender:device,session:active.session,state:active))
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
        self.active=nil;hosting=false;localMessages=[];lastSticker=nil
        revoke()
    }
    func invite(){
        guard hosting,active?.canSave==true else{return}
        revoke()
        let secret=SymmetricKey(size:.bits256)
        let code=secret.withUnsafeBytes{$0.map{String(format:"%02x",$0)}.joined()}
        invitation=URL(string:"neko-pocket://controller/"+code)
        lastInvite=Date()
        visitor.connect(RemoteKey(secret))
    }
    func accept(){
        guard let requested,invitation != nil,Date().timeIntervalSince(lastInvite)<120 else{return}
        accepted=requested;guestPresent=true;invitation=nil;broadcast(force:true)
    }
    func revoke(){
        visitor.close();invitation=nil;accepted=nil;requested=nil;guestName="";guestPresent=false
        localMessages=[]
        if visiting {visiting=false;reset();hello(owner)}
    }
    @discardableResult func open(_ url:URL)->Bool {
        guard url.scheme=="neko-pocket",url.host=="controller" else{return false}
        let code=url.lastPathComponent
        guard !hosting,browser?.watching==false,code.count==64,
              url.absoluteString=="neko-pocket://controller/"+code,
              code.utf8.allSatisfy({(48...57).contains($0)||(97...102).contains($0)}) else{return true}
        let bytes=Array(code.utf8)
        let seed=Data(stride(from:0,to:64,by:2).compactMap{UInt8(String(decoding:bytes[$0...$0+1],as:UTF8.self),radix:16)})
        guard seed.count==32 else{return true}
        reset();revoke()
        visiting=true;lastInvite=Date();resumeOpen=true;keepTime()
        visitor.connect(RemoteKey(SymmetricKey(data:seed)))
        return true
    }
    private func receive(_ packet:RemotePacket,_ wire:RemoteWire) {
        let guest=wire === visitor
        if packet.action == .hello {
            guard hosting else{return}
            if guest {
                if accepted==nil,invitation != nil,requested==nil {
                    requested=packet.sender
                    guestName=String((packet.text ?? "Neko").prefix(32))
                    if guestName.isEmpty {guestName="Neko"}
                }
                guard accepted==packet.sender else{return}
            }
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
                last=packet.sent;connected=true;state=value;keepTime()
                didChange?(value)
                if resumeOpen {expanded=true;resumeOpen=false}
            }
            return
        }
        guard let active,active.session==packet.session,abs(packet.sent.timeIntervalSinceNow)<5,
              !guest || (packet.sender==accepted && [.play,.pause,.seek,.chat,.react,.away].contains(packet.action)) else{return}
        Task { [weak self,weak wire] in
            guard let self,let wire,self.active?.session==packet.session,!guest || packet.sender==self.accepted else{return}
            let ok=await self.execute(packet,guest)
            wire.send(RemotePacket(action:.ack,sender:self.device,session:packet.session,reply:packet.id,ok:ok))
        }
    }
    private func execute(_ p:RemotePacket,_ guest:Bool) async->Bool {
        guard let active,let operate else{return false}
        if p.action == .chat && (guest || !active.room) {
            guard accepted != nil,let text=p.text,!text.isEmpty else{return false}
            localMessages.append(RemoteLine(id:p.id.uuidString,name:guest ? guestName:"Neko",text:text,mine:!guest,sticker:nil))
            localMessages=Array(localMessages.suffix(8))
            return true
        }
        if p.action == .react,let text=p.text {
            if guest && active.room {return false}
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
        else {resumeOpen=true;hello(client)}
    }
    func submit(_ op:RemotePacket.Op,text:String?=nil,position:Int?=nil,completion:((Bool)->Void)?=nil){
        guard let state,connected,pending.count<6 else{completion?(false);return}
        let packet=RemotePacket(action:op,sender:device,session:state.session,text:text,position:position)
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
        guard let state,!state.guest,!state.shared,let slug=state.slug,let source=state.source,let number=state.number,
              let browser,!browser.watching else{return}
        let profile=self.profile
        let item:[String:Any]=["source":source,"slug":slug,"title":state.title,"number":number,"jumpTime":state.position]
        Task {
            let started=try? await browser.view.callAsyncJavaScript("return await globalThis.nekoReceiveEpisode?.(item)",
                arguments:["item":item],in:nil,contentWorld:browser.world) as? Bool
            guard started==true,profile==self.profile,self.state?.session==state.session,browser.watching else{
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
