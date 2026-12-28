import Foundation
import Security

@main
enum Probe {
    private static func fixture(_ operation: String) {
        let payload = Data(repeating: 9, count: 32)
        let item: [String:Any] = [
            kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:NekoVaultIPC.app + ".account.v1",
            kSecAttrSynchronizable as String:false, kSecAttrAccount as String:probeID
        ]
        if operation == "legacy" {
            var add = item
            add[kSecValueData as String] = payload
            guard SecItemAdd(add as CFDictionary, nil) == errSecSuccess else { exit(1) }
            return
        }
        if operation == "cleanup" {
            guard SecItemDelete(item as CFDictionary) == errSecSuccess else { exit(1) }
            return
        }
        let command = ["missing","blocked"].contains(operation) ? "read" : operation
        guard ["store","read","discard"].contains(command) else { exit(1) }
        let (code, bytes) = NekoVaultIPC.request(command, id:probeID, data:command == "store" ? payload : Data())
        let expected = operation == "missing" ? [errSecItemNotFound] :
            operation == "blocked" ? [errSecInteractionNotAllowed, errSecAuthFailed] : [errSecSuccess]
        guard expected.contains(code) && bytes == (operation == "read" ? payload : Data()) else {
            fputs("Unexpected Keychain response for \(operation): \(code)\n", stderr)
            exit(1)
        }
    }

    static func main() {
        DispatchQueue.global().asyncAfter(deadline: .now() + 15) {
            fputs("Vault request timed out\n", stderr)
            exit(1)
        }
        if CommandLine.arguments.count == 2 { fixture(CommandLine.arguments[1]); return }
        // An authenticated service rejects this ID before accessing the Keychain.
        let (status, data) = NekoVaultIPC.request("read", id: "never")
        guard data.isEmpty else { exit(1) }
        if status == errSecParam {
            let id = "E0BF0399-91FC-4663-94F9-42FD08ED57E4"
            let malformed = [
                ("read", id.lowercased(), 0), ("unknown", id, 0),
                ("store", id, 31), ("create", id, 33),
                ("unlock", id, 1), ("forget", "never", 0)
            ]
            for (operation, reference, length) in malformed {
                let (code, reply) = NekoVaultIPC.request(operation, id: reference, data: Data(count: length))
                guard code == errSecParam && reply.isEmpty else {
                    fputs("Unexpected response to malformed \(operation) request: \(code)\n", stderr)
                    exit(1)
                }
            }
        }
        #if SECOND_BUILD
        print("B", status)
        #else
        print("A", status)
        #endif
    }
}
