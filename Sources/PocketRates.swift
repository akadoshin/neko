import Foundation

private final class PocketTransport: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

actor PocketRates {
    static let shared = PocketRates(file: FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
        .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.neko.jkanime", isDirectory: true)
        .appendingPathComponent("pocket-jpy-v1.json"))

    struct Quote: Decodable, Sendable {
        let base: String
        let quote: String
        let rate: Double
        let date: String
    }

    struct Result: Sendable {
        let rates: [String: Quote]
        let fetchedAt: Date?
        let stale: Bool

        func payload(locale: Locale = .autoupdatingCurrent) -> [String: Any] {
            let currency = locale.currency?.identifier ?? ""
            guard let fetchedAt else { return ["currency": currency, "rates": [:], "error": "offline"] }
            let values = rates.mapValues { ["date": $0.date, "rate": $0.rate] as [String: Any] }
            return ["currency": currency, "rates": values, "source": "Frankfurter", "stale": stale,
                    "fetchedAt": fetchedAt.timeIntervalSince1970 * 1_000]
        }
    }

    private struct Snapshot: Codable {
        let fetchedAt: Date
        let body: Data

        func validated() throws -> [String: Quote] {
            guard body.count <= maxBytes else { throw URLError(.dataLengthExceedsMaximum) }
            let rows = try JSONDecoder().decode([Quote].self, from: body)
            let currencies = Set(Locale.commonISOCurrencyCodes)
            let calendar = ISO8601DateFormatter()
            calendar.formatOptions = [.withFullDate]
            calendar.timeZone = TimeZone(secondsFromGMT: 0)
            var rates = [String: Quote]()
            for row in rows where currencies.contains(row.quote) && row.quote != "JPY" {
                guard row.base == "JPY", row.rate.isFinite, row.rate > 0, rates[row.quote] == nil,
                      row.date.utf8.count == 10, let day = calendar.date(from: row.date),
                      calendar.string(from: day) == row.date,
                      (0..<14 * 86_400).contains(fetchedAt.timeIntervalSince(day))
                else { throw URLError(.cannotParseResponse) }
                rates[row.quote] = row
            }
            guard !rates.isEmpty else { throw URLError(.cannotParseResponse) }
            return rates
        }
    }

    // Only the fixed public feed leaves the device. Amounts, locale and profile stay local.
    private static let endpoint = URL(string: "https://api.frankfurter.dev/v2/rates?base=JPY")!
    private static let maxBytes = 65_536
    private static let transport: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 7
        return URLSession(configuration: config, delegate: PocketTransport(), delegateQueue: nil)
    }()

    private let file: URL?
    private let session: URLSession
    private var cached: Result?
    private var inFlight: Task<Result, Never>?
    private var attempt: Date?
    private var failed = false

    init(file: URL?, session: URLSession? = nil) {
        self.file = file
        self.session = session ?? Self.transport
    }

    func rates(refresh: Bool = false, now: Date = Date()) async -> Result {
        if let inFlight { return await inFlight.value }
        if cached == nil && attempt == nil { cached = readCache() }
        let age = now.timeIntervalSince(cached?.fetchedAt ?? .distantPast)
        if !(0..<30 * 86_400).contains(age) { cached = nil }
        if let cached, !refresh, !failed, age < 6 * 3600 { return cached }
        if let last = attempt ?? cached?.fetchedAt, (0..<60).contains(now.timeIntervalSince(last)) {
            if let cached, !failed { return cached }
            return fallback()
        }
        attempt = now
        let task = Task { await fetch(now: now) }
        inFlight = task
        let result = await task.value
        inFlight = nil
        return result
    }

    private func fallback() -> Result {
        Result(rates: cached?.rates ?? [:], fetchedAt: cached?.fetchedAt, stale: true)
    }

    private func readCache() -> Result? {
        guard let file, let handle = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount: 2 * Self.maxBytes),
              let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data),
              let rates = try? snapshot.validated() else { return nil }
        return Result(rates: rates, fetchedAt: snapshot.fetchedAt, stale: false)
    }

    private func fetch(now: Date) async -> Result {
        do {
            var request = URLRequest(url: Self.endpoint, cachePolicy: .reloadIgnoringLocalCacheData)
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            let (bytes, response) = try await session.bytes(for: request)
            defer { bytes.task.cancel() }
            guard let http = response as? HTTPURLResponse, http.url == Self.endpoint, http.statusCode == 200,
                  http.mimeType == "application/json", http.expectedContentLength <= Self.maxBytes
            else { throw URLError(.badServerResponse) }
            var body = Data()
            for try await byte in bytes {
                guard body.count < Self.maxBytes else { throw URLError(.dataLengthExceedsMaximum) }
                body.append(byte)
            }
            let snapshot = Snapshot(fetchedAt: now, body: body)
            let result = Result(rates: try snapshot.validated(), fetchedAt: now, stale: false)
            failed = false
            if http.value(forHTTPHeaderField: "Cache-Control")?.lowercased().contains("no-store") == true {
                cached = nil
                if let file { try? FileManager.default.removeItem(at: file) }
            } else {
                cached = result
                if let file {
                    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try? JSONEncoder().encode(snapshot).write(to: file, options: .atomic)
                }
            }
            return result
        } catch {
            failed = true
            return fallback()
        }
    }
}
