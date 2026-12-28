import Foundation

// No production Keychain code is compiled into the test executable.
@main enum Probe {
    static func main() throws {
        let args = CommandLine.arguments
        let temp = URL(fileURLWithPath: args[1]).resolvingSymlinksInPath()
        let signer = temp.appendingPathComponent("rcodesign")
        let pin = temp.appendingPathComponent("Neko.crt")
        let bundle = { (index: Int) in temp.appendingPathComponent("v\(index)/Neko.app") }
        let identity = try LocalIdentity.generate()
        let other = try LocalIdentity.generate()
        let restored = try PropertyListDecoder().decode(LocalIdentity.self, from: PropertyListEncoder().encode(identity))
        try identity.publicPEM.write(to: pin, options: .withoutOverwriting)
        do {
            try other.sign(bundle(1), using: signer, pin: pin)
            fatalError("A different signer must not match the public pin")
        } catch SigningFailure.incorrectIdentity {}
        do {
            try identity.sign(bundle(1), using: pin, pin: pin)
            fatalError("A modified tool must not receive a credential")
        } catch SigningFailure.signerIntegrity {}
        try identity.sign(bundle(1), using: signer, pin: pin)
        try restored.sign(bundle(2), using: signer, pin: pin)
        let alt = temp.appendingPathComponent("other.crt")
        try other.publicPEM.write(to: alt, options: .withoutOverwriting)
        try other.sign(bundle(3), using: signer, pin: alt)
        print("Verified credential round trip, signer mismatch and tool-integrity rejection.")
    }
}
