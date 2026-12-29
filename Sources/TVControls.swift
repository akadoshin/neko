import SwiftUI
import AppKit

private let flame=Color(red:1,green:0.52,blue:0.35)
private let aqua=Color(red:0.42,green:0.92,blue:0.82)
private let paper=Color(red:1,green:0.95,blue:0.84)
private let carbon=Color(red:0.078,green:0.075,blue:0.105)
private let lightInk=Color(red:0.76,green:0.75,blue:0.81)

private struct TVTap:ButtonStyle {
    var fill:Color?
    var subtle=false
    @State private var hovering=false
    @Environment(\.isEnabled) var enabled
    @Environment(\.accessibilityReduceMotion) var reduced
    func makeBody(configuration:Configuration)->some View {
        let over=enabled && hovering
        configuration.label
            .foregroundStyle(fill==nil ? Color.white:carbon)
            .font(.system(size:13,weight:.bold))
            .frame(minWidth:34,minHeight:34)
            .background(fill ?? Color.white.opacity(over ? 0.112:(subtle ? 0:0.065)),in:RoundedRectangle(cornerRadius:10))
            .contentShape(Rectangle())
            .brightness(over && fill != nil ? 0.065:0)
            .opacity(enabled ? 1:0.43)
            .scaleEffect(configuration.isPressed && !reduced ? 0.955:1)
            .animation(reduced ? nil:.easeOut(duration:0.14),value:configuration.isPressed)
            .animation(reduced ? nil:.easeOut(duration:0.14),value:over)
            .onHover {hovering=$0}
    }
}

private struct TVMark:View {
    let active:Bool
    var body:some View {
        let accent=active ? aqua:flame
        ZStack {
            Path { p in
                p.move(to:CGPoint(x:14,y:2));p.addLine(to:CGPoint(x:23,y:12));p.addLine(to:CGPoint(x:33,y:1))
                p.move(to:CGPoint(x:13,y:44));p.addLine(to:CGPoint(x:35,y:44))
            }.stroke(accent,style:StrokeStyle(lineWidth:3,lineCap:.round,lineJoin:.round))
            RoundedRectangle(cornerRadius:8).fill(accent).frame(width:48,height:32).offset(y:2)
            RoundedRectangle(cornerRadius:5).fill(carbon).frame(width:34,height:24).offset(x:-3,y:2)
            Image(nsImage:NekoMark.menu).renderingMode(.template).foregroundStyle(accent).offset(x:-3,y:2)
            VStack(spacing:3){
                Circle().fill(carbon).frame(width:4,height:4)
                Circle().fill(carbon).frame(width:4,height:4)
            }.offset(x:18,y:5)
            Image(systemName:"sparkle").font(.system(size:14,weight:.heavy))
                .foregroundStyle(paper).shadow(color:carbon,radius:1).offset(x:20,y:-14)
        }.frame(width:52,height:46).rotationEffect(.degrees(-7)).accessibilityHidden(true)
    }
}

private struct TVPrint:View {
    let color:Color
    var body:some View {
        LinearGradient(colors:[color.opacity(0.19),color.opacity(0.035),.clear],
                       startPoint:.leading,endPoint:.trailing)
            .overlay(Canvas(renderer:draw)).clipped().allowsHitTesting(false).accessibilityHidden(true)
    }
    private func draw(_ context:inout GraphicsContext,_ size:CGSize) {
        for x in 0...18 {for y in 0...15 {
            let d:CGFloat=3.4-CGFloat(x)*0.19-CGFloat(abs(y-7))*0.16
            guard d>0 else{continue}
            let r=CGRect(x:CGFloat(x*6+y%2*3),y:CGFloat(y*6),width:d,height:d)
            context.fill(Path(ellipseIn:r),with:.color(color.opacity(0.35)))
        }}
        var stripes=Path()
        for x:CGFloat in [51,63] {
            stripes.move(to:CGPoint(x:x,y:size.height))
            stripes.addLine(to:CGPoint(x:x+35,y:0))
        }
        context.stroke(stripes,with:.color(color.opacity(0.1)),lineWidth:6)
    }
}

