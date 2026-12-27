import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Reference facts for on-device answers generated for the current question.
enum Glossary {
    private struct Entry {
        let term: String
        let aliases: [String]
        let facts: [String: String]
        let concepts: [String]

        init(_ term: String, _ aliases: [String], _ facts: [String: String], _ concepts: [String]) {
            self.term = term
            self.aliases = aliases
            self.facts = facts
            self.concepts = concepts
        }
    }

    private static let bilingualEntries: [(Entry,Entry)] = [
        (Entry("OVA", ["ovas","oav","oavs"], ["abbreviation":"Original Video Animation","release":"home video","examples":"DVD, Blu-ray"], ["home video"]),
         Entry("OVA", ["ovas","oav","oavs"], ["sigla":"Original Video Animation","estreno":"vídeo doméstico","ejemplos":"DVD, Blu-ray"], ["se estrena","vídeo doméstico"])),
        (Entry("ONA", ["onas"], ["abbreviation":"Original Net Animation","release":"internet"], ["internet"]),
         Entry("ONA", ["onas"], ["sigla":"Original Net Animation","estreno":"internet"], ["se estrena","internet"])),
        (Entry("TV series", ["television series","television show","tv show","tv shows","tv","television"], ["release":"television","format":"episodes"], ["television"]),
         Entry("serie de televisión", ["serie de tv","series de tv","series de television","tv","television"], ["estreno":"televisión","formato":"episodios"], ["se estrena","televisión"])),
        (Entry("manga", ["mangas"], ["medium":"comics","origin":"Japan","formats":"paper, digital"], ["comic","Japan"]),
         Entry("manga", ["mangas"], ["medio":"cómic","origen":"Japón","soportes":"papel, digital"], ["cómic","Japón"])),
        (Entry("anime", ["animes"], ["medium":"animation","origin":"Japan"], ["animation","Japan"]),
         Entry("anime", ["animes"], ["medio":"animación","origen":"Japón"], ["animación","Japón"])),
        (Entry("filler", ["filler episodes"], ["context":"adaptation","content":"added scenes or episodes","reference":"original material"], ["original"]),
         Entry("relleno", [], ["contexto":"adaptación","contenido":"escenas o episodios añadidos","referencia":"material original"], ["material original"])),
        (Entry("story arc", ["story arcs","narrative arc","narrative arcs"], ["unit":"part of a story","development":"conflict or character growth"], ["story"]),
         Entry("arco narrativo", ["arcos narrativos"], ["unidad":"parte de la historia","desarrollo":"conflicto o evolución de personajes"], ["historia"])),
        (Entry("prequel", ["prequels"], ["publication":"after the original work","story":"before the events in the original work"], ["before","original"]),
         Entry("precuela", ["precuelas"], ["publicación":"posterior a la obra original","historia":"antes de los hechos de la obra original"], ["antes","original"])),
        (Entry("sequel", ["sequels"], ["story":"after the events in the original work","relationship":"continuation"], ["after","original"]),
         Entry("secuela", ["secuelas"], ["historia":"después de los hechos de la obra original","relación":"continuación"], ["después","original"])),
        (Entry("spin-off", ["spin off","spin offs","spinoff","spinoffs"], ["relationship":"derivative work","focus":"another character or aspect of the original universe"], ["character"]),
         Entry("spin-off", ["spin off","spin offs","spinoff","spinoffs"], ["relación":"obra derivada","enfoque":"otro personaje o aspecto del universo original"], ["personaje"])),
        (Entry("subtitles", ["subtitle","subs"], ["channel":"on-screen text","content":"dialogue","audio":"original voices"], ["text"]),
         Entry("subtítulos", ["subtitulo"], ["canal":"texto en pantalla","contenido":"diálogos","audio":"voces originales"], ["texto"])),
        (Entry("dubbing", ["dub","dubs"], ["channel":"audio","technique":"replacement of original voices","typical use":"another language"], ["voices"]),
         Entry("doblaje", [], ["canal":"audio","técnica":"sustitución de las voces originales","uso frecuente":"otro idioma"], ["voces"])),
    ]

    private static func fold(_ value: String) -> String {
        value.folding(options:[.caseInsensitive,.diacriticInsensitive], locale:Locale(identifier:"es"))
            .split { !$0.isLetter && !$0.isNumber }.joined(separator:" ")
    }

