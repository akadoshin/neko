import Foundation

private typealias Reply=[String:Any]
private struct Problem: Error, CustomStringConvertible {
    let description:String
    init(_ text:String){description=text}
}

@MainActor private final class Installation {
    let label:String,service:String,root:URL,defaults:UserDefaults,account:NekoAccount,profiles:ProfileStore
    var owner=false
    init(_ label:String) {
        self.label=label
        service="local.neko.pair."+UUID().uuidString
        defaults=UserDefaults(suiteName:service)!
        root=FileManager.default.temporaryDirectory.appendingPathComponent(service)
        let port=UInt16(ProcessInfo.processInfo.environment["NEKO_ACCOUNT_TEST_PORT"] ?? "") ?? 8753
        let endpoint=URL(string:"http://127.0.0.1:\(port)/v1/account")!
        account=NekoAccount(defaults:defaults,url:endpoint,directory:root,service:service)
        profiles=ProfileStore(defaults)
    }
    @discardableResult func call(_ action:String,_ input:Reply=[:],profile:String="main",error:String?=nil)async throws->Reply {
        var fields=input
        fields["action"]=action
        if fields["identity"]==nil {fields["identity"]=["name":label,"avatar":2,"color":3]}
        if fields.removeValue(forKey:"legacy") != nil {fields["identity"]=nil}
        let result=await account.handle(fields,profile:profile,current:{true})
        guard result["ok"] as? Bool == (error==nil),error==nil || result["code"] as? String==error else{
            let status=result["ok"] as? Bool==true ? "success":result["code"] as? String ?? "unknown"
            throw Problem("\(label) \(action) unexpected \(status)")
        }
        if action=="create"{owner=true}
        if action=="erase"{owner=false}
        let data=try JSONSerialization.data(withJSONObject:result)
        guard result["key"]==nil,result["ticket"]==nil,result["box"]==nil,result["commit"]==nil,
              result["publicKey"]==nil,data.range(of:Data("neko1-".utf8))==nil else{throw Problem("Private material in UI reply")}
        return result
    }
    func clean()async throws {
        defer{
            defaults.removePersistentDomain(forName:service)
            try? FileManager.default.removeItem(at:root)
        }
        try await call("pairCancel")
        if owner{ try await call("erase",["confirm":true,"all":true]) }
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("profile.") && key.hasSuffix(".account.v1"){
            try account.forget(String(key.dropFirst("profile.".count).dropLast(".account.v1".count)))
        }
    }
}

@main @MainActor private struct PairChecks {
    static func check(_ condition:Bool,_ title:String)throws{
        guard condition else{throw Problem(title)}
        print("PASS "+title)
    }
    static func pair(_ new:Installation,_ old:Installation)async throws->String {
        let first=try await new.call("pairStart")
        guard let code=first["code"] as? String,code.count==8,let expiry=first["expiresAt"] as? Int else{throw Problem("Invalid start")}
        let remaining=expiry-Int(Date().timeIntervalSince1970*1000)
        try check(remaining>0 && remaining<=300_100,"One-time code expires within five minutes")
        let waiting=try await new.call("pairPoll")
        try check(waiting["pairState"] as? String=="waiting","Waiting for a trusted device")
        let display=code.prefix(4)+"-"+code.suffix(4)
        try await old.call("pairJoin",["code":display.lowercased()])
        let receiver=try await new.call("pairPoll")
        let sender=try await old.call("pairPoll")
        guard let digits=sender["digits"] as? String else{throw Problem("Missing confirmation digits")}
        try check(digits.count==6 && receiver["digits"] as? String==digits &&
                  sender["pairState"] as? String=="checking","Both devices derived the same six verification digits")
        return digits
    }
    static func approve(_ new:Installation,_ old:Installation)async throws->[Reply] {
        let digits=try await pair(new,old)
        try await new.call("pairSelect",["memberID":"main"],error:"choose")
        try await old.call("pairApprove",["confirm":true,"digits":digits])
        try await old.call("pairApprove",["confirm":true,"digits":digits],error:"pairExpired")
        let response=try await new.call("pairPoll")
        guard response["pairState"] as? String=="choose",let members=response["members"] as? [Reply] else{
            throw Problem("Expected profile selection")
        }
        try check(try await new.call("status")["linked"] as? Bool==false,"Selection is explicit")
        return members
    }

