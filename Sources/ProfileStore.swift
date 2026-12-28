import Foundation

@MainActor final class ProfileStore {
    private struct Profile: Codable {
        let id: String
        var name: String
        var avatar: Int
        var color: Int
        let created: String
    }

    private struct Directory: Codable {
        var active: String
        var profiles: [Profile]
    }

    private struct Request: Decodable {
        enum Action: String, Decodable { case create, edit, `switch`, delete }
        let action: Action
        let active: String
        let id: String?
        let name: String?
        let avatar: Int?
        let color: Int?
    }

    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    private static let index = "profiles.v1"
    private static let backup = "profiles.v1.backup"
    private static let automaticName = "profiles.main.automaticName"
    private static let limit = 8
    private static let dateFormat: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier:"en_US_POSIX")
        f.calendar = Calendar(identifier:.gregorian)
        f.dateFormat = "yyyy-MM-dd"
        f.isLenient = false
        return f
    }()

    private let defaults: UserDefaults
    private var directory: Directory
    var beforeRemoving: ((String) throws -> Void)?
    var id: String { directory.active }
    var activeName:String { directory.profiles.first{$0.id==id}?.name ?? NekoLanguage.text("My profile") }
    var main: Bool { id == "main" }

    var activeIdentity:[String:Any] {
        guard let row=directory.profiles.first(where:{$0.id==id}) else{return [:]}
        return ["name":row.name, "avatar":row.avatar, "color":row.color]
    }

    // Only replace the generated name on a fresh installation. Editing a
    // profile locally, including changing just the avatar, ends this behavior.
    func adoptIfAutomatic(identity:[String:Any]) {
        guard main, let first=directory.profiles.first,
              defaults.string(forKey:Self.automaticName)==first.name,
              defaults.data(forKey:Self.index)==encoded(), first.avatar==0, first.color==0,
              let raw=identity["name"] as? String, let name=Self.displayName(raw),
              let avatar=identity["avatar"] as? Int, let color=identity["color"] as? Int,
              (0...7).contains(avatar), (0...7).contains(color),
              !directory.profiles.dropFirst().contains(where:{Self.identity($0.name)==Self.identity(name)})
        else {return}
        directory.profiles[0].name=name
        directory.profiles[0].avatar=avatar
        directory.profiles[0].color=color
        defaults.removeObject(forKey:Self.automaticName)
        save()
    }

    // Allocate fresh local IDs even for a matching name. A name is never
    // permission to merge two people's libraries. Commit only after the caller
    // has staged every account link. Keep the currently active profile.
    func importHousehold(_ members:[(name:String, avatar:Int, color:Int)],
                         link:([String]) throws -> Void) throws -> Int {
        guard defaults.data(forKey:Self.index)==encoded() else {
            throw Failure(NekoLanguage.text("The profile changed. Reopen the profile picker."))
        }
        var draft=directory
        var allocated=[String]()
        var names=Set(draft.profiles.map{Self.identity($0.name)})
        for row in members.prefix(Self.limit-draft.profiles.count) {
            guard let base=Self.displayName(row.name), (0...7).contains(row.avatar), (0...7).contains(row.color) else {
                throw Failure(NekoLanguage.text("Couldn't read the profile request."))
            }
            var name=base
            var suffix=2
            while names.contains(Self.identity(name)) {
                let ending=" (\(suffix))"
                name=String(base.prefix(24-ending.count)).trimmingCharacters(in:.whitespaces)+ending
                suffix+=1
            }
            names.insert(Self.identity(name))
            let localID=UUID().uuidString.lowercased()
            allocated.append(localID)
            draft.profiles.append(Profile(id:localID,name:name,avatar:row.avatar,color:row.color,
                                          created:Self.dateFormat.string(from:Date())))
        }
        guard !allocated.isEmpty else{return 0}
        // Reject an oversized directory before writing any Keychain references.
        guard Self.read(try JSONEncoder().encode(draft)) != nil else {
            throw Failure(NekoLanguage.text("Couldn't read the profile request."))
        }
        try link(allocated)
        directory=draft
        save()
        return allocated.count
    }

    init(_ defaults: UserDefaults) {
        self.defaults = defaults
        if let loaded = Self.read(defaults.data(forKey:Self.index)) {
            directory = loaded
        } else {
            let first = Profile(id:"main", name:NekoLanguage.text("My profile"), avatar:0, color:0, created:Self.dateFormat.string(from:Date()))
            if let backup = Self.read(defaults.data(forKey:Self.backup)) {
                directory = backup
            } else {
                directory = Directory(active:first.id,profiles:[first])
                defaults.set(first.name,forKey:Self.automaticName)
            }
            save()
        }
        refreshDefaultName()
    }

    // Only the initial name generated on this device follows a language change.
    // Treat existing unmarked directories and any user edit as authoritative.
    func refreshDefaultName() {
        let label=NekoLanguage.text("My profile")
        guard let first=directory.profiles.first, first.id=="main", first.name != label,
              defaults.string(forKey:Self.automaticName)==first.name,
              defaults.data(forKey:Self.index)==encoded(),
              !directory.profiles.dropFirst().contains(where:{ Self.identity($0.name)==Self.identity(label) }) else {return}
        directory.profiles[0].name=label
        save()
        defaults.set(label,forKey:Self.automaticName)
    }

    // Keep the library from earlier versions on the primary profile.
    private static func prefix(_ id: String) -> String { "profile.\(id)." }
    func key(_ name: String) -> String { main ? name : Self.prefix(id) + name }

    private static func displayName(_ raw: String) -> String? {
        guard raw.utf8.count <= 1024, !raw.unicodeScalars.contains(where:{
            CharacterSet.controlCharacters.contains($0) || CharacterSet.newlines.contains($0)
        }) else { return nil }
        let name = raw.precomposedStringWithCanonicalMapping.split(whereSeparator:{ $0.isWhitespace }).joined(separator:" ")
        guard (1...24).contains(name.count), name.unicodeScalars.contains(where:{
            !$0.properties.isWhitespace && !$0.properties.isDefaultIgnorableCodePoint &&
            !CharacterSet.nonBaseCharacters.contains($0)
        }) else { return nil }
        return name
    }

    private static func identity(_ name: String) -> String {
        let folded = name.folding(options:[.caseInsensitive,.widthInsensitive],locale:Locale(identifier:"es_CO"))
        return String(folded.unicodeScalars.filter { !$0.properties.isDefaultIgnorableCodePoint })
    }

    private static func read(_ data: Data?) -> Directory? {
        guard let data, data.count <= 32_768, let value = try? JSONDecoder().decode(Directory.self,from:data),
              value.profiles.first?.id == "main", value.profiles.count <= limit else { return nil }
        var ids = Set<String>(), names = Set<String>()
        for p in value.profiles {
            guard p.id == "main" || UUID(uuidString:p.id)?.uuidString.lowercased() == p.id,
                  ids.insert(p.id).inserted, displayName(p.name) == p.name,
                  names.insert(identity(p.name)).inserted, (0...7).contains(p.avatar), (0...7).contains(p.color),
                  let date = dateFormat.date(from:p.created), dateFormat.string(from:date) == p.created else { return nil }
        }
        return ids.contains(value.active) ? value : nil
    }

    private func encoded() -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        // The index contains only validated strings and integers.
        return try! encoder.encode(directory)
    }

    private func save() {
        let data = encoded()
        defaults.set(data,forKey:Self.index)
        defaults.set(data,forKey:Self.backup)
    }

    func snapshot() -> String { String(decoding:encoded(),as:UTF8.self) }

    // Write only a bounded receipt for a consenting profile on this device.
    // The receiver merges it into its own shelf on activation. Never return a
    // second profile's history, preferences or account credentials.
    func sofa(_ body:[String:Any])->[String:Any] {
        let invalid:[String:Any]=["ok":false,"error":"invalid"]
        guard let op=body["op"] as? String else{return invalid}
        var target=id
        if op=="localStore" {
            guard let other=body["profile"] as? String,other != id,
                  directory.profiles.contains(where:{$0.id==other}) else{return invalid}
            target=other
        }
        let prefix=target=="main" ? "":Self.prefix(target)
        let key=prefix+"sofa.receipts"
        var rows=defaults.data(forKey:key).flatMap{try? JSONSerialization.jsonObject(with:$0) as? [[String:Any]]} ?? []
        switch op {
        case "localRead": return ["ok":true,"rows":rows]
        case "localAck":
            guard let ids=body["ids"] as? [String] else{return invalid}
            rows.removeAll{ids.contains($0["recordId"] as? String ?? "")}
        case "localStore":
            guard let row=body["receipt"] as? [String:Any],let record=row["recordId"] as? String,
                  UUID(uuidString:record) != nil,let item=row["item"] as? [String:Any],
                  ["jk","av","tio"].contains(item["source"] as? String ?? ""),
                  JSONSerialization.isValidJSONObject(row),
                  let data=try? JSONSerialization.data(withJSONObject:row),data.count<=12288 else{return invalid}
            for source in ["shelfUnified","shelf2"] {
                if let raw=defaults.data(forKey:prefix+source),
                   let shelf=try? JSONSerialization.jsonObject(with:raw) as? [String:Any] {
                    if shelf["remember"] as? Bool==false {return ["ok":true]}
                    break
                }
            }
            rows.removeAll{$0["recordId"] as? String==record}
            rows.append(row)
            rows=Array(rows.suffix(48))
        default: return invalid
        }
        guard let blob=try? JSONSerialization.data(withJSONObject:rows) else{return invalid}
        defaults.set(blob,forKey:key)
        return ["ok":defaults.data(forKey:key)==blob]
    }

    @discardableResult func change(_ json: String) throws -> String {
        guard json.utf8.count <= 4096, let request = try? JSONDecoder().decode(Request.self,from:Data(json.utf8)) else {
            throw Failure(NekoLanguage.text("Couldn't read the profile request."))
        }
        guard request.active == id, defaults.data(forKey:Self.index) == encoded() else {
            throw Failure(NekoLanguage.text("The profile changed. Reopen the profile picker."))
        }
        let index = directory.profiles.firstIndex { $0.id == request.id }
        var removed: String?
        switch request.action {
        case .create, .edit:
            let existing: Profile?
            if request.action == .edit {
                guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
                existing = directory.profiles[index]
            } else {
                guard directory.profiles.count < Self.limit else { throw Failure(NekoLanguage.text("You can have up to eight profiles.")) }
                existing = nil
            }
            guard let name = Self.displayName(request.name ?? existing?.name ?? "") else {
                throw Failure(NekoLanguage.text("Enter a visible name of up to 24 characters."))
            }
            guard !directory.profiles.contains(where:{
                $0.id != existing?.id && Self.identity($0.name) == Self.identity(name)
            }) else { throw Failure(NekoLanguage.text("Another profile already has this name.")) }
            let avatar = request.avatar ?? existing?.avatar ?? 0
            let color = request.color ?? existing?.color ?? 0
            guard (0...7).contains(avatar), (0...7).contains(color) else {
                throw Failure(NekoLanguage.text("Choose an available avatar and color."))
            }
            let profile = Profile(id:existing?.id ?? UUID().uuidString.lowercased(), name:name, avatar:avatar, color:color,
                                  created:existing?.created ?? Self.dateFormat.string(from:Date()))
            if request.action == .edit, let index {
                if existing?.id=="main" {defaults.removeObject(forKey:Self.automaticName)}
                directory.profiles[index] = profile
            } else {
                directory.profiles.append(profile)
                directory.active = profile.id
            }
        case .switch:
            guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
            directory.active = directory.profiles[index].id
        case .delete:
            guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
            let target = directory.profiles[index].id
            guard target != "main" else { throw Failure(NekoLanguage.text("The primary profile can't be deleted.")) }
            guard target != id else { throw Failure(NekoLanguage.text("Switch profiles before deleting this one.")) }
            try beforeRemoving?(target)
            removed = directory.profiles.remove(at:index).id
        }
        save()
        if let removed {
            let prefix = Self.prefix(removed)
            for key in defaults.dictionaryRepresentation().keys where key.hasPrefix(prefix) {
                defaults.removeObject(forKey:key)
            }
        }
        return snapshot()
    }
}

