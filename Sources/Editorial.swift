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

/// La misma proyección para todos los dispositivos. La consulta del usuario nunca forma parte de la petición.
actor SharedCatalog {
    private final class Transport: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session:URLSession, task:URLSessionTask, willPerformHTTPRedirection response:HTTPURLResponse,
                        newRequest request:URLRequest, completionHandler:@escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    static let shared:SharedCatalog = {
        #if CHECKS
        return SharedCatalog(file:nil, enabled:false)
        #else
        let root = FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask).first
        let file = root?.appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.neko",isDirectory:true)
            .appendingPathComponent("affinities-v1.json")
        return SharedCatalog(file:file)
        #endif
    }()
    private static let url = URL(string:"https://neko-api.akadoshingames.co/v1/catalog/affinities")!
    private static let fresh:TimeInterval = 6*3600
    private static let oldest:TimeInterval = 7*86400
    private static let limit = 1_048_576
    private let session:URLSession
    private let file:URL?
    private let enabled:Bool
    private let now:@Sendable () -> Date
    private var current:Projection?
    private var pending:Task<Projection,Error>?
    private var retryAt = Date.distantPast
    private var loaded = false
    private struct Projection:Sendable {
        let data:Data
        let stamp:Date
        let etag:String
        var json:String { String(decoding:data,as:UTF8.self) }
    }

    init(file:URL?,session:URLSession?=nil,enabled:Bool=true,now:@escaping @Sendable () -> Date = { Date() }) {
        self.file=file
        self.enabled=enabled
        self.now=now
        if let session { self.session=session }
        else {
            let config=URLSessionConfiguration.ephemeral
            config.httpCookieStorage=nil
            config.httpShouldSetCookies=false
            config.urlCredentialStorage=nil
            config.urlCache=nil
            config.allowsConstrainedNetworkAccess=false
            config.timeoutIntervalForRequest=5
            config.timeoutIntervalForResource=8
            self.session=URLSession(configuration:config,delegate:Transport(),delegateQueue:nil)
        }
    }

    func affinities() async throws -> String {
        guard enabled else { throw URLError(.resourceUnavailable) }
        let time=now()
        if !loaded {
            loaded=true
            if let file,let fd=try? FileHandle(forReadingFrom:file) {
                defer { try? fd.close() }
                if let attrs=try? file.resourceValues(forKeys:[.contentModificationDateKey]),
                   let stamp=attrs.contentModificationDate,
                   let bytes=try? fd.read(upToCount:Self.limit+1) {
                    current=Self.validate(bytes,stamp)
                }
            }
        }
        if let cached=current {
            let age=time.timeIntervalSince(cached.stamp)
            if age>=0 && age<Self.fresh { return cached.json }
            if age<0 || age>=Self.oldest { current=nil }
        }
        if let pending { return try await pending.value.json }
        if time<retryAt {
            if let current { return current.json }
            throw URLError(.resourceUnavailable)
        }
        let task=Task(priority:.utility) { [self] in
            defer { pending=nil }
            do {
                let projection=try await fetch()
                current=projection
                if let file {
                    try? FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
                    try? projection.data.write(to:file,options:.atomic)
                }
                return projection
            } catch {
                retryAt=now().addingTimeInterval(300)
                if let current { return current }
                throw error
            }
        }
        pending=task
        return try await task.value.json
    }

    private static func validate(_ data:Data,_ stamp:Date) -> Projection? {
        guard data.count<=limit,
              let payload=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              payload["version"] as? Int == 1,
              let build=payload["build"] as? String,build.range(of:#"^[a-f0-9]{16}$"#,options:.regularExpression) != nil,
              let rows=payload["rows"] as? [[Any]],(1...8000).contains(rows.count),
              rows.enumerated().allSatisfy({ i,r in
                  guard r.count==5, let slug=r[0] as? String,(1...156).contains(slug.utf8.count),
                        let year=r[1] as? Int,(1900...2100).contains(year),
                        let aliases=r[2] as? [String],aliases.count<=5,aliases.allSatisfy({ $0.utf8.count<=480 }),
                        let links=r[3] as? [Int],links.count<=8,links.allSatisfy({ rows.indices.contains($0) && $0 != i }),
                        let vectors=r[4] as? Int,(0...links.count).contains(vectors)
                  else { return false }
                  return true
              })
        else { return nil }
        return Projection(data:data,stamp:stamp,etag:"\"" + build + "\"")
    }

    private func fetch() async throws -> Projection {
        var request=URLRequest(url:Self.url,cachePolicy:.reloadIgnoringLocalCacheData)
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        if let current { request.setValue(current.etag,forHTTPHeaderField:"If-None-Match") }
        let (stream,response)=try await session.bytes(for:request)
        defer { stream.task.cancel() }
        guard let http=response as? HTTPURLResponse,http.url==Self.url else { throw URLError(.badServerResponse) }
        if http.statusCode==304,let current,http.value(forHTTPHeaderField:"ETag")?.replacingOccurrences(of:"W/",with:"")==current.etag {
            return Projection(data:current.data,stamp:now(),etag:current.etag)
        }
        guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=Int64(Self.limit)
        else { throw URLError(.badServerResponse) }
        var data=Data()
        data.reserveCapacity(384*1024)
        for try await byte in stream {
            guard data.count<Self.limit else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        guard let projection=Self.validate(data,now()) else { throw URLError(.cannotParseResponse) }
        return projection
    }
}
