import Foundation

private final class RankingTransport: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// El ranking y todas las referencias pertenecen a la misma respuesta de AniList.
// No se usa la popularidad del índice local como si fuera una calificación.
actor Leaderboard {
    static let shared = Leaderboard()
    private static let endpoint = URL(string:"https://graphql.anilist.co/")!
    private static let transport: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForRequest = 5
        config.timeoutIntervalForResource = 8
        config.httpMaximumConnectionsPerHost = 1
        return URLSession(configuration:config, delegate:RankingTransport(), delegateQueue:nil)
    }()

    enum Format: String, Hashable {
        case series, movie, any

        var kinds: [String] {
            switch self {
            case .series: return ["TV","TV_SHORT","ONA"]
            case .movie: return ["MOVIE"]
            case .any: return ["TV","TV_SHORT","ONA","MOVIE","OVA","SPECIAL"]
            }
        }
    }

    struct Request: Hashable {
        let format: Format
        let titles: [String]
        init(_ json:String) throws {
            guard json.utf8.count<=4096,
                  let fields=try? JSONSerialization.jsonObject(with:Data(json.utf8)) as? [String:Any],
                  fields.count==3,fields["op"] as? String=="scores",
                  let format=Format(rawValue:fields["format"] as? String ?? ""),
                  let raw=fields["titles"] as? [String],raw.count<=4 else {throw URLError(.badURL)}
            var titles=[String]()
            for text in raw {
                let title=text.trimmingCharacters(in:.whitespaces).precomposedStringWithCanonicalMapping
                let normalized=title.folding(options:[.caseInsensitive,.diacriticInsensitive,.widthInsensitive],locale:Locale(identifier:"es"))
                let blocked = #"[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@\\]|://|www\.|/users/|/home/|(?:\d[\s().-]*){7}|\b(?:sk-|sess-|bearer\s|auth[_ -]?token|api[_ -]?key|private key|secret[_ -]?key)|\b(?:hentai\w*|ecchi|erotic[ao]?|nsfw|adult[ao]s?|adults?|explicit sex|sexo explicito|porn\w*|xxx|r[- ]?18|contrasena|correo|telefono|celular|direccion|usuario|identificacion|tarjeta|password|domicilio|clave|me llamo|mi nombre es|email|token|cuenta bancaria)\b|18\s*\+|\+\s*18\b"#
                guard title.utf16.count<=180,title.rangeOfCharacter(from:.alphanumerics) != nil,
                      normalized.range(of:blocked,options:.regularExpression)==nil else {throw URLError(.badURL)}
                titles.append(title)
            }
            self.titles=titles
            self.format=format
        }

        func body() throws -> Data {
            var params=[String](),fields=[String](),variables=[String:String]()
            let scope=format.kinds.joined(separator:",")
            let filter="type:ANIME,isAdult:false,status_in:[RELEASING,FINISHED]"
            fields.append("ranking:Page(page:1,perPage:50){media(\(filter),format_in:[\(scope)],sort:[SCORE_DESC]){...Entry}}")
            for (index,title) in titles.enumerated() {
                let key="title\(index)"
                params.append("$\(key):String!")
                variables[key]=title
                // No aplicar el formato solicitado a la referencia. Puede ser una película al buscar series.
                fields.append("\(key):Page(page:1,perPage:8){media(\(filter),search:$\(key)){...Entry reviews(page:1,perPage:8,sort:[RATING_DESC]){nodes{score}}}}")
            }
            let arguments=params.isEmpty ? "" : "("+params.joined(separator:",")+")"
            let query="""
            query NekoLeaderboard\(arguments) {
              \(fields.joined(separator:"\n  "))
            }
            fragment Entry on Media {
              id idMal type isAdult status title { romaji english native }
              format genres duration studios(isMain:true){nodes{name}} seasonYear startDate { year } averageScore
              stats { scoreDistribution { score amount } }
            }
            """
            return try JSONSerialization.data(withJSONObject:["query":query,"variables":variables])
        }
    }

    struct Sample:Encodable {
        struct Review:Encodable { let score:Int }
        let nodes:[Review]
    }

    struct Card: Encodable {
        let id:Int
        let idMal:Int?
        let title:String
        let aliases,genres:[String]
        let year:Int?
        let format:String
        let averageScore,votes:Int
        let minutes:Int?
        let studio:String?
        let reviews:Sample?
    }

    struct Snapshot: Encodable {
        let source="AniList"
        let fetchedAt:Int
        let items:[Card]
        let matches:[[Card]]
        var stale=false
        func json() throws -> String {
            let encoder=JSONEncoder()
            encoder.outputFormatting=[.sortedKeys]
            return String(decoding:try encoder.encode(self),as:UTF8.self)
        }
    }

    private struct Payload: Decodable {
        struct Problem:Decodable {}
        struct Page:Decodable {let media:[Media?]}
        let errors:[Problem]?
        let data:[String:Page]?
    }
    private struct Media: Decodable {
        struct Name:Decodable {let romaji,english,native:String?}
        struct Start:Decodable {let year:Int?}
        struct Stats:Decodable {
            struct Bin:Decodable {let score,amount:Int?}
            let scoreDistribution:[Bin?]?
            var votes:Int? {
                guard let rows=scoreDistribution,(1...10).contains(rows.count) else {return nil}
                var seen=Set<Int>(),count=0
                for row in rows {
                    guard let score=row?.score,(1...100).contains(score),seen.insert(score).inserted,
                          let amount=row?.amount,(0...100_000_000).contains(amount) else {return nil}
                    count+=amount
                }
                return count>0 ? count:nil
            }
        }
        let id,idMal,seasonYear,averageScore:Int?
        let type,format,status:String?
        let isAdult:Bool?
        let title:Name?
        let genres:[String?]?
        let startDate:Start?
        let stats:Stats?
        struct Studios:Decodable {
            struct Company:Decodable {let name:String?}
            let nodes:[Company?]?
        }
        struct Reviews:Decodable {
            struct Review:Decodable {let score:Int?}
            let nodes:[Review?]?
            var sample:Sample? {
                let scores=(nodes ?? []).prefix(8).compactMap{$0?.score}.filter{(0...100).contains($0)}
                return scores.isEmpty ? nil:Sample(nodes:scores.map{.init(score:$0)})
            }
        }
        let duration:Int?
        let studios:Studios?
        let reviews:Reviews?

        private func clean(_ raw:String?) -> String? {
            guard let raw,raw.utf16.count<=180 else {return nil}
            let value=raw.trimmingCharacters(in:.whitespacesAndNewlines)
            guard !value.isEmpty,!value.contains("://"),!value.contains("<"),!value.contains(">"),
                  value.rangeOfCharacter(from:.controlCharacters)==nil else {return nil}
            return value
        }

        var card:Card? {
            guard isAdult==false,type=="ANIME",status=="RELEASING" || status=="FINISHED",
                  let id,(1...9_999_999).contains(id),let averageScore,(1...100).contains(averageScore),
                  let votes=stats?.votes,let format,Format.any.kinds.contains(format),
                  let genres,genres.count<=32 else {return nil}
            let tags=genres.compactMap(clean)
            guard tags.count==genres.count,
                  !tags.contains(where:{["hentai","ecchi","erotica","adult","18+","explicit sex"].contains($0.lowercased())})
            else {return nil}
            let names=[title?.romaji,title?.english,title?.native].compactMap(clean)
            guard let primary=names.first else {return nil}
            var seen=Set([primary])
            let aliases=names.dropFirst().filter{seen.insert($0).inserted}
            let year=(startDate?.year ?? seasonYear).flatMap{ (1900...2100).contains($0) ? $0:nil }
            return Card(id:id,idMal:idMal.flatMap{(1...9_999_999).contains($0) ? $0:nil},
                        title:primary,aliases:aliases,genres:tags,year:year,format:format,averageScore:averageScore,votes:votes,
                        minutes:duration.flatMap{(1...720).contains($0) ? $0:nil},
                        studio:studios?.nodes?.compactMap{clean($0?.name)}.first,reviews:reviews?.sample)
        }
    }

    // Cada entrada es una comparación completa. No persiste búsquedas, perfiles ni títulos en disco.
    private var cache=[Request:Snapshot]()
    private var pending=[Request:Task<Snapshot,Error>]()
    private var retryAt=Date.distantPast
    private var starts=[Date]()

    func handle(_ input:String) async throws -> String {
        try await board(Request(input)).json()
    }

    func board(_ request:Request) async throws -> Snapshot {
        let now=Date()
        cache=cache.filter { (_,snapshot) in
            let age=now.timeIntervalSince1970-Double(snapshot.fetchedAt)
            return age>=0 && age<86_400
        }
        if let hit=cache[request],now.timeIntervalSince1970-Double(hit.fetchedAt)<900 {
            return hit
        }
        let result:Snapshot
        do {
            if let task=pending[request] {
                result=try await task.value
            } else {
                starts.removeAll{now.timeIntervalSince($0)>=60}
                guard now>=retryAt,starts.count<12,pending.count<3 else {throw URLError(.resourceUnavailable)}
                starts.append(now)
                let task=Task(priority:.userInitiated) {
                    defer {pending[request]=nil}
                    return try await fetch(request)
                }
                pending[request]=task
                result=try await task.value
            }
        } catch {
            if var stale=cache[request] {
                stale.stale=true
                return stale
            }
            // Las peticiones del mismo formato comparten la clasificación. Un límite
            // temporal no debería descartar las ediciones que ya se verificaron.
            let copies=cache.filter{$0.key.format==request.format}.map(\.value)
            guard let latest=copies.max(by:{$0.fetchedAt < $1.fetchedAt}) else {throw error}
            let matches=request.titles.map { title in
                latest.items.filter { card in
                    ([card.title]+card.aliases).contains { $0.caseInsensitiveCompare(title) == .orderedSame }
                }
            }
            return Snapshot(fetchedAt:latest.fetchedAt,items:latest.items,matches:matches,stale:true)
        }
        return result
    }

    private func backoff(_ http:HTTPURLResponse) {
        guard [429,503].contains(http.statusCode) || http.value(forHTTPHeaderField:"X-RateLimit-Remaining")=="0"
        else {return}
        let now=Date()
        retryAt=max(retryAt,now.addingTimeInterval(60))
        if let text=http.value(forHTTPHeaderField:"Retry-After") {
            if let seconds=Int(text),seconds>=0 {
                retryAt=max(retryAt,now.addingTimeInterval(Double(seconds)))
            } else {
                let parser=DateFormatter()
                parser.locale=Locale(identifier:"en_US_POSIX")
                parser.dateFormat="EEE, dd MMM yyyy HH:mm:ss zzz"
                if let date=parser.date(from:text) {retryAt=max(retryAt,date)}
            }
        }
        if let epoch=http.value(forHTTPHeaderField:"X-RateLimit-Reset").flatMap(Int.init) {
            retryAt=max(retryAt,Date(timeIntervalSince1970:Double(epoch)))
        }
    }

    private func fetch(_ request:Request) async throws -> Snapshot {
        var post=URLRequest(url:Self.endpoint,cachePolicy:.reloadIgnoringLocalCacheData)
        post.httpMethod="POST"
        post.setValue("Neko/7.7",forHTTPHeaderField:"User-Agent")
        post.setValue("application/json",forHTTPHeaderField:"Content-Type")
        post.setValue("application/json",forHTTPHeaderField:"Accept")
        post.httpBody=try request.body()
        let (stream,response)=try await Self.transport.bytes(for:post)
        defer {stream.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.url==Self.endpoint else {throw URLError(.badServerResponse)}
        backoff(http)
        let limit=262_144
        guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=Int64(limit)
        else {throw URLError(.badServerResponse)}
        var bytes=Data()
        bytes.reserveCapacity(64*1024)
        for try await byte in stream {
            guard bytes.count<limit else {throw URLError(.dataLengthExceedsMaximum)}
            bytes.append(byte)
        }
        let payload=try JSONDecoder().decode(Payload.self,from:bytes)
        guard payload.errors?.isEmpty != false,let data=payload.data,data.count==request.titles.count+1
        else {throw URLError(.cannotParseResponse)}
        func items(_ key:String, limit:Int)throws -> [Card] {
            guard let rows=data[key]?.media,rows.count<=limit else {throw URLError(.cannotParseResponse)}
            var seen=Set<Int>()
            return rows.compactMap{$0?.card}.filter{seen.insert($0.id).inserted}
        }
        let ranking=try items("ranking",limit:50).filter{request.format.kinds.contains($0.format)}
            .sorted{ a,b in a.averageScore==b.averageScore ? a.votes>b.votes:a.averageScore>b.averageScore }
        guard !ranking.isEmpty else {throw URLError(.cannotParseResponse)}
        let matches=try request.titles.indices.map{try items("title\($0)",limit:8)}
        let snapshot=Snapshot(fetchedAt:Int(Date().timeIntervalSince1970),items:ranking,matches:matches)
        if http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store")==true {
            cache[request]=nil
        } else {
            if cache.count>=16,let first=cache.min(by:{$0.value.fetchedAt<$1.value.fetchedAt})?.key {cache[first]=nil}
            cache[request]=snapshot
        }
        return snapshot
    }
}
