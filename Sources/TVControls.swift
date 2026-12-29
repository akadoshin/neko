import SwiftUI
import AppKit

private let flame=Color(red:1,green:0.55,blue:0.38)
private let aqua=Color(red:0.38,green:0.92,blue:0.81)
private let carbon=Color(red:0.071,green:0.072,blue:0.094)
private let lightInk=Color(red:0.76,green:0.76,blue:0.81)

private struct TVTap:ButtonStyle {
    var fill:Color?
    @State private var hovering=false
    @Environment(\.isEnabled) var enabled
    @Environment(\.accessibilityReduceMotion) var reduced
    func makeBody(configuration:Configuration)->some View {
        configuration.label
            .foregroundStyle(fill==nil ? Color.white:carbon)
            .font(.system(size:13,weight:.bold))
            .frame(minWidth:34,minHeight:34)
            .background(fill ?? Color.white.opacity(hovering ? 0.13:0.06),in:RoundedRectangle(cornerRadius:12))
            .contentShape(Rectangle())
            .brightness(hovering && fill != nil ? 0.075:0)
            .opacity(enabled ? 1:0.43)
            .scaleEffect(configuration.isPressed && !reduced ? 0.955:1)
            .animation(reduced ? nil:.easeOut(duration:0.14),value:configuration.isPressed)
            .onHover {hovering=$0}
    }
}

private struct TVMark:View {
    let active:Bool
    var body:some View {
        ZStack {
            RoundedRectangle(cornerRadius:9).stroke(active ? aqua:flame,lineWidth:3)
                .frame(width:44,height:30)
            Image(nsImage:NekoMark.menu).renderingMode(.template).scaleEffect(1.14)
                .foregroundStyle(active ? aqua:flame).offset(y:-1)
            Capsule().fill(active ? aqua:flame).frame(width:23,height:3).offset(y:20)
            Image(systemName:"sparkle").font(.system(size:13,weight:.heavy))
                .foregroundStyle(.white).background(carbon,in:Circle()).offset(x:19,y:-14)
        }.frame(width:52,height:46).rotationEffect(.degrees(-6)).accessibilityHidden(true)
    }
}

