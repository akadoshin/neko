import SwiftUI

private let ink=Color(red:0.073,green:0.073,blue:0.096)
private let mist=Color(red:0.76,green:0.76,blue:0.81)
private let mango=Color(red:1,green:0.56,blue:0.39)
private let mint=Color(red:0.38,green:0.92,blue:0.81)

private struct SaveButton:ButtonStyle {
    var fill:Color?
    @State private var hover=false
    @Environment(\.isEnabled) var enabled
    @Environment(\.accessibilityReduceMotion) var reduced
    func makeBody(configuration:Configuration)->some View {
        configuration.label.font(.system(size:13,weight:.semibold))
            .foregroundStyle(fill==nil ? Color.white:ink)
            .frame(minWidth:34,minHeight:34)
            .background(fill ?? .white.opacity(hover ? 0.14:0.065),in:RoundedRectangle(cornerRadius:10))
            .contentShape(Rectangle())
            .brightness(hover && fill != nil ? 0.08:0)
            .opacity(enabled ? 1:0.42)
            .scaleEffect(configuration.isPressed && !reduced ? 0.95:1)
            .animation(reduced ? nil:.easeOut(duration:0.14),value:configuration.isPressed)
            .onHover{hover=$0}
    }
}
private func iconButton(_ symbol:String,_ title:String,_ fill:Color?=nil,action:@escaping ()->Void)->some View {
    Button(action:action){Image(systemName:symbol)}
        .buttonStyle(SaveButton(fill:fill)).accessibilityLabel(title).help(title)
}
private func saveAction(_ title:String,_ symbol:String,_ fill:Color?=nil,action:@escaping ()->Void)->some View {
    Button(action:action){Label(title,systemImage:symbol).padding(.horizontal,12).fixedSize()}
        .buttonStyle(SaveButton(fill:fill))
}
private func weight(_ size:Int64)->String {
    ByteCountFormatter.string(fromByteCount:size,countStyle:.file)
}
private func timecode(_ seconds:Double)->String {
    let n=Int(min(3600000,max(0,seconds.rounded())))
    return n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
}