// Keep compatibility reads at this import boundary.
// A new profile never reads data from the primary one.
extension ProfileStore {
    private struct ArchivedLink: Decodable {
        let url: URL
        let name: String
    }
    func startingData(_ name: String) -> String {
        if let data = defaults.data(forKey:key(name)), let json = String(data:data,encoding:.utf8),
           (try? JSONSerialization.jsonObject(with:data)) is [String:Any] { return json }
        guard main, name == "shelf2" else { return "{}" }
        var old = [[String: String]]()
        if let data = defaults.data(forKey:"saved"), let items = try? JSONDecoder().decode([ArchivedLink].self, from:data) {
            for item in items {
                guard item.url.host == "jkanime.net", let slug = item.url.pathComponents.dropFirst().first,
                    !["buscar","directorio","genero","temporada","studio"].contains(slug),
                    slug.range(of:"^[a-zA-Z0-9._-]+$", options:.regularExpression) != nil else { continue }
                let num = item.url.pathComponents.count > 2 ? item.url.lastPathComponent : ""
                old.append(["slug":slug, "title":item.name, "number":num])
            }
        }
        guard !old.isEmpty, let data = try? JSONSerialization.data(withJSONObject:["saved":old]) else { return "{}" }
        return String(decoding:data,as:UTF8.self)
    }

