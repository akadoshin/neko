import SwiftUI
import WebKit

#if !CHECKS
#error("The harness requires a test container and local server")
#endif

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}

private struct Failure: Error,CustomStringConvertible {
    let description:String
    init(_ name:String){description=name}
}

@main @MainActor private struct Test {
    static var passed=0
    static func check(_ value:Bool,_ name:String) throws {
        guard value else{throw Failure(name)}
        passed+=1
        print("OK",name)
    }
    static func delay(_ ms:Int=250) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func wait(_ name:String,_ ready:()->Bool) async throws {
        for _ in 0..<240 {
            if ready(){break}
            try await delay(50)
        }
        try check(ready(),name)
    }

    static func run() async throws {
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let port=CommandLine.arguments[2]
        let root=area.appendingPathComponent("library",isDirectory:true)
        let fm=FileManager.default
        let video=area.appendingPathComponent("video.mp4")
        let b=Browser(),downloads=OfflineController(root:root)
        let frame=NSRect(x:-12000,y:-12000,width:950,height:610)
        let window=NSWindow(contentRect:frame,styleMask:[.titled,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.contentView=b.view
        downloads.attach(b)
        defer {
            downloads.shutdown()
            window.orderOut(nil)
            let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
            UserDefaults(suiteName:suite)?.removePersistentDomain(forName:suite)
        }
        func serverLog() throws -> String {
            try String(contentsOf:area.appendingPathComponent("requests"),encoding:.utf8)
        }
        func send(_ action:String,_ value:Any) async throws {
            _=try await b.view.callAsyncJavaScript("send(action,value)",arguments:["action":action,"value":value],in:nil,contentWorld:b.world)
            try await delay(90)
        }
        func js(_ body:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript("return "+body,arguments:[:],in:nil,contentWorld:b.world)
        }
        func packet(_ kind:String) async throws -> [String:Any] {
            for _ in 0..<12 {
                if let result=try await js("packets.filter(item=>item.kind==='\(kind)').at(-1)") as? [String:Any] {return result}
                try await delay(80)
            }
            throw Failure("Missing message of type \(kind)")
        }
        func capture(_ label:String,width:Int?=nil,height:Int?=nil) async throws {
            guard let panel=downloads.panel,let view=panel.contentView else{throw Failure("Panel missing in "+label)}
            if let width,let height {panel.setContentSize(NSSize(width:width,height:height))}
            try await delay(360)
            let size=view.frame.size
            print("Panel",label,size)
            try check(panel.isVisible && size.width>=panel.minSize.width && size.height>=panel.minSize.height && abs(size.width-panel.frame.width)<1 && abs(size.height-panel.frame.height)<1,"Panel completo "+label)
            guard let dir=ProcessInfo.processInfo.environment["NEKO_CAPTURE"] else{return}
            let output=URL(fileURLWithPath:dir,isDirectory:true)
            try fm.createDirectory(at:output,withIntermediateDirectories:true)
            guard let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds) else{throw Failure("Missing image "+label)}
            view.cacheDisplay(in:view.bounds,to:rep)
            guard let png=rep.representation(using:.png,properties:[:]) else{throw Failure("Missing PNG "+label)}
            try png.write(to:output.appendingPathComponent(label+".png"))
        }
        let direct:[String:Any]=["source":"jk","slug":"el-tren-de-las-estrellas","title":"El tren de las estrellas","label":"Episodio 3","number":"3","presentation":"series","height":360,"reason":"direct","url":"http://127.0.0.1:\(port)/video.mp4?token=temporal"]
        b.start()
        try await wait("Start WebKit with an isolated profile"){b.ready && downloads.shelf != nil && downloads.error.isEmpty}
        guard let shelf=downloads.shelf else{throw Failure("Profile without storage")}
        try check(shelf.profile=="main" && downloads.name==b.libraryName && downloads.panel==nil && shelf.clips.isEmpty,"Main Profile Without Files")
        let index=try await packet("index")
        try check((index["items"] as? [Any])?.isEmpty==true && index["prefer"] as? Bool==false,"Initial syncing with browser")
        try await send("download",direct)
        try check(downloads.proposal==nil && downloads.panel==nil,"Ignore player downloads outside the player")
        try await send("detailDownload",direct)
        try check(downloads.proposal==nil && downloads.panel==nil,"No catalog proposal without measured runtime")
        var fromDetail=direct
        fromDetail["expectedSeconds"]=30.0
        _=try await js("window.webkit.messageHandlers.neko.postMessage({action:'detailDownload',value:"+String(decoding:JSONSerialization.data(withJSONObject:fromDetail),as:UTF8.self)+"})")
        try await delay(120)
        try check(downloads.panel==nil,"Catalog requests require the active session and profile")
        try await send("detailDownload",fromDetail)
        try check(!b.watching && downloads.proposal?.clip.expectedSeconds==30 && shelf.jobs.isEmpty && (try serverLog()).isEmpty,
                  "Authenticated title download offers confirmation without playback or transfer")
        downloads.hide()
        b.command("download")
        try await capture("vacio")
        downloads.hide()
        try await send("screen","player")
        try await send("detailDownload",fromDetail)
        try check(downloads.proposal==nil,"A late catalog reply cannot interrupt playback")
        b.command("download")
        try await delay(120)
        try check(try await js("commands.at(-1)") as? String=="download","Menu forwards the request to the player")
        try await send("download",direct)
        try await capture("propuesta")
        try check(downloads.proposal?.clip.number=="3" && shelf.jobs.isEmpty && (try serverLog()).isEmpty,"No HEAD queries or downloads before confirming")
        downloads.dismissProposal()
        downloads.download()
        try check(shelf.jobs.isEmpty && (try serverLog()).isEmpty,"Declining a proposal starts no connection")
        var hidden=direct
        hidden["hidden"]=true
        try await send("download",hidden)
        try await capture("privado")
        try check(downloads.proposal?.clip.hidden==true && (try serverLog()).isEmpty,"Keep the privacy of the proposal until it is closed")
        downloads.hide()
        try check(downloads.proposal==nil && !downloads.add(direct["url"] as! String,title:"Prueba"),"Closing discards the proposal and personal imports require HTTPS")
        try await send("download",direct)
        guard let clip=downloads.proposal?.clip else{throw Failure("Missing suggestion")}
        downloads.download()
        downloads.download()
        try await wait("Transfer starts only after confirmation"){(shelf.jobs.first?.progress ?? 0)>0.12}
        try await capture("progreso")
        shelf.pause(clip.id)
        let bytes=shelf.jobs.first?.bytes
        try await capture("pausa")
        try check(shelf.jobs.first?.state == .paused && shelf.jobs.first?.bytes==bytes && (try serverLog())=="GET\n","Stable pause and one request after two confirmations")
        let waiting=try await packet("jobs")["jobs"] as? [[String:String]]
        try check(waiting==[["status":"paused","slug":clip.slug,"number":clip.number,"source":clip.source]],
                  "Catalog receives transfer state without private URLs, title or paths")
        shelf.resume(clip.id)
        try await wait("Download completed and validated"){shelf.available(clip.id) != nil && shelf.jobs.isEmpty}
        shelf.setPreference(true)
        try await delay()
        let live=try await packet("index")
        let items=live["items"] as? [[String:Any]]
        try check((live["jobs"] as? [Any])?.isEmpty==true,"Completion clears the transfer state")
        try check(live["prefer"] as? Bool==true && items?.count==1 && items?.first?["id"] as? String==clip.id.uuidString && items?.first?["url"]==nil && items?.first?["title"]==nil,"UI receives only identity, format and preference")
        try await send("download",direct)
        try check(downloads.proposal==nil && !shelf.notice.isEmpty && (try serverLog())=="GET\n","The browser does not save the same copy again")
        shelf.notice=""
        for (number,title) in ["Horizontes de invierno","Al otro lado de la montaña, hacia la ciudad que no aparecía en los mapas"].enumerated() {
            let file=area.appendingPathComponent("import-\(number).mp4")
            try fm.copyItem(at:video,to:file)
            guard let item=OfflineClip.own(file,title:title) else{throw Failure("Local metadata")}
            shelf.enqueue(item,url:file)
        }
        try await wait("Two imports and one download in the same library"){shelf.clips.count==3 && shelf.jobs.isEmpty}
        try await capture("biblioteca")
        try await capture("minimo",width:530,height:450)
        try await capture("amplio",width:800,height:700)
        let dest=area.appendingPathComponent("exportado.mp4")
        let saved=shelf.file(clip)
        try await OfflineController.exportFile(saved,to:dest)
        try check(fm.contentsEqual(atPath:dest.path,andPath:video.path),"Full export to a separate folder")
        try Data("archivo temporal".utf8).write(to:dest,options:.atomic)
        try await OfflineController.exportFile(saved,to:dest)
        try check(fm.contentsEqual(atPath:dest.path,andPath:video.path) && !(try fm.contentsOfDirectory(atPath:area.path)).contains(where:{$0.hasPrefix(".neko-export-")}),"Clean replacement in temporary folder")
        var bad=direct
        bad["number"]="4";bad["label"]="Episodio 4"
        bad["url"]="http://127.0.0.1:\(port)/caducado.mp4"
        try await send("download",bad)
        downloads.download()
        try await wait("Controlled error if link has expired"){
            guard let job=shelf.jobs.first,case .failed=job.state else{return false}
            return true
        }
        try await capture("error",width:596,height:612)
        shelf.cancel(shelf.jobs[0].id)
        try await send("download",["reason":"protected"])
        try check(!shelf.notice.isEmpty && downloads.proposal==nil && shelf.jobs.isEmpty,"Protected content is not sent to queue")
        try await capture("restriccion")
        try await send("localPlay",["id":clip.id.uuidString,"restart":false])
        let play=try await packet("play")
        guard let lease=play["lease"] as? String,let url=play["url"] as? String else{throw Failure("Missing session")}
        try check(!lease.isEmpty && url.hasPrefix("neko-media://video/") && !url.contains(clip.id.uuidString.lowercased()) && shelf.current==clip.id && downloads.panel?.isVisible==false,"The browser receives an ephemeral permission and closes the panel")
        try await send("localProgress",["id":clip.id.uuidString,"seconds":14.25,"lease":"caducado"])
        try check(shelf.available(clip.id)?.0.seconds==0,"Reject progress from another session")
        try await send("localProgress",["id":clip.id.uuidString,"seconds":12.25,"lease":lease])
        try await send("localClosed","caducado")
        try check(shelf.current==clip.id && shelf.available(clip.id)?.0.seconds==12.25,"Accept current session progress and ignore unrelated closures")
        try await send("localClosed",lease)
        try check(shelf.current==nil && (try OfflineShelf(root:root,profile:"main")).available(clip.id)?.0.seconds==12.25,"Closing the player saves position")
        shelf.notice=""
        try await send("downloads",NSNull())
        try await capture("reanudar")
        try await send("localPlay",["id":clip.id.uuidString,"restart":true])
        let restarted=try await packet("play")
        try check(restarted["restart"] as? Bool==true && restarted["lease"] as? String != lease && restarted["url"] as? String != url,"Restart renews permission")
        try await send("screen","home")
        try check(shelf.current==nil && !b.watching,"Back to catalog releases the copy")
        _=try b.changeProfile(#"{"action":"create","active":"main","name":"Segundo perfil"}"#)
        try await wait("Selecting a second profile in the browser"){b.ready && b.libraryProfile != "main" && downloads.name=="Segundo perfil"}
        let peer=b.libraryProfile
        try check(downloads.shelf?.clips.isEmpty==true && downloads.shelf?.preferLocal==false && downloads.panel==nil,"New profile without preferences or legacy files")
        try await send("localPlay",["id":clip.id.uuidString])
        try check(downloads.shelf?.current==nil && downloads.panel?.isVisible==true,"Profiles cannot play each other's copies")
        _=try b.changeProfile("{\"action\":\"switch\",\"active\":\"\(peer)\",\"id\":\"main\"}")
        try await wait("Restore library and main profile preference"){b.ready && downloads.shelf===shelf && downloads.shelf?.clips.count==3 && shelf.preferLocal}
        try await send("clearProgress",#"{"history":[],"saved":[]}"#)
        try check(shelf.available(clip.id)?.0.seconds==0 && (try OfflineShelf(root:root,profile:"main")).available(clip.id)?.0.seconds==0,"Clearing history also removes local position")
        try check(try serverLog()=="GET\nGET\n","Only the two confirmed requests were made")
        var automatic=direct
        automatic["number"]="5";automatic["label"]="Episodio 5";automatic["hidden"]=false
        try await send("automaticDownload",automatic)
        try check(try serverLog()=="GET\nGET\n" && shelf.jobs.isEmpty,"No automatic downloads from the catalog")
        try await send("screen","player")
        var protected=automatic
        protected["reason"]="protected"
        try await send("automaticDownload",protected)
        var privateCopy=automatic
        privateCopy["hidden"]=true
        try await send("automaticDownload",privateCopy)
        try check(try serverLog()=="GET\nGET\n" && shelf.jobs.isEmpty,"Neither protected nor private videos are transferred")
        try await send("playbackBusy",true)
        try await send("automaticDownload",automatic)
        try check(shelf.jobs.first?.state == .queued,"Seeking keeps automatic downloads queued")
        try await send("playbackBusy",false)
        try await send("automaticDownload",automatic)
        try await wait("Automatic download saves full test video"){
            shelf.jobs.isEmpty && shelf.clips.contains(where:{$0.number=="5"})
        }
        guard let savedCopy=shelf.clips.first(where:{$0.number=="5"}) else{throw Failure("Missing automatic copy")}
        try check(downloads.proposal==nil && downloads.panel?.isVisible != true &&
            fm.contentsEqual(atPath:video.path,andPath:shelf.file(savedCopy).path),"Identical automatic copy without opening the panel")
        try await send("automaticDownload",automatic)
        try check(try serverLog()=="GET\nGET\nGET\n" && shelf.clips.count==4,"Just one request for three attempts of the same episode")
        try await send("screen","home")
        func change(_ action:String,_ fields:[String:Any]) throws {
            let request=fields.merging(["active":b.libraryProfile,"action":action]){_,v in v}
            let data=try JSONSerialization.data(withJSONObject:request)
            _=try b.changeProfile(String(decoding:data,as:UTF8.self))
        }
        try change("primary",["id":peer])
        try check(b.libraryProfile=="main" && downloads.shelf===shelf && shelf.clips.count==4,
                  "Changing the preferred profile keeps the active library intact")
        let hold=root.appendingPathComponent("held")
        try fm.moveItem(at:shelf.directory,to:hold)
        try fm.createSymbolicLink(at:shelf.directory,withDestinationURL:hold)
        let rejected=(try? change("delete",["id":"main","confirm":true]))==nil
        try fm.removeItem(at:shelf.directory)
        try fm.moveItem(at:hold,to:shelf.directory)
        try check(rejected && b.libraryProfile=="main" && shelf.clips.count==4,
                  "Unsafe storage fails before profile state changes")
        try change("delete",["id":"main","confirm":true])
        try await wait("Removing the active original profile opens the chosen primary"){
            b.ready && b.libraryProfile==peer && downloads.shelf?.profile==peer
        }
        try check(!fm.fileExists(atPath:shelf.directory.path) && shelf.clips.isEmpty &&
                  fm.fileExists(atPath:dest.path) && fm.fileExists(atPath:video.path),
                  "Deletion removes internal copies but preserves imports and exports")
        guard let second=downloads.shelf else{throw Failure("Missing second profile")}
        second.setPreference(true)
        try change("reset",["id":peer,"confirm":true])
        try await wait("Reset opens a fresh shelf for the same display identity"){
            b.ready && b.libraryProfile != peer && downloads.shelf?.profile==b.libraryProfile &&
            downloads.shelf?.preferLocal==false && downloads.name=="Segundo perfil"
        }
        try check(!fm.fileExists(atPath:second.directory.path),"A reset removes the previous preference and index")
        let resetID=b.libraryProfile
        downloads.shelf?.setPreference(true)
        try change("create",["name":"Otro perfil"])
        try await wait("Create another profile before wiping the isolated device"){b.ready && b.libraryProfile != resetID}
        let lastID=b.libraryProfile
        downloads.shelf?.setPreference(true)
        try change("resetDevice",["ids":[resetID,lastID],"confirm":true,"confirmation":"RESET"])
        try await wait("Full reset opens an empty library for the fresh device profile"){
            b.ready && ![resetID,lastID].contains(b.libraryProfile) && downloads.shelf?.profile==b.libraryProfile &&
            downloads.shelf?.preferLocal==false
        }
        let retained=try fm.contentsOfDirectory(atPath:root.path)
        try check(retained==[b.libraryProfile],"Full reset removes every old managed folder, including inactive shelves")
        print("OfflineUI · \(passed) checks passed")
    }

    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {try await run();exit(0)}catch{print("FAIL",error);exit(2)}
        }
        app.run()
    }
}
