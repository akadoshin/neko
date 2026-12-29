import Foundation

// Both v1 directories are read by older releases that reject the entire roster
// for an unknown avatar. Only storage uses the compatible pair of fields.
protocol AvatarRecord {
    var avatar: Int { get set }
    var extendedAvatar: Int? { get set }
}

enum ProfileAppearance {
    static let legacyCount = 8
    static let avatars = 0..<24
    // WebKit bridges JSON booleans as NSNumber, which also casts to Int.
    static func index(_ value: Any?) -> Int? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        return number as? Int
    }

    static func accepts(avatar: Int, color: Int) -> Bool {
        avatars.contains(avatar) && (0..<8).contains(color)
    }
}

extension AvatarRecord {
    var forStorage: Self {
        guard avatar >= ProfileAppearance.legacyCount else { return self }
        var row = self
        row.extendedAvatar = avatar
        row.avatar = avatar % ProfileAppearance.legacyCount
        return row
    }

    var forDisplay: Self {
        guard let extendedAvatar else { return self }
        var row = self
        if extendedAvatar >= ProfileAppearance.legacyCount,
           extendedAvatar % ProfileAppearance.legacyCount == avatar,
           ProfileAppearance.avatars.contains(extendedAvatar) {
            row.avatar = extendedAvatar
        }
        row.extendedAvatar = nil
        return row
    }
}

@MainActor final class ProfileStore {
    private struct Profile: Codable, AvatarRecord {
        let id: String
        var name: String
        var avatar: Int
        var extendedAvatar: Int?
        var color: Int
        let created: String
    }

    private struct Directory: Codable {
        var active: String
        var profiles: [Profile]
        var primary: String
        var openPrimary: Bool

        init(first: Profile) {
            active = first.id
            primary = first.id
            profiles = [first]
            openPrimary = false
        }

        init(from decoder: Decoder) throws {
            let box = try decoder.container(keyedBy: CodingKeys.self)
            active = try box.decode(String.self, forKey:.active)
            profiles = try box.decode([Profile].self, forKey:.profiles)
            primary = try box.decodeIfPresent(String.self, forKey:.primary) ?? "main"
            openPrimary = try box.decodeIfPresent(Bool.self, forKey:.openPrimary) ?? false
        }
    }

    private struct Request: Decodable {
        enum Action: String, Decodable { case create, edit, `switch`, primary, startup, delete, reset, resetDevice }
        let action: Action
        let active: String
        let id: String?
        let name: String?
        let avatar: Int?
        let color: Int?
        let openPrimary: Bool?
        let confirm: Bool?
        let confirmation: String?
        let ids: [String]?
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
    var beforeRemoving: (([String], Bool) throws -> Void)?
    var afterRemoving: (([String], Bool) -> Void)?
    var id: String { directory.active }
    var activeName:String { directory.profiles.first{$0.id==id}?.name ?? NekoLanguage.text("My profile") }
    var main: Bool { id == directory.primary }

    var activeIdentity:[String:Any] {
        guard let row=directory.profiles.first(where:{$0.id==id}) else{return [:]}
        return ["name":row.name, "avatar":row.avatar, "color":row.color]
    }

    // Only replace the generated name on a fresh installation. Editing a
    // profile locally, including changing just the avatar, ends this behavior.
    func adoptIfAutomatic(identity:[String:Any]) {
        guard let first=directory.profiles.first, first.id == id,
              defaults.string(forKey:Self.automaticName)==first.name,
              defaults.data(forKey:Self.index)==encoded(), first.avatar==0, first.color==0,
              let raw=identity["name"] as? String, let name=Self.displayName(raw),
              let avatar=ProfileAppearance.index(identity["avatar"]), let color=ProfileAppearance.index(identity["color"]),
              ProfileAppearance.accepts(avatar:avatar, color:color),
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
            guard let base=Self.displayName(row.name), ProfileAppearance.accepts(avatar:row.avatar, color:row.color) else {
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
                directory = Directory(first:first)
                defaults.set(first.name,forKey:Self.automaticName)
            }
        }
        // Apply the launch choice only when opening the store, never when
        // refreshing the WebView or returning from the player.
        if directory.openPrimary { directory.active = directory.primary }
        if defaults.data(forKey:Self.index) != encoded() || defaults.data(forKey:Self.backup) != encoded() {
            save()
        }
        refreshDefaultName()
    }

    // Only the initial name generated on this device follows a language change.
    // Treat existing unmarked directories and any user edit as authoritative.
    func refreshDefaultName() {
        let label=NekoLanguage.text("My profile")
        guard let first=directory.profiles.first, first.name != label,
              defaults.string(forKey:Self.automaticName)==first.name,
              defaults.data(forKey:Self.index)==encoded(),
              !directory.profiles.dropFirst().contains(where:{ Self.identity($0.name)==Self.identity(label) }) else {return}
        directory.profiles[0].name=label
        save()
        defaults.set(label,forKey:Self.automaticName)
    }

