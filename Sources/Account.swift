import Foundation
import CryptoKit
import Security
import LocalAuthentication
#if os(iOS)
import UIKit
#else
import AppKit
#endif

enum AccountFailure: String, LocalizedError {
    case changed, busy, missing, key, locked, storage, invalid, conflict, offline, rate, limit, revoked

    case choose, duplicate, full, name, mapped, household, pairExpired, pairMismatch

    var errorDescription: String? {
        switch self {
        case .pairExpired: return NekoLanguage.isEnglish ? "This device code is unavailable. Start again on the new device." : "Este código de dispositivo ya no está disponible. Inicia de nuevo en el dispositivo nuevo."
        case .pairMismatch: return NekoLanguage.isEnglish ? "The numbers didn't match. Pairing was cancelled." : "Los números no coinciden. Se canceló la vinculación."
        case .choose: return NekoLanguage.isEnglish ? "Choose whose profile to link." : "Elige el perfil que quieres vincular."
        case .duplicate: return NekoLanguage.text("Another profile already has this name.")
        case .full: return NekoLanguage.text("You can have up to eight profiles.")
        case .name: return NekoLanguage.text("Enter a visible name of up to 24 characters.")
        case .mapped: return NekoLanguage.isEnglish ? "That profile is already linked on this device." : "Ese perfil ya está vinculado en este dispositivo."
        case .household: return NekoLanguage.isEnglish ? "Confirm that you want to delete the account for all profiles." : "Confirma que quieres eliminar la cuenta de todos los perfiles."
        case .changed: return NekoLanguage.text("Your session changed. Reopen your profile.")
        case .busy: return NekoLanguage.text("Sync is already in progress. Please wait.")
        case .missing: return NekoLanguage.text("Link this profile first.")
        case .key: return NekoLanguage.text("Check your recovery key and copy every character.")
        case .locked: return NekoLanguage.isEnglish ? "Unlock Neko in Keychain to continue. Your local library is safe." : "Desbloquea Neko en el llavero para continuar. Tu biblioteca local está a salvo."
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

// The recovery key never goes to the server in plaintext. Server authentication,
// snapshot encryption and trusted-device transfers use separate key material.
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

    // Every use of the account secret has a disjoint HKDF context. The main
    // profile keeps its original data key and wire format across an upgrade.
    var family: String { opaque("household/local-account") }
    func opaque(_ use: String) -> String { derive(use).withUnsafeBytes { Self.encode(Data($0)) } }
    func profileHeader(_ memberID: String) -> String? {
        memberID == "main" ? nil : opaque("household/profile/"+memberID)
    }
    func library(_ memberID: String) throws -> AccountKey {
        if memberID == "main" { return self }
        return try AccountKey(secret:derive("household/library/"+memberID).withUnsafeBytes { Data($0) })
    }
    func address(_ memberID: String) -> String { opaque("household/duo/address/"+memberID) }
    func duo(_ memberID: String) -> DuoCredentials {
        DuoCredentials(bearer:token, memberID:memberID, address:address(memberID), key:derive("household/duo/invites"),
                       agreement:derive("social/keys/"+memberID))
    }

    func sealDirectory(_ directory: Household, revision: Int) throws -> Data {
        let plain = try JSONEncoder().encode(directory.members.map(\.forStorage))
        guard plain.count <= 32_768, let data = try AES.GCM.seal(plain, using:derive("household/directory"),
            authenticating:Data("Neko.directory.v1.\(revision)".utf8)).combined else { throw AccountFailure.invalid }
        return data
    }

    func openDirectory(_ data: Data, revision: Int) throws -> Household {
        guard data.count <= 32_796, let box = try? AES.GCM.SealedBox(combined:data),
              let plain = try? AES.GCM.open(box, using:derive("household/directory"),
                authenticating:Data("Neko.directory.v1.\(revision)".utf8)),
              let members = try? JSONDecoder().decode([Household.Member].self,from:plain)
        else { throw AccountFailure.invalid }
        return try Household(revision:revision, members:members.map(\.forDisplay))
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

// This capability stays in the native process. It does not expose the recovery
// secret or the encryption keys for the directory, libraries, or player stream.
struct DuoCredentials: Sendable {
    let bearer: String
    let memberID: String
    let address: String
    fileprivate let key: SymmetricKey
    let agreement: SymmetricKey
    private static let context = Data("Neko.duo.invite.v1".utf8)

    func seal(_ plain: Data) throws -> Data {
        guard !plain.isEmpty, plain.count <= 16_384,
              let packet = try AES.GCM.seal(plain,using:key,authenticating:Self.context).combined
        else { throw AccountFailure.invalid }
        return packet
    }

    func open(_ box: Data) throws -> Data {
        guard (29...16_412).contains(box.count), let packet = try? AES.GCM.SealedBox(combined:box),
              let data = try? AES.GCM.open(packet,using:key,authenticating:Self.context)
        else { throw AccountFailure.invalid }
        return data
    }
}

private struct Household {
    struct Member: Codable, AvatarRecord {
        let id: String
        let name: String
        var avatar: Int
        var extendedAvatar: Int?
        let color: Int

        init(id: String, request: [String:Any]) throws {
            guard let identity=request["identity"] as? [String:Any],
                  let raw=(request["name"] ?? identity["name"]) as? String,
                  let avatar=ProfileAppearance.index(identity["avatar"]), let color=ProfileAppearance.index(identity["color"]),
                  raw.utf8.count<=1024, raw.rangeOfCharacter(from:.controlCharacters) == nil
            else {throw AccountFailure.invalid}
            self.id=id
            name=raw.precomposedStringWithCanonicalMapping.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ")
            self.avatar=avatar
            self.color=color
            guard valid else{throw AccountFailure.name}
        }

        var valid: Bool {
            (id=="main" || UUID(uuidString:id)?.uuidString.lowercased()==id) &&
            ProfileAppearance.accepts(avatar:avatar, color:color) && (1...24).contains(name.count) &&
            name.utf8.count<=1024 && name.rangeOfCharacter(from:.controlCharacters)==nil &&
            name.split(whereSeparator:{$0.isWhitespace}).joined(separator:" ")==name &&
            name.unicodeScalars.contains{!$0.properties.isDefaultIgnorableCodePoint && !$0.properties.isWhitespace &&
                !CharacterSet.nonBaseCharacters.contains($0)}
        }
        var normalized: String {
            let folded=name.folding(options:[.caseInsensitive,.widthInsensitive],locale:Locale(identifier:"en_US_POSIX"))
            return String(folded.unicodeScalars.filter{!$0.properties.isDefaultIgnorableCodePoint})
        }
    }

    var revision: Int
    var members: [Member]
    init(revision: Int, members: [Member]) throws {
        guard (1...9_007_199_254_740_990).contains(revision), members.first?.id=="main",
              members.count<=8, members.allSatisfy({$0.valid}),
              Set(members.map(\.id)).count==members.count,
              Set(members.map(\.normalized)).count==members.count else{throw AccountFailure.invalid}
        self.revision=revision
        self.members=members
    }
}

@MainActor private final class AccountVault: NSObject {
    let service: String
    let directory: URL
    private(set) var blocked = Set<UUID>()
    private var grant: (id: UUID, key: AccountKey, until: ContinuousClock.Instant)?
    private var expiry: Task<Void, Never>?
    private var generation = UUID()
    private var authorizing = false
    var onExpiry: (() -> Void)?

    init(service: String, directory: URL) {
        self.service = service
        self.directory = directory
        super.init()
        #if os(macOS)
        for name in [NSWorkspace.willSleepNotification, NSWorkspace.sessionDidResignActiveNotification] {
            NSWorkspace.shared.notificationCenter.addObserver(self, selector:#selector(expire), name:name, object:nil)
        }
        DistributedNotificationCenter.default().addObserver(self, selector:#selector(expire),
            name:Notification.Name("com.apple.screenIsLocked"), object:nil)
        #else
        NotificationCenter.default.addObserver(self, selector:#selector(expire),
            name:UIApplication.protectedDataWillBecomeUnavailableNotification, object:nil)
        #endif
    }

    @objc private nonisolated func expire(_ notification: Notification) {
        Task { @MainActor [weak self] in self?.endGrant() }
    }

    private func endGrant() {
        let active = grant != nil
        reset()
        if active { onExpiry?() }
    }

    func reset() {
        generation = UUID()
        expiry?.cancel()
        expiry = nil
        grant = nil
    }

    private nonisolated static func perform(_ operation: String, service: String, id: UUID,
                                            data: Data = Data()) -> (OSStatus, Data) {
        #if NEKO_ACCOUNT_BRIDGE
        return NekoVaultIPC.request(operation, id:id.uuidString, data:data)
        #else
        var q: [String:Any] = [kSecClass as String:kSecClassGenericPassword,
            kSecAttrSynchronizable as String:false,
            kSecAttrService as String:service, kSecAttrAccount as String:id.uuidString]
        if ["read","store","discard"].contains(operation) {
            let context = LAContext()
            context.interactionNotAllowed = true
            q[kSecUseAuthenticationContext as String] = context
        }
        switch operation {
        case "store","create":
            q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            q[kSecValueData as String] = data
            return (SecItemAdd(q as CFDictionary,nil), Data())
        case "forget","discard":
            return (SecItemDelete(q as CFDictionary), Data())
        case "read","unlock":
            q[kSecReturnData as String] = true
            q[kSecMatchLimit as String] = kSecMatchLimitOne
            var result: CFTypeRef?
            let status = SecItemCopyMatching(q as CFDictionary,&result)
            return (status, result as? Data ?? Data())
        default: return (errSecParam, Data())
        }
        #endif
    }

    private func validate(_ status: OSStatus, id: UUID? = nil) throws {
        guard status != errSecSuccess else { return }
        if [errSecInteractionNotAllowed, errSecAuthFailed, errSecUserCanceled, errSecInteractionRequired].contains(status) {
            if let id { blocked.insert(id) }
            throw AccountFailure.locked
        }
        throw AccountFailure.storage
    }

    // A fresh reference prevents silent relinking after a device reset.
    func store(_ key: AccountKey) throws -> UUID {
        guard !authorizing else { throw AccountFailure.busy }
        let id = UUID()
        try validate(Self.perform("store", service:service, id:id, data:key.secret).0)
        return id
    }

    func read(_ id: UUID) throws -> AccountKey {
        if let grant, grant.id == id, grant.until > .now { return grant.key }
        guard !blocked.contains(id) else { throw AccountFailure.locked }
        guard !authorizing else { throw AccountFailure.busy }
        let (status, data) = Self.perform("read", service:service, id:id)
        try validate(status, id:id)
        return try AccountKey(secret:data)
    }

    // Only an explicit user action may initiate an interactive read. The sheet
    // can stay up while the active profile changes or the Mac goes to sleep.
    func unlock(_ id: UUID, family: String?, creating: AccountKey? = nil, check: () throws -> Void) async throws {
        guard !authorizing else { throw AccountFailure.busy }
        authorizing = true
        let stamp = generation, namespace = service
        let (status, bytes) = await Task.detached {
            Self.perform(creating == nil ? "unlock" : "create", service:namespace, id:id,
                         data:creating?.secret ?? Data())
        }.value
        authorizing = false
        do {
            try check()
            guard stamp == generation else { throw AccountFailure.changed }
        } catch {
            if creating != nil && status == errSecSuccess { try? forget(id, silent:true) }
            throw error
        }
        try validate(status, id:creating == nil ? id : nil)
        let key = try creating ?? AccountKey(secret:bytes)
        guard family == nil || family == key.family else { throw AccountFailure.storage }
        blocked.remove(id)
        // Bound an Allow Once grant to this reference and one short session.
        reset()
        grant = (id, key, .now.advanced(by:.seconds(300)))
        expiry = Task { [weak self] in
            do { try await Task.sleep(for:.seconds(300)) } catch { return }
            self?.endGrant()
        }
    }

    func forget(_ id: UUID, silent: Bool = false) throws {
        guard !authorizing else { throw AccountFailure.busy }
        let status = Self.perform(silent ? "discard" : "forget", service:service, id:id).0
        if status != errSecItemNotFound { try validate(status) }
        if grant?.id == id { reset() }
        blocked.remove(id)
        let url = file(id)
        if FileManager.default.fileExists(atPath:url.path) {
            do { try FileManager.default.removeItem(at:url) } catch { throw AccountFailure.storage }
        }
    }

    // A confirmed local reset has already detached this slot. A locked item
    // must not keep the old synchronization baseline or a session grant alive.
    func retire(_ id: UUID, interactive: Bool) throws {
        if grant?.id == id { reset() }
        blocked.remove(id)
        let url = file(id)
        if FileManager.default.fileExists(atPath:url.path) {
            try FileManager.default.removeItem(at:url)
        }
        try forget(id, silent:!interactive)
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

    func mika(_ url:URL, auth:String, scope:String?, body:Data?, goalVersion:String?) async throws -> (Int,Data) {
        var request=URLRequest(url:url, timeoutInterval:24)
        request.httpMethod=body == nil ? "GET":"POST"
        request.setValue(auth,forHTTPHeaderField:"Authorization")
        request.setValue(scope,forHTTPHeaderField:"X-Neko-Scope")
        request.setValue(goalVersion,forHTTPHeaderField:"X-Neko-Goal")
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

    struct PairReply: Decodable {
        let state: String
        let expiresAt: Int?
        let commit: String?
        let publicKey: String?
        let box: String?
    }

    func pair(_ endpoint: URL, _ fields: [String:String], bearer: String?) async throws -> PairReply {
        let url=endpoint.deletingLastPathComponent().appendingPathComponent("pair")
        var request=URLRequest(url:url)
        request.httpMethod="POST"
        request.setValue("application/json", forHTTPHeaderField:"Content-Type")
        request.setValue("no-store", forHTTPHeaderField:"Cache-Control")
        if let bearer {request.setValue("Bearer "+bearer,forHTTPHeaderField:"Authorization")}
        request.httpBody=try JSONEncoder().encode(fields)
        let (stream,response)=try await session.bytes(for:request,delegate:self)
        defer {stream.task.cancel()}
        guard let reply=response as? HTTPURLResponse,reply.url==url,reply.mimeType=="application/json",
              reply.expectedContentLength<=1024 else {throw AccountFailure.invalid}
        switch reply.statusCode {
        case 200:break
        case 401:throw AccountFailure.revoked
        case 409,410:throw AccountFailure.pairExpired
        case 429:throw AccountFailure.rate
        case 400:throw AccountFailure.invalid
        default:throw AccountFailure.offline
        }
        var data=Data()
        for try await byte in stream {
            guard data.count<1024 else{throw AccountFailure.invalid}
            data.append(byte)
        }
        guard let value=try? JSONDecoder().decode(PairReply.self,from:data) else{throw AccountFailure.invalid}
        return value
    }

    func send(_ endpoint: URL, _ method: String, _ key: AccountKey, revision: Int? = nil,
              box: Data? = nil, scope: String? = nil, eraseAll: Bool = false) async throws -> Reply? {
        var request = URLRequest(url:endpoint)
        request.httpMethod = method
        request.setValue("Bearer " + key.token,forHTTPHeaderField:"Authorization")
        request.setValue(scope,forHTTPHeaderField:"X-Neko-Profile")
        if method == "DELETE" && eraseAll { request.setValue("all",forHTTPHeaderField:"X-Neko-Household") }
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
        // An older service can ignore unknown headers. Require an echo on
        // scoped reads before any write to avoid replacing a legacy library.
        if let scope, [200,201,304].contains(http.statusCode),
           http.value(forHTTPHeaderField:"X-Neko-Profile") != scope { throw AccountFailure.invalid }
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

// Session keys live only for a single pairing. Both peers commit before
// revealing their public keys. The short code only locates the relay object.
// The six verification digits and the wrapping key use distinct HKDF labels.
@MainActor private final class DevicePairing {
    private static let alphabet=Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
    private static let domain="Neko.pair.v1/"
    let profile:String
    let slot:UUID?
    let code:String
    let bearer:String?
    var owner:Bool {slot != nil}
    let deadline=ContinuousClock.now.advanced(by:.seconds(300))
    var expiresAt=0
    var peerCommit:String?
    var proof:Proof?
    var received:AccountKey?
    var choices=Set<String>()
    var opened=false
    private let ticket=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0).base64EncodedString()}
    private let key=Curve25519.KeyAgreement.PrivateKey()
    var publicKey:String {key.publicKey.rawRepresentation.base64EncodedString()}

    struct Proof {
        let peer:String
        let digits:String
        let context:Data
        let wrapping:SymmetricKey

        func wrap(_ key:AccountKey)throws->String {
            guard let box=try AES.GCM.seal(key.secret,using:wrapping,authenticating:context).combined,
                  box.count==60 else{throw AccountFailure.invalid}
            return box.base64EncodedString()
        }
        func unwrap(_ text:String?)throws->AccountKey {
            guard let text,let bytes=Data(base64Encoded:text),bytes.count==60,
                  let box=try? AES.GCM.SealedBox(combined:bytes),
                  let secret=try? AES.GCM.open(box,using:wrapping,authenticating:context),secret.count==32
            else{throw AccountFailure.pairMismatch}
            return try AccountKey(secret:secret)
        }
    }

    init(profile:String,slot:UUID?,bearer:String?,input:String?)throws{
        self.profile=profile
        self.slot=slot
        self.bearer=bearer
        if slot != nil{
            guard let input,input.utf8.count<=24,input.utf8.allSatisfy({$0<128})else{throw AccountFailure.pairExpired}
            let code=input.uppercased().filter{$0 != "-" && $0 != " "}
            guard code.count==8,code.allSatisfy({Self.alphabet.contains($0)})else{throw AccountFailure.pairExpired}
            self.code=code
        }else{
            var rng=SystemRandomNumberGenerator()
            code=String((0..<8).map{_ in Self.alphabet[Int.random(in:Self.alphabet.indices,using:&rng)]})
        }
    }

    private func commitment(_ data:String,owner:Bool)->String {
        let text=Self.domain+(owner ? "owner":"device")+"/"+code+"/"+data
        return Data(SHA256.hash(data:Data(text.utf8))).base64EncodedString()
    }
    func request(_ op:String,box:String?=nil)->[String:String] {
        var fields=["op":op,"code":code,"ticket":ticket]
        if op=="start" || op=="join"{fields["commit"]=commitment(publicKey,owner:owner)}
        if op=="open"{fields["publicKey"]=publicKey}
        if let box{fields["box"]=box}
        return fields
    }

    func verify(_ reply:AccountTransport.PairReply)throws{
        guard let peer=reply.publicKey,peer != publicKey,let raw=Data(base64Encoded:peer),
              raw.count==32,raw.base64EncodedString()==peer,
              let digest=reply.commit,digest==commitment(peer,owner:!owner),
              peerCommit==nil || peerCommit==digest,proof==nil || proof?.peer==peer
        else{throw AccountFailure.pairMismatch}
        if proof != nil{return}
        let keys=owner ? [peer,publicKey]:[publicKey,peer]
        let context=Data((Self.domain+code+"/"+keys.joined(separator:"/")).utf8)
        guard let other=try? Curve25519.KeyAgreement.PublicKey(rawRepresentation:raw),
              let shared=try? key.sharedSecretFromKeyAgreement(with:other) else{throw AccountFailure.pairMismatch}
        func derive(_ label:String)->SymmetricKey{
            shared.hkdfDerivedSymmetricKey(using:SHA256.self,salt:context,sharedInfo:Data((Self.domain+label).utf8),outputByteCount:32)
        }
        let value=derive("verification").withUnsafeBytes {bytes in
            bytes.prefix(4).reduce(UInt32(0)){($0 << 8) | UInt32($1)}
        }
        let digits=String(("000000"+String(value%1_000_000)).suffix(6))
        proof=Proof(peer:peer,digits:digits,context:context,wrapping:derive("wrap"))
        peerCommit=digest
    }
    func status(_ state:String)->[String:Any] {
        var row:[String:Any]=["ok":true,"pairState":state,"expiresAt":expiresAt]
        if state=="waiting" && !owner{row["code"]=code}
        if state=="checking"{row["digits"]=proof?.digits}
        return row
    }
}

@MainActor final class NekoAccount {
    private let endpoint: URL
    private let vault: AccountVault
    var onAccessExpired: (() -> Void)? {
        get { vault.onExpiry }
        set { vault.onExpiry = newValue }
    }
    private let defaults: UserDefaults
    private var operation: UUID?
    private var pairing: DevicePairing?
    private var pairExpiry: Task<Void,Never>?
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

    @discardableResult private func discardPair(cancel:Bool=true)->Task<Void,Never>? {
        pairExpiry?.cancel()
        pairExpiry=nil
        guard let session=pairing else{return nil}
        pairing=nil
        guard cancel else{return nil}
        let body=session.request("cancel"),token=session.bearer,url=endpoint
        return Task {
            _=try? await AccountTransport.shared.pair(url,body,bearer:token)
        }
    }

    private func pairAction(_ action:String,object:[String:Any],profile:String,start:Link?,
                            check:@MainActor () throws->Void)async throws->[String:Any] {
        let session:DevicePairing
        let beginning=action=="pairStart" || action=="pairJoin"
        if beginning {
            guard (action=="pairJoin") == (start != nil) else {
                throw start==nil ? AccountFailure.missing:AccountFailure.busy
            }
            let token=try start.map{try read($0).token}
            session=try DevicePairing(profile:profile,slot:start?.slot,bearer:token,input:object["code"] as? String)
            discardPair()
            pairing=session
            pairExpiry=Task { [weak self,weak session] in
                do{try await Task.sleep(for:.seconds(300))}catch{return}
                if let self,let session,self.pairing===session {self.discardPair(cancel:false)}
            }
        }else{
            guard let active=pairing,active.profile==profile,active.slot==start?.slot else{throw AccountFailure.pairExpired}
            session=active
        }
        func live()throws {
            try check()
            guard self.pairing===session,ContinuousClock.now<session.deadline else{throw AccountFailure.pairExpired}
        }
        func call(_ op:String,box:String?=nil)async throws->AccountTransport.PairReply {
            try live()
            let reply=try await AccountTransport.shared.pair(endpoint,session.request(op,box:box),bearer:session.bearer)
            try live()
            return reply
        }
        do{
            if beginning {
                let first=try await call(session.owner ? "join":"start")
                guard first.state=="waiting",let expiry=first.expiresAt,expiry>0 else{throw AccountFailure.invalid}
                session.expiresAt=expiry
                if session.owner {
                    guard let digest=first.commit,Data(base64Encoded:digest)?.count==32 else{throw AccountFailure.invalid}
                    session.peerCommit=digest
                    let opened=try await call("open")
                    guard opened.state=="waiting" || opened.state=="checking" else{throw AccountFailure.invalid}
                    session.opened=true
                }
                return session.status("waiting")
            }
            try live()
            if action=="pairApprove"{
                guard let start,let proof=session.proof,session.owner,session.opened,
                      object["confirm"] as? Bool==true,object["digits"] as? String==proof.digits
                else{throw AccountFailure.pairMismatch}
                let key=try read(start)
                var directory=try await roster(key)
                try live()
                // Upgrade a pre-household account only after explicit approval.
                if directory==nil,start.family==nil,start.memberID=="main"{
                    let first=try Household.Member(id:"main",request:object)
                    directory=try await writeRoster([first],revision:0,key:key)
                    try live()
                }
                guard directory?.members.contains(where:{$0.id==start.memberID})==true else{throw AccountFailure.revoked}
                let result=try await call("approve",box:proof.wrap(key))
                guard result.state=="approved" else{throw AccountFailure.invalid}
                if start.family==nil {bind(profile,slot:start.slot,key:key,memberID:start.memberID)}
                discardPair(cancel:false)
                return session.status("approved")
            }
            if action=="pairSelect" {
                guard !session.owner,let key=session.received,let member=object["memberID"] as? String,
                      session.choices.contains(member) else{throw AccountFailure.choose}
                let result=try await householdAction("selectMember",object:["memberID":member],profile:profile,
                                                     start:nil,approvedKey:key,check:live)
                discardPair(cancel:false)
                return result
            }
            if session.received==nil {
                let reply=try await call("poll")
                switch reply.state{
                case "waiting":return session.status("waiting")
                case "checking":
                    try session.verify(reply)
                    if !session.opened{
                        // Reveal only after pinning and validating the other public key.
                        let opened=try await call("open")
                        guard opened.state=="checking" else{throw AccountFailure.invalid}
                        try session.verify(opened)
                        session.opened=true
                    }
                    return session.status("checking")
                case "approved":
                    guard !session.owner,session.opened,let proof=session.proof else{throw AccountFailure.invalid}
                    session.received=try proof.unwrap(reply.box)
                default:throw AccountFailure.invalid
                }
            }
            guard let key=session.received,let directory=try await roster(key) else{throw AccountFailure.invalid}
            try live()
            session.choices=Set(directory.members.map(\.id))
            let info=directoryResult(directory,key:key,profile:profile)
            var result=session.status("choose")
            result["members"]=info["members"]
            return result
        }catch{
            let kind=error as? AccountFailure
            let retryable = !beginning && (kind == .choose || kind == .mapped || kind == .rate ||
                kind == .offline || error is URLError || kind == .storage)
            if pairing===session && !retryable {await discardPair()?.value}
            throw error
        }
    }

    private func reference(_ profile: String) -> String { "profile."+profile+".account.v1" }

    // Keep only the random identifiers needed to clean up disconnected keys.
    // Stage these before committing the directory so a failed deletion never
    // leaves half a household linked. No server mutation belongs in this path.
    private let retiredSlots = "account.retiredSlots.v1"
    private var retired: Set<UUID> {
        get { Set((defaults.stringArray(forKey:retiredSlots) ?? []).compactMap(UUID.init(uuidString:))) }
        set {
            if newValue.isEmpty { defaults.removeObject(forKey:retiredSlots) }
            else { defaults.set(newValue.map(\.uuidString).sorted(), forKey:retiredSlots) }
        }
    }

    func prepareLocalRemoval(_ ids: [String], wholeDevice: Bool) throws {
        guard operation == nil else { throw AccountFailure.busy }
        var slots = Set(links.compactMap { wholeDevice || ids.contains($0.profile) ? $0.link.slot : nil })
        if let guestSlot { slots.remove(guestSlot) }
        if !slots.isEmpty { retired.formUnion(slots) }
        if let pairing, wholeDevice || ids.contains(pairing.profile) { _ = discardPair() }
        if let pending, slots.contains(pending.slot) { self.pending = nil }
    }

    func cleanDetachedKeys(interactive: Bool = false) {
        var slots = retired
        guard !slots.isEmpty else { return }
        // Re-check every live binding, including other profiles sharing a slot,
        // before touching a Keychain item after a partial write or restart.
        slots.subtract(links.map { $0.link.slot })
        if let guestSlot { slots.remove(guestSlot) }
        for slot in slots.sorted(by: { $0.uuidString < $1.uuidString }) {
            do {
                try vault.retire(slot,interactive:interactive)
                slots.remove(slot)
            } catch {
                if interactive { break }
            }
        }
        retired = slots
    }

    // Each local profile has its own Keychain reference and sync base, even
    // when it belongs to the same account. Preserve old UUID-only references.
    private struct Link: Equatable {
        let slot: UUID
        let memberID: String
        let family: String?
    }

    private func binding(_ profile: String) -> Link? {
        let ref = reference(profile)
        if let raw = defaults.string(forKey:ref), let id = UUID(uuidString:raw) {
            return Link(slot:id,memberID:"main",family:nil)
        }
        guard let info = defaults.dictionary(forKey:ref) as? [String:String],
              let raw = info["slot"], let id = UUID(uuidString:raw),
              let family = info["family"], family.utf8.count == 43,
              let member = info["memberID"],
              member == "main" || UUID(uuidString:member)?.uuidString.lowercased() == member else { return nil }
        return Link(slot:id,memberID:member,family:family)
    }

    private func slot(_ profile: String) -> UUID? { binding(profile)?.slot }

    private func bind(_ profile: String, slot: UUID, key: AccountKey, memberID: String) {
        defaults.set(["slot":slot.uuidString,"family":key.family,"memberID":memberID],forKey:reference(profile))
    }

    private func read(_ link: Link) throws -> AccountKey {
        let key = try vault.read(link.slot)
        guard link.family == nil || link.family == key.family else { throw AccountFailure.storage }
        return key
    }

    private var links: [(profile:String,link:Link)] {
        let prefix = "profile.", suffix = ".account.v1"
        return defaults.dictionaryRepresentation().keys.sorted().compactMap { ref in
            guard ref.hasPrefix(prefix), ref.hasSuffix(suffix) else { return nil }
            let profile = String(ref.dropFirst(prefix.count).dropLast(suffix.count))
            guard !profile.isEmpty, let link = binding(profile) else { return nil }
            return (profile,link)
        }
    }

    private func localMembers(_ key: AccountKey) -> [(profile:String,link:Link)] {
        let family = key.family
        return links.filter { item in
            if let tag = item.link.family { return family == tag }
            // A restored legacy profile can point to an item that never left
            // the original device. It cannot authenticate this household.
            return (try? read(item.link))?.family == family
        }
    }

    func duoCredentials(profile: String) throws -> DuoCredentials? {
        guard let link = binding(profile) else { return nil }
        return try read(link).duo(link.memberID)
    }

    func reset() {
        vault.reset()
        _=discardPair()
        pending = nil
        operation = nil
    }

    func forget(_ profile: String) throws {
        if pairing?.profile==profile {_=discardPair()}
        guard let id = slot(profile) else { return }
        try vault.forget(id)
        if pending?.slot == id { pending = nil }
        defaults.removeObject(forKey:reference(profile))
    }

    private let guestReference = "mika.installation.v1"
    private var guestCreationLocked = false

    private var guestSlot: UUID? { defaults.string(forKey:guestReference).flatMap(UUID.init(uuidString:)) }

    func locked(profile: String) -> Bool {
        if let id = slot(profile) { return vault.blocked.contains(id) }
        if let id = guestSlot { return vault.blocked.contains(id) }
        return guestCreationLocked
    }

    private func guestKey() throws -> AccountKey {
        if let id = guestSlot { return try vault.read(id) }
        guard defaults.object(forKey:guestReference) == nil else { throw AccountFailure.storage }
        guard !guestCreationLocked else { throw AccountFailure.locked }
        let key = AccountKey()
        do {
            let id = try vault.store(key)
            defaults.set(id.uuidString, forKey:guestReference)
            return key
        } catch AccountFailure.locked {
            guestCreationLocked = true
            throw AccountFailure.locked
        }
    }

    func requestMika(_ body:Data?, profile:String,goalVersion:String?=nil) async throws -> (Int,Data) {
        try Task.checkCancellation()
        let target=endpoint.deletingLastPathComponent().appendingPathComponent("mika")
        let url=body == nil ? target.appendingPathComponent("usage") : target
        let initial=binding(profile)
        guard initial != nil || defaults.object(forKey:reference(profile)) == nil else { throw AccountFailure.storage }
        let result:(Int,Data)
        if let initial {
            // A revoked or unavailable linked account never becomes a guest implicitly.
            let key=try read(initial)
            result=try await AccountTransport.shared.mika(url, auth:"Bearer "+key.token, scope:key.scope(initial.memberID), body:body,goalVersion:goalVersion)
        } else {
            let key=try guestKey()
            result=try await AccountTransport.shared.mika(url, auth:"NekoGuest "+key.guest,
                scope:key.scope(profile), body:body,goalVersion:goalVersion)
        }
        try Task.checkCancellation()
        guard binding(profile)==initial else {throw AccountFailure.changed}
        return result
    }

    private func status(_ profile: String) -> [String:Any] {
        // A damaged base must block reconciliation, but the owner can still
        // reveal the recovery key, unlink or erase the account.
        let link = binding(profile)
        let copy = try? link.flatMap { try vault.load($0.slot) }
        var families = Set<String>()
        let sources: [String] = links.sorted { $0.link.memberID == "main" && $1.link.memberID != "main" }
            .compactMap { item in
                guard let tag = item.link.family, families.insert(tag).inserted else { return nil }
                return item.profile
            }
        var result: [String:Any] = ["ok":true, "linked":link != nil, "locked":locked(profile:profile), "revision":copy?.revision ?? 0,
            "updated":copy?.updated ?? 0,"household":link?.family != nil,"sources":sources]
        if !retired.isEmpty { result["cleanupPending"] = true }
        if let link { result["memberID"] = link.memberID }
        return result
    }

    private func roster(_ key: AccountKey) async throws -> Household? {
        let reply = try await AccountTransport.shared.send(endpoint,"GET",key,scope:"directory")
        guard let revision = reply?.revision else { throw AccountFailure.invalid }
        if revision == 0 && reply?.box == nil { return nil }
        return try key.openDirectory(decode(reply?.box),revision:revision)
    }

    private func writeRoster(_ members: [Household.Member], revision: Int, key: AccountKey) async throws -> Household {
        guard members.count <= 8 else { throw AccountFailure.full }
        guard Set(members.map(\.normalized)).count == members.count else { throw AccountFailure.duplicate }
        let next = try Household(revision:revision+1,members:members)
        let data = try key.sealDirectory(next,revision:next.revision)
        let reply = try await AccountTransport.shared.send(endpoint,"PUT",key,revision:revision,
                                                           box:data,scope:"directory")
        guard reply?.revision == next.revision else { throw AccountFailure.invalid }
        return next
    }

    // Cache the name of this member alongside its local profile so the
    // invitation is recognizable even when its local alias is different.
    func householdName(profile: String) -> String? {
        guard binding(profile)?.family != nil,
              let name = defaults.dictionary(forKey:reference(profile))?["name"] as? String,
              (1...24).contains(name.count), name.utf8.count <= 1024,
              name.rangeOfCharacter(from:.controlCharacters) == nil else { return nil }
        return name
    }

    private func refreshNames(_ directory: Household, for links: [(profile:String,link:Link)]) {
        for item in links {
            let ref = reference(item.profile)
            guard let member = directory.members.first(where:{$0.id == item.link.memberID}),
                  var info = defaults.dictionary(forKey:ref) as? [String:String],
                  info["name"] != member.name else { continue }
            info["name"] = member.name
            defaults.set(info,forKey:ref)
        }
    }

    private func directoryResult(_ directory: Household?, key: AccountKey, profile: String) -> [String:Any] {
        var result = status(profile)
        let mapped = localMembers(key)
        if let directory { refreshNames(directory,for:mapped) }
        let members = (directory?.members ?? []).map { member in
            var row: [String:Any] = ["id":member.id,"name":member.name,"avatar":member.avatar,
                                      "color":member.color,"address":key.address(member.id)]
            row["localProfileID"] = mapped.first { $0.link.memberID == member.id }?.profile
            return row
        }
        result["members"] = members
        result["household"] = directory != nil
        result["rosterRevision"] = directory?.revision ?? 0
        if let link = binding(profile) {
            result["member"] = members.first { $0["id"] as? String == link.memberID }
        }
        return result
    }

    private func verifyLibrary(_ key: AccountKey, memberID: String) async throws {
        let reply = try await AccountTransport.shared.send(endpoint,"GET",key,scope:key.profileHeader(memberID))
        guard let revision = reply?.revision, (0...9_007_199_254_740_990).contains(revision)
        else { throw AccountFailure.invalid }
        if revision > 0 {
            _ = try key.library(memberID).open(decode(reply?.box),revision:revision)
        } else if reply?.box != nil { throw AccountFailure.invalid }
    }

    private func join(_ object: [String:Any], profile: String, create: Bool,
                      check: @MainActor () throws -> Void) async throws -> [String:Any] {
        let key = try create ? AccountKey() : AccountKey(recovery:object["key"] as? String ?? "")
        let first = try create && object["identity"] != nil ? Household.Member(id:"main",request:object) : nil
        let id = try vault.store(key)
        var kept = false, posted = false
        defer { if !kept { try? vault.forget(id, silent:true) } }
        do {
            if create {
                let reply = try await AccountTransport.shared.send(endpoint,"POST",key)
                guard reply?.revision == 0 && reply?.box == nil else { throw AccountFailure.invalid }
                posted = true
                try check()
            }
            if !create || first != nil {
                guard try await roster(key) == nil else { throw AccountFailure.choose }
                try check()
            }
            if !create {
                guard localMembers(key).isEmpty else { throw AccountFailure.mapped }
                try await verifyLibrary(key,memberID:"main")
                try check()
            }
            var directory: Household?
            if let first {
                directory = try await writeRoster([first],revision:0,key:key)
                try check()
                bind(profile,slot:id,key:key,memberID:"main")
            } else {
                defaults.set(id.uuidString,forKey:reference(profile))
            }
            kept = true
            pending = nil
            if let directory { return directoryResult(directory,key:key,profile:profile) }
            return status(profile)
        } catch {
            if posted && !kept { _ = try? await AccountTransport.shared.send(endpoint,"DELETE",key,eraseAll:true) }
            if error as? AccountFailure == .revoked { throw AccountFailure.key }
            throw error
        }
    }

    private func householdAction(_ action: String, object: [String:Any], profile: String, start: Link?,
                                 approvedKey: AccountKey? = nil,
                                 check: @MainActor () throws -> Void) async throws -> [String:Any] {
        let attaching = action == "addMember" || action == "selectMember"
        guard !attaching || start == nil else { throw AccountFailure.busy }
        let source = object["source"] as? String
        let sourceLink = source.flatMap(binding)
        let recovery = object["key"] as? String
        let key: AccountKey
        if let approvedKey,action=="selectMember",start==nil {
            key=approvedKey
        } else if let start {
            key = try read(start)
        } else if !attaching && action != "members" {
            throw AccountFailure.missing
        } else if let recovery, !recovery.isEmpty {
            key = try AccountKey(recovery:recovery)
        } else if let sourceLink, sourceLink.family != nil {
            key = try read(sourceLink)
        } else { throw AccountFailure.missing }
        func validate() throws {
            try check()
            if let source, binding(source) != sourceLink { throw AccountFailure.changed }
        }
        var directory: Household?
        do { directory = try await roster(key) }
        catch AccountFailure.revoked where start == nil && recovery?.isEmpty == false { throw AccountFailure.key }
        try validate()
        if action == "household", directory == nil, start?.memberID == "main", start?.family == nil {
            let first = try Household.Member(id:"main",request:object)
            directory = try await writeRoster([first],revision:0,key:key)
            try validate()
        }
        guard var directory else {
            guard action == "members", start?.family == nil else { throw AccountFailure.missing }
            return directoryResult(nil,key:key,profile:profile)
        }
        if let start {
            guard let index = directory.members.firstIndex(where:{$0.id == start.memberID}) else {
                throw AccountFailure.invalid
            }
            if action == "updateMember" {
                guard object["rosterRevision"] as? Int == directory.revision else { throw AccountFailure.conflict }
                directory.members[index] = try Household.Member(id:start.memberID,request:object)
                directory = try await writeRoster(directory.members,revision:directory.revision,key:key)
                try validate()
            }
            if start.family == nil { bind(profile,slot:start.slot,key:key,memberID:start.memberID) }
        } else if attaching {
            let memberID: String
            if action == "selectMember" {
                guard let id = object["memberID"] as? String, directory.members.contains(where:{$0.id == id})
                else { throw AccountFailure.choose }
                guard !localMembers(key).contains(where:{$0.link.memberID == id}) else { throw AccountFailure.mapped }
                try await verifyLibrary(key,memberID:id)
                try validate()
                memberID = id
            } else { memberID = UUID().uuidString.lowercased() }
            let id = try vault.store(key)
            var kept = false
            defer { if !kept { try? vault.forget(id, silent:true) } }
            if action == "addMember" {
                directory.members.append(try Household.Member(id:memberID,request:object))
                directory = try await writeRoster(directory.members,revision:directory.revision,key:key)
                try validate()
            }
            bind(profile,slot:id,key:key,memberID:memberID)
            kept = true
            pending = nil
        }
        return directoryResult(directory,key:key,profile:profile)
    }

    // Import missing members only by explicit request. A newly linked profile
    // fetches its library on first selection, never overwriting a namesake.
    func importMembers(profiles: ProfileStore, memberIDs: [String]? = nil, current: @MainActor () -> Bool) async throws -> [String:Any] {
        try await addProfiles(nil,profiles:profiles,memberIDs:memberIDs,current:current)
    }

    func createMember(_ request: [String:Any], profiles: ProfileStore,
                      current: @MainActor () -> Bool) async throws -> [String:Any] {
        let new = try Household.Member(id:UUID().uuidString.lowercased(),request:["identity":request])
        return try await addProfiles(new,profiles:profiles,current:current)
    }

    private func addProfiles(_ new: Household.Member?, profiles: ProfileStore, memberIDs:[String]? = nil,
                             current: @MainActor () -> Bool) async throws -> [String:Any] {
        let profile = profiles.id
        guard current() else { throw AccountFailure.changed }
        guard operation == nil else { throw AccountFailure.busy }
        guard let start = binding(profile) else { throw AccountFailure.missing }
        let ticket = UUID()
        operation = ticket
        defer { if operation == ticket { operation = nil } }
        func validate() throws {
            guard current(), profiles.id == profile, operation == ticket, binding(profile) == start,
                  !Task.isCancelled else { throw AccountFailure.changed }
        }
        let key = try read(start)
        guard var directory = try await roster(key),
              directory.members.contains(where:{$0.id == start.memberID}) else { throw AccountFailure.missing }
        try validate()
        let mapped = Set(localMembers(key).map { $0.link.memberID })
        let missing: [Household.Member]
        if let new {
            directory = try await writeRoster(directory.members + [new],revision:directory.revision,key:key)
            try validate()
            missing = [new]
        } else {
            let selected=memberIDs ?? directory.members.map(\.id)
            guard selected.count<=8,Set(selected).count==selected.count,
                  Set(selected).isSubset(of:Set(directory.members.map(\.id))) else{throw AccountFailure.invalid}
            missing = directory.members.filter { !mapped.contains($0.id) && selected.contains($0.id) }
        }
        let added: Int
        do {
            added = try profiles.importHousehold(missing.map { ($0.name,$0.avatar,$0.color) }) { ids in
                var staged = [UUID]()
                do { for _ in ids { staged.append(try vault.store(key)) } }
                catch {
                    for id in staged { try? vault.forget(id, silent:true) }
                    throw error
                }
                for (index,local) in ids.enumerated() {
                    bind(local,slot:staged[index],key:key,memberID:missing[index].id)
                }
            }
        } catch where new != nil {
            // The directory is already committed. Report the new cloud member
            // and let the owner retry the local import instead of creating twice.
            added = 0
        }
        if start.family == nil { bind(profile,slot:start.slot,key:key,memberID:start.memberID) }
        var result = directoryResult(directory,key:key,profile:profile)
        if let new {
            result["member"] = (result["members"] as? [[String:Any]])?.first { $0["id"] as? String == new.id }
        }
        result["added"] = added
        result["skipped"] = missing.count-added
        return result
    }

    func handle(_ object: [String:Any], profile: String, current: @MainActor () -> Bool) async -> [String:Any] {
        guard current() else { return AccountFailure.changed.result }
        if object["action"] as? String=="pairCancel" {
            if pairing?.profile==profile {await discardPair()?.value}
            return ["ok":true,"pairState":"cancelled"]
        }
        guard operation == nil else { return AccountFailure.busy.result }
        let ticket = UUID()
        operation = ticket
        defer { if operation == ticket { operation = nil } }
        do {
            let start = binding(profile)
            guard start != nil || defaults.object(forKey:reference(profile)) == nil else { throw AccountFailure.storage }
            func check() throws {
                guard current(), operation == ticket, binding(profile) == start, !Task.isCancelled else {
                    throw AccountFailure.changed
                }
            }
            guard let action = object["action"] as? String else { throw AccountFailure.invalid }
            let http = AccountTransport.shared
            if action == "status" { return status(profile) }
            if action == "cleanupKeys" {
                guard object["confirm"] as? Bool == true else { throw AccountFailure.invalid }
                cleanDetachedKeys(interactive:true)
                return status(profile)
            }
            if action == "unlock" {
                if let link = start {
                    try await vault.unlock(link.slot, family:link.family, check:check)
                } else if let id = guestSlot {
                    try await vault.unlock(id, family:nil) {
                        try check()
                        guard self.guestSlot == id else { throw AccountFailure.changed }
                    }
                } else {
                    guard guestCreationLocked, defaults.object(forKey:guestReference) == nil else { throw AccountFailure.missing }
                    let id = UUID()
                    try await vault.unlock(id, family:nil, creating:AccountKey()) {
                        try check()
                        guard self.defaults.object(forKey:self.guestReference) == nil else { throw AccountFailure.changed }
                    }
                    defaults.set(id.uuidString, forKey:guestReference)
                    guestCreationLocked = false
                }
                return status(profile)
            }
            if ["pairStart","pairJoin","pairPoll","pairApprove","pairSelect"].contains(action) {
                return try await pairAction(action,object:object,profile:profile,start:start,check:check)
            }
            if ["create","link","addMember","selectMember","unlink","erase"].contains(action),
               pairing?.profile==profile { _=discardPair() }
            if action == "create" || action == "link" {
                guard start == nil else { throw AccountFailure.busy }
                return try await join(object,profile:profile,create:action == "create",check:check)
            }
            if ["household","members","addMember","selectMember","updateMember"].contains(action) {
                return try await householdAction(action,object:object,profile:profile,start:start,check:check)
            }

            guard let start else { throw AccountFailure.missing }
            let id = start.slot
            if action == "unlink" || action == "erase" {
                guard object["confirm"] as? Bool == true else { throw AccountFailure.invalid }
                if action == "erase" {
                    let key = try read(start)
                    let mapped = localMembers(key)
                    do {
                        if object["all"] as? Bool != true {
                            guard start.family == nil, try await roster(key) == nil else { throw AccountFailure.household }
                            try check()
                        }
                        let reply = try await http.send(endpoint,"DELETE",key,eraseAll:object["all"] as? Bool == true)
                        guard reply?.deleted == true else { throw AccountFailure.invalid }
                    } catch AccountFailure.revoked { /* Previously deleted on another device. */ }
                    try check()
                    for item in mapped where item.profile != profile && binding(item.profile) == item.link {
                        try forget(item.profile)
                    }
                }
                try forget(profile)
                return status(profile)
            }

            let key = try read(start)
            let scope = key.profileHeader(start.memberID)
            let library = try key.library(start.memberID)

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
                let reply = try await http.send(endpoint,"GET",key,revision:etag,scope:scope)
                try check()
                let revision = reply?.revision ?? (reply == nil ? etag : nil)
                guard let revision, ((copy?.revision ?? 0)...9_007_199_254_740_990).contains(revision)
                else { throw AccountFailure.invalid }
                let base = try copy.map { try library.open($0.data, revision:$0.revision, local:$0.local) }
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
                    remote = try library.open(data,revision:revision)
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
                    let data = try library.seal(snapshot,revision:revision+1)
                    pending = nil
                    let reply = try await http.send(endpoint,"PUT",key,revision:revision,box:data,scope:scope)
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
                        data = try library.seal(snapshot,revision:revision,local:true)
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
