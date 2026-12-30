#if !CHECKS || HOUSEHOLD_CHECKS
import Foundation
import Combine

private final class InvitePolicy:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void) {
        completionHandler(nil)
    }
}

@MainActor final class DuoHousehold {
    private struct Letter:Codable {
        let id:String
        let code:String
        let sender:String
        let name:String
        // Older announcements can still be reviewed, never merged automatically.
        let sentAt:TimeInterval?
    }
    private struct Record:Decodable {
        let id:String?
        let expiresAt:Int?
        let box:Data?
    }
    private let session:URLSession
    private weak var room:DuoRoom?
    private let display:([String:Any])->Void
    private let name:()->String
    private var keys:DuoCredentials?
    private var visible=true
    private var dismissed:String?
    private(set) var incoming:String?
    private var outgoing:String?
    private var changes:AnyCancellable?
    private var listener:Task<Void,Never>?
    private var expiry:Task<Void,Never>?
    private var write:Task<Void,Never>?
    private var stream:URLSessionWebSocketTask?
    private var relay=DuoRoom.managedAddress

    init(room:DuoRoom,name:@escaping ()->String,display:@escaping ([String:Any])->Void) {
        self.room=room
        self.name=name
        self.display=display
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieStorage=nil
        config.urlCache=nil
        config.urlCredentialStorage=nil
        session=URLSession(configuration:config,delegate:InvitePolicy(),delegateQueue:nil)
        room.publishInvite={ [weak self] code in self?.publish(code) }
        room.refreshHousehold={ [weak self] in self?.listen() }
        changes=room.$phase.removeDuplicates().sink { [weak self] phase in
            if phase != .idle,let id=self?.incoming {self?.dismiss(id)}
        }
    }
    #if HOUSEHOLD_CHECKS
    func useLocalRelay(_ address:String) {relay=address}
    #endif
    deinit {
        expiry?.cancel()
        listener?.cancel()
        session.invalidateAndCancel()
    }

    func bind(_ credentials:DuoCredentials?) {
        if keys?.address != credentials?.address {
            publish(nil)
            dismissed=nil
        }
        stopListening()
        keys=credentials
        listen()
    }
    func foreground(_ active:Bool) {
        guard active != visible else{return}
        visible=active
        if active {listen()} else {stopListening()}
    }
    func dismiss(_ id:String) {
        guard incoming==id else{return}
        dismissed=id
        clear()
    }
    private func clear() {
        expiry?.cancel()
        expiry=nil
        guard incoming != nil else{return}
        incoming=nil
        room?.householdInvite(nil)
        display(["kind":"invite","id":""])
    }
    private func stopListening() {
        listener?.cancel()
        listener=nil
        stream?.cancel(with:.goingAway,reason:nil)
        stream=nil
        clear()
    }
    private func request(_ keys:DuoCredentials,streaming:Bool=false)->URLRequest {
        let endpoint=streaming ? relay : relay.replacingOccurrences(of:"ws",with:"http",options:.anchored)
        var request=URLRequest(url:URL(string:endpoint+"/invite")!,cachePolicy:.reloadIgnoringLocalCacheData,
                               timeoutInterval:streaming ? 3600:10)
        request.setValue("Bearer "+keys.bearer,forHTTPHeaderField:"Authorization")
        return request
    }

    private func listen() {
        guard visible,let keys,listener==nil else{return}
        let session=self.session
        let subscribe=request(keys,streaming:true)
        let fetch=request(keys)
        listener=Task { [weak self] in
            var delay=6
            while !Task.isCancelled {
                let ws=session.webSocketTask(with:subscribe)
                ws.maximumMessageSize=10_240
                self?.stream=ws
                ws.resume()
                let heartbeat=Task {
                    do {
                        while !Task.isCancelled {
                            try await Task.sleep(for:.seconds(50))
                            ws.sendPing {error in if error != nil {ws.cancel(with:.goingAway,reason:nil)}}
                        }
                    }catch {ws.cancel(with:.goingAway,reason:nil)}
                }
                do {
                    while !Task.isCancelled {
                        let packet=try await ws.receive()
                        guard !Task.isCancelled,case let .string(json)=packet else{break}
                        self?.receive(Data(json.utf8),keys)
                        delay=6
                    }
                } catch {}
                heartbeat.cancel()
                ws.cancel(with:.goingAway,reason:nil)
                if Task.isCancelled {return}
                self?.stream=nil
                // A proxy may allow HTTPS but not a WebSocket upgrade.
                if let (data,response)=try? await session.data(for:fetch),!Task.isCancelled,
                   let http=response as? HTTPURLResponse {
                    if http.statusCode==200 {self?.receive(data,keys)}
                    if [401,403,404].contains(http.statusCode) {
                        self?.clear()
                        self?.listener=nil
                        return
                    }
                }
                try? await Task.sleep(for:.seconds(delay+Int.random(in:0...3)))
                delay=min(60,delay*2)
            }
        }
    }
    private func invitation(_ data:Data,_ keys:DuoCredentials) -> (letter:Letter,expires:Int)? {
        guard self.keys?.address==keys.address,data.count<=10_240,
              let record=try? JSONDecoder().decode(Record.self,from:data),
              let id=record.id,id != dismissed,id != outgoing,id.utf8.count==32,
              let end=record.expiresAt,let box=record.box,
              let plain=try? keys.open(box),let letter=try? JSONDecoder().decode(Letter.self,from:plain),
              letter.sender != keys.address,letter.sender.utf8.count==43,letter.id==id,
              let invite=DuoInvitation.parse(letter.code),invite.remote,invite.address==relay,
              end>Int(Date().timeIntervalSince1970)
        else {return nil}
        return (letter,min(end,invite.expires))
    }
    private func receive(_ data:Data,_ keys:DuoCredentials) {
        guard let room,room.phase == .idle,let pending=invitation(data,keys) else {clear();return}
        let letter=pending.letter,id=letter.id
        let remaining=max(0,pending.expires-Int(Date().timeIntervalSince1970))
        if incoming==id {return}
        clear()
        room.householdInvite(letter.code,from:letter.name,sentAt:letter.sentAt)
        guard room.hasHouseholdInvite else{return}
        incoming=id
        display(["kind":"invite","name":room.invitingProfile,"id":id])
        expiry=Task { [weak self] in
            do {try await Task.sleep(for:.seconds(remaining))}catch{return}
            self?.clear()
        }
    }

