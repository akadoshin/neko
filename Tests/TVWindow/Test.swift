import SwiftUI
import WebKit

#if !CHECKS
#error("Compile with CHECKS to prevent test windows from coming to the fore")
#endif
private struct Video: NSViewRepresentable {
    let web:WKWebView
    func makeNSView(context:Context)->WKWebView {web}
    func updateNSView(_ view:WKWebView,context:Context){}
}
private final class TestWindow:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState: NSWindow.OcclusionState {.visible}
}
@main @MainActor private struct Test {
    static var passed=0
    static func check(_ ok:Bool,_ label:String){
        guard ok else{print("FAIL",label);exit(1)}
        passed+=1
        print("OK",label)
    }
    static func run() async throws {
        guard let display=NSScreen.screens.first else{throw URLError(.resourceUnavailable)}
        let area=display.visibleFrame
        let w=TestWindow(contentRect:NSRect(x:area.minX+20,y:area.minY+20,width:960,height:588),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent=true
        w.isReleasedWhenClosed=false
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback=[]
        let web=WKWebView(frame:.zero,configuration:cfg)
        let host=NSHostingView(rootView:Video(web:web).ignoresSafeArea().frame(minWidth:860,minHeight:550))
        host.sizingOptions=[.minSize]
        w.contentView=host
        w.alphaValue=0
        w.ignoresMouseEvents=true
        w.orderBack(nil)
        defer {w.orderOut(nil)}
        let base=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        web.loadFileURL(base.appendingPathComponent("video.html"),allowingReadAccessTo:base)
        for _ in 0..<60 where web.isLoading {try await Task.sleep(for:.milliseconds(100))}
        let token=try await web.callAsyncJavaScript("""
            const video=document.querySelector('video')
            window.media=video
            window.pauseCount=0
            window.id=Math.random()
            video.addEventListener('pause',()=>pauseCount++)
            video.muted=true
            await video.play()
            return window.id
        """,arguments:[:],in:nil,contentWorld:.page)
        var last=0.0
        var frames=0
        func video(_ label:String) async throws {
            try await Task.sleep(for:.milliseconds(540))
            // In transparent test windows WebKit can update its counter
            // less frequently than playback clock ticks.
            for _ in 0..<12 {
                let count=try await web.evaluateJavaScript("media.getVideoPlaybackQuality().totalVideoFrames") as? Int ?? 0
                if count>frames {break}
                try await Task.sleep(for:.milliseconds(110))
            }
            let response=try await web.callAsyncJavaScript("""
                return {id,same:media===document.querySelector('video'),time:media.currentTime,pauses:pauseCount,playing:!media.paused,frames:media.getVideoPlaybackQuality().totalVideoFrames}
            """,arguments:[:],in:nil,contentWorld:.page)
            guard let v=response as? [String:Any],let at=v["time"] as? Double,let decoded=v["frames"] as? Int else{throw URLError(.badServerResponse)}
            print(label,"t",at,"fotogramas",decoded,"pausas",v["pauses"] ?? "-",w.frame,web.frame)
            check(v["same"] as? Bool==true && token as? Double==v["id"] as? Double && web.window===w,label+" · same video, session and window")
            check(v["pauses"] as? Int==0 && v["playing"] as? Bool==true && at>last && decoded>0 && decoded>=frames,label+" · H.264 playback advances without pausing")
            last=at;frames=decoded
        }
        try await video("Inicio")
        let old=w.frame,level=w.level,behavior=w.collectionBehavior,shadow=w.hasShadow
        let movable=w.isMovable,mask=w.styleMask,hidden=w.standardWindowButton(.closeButton)?.isHidden
        var list=[display]
        var exits=0
        let tv=TVWindow(displays:{list})
        let nc=NotificationCenter.default
        tv.onRestore={exits+=1}
        check(!tv.active && tv.screens.count==1 && tv.target==nil && w.frame==old,"Do not move the window by listing destinations")
        check(TVWindow.identifier(display) != nil && TVWindow().screens.count==NSScreen.screens.count,"AppKit identifier and destinations")
        list=[]
        check(!tv.present(w,on:display) && !tv.active && w.frame==old,"Reject a disconnected output during selection")
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(tv.screens.isEmpty && exits==0,"Refresh outputs during selection")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(!tv.active && tv.screens.count==1 && w.frame==old,"Reconnection without automatic activation")
        check(tv.present(w,on:display) && tv.active,"Test rig with one physical display")
        tv.restore()
        exits=0
        // Use the same physical panel in both roles to test live style changes
        // without configuring, occupying or registering another display.
        list=[display,display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(tv.present(w,on:display) && tv.active && tv.target===display,"Explicit choice")
        try await video("Presentación")
        check(w.frame==display.frame && web.frame.size==display.frame.size,"The video covers the screen")
        check(w.styleMask.isEmpty && !w.hasShadow && !w.isMovable && w.level == .statusBar,"External presentation without frame or shadow")
        let other=NSWindow(contentRect:.zero,styleMask:[],backing:.buffered,defer:false)
        check(!tv.present(other,on:display),"Video window is not replaced")
        nc.post(name:NSWindow.willCloseNotification,object:other)
        check(tv.active && exits==0,"The control windows are independent")
        check(tv.present(w,on:display) && exits==0,"Repeated selection preserves origin")
        w.setFrame(old,display:true)
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        try await video("Reajuste")
        check(w.frame==display.frame && tv.active,"Reset of the output area")
        tv.restore()
        tv.restore()
        try await video("Regreso")
        check(!tv.active && tv.target==nil && w.frame==old && exits==1,"Restore original frame once")
        check(w.styleMask==mask && w.canBecomeKey && w.collectionBehavior==behavior && w.level==level && w.isMovable==movable && w.hasShadow==shadow && w.standardWindowButton(.closeButton)?.isHidden==hidden,"Recover buttons and behavior")
        check(tv.present(w,on:display),"Second presentation")
        list=[]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        try await video("Simulated disconnection")
        check(frames>12,"Actual video frames decoded")
        check(w.frame==old && !tv.active && tv.screens.isEmpty && exits==2,"Simulated screen removal")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        list=[display,display]
        check(!tv.active && tv.present(w,on:display),"The output is only activated when you choose it again")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(w.frame==old && !tv.active && exits==3 && w.canBecomeKey,"Return to retain controls when only one screen remains")
        list=[display,display]
        check(tv.present(w,on:display),"Prepare closure test")
        nc.post(name:NSWindow.willCloseNotification,object:w)
        check(w.frame==old && !tv.active && exits==4,"Player closure")
        check(tv.present(w,on:display),"Other presentation")
        nc.post(name:NSApplication.willTerminateNotification,object:NSApp)
        check(w.frame==old && !tv.active && exits==5,"Closing of Neko")
        let origin=NSRect(x:-2300,y:150,width:1900,height:1000)
        let dest=NSRect(x:110,y:-180,width:1280,height:720)
        let small=NSRect(x:-2280,y:470,width:880,height:620)
        let fit=TVWindow.returnFrame(small,from:origin,to:dest)
        check(dest.contains(fit) && fit.minX==dest.minX+20 && fit.maxY==dest.maxY-60,"Relocation according to left and upper margin")
        check(TVWindow.returnFrame(origin,from:origin,to:dest)==dest,"Adjust to lower resolution")
        check(TVWindow.returnFrame(small,from:origin,to:origin)==small,"Keep position without screen changes")
        print("TVWindow · \(passed) checks passed")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)}catch{print("FAIL",error);exit(2)}
        }
        app.run()
    }
}
