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
        check(Set(json.keys) == ["profiles","active"] && Set(firstJSON.keys) == ["id","name","avatar","color","created"],
              "Only public information about the selector")
        let edit = try change("edit",["id":"main","name":"  Léa   Ruiz  ","avatar":7,"color":5])
        check(edit.profiles[0].name == "Léa Ruiz" && edit.profiles[0].created == first.created &&
              edit.profiles[0].avatar == 7 && edit.profiles[0].color == 5 && store.main,
              "Editing preserves identity and date and normalizes spacing")
        for invalid in ["","  ","\nLuz","Sol\tMía","\u{200B}","\u{202E}A","\u{FE0F}","a\u{2028}b",String(repeating:"星",count:25)] {
            refused(try request("create",["name":invalid]),"Invisible, overlong or control-bearing name")
        }
        refused(try request("create",["name":" LE\u{0301}A    RUIZ "]),"Avoid duplicates even with Unicode equivalent")
        for invalid in [["avatar":8],["avatar":-1],["color":8],["color":-1]] {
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
        let child = try change("create",["id":"main","name":"日向","avatar":3,"color":7])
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
        check(update.active == b && update.profiles[1].avatar == 3 && update.profiles[1].color == 6 &&
              update.profiles[1].name == "日向","Partial editing of an inactive profile")
        refused(try request("edit",["id":a,"name":"léa ruiz"]),"Do not rename with the same name as another profile")
        refused(try request("delete",["id":b]),"Do not delete the profile in use")
        refused(try request("delete",["id":"main"]),"Do not delete the main profile even if it is inactive")
        store = ProfileStore(defaults)
        let restored = try decoded(store.snapshot())
        check(restored == update && store.id == b && store.key("shelfUnified") == remaining,
              "Last profile is retained when restarted")
        try change("switch",["id":a])
        check(store.id == a && scoped == keys.map(store.key) &&
              scoped.allSatisfy { defaults.data(forKey:$0) == Data("privado.perfil.2".utf8) },
              "Switching loads only the selected profile")
        try change("switch",["id":"main"])
        let after = try change("delete",["id":a])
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
        print("Profile tests passed",total)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -warnings-as-errors -parse-as-library Sources/NekoLanguage.swift Sources/ProfileStore.swift "$base/Profiles.swift" -o "$base/ProfileTests"
"$base/ProfileTests" -NekoLanguage es
"$base/ProfileTests" -NekoLanguage en
