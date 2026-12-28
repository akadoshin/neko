import Foundation
import Security

// Dedicated to release signing. Never read Sparkle credentials or app accounts.
let query: [String:Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "co.akadoshingames.neko.release-signing.v1",
    kSecAttrAccount as String: LocalIdentity.app,
    kSecAttrSynchronizable as String: false
]

func loadIdentity() throws -> LocalIdentity {
    var lookup = query
    lookup[kSecReturnData as String] = true
    var result: CFTypeRef?
    guard SecItemCopyMatching(lookup as CFDictionary, &result) == errSecSuccess,
          let bytes = result as? Data else { throw SigningFailure.keychainUnavailable }
    return try PropertyListDecoder().decode(LocalIdentity.self, from: bytes)
}

func setup(pin: URL) throws {
    guard !FileManager.default.fileExists(atPath: pin.path) else { throw SigningFailure.itemAlreadyExists }
    let identity = try LocalIdentity.generate()
    var item = query
    item[kSecAttrLabel as String] = "Neko local release signing"
    item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    item[kSecValueData as String] = try PropertyListEncoder().encode(identity)
    let status = SecItemAdd(item as CFDictionary, nil)
    guard status != errSecDuplicateItem else { throw SigningFailure.itemAlreadyExists }
    guard status == errSecSuccess else { throw SigningFailure.keychainUnavailable }
    try identity.publicPEM.write(to: pin, options: .withoutOverwriting)
}

do {
    let args = CommandLine.arguments
    guard args.count >= 3 else { throw SigningFailure.usage }
    let pin = URL(fileURLWithPath: args[2])
    switch args[1] {
    case "setup" where args.count == 3:
        try setup(pin: pin)
    case "restore-public" where args.count == 3:
        try loadIdentity().publicPEM.write(to: pin, options: .withoutOverwriting)
    case "sign" where args.count == 5:
        let app = URL(fileURLWithPath: args[3]).resolvingSymlinksInPath()
        try loadIdentity().sign(app, using: URL(fileURLWithPath: args[4]), pin: pin)
    default: throw SigningFailure.usage
    }
} catch {
    // Keep process output free of key material, even on tool failures.
    let reason = (error as? SigningFailure).map { String(describing: $0) } ?? "operation failed"
    FileHandle.standardError.write(Data("Neko local signing: \(reason)\n".utf8))
    exit(1)
}
