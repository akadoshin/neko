import Foundation

// One install per local application container. This file never reads an account,
// profile, media identifier or the contents of a search or conversation.
@MainActor final class UsageMeter {
    enum Choice: String { case ask, on, off, deleting }
    enum Kind: String, Codable { case new, existing, unknown }
    enum Field: String, Codable, CaseIterable {
        case launches, sessions, activeSeconds, playSeconds, plays, completions, earlyExits
        case errors, stalls, stallSeconds, searches, mika, together, saves, downloads
        case startupMs, startupSamples

        var limit: Int {
            switch self {
            case .activeSeconds, .playSeconds, .stallSeconds: return 86_400
            case .startupMs: return 86_400_000
            default: return 10_000
            }
        }
    }

    private struct Day: Codable {
        var version: String
        var counts = [String:Int]()
        var dirty = true
        var sent = 0
        var lastSent: Date?

        mutating func add(_ field: Field, _ amount: Int = 1) {
            let old = counts[field.rawValue] ?? 0
            counts[field.rawValue] = min(field.limit,old+amount)
            dirty = true
        }
    }

    private struct State: Codable {
        let token: String
        var days = [String:Day]()
        var activity: Date?
        var failures = 0
        var retryAfter: Date?
    }

    private static let choiceKey = "usage.v1.permission"
    private static let liveKey = "usage.v1.live"
    private static let kindKey = "usage.v1.origin"
    private static let sessionGap: TimeInterval = 30 * 60
    private static let timeZone = TimeZone(identifier:"America/Bogota")!
    private static let formatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier:"en_US_POSIX")
        f.calendar = Calendar(identifier:.gregorian)
        f.timeZone = timeZone
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()
    private static func day(_ date: Date) -> String { formatter.string(from:date) }
    private static func oldest(_ date: Date) -> String {
        var calendar = Calendar(identifier:.gregorian)
        calendar.timeZone = timeZone
        return day(calendar.date(byAdding:.day,value:-6,to:date)!)
    }

    private static func freshToken() -> String {
        var bytes = [UInt8](repeating:0,count:32)
        var rng = SystemRandomNumberGenerator()
        for i in bytes.indices { bytes[i] = UInt8.random(in:0...255,using:&rng) }
        return bytes.map { String(format:"%02x",$0) }.joined()
    }

    private let defaults: UserDefaults
    private let file: URL
    private let version: String
    private let now: () -> Date
    private let upload: ((Data) async -> Int)?
    private let live: UsagePresence
    private var state: State?
    private var started = false
    private var visible = true
    private var sending: Task<Void,Never>?
    private var wake: Task<Void,Never>?
    private var deadline: Date?
    private(set) var choice: Choice
    private(set) var liveEnabled: Bool
    private var kind: Kind
    var changed: ((String) -> Void)?

    static func device(_ defaults: UserDefaults) -> UsageMeter {
        let bundle = Bundle.main.bundleIdentifier ?? "local.neko"
        let file = URL.applicationSupportDirectory.appending(path:bundle+"/Usage/local.plist")
        let version = Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String ?? "0.0.0"
        var send: ((Data) async -> Int)?
        #if !targetEnvironment(simulator) && !DEBUG && !CHECKS && !USAGE_CHECKS && !OPINION_TESTS
        let runtime = ProcessInfo.processInfo
        let automated = runtime.environment.keys.contains(where:{$0.hasPrefix("XCTest")}) ||
            runtime.arguments.contains("-NekoUpdates.disabled")
        #if os(macOS)
        let supported = bundle == "local.neko.jkanime"
        #else
        let supported = true
        #endif
        if supported && !automated { send = { await UsageTransport.post($0) } }
        #endif
        return UsageMeter(defaults:defaults,file:file,version:version,upload:send,
                          presence:send == nil ? nil : UsageTransport.presence)
    }

    // Construct before ProfileStore seeds its directory. Only the three-way
    // classification is frozen here. Consent is required even to generate a key.
    init(defaults: UserDefaults, file: URL, version: String, now: @escaping () -> Date = Date.init,
         upload: ((Data) async -> Int)?, presence: ((Data) async -> TimeInterval)? = nil) {
        self.defaults = defaults
        self.file = file
        self.version = version
        self.now = now
        self.upload = upload
        live = UsagePresence(now:now,send:presence,makeToken:Self.freshToken)
        if let frozen = defaults.string(forKey:Self.kindKey) {
            kind = Kind(rawValue:frozen) ?? .unknown
        } else {
            let markers = ["profiles.v1","profiles.v1.backup","shelfUnified","shelfHL","shelf2","saved"]
            kind = markers.contains(where:{defaults.object(forKey:$0) != nil}) ? .existing : .new
            defaults.set(kind.rawValue,forKey:Self.kindKey)
        }
        choice = Choice(rawValue:defaults.string(forKey:Self.choiceKey) ?? "") ?? .ask
        liveEnabled = choice == .on && defaults.bool(forKey:Self.liveKey)
        recover()
    }

    private func recover() {
        guard state == nil, choice == .on || choice == .deleting else { return }
        guard let bytes = try? Data(contentsOf:file), bytes.count < 65_536,
              let copy = try? PropertyListDecoder().decode(State.self,from:bytes),
              copy.token.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else {
            // A locked or missing local file is never authority to mint a new key.
            return
        }
        state = choice == .deleting ? State(token:copy.token) : copy
    }

    @discardableResult private func persist() -> Bool {
        guard let state else { return false }
        do {
            var folder = file.deletingLastPathComponent()
            let manager = FileManager.default
            try manager.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try folder.setResourceValues(flags)
            let data = try PropertyListEncoder().encode(state)
            #if os(iOS)
            try data.write(to:file,options:[.atomic,.completeFileProtection])
            #else
            try data.write(to:file,options:.atomic)
            try manager.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
            #endif
            return true
        } catch { return false }
    }

    private func setChoice(_ value: Choice) {
        guard value != choice else { return }
        if value != .on { setLive(false,notify:false) }
        defaults.set(value.rawValue,forKey:Self.choiceKey)
        choice = value
        changed?(value.rawValue)
    }

    private func setLive(_ enabled: Bool, notify: Bool = true) {
        guard liveEnabled != enabled else { return }
        liveEnabled = enabled
        defaults.set(enabled,forKey:Self.liveKey)
        if !enabled { live.end() }
        if notify { changed?(choice.rawValue) }
    }

    func leave() { live.observe(.away) }
    func terminate() {
        started = false
        live.end()
    }

    private func clear() {
        state = nil
        setChoice(.off)
        try? FileManager.default.removeItem(at:file)
    }

    func withdraw() {
        guard choice == .on else {
            if choice == .ask { setChoice(.off) }
            return
        }
        sending?.cancel()
        sending = nil
        cancelWake()
        kind = .existing
        defaults.set(kind.rawValue,forKey:Self.kindKey)
        setChoice(.deleting)
        recover()
        // Keep only the capability required to retry deletion. Ignore callbacks
        // of any previous record in flight, even after a new consent decision.
        if upload == nil { clear(); return }
        if let state { self.state = State(token:state.token); persist() }
        flush()
    }

    // Called once per live Browser, even when the WebView restarts or switches profiles.
    func start() {
        guard !started else { return }
        started = true
        if choice == .on { record([.launches:1]) }
        else if choice == .deleting { flush() }
    }

    func foreground(_ visible: Bool) {
        self.visible = visible
        if !visible { leave() }
        guard started else { return }
        recover()
        if visible && choice == .on { record([:]) }
        else { flush() }
    }

    // Reject the whole batch on unknown names or non-count fields. Swift's
    // NSNumber bridging would otherwise silently coerce true to one.
    func handle(_ input: Any?) -> String? {
        if let command = input as? String {
            switch command {
            case "state": break
            case "on","onLive":
                guard choice == .off || choice == .ask else { break }
                state = State(token:Self.freshToken())
                guard persist() else { state = nil; return nil }
                setLive(command == "onLive",notify:false)
                setChoice(.on)
                record([.launches:1])
            case "liveOn","liveOff":
                guard choice == .on else { break }
                setLive(command == "liveOn")
            case "active","playing","away":
                guard started, choice == .on, liveEnabled, state != nil,
                      let value = UsagePresence.Status(rawValue:command) else { break }
                if value != .active || visible { live.observe(value) }
            case "off": withdraw()
            case "retry":
                if choice == .deleting { recover(); flush(manual:true) }
            default: return nil
            }
        } else if let values = input as? [String:Any], !values.isEmpty, values.count<=Field.allCases.count {
            guard choice == .on else { return choice.rawValue }
            var delta = [Field:Int]()
            for (key,value) in values {
                guard let field = Field(rawValue:key), field != .launches, field != .sessions,
                      let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                      let count = value as? Int, (1...field.limit).contains(count) else { return nil }
                delta[field] = count
            }
            record(delta)
        } else { return nil }
        return choice.rawValue
    }

    private func record(_ counts: [Field:Int]) {
        guard choice == .on, var copy = state else { return }
        let date = now(), key = Self.day(date)
        let newSession = copy.activity.map {
            let age = date.timeIntervalSince($0)
            return age < 0 || age >= Self.sessionGap
        } ?? true
        guard !counts.isEmpty || newSession else { flush(); return }
        let oldest = Self.oldest(date)
        copy.days = copy.days.filter { $0.key >= oldest && $0.key <= key }
        var day = copy.days[key] ?? Day(version:version)
        day.version = version
        if newSession { day.add(.sessions) }
        for (field,n) in counts { day.add(field,n) }
        copy.days[key] = day
        copy.activity = date
        state = copy
        persist()
        flush()
    }

    private func cancelWake() {
        wake?.cancel()
        wake = nil
        deadline = nil
    }

    private func schedule(_ date: Date) {
        if let deadline, deadline <= date { return }
        cancelWake()
        deadline = date
        let delay = max(1,min(date.timeIntervalSince(now()),86_400))
        wake = Task { [weak self] in
            do { try await Task.sleep(for:.seconds(delay)) } catch { return }
            self?.wake = nil
            self?.deadline = nil
            self?.flush()
        }
    }

    private func flush(manual: Bool = false) {
        guard let upload, let copy = state, sending == nil else { return }
        let date = now()
        if !manual, let after = copy.retryAfter, date < after, after.timeIntervalSince(date)<=21_600 {
            schedule(after)
            return
        }
        var body: [String:Any] = ["v":1,"token":copy.token]
        var key: String?
        if choice == .on {
            let today = Self.day(date), oldest = Self.oldest(date)
            guard let target = copy.days.keys.sorted().first(where:{
                $0 >= oldest && $0 <= today && copy.days[$0]?.dirty == true
            }), let day = copy.days[target] else { return }
            // Closed days can be sent once more for a final correction after midnight.
            if target == today, let last = day.lastSent {
                // A first sample within a minute also captures short visits.
                let gap: TimeInterval = day.sent == 1 ? (visible ? 45 : 8) : (visible ? 1_800 : 120)
                let due = last.addingTimeInterval(gap)
                if day.sent >= 10 || date < due {
                    schedule(day.sent >= 10 ? date.addingTimeInterval(3_600) : due)
                    return
                }
            }
            key = target
            #if os(iOS)
            body["platform"] = "iphone"
            #else
            body["platform"] = "mac"
            #endif
            body["action"] = "record"
            body["day"] = target
            body["kind"] = kind.rawValue
            body["version"] = day.version
            // Recreate the allowlist on egress as well, including restored snapshots.
            body["counts"] = Dictionary(uniqueKeysWithValues:Field.allCases.compactMap { field -> (String,Int)? in
                guard let value = day.counts[field.rawValue], (1...field.limit).contains(value) else { return nil }
                return (field.rawValue,value)
            })
        } else if choice == .deleting {
            body["action"] = "delete"
        } else { return }
        guard let bytes = try? JSONSerialization.data(withJSONObject:body) else { return }
        cancelWake()
        sending = Task { [weak self] in
            guard !Task.isCancelled else { return }
            let status = await upload(bytes)
            guard !Task.isCancelled, let self, self.state?.token == copy.token else { return }
            self.sending = nil
            self.received(status,key:key,snapshot:key.flatMap { copy.days[$0] })
        }
    }

    private func received(_ status: Int, key: String?, snapshot: Day?) {
        guard var copy = state else { return }
        if status == 410 || (status == 204 && choice == .deleting) {
            clear()
            return
        }
        if let key, let snapshot, status == 204 || status == 400 {
            if var day = copy.days[key] {
                day.sent += 1
                day.lastSent = now()
                day.dirty = day.counts != snapshot.counts || day.version != snapshot.version
                copy.days[key] = day
            }
            copy.failures = 0
            copy.retryAfter = nil
        } else {
            copy.failures = min(8,copy.failures+1)
            copy.retryAfter = now().addingTimeInterval(min(21_600,300*pow(2,Double(copy.failures-1))))
        }
        state = copy
        persist()
        flush()
    }
}

