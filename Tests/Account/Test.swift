import Foundation

// This suite only targets the local development Worker. Two independent app
// installations share a one-time account and use real, temporary Keychain items.
@main struct AccountChecks {
    struct Failure: Error, CustomStringConvertible {
        let description: String
        init(_ message: String) { description = message }
    }

    @MainActor static var checks = 0
    @MainActor static func expect(_ ok: Bool, _ label: String) throws {
        guard ok else { throw Failure(label) }
        checks += 1
    }

    @MainActor static func run() async throws {
        let run = "local.neko.account.test." + UUID().uuidString
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(run)
        let endpoint = URL(string:"http://127.0.0.1:8753/v1/account")!
        let a = UserDefaults(suiteName:run+".a")!, b = UserDefaults(suiteName:run+".b")!
        func make(_ defaults: UserDefaults) -> NekoAccount {
            NekoAccount(defaults:defaults,url:endpoint,directory:root,service:run)
        }
        let mac = make(a), phone = make(b)
        defer {
            try? mac.forget("main")
            try? phone.forget("main")
            try? phone.forget("extra")
            a.removePersistentDomain(forName:run+".a")
            b.removePersistentDomain(forName:run+".b")
            try? FileManager.default.removeItem(at:root)
        }
        @discardableResult
        func call(_ device: NekoAccount, _ action: String, _ fields: [String:Any] = [:],
                  profile: String = "main", error: String? = nil, current: Bool = true) async throws -> [String:Any] {
            let reply = await device.handle(fields.merging(["action":action]){_,v in v},profile:profile) { current }
            let code = reply["code"] as? String
            try expect(reply["ok"] as? Bool == (error == nil) && code == error,action + " → " + (code ?? "ok"))
            return reply
        }
        let empty = try await call(mac,"status")
        try expect(empty["linked"] as? Bool == false,"sin vincular")
        try await call(mac,"create",error:"changed",current:false)
        try await call(mac,"link",["key":"neko1-no"],error:"key")
        try await call(mac,"pull",error:"missing")
        let started = try await call(mac,"create")
        try expect(started["key"] == nil && started["linked"] as? Bool == true,"consentimiento para revelar")
        try await call(mac,"create",error:"busy")
        try await call(mac,"reveal",profile:"extra",error:"missing")
        let recovery = try await call(mac,"reveal")["key"] as! String
        try expect(recovery.count == 49 && recovery.hasPrefix("neko1-"),"clave portable")
        let snapshot = ["format":"neko-account-1","test":"Mi biblioteca efímera del Mac"]
        try await call(mac,"push",["data":snapshot, "revision":0],error:"conflict")
        let initial = try await call(mac,"pull")
        try expect(initial["revision"] as? Int == 0 && initial["base"] is NSNull && initial["remote"] is NSNull,"cuenta vacía")
        try await call(mac,"push",["data":["format":"desconocido"],"revision":0],error:"invalid")
        try await call(mac,"push",["data":["format":"neko-account-1","text":String(repeating:"a",count:1_100_001)],"revision":0],error:"limit")
        try await call(mac,"push",["data":snapshot, "revision":0])
        try expect(try await call(mac,"status")["revision"] as? Int == 0,"confirmación local pendiente")
        try await call(mac,"accept",["revision":1])
        try expect(try await call(mac,"status")["revision"] as? Int == 1,"confirmación local")
        let bytes = try Data(contentsOf:FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).first!)
        try expect(bytes.range(of:Data(snapshot["test"]!.utf8)) == nil,"copia cifrada")
        let config = String(describing:a.persistentDomain(forName:run+".a"))
        try expect(!config.contains(recovery) && !config.contains(snapshot["test"]!),"preferencias sin credenciales")
        let reload = make(a)
        let cached = try await call(reload,"pull")
        try expect(cached["unchanged"] as? Bool == true && cached["base"] as? [String:String] == snapshot &&
                   cached["remote"] as? [String:String] == snapshot,"reabrir y validar revisión")
        try await call(phone,"link",["key":recovery])
        let received = try await call(phone,"pull")
        try expect(received["base"] is NSNull && received["remote"] as? [String:String] == snapshot,"otro dispositivo")
        try await call(phone,"accept",["revision":1,"data":["format":"neko-account-1"]])
        let redacted = try await call(phone,"pull")
        try expect((redacted["base"] as? [String:String])?["test"] == nil && redacted["remote"] as? [String:String] == snapshot &&
                   redacted["unchanged"] as? Bool == false,"historial en pausa")
        let changed = ["format":"neko-account-1","test":"Lectura desde iPhone"]
        try await call(phone,"push",["data":changed,"revision":1])
        try await call(phone,"accept",["revision":2])
        try await call(reload,"push",["data":snapshot,"revision":1],error:"conflict")
        let retried = try await call(reload,"pull")
        try expect(retried["revision"] as? Int == 2 && retried["base"] as? [String:String] == snapshot &&
                   retried["remote"] as? [String:String] == changed,"conflicto, relectura y base original")
        reload.reset()
        try await call(reload,"accept",["revision":2],error:"conflict")
        try await call(phone,"unlink",error:"invalid")
        try await call(phone,"unlink",["confirm":true])
        try await call(phone,"reveal",error:"missing")
        try await call(phone,"link",["key":recovery],profile:"extra")
        try await call(reload,"pull")
        let large = ["format":"neko-account-1","items":String(repeating:"a",count:1_090_000)]
        try await call(reload,"push",["data":large,"revision":2])
        try await call(reload,"accept",["revision":3])
        let big = try await call(phone,"pull",profile:"extra")
        try expect(big["remote"] as? [String:String] == large,"transferencia cerca del límite")
        let cache = try FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).first!
        try Data("unreadable".utf8).write(to:cache,options:.atomic)
        try await call(reload,"pull",error:"storage")
        try expect(try await call(reload,"reveal")["key"] as? String == recovery,"recuperación independiente de caché")
        try await call(reload,"erase",error:"invalid")
        try await call(reload,"erase",["confirm":true])
        try await call(phone,"pull",profile:"extra",error:"revoked")
        try await call(phone,"unlink",["confirm":true],profile:"extra")
        try await call(mac,"link",["key":recovery],error:"key")
        let files = try FileManager.default.contentsOfDirectory(atPath:root.path)
        try expect(files.isEmpty,"desvinculación limpia")
    }
    @MainActor static func main() async {
        do {
            try await run()
            print("Cuenta ·",checks,"comprobaciones superadas")
        } catch {
            print("Cuenta · ERROR",error)
            exit(1)
        }
    }
}
