import AppKit
import SwiftUI
import WebKit

@MainActor enum NekoMark {
    static let together:NSImage = {
        guard let url=Bundle.main.url(forResource:"duo",withExtension:"svg"),
              let icon=NSImage(contentsOf:url) else{return menu}
        icon.size=NSSize(width:28,height:18.375)
        return icon
    }()
    static let menu:NSImage = {
        let size=NSSize(width:20,height:18)
        let image=NSImage(size:size)
        image.lockFocus()
        defer { image.unlockFocus() }
        if let url=Bundle.main.url(forResource:"menu",withExtension:"svg"),let logo=NSImage(contentsOf:url) {
            logo.draw(in:NSRect(x:0,y:-1,width:20,height:20))
        } else {
            NSImage(systemSymbolName:"cat.fill",accessibilityDescription:nil)?.draw(in:NSRect(origin:.zero,size:size))
        }
        image.isTemplate=true
        return image
    }()
    static func playing(_ item:PlaybackDesk.Item?)->NSImage {
        guard let item, item.mode=="media" || item.mode=="channel" else{return menu}
        let image=NSImage(size:NSSize(width:39,height:18))
        image.lockFocus()
        menu.draw(at:.zero,from:.zero,operation:.sourceOver,fraction:1)
        let origin=NSPoint(x:30,y:9)
        let ring=NSBezierPath(ovalIn:NSRect(x:23,y:2,width:14,height:14))
        ring.lineWidth=1.5
        NSColor.black.withAlphaComponent(0.3).setStroke()
        ring.stroke()
        NSColor.black.set()
        if item.duration>0 {
            let arc=NSBezierPath()
            arc.lineWidth=1.7
            arc.lineCapStyle = .round
            arc.appendArc(withCenter:origin,radius:7,startAngle:90,endAngle:90-360*min(1,item.seconds/item.duration),clockwise:true)
            arc.stroke()
        }
        if item.paused {
            for x in [27.3,30.8] {NSBezierPath(roundedRect:NSRect(x:x,y:5.8,width:1.9,height:6.4),xRadius:0.5,yRadius:0.5).fill()}
        }else{
            let shape=NSBezierPath()
            shape.move(to:NSPoint(x:28,y:5.6))
            shape.line(to:NSPoint(x:33.5,y:9))
            shape.line(to:NSPoint(x:28,y:12.4))
            shape.close()
            shape.fill()
        }
        image.unlockFocus()
        image.isTemplate=true
        return image
    }
}

struct MenuGlyph:View {
    @ObservedObject var desk:PlaybackDesk
    var body:some View {
        Image(nsImage:NekoMark.playing(desk.television ?? desk.current))
            .accessibilityLabel(NekoLanguage.text("Neko controls"))
            .accessibilityValue((desk.television ?? desk.current).map { $0.paused ? NekoLanguage.text("Paused") : NekoLanguage.text("Playing") } ?? "")
    }
}

struct SleepOptions:View {
    @ObservedObject var b:Browser
    @ObservedObject var desk:PlaybackDesk
    var body:some View {
        Menu {
            ForEach([15,30,45,60],id:\.self) { choice in
                Button((NekoLanguage.isEnglish ? "In \(choice) minutes" : "En \(choice) minutos")){ b.setSleep(choice) }
            }
            if b.activeChannel?.url.path != "/playlist" {
                Button(NekoLanguage.text("At the end of this video")){ b.setSleep(-1) }
            }
            if desk.sleep != 0 {
                Divider()
                Button(NekoLanguage.text("Cancel timer")){ b.setSleep(0) }
            }
        } label:{
            Label(desk.sleep == -1 ? NekoLanguage.text("At the end") : desk.sleep>0 ? NekoLanguage.text("Pause scheduled") : NekoLanguage.text("Timer"),systemImage:"moon.zzz.fill")
        }
        .disabled(!b.watching || (["external","ended","error"].contains(desk.current?.mode ?? "") && desk.sleep==0))
    }
}

private struct DeskTap:ButtonStyle {
    let filled:Bool
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var hover=false
    func makeBody(configuration:Configuration)->some View {
        configuration.label
            .font(.system(size:filled ? 18:15,weight:.semibold))
            .foregroundStyle(filled ? Color(white:0.08) : .white)
            .frame(width:filled ? 46:32,height:filled ? 46:32)
            .background(Circle().fill(filled ? DeskControls.tint : Color.white.opacity(hover ? 0.13 : 0.001)))
            .scaleEffect(reduce ? 1 : configuration.isPressed ? 0.93 : hover ? 1.055:1)
            .animation(reduce ? nil:.easeOut(duration:0.13),value:hover)
            .contentShape(Circle()).onHover { hover=$0 }
    }
}

