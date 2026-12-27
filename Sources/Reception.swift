import Foundation

// Este actor recopila evidencias sin calcular la nota final ni clasificar por afinidad.
// El ranking de cada proveedor y sus identificadores permanecen independientes.
actor Reception {
    static let shared = Reception()
    typealias Request = Leaderboard.Request

    struct MALScore:Codable {
        let id:Int, score:Double, scale:Int, votes:Int, year:Int, format:String
    }
    struct IMDbScore:Codable {
        let id:String, score:Double, scale:Int, votes:Int, scope:String, shared:Bool, date:String
    }
    struct Entry:Encodable {
        let id:Int, idMal:Int?
        let title:String, aliases:[String], year:Int?, format:String
        let genres:[String], minutes:Int?, studio:String?
        let averageScore:Int?, votes:Int?, reviews:Leaderboard.Sample?
        let mal:MALScore?, imdb:IMDbScore?
    }
    struct Channel:Encodable {
        let count:Int, fetchedAt:Int, stale:Bool
    }
    struct Snapshot:Encodable {
        let source="Neko"
        let fetchedAt:Int, stale:Bool
        let channels:[String:Channel]
        let items:[Entry], matches:[[Entry]]
    }
    private var pending=[Request:Task<String,Error>]()

    func handle(_ input:String) async throws -> String {
        let request=try Request(input)
        if let same=pending[request] {return try await same.value}
        guard pending.count<3 else {throw URLError(.resourceUnavailable)}
        let task=Task {try await Self.collect(request)}
        pending[request]=task
        defer {pending[request]=nil}
        return try await task.value
    }

    private static func collect(_ request:Request) async throws -> String {
        // Las tres fuentes se solicitan en paralelo. Una caída aislada no invalida las otras.
        async let ani=try? Leaderboard.shared.board(request)
        async let mal=try? TenraiPages.shared.list(.ranking(request.format))
        let index=await IMDb.rankingIndex()
        let (a,m)=await (ani,mal)
        guard a != nil || m != nil else {throw URLError(.resourceUnavailable)}
        let supplement=await references(request,ani:a,mal:m)
        var current=index
        if current==nil {current=await IMDb.rankingIndex()}
        let snapshot=combine(request,ani:a,mal:m,references:supplement,index:current)
        let encoder=JSONEncoder()
        encoder.outputFormatting=[.sortedKeys]
        return String(decoding:try encoder.encode(snapshot),as:UTF8.self)
    }

    // Si ya tenemos un ID de MAL, basta el endpoint de esa ficha. El respaldo por
    // título recibe únicamente un nombre del catálogo validado en Request.
    private static func references(_ request:Request,ani:Leaderboard.Snapshot?,mal:TenraiPage?) async -> [Int:TenraiPage] {
        let covered=Set((mal?.rows ?? []).map{$0.rating.id})
        return await withTaskGroup(of:(Int,TenraiPage?).self) { group in
            for (i,title) in request.titles.enumerated() {
                let matches=ani?.matches[i] ?? []
                let direct=matches.filter{([$0.title]+$0.aliases).contains(where:{$0.caseInsensitiveCompare(title) == .orderedSame})}
                let id=direct.count==1 ? direct.first?.idMal:nil
                if let id,covered.contains(id) {continue}
                if id==nil && (mal?.rows ?? []).contains(where:{$0.contains(title)}) {continue}
                group.addTask {
                    if let id {
                        guard let raw=try? await MyAnimeList.lookup(mal:id,queueIfBusy:true),
                              let score=try? JSONDecoder().decode(MALScore.self,from:Data(raw.utf8)),
                              score.id==id,(1900...2100).contains(score.year),let candidate=direct.first else {return (i,nil)}
                        let row=TenraiRow(rating:score,title:candidate.title,aliases:candidate.aliases,genres:candidate.genres,
                                          minutes:candidate.minutes,studio:candidate.studio)
                        guard row.matches(candidate) else {return (i,nil)}
                        return (i,TenraiPage(rows:[row],fetchedAt:Int(Date().timeIntervalSince1970)))
                    }
                    return (i,try? await TenraiPages.shared.list(.search(title)))
                }
            }
            var result=[Int:TenraiPage]()
            for await (i,page) in group {result[i]=page}
            return result
        }
    }

    // Une los dos rankings por ID de MAL, sin equiparar homónimos. Una fecha o un
    // formato incompatible impide transferir la nota incluso si el ID coincide.
    static func combine(_ request:Request,ani:Leaderboard.Snapshot?,mal:TenraiPage?,
                        references:[Int:TenraiPage],index:IMDb.Index?) -> Snapshot {
        let top=mal?.rows ?? []
        var lookup=[Int:TenraiRow]()
        for row in top+references.keys.sorted().flatMap({references[$0]?.rows ?? []}) where lookup[row.rating.id]==nil {
            lookup[row.rating.id]=row
        }
        let families=Dictionary(grouping:(ani?.items ?? [])+(ani?.matches.flatMap{$0} ?? []),by:{$0.idMal ?? 0})
        let linked=families.compactMapValues{Set($0.map(\.id)).count==1 ? $0.first:nil}
        var imdbCache=[Int:IMDbScore]()
        func rating(_ a:Int,_ m:Int?,_ kind:String) -> IMDbScore? {
            guard let index,["TV","ONA","TV_SHORT","MOVIE"].contains(kind) else {return nil}
            let k=a != 0 ? a:-(m ?? 0)
            if let row=imdbCache[k] {return row}
            guard let raw=try? index.response(anilist:a,mal:m ?? 0,movie:kind=="MOVIE"),
                  let score=try? JSONDecoder().decode(IMDbScore.self,from:Data(raw.utf8))
            else {return nil}
            imdbCache[k]=score
            return score
        }
        func enriched(_ a:Leaderboard.Card) -> Entry {
            let m=a.idMal.flatMap{linked[$0] == nil ? nil:lookup[$0]}.flatMap{$0.matches(a) ? $0:nil}
            var names=Set([a.title])
            let aliases=(a.aliases+(m.map{[$0.title]+$0.aliases} ?? [])).filter{names.insert($0).inserted}
            var genres=Set<String>()
            return Entry(id:a.id,idMal:a.idMal,title:a.title,aliases:aliases,year:a.year ?? m?.rating.year,format:a.format,
                         genres:(a.genres+(m?.genres ?? [])).filter{genres.insert($0).inserted},
                         minutes:a.minutes ?? m?.minutes,studio:a.studio ?? m?.studio,
                         averageScore:a.averageScore,votes:a.votes,reviews:a.reviews,
                         mal:m?.rating,imdb:rating(a.id,a.idMal,a.format))
        }
        func standalone(_ m:TenraiRow) -> Entry {
            if let a=linked[m.rating.id],m.matches(a) {return enriched(a)}
            let kind=m.rating.format.uppercased()
            return Entry(id:0,idMal:m.rating.id,title:m.title,aliases:m.aliases,year:m.rating.year,format:kind,
                         genres:m.genres,minutes:m.minutes,studio:m.studio,averageScore:nil,votes:nil,reviews:nil,
                         mal:m.rating,imdb:rating(0,m.rating.id,kind))
        }
        var items=(ani?.items ?? []).map(enriched)
        var ids=Set(items.compactMap(\.idMal))
        for m in top where ids.insert(m.rating.id).inserted {items.append(standalone(m))}
        let matches=request.titles.enumerated().map { i,title in
            var options=(ani?.matches[i] ?? []).map(enriched)
            var used=Set(options.compactMap(\.idMal))
            let extra=top.filter{$0.contains(title)}+(references[i]?.rows ?? [])
            for m in extra where options.count<12 && used.insert(m.rating.id).inserted {
                options.append(standalone(m))
            }
            return options
        }
        var channels=[String:Channel]()
        if let ani {channels["ani"]=Channel(count:ani.items.count,fetchedAt:ani.fetchedAt,stale:ani.stale)}
        let pages=[mal].compactMap{$0}+Array(references.values)
        if let first=pages.map(\.fetchedAt).min() {
            channels["mal"]=Channel(count:top.count,fetchedAt:first,stale:pages.contains(where:{$0.stale}))
        }
        if let index,!imdbCache.isEmpty {
            channels["imdb"]=Channel(count:items.filter{$0.imdb != nil}.count,
                fetchedAt:Int(index.fetched.timeIntervalSince1970),stale:Date().timeIntervalSince(index.fetched)>=86_400)
        }
        let fetchedAt=channels.values.map(\.fetchedAt).min() ?? 0
        return Snapshot(fetchedAt:fetchedAt,stale:channels.values.contains(where:{$0.stale}),
                        channels:channels,items:items,matches:matches)
    }
}

