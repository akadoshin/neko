import Foundation
import CryptoKit
import Security
#if os(iOS)
import UIKit
#else
import AppKit
#endif

enum AccountFailure: String, LocalizedError {
    case changed, busy, missing, key, storage, invalid, conflict, offline, rate, limit, revoked

    var errorDescription: String? {
        switch self {
        case .changed: return NekoLanguage.text("Your session changed. Reopen your profile.")
        case .busy: return NekoLanguage.text("Sync is already in progress. Please wait.")
        case .missing: return NekoLanguage.text("Link this profile first.")
        case .key: return NekoLanguage.text("Check your recovery key and copy every character.")
        case .storage: return NekoLanguage.text("Couldn't access Keychain or save data on this device.")
        case .invalid: return NekoLanguage.text("Couldn't validate the backup. Your local library is safe.")
        case .conflict: return NekoLanguage.text("The backup changed on another device. Sync again.")
        case .offline: return NekoLanguage.text("Couldn't connect to Neko. You can keep using your local library.")
        case .rate: return NekoLanguage.text("Too many requests. Try again in a few minutes.")
        case .limit: return NekoLanguage.text("The backup exceeds the sync limit. Your local library is safe.")
        case .revoked: return NekoLanguage.text("This account is no longer available. Your local data is safe.")
        }
    }
    var result: [String: Any] { ["ok":false, "code":rawValue, "message":localizedDescription] }
}

// The recovery key never goes over the network. Separate HKDF contexts for
// authenticating to the server and encrypting snapshots on the device.
private struct AccountKey {
    let secret: Data
    private static let prefix = "neko1-"

    private static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of:"+",with:"-")
            .replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }

    init() { secret = SymmetricKey(size:.bits256).withUnsafeBytes { Data($0) } }

    init(secret: Data) throws {
        guard secret.count == 32 else { throw AccountFailure.storage }
        self.secret = secret
    }

    init(recovery: String) throws {
        guard recovery.utf8.count == 49, recovery.hasPrefix(Self.prefix) else { throw AccountFailure.key }
        let encoded = recovery.dropFirst(Self.prefix.count).replacingOccurrences(of:"-",with:"+")
            .replacingOccurrences(of:"_",with:"/") + "="
        guard let data = Data(base64Encoded:encoded), data.count == 32,
              Self.prefix + Self.encode(data) == recovery else { throw AccountFailure.key }
        secret = data
    }

    var recovery: String { Self.prefix + Self.encode(secret) }

    private func derive(_ use: String) -> SymmetricKey {
        HKDF<SHA256>.deriveKey(inputKeyMaterial:SymmetricKey(data:secret), salt:Data("Neko.account.v1".utf8),
                              info:Data(use.utf8), outputByteCount:32)
    }

    var token: String { derive("bearer").withUnsafeBytes { Self.encode(Data($0)) } }

    // Guest usage is charged to this installation. A separate opaque scope
    // keeps cache entries from crossing local profiles on the same device.
    var guest: String { derive("mika-guest").withUnsafeBytes { Self.encode(Data($0)) } }
    func scope(_ profile:String) -> String {
        derive("mika-scope/"+profile).withUnsafeBytes { Self.encode(Data($0)) }
    }

    private func context(_ revision: Int, _ local: Bool) -> Data {
        Data("Neko.v1.\(local ? "local" : "sync").\(revision)".utf8)
    }

    func seal(_ snapshot: [String:Any], revision: Int, local: Bool = false) throws -> Data {
        guard snapshot["format"] as? String == "neko-account-1", JSONSerialization.isValidJSONObject(snapshot),
              let plain = try? JSONSerialization.data(withJSONObject:snapshot,options:[.withoutEscapingSlashes])
        else { throw AccountFailure.invalid }
        guard plain.count <= 1_100_000 else { throw AccountFailure.limit }
        guard let data = try AES.GCM.seal(plain,using:derive("data"),
                authenticating:context(revision,local)).combined else { throw AccountFailure.invalid }
        return data
    }

    func open(_ box: Data, revision: Int, local: Bool = false) throws -> [String:Any] {
        guard box.count <= 1_125_000, let packet = try? AES.GCM.SealedBox(combined:box),
              let plain = try? AES.GCM.open(packet,using:derive("data"),authenticating:context(revision,local)),
              let object = try? JSONSerialization.jsonObject(with:plain) as? [String:Any],
              object["format"] as? String == "neko-account-1"
        else { throw AccountFailure.invalid }
        return object
    }
}

private struct AccountVault {
    let service: String
    let directory: URL

