import Foundation

private final class MALRequests: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession, task:URLSessionTask, willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest, completionHandler:@escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum MyAnimeList {
    private struct Entry:Decodable {
        struct Airing:Decodable { let from:String? }
        let mal_id:Int, type:String?, year:Int?, aired:Airing?, score:Double?, scored_by:Int?
    }
    private struct Payload:Decodable { let data:Entry }
    private struct Rating:Encodable {
        let id:Int, score:Double, votes:Int, year:Int, format:String
        let scale=10
    }

    private static let store:Store = {
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieStorage=nil
        config.httpShouldSetCookies=false
        config.urlCredentialStorage=nil
        config.urlCache=nil
        config.timeoutIntervalForRequest=5
        config.timeoutIntervalForResource=8
        config.httpMaximumConnectionsPerHost=2
        return Store(session:URLSession(configuration:config,delegate:MALRequests(),delegateQueue:nil))
    }()

    static func lookup(mal:Int,queueIfBusy:Bool=false) async throws -> String {
        try await store.lookup(mal:mal,queueIfBusy:queueIfBusy)
    }

    static func episode(mal:Int,number:Int) async throws -> String {
        try await store.episode(mal:mal,number:number)
    }

    actor Store {
        private let session:URLSession
        private let now:@Sendable () -> Date
        private var recent=[Date]()
        private var retryAt=Date.distantPast
        private var pending=[Int:Task<String,Error>]()
        private var cache=[Int:(until:Date,json:String)]()
        private var episodes=[String:(until:Date,text:String)]()
        private var requestingEpisode=false

        // Never use a series synopsis or another episode as a substitute.
        func episode(mal:Int,number:Int) async throws -> String {
            guard (1...9_999_999).contains(mal),(1...20000).contains(number),!requestingEpisode else {return ""}
            let key="\(mal)/episodes/\(number)"
            let time=now()
            if let cached=episodes[key],cached.until>time {return cached.text}
            requestingEpisode=true
            defer {requestingEpisode=false}
            for _ in 0..<3 {
                try Task.checkCancellation()
                recent.removeAll {now().timeIntervalSince($0)>=60}
                guard now()>=retryAt,recent.count<30 else {return ""}
                if recent.suffix(2).filter({now().timeIntervalSince($0)<1}).count<2 {break}
                try await Task.sleep(for:.milliseconds(1050))
            }
            guard recent.suffix(2).filter({now().timeIntervalSince($0)<1}).count<2,now()>=retryAt else {return ""}
            recent.append(now())
            let url=URL(string:"https://api.tenrai.org/v1/anime/"+key)!
            var request=URLRequest(url:url)
            request.setValue("application/json",forHTTPHeaderField:"Accept")
            let (bytes,response)=try await session.bytes(for:request)
            defer {bytes.task.cancel()}
            guard let http=response as? HTTPURLResponse,http.url==url else {return ""}
            if [429,503].contains(http.statusCode){backoff(http);return ""}
            guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=65536 else {return ""}
            var data=Data()
            for try await byte in bytes {
                guard data.count<65536 else {return ""}
                data.append(byte)
            }
            let text=Self.verifiedSynopsis(data,mal:mal,number:number,now:now())
            episodes=episodes.filter{$0.value.until>time}
            if episodes.count>=12,let oldest=episodes.min(by:{$0.value.until<$1.value.until})?.key {episodes[oldest]=nil}
            episodes[key]=(time.addingTimeInterval(text.isEmpty ? 120:900),text)
            return text
        }

        nonisolated static func verifiedSynopsis(_ bytes:Data,mal:Int,number:Int,now:Date) -> String {
            struct Payload:Decodable {
                struct Episode:Decodable {let mal_id:Int,url:URL,aired:String,synopsis:String}
                let data:Episode
            }
            guard let entry=try? JSONDecoder().decode(Payload.self,from:bytes).data,
                  entry.mal_id==number,entry.url.scheme=="https",entry.url.host=="myanimelist.net",
                  entry.url.user==nil,entry.url.password==nil,entry.url.port==nil,
                  let date=ISO8601DateFormatter().date(from:entry.aired),date<=now else {return ""}
            let parts=entry.url.pathComponents
            guard parts.count==6,parts[1]=="anime",parts[2]==String(mal),
                  parts[4]=="episode",parts[5]==String(number) else {return ""}
            let text=entry.synopsis.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ")
            guard (45...3200).contains(text.utf16.count),
                  text.range(of:#"(?i)\b(?:next episode|upcoming episode|next time|future episodes?|spoiler|proximo episodio|siguiente episodio)\b"#, options:.regularExpression)==nil else {return ""}
            return text
        }


        init(session:URLSession, now:@escaping @Sendable () -> Date = { Date() }) {
            self.session=session
            self.now=now
        }

        func lookup(mal:Int,queueIfBusy:Bool=false) async throws -> String {
            try await lookup(mal:mal,waits:queueIfBusy ? 2 : 0)
        }

        private func lookup(mal:Int,waits:Int) async throws -> String {
            try Task.checkCancellation()
            guard (1...9_999_999).contains(mal) else { throw URLError(.badURL) }
            if let task=pending[mal] { return try await task.value }
            let time=now()
            cache=cache.filter { $0.value.until > time }
            if let hit=cache[mal] { return hit.json }
            recent.removeAll { time.timeIntervalSince($0) >= 60 }
            guard time >= retryAt, recent.count < 30 else {return "{}"}
            if pending.count>=2 || recent.suffix(2).filter({time.timeIntervalSince($0)<1}).count>=2 {
                // Una ficha recién abierta puede ocupar un cupo de la primera ventana.
                // Con cuatro referencias en el chat se pueden necesitar dos ventanas más.
                guard waits>0 else {return "{}"}
                try await Task.sleep(for:.milliseconds(1100))
                return try await lookup(mal:mal,waits:waits-1)
            }
            recent.append(time)
            let task=Task { try await fetch(mal) }
            pending[mal]=task
            defer { pending[mal]=nil }
            let json=try await task.value
            if cache.count >= 80, let oldest=cache.min(by:{ $0.value.until < $1.value.until })?.key {
                cache[oldest]=nil
            }
            cache[mal]=(now().addingTimeInterval(json == "{}" ? 120 : 600),json)
            return json
        }

        private func backoff(_ response:HTTPURLResponse) {
            let time=now()
            var next=time.addingTimeInterval(60)
            if let header=response.value(forHTTPHeaderField:"Retry-After") {
                if let delay=Int(header), delay > 0, delay <= 86_400 {
                    next=time.addingTimeInterval(TimeInterval(delay))
                } else {
                    let formatter=DateFormatter()
                    formatter.locale=Locale(identifier:"en_US_POSIX")
                    formatter.timeZone=TimeZone(secondsFromGMT:0)
                    formatter.dateFormat="EEE, dd MMM yyyy HH:mm:ss zzz"
                    if let value=formatter.date(from:header), value > time { next=value }
                }
            }
            retryAt=max(retryAt,next)
        }

        private func fetch(_ mal:Int) async throws -> String {
            // Tenrai conserva el esquema de Jikan v4. Solo se consulta un ID verificado.
            let url=URL(string:"https://api.tenrai.org/v1/anime/\(mal)")!
            var request=URLRequest(url:url)
            request.setValue("application/json",forHTTPHeaderField:"Accept")
            let (bytes,response)=try await session.bytes(for:request)
            defer { bytes.task.cancel() }
            guard let http=response as? HTTPURLResponse, http.url == url else { throw URLError(.badServerResponse) }
            if http.statusCode == 404 { return "{}" }
            if http.statusCode == 429 || http.statusCode == 503 {
                backoff(http)
                throw URLError(.resourceUnavailable)
            }
            let limit=262_144
            guard http.statusCode == 200, http.mimeType == "application/json",
                  http.expectedContentLength <= Int64(limit) else { throw URLError(.badServerResponse) }
            var data=Data()
            data.reserveCapacity(16_384)
            for try await byte in bytes {
                guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
                data.append(byte)
            }
            let item=try JSONDecoder().decode(Payload.self,from:data).data
            guard item.mal_id == mal else { throw URLError(.cannotParseResponse) }
            guard let score=item.score, (1...10).contains(score),
                  let votes=item.scored_by, (1...1_000_000_000).contains(votes),
                  let format=item.type, ["TV","Movie","OVA","ONA","Special","TV Special","Music","CM","PV"].contains(format)
            else { return "{}" }
            let first=item.aired?.from.flatMap { Int($0.prefix(4)) }
            let year=[first,item.year].compactMap { $0 }.first { (1900...2100).contains($0) } ?? 0
            let result=Rating(id:mal,score:score,votes:votes,year:year,format:format)
            return String(decoding:try JSONEncoder().encode(result),as:UTF8.self)
        }
    }
}
