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
    var activeName:String { directory.profiles.first{$0.id==id}?.name ?? "Mi perfil" }
    var main: Bool { id == "main" }

    init(_ defaults: UserDefaults) {
        self.defaults = defaults
        if let loaded = Self.read(defaults.data(forKey:Self.index)) {
            directory = loaded
        } else {
            let first = Profile(id:"main", name:"Mi perfil", avatar:0, color:0, created:Self.dateFormat.string(from:Date()))
            directory = Self.read(defaults.data(forKey:Self.backup)) ?? Directory(active:first.id, profiles:[first])
            save()
        }
    }

    // El perfil principal conserva directamente la biblioteca de las versiones anteriores.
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
        // El índice contiene exclusivamente cadenas y enteros ya validados.
        return try! encoder.encode(directory)
    }

    private func save() {
        let data = encoded()
        defaults.set(data,forKey:Self.index)
        defaults.set(data,forKey:Self.backup)
    }

    func snapshot() -> String { String(decoding:encoded(),as:UTF8.self) }

    @discardableResult func change(_ json: String) throws -> String {
        guard json.utf8.count <= 4096, let request = try? JSONDecoder().decode(Request.self,from:Data(json.utf8)) else {
            throw Failure("No se pudo leer la solicitud de perfil.")
        }
        guard request.active == id, defaults.data(forKey:Self.index) == encoded() else {
            throw Failure("El perfil cambió. Vuelve a abrir el selector.")
        }
        let index = directory.profiles.firstIndex { $0.id == request.id }
        var removed: String?
        switch request.action {
        case .create, .edit:
            let existing: Profile?
            if request.action == .edit {
                guard let index else { throw Failure("Este perfil ya no existe.") }
                existing = directory.profiles[index]
            } else {
                guard directory.profiles.count < Self.limit else { throw Failure("Puedes tener hasta ocho perfiles.") }
                existing = nil
            }
            guard let name = Self.displayName(request.name ?? existing?.name ?? "") else {
                throw Failure("Escribe un nombre visible de hasta 24 caracteres.")
            }
            guard !directory.profiles.contains(where:{
                $0.id != existing?.id && Self.identity($0.name) == Self.identity(name)
            }) else { throw Failure("Ya hay un perfil con ese nombre.") }
            let avatar = request.avatar ?? existing?.avatar ?? 0
            let color = request.color ?? existing?.color ?? 0
            guard (0...7).contains(avatar), (0...7).contains(color) else {
                throw Failure("Elige un avatar y un color disponibles.")
            }
            let profile = Profile(id:existing?.id ?? UUID().uuidString.lowercased(), name:name, avatar:avatar, color:color,
                                  created:existing?.created ?? Self.dateFormat.string(from:Date()))
            if request.action == .edit, let index {
                directory.profiles[index] = profile
            } else {
                directory.profiles.append(profile)
                directory.active = profile.id
            }
        case .switch:
            guard let index else { throw Failure("Este perfil ya no existe.") }
            directory.active = directory.profiles[index].id
        case .delete:
            guard let index else { throw Failure("Este perfil ya no existe.") }
            let target = directory.profiles[index].id
            guard target != "main" else { throw Failure("El perfil principal siempre se conserva.") }
            guard target != id else { throw Failure("Cambia de perfil antes de eliminar este.") }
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

// Toda la compatibilidad de lectura se limita a esta frontera de importación.
// Un perfil nuevo jamás consulta los datos del principal.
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