    private func publish(_ code:String?) {
        guard let keys else{return}
        if let previous=outgoing {
            outgoing=nil
            send(["id":previous],keys,method:"DELETE")
        }
        guard let code,let invite=DuoInvitation.parse(code),invite.remote,invite.address==relay else{return}
        let id=UUID().uuidString.lowercased().replacingOccurrences(of:"-",with:"")
        let letter=Letter(id:id,code:code,sender:keys.address,name:String(name().prefix(40)),
                          sentAt:Date().timeIntervalSince1970)
        guard let plain=try? JSONEncoder().encode(letter),let box=try? keys.seal(plain) else{return}
        outgoing=id
        send(["id":id,"box":box.base64EncodedString()],keys,method:"PUT")
    }
    // Only the first room owns the household slot. The losing device may
    // join it only for two fresh, explicit invites to this same household.
    // An older, dismissed or same-profile invite never starts a connection.
    private func mergeConcurrentInvite(_ id:String,keys:DuoCredentials,started:TimeInterval) async {
        guard outgoing==id,visible,room?.phase == .waiting else{return}
        let latest=try? await session.data(for:request(keys))
        guard outgoing==id,self.keys?.address==keys.address,
              let room,room.phase == .waiting,room.host else{return}
        outgoing=nil
        let now=Date().timeIntervalSince1970
        guard visible,room.automatic,
              let (data,response)=latest,(response as? HTTPURLResponse)?.statusCode==200,
              let pending=invitation(data,keys),
              DuoRoom.concurrentInvite(sentAt:pending.letter.sentAt,started:started,now:now)
        else {
            room.householdStatus=NekoLanguage.isEnglish
                ? "Another invitation is active. You can still share your link."
                : "Ya hay otra invitación activa. Puedes compartir tu enlace."
            return
        }
        room.leave()
        room.householdInvite(pending.letter.code,from:pending.letter.name)
        room.acceptHousehold()
    }
    // Serialize withdrawals behind any in-flight publication. Deletes carry
    // their original ID and credentials even after a device switches profiles.
    private func send(_ body:[String:String],_ keys:DuoCredentials,method:String) {
        let session=self.session
        var request=request(keys)
        request.httpMethod=method
        if method=="PUT" {request.setValue(keys.address,forHTTPHeaderField:"X-Neko-Invite-From")}
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody=try? JSONEncoder().encode(body)
        let previous=write
        let started=Date().timeIntervalSince1970
        write=Task { [weak self] in
            await previous?.value
            var status=0
            for attempt in 0...1 {
                if method=="PUT" && self?.outgoing != body["id"] {return}
                if let (_,response)=try? await session.data(for:request) {
                    status=(response as? HTTPURLResponse)?.statusCode ?? 0
                    if (200...499).contains(status) {break}
                }
                if attempt==0 {try? await Task.sleep(for:.seconds(1))}
            }
            guard method=="PUT",self?.outgoing==body["id"] else{return}
            let en=NekoLanguage.isEnglish
            if status==200 {
                self?.room?.householdStatus=en ? "Invitation sent to the other profiles on this account." : "Invitación enviada a los demás perfiles de esta cuenta."
            } else if status==409,let id=body["id"] {
                await self?.mergeConcurrentInvite(id,keys:keys,started:started)
            } else {
                self?.room?.householdStatus=en ? "Couldn’t send the invitation. Share your code instead." : "No se pudo enviar la invitación. Puedes compartir tu código."
            }
        }
    }
}

#if !CHECKS
extension Browser {
    func attachHousehold(_ room:DuoRoom) {
        guard onHouseholdChange==nil else{return}
        let social=TogetherTransport(room:room)
        social.open={ [weak self] in self?.onDuo?("duo",nil) }
        social.peerChanged={ [weak self] peer in self?.duoEvent(["kind":"peer","id":peer ?? ""]) }
        together=social
        let mailbox=DuoHousehold(room:room,name:{[weak self] in
            guard let self else{return ""}
            return self.account.householdName(profile:self.libraryProfile) ?? self.libraryName
        }) { [weak self] event in
            self?.duoEvent(event)
        }
        onHouseholdVisibility={mailbox.foreground($0)}
        currentInvitation={mailbox.incoming==$0 && !$0.isEmpty}
        onHouseholdDismiss={mailbox.dismiss($0)}
        onHouseholdChange={ [weak self] in
            guard let self else{return}
            let next=self.ready ? try? self.account.duoCredentials(profile:self.libraryProfile):nil
            if self.socialKeys?.address != next?.address {social.reset()}
            self.socialKeys=next
            mailbox.bind(next)
        }
        onHouseholdChange?()
    }
}
#endif
#endif