    // A new, unguessable Keychain reference on each link prevents silent
    // relinking when a device has been reset or the app was reinstalled.
    func store(_ key: AccountKey) throws -> UUID {
        let id = UUID()
        var q = query(id)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        q[kSecValueData as String] = key.secret
        guard SecItemAdd(q as CFDictionary,nil) == errSecSuccess else { throw AccountFailure.storage }
        return id
    }

    private func query(_ id: UUID) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrSynchronizable as String:false,
         kSecAttrService as String:service, kSecAttrAccount as String:id.uuidString]
    }

    func read(_ id: UUID) throws -> AccountKey {
        var q = query(id)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result) == errSecSuccess, let data = result as? Data
        else { throw AccountFailure.storage }
        return try AccountKey(secret:data)
    }

    func forget(_ id: UUID) throws {
        let url = file(id)
        if FileManager.default.fileExists(atPath:url.path) {
            do { try FileManager.default.removeItem(at:url) } catch { throw AccountFailure.storage }
        }
        let status = SecItemDelete(query(id) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw AccountFailure.storage }
    }

    struct Copy: Codable {
        let revision: Int
        let data: Data
        let updated: Int
        let local: Bool
    }

    private func file(_ id: UUID) -> URL { directory.appendingPathComponent(id.uuidString + ".base") }

    func load(_ id: UUID) throws -> Copy? {
        let url = file(id)
        guard FileManager.default.fileExists(atPath:url.path) else { return nil }
        guard let bytes = try? Data(contentsOf:url), bytes.count <= 1_200_000,
              let copy = try? PropertyListDecoder().decode(Copy.self,from:bytes),
              (1...9_007_199_254_740_990).contains(copy.revision) else { throw AccountFailure.storage }
        return copy
    }

    func save(_ copy: Copy, to id: UUID) throws {
        do {
            var folder = directory
            try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try folder.setResourceValues(flags)
            let encoder = PropertyListEncoder()
            encoder.outputFormat = .binary
            let data = try encoder.encode(copy)
            #if os(iOS)
            try data.write(to:file(id),options:[.atomic,.completeFileProtection])
            #else
            try data.write(to:file(id),options:.atomic)
            #endif
        } catch { throw AccountFailure.storage }
    }
}

private final class AccountTransport: NSObject, URLSessionTaskDelegate {
    static let shared = AccountTransport()
    private let session: URLSession
    private override init() {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 24
        session = URLSession(configuration:config)
        super.init()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func mika(_ url:URL, auth:String, scope:String?, body:Data?) async throws -> (Int,Data) {
        var request=URLRequest(url:url, timeoutInterval:24)
        request.httpMethod=body == nil ? "GET":"POST"
        request.setValue(auth,forHTTPHeaderField:"Authorization")
        request.setValue(scope,forHTTPHeaderField:"X-Neko-Scope")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
        if let body {
            guard body.count<=16384 else {throw AccountFailure.invalid}
            request.httpBody=body
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        }
        let (stream,response)=try await session.bytes(for:request,delegate:self)
        defer {stream.task.cancel()}
        guard let reply=response as? HTTPURLResponse,reply.url==url,reply.mimeType=="application/json",
              reply.expectedContentLength<=16384 else {throw AccountFailure.invalid}
        var data=Data()
        for try await byte in stream {
            guard data.count<16384 else {throw AccountFailure.invalid}
            data.append(byte)
        }
        // Never pass a reflected credential to the presentation layer.
        guard let token=auth.split(separator:" ").last, data.range(of:Data(token.utf8))==nil,
              scope.map({ data.range(of:Data($0.utf8))==nil }) ?? true else {throw AccountFailure.invalid}
        return (reply.statusCode,data)
    }

    struct Reply: Decodable {
        let revision: Int?
        let box: String?
        let deleted: Bool?
    }

    func send(_ endpoint: URL, _ method: String, _ key: AccountKey, revision: Int? = nil,
              box: Data? = nil) async throws -> Reply? {
        var request = URLRequest(url:endpoint)
        request.httpMethod = method
        request.setValue("Bearer " + key.token,forHTTPHeaderField:"Authorization")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("no-store",forHTTPHeaderField:"Cache-Control")
        if let revision, let box {
            request.httpBody = try JSONSerialization.data(withJSONObject:["revision":revision, "box":box.base64EncodedString()],
                                                           options:.withoutEscapingSlashes)
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        } else if let revision {
            request.setValue("\"\(revision)\"",forHTTPHeaderField:"If-None-Match")
        }
        let (data,response) = try await session.data(for:request,delegate:self)
        guard let http = response as? HTTPURLResponse, http.url == endpoint else { throw AccountFailure.offline }
        switch http.statusCode {
        case 304 where method == "GET" && revision != nil: return nil
        case 401: throw AccountFailure.revoked
        case 409: throw AccountFailure.conflict
        case 413: throw AccountFailure.limit
        case 429: throw AccountFailure.rate
        case 200,201:
            guard data.count <= 1_510_000, http.mimeType == "application/json",
                  let reply = try? JSONDecoder().decode(Reply.self,from:data) else { throw AccountFailure.invalid }
            return reply
        default: throw AccountFailure.offline
        }
    }
}

@MainActor final class NekoAccount {
    private let endpoint: URL
    private let vault: AccountVault
    private let defaults: UserDefaults
    private var operation: UUID?
    private struct Pending {
        let slot: UUID
        let revision: Int
        let box: Data?
    }
    private var pending: Pending?

