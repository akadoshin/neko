import Foundation

private let port = UInt16(ProcessInfo.processInfo.environment["NEKO_ACCOUNT_TEST_PORT"] ?? "") ?? 8753
private let deployed = CommandLine.arguments.contains("--deployed")
private let root = deployed ? "https://neko-api.akadoshingames.co" : "http://127.0.0.1:\(port)"

private typealias Obj=[String:Any]
private struct Failure:Error,CustomStringConvertible{
    let description:String
    init(_ text:String){description=text}
}
@MainActor private final class Client{
    let suite="neko.social.qa."+UUID().uuidString
    let defaults:UserDefaults
    let account:NekoAccount
    let room:DuoRoom
    let transport:TogetherTransport
    let name:String
    let avatar:Int
    let folder:URL
    var own:String=""
    var broadcasts=0
    var profile:Obj{["name":name,"avatar":avatar,"color":1]}
    init(_ name:String,avatar:Int=2){
        self.name=name
        self.avatar=avatar
        defaults=UserDefaults(suiteName:suite)!
        folder=FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        account=NekoAccount(defaults:defaults,url:URL(string:root+"/v1/account")!,directory:folder,service:suite)
        room=deployed ? DuoRoom() : DuoRoom(testRelay:"ws://127.0.0.1:\(port)/v1/duo")
        transport=TogetherTransport(room:room,endpoint:URL(string:root+"/v1/social")!)
        room.publishInvite={ [weak self] value in if value != nil { self?.broadcasts+=1 } }
    }
    @discardableResult func auth(_ action:String,_ fields:Obj=[:]) async throws -> Obj {
        var request=fields;request["identity"]=profile;request["action"]=action
        let result=await account.handle(request,profile:"main",current:{true})
        guard result["ok"] as? Bool==true else{throw Failure(action+" "+(result["code"] as? String ?? "error"))}
        return result
    }
    @discardableResult func api(_ op:String,_ fields:Obj=[:],expect:String?=nil)async throws->Obj{
        guard let keys=try account.duoCredentials(profile:"main")else{throw Failure("Missing keys")}
        var req=fields;req["op"]=op
        let r=await transport.request(req,keys:keys,profile:profile,current:{true})
        let e=r["error"] as? String
        guard e==expect,expect != nil || r["ok"] as? Bool==true else{throw Failure(op+" "+(e ?? "error"))}
        if let me=r["me"] as? Obj { own=me["id"] as? String ?? "" }
        return r
    }
    func close(){
        room.leave();transport.reset()
        try? account.forget("main")
        defaults.removePersistentDomain(forName:suite)
        try? FileManager.default.removeItem(at:folder)
    }
}
@main @MainActor private struct QA {
    static func main() async { await QA().run() }
    func log(_ s:String){print(s)}
    func check(_ value:Bool,_ label:String)throws {
        guard value else{throw Failure(label)}
        log("OK "+label)
    }
    func until(_ title:String,attempts:Int=300,_ good:()->Bool) async throws{
        for _ in 0..<attempts {if good(){break};try await Task.sleep(for:.milliseconds(30))}
        try check(good(),title)
    }
    func sharedScreen() throws {
        let suite="neko.sofa.qa."+UUID().uuidString
        let defaults=UserDefaults(suiteName:suite)!
        defer{defaults.removePersistentDomain(forName:suite)}
        let profiles=ProfileStore(defaults)
        try profiles.change(#"{"action":"create","active":"main","name":"Test guest"}"#)
        let guest=profiles.id
        let key=profiles.key("shelfUnified")
        func switchTo(_ id:String) throws {
            try profiles.change("{\"action\":\"switch\",\"active\":\"\(profiles.id)\",\"id\":\"\(id)\"}")
        }
        func pending()->[Obj] {
            profiles.sofa(["op":"localRead"])["rows"] as? [Obj] ?? []
        }
        try switchTo("main")
        let id=UUID().uuidString
        let record:Obj=["recordId":id,"item":["source":"jk","slug":"night","number":"4","title":"Night"],"intervals":[[1,24]]]
        let req:Obj=["op":"localStore","profile":guest,"receipt":record]
        defaults.set(Data(#"{"remember":false}"#.utf8),forKey:key)
        _=profiles.sofa(req)
        try switchTo(guest)
        try check(pending().isEmpty,"An opted-out guest receives no progress")
        defaults.removeObject(forKey:key)
        try switchTo("main")
        for _ in 0..<2 {try check(profiles.sofa(req)["ok"] as? Bool==true,"Receipt saved to the guest queue")}
        try check(pending().isEmpty,"The host cannot read guest receipts")
        try switchTo(guest)
        try check(pending().count==1,"A replayed receipt is merged on the same screen")
        _=profiles.sofa(["op":"localAck","ids":[id]])
        try check(pending().isEmpty,"Acknowledged receipts do not replay")
    }
    func run()async{
        let a=Client("Sky"),b=Client("Moon",avatar:23),c=Client("Cloud",avatar:8)
        var created=[Client]()
        var issue=false
        defer{for viewer in [a,b,c]{viewer.close()}}
        do{
            try sharedScreen()
            try await a.auth("create");created.append(a)
            guard let code=try await a.auth("reveal")["key"] as? String else{throw Failure("Missing temporary recovery key")}
            try await b.auth("addMember",["key":code])
            try await c.auth("create");created.append(c)
            try await a.api("state");try await b.api("state");try await c.api("state")
            let roster=try await a.api("state")["contacts"] as? [Obj] ?? []
            try check(roster.count==1 && roster.first?["id"] as? String==b.own && roster.first?["household"] as? Bool==true,"2 accounts, 3 profiles, only siblings appear")
            try check(roster.first?["avatar"] as? Int==b.avatar,"Household contact keeps their chosen avatar")
            guard let owner=try await a.api("state")["me"] as? Obj,let stable=owner["friendCode"] as? String,
                  let handle=try await a.api("friendLink",["code":stable,"color":7])["handle"] as? String else{throw Failure("Sharing handle")}
            let preview=try await c.api("friendPreview",["code":handle])
            try check(preview["avatar"] as? Int==a.avatar && preview["color"] as? Int==1 && preview["name"] as? String==a.name,
                "Shared portrait comes from the current native profile")
            let pending=try await a.api("state")["requests"] as? [Obj]
            try check(pending?.isEmpty==true,"Reviewing an invitation never sends a request")
            guard let card=try await a.api("code")["code"] as? String,let png=SocialQR.process(["value":card])["src"] as? String else{throw Failure("QR generation")}
            let base=String(png.dropFirst("data:image/png;base64,".count))
            try check(SocialQR.process(["image":base])["value"] as? String==card,"Real QR round trip")
            try await c.api("request",["code":card])
            try await b.api("request",["code":card],expect:"invalid_code")
            try await c.api("approve",["peer":a.own],expect:"forbidden")
            let approval=try await a.api("approve",["peer":c.own])
            try check((approval["contacts"] as? [Obj])?.count==2,"Single-use code and mutual approval")
            let friend=(approval["contacts"] as? [Obj])?.first { $0["id"] as? String==c.own }
            try check(friend?["avatar"] as? Int==c.avatar,"Friend avatar travels between independent accounts")
            let item:Obj=["source":"jk","slug":"night","title":"Night","number":"5"]
            let first=try await a.api("add",["peer":c.own,"item":item])
            guard let key=(first["items"] as? [Obj])?.first?["key"] as? String else{throw Failure("Missing item key")}
            try await b.api("list",["peer":c.own],expect:"forbidden")
            try await c.api("vote",["peer":a.own,"key":key,"value":true])
            let list=try await a.api("vote",["peer":c.own,"key":key,"value":true])
            try check((list["items"] as? [Obj])?.first?["match"] as? Bool==true,"Private list, mutual vote, unrelated profile denied")
            try await directed(a,b,c,"Household")
            try await directed(c,a,b,"Other account")
            try await crossed(a,b,"Household")
            try await crossed(c,a,"Other account")
            try await declined(a,b)
            try await a.api("block",["peer":c.own])
            try await c.api("list",["peer":a.own],expect:"forbidden")
            log("OK Revoked access")
        }catch{issue=true;log("FAIL "+String(describing:error))}
        for client in created{
            do{try await client.auth("erase",["confirm":true,"all":true]);log("OK Deleted "+client.name+" account")}
            catch{log("FAIL Cleanup "+client.name);issue=true}
        }
        if issue {exit(1)}
    }
    func declined(_ host:Client,_ guest:Client)async throws{
        let contacts=try await host.api("state")["contacts"] as? [Obj] ?? []
        guard let key=contacts.first(where:{$0["id"] as? String==guest.own})?["publicKey"] as? String else{throw Failure("Missing contact key")}
        let offer=try await host.api("invite",["peer":guest.own,"publicKey":key])
        guard let id=offer["id"] as? String,let version=offer["version"] else{throw Failure("Missing invite id")}
        let snapshot=try await host.api("state",["version":version])
        try check(snapshot["unchanged"] as? Bool==true && host.room.phase == .waiting && host.room.delivery == .sent,
                  "An unchanged mailbox keeps the host waiting")
        try await guest.api("dismiss",["id":id])
        try await host.api("state",["version":version])
        try await until("Declined invitations release the waiting room",attempts:700){host.room.phase == .idle}
    }
    func crossed(_ a:Client,_ b:Client,_ ref:String)async throws{
        func invitation(_ sender:Client,_ peer:Client)async throws -> Obj{
            let people=try await sender.api("state")["contacts"] as? [Obj] ?? []
            guard let key=people.first(where:{$0["id"] as? String==peer.own})?["publicKey"] as? String else{throw Failure("Missing contact key")}
            return ["peer":peer.own,"publicKey":key]
        }
        let ab=try await invitation(a,b),ba=try await invitation(b,a)
        async let forward=a.api("invite",ab)
        async let reverse=b.api("invite",ba)
        let results=try await [forward,reverse]
        try check(results.filter{$0["merged"] as? Bool==true}.count==1,ref+" crossed invitations claim one room")
        try check(results.allSatisfy{$0["box"]==nil && $0["publicKey"]==nil && $0["peerKey"]==nil},
                  ref+" native-only reciprocal invitation")
        try await until(ref+" reciprocal pairing"){a.room.phase == .paired && b.room.phase == .paired}
        try check(a.room.host != b.room.host && a.broadcasts==0 && b.broadcasts==0,ref+" exactly one private host")
        for client in [a,b]{
            try check(!client.room.active && client.room.offer==nil && client.room.countdown==0,ref+" no video on invite")
            let state=try await client.api("state")
            try check((state["inbox"] as? [Obj])?.isEmpty==true && (state["sent"] as? [Obj])?.isEmpty==true,
                      ref+" no stale letters")
        }
        b.room.chat("Ready")
        try await until(ref+" chat before choosing a title"){a.room.messages.contains(where:{$0.text=="Ready"})}
        b.room.leave()
        try await until(ref+" reciprocal room closes"){a.room.phase == .idle}
    }
    func directed(_ a:Client,_ b:Client,_ outsider:Client,_ ref:String)async throws{
        let contacts=try await a.api("state")["contacts"] as? [Obj] ?? []
        guard let target=contacts.first(where:{$0["id"] as? String==b.own}),let pub=target["publicKey"] as? String else{throw Failure("Missing key")}
        let result=try await a.api("invite",["peer":b.own,"publicKey":pub])
        let packet=try await b.api("state")["inbox"] as? [Obj] ?? []
        let theirs=try await outsider.api("state")["inbox"] as? [Obj] ?? []
        guard let id=result["id"] as? String else{throw Failure("Missing id")}
        try check(a.broadcasts==0 && packet.count==1 && theirs.isEmpty && packet.first?["box"]==nil && packet.first?["id"] as? String==id,ref+" directed delivery")
        let opened=try await b.api("accept",["id":id])
        try check(opened["box"]==nil && opened["from"] as? String==a.own,ref+" native decryption")
        try await until(ref+" WebSocket pairing"){a.room.phase == .paired && b.room.phase == .paired}
        let stamp=Int64(Date().timeIntervalSince1970*1000)
        let item=["source":"jk","slug":"night","number":"5","title":"Night"]
        try await a.api("marker",["peer":b.own,"item":item,"seconds":55,"at":stamp])
        let seen=try await b.api("state")["contacts"] as? [Obj]
        let marker=seen?.first(where:{$0["id"] as? String==a.own})?["marker"] as? Obj
        try check(marker?["seconds"] as? Int==55,ref+" shared marker")
        let status=try await a.api("state")
        if let v=status["version"]{try await a.api("state",["version":v])}
        a.room.chat("Hi, "+ref)
        b.room.react(.kiss)
        try await until(ref+" chat and reaction"){a.room.messages.contains(where:{$0.reaction == .kiss}) && b.room.messages.contains(where:{$0.text=="Hi, "+ref})}
        a.room.leave()
        try await until(ref+" close"){b.room.phase == .idle}
    }
}
