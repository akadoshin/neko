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

    // WebKit filters also cover media playlists, segment requests and ad
    // decisions fetched with XHR. Limit path checks to the URL before the
    // query so a signed episode URL may contain any embedded return URL.
    private static let adFilters: [String] = {
        let authority = "^https?://"
        let path = authority + "[^/?#]+/([^?#]*/)?"
        let hosts = ["ads", "adserver", "adservice", "admedia", "adserver-video", "video-ads"]
        let markers = ["ads", "adverts?", "advertisements?", "ads?[-_]?video", "ads?[-_]?media",
                       "ads?[-_]?break", "ads?[-_]?slot",
                       "video[-_]?ads?", "pre[-_]?roll", "mid[-_]?roll", "post[-_]?roll",
                       "vast", "vmap", "publicidad", "anuncios?"]
        let files = ["mp4", "m4v", "mov", "webm", "m3u8?", "mpd", "m4s", "ts"]
        return hosts.map { authority + "([^/?#]+[.])?" + $0 + "[0-9]*[.]" }
            + markers.map { path + $0 + "([._-][0-9]+[ps]?)*([./?#].*)?$" }
            + files.map { path + "ads?[0-9]*([._-][0-9]+[ps]?)*[.]" + $0 + "([?#].*)?$" }
    }()

    // A document can change destinations after an HTTP redirect. Check both
    // the requested and final URLs, including percent-encoded path components.
    private static let framePattern = try? NSRegularExpression(
        pattern:adFilters.joined(separator:"|"), options:.caseInsensitive)
    func blocksFrame(_ url: URL) -> Bool {
        guard let scheme=url.scheme?.lowercased(), ["https","http"].contains(scheme) else { return false }
        guard let raw=url.host, url.user==nil, url.password==nil else { return true }
        let host=raw.lowercased().trimmingCharacters(in:CharacterSet(charactersIn:"."))
        if dominiosBloqueados.contains(where:{host==$0 || host.hasSuffix("."+$0)}) { return true }
        let value=scheme+"://"+host+url.path(percentEncoded:false)+"?"
        return Self.framePattern?.firstMatch(in:value,range:NSRange(value.startIndex...,in:value)) != nil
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
            let pattern = "^https?://([^/]+[.])?" + domain.replacingOccurrences(of: ".", with: "[.]") + "[.]?[:/]"
            list.append(["trigger": ["url-filter": pattern], "action": ["type": "block"]])
        }
        // Keep these after the script allowlist in both modes. A permitted
        // player host can also serve its own pre-roll and mid-roll inventory.
        for pattern in Self.adFilters {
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