    init(defaults: UserDefaults) {
        self.defaults = defaults
        endpoint = URL(string:"https://neko-api.akadoshingames.co/v1/account")!
        let app = Bundle.main.bundleIdentifier ?? "local.neko"
        vault = AccountVault(service:app+".account.v1", directory:URL.applicationSupportDirectory.appending(path:app+"/Account",directoryHint:.isDirectory))
    }

    #if ACCOUNT_CHECKS
    init(defaults: UserDefaults, url: URL, directory: URL, service: String) {
        self.defaults = defaults
        endpoint = url
        vault = AccountVault(service:service,directory:directory)
    }
    #endif

    private func reference(_ profile: String) -> String { "profile."+profile+".account.v1" }

    private func slot(_ profile: String) -> UUID? {
        defaults.string(forKey:reference(profile)).flatMap(UUID.init(uuidString:))
    }

    func reset() {
        pending = nil
        operation = nil
    }

    func forget(_ profile: String) throws {
        guard let id = slot(profile) else { return }
        try vault.forget(id)
        if pending?.slot == id { pending = nil }
        defaults.removeObject(forKey:reference(profile))
    }

    private func guestKey() throws -> AccountKey {
        let name="mika.installation.v1"
        if let reference=defaults.string(forKey:name),let id=UUID(uuidString:reference) {
            return try vault.read(id)
        }
        let key=AccountKey()
        let id=try vault.store(key)
        defaults.set(id.uuidString,forKey:name)
        return key
    }

    func requestMika(_ body:Data?, profile:String) async throws -> (Int,Data) {
        try Task.checkCancellation()
        let target=endpoint.deletingLastPathComponent().appendingPathComponent("mika")
        let url=body == nil ? target.appendingPathComponent("usage") : target
        let initial=slot(profile)
        let result:(Int,Data)
        if let initial {
            // A revoked or unavailable linked account never becomes a guest implicitly.
            let key=try vault.read(initial)
            result=try await AccountTransport.shared.mika(url, auth:"Bearer "+key.token, scope:nil, body:body)
        } else {
            let key=try guestKey()
            result=try await AccountTransport.shared.mika(url, auth:"NekoGuest "+key.guest,
                scope:key.scope(profile), body:body)
        }
        try Task.checkCancellation()
        guard slot(profile)==initial else {throw AccountFailure.changed}
        return result
    }

    private func status(_ profile: String) -> [String:Any] {
        // A damaged base must block reconciliation, but the owner can still
        // reveal the recovery key, unlink or erase the account.
        let id = slot(profile)
        let copy = try? id.flatMap(vault.load)
        return ["ok":true, "linked":id != nil, "revision":copy?.revision ?? 0, "updated":copy?.updated ?? 0]
    }

