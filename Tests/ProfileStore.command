#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-profiles.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Profiles.swift" <<'SWIFT'
import Foundation

private struct Directory: Decodable, Equatable {
    struct Row: Decodable, Equatable {
        let id: String
        let name: String
        let avatar: Int
        let color: Int
        let created: String
    }
    let active: String
    let primary: String
    let openPrimary: Bool
    let profiles: [Row]
}

@main struct Check {
    @MainActor static func main() throws {
        let suite = "local.neko.profiles.test." + UUID().uuidString
        let defaults = UserDefaults(suiteName:suite)!
        defer { defaults.removePersistentDomain(forName:suite) }
        var total = 0
        func check(_ ok: Bool, _ name: String) {
            guard ok else { fatalError("FAIL · " + name) }
            total += 1
            print("OK",name)
        }
        let migration = ProfileStore(defaults)
        check(migration.archiveForImport()=="{}","Fresh installs skip migration")
        defaults.set(Data(#"{"saved":[{"slug":"primera"}],"history":[{"slug":"segunda"}]}"#.utf8),forKey:"shelf2")
        check(migration.archiveForImport().contains("primera"),"Offer import on first launch")
        defaults.set(Data(#"{"saved":[],"history":[]}"#.utf8),forKey:"shelfUnified")
        check(!migration.archiveForImport().contains("segunda") && migration.archiveForImport().contains("hasProgress"),"Don't re-inject old lists into a unified library")
        migration.clearArchivedProgress()
        check(migration.archiveForImport()=="{}" && migration.startingData("shelf2").contains("primera"),"Forgetting progress keeps the list")
        let keys = ["shelfUnified","shelfHL","shelf2","saved","serverStats","compatibility","assistant"]
        for key in keys { defaults.set(Data(("privado."+key).utf8),forKey:key) }
        defaults.set(true,forKey:"compatibility")
        let original = defaults.data(forKey:"shelfUnified")
        var store = ProfileStore(defaults)
        func decoded(_ raw: String) throws -> Directory {
            try JSONDecoder().decode(Directory.self,from:Data(raw.utf8))
        }
        func request(_ action: String, _ fields: [String:Any] = [:]) throws -> String {
            var value = fields
            value["action"] = action
            if value["active"] == nil { value["active"] = store.id }
            return String(decoding:try JSONSerialization.data(withJSONObject:value),as:UTF8.self)
        }
        @discardableResult func change(_ action: String, _ fields: [String:Any] = [:]) throws -> Directory {
            let raw = try store.change(request(action,fields))
            guard raw == store.snapshot() else { fatalError("Stale state") }
            return try decoded(raw)
        }
        func refused(_ raw: String, _ name: String) {
            let before = store.snapshot()
            do {
                try store.change(raw)
                check(false,name)
            } catch {
                check(error is LocalizedError && !error.localizedDescription.isEmpty &&
                      store.snapshot() == before,name)
            }
        }
        let initial = try decoded(store.snapshot())
        check(store.main && store.id == "main" && initial.active == "main" && initial.profiles.count == 1,
              "Start in the primary profile")
        let first = initial.profiles[0]
        check(first.id == "main" && first.name == (NekoLanguage.isEnglish ? "My profile" : "Mi perfil") && first.avatar == 0 && first.color == 0 &&
              first.created.range(of:#"^\d{4}-\d{2}-\d{2}$"#,options:.regularExpression) != nil,
              "Initial Selector Data")
        check(keys.allSatisfy { key in store.key(key) == key && defaults.object(forKey:store.key(key)) != nil } &&
              defaults.data(forKey:store.key("shelfUnified")) == original,
              "The original library remains in the 6.8 keys")
        let json = try JSONSerialization.jsonObject(with:Data(store.snapshot().utf8)) as! [String:Any]
        let firstJSON = (json["profiles"] as! [[String:Any]])[0]
        check(Set(json.keys) == ["profiles","active","primary","openPrimary"] && Set(firstJSON.keys) == ["id","name","avatar","color","created"],
              "Only public information about the selector")
        let edit = try change("edit",["id":"main","name":"  Léa   Ruiz  ","avatar":7,"color":5])
        check(edit.profiles[0].name == "Léa Ruiz" && edit.profiles[0].created == first.created &&
              edit.profiles[0].avatar == 7 && edit.profiles[0].color == 5 && store.main,
              "Editing preserves identity and date and normalizes spacing")
        for invalid in ["","  ","\nLuz","Sol\tMía","\u{200B}","\u{202E}A","\u{FE0F}","a\u{2028}b",String(repeating:"星",count:25)] {
            refused(try request("create",["name":invalid]),"Invisible, overlong or control-bearing name")
        }
        refused(try request("create",["name":" LE\u{0301}A    RUIZ "]),"Avoid duplicates even with Unicode equivalent")
        for index in 0..<24 {
            let chosen = try change("edit",["id":"main","avatar":index])
            let legacy = try JSONDecoder().decode(Directory.self,from:defaults.data(forKey:"profiles.v1")!)
            store = ProfileStore(defaults)
            check(chosen.profiles[0].avatar == index && chosen.profiles[0].color == 5 &&
                  legacy.profiles[0].avatar == index % 8 && !store.snapshot().contains("extendedAvatar") &&
                  store.activeIdentity["avatar"] as? Int == index && store.activeIdentity["color"] as? Int == 5,
                  "Avatar \(index) survives relaunch and leaves a readable v1 profile")
        }
        for invalid in [["avatar":24],["avatar":-1],["color":8],["color":-1]] {
            var fields:[String:Any] = invalid
            fields["id"] = "main"
            refused(try request("edit",fields),"Refuse avatar or color out of range")
        }
        refused(try request("edit",["id":"main","color":true]),"Refuse booleans in the selector")
        refused(try request("delete",["id":"main"]),"Primary profile protected")
        refused(try request("switch",["id":"main.private"]),"Do not allow external settings")
        refused(try request("edit",["id":"otro","name":"Cambio"]),"Do not edit missing profiles")
        refused(try request("delete",["id":""]),"Do not delete arbitrary keys")
        refused(try request("other"),"Invalid action")
        refused("{}", "Incomplete request")
        refused("{", "JSON truncated")
        refused(String(repeating:" ",count:4097),"Request too big")
        let old = ProfileStore(defaults)
        let stale = try request("create",["name":"Perfil tardío"])
        let child = try change("create",["id":"main","name":"日向","avatar":11,"color":7])
        let a = child.active
        check(!store.main && a == store.id && UUID(uuidString:a) != nil && child.profiles.count == 2 &&
              child.profiles.last?.id == a,"Creating a profile activates a Neko-generated identity")
        check(keys.allSatisfy { defaults.object(forKey:store.key($0)) == nil } &&
              !defaults.bool(forKey:store.key("compatibility")),"New profile starts without library or legacy settings")
        refused(stale,"Reject request sent before change")
        check((try? old.change(stale)) == nil,"Another outdated selector also does not overwrite the library")
        let scoped = keys.map(store.key)
        for key in scoped { defaults.set(Data("privado.perfil.2".utf8),forKey:key) }
        defaults.set("sin cambios",forKey:"other.key")
        let other = try change("create",["name":String(repeating:"月",count:24)])
        let b = other.active
        check(b != a && other.profiles.last?.name.count == 24,"Full 24 character name")
        check(keys.allSatisfy { defaults.object(forKey:store.key($0)) == nil },"Secondary profiles remain isolated")
        let remaining = store.key("shelfUnified")
        defaults.set(Data("privado.perfil.3".utf8),forKey:remaining)
        let update = try change("edit",["id":a,"color":6])
        check(update.active == b && update.profiles[1].avatar == 11 && update.profiles[1].color == 6 &&
              update.profiles[1].name == "日向","Partial editing of an inactive profile")
        refused(try request("edit",["id":a,"name":"léa ruiz"]),"Do not rename with the same name as another profile")
        refused(try request("delete",["id":b]),"Do not delete the profile in use without confirmation")
        refused(try request("delete",["id":"main","confirm":true]),"Do not delete the primary profile even if it is inactive")
        store = ProfileStore(defaults)
        let restored = try decoded(store.snapshot())
        check(restored == update && store.id == b && store.key("shelfUnified") == remaining,
              "Last profile is retained when restarted")
        try change("switch",["id":a])
        check(store.id == a && scoped == keys.map(store.key) &&
              scoped.allSatisfy { defaults.data(forKey:$0) == Data("privado.perfil.2".utf8) },
              "Switching loads only the selected profile")
        try change("switch",["id":"main"])
        let after = try change("delete",["id":a,"confirm":true])
        check(after.profiles.map(\.id) == ["main",b] && scoped.allSatisfy { defaults.object(forKey:$0) == nil },
              "Profile deletion removes settings and chats")
        check(defaults.data(forKey:remaining) == Data("privado.perfil.3".utf8) &&
              defaults.data(forKey:"shelfUnified") == original && defaults.string(forKey:"other.key") == "sin cambios",
              "Other profiles, old keys and other settings are preserved")
        check(!store.snapshot().contains("privado") && !store.snapshot().contains(a),
              "Selector excludes user data and deleted profiles")
        for n in 3...8 { try change("create",["name":"Perfil \(n)"]) }
        refused(try request("create",["name":"Perfil 9"]),"Maximum of eight profiles")
        let before = store.snapshot()
        let later = try decoded(before)
        check(later.profiles.count == 8 && later.profiles[0].name == "Léa Ruiz","Selector full")
        defaults.set(Data("[".utf8),forKey:"profiles.v1")
        store = ProfileStore(defaults)
        check(store.snapshot() == before,"Recover the index if the main file was truncated")
        var tampered = try JSONSerialization.jsonObject(with:Data(before.utf8)) as! [String:Any]
        var rows = tampered["profiles"] as! [[String:Any]]
        rows[1]["id"] = "malformado"
        tampered["profiles"] = rows
        let badIndex = try JSONSerialization.data(withJSONObject:tampered)
        defaults.set(badIndex,forKey:"profiles.v1")
        defaults.set(badIndex,forKey:"profiles.v1.backup")
        store = ProfileStore(defaults)
        check(store.main && defaults.data(forKey:"shelfUnified") == original && defaults.object(forKey:remaining) != nil,
              "A malformed identity never determines which keys are removed")
        var legacy = try JSONSerialization.jsonObject(with:Data(before.utf8)) as! [String:Any]
        legacy.removeValue(forKey:"primary")
        legacy.removeValue(forKey:"openPrimary")
        defaults.set(try JSONSerialization.data(withJSONObject:legacy),forKey:"profiles.v1")
        store = ProfileStore(defaults)
        let upgraded = try decoded(store.snapshot())
        check(upgraded.active == later.active && upgraded.primary == "main" && !upgraded.openPrimary,
              "Legacy profiles retain their last-used launch choice")
        refused(try request("primary",["id":"invalid"]),"Refuse missing primary")
        refused(try request("startup",["openPrimary":1]),"Require an explicit startup boolean")
        try change("switch",["id":"main"])
        let promoted = try change("primary",["id":b])
        check(promoted.primary == b && promoted.active == "main" && promoted.openPrimary && !store.main,
              "Selecting a primary keeps the current viewer")
        check(store.key("shelfUnified") == "shelfUnified" && defaults.data(forKey:store.key("shelfUnified")) == original,
              "A promotion does not rename the original library")
        store = ProfileStore(defaults)
        check(store.id == b && store.main && store.key("shelfUnified") == remaining && store.archiveForImport() == "{}",
              "Launch into the preferred namespace without importing another profile")
        try change("startup",["openPrimary":false])
        try change("switch",["id":"main"])
        store = ProfileStore(defaults)
        check(store.id == "main" && !store.main,"Last used can differ from primary")
        refused(try request("delete",["id":b,"confirm":true]),"Protect newly selected primary")
        refused(try request("reset",["id":"main"]),"Reset needs explicit confirmation")
        defaults.set("reference",forKey:"profile.main.account.v1")
        var removed = [String]()
        store.beforeRemoving = { _,_ in throw NSError(domain:"preflight",code:1) }
        do {
            try change("delete",["id":"main","confirm":true])
            check(false,"Preflight failure must stop removal")
        } catch {
            check(store.id == "main" && defaults.data(forKey:"shelfUnified") == original &&
                  defaults.string(forKey:"profile.main.account.v1") == "reference","Preflight failure preserves the library and account")
        }
        store.beforeRemoving = nil
        store.afterRemoving = { ids,_ in removed += ids }
        let deleted = try change("delete",["id":"main","confirm":true])
        check(deleted.active == b && removed == ["main"] && !deleted.profiles.contains(where:{$0.id=="main"}),
              "Removing the active original profile selects the new primary")
        check((keys + ["profile.main.account.v1"]).allSatisfy{defaults.object(forKey:$0)==nil} &&
              defaults.data(forKey:remaining) != nil,"Removal clears only original profile keys")
        store = ProfileStore(defaults)
        check(store.id == b && store.key("shelfUnified") == remaining,"Launch without a legacy main row")
        let otherID = deleted.profiles.last!.id
        defaults.set("keep",forKey:"profile."+otherID+".assistant")
        let fresh = try change("reset",["id":b,"confirm":true])
        check(fresh.active != b && fresh.active == fresh.primary && fresh.profiles.first?.name == deleted.profiles.first?.name &&
              defaults.object(forKey:remaining) == nil && defaults.string(forKey:"profile."+otherID+".assistant")=="keep",
              "Reset renews the primary identity and preserves other viewers")
        let staleIDs = fresh.profiles.map(\.id)
        let single = try change("reset",["id":otherID,"confirm":true])
        check(single.active == fresh.active && single.profiles.last?.id != otherID &&
              defaults.object(forKey:"profile."+otherID+".assistant")==nil,"Resetting an inactive viewer leaves the current session intact")
        let ids = single.profiles.map(\.id)
        refused(try request("resetDevice",["ids":ids,"confirm":true]),"All-device reset needs a second confirmation")
        refused(try request("resetDevice",["ids":staleIDs,"confirm":true,"confirmation":"RESET"]),"Reject a stale device roster")
        defaults.set(false,forKey:"showNekoMenu")
        defaults.set("keep-installation",forKey:"mika.installation.v1")
        defaults.set("keep-update",forKey:"SUFeedURL")
        defaults.set("old",forKey:"profile."+single.active+".shelfUnified")
        let clean = try change("resetDevice",["ids":ids,"confirm":true,"confirmation":"RESET"])
        check(clean.profiles.count == 1 && clean.primary == clean.active && !ids.contains(clean.active) &&
              !clean.openPrimary && store.startingData("shelfUnified") == "{}","Start over with one clean local profile")
        check(defaults.object(forKey:"showNekoMenu")==nil && defaults.string(forKey:"mika.installation.v1")=="keep-installation" &&
              defaults.string(forKey:"SUFeedURL")=="keep-update" && defaults.string(forKey:"other.key")=="sin cambios",
              "Reset clears device preferences while preserving update integrity, quota and unrelated keys")
        check(defaults.data(forKey:"profiles.v1") == defaults.data(forKey:"profiles.v1.backup") &&
              ProfileStore(defaults).snapshot() == store.snapshot(),"Both restored indexes agree after reset")
        store.adoptIfAutomatic(identity:["name":"New arrival","avatar":23,"color":2])
        check(store.activeName=="New arrival" && store.activeIdentity["avatar"] as? Int == 23,
              "Fresh UUID profile supports automatic identity adoption")
        _ = try store.importHousehold([("Import",16,4)]) { _ in }
        let imported = try decoded(ProfileStore(defaults).snapshot())
        check(imported.profiles.last?.avatar == 16 && imported.profiles.last?.color == 4,
              "Household import preserves the avatar independently of its accent")
        try change("edit",["id":store.id,"avatar":1])
        check(ProfileStore(defaults).activeIdentity["avatar"] as? Int == 1,
              "Switching to an original avatar clears the extended selection")
        print("Profile tests passed",total)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -warnings-as-errors -parse-as-library Sources/NekoLanguage.swift Sources/ProfileStore.swift "$base/Profiles.swift" -o "$base/ProfileTests"
"$base/ProfileTests" -NekoLanguage es
"$base/ProfileTests" -NekoLanguage en
