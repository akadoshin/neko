import Foundation

private final class PlatformRequests: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor enum Platforms {
    private static var recent = [Date]()
    private static var retryAt = Date.distantPast
    private static var pending = [String:Task<String,Error>]()
    private static var cache = [String:(time:Date, result:String)]()
    private nonisolated static let endpoint = URL(string:"https://graphql.anilist.co/")!
    private nonisolated static let query = """
    query NekoPlatforms($title:String!) {
      Page(page:1,perPage:8) {
        media(type:ANIME,search:$title,isAdult:false) {
          id idMal title { romaji english native } synonyms seasonYear startDate { year month day }
          nextAiringEpisode { episode airingAt }
          format episodes coverImage { large } isAdult
          averageScore stats { scoreDistribution { score amount } }
          reviews(page:1,perPage:8,sort:[RATING_DESC]) { nodes { score } }
          externalLinks { site type language url }
          streamingEpisodes { site title url }
        }
      }
    }
    """
    private nonisolated static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 7
        config.timeoutIntervalForResource = 10
        config.httpMaximumConnectionsPerHost = 2
        return URLSession(configuration:config, delegate:PlatformRequests(), delegateQueue:nil)
    }()

    static func search(_ title:String) async throws -> String {
        guard title.utf16.count <= 160, !title.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains) else {
            throw URLError(.badURL)
        }
        let input = title.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !input.isEmpty else { throw URLError(.badURL) }
        let key = input.precomposedStringWithCanonicalMapping.lowercased()
        if let running = pending[key] { return try await running.value }
        let now = Date()
        cache = cache.filter { now.timeIntervalSince($0.value.time) < 300 }
        if let hit = cache[key] { return hit.result }
        recent.removeAll { now.timeIntervalSince($0) >= 60 }
        guard now >= retryAt, recent.count < 20, pending.count < 2 else { throw URLError(.resourceUnavailable) }
        recent.append(now)
        let task = Task { try await fetch(input) }
        pending[key] = task
        defer { pending[key] = nil }
        let result = try await task.value
        if cache.count >= 8, let first = cache.min(by: { $0.value.time < $1.value.time })?.key {
            cache[first] = nil
        }
        cache[key] = (Date(),result)
        return result
    }

    private static func respectLimit(_ response:HTTPURLResponse) {
        let remaining = response.value(forHTTPHeaderField:"X-RateLimit-Remaining")
        guard response.statusCode == 429 || response.statusCode == 503 || remaining == "0" else { return }
        let now = Date()
        var next = now
        if let delay = response.value(forHTTPHeaderField:"Retry-After") {
            if let seconds = Int(delay) {
                next = now.addingTimeInterval(TimeInterval(seconds))
            } else {
                let parser = DateFormatter()
                parser.locale = Locale(identifier:"en_US_POSIX")
                parser.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
                next = parser.date(from:delay) ?? now
            }
        }
        if let reset = response.value(forHTTPHeaderField:"X-RateLimit-Reset").flatMap(Int.init) {
            next = max(next, Date(timeIntervalSince1970:TimeInterval(reset)))
        }
        retryAt = max(retryAt, next > now ? next : now.addingTimeInterval(60))
    }

    private nonisolated static func fetch(_ input:String) async throws -> String {
        var request = URLRequest(url:endpoint)
        request.httpMethod = "POST"
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject:["query":query,"variables":["title":input]])
        let (bytes,response) = try await session.bytes(for:request)
        defer { bytes.task.cancel() }
        guard let http = response as? HTTPURLResponse, http.url == endpoint else { throw URLError(.badServerResponse) }
        await respectLimit(http)
        let maxBytes = 1_048_576
        guard http.statusCode == 200, http.mimeType == "application/json", http.expectedContentLength <= Int64(maxBytes)
        else { throw URLError(.badServerResponse) }
        var data = Data()
        data.reserveCapacity(32_768)
        for try await byte in bytes {
            guard data.count < maxBytes else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        typealias Record = [String:Any]
        guard let object = try JSONSerialization.jsonObject(with:data) as? Record,
              object["errors"] == nil, let payload = object["data"] as? Record,
              let page = payload["Page"] as? Record, let rows = page["media"] as? [Record], rows.count <= 8 else {
            throw URLError(.cannotParseResponse)
        }
        let media = rows.filter { $0["isAdult"] as? Bool == false }.map { entry in
            var item = entry
            for name in ["externalLinks","streamingEpisodes"] {
                var seen = Set<URL>()
                item[name] = (entry[name] as? [Record] ?? []).compactMap { record -> Record? in
                    guard name != "externalLinks" || record["type"] as? String == "STREAMING",
                          let raw = record["url"] as? String else { return nil }
                    let address = raw.hasPrefix("http://") ? "https://" + raw.dropFirst(7) : raw
                    guard let link = url(address), seen.insert(link).inserted else { return nil }
                    var copy = record
                    copy["url"] = link.absoluteString
                    return copy
                }
            }
            return item
        }
        let output = try JSONSerialization.data(withJSONObject:["data":["Page":["media":media]]])
        return String(decoding:output,as:UTF8.self)
    }

    nonisolated static func crunchyrollSearch(_ title:String) -> URL? {
        let term=title.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !term.isEmpty, term.utf16.count<=160, !term.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains),
              let query=term.addingPercentEncoding(withAllowedCharacters:CharacterSet(charactersIn:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")) else {return nil}
        return URL(string:"https://www.crunchyroll.com/es/search?q=" + query)
    }

    nonisolated static func url(_ address:String) -> URL? {
        guard address.utf8.count <= 1024, address.hasPrefix("https://"),
              address.utf8.allSatisfy({ (33...126).contains($0) }), !address.contains("%"),
              let p = URLComponents(string:address,encodingInvalidCharacters:false),
              p.scheme == "https", p.user == nil, p.password == nil, p.port == nil, p.fragment == nil,
              let host = p.host, address.hasPrefix("https://" + host + "/") else { return nil }
        let domain = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        let slug = "[a-zA-Z0-9][a-zA-Z0-9_-]{0,195}"
        let uuid = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
        let locale = "(?:[a-zA-Z]{2}(?:-[a-zA-Z]{2})?/)?"
        let route: String
        let path = p.percentEncodedPath
        let query = p.percentEncodedQuery.map { "?" + $0 } ?? ""
        switch domain {
        case "crunchyroll.com","hulu.com":
            if path.dropFirst().split(separator:"/").count == 1 {
                let key = path.trimmingCharacters(in:CharacterSet(charactersIn:"/")).lowercased()
                guard !["redirect","login","logout","signup","auth","oauth","account","go","out","link","embed"].contains(key) else { return nil }
                route = slug
            } else if domain == "crunchyroll.com" {
                route = locale + "(?:watch|series|movie)/[a-zA-Z0-9]{5,20}(?:/" + slug + ")?"
            } else {
                route = "(?:series|movie|watch)/" + slug
            }
        case "netflix.com": route = locale + "(?:title|watch)/[0-9]{4,12}"
        case "primevideo.com": route = locale + "detail/(?:\(slug)/)?[a-zA-Z0-9]{8,36}"
        case "disneyplus.com":
            route = locale + "(?:(?:series|movies)/\(slug)/[a-zA-Z0-9]{5,24}|browse/entity-\(uuid)(?:[?]season=\(uuid))?)"
        case "hidive.com": route = "(?:tv|movies|season|show|stream|series|video)/\(slug)(?:/\(slug))?"
        case "tubitv.com": route = "(?:series|movies|tv-shows)/[0-9]+(?:/\(slug))?"
        case "bilibili.tv": route = locale + "(?:play|media)/[0-9]+(?:/[0-9]+)?"
        case "bilibili.com": route = "bangumi/(?:media/md|play/(?:ss|ep))[0-9]+"
        case "iq.com": route = "(?:album|play)/" + slug
        case "youtube.com": route = "(?:playlist[?]list=PL[a-zA-Z0-9_-]{10,70}|watch[?]v=[a-zA-Z0-9_-]{11})"
        case "hoopladigital.com": route = "(?:series|television|movie)/\(slug)/[0-9]+"
        case "adultswim.com": route = "videos/\(slug)(?:/\(slug))?"
        default: return nil
        }
        return (path + query).range(of:"\\A/(?:\(route))/?\\z",options:.regularExpression) == nil ? nil : p.url
    }
}