// Keep the title bar and route controls reachable even with many displays.
private struct RouteList<Content:View>:View {
    @ViewBuilder let content:()->Content
    @State private var height:CGFloat=300
    var body:some View {
        ScrollView {
            content().frame(maxWidth:.infinity,alignment:.leading)
                .background(GeometryReader {g in
                    Color.clear.onChange(of:g.size.height,initial:true){_,value in height=ceil(value)}
                })
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(height:min(407,height))
    }
}

struct TVControls:View {
    @ObservedObject var controller:TVController
    @ObservedObject var output:TVWindow
    @ObservedObject var b:Browser
    @ObservedObject var desk:PlaybackDesk
    @AppStorage("showNekoTitles") private var titles=true
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var guide:Guide?
    private enum Guide {case connect,chrome}
    private var active:Bool {output.active || b.wireless || controller.casting}
    private var compact:Bool {controller.compact && active}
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
        Text(text).font(.system(size:12.5,weight:.medium)).lineSpacing(2).foregroundStyle(lightInk)
            .fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,alignment:.leading)
    }
    private func action(_ text:String,_ icon:String,_ fill:Color?,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Label(text,systemImage:icon).padding(.horizontal,8).frame(maxWidth:.infinity,minHeight:39).contentShape(Rectangle())
        }.buttonStyle(TVTap(fill:fill))
    }
    private func section(_ title:String)->some View {
        Text(NekoLanguage.text(title)).textCase(.uppercase).font(.system(size:11.5,weight:.heavy))
            .tracking(1).foregroundStyle(lightInk).accessibilityAddTraits(.isHeader)
    }
    private func choice(_ label:String,_ caption:String,_ icon:String,_ tint:Color,expanded:Bool?=nil,run:@escaping ()->Void)->some View {
        Button(action:run){
            HStack(spacing:12){
                Image(systemName:icon).font(.system(size:19,weight:.semibold)).foregroundStyle(tint)
                    .frame(width:29).accessibilityHidden(true)
                VStack(alignment:.leading,spacing:3){
                    Text(verbatim:label).font(.system(size:14,weight:.bold)).lineLimit(1).help(label)
                    Text(caption).font(.system(size:12,weight:.medium)).foregroundStyle(lightInk).lineLimit(2)
                }.frame(maxWidth:.infinity,alignment:.leading)
                Image(systemName:expanded == nil ? "arrow.up.right":"chevron.down")
                    .font(.system(size:12,weight:.heavy)).foregroundStyle(expanded==true ? tint:lightInk)
                    .rotationEffect(.degrees(expanded==true ? 180:0)).accessibilityHidden(true)
            }.padding(.horizontal,9).frame(minHeight:53).contentShape(Rectangle())
        }.buttonStyle(TVTap(subtle:true)).accessibilityElement(children:.combine)
    }
    private var header:some View {
        let collapse=output.active || controller.casting
        let name=active ? "Remote":controller.destination != nil ? "Connection":"Cast"
        let color=active ? aqua:flame
        return HStack(spacing:15){
            TVMark(active:active)
            VStack(alignment:.leading,spacing:0){
                Text(NekoLanguage.text(name)).textCase(.uppercase).font(.system(size:26,weight:.black).width(.compressed).italic())
                    .foregroundStyle(paper).lineLimit(1).minimumScaleFactor(0.8)
                Text(verbatim:headline).font(.system(size:13,weight:.semibold)).foregroundStyle(active ? aqua:lightInk)
                    .lineLimit(1).truncationMode(.middle).help(headline)
            }
            Spacer(minLength:0)
            if controller.busy && controller.destination==nil {NekoLoading().environment(b.loadingAppearance)}
            HStack(spacing:1) {
                if collapse {
                    TVKey("minus","Minimize remote"){controller.collapse()}
                }
                if !output.active {
                    TVKey("xmark","Hide remote"){controller.hide()}
                }
            }
        }.padding(.horizontal,18).frame(height:78)
            .background(alignment:.leading){TVPrint(color:color).frame(width:165)}
            .overlay(alignment:.bottom){Divider().overlay(.white.opacity(0.05))}
    }
    private func displayTitle(_ item:PlaybackDesk.Item,paused:Bool)->some View {
        let label=titles ? item.label:""
        let status=controller.changing ? (controller.movingChapter ? "Preparing episode…":"Seeking…"):
            (controller.partnerWaiting && controller.inRoom ? "Waiting for both screens…":paused ? "Paused":"Playing")
        return VStack(alignment:.leading,spacing:6){
            HStack(spacing:7){
                if !label.isEmpty {
                    Text(verbatim:label).foregroundStyle(flame).lineLimit(1)
                    Text("/").foregroundStyle(lightInk.opacity(0.65))
                }
                Text(NekoLanguage.text(status)).foregroundStyle(lightInk).lineLimit(1).layoutPriority(1)
            }.font(.system(size:12,weight:.bold))
            Text(verbatim:titles ? item.title:NekoLanguage.text("Video playing"))
                .font(.system(size:20,weight:.heavy)).tracking(-0.55).foregroundStyle(paper)
                .lineLimit(2).fixedSize(horizontal:false,vertical:true)
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    private var controls:some View {
        Group {
            if let item=desk.current,canDrive {
                displayTitle(item,paused:item.paused)
                if item.duration>0 {
                    TVProgress(position:Int(item.seconds),duration:Int(item.duration),buffer:0)
                }
                transport(item)
            } else {
                info(NekoLanguage.text("Use the video controls on the destination display."))
            }
        }
    }
    private func transport(_ item:PlaybackDesk.Item)->some View {
        TVKeys(paused:item.paused,previous:item.previous,next:item.next){b.command($0)}
    }
    private var remote:some View {
        VStack(spacing:12) {
            controls
            HStack {
                Button {b.onDuo?("duo",nil)}label:{
                    HStack(spacing:6){
                        Image(nsImage:NekoMark.together).renderingMode(.original).accessibilityHidden(true)
                        Text(NekoLanguage.text("Watch Together"))
                    }.padding(.horizontal,6)
                }.buttonStyle(TVTap(subtle:true))
                Spacer()
                SleepOptions(b:b,desk:desk).menuStyle(.borderlessButton).fixedSize()
            }
            if output.active {
                action(NekoLanguage.text("Return to Mac"),"macbook",nil){controller.restore()}
            } else {
                action(NekoLanguage.text("Change AirPlay device or return to Mac"),"airplayvideo",aqua){controller.picker()}
                info(NekoLanguage.text("Select this Mac in the AirPlay list to stop casting."))
            }
        }
    }
    private func receiver(_ tv:TVRenderer)->some View {
        VStack(spacing:0){
            Button {controller.transmit(tv,browserOutput:true)} label:{
                HStack(spacing:12){
                    Image(systemName:"sparkles.tv").font(.system(size:23,weight:.medium)).foregroundStyle(aqua)
                        .frame(width:32).accessibilityHidden(true)
                    VStack(alignment:.leading,spacing:4){
                        Text(verbatim:tv.name).font(.system(size:16,weight:.bold)).lineLimit(1).truncationMode(.middle).help(tv.name)
                        Text(NekoLanguage.text("Neko TV · Remote, episodes and reactions"))
                            .font(.system(size:12,weight:.medium)).foregroundStyle(lightInk)
                            .fixedSize(horizontal:false,vertical:true)
                    }.frame(maxWidth:.infinity,alignment:.leading)
                    Image(systemName:"arrow.up.right").foregroundStyle(aqua).accessibilityHidden(true)
                }.padding(.horizontal,12).padding(.vertical,11).contentShape(Rectangle())
            }.buttonStyle(TVTap(subtle:true)).accessibilityIdentifier("neko.tv.webReceiver")
            Divider().padding(.horizontal,12)
            Button {controller.transmit(tv)} label:{
                HStack(spacing:10) {
                    Image(systemName:"tv.and.hifispeaker.fill").frame(width:32)
                    Text(NekoLanguage.text("Video and audio only")).font(.system(size:12,weight:.semibold))
                    Spacer()
                    Image(systemName:"chevron.right").font(.system(size:10,weight:.bold))
                }.foregroundStyle(lightInk).padding(.horizontal,12).frame(minHeight:35).contentShape(Rectangle())
            }.buttonStyle(TVTap(subtle:true)).accessibilityIdentifier("neko.tv.receiver")
                .accessibilityLabel(NekoLanguage.text("Video and audio only")+" · "+tv.name)
        }.background(LinearGradient(colors:[aqua.opacity(0.115),Color.white.opacity(0.048)],
                                    startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:13))
            .disabled(controller.busy)
    }
    @ViewBuilder private var nearby:some View {
        HStack {
            section(controller.searching ? "Looking for TVs…":"Nearby TVs")
            Spacer()
            TVKey("arrow.clockwise","Find TVs again"){controller.scan()}.disabled(controller.searching)
        }
        if !controller.receivers.isEmpty {
            ForEach(controller.receivers){tv in receiver(tv)}
        } else if controller.searching {
            HStack(spacing:10){
                NekoLoading().environment(b.loadingAppearance)
                info(NekoLanguage.text("Keep your TV on the same Wi-Fi network."))
            }.padding(.bottom,6)
        } else {
            info(NekoLanguage.text("No TVs found. Check Wi-Fi and Local Network access.")).padding(.bottom,6)
        }
    }
    private var localRemote:some View {
        VStack(alignment:.leading,spacing:12) {
            if controller.casting {
                if let item=desk.television ?? desk.current {displayTitle(item,paused:controller.stopped)}
                TVScrubber(controller:controller)
                TVTransport(controller:controller,desk:desk).frame(maxWidth:.infinity)
                #if !CHECKS
                if controller.shareable,let handset=controller.handset {
                    Button {controller.hide();handset.show()} label:{
                        Label(handsetText("Mando del celular","Phone remote"),systemImage:"iphone.radiowaves.left.and.right")
                            .frame(maxWidth:.infinity,minHeight:40).contentShape(Rectangle())
                    }.buttonStyle(TVTap())
                }
                #endif
                if controller.shareable {
                    Button {controller.openRoom()} label:{
                        HStack(spacing:9) {
                            TVTogetherMark(controller:controller)
                            Text(NekoLanguage.text(controller.inRoom ? "Open watch party":controller.roomLabel)).lineLimit(2)
                            Spacer(minLength:0)
                            Image(systemName:"chevron.right").font(.system(size:12,weight:.bold)).foregroundStyle(lightInk)
                        }.padding(.horizontal,10).frame(minHeight:43).contentShape(Rectangle())
                    }.buttonStyle(TVTap())
                }
                Divider()
                HStack(spacing:8){
                    action(NekoLanguage.text("Return to Mac"),"macbook",nil){controller.restore()}
                    Button {controller.endCast();controller.hide()} label:{
                        Label(NekoLanguage.text("Stop"),systemImage:"stop.fill").foregroundStyle(flame)
                            .padding(.horizontal,12).frame(minHeight:39).contentShape(Rectangle())
                    }.buttonStyle(TVTap(subtle:true)).accessibilityLabel(NekoLanguage.text("Stop casting"))
                }
                info(NekoLanguage.text("Keep Neko open on your Mac while watching."))
            } else {
                HStack {
                    Text(controller.preparation).font(.system(size:16,weight:.bold))
                    Spacer()
                    if controller.fraction>0 {
                        Text(min(1,controller.fraction),format:.percent.precision(.fractionLength(0)))
                            .font(.system(size:13,weight:.heavy).monospacedDigit()).foregroundStyle(aqua)
                    }else{NekoLoading().environment(b.loadingAppearance)}
                }
                if controller.fraction>0 {
                    ProgressView(value:min(1,controller.fraction)).progressViewStyle(.linear).tint(aqua)
                        .accessibilityLabel(controller.preparation)
                }
                if !controller.receiverAddress.isEmpty {
                    Text(verbatim:controller.receiverAddress).font(.system(size:18,weight:.bold,design:.monospaced)).foregroundStyle(paper)
                        .lineLimit(1).minimumScaleFactor(0.68).textSelection(.enabled)
                        .frame(maxWidth:.infinity).padding(12).background(aqua.opacity(0.09),in:RoundedRectangle(cornerRadius:10))
                    info(NekoLanguage.text("Allow Neko if prompted. If the TV does not open automatically, enter this address in its browser."))
                }else{
                    info(NekoLanguage.text(controller.preparation==NekoLanguage.text("Connecting…") ?
                      "If the TV asks for permission, choose Allow.":"Leave Neko open. You can keep watching here until the TV connects."))
                }
                action(NekoLanguage.text("Cancel"),"xmark",nil){controller.endCast()}
            }
        }
    }
    private var destinations:some View {
        ScrollViewReader { scroll in
            RouteList {
                VStack(alignment:.leading,spacing:5) {
                    if b.activeChannel==nil {nearby}
                    if !screens.isEmpty {
                        section("Connected displays").padding(.top,9)
                        ForEach(Array(screens.enumerated()),id:\.offset){_,screen in
                            choice(screen.localizedName,NekoLanguage.text("Move the video and keep the remote here"),"display",aqua) {
                                controller.send(to:screen)
                            }.disabled(controller.busy)
                        }
                    }
                    section("More ways to connect").padding(.top,10)
                    if b.supportsAirPlay {
                        choice(NekoLanguage.text("Video AirPlay"),NekoLanguage.text("Choose the receiver in the player"),"airplayvideo",flame){controller.picker()}
                        Divider()
                    }
                    choice(NekoLanguage.text("Connect a display"),NekoLanguage.text("Apple TV, HDMI, smart TV or iPad"),"display.2",flame,expanded:guide == .connect){
                        guide=guide == .connect ? nil:.connect
                    }
                    if guide == .connect {
                        info(NekoLanguage.text("Connect an HDMI cable or use Screen Mirroring in Control Center. Choose to extend your desktop. Your display will appear above. For iPad, use Sidecar."))
                        action(NekoLanguage.text("Open Displays"),"display",nil){controller.settings(.screens)}
                        Color.clear.frame(height:1).id(Guide.connect)
                    }
                    Divider()
                    choice("Google Cast",NekoLanguage.text("Chromecast or Google TV with Chrome"),"rectangle.on.rectangle",flame,expanded:guide == .chrome){
                        guide=guide == .chrome ? nil:.chrome
                    }
                    if guide == .chrome {
                        if TVController.chrome != nil {
                            info(NekoLanguage.text("Select only the Neko window and cast the tab in Chrome. Sound stays on your Mac. Anything you open in that window will be visible."))
                            action(NekoLanguage.text("Open in Google Chrome"),"arrow.up.right.square",flame){controller.chromeCast()}
                        } else {info(NekoLanguage.text("You need Google Chrome on this Mac and a Google Cast receiver on the same network."))}
                        Color.clear.frame(height:1).id(Guide.chrome)
                    }
                    if guide==nil && screens.isEmpty && b.activeChannel != nil {
                        info(NekoLanguage.text("Extend the desktop to move video to the TV and keep the remote here. Mirroring also shows your desktop."))
                    }
                }.padding(.horizontal,17).padding(.vertical,10)
            }
            .onChange(of:guide){_,value in
                if let value {
                    DispatchQueue.main.async {
                        withAnimation(reduced ? nil:.easeOut(duration:0.2)){scroll.scrollTo(value,anchor:.bottom)}
                    }
                }
            }
        }
    }
    private var compactControls:some View {
        let current=controller.casting ? controller.position:Int(desk.current?.seconds ?? 0)
        let length=controller.casting ? controller.total:Int(desk.current?.duration ?? 0)
        return HStack(spacing:8){
            TVKey("chevron.up","Expand remote"){controller.collapse()}
            Spacer(minLength:0)
            if controller.casting {
                TVTransport(controller:controller,desk:desk,compact:true)
            } else if let item=desk.current,canDrive {
                TVKeys(paused:item.paused){b.command($0)}
            } else {Text(NekoLanguage.text("Neko remote")).font(.headline)}
            Spacer(minLength:0)
            TVKey("macbook","Return to Mac"){controller.restore()}
        }.padding(11)
            .overlay(alignment:.bottom) {
                if length>0 {
                    GeometryReader { g in
                        Capsule().fill(.white.opacity(0.12))
                            .overlay(alignment:.leading){
                                Capsule().fill(flame).frame(width:g.size.width*min(1,max(0,CGFloat(current)/CGFloat(length))))
                            }
                    }.frame(height:3).padding(.horizontal,18).padding(.bottom,5).allowsHitTesting(false)
                }
            }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:0) {
            if compact {compactControls}
            else {
                header
                if !controller.message.isEmpty {
                    HStack(alignment:.top,spacing:8){
                        Image(systemName:"exclamationmark.triangle.fill").foregroundStyle(flame)
                        info(controller.message)
                    }.padding(.horizontal,18).padding(.top,10)
                }
                if controller.destination != nil {localRemote.padding(18)}
                else if active {remote.padding(18)}
                else {destinations}
                if controller.destination==nil {
                    Divider()
                    HStack {
                        Button{controller.settings(.sound)}label:{
                            Label(NekoLanguage.text("Sound output"),systemImage:"speaker.wave.2.fill")
                                .padding(.horizontal,8)
                        }.buttonStyle(TVTap(subtle:true))
                        Spacer()
                        Text("⌘ ⇧ T").font(.system(size:12,weight:.semibold,design:.rounded))
                            .accessibilityLabel(NekoLanguage.text("Command Shift T"))
                    }.foregroundStyle(lightInk).padding(.leading,10).padding(.trailing,19).padding(.vertical,6)
                }
            }
        }.frame(width:388).background(carbon)
            .overlay(RoundedRectangle(cornerRadius:20).strokeBorder(.white.opacity(0.15)))
            .clipShape(RoundedRectangle(cornerRadius:20)).preferredColorScheme(.dark).foregroundStyle(.white).tint(aqua)
            .onChange(of:active){_,_ in guide=nil}
            .onExitCommand {
                if output.active {controller.restore()}
                else if guide != nil {guide=nil}
                else {controller.hide()}
            }
    }
}