// These short-lived observations have no access to the daily ledger. A stalled
// or suspended WebView cannot keep a device present with an autonomous timer.
@MainActor private final class UsagePresence {
    enum Status: String { case active, playing, away }
    private let now: () -> Date
    private let send: ((Data) async -> TimeInterval)?
    private let makeToken: () -> String
    private var token: String?
    private var seq = 0
    private var last = Status.away
    private var sentAt = Date.distantPast
    private var limitedUntil = Date.distantPast
    private var pending: Task<Void,Never>?
    private var sending: Task<Void,Never>?

    init(now: @escaping () -> Date, send: ((Data) async -> TimeInterval)?, makeToken: @escaping () -> String) {
        self.now = now
        self.send = send
        self.makeToken = makeToken
    }

    func observe(_ value: Status) {
        pending?.cancel()
        pending = nil
        guard send != nil else { return }
        let date = now()
        let elapsed = date.timeIntervalSince(sentAt)
        if value == last && (value == .away || (0..<35).contains(elapsed)) { return }
        if value != .away {
            guard date >= limitedUntil || limitedUntil.timeIntervalSince(date) > 3600 else { return }
            if (0..<3).contains(elapsed) {
                pending = Task { [weak self] in
                    do { try await Task.sleep(for:.seconds(3-elapsed)) } catch { return }
                    self?.observe(value)
                }
                return
            }
        }
        publish(value,date)
    }

