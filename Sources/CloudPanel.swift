import AppKit
import WebKit

@MainActor extension Browser {
    #if OPINION_TESTS
    func confirmOpinion(_ raw: String, stamp: [String:Any]) async -> String {
        func failure(_ message: String) -> String {
            guard let data = try? JSONEncoder().encode(["error":message]) else { return "{}" }
            return String(decoding:data, as:UTF8.self)
        }
        return failure(SecondOpinion.Failure.disconnected.rawValue)
    }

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
