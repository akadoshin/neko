#if !OPINION_TESTS || CHECKS
#error("La prueba requiere OPINION_TESTS")
#endif
@MainActor final class Browser {
    static func fromFile(_ file: URL) async -> String? { await opinionKey(at:file) }
    let view = NSView()
    var ready = true
    var watching = false
    var activeChannel:Int?
    func accepts(_ stamp:[String:Any]) -> Bool { false }
}
@main @MainActor struct VerifyFiles {
    static func main() async throws {
        let base = URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("sandbox/fixtures-" + UUID().uuidString)
        try FileManager.default.createDirectory(at:base, withIntermediateDirectories:false)
        defer { try? FileManager.default.removeItem(at:base) }
        let fake = "sk-" + String(repeating:"p", count:44)
        var count = 0
        func verify(_ name:String, _ content:Data?, expected:String? = nil) async throws {
            let file = base.appendingPathComponent(name)
            if let content { try content.write(to:file) }
            let result = await Browser.fromFile(file)
            guard result == expected else { print("ERROR", name); exit(1) }
            count += 1
            print("OK", name)
        }
        try await verify("key.txt", Data((fake+"\r\n").utf8), expected:fake)
        try await verify("nombre_sin_extension", Data(fake.utf8),expected:fake)
        try await verify(".env", Data(fake.utf8))
        try await verify(".ENV.local", Data(fake.utf8))
        try await verify("variables.txt", Data(("OPENAI_API_KEY="+fake).utf8))
        try await verify("doble.txt", Data((fake+"\n"+fake).utf8))
        try await verify("limite.txt", Data((fake+String(repeating:" ",count:1024-fake.utf8.count)).utf8), expected:fake)
        try await verify("exceso.txt", Data((fake+String(repeating:" ",count:1025-fake.utf8.count)).utf8))
        try await verify("utf8_invalido.txt",Data(fake.utf8)+Data([0xff]))
        try await verify("vacio.txt", Data())
        try await verify("ausente.txt",nil)
        try FileManager.default.createSymbolicLink(at:base.appendingPathComponent("enlace.txt"), withDestinationURL:base.appendingPathComponent("key.txt"))
        try await verify("enlace.txt",nil)
        try FileManager.default.createDirectory(at:base.appendingPathComponent("carpeta"), withIntermediateDirectories:false)
        try await verify("carpeta",nil)
        print("Archivos", count, "comprobaciones")
    }
}