// Build the remote from the same pulses as the mini player. Indicate
// a wireless receiver only when WebKit confirms one.
struct TVControls:View {
    @ObservedObject var controller:TVController
    @ObservedObject var output:TVWindow
    @ObservedObject var b:Browser
    @ObservedObject var desk:PlaybackDesk
    @AppStorage("showNekoTitles") private var titles=true
    @State private var guide:Guide?
    private enum Guide {case connect,chrome}
    private var active:Bool {output.active || b.wireless || controller.casting}
    private var screens:[NSScreen] {
        output.screens.filter { screen in
            guard let id=TVWindow.identifier(screen) else{return false}
            return id != controller.original
        }
    }
    private var canDrive:Bool {
        b.watching && (desk.current?.mode=="media" || desk.current?.mode=="channel")
    }
    private var headline:String {
        if let tv=controller.destination {return tv.name}
        if output.active {return output.target?.localizedName ?? NekoLanguage.text("External display")}
        if b.wireless {return NekoLanguage.text("AirPlay connected")}
        if controller.busy {return NekoLanguage.text("Moving video…")}
        return screens.isEmpty ? NekoLanguage.text("Playing on Mac"):NekoLanguage.text("Choose a display")
    }
    private func info(_ text:String)->some View {
        Text(text).font(.system(size:13)).lineSpacing(2).foregroundStyle(lightInk)
            .fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,alignment:.leading)
    }
    private func action(_ text:String,_ icon:String,_ fill:Color?,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Label(text,systemImage:icon).padding(.horizontal,8).frame(maxWidth:.infinity,minHeight:39).contentShape(Rectangle())
        }.buttonStyle(TVTap(fill:fill))
    }
    private func tool(_ label:String,_ symbol:String,large:Bool=false,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Image(systemName:symbol).font(.system(size:large ? 19:17,weight:.semibold))
                .frame(width:large ? 60:42,height:large ? 46:40).contentShape(Rectangle())
        }.buttonStyle(TVTap(fill:large ? aqua:nil)).accessibilityLabel(label).help(label)
    }
    private func choice(_ label:String,_ caption:String,_ icon:String,_ tint:Color,expanded:Bool?=nil,run:@escaping ()->Void)->some View {
        Button(action:run){
            HStack(spacing:12){
                Image(systemName:icon).font(.system(size:21,weight:.semibold)).foregroundStyle(tint)
                    .frame(width:31).accessibilityHidden(true)
                VStack(alignment:.leading,spacing:3){
                    Text(verbatim:label).font(.system(size:15,weight:.bold)).lineLimit(1)
                    Text(caption).font(.system(size:12,weight:.medium)).foregroundStyle(lightInk).lineLimit(2)
                }.frame(maxWidth:.infinity,alignment:.leading)
                Image(systemName:expanded==true ? "chevron.down":"chevron.right")
                    .font(.system(size:12,weight:.heavy)).foregroundStyle(lightInk).accessibilityHidden(true)
            }.padding(.horizontal,13).frame(minHeight:58).contentShape(Rectangle())
        }.accessibilityElement(children:.combine)
    }
    private var header:some View {
        HStack(spacing:12){
            TVMark(active:active)
            VStack(alignment:.leading,spacing:3){
                Text(active ? NekoLanguage.text("Remote"):NekoLanguage.text("Cast")).font(.system(size:23,weight:.heavy)).tracking(-0.7)
                Text(headline).font(.system(size:13,weight:.medium)).foregroundStyle(active ? aqua:lightInk)
                    .lineLimit(1).help(headline)
            }
            Spacer(minLength:0)
            if controller.busy {NekoLoading().environment(b.loadingAppearance)}
            let label=output.active ? NekoLanguage.text("Minimize remote"):NekoLanguage.text("Hide remote")
            Button {controller.collapse()} label:{Image(systemName:"chevron.down")}
                .help(label).accessibilityLabel(label)
        }.padding(.bottom,5)
    }
    private func clock(_ seconds:Double)->String {
        let n=Int(seconds)
        return n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
    }
    @ViewBuilder private var controls:some View {
        if let item=desk.current,canDrive {
            VStack(alignment:.leading,spacing:9) {
                Text(verbatim:titles ? item.title:NekoLanguage.text("Video playing")).font(.system(size:17,weight:.bold))
                    .lineLimit(2).frame(maxWidth:.infinity,alignment:.leading)
                if item.duration>0 {
                    HStack(spacing:10){
                        Text(clock(item.seconds))
                        GeometryReader {g in
                            ZStack(alignment:.leading){
                                Capsule().fill(.white.opacity(0.14))
                                Capsule().fill(aqua).frame(width:g.size.width*min(1,item.seconds/item.duration))
                            }
                        }.frame(height:4)
                        Text(clock(item.duration))
                    }.font(.caption.monospacedDigit()).foregroundStyle(lightInk)
                    .accessibilityElement(children:.ignore).accessibilityLabel(NekoLanguage.text("Playback progress"))
                    .accessibilityValue(clock(item.seconds)+NekoLanguage.text(" of ")+clock(item.duration))
                }
                HStack(spacing:8){
                    if item.previous {tool(NekoLanguage.text("Previous"),"backward.end.fill"){b.command("previous")}}
                    tool(NekoLanguage.text("Back 10 seconds"),"gobackward.10"){b.command("rewind")}
                    tool(item.paused ? NekoLanguage.text("Play"):NekoLanguage.text("Pause playback"),item.paused ? "play.fill":"pause.fill",large:true){b.command("toggle")}
                    tool(NekoLanguage.text("Forward 10 seconds"),"goforward.10"){b.command("forward")}
                    if item.next {tool(NekoLanguage.text("Next"),"forward.end.fill"){b.command("next")}}
                }.frame(maxWidth:.infinity)
            }.padding(13).background(aqua.opacity(0.065),in:RoundedRectangle(cornerRadius:16))
        } else {
            info(NekoLanguage.text("Use the video controls on the destination display."))
        }
    }
    private var remote:some View {
        VStack(spacing:12) {
            controls
            HStack {
                Button {b.onDuo?("duo",nil)}label:{
                    HStack(spacing:6){
                        Image(nsImage:NekoMark.together).renderingMode(.original).accessibilityHidden(true)
                        Text(NekoLanguage.text("Watch Together"))
                    }.padding(.horizontal,10)
                }
                Spacer()
                SleepOptions(b:b,desk:desk).menuStyle(.borderlessButton).fixedSize()
            }
            if output.active {
                action(NekoLanguage.text("Return to Mac"),"macbook",aqua){controller.restore()}
            } else {
                action(NekoLanguage.text("Change AirPlay device or return to Mac"),"airplayvideo",aqua){controller.picker()}
                info(NekoLanguage.text("Select this Mac in the AirPlay list to stop casting."))
            }
        }
    }
    @ViewBuilder private var nearby:some View {
        HStack {
            Text(NekoLanguage.text(controller.searching ? "Looking for TVs…":"Nearby TVs"))
                .font(.system(size:14,weight:.bold)).foregroundStyle(lightInk)
            Spacer()
            Button {controller.scan()} label:{Image(systemName:"arrow.clockwise")}
                .help(NekoLanguage.text("Find TVs again")).accessibilityLabel(NekoLanguage.text("Find TVs again"))
                .disabled(controller.searching)
        }
        if !controller.receivers.isEmpty {
            ScrollView {
                VStack(spacing:6) {
                    ForEach(controller.receivers){tv in
                        choice(tv.name,NekoLanguage.text("Play video and audio without sharing your screen"),
                               "tv.and.hifispeaker.fill",aqua){controller.transmit(tv)}
                            .disabled(controller.busy).accessibilityIdentifier("neko.tv.receiver")
                        Button {controller.transmit(tv,browserOutput:true)} label:{
                            Label(NekoLanguage.text("Show reactions in TV browser"),systemImage:"sparkles.tv")
                                .font(.system(size:13,weight:.semibold)).foregroundStyle(aqua)
                                .frame(maxWidth:.infinity,minHeight:29)
                        }.buttonStyle(.plain).accessibilityIdentifier("neko.tv.webReceiver")
                            .disabled(controller.busy)
                    }
                }
            }.frame(height:min(156,CGFloat(controller.receivers.count*99-6)))
        } else if !controller.searching {
            info(NekoLanguage.text("No TVs found. Check Wi-Fi and Local Network access."))
        }
    }
    private var localRemote:some View {
        VStack(alignment:.leading,spacing:14) {
            if let item=desk.television ?? desk.current,titles {
                Text(verbatim:[item.title,item.label].filter{!$0.isEmpty}.joined(separator:" · ")).font(.headline).lineLimit(2)
            }
            if controller.casting {
                TVScrubber(controller:controller)
                TVTransport(controller:controller,desk:desk).frame(maxWidth:.infinity)
                if controller.changing {
                    Text(NekoLanguage.text(controller.movingChapter ? "Preparing episode…":"Seeking…"))
                        .font(.caption.bold()).foregroundStyle(aqua)
                }
                if controller.shareable {
                    action(NekoLanguage.text(controller.roomLabel),"person.2.fill",aqua){controller.openRoom()}
                }
                info(NekoLanguage.text("Keep Neko open on your Mac while watching."))
                HStack(spacing:8){
                    action(NekoLanguage.text("Return to Mac"),"macbook",nil){controller.restore()}
                    action(NekoLanguage.text("Stop"),"stop.fill",nil){controller.endCast();controller.hide()}
                        .accessibilityLabel(NekoLanguage.text("Stop casting"))
                }
            } else {
                HStack {
                    Text(controller.preparation).font(.headline)
                    Spacer()
                    if controller.fraction>0 {Text(controller.fraction,format:.percent.precision(.fractionLength(0))).monospacedDigit()}
                }
                if controller.fraction>0 {
                    ProgressView(value:controller.fraction).progressViewStyle(.linear)
                }
                if !controller.receiverAddress.isEmpty {
                    Text(verbatim:controller.receiverAddress).font(.title3.monospaced().bold()).foregroundStyle(aqua)
                        .lineLimit(1).minimumScaleFactor(0.72).textSelection(.enabled)
                    info(NekoLanguage.text("Allow Neko if prompted. If the TV does not open automatically, enter this address in its browser."))
                }else{
                    info(NekoLanguage.text(controller.preparation==NekoLanguage.text("Connecting…") ?
                      "If the TV asks for permission, choose Allow.":"Leave Neko open. You can keep watching here until the TV connects."))
                }
                action(NekoLanguage.text("Cancel"),"xmark",nil){controller.endCast()}
            }
        }.padding(.vertical,8)
    }
    @ViewBuilder private var destinations:some View {
        if b.activeChannel==nil {nearby}
        if !screens.isEmpty {
            ScrollView {
                VStack(spacing:6){
                    ForEach(Array(screens.enumerated()),id:\.offset){_,screen in
                        choice(screen.localizedName,NekoLanguage.text("Move the video and keep the remote here"),"tv",aqua) {
                            controller.send(to:screen)
                        }.disabled(controller.busy)
                    }
                }
            }.frame(height:min(120,CGFloat(screens.count*64-6)))
        }
        if b.supportsAirPlay {
            choice(NekoLanguage.text("Video AirPlay"),NekoLanguage.text("Choose the receiver in the player"),"airplayvideo",aqua){controller.picker()}
        }
        choice(NekoLanguage.text("Connect a display"),NekoLanguage.text("Apple TV, HDMI, smart TV or iPad"),"display.2",flame,expanded:guide == .connect){
            guide=guide == .connect ? nil:.connect
        }
        if guide == .connect {
            info(NekoLanguage.text("Connect an HDMI cable or use Screen Mirroring in Control Center. Choose to extend your desktop. Your display will appear above. For iPad, use Sidecar."))
            action(NekoLanguage.text("Open Displays"),"display",nil){controller.settings(.screens)}
        }
        choice("Google Cast",NekoLanguage.text("Chromecast or Google TV with Chrome"),"rectangle.on.rectangle",flame,expanded:guide == .chrome){
            guide=guide == .chrome ? nil:.chrome
        }
        if guide == .chrome {
            if TVController.chrome != nil {
                info(NekoLanguage.text("Select only the Neko window and cast the tab in Chrome. Sound stays on your Mac. Anything you open in that window will be visible."))
                action(NekoLanguage.text("Open in Google Chrome"),"arrow.up.right.square",flame){controller.chromeCast()}
            } else {info(NekoLanguage.text("You need Google Chrome on this Mac and a Google Cast receiver on the same network."))}
        }
        if guide==nil && screens.isEmpty && b.activeChannel != nil {
            info(NekoLanguage.text("Extend the desktop to move video to the TV and keep the remote here. Mirroring also shows your desktop."))
        }
    }
    private var compactControls:some View {
        HStack(spacing:9){
            tool(NekoLanguage.text("Expand remote"),"chevron.up"){controller.collapse()}
            Spacer(minLength:0)
            if canDrive {
                tool(NekoLanguage.text("Back 10 seconds"),"gobackward.10"){b.command("rewind")}
                let paused=desk.current?.paused==true
                tool(paused ? NekoLanguage.text("Play"):NekoLanguage.text("Pause playback"),paused ? "play.fill":"pause.fill",large:true){b.command("toggle")}
                tool(NekoLanguage.text("Forward 10 seconds"),"goforward.10"){b.command("forward")}
            } else {Text(NekoLanguage.text("Neko remote")).font(.headline)}
            Spacer(minLength:0)
            tool(NekoLanguage.text("Return to Mac"),"macbook"){controller.restore()}
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            if output.active && controller.compact {compactControls}
            else {
            header
            if !controller.message.isEmpty {info(controller.message)}
            if controller.destination != nil {localRemote}
            else if active {remote} else {destinations}
            if controller.destination==nil {
            Divider().overlay(.white.opacity(0.1))
            HStack {
                Button{controller.settings(.sound)}label:{Label(NekoLanguage.text("Sound output"),systemImage:"speaker.wave.2.fill")}
                Spacer()
                Text("⌘ ⇧ T").font(.system(size:13,weight:.bold,design:.rounded))
                    .accessibilityLabel(NekoLanguage.text("Command Shift T"))
            }.buttonStyle(.plain).font(.system(size:12,weight:.semibold)).foregroundStyle(lightInk)
            }
            }
        }
        .padding(controller.compact ? 12:18).frame(width:388)
        .background {
            ZStack(alignment:.topTrailing){
                carbon
                Canvas {ctx,sz in
                    for x in 0...30 {for y in 0...11 {
                        let d=3.45-Double(x)*0.09-Double(y)*0.21
                        guard d>0 else{continue}
                        let r=CGRect(x:sz.width-Double(x*7)-d,y:Double(y*7),width:d,height:d)
                        ctx.fill(Path(ellipseIn:r),with:.color((active ? aqua:flame).opacity(0.19)))
                    }}
                }
            }
        }.overlay(RoundedRectangle(cornerRadius:21).stroke(.white.opacity(0.15),lineWidth:2))
        .clipShape(RoundedRectangle(cornerRadius:21)).buttonStyle(TVTap())
        .preferredColorScheme(.dark).foregroundStyle(.white).tint(aqua)
        .onChange(of:active){_,_ in guide=nil}
        .onExitCommand {
            if output.active {controller.restore()}
            else if guide != nil {guide=nil}
            else {controller.hide()}
        }
    }
}

