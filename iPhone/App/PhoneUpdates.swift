import Combine
import Foundation
import Security

/// Only published, numeric versions are accepted. Build numbers break ties within a release.
struct PhoneBuild: Comparable {
    let version: String
    let build: Int
    private let parts: [Int]

    init?(_ version: String, _ build: Int) {
        guard let parts = Self.components(version), parts.count == 3, build > 0 else { return nil }
        self.version = version
        self.build = build
        self.parts = parts
    }

    static func components(_ value: String) -> [Int]? {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        guard (2...3).contains(parts.count) else { return nil }
        let numbers = parts.compactMap { Int($0) }
        guard numbers.count == parts.count, numbers.allSatisfy({ (0...99999).contains($0) }),
              numbers.map(String.init).joined(separator: ".") == value else { return nil }
        return numbers
    }

    static func < (lhs: Self, rhs: Self) -> Bool {
        lhs.parts == rhs.parts ? lhs.build < rhs.build : lhs.parts.lexicographicallyPrecedes(rhs.parts)
    }

    var label: String { "\(version) (\(build))" }

    static var installed: PhoneBuild? {
        guard let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
              let number = Int(build) else { return nil }
        return PhoneBuild(version, number)
    }
}

struct PhoneRelease: Decodable {
    enum Channel: String {
        case local, appstore, testflight
    }

    let version: String
    let build: Int
    let minimumOS: String
    let appStoreID: String?
    let testFlightCode: String?

    // A feed cannot supply a URL or switch the installation channel.
    func link(for channel: Channel, english: Bool) -> URL? {
        switch channel {
        case .local:
            return URL(string: english ? "https://neko.akadoshingames.co/en/#iphone" : "https://neko.akadoshingames.co/#iphone")
        case .appstore:
            guard let id = appStoreID, (6...12).contains(id.utf8.count), id.first != "0",
                  id.utf8.allSatisfy({ (48...57).contains($0) }) else { return nil }
            return URL(string: "https://apps.apple.com/app/id\(id)")
        case .testflight:
            guard let code = testFlightCode, code.utf8.count == 8,
                  code.utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) })
            else { return nil }
            return URL(string: "https://testflight.apple.com/join/\(code)")
        }
    }
}

enum PhoneSigningExpiry: Equatable {
    case profile(Date), certificate(Date)

    var date: Date {
        switch self {
        case .profile(let date), .certificate(let date): return date
        }
    }
}

/// Best-effort display only. iOS validates the installation. Keep no identifiers.
enum PhoneSigningProfile {
    static func installedExpiry() -> PhoneSigningExpiry? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return nil }
        return expiry(in: data)
    }

    private static func certificateExpiry(_ data: Data) -> Date? {
        guard #available(iOS 18.0, macOS 15.0, *),
              let certificate = SecCertificateCreateWithData(nil, data as CFData) else { return nil }
        return SecCertificateCopyNotValidAfterDate(certificate) as Date?
    }

    static func expiry(in data: Data, readCertificateExpiry: (Data) -> Date? = certificateExpiry) -> PhoneSigningExpiry? {
        // CMS wraps the XML in binary data. Never decode the envelope as a string.
        guard let start = data.range(of: Data("<plist".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.upperBound..<data.endIndex),
              let profile = try? PropertyListSerialization.propertyList(
                from: data[start.lowerBound..<end.upperBound], format: nil
              ) as? [String: Any],
              let platforms = profile["Platform"] as? [String], platforms.contains("iOS"),
              let devices = profile["ProvisionedDevices"] as? [String], !devices.isEmpty,
              profile["ProvisionsAllDevices"] == nil || profile["ProvisionsAllDevices"] as? Bool == false,
              let expiry = profile["ExpirationDate"] as? Date
        else { return nil }
        // With several eligible signers, the profile alone cannot identify which one signed the app.
        if let certificates = profile["DeveloperCertificates"] as? [Data], certificates.count == 1,
           let date = readCertificateExpiry(certificates[0]), date < expiry {
            return .certificate(date)
        }
        return .profile(expiry)
    }
}

enum PhoneUpdateFeed {
    static let endpoint = URL(string: "https://neko.akadoshingames.co/updates/iphone.json")!
    static let limit = 8192

    private final class NoRedirects: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    static func load() async throws -> Data {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForResource = 12
        let session = URLSession(configuration: configuration)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (bytes, response) = try await session.bytes(for: request, delegate: NoRedirects())
        guard let http = response as? HTTPURLResponse, http.url == endpoint, http.statusCode == 200,
              http.mimeType == "application/json", http.expectedContentLength <= limit
        else { throw URLError(.badServerResponse) }
        var data = Data()
        for try await byte in bytes {
            guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        return data
    }
}

@MainActor final class PhoneUpdates: ObservableObject {
    enum Status: Equatable {
        case idle, current, failed
        case requiresOS(String)
        case available(PhoneBuild, URL)
    }

