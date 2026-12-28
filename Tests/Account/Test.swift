import Foundation
import Security

// This suite only targets the local development Worker. Two independent app
// installations share a one-time account and use real, temporary Keychain items.
@main struct AccountChecks {
    struct Failure: Error, CustomStringConvertible {
        let description: String
        init(_ message: String) { description = message }
    }

    @MainActor static var checks = 0
    @MainActor static func expect(_ ok: Bool, _ label: String) throws {
        guard ok else { throw Failure(label) }
        checks += 1
    }

    @MainActor static func run() async throws {
        let run = "local.neko.account.test." + UUID().uuidString
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(run)
        let port = UInt16(ProcessInfo.processInfo.environment["NEKO_ACCOUNT_TEST_PORT"] ?? "") ?? 8753
        let endpoint = URL(string:"http://127.0.0.1:\(port)/v1/account")!
        let a = UserDefaults(suiteName:run+".a")!, b = UserDefaults(suiteName:run+".b")!
        func make(_ defaults: UserDefaults) -> NekoAccount {
            NekoAccount(defaults:defaults,url:endpoint,directory:root,service:run)
        }
        let mac = make(a), phone = make(b)
        defer {
            for (device,defaults) in [(mac,a),(phone,b)] {
                for ref in defaults.dictionaryRepresentation().keys where ref.hasPrefix("profile.") && ref.hasSuffix(".account.v1") {
                    try? device.forget(String(ref.dropFirst("profile.".count).dropLast(".account.v1".count)))
                }
            }
            a.removePersistentDomain(forName:run+".a")
            b.removePersistentDomain(forName:run+".b")
            try? FileManager.default.removeItem(at:root)
        }
        @discardableResult
        func call(_ device: NekoAccount, _ action: String, _ fields: [String:Any] = [:],
                  profile: String = "main", error: String? = nil, current: Bool = true) async throws -> [String:Any] {
            let reply = await device.handle(fields.merging(["action":action]){_,v in v},profile:profile) { current }
            let code = reply["code"] as? String
            try expect(reply["ok"] as? Bool == (error == nil) && code == error,action + " → " + (code ?? "ok"))
            return reply
        }
        let empty = try await call(mac,"status")
        try expect(empty["linked"] as? Bool == false,"Unlinked")
        try await call(mac,"create",error:"changed",current:false)
        try await call(mac,"link",["key":"neko1-no"],error:"key")
        try await call(mac,"pull",error:"missing")
        let started = try await call(mac,"create")
        try expect(started["key"] == nil && started["linked"] as? Bool == true,"Consent to reveal")
        try await call(mac,"create",error:"busy")
        try await call(mac,"reveal",profile:"extra",error:"missing")
        let recovery = try await call(mac,"reveal")["key"] as! String
        try expect(recovery.count == 49 && recovery.hasPrefix("neko1-"),"portable key")
        let snapshot = ["format":"neko-account-1","test":"Mi biblioteca efímera del Mac"]
        try await call(mac,"push",["data":snapshot, "revision":0],error:"conflict")
        let initial = try await call(mac,"pull")
        try expect(initial["revision"] as? Int == 0 && initial["base"] is NSNull && initial["remote"] is NSNull,"empty account")
        try await call(mac,"push",["data":["format":"desconocido"],"revision":0],error:"invalid")
        try await call(mac,"push",["data":["format":"neko-account-1","text":String(repeating:"a",count:1_100_001)],"revision":0],error:"limit")
        try await call(mac,"push",["data":snapshot, "revision":0])
        try expect(try await call(mac,"status")["revision"] as? Int == 0,"local confirmation pending")
        try await call(mac,"accept",["revision":1])
        try expect(try await call(mac,"status")["revision"] as? Int == 1,"local confirmation")
        let bytes = try Data(contentsOf:FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).first!)
        try expect(bytes.range(of:Data(snapshot["test"]!.utf8)) == nil,"encrypted copy")
        let config = String(describing:a.persistentDomain(forName:run+".a"))
        try expect(!config.contains(recovery) && !config.contains(snapshot["test"]!),"settings without credentials")
        let reload = make(a)
        let cached = try await call(reload,"pull")
        try expect(cached["unchanged"] as? Bool == true && cached["base"] as? [String:String] == snapshot &&
                   cached["remote"] as? [String:String] == snapshot,"reopen and validate revision")
        try await call(phone,"link",["key":recovery])
        let received = try await call(phone,"pull")
        try expect(received["base"] is NSNull && received["remote"] as? [String:String] == snapshot,"other device")
        try await call(phone,"accept",["revision":1,"data":["format":"neko-account-1"]])
        let redacted = try await call(phone,"pull")
        try expect((redacted["base"] as? [String:String])?["test"] == nil && redacted["remote"] as? [String:String] == snapshot &&
                   redacted["unchanged"] as? Bool == false,"paused history")
        let changed = ["format":"neko-account-1","test":"Lectura desde iPhone"]
        try await call(phone,"push",["data":changed,"revision":1])
        try await call(phone,"accept",["revision":2])
        try await call(reload,"push",["data":snapshot,"revision":1],error:"conflict")
        let retried = try await call(reload,"pull")
        try expect(retried["revision"] as? Int == 2 && retried["base"] as? [String:String] == snapshot &&
                   retried["remote"] as? [String:String] == changed,"Conflict, reread and original base")
        reload.reset()
        try await call(reload,"accept",["revision":2],error:"conflict")
        try await call(phone,"unlink",error:"invalid")
        try await call(phone,"unlink",["confirm":true])
        try await call(phone,"reveal",error:"missing")
        try await call(phone,"link",["key":recovery],profile:"extra")
        try await call(reload,"pull")
        let large = ["format":"neko-account-1","items":String(repeating:"a",count:1_090_000)]
        try await call(reload,"push",["data":large,"revision":2])
        try await call(reload,"accept",["revision":3])
        let big = try await call(phone,"pull",profile:"extra")
        try expect(big["remote"] as? [String:String] == large,"transfer close to limit")
        let cache = try FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).first!
        try Data("unreadable".utf8).write(to:cache,options:.atomic)
        try await call(reload,"pull",error:"storage")
        try expect(try await call(reload,"reveal")["key"] as? String == recovery,"independent cache recovery")
        try await call(reload,"erase",error:"invalid")
        try await call(reload,"erase",["confirm":true])
        try await call(phone,"pull",profile:"extra",error:"revoked")
        try await call(phone,"unlink",["confirm":true],profile:"extra")
        try await call(mac,"link",["key":recovery],error:"key")
        let files = try FileManager.default.contentsOfDirectory(atPath:root.path)
        try expect(files.isEmpty,"Clean unlink")
        // Upgrade an existing account in place. No fresh upload or local base
        // reset should be needed to add the encrypted profile directory.
        let owner: [String:Any] = ["name":"Jules","avatar":2,"color":1]
        let guest: [String:Any] = ["name":"Rio","avatar":23,"color":6]
        try await call(mac,"create")
        let single = try await call(mac,"reveal")["key"] as! String
        let noRoster = try await call(phone,"members",["key":single])
        try expect(noRoster["household"] as? Bool == false,"Old account has no roster")
        try await call(mac,"pull")
        try await call(mac,"push",["data":snapshot,"revision":0])
        try await call(mac,"accept",["revision":1])
        let upgrade = try await call(mac,"household",["identity":owner])
        try expect(upgrade["household"] as? Bool == true && upgrade["revision"] as? Int == 1,"Upgrade kept sync base")
        let rootAfterUpgrade = try await call(mac,"pull")
        try expect(rootAfterUpgrade["unchanged"] as? Bool == true &&
                   rootAfterUpgrade["base"] as? [String:String] == snapshot,"Upgrade kept legacy library")
        try await call(phone,"link",["key":single],error:"choose")
        try await call(phone,"selectMember",["key":single,"memberID":"main"])
        try expect(try await call(phone,"pull")["remote"] as? [String:String] == snapshot,"Original recovery still works")
        try await call(mac,"erase",["confirm":true],error:"household")
        try await call(mac,"erase",["confirm":true,"all":true])
        try await call(phone,"unlink",["confirm":true])

        let macBook = ProfileStore(a), phoneBook = ProfileStore(b)
        a.set(UUID().uuidString,forKey:"profile.unavailable.account.v1")
        let created = try await call(mac,"create",["identity":owner])
        try expect(try await call(mac,"members")["rosterRevision"] as? Int == 1,
                   "A different restored profile's missing Keychain item cannot block this household")
        a.removeObject(forKey:"profile.unavailable.account.v1")
        try expect(created["household"] as? Bool == true && created["memberID"] as? String == "main" &&
                   created["rosterRevision"] as? Int == 1,"New account starts with primary member")
        macBook.adoptIfAutomatic(identity:created["member"] as! [String:Any])
        try expect(macBook.activeName == "Jules","Initial owner name")
        let householdKey = try await call(mac,"reveal")["key"] as! String
        try await call(mac,"pull")
        try await call(mac,"push",["revision":0,"data":snapshot])
        try await call(mac,"accept",["revision":1])
        try macBook.change(#"{"action":"create","active":"main","name":"Rio","avatar":23,"color":6}"#)
        let partner = macBook.id
        let offer = try await call(mac,"status",profile:partner)
        try expect(offer["linked"] as? Bool == false && offer["sources"] as? [String] == ["main"],"Reuse one local login")
        try await call(mac,"addMember",["source":"main","identity":guest,"name":" jULES "],profile:partner,error:"duplicate")
        try await call(mac,"addMember",["source":"main","identity":guest,"name":"  "],profile:partner,error:"name")
        try await call(mac,"selectMember",["source":"main","memberID":"main"],profile:partner,error:"mapped")
        let add = try await call(mac,"addMember",["source":"main","identity":macBook.activeIdentity],profile:partner)
        let partnerID = add["memberID"] as! String
        try expect(partnerID != partner && UUID(uuidString:partnerID) != nil,"Member ID is independent from local profile")
        try await call(mac,"addMember",["source":"main","identity":guest],profile:partner,error:"busy")
        let independent = try await call(mac,"pull",profile:partner)
        try expect(independent["remote"] is NSNull && independent["base"] is NSNull,"Household join never copies owner history")
        try await call(mac,"push",["revision":0,"data":changed],profile:partner)
        try await call(mac,"accept",["revision":1],profile:partner)
        let readBack = try await call(make(a),"pull",profile:partner)
        try expect(readBack["unchanged"] as? Bool == true && readBack["remote"] as? [String:String] == changed,
                   "Household member keeps encrypted base on restart")
        try expect(try await call(mac,"pull")["remote"] as? [String:String] == snapshot,"Primary library untouched")
        func baseFile(_ profile: String) throws -> URL {
            guard let slot = a.dictionary(forKey:"profile."+profile+".account.v1")?["slot"] as? String else {
                throw Failure("Missing sync base")
            }
            return root.appendingPathComponent(slot+".base")
        }
        let partnerBase = try baseFile(partner)
        let saved = try Data(contentsOf:partnerBase)
        try Data(contentsOf:baseFile("main")).write(to:partnerBase,options:.atomic)
        try await call(mac,"pull",profile:partner,error:"invalid")
        try saved.write(to:partnerBase,options:.atomic)
        try await call(mac,"unlink",["confirm":true],profile:partner)
        let relink = try await call(mac,"selectMember",["source":"main","memberID":partnerID],profile:partner)
        try expect(relink["memberID"] as? String == partnerID,"Reconnect one member without entering a key")
        try await call(mac,"updateMember",["rosterRevision":1,"identity":owner],error:"conflict")
        try await call(mac,"updateMember",["rosterRevision":2,"identity":guest],error:"duplicate")
        let renamed = try await call(mac,"updateMember",["rosterRevision":2,"identity":owner,"name":"Jules A"])
        try expect(renamed["rosterRevision"] as? Int == 3,"Roster uses independent compare-and-swap")
        try expect(mac.householdName(profile:"main") == "Jules A" && mac.householdName(profile:partner) == "Rio",
                   "Duo uses the shared member name even when a local alias differs")
        let roster = try await call(phone,"members",["key":householdKey])
        let rows = roster["members"] as! [[String:Any]]
        try expect(rows.count == 2 && rows.first?["name"] as? String == "Jules A" &&
                   rows.last?["name"] as? String == "Rio" && rows.last?["localProfileID"] == nil,
                   "Other device sees both names and no device-local identifiers")
        try expect(roster["linked"] as? Bool == false && roster["key"] == nil,"Listing never auto-links")
        try await call(phone,"selectMember",["key":householdKey,"memberID":"wrong"],error:"choose")
        let selected = try await call(phone,"selectMember",["key":householdKey,"memberID":partnerID])
        phoneBook.adoptIfAutomatic(identity:selected["member"] as! [String:Any])
        try expect(phoneBook.activeName == "Rio" && phoneBook.activeIdentity["avatar"] as? Int == 23 &&
                   phoneBook.activeIdentity["color"] as? Int == 6,"Phone follows chosen avatar and independent accent")
        try expect(try await call(phone,"pull")["remote"] as? [String:String] == changed,"Phone starts as second member")
        let newer = ["format":"neko-account-1","test":"Updated by partner on the phone"]
        try await call(phone,"push",["revision":1,"data":newer])
        try await call(phone,"accept",["revision":2])
        try expect(try await call(mac,"pull",profile:partner)["remote"] as? [String:String] == newer,
                   "Updates follow stable member regardless of local ID")
        try expect(try await call(mac,"pull")["remote"] as? [String:String] == snapshot,"Member updates stay separate")

        // Use a third, disposable installation. Only its private namespace is
        // reset. The two existing devices must keep both members and libraries.
        func checkDeviceReset() async throws {
            let namespace = run + ".reset"
            let suite = UserDefaults(suiteName:namespace)!
            let directory = root.appendingPathComponent("reset",isDirectory:true)
            let device = NekoAccount(defaults:suite,url:endpoint,directory:directory,service:namespace)
            var slots = [String]()
            func item(_ slot: String) -> CFDictionary {
                [kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:namespace,
                 kSecAttrAccount as String:slot, kSecAttrSynchronizable as String:false] as CFDictionary
            }
            defer {
                for id in slots { _ = SecItemDelete(item(id)) }
                suite.removePersistentDomain(forName:namespace)
                try? FileManager.default.removeItem(at:directory)
            }
            let book = ProfileStore(suite)
            let linked = try await call(device,"selectMember",["key":householdKey,"memberID":"main"])
            book.adoptIfAutomatic(identity:linked["member"] as! [String:Any])
            let imported = try await device.importMembers(profiles:book,current:{true})
            guard imported["added"] as? Int == 1,
                  let members = try await call(device,"members")["members"] as? [[String:Any]],
                  let second = members.last?["localProfileID"] as? String else { throw Failure("Missing linked member") }
            let ids = ["main",second]
            for (local,remote,revision) in [("main",snapshot,1),(second,newer,2)] {
                let ref = "profile."+local+".account.v1"
                guard let slot = suite.dictionary(forKey:ref)?["slot"] as? String else { throw Failure("Missing slot") }
                slots.append(slot)
                try expect(SecItemCopyMatching(item(slot),nil) == errSecSuccess,"Temporary key exists before reset")
                try expect(try await call(device,"pull",profile:local)["remote"] as? [String:String] == remote,
                           "Each local profile starts with the correct remote library")
                try await call(device,"accept",["revision":revision],profile:local)
                try expect(FileManager.default.fileExists(atPath:directory.appendingPathComponent(slot+".base").path),
                           "Each linked member has an encrypted sync baseline")
                suite.set(try JSONSerialization.data(withJSONObject:remote),
                          forKey:local == "main" ? "shelfUnified" : "profile."+local+".shelfUnified")
            }
            try book.change(#"{"action":"primary","id":"\#(second)","active":"main"}"#)
            try expect(book.id == "main" && !book.main,"Choosing a primary profile leaves the current viewer in place")
            let relaunched = ProfileStore(suite)
            try expect(relaunched.id == second && relaunched.main,"Next launch honors the local primary")
            let ownerStatus = try await call(device,"status")
            let otherStatus = try await call(device,"status",profile:second)
            try expect(ownerStatus["memberID"] as? String == "main" && otherStatus["memberID"] as? String == partnerID,
                       "Promotion preserves cloud membership")
            relaunched.beforeRemoving = { try device.prepareLocalRemoval($0, wholeDevice:$1) }
            relaunched.afterRemoving = { _,_ in device.cleanDetachedKeys() }
            let reset: [String:Any] = ["action":"resetDevice","active":second,"ids":ids,"confirm":true,"confirmation":"RESET"]
            try relaunched.change(String(decoding:JSONSerialization.data(withJSONObject:reset),as:UTF8.self))
            device.reset()
            let fresh = ProfileStore(suite)
            try expect(fresh.main && !ids.contains(fresh.id) && fresh.id == relaunched.id,
                       "Reset opens a new local identity that survives relaunch")
            try expect(fresh.startingData("shelfUnified") == "{}" && suite.data(forKey:"shelfUnified") == nil &&
                       suite.data(forKey:"profile."+second+".shelfUnified") == nil,"No old local library survives")
            for id in ids + [fresh.id] {
                let status = try await call(device,"status",profile:id)
                try expect(status["linked"] as? Bool == false && status["cleanupPending"] == nil &&
                           status["sources"] as? [String] == [],"Reset removes all local bindings and sign-in shortcuts")
                try await call(device,"pull",profile:id,error:"missing")
            }
            for slot in slots {
                try expect(SecItemCopyMatching(item(slot),nil) == errSecItemNotFound,"Retired temporary key was deleted")
                try expect(!FileManager.default.fileExists(atPath:directory.appendingPathComponent(slot+".base").path),
                           "Retired encrypted baseline was deleted")
            }
            let remoteMembers = try await call(phone,"members")
            let remoteIDs = (remoteMembers["members"] as? [[String:Any]])?.compactMap { $0["id"] as? String }
            try expect(remoteIDs == ["main",partnerID] && remoteMembers["rosterRevision"] as? Int == 3,
                       "A local reset never changes the cloud roster")
            try expect(try await call(mac,"pull")["remote"] as? [String:String] == snapshot,
                       "Original member's library remains on the other Mac")
            try expect(try await call(phone,"pull")["remote"] as? [String:String] == newer,
                       "Promoted member's library remains on the phone")
        }
        try await checkDeviceReset()

        guard let left = try mac.duoCredentials(profile:"main"), let right = try phone.duoCredentials(profile:"main"),
              let same = try mac.duoCredentials(profile:partner) else { throw Failure("Authenticated Duo credentials") }
        try expect(left.bearer == right.bearer && left.address != right.address && right.address == same.address &&
                   right.address.count == 43 && rows.last?["address"] as? String == right.address,
                   "One login with distinct and stable invitation addresses")
        let plain = Data("inter-device invitation".utf8)
        let sealed = try left.seal(plain)
        try expect(sealed.range(of:plain) == nil && (try? right.open(sealed)) == plain,"Partner decrypts invitation")
        var tampered = sealed
        tampered[tampered.startIndex] ^= 1
        try expect((try? right.open(tampered)) == nil,"Tampered invitation rejected")
        let metadata = String(describing:a.persistentDomain(forName:run+".a"))
        try expect(!metadata.contains(householdKey) && !metadata.contains(right.bearer) &&
                   !metadata.contains(right.address),"Household credentials stay out of defaults")
        let (code,usageBytes) = try await phone.requestMika(nil,profile:"main")
        let usage = try JSONSerialization.jsonObject(with:usageBytes) as? [String:Any]
        try expect(code == 200 && usage?["linked"] as? Bool == true,"Shared Mika account usage endpoint with member scope")

        // An existing unlinked profile with the same name is left alone.
        try phoneBook.change(#"{"action":"create","active":"main","name":"Jules A"}"#)
        let collision = phoneBook.id
        b.set("untouched",forKey:phoneBook.key("history"))
        try phoneBook.change("{\"action\":\"switch\",\"active\":\"\(collision)\",\"id\":\"main\"}")
        do {
            _ = try await phone.importMembers(profiles:phoneBook,current:{false})
            throw Failure("Import allowed after a profile change")
        } catch AccountFailure.changed { checks += 1 }
        let imported = try await phone.importMembers(profiles:phoneBook,current:{true})
        try expect(imported["added"] as? Int == 1 && imported["skipped"] as? Int == 0 &&
                   phoneBook.id == "main" && phoneBook.snapshot().contains("Jules A (2)"),"Explicit collision-safe import")
        try expect(try await call(phone,"status",profile:collision)["linked"] as? Bool == false &&
                   b.string(forKey:"profile."+collision+".history") == "untouched","Local namesake stays separate")
        let repeatImport = try await phone.importMembers(profiles:phoneBook,current:{true})
        try expect(repeatImport["added"] as? Int == 0,"No duplicate on repeated import")
        let mapped = try await call(phone,"members")["members"] as! [[String:Any]]
        let ownerOnPhone = mapped[0]["localProfileID"] as! String
        try expect(ownerOnPhone != collision && ownerOnPhone != "main","Import allocated a fresh ID")
        try expect(try await call(phone,"pull",profile:ownerOnPhone)["remote"] as? [String:String] == snapshot,
                   "Owner library opens on phone without another key")
        try await call(phone,"unlink",["confirm":true],profile:ownerOnPhone)
        try expect(try phone.duoCredentials(profile:ownerOnPhone) == nil,"Unlink removes native credentials")
        try expect(phone.householdName(profile:ownerOnPhone) == nil,"Unlink also clears local invitation metadata")
        try expect(try await call(phone,"pull")["remote"] as? [String:String] == newer,"Sibling unaffected by unlink")
        try await call(phone,"addMember",["key":householdKey,"name":"Morgan","identity":guest],profile:collision)
        try expect(try await call(phone,"pull",profile:collision)["remote"] is NSNull,"New profile via recovery uses new scope")
        // An existing member can add their partner in a single operation.
        let original = macBook.snapshot()
        do {
            _ = try await mac.createMember(guest,profiles:macBook,current:{true})
            throw Failure("Duplicate member created")
        } catch AccountFailure.duplicate { checks += 1 }
        do {
            _ = try await mac.createMember(owner,profiles:macBook,current:{false})
            throw Failure("Stale request created a member")
        } catch AccountFailure.changed { checks += 1 }
        for invalid: [String:Any] in [["avatar":24,"color":0],["avatar":8,"color":8],["avatar":true,"color":1],["avatar":1,"color":false]] {
            do {
                _ = try await mac.createMember(invalid.merging(["name":"Invalid"]) { _,v in v },profiles:macBook,current:{true})
                throw Failure("Invalid member appearance was accepted")
            } catch AccountFailure.invalid { checks += 1 }
              catch AccountFailure.name { checks += 1 }
        }
        try expect(macBook.snapshot() == original,"Failed additions never touch local profiles")
        let shortcut = try await mac.createMember(["name":"Taylor","avatar":8,"color":7],
                                                  profiles:macBook,current:{true})
        guard let taylor = shortcut["member"] as? [String:Any], let taylorID = taylor["localProfileID"] as? String,
              let taylorCloud = taylor["id"] as? String else { throw Failure("Profile missing from shortcut") }
        try expect(shortcut["added"] as? Int == 1 && shortcut["skipped"] as? Int == 0 &&
                   taylor["name"] as? String == "Taylor" && taylor["avatar"] as? Int == 8 && taylor["color"] as? Int == 7,
                   "One step creates both local and remote profiles")
        try expect(macBook.id == partner && macBook.activeName == "Rio" && taylorID != partner &&
                   mac.householdName(profile:taylorID) == "Taylor","New member never replaces or selects the active profile")
        try expect(try await call(mac,"pull",profile:taylorID)["remote"] is NSNull,"New profile starts empty")
        let found = try await call(phone,"members")["members"] as! [[String:Any]]
        try expect(found.contains { $0["id"] as? String == taylorCloud && $0["avatar"] as? Int == 8 && $0["localProfileID"] == nil },
                   "Partner can see the new profile immediately on a second device")
        let selectedID = phoneBook.id
        let before = phoneBook.snapshot()
        do {
            _ = try phoneBook.importHousehold([("Staged",0,0)]) { _ in throw AccountFailure.storage }
            throw Failure("Staged profile committed despite a Keychain error")
        } catch AccountFailure.storage { checks += 1 }
        try expect(phoneBook.id == selectedID && phoneBook.snapshot() == before,"A failed local import rolls back")
        for i in 1...5 {
            let localName = "Local \(i)"
            try phoneBook.change("{\"action\":\"create\",\"active\":\"\(phoneBook.id)\",\"name\":\"\(localName)\"}")
        }
        try phoneBook.change("{\"action\":\"switch\",\"active\":\"\(phoneBook.id)\",\"id\":\"main\"}")
        let overflow = try await phone.createMember(["name":"Alex","avatar":2,"color":1],profiles:phoneBook,current:{true})
        try expect(overflow["added"] as? Int == 0 && overflow["skipped"] as? Int == 1 &&
                   (overflow["member"] as? [String:Any])?["localProfileID"] == nil,
                   "A full local picker does not block adding a cloud member")
        let retriedImport = try await mac.importMembers(profiles:macBook,current:{true})
        try expect(retriedImport["added"] as? Int == 2 && macBook.snapshot().contains("Alex") &&
                   macBook.snapshot().contains("Morgan") && macBook.id == partner,"Other device imports missing members")
        for i in 6...8 {
            _ = try await mac.createMember(["name":"Member \(i)","avatar":0,"color":0],profiles:macBook,current:{true})
        }
        do {
            _ = try await mac.createMember(["name":"Ninth","avatar":0,"color":0],profiles:macBook,current:{true})
            throw Failure("A ninth member was accepted")
        } catch AccountFailure.full { checks += 1 }
        let complete = try await call(phone,"members")["members"] as! [[String:Any]]
        try expect(complete.count == 8,"Roster capacity includes the original account")
        try await call(phone,"erase",["confirm":true],profile:collision,error:"household")
        try await call(phone,"erase",["confirm":true,"all":true],profile:collision)
        try expect(try await call(phone,"status")["linked"] as? Bool == false,"Erase disconnects every same-account profile")
        try await call(mac,"pull",profile:partner,error:"revoked")
        try await call(mac,"unlink",["confirm":true],profile:partner)
        try await call(mac,"unlink",["confirm":true])
        try expect(try FileManager.default.contentsOfDirectory(atPath:root.path).isEmpty,"No remaining sync bases")

    }
    @MainActor static func main() async {
        do {
            try await run()
            print("Account ·",checks,"checks passed")
        } catch {
            print("Account · ERROR",error)
            exit(1)
        }
    }
}
