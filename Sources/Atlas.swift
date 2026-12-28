import Foundation

private final class AtlasTransport: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession, task:URLSessionTask, willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest, completionHandler:@escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

actor Atlas {
    static let shared:Atlas = {
        #if CHECKS
        return Atlas(file:nil)
        #else
        let root=FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask).first
        let file=root?.appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.neko.jkanime",isDirectory:true)
            .appendingPathComponent("atlas-v1.json")
        return Atlas(file:file,sharedFeeds:true)
        #endif
    }()

    private static let endpoint=URL(string:"https://graphql.anilist.co/")!
    private static let query="""
    query NekoAtlas {
      Page(page:1,perPage:24) {
        media(type:ANIME,isAdult:false,status_in:[RELEASING,FINISHED],sort:[TRENDING_DESC]) {
          id idMal isAdult type status format title { romaji english native }
          genres seasonYear startDate { year } trending averageScore
          stats { scoreDistribution { score amount } }
          tags { name rank isGeneralSpoiler isMediaSpoiler isAdult }
          studios(isMain:true) { nodes { name } }
          description(asHtml:false)
        }
      }
    }
    """
    private static let transport:URLSession = {
        let c=URLSessionConfiguration.ephemeral
        c.httpCookieStorage=nil
        c.httpShouldSetCookies=false
        c.urlCredentialStorage=nil
        c.urlCache=nil
        c.timeoutIntervalForRequest=6
        c.timeoutIntervalForResource=9
        c.httpMaximumConnectionsPerHost=2
        return URLSession(configuration:c,delegate:AtlasTransport(),delegateQueue:nil)
    }()
    private static let freshAge=3600.0
    private static let sharedCalendarAge=7200.0
    private static let maxAge=86_400.0
    private static let maxFile=131_072
    private let session:URLSession
    private let file:URL?
    private let sharedFeeds:Bool
    private struct Entry:Codable {
        let name:String
        let date:Int
        let episode:Int
        var stale:Bool?
        var fetchedAt:Int?
    }
    private struct Calendar:Decodable {
        let fetchedAt:Int
        let stale:Bool
        let items:[Entry]
    }
    private static func retain(_ response:HTTPURLResponse) -> Bool {
        response.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store") != true
    }
    private func age(_ stamp:Int) -> TimeInterval { now().timeIntervalSince1970-Double(stamp) }
    private func usable(_ stamp:Int) -> Bool { (-60..<Self.maxAge).contains(age(stamp)) }

    // Only fixed, public bulletins. Never include profile, searches or credentials.
    private func bulletin<T:Decodable>(_ path:String,as type:T.Type) async throws -> (T,Bool)? {
        guard sharedFeeds else {return nil}
        do {return try await download(path,as:type)}
        catch {try Self.checkFailure(error);return nil}
    }

    private func download<T:Decodable>(_ path:String,as type:T.Type) async throws -> (T,Bool) {
        let url=URL(string:"https://neko-api.akadoshingames.co/v1/"+path)!
        var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:2.5)
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        let (bytes,response)=try await session.bytes(for:request)
        defer{bytes.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.url==url,http.statusCode==200,
              http.mimeType=="application/json",http.expectedContentLength<=Int64(Self.maxFile)
        else{throw URLError(.badServerResponse)}
        var data=Data()
        for try await byte in bytes {
            guard data.count<Self.maxFile else {throw URLError(.dataLengthExceedsMaximum)}
            data.append(byte)
        }
        try Task.checkCancellation()
        return (try JSONDecoder().decode(type,from:data),Self.retain(http))
    }

    private let now:@Sendable () -> Date
    private var current:Snapshot?
    private var pending:Task<Snapshot,Error>?
    // An upstream rate limit applies to AniList only. Both public feeds remain usable.
    private var retryAt=Date.distantPast
    private var nextTrendRefresh=Date.distantPast
    private var loaded=false
    private var calendarCache:(checked:Date,page:Calendar)?
    private var scheduling=false

    private func upcoming(_ page:Calendar) -> Calendar? {
        guard usable(page.fetchedAt),page.items.count<=50 else {return nil}
        let start=Int(now().timeIntervalSince1970)
        let delayed=page.stale || age(page.fetchedAt)>=Self.sharedCalendarAge
        let rows=page.items.compactMap { row -> Entry? in
            guard row.date>start,row.date<=start+604800,(1...100000).contains(row.episode),
                  Self.clean(row.name,max:160)==row.name,!Self.explicit(row.name) else {return nil}
            return Entry(name:row.name,date:row.date,episode:row.episode,
                         stale:delayed ? true:nil,fetchedAt:delayed ? page.fetchedAt:nil)
        }
        guard !rows.isEmpty else {return nil}
        return Calendar(fetchedAt:page.fetchedAt,stale:delayed,items:rows)
    }

    func calendar() async throws -> String {
        try Task.checkCancellation()
        let page=try await calendarPage()
        try Task.checkCancellation()
        return String(decoding:try JSONEncoder().encode(upcoming(page)?.items ?? []),as:UTF8.self)
    }

    private func calendarPage() async throws -> Calendar {
        let cached=calendarCache.flatMap{upcoming($0.page)}
        if let cache=calendarCache,let cached,cache.page.stale==cached.stale,
           now().timeIntervalSince(cache.checked)<(cached.stale ? 300:900) {return cached}
        guard !scheduling else {
            if let cached {return cached}
            throw URLError(.resourceUnavailable)
        }
        scheduling=true
        defer{scheduling=false}
        var fallback=cached
        var retainFallback=true
        if let (raw,retain)=try await bulletin("calendar",as:Calendar.self),
           let page=upcoming(raw),page.fetchedAt >= (cached?.fetchedAt ?? 0) {
            try Task.checkCancellation()
            if !page.stale {
                calendarCache=retain ? (now(),page):nil
                return page
            }
            fallback=page
            retainFallback=retain
        }
        try Task.checkCancellation()
        do {
            guard now()>=retryAt else {throw URLError(.resourceUnavailable)}
            let (page,retain)=try await directCalendar()
            try Task.checkCancellation()
            calendarCache=retain ? (now(),page):nil
            return page
        } catch {
            try Self.checkFailure(error)
            // Revalidate after a slow request. An event may have aired in the meantime.
            guard let fallback,let page=upcoming(fallback) else {throw error}
            calendarCache=retainFallback ? (now(),page):nil
            return page
        }
    }

    private func directCalendar() async throws -> (Calendar,Bool) {
        let start=Int(now().timeIntervalSince1970)
        let query="""
        query NekoCalendar($start:Int,$end:Int) {
          Page(page:1,perPage:50) {
            airingSchedules(airingAt_greater:$start,airingAt_lesser:$end,sort:TIME) {
              airingAt episode media { id isAdult type title { romaji english } }
            }
          }
        }
        """
        var request=URLRequest(url:Self.endpoint)
        request.httpMethod="POST"
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody=try JSONSerialization.data(withJSONObject:["query":query,"variables":["start":start,"end":start+604800]])
        let (bytes,response)=try await session.bytes(for:request)
        defer {bytes.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.url==Self.endpoint else{throw URLError(.badServerResponse)}
        limit(http)
        guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=Int64(Self.maxFile) else{throw URLError(.badServerResponse)}
        var data=Data()
        for try await byte in bytes {
            guard data.count<Self.maxFile else {throw URLError(.dataLengthExceedsMaximum)}
            data.append(byte)
        }
        guard let response=try JSONSerialization.jsonObject(with:data) as? [String:Any],
              (response["errors"] as? [Any])?.isEmpty != false,
              let body=response["data"] as? [String:Any],let page=body["Page"] as? [String:Any],
              let events=page["airingSchedules"] as? [[String:Any]] else{throw URLError(.cannotParseResponse)}
        let entries:[Entry]=events.prefix(50).compactMap{ row in
            guard let date=row["airingAt"] as? Int,(start...start+604800).contains(date),
                  let ep=row["episode"] as? Int,(1...100000).contains(ep),
                  let media=row["media"] as? [String:Any],media["type"] as? String=="ANIME",
                  media["isAdult"] as? Bool==false,let title=media["title"] as? [String:Any],
                  let name=Self.clean(title["romaji"] as? String ?? title["english"] as? String,max:160),
                  !Self.explicit(name) else{return nil}
            return Entry(name:name,date:date,episode:ep)
        }
        guard !entries.isEmpty || events.isEmpty else {throw URLError(.cannotParseResponse)}
        return (Calendar(fetchedAt:start,stale:false,items:entries),Self.retain(http))
    }

    init(file:URL?, session:URLSession?=nil, sharedFeeds:Bool=false, now:@escaping @Sendable () -> Date = { Date() }) {
        self.file=file
        self.session=session ?? Self.transport
        self.sharedFeeds=sharedFeeds
        self.now=now
    }

    private struct Snapshot:Codable {
        let fetchedAt:Int
        var stale=false
        let items:[Item]

        func json() throws -> String {
            String(decoding:try JSONEncoder().encode(self),as:UTF8.self)
        }
    }

    private struct Item:Codable {
        let id:Int
        let idMal:Int?
        let title:String
        let aliases:[String]
        let genres:[String]
        let tags:[String]
        let score:Int?
        let votes:Int?
        let year:Int?
        let format:String
        let studio:String?
        let summary:String?
        let trend:Int?
    }

    private static func checkFailure(_ error:Error) throws {
        try Task.checkCancellation()
        if error is CancellationError || (error as? URLError)?.code == .cancelled {throw error}
    }

    private var readers=Set<UUID>()
    private var background=false

    func snapshot(waitForFresh:Bool=false) async throws -> String {
        try Task.checkCancellation()
        if !loaded {
            loaded=true
            current=read()
        }
        let canRefresh=now()>=nextTrendRefresh && (sharedFeeds || now()>=retryAt)
        if var cached=current {
            if !usable(cached.fetchedAt) {
                discard()
            } else if !cached.stale && age(cached.fetchedAt)<Self.freshAge {
                return try cached.json()
            } else if !waitForFresh {
                if pending == nil && canRefresh {
                    background=true
                    _=refresh()
                }
                cached.stale=true
                return try cached.json()
            }
        }
        guard pending != nil || canRefresh else {throw URLError(.resourceUnavailable)}
        let task=pending ?? refresh()
        let reader=UUID()
        readers.insert(reader)
        defer {readers.remove(reader)}
        return try await withTaskCancellationHandler {
            var result=try await task.value
            try Task.checkCancellation()
            guard usable(result.fetchedAt) else {throw URLError(.resourceUnavailable)}
            if age(result.fetchedAt)>=Self.freshAge {result.stale=true}
            return try result.json()
        } onCancel: {
            Task {await self.cancelReader(reader)}
        }
    }

    private func cancelReader(_ id:UUID) {
        if readers.remove(id) != nil && readers.isEmpty && !background {pending?.cancel()}
    }

    private func refresh() -> Task<Snapshot,Error> {
        let task=Task(priority:.utility) {
            defer {pending=nil; background=false; readers.removeAll()}
            do {
                let (snapshot,retain)=try await fetch()
                try Task.checkCancellation()
                guard usable(snapshot.fetchedAt) else {throw URLError(.resourceUnavailable)}
                if retain {
                    if snapshot.stale {
                        let expiry=Date(timeIntervalSince1970:Double(snapshot.fetchedAt)+Self.maxAge)
                        nextTrendRefresh=min(expiry,now().addingTimeInterval(300))
                    }
                    current=snapshot
                    write(snapshot)
                } else {
                    discard()
                    nextTrendRefresh=max(nextTrendRefresh,now().addingTimeInterval(60))
                }
                return snapshot
            } catch {
                try Self.checkFailure(error)
                nextTrendRefresh=max(nextTrendRefresh,now().addingTimeInterval(60))
                throw error
            }
        }
        pending=task
        return task
    }

    private func discard() {
        current=nil
        if let file { try? FileManager.default.removeItem(at:file) }
    }

    private func read() -> Snapshot? {
        guard let file, let input=try? FileHandle(forReadingFrom:file) else { return nil }
        defer { try? input.close() }
        guard let bytes=try? input.read(upToCount:Self.maxFile+1), bytes.count<=Self.maxFile,
              let value=try? JSONDecoder().decode(Snapshot.self,from:bytes),
              usable(value.fetchedAt), (1...24).contains(value.items.count),
              Set(value.items.map(\.id)).count==value.items.count,
              value.items.allSatisfy({ $0.id>0 && !$0.title.isEmpty && $0.aliases.count<=2 && $0.tags.count<=8 &&
                  !$0.genres.contains(where:Self.explicit) && !$0.tags.contains(where:Self.explicit) })
        else { discard(); return nil }
        return value
    }

    private func write(_ snapshot:Snapshot) {
        guard let file, let data=try? JSONEncoder().encode(snapshot), data.count<=Self.maxFile else { return }
        do {
            try FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
            try data.write(to:file,options:.atomic)
        } catch {
            // Keep the memory cache usable when macOS denies writes to disk.
            try? FileManager.default.removeItem(at:file)
        }
    }

    private func limit(_ http:HTTPURLResponse) {
        guard [429,503].contains(http.statusCode) || http.value(forHTTPHeaderField:"X-RateLimit-Remaining")=="0" else { return }
        let time=now()
        retryAt=max(retryAt,time.addingTimeInterval(60))
        if let delay=http.value(forHTTPHeaderField:"Retry-After") {
            if let seconds=Int(delay), seconds>=0 {
                retryAt=max(retryAt,time.addingTimeInterval(Double(seconds)))
            } else {
                let parser=DateFormatter()
                parser.locale=Locale(identifier:"en_US_POSIX")
                parser.dateFormat="EEE, dd MMM yyyy HH:mm:ss zzz"
                if let date=parser.date(from:delay) { retryAt=max(retryAt,date) }
            }
        }
        if let value=http.value(forHTTPHeaderField:"X-RateLimit-Reset").flatMap(Int.init) {
            retryAt=max(retryAt,Date(timeIntervalSince1970:Double(value)))
        }
    }

    private func fetch() async throws -> (Snapshot,Bool) {
        var fallback:(Snapshot,Bool)?
        if let (page,retain)=try await bulletin("trends",as:Snapshot.self),
           usable(page.fetchedAt),
           (1...24).contains(page.items.count), Set(page.items.map(\.id)).count==page.items.count,
           page.items.allSatisfy({ item in
               item.id>0 && item.id<=1_000_000_000 && Self.clean(item.title,max:180)==item.title &&
               ["TV","TV_SHORT","MOVIE","SPECIAL","OVA","ONA"].contains(item.format) &&
               item.aliases.count<=2 && item.tags.count<=8 && (1...32).contains(item.genres.count) &&
               (item.tags+item.genres+item.aliases).allSatisfy({ Self.clean($0,max:180)==$0 && !Self.explicit($0) }) &&
               (item.score.map{ (1...100).contains($0) } ?? true)
           }) {
            if var local=current,usable(local.fetchedAt),local.fetchedAt>page.fetchedAt {
                local.stale=true
                fallback=(local,true)
            } else if page.stale || age(page.fetchedAt)>=Self.freshAge {
                var delayed=page
                delayed.stale=true
                fallback=(delayed,retain)
            } else {
                return (page,retain)
            }
        }
        try Task.checkCancellation()
        do {
            guard now()>=retryAt else {throw URLError(.resourceUnavailable)}
            return try await directTrends()
        } catch {
            try Self.checkFailure(error)
            guard let fallback,usable(fallback.0.fetchedAt) else {throw error}
            return fallback
        }
    }

    private func directTrends() async throws -> (Snapshot,Bool) {
        var request=URLRequest(url:Self.endpoint,cachePolicy:.reloadIgnoringLocalCacheData)
        request.httpMethod="POST"
        request.setValue("Neko/7.0",forHTTPHeaderField:"User-Agent")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody=try JSONEncoder().encode(["query":Self.query])
        let (bytes,response)=try await session.bytes(for:request)
        defer { bytes.task.cancel() }
        guard let http=response as? HTTPURLResponse, http.url==Self.endpoint else { throw URLError(.badServerResponse) }
        limit(http)
        let maxBytes=512*1024
        guard http.statusCode==200, http.mimeType=="application/json",
              http.expectedContentLength<=Int64(maxBytes) else { throw URLError(.badServerResponse) }
        var data=Data()
        data.reserveCapacity(96*1024)
        for try await byte in bytes {
            guard data.count<maxBytes else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        let payload=try JSONDecoder().decode(Payload.self,from:data)
        guard payload.errors?.isEmpty != false, let media=payload.data?.Page.media,
              (1...24).contains(media.count) else { throw URLError(.cannotParseResponse) }
        var seen=Set<Int>()
        let items=media.compactMap { $0?.item }.filter { seen.insert($0.id).inserted }
        guard !items.isEmpty else { throw URLError(.cannotParseResponse) }
        return (Snapshot(fetchedAt:Int(now().timeIntervalSince1970),items:items),Self.retain(http))
    }

    private struct Payload:Decodable {
        struct ErrorInfo:Decodable {}
        struct Body:Decodable {
            struct PageInfo:Decodable { let media:[Media?] }
            let Page:PageInfo
        }
        let errors:[ErrorInfo]?
        let data:Body?
    }

    private static func clean(_ raw:String?,max:Int=96) -> String? {
        guard let raw, raw.utf8.count<=12_000 else { return nil }
        let value=raw.replacingOccurrences(of:"<[^>]*>",with:" ",options:.regularExpression)
            .replacingOccurrences(of:"&amp;",with:"&")
            .replacingOccurrences(of:"&quot;",with:"\"")
            .replacingOccurrences(of:"&#039;",with:"'")
            .replacingOccurrences(of:"&nbsp;",with:" ")
            .split(whereSeparator:\.isWhitespace).joined(separator:" ")
        guard !value.isEmpty, !value.contains("<"), !value.contains(">"), !value.contains("://"),
              !value.unicodeScalars.contains(where:CharacterSet.controlCharacters.contains) else { return nil }
        return String(value.prefix(max))
    }

    private static func explicit(_ value:String) -> Bool {
        ["hentai","ecchi","adult","erotica","18+","explicit sex","nudity"].contains(value.lowercased())
    }

    private struct Media:Decodable {
        struct Name:Decodable { let romaji,english,native:String? }
        struct Start:Decodable { let year:Int? }
        struct Studios:Decodable {
            struct Node:Decodable { let name:String? }
            let nodes:[Node?]?
        }
        struct Stats:Decodable {
            struct Part:Decodable { let score,amount:Int? }
            let scoreDistribution:[Part?]?
            var votes:Int? {
                guard let parts=scoreDistribution, (1...10).contains(parts.count) else { return nil }
                var sum=0, seen=Set<Int>()
                for part in parts {
                    guard let score=part?.score, (1...100).contains(score), seen.insert(score).inserted,
                          let amount=part?.amount, (0...100_000_000).contains(amount) else { return nil }
                    sum+=amount
                }
                return sum>0 ? sum:nil
            }
        }
        struct Tag:Decodable {
            let name:String?
            let rank:Int?
            let isAdult,isGeneralSpoiler,isMediaSpoiler:Bool?
        }
        let id,idMal,seasonYear,trending,averageScore:Int?
        let isAdult:Bool?
        let type,status,format,description:String?
        let title:Name?
        let genres:[String?]?
        let startDate:Start?
        let stats:Stats?
        let tags:[Tag?]?
        let studios:Studios?

        var item:Item? {
            guard isAdult==false, type=="ANIME", status=="RELEASING" || status=="FINISHED",
                  let id, id>0, let format, ["TV","TV_SHORT","MOVIE","SPECIAL","OVA","ONA"].contains(format)
            else { return nil }
            let names=[title?.romaji,title?.english,title?.native].compactMap { clean($0,max:180) }
            guard let primary=names.first else { return nil }
            var encountered=Set([primary.lowercased()])
            let aliases=names.dropFirst().filter { encountered.insert($0.lowercased()).inserted }
            let genres=(genres ?? []).compactMap { clean($0,max:48) }
            guard !genres.isEmpty, genres.count<=32, !genres.contains(where:explicit) else { return nil }
            let safe=(tags ?? []).compactMap { $0 }.filter {
                $0.isAdult==false && $0.isGeneralSpoiler==false && $0.isMediaSpoiler==false && (50...100).contains($0.rank ?? 0)
            }.sorted { ($0.rank ?? 0)>($1.rank ?? 0) }
            var tagsSeen=Set<String>()
            let labels=safe.compactMap { clean($0.name,max:60) }.filter {
                !explicit($0) && tagsSeen.insert($0.lowercased()).inserted
            }
            let studio=studios?.nodes?.compactMap { clean($0?.name) }.first
            let summary=description.flatMap { text in
                text.contains("~!") || text.contains("!~") ? nil:clean(text,max:390)
            }
            let year=startDate?.year ?? seasonYear
            return Item(id:id,idMal:idMal.flatMap { $0>0 ? $0:nil },title:primary,aliases:Array(aliases),
                        genres:genres,tags:Array(labels.prefix(8)),
                        score:averageScore.flatMap { (1...100).contains($0) ? $0:nil },
                        votes:stats?.votes,year:year.flatMap { (1900...2200).contains($0) ? $0:nil },
                        format:format,studio:studio,summary:summary,trend:trending.flatMap { $0>=0 ? $0:nil })
        }
    }
}
