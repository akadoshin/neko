import Foundation

private final class AvailabilityDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession, task:URLSessionTask, willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest, completionHandler:@escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor enum Availability {
    private enum Access {
        case token(String), key(String)

        static func read() -> Access? {
            #if CHECKS
            return nil
            #else
            let env = ProcessInfo.processInfo.environment
            if let token = env["TMDB_READ_TOKEN"], (20...3072).contains(token.utf8.count),
               token.range(of:#"\A[A-Za-z0-9._~-]+\z"#, options:.regularExpression) != nil {
                return .token(token)
            }
            if let key = env["TMDB_API_KEY"], key.range(of:#"\A[a-fA-F0-9]{32}\z"#, options:.regularExpression) != nil {
                return .key(key)
            }
            return nil
            #endif
        }
    }

    private struct Query: Decodable, Hashable {
        let title:String, year:Int, season:Int, region:String, format:String
        let aliases:[String]?

        var valid:Bool {
            let titles = [title] + (aliases ?? [])
            let split = #"\b(?:(?:part|parte|cour|season|temporada|saison|s)\s*[-.:]?\s*(?:\d+|[ivxl]+)\b|\d+(?:st|nd|rd|th)?\s*(?:cour|part|season)\b)"#
            return format.uppercased() == "TV" && (1900...Calendar.current.component(.year, from:Date())+1).contains(year)
                && (1...100).contains(season) && Locale.Region.isoRegions.contains(Locale.Region(region))
                && region.range(of:#"\A[A-Z]{2}\z"#,options:.regularExpression) != nil && titles.count <= 7
                && titles.allSatisfy { value in
                    !key(value).isEmpty && value.utf16.count <= 160 &&
                    !value.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains) &&
                    value.range(of:split,options:[.regularExpression,.caseInsensitive]) == nil
                }
        }

        private func key(_ string:String) -> String {
            let word = string.precomposedStringWithCanonicalMapping
                .folding(options:[.caseInsensitive,.widthInsensitive],locale:Locale(identifier:"en_US_POSIX"))
            let symbols = CharacterSet.alphanumerics.union(CharacterSet(charactersIn:"+×&"))
            return word.components(separatedBy:symbols.inverted).joined()
        }

        func accepts(_ row:Show) -> Bool {
            let names = Set(([title] + (aliases ?? [])).map(key))
            guard row.id > 0, !row.adult, row.genre_ids.contains(16),
                  names.contains(key(row.name)) || names.contains(key(row.original_name)),
                  let first = row.first_air_date, let premiere = Int(first.prefix(4)) else { return false }
            return season == 1 ? premiere == year : premiere <= year
        }
    }

    private struct Page: Decodable {
        let page:Int, total_pages:Int, total_results:Int, results:[Show]
    }
    private struct Show: Decodable {
        let id:Int, adult:Bool, genre_ids:[Int], name:String, original_name:String, first_air_date:String?
    }
    private struct Series: Decodable {
        let id:Int, seasons:[Season]
    }
    private struct Season: Decodable {
        let id:Int, season_number:Int, air_date:String?, episode_count:Int
    }
    private struct Providers: Decodable {
        let id:Int, results:[String:Country]
    }
    private struct Country: Decodable {
        let link:String?, flatrate:[Provider]?
    }
    private struct Provider: Decodable {
        let provider_id:Int, provider_name:String
    }
    private struct Result: Encodable {
        let status:String, region:String
        var tmdbID:Int?, season:Int?, link:String?

        func json() throws -> String {
            String(decoding:try JSONEncoder().encode(self),as:UTF8.self)
        }
    }

    private static let access = Access.read()
    static var configured:Bool { access != nil }

    private static var retryAt = Date.distantPast
    private static var recent = [Date]()
    private static var pending = [Query:Task<Result,Never>]()
    private static var cache = [Query:(until:Date,result:Result)]()

    static func lookup(_ raw:String) async throws -> String {
        guard raw.utf8.count <= 5000, let query = try? JSONDecoder().decode(Query.self,from:Data(raw.utf8)),
              query.valid else { throw URLError(.badURL) }
        let unknown = Result(status:"unknown",region:query.region)
        guard let access else { return try Result(status:"unavailable",region:query.region).json() }
        if let task = pending[query] { return try await task.value.json() }
        let now = Date()
        cache = cache.filter { $0.value.until > now }
        if let hit = cache[query] { return try hit.result.json() }
        guard pending.count < 2, now >= retryAt else { return try unknown.json() }

        let task = Task {
            do { return try await resolve(query,access) }
            catch { return unknown }
        }
        pending[query] = task
        defer { pending[query] = nil }
        let result = await task.value
        if cache.count >= 80, let oldest = cache.min(by:{ $0.value.until < $1.value.until })?.key {
            cache[oldest] = nil
        }
        cache[query] = (Date().addingTimeInterval(result.status == "unknown" ? 60 : 3600),result)
        return try result.json()
    }

