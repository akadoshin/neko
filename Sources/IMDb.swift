import Foundation
import zlib

// Ambas descargas son públicas e idénticas para cualquier título. Los identificadores
// solicitados se cruzan en el Mac. Solo se conserva la intersección de los dos índices.
enum IMDb {
    private static let catalog = URL(string:"https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json")!
    private static let ratings = URL(string:"https://datasets.imdbws.com/title.ratings.tsv.gz")!
    private static let cache = Cache()

    static func lookup(anilist:Int, mal:Int, movie:Bool) async throws -> String {
        guard (0...9_999_999).contains(anilist), (0...9_999_999).contains(mal), anilist>0 || mal>0 else { return "{}" }
        let index = try await cache.current()
        return try index.response(anilist:anilist, mal:mal, movie:movie)
    }

    // El chat inicia la descarga una sola vez. Si el índice aún no está listo,
    // entrega las otras fuentes y lo incorpora en la siguiente consulta.
    static func rankingIndex() async -> Index? {
        try? await cache.current(waitForDownload:false)
    }

    struct Match: Codable {
        let mal:Int, movie:Bool, id:String, score:Double, votes:Int, shared:Bool
    }
    struct Index: Codable {
        let fetched:Date, date:String, entries:[Int:Match]

        func response(anilist:Int, mal:Int, movie:Bool) throws -> String {
            let match:Match?
            if anilist>0 { match = entries[anilist] }
            else {
                guard anilist == 0, mal>0 else { return "{}" }
                let values = entries.values.filter { $0.mal == mal }
                guard values.count == 1 else { return "{}" }
                match = values.first
            }
            guard let row = match, row.movie == movie, !movie || !row.shared, mal == 0 || row.mal == mal,
                  IMDb.valid(id:row.id), (1...10).contains(row.score), (1...100_000_000).contains(row.votes)
            else { return "{}" }
            let result:[String:Any] = ["id":row.id, "score":row.score, "scale":10, "votes":row.votes,
                                       "scope":movie ? "movie" : "series", "date":date, "shared":row.shared]
            return String(decoding:try JSONSerialization.data(withJSONObject:result), as:UTF8.self)
        }
    }

    private actor Cache {
        private var memory:Index?
        private var pending:Task<Index,Error>?
        private var retryAt = Date.distantPast
        private let file:URL = {
            #if IMDB_FIXTURES
            let root = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
            #elseif CHECKS
            let root = FileManager.default.temporaryDirectory.appendingPathComponent("neko-imdb-checks")
            #else
            let root = FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask)[0]
                .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.neko.jkanime")
            #endif
            return root.appendingPathComponent("imdb-v1.json")
        }()

