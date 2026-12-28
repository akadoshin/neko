import SwiftUI
import WebKit

struct Surface: NSViewRepresentable {
    let view: WKWebView
    func makeNSView(context: Context) -> WKWebView { view }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

private final class WindowHandle:NSView {
    var restore:(()->Void)?
    override var mouseDownCanMoveWindow:Bool { true }
    override func acceptsFirstMouse(for event:NSEvent?) -> Bool { restore != nil }
    override func mouseDown(with event:NSEvent) {
        if event.clickCount == 2, let restore { restore() }
        else if event.clickCount == 2 { window?.zoom(nil) }
        else { window?.performDrag(with:event) }
    }
}
private struct DragArea:NSViewRepresentable {
    var restore:(()->Void)? = nil
    func makeNSView(context:Context) -> NSView { WindowHandle() }
    func updateNSView(_ nsView:NSView, context:Context) { (nsView as? WindowHandle)?.restore=restore }
}

struct Shell: View {
    @ObservedObject var b: Browser
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body: some View {
        let minimum=b.mini ? FloatingWindow.minimum(channel:b.activeChannel != nil) : FloatingWindow.normalMinimum
        ZStack(alignment:.top) {
            Color(white:0.045)
            Surface(view:b.view)
                .allowsHitTesting(b.activeChannel == nil && b.error == nil)
                .accessibilityHidden(b.activeChannel != nil || b.error != nil)
            if b.error == nil {
                DragArea(restore:b.mini ? { b.setMini(false) } : nil)
                    .frame(height:b.mini ? 26 : b.activeChannel != nil ? 14 : 17)
                    .padding(.trailing,b.mini ? 162 : 0)
                    .accessibilityHidden(true).zIndex(2)
            } else {
                VStack(spacing:16) {
                    if let url = Bundle.main.url(forResource:"mark",withExtension:"svg"), let logo = NSImage(contentsOf:url) {
                        Image(nsImage:logo).resizable().scaledToFit().frame(width:70,height:70)
                            .rotationEffect(.degrees(-7)).accessibilityHidden(true)
                    }
                    Text(NekoLanguage.text("Neko couldn't start")).font(.system(size:34,weight:.black).italic())
                    Text(b.error ?? "").foregroundStyle(.secondary).multilineTextAlignment(.center)
                        .frame(maxWidth:490).textSelection(.enabled)
                    Button { b.start(force:true) } label: { Label(NekoLanguage.text("Try again"),systemImage:"arrow.clockwise") }
                        .buttonStyle(ServiceButton(accent:true)).keyboardShortcut(.defaultAction).padding(.top,8)
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
                    .background(RadialGradient(colors:[Color(red:0.19,green:0.125,blue:0.12),Color(red:0.06,green:0.06,blue:0.075)],center:.center,startRadius:0,endRadius:400))
            }
            if let request = b.activeChannel, let video = ChannelVideo(request.url) {
                ChannelView(video:video, title:request.title, resume:request.resume, startPaused:request.startPaused,
                            mini:b.mini, onMini:{ b.setMini(!b.mini) }, onCast:{ b.command("cast") },
                            onEvent:{ type,seconds,duration in
                               b.channelEvent(request,type:type,seconds:seconds,duration:duration)
                            },
                            onClose:{ b.closeChannel(request) })
                    .environment(b.loadingAppearance)
                    .id(request.id)
                    .zIndex(1)
            }
        }
            // In mini mode, the native aspect ratio determines height without the hidden title bar.
            .frame(minWidth:minimum.width,minHeight:b.mini ? 1 : minimum.height)
            .background(FloatingWindow(mini:b.mini,channel:b.activeChannel != nil,reduceMotion:reduced)
                .allowsHitTesting(false).accessibilityHidden(true))
            .preferredColorScheme(.dark).ignoresSafeArea()
            .onAppear {
                b.start()
                #if CHECKS
                Task { @MainActor in await Checks.run(b) }
                #endif
            }
            .onReceive(NotificationCenter.default.publisher(for:NSWindow.willEnterFullScreenNotification)) { event in
                if b.mini, let w=event.object as? NSWindow, w === b.view.window { b.setMini(false) }
            }
            .onReceive(NotificationCenter.default.publisher(for:NSWindow.didEnterFullScreenNotification)) { event in
                if let w=event.object as? NSWindow, w === b.view.window { b.command("entered") }
            }
            .onReceive(NotificationCenter.default.publisher(for:NSWindow.didExitFullScreenNotification)) { event in
                if let w=event.object as? NSWindow, w === b.view.window { b.command("exited") }
            }
    }
}
