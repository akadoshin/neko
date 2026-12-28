import Foundation
import Security

// The test replaces the XPC client at compile time. It records only operations and UUIDs.
enum NekoVaultIPC {
    struct Call: Equatable {
        let operation: String
        let id: String
    }
    static var calls: [Call] = []
    static var items: [String: Data] = [:]
    static var blocked: Set<String> = []
    static var errors: [String: OSStatus] = [:]

    static func request(_ operation: String, id: String, data: Data = Data()) -> (Int32, Data) {
        calls.append(Call(operation: operation, id: id))
        guard UUID(uuidString: id)?.uuidString == id else { return (errSecParam, Data()) }
        if let error = errors[operation] { return (error, Data()) }
        switch operation {
        case "read", "unlock":
            if operation == "read", blocked.contains(id) { return (errSecInteractionNotAllowed, Data()) }
            guard let item = items[id] else { return (errSecItemNotFound, Data()) }
            // A one-time approval does not change the next silent lookup's policy.
            return (errSecSuccess, item)
        case "create", "store":
            guard data.count == 32 else { return (errSecParam, Data()) }
            guard items[id] == nil else { return (errSecDuplicateItem, Data()) }
            items[id] = data
            return (errSecSuccess, Data())
        case "forget", "discard":
            let removed = items.removeValue(forKey: id)
            return (removed == nil ? errSecItemNotFound : errSecSuccess, Data())
        default:
            return (errSecParam, Data())
        }
    }
}

