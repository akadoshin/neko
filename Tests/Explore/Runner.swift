#if CHECKS || OPINION_TESTS
#error("Explorar requiere la configuración de producción")
#endif
import Cocoa
import WebKit

@MainActor private final class ExploreWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor @main enum ExploreJourney {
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
        guard let domain=Bundle.main.bundleIdentifier,domain.hasPrefix("local.neko.exploreqa."),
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
            FileHandle.standardOutput.write(Data("QA ".utf8)+data+Data([10]))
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
        let b=Browser()
        let frame=NSRect(x:-9000,y:-9000,width:1280,height:805)
        window=ExploreWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        window.ignoresMouseEvents=true
        window.isExcludedFromWindowsMenu=true
        window.isRestorable=false
        window.isReleasedWhenClosed=false
        window.alphaValue=0
        window.contentView=b.view
        b.view.frame=NSRect(origin:.zero,size:frame.size)
        NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
        let probe=try String(contentsOfFile:"interact.js",encoding:.utf8)
        let scenarios=try Data(contentsOf:URL(fileURLWithPath:"journey.json"))
        guard let steps=try JSONSerialization.jsonObject(with:scenarios) as? [Row],
              let (key,id)=profiles.first else {throw Issue.invalid}
        current=key
        b.start()
        try await until(b,"globalThis.profileBook?.active==='\(id)' && d('.homepage')")
        try await js(b,probe)
        emit(["model":Companion.status,"profile":key])
        for step in steps {
            guard let name=step["name"] as? String, name.range(of:"^[a-z0-9-]+$",options:.regularExpression) != nil else {throw Issue.invalid}
            stage=name
            let start=clock.systemUptime
            if let width=step["width"] as? Int {
                window.setContentSize(NSSize(width:width,height:width==860 ? 550 : 805))
                try await until(b,"innerWidth===\(width)",8)
            }
            do {
                if let key=step["switch"] as? String {
                    guard let (_,id)=profiles.first(where:{$0.0==key}) else {throw Issue.profile}
                    try await js(b,"nekoCommand('profile');d('.ns-switch[data-id=\"\(id)\"]').click()")
                    current=key
                    try await until(b,"globalThis.profileBook?.active==='\(id)' && d('.homepage')")
                    try await js(b,probe)
                }
                if let action=step["action"] as? String {try await js(b,action)}
                if let condition=step["wait"] as? String {
                    try await until(b,condition,step["limit"] as? Double ?? 18)
                }
                let elapsed=Int((clock.systemUptime-start)*1000)
                try await Task.sleep(for:.milliseconds(step["delay"] as? Int ?? 350))
                var report=try await inspect(b)
                report["name"]=stage
                report["profile"]=current
                report["elapsed_ms"]=elapsed
                if step["capture"] as? Bool == true {try await capture(b.view,name)}
                emit(report)
            } catch {
                if let available=try? await inspect(b) {
                    emit(["snapshot":available,"stage":stage])
                    try? await capture(b.view,stage+"-error")
                }
                throw error
            }
        }
    }
}
