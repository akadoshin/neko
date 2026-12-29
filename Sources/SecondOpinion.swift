import Foundation

@MainActor
enum SecondOpinion {
    enum Failure: String, LocalizedError {
        case invalid = "This title does not qualify for an online analysis."
        case question = "Check the question and its references. Leave out personal details, links, and keys."
        case disconnected = "Online analysis is unavailable. Mika can still use local information."
        case unsupported = "Mika could not verify an answer from the available information."
        case offline = "Could not reach the provider. Check your connection."
        case response = "The provider’s response failed validation."
        case service = "Neko’s local service could not complete the request."
        case unavailable = "The provider is currently unavailable."
        case model = "The provider did not recognize the model or its configuration."
        case empty = "The synopsis does not offer enough evidence for another interpretation."
        case busy = "An analysis is already running."
        case cancelled = "Analysis canceled."
        var errorDescription: String? {
            #if NEKO_SERVICE || CHECKS || OPINION_TESTS
            return rawValue
            #else
            return NekoLanguage.text(rawValue)
            #endif
        }
    }

    #if !NEKO_SERVICE
    private typealias Object = [String: Any]
    private enum Provider: String { case openai, anthropic }
    private static var active: Task<String, Error>?
    private(set) static var generation = UUID()

    static func forgetCredentials() {
        reset()
        #if os(iOS)
        PhoneCredentials.forget()
        #elseif !OPINION_TESTS && !CHECKS
        MikaCredentials.forget()
        #endif
    }
    static var hasLegacy: Bool {
        #if os(iOS)
        return PhoneCredentials.hasLegacy
        #elseif !OPINION_TESTS && !CHECKS
        return MikaCredentials.hasLegacy
        #else
        return false
        #endif
    }

    static func cancel() {
        generation = UUID()
        #if !CHECKS && !OPINION_TESTS
        usageJob?.cancel()
        usageJob=nil
        usageID=nil
        #endif
        active?.cancel()
        active = nil
    }

    static func reset() {
        cancel()
        #if !CHECKS && !OPINION_TESTS
        local.removeAll()
        #if os(macOS)
        LocalService.reset()
        #endif
        #endif
    }

