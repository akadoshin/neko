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

// El contenido del mando se construye a partir de los mismos pulsos que la
// miniatura. Un receptor inalámbrico solo se señala cuando lo confirma WebKit.
struct TVControls:View {
    @ObservedObject var controller:TVController
    @ObservedObject var output:TVWindow
    @ObservedObject var b:Browser
    @ObservedObject var desk:PlaybackDesk
    @AppStorage("showNekoTitles") private var titles=true
    @State private var guide:Guide?
    private enum Guide {case connect,chrome}
    private var active:Bool {output.active || b.wireless}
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
        if output.active {return output.target?.localizedName ?? "Pantalla externa"}
        if b.wireless {return "AirPlay conectado"}
        if controller.busy {return "Moviendo el vídeo…"}
        return screens.isEmpty ? "Reproduciendo en el Mac":"Elige una pantalla"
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
                Text(active ? "Mando":"Transmitir").font(.system(size:23,weight:.heavy)).tracking(-0.7)
                Text(headline).font(.system(size:13,weight:.medium)).foregroundStyle(active ? aqua:lightInk)
                    .lineLimit(1).help(headline)
            }
            Spacer(minLength:0)
            if controller.busy {ProgressView().controlSize(.small)}
            let label=output.active ? "Reducir el mando":"Ocultar el mando"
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
                Text(verbatim:titles ? item.title:"Vídeo en curso").font(.system(size:17,weight:.bold))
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
                    .accessibilityElement(children:.ignore).accessibilityLabel("Avance")
                    .accessibilityValue(clock(item.seconds)+" de "+clock(item.duration))
                }
                HStack(spacing:8){
                    if item.previous {tool("Anterior","backward.end.fill"){b.command("previous")}}
                    tool("Retroceder 10 segundos","gobackward.10"){b.command("rewind")}
                    tool(item.paused ? "Reproducir":"Pausar",item.paused ? "play.fill":"pause.fill",large:true){b.command("toggle")}
                    tool("Avanzar 10 segundos","goforward.10"){b.command("forward")}
                    if item.next {tool("Siguiente","forward.end.fill"){b.command("next")}}
                }.frame(maxWidth:.infinity)
            }.padding(13).background(aqua.opacity(0.065),in:RoundedRectangle(cornerRadius:16))
        } else {
            info("Usa los controles del vídeo en la pantalla de destino.")
        }
    }
    private var remote:some View {
        VStack(spacing:12) {
            controls
            HStack {
                Button {b.onDuo?("duo",nil)}label:{
                    HStack(spacing:6){
                        Image(nsImage:NekoMark.together).renderingMode(.original).accessibilityHidden(true)
                        Text("Ver juntos")
                    }.padding(.horizontal,10)
                }
                Spacer()
                SleepOptions(b:b,desk:desk).menuStyle(.borderlessButton).fixedSize()
            }
            if output.active {
                action("Volver al Mac","macbook",aqua){controller.restore()}
            } else {
                action("Cambiar AirPlay o volver al Mac","airplayvideo",aqua){controller.picker()}
                info("Selecciona este Mac en la lista de AirPlay para dejar de transmitir.")
            }
        }
    }
    @ViewBuilder private var destinations:some View {
        if !screens.isEmpty {
            ScrollView {
                VStack(spacing:6){
                    ForEach(Array(screens.enumerated()),id:\.offset){_,screen in
                        choice(screen.localizedName,"Mover el vídeo y dejar el mando aquí","tv",aqua) {
                            controller.send(to:screen)
                        }.disabled(controller.busy)
                    }
                }
            }.frame(height:min(120,CGFloat(screens.count*64-6)))
        }
        if b.supportsAirPlay {
            choice("AirPlay de vídeo","Elegir el receptor en el reproductor","airplayvideo",aqua){controller.picker()}
        }
        choice("Conectar una pantalla","Apple TV, HDMI, Smart TV o iPad","display.2",flame,expanded:guide == .connect){
            guide=guide == .connect ? nil:.connect
        }
        if guide == .connect {
            info("Conecta el cable HDMI o usa Duplicar pantalla en el Centro de control. Elige ampliar el escritorio. La pantalla aparecerá arriba. Con iPad, usa Sidecar.")
            action("Abrir Pantallas","display",nil){controller.settings(.screens)}
        }
        choice("Google Cast","Chromecast o Google TV con Chrome","rectangle.on.rectangle",flame,expanded:guide == .chrome){
            guide=guide == .chrome ? nil:.chrome
        }
        if guide == .chrome {
            if TVController.chrome != nil {
                info("Elige solo la ventana de Neko y transmite la pestaña desde Chrome. El sonido sigue en el Mac. Lo que abras dentro de esa ventana también se verá.")
                action("Abrir en Google Chrome","arrow.up.right.square",flame){controller.chromeCast()}
            } else {info("Necesitas Google Chrome en este Mac y un receptor Google Cast en la misma red.")}
        }
        if guide==nil && screens.isEmpty {
            info("Al ampliar el escritorio, el vídeo va al televisor y el mando se queda aquí. Al duplicar, también se verá el escritorio.")
        }
    }
    private var compactControls:some View {
        HStack(spacing:9){
            tool("Ampliar el mando","chevron.up"){controller.collapse()}
            Spacer(minLength:0)
            if canDrive {
                tool("Retroceder 10 segundos","gobackward.10"){b.command("rewind")}
                let paused=desk.current?.paused==true
                tool(paused ? "Reproducir":"Pausar",paused ? "play.fill":"pause.fill",large:true){b.command("toggle")}
                tool("Avanzar 10 segundos","goforward.10"){b.command("forward")}
            } else {Text("Mando de Neko").font(.headline)}
            Spacer(minLength:0)
            tool("Volver al Mac","macbook"){controller.restore()}
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            if output.active && controller.compact {compactControls}
            else {
            header
            if !controller.message.isEmpty {info(controller.message)}
            if active {remote} else {destinations}
            Divider().overlay(.white.opacity(0.1))
            HStack {
                Button{controller.settings(.sound)}label:{Label("Salida de sonido",systemImage:"speaker.wave.2.fill")}
                Spacer()
                Text("⌘ ⇧ T").font(.system(size:13,weight:.bold,design:.rounded))
                    .accessibilityLabel("Comando Mayúsculas T")
            }.buttonStyle(.plain).font(.system(size:12,weight:.semibold)).foregroundStyle(lightInk)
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