    static func run(_ a:Installation,_ b:Installation,_ c:Installation)async throws{
        if CommandLine.arguments.contains("--expiry"){
            let code=try await b.call("pairStart")["code"] as! String
            try await Task.sleep(for:.seconds(301))
            try await b.call("pairPoll",error:"pairExpired")
            try await a.call("create")
            try await a.call("pairJoin",["code":code],error:"pairExpired")
            try check(true,"Expired code is rejected on both devices")
            return
        }
        try await a.call("create")
        let sibling:Reply=["name":"Sky","avatar":19,"color":6]
        let result=try await a.call("addMember",["source":"main","identity":sibling],profile:"sibling")
        guard let id=result["memberID"] as? String,id != "main" else{throw Problem("Missing sibling")}
        try await a.call("pull",profile:"sibling")
        try await a.call("push",["revision":0,"data":["format":"neko-account-1","test":"only Sky"]],profile:"sibling")
        try await a.call("accept",["revision":1],profile:"sibling")
        try await b.call("pairJoin",["code":"ABCDEFGH"],error:"missing")
        try await a.call("pairStart",error:"busy")
        let digits=try await pair(b,a)
        try await a.call("pairApprove",["confirm":true,"digits":digits=="000000" ? "000001":"000000"],error:"pairMismatch")
        try await b.call("pairPoll",error:"pairExpired")
        try check(true,"Mismatched digits cancel both ends")
        try await b.call("pairStart")
        try await b.call("pairCancel")
        try await b.call("pairPoll",error:"pairExpired")
        try await a.call("pairJoin",["code":"https://example.com"],error:"pairExpired")
        let members=try await approve(b,a)
        try check(members.count==2,"Only the approved receiver can read the profile directory")
        try await b.call("pairSelect",["memberID":"unknown"],error:"choose")
        let selected=try await b.call("pairSelect",["memberID":id])
        guard let remote=selected["member"] as? Reply else{throw Problem("Missing selected member")}
        b.profiles.adoptIfAutomatic(identity:remote)
        try check(b.profiles.activeName=="Sky" && selected["memberID"] as? String==id,"Adopt selected profile on an untouched installation")
        try check(b.profiles.activeIdentity["avatar"] as? Int==19 && b.profiles.activeIdentity["color"] as? Int==6,
                  "The paired device adopts the full avatar and its custom color")
        let incoming=try await b.call("pull")["remote"] as? Reply
        try check(incoming?["test"] as? String=="only Sky","Verified and decrypted only the chosen library")
        try await b.call("pairSelect",["memberID":"main"],error:"pairExpired")
        let unchanged=try await b.account.importMembers(profiles:b.profiles,memberIDs:[],current:{true})
        try check(unchanged["added"] as? Int==0,"An empty selection never imports everyone")
        let imported=try await b.account.importMembers(profiles:b.profiles,memberIDs:["main"],current:{true})
        try check(imported["added"] as? Int==1,"Selective import only on explicit request")
        do{
            _=try await b.account.importMembers(profiles:b.profiles,memberIDs:[id,id],current:{true})
            throw Problem("Duplicate selection was accepted")
        }catch AccountFailure.invalid{}
        _=try await approve(c,a)
        try await a.call("erase",["confirm":true,"all":true])
        try await c.call("pairSelect",["memberID":id],error:"revoked")
        try check(try await c.call("status")["linked"] as? Bool==false,"Revocation before profile choice prevents linking")
        try await a.call("create",["legacy":true])
        let legacy=try await approve(c,a)
        try check(legacy.count==1 && legacy[0]["id"] as? String=="main","Legacy account gets a single main member")
        try await c.call("pairSelect",["memberID":"main"])
        try check(try await c.call("status")["linked"] as? Bool==true,"Legacy member linked")
    }

    // Two isolated keychains behind the browser integration tests. Only the
    // production native account layer talks to the loopback Worker.
    static func serve(_ devices:[Installation]) async throws {
        while let line=readLine(){
            guard let body=try JSONSerialization.jsonObject(with:Data(line.utf8)) as? Reply,
                  let index=body["device"] as? Int,devices.indices.contains(index),
                  var fields=body["message"] as? Reply,let action=fields["action"] as? String else{throw Problem("Invalid bridge input")}
            let device=devices[index],profiles=device.profiles,account=device.account
            fields["identity"]=profiles.activeIdentity
            var result:Reply
            if action=="social",let request=fields["body"] as? Reply,request["op"] as? String=="qr" {
                result=SocialQR.process(request)
            } else if action=="importMembers" {
                result=try await account.importMembers(profiles:profiles,memberIDs:fields["memberIDs"] as? [String],current:{true})
            } else if action=="createMember" {
                result=try await account.createMember(fields,profiles:profiles,current:{true})
            } else if action=="persist" {
                device.defaults.set(fields["value"],forKey:"library")
                result=["ok":true]
            } else if action=="book" {
                result=["ok":true]
            } else {
                result=await account.handle(fields,profile:profiles.id,current:{true})
            }
            if result["ok"] as? Bool==true {
                if action=="create" {device.owner=true}
                if let member=result["member"] as? Reply {profiles.adoptIfAutomatic(identity:member)}
                result["profileBook"]=profiles.snapshot()
            }
            let encoded=try JSONSerialization.data(withJSONObject:result)
            guard result["key"]==nil,encoded.range(of:Data("neko1-".utf8))==nil else{throw Problem("Key leaked")}
            print(String(decoding:encoded,as:UTF8.self));fflush(stdout)
        }
    }
    static func main()async{
        let a=Installation("Owner"),b=Installation("Guest"),c=Installation("Another")
        var failed=false
        do{
            if CommandLine.arguments.contains("--bridge"){try await serve([a,b,c])}
            else {try await run(a,b,c)}
        }catch{print("FAIL \(error)");failed=true}
        for device in [a,b,c]{
            do{try await device.clean()}catch{print("FAIL cleanup \(error)");failed=true}
        }
        if failed{exit(1)}
    }
}
