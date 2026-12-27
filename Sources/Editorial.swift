import Foundation

enum EditorialPolicy {
    static let vocabulary = ["Amistad", "Familia", "Rivalidad", "Superación", "Vida escolar",
        "Viajes en el tiempo", "Otros mundos", "Supervivencia", "Investigación", "Artes marciales",
        "Magia", "Robots", "Espacio", "Mundo laboral", "Cocina", "Aventura histórica", "Deportes de equipo"]

    static func fold(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive, .widthInsensitive], locale: Locale(identifier: "es"))
    }

    static func allowed(_ text: String, _ range: ClosedRange<Int>) -> Bool {
        let unsafe = #"[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@]|https?:|www\.|/users/|/home/|(?:\d[\s().-]*){7}|18\s*\+|\+\s*18\b|\b(?:sk-|sess-|bearer\s|auth[_ -]?token|api[_ -]?key|private key|secret[_ -]?key)|\b(?:hentai\w*|ecchi|erotic[ao]?|nsfw|adults?|adult[ao]s?|explicit sex|sexo explicito|porn\w*|xxx|r[- ]?18|contrasena|correo|telefono|celular|direccion|usuario|identificacion|tarjeta|password|documento|domicilio|clave|codigo de acceso|me llamo|mi nombre es|email|token|codigo de seguridad|cuenta bancaria)\b"#
        return range.contains(text.utf16.count) && text == text.trimmingCharacters(in: .whitespacesAndNewlines) &&
            fold(text).range(of: unsafe, options: .regularExpression) == nil
    }

    static func validAssessment(themes: [String], line: String) -> Bool {
        (1...4).contains(themes.count) && Set(themes).count == themes.count &&
        themes.allSatisfy(vocabulary.contains) && allowed(line, 15...180) &&
        line.range(of: #"[#{}\[\]|\\/\x60]"#, options:.regularExpression) == nil
    }
}

enum Editorial {
    private struct FileIndex: Decodable { let version: Int; let items: [Row] }
    private struct Row: Codable {
        let title, type, provider, line: String
        let themes: [String]
        let year: Int
    }
    static func read(at file: URL) -> String {
        guard file.isFileURL else { return "[]" }
        let fd = file.withUnsafeFileSystemRepresentation { path in
            path.map { Darwin.open($0, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC) } ?? -1
        }
        guard fd >= 0 else { return "[]" }
        let stream = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        defer { try? stream.close() }
        var stat = Darwin.stat()
        guard fstat(fd, &stat) == 0, stat.st_mode & S_IFMT == S_IFREG, (1...1_000_000).contains(stat.st_size),
              let data=try? stream.read(upToCount:1_000_001), data.count==stat.st_size,
              let index=try? JSONDecoder().decode(FileIndex.self,from:data),
              index.version==1, index.items.count<=300 else { return "[]" }
        let rows=index.items.filter {
            ["openai","anthropic"].contains($0.provider) && ["película","serie"].contains($0.type) &&
            (1900...Calendar(identifier:.gregorian).component(.year,from:Date())+1).contains($0.year) &&
            EditorialPolicy.allowed($0.title, 1...180) &&
            EditorialPolicy.validAssessment(themes:$0.themes, line:$0.line)
        }
        guard let encoded=try? JSONEncoder().encode(rows) else { return "[]" }
        return String(decoding:encoded,as:UTF8.self)
    }
    static func load() -> String {
        #if CHECKS
        return "[]"
        #else
        guard let base=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first else { return "[]" }
        return read(at:base.appending(path:"Neko/Editorial.json"))
        #endif
    }
}
