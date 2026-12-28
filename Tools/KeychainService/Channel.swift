import Foundation
import Security

@objc(NekoKeychainIPC) protocol VaultChannel {
    func perform(_ operation: String, id: String, data: Data, reply: @escaping (Int32, Data) -> Void)
}

enum NekoVaultIPC {
    static let app = "local.neko.jkanime"
    static let name = app + ".Keychain"

    static func requirement(_ identifier: String) -> String {
        "identifier \"\(identifier)\" and certificate leaf = H\"\(nekoCertificate)\""
    }

    static func request(_ operation: String, id: String, data: Data = Data()) -> (Int32, Data) {
        let connection = NSXPCConnection(serviceName: name)
        connection.setCodeSigningRequirement(requirement(name))
        connection.remoteObjectInterface = NSXPCInterface(with: VaultChannel.self)
        connection.resume()
        defer { connection.invalidate() }
        var result = (errSecNotAvailable, Data())
        let service = connection.synchronousRemoteObjectProxyWithErrorHandler { _ in } as? VaultChannel
        service?.perform(operation, id: id, data: data) { result = ($0, $1) }
        return result
    }
}