private struct TVScrubber:View {
    @ObservedObject var controller:TVController
    @State private var preview:Int?
    @State private var hover:Int?
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var point:Int {preview ?? controller.pendingTarget ?? controller.position}
    private func clock(_ value:Int)->String {
        let time=TVRenderer.clock(max(value,0))
        return value<3600 ? String(time.suffix(5)):time
    }
    var body:some View {
        HStack(spacing:10){
            Text(verbatim:clock(hover ?? point)).foregroundStyle(hover != nil || preview != nil ? aqua:.white)
            GeometryReader { geo in
                let width=max(geo.size.width,1)
                let duration=CGFloat(max(controller.total,1))
                let x=width*min(1,CGFloat(point)/duration)
                let height:CGFloat=hover==nil && preview==nil ? 4:7
                ZStack(alignment:.leading){
                    Capsule().fill(.white.opacity(0.16))
                    Capsule().fill(aqua.opacity(0.31)).frame(width:width*min(1,CGFloat(controller.buffered)/duration))
                    Capsule().fill(aqua).frame(width:x)
                    Circle().fill(.white).frame(width:11,height:11).offset(x:x-5)
                    if let hover {Rectangle().fill(.white).frame(width:2,height:14).offset(x:CGFloat(hover)*width/duration)}
                }.frame(height:height).frame(maxHeight:.infinity)
                    .frame(width:width).contentShape(Rectangle())
                    .onContinuousHover { phase in
                        switch phase {
                        case .active(let location):hover=Int(max(0,min(1,location.x/width))*(duration-1))
                        case .ended:hover=nil
                        }
                    }
                    .gesture(DragGesture(minimumDistance:0)
                        .onChanged { value in preview=Int(max(0,min(1,value.location.x/width))*(duration-1)) }
                        .onEnded { value in
                            controller.seek(Int(max(0,min(1,value.location.x/width))*(duration-1)))
                            preview=nil;hover=nil
                        })
                    .animation(reduced ? nil:.easeOut(duration:0.14),value:height)
            }.frame(height:24)
            Text(verbatim:clock(controller.total)).foregroundStyle(lightInk)
        }
        .font(.system(size:12,weight:.semibold).monospacedDigit())
        .accessibilityElement(children:.ignore)
        .accessibilityLabel(NekoLanguage.text("Playback progress"))
        .accessibilityValue(clock(point)+NekoLanguage.text(" of ")+clock(controller.total))
        .accessibilityAdjustableAction { controller.adjust($0 == .increment ? 10:-10) }
        .disabled(controller.changing)
    }
}