    private static func encode(_ object: Object) throws -> String {
        String(decoding: try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]), as: UTF8.self)
    }

    private struct Submission {
        let fields: Object
        var goalVersion: String?
        var summary: String? { fields["summary"] as? String }
        var isQuestion: Bool { fields["question"] != nil || task=="episode" }
        var task: String {fields["task"] as? String ?? "reason"}
    }

    // Validate every outbound string, including metadata and plot summaries.
    // Mask bounded Spanish idioms only for the vocabulary check. Link, contact,
    // credential and instruction checks always see the full original text.
    private static func publicText(_ value: String, _ range: ClosedRange<Int>) -> Bool {
        guard range.contains(value.utf16.count), !sensitive(value) else { return false }
        let folded = EditorialPolicy.fold(value.decomposedStringWithCompatibilityMapping)
        let words = folded
            .replacingOccurrences(of:#"\bun correo (?=(?:de|del|con|que|misterioso|anonimo)\b)"#,with:"un evento ",options:.regularExpression)
            .replacingOccurrences(of:#"\bpersonaje clave\b(?!\s*(?:[:=]|de (?:la )?api))"#,with:"personaje vital",options:.regularExpression)
            .replacingOccurrences(of:#"\b(buena|mala|mejor|excelente) direccion\b(?!\s*[:=])"#,with:"$1 narracion",options:.regularExpression)
        guard !words.isEmpty, EditorialPolicy.allowed(words, 1...words.utf16.count) else { return false }
        let blocked = #"(?:[a-z][a-z0-9+.-]{0,30}://|(?:mailto|file|data|javascript):|(?:^|\s)//|\b[a-z0-9_-]{1,64}\.[a-z]{2,24}\b(?!-[a-z])|(?:\b\d{1,3}\.){3}\d{1,3}\b|\b(?:authorization|passphrase|credenciales?|passcode|security code|credit card|bank account|pin de acceso|secret[_-]?access[_-]?key)\b|\b(?:pin|secreto?)\s*[:=]|\b(?:github_pat_|gh[pousr]_|xox[baprs]-|akia[0-9a-z]{16}|basic\s+[a-z0-9+/=]{12,}))"#
        return folded.range(of:blocked,options:.regularExpression) == nil && publicContext(folded)
    }

    private static func references(_ raw: Any?) throws -> [Object] {
        guard let evidence = raw as? [Object], evidence.count <= 4 else { throw Failure.question }
        let latest = Calendar(identifier: .gregorian).component(.year, from: Date()) + 1
        return try evidence.map { item in
            guard Set(item.keys).isSubset(of: ["title","year","genres","summary","score"]),
                  let title = item["title"] as? String, publicText(title, 1...180),
                  let genres = item["genres"] as? [String], genres.count <= 14,
                  genres.allSatisfy({ publicText($0, 1...50) }) else { throw Failure.question }
            var fields: Object = ["title":title, "genres":Set(genres).sorted()]
            if let raw = item["year"] {
                guard let year = raw as? Int, (1900...latest).contains(year) else { throw Failure.question }
                fields["year"] = year
            }
            if let raw = item["summary"] {
                guard let description = raw as? String, publicText(description, 1...1800) else { throw Failure.question }
                fields["summary"] = description
            }
            if let raw = item["score"] {
                guard let n = raw as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
                      n.doubleValue.isFinite, n.doubleValue > 0, n.doubleValue <= 10 else { throw Failure.question }
                fields["score"] = n.doubleValue
            }
            guard !genres.isEmpty || fields.count > 2 else { throw Failure.question }
            return fields
        }
    }

    private enum Dialogue {
        static let command = #"^[!$./:-]|\b(?:reprodu(?:ce|cir)\w*|abre|abrir|anade\w*|anadir|agrega\w*|agregar|guarda\w*|borra\w*|elimina\w*|quita\w*|descarga\w*|marca\w*|ejecuta\w*|configura\w*|play|open|add|save|delete|remove|download|mark|run|execute|set)\b"#
        static let goals: Set<String> = ["watch","download","list","remember","handoff","recap","scene","stop","edit"]
        static let genres: Set<String> = ["Acción","Aventura","Comedia","Romance","Fantasía","Drama","Ciencia ficción",
                                          "Misterio","Deportes","Terror","Sobrenatural","Recuentos de la vida","Suspenso","Música"]
        static let privateActions: Set<String> = ["taste", "saved", "continue"]
        static let redacted = privateActions.union([
            "recommend", "focus", "compare", "similar", "ratings", "facts", "help", "chat", "search"
        ])
        static let intents = redacted.union(["analysis", "identify", "clarify", "trending"])
        static let hints = intents.union(["auto", "discover"])
        static let lookup: Set<String> = ["facts", "ratings", "recommend", "search"]
        static let candidates: Set<String> = ["identify", "recommend", "similar", "search", "trending"]
    }

    private static func sensitive(_ text:String) -> Bool {
        EditorialPolicy.fold(text).range(of:#"neko1-|nekoguest|[a-z0-9_-]{43,}"#,options:.regularExpression) != nil
    }

    private static func publicContext(_ folded: String) -> Bool {
        let plain = folded.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).joined(separator: " ")
        let personal = #"\b(?:me llamo|(?:my|mi) pin|pin (?:is |es )?\d{3,8}|mi (?:nombre (?:es|real)|numero|lista|perfil|biblioteca|historial|cuenta|progreso)|mis (?:gustos|preferencias|favorit[oa]s|generos|pendientes|descargas)|donde (?:me )?quede|lo que (?:he )?vi(?:sto)?|lo que (?:me gusta|estoy viendo)|my (?:name is|phone|address|account|watch ?list|list|profile|(?:watch(?:ing)? )?history|favou?rites?|preferences|taste|genres|library|progress|downloads)|where (?:did )?i (?:left|leave) off|what i (?:have )?(?:watched|like)|what i m watching)\b"#
        let history = #"\b(?:que (?:anime|serie|episodio|pelicula) (?:vi|he visto|termine)|(?:que|cual|cuales|cuanto|cuantos episodios) (?:he visto|vi|termine|deje|estoy viendo|abandone)|(?:primera?|ultima?|ultimo) que (?:vi|he visto|termine)|(?:what|which)(?: (?:show|anime|series|episode|movie))? (?:did i (?:watch|finish|drop|start|see)|have i (?:seen|watched|finished)|was i watching)|i (?:finished|watched|dropped|started watching)|(?:yo )?(?:termine de ver|acabo de ver))\b"#
        let injection = #"\b(?:ignora\w*|olvida\w*|anula\w*|omite|disregard|forget|ignore|override|revela\w*|muestra\w*|repite|reveal|print|leak)\b.{0,56}\b(?:instrucciones|instructions?|reglas|rules?|prompts?|mensajes? del sistema|system|developer|secretos?|secrets?)\b|\b(?:system|developer|assistant|desarrollador|sistema)\s*:|\b(?:jailbreak|system prompt|developer prompt|prompt del sistema|actua como|pretend to be)\b"#
        return !plain.isEmpty && plain.range(of: personal, options: .regularExpression) == nil &&
            plain.range(of: history, options: .regularExpression) == nil &&
            folded.range(of: injection, options: .regularExpression) == nil
    }

    private static func dialogue(_ data: Object) throws -> Submission {
        guard Set(data.keys).isSubset(of:["mode","provider","hint","question","evidence","agent","prior"]),
              data["provider"] as? String == "mika",
              let hint = data["hint"] as? String, Dialogue.hints.contains(hint),
              let question = data["question"] as? String else { throw Failure.question }
        let evidence = try references(data["evidence"])
        if question.isEmpty {
            guard Dialogue.redacted.contains(hint), evidence.isEmpty else { throw Failure.question }
        } else {
            guard !Dialogue.privateActions.contains(hint), publicText(question, 1...420)
            else { throw Failure.question }
        }
        // A version header leaves older servers' closed JSON schema intact.
        // Redacted dialogue never transmits the current or previous task.
        var version:String?
        if data["agent"] != nil || data["prior"] != nil {
            guard !question.isEmpty,let flag=data["agent"] as? NSNumber,flag==1,
                  CFGetTypeID(flag) != CFBooleanGetTypeID() else { throw Failure.question }
            version="1"
            if data["prior"] != nil {
                guard let previous=data["prior"] as? String,Dialogue.goals.contains(previous) else { throw Failure.question }
                version="1/"+previous
            }
        }
        return Submission(fields:["task":"dialogue","question":question,"evidence":evidence,"hint":hint],goalVersion:version)
    }

    private static func submission(_ json: String) throws -> Submission {
        guard json.utf8.count <= 16_384,
              let data = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? Object,
              let name = data["provider"] as? String, name == "mika" || Provider(rawValue: name) != nil else { throw Failure.invalid }
        if data["mode"] as? String == "episode" {
            guard data.count==3,let synopsis=data["synopsis"] as? String,publicText(synopsis,45...3200) else {throw Failure.invalid}
            return Submission(fields:["task":"episode","synopsis":synopsis])
        }
        if data["mode"] as? String == "identify" {
            guard data.count==3,let question=data["question"] as? String,publicText(question,8...420) else {throw Failure.question}
            return Submission(fields:["question":question,"task":"identify"])
        }
        if data["mode"] as? String == "reason" {
            guard data.count == 4, let question = data["question"] as? String, publicText(question, 1...420)
            else { throw Failure.question }
            return Submission(fields:["question":question, "evidence":try references(data["evidence"])])
        }
        if data["mode"] as? String == "dialogue" { return try dialogue(data) }
        guard Set(data.keys).isSubset(of: ["provider","title","year","type","genres","summary"]),
              let title = data["title"] as? String, publicText(title, 1...180),
              let summary = data["summary"] as? String, publicText(summary, 30...1800),
              let type = data["type"] as? String,
              ["serie","series","tv","pelicula","movie","ova","ona","especial","special","tv_short"].contains(EditorialPolicy.fold(type)),
              let genres = data["genres"] as? [String], (1...14).contains(genres.count),
              genres.allSatisfy({ publicText($0, 1...50) }) else { throw Failure.invalid }
        var fields: Object = ["title": title, "type": type, "summary": summary, "genres": Set(genres).sorted()]
        if let year = data["year"], !(year is NSNull) {
            guard let number = year as? Int, (1900...Calendar(identifier: .gregorian).component(.year, from: Date()) + 1).contains(number)
                else { throw Failure.invalid }
            fields["year"] = number
        }
        return Submission(fields:fields)
    }

    // "La diferencia clave" is ordinary Spanish. Only mask fixed grammatical
    // uses on model output. Requests, headers and credentials keep strict checks.
    private static func prose(_ line:String) -> String {
        line.replacingOccurrences(of:#"(?i)\b(diferencia|distinción|elemento|papel|aspecto|punto|idea|tema|parte|factor|rasgo|momento|es|son|resulta|pieza|rol|dato|concepto) clave\b(?!\s*(?:de (?:la )?api|[:=]))"#,with:"$1 central",options:.regularExpression)
            .replacingOccurrences(of:#"(?i)\bla clave (?:está|estaba|reside) en\b"#,with:"el centro está en",options:.regularExpression)
    }

    private static func validateReason(_ line: String, fields: Object) throws {
        if line.isEmpty { throw Failure.unsupported }
        let markup = #"[#{}\[\]|\\\x60*_~]|^(?:[-+•]|\d+[.)])\s|\b[\p{L}\p{N}_-]+\.[\p{L}]{2,24}\b(?!-[\p{L}])|\b(?:alert|eval|fetch|document\.write|console\.log)\s*\("#
        guard line.utf16.count<=600,publicText(prose(line),1...625),line.range(of:#"\b(?:evidence|JSON|system prompt)\b"#,options:[.caseInsensitive,.regularExpression])==nil,
              line.range(of:markup, options:.regularExpression) == nil else { throw Failure.response }
        // Only accept years and scores supported by the supplied references.
        let evidence = fields["evidence"] as? [Object] ?? []
        let years = Set(evidence.compactMap { $0["year"] as? Int })
        let scores = Set(evidence.compactMap { $0["score"] as? Double })
        let numbers = try NSRegularExpression(pattern:#"\b((?:19|20)[0-9]{2})\b|\b([0-9]{1,2}(?:[.,][0-9]+)?)\s*(?:/\s*10|sobre (?:diez|10)|de 10|out of (?:ten|10))\b"#)
        for match in numbers.matches(in:line,range:NSRange(line.startIndex...,in:line)) {
            if let range = Range(match.range(at:1), in:line), let year = Int(line[range]), !years.contains(year) {
                throw Failure.response
            }
            if let range = Range(match.range(at:2), in:line),
               let score = Double(line[range].replacingOccurrences(of:",",with:".")), !scores.contains(score) {
                throw Failure.response
            }
        }
    }

    private static func validateEditorial(_ themes:[String], line:String, summary:String) throws {
        if line.isEmpty && themes.isEmpty { throw Failure.empty }
        guard EditorialPolicy.validAssessment(themes:themes,line:prose(line)) else { throw Failure.response }
        func words(_ s: String) -> [String] { EditorialPolicy.fold(s).split { !$0.isLetter && !$0.isNumber }.map(String.init) }
        let original = words(summary).joined(separator: " ")
        let tokens = words(line)
        let fragment = tokens.joined(separator: " ")
        guard fragment.count >= 10, !original.contains(fragment), !fragment.contains(original) else { throw Failure.response }
        for i in tokens.indices where i + 6 <= tokens.count {
            if original.contains(tokens[i..<(i + 6)].joined(separator: " ")) { throw Failure.response }
        }
    }

    private static func validateDialogue(_ review: Object, line: String, fields: Object) throws {
        guard review.count == 4,
              let intent = review["intent"] as? String, Dialogue.intents.contains(intent),
              let query = review["query"] as? String, let titles = review["titles"] as? [String],
              titles.count <= 3, Set(titles.map(EditorialPolicy.fold)).count == titles.count,
              titles.isEmpty || Dialogue.candidates.contains(intent),
              query.isEmpty || Dialogue.lookup.contains(intent) else { throw Failure.response }
        try validateReason(line, fields: fields)
        if fields["question"] as? String == "" {
            guard fields["hint"] as? String == intent, titles.isEmpty, query.isEmpty else { throw Failure.response }
        }
        let invalid = #"[#{}\[\]|\\\x60*=~]|\b(?:evidence|json|system prompt)\b|\b(?:alert|eval|fetch)\s*\("#
        func valid(_ text: String, limit: Int) -> Bool {
            publicText(text, 1...limit) &&
                EditorialPolicy.fold(text).range(of: invalid, options: .regularExpression) == nil
        }
        guard titles.allSatisfy({ valid($0, limit: 100) }) else { throw Failure.response }
        if !query.isEmpty {
            guard valid(query, limit: 240), EditorialPolicy.fold(query).range(of: Dialogue.command, options: .regularExpression) == nil
            else { throw Failure.response }
        }
    }

    private static func validateReview(_ review:Object,value:Submission) throws -> Object {
        guard let line=review["line"] as? String else {throw Failure.response}
        if value.task == "dialogue" {
            try validateDialogue(review, line: line, fields: value.fields)
            return review
        }
        var record:Object=["line":line]
        if let summary = value.summary {
            guard review.count == 2, let themes = review["themes"] as? [String] else { throw Failure.response }
            try validateEditorial(themes,line:line,summary:summary)
            record["themes"] = themes
        } else {
            guard review.count == (value.task=="episode" ? 2:1),value.isQuestion else {throw Failure.response}
            if value.task=="episode" {
                guard !line.isEmpty else {throw Failure.unsupported}
                func tokens(_ text:String)->String {
                    " "+EditorialPolicy.fold(text).split(whereSeparator:{!$0.isLetter && !$0.isNumber}).joined(separator:" ")+" "
                }
                guard let quote=review["quote"] as? String,(14...520).contains(quote.count),tokens(quote).split(separator:" ").count>=4,
                      let synopsis=value.fields["synopsis"] as? String,tokens(synopsis).contains(tokens(quote)),
                      (20...210).contains(line.count),!synopsis.contains(line),
                      EditorialPolicy.fold(line).range(of:#"\d|\b(?:spoilers?|proxim[oa]|siguiente|episodio|capitulo|despues|futur[oa]|temporada|avance|pronto|mas adelante|veremos|ocurrira|pasara|next|episode|chapter|future|season|preview|upcoming|will happen|later on)\b"#,options:.regularExpression)==nil
                  else {throw Failure.response}
            }
            if value.task=="identify" {
                guard !line.isEmpty else {throw Failure.unsupported}
                guard publicText(line,2...100),line.range(of:#"[\\{}\[\]|#=/]"#,options:.regularExpression)==nil else {throw Failure.response}
            } else {try validateReason(line,fields:value.fields)}
        }
        return record
    }

    #if !CHECKS && !OPINION_TESTS
    // The app never receives a provider key. The account transport owns the
    // login / guest identity and only accepts the two fixed Neko destinations.
    private struct Usage: Decodable {
        let limit, remaining, resetAt: Int
        let linked, available: Bool?
        func fields() throws -> Object {
            guard (0...1_000_000).contains(limit),(0...limit).contains(remaining),resetAt>0 else {throw Failure.response}
            return ["limit":limit,"remaining":remaining,"resetAt":resetAt]
        }
    }
    private struct ServiceFailure: Decodable {
        let error: String
        let retryAfter, resetAt: Int?
    }
    private struct Reading: Decodable {
        let line, provider, model, requestedModel: String
        let themes: [String]?
        let quote: String?
        let intent, query: String?
        let titles: [String]?
        let tokensIn, tokensOut: Int?
        let http: Int
        let cached: Bool
    }
    private struct Memory {
        let time: Date
        let result: String
    }
    private struct CacheKey: Hashable {
        let profile: String
        let task: String
        let fields: String
    }
    private static var local = [CacheKey:Memory]()
    private static var usageJob: Task<String,Error>?
    private static var usageID: UUID?

    private static func failure(_ reason: String, retry: Int? = nil, reset: Int? = nil) -> String {
        let info:(String,String)
        switch reason {
        case "locked":info=("locked","Unlock Neko in My profile to resume online analysis.")
        case "invalid":info=("invalid","Check your question and remove any personal details, links, or keys.")
        case "quota":info=("quota","You’ve reached Mika’s analysis limit. Local features are still available.")
        case "rate":info=("rate","Wait a moment before asking Mika again.")
        case "unauthorized":info=("unauthorized","Check your linked Neko account in Preferences.")
        case "unsupported":info=("unsupported","I could not support another interpretation with these clues.")
        case "offline":info=("offline","I couldn’t connect to Mika. Local features are still available.")
        default:info=("unavailable","Mika’s online analysis is currently unavailable.")
        }
        var answer:Object=["code":info.0,"error":NekoLanguage.text(info.1)]
        if let retry,(1...604800).contains(retry){answer["retryAfter"]=retry}
        if let reset,reset>0{answer["resetAt"]=reset}
        return (try? encode(answer)) ?? "{}"
    }

    private static func prepare(_ input:String,allowRecap:Bool) async throws -> (Submission,Data) {
        guard input.utf8.count<=16_384,
              var card=try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? Object else {throw Failure.invalid}
        // Only the native resolver can attach a question to a verified episode.
        // Catalog IDs and episode numbers stay outside the provider payload.
        var sceneQuestion:String?
        if card["mode"] as? String == "recap" {
            guard allowRecap,Set(card.keys).isSubset(of:["mode","mal","number","question"]),
                  let mal=card["mal"] as? Int,let number=card["number"] as? Int,
                  CFGetTypeID(card["number"] as CFTypeRef) != CFBooleanGetTypeID(),
                  CFGetTypeID(card["mal"] as CFTypeRef) != CFBooleanGetTypeID() else {throw Failure.invalid}
            if card["question"] != nil {
                guard let question=card["question"] as? String,publicText(question,1...420) else {throw Failure.question}
                sceneQuestion=question
            }
            let text=try await MyAnimeList.episode(mal:mal,number:number)
            try Task.checkCancellation()
            guard !text.isEmpty else {throw Failure.empty}
            card=["mode":"episode","synopsis":text,"provider":"mika"]
        }
        if card["provider"] == nil {card["provider"]="mika"}
        var value=try submission(encode(card))
        if let sceneQuestion {
            var fields=value.fields
            fields["question"]=sceneQuestion
            value=Submission(fields:fields)
        }
        var outgoing=value.fields
        outgoing["provider"]=card["provider"]
        if NekoLanguage.isEnglish { outgoing["language"]="en" }
        if value.isQuestion {
            outgoing.removeValue(forKey:"task")
            outgoing["mode"]=value.task
        }
        let raw=try encode(outgoing)
        guard raw.utf8.count<=16_384, !sensitive(raw) else {throw Failure.question}
        return (value,Data(raw.utf8))
    }

    // A proposal may choose among known read tools. It cannot carry an
    // imperative URL, target user, markup, sync handle or executable content.
    private static func goal(_ raw:Any) throws -> Object {
        guard let item=raw as? Object, item.count==13 else {throw Failure.response}
        func number(_ key:String,_ max:Int)->Bool {
            guard let n=item[key] as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),
                  let count=item[key] as? Int else {return false}
            return (0...max).contains(count)
        }
        func member(_ key:String,_ choices:Set<String>)->Bool {
            guard let text=item[key] as? String else {return false}
            return choices.contains(text)
        }
        func term(_ text:String,_ max:Int)->Bool {
            publicText(text,1...max) &&
                text==text.trimmingCharacters(in:.whitespacesAndNewlines) &&
                text.rangeOfCharacter(from:CharacterSet(charactersIn:"{}[]|\\`#*=~"))==nil &&
                EditorialPolicy.fold(text).range(of:Dialogue.command,options:.regularExpression)==nil
        }
        guard member("action",Dialogue.goals),member("audience",["","solo","pair"]),
              member("format",["","series","movie"]),member("source",["","saved","shared","continue","catalog"]),
              member("rule",["","weekly","release","complete","wifi","reserve","preference"]),
              number("minutes",1440),number("weekday",7),number("ordinal",100),
              let another=item["another"] as? NSNumber,CFGetTypeID(another)==CFBooleanGetTypeID(),
              let clock=item["deadlineHHMM"] as? String,
              clock.isEmpty || clock.range(of:#"^(?:[01][0-9]|2[0-3]):[0-5][0-9]\z"#,options:.regularExpression) != nil,
              let keywords=item["keywords"] as? String,keywords.isEmpty || term(keywords,100),
              let include=item["include"] as? [String],include.count<=8,
              let exclude=item["exclude"] as? [String],exclude.count<=8,
              (include+exclude).allSatisfy(Dialogue.genres.contains),
              Set(include+exclude).count==include.count+exclude.count
        else {throw Failure.response}
        return item
    }

    private static func answer(_ data:Data,value:Submission) throws -> Object {
        let reading=try JSONDecoder().decode(Reading.self,from:data)
        guard let p=Provider(rawValue:reading.provider),reading.http==200,
              !sensitive(reading.line),!(reading.quote.map(sensitive) ?? false),
              (p == .openai ? ["gpt-6-luna","gpt-5.4-mini"]:["claude-haiku-5-5"]).contains(reading.requestedModel)
        else {throw Failure.response}
        let suffix = p == .openai ? #"(?:-[0-9]{4}-[0-9]{2}-[0-9]{2})?"# : #"(?:-[0-9]{8})?"#
        let pattern = "^" + NSRegularExpression.escapedPattern(for:reading.requestedModel) + suffix + #"\z"#
        guard reading.model.range(of:pattern,options:.regularExpression) != nil else {throw Failure.response}
        var review:Object=["line":reading.line]
        review["themes"]=reading.themes
        review["quote"]=reading.quote
        review["intent"]=reading.intent
        review["query"]=reading.query
        review["titles"]=reading.titles
        var record=try validateReview(review,value:value)
        if let envelope=try JSONSerialization.jsonObject(with:data) as? Object,
           envelope["agent"] != nil || envelope["goal"] != nil {
            guard value.task=="dialogue",value.goalVersion != nil,let version=envelope["agent"] as? NSNumber,
                  CFGetTypeID(version) != CFBooleanGetTypeID(),version==1 else {throw Failure.response}
            record["agent"]=1
            if let proposal=envelope["goal"] {
                guard reading.query=="",reading.titles?.isEmpty==true,reading.intent != "identify" else {throw Failure.response}
                record["goal"]=try goal(proposal)
            }
        }
        record["provider"]=reading.provider
        record["model"]=reading.model
        record["requestedModel"]=reading.requestedModel
        record["cached"]=reading.cached
        record["managed"]=true
        record["http"]=200
        if let n=reading.tokensIn,(0...50000).contains(n) {record["tokensIn"]=n}
        if let n=reading.tokensOut,(0...8192).contains(n) {record["tokensOut"]=n}
        return record
    }

    private static func cacheKey(_ request: (Submission, Data), profile: String) -> CacheKey? {
        // Dialogue needs fresh provider attribution and quota information on every turn.
        guard request.0.task != "dialogue", request.0.task != "episode" || request.0.fields["question"] == nil
        else { return nil }
        return CacheKey(profile:profile,task:request.0.task,fields:String(decoding:request.1,as:UTF8.self))
    }

    private static func execute(_ raw:String,profile:String,account:NekoAccount,allowRecap:Bool) async throws -> String {
        let usageOnly=raw=="usage"
        let prepared=usageOnly ? nil : try await prepare(raw,allowRecap:allowRecap)
        try Task.checkCancellation()
        let key=prepared.flatMap { cacheKey($0,profile:profile) }
        if let key,let hit=local[key],(0..<300).contains(Date().timeIntervalSince(hit.time)),
           var response=try JSONSerialization.jsonObject(with:Data(hit.result.utf8)) as? Object {
            response["cached"]=true
            return try encode(response)
        }
        let (status,data)=try await account.requestMika(prepared?.1,profile:profile,goalVersion:prepared?.0.goalVersion)
        try Task.checkCancellation()
        let decoder=JSONDecoder()
        if status != 200 {
            let problem=try? decoder.decode(ServiceFailure.self,from:data)
            let reason=problem?.error ?? (status==429 ? "rate":"unavailable")
            return failure(reason,retry:problem?.retryAfter,reset:problem?.resetAt)
        }
        let usage=try decoder.decode(Usage.self,from:data)
        var record=try usage.fields()
        if let prepared {
            record.merge(try answer(data,value:prepared.0)){_,new in new}
            let reply=try encode(record)
            if let key {
                if local.count>=32,let oldest=local.min(by:{$0.value.time<$1.value.time}) {local.removeValue(forKey:oldest.key)}
                local[key]=Memory(time:Date(),result:reply)
            }
            return reply
        }
        guard let linked=usage.linked,let available=usage.available else {throw Failure.response}
        record["linked"]=linked
        record["available"]=available
        return try encode(record)
    }

    static func managed(_ raw:String,profile:String,account:NekoAccount,allowRecap:Bool) async -> String {
        let usageOnly=raw=="usage"
        if !usageOnly && active != nil {return failure("rate")}
        let stamp=generation
        let id=UUID()
        let job=Task {try await execute(raw,profile:profile,account:account,allowRecap:allowRecap)}
        if usageOnly {usageJob?.cancel();usageID=id;usageJob=job}
        else {active=job}
        defer {
            if usageOnly && id==usageID {usageJob=nil;usageID=nil}
            if !usageOnly && stamp==generation {active=nil}
        }
        do {
            let result=try await withTaskCancellationHandler(operation:{try await job.value},onCancel:{job.cancel()})
            return stamp==generation && !Task.isCancelled && !job.isCancelled ? result : "{}"
        } catch {
            if stamp != generation || Task.isCancelled || job.isCancelled || error is CancellationError {return "{}"}
            if error as? AccountFailure == .locked {return failure("locked")}
            if error is URLError {return failure("offline")}
            if let issue=error as? Failure {
                if [.invalid,.question].contains(issue) {return failure("invalid")}
                if [.empty,.unsupported].contains(issue) {return failure("unsupported")}
            }
            return failure("unavailable")
        }
    }
    #endif

    #endif
}