struct TenraiRow {
    let rating:Reception.MALScore
    let title:String, aliases:[String], genres:[String], minutes:Int?, studio:String?
    func contains(_ term:String) -> Bool {
        ([title]+aliases).contains{$0.caseInsensitiveCompare(term) == .orderedSame}
    }
    func matches(_ a:Leaderboard.Card) -> Bool {
        guard a.idMal==rating.id,a.year==nil || rating.year==a.year else {return false}
        return rating.format.uppercased()==a.format || (a.format=="TV_SHORT" && rating.format=="TV")
    }
}

struct TenraiPage {
    let rows:[TenraiRow]
    let fetchedAt:Int
    var stale=false
}

private final class TenraiTransport:NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// Páginas públicas de MAL a través de Tenrai. Las consultas individuales por ID
// siguen compartiendo el límite, los datos y la caché de MyAnimeList.lookup.
actor TenraiPages {
    static let shared=TenraiPages()
    private static let session:URLSession = {
        let config=URLSessionConfiguration.ephemeral
        config.urlCache=nil
        config.httpCookieStorage=nil
        config.httpShouldSetCookies=false
        config.urlCredentialStorage=nil
        config.timeoutIntervalForRequest=3
        config.timeoutIntervalForResource=5
        config.httpMaximumConnectionsPerHost=2
        return URLSession(configuration:config,delegate:TenraiTransport(),delegateQueue:nil)
    }()
    enum Key:Hashable {
        case ranking(Leaderboard.Format)
        case search(String)
        var url:URL? {
            var origin=URLComponents(string:"https://api.tenrai.org/v1")
            var query=[URLQueryItem(name:"sfw-strict",value:"true")]
            switch self {
            case .ranking(let format):
                let type=format == .series ? "tv,ona":format == .movie ? "movie":"tv,ona,movie,ova,special"
                origin?.path="/v1/top/anime"
                query+=[URLQueryItem(name:"type",value:type),URLQueryItem(name:"limit",value:"100")]
            case .search(let term):
                origin?.path="/v1/anime"
                query+=[URLQueryItem(name:"q",value:term),URLQueryItem(name:"limit",value:"8")]
            }
            origin?.queryItems=query
            return origin?.url
        }
    }
    private struct Packet:Decodable {
        struct Row:Decodable {
            struct Named:Decodable {let name:String?}
            struct Aired:Decodable {let from:String?}
            let mal_id:Int?, scored_by:Int?, score:Double?
            let title:String?, title_english:String?, title_japanese:String?
            let type:String?, status:String?, rating:String?, approved:Bool?
            let genres:[Named]?, explicit_genres:[Named]?, studios:[Named]?
            let aired:Aired?, year:Int?, duration:String?
            var minutes:Int? {
                let pieces=(duration ?? "").split(separator:" ")
                guard let first=pieces.first.flatMap({Int($0)}),pieces.count>=2 else {return nil}
                let n:Int
                if pieces[1]=="min" {n=first}
                else if pieces[1]=="hr",(0...12).contains(first) {
                    n=first*60 + (pieces.count>=4 && pieces[3]=="min" ? Int(pieces[2]).flatMap{(0..<60).contains($0) ? $0:nil} ?? 0:0)
                } else {return nil}
                return (1...720).contains(n) ? n:nil
            }
            func clean(_ raw:String?) -> String? {
                guard let s=raw?.trimmingCharacters(in:.whitespacesAndNewlines),!s.isEmpty,s.utf16.count<=180,
                      !s.contains("://"),s.rangeOfCharacter(from:CharacterSet(charactersIn:"<>").union(.controlCharacters))==nil else {return nil}
                return s
            }
            var safe:TenraiRow? {
                guard approved==true,let id=mal_id,(1...9_999_999).contains(id),let voters=scored_by,
                      (1...1_000_000_000).contains(voters),let score,(1...10).contains(score),
                      let name=clean(title),let type,["TV","Movie","ONA","OVA","Special"].contains(type),
                      ["Finished Airing","Currently Airing"].contains(status),
                      let rating,!rating.hasPrefix("Rx"),!rating.hasPrefix("R+"),
                      let year=aired?.from.flatMap({Int($0.prefix(4))}) ?? year,(1900...2100).contains(year),
                      explicit_genres?.isEmpty==true,let genres,genres.count<=32 else {return nil}
                let tags=genres.compactMap{clean($0.name)}
                guard tags.count==genres.count,!tags.contains(where:{["ecchi","hentai","adult","erotica","explicit sex","18+"].contains($0.lowercased())}) else {return nil}
                var seen=Set([name])
                let aliases=[title_english,title_japanese].compactMap(clean).filter{seen.insert($0).inserted}
                return TenraiRow(rating:.init(id:id,score:score,scale:10,votes:voters,year:year,format:type),
                                 title:name,aliases:aliases,genres:tags,minutes:minutes,studio:clean(studios?.first?.name))
            }
        }
        let data:[Row]
    }

    private var cache=[Key:TenraiPage]()
    private var pending=[Key:Task<TenraiPage,Error>]()
    private var starts=[Date]()
    private var retryAt=Date.distantPast

    func list(_ key:Key,waits:Int=2) async throws -> TenraiPage {
        let now=Date()
        cache=cache.filter{(0..<86400).contains(now.timeIntervalSince1970-Double($0.value.fetchedAt))}
        if let page=cache[key],now.timeIntervalSince1970-Double(page.fetchedAt)<600 {return page}
        do {
            if let task=pending[key] {return try await task.value}
            starts.removeAll{now.timeIntervalSince($0)>=60}
            guard now>=retryAt,starts.count<24 else {throw URLError(.resourceUnavailable)}
            if pending.count>=2 || starts.suffix(2).filter({now.timeIntervalSince($0)<1}).count>=2 {
                guard waits>0 else {throw URLError(.resourceUnavailable)}
                try await Task.sleep(for:.milliseconds(1100))
                return try await list(key,waits:waits-1)
            }
            starts.append(now)
            let task=Task {try await fetch(key)}
            pending[key]=task
            defer {pending[key]=nil}
            return try await task.value
        } catch {
            guard var page=cache[key] else {throw error}
            page.stale=true
            return page
        }
    }
    private func fetch(_ key:Key) async throws -> TenraiPage {
        guard let url=key.url else {throw URLError(.badURL)}
        var request=URLRequest(url:url)
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("Neko/7.7",forHTTPHeaderField:"User-Agent")
        let (bytes,response)=try await Self.session.bytes(for:request)
        defer {bytes.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.url==url else {throw URLError(.badServerResponse)}
        if [429,503].contains(http.statusCode) {
            let seconds=http.value(forHTTPHeaderField:"Retry-After").flatMap(Int.init) ?? 60
            retryAt=Date().addingTimeInterval(Double(max(60,min(86400,seconds))))
        }
        let limit=2_097_152
        guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=Int64(limit) else {throw URLError(.badServerResponse)}
        var data=Data()
        data.reserveCapacity(512*1024)
        for try await byte in bytes {
            guard data.count<limit else {throw URLError(.dataLengthExceedsMaximum)}
            data.append(byte)
        }
        let entries=try JSONDecoder().decode(Packet.self,from:data).data
        let kinds:[String]
        switch key {
        case .ranking(let format):kinds=format.kinds
        case .search: kinds=Leaderboard.Format.any.kinds
        }
        guard entries.count<=100 else {throw URLError(.cannotParseResponse)}
        var ids=Set<Int>()
        let rows=entries.compactMap(\.safe).filter{kinds.contains($0.rating.format.uppercased()) && ids.insert($0.rating.id).inserted}
        guard !rows.isEmpty else {throw URLError(.cannotParseResponse)}
        let page=TenraiPage(rows:rows,fetchedAt:Int(Date().timeIntervalSince1970))
        if http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store") != true {
            if cache.count>=20,let first=cache.min(by:{$0.value.fetchedAt<$1.value.fetchedAt})?.key {cache[first]=nil}
            cache[key]=page
        }
        return page
    }
}
