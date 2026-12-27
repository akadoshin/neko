import Foundation
import WebKit

enum Assets {
    static func read(_ name: String) throws -> String {
        guard let path = Bundle.main.resourceURL else { throw CocoaError(.fileNoSuchFile) }
        return try String(contentsOf: path.appendingPathComponent(name), encoding: .utf8)
    }
}

struct Rules: Decodable {
    let scriptsPermitidos: [String]
    let dominiosBloqueados: [String]
    let ocultar: [String]

    static func read() throws -> Rules {
        try JSONDecoder().decode(Rules.self, from: Data(Assets.read("filters.json").utf8))
    }

    func encoded(strict: Bool) throws -> String {
        typealias Rule = [String: Any]
        var list = [Rule]()
        list.append(["trigger":["url-filter":"^https://cdn[.]jkdesa[.]com/assets/images/animes/",
            "if-frame-url":["^https://jkanime[.]net/[^/]+/[0-9.]+/"],"resource-type":["image"]],
            "action":["type":"block"]])
        if strict {
            let options: Rule = ["resource-type": ["script"], "if-frame-url": ["^https://jkanime[.]net/$", "^https://jkanime[.]net/[^/]+/[0-9.]+", "^https://jkanime[.]net/[^/]+/pelicula", "^https://cdn[.]dotanborito[.]net/play/"]]
            func top(_ matcher: String, _ action: String) -> Rule {
                var trigger = options
                trigger["url-filter"] = matcher
                return ["trigger": trigger, "action": ["type": action]]
            }
            list.append(top(".*", "block"))
            for domain in scriptsPermitidos {
                list.append(top("^https://" + domain.replacingOccurrences(of: ".", with: "[.]") + "/", "ignore-previous-rules"))
            }
        }
        list.append(["trigger": ["url-filter": "^https://([^/]+[.])?jkanime[.]net/.*comentario"], "action": ["type": "block"]])
        for domain in dominiosBloqueados {
            let pattern = "^https?://([^/]+[.])?" + domain.replacingOccurrences(of: ".", with: "[.]") + "[:/]"
            list.append(["trigger": ["url-filter": pattern], "action": ["type": "block"]])
        }
        list.append(["trigger": ["url-filter": ".*"], "action": ["type": "css-display-none", "selector": ocultar.joined(separator: ", ")]])
        return String(decoding: try JSONSerialization.data(withJSONObject: list), as: UTF8.self)
    }

    @MainActor func compile(strict: Bool) async throws -> WKContentRuleList {
        let json = try encoded(strict: strict)
        return try await withCheckedThrowingContinuation { continuation in
            WKContentRuleListStore.default().compileContentRuleList(
                forIdentifier: strict ? "neko-estricto" : "neko-normal", encodedContentRuleList: json
            ) { result, error in
                if let result { continuation.resume(returning: result) }
                else { continuation.resume(throwing: error ?? CocoaError(.fileReadCorruptFile)) }
            }
        }
    }
}