    func end() {
        observe(.away)
        sending = nil
        token = nil
        seq = 0
        sentAt = .distantPast
    }

    private func publish(_ value: Status, _ date: Date) {
        guard let send else { return }
        if token == nil || seq == Int32.max {
            token = makeToken()
            seq = 0
        }
        guard let token else { return }
        seq += 1
        let body: [String:Any] = ["v":1,"action":"presence","token":token,"seq":seq,"state":value.rawValue]
        guard let data = try? JSONSerialization.data(withJSONObject:body) else { return }
        last = value
        sentAt = date
        sending?.cancel()
        sending = Task { [weak self] in
            guard !Task.isCancelled else { return }
            let wait = await send(data)
            guard !Task.isCancelled, let self, self.token == token, wait > 0 else { return }
            self.limitedUntil = self.now().addingTimeInterval(min(wait,3600))
        }
    }
}

final class UsageTransport: NSObject, URLSessionTaskDelegate, Sendable {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        return URLSession(configuration:config,delegate:UsageTransport(),delegateQueue:nil)
    }()

    static func post(_ body: Data) async -> Int {
        await send(body)?.statusCode ?? 0
    }

    static func presence(_ body: Data) async -> TimeInterval {
        guard let response = await send(body) else { return 30 }
        if response.statusCode == 204 { return 0 }
        return max(30,TimeInterval(response.value(forHTTPHeaderField:"Retry-After") ?? "") ?? 60)
    }

    private static func send(_ body: Data) async -> HTTPURLResponse? {
        #if USAGE_CHECKS
        var request = URLRequest(url:URL(string:"http://127.0.0.1:8798/v1/usage")!)
        #else
        var request = URLRequest(url:URL(string:"https://neko-api.akadoshingames.co/v1/usage")!)
        #endif
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.setValue("Neko",forHTTPHeaderField:"User-Agent")
        request.setValue("*",forHTTPHeaderField:"Accept-Language")
        guard let (_,response) = try? await session.data(for:request) else { return nil }
        return response as? HTTPURLResponse
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