    func clearArchivedProgress() {
        guard main else { return }
        for key in ["shelf2", "shelfHL"] {
            guard let data = defaults.data(forKey:key),
                  var original = (try? JSONSerialization.jsonObject(with:data)) as? [String:Any],
                  original["history"] != nil else { continue }
            original["history"] = [Any]()
            if let cleaned = try? JSONSerialization.data(withJSONObject:original) {
                defaults.set(cleaned,forKey:key)
            }
        }
    }

    func archiveForImport() -> String {
        guard main else {return "{}"}
        let shelf=defaults.data(forKey:key("shelfUnified")).flatMap{try? JSONSerialization.jsonObject(with:$0) as? [String:Any]}
        let migrated=shelf?["history"] is [Any] && shelf?["saved"] is [Any]
        var archive=[String:Any]()
        for (source,name) in [("jk","shelf2"),("hl","shelfHL")] {
            if migrated && defaults.data(forKey:name)==nil {continue}
            let bytes=Data(startingData(name).utf8)
            guard let sourceData=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any], !sourceData.isEmpty else {continue}
            if migrated {
                if let history=sourceData["history"] as? [Any], !history.isEmpty {archive["hasProgress"]=true}
            } else { archive[source]=sourceData }
        }
        guard let data=try? JSONSerialization.data(withJSONObject:archive) else {return "{}"}
        return String(decoding:data,as:UTF8.self)
    }
}