    private static func terms(_ message: String) -> [Entry] {
        guard message.utf8.count <= 520, message.range(of:#"[@<>/\\=#«»“”\"]"#,options:.regularExpression)==nil else {return []}
        let q = fold(message)
        let spanish = #"^(?:(?:mika |por favor )?(?:que (?:es|son|significa\w*|diferencia\w*)|(?:cual es la |en que se )?diferencia\w*|(?:como )?distinguir|define\w*|explica\w*|en que se distinguen))\b"#
        let english = #"^(?:(?:mika |please )?(?:what (?:is|s|are|does|do)|how (?:do|does|is|are)|define|explain|difference between))\b"#
        guard q.range(of:spanish,options:.regularExpression) != nil ||
              q.range(of:english,options:.regularExpression) != nil else {return []}
        let words = q.replacingOccurrences(of:" en un anime",with:"").replacingOccurrences(of:" in anime",with:"").split(separator:" ").map(String.init)
        let glue: Set<String> = ["mika","por","favor","que","es","son","significa","significan","un","una","tenga","el","la","las","los","en","serie","de","diferencia","diferencias","diferencian","diferenciar","hay","se","entre","y","o","define","defineme","como","distinguir","distinguen","cual","del","al","tiene","termino","palabra","siglas","ficha","explica","explicame",
            "please","what","s","is","are","does","do","a","an","the","mean","meaning","stand","for","in","of","term","word","between","and","or","how","different","from","difference","differences","differ","explain","to","me"]
        var remaining = " " + words.joined(separator:" ") + " "
        var found = [(Int,Entry)]()
        let useEnglish = NekoLanguage.isEnglish
        for (englishEntry,spanishEntry) in bilingualEntries {
            let entry = useEnglish ? englishEntry : spanishEntry
            let names = [fold(englishEntry.term),fold(spanishEntry.term)] + englishEntry.aliases + spanishEntry.aliases
            for word in Set(names).sorted(by:{$0.count > $1.count}) {
                let token = " " + word + " "
                if let hit = remaining.range(of:token) {
                    found.append((remaining.distance(from:remaining.startIndex,to:hit.lowerBound),entry))
                    remaining.replaceSubrange(hit,with:String(repeating:" ",count:token.count))
                    break
                }
            }
        }
        guard !found.isEmpty,found.count <= 2,remaining.split(separator:" ").allSatisfy({glue.contains(String($0))}) else {return []}
        return found.sorted{$0.0 < $1.0}.map{$0.1}
    }

    static func context(_ message: String) -> String? {
        let records = terms(message).map { ["term":$0.term].merging($0.facts){v,_ in v} }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        guard !records.isEmpty,let data = try? encoder.encode(records) else {return nil}
        return String(decoding:data,as:UTF8.self)
    }

    #if canImport(FoundationModels)
    enum Failure: Error {case invalidContext, unsupportedAnswer}

    @available(macOS 26.0, iOS 26.0, *)
    static func reply(_ context: String, message: String) async throws -> String {
        guard Glossary.context(message) == context else {throw Failure.invalidContext}
        let selected = terms(message)
        typealias Schema = DynamicGenerationSchema
        let fields = selected.enumerated().map { i, entry in
            Schema.Property(name:"concept\(i+1)",description:"One sentence in \(NekoLanguage.outputLanguage) explaining \(entry.term). Name the term and include these key phrases: \(entry.concepts.joined(separator:", ")).",schema:Schema(type:String.self))
        }
        let schema = try GenerationSchema(root:Schema(name:"Glossary",properties:fields),dependencies:[])
        let session = LanguageModelSession(instructions:"""
        You are Mika. Give a short, natural explanation of each anime concept in \(NekoLanguage.outputLanguage) for a beginner.
        Use only each term’s reference facts. For two terms, contrast them in the order requested.
        If the release medium is supplied, explain it and give the abbreviation and full name when available.
        Use one sentence per concept. Omit headings, numbers, links, example titles, and outside information.
        """)
        try Task.checkCancellation()
        let output = try await session.respond(to:context,schema:schema,options:GenerationOptions(sampling:.greedy,maximumResponseTokens:204)).content
        try Task.checkCancellation()
        let parts: [String] = try selected.indices.map { index in
            let sentence: String = try output.value(forProperty:"concept\(index+1)")
            let entry = selected[index]
            var clean = sentence.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ")
            if let colon=clean.firstIndex(of:":"),fold(String(clean[..<colon])) == fold(entry.term) {
                clean=String(clean[clean.index(after:colon)...]).trimmingCharacters(in:.whitespaces)
            }
            if let expansion=entry.facts["sigla"] ?? entry.facts["abbreviation"],!fold(clean).split(separator:" ").contains(Substring(fold(entry.term))),
               let range=clean.range(of:expansion,options:.caseInsensitive) {
                return String(clean[..<range.upperBound])+" ("+entry.term+")"+clean[range.upperBound...]
            }
            return clean
        }
        let text = parts.joined(separator:" ")
        guard text.utf8.count < 640,text.range(of:#"[@<>%*#=]|https?:|www[.]|\d"#,options:[.caseInsensitive,.regularExpression]) == nil else {throw Failure.unsupportedAnswer}
        for (entry, sentence) in zip(selected, parts) {
            let phrase = fold(sentence)
            guard ([fold(entry.term)]+entry.aliases).contains(where:{(" "+phrase+" ").contains(" "+$0+" ")}),
                  entry.concepts.allSatisfy({phrase.contains(fold($0))}) else {throw Failure.unsupportedAnswer}
        }
        return text
    }
    #endif
}