    // "main" owns the original unprefixed library for its entire lifetime.
    // A device preference never moves keys, downloads or remote member IDs.
    private static func prefix(_ id: String) -> String { "profile.\(id)." }
    func key(_ name: String) -> String { id == "main" ? name : Self.prefix(id) + name }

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
        guard let data, data.count <= 32_768, var value = try? JSONDecoder().decode(Directory.self,from:data),
              !value.profiles.isEmpty, value.profiles.count <= limit,
              !value.profiles.dropFirst().contains(where: { $0.id == "main" }) else { return nil }
        value.profiles = value.profiles.map(\.forDisplay)
        var ids = Set<String>(), names = Set<String>()
        for p in value.profiles {
            guard p.id == "main" || UUID(uuidString:p.id)?.uuidString.lowercased() == p.id,
                  ids.insert(p.id).inserted, displayName(p.name) == p.name,
                  names.insert(identity(p.name)).inserted, ProfileAppearance.accepts(avatar:p.avatar, color:p.color),
                  let date = dateFormat.date(from:p.created), dateFormat.string(from:date) == p.created else { return nil }
        }
        return ids.contains(value.active) && ids.contains(value.primary) ? value : nil
    }

    private func encoded(forStorage: Bool = true) -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        var value = directory
        if forStorage { value.profiles = value.profiles.map(\.forStorage) }
        // The index contains only validated strings and integers.
        return try! encoder.encode(value)
    }

    private func save() {
        let data = encoded()
        defaults.set(data,forKey:Self.index)
        defaults.set(data,forKey:Self.backup)
    }

    func snapshot() -> String { String(decoding:encoded(forStorage:false),as:UTF8.self) }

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
        var removed = [String]()
        let wholeDevice = request.action == .resetDevice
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
            guard ProfileAppearance.accepts(avatar:avatar, color:color) else {
                throw Failure(NekoLanguage.text("Choose an available avatar and color."))
            }
            let profile = Profile(id:existing?.id ?? UUID().uuidString.lowercased(), name:name, avatar:avatar, color:color,
                                  created:existing?.created ?? Self.dateFormat.string(from:Date()))
            if request.action == .edit, let index {
                if index == 0 {defaults.removeObject(forKey:Self.automaticName)}
                directory.profiles[index] = profile
            } else {
                directory.profiles.append(profile)
                directory.active = profile.id
            }
        case .switch:
            guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
            directory.active = directory.profiles[index].id
        case .primary:
            guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
            directory.primary = directory.profiles[index].id
            directory.openPrimary = true
        case .startup:
            guard let launch = request.openPrimary else { throw Failure(NekoLanguage.text("Couldn't read the profile request.")) }
            directory.openPrimary = launch
        case .delete, .reset, .resetDevice:
            guard request.confirm == true else { throw Failure(NekoLanguage.text("Confirm the removal on this device.")) }
            var draft = directory
            if wholeDevice {
                removed = directory.profiles.map(\.id)
                guard request.id == nil, request.confirmation == "RESET", request.ids == removed else {
                    throw Failure(NekoLanguage.text("The profile changed. Reopen the profile picker."))
                }
                let first = Profile(id:UUID().uuidString.lowercased(),name:NekoLanguage.text("My profile"),
                                    avatar:0,color:0,created:Self.dateFormat.string(from:Date()))
                draft = Directory(first:first)
            } else {
                guard let index else { throw Failure(NekoLanguage.text("This profile no longer exists.")) }
                let target = directory.profiles[index]
                removed = [target.id]
                if request.action == .delete {
                    guard target.id != directory.primary else {
                        throw Failure(NekoLanguage.text("Choose another primary profile before deleting this one."))
                    }
                    draft.profiles.remove(at:index)
                    if id == target.id { draft.active = draft.primary }
                } else {
                    let fresh = UUID().uuidString.lowercased()
                    draft.profiles[index] = Profile(id:fresh,name:target.name,avatar:target.avatar,color:target.color,
                                                    created:Self.dateFormat.string(from:Date()))
                    if id == target.id { draft.active = fresh }
                    if draft.primary == target.id { draft.primary = fresh }
                }
            }
            try beforeRemoving?(removed,wholeDevice)
            if removed.contains(directory.profiles[0].id) { defaults.removeObject(forKey:Self.automaticName) }
            clearLocalData(removed, wholeDevice:wholeDevice)
            if wholeDevice { defaults.set(draft.profiles[0].name,forKey:Self.automaticName) }
            directory = draft
        }
        save()
        if wholeDevice { refreshDefaultName() }
        if !removed.isEmpty { afterRemoving?(removed,wholeDevice) }
        return snapshot()
    }

    private func clearLocalData(_ removed:[String], wholeDevice:Bool) {
        let prefixes = removed.map(Self.prefix)
        for key in defaults.dictionaryRepresentation().keys {
            if (wholeDevice && key.hasPrefix("profile.")) || prefixes.contains(where:key.hasPrefix) {
                defaults.removeObject(forKey:key)
            }
        }
        if wholeDevice || removed.contains("main") {
            for key in ["saved","shelf2","shelfHL","shelfUnified","premiereReceipts","sofa.receipts","serverStats","compatibility","assistant"] {
                defaults.removeObject(forKey:key)
            }
        }
        if wholeDevice {
            for key in [NekoLanguage.key,"showNekoDesk","showNekoTitles","showNekoMenu","pinNekoDesk",
                        "miniWindowFrame","DuoWindow.position"] {
                defaults.removeObject(forKey:key)
            }
        }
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
        guard id == "main", name == "shelf2" else { return "{}" }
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
        guard id == "main" else { return }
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
        guard id == "main" else {return "{}"}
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
