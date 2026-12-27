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
    private static var cache = [String:String]()
    private static var absent = Set<String>()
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
        cache.removeAll()
        absent.removeAll()
        lastForgetSucceeded = true
    }

    static func read(_ provider:String) -> String? {
        guard providers.contains(provider), !absent.contains(provider) else {return nil}
        if let value = cache[provider] {return value}
        var query = identity(provider,for:profile)
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        // Un llavero bloqueado se vuelve a consultar tras desbloquear el dispositivo.
        if status == errSecItemNotFound {absent.insert(provider)}
        guard status == errSecSuccess, let data = result as? Data,
              let value = String(data:data,encoding:.utf8),
              SecondOpinion.provider(for:value) == provider else {return nil}
        cache[provider] = value
        return value
    }

    static func save(_ key:String, provider:String, replace:Bool = false) -> Bool {
        guard SecondOpinion.provider(for:key) == provider else {return false}
        let query = identity(provider,for:profile)
        let fields:[String:Any] = [
            kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecValueData as String:Data(key.utf8)
        ]
        var status = SecItemAdd(query.merging(fields,uniquingKeysWith:{_,new in new}) as CFDictionary,nil)
        if status == errSecDuplicateItem {
            guard replace else {return read(provider) == key}
            status = SecItemUpdate(query as CFDictionary,fields as CFDictionary)
        }
        guard status == errSecSuccess else {return false}
        cache[provider] = nil
        absent.remove(provider)
        return read(provider) == key
    }

    @discardableResult static func remove(_ id:String) -> Bool {
        var success = true
        for provider in providers {
            let status = SecItemDelete(identity(provider,for:id) as CFDictionary)
            if status != errSecSuccess && status != errSecItemNotFound {success = false}
        }
        if profile == id {
            cache.removeAll()
            absent.removeAll()
        }
        return success
    }

    static func forget() {lastForgetSucceeded = remove(profile)}

    // Sólo el arranque privado desde Xcode puede proporcionar estas variables.
    // El perfil principal recibe la conexión. Los perfiles nuevos empiezan independientes.
    static func importPrivateLaunch() {
        activate("main")
        func take(_ name:String) -> String? {
            guard let input = getenv(name) else {return nil}
            let value = String(validatingCString:input)
            unsetenv(name)
            return value
        }
        let receipt = take("NEKO_PHONE_RECEIPT").flatMap(UUID.init(uuidString:))
        var saved = [String]()
        for provider in providers {
            guard let raw = take("NEKO_PHONE_" + provider.uppercased() + "_KEY") else {continue}
            let key = raw.trimmingCharacters(in:.whitespacesAndNewlines)
            if save(key,provider:provider) {saved.append(provider)}
        }
        guard let receipt, let data = try? JSONEncoder().encode(saved) else {return}
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("neko-"+receipt.uuidString+".json")
        try? data.write(to:file,options:[.atomic,.completeFileProtection])
        Task {
            try? await Task.sleep(for:.seconds(90))
            try? FileManager.default.removeItem(at:file)
        }
    }
}

@MainActor extension Browser {
    func phoneControl(_ name: String) {
        guard ready else {return}
        view.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('nekoPhone',{detail:name}))",
                                 arguments:["name":name],in:nil,in:world,completionHandler:nil)
    }

    // Sólo Ajustes abre el diálogo. Ninguna consulta puede pedir una clave.
    func connectMika(_ stamp:[String:Any]) async -> String {
        let generation = SecondOpinion.generation
        guard ready, !watching, accepts(stamp), activeChannel == nil,
              let root = view.window?.rootViewController, root.presentedViewController == nil,
              UIApplication.shared.applicationState == .active else {return "cancel"}
        let value: String? = await withCheckedContinuation { continuation in
            let alert = UIAlertController(title:"Conectar Mika",
                message:"Guarda una clave de OpenAI o Anthropic en el llavero de este iPhone para este perfil. Mika consultará automáticamente al proveedor con la pregunta y fichas públicas cuando corresponda. Puede generar cargos.",
                preferredStyle:.alert)
            alert.addTextField { field in
                field.isSecureTextEntry = true
                field.placeholder = "Clave de API"
                field.autocorrectionType = .no
                field.autocapitalizationType = .none
                field.spellCheckingType = .no
                field.smartQuotesType = .no
                field.smartDashesType = .no
            }
            alert.addAction(UIAlertAction(title:"Cancelar",style:.cancel) { [weak alert] _ in
                alert?.textFields?.first?.text = ""
                continuation.resume(returning:nil)
            })
            alert.addAction(UIAlertAction(title:"Guardar y conectar",style:.default) { [weak alert] _ in
                let field = alert?.textFields?.first
                let text = field?.text?.trimmingCharacters(in:.whitespacesAndNewlines)
                field?.text = ""
                continuation.resume(returning:text)
            })
            root.present(alert,animated:true)
        }
        guard let value, generation == SecondOpinion.generation, ready, !watching, accepts(stamp),
              activeChannel == nil else {return "cancel"}
        guard let provider = SecondOpinion.provider(for:value) else {return "invalid"}
        guard PhoneCredentials.save(value,provider:provider,replace:true) else {return "storage"}
        return (try? SecondOpinion.add(value)) ?? "invalid"
    }

    func confirmOpinion(_ raw:String,stamp:[String:Any]) async -> String {
        func failure(_ error: SecondOpinion.Failure) -> String {
            guard let data = try? JSONEncoder().encode(["error":error.rawValue]) else {return "{}"}
            return String(decoding:data,as:UTF8.self)
        }
        guard let window = view.window else {return "{}"}
        let generation = SecondOpinion.generation
        func current() -> Bool {
            !Task.isCancelled && ready && !watching && view.window === window && accepts(stamp)
              && generation == SecondOpinion.generation && activeChannel == nil
        }
        guard current() else {return "{}"}
        guard !SecondOpinion.providers.isEmpty else {return failure(.disconnected)}
        do {
            let result = try await SecondOpinion.automatic(raw)
            return current() ? result : "{}"
        } catch let error as SecondOpinion.Failure {
            return current() && error != .cancelled ? failure(error) : "{}"
        } catch {return current() ? failure(.service) : "{}"}
    }
}