private struct TVTransport:View {
    @ObservedObject var controller:TVController
    @ObservedObject var desk:PlaybackDesk
    private func key(_ icon:String,_ label:String,primary:Bool=false,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Image(systemName:icon).font(.system(size:primary ? 17:15,weight:.semibold))
                .frame(width:primary ? 50:36,height:primary ? 40:36)
        }.buttonStyle(TVTap(fill:primary ? aqua:nil)).help(NekoLanguage.text(label))
            .accessibilityLabel(NekoLanguage.text(label))
    }
    var body:some View {
        HStack(spacing:7){
            if desk.television?.previous==true && !controller.inRoom {
                key("backward.end.fill","Previous episode"){controller.chapter(false)}
            }
            key("gobackward.10","Back 10 seconds"){controller.adjust(-10)}
            key(controller.stopped ? "play.fill":"pause.fill",controller.stopped ? "Play":"Pause playback",primary:true){
                controller.drive(controller.stopped ? .play:.pause)
            }
            key("goforward.10","Forward 10 seconds"){controller.adjust(10)}
            if desk.television?.next==true {
                key("forward.end.fill",controller.inRoom ? (controller.roomMode=="watch" ? "Vote for the next episode":"Open watch party"):"Next episode"){controller.chapter(true)}
            }
        }.disabled(controller.changing)
    }
}

