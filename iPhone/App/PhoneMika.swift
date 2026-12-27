import UIKit
import WebKit
import Security

// iOS ejecuta la misma planificación de Neko en el proceso de la app.
enum LocalService {
    static func direct(_ input: String) async throws -> String {
        try Task.checkCancellation()
        let output = try await Task.detached(priority:.userInitiated) {try Director.handle(input)}.value
        try Task.checkCancellation()
        return output
    }
}

@MainActor enum PhoneCredentials {
    private static let service = (Bundle.main.bundleIdentifier ?? "local.neko.iphone") + ".mika.v1"
    private static let providers = ["openai","anthropic"]
    private static var profile = "main"
    private(set) static var lastForgetSucceeded = true

    // Una cuenta por proveedor y perfil. Los secretos no pasan por WebKit ni el respaldo de preferencias.
    private static func identity(_ provider:String, for id:String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:service,
         kSecAttrAccount as String:id + "." + provider,
         kSecAttrSynchronizable as String:false]
    }

    static func activate(_ id:String) {
        profile = id
        lastForgetSucceeded = true
    }

    static var hasLegacy: Bool {
        providers.contains { provider in
            let query=identity(provider,for:profile)
            return SecItemCopyMatching(query as CFDictionary,nil) == errSecSuccess
        }
    }

    @discardableResult static func remove(_ id:String) -> Bool {
        var success = true
        for provider in providers {
            let status = SecItemDelete(identity(provider,for:id) as CFDictionary)
            if status != errSecSuccess && status != errSecItemNotFound {success = false}
        }
        return success
    }

    static func forget() {lastForgetSucceeded = remove(profile)}

}

@MainActor extension Browser {
    func phoneControl(_ name: String) {
        guard ready else {return}
        view.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('nekoPhone',{detail:name}))",
                                 arguments:["name":name],in:nil,in:world,completionHandler:nil)
    }
}
