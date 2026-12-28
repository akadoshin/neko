import Foundation
import Security

private final class VaultService: NSObject, NSXPCListenerDelegate, VaultChannel {
    private let queue = DispatchQueue(label: NekoVaultIPC.name)

    func listener(_ listener: NSXPCListener, shouldAcceptNewConnection client: NSXPCConnection) -> Bool {
        client.setCodeSigningRequirement(NekoVaultIPC.requirement(NekoVaultIPC.app))
        client.exportedInterface = NSXPCInterface(with: VaultChannel.self)
        client.exportedObject = self
        client.resume()
        return true
    }

    func perform(_ operation: String, id: String, data: Data, reply: @escaping (Int32, Data) -> Void) {
        guard let uuid = UUID(uuidString: id), uuid.uuidString == id,
              ["read", "unlock", "store", "create", "forget", "discard"].contains(operation),
              ["store", "create"].contains(operation) ? data.count == 32 : data.isEmpty
        else { reply(errSecParam, Data()); return }

        queue.async {
            let interactive = ["unlock", "create", "forget"].contains(operation)
            let policy = nekoInteraction(interactive)
            guard policy == errSecSuccess else { reply(policy, Data()); return }
            defer { if interactive { _ = nekoInteraction(false) } }
            var query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrSynchronizable as String: false,
                kSecAttrService as String: NekoVaultIPC.app + ".account.v1",
                kSecAttrAccount as String: id
            ]
            switch operation {
            case "store", "create":
                query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                query[kSecValueData as String] = data
                reply(SecItemAdd(query as CFDictionary, nil), Data())
            case "forget", "discard":
                reply(SecItemDelete(query as CFDictionary), Data())
            default:
                query[kSecReturnData as String] = true
                query[kSecMatchLimit as String] = kSecMatchLimitOne
                var result: CFTypeRef?
                let status = SecItemCopyMatching(query as CFDictionary, &result)
                guard status == errSecSuccess else { reply(status, Data()); return }
                guard let bytes = result as? Data, bytes.count == 32 else { reply(errSecDecode, Data()); return }
                reply(status, bytes)
            }
        }
    }
}

@main
enum NekoKeychain {
    static func main() {
        guard nekoInteraction(false) == errSecSuccess else { exit(1) }
        let handler = VaultService()
        let listener = NSXPCListener.service()
        listener.delegate = handler
        withExtendedLifetime(handler) { listener.resume() }
    }
}