struct TVNowPlaying:View {
    @ObservedObject var controller:TVController
    @ObservedObject var desk:PlaybackDesk
    @AppStorage("showNekoTitles") private var titles=true
    private var details:some View {
        Button {controller.show()} label:{
            HStack(spacing:8){
                TVMark(active:true).scaleEffect(0.78)
                VStack(alignment:.leading,spacing:4){
                    Text(verbatim:controller.destination?.name ?? "TV").font(.caption.bold()).foregroundStyle(aqua).lineLimit(1)
                    if controller.changing {
                        Text(NekoLanguage.text(controller.movingChapter ? "Preparing episode…":"Seeking…")).font(.headline)
                    }else if titles,let item=desk.television {
                        Text(verbatim:[item.title,item.label].filter{!$0.isEmpty}.joined(separator:" · "))
                            .font(.headline).lineLimit(1).truncationMode(.middle)
                    }else{Text(NekoLanguage.text(controller.stopped ? "Paused":"Playing")).font(.headline)}
                }
                Spacer(minLength:0)
            }.contentShape(Rectangle())
        }.buttonStyle(.plain).help(NekoLanguage.text("Playback controls"))
    }
    private var output:some View {
        HStack(spacing:6) {
            if controller.shareable {
                Button {controller.openRoom()} label:{
                    Group {
                        if !controller.reaction.isEmpty,let file=Bundle.main.url(forResource:"duo-"+controller.reaction,withExtension:"svg"),
                           let sticker=NSImage(contentsOf:file) {
                            Image(nsImage:sticker).resizable().scaledToFit().frame(width:32,height:32)
                        }else{
                            Image(systemName:controller.partnerWaiting && controller.inRoom ? "hourglass":"person.2.fill")
                                .foregroundStyle(controller.roomMode=="solo" ? Color.white:aqua)
                        }
                    }.frame(width:36,height:36)
                }.help(NekoLanguage.text(controller.roomLabel)).accessibilityLabel(NekoLanguage.text(controller.roomLabel))
            }
            Button {controller.restore()} label:{Image(systemName:"macbook").frame(width:36,height:36)}
                .help(NekoLanguage.text("Return to Mac")).accessibilityLabel(NekoLanguage.text("Return to Mac"))
            Button {controller.endCast();controller.hide()} label:{Image(systemName:"stop.fill").frame(width:36,height:36)}
                .help(NekoLanguage.text("Stop casting")).accessibilityLabel(NekoLanguage.text("Stop casting"))
        }.buttonStyle(TVTap())
    }
    var body:some View {
        VStack(spacing:2){
            TVScrubber(controller:controller)
            ViewThatFits(in:.horizontal){
                HStack(spacing:12) {
                    details.frame(minWidth:202)
                    TVTransport(controller:controller,desk:desk)
                    output.frame(minWidth:controller.shareable ? 137:102,maxWidth:.infinity,alignment:.trailing)
                }
                VStack(spacing:5) {
                    HStack {details;output}
                    TVTransport(controller:controller,desk:desk)
                }
            }
        }
        .padding(.horizontal,18).padding(.bottom,10).foregroundStyle(.white)
        .background(LinearGradient(colors:[Color(red:0.063,green:0.135,blue:0.139),carbon,carbon],startPoint:.leading,endPoint:.trailing))
        .preferredColorScheme(.dark)
    }
}
