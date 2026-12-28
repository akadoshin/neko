import Foundation
import CryptoKit
import Security

enum SigningFailure: Error {
    case cannotGenerateIdentity, invalidCertificate, incorrectIdentity, invalidBundle
    case signerIntegrity, signingFailed, itemAlreadyExists, keychainUnavailable, usage
}

// The public certificate is shipped with the project. The private PKCS#8 key
// exists only in the release operator's Keychain and in memory during signing.
struct LocalIdentity: Codable {
    static let app = "local.neko.jkanime"
    static let signerDigest = "6c4623db45f1d89af439a2ce42fd65798ef56aaaa3e4ced48879be05f750aacb"
    private let privateKey: Data
    let certificate: Data

    private static func run(_ executable: URL, _ arguments: [String], input: Data) throws -> Data {
        let process = Process(), source = Pipe(), output = Pipe()
        process.executableURL = executable
        process.arguments = arguments
        process.environment = ["PATH": "/usr/bin:/bin", "HOME": executable.deletingLastPathComponent().path]
        process.standardInput = source
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        try process.run()
        try source.fileHandleForWriting.write(contentsOf: input)
        try source.fileHandleForWriting.close()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { throw SigningFailure.signingFailed }
        return data
    }

    static func generate() throws -> Self {
        let profile = """
        [req]
        prompt = no
        distinguished_name = subject
        x509_extensions = signing
        [subject]
        CN = Neko Local Release
        [signing]
        basicConstraints = critical,CA:FALSE
        extendedKeyUsage = critical,codeSigning
        keyUsage = critical,digitalSignature
        subjectKeyIdentifier = hash

        """
        let bytes = try run(URL(fileURLWithPath: "/usr/bin/openssl"), [
            "req", "-x509", "-newkey", "rsa:3072", "-sha256", "-nodes", "-days", "3650",
            "-config", "/dev/stdin", "-keyout", "/dev/stdout", "-out", "/dev/stdout"
        ], input: Data(profile.utf8))
        func block(_ name: String) throws -> Data {
            guard let head = bytes.range(of: Data("-----BEGIN \(name)-----".utf8)),
                  let tail = bytes.range(of: Data("-----END \(name)-----".utf8)), head.upperBound < tail.lowerBound,
                  let der = Data(base64Encoded: bytes[head.upperBound..<tail.lowerBound], options: .ignoreUnknownCharacters)
            else { throw SigningFailure.cannotGenerateIdentity }
            return der
        }
        let certificate = try block("CERTIFICATE")
        guard SecCertificateCreateWithData(nil, certificate as CFData) != nil else { throw SigningFailure.invalidCertificate }
        return Self(privateKey: try block("PRIVATE KEY"), certificate: certificate)
    }

    private func pem(_ data: Data, name: String) -> Data {
        let body = data.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
        return Data("-----BEGIN \(name)-----\n\(body)\n-----END \(name)-----\n".utf8)
    }

    var publicPEM: Data { pem(certificate, name: "CERTIFICATE") }

    func sign(_ bundle: URL, using signer: URL, pin: URL) throws {
        guard publicPEM == (try Data(contentsOf: pin)) else { throw SigningFailure.incorrectIdentity }
        let content = bundle.appendingPathComponent("Contents")
        let service = content.appendingPathComponent("Helpers/NekoService")
        let bridgeID = Self.app + ".Keychain"
        let bridge = content.appendingPathComponent("XPCServices/\(bridgeID).xpc")
        let files = FileManager.default
        func check(_ url: URL, id: String) throws {
            let plist = url.appendingPathComponent("Contents/Info.plist")
            let info = try PropertyListSerialization.propertyList(from: Data(contentsOf: plist), format: nil)
            guard (info as? [String:Any])?["CFBundleIdentifier"] as? String == id else { throw SigningFailure.invalidBundle }
        }
        try check(bundle, id: Self.app)
        let hasBridge = files.fileExists(atPath: bridge.path)
        if hasBridge { try check(bridge, id: bridgeID) }
        let input = pem(privateKey, name: "PRIVATE KEY") + publicPEM
        func signOne(_ url: URL, extra: [String] = []) throws {
            guard url.resolvingSymlinksInPath().path == url.standardizedFileURL.path else { throw SigningFailure.invalidBundle }
            let digest = SHA256.hash(data: try Data(contentsOf: signer)).map { String(format: "%02x", $0) }.joined()
            guard digest == Self.signerDigest else { throw SigningFailure.signerIntegrity }
            // Only this verified executable receives key material, through its own pipe.
            // Do not re-sign the embedded Sparkle framework or any of its services.
            _ = try Self.run(signer, ["-C", "/dev/null", "sign", "--timestamp-url", "none",
                "--pem-file", "/dev/stdin", "--exclude", "**"] + extra + [url.path], input: input)
        }
        let runtime = ["--code-signature-flags", "runtime"]
        try signOne(service, extra: runtime + ["--binary-identifier", Self.app + ".NekoService"])
        let converter = content.appendingPathComponent("Helpers/NekoConverter")
        if files.fileExists(atPath: converter.path) {
            try signOne(converter, extra: runtime + ["--binary-identifier", Self.app + ".NekoConverter"])
        }
        if hasBridge { try signOne(bridge, extra: runtime) }
        // The local host has no Apple Team ID and loads the bundled Sparkle framework.
        // Do not disable library validation by entitlement to force runtime on it.
        try signOne(bundle)
    }
}
