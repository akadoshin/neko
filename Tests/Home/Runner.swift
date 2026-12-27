#if CHECKS || OPINION_TESTS
#error("Inicio requiere la configuración de producción")
#endif
import Cocoa
import WebKit

@MainActor private final class HomeWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor @main enum HomeJourney {
    typealias Row = [String:Any]
    enum Issue: Error { case profile, timeout, invalid, privateImage }
    static let output=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
    static let clock=ProcessInfo.processInfo
    static var stage="start"
    static var window:NSWindow!
    static var current=""
    static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        guard let domain=Bundle.main.bundleIdentifier,domain.hasPrefix("local.neko.homeqa."),
              SecondOpinion.providers.isEmpty, UserDefaults.standard.persistentDomain(forName:domain)?.isEmpty != false else {exit(2)}
        Task { @MainActor in
            var ok=false
            do {
                try await run()
                ok=true
            } catch {emit(["error":String(describing:error),"stage":stage,"profile":current])}
            UserDefaults.standard.removePersistentDomain(forName:domain)
            UserDefaults.standard.synchronize()
            if let home=FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask).first {
                let own=home.appendingPathComponent(domain,isDirectory:true)
                if own.lastPathComponent==domain { try? FileManager.default.removeItem(at:own) }
            }
            exit(ok ? 0:1)
        }
        app.run()
    }
    static func emit(_ row:Row) {
        if let data=try? JSONSerialization.data(withJSONObject:row,options:.sortedKeys) {
            FileHandle.standardOutput.write(Data("HOME ".utf8)+data+Data([10]))
        }
    }
    static func encode(_ row:Row) throws -> String {
        String(decoding:try JSONSerialization.data(withJSONObject:row),as:UTF8.self)
    }
    static func createProfiles() throws -> [(String,String)] {
        let source=try Data(contentsOf:URL(fileURLWithPath:"profiles.json"))
        guard let rows=try JSONSerialization.jsonObject(with:source) as? [Row],(1...8).contains(rows.count) else {throw Issue.profile}
        let store=ProfileStore(.standard)
        var ids=[(String,String)]()
        for (i,row) in rows.enumerated() {
            guard let key=row["key"] as? String, key.range(of:"^[a-z]{1,24}$",options:.regularExpression) != nil,
                  let name=row["name"] as? String, let state=row["state"] as? Row else {throw Issue.profile}
            try store.change(encode(["action":i==0 ? "edit":"create","id":store.id,"active":store.id,
                                     "name":name,"color":i,"avatar":i]))
            UserDefaults.standard.set(try JSONSerialization.data(withJSONObject:state),forKey:store.key("shelfUnified"))
            ids.append((key,store.id))
        }
        try store.change(encode(["action":"switch","id":"main","active":store.id]))
        return ids
    }
    @discardableResult static func js(_ b:Browser,_ source:String) async throws -> Any? {
        try await b.view.callAsyncJavaScript("const d=s=>document.querySelector(s);"+source,arguments:[:],in:nil,contentWorld:b.world)
    }
    static func until(_ b:Browser,_ condition:String,_ limit:Double=28.0) async throws {
        let end=clock.systemUptime+limit
        while clock.systemUptime<end {
            if b.ready, (try? await js(b,"return !!("+condition+")")) as? Bool == true {return}
            if let error=b.error {emit(["startup":error]);throw Issue.invalid}
            try await Task.sleep(for:.milliseconds(45))
        }
        throw Issue.timeout
    }
    static func inspect(_ b:Browser) async throws -> Row {
        let probe=try String(contentsOfFile:"inspect.js",encoding:.utf8)
        guard let value=try await js(b,probe) as? String,
              let state=try JSONSerialization.jsonObject(with:Data(value.utf8)) as? Row else {throw Issue.invalid}
        guard state["privateImages"] as? Int==0 else {throw Issue.privateImage}
        return state
    }
    static func capture(_ view:WKWebView, _ file:String) async throws {
        let config=WKSnapshotConfiguration()
        config.snapshotWidth=NSNumber(value:Int(view.frame.width))
        config.afterScreenUpdates=false
        let image=try await view.takeSnapshot(configuration:config)
        let width=Int(view.frame.width), height=Int(view.frame.height)
        guard let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:width,pixelsHigh:height,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0),
              let context=NSGraphicsContext(bitmapImageRep:rep) else {throw Issue.invalid}
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=context
        context.imageInterpolation = .high
        image.draw(in:NSRect(x:0,y:0,width:width,height:height))
        NSGraphicsContext.restoreGraphicsState()
        guard let bytes=rep.representation(using:.png,properties:[:]) else {throw Issue.invalid}
        try bytes.write(to:output.appendingPathComponent(file+".png"),options:.atomic)
    }
    static func run() async throws {
        let profiles=try createProfiles()
        let coverage=FileManager.default.fileExists(atPath:"coverage.js") ? try String(contentsOfFile:"coverage.js",encoding:.utf8):nil
        let editorial=FileManager.default.fileExists(atPath:"editorial.js") ? try String(contentsOfFile:"editorial.js",encoding:.utf8):nil
        let b=Browser()
        let frame=NSRect(x:-9000,y:-9000,width:1280,height:805)
        window=HomeWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        window.ignoresMouseEvents=true
        window.isExcludedFromWindowsMenu=true
        window.isRestorable=false
        window.isReleasedWhenClosed=false
        window.alphaValue=0
        window.contentView=b.view
        b.view.frame=NSRect(origin:.zero,size:frame.size)
        NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
        for (key,id) in profiles {
            current=key
            stage="switch"
            window.setContentSize(frame.size)
            let start=clock.systemUptime
            if id=="main" {b.start()} else {
                try await js(b,"nekoCommand('profile');d('.ns-switch[data-id=\"\(id)\"]').click()")
            }
            stage="first"
            try await until(b,"globalThis.profileBook?.active==='\(id)' && d('.homepage') && d('.slide:not(.out) .hero-title')")
            let first=Int((clock.systemUptime-start)*1000)
            let initial=try await inspect(b)
            emit(["first":key,"first_ms":first,"hero":initial["hero"] ?? "","engine":initial["engine"] ?? ""])
            stage="final"
            // Dar cabida a una mejora asíncrona sin considerar estable el primer dibujo.
            try await Task.sleep(for:.milliseconds(650))
            try await until(b,"d('.homepage').dataset.engine!=='pending'",24)
            let settled=Int((clock.systemUptime-start)*1000)
            try await Task.sleep(for:.milliseconds(800))
            try await js(b,"await Promise.race([Promise.allSettled([...document.querySelectorAll('.slide:not(.out) img')].map(img=>img.decode())),new Promise(r=>setTimeout(r,1500))])")
            var report:Row=["profile":key,"first_ms":first,"settled_ms":settled,"model":Companion.status,
                            "initialHero":initial["hero"] ?? "","initialEngine":initial["engine"] ?? ""]
            for w in [1280,860] {
                stage=String(w)
                if w==860 {window.setContentSize(NSSize(width:860,height:550))}
                try await until(b,"innerWidth===\(w) && !d('.slide.out')",6)
                try await Task.sleep(for:.milliseconds(180))
                report[String(w)]=try await inspect(b)
                try await capture(b.view,key+"-"+String(w))
                if let coverage {
                    stage="genres-"+String(w)
                    guard let response=try await js(b,coverage) as? String,
                          let detail=try JSONSerialization.jsonObject(with:Data(response.utf8)) as? Row else {throw Issue.invalid}
                    report["genres"+String(w)]=detail
                    if detail["preview"] as? String != nil {
                        _=try await inspect(b)
                        try await capture(b.view,key+"-genre-"+String(w))
                    }
                    stage="restore-"+String(w)
                    try await js(b,"d('.nh-scope')?.click();d('#main').scrollTo({top:0,behavior:'instant'})")
                    try await until(b,"d('.homepage').dataset.engine!=='pending' && !d('.slide.out')",24)
                    try await Task.sleep(for:.milliseconds(200))
                }
            }
            if let editorial {
                var checks:Row=[:]
                let areas=key=="shelf" ? ["library","filter","preferences","privacy","empty"] : ["collection","quick","ratings","podium","detail","news"]
                for area in areas {
                    for w in [1280,860] {
                        stage=area+"-"+String(w)
                        window.setContentSize(w == 860 ? NSSize(width:860,height:550) : frame.size)
                        try await until(b,"innerWidth===\(w)",6)
                        try await Task.sleep(for:.milliseconds(230))
                        let query="const area='\(area)';"+editorial
                        guard let response=try await js(b,query) as? String,
                              let detail=try JSONSerialization.jsonObject(with:Data(response.utf8)) as? Row else {throw Issue.invalid}
                        checks[stage]=detail
                        guard detail["privateImages"] as? Bool == false else {throw Issue.privateImage}
                        if detail["ready"] as? Bool == true {try await capture(b.view,key+"-"+stage)}
                        if area=="detail" {
                            try await js(b,"d('.close-details')?.click()")
                            try await until(b,"!d('.nd-flight') && !d('.nd-transit') && !d('.sheet') && !d('#main').inert && document.activeElement.matches('.nk-contender .hit')",4)
                        }
                    }
                }
                report["editorial"]=checks
            } else if key=="fantasia" || key=="romance" || key=="progreso" {
                let probe=try String(contentsOfFile:"interact.js",encoding:.utf8)
                if let result=try await js(b,probe) as? String {
                    report["interactions"]=try JSONSerialization.jsonObject(with:Data(result.utf8))
                }
                if (report["interactions"] as? Row)?["shelf"] as? Bool == true {
                    _=try await inspect(b)
                    try await capture(b.view,key+"-rows-860")
                }
            }
            emit(report)
        }
    }
}