    private enum Key {
        static let disabled = "NekoUpdates.disabled"
        static let cache = "NekoUpdates.release"
        static let checked = "NekoUpdates.checked"
        static let failed = "NekoUpdates.failed"
        static let skip = "NekoUpdates.skip"
        static let deferred = "NekoUpdates.deferred"
        static let later = "NekoUpdates.later"
        static let expiryDisabled = "NekoUpdates.expiryDisabled"
        static let lastExpiryShown = "NekoUpdates.lastExpiryShown"
    }

    let installed: PhoneBuild?
    let channel: PhoneRelease.Channel
    let signingExpiry: PhoneSigningExpiry?
    private let system: OperatingSystemVersion
    private let defaults: UserDefaults
    private let load: () async throws -> Data
    @Published private(set) var status: Status = .idle
    @Published private(set) var notice: PhoneBuild?
    @Published var expiryReminders: Bool {
        didSet { defaults.set(!expiryReminders, forKey: Key.expiryDisabled) }
    }
    @Published var automatic: Bool {
        didSet {
            defaults.set(!automatic, forKey: Key.disabled)
            if !automatic { notice = nil }
        }
    }

    init(installed: PhoneBuild? = .installed, system: OperatingSystemVersion = ProcessInfo.processInfo.operatingSystemVersion,
         channel: PhoneRelease.Channel = PhoneRelease.Channel(rawValue: Bundle.main.object(forInfoDictionaryKey: "NekoUpdateChannel") as? String ?? "") ?? .local,
         defaults: UserDefaults = .standard, profileExpiry: @autoclosure () -> PhoneSigningExpiry? = PhoneSigningProfile.installedExpiry(),
         load: @escaping () async throws -> Data = PhoneUpdateFeed.load) {
        self.installed = installed
        self.system = system
        self.channel = channel
        self.defaults = defaults
        self.load = load
        self.signingExpiry = channel == .local ? profileExpiry() : nil
        self.expiryReminders = !defaults.bool(forKey: Key.expiryDisabled)
        self.automatic = !defaults.bool(forKey: Key.disabled)
    }

    /// Call only when a banner can be shown. A new profile can renew the same app build.
    func takeExpiryReminder(now: Date = Date()) -> PhoneSigningExpiry? {
        guard expiryReminders, let signingExpiry, signingExpiry.date > now,
              signingExpiry.date.timeIntervalSince(now) <= 48 * 3600,
              defaults.object(forKey: Key.lastExpiryShown) as? Date != signingExpiry.date else { return nil }
        defaults.set(signingExpiry.date, forKey: Key.lastExpiryShown)
        return signingExpiry
    }

    private func recent(_ key: String, within interval: TimeInterval, now: Date) -> Bool {
        guard let date = defaults.object(forKey: key) as? Date else { return false }
        return (0..<interval).contains(now.timeIntervalSince(date))
    }

    private func evaluate(_ data: Data, english: Bool) -> Status {
        guard let installed, data.count <= PhoneUpdateFeed.limit,
              let release = try? JSONDecoder().decode(PhoneRelease.self, from: data),
              let latest = PhoneBuild(release.version, release.build),
              let minimum = PhoneBuild.components(release.minimumOS), minimum[0] > 0
        else { return .failed }
        guard installed < latest else { return .current }
        let os = [system.majorVersion, system.minorVersion, system.patchVersion]
        guard !os.lexicographicallyPrecedes(minimum) else { return .requiresOS(release.minimumOS) }
        guard let link = release.link(for: channel, english: english) else { return .failed }
        return .available(latest, link)
    }

    func check(manual: Bool, english: Bool, now: Date = Date()) async {
        guard !Task.isCancelled, manual || automatic else { return }
        let result: Status
        if !manual, recent(Key.failed, within: 15 * 60, now: now) {
            notice = nil
            status = .failed
            return
        } else if !manual, recent(Key.checked, within: 6 * 3600, now: now),
                  let data = defaults.data(forKey: Key.cache) {
            result = evaluate(data, english: english)
        } else {
            let data = try? await load()
            guard !Task.isCancelled, manual || automatic else { return }
            result = data.map { evaluate($0, english: english) } ?? .failed
            if result == .failed {
                defaults.removeObject(forKey: Key.cache)
                defaults.set(now, forKey: Key.failed)
            } else {
                defaults.removeObject(forKey: Key.failed)
                defaults.set(data, forKey: Key.cache)
                defaults.set(now, forKey: Key.checked)
            }
        }
        status = result
        notice = nil
        guard case .available(let release, _) = result,
              defaults.string(forKey: Key.skip) != release.label else { return }
        if manual {
            // The person just saw this result. Do not repeat it when they close the sheet.
            remindLater(release, now: now)
            return
        }
        if defaults.string(forKey: Key.deferred) == release.label,
           recent(Key.later, within: 24 * 3600, now: now) { return }
        notice = release
    }

    func remindLater(_ release: PhoneBuild, now: Date = Date()) {
        if defaults.string(forKey: Key.skip) == release.label { defaults.removeObject(forKey: Key.skip) }
        defaults.set(release.label, forKey: Key.deferred)
        defaults.set(now, forKey: Key.later)
        notice = nil
    }

    func skip(_ release: PhoneBuild) {
        defaults.set(release.label, forKey: Key.skip)
        notice = nil
    }
}