private struct DeskGrip:NSViewRepresentable {
    final class Handle:NSView {
        override var mouseDownCanMoveWindow:Bool {true}
        override func mouseDown(with event:NSEvent) {window?.performDrag(with:event)}
    }
    func makeNSView(context:Context)->Handle {Handle()}
    func updateNSView(_ nsView:Handle,context:Context) {}
}

struct DeskControls:View {
    @ObservedObject var b:Browser
    @ObservedObject var desk:PlaybackDesk
    let floating:Bool
    @AppStorage("showNekoDesk") private var showDesk=false
    @AppStorage("showNekoTitles") private var titles=true
    @AppStorage("pinNekoDesk") private var pinned=true
    @Environment(\.accessibilityReduceMotion) private var reduce
    static let tint=Color(red:0.37,green:0.90,blue:0.80)
    private static let orange=Color(red:1,green:0.53,blue:0.36)
    private var item:PlaybackDesk.Item? {desk.television ?? (b.watching ? desk.current:desk.resume)}
    private var controls:Bool {desk.television != nil || b.watching && ["media","channel"].contains(item?.mode ?? "")}
    private var clock:String {
        if let label=item?.label,!label.isEmpty,titles {return " · "+label}
        return ""
    }
    private var title:String {
        if b.error != nil {return NekoLanguage.text("Open Neko")}
        if !b.ready {return NekoLanguage.text("Opening Neko…")}
        if !titles && item != nil {return b.watching ? NekoLanguage.text("Player"):NekoLanguage.text("Continue watching")}
        if let item {return item.title}
        return b.watching ? NekoLanguage.text("Opening video…"):NekoLanguage.text("What should we watch?")
    }
    private var caption:String {
        if let tv=desk.television {return "TV · "+NekoLanguage.text(tv.paused ? "PAUSED":"PLAYING")+clock}
        if !b.watching {return item == nil ? "NEKO" : NekoLanguage.text("CONTINUE")+clock}
        switch item?.mode {
        case "ended":return NekoLanguage.text("FINISHED")+clock
        case "external":return NekoLanguage.text("EMBEDDED PLAYER")
        case "error":return NekoLanguage.text("CHECK PLAYBACK")
        case "loading",nil:return NekoLanguage.text("LOADING")
        default:return (item?.paused==true ? NekoLanguage.text("PAUSED") : NekoLanguage.text("PLAYING"))+clock
        }
    }
    private func show(_ command:String?=nil) {
        if b.mini && command != nil { b.setMini(false) }
        NSApp.unhide(nil)
        NSApp.activate(ignoringOtherApps:true)
        if let w=b.view.window {
            if w.isMiniaturized {w.deminiaturize(nil)}
            w.makeKeyAndOrderFront(nil)
        }
        if desk.television != nil {b.command("cast")}else if let command { b.command(command) }
    }
    private func icon(_ symbol:String,_ text:String,large:Bool=false,_ action:@escaping ()->Void)->some View {
        Button(action:action){ Image(systemName:symbol).accessibilityHidden(true) }
            .buttonStyle(DeskTap(filled:large)).accessibilityLabel(text).help(text)
    }
    private func time(_ seconds:Double)->String {
        let n=Int(max(0,seconds))
        return n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
    }
    private var header:some View {
        HStack(spacing:5) {
            Image(nsImage:NekoMark.menu).renderingMode(.template).foregroundStyle(Self.orange).accessibilityHidden(true)
            Text(caption).font(.system(size:11,weight:.heavy)).tracking(1.05)
                .foregroundStyle(Self.tint).lineLimit(1)
            Spacer(minLength:2)
            Button {show();b.onDuo?("duo",nil)} label:{
                Image(nsImage:NekoMark.together).renderingMode(.original)
            }.buttonStyle(DeskTap(filled:false)).accessibilityLabel(NekoLanguage.text("Watch Together")).help(NekoLanguage.text("Watch Together"))
            if floating {
                icon(pinned ? "pin.fill":"pin",pinned ? NekoLanguage.text("Keep on desktop"):NekoLanguage.text("Keep above other windows")) {
                    pinned.toggle()
                    DeskWindow.adjustLevel(pinned)
                }
                icon("xmark",NekoLanguage.text("Hide panel")) { showDesk=false }
            } else {
                icon(titles ? "eye":"eye.slash",titles ? NekoLanguage.text("Hide titles in panels"):NekoLanguage.text("Show titles in panels")){titles.toggle()}
                icon(showDesk ? "macwindow":"macwindow.badge.plus",showDesk ? NekoLanguage.text("Hide desktop panel"):NekoLanguage.text("Show desktop panel")){showDesk.toggle()}
            }
        }
        .overlay(alignment:.leading){
            if floating {DeskGrip().padding(.trailing,116).help(NekoLanguage.text("Drag to move the panel")).accessibilityHidden(true)}
        }
    }
    @ViewBuilder private var timeline:some View {
        if let i=item,i.duration>0 {
            let fraction=min(i.seconds/i.duration,1)
            VStack(spacing:7){
                GeometryReader { g in
                    ZStack(alignment:.leading) {
                        Capsule().fill(.white.opacity(0.15))
                        Capsule().fill(LinearGradient(colors:[Self.tint,.white],startPoint:.leading,endPoint:.trailing))
                            .frame(width:g.size.width*fraction)
                    }
                }.frame(height:4)
                HStack {
                    Text(time(i.seconds))
                    Spacer()
                    if controls && !i.paused {
                        Text(NekoLanguage.text("Ends at "))+Text(Date().addingTimeInterval(max(0,i.duration-i.seconds)/i.speed),style:.time)
                    }else{Text(NekoLanguage.text("Remaining ")+time((i.duration-i.seconds)/i.speed))}
                }.font(.system(size:12,weight:.medium)).monospacedDigit().foregroundStyle(.white.opacity(0.76))
            }
            .accessibilityElement(children:.ignore)
            .accessibilityLabel(NekoLanguage.text("Progress"))
            .accessibilityValue((NekoLanguage.isEnglish ? "\(Int(fraction*100)) percent" : "\(Int(fraction*100)) por ciento"))
        }
    }
    @ViewBuilder private var transport:some View {
        if controls,let i=item {
            HStack(spacing:14) {
                if desk.television==nil && i.previous {icon("backward.end.fill",NekoLanguage.text("Previous")){b.command("previous")}}
                icon("gobackward.10",NekoLanguage.text("Back 10 seconds")){b.command("rewind")}
                icon(i.paused ? "play.fill":"pause.fill",i.paused ? NekoLanguage.text("Play"):NekoLanguage.text("Pause playback"),large:true){b.command("toggle")}
                icon("goforward.10",NekoLanguage.text("Forward 10 seconds")){b.command("forward")}
                if desk.television==nil && i.next {icon("forward.end.fill",NekoLanguage.text("Next")){b.command("next")}}
            }.frame(maxWidth:.infinity)
        } else if !b.watching && b.ready {
            HStack(spacing:8) {
                Button { show(item==nil ? "browse":"deskResume") } label:{
                    Label(item==nil ? NekoLanguage.text("Explore"):NekoLanguage.text("Continue"), systemImage:item==nil ? "safari.fill":"play.fill")
                        .font(.system(size:14,weight:.bold)).padding(.horizontal,14).frame(height:37)
                        .foregroundStyle(Color(white:0.08)).background(Self.tint,in:Capsule())
                }.buttonStyle(.plain)
                Spacer()
                icon("sparkles",NekoLanguage.text("Ask Mika")){show("mika")}
                icon("magnifyingglass",NekoLanguage.text("Search")){show("search")}
                icon("bookmark",NekoLanguage.text("My List")){show("saved")}
            }
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:12){
            header
            Button {show()} label:{
                Text(title).font(.system(size:21,weight:.bold)).tracking(-0.45)
                    .multilineTextAlignment(.leading).lineLimit(2).fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,alignment:.leading)
                    .contentShape(Rectangle())
            }.buttonStyle(.plain).help(NekoLanguage.text("Show Neko"))
            timeline
            transport
            Rectangle().fill(.white.opacity(0.13)).frame(height:1)
            HStack(spacing:8){
                if b.watching {
                    SleepOptions(b:b,desk:desk).menuStyle(.borderlessButton).fixedSize()
                    if let deadline=desk.deadline {
                        Text(deadline,style:.timer).monospacedDigit().foregroundStyle(Self.tint).lineLimit(1)
                    }
                    Spacer(minLength:0)
                    icon(b.wireless ? "airplayvideo":b.presenting ? "tv.fill":"tv",NekoLanguage.text("Cast (⌘⇧T)")){b.command("cast")}
                    icon(b.mini ? "pip.exit":"pip.enter",b.mini ? NekoLanguage.text("Normal window"):NekoLanguage.text("Mini player")){
                        show()
                        b.command("mini")
                    }
                } else {
                    Button {show("home")} label:{Label(NekoLanguage.text("Home"),systemImage:"house.fill")}.buttonStyle(.plain)
                    Spacer()
                    Button {show("settings")} label:{Label(NekoLanguage.text("Preferences"),systemImage:"slider.horizontal.3")}.buttonStyle(.plain)
                }
                if b.watching {icon("arrow.up.forward.app",NekoLanguage.text("Show Neko")){show()}}
            }.frame(height:32).font(.system(size:13,weight:.semibold)).foregroundStyle(.white.opacity(0.83))
        }
        .padding(.horizontal,18).padding(.top,12).padding(.bottom,12)
        .frame(width:344)
        .fixedSize(horizontal:true,vertical:true)
        .onGeometryChange(for:CGFloat.self) { geometry in geometry.size.height } action:{ height in
            if floating { Task { @MainActor in DeskWindow.fit(height) } }
        }
        .foregroundStyle(.white)
        .background {
            ZStack {
                Color(red:0.081,green:0.079,blue:0.105)
                RadialGradient(colors:[Self.tint.opacity(0.145),.clear],center:.topLeading,startRadius:0,endRadius:212)
                Canvas { context, size in
                    for row in 0..<13 {
                        for col in 0..<13 {
                            let r=CGFloat(26-row-col)*0.07
                            let rect=CGRect(x:size.width-6-CGFloat(col*8),y:5+CGFloat(row*8),width:r*2,height:r*2)
                            context.fill(Path(ellipseIn:rect),with:.color(.white.opacity(0.12)))
                        }
                    }
                }.accessibilityHidden(true)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius:19,style:.continuous))
        .overlay(RoundedRectangle(cornerRadius:19,style:.continuous).strokeBorder(.white.opacity(0.15)))
        .preferredColorScheme(.dark)
        .animation(reduce ? nil:.easeOut(duration:0.18),value:controls)
    }
}