    private static func resolve(_ q:Query,_ credential:Access) async throws -> Result {
        let unknown = Result(status:"unknown",region:q.region)
        let parameter = q.season == 1 ? "first_air_date_year" : "year"
        let page:Page = try await get("search/tv",credential,[
            URLQueryItem(name:"query",value:q.title), URLQueryItem(name:parameter,value:String(q.year)),
            URLQueryItem(name:"include_adult",value:"false")
        ])
        guard page.page == 1, page.total_pages == 1, page.total_results == page.results.count,
              page.results.count <= 20 else { return unknown }
        let matches = page.results.filter(q.accepts)
        guard matches.count == 1, let id = matches.first?.id else { return unknown }

        let series:Series = try await get("tv/\(id)",credential)
        let editions = series.seasons.filter { $0.season_number == q.season }
        guard series.id == id, editions.count == 1, let edition = editions.first,
              edition.id > 0, edition.episode_count > 0, let start = edition.air_date,
              start.range(of:"\\A\(q.year)-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])\\z",options:.regularExpression) != nil
        else { return unknown }

        let listing:Providers = try await get("tv/\(id)/season/\(q.season)/watch/providers",credential)
        guard listing.id == edition.id, let offers = listing.results[q.region],
              let subscriptions = offers.flatrate, !subscriptions.isEmpty else { return unknown }
        let direct = subscriptions.contains {
            $0.provider_id == 283 && $0.provider_name.caseInsensitiveCompare("Crunchyroll") == .orderedSame
        }
        var result = Result(status:direct ? "direct" : "other",region:q.region,tmdbID:id,season:q.season)
        let pattern = "\\Ahttps://www[.]themoviedb[.]org/tv/\(id)(?:-[A-Za-z0-9_-]+)?/(?:season/\(q.season)/)?watch[?]locale=\(q.region)\\z"
        if let link = offers.link, link.utf8.count <= 450, link.range(of:pattern,options:.regularExpression) != nil {
            result.link = link
        }
        return result
    }

    private nonisolated static let session:URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 6
        config.httpMaximumConnectionsPerHost = 2
        #if AVAILABILITY_FIXTURES
        config.protocolClasses = [AvailabilityProtocol.self]
        #endif
        return URLSession(configuration:config,delegate:AvailabilityDelegate(),delegateQueue:nil)
    }()

    private static func get<T:Decodable>(_ path:String,_ credential:Access,_ items:[URLQueryItem] = []) async throws -> T {
        let now = Date()
        recent.removeAll { now.timeIntervalSince($0) >= 60 }
        guard now >= retryAt, recent.count < 60 else { throw URLError(.resourceUnavailable) }
        recent.append(now)
        var endpoint = URLComponents()
        endpoint.scheme = "https"
        endpoint.host = "api.themoviedb.org"
        endpoint.path = "/3/" + path
        var params = items + [URLQueryItem(name:"language",value:"en-US")]
        if case let .key(key) = credential { params.append(URLQueryItem(name:"api_key",value:key)) }
        endpoint.queryItems = params
        endpoint.percentEncodedQuery = endpoint.percentEncodedQuery?.replacingOccurrences(of:"+",with:"%2B")
        guard let url = endpoint.url else { throw URLError(.badURL) }
        var request = URLRequest(url:url)
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        if case let .token(token) = credential {
            request.setValue("Bearer " + token,forHTTPHeaderField:"Authorization")
        }
        return try await fetch(request)
    }

    private nonisolated static func fetch<T:Decodable>(_ request:URLRequest) async throws -> T {
        let (bytes,response) = try await session.bytes(for:request)
        defer { bytes.task.cancel() }
        guard let http = response as? HTTPURLResponse, http.url == request.url else { throw URLError(.badServerResponse) }
        if [401,403,429,503].contains(http.statusCode) {
            await throttle(http.value(forHTTPHeaderField:"Retry-After"))
        }
        let limit = 512 * 1024
        guard http.statusCode == 200, http.mimeType == "application/json",
              response.expectedContentLength <= Int64(limit) else { throw URLError(.badServerResponse) }
        var data = Data()
        data.reserveCapacity(16_384)
        for try await byte in bytes {
            guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        return try JSONDecoder().decode(T.self,from:data)
    }

    private static func throttle(_ header:String?) {
        let now = Date()
        var limit = now.addingTimeInterval(60)
        if let text = header {
            if let seconds = Int(text) {
                limit = max(limit,now.addingTimeInterval(TimeInterval(seconds)))
            } else {
                let parser = DateFormatter()
                parser.locale = Locale(identifier:"en_US_POSIX")
                parser.dateFormat = "EEE, dd MMM yyyy HH:mm:ss zzz"
                limit = max(limit,parser.date(from:text) ?? limit)
            }
        }
        retryAt = max(retryAt,limit)
    }
}
