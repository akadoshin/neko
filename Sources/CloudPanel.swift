import AppKit
import WebKit

@MainActor extension Browser {
    #if !CHECKS && !OPINION_TESTS
    func connectMika(_ stamp:[String:Any]) async -> String {
        guard let window=view.window,window.attachedSheet==nil,ready,!watching,accepts(stamp) else {return "cancel"}
        let generation=SecondOpinion.generation
        func current()->Bool {ready && !watching && accepts(stamp) && view.window===window && generation==SecondOpinion.generation}
        let panel=NSAlert()
        panel.messageText="Conectar Mika"
        panel.informativeText="Al conectar OpenAI o Anthropic, Mika usará el proveedor automáticamente para analizar preguntas y fichas públicas. Puede generar cargos. La clave se guarda en el Llavero de este Mac y se comparte entre los perfiles. Puedes desactivar los análisis externos por perfil."
        let field=NSSecureTextField(frame:NSRect(x:0,y:0,width:340,height:26))
        field.placeholderString="Clave de API"
        field.setAccessibilityLabel("Clave de API")
        panel.accessoryView=field
        panel.window.initialFirstResponder=field
        panel.addButton(withTitle:"Añadir")
        panel.addButton(withTitle:"Cancelar").keyEquivalent="\u{1b}"
        panel.addButton(withTitle:"Elegir archivo…")
        let choice=await panel.beginSheetModal(for:window)
        panel.window.orderOut(nil)
        var key=field.stringValue
        field.stringValue=""
        guard current() else {return "cancel"}
        if choice == .alertThirdButtonReturn {
            let picker=NSOpenPanel()
            picker.isRestorable=false
            picker.resolvesAliases=false
            picker.canDownloadUbiquitousContents=false
            picker.message="Elige un archivo de texto local con una sola clave de API de hasta 1 KB."
            picker.allowsMultipleSelection=false
            picker.canChooseDirectories=false
            guard await picker.beginSheetModal(for:window) == .OK,let url=picker.url,current() else {return "cancel"}
            guard let content=await Self.opinionKey(at:url),current() else {return "invalid"}
            key=content
        } else if choice != .alertFirstButtonReturn {return "cancel"}
        return (try? SecondOpinion.add(key)) ?? "invalid"
    }
    #endif

    func confirmOpinion(_ raw: String, stamp: [String:Any]) async -> String {
        func failure(_ message: String) -> String {
            guard let data = try? JSONEncoder().encode(["error":message]) else { return "{}" }
            return String(decoding:data, as:UTF8.self)
        }
        #if CHECKS || OPINION_TESTS
        return failure(SecondOpinion.Failure.disconnected.rawValue)
        #else
        guard let window=view.window else {return "{}"}
        let generation=SecondOpinion.generation
        func current() -> Bool {
            !Task.isCancelled && generation==SecondOpinion.generation && view.window===window &&
              ready && !watching && activeChannel==nil && accepts(stamp)
        }
        guard current() else {return "{}"}
        do {
            let answer=try await SecondOpinion.automatic(raw)
            return current() ? answer : "{}"
        } catch let error as SecondOpinion.Failure {
            return current() && error != .cancelled ? failure(error.rawValue) : "{}"
        } catch {return current() ? failure(SecondOpinion.Failure.service.rawValue) : "{}"}
        #endif
    }

    #if !CHECKS
    private nonisolated static func opinionKey(at url: URL) async -> String? {
        guard url.isFileURL, !url.lastPathComponent.lowercased().contains(".env") else { return nil }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard let info = try? url.resourceValues(forKeys:[.volumeIsLocalKey, .isRegularFileKey, .isUbiquitousItemKey]),
              info.volumeIsLocal == true, info.isRegularFile == true, info.isUbiquitousItem != true else { return nil }
        let fd = url.withUnsafeFileSystemRepresentation { path in
            path.map { Darwin.open($0, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC) } ?? -1
        }
        guard fd >= 0 else { return nil }
        let file = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        defer { try? file.close() }
        var stat = Darwin.stat()
        guard fstat(fd, &stat) == 0, stat.st_mode & S_IFMT == S_IFREG, (1...1024).contains(stat.st_size),
              let bytes = try? file.read(upToCount:1025), bytes.count == stat.st_size,
              let key = String(data:bytes, encoding:.utf8)?.trimmingCharacters(in:.whitespacesAndNewlines),
              key.hasPrefix("sk-"), key.range(of:#"[^a-zA-Z0-9_-]"#, options:.regularExpression) == nil else { return nil }
        return key
    }
    #endif
}