@MainActor struct OfflineView:View {
    @ObservedObject var controller:OfflineController
    @ObservedObject var shelf:OfflineShelf
    @State private var showNames=false
    @State private var adding=false
    @State private var search=""
    @State private var address=""
    @State private var title=""
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var hasPrivate:Bool {
        shelf.clips.contains{$0.hidden} || shelf.jobs.contains{$0.clip.hidden} || controller.proposal?.clip.hidden==true
    }
    private func name(_ c:OfflineClip)->String {c.hidden && !showNames ? NekoLanguage.text("Private video"):c.title}
    private func label(_ c:OfflineClip)->String {
        if c.hidden && !showNames {return ""}
        if !c.label.isEmpty {return c.label}
        switch c.presentation {
        case "film":return NekoLanguage.text("Movie")
        case "series":return NekoLanguage.text("Episode ")+c.number
        case "parts":return NekoLanguage.text("Part ")+c.number
        default:return NekoLanguage.text("Special")
        }
    }
    private func resetForm(){adding=false;address="";title=""}
    private var header:some View {
        HStack(spacing:13){
            ZStack {
                Image(systemName:"tray.fill").font(.system(size:36,weight:.bold)).foregroundStyle(mango).offset(y:5)
                Image(nsImage:NekoMark.menu).renderingMode(.template).foregroundStyle(.white).offset(y:-9)
                Image(systemName:"arrow.down.circle.fill").font(.system(size:17,weight:.heavy))
                    .foregroundStyle(ink,mint).background(ink,in:Circle()).offset(x:18,y:11)
            }.frame(width:49,height:48).rotationEffect(.degrees(-8)).accessibilityHidden(true)
            VStack(alignment:.leading,spacing:3){
                Text(NekoLanguage.text("Downloads")).font(.system(size:25,weight:.heavy,design:.rounded))
                Text(controller.name).lineLimit(1).foregroundStyle(mist)
            }
            Spacer()
            if hasPrivate {
                iconButton(showNames ? "eye.slash":"eye",showNames ? NekoLanguage.text("Hide private titles"):NekoLanguage.text("Show private titles")){showNames.toggle()}
            }
            iconButton("folder",NekoLanguage.text("Open this profile's folder in Finder")){NSWorkspace.shared.open(shelf.directory)}
            iconButton("xmark",NekoLanguage.text("Close downloads")){controller.hide()}
        }.padding(.horizontal,20).padding(.vertical,16)
        .background(LinearGradient(colors:[mango.opacity(0.11),.clear],startPoint:.topLeading,endPoint:.trailing))
    }
    private var linkForm:some View {
        VStack(alignment:.leading,spacing:10){
            Text(NekoLanguage.text("HTTPS video file")).font(.headline)
            SecureField(NekoLanguage.text("Paste the direct link"),text:$address).modifier(PanelInput(icon:"link",tint:mint))
            TextField(NekoLanguage.text("Name in your library (optional)"),text:$title).modifier(PanelInput(icon:"textformat",tint:mint))
            HStack {
                Text(NekoLanguage.text("Only public links you have permission to save.")).font(.callout).foregroundStyle(mist).fixedSize(horizontal:false,vertical:true)
                Spacer()
                saveAction(NekoLanguage.text("Add"),"arrow.down.to.line",mint){
                    if controller.add(address,title:title) {resetForm();search=""}
                }.disabled(address.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            }
        }
    }
    private func proposal(_ p:OfflineController.Proposal)->some View {
        VStack(alignment:.leading,spacing:10){
            Label(NekoLanguage.text("Save offline"),systemImage:"arrow.down.to.line").font(.headline).foregroundStyle(mint)
            Text(name(p.clip)).font(.system(size:19,weight:.bold)).lineLimit(2)
            Text([label(p.clip),p.clip.height>0 ? "\(p.clip.height)p":"",p.clip.hidden && !showNames ? "":p.url.host ?? ""].filter{!$0.isEmpty}.joined(separator:"  ·  "))
                .lineLimit(1).foregroundStyle(mist)
            Text(NekoLanguage.text("Only save authorized videos. Keep Neko open until the download finishes.")).font(.callout).foregroundStyle(mist).fixedSize(horizontal:false,vertical:true)
            HStack {
                saveAction(NekoLanguage.text("Download"),"arrow.down.circle.fill",mint){controller.download()}
                saveAction(NekoLanguage.text("Cancel"),"xmark"){controller.dismissProposal()}
            }
        }.frame(maxWidth:.infinity,alignment:.leading).padding(16)
        .background(mint.opacity(0.09),in:RoundedRectangle(cornerRadius:15))
        .overlay(RoundedRectangle(cornerRadius:15).stroke(mint.opacity(0.4)))
    }
    private func bar(_ value:Double,color:Color)->some View {
        GeometryReader { box in
            Capsule().fill(.white.opacity(0.12))
                .overlay(alignment:.leading){
                    Capsule().fill(color).frame(width:box.size.width*min(1,max(0,value)))
                }
        }.frame(height:5)
            .accessibilityElement().accessibilityLabel(NekoLanguage.text("Progress")).accessibilityValue("\(Int(value*100)) %")
    }
    private func jobRow(_ job:OfflineJob)->some View {
        HStack(spacing:10){
            VStack(alignment:.leading,spacing:7){
                Text([name(job.clip),label(job.clip)].filter{!$0.isEmpty}.joined(separator:"  ·  ")).font(.headline).lineLimit(2)
                Group {
                    switch job.state {
                    case .queued:Text(NekoLanguage.text("Queued"))
                    case .failed(let message):Text(message).foregroundStyle(mango).fixedSize(horizontal:false,vertical:true)
                    case .paused,.loading:
                        let state=job.held ? NekoLanguage.text("Waiting for a better connection"):job.state == .paused ? NekoLanguage.text("Paused"):job.url.isFileURL ? NekoLanguage.text("Importing"):NekoLanguage.text("Downloading")
                        let details=job.size.map{ (NekoLanguage.isEnglish ? "  ·  \(weight(job.bytes)) of \(weight($0))" : "  ·  \(weight(job.bytes)) de \(weight($0))") } ?? ""
                        HStack(spacing:6) {
                            if job.progress == nil && job.state == .loading && !job.held {NekoLoading(size:18)}
                            Text(state+details).monospacedDigit()
                        }
                        if let fraction=job.progress {bar(fraction,color:job.state == .paused ? mango:mint)}
                    }
                }.foregroundStyle(mist).font(.callout)
            }
            Spacer()
            switch job.state {
            case .paused:iconButton("arrow.down.to.line",NekoLanguage.text("Resume"),mint){shelf.resume(job.id)}
            case .failed:iconButton("arrow.clockwise",NekoLanguage.text("Retry")){shelf.resume(job.id)}
            default:if !job.url.isFileURL {iconButton("pause.fill",NekoLanguage.text("Pause playback")){shelf.pause(job.id)}}
            }
            iconButton("xmark",NekoLanguage.text("Cancel and remove from queue")){shelf.cancel(job.id)}
        }.padding(.vertical,6)
    }
    private func clipRow(_ clip:OfflineClip)->some View {
        let playing=shelf.current==clip.id
        let prompt=playing ? NekoLanguage.text("Return to video"):clip.complete ? NekoLanguage.text("Watch again"):clip.seconds>0 ? NekoLanguage.text("Resume"):NekoLanguage.text("Play")
        let info=[label(clip),clip.height>0 ? "\(clip.height)p":nil,timecode(clip.duration),weight(clip.bytes)].compactMap{$0}.filter{!$0.isEmpty}.joined(separator:"  ·  ")
        return HStack(spacing:10){
            iconButton(playing ? "waveform":clip.complete ? "arrow.counterclockwise":"play.fill",prompt,playing ? mango:mint){controller.play(clip.id)}
            VStack(alignment:.leading,spacing:5){
                Text(name(clip)).font(.system(size:15,weight:.bold)).lineLimit(2)
                Text(info).font(.callout).foregroundStyle(mist).lineLimit(2).monospacedDigit()
                if clip.complete {
                    Label(NekoLanguage.text("Watched"),systemImage:"checkmark.circle.fill").font(.caption).foregroundStyle(mint)
                } else if clip.seconds>0 {
                    HStack {
                        bar(clip.seconds/clip.duration,color:mango)
                        Text(timecode(clip.seconds)).monospacedDigit().font(.caption).foregroundStyle(mango)
                    }
                }
            }.frame(maxWidth:.infinity,alignment:.leading)
            if clip.remaining>0 {iconButton("backward.end.fill",NekoLanguage.text("From the beginning")){controller.play(clip.id,restart:true)}}
            iconButton("square.and.arrow.up",NekoLanguage.text("Save As…")){controller.export(clip.id)}.disabled(controller.saving)
            iconButton("trash",playing ? NekoLanguage.text("Close the video to delete it"):NekoLanguage.text("Delete download")){controller.remove(clip.id)}.disabled(playing)
        }.padding(.vertical,7).accessibilityElement(children:.contain)
    }
    private var library:some View {
        let filtered=shelf.clips.filter{search.isEmpty || (name($0)+" "+label($0)).localizedStandardContains(search)}
        return VStack(alignment:.leading,spacing:6){
            HStack {
                Text((NekoLanguage.isEnglish ? "Available · \(shelf.clips.count)" : "Disponibles · \(shelf.clips.count)")).font(.headline)
                Spacer()
                if shelf.clips.count>1 || !search.isEmpty {
                    TextField(NekoLanguage.text("Search Downloads"),text:$search)
                        .modifier(PanelInput(icon:"magnifyingglass",tint:mint)).frame(maxWidth:230)
                    if !search.isEmpty {iconButton("xmark",NekoLanguage.text("Clear search")){search=""}}
                }
            }
            if filtered.isEmpty {Text(NekoLanguage.text("No matches in this profile.")).foregroundStyle(mist).padding(.top,10)}
            LazyVStack(spacing:0) {
                ForEach(filtered){item in
                    clipRow(item)
                    Divider()
                }
            }
        }
    }
    private var empty:some View {
        VStack(spacing:11){
            Image(systemName:"film.stack").font(.system(size:40,weight:.medium)).foregroundStyle(mango)
                .rotationEffect(.degrees(-9)).padding(.bottom,5).accessibilityHidden(true)
            Text(NekoLanguage.text("Your next offline session")).font(.system(size:18,weight:.bold,design:.rounded))
            Text(NekoLanguage.text("Choose Download for offline viewing in player settings or import your own videos."))
                .lineSpacing(2).foregroundStyle(mist).frame(maxWidth:335).multilineTextAlignment(.center).fixedSize(horizontal:false,vertical:true)
            Text("MP4   ·   M4V   ·   MOV").font(.system(size:11,weight:.bold,design:.monospaced)).foregroundStyle(mint)
        }.padding(.vertical,24).frame(maxWidth:.infinity)
    }
    private var bodyContent:some View {
        ScrollViewReader{scroll in
            ScrollView{
                VStack(alignment:.leading,spacing:16){
                    HStack(spacing:10){
                        saveAction(NekoLanguage.text("Import"),"plus.rectangle.on.folder",mango){controller.chooseFiles()}
                        saveAction(adding ? NekoLanguage.text("Cancel"):NekoLanguage.text("From link"),adding ? "xmark":"link"){
                            if adding {resetForm()} else {controller.dismissProposal();adding=true;shelf.notice=""}
                        }
                        Spacer()
                        if controller.saving {NekoLoading(NekoLanguage.text("Saving…")).foregroundStyle(mist)}
                    }.id("top")
                    if let p=controller.proposal {proposal(p)}
                    if adding {linkForm}
                    if !shelf.notice.isEmpty {
                        HStack {
                            Text(shelf.notice).fixedSize(horizontal:false,vertical:true)
                            Spacer()
                            iconButton("xmark",NekoLanguage.text("Dismiss notice")){shelf.notice=""}
                        }.padding(10).background(mango.opacity(0.11),in:RoundedRectangle(cornerRadius:12))
                    }
                    if !shelf.jobs.isEmpty {
                        VStack(alignment:.leading,spacing:7){
                            let active=shelf.jobs.contains{if case .failed=$0.state {return false};return true}
                            Text((active ? NekoLanguage.text("Queue"):NekoLanguage.text("Needs review"))+" · \(shelf.jobs.count)").font(.headline).foregroundStyle(active ? mint:mango)
                            ForEach(shelf.jobs){job in jobRow(job)}
                            if active {Text(NekoLanguage.text("Keep Neko open until finished.")).font(.callout).foregroundStyle(mist)}
                        }
                    }
                    if !shelf.clips.isEmpty {library}
                    else if !adding && controller.proposal==nil && shelf.jobs.isEmpty {empty}
                }.padding(22)
            }
            .onChange(of:controller.proposal?.clip.id){_,id in if id != nil {resetForm();search="";scroll.scrollTo("top",anchor:.top)}}
            .onChange(of:shelf.notice){_,s in if !s.isEmpty {scroll.scrollTo("top",anchor:.top)}}
        }
    }
    var body:some View {
        VStack(spacing:0){
            header
            Divider()
            bodyContent
            Divider()
            HStack(spacing:14){
                VStack(alignment:.leading,spacing:4){
                    Label(weight(shelf.used)+NekoLanguage.text(" in Neko"),systemImage:"internaldrive").font(.headline)
                    if let n=shelf.space {Text(weight(n)+NekoLanguage.text(" free on this Mac")).foregroundStyle(mist).font(.callout)}
                }
                Spacer()
                Toggle(NekoLanguage.text("Prefer local copies"),isOn:Binding(get:{shelf.preferLocal},set:{shelf.setPreference($0)}))
                    .toggleStyle(.switch).tint(mint).foregroundStyle(.white).help(NekoLanguage.text("Play the download of the same episode and edition from the catalog, even when online."))
            }.padding(.horizontal,22).padding(.vertical,16).background(.white.opacity(0.025))
        }
        .font(.system(size:13)).foregroundStyle(.white)
        .background(ink).clipShape(RoundedRectangle(cornerRadius:21))
        .overlay(RoundedRectangle(cornerRadius:21).strokeBorder(.white.opacity(0.15)))
        .preferredColorScheme(.dark)
        .animation(reduced ? nil:.easeInOut(duration:0.16),value:adding)
        .onExitCommand {if adding {resetForm()} else {controller.hide()}}
        .onChange(of:controller.panelSession){_,_ in showNames=false;search="";resetForm()}
    }
}