        func current(waitForDownload:Bool=true) async throws -> Index {
            if memory == nil, pending == nil, Date() >= retryAt,
               let info = try? file.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
               info.isRegularFile == true, let size = info.fileSize, (1...4_194_304).contains(size),
               let data = try? Data(contentsOf:file),
               let saved = try? JSONDecoder().decode(Index.self,from:data),
               saved.date.range(of:#"^\d{4}-\d{2}-\d{2}$"#,options:.regularExpression) != nil {
                memory = saved
            }
            let age = memory.map { Date().timeIntervalSince($0.fetched) } ?? .infinity
            let day:TimeInterval = 86_400
            if let memory, (0..<day).contains(age) { return memory }
            if !(0..<7*day).contains(age) { memory = nil }
            if pending == nil, Date() >= retryAt {
                let task = Task.detached(priority:.utility) { [file] in
                    let index = try await IMDb.refresh()
                    try? FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
                    try? JSONEncoder().encode(index).write(to:file,options:.atomic)
                    return index
                }
                pending = task
                Task {
                    do { memory = try await task.value }
                    catch { retryAt = Date().addingTimeInterval(15*60) }
                    pending = nil
                }
            }
            // El respaldo de hasta siete días sigue visible durante la actualización.
            if let memory { return memory }
            guard waitForDownload, let pending else { throw URLError(.resourceUnavailable) }
            return try await pending.value
        }
    }

    private final class Download: NSObject, URLSessionDownloadDelegate {
        static let limit = 18 * 1_048_576
        func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                        newRequest request:URLRequest,completionHandler:@escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
        func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didWriteData bytesWritten:Int64,
                        totalBytesWritten:Int64,totalBytesExpectedToWrite:Int64) {
            if max(totalBytesWritten,totalBytesExpectedToWrite) > Self.limit { downloadTask.cancel() }
        }
        func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didFinishDownloadingTo location:URL) {}
    }

    private static let session:URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpCookieStorage = nil
        cfg.httpShouldSetCookies = false
        cfg.allowsConstrainedNetworkAccess = false
        cfg.urlCache = nil
        cfg.urlCredentialStorage = nil
        cfg.timeoutIntervalForRequest = 18
        cfg.timeoutIntervalForResource = 42
        return URLSession(configuration:cfg, delegate:Download(), delegateQueue:nil)
    }()
    private static func fetch(_ url:URL) async throws -> (Data,String?) {
        let (file,response) = try await session.download(from:url)
        defer { try? FileManager.default.removeItem(at:file) }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url,
              let size = try file.resourceValues(forKeys:[.fileSizeKey]).fileSize,
              (1...Download.limit).contains(size) else { throw URLError(.badServerResponse) }
        return (try Data(contentsOf:file),http.value(forHTTPHeaderField:"x-amz-meta-run-date"))
    }

    private static func refresh() async throws -> Index {
        async let raw = fetch(catalog)
        async let archive = fetch(ratings)
        let (links,values) = try await (raw,archive)
        let index = try build(links:links.0,gzip:values.0,run:values.1)
        guard index.entries.count >= 1_000 else { throw URLError(.cannotParseResponse) }
        return index
    }

    private static func valid(id:String) -> Bool {
        guard (9...11).contains(id.utf8.count),id.hasPrefix("tt"),
              id.utf8.dropFirst(2).allSatisfy({ (48...57).contains($0) }),
              let number = Int(id.dropFirst(2)),number>0 else { return false }
        return id.utf8.count == 9 || id.utf8.dropFirst(2).first != 48
    }

    private struct Link: Decodable {
        struct TMDB: Decodable { let tv:Int?, movie:[Int]? }
        let anilist_id:Int?, mal_id:Int?, imdb_id:[String]?, type:String?, themoviedb_id:TMDB?
    }

    static func build(links:Data,gzip:Data,run:String?) throws -> Index {
        let rows = try JSONDecoder().decode([Link].self,from:links)
        var choices = [Int:(mal:Int,movie:Bool,id:String)]()
        var owners = [Int:Int](), seen = Set<Int>(), rejected = Set<Int>()
        var shows = [String:Set<String>]()
        var used = [String:Int]()
        for row in rows {
            let mal = row.mal_id ?? 0
            guard (0...9_999_999).contains(mal) else { continue }
            // Claves negativas reservadas a los casos sin identificador de AniList.
            let anime = row.anilist_id ?? -mal
            guard anime != 0, row.anilist_id == nil || (1...9_999_999).contains(anime) else { continue }
            if !seen.insert(anime).inserted { rejected.insert(anime) }
            if mal > 0, let other = owners.updateValue(anime,forKey:mal), other != anime {
                rejected.formUnion([anime,other])
            }
            guard let ids = row.imdb_id, ids.count == 1, let id = ids.first, valid(id:id),
                  let tmdb = row.themoviedb_id else { continue }
            let movie = row.type == "MOVIE"
            // Una película puede apuntar a los episodios especiales de la serie en el mapa.
            // Exigir el tipo correcto también en TMDB evita atribuirle la nota de la serie.
            if movie, let films = tmdb.movie, films.count == 1, let film = films.first, film>0, tmdb.tv == nil {
                shows[id,default:[]].insert("movie\(film)")
            } else if ["TV","ONA"].contains(row.type ?? ""),let tv = tmdb.tv,tv>0,tmdb.movie == nil {
                shows[id,default:[]].insert("tv\(tv)")
            } else { continue }
            used[id,default:0] += 1
            choices[anime] = (mal,movie,id)
        }
        let wanted = Set(shows.keys.compactMap { Int($0.dropFirst(2)) })
        let matches = try parse(gzip,wanted:wanted)
        var output = [Int:Match]()
        for (anime,row) in choices where !rejected.contains(anime) && shows[row.id]?.count == 1 {
            let shared = (used[row.id] ?? 0) > 1
            guard !row.movie || !shared, let value = matches[row.id] else { continue }
            output[anime] = Match(mal:row.mal,movie:row.movie,id:row.id,score:value.score,votes:value.votes,shared:shared)
        }
        let now = Date()
        let date = run.flatMap { $0.range(of:#"^\d{4}-\d{2}-\d{2}$"#,options:.regularExpression) == nil ? nil : $0 }
            ?? String(now.ISO8601Format().prefix(10))
        return Index(fetched:now,date:date,entries:output)
    }

    // Recorre el TSV en memoria sin construir cadenas para los ~1,7 millones de títulos ajenos.
    private static func parse(_ gzip:Data,wanted:Set<Int>) throws -> [String:(score:Double,votes:Int)] {
        guard (18...Download.limit).contains(gzip.count) else { throw URLError(.badServerResponse) }
        let capacity = 64 * 1_048_576
        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity:capacity)
        defer { buffer.deallocate() }
        var stream = z_stream()
        guard inflateInit2_(&stream,MAX_WBITS+16,ZLIB_VERSION,Int32(MemoryLayout<z_stream>.size)) == Z_OK
        else { throw URLError(.cannotDecodeRawData) }
        defer { inflateEnd(&stream) }
        stream.next_out = buffer
        stream.avail_out = uInt(capacity)
        let status = gzip.withUnsafeBytes { input -> Int32 in
            stream.next_in = UnsafeMutablePointer(mutating:input.bindMemory(to:UInt8.self).baseAddress)
            stream.avail_in = uInt(input.count)
            return inflate(&stream,Z_FINISH)
        }
        guard status == Z_STREAM_END, stream.avail_in == 0 else { throw URLError(.cannotDecodeRawData) }
        let bytes = UnsafeBufferPointer(start:buffer,count:Int(stream.total_out))
        let header = "tconst\taverageRating\tnumVotes\n".utf8
        guard bytes.starts(with:header),bytes.last == 10 else { throw URLError(.cannotParseResponse) }
        var result = [String:(score:Double,votes:Int)]()
        var start = header.count
        while start < bytes.count {
            guard let lineEnd = memchr(buffer+start,10,bytes.count-start) else { throw URLError(.cannotParseResponse) }
            let end = lineEnd.assumingMemoryBound(to:UInt8.self)-buffer
            defer { start = end+1 }
            guard end-start >= 15, bytes[start] == 116, bytes[start+1] == 116 else { continue }
            var id = 0, i = start+2
            while i < start+11 && (48...57).contains(bytes[i]) {
                id = id*10+Int(bytes[i])-48
                i += 1
            }
            guard i >= start+9, bytes[i] == 9, wanted.contains(id) else { continue }
            let fields = String(decoding:bytes[start..<end],as:UTF8.self).split(separator:"\t",omittingEmptySubsequences:false)
            guard fields.count == 3, let value = Double(fields[1]), (1...10).contains(value),
                  let votes = Int(fields[2]), (1...100_000_000).contains(votes) else { continue }
            let key = String(fields[0])
            guard result.updateValue((value,votes),forKey:key) == nil else { throw URLError(.cannotParseResponse) }
        }
        return result
    }
}
