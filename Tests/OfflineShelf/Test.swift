import Foundation

#if !CHECKS
#error("This harness uses only 127.0.0.1 and a temporary directory")
#endif

@main @MainActor private struct Test {
    static var passed=0
    static func check(_ ok:Bool,_ label:String,line:UInt=#line) {
        guard ok else{print("FAIL",line,label);exit(1)}
        passed+=1
        print("OK",label)
    }
    static func until(_ label:String,_ ready:()->Bool,line:UInt=#line) async throws {
        for _ in 0..<400 {
            if ready(){break}
            try await Task.sleep(for:.milliseconds(20))
        }
        check(ready(),label,line:line)
    }
    static func failed(_ job:OfflineJob?)->Bool {
        guard let job,case .failed(let reason)=job.state else{return false}
        return !reason.isEmpty
    }
    static func main() async throws {
        let fm=FileManager.default
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let port=CommandLine.arguments[2]
        let root=area.appendingPathComponent("library",isDirectory:true)
        let source=area.appendingPathComponent("original.mp4")
        let videoBytes=Int64(try source.resourceValues(forKeys:[.fileSizeKey]).fileSize!)
        let slow=URL(string:"http://127.0.0.1:\(port)/slow.mp4?sig=solo-memoria")!
        let full=URL(string:"http://127.0.0.1:\(port)/full.mp4?sig=solo-memoria")!
        let otherID=UUID().uuidString.lowercased()
        func proposal(_ episode:String,_ origin:String="jk",_ title:String="Estación nocturna")->OfflineClip {
            var info:[String:Any]=["source":origin,"slug":"estacion","number":episode,
                                   "title":title,"label":"Episodio "+episode,"height":270,"presentation":"series"]
            info["url"]=full.absoluteString
            return OfflineClip.create(info,url:full)!
        }
        func containsURL(_ json:String)->Bool {
            let value=json.replacingOccurrences(of:"\\/",with:"/")
            return ["solo-memoria","127.0.0.1","http://","https://","file://",source.path,area.lastPathComponent].contains(where:{value.contains($0)})
        }
        check((try? OfflineShelf(root:root,profile:"../otro"))==nil,"Discard profiles without valid identification")
        let shelf=try OfflineShelf(root:root,profile:"main")
        let peer=try OfflineShelf(root:root,profile:otherID)
        let index=shelf.directory.appendingPathComponent("index.json")
        defer {shelf.shutdown();peer.shutdown()}
        check(shelf.clips.isEmpty && shelf.jobs.isEmpty && !shelf.preferLocal && shelf.used==0,"Initial profile status")
        check(shelf.directory != peer.directory,"Independent panels")
        let bad:[String:Any]=["source":"official","slug":"otra","number":"1","title":"Sin descarga"]
        check(OfflineClip.create(bad,url:full)==nil,"External details never become downloadable episodes")
        check(proposal("2","hl").hidden && proposal("3","ht").hidden,"Retain private catalog flag")
        check(proposal("4","jk","  Luz\u{202e}\n  ").title=="Luz","Sanitize title")
        let film=OfflineClip.create(["source":"av","slug":"film","number":"1","title":"Órbita","presentation":"film"],url:full)!
        check(film.presentation=="film" && film.key=="av/film/1","Preserve movie format")
        var changes=0
        shelf.onChange={changes+=1}
        let local=OfflineClip.own(source)!
        let copy=OfflineClip.own(source,title:"Otro nombre")!
        check(local.id != copy.id && local.key==copy.key && local.title=="original" && local.source=="local","The same original retains its identity even if it changes the title")
        shelf.enqueue(local,url:source)
        shelf.enqueue(copy,url:source)
        check(shelf.jobs.count==1 && !shelf.notice.isEmpty,"Avoid parallel imports")
        try await until("Import MP4 and empty queue"){shelf.jobs.isEmpty && shelf.clips.count==1}
        guard let (clip,url)=shelf.available(local.id) else{throw URLError(.fileDoesNotExist)}
        check(clip.id==local.id && clip.bytes==videoBytes && shelf.used==videoBytes && abs(clip.duration-30)<0.1,"Validate size and duration with decoder")
        check(changes>0 && shelf.contains(copy) && !peer.contains(copy) && peer.available(local.id)==nil,"Update interface and isolate copy from other profile")
        check(url != source && fm.contentsEqual(atPath:source.path,andPath:url.path),"Original and copy match in different files")
        shelf.enqueue(copy,url:source)
        check(shelf.jobs.isEmpty && shelf.clips.count==1 && !shelf.notice.isEmpty,"Avoid a duplicate already saved")
        shelf.setPreference(true)
        shelf.remember(local.id,seconds:8)
        check(shelf.preferLocal && !peer.preferLocal && shelf.clips.first?.seconds==0,"Independent preference and progress from active video only")
        shelf.current=local.id
        shelf.remember(local.id,seconds:9.75)
        shelf.remember(local.id,seconds:Double.nan)
        shelf.remember(local.id,seconds:Double.infinity)
        shelf.remember(local.id,seconds:-15)
        shelf.remember(UUID(),seconds:24)
        check(shelf.clips.first?.remaining==9.75 && shelf.clips.first?.complete==false,"Resume at a valid position and ignore unrelated pulses")
        shelf.remove(local.id)
        check(shelf.available(local.id) != nil,"Protect the active copy from deletion")
        shelf.stopPlaying()
        let again=try OfflineShelf(root:root,profile:"main")
        check(again.preferLocal && again.current==nil && again.clips.count==1 && again.clips[0].seconds==9.75,"Reopen with persistent preference and progress")
        again.shutdown()
        shelf.current=local.id
        shelf.remember(local.id,seconds:4000)
        check(shelf.clips[0].complete && shelf.clips[0].seconds==clip.duration && shelf.clips[0].remaining==0,"Completed videos restart from zero")
        shelf.stopPlaying()
        shelf.clearProgress()
        check(try OfflineShelf(root:root,profile:"main").clips.first?.seconds==0,"Delete progress also on disk")
        peer.enqueue(copy,url:source)
        try await until("The other profile can create its own copy"){peer.clips.count==1}
        let foreign=peer.file(copy)
        peer.remove(copy.id)
        check(!fm.fileExists(atPath:foreign.path) && shelf.available(local.id) != nil && fm.fileExists(atPath:source.path),"Clearing a copy does not affect the original or other profile")
        let broken=area.appendingPathComponent("incorrecto.mp4")
        try Data("<html>No es vídeo</html>".utf8).write(to:broken)
        let wrong=OfflineClip.own(broken)!
        shelf.enqueue(wrong,url:broken)
        try await until("Detect an MP4 containing only text"){failed(shelf.jobs.first)}
        check(shelf.clips.count==1 && !fm.fileExists(atPath:shelf.file(wrong).path),"Failed imports leave no files or records")
        try fm.removeItem(at:broken)
        try fm.copyItem(at:source,to:broken)
        shelf.resume(wrong.id)
        try await until("Retry after correcting the file"){shelf.jobs.isEmpty && shelf.available(wrong.id) != nil}
        try Data([1]).write(to:shelf.file(wrong),options:.atomic)
        check(shelf.available(wrong.id)==nil && !shelf.contains(wrong) && !shelf.notice.isEmpty,"Discard reference if size changed")
        check(try OfflineShelf(root:root,profile:"main").clips.count==1,"Corrupt references stay removed after restart")
        shelf.enqueue(proposal("80"),url:URL(string:"http://example.invalid/video.mp4")!)
        shelf.enqueue(proposal("81"),url:URL(string:"https://video.example.org/file.m3u8")!)
        check(shelf.jobs.isEmpty,"Ignore public HTTP and segment manifests")
        let request:[String:Any]=["source":"jk","slug":"origen","number":"42","title":"El tren","expectedSeconds":1440.0]
        let mismatch=OfflineClip.create(request,url:full)!
        check(mismatch.matchesPlayback(1441.5) && !mismatch.matchesPlayback(240) && !mismatch.matchesPlayback(2400),"Compare actual and displayed video durations")
        shelf.enqueue(mismatch,url:full,automatic:true)
        try await until("Reject runtime mismatches even for valid MP4 files"){failed(shelf.jobs.first)}
        check(!fm.fileExists(atPath:shelf.file(mismatch).path) && shelf.clips.count==1,"Discard incorrect copy without touching the library")
        shelf.cancel(mismatch.id)
        var right=request
        right["expectedSeconds"]=30.05
        let background=OfflineClip.create(right,url:slow)!
        shelf.prioritizePlayback(true)
        shelf.enqueue(background,url:slow,automatic:true)
        check(shelf.jobs.first?.state == .queued,"Hold automatic startup during seeks")
        shelf.prioritizePlayback(false)
        try await until("The buffer again allows the download"){shelf.jobs.first?.bytes ?? 0 > 0}
        shelf.prioritizePlayback(true)
        let mark=shelf.jobs.first?.bytes
        try await Task.sleep(for:.milliseconds(190))
        check(shelf.jobs.first?.held==true && shelf.jobs.first?.bytes==mark,"Low buffer pauses active transfers")
        shelf.prioritizePlayback(false)
        try await until("Buffer recovery resumes the same transfer"){shelf.available(background.id) != nil}
        check(shelf.available(background.id)?.0.expectedSeconds==nil,"The duration expectation is not preserved in the index")
        shelf.remove(background.id)
        let explicit=proposal("76")
        shelf.enqueue(explicit,url:slow,automatic:true)
        shelf.pause(explicit.id)
        shelf.prioritizePlayback(true)
        shelf.prioritizePlayback(false)
        check(shelf.jobs.first?.state == .paused && shelf.jobs.first?.held==false,"Respect a pause requested by the person")
        shelf.cancel(explicit.id)
        shelf.prioritizePlayback(true)
        let manual=proposal("77")
        shelf.enqueue(manual,url:full)
        try await until("Auto mode does not block a manual download"){shelf.available(manual.id) != nil}
        shelf.remove(manual.id)
        shelf.prioritizePlayback(false)
        let first=proposal("1"),second=proposal("2"),third=proposal("3")
        shelf.enqueue(first,url:slow)
        shelf.enqueue(second,url:full)
        shelf.enqueue(third,url:full)
        shelf.enqueue(proposal("1"),url:full)
        check(shelf.jobs.map(\.state)==[.loading,.queued,.queued],"One active job, two pending and no duplicates")
        shelf.pause(second.id)
        check(shelf.jobs[1].state == .paused,"Pause before reaching the front of the queue")
        try await until("Download in loopback with partial progress and real total"){
            guard let job=shelf.jobs.first,let portion=job.progress else{return false}
            return job.id==first.id && job.size==videoBytes && job.bytes>0 && portion>0 && portion<1
        }
        shelf.pause(first.id)
        let received=shelf.jobs[0].bytes
        try await Task.sleep(for:.milliseconds(210))
        check(shelf.jobs[0].state == .paused && shelf.jobs[0].bytes==received && shelf.jobs[2].state == .queued,"Pausing active work stops the queue")
        shelf.cancel(first.id)
        try await until("Canceling the first job advances to the third"){shelf.available(third.id) != nil && shelf.jobs.count==1}
        check(shelf.available(first.id)==nil && !fm.fileExists(atPath:shelf.file(first).path) && shelf.jobs.first?.id==second.id,"Canceled jobs leave no copies")
        shelf.resume(second.id)
        try await until("Resume the second at the end of third"){shelf.jobs.isEmpty && shelf.available(second.id) != nil}
        check(shelf.used==videoBytes*3 && shelf.clips.first?.id==second.id,"Count bytes of verified copies")
        let signed=OfflineClip.own(full)!
        let renewed=OfflineClip.own(URL(string:"http://127.0.0.1:\(port)/full.mp4?sig=nueva")!)!
        check(signed.key==renewed.key && signed.title==(NekoLanguage.isEnglish ? "My video" : "Mi vídeo"),"Renewing the URL does not alter the identity of the personal file")
        let a=OfflineClip.own(URL(string:"https://example.org/video?id=10&sig=tmp")!)!
        let b=OfflineClip.own(URL(string:"https://example.org/video?id=11&sig=tmp")!)!
        check(a.key != b.key,"Distinguish videos that vary only in the query identifier")
        shelf.enqueue(signed,url:full)
        try await until("Save a direct personal link to a local file"){shelf.available(signed.id) != nil}
        let manifest=try String(contentsOf:index,encoding:.utf8)
        check(!containsURL(manifest),"The persistent index contains no links, tokens or routes from the original")
        let exported=try JSONSerialization.data(withJSONObject:shelf.clips.map{$0.record})
        check(!containsURL(String(decoding:exported,as:UTF8.self)),"UI metadata excludes links and paths")
        shelf.remove(local.id)
        check(shelf.available(local.id)==nil && !fm.fileExists(atPath:url.path) && fm.fileExists(atPath:source.path),"Remove only the managed copy")
        let pending=proposal("9")
        shelf.enqueue(pending,url:slow)
        for i in 10...34 {shelf.enqueue(proposal(String(i)),url:full)}
        check(shelf.jobs.count==25 && !shelf.notice.isEmpty,"Limit queue to 25 files")
        shelf.cancel(shelf.jobs.last!.id)
        check(shelf.jobs.count==24 && shelf.jobs[0].id==pending.id,"Cancel a queued download without changing the first")
        try await until("Receive data before closing"){shelf.jobs.first?.bytes ?? 0 > 0}
        shelf.shutdown()
        try await Task.sleep(for:.milliseconds(230))
        let files=try fm.contentsOfDirectory(atPath:shelf.directory.path)
        check(shelf.jobs.isEmpty && !files.contains(where:{$0.hasPrefix(".neko-")}) && !fm.fileExists(atPath:shelf.file(pending).path),"Close and remove partial files")
        let reopened=try OfflineShelf(root:root,profile:"main")
        check(reopened.clips.count==3 && reopened.jobs.isEmpty && reopened.preferLocal,"Retain complete downloads without pending links")
        try fm.removeItem(at:reopened.file(signed))
        let missing=try OfflineShelf(root:root,profile:"main")
        check(missing.clips.count==2 && !missing.notice.isEmpty,"Ignore files deleted outside Neko")
        try Data("índice ilegible".utf8).write(to:index,options:.atomic)
        check((try? OfflineShelf(root:root,profile:"main"))==nil && fm.fileExists(atPath:missing.file(second).path),"Keep videos if the index is no longer readable")
        let retired=missing
        let transferred=proposal("46")
        retired.enqueue(transferred,url:slow)
        try await until("Begin receiving a transfer before reset"){(retired.jobs.first?.bytes ?? 0)>0}
        retired.current=second.id
        retired.remember(second.id,seconds:11)
        peer.setPreference(true)
        let peerManifest=peer.directory.appendingPathComponent("index.json")
        let otherBefore=try Data(contentsOf:peerManifest)
        try OfflineShelf.removeData(root:root,profiles:["main"],checkOnly:true)
        check(fm.fileExists(atPath:index.path) && !retired.jobs.isEmpty,"Preflight never cancels or changes files")
        retired.shutdown(discarding:true)
        try OfflineShelf.removeData(root:root,profiles:["main"])
        retired.enqueue(transferred,url:slow)
        try await Task.sleep(for:.milliseconds(140))
        check(retired.current==nil && retired.clips.isEmpty && retired.jobs.isEmpty &&
              !fm.fileExists(atPath:retired.directory.path),"Reset stops transfers and invalidates the original shelf")
        check((try? Data(contentsOf:peerManifest))==otherBefore && fm.fileExists(atPath:source.path),
              "Removing the original main slot preserves another profile and imported originals")

        let linkID=UUID().uuidString.lowercased()
        let alias=root.appendingPathComponent(linkID)
        try fm.createSymbolicLink(at:alias,withDestinationURL:peer.directory)
        check((try? OfflineShelf.removeData(root:root,profiles:[linkID],checkOnly:true))==nil,
              "Refuse a profile folder symlink during preflight")
        check((try? OfflineShelf.removeData(root:root,profiles:[linkID]))==nil &&
              (try? Data(contentsOf:peerManifest))==otherBefore,"Refuse to unlink files through a replaced profile folder")
        try fm.removeItem(at:alias)
        check((try? OfflineShelf.removeData(root:root,profiles:["../main"]))==nil,"Reject invalid profile IDs for cleanup")
        let unowned=peer.directory.appendingPathComponent("recording.mp4")
        let pointer=peer.directory.appendingPathComponent(UUID().uuidString+".mp4")
        let temporary=peer.directory.appendingPathComponent(".neko-"+UUID().uuidString+".mp4")
        try Data([2,3,4]).write(to:unowned)
        try fm.createSymbolicLink(at:pointer,withDestinationURL:source)
        try Data([5,6,7]).write(to:temporary)
        let replacement=try OfflineShelf(root:root,profile:UUID().uuidString.lowercased())
        replacement.setPreference(true)
        peer.shutdown(discarding:true)
        try OfflineShelf.removeData(root:root,profiles:[],all:true,keeping:replacement.profile)
        check(!fm.fileExists(atPath:peerManifest.path) && !fm.fileExists(atPath:temporary.path),
              "Device cleanup removes abandoned manifests and partial downloads")
        check(fm.fileExists(atPath:replacement.directory.appendingPathComponent("index.json").path) &&
              fm.fileExists(atPath:unowned.path) && fm.fileExists(atPath:pointer.path) && fm.fileExists(atPath:source.path),
              "Device cleanup leaves fresh profiles, unrelated files, symlinks and originals intact")
        replacement.shutdown()
        print("OfflineShelf · \(passed) checks passed")
    }
}