    func handle(_ object: [String:Any], profile: String, current: @MainActor () -> Bool) async -> [String:Any] {
        guard current() else { return AccountFailure.changed.result }
        guard operation == nil else { return AccountFailure.busy.result }
        let ticket = UUID()
        operation = ticket
        defer { if operation == ticket { operation = nil } }
        do {
            let start = slot(profile)
            func check() throws {
                guard current(), operation == ticket, slot(profile) == start else { throw AccountFailure.changed }
            }
            guard let action = object["action"] as? String else { throw AccountFailure.invalid }
            let http = AccountTransport.shared
            if action == "status" { return status(profile) }
            if action == "create" || action == "link" {
                guard start == nil else { throw AccountFailure.busy }
                let create = action == "create"
                let key = try create ? AccountKey() : AccountKey(recovery:object["key"] as? String ?? "")
                let id = try vault.store(key)
                var kept = false
                defer { if !kept { try? vault.forget(id) } }
                do {
                    let reply = try await http.send(endpoint,create ? "POST" : "GET",key)
                    try check()
                    guard let revision = reply?.revision, (0...9_007_199_254_740_990).contains(revision),
                          !create || revision == 0 else { throw AccountFailure.invalid }
                    if revision > 0 {
                        _ = try key.open(try decode(reply?.box),revision:revision)
                    } else if reply?.box != nil { throw AccountFailure.invalid }
                } catch AccountFailure.revoked { throw AccountFailure.key }
                defaults.set(id.uuidString,forKey:reference(profile))
                kept = true
                pending = nil
                return status(profile)
            }

            guard let id = start else { throw AccountFailure.missing }
            if action == "unlink" || action == "erase" {
                guard object["confirm"] as? Bool == true else { throw AccountFailure.invalid }
                if action == "erase" {
                    do {
                        let reply = try await http.send(endpoint,"DELETE",vault.read(id))
                        guard reply?.deleted == true else { throw AccountFailure.invalid }
                    } catch AccountFailure.revoked { /* Previously deleted on another device. */ }
                    try check()
                }
                try forget(profile)
                return status(profile)
            }

            let key = try vault.read(id)
            switch action {
            case "copy":
                #if os(iOS)
                UIPasteboard.general.setItems([["public.utf8-plain-text":key.recovery]],
                                             options:[.localOnly:true,.expirationDate:Date().addingTimeInterval(90)])
                #else
                let board = NSPasteboard.general
                board.clearContents()
                guard board.setString(key.recovery,forType:.string) else { throw AccountFailure.storage }
                let generation = board.changeCount
                Task { @MainActor in
                    do { try await Task.sleep(for:.seconds(90)) } catch { return }
                    if generation == board.changeCount { board.clearContents() }
                }
                #endif
                return status(profile)
            case "reveal":
                var result = status(profile)
                result["key"] = key.recovery
                return result
            case "pull":
                pending = nil
                let copy = try vault.load(id)
                let etag = copy?.local == true ? nil : copy?.revision
                let reply = try await http.send(endpoint,"GET",key,revision:etag)
                try check()
                let revision = reply?.revision ?? (reply == nil ? etag : nil)
                guard let revision, ((copy?.revision ?? 0)...9_007_199_254_740_990).contains(revision)
                else { throw AccountFailure.invalid }
                let base = try copy.map { try key.open($0.data, revision:$0.revision, local:$0.local) }
                let box: Data?
                let remote: [String:Any]?
                if reply == nil || (revision == etag && copy != nil) {
                    if let reply, try decode(reply.box) != copy?.data { throw AccountFailure.invalid }
                    box = copy?.data
                    remote = base
                } else if revision == 0 {
                    guard reply?.box == nil else { throw AccountFailure.invalid }
                    box = nil
                    remote = nil
                } else {
                    let data = try decode(reply?.box)
                    box = data
                    remote = try key.open(data,revision:revision)
                }
                pending = Pending(slot:id,revision:revision,box:box)
                return ["ok":true,"linked":true,"revision":revision,"updated":copy?.updated ?? 0,
                        "base":base as Any? ?? NSNull(),"remote":remote as Any? ?? NSNull(),
                        "unchanged":reply == nil || revision == 0 || revision == etag]
            case "push", "accept":
                guard let candidate = pending, candidate.slot == id,
                      let revision = object["revision"] as? Int, candidate.revision == revision else {
                    throw AccountFailure.conflict
                }
                if action == "push" {
                    guard let snapshot = object["data"] as? [String:Any] else { throw AccountFailure.invalid }
                    let data = try key.seal(snapshot,revision:revision+1)
                    pending = nil
                    let reply = try await http.send(endpoint,"PUT",key,revision:revision,box:data)
                    try check()
                    guard reply?.revision == revision+1 else { throw AccountFailure.invalid }
                    pending = Pending(slot:id,revision:revision+1,box:data)
                    return ["ok":true,"linked":true,"revision":revision+1,"updated":Int(Date().timeIntervalSince1970*1000)]
                }
                // JS only accepts after applying the three-way merge and persisting
                // local state. A paused history uses a redacted, local-only base.
                if revision > 0 {
                    let local = object["data"] != nil
                    let data: Data
                    if let snapshot = object["data"] as? [String:Any] {
                        data = try key.seal(snapshot,revision:revision,local:true)
                    } else if !local, let packet = candidate.box {
                        data = packet
                    } else { throw AccountFailure.invalid }
                    try vault.save(.init(revision:revision,data:data,updated:Int(Date().timeIntervalSince1970*1000),
                                         local:local),to:id)
                }
                pending = nil
                return status(profile)
            default: throw AccountFailure.invalid
            }
        } catch let error as AccountFailure { return error.result }
        catch { return AccountFailure.offline.result }
    }

    private func decode(_ base64: String?) throws -> Data {
        guard let base64, base64.utf8.count <= 1_500_000,
              let data = Data(base64Encoded:base64) else { throw AccountFailure.invalid }
        return data
    }
}