private struct TVKey:View {
    let icon:String
    let title:String
    let primary:Bool
    let run:()->Void
    init(_ icon:String,_ title:String,primary:Bool=false,run:@escaping ()->Void){
        self.icon=icon;self.title=title;self.primary=primary;self.run=run
    }
    var body:some View {
        Button(action:run){
            Image(systemName:icon).font(.system(size:primary ? 18:16,weight:.semibold))
                .frame(width:primary ? 58:36,height:primary ? 42:36)
        }.buttonStyle(TVTap(fill:primary ? flame:nil,subtle:true))
            .accessibilityLabel(NekoLanguage.text(title)).help(NekoLanguage.text(title))
    }
}

private struct TVKeys:View {
    let paused:Bool
    var previous=false
    var next=false
    var nextHint="Next episode"
    let command:(String)->Void
    var body:some View {
        HStack(spacing:10){
            if previous {TVKey("backward.end.fill","Previous episode"){command("previous")}}
            else if next {Color.clear.frame(width:36,height:36)}
            TVKey("gobackward.10","Back 10 seconds"){command("rewind")}
            TVKey(paused ? "play.fill":"pause.fill",paused ? "Play":"Pause playback",primary:true){command("toggle")}
            TVKey("goforward.10","Forward 10 seconds"){command("forward")}
            if next {TVKey("forward.end.fill",nextHint){command("next")}}
            else if previous {Color.clear.frame(width:36,height:36)}
        }
    }
}

