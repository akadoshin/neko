import Foundation
import Combine
import CryptoKit
import Darwin

private func cleanClip(_ value:String,_ limit:Int)->String {
    let valid=value.unicodeScalars.filter{!CharacterSet.controlCharacters.contains($0) && !(0x202a...0x202e).contains($0.value) && !(0x2066...0x2069).contains($0.value)}
    return String(valid.prefix(limit)).trimmingCharacters(in:.whitespacesAndNewlines)
}

struct OfflineClip:Codable,Identifiable,Equatable {
    let id:UUID
    let source:String
    let slug:String
    let number:String
    let title:String
    let label:String
    let presentation:String
    let hidden:Bool
    let ext:String
    let height:Int
    var created=Date()
    var bytes:Int64=0
    var duration:Double=0
    var seconds:Double=0
    var expectedSeconds:Double?
    func matchesPlayback(_ measured:Double)->Bool {
        guard let expected=expectedSeconds, source != "local" else{return true}
        // The player opened this same file. Allow only small differences between
        // the container clock and the track WebKit read.
        return abs(measured-expected)<=max(1.5,min(6,expected*0.005))
    }
    var key:String {source+"/"+slug+"/"+number}
    var filename:String {id.uuidString.lowercased()+"."+ext}
    var complete:Bool {duration>0 && seconds>=max(0.5,duration-min(12,duration*0.05))}
    var remaining:Double {complete ? 0:seconds}
    var valid:Bool {
        ["jk","av","tio","hl","ht","local"].contains(source) &&
        !title.isEmpty && title==cleanClip(title,180) && label==cleanClip(label,70) &&
        ["series","film","single","parts"].contains(presentation) &&
        ["mp4","m4v","mov"].contains(ext) && (0...16384).contains(height) &&
        (source != "hl" && source != "ht" || hidden) &&
        (1...196).contains(slug.utf8.count) &&
        slug.range(of:#"\A[A-Za-z0-9_.-]+\z"#,options:.regularExpression) != nil &&
        slug.range(of:"[A-Za-z0-9]",options:.regularExpression) != nil &&
        number.range(of:#"\A[0-9]{1,6}(\.[0-9]{1,3})?\z"#,options:.regularExpression) != nil
    }
    var index:[String:Any] {
        ["id":id.uuidString,"source":source,"slug":slug,"number":number,"presentation":presentation,"duration":duration]
    }
    var record:[String:Any] {
        index.merging(["title":title,"isAdult":hidden,"seconds":remaining,"duration":duration]){_,n in n}
    }
    static func create(_ data:[String:Any],url:URL)->Self? {
        let ext=url.pathExtension.lowercased()
        let origin=data["source"] as? String ?? ""
        let kind=data["presentation"] as? String ?? ""
        var clip=Self(id:UUID(),source:origin,slug:data["slug"] as? String ?? "",number:data["number"] as? String ?? "",
                      title:cleanClip(data["title"] as? String ?? "",180),
                      label:cleanClip(data["label"] as? String ?? "",70),
                      presentation:["film","single","parts"].contains(kind) ? kind:"series",
                      hidden:data["hidden"] as? Bool == true || origin=="hl" || origin=="ht",
                      ext:["mov","m4v"].contains(ext) ? ext:"mp4",height:data["height"] as? Int ?? 0)
        if origin != "local",data["expectedSeconds"] != nil {
            guard let expected=data["expectedSeconds"] as? Double,expected.isFinite,expected>0,expected<=36000 else{return nil}
            clip.expectedSeconds=expected
        }
        return clip.valid ? clip:nil
    }
    static func own(_ url:URL,title:String="")->Self? {
        var identity=(url.host?.lowercased() ?? "")+url.standardized.path
        if !url.isFileURL {
            // Signature parameters rotate. Some servers identify videos by ID.
            let keys:Set<String>=["id","v","video","video_id","file","key_id","episode","ep","part","quality","language"]
            let fields=URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems ?? []
            for item in fields.filter({keys.contains($0.name.lowercased())}).sorted(by:{$0.name<$1.name}) {
                identity+="\u{0}"+item.name+"="+(item.value ?? "")
            }
        }
        let key=SHA256.hash(data:Data(identity.utf8)).map{String(format:"%02x",$0)}.joined()
        let name=title.trimmingCharacters(in:.whitespacesAndNewlines)
        let localTitle=url.isFileURL ? url.deletingPathExtension().lastPathComponent:NekoLanguage.text("My video")
        return create(["source":"local","slug":"archivo-"+key,"number":"1",
                       "title":name.isEmpty ? localTitle:name,"label":url.isFileURL ? NekoLanguage.text("Imported"):NekoLanguage.text("Personal video"),"presentation":"single"],url:url)
    }
}

struct OfflineJob:Identifiable {
    enum State:Equatable {case queued,loading,paused,failed(String)}
    let clip:OfflineClip
    let url:URL
    var automatic=false
    var held=false
    var state:State = .queued
    var bytes:Int64=0
    var size:Int64?
    var id:UUID {clip.id}
    var progress:Double? {
        guard let size,size>0 else{return nil}
        return min(1,Double(bytes)/Double(size))
    }
}

@MainActor final class OfflineShelf:ObservableObject {
    let directory:URL
    let profile:String
    @Published private(set) var clips=[OfflineClip]()
    @Published private(set) var jobs=[OfflineJob]() {
        didSet {
            // The native panel handles byte-level progress. Update catalog
            // controls only when membership or transfer state changes.
            if !jobs.elementsEqual(oldValue,by:{$0.id==$1.id && $0.state==$1.state}) {onJobsChange?()}
        }
    }
    var onJobsChange:(()->Void)?
    var jobIndex:[[String:String]] {
        jobs.compactMap {job in
            guard job.clip.source != "local" else{return nil}
            let status:String
            switch job.state {
            case .loading:status="loading"
            case .queued:status="queued"
            case .paused:status="paused"
            case .failed:status="failed"
            }
            return ["source":job.clip.source,"slug":job.clip.slug,"number":job.clip.number,"status":status]
        }
    }
    @Published private(set) var preferLocal=false
    @Published var notice=""
    @Published var current:UUID?
    var onChange:(()->Void)?
    private var running:UUID?
    private var transfer:OfflineTransfer?
    private var suspended=false
    private var protectStream=false
    private var importing:Task<Void,Never>?
    private var pendingSave:Task<Void,Never>?
    private var lastProgress=Date.distantPast
    private let fm=FileManager.default
    private var index:URL {directory.appendingPathComponent("index.json")}
    private struct Manifest:Codable {let clips:[OfflineClip];let preferLocal:Bool}
    private struct Problem:LocalizedError {
        let errorDescription:String?
        init(_ text:String){errorDescription=text}
    }
    static func validProfile(_ id:String)->Bool {id=="main" || (id.count==36 && UUID(uuidString:id) != nil)}
    // Check every folder before changing the profile directory. Repeat the checks
    // after commit and unlink only Neko files relative to a verified directory.
    // An imported original or an unrelated file in Finder is never a target.
    static func removeData(root:URL,profiles:[String],all:Bool=false,keeping:String?=nil,checkOnly:Bool=false) throws {
        let failure=Problem(NekoLanguage.isEnglish
            ? "Check permissions for the Neko downloads folder and try again."
            : "Revisa los permisos de la carpeta de descargas de Neko e inténtalo de nuevo.")
        guard root.isFileURL,profiles.allSatisfy(validProfile) else{throw failure}
        let flags=O_RDONLY|O_CLOEXEC|O_DIRECTORY|O_NOFOLLOW
        let parent=open(root.deletingLastPathComponent().path,flags)
        guard parent>=0 else{if errno==ENOENT{return};throw failure}
        defer{close(parent)}
        let base=openat(parent,root.lastPathComponent,flags)
        guard base>=0 else{if errno==ENOENT{return};throw failure}
        defer{close(base)}
        var rootInfo=stat()
        guard fstat(base,&rootInfo)==0,rootInfo.st_uid==geteuid() else{throw failure}

        let fm=FileManager.default
        var targets=Set(profiles)
        if all {
            // Include unreferenced folders from interrupted profile deletions.
            let names=try fm.contentsOfDirectory(atPath:root.path)
            targets.formUnion(names.filter{validProfile($0) && $0==$0.lowercased()})
        }
        for id in targets where id != keeping {
            let directory=openat(base,id,flags)
            guard directory>=0 else{if errno==ENOENT{continue};throw failure}
            defer{close(directory)}
            var info=stat()
            guard fstat(directory,&info)==0,info.st_uid==geteuid(),info.st_dev==rootInfo.st_dev,
                  faccessat(directory,".",W_OK|X_OK,0)==0 else{throw failure}
            let path=root.appendingPathComponent(id,isDirectory:true).path
            for name in try fm.contentsOfDirectory(atPath:path) {
                if name != "index.json" {
                    let file=name as NSString
                    guard ["mp4","m4v","mov"].contains(file.pathExtension) else{continue}
                    var stem=file.deletingPathExtension
                    if stem.hasPrefix(".neko-") {stem.removeFirst(6)}
                    guard UUID(uuidString:stem) != nil else{continue}
                }
                var file=stat()
                guard fstatat(directory,name,&file,AT_SYMLINK_NOFOLLOW)==0 else{
                    if errno==ENOENT {continue}
                    throw failure
                }
                guard file.st_mode & S_IFMT == S_IFREG,file.st_uid==geteuid() else{continue}
                guard file.st_flags & UInt32(UF_IMMUTABLE|SF_IMMUTABLE)==0 else{throw failure}
                if !checkOnly,unlinkat(directory,name,0) != 0,errno != ENOENT {throw failure}
            }
            if !checkOnly,unlinkat(base,id,AT_REMOVEDIR) != 0,errno != ENOENT,errno != ENOTEMPTY {throw failure}
        }
    }

    init(root:URL,profile:String) throws {
        guard root.isFileURL,Self.validProfile(profile) else{throw Problem(NekoLanguage.text("This profile isn't available."))}
        self.profile=profile
        directory=root.appendingPathComponent(profile,isDirectory:true)
        for url in [root,directory] {
            try fm.createDirectory(at:url,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            let values=try url.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
            guard values.isDirectory==true,values.isSymbolicLink != true else{throw Problem(NekoLanguage.text("Couldn't open the downloads folder."))}
        }
        #if os(iOS)
        let folder=directory
        Task.detached(priority:.utility) {OfflineTransfer.cleanOrphans(in:folder)}
        #endif
        if fm.fileExists(atPath:index.path) {
            guard let manifest=try? JSONDecoder().decode(Manifest.self,from:Data(contentsOf:index)) else{
                throw Problem(NekoLanguage.text("Couldn't read your library. Your files are safe."))
            }
            var keys=Set<String>(),ids=Set<UUID>()
            clips=manifest.clips.filter {item in
                item.valid && item.duration>0 && item.duration.isFinite && item.bytes>0 && item.seconds>=0 && item.seconds<=item.duration &&
                ids.insert(item.id).inserted && keys.insert(item.key).inserted && validFile(item)
            }
            preferLocal=manifest.preferLocal
            if clips.count != manifest.clips.count {
                notice=NekoLanguage.text("Some files are missing or incomplete. You can download them again.")
            }
        }
    }
    var used:Int64 {clips.reduce(0){$0+$1.bytes}}
    var space:Int64? {(try? directory.resourceValues(forKeys:[.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage}
    func file(_ item:OfflineClip)->URL {directory.appendingPathComponent(item.filename)}
    private func validFile(_ item:OfflineClip)->Bool {
        guard let f=try? file(item).resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]) else{return false}
        return f.isRegularFile==true && f.isSymbolicLink != true && Int64(f.fileSize ?? -1)==item.bytes
    }
    func available(_ id:UUID)->(OfflineClip,URL)? {
        guard let clip=clips.first(where:{$0.id==id}) else{return nil}
        guard validFile(clip) else{
            clips.removeAll{$0.id==id}
            flush()
            notice=NekoLanguage.text("This copy is missing or changed size. Download the video again.")
            onChange?()
            return nil
        }
        return (clip,file(clip))
    }
    @discardableResult private func flush()->Bool {
        pendingSave?.cancel();pendingSave=nil
        guard !suspended else{return false}
        do {
            let data=try JSONEncoder().encode(Manifest(clips:clips,preferLocal:preferLocal))
            try data.write(to:index,options:.atomic)
            return true
        }catch{
            notice=NekoLanguage.text("Couldn't save the index. Check free space and permissions.")
            return false
        }
    }
    func setPreference(_ value:Bool){
        guard value != preferLocal else{return}
        let old=preferLocal
        preferLocal=value
        if !flush(){preferLocal=old}
        onChange?()
    }
    func remember(_ id:UUID,seconds:Double){
        guard id==current,seconds.isFinite,seconds>=0,let i=clips.firstIndex(where:{$0.id==id}) else{return}
        let n=min(seconds,clips[i].duration)
        if abs(n-clips[i].seconds)<0.25 && n>0 && n<clips[i].duration {return}
        clips[i].seconds=n
        if pendingSave==nil {
            pendingSave=Task { @MainActor [weak self] in
                do{try await Task.sleep(for:.seconds(2))}catch{return}
                self?.flush()
            }
        }
    }
    func stopPlaying(){
        if pendingSave != nil {flush()}
        let notify=current != nil
        current=nil
        if notify {onChange?()}
    }
    func clearProgress(){
        for i in clips.indices {clips[i].seconds=0}
        flush()
        onChange?()
    }
    func contains(_ item:OfflineClip)->Bool {
        if let clip=clips.first(where:{$0.key==item.key}),available(clip.id) != nil {return true}
        return jobs.contains{$0.clip.key==item.key}
    }
    func prioritizePlayback(_ value:Bool){
        guard protectStream != value else{return}
        protectStream=value
        if let i=jobs.firstIndex(where:{$0.id==running && $0.automatic}) {
            if value && jobs[i].state == .loading {
                transfer?.pause()
                jobs[i].held=true
                jobs[i].state = .paused
            } else if !value && jobs[i].held {
                jobs[i].held=false
                jobs[i].state = .loading
                transfer?.resume()
            }
        }
        if !value {advance()}
    }
    func enqueue(_ clip:OfflineClip,url:URL,automatic:Bool=false){
        guard !suspended else{return}
        guard clip.valid,clip.bytes==0,clip.duration==0,clip.seconds==0,jobs.count<25 else{
            notice=NekoLanguage.text("You can queue up to 25 files at once.");return
        }
        guard url.isFileURL ? clip.source=="local" && ["mp4","mov","m4v"].contains(url.pathExtension.lowercased()):OfflineTransfer.allowed(url) else{
            notice=NekoLanguage.text("Choose an MP4, M4V or MOV video or a direct HTTPS link.");return
        }
        guard !contains(clip) else{notice=NekoLanguage.text("This video is already in Downloads.");return}
        notice=""
        jobs.append(OfflineJob(clip:clip,url:url,automatic:automatic && !url.isFileURL))
        advance()
    }
    private func advance(){
        guard !suspended,running==nil,let i=jobs.firstIndex(where:{$0.state == .queued && !(protectStream && $0.automatic)}) else{return}
        let job=jobs[i]
        running=job.id
        jobs[i].state = .loading
        let dest=file(job.clip)
        if job.url.isFileURL {
            importing=Task { [weak self] in
                do {
                    let duration=try await Self.copyLocal(job.url,to:dest)
                    try Task.checkCancellation()
                    self?.finish(job,.success(dest),duration)
                }catch {
                    try? FileManager.default.removeItem(at:dest)
                    self?.finish(job,.failure(error),0)
                }
            }
            return
        }
        let worker=OfflineTransfer()
        transfer=worker
        worker.progress={ [weak self] bytes,total in
            guard let self,self.running==job.id,let i=self.jobs.firstIndex(where:{$0.id==job.id}) else{return}
            if Date().timeIntervalSince(self.lastProgress)<0.16 && bytes != total {return}
            self.lastProgress=Date()
            self.jobs[i].bytes=bytes;self.jobs[i].size=total
        }
        worker.finished={ [weak self,weak worker] result in
            self?.finish(job,result,worker?.duration ?? 0)
        }
        worker.start(job.url,to:dest)
    }
    private nonisolated static func copyLocal(_ from:URL,to:URL) async throws -> Double {
        let scoped=from.startAccessingSecurityScopedResource()
        defer{if scoped {from.stopAccessingSecurityScopedResource()}}
        let info=try from.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey,.isSymbolicLinkKey])
        guard info.isRegularFile==true,info.isSymbolicLink != true,let size=info.fileSize,size>0 else{throw Problem(NekoLanguage.text("This isn't a valid video file."))}
        guard Int64(size)<=OfflineTransfer.maximumBytes else{throw Problem(NekoLanguage.text("Videos can be up to 8 GiB each."))}
        let folder=to.deletingLastPathComponent()
        let free=try folder.resourceValues(forKeys:[.volumeAvailableCapacityForImportantUsageKey])
        if let bytes=free.volumeAvailableCapacityForImportantUsage,bytes<Int64(size)+OfflineTransfer.reserveBytes {
            throw Problem(NekoLanguage.text("There isn't enough space to copy this video."))
        }
        try Task.checkCancellation()
        try FileManager.default.copyItem(at:from,to:to)
        try Task.checkCancellation()
        return try await OfflineTransfer.validateFile(to)
    }
    private func finish(_ job:OfflineJob,_ result:Result<URL,Error>,_ duration:Double){
        guard running==job.id,let i=jobs.firstIndex(where:{$0.id==job.id}) else{return}
        running=nil;transfer=nil;importing=nil
        defer {advance()}
        switch result {
        case .success(let url):
            var clip=job.clip
            if !clip.matchesPlayback(duration) {
                try? fm.removeItem(at:file(clip))
                jobs[i].state = .failed(NekoLanguage.text("The file length doesn't match the video you were watching. Open the episode and download another copy."))
                return
            }
            clip.expectedSeconds=nil
            clip.duration=duration
            clip.created=Date()
            clip.bytes=Int64((try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0)
            guard duration>0,duration.isFinite,clip.bytes>0,url==file(clip),validFile(clip) else{
                try? fm.removeItem(at:file(clip))
                jobs[i].state = .failed(NekoLanguage.text("Couldn't verify the video."));return
            }
            #if os(iOS)
            if !job.url.isFileURL {
                var download=url, values=URLResourceValues()
                values.isExcludedFromBackup=true
                try? download.setResourceValues(values)
            }
            #endif
            clips.insert(clip,at:0)
            if !flush(){
                clips.removeFirst()
                try? fm.removeItem(at:url)
                jobs[i].state = .failed(notice)
                return
            }
            jobs.remove(at:i)
            onChange?()
        case .failure(let error):
            jobs[i].state = .failed((error as? LocalizedError)?.errorDescription ?? NekoLanguage.text("Couldn't save the video."))
        }
    }
    func pause(_ id:UUID){
        guard let i=jobs.firstIndex(where:{$0.id==id}),!jobs[i].url.isFileURL else{return}
        jobs[i].held=false
        if running==id && jobs[i].state == .loading {transfer?.pause();jobs[i].state = .paused}
        else if jobs[i].state == .queued {jobs[i].state = .paused}
    }
    func resume(_ id:UUID){
        guard let i=jobs.firstIndex(where:{$0.id==id}) else{return}
        // Explicitly resuming a job returns it to manual control.
        jobs[i].automatic=false
        jobs[i].held=false
        if running==id && jobs[i].state == .paused {jobs[i].state = .loading;transfer?.resume()}
        else if case .failed=jobs[i].state {jobs[i].bytes=0;jobs[i].size=nil;jobs[i].state = .queued;advance()}
        else if jobs[i].state == .paused {jobs[i].state = .queued;advance()}
    }
    func cancel(_ id:UUID){
        guard let i=jobs.firstIndex(where:{$0.id==id}) else{return}
        let job=jobs.remove(at:i)
        if running==id {
            running=nil
            transfer?.cancel();transfer=nil
            importing?.cancel();importing=nil
            try? fm.removeItem(at:file(job.clip))
        }
        advance()
    }
    func remove(_ id:UUID){
        guard current != id,let i=clips.firstIndex(where:{$0.id==id}) else{return}
        let clip=clips.remove(at:i)
        guard flush() else{clips.insert(clip,at:i);return}
        do {
            if fm.fileExists(atPath:file(clip).path) {try fm.removeItem(at:file(clip))}
        } catch {
            clips.insert(clip,at:i);flush()
            notice=NekoLanguage.text("Couldn't delete the local copy.")
        }
        onChange?()
    }
    func shutdown(discarding:Bool=false){
        if discarding {
            pendingSave?.cancel();pendingSave=nil
            current=nil
            clips.removeAll()
            preferLocal=false
            notice=""
        } else {stopPlaying()}
        suspended=true
        onJobsChange=nil
        for job in jobs {cancel(job.id)}
        onChange=nil
    }
}