@main @MainActor
struct VaultAccessChecks {
    typealias Vault = NekoVaultIPC
    struct Failure: Error, CustomStringConvertible {
        let description: String
        init(_ message: String) { description = message }
    }
    static var checks = 0
    static func expect(_ ok: Bool, _ label: String) throws {
        guard ok else { throw Failure(label) }
        checks += 1
    }
    static func run() async throws {
        let suite = "local.neko.vault.test." + UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            defaults.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let endpoint = URL(string: "vault-test://offline/v1/account")!
        let account = NekoAccount(defaults: defaults, url: endpoint, directory: directory, service: suite)
        let id = UUID().uuidString, guest = UUID().uuidString
        let ref = "profile.main.account.v1", installation = "mika.installation.v1"
        defaults.set(id, forKey: ref)
        Vault.items[id] = Data(repeating: 7, count: 32)
        Vault.blocked.insert(id)

        @discardableResult
        func call(_ action: String, profile: String = "main", current: Bool = true,
                  error: String? = nil) async throws -> [String: Any] {
            let result = await account.handle(["action": action], profile: profile) { current }
            let code = result["code"] as? String
            try expect(result["ok"] as? Bool == (error == nil) && code == error,
                       "\(action) returned \(code ?? "ok"), expected \(error ?? "ok")")
            return result
        }
        func expectMika(_ profile: String, _ expected: AccountFailure) async throws {
            // This body can never be sent. Transport rejects it before opening a connection.
            do {
                _ = try await account.requestMika(Data(count: 16_385), profile: profile)
                throw Failure("Mika unexpectedly reached a server")
            } catch let error as AccountFailure {
                try expect(error == expected, "Unexpected Mika outcome \(error.rawValue)")
            }
        }
        func deniedDuo(_ profile: String, _ expected: AccountFailure) throws {
            do {
                _ = try account.duoCredentials(profile: profile)
                throw Failure("Duo accepted a blocked profile")
            } catch let error as AccountFailure {
                try expect(error == expected, "Unexpected Duo outcome \(error.rawValue)")
            }
        }
        func expectReference(_ label: String) throws {
            try expect(defaults.string(forKey: ref) == id && Vault.items[id] != nil, label)
        }
        func staleApproval(_ profile: String) async throws {
            var first = true
            let result = await account.handle(["action": "unlock"], profile: profile) {
                defer { first = false }
                return first
            }
            try expect(result["code"] as? String == "changed" && result["key"] == nil,
                       "A stale approval cannot grant access")
        }
        let legacy = try await call("status")
        try expect(legacy["linked"] as? Bool == true && legacy["memberID"] as? String == "main",
                   "A legacy UUID still identifies the main profile")
        try expect(Vault.calls.isEmpty, "Status uses local metadata only")
        try deniedDuo("main", .locked)
        let locked = try await call("status")
        try expect(locked["locked"] as? Bool == true && locked["linked"] as? Bool == true, "Locked profile still linked")
        try deniedDuo("main", .locked)
        try await expectMika("main", .locked)
        try expect(defaults.object(forKey: installation) == nil, "A locked profile never creates a guest identity")
        try expect(Vault.calls == [Vault.Call(operation: "read", id: id)], "Blocked reads are never retried automatically")
        try await call("unlock", current: false, error: "changed")
        try expect(!Vault.calls.contains { $0.operation == "unlock" }, "Stale profile cannot request approval")

        Vault.errors["unlock"] = errSecUserCanceled
        try await call("unlock", error: "locked")
        try expectReference("Cancelled approval preserves the original link")
        try deniedDuo("main", .locked)
        try expect(Vault.calls.filter { $0.operation == "unlock" }.count == 1, "One dialog per explicit request")
        Vault.errors["unlock"] = nil
        let approved = try await call("unlock")
        try expect(approved["locked"] as? Bool == false && approved["linked"] as? Bool == true &&
                   approved["key"] == nil, "Approval returns an unlocked status without exposing the recovery key")
        let credential = try account.duoCredentials(profile: "main")
        try expect(credential?.memberID == "main", "A one-time grant works for Duo")
        try await expectMika("main", .invalid)
        try expect(Vault.calls.filter { $0.operation == "unlock" }.count == 2, "No automatic approval after a grant")
        try expectReference("Approval preserves the original link")
        account.reset()
        try deniedDuo("main", .locked)
        try await staleApproval("main")
        try deniedDuo("main", .locked)
        for error in [errSecAuthFailed, errSecInteractionRequired] {
            Vault.errors["unlock"] = error
            try await call("unlock", error: "locked")
        }
        Vault.errors["unlock"] = errSecNotAvailable
        try await call("unlock", error: "storage")
        try expectReference("An unavailable bridge never unlinks the profile")
        Vault.errors["unlock"] = nil
        let missing = UUID().uuidString
        defaults.set(missing, forKey: "profile.restored.account.v1")
        try await expectMika("restored", .storage)
        try await call("unlock", profile: "restored", error: "storage")
        defaults.set("broken", forKey: "profile.damaged.account.v1")
        try await expectMika("damaged", .storage)
        try expect(defaults.object(forKey: installation) == nil, "Missing or damaged credentials never become guests")
        let mismatch = UUID().uuidString
        Vault.items[mismatch] = Data(repeating: 4, count: 32)
        defaults.set(["slot": mismatch, "memberID": "main", "family": String(repeating: "x", count: 43)],
                     forKey: "profile.mismatch.account.v1")
        try await call("unlock", profile: "mismatch", error: "storage")
        try deniedDuo("mismatch", .storage)

        Vault.items[guest] = Data(repeating: 9, count: 32)
        Vault.blocked.insert(guest)
        defaults.set(guest, forKey: installation)
        try await expectMika("other", .locked)
        try await call("unlock", profile: "other")
        try expect(Vault.calls.last == Vault.Call(operation: "unlock", id: guest), "Guest approval targets the installation")
        try await expectMika("other", .invalid)
        try await expectMika("main", .locked)
        try expect(defaults.string(forKey: installation) == guest, "Never replace a locked installation")
        account.reset()
        try await expectMika("other", .locked)

        let path = directory.appendingPathComponent(id + ".base")
        let baseline = Data("sync baseline".utf8)
        try baseline.write(to: path)
        try await call("unlock")
        Vault.errors["forget"] = errSecUserCanceled
        do {
            try account.forget("main")
            throw Failure("Cancelled deletion silently succeeded")
        } catch AccountFailure.locked {
            try expectReference("Cancelled deletion preserves the original link")
            try expect(try Data(contentsOf: path) == baseline, "Cancelled deletion preserves the sync baseline")
            let retained = try account.duoCredentials(profile: "main")
            try expect(!account.locked(profile: "main") && retained?.address == credential?.address,
                       "Cancelling deletion does not mask an active read grant as locked")
        }
        Vault.errors["forget"] = nil
        try account.forget("main")
        try expect(defaults.object(forKey: ref) == nil && Vault.items[id] == nil, "Successful deletion unlinks")
        try expect(!FileManager.default.fileExists(atPath: path.path), "Successful deletion clears the baseline")
        try expect(Vault.items[guest] != nil, "Unlinking a profile leaves the installation intact")

        defaults.removeObject(forKey: installation)
        Vault.calls.removeAll()
        try await call("unlock", profile: "other", error: "missing")
        Vault.errors["store"] = errSecInteractionNotAllowed
        try await expectMika("other", .locked)
        try await expectMika("other", .locked)
        try expect(Vault.calls.map(\.operation) == ["store"] && account.locked(profile: "other"),
                   "Guest creation requests approval once and waits")
        Vault.errors["store"] = nil
        Vault.errors["create"] = errSecUserCanceled
        try await call("unlock", profile: "other", error: "locked")
        try expect(defaults.object(forKey: installation) == nil, "No guest reference after cancellation")
        Vault.errors["create"] = nil
        let before = Vault.items
        try await staleApproval("other")
        try expect(Vault.items == before && defaults.object(forKey: installation) == nil &&
                   Vault.calls.suffix(2).map(\.operation) == ["create", "discard"],
                   "Stale guest creation rolls back without another prompt")
        var first = true
        let replaced = await account.handle(["action": "unlock"], profile: "other") {
            if !first { defaults.set(guest, forKey: installation) }
            first = false
            return true
        }
        try expect(replaced["code"] as? String == "changed" && Vault.items == before &&
                   defaults.string(forKey: installation) == guest && Vault.calls.last?.operation == "discard",
                   "Approval cannot overwrite a guest reference that changed while the dialog was open")
        defaults.removeObject(forKey: installation)
        try await call("unlock", profile: "other")
        guard let created = defaults.string(forKey: installation) else { throw Failure("Guest reference not stored") }
        try expect(Vault.items[created]?.count == 32 && !account.locked(profile: "other"),
                   "Explicit guest approval creates an installation credential")
        try await expectMika("other", .invalid)

        let firstID = UUID().uuidString, secondID = UUID().uuidString
        defaults.set(firstID, forKey:ref)
        defaults.set(secondID, forKey:"profile.other.account.v1")
        Vault.items[firstID] = Data(repeating: 1,count:32)
        Vault.items[secondID] = Data(repeating: 2,count:32)
        let base = directory.appendingPathComponent(firstID + ".base")
        try Data([1,2,3]).write(to:base)
        try account.prepareLocalRemoval(["main"],wholeDevice:false)
        account.cleanDetachedKeys()
        try expect(Vault.items[firstID] != nil && FileManager.default.fileExists(atPath:base.path),
                   "A staged removal cannot clean a still-linked account")
        try account.prepareLocalRemoval(["main"],wholeDevice:false)
        defaults.removeObject(forKey:ref)
        Vault.errors["discard"] = errSecInteractionNotAllowed
        Vault.calls.removeAll()
        account.cleanDetachedKeys()
        try expect(Vault.calls.map(\.operation)==["discard"] && !FileManager.default.fileExists(atPath:base.path),
                   "Local reset removes the old baseline without an interactive Keychain lookup")
        let paused = try await call("status")
        try expect(paused["cleanupPending"] as? Bool == true && paused["linked"] as? Bool == false,
                   "A locked orphan leaves an actionable cleanup notice and no account link")
        try await call("cleanupKeys",error:"invalid")
        Vault.errors["forget"] = errSecUserCanceled
        func retry() async -> [String:Any] {
            await account.handle(["action":"cleanupKeys","confirm":true], profile:"main") { true }
        }
        let denied = await retry()
        try expect(denied["cleanupPending"] as? Bool == true && Vault.items[firstID] != nil,
                   "Cancellation keeps cleanup available")
        Vault.errors.removeAll()
        let result = await retry()
        try expect(result["cleanupPending"] == nil && Vault.items[firstID] == nil &&
                   Vault.items[secondID] != nil && Vault.items[created] != nil,
                   "Explicit retry removes only the disconnected credential")
    }

    static func main() async {
        do {
            try await run()
            print("Vault access ·", checks, "checks passed")
        } catch {
            print("Vault access · ERROR", error)
            exit(1)
        }
    }
}