private struct TVTransport:View {
    @ObservedObject var controller:TVController
    @ObservedObject var desk:PlaybackDesk
    var compact=false
    var body:some View {
        let nextLabel=controller.inRoom ? (controller.roomMode=="watch" ? "Vote for the next episode":"Open watch party"):"Next episode"
        TVKeys(paused:controller.stopped,previous:!compact && desk.television?.previous==true && !controller.inRoom,
               next:!compact && desk.television?.next==true,nextHint:nextLabel){ key in
            switch key {
            case "rewind":controller.adjust(-10)
            case "forward":controller.adjust(10)
            case "previous":controller.chapter(false)
            case "next":controller.chapter(true)
            default:controller.drive(controller.stopped ? .play:.pause)
            }
        }.disabled(controller.changing)
    }
}

private struct TVTogetherMark:View {
    @ObservedObject var controller:TVController
    var body:some View {
        Group {
            if !controller.reaction.isEmpty,let file=Bundle.main.url(forResource:"duo-"+controller.reaction,withExtension:"svg"),
               let sticker=NSImage(contentsOf:file) {
                Image(nsImage:sticker).resizable().scaledToFit()
            } else {
                Image(nsImage:NekoMark.together).resizable().renderingMode(.original).scaledToFit()
            }
        }.frame(width:30,height:30).accessibilityHidden(true)
    }
}

