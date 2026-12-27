import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Datos de referencia. La redacción se genera en el dispositivo para cada pregunta.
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

    private static let entries: [Entry] = [
        Entry("OVA", ["ovas","oav","oavs"], ["sigla":"Original Video Animation","estreno":"vídeo doméstico","ejemplos":"DVD, Blu-ray"], ["se estrena","vídeo doméstico"]),
        Entry("ONA", ["onas"], ["sigla":"Original Net Animation","estreno":"internet"], ["se estrena","internet"]),
        Entry("serie de televisión", ["serie de tv","series de tv","series de television","tv","television"], ["estreno":"televisión","formato":"episodios"], ["se estrena","televisión"]),
        Entry("manga", ["mangas"], ["medio":"cómic","origen":"Japón","soportes":"papel, digital"], ["cómic","Japón"]),
        Entry("anime", ["animes"], ["medio":"animación","origen":"Japón"], ["animación","Japón"]),
        Entry("relleno", [], ["contexto":"adaptación","contenido":"escenas o episodios añadidos","referencia":"material original"], ["material original"]),
        Entry("arco narrativo", ["arcos narrativos"], ["unidad":"parte de la historia","desarrollo":"conflicto o evolución de personajes"], ["historia"]),
        Entry("precuela", ["precuelas"], ["publicación":"posterior a la obra original","historia":"antes de los hechos de la obra original"], ["antes","original"]),
        Entry("secuela", ["secuelas"], ["historia":"después de los hechos de la obra original","relación":"continuación"], ["después","original"]),
        Entry("spin-off", ["spin off","spin offs","spinoff","spinoffs"], ["relación":"obra derivada","enfoque":"otro personaje o aspecto del universo original"], ["personaje"]),
        Entry("subtítulos", ["subtitulo"], ["canal":"texto en pantalla","contenido":"diálogos","audio":"voces originales"], ["texto"]),
        Entry("doblaje", [], ["canal":"audio","técnica":"sustitución de las voces originales","uso frecuente":"otro idioma"], ["voces"])
    ]

    private static func fold(_ value: String) -> String {
        value.folding(options:[.caseInsensitive,.diacriticInsensitive], locale:Locale(identifier:"es"))
            .split { !$0.isLetter && !$0.isNumber }.joined(separator:" ")
    }

    private static func terms(_ message: String) -> [Entry] {
        guard message.utf8.count <= 520, message.range(of:#"[@<>/\\=#«»“”\"]"#,options:.regularExpression)==nil else {return []}
        let q = fold(message)
        guard q.range(of:#"^(?:(?:mika |por favor )?(?:que (?:es|son|significa\w*|diferencia\w*)|(?:cual es la |en que se )?diferencia\w*|(?:como )?distinguir|define\w*|explica\w*|en que se distinguen))\b"#,options:.regularExpression) != nil else {return []}
        let words = q.replacingOccurrences(of:" en un anime",with:"").split(separator:" ").map(String.init)
        let glue: Set<String> = ["mika","por","favor","que","es","son","significa","significan","un","una","tenga","el","la","las","los","en","serie","de","diferencia","diferencias","diferencian","diferenciar","hay","se","entre","y","o","define","defineme","como","distinguir","distinguen","cual","del","al","tiene","termino","palabra","siglas","ficha","explica","explicame"]
        var remaining = " " + words.joined(separator:" ") + " "
        var found = [(Int,Entry)]()
        for entry in entries {
            for word in [fold(entry.term)] + entry.aliases {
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
        let records = terms(message).map { ["término":$0.term].merging($0.facts){v,_ in v} }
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
            Schema.Property(name:"concepto\(i+1)",description:"Una oración en español que explique \(entry.term). Nombra el término y utiliza estas palabras clave: \(entry.concepts.joined(separator:", ")).",schema:Schema(type:String.self))
        }
        let schema = try GenerationSchema(root:Schema(name:"Glosario",properties:fields),dependencies:[])
        let session = LanguageModelSession(instructions:"""
        Eres Mika. Explica los conceptos de anime de forma natural y breve para alguien que acaba de conocerlos.
        Usa solo los datos de referencia de cada término. Si hay dos, destaca sus diferencias en el orden indicado.
        Si hay un dato de estreno, explica por qué medio se estrena usando la sigla del término y su nombre completo.
        Una oración por concepto, sin encabezados, cifras, enlaces ni ejemplos de obras. No añadas datos externos.
        """)
        try Task.checkCancellation()
        let output = try await session.respond(to:"Pregunta: \(message)\nDatos: \(context)",schema:schema,options:GenerationOptions(sampling:.greedy,maximumResponseTokens:204)).content
        try Task.checkCancellation()
        let parts: [String] = try selected.indices.map { index in
            let sentence: String = try output.value(forProperty:"concepto\(index+1)")
            let clean = sentence.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ")
            let entry = selected[index]
            if let expansion=entry.facts["sigla"],!fold(clean).split(separator:" ").contains(Substring(fold(entry.term))),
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
