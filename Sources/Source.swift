import Foundation

enum Source {
    static let url = URL(string:"https://jkanime.net/")!
    static let hosts = ["cdn.dotanborito.net", "voe.sx", "www.yourupload.com", "ghbrisk.com",
                        "hqq.ac", "www.mp4upload.com", "ryderjet.com", "mega.nz",
                        "player.zilla-networks.com", "byselapuix.com", "streamtape.com",
                        "ok.ru", "vgfplay.com", "mixdroop.bz", "nhplayer.com"]
    static let frames = (["jkanime.net"] + hosts).map { "https://" + $0 }.joined(separator:" ")
    static let images = "https://cdn.jkdesa.com https://jkanime.net https://cdn.hentaila.com https://s4.anilist.co https://cdn.myanimelist.net https://cdn.animeav1.com https://tioanime.com https://hentai.tv https://i.ytimg.com"

    static func permits(_ target: URL) -> Bool {
        guard target.scheme == "https", target.user == nil, target.password == nil,
              target.port == nil || target.port == 443, let host = target.host else { return false }
        if host == url.host { return true }
        if host == "ok.ru" { return target.path.range(of:#"^/videoembed/[0-9]+/?$"#, options:.regularExpression) != nil }
        if host == "nhplayer.com" { return target.path.range(of:#"^/v/[a-zA-Z0-9_-]+/?$"#, options:.regularExpression) != nil }
        return hosts.contains(host) && target.path.range(of: #"^/(play/|embed/|embed-|e/)[a-zA-Z0-9._-]+/?$"#, options:.regularExpression) != nil
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum SecondaryCatalog {
    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 12
        configuration.timeoutIntervalForResource = 17
        return URLSession(configuration:configuration, delegate:NoRedirects(), delegateQueue:nil)
    }()

    static func address(for path: String) -> URL? {
        guard path.utf8.count <= 3072, path.first == "/", !path.contains("#"),
              !path.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains),
              let parts = URLComponents(string:"https://hentaila.com" + path, encodingInvalidCharacters:false),
              parts.host == "hentaila.com", let url = parts.url else { return nil }
        let route = parts.percentEncodedPath
        if route == "/hub" || route.range(of: #"\A/media/[a-zA-Z0-9][a-zA-Z0-9_-]{0,290}(?:/[0-9]{1,5}(?:\.[0-9]+)?)?\z"#,options:.regularExpression) != nil {
            return parts.query == nil ? url : nil
        }
        guard route == "/catalogo" else { return nil }
        var seen = Set<String>()
        for item in parts.queryItems ?? [] {
            guard seen.insert(item.name).inserted, let value = item.value, !value.isEmpty,
                  !value.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains) else { return nil }
            switch item.name {
            case "search":
                guard value.utf16.count <= 160 else { return nil }
            case "genre":
                guard value.range(of:#"\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,290}\z"#,options:.regularExpression) != nil else { return nil }
            case "minYear","maxYear":
                guard value.range(of:#"\A(?:19|20)[0-9]{2}\z"#, options:.regularExpression) != nil else { return nil }
            case "letter":
                guard value.range(of:#"\A[A-Z]\z"#,options:.regularExpression) != nil else { return nil }
            case "page":
                guard value.range(of:#"\A[1-9][0-9]{0,9}\z"#,options:.regularExpression) != nil else { return nil }
            default:
                return nil
            }
        }
        return url
    }

    static func resolve(_ value: Any) -> URL? {
        if let path = value as? String { return address(for:path) }
        guard let body = value as? [String:String], let source = body["source"], let path = body["path"],
              let domain = ["av":"animeav1.com","tio":"tioanime.com","ht":"hentai.tv"][source],
              path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("#"), path.utf8.count <= 3072,
              !path.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains),
              let parts = URLComponents(string:"https://" + domain + path, encodingInvalidCharacters:false),
              parts.host == domain, let url = parts.url else { return nil }
        let route = parts.percentEncodedPath
        let slug = #"[a-zA-Z0-9][a-zA-Z0-9_-]{0,290}"#
        func valid(_ input:String, _ expression:String) -> Bool {
            input.range(of:"\\A(?:" + expression + ")\\z", options:.regularExpression) != nil
        }
        if route == "/" { return parts.query == nil ? url : nil }
        let fields:Set<String>
        switch source {
        case "av":
            if valid(route, "/media/" + slug + #"(?:/\d{1,5}(?:\.\d+)?)?"#) { return parts.query == nil ? url : nil }
            guard route == "/catalogo" else { return nil }
            fields = ["search","genre","minYear","maxYear","category","letter","page"]
        case "tio":
            if valid(route, "/anime/" + slug + "|/ver/" + slug + #"-\d{1,5}(?:\.\d+)?"#) { return parts.query == nil ? url : nil }
            guard route == "/directorio" else { return nil }
            fields = ["q","p","genero[]","year","type[]","status"]
        case "ht":
            if valid(route, "/series/" + slug) { return parts.query == nil ? url : nil }
            guard route == "/browse" || route == "/api/search" else { return nil }
            fields = route == "/browse" ? ["page"] : ["q","limit"]
        default: return nil
        }
        var seen = Set<String>()
        for item in parts.queryItems ?? [] {
            guard fields.contains(item.name), seen.insert(item.name).inserted, let val = item.value,
                  !val.isEmpty, !val.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains) else { return nil }
            let pattern:String
            switch item.name {
            case "q","search": guard val.utf16.count <= 160 else { return nil }; continue
            case "limit": pattern = "40"
            case "genre","genero[]": pattern = slug
            case "letter": pattern = "[A-Z]"
            case "page","p": pattern = "[1-9][0-9]{0,3}"
            case "category": pattern = "tv-anime|pelicula|ova|especial|ona"
            case "year": pattern = #"(?:19|20)\d\d,(?:19|20)\d\d"#
            case "minYear","maxYear": pattern = #"(?:19|20)\d\d"#
            case "type[]": pattern = "[0-3]"
            case "status": pattern = "[1-3]"
            default: return nil
            }
            if !valid(val,pattern) { return nil }
        }
        if route == "/api/search" && seen != fields { return nil }
        return url
    }

    static func fetch(_ url: URL) async throws -> String {
        var request = URLRequest(url:url)
        request.httpMethod = "GET"
        let mime = url.host == "hentai.tv" && url.path == "/api/search" ? "application/json" : "text/html"
        request.setValue(mime,forHTTPHeaderField:"Accept")
        let (data, response) = try await session.data(for:request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url,
              http.mimeType == mime, data.count <= 4_194_304,
              let html = String(data:data, encoding:.utf8) else { throw URLError(.badServerResponse) }
        return html
    }
}