private struct TVScrubber:View {
    @ObservedObject var controller:TVController
    var inline=false
    var body:some View {
        TVProgress(position:controller.pendingTarget ?? controller.position,duration:controller.total,
                   buffer:controller.buffered,inline:inline,seek:controller.seek)
            .disabled(controller.changing || controller.total<1)
    }
}

private struct TVProgress:View {
    let position:Int
    let duration:Int
    let buffer:Int
    var inline=false
    var seek:((Int)->Void)?
    @State private var preview:Int?
    @State private var hover:Int?
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.isEnabled) private var enabled
    private var point:Int {preview ?? position}
    private var focus:Int? {enabled ? preview ?? hover:nil}
    private func clock(_ value:Int)->String {
        let time=TVRenderer.clock(max(value,0))
        return value<3600 ? String(time.suffix(5)):time
    }
    private var track:some View {
        GeometryReader { geo in
            let width=max(geo.size.width,1)
            let length=CGFloat(max(duration,1))
            let x=width*min(1,max(0,CGFloat(point)/length))
            let h:CGFloat=focus==nil ? 5:7
            let timeAt:(CGFloat)->Int={Int((min(1,max(0,$0/width))*(length-1)).rounded())}
            ZStack(alignment:.leading){
                Capsule().fill(.white.opacity(0.13))
                Capsule().fill(.white.opacity(0.23)).frame(width:width*min(1,max(0,CGFloat(buffer)/length)))
                Capsule().fill(flame).frame(width:x)
                RoundedRectangle(cornerRadius:1.5).fill(paper).frame(width:10,height:10)
                    .rotationEffect(.degrees(45)).offset(x:x-5)
                if let focus {
                    let at=CGFloat(focus)*width/length
                    Rectangle().fill(paper).frame(width:2,height:14).offset(x:at)
                    if !inline {
                        Text(verbatim:clock(focus)).font(.system(size:12,weight:.heavy).monospacedDigit())
                            .foregroundStyle(carbon).frame(width:72,height:22).background(paper,in:RoundedRectangle(cornerRadius:6))
                            .offset(x:max(0,min(width-72,at-36)),y:-24).allowsHitTesting(false)
                    }
                }
            }.frame(height:h).frame(maxHeight:.infinity).frame(width:width).contentShape(Rectangle())
                .onContinuousHover { phase in
                    switch phase {
                    case .active(let location):if seek != nil {hover=timeAt(location.x)}
                    case .ended:hover=nil
                    }
                }
                .gesture(DragGesture(minimumDistance:0)
                    .onChanged { value in if enabled && seek != nil {preview=timeAt(value.location.x)} }
                    .onEnded { value in
                        if enabled {seek?(timeAt(value.location.x))}
                        preview=nil;hover=nil
                    })
                .animation(reduced ? nil:.easeOut(duration:0.14),value:h)
        }.frame(height:24)
    }
    private var meter:some View {
        Group {
            if inline {
                HStack(spacing:11){
                    Text(verbatim:clock(focus ?? point)).foregroundStyle(focus==nil ? Color.white:flame)
                    track
                    Text(verbatim:clock(duration)).foregroundStyle(lightInk)
                }
            }else{
                VStack(spacing:0){
                    track
                    HStack {
                        Text(verbatim:clock(point))
                        Spacer()
                        Text(verbatim:clock(duration)).foregroundStyle(lightInk)
                    }
                }
            }
        }.font(.system(size:12,weight:.semibold).monospacedDigit())
            .accessibilityElement(children:.ignore)
            .accessibilityLabel(NekoLanguage.text("Playback progress"))
            .accessibilityValue(clock(point)+NekoLanguage.text(" of ")+clock(duration))
    }
    var body:some View {
        if let seek {
            meter.accessibilityAdjustableAction { seek(max(0,min(duration-1,position+($0 == .increment ? 10:-10)))) }
        }else{meter}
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
                    HStack(spacing:5) {
                        Text(verbatim:controller.destination?.name ?? "TV").truncationMode(.middle)
                        if titles,let item=desk.television,!item.label.isEmpty {
                            Text(verbatim:"· "+item.label).foregroundStyle(lightInk)
                        }
                    }.font(.caption.bold()).foregroundStyle(aqua).lineLimit(1)
                    if controller.changing {
                        Text(NekoLanguage.text(controller.movingChapter ? "Preparing episode…":"Seeking…")).font(.headline)
                    }else if titles,let item=desk.television {
                        Text(verbatim:item.title)
                            .font(.headline).lineLimit(1).help([item.title,item.label].filter{!$0.isEmpty}.joined(separator:" · "))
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
                    TVTogetherMark(controller:controller).frame(width:36,height:36)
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
            TVScrubber(controller:controller,inline:true)
            ViewThatFits(in:.horizontal){
                HStack(spacing:12) {
                    details.frame(minWidth:202,idealWidth:220,maxWidth:.infinity,alignment:.leading)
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
