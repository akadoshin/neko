import SwiftUI

// La ventana y sus dos posibles superficies de vídeo conservan su identidad.
struct FloatingWindow: NSViewRepresentable {
    let mini: Bool
    let channel: Bool
    let reduceMotion: Bool

    static let normalMinimum = NSSize(width:860, height:550)
    static let maximum = NSSize(width:720, height:405)
    static func minimum(channel: Bool) -> NSSize {
        channel ? NSSize(width:424, height:239) : NSSize(width:320, height:180)
    }

    func makeNSView(context: Context) -> Host { Host() }
    func updateNSView(_ view: Host, context: Context) {
        view.update(mini:mini, channel:channel, reduceMotion:reduceMotion)
    }

    @MainActor final class Host: NSView {
        @MainActor private struct Snapshot {
            let frame: NSRect
            let displayArea: NSRect?
            let level: NSWindow.Level
            let behavior: NSWindow.CollectionBehavior
            let maximum, aspect, increments: NSSize
            let hides: Bool
            let buttons: [(NSButton,Bool)]
            let autosave: String
            init(_ w:NSWindow) {
                frame=w.frame
                displayArea=w.screen?.visibleFrame
                level=w.level
                behavior=w.collectionBehavior
                maximum=w.maxSize
                aspect=w.aspectRatio
                increments=w.resizeIncrements
                hides=w.hidesOnDeactivate
                autosave=w.frameAutosaveName
                buttons=[NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton]
                    .compactMap { w.standardWindowButton($0) }.map { ($0,$0.isHidden) }
            }
        }

        #if CHECKS
        private let defaults=UserDefaults(suiteName:"local.neko.mini.tests.\(ProcessInfo.processInfo.processIdentifier)")!
        #else
        private let defaults=UserDefaults.standard
        #endif
        private let key="miniWindowFrame"
        private var saved: Snapshot?
        private var mini=false, channel=false, reduceMotion=false, pending=false
        private var geometry: NSRect?
        private var changing=false

