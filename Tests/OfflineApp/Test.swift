import AppKit
import WebKit

#if !CHECKS
#error("This harness uses test profiles and requires CHECKS")
#endif

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}

private final class Window:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState {.visible}
}

private struct Failure:Error,CustomStringConvertible {
    let description:String
    init(_ text:String){description=text}
}

@main @MainActor private struct Test {
    static var passed=0
    static func run() async throws {
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let video=area.appendingPathComponent("video.mp4"),root=area.appendingPathComponent("library",isDirectory:true)
        let b=Browser(),controller=OfflineController(root:root)
        let window=Window(contentRect:NSRect(x:-9500,y:-9500,width:1010,height:620),styleMask:.borderless,backing:.buffered,defer:false)
        window.contentView=b.view
        window.alphaValue=0
        window.ignoresMouseEvents=true
        window.orderBack(nil)
        defer {
            controller.shutdown()
            window.orderOut(nil)
            let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
            UserDefaults(suiteName:suite)?.removePersistentDomain(forName:suite)
        }
        let content=b.view.configuration.userContentController
        for key in ["nekoCatalog","availability","ratings","platforms","trends","secondOpinion","leaderboard"] {
            content.removeScriptMessageHandler(forName:key,contentWorld:b.world)
        }
        controller.attach(b)
        func script(_ code:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:b.world)
        }
        func until(_ name:String,_ ready:() async throws->Bool) async throws {
            for _ in 0..<130 {
                if try await ready(){
                    passed+=1
                    print("OK",name)
                    return
                }
                if let error=b.error {throw Failure(error)}
                try await Task.sleep(for:.milliseconds(65))
            }
            let state=try? await script("""
                return JSON.stringify({mode:document.querySelector('.np-player')?.dataset.mode,
                  body:document.body.className,reason:document.querySelector('.playerHost')?.innerText?.slice(0,350),
                  seconds:document.querySelector('video')?.currentTime,error:document.querySelector('video')?.error?.code})
                """)
            print("State",state ?? "no response","player",b.watching,"progress",controller.shelf?.clips.first?.seconds ?? -1)
            throw Failure(name)
        }
        func player(_ name:String,_ condition:String) async throws {
            try await until(name){
                try await script("""
                    const q=s=>document.querySelector(s),v=q('video.np-episode'),mode=q('.np-player')?.dataset.mode
                    return Boolean(\(condition))
                    """) as? Bool == true
            }
        }
        b.start()
        try await until("Actual application started with an isolated profile"){b.ready && controller.shelf != nil}
        try await until("Load the bundled display face under the app's offline policy"){
            try await script("""
                const family = getComputedStyle(document.documentElement).getPropertyValue('--neko-display')
                const faces = await document.fonts.load('italic 900 24px ' + family)
                return faces.some(face => face.status === 'loaded' && face.family.includes('Neko Display'))
                """) as? Bool == true
        }
        try await player("Load the app and player without remote catalogs","typeof nekoOffline==='function' && typeof mountPlayer==='function' && !v")
        b.command("downloads")
        try await until("Open Downloads from menu"){controller.panel?.isVisible==true}
        guard let shelf=controller.shelf,let item=OfflineClip.own(video,title:"Library test") else{throw Failure("No library")}
        shelf.enqueue(item,url:video)
        try await until("Imported and verified file"){shelf.available(item.id) != nil && shelf.jobs.isEmpty}
        controller.play(item.id)
        try await player("Decode H.264 in the built-in player","v && !v.paused && mode==='media' && v.currentTime>0.3 && v.videoWidth===640 && v.videoHeight===360 && v.getVideoPlaybackQuality().totalVideoFrames>0")
        try await until("The native session identifies the open video"){shelf.current==item.id && b.watching && controller.panel?.isVisible==false}
        try await player("Read video exclusively through the local media handler","v.currentSrc.startsWith('neko-media://video/') && !q('iframe') && q('.np-title').textContent.includes('Library test')")
        b.command("pause")
        try await player("Pause using the Neko remote","v.paused")
        b.command("forward")
        try await player("Seek locally while paused","v.paused && !v.seeking && v.currentTime>10")
        try await until("Local storage reflects progress"){(shelf.available(item.id)?.0.seconds ?? 0)>10}
        let position=shelf.available(item.id)!.0.seconds
        _=try await script("document.querySelector('.np-back').click()")
        try await until("Closing releases session and permission"){!b.watching && shelf.current==nil}
        try await player("Unmount the player","!v && !mode")
        let disk=try OfflineShelf(root:root,profile:"main")
        try await until("Saved position in index"){disk.available(item.id)?.0.seconds==position}
        b.command("downloads")
        try await until("Open the library again"){controller.panel?.isVisible==true}
        controller.play(item.id)
        try await player("Resume from the saved position","mode==='media' && !v.paused && v.currentTime>=\(position) && v.currentTime<\(position+3) && !v.seeking")
        _=try await script("document.querySelector('.np-details').click()")
        try await until("Player button opens the same library"){controller.panel?.isVisible==true && b.watching && controller.shelf===shelf}
        controller.hide()
        _=try await script("document.querySelector('.np-back').click()")
        try await until("Final closure without player or active copy"){!b.watching && shelf.current==nil}
        b.command("settings")
        try await until("You can delete progress even if there are only imported files"){
            try await script("return document.querySelector('.clear-history')?.disabled===false") as? Bool == true
        }
        _=try await script("document.querySelector('.clear-history').click()")
        try await until("Local progress is preserved before confirmation"){shelf.clips.first?.seconds ?? 0 > 0}
        _=try await script("document.querySelector('.clear-history').click()")
        try await until("Clear progress retains copy and empties local index"){
            guard shelf.clips.first?.seconds==0 else{return false}
            return try OfflineShelf(root:root,profile:"main").available(item.id)?.0.seconds==0
        }
        print("OfflineApp · \(passed) checks passed")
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
