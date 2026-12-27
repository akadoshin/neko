import Foundation

private final class ReviewTransport:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// Muestra de reseñas de MAL, ordenadas por utilidad. Los textos son transitorios.
// La salida y la caché solo contienen cifras y nombres fijos de los temas.
actor ReviewSample {
    static let shared=ReviewSample()
    private static let session:URLSession = {
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieStorage=nil
        config.httpShouldSetCookies=false
        config.urlCredentialStorage=nil
        config.urlCache=nil
        config.timeoutIntervalForRequest=3
        config.timeoutIntervalForResource=5
        config.httpMaximumConnectionsPerHost=2
        return URLSession(configuration:config,delegate:ReviewTransport(),delegateQueue:nil)
    }()
    private struct Review:Decodable {
        let mal_id:Int?,type:String?,review:String?,score:Int?
        let is_spoiler:Bool?,is_preliminary:Bool?
    }
    private struct Page:Decodable {let data:[Review?]}
    private struct Topic:Encodable {let name:String,count:Int}
    private struct Snapshot:Encodable {
        let mal:Int
        let source="MyAnimeList"
        let scores:[Int],topics:[Topic],fetchedAt:Int
        func encoded() throws -> String {
            let encoder=JSONEncoder()
            encoder.outputFormatting=[.sortedKeys]
            return String(decoding:try encoder.encode(self),as:UTF8.self)
        }
    }

    private static let subjects:[(name:String,terms:Set<String>,phrases:[String])]=[
        ("Ritmo",["pacing","paced","ritmo","ritmos"],["slow pace","fast pace","the pace"]),
        ("Animación",["animation","animations","animator","animators","sakuga","animacion","animaciones","animadores"],[]),
        ("Personajes",["character","characters","personaje","personajes","protagonist","protagonists","protagonista","protagonistas","antagonist","antagonists","antagonista","antagonistas"],[]),
        ("Música",["soundtrack","soundtracks","ost","bgm","music","musica"],["banda sonora","musical score"]),
        ("Trama",["plot","plots","storyline","storylines","story","narrative","storytelling","trama","tramas","historia","guion","narrativa"],[]),
        ("Mundo",["worldbuilding","ambientacion"],["world building","fictional world","fantasy world","the world of","construccion del mundo","mundo de fantasia","mundo ficticio"]),
        ("Emoción",["emotion","emotions","emotional","emotionally","emocion","emociones","emocional","emocionales","emocionante","emocionantes","emotivo","emotiva"],[])
    ]
    // Palabras completas y expresiones delimitadas. Un tema se cuenta una sola
    // vez en cada reseña, sin decidir si al autor le gustó o no.
    static func mentions(_ body:String) -> Set<String> {
        let normalized=body.folding(options:[.caseInsensitive,.diacriticInsensitive,.widthInsensitive],
                                    locale:Locale(identifier:"es"))
        let words=normalized.split(whereSeparator:{!$0.isLetter && !$0.isNumber}).map(String.init)
        let vocabulary=Set(words)
        let sentence=" "+words.joined(separator:" ")+" "
        return Set(subjects.filter { subject in
            !subject.terms.isDisjoint(with:vocabulary) || subject.phrases.contains {sentence.contains(" "+$0+" ")}
        }.map(\.name))
    }
    private static func summarize(_ page:Page,mal:Int) -> Snapshot {
        var seen=Set<Int>(),scores=[Int](),counts=[String:Int]()
        for case let row? in page.data {
            guard scores.count<20 else {break}
            guard row.type=="anime",row.is_spoiler==false,row.is_preliminary==false,
                  let id=row.mal_id,(1...1_000_000_000).contains(id),let point=row.score,(1...10).contains(point),
                  let body=row.review,(1...131072).contains(body.utf8.count),body.rangeOfCharacter(from:.letters) != nil,
                  seen.insert(id).inserted else {continue}
            scores.append(point)
            for name in mentions(body) {counts[name,default:0]+=1}
        }
        var topics:[Topic]=counts.map{Topic(name:$0.key,count:$0.value)}
        topics.sort{left,right in
            if left.count==right.count {return left.name<right.name}
            return left.count>right.count
        }
        return Snapshot(mal:mal,scores:scores,topics:topics,fetchedAt:Int(Date().timeIntervalSince1970))
    }

    private var pending=[Int:Task<Snapshot,Error>]()
    private var cache=[Int:Snapshot]()
    private var starts=[Date]()
    private var retryAt=Date.distantPast

    func handle(_ input:String) async throws -> String {
        guard input.utf8.count<=160,
              let form=try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? [String:Any],
              form.count==2,form["op"] as? String=="reviews",
              let raw=form["mal"] as? NSNumber,CFGetTypeID(raw) != CFBooleanGetTypeID(),
              !["f","d"].contains(String(cString:raw.objCType)),let id=raw as? Int,(1...9_999_999).contains(id)
        else {throw URLError(.badURL)}
        let now=Date()
        cache=cache.filter{(0..<900).contains(now.timeIntervalSince1970-Double($0.value.fetchedAt))}
        if let cached=cache[id] {return try cached.encoded()}
        if let active=pending[id] {return try await active.value.encoded()}
        starts.removeAll{now.timeIntervalSince($0)>=60}
        guard now>=retryAt,pending.count<2,starts.count<12,starts.suffix(2).filter({now.timeIntervalSince($0)<1}).count<2
        else {throw URLError(.resourceUnavailable)}
        starts.append(now)
        let task=Task {try await fetch(id)}
        pending[id]=task
        defer {pending[id]=nil}
        return try await task.value.encoded()
    }
    private func fetch(_ mal:Int) async throws -> Snapshot {
        let suffix="preliminary=false&spoilers=false&sort=most_helpful"
        guard let url=URL(string:"https://api.tenrai.org/v1/anime/\(mal)/reviews?"+suffix) else {throw URLError(.badURL)}
        var request=URLRequest(url:url)
        request.setValue("Neko/7.7",forHTTPHeaderField:"User-Agent")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        let (bytes,response)=try await Self.session.bytes(for:request)
        defer {bytes.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.url==url else {throw URLError(.badServerResponse)}
        if [429,503].contains(http.statusCode) {
            let seconds=http.value(forHTTPHeaderField:"Retry-After").flatMap(Int.init) ?? 60
            retryAt=Date().addingTimeInterval(Double(max(60,min(86400,seconds))))
        }
        let maxBytes=1_048_576
        guard http.statusCode==200,http.mimeType=="application/json",http.expectedContentLength<=Int64(maxBytes)
        else {throw URLError(.badServerResponse)}
        var data=Data()
        data.reserveCapacity(200*1024)
        for try await byte in bytes {
            guard data.count<maxBytes else {throw URLError(.dataLengthExceedsMaximum)}
            data.append(byte)
        }
        let page=try JSONDecoder().decode(Page.self,from:data)
        guard page.data.count<=100 else {throw URLError(.cannotParseResponse)}
        let sample=Self.summarize(page,mal:mal)
        if http.value(forHTTPHeaderField:"Cache-Control")?.lowercased().contains("no-store") != true {
            if cache.count>=32,let oldest=cache.min(by:{$0.value.fetchedAt<$1.value.fetchedAt})?.key {cache[oldest]=nil}
            cache[mal]=sample
        }
        return sample
    }
}