        override func viewWillMove(toWindow newWindow: NSWindow?) {
            if let previous=window, newWindow !== previous {
                NotificationCenter.default.removeObserver(self)
                restore(previous, animate:false)
            }
            super.viewWillMove(toWindow:newWindow)
        }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            guard let w=window else { return }
            let nc=NotificationCenter.default
            nc.addObserver(self, selector:#selector(saveFrame), name:NSWindow.didMoveNotification, object:w)
            nc.addObserver(self, selector:#selector(enforceLimits), name:NSWindow.didUpdateNotification, object:w)
            nc.addObserver(self, selector:#selector(enforceLimits), name:NSWindow.willStartLiveResizeNotification, object:w)
            nc.addObserver(self, selector:#selector(resized), name:NSWindow.didResizeNotification, object:w)
            nc.addObserver(self, selector:#selector(saveFrame), name:NSWindow.didEndLiveResizeNotification, object:w)
            nc.addObserver(self, selector:#selector(reconcile), name:NSApplication.didChangeScreenParametersNotification, object:nil)
            nc.addObserver(self, selector:#selector(reconcile), name:NSWindow.didExitFullScreenNotification, object:w)
            nc.addObserver(self, selector:#selector(close), name:NSWindow.willCloseNotification, object:w)
            nc.addObserver(self, selector:#selector(close), name:NSApplication.willTerminateNotification, object:nil)
            reconcile()
        }

        func update(mini:Bool, channel:Bool, reduceMotion:Bool) {
            self.reduceMotion=reduceMotion
            guard mini != self.mini || channel != self.channel else { return }
            self.mini=mini
            self.channel=channel
            reconcile()
        }

        @objc private func close() {
            mini=false
            if let w=window { restore(w, animate:false) }
        }

        @objc private func resized() {
            guard saved != nil && mini && !changing else { return }
            DispatchQueue.main.async { [weak self] in self?.enforceLimits() }
        }

        // SwiftUI recalcula ambos límites al cambiar el contenido o la barra de título.
        @objc private func enforceLimits() {
            guard saved != nil, mini, !changing, let w=window else { return }
            let minimum=FloatingWindow.minimum(channel:channel)
            if w.minSize != minimum {w.minSize=minimum}
            if w.maxSize != maximum {w.maxSize=maximum}
        }

        @objc private func saveFrame() {
            guard let w=window, saved != nil, !changing, mini,
                  w.frame.width<=maximum.width+1, w.frame.height<=maximum.height+1 else { return }
            geometry=w.frame
        }

        @objc private func reconcile() {
            guard !pending else { return }
            pending=true
            // Esperar a que SwiftUI aplique el tamaño mínimo del nuevo modo.
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.pending=false
                guard let w=self.window else { return }
                let animate=w.isVisible && !self.reduceMotion && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
                if self.mini {
                    if !w.styleMask.contains(.fullScreen) { self.compact(w,animate:animate && self.saved == nil) }
                } else {
                    self.restore(w,animate:animate)
                }
            }
        }

        private func compact(_ w:NSWindow, animate:Bool) {
            changing=true
            defer { changing=false }
            if saved == nil {
                let snapshot=Snapshot(w)
                saved=snapshot
                if !w.frameAutosaveName.isEmpty { _=w.setFrameAutosaveName("") }
                for (button,_) in snapshot.buttons { button.isHidden=true }
                w.level = .floating
                w.hidesOnDeactivate=false
                w.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary]
                geometry=defaults.string(forKey:key).map(NSRectFromString)
            }
            let previous=geometry.flatMap { box in
                NSScreen.screens.first { $0.frame.contains(NSPoint(x:box.midX,y:box.midY)) }
            }
            guard let area=(previous ?? w.screen ?? NSScreen.main)?.visibleFrame else { return }
            let minimum=FloatingWindow.minimum(channel:channel)
            w.minSize=minimum
            let target=Self.compactFrame(geometry, area:area, minimum:minimum)
            w.setFrame(target,display:true,animate:animate)
            w.maxSize=maximum
            w.aspectRatio=NSSize(width:16,height:9)
            geometry=w.frame
            DispatchQueue.main.async { [weak self] in self?.enforceLimits() }
        }

        private func restore(_ w:NSWindow, animate:Bool) {
            guard let old=saved else { return }
            saved=nil
            if let geometry { defaults.set(NSStringFromRect(geometry),forKey:key) }
            if old.aspect.width>0 && old.aspect.height>0 { w.aspectRatio=old.aspect }
            else { w.resizeIncrements=old.increments }
            w.maxSize=old.maximum
            w.minSize=normalMinimum
            w.collectionBehavior=old.behavior
            w.level=old.level
            w.hidesOnDeactivate=old.hides
            if !w.styleMask.contains(.fullScreen) {
                let screen=NSScreen.screens.first { $0.frame.contains(NSPoint(x:old.frame.midX,y:old.frame.midY)) }
                let area=(screen ?? w.screen ?? NSScreen.main)?.visibleFrame
                let frame=area.map { old.displayArea == $0 ? old.frame : Self.fit(old.frame,in:$0) } ?? old.frame
                w.setFrame(frame,display:true,animate:animate)
            }
            for (button,hidden) in old.buttons { button.isHidden=hidden }
            if !old.autosave.isEmpty { _=w.setFrameAutosaveName(old.autosave) }
        }

        static func compactFrame(_ frame:NSRect?,area:NSRect,minimum:NSSize) -> NSRect {
            let prior=frame.flatMap { $0.width.isFinite && $0.minX.isFinite && $0.minY.isFinite && $0.width>0 ? $0 : nil }
            let width=max(minimum.width,min(prior?.width ?? 440,maximum.width,area.width,area.height*16/9))
            let height=max(minimum.height,(width*9/16).rounded())
            let anchor=prior.flatMap { $0.intersects(area) ? $0.origin : nil }
            let point=anchor ?? NSPoint(x:area.maxX-width-24,y:area.minY+24)
            return fit(NSRect(origin:point,size:NSSize(width:width,height:height)),in:area)
        }

        static func fit(_ frame:NSRect,in area:NSRect) -> NSRect {
            let width=min(frame.width,area.width), height=min(frame.height,area.height)
            return NSRect(x:min(max(frame.minX,area.minX),area.maxX-width),
                          y:min(max(frame.minY,area.minY),area.maxY-height),width:width,height:height)
        }
    }
}
