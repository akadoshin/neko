import Foundation

private final class Fixture: URLProtocol {
    struct Response {
        var body: String
        var status = 200
        var type = "application/json"
        var cache = "public"
    }

    private static let lock = NSLock()
    private static var reply: Response?
    private static var count = 0

    static var requests: Int { lock.withLock { count } }
    static func respond(_ value: Response?) { lock.withLock { reply = value } }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        precondition(request.url?.absoluteString == "https://api.frankfurter.dev/v2/rates?base=JPY")
        precondition(request.httpMethod == "GET" && request.httpBody == nil)
        precondition(request.value(forHTTPHeaderField: "Cookie") == nil)
        precondition(request.value(forHTTPHeaderField: "Authorization") == nil)
        let value = Self.lock.withLock { Self.count += 1; return Self.reply }
        guard let value else {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: value.status, httpVersion: nil,
                                       headerFields: ["Content-Type": value.type, "Cache-Control": value.cache])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(value.body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main struct Test {
    static func main() async throws {
        let file = URL(fileURLWithPath: CommandLine.arguments[1])
        let now = ISO8601DateFormatter().date(from: "2024-03-01T00:00:00Z")!
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [Fixture.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let service = PocketRates(file: file, session: session)
        let valid = #"[{"base":"JPY","quote":"COP","date":"2024-02-29","rate":29.45},{"base":"JPY","quote":"USD","date":"2024-03-01","rate":0.0066},{"base":"JPY","quote":"BTC","date":"2024-02-29","rate":0.0001},{"base":"JPY","quote":"JPY","date":"2024-02-29","rate":1}]"#
        Fixture.respond(.init(body: valid))
        precondition(Fixture.requests == 0)
        await withTaskGroup(of: PocketRates.Result.self) { group in
            for _ in 0..<20 { group.addTask { await service.rates(now: now) } }
            for await result in group {
                precondition(result.rates.count == 2 && !result.stale)
                precondition(result.rates["COP"]?.rate == 29.45 && result.rates["COP"]?.date == "2024-02-29")
                precondition(result.rates["USD"]?.date == "2024-03-01")
                let payload = result.payload(locale: Locale(identifier: "es_CO"))
                precondition(JSONSerialization.isValidJSONObject(payload))
                precondition(payload["currency"] as? String == "COP")
                precondition(payload["fetchedAt"] as? Double == now.timeIntervalSince1970 * 1000)
                precondition(payload["source"] as? String == "Frankfurter")
            }
        }
        _ = await service.rates(refresh: true, now: now.addingTimeInterval(59))
        _ = await service.rates(now: now.addingTimeInterval(60))
        precondition(Fixture.requests == 1)
        _ = await service.rates(refresh: true, now: now.addingTimeInterval(60))
        precondition(Fixture.requests == 2)
        let second = PocketRates(file: file, session: session)
        Fixture.respond(nil)
        let restored = await second.rates(now: now.addingTimeInterval(600))
        precondition(restored.rates.count == 2 && !restored.stale && Fixture.requests == 2)
        let expired = await second.rates(now: now.addingTimeInterval(6 * 3600 + 60))
        precondition(expired.stale && expired.rates["COP"]?.rate == 29.45 && Fixture.requests == 3)
        let throttled = await second.rates(refresh: true, now: now.addingTimeInterval(6 * 3600 + 61))
        precondition(throttled.stale && Fixture.requests == 3)
        Fixture.respond(.init(body: valid, status: 500))
        let old = await second.rates(now: now.addingTimeInterval(31 * 86_400))
        precondition(old.rates.isEmpty && old.payload()["error"] as? String == "offline")
        let third = PocketRates(file: file, session: session)
        let future = await third.rates(now: now.addingTimeInterval(-120))
        precondition(future.rates.isEmpty)
        try Data("invalid".utf8).write(to: file)
        let duplicate = "[\(valid.dropFirst().dropLast()),\(valid.dropFirst().dropLast())]"
        for bad in [
            Fixture.Response(body: valid, status: 302), .init(body: valid, type: "text/html"),
            .init(body: "[]"), .init(body: "null"), .init(body: duplicate),
            .init(body: valid + String(repeating: " ", count: 65_537)),
            .init(body: valid.replacingOccurrences(of: "JPY", with: "EUR")),
            .init(body: valid.replacingOccurrences(of: "29.45", with: "-1")),
            .init(body: valid.replacingOccurrences(of: "29.45", with: "0")),
            .init(body: valid.replacingOccurrences(of: "2024-02-29", with: "2024-02-30")),
            .init(body: valid.replacingOccurrences(of: "2024-02-29", with: "2024-03-02")),
            .init(body: valid.replacingOccurrences(of: "2024-02-29", with: "2022-01-01")),
            .init(body: valid.replacingOccurrences(of: "2024-02-29", with: "20240301"))
        ] {
            Fixture.respond(bad)
            let result = await PocketRates(file: file, session: session).rates(now: now)
            precondition(result.rates.isEmpty && result.payload()["error"] as? String == "offline")
        }
        Fixture.respond(.init(body: valid, cache: "no-store"))
        let ephemeral = await PocketRates(file: file, session: session).rates(now: now)
        precondition(ephemeral.rates.count == 2 && !FileManager.default.fileExists(atPath: file.path))
        print("Pocket rates passed validation, single flight, refresh, cache, offline and expiry checks.")
        if ProcessInfo.processInfo.environment["NEKO_LIVE_RATES"] == "1" {
            let result = await PocketRates(file: nil).rates()
            guard !result.stale, let cop = result.rates["COP"], result.rates["USD"] != nil,
                  result.rates["EUR"] != nil else { throw URLError(.badServerResponse) }
            print("Frankfurter checked \(result.rates.count) currencies, JPY to COP \(cop.rate) on \(cop.date).")
        }
    }
}
