#if os(macOS) && !NEKO_SERVICE && !CHECKS && !OPINION_TESTS
import Foundation
import Security
import Darwin

// The only persistent values outside Keychain are explicitly configured paths.
// No shell startup files, project directories, profile data or WebKit storage.
@MainActor enum MikaCredentials {
    private static let appID = "local.neko.jkanime"
    private static var ownStorage: Bool { Bundle.main.bundleIdentifier == appID }
    private static var directory: URL {
        URL.applicationSupportDirectory.appending(path:"Neko/Mika",directoryHint:.isDirectory)
    }
    private static var references: URL {directory.appending(path:"accounts.json")}
    static var lastForgetSucceeded = true
    static var hasLegacy: Bool {
        ownStorage && FileManager.default.fileExists(atPath:references.path)
    }

    private static func query(_ name:String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:appID+".Mika",
         kSecAttrAccount as String:name,
         kSecAttrSynchronizable as String:false]
    }

    private static func unlinkKeychain(_ name:String) -> Bool {
        let status=SecItemDelete(query(name) as CFDictionary)
        return status==errSecSuccess || status==errSecItemNotFound
    }

    private static func secureDirectory() -> Bool {
        var st=stat()
        return lstat(directory.path,&st)==0 && st.st_mode & S_IFMT == S_IFDIR &&
            st.st_uid==geteuid() && st.st_mode & 0o077 == 0
    }

    private static func privateData(_ path:String,limit:Int) -> Data? {
        guard path.hasPrefix("/"),!path.contains("\0"),path.utf8.count<PATH_MAX else {return nil}
        let fd=open(path,O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard fd >= 0 else {return nil}
        defer {close(fd)}
        var st=stat()
        guard fstat(fd,&st)==0, st.st_uid==geteuid(), st.st_mode & S_IFMT == S_IFREG,
              st.st_mode & 0o077 == 0, st.st_nlink==1, st.st_size>0, st.st_size<=limit else {return nil}
        let f=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
        guard let bytes=try? f.read(upToCount:limit+1), bytes.count==st.st_size else {return nil}
        return bytes
    }

    static func forget() {
        lastForgetSucceeded=true
        guard hasLegacy else {return}
        guard secureDirectory(),let data=privateData(references.path,limit:4096),
              let config=try? JSONDecoder().decode([String:String].self,from:data) else {
            lastForgetSucceeded=false
            return
        }
        for provider in ["openai","anthropic"] where config[provider]=="keychain" {
            if !unlinkKeychain(provider) {lastForgetSucceeded=false}
        }
        if lastForgetSucceeded {
            do {try FileManager.default.removeItem(at:references)} catch {lastForgetSucceeded=false}
        }
    }
}
#endif
