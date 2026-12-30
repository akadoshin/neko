import SwiftUI
import UniformTypeIdentifiers

struct PhoneDownloads:View {
    @ObservedObject var controller:OfflineController
    @ObservedObject var shelf:OfflineShelf
    @State private var revealing=false
    private var hasHidden:Bool {
        controller.proposal?.clip.hidden == true || shelf.clips.contains(where:{$0.hidden}) || shelf.jobs.contains(where:{$0.clip.hidden})
    }
    private func visible(_ clip:OfflineClip)->Bool { !clip.hidden || revealing }
    private func name(_ clip:OfflineClip)->String {visible(clip) ? clip.title:NekoLanguage.text("Private video")}
    @State private var selecting=false
    @State private var enterLink=false
    @State private var url=""
    @State private var title=""
    @State private var removing:OfflineClip?
    var body:some View {
        NavigationStack {
            List {
                if hasHidden {
                    Toggle(NekoLanguage.text("Show private titles"),isOn:$revealing)
                }
                if let proposal=controller.proposal {
                    Section(NekoLanguage.deviceText("Save on this iPhone")) {
                        Text(name(proposal.clip)).bold()
                        if visible(proposal.clip) {
                            Text([proposal.clip.label,proposal.clip.height>0 ? "\(proposal.clip.height)p":"",proposal.url.host ?? ""]
                                .filter{!$0.isEmpty}.joined(separator:" · ")).font(.footnote).foregroundStyle(.secondary)
                        }
                        Text(NekoLanguage.text("Only save authorized videos. Keep Neko open until the download finishes.")).font(.footnote).foregroundStyle(.secondary)
                        Button(NekoLanguage.text("Download video")) {controller.download()}
                        Button(NekoLanguage.text("Cancel"),role:.cancel) {controller.dismissProposal()}
                    }
                }
                if !shelf.notice.isEmpty {
                    Section {Text(shelf.notice).font(.callout)}
                }
                if !shelf.jobs.isEmpty {
                    Section(NekoLanguage.text("Transfers")) {
                        ForEach(shelf.jobs) {job in
                            VStack(alignment:.leading,spacing:10) {
                                Text([name(job.clip),visible(job.clip) ? job.clip.label:""].filter{!$0.isEmpty}.joined(separator:" · ")).bold()
                                if let fraction=job.progress {ProgressView(value:fraction)}
                                else if job.state == .loading && !job.held {
                                    NekoLoading(NekoLanguage.text(job.url.isFileURL ? "Importing":"Downloading"),size:19)
                                        .font(.callout)
                                }
                                if job.held {Text(NekoLanguage.text("Waiting for a better connection")).font(.caption)}
                                if case .failed(let reason)=job.state {Text(reason).font(.caption)}
                                HStack {
                                    Text(size(job.bytes)).font(.caption).foregroundStyle(.secondary)
                                    Spacer()
                                    switch job.state {
                                    case .failed: Button(NekoLanguage.text("Retry")){shelf.resume(job.id)}
                                    case .paused: Button(NekoLanguage.text("Resume")){shelf.resume(job.id)}
                                    default: if !job.url.isFileURL {Button(NekoLanguage.text("Pause playback")){shelf.pause(job.id)}}
                                    }
                                    Button(NekoLanguage.text("Cancel"),role:.destructive){shelf.cancel(job.id)}
                                }.buttonStyle(.borderless).frame(minHeight:42)
                            }
                        }
                    }
                }
                Section {
                    if shelf.clips.isEmpty && shelf.jobs.isEmpty && controller.proposal == nil {
                        VStack(alignment:.leading,spacing:10) {
                            Image(systemName:"square.and.arrow.down.on.square.fill").font(.largeTitle).foregroundStyle(Color.neko)
                            Text(NekoLanguage.text("Watch offline")).font(.title3.bold())
                            Text(NekoLanguage.text("Tap the download arrow on an episode or movie, or import an MP4, M4V or MOV file.")).foregroundStyle(.secondary)
                        }.padding(.vertical,10)
                    }
                    ForEach(shelf.clips) {clip in
                        HStack(spacing:12) {
                            Button {controller.play(clip.id)} label:{
                                HStack(spacing:14) {
                                    Image(systemName:clip.complete ? "arrow.counterclockwise.circle.fill":"play.circle.fill")
                                        .font(.title).foregroundStyle(Color.neko)
                                    VStack(alignment:.leading,spacing:5) {
                                        Text(name(clip)).font(.headline).lineLimit(2)
                                        Text([visible(clip) ? clip.label : "",size(clip.bytes)].filter{!$0.isEmpty}.joined(separator:" · "))
                                            .font(.caption).foregroundStyle(.secondary)
                                        if clip.duration>0 && clip.seconds>0 {ProgressView(value:min(1,clip.seconds/clip.duration))}
                                    }
                                    Spacer()
                                }.frame(minHeight:48).contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityHint(NekoLanguage.text("Play in Neko"))
                            Menu {
                                Button(NekoLanguage.text("Watch from the beginning"),systemImage:"gobackward"){controller.play(clip.id,restart:true)}
                                ShareLink(item:shelf.file(clip)) {Label(NekoLanguage.text("Share copy"),systemImage:"square.and.arrow.up")}
                                Button(NekoLanguage.deviceText("Remove from iPhone"),systemImage:"trash",role:.destructive){removing=clip}.disabled(shelf.current==clip.id)
                            } label:{Image(systemName:"ellipsis.circle").frame(width:44,height:44)}
                                .accessibilityLabel((NekoLanguage.isEnglish ? "Options for \(name(clip))" : "Opciones de \(name(clip))"))
                        }
                    }
                } header:{
                    HStack {Text(controller.name);Spacer();Text(size(shelf.used))}
                }
                Section {
                    Button {selecting=true} label:{Label(NekoLanguage.text("Import from Files"),systemImage:"folder")}
                    Button {enterLink=true} label:{Label(NekoLanguage.text("Add direct link"),systemImage:"link")}
                    Toggle(NekoLanguage.text("Prefer downloaded copy"),isOn:Binding(get:{shelf.preferLocal},set:shelf.setPreference))
                } footer:{Text(NekoLanguage.text("Downloads belong to the active profile. Keep the app open during transfers."))}
            }
            .scrollContentBackground(.hidden).background(Color("Ink"))
            .onReceive(NotificationCenter.default.publisher(for:UIApplication.didEnterBackgroundNotification)) { _ in revealing=false }
            .navigationTitle(NekoLanguage.text("Downloads"))
            .toolbar {ToolbarItem(placement:.confirmationAction) {Button(NekoLanguage.text("Done")){controller.hide()}}}
            .fileImporter(isPresented:$selecting,allowedContentTypes:[.mpeg4Movie,.quickTimeMovie,UTType(filenameExtension:"m4v") ?? .mpeg4Movie],allowsMultipleSelection:true) {result in
                guard controller.shelf === shelf else {return}
                do {
                    for selected in try result.get() {
                        if let clip=OfflineClip.own(selected) {shelf.enqueue(clip,url:selected)}
                        else {shelf.notice=NekoLanguage.text("Unsupported file format.")}
                    }
                } catch {shelf.notice=NekoLanguage.text("Couldn't open the selection.")}
            }
            .alert(NekoLanguage.text("Add video"),isPresented:$enterLink) {
                TextField("https://…",text:$url).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                TextField(NekoLanguage.text("Optional title"),text:$title)
                Button(NekoLanguage.text("Cancel"),role:.cancel){url="";title=""}
                Button(NekoLanguage.text("Save")){if controller.add(url,title:title){url="";title=""}}.disabled(url.isEmpty)
            } message: { Text(NekoLanguage.text("Use a direct HTTPS link to a file you have permission to save.")) }
            .alert(NekoLanguage.text("Delete this copy?"),isPresented:Binding(get:{removing != nil},set:{if !$0 {removing=nil}}),presenting:removing) {clip in
                Button(NekoLanguage.text("Cancel"),role:.cancel){}
                Button(NekoLanguage.text("Delete"),role:.destructive){shelf.remove(clip.id)}
            } message:{clip in Text(name(clip))}
        }
    }
    private func size(_ bytes:Int64) -> String {ByteCountFormatter.string(fromByteCount:bytes,countStyle:.file)}
}
