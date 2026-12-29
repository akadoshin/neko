import SwiftUI
import WidgetKit

@main struct NekoWidgets:WidgetBundle {
    var body:some Widget {
        Pocket()
        WatchPanel()
        RemoteButtonWidget()
        if #available(iOS 18.0,*) {RemoteControlWidget()}
    }
}

extension Color {
    static let neko = Color(red:1,green:0.47,blue:0.30)
    static let paper = Color(red:1,green:0.97,blue:0.94)
    static let ink = Color(red:0.07,green:0.065,blue:0.09)
}

struct Cat:View {
    var size:CGFloat = 32
    var body:some View {
        Image("Logo").resizable().scaledToFit().frame(width:size,height:size).accessibilityHidden(true)
    }
}

struct Lines:View {
    var body:some View {
        GeometryReader {reader in
            ZStack {
                Color.ink
                Path { p in
                    let w=reader.size.width,h=reader.size.height
                    p.move(to:CGPoint(x:w*0.91,y:0))
                    p.addLine(to:CGPoint(x:w*0.49,y:h))
                    p.addLine(to:CGPoint(x:w,y:h))
                    p.addLine(to:CGPoint(x:w,y:0))
                    p.closeSubpath()
                }.fill(Color.neko.opacity(0.09))
                Canvas { canvas,size in
                    for row in 0..<8 {
                        for col in 0..<(10-row) {
                            let r=CGFloat(11-row-col)*0.15
                            let point=CGRect(x:size.width-7-CGFloat(col*6),y:CGFloat(6+row*6),width:r*2,height:r*2)
                            canvas.fill(Path(ellipseIn:point),with:.color(Color.neko.opacity(0.68)))
                        }
                    }
                }
            }
        }
    }
}

private struct PocketTime:TimelineEntry {
    let date:Date
    var dayPart:String {
        switch Calendar.current.component(.hour,from:date) {
        case 5..<12:NekoLanguage.text("This morning")
        case 12..<18:NekoLanguage.text("This afternoon")
        default:NekoLanguage.text("Tonight")
        }
    }
}

private struct Schedule:TimelineProvider {
    func placeholder(in context:Context)->PocketTime {PocketTime(date:Date())}
    func getSnapshot(in context:Context,completion:@escaping (PocketTime)->Void) {
        completion(placeholder(in:context))
    }
    func getTimeline(in context:Context,completion:@escaping (Timeline<PocketTime>)->Void) {
        let now = Date()
        let calendar=Calendar.current
        var entries=[PocketTime(date:now)]
        for _ in 0..<6 {
            let after=entries.last?.date ?? now
            guard let next=[5,12,18].compactMap({calendar.nextDate(after:after,matching:DateComponents(hour:$0,minute:0,second:0),matchingPolicy:.nextTime)}).min(),next>after else{break}
            entries.append(PocketTime(date:next))
        }
        completion(Timeline(entries:entries,policy:.atEnd))
    }
}

private struct Launcher:View {
    @Environment(\.widgetFamily) private var family
    let entry:PocketTime
    private var compact:some View {
        VStack(alignment:.leading,spacing:2) {
            HStack(spacing:3) {
                Cat(size:29)
                Text("neko").font(.system(size:22,weight:.black)).italic().tracking(-1)
            }
            Spacer(minLength:2)
            Text(entry.dayPart.uppercased()).font(.system(size:10,weight:.heavy)).tracking(1).foregroundStyle(Color.neko)
            Text(NekoLanguage.text("Continue")).font(.system(size:23,weight:.black)).italic().tracking(-0.8)
                .minimumScaleFactor(0.65).lineLimit(1)
            Rectangle().fill(Color.neko).frame(width:41,height:3).rotationEffect(.degrees(-3)).accessibilityHidden(true)
        }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.leading)
    }
    private func link(_ route:PocketLink,_ name:String,_ glyph:PocketMark.Symbol) -> some View {
        Link(destination:route.url) {
            HStack(spacing:6) {
                PocketMark(symbol:glyph).frame(width:17,height:17).foregroundStyle(Color.neko)
                Text(name).font(.system(size:14,weight:.bold)).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength:0)
            }.frame(maxHeight:.infinity).contentShape(Rectangle())
        }
    }
    var body:some View {
        Group {
            switch family {
            case .accessoryCircular:
                ZStack {AccessoryWidgetBackground();Cat(size:40)}
                    .accessibilityLabel(NekoLanguage.text("Continue watching in Neko"))
            case .accessoryRectangular:
                HStack(spacing:6) {
                    Cat(size:32)
                    VStack(alignment:.leading) {
                        Text("Neko").font(.headline)
                        Text(NekoLanguage.text("Continue")).font(.subheadline)
                    }
                }
            case .systemMedium:
                HStack(spacing:12) {
                    compact
                    Divider().background(Color.neko.opacity(0.54))
                    VStack(spacing:0) {
                        link(.mika,"Mika",.mika)
                        link(.explore,NekoLanguage.text("Explore"),.explore)
                        link(.downloads,NekoLanguage.text("Downloads"),.download)
                    }
                }
            default:compact
            }
        }
        .foregroundStyle(Color.paper)
        .containerBackground(for:.widget) {
            if family == .systemSmall || family == .systemMedium {Lines()}
        }
        .widgetURL(PocketLink.resume.url)
    }
}

struct Pocket:Widget {
    let kind = "NekoPocket"
    var body:some WidgetConfiguration {
        StaticConfiguration(kind:kind,provider:Schedule()) {entry in Launcher(entry:entry)}
            .configurationDisplayName(NekoLanguage.text("One tap to resume"))
            .description(NekoLanguage.text("Resume your last episode or open your list. The medium widget also includes Mika, Explore and Downloads."))
            .supportedFamilies([.systemSmall,.systemMedium,.accessoryCircular,.accessoryRectangular])
    }
}

private struct RemoteButtonWidget:Widget {
    var body:some WidgetConfiguration {
        StaticConfiguration(kind:"NekoTVRemote",provider:Schedule()){_ in
            VStack(spacing:6){
                Image(systemName:"av.remote.fill").font(.title2).foregroundStyle(Color.neko)
                Text(NekoLanguage.isEnglish ? "TV remote":"Mando TV").font(.caption.bold()).lineLimit(1)
            }.containerBackground(for:.widget){Lines()}.widgetURL(PocketLink.remote.url)
        }
        .configurationDisplayName(NekoLanguage.isEnglish ? "Neko TV remote":"Mando de Neko TV")
        .supportedFamilies([.accessoryRectangular,.systemSmall])
    }
}

@available(iOS 18.0,*)
private struct RemoteControlWidget:ControlWidget {
    var body:some ControlWidgetConfiguration {
        StaticControlConfiguration(kind:"NekoTVControl"){
            ControlWidgetButton(action:OpenRemoteIntent()){
                Label(NekoLanguage.isEnglish ? "Neko TV remote":"Mando de Neko TV",systemImage:"av.remote.fill")
            }.tint(Color.neko)
        }.displayName("Neko TV")
    }
}