private final class CompanionPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {false}
}

@MainActor final class DeskWindow:ObservableObject {
    private var panel:NSPanel?
    func updateTitle() { panel?.title=NekoLanguage.text("Neko panel") }
    private static weak var displayed:NSPanel?
    static func fit(_ height:CGFloat){
        guard let p=displayed,height>0,abs(height-p.frame.height)>0.5 else{return}
        var rect=p.frame
        rect.origin.y=rect.maxY-height
        rect.size.height=height
        if let available=p.screen?.visibleFrame {rect.origin.y=max(available.minY,min(available.maxY-height,rect.minY))}
        p.setFrame(rect,display:true)
    }
    static func adjustLevel(_ pinned:Bool){
        displayed?.level=pinned ? .floating : NSWindow.Level(rawValue:Int(CGWindowLevelForKey(.desktopIconWindow))+1)
    }
    func center(){
        panel?.center()
        if let panel {panel.orderFrontRegardless()}
    }
    func show(_ enabled:Bool,browser:Browser){
        if !enabled {
            panel?.orderOut(nil)
            panel?.contentView=nil
            panel=nil
            Self.displayed=nil
            return
        }
        guard panel==nil else{return}
        let p=CompanionPanel(contentRect:NSRect(x:0,y:0,width:344,height:240),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        p.isOpaque=false
        p.backgroundColor = .clear
        p.isReleasedWhenClosed=false
        p.hasShadow=true
        p.hidesOnDeactivate=false
        p.isMovableByWindowBackground=true
        p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
        p.title=NekoLanguage.text("Neko panel")
        let hosted=NSHostingView(rootView:DeskControls(b:browser,desk:browser.desk,floating:true))
        hosted.sizingOptions=[.preferredContentSize,.intrinsicContentSize]
        p.contentView=hosted
        p.setContentSize(hosted.fittingSize)
        let area=(browser.view.window?.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x:0,y:0,width:1024,height:720)
        p.setFrameTopLeftPoint(NSPoint(x:area.minX+24,y:area.maxY-44))
        #if !CHECKS
        _=p.setFrameAutosaveName("NekoDeskFrame")
        #endif
        panel=p
        Self.displayed=p
        Self.adjustLevel(UserDefaults.standard.object(forKey:"pinNekoDesk") as? Bool ?? true)
        #if CHECKS
        p.setFrameOrigin(NSPoint(x:-11000,y:-11000))
        #else
        p.orderFrontRegardless()
        #endif
    }
}
