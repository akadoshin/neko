import AppKit
import Combine

/// Keep the session and views in the original window. The external display
/// shows the full surface and the remote stays on the other desktop.
@MainActor final class TVWindow:NSObject,ObservableObject {
    @Published private(set) var screens:[NSScreen]
    @Published private(set) var active=false
    @Published private(set) var target:NSScreen?
    var onRestore:(()->Void)?

    private struct Saved {
        let frame:NSRect
        let screenID:CGDirectDisplayID?
        let area:NSRect?
        let style:NSWindow.StyleMask
        let level:NSWindow.Level
        let behavior:NSWindow.CollectionBehavior
        let movable:Bool
        let hides:Bool
        let shadow:Bool
        let autosave:String
        let title:NSWindow.TitleVisibility
        let transparent:Bool
        let separator:NSTitlebarSeparatorStyle
        let buttons:[(NSWindow.ButtonType,Bool)]

        @MainActor init(_ window:NSWindow) {
            frame=window.frame
            screenID=window.screen.flatMap(TVWindow.identifier)
            area=window.screen?.visibleFrame
            style=window.styleMask
            level=window.level
            behavior=window.collectionBehavior
            movable=window.isMovable
            hides=window.hidesOnDeactivate
            shadow=window.hasShadow
            autosave=window.frameAutosaveName
            title=window.titleVisibility
            transparent=window.titlebarAppearsTransparent
            separator=window.titlebarSeparatorStyle
            buttons=[NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton].compactMap { type in
                window.standardWindowButton(type).map { (type,$0.isHidden) }
            }
        }
    }

    private weak var player:NSWindow?
    private var saved:Saved?
    private var destination:CGDirectDisplayID?
    private var adjusting=false
    private var minimumDisplays=2
    private let displays:@MainActor ()->[NSScreen]
    private let center=NotificationCenter.default

    init(displays:@escaping @MainActor ()->[NSScreen] = {NSScreen.screens}) {
        self.displays=displays
        screens=displays()
        super.init()
        center.addObserver(self,selector:#selector(displayChange),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        center.addObserver(self,selector:#selector(ending),name:NSApplication.willTerminateNotification,object:nil)
    }

    static func identifier(_ screen:NSScreen)->CGDirectDisplayID? {
        (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
    }

    @discardableResult func present(_ window:NSWindow,on screen:NSScreen)->Bool {
        // Query AppKit again on selection. The user may have disconnected or
        // replaced an output while the panel was open.
        let available=displays()
        #if CHECKS
        // Allow a hidden window in a single-display test harness.
        if !active {minimumDisplays=available.count==1 ? 1:2}
        #endif
        guard available.count>=minimumDisplays,!window.styleMask.contains(.fullScreen),window.attachedSheet==nil,
              !active || player === window,let id=Self.identifier(screen),
              let live=available.first(where:{Self.identifier($0)==id}),
              fits(window,on:live) else{return false}
        if window.isMiniaturized {window.deminiaturize(nil)}
        if saved==nil {
            saved=Saved(window)
            player=window
            if !window.frameAutosaveName.isEmpty {_=window.setFrameAutosaveName("")}
            center.addObserver(self,selector:#selector(ending),name:NSWindow.willCloseNotification,object:window)
            center.addObserver(self,selector:#selector(frameChanged),name:NSWindow.didResizeNotification,object:window)
            center.addObserver(self,selector:#selector(frameChanged),name:NSWindow.didMoveNotification,object:window)
        }
        destination=id
        target=live
        active=true
        fit(window,to:live)
        #if !CHECKS
        window.orderFront(nil)
        #endif
        return true
    }

    private func fits(_ w:NSWindow,on screen:NSScreen)->Bool {
        let size=screen.frame.size
        return size.width>=w.minSize.width && size.height>=w.minSize.height &&
            size.width<=w.maxSize.width && size.height<=w.maxSize.height
    }

    private func fit(_ window:NSWindow,to screen:NSScreen) {
        guard !adjusting,saved != nil else{return}
        adjusting=true
        defer {adjusting=false}
        // AppKit clips titled windows to the desktop area even with a transparent
        // title bar. Remove it entirely for a secondary display.
        if window.styleMask != .borderless {window.styleMask = .borderless}
        window.isMovable=false
        window.hasShadow=false
        window.hidesOnDeactivate=false
        window.collectionBehavior=[.fullScreenNone,.managed]
        window.level = .statusBar
        let frame=screen.frame
        if window.frame != frame {window.setFrame(frame,display:true)}
    }

    @objc private func displayChange(){
        screens=displays()
        guard active else{return}
        guard screens.count>=minimumDisplays,let player,let destination,
              let live=screens.first(where:{Self.identifier($0)==destination}),
              fits(player,on:live) else{restore();return}
        target=live
        fit(player,to:live)
    }

    @objc private func frameChanged(){
        guard !adjusting,active else{return}
        // When a display disconnects, AppKit may move its windows before
        // reporting the change.
        let available=displays()
        guard available.count>=minimumDisplays,let player,let destination,
              let live=available.first(where:{Self.identifier($0)==destination}),
              fits(player,on:live) else{restore();return}
        if player.frame != live.frame {fit(player,to:live)}
    }

    @objc private func ending(){restore()}

    func restore(){
        guard let previous=saved else{return}
        saved=nil
        destination=nil
        target=nil
        active=false
        let window=player
        player=nil
        for name in [NSWindow.willCloseNotification,NSWindow.didResizeNotification,NSWindow.didMoveNotification] {
            center.removeObserver(self,name:name,object:window)
        }
        if let window {
            if window.styleMask != previous.style {window.styleMask=previous.style}
            window.collectionBehavior=previous.behavior
            window.level=previous.level
            window.isMovable=previous.movable
            window.hidesOnDeactivate=previous.hides
            window.hasShadow=previous.shadow
            window.titleVisibility=previous.title
            window.titlebarAppearsTransparent=previous.transparent
            window.titlebarSeparatorStyle=previous.separator
            let available=displays()
            let original=available.first {Self.identifier($0)==previous.screenID}
            let live=original ?? available.first ?? NSScreen.screens.first
            let frame=Self.returnFrame(previous.frame,from:previous.area,to:live?.visibleFrame)
            if !window.styleMask.contains(.fullScreen) {window.setFrame(frame,display:true)}
            for (type,hidden) in previous.buttons {window.standardWindowButton(type)?.isHidden=hidden}
            if !previous.autosave.isEmpty {_=window.setFrameAutosaveName(previous.autosave)}
        }
        onRestore?()
    }

    static func returnFrame(_ frame:NSRect,from source:NSRect?,to destination:NSRect?)->NSRect{
        guard let destination,source != destination else{return frame}
        var box=frame
        if let source {
            box.origin.x+=destination.minX-source.minX
            box.origin.y+=destination.maxY-source.maxY
        }
        box.size.width=min(box.width,destination.width)
        box.size.height=min(box.height,destination.height)
        box.origin.x=min(max(box.minX,destination.minX),destination.maxX-box.width)
        box.origin.y=min(max(box.minY,destination.minY),destination.maxY-box.height)
        return box
    }
}
