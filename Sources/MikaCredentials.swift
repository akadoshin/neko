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
    private static let keychain = "keychain"
    private static var active: [String:String]?
    private static var permission: [String:String] = [:]
    static var lastForgetSucceeded = true

    private static func query(_ name:String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:appID+".Mika",
         kSecAttrAccount as String:name,
         kSecAttrSynchronizable as String:false]
    }

    private static func readKeychain(_ name:String) -> String? {
        var q=query(name)
        q[kSecReturnData as String]=true
        q[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,
              let bytes=result as? Data else {return nil}
        return String(data:bytes,encoding:.utf8)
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

    private static func load() {
        guard active==nil else {return}
        active=[:]
        permission=[:]
        guard ownStorage || ProcessInfo.processInfo.environment["NEKO_UI_ACCOUNT_CHECK"]=="1"
                && Bundle.main.bundleIdentifier?.hasPrefix("local.neko.audit.ui.")==true,
              secureDirectory(),let data=privateData(references.path,limit:4096),
              let config=try? JSONDecoder().decode([String:String].self,from:data) else {return}
        for (provider,path) in config where ["openai","anthropic"].contains(provider) {
            permission[provider]=path
            if path==keychain {
                active?[provider]=readKeychain(provider)
            } else if let bytes=privateData(path,limit:1024) {
                active?[provider]=String(data:bytes,encoding:.ascii)?.trimmingCharacters(in:.whitespacesAndNewlines)
            }
        }
    }

    static func read(_ name:String) -> String? {
        load()
        return active?[name]
    }

    static func save(_ key:String,provider:String) throws {
        guard ownStorage,["openai","anthropic"].contains(provider) else {throw SecondOpinion.Failure.key}
        load()
        try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        guard secureDirectory() else {throw SecondOpinion.Failure.key}
        var q=query(provider)
        q[kSecValueData as String]=Data(key.utf8)
        q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let result=SecItemAdd(q as CFDictionary,nil)
        guard result==errSecSuccess || (result==errSecDuplicateItem &&
            SecItemUpdate(query(provider) as CFDictionary,[kSecValueData as String:Data(key.utf8)] as CFDictionary)==errSecSuccess)
            else {throw SecondOpinion.Failure.key}
        var next=permission
        next[provider]=keychain
        do {
            try JSONEncoder().encode(next).write(to:references,options:.atomic)
            try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:references.path)
        } catch {
            if result==errSecSuccess {_=unlinkKeychain(provider)}
            throw error
        }
        permission=next
        active?[provider]=key
    }

    static func forget() {
        load()
        lastForgetSucceeded=true
        if ownStorage {
            for (provider,source) in permission where source==keychain {
                if !unlinkKeychain(provider) {lastForgetSucceeded=false}
            }
            if FileManager.default.fileExists(atPath:references.path) {
                if secureDirectory() && lastForgetSucceeded {
                    do {try FileManager.default.removeItem(at:references)} catch {lastForgetSucceeded=false}
                } else {lastForgetSucceeded=false}
            }
        }
        if lastForgetSucceeded {permission=[:]}
        active=[:]
    }
}
#endif
