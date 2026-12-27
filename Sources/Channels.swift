import SwiftUI
import WebKit

struct ChannelVideo {
    let url: URL
    let id: String
    let playlist: Bool

    init?(_ link: URL) {
        guard let url = Platforms.url(link.absoluteString),
              ["www.youtube.com", "youtube.com"].contains(url.host),
              let query = URLComponents(url:url, resolvingAgainstBaseURL:false)?.queryItems,
              query.count == 1, let item = query.first, let id = item.value else { return nil }
        let playlist = url.path == "/playlist" && item.name == "list"
        guard playlist || (url.path == "/watch" && item.name == "v"),
              id.range(of:playlist ? #"\APL[A-Za-z0-9_-]{10,70}\z"# : #"\A[A-Za-z0-9_-]{11}\z"#,
                       options:.regularExpression) != nil else { return nil }
        self.url = url
        self.id = id
        self.playlist = playlist
    }

    func document(origin: URL, resume: Int, generation: Int, startPaused: Bool = false) -> String {
        let selected = playlist ? "" : "videoId:'\(id)',"
        let list = playlist ? ",listType:'playlist',list:'\(id)'" : ""
        let start = !playlist && resume > 0 ? ",start:\(resume)" : ""
        #if CHECKS
        let silent = "event.target.mute()"
        #else
        let silent = ""
        #endif
        return """
        <!doctype html><html lang="\(NekoLanguage.current)"><head><meta charset="utf-8">
        <meta name="referrer" content="strict-origin-when-cross-origin">
        <style>html,body,iframe,#video{display:block;margin:0;border:0;width:100%;height:100%;background:#101013}
        #video:not(iframe){display:grid;place-items:center;font:16px -apple-system;color:#cbcbd2}</style>
        </head><body><div id="video">\(NekoLanguage.text("Preparing the player…"))</div>
        <script>
        const generation=\(generation)
        const requested=\(playlist ? "null" : "'\(id)'")
        let poll,activePlayer
        function channelTransport(command,session) {
          const player=activePlayer
          if(!player||generation!==session)return
          if(command==='pause')return void player.pauseVideo()
          if(command==='toggle'){
            const state=player.getPlayerState()
            if(state===YT.PlayerState.PLAYING||state===YT.PlayerState.BUFFERING)player.pauseVideo()
            else player.playVideo()
            return
          }
          if(command!=='rewind'&&command!=='forward')return
          const current=player.getCurrentTime(),duration=player.getDuration()
          if(!Number.isFinite(current)||!Number.isFinite(duration)||duration<=0)return
          player.seekTo(Math.max(0,Math.min(duration,current+(command==='forward'?10:-10))),true)
        }
        function statusUpdate(type,player) {
          let seconds=0,duration=0
          if (requested && player && player.getVideoUrl) {
            try {
              if (new URL(player.getVideoUrl()).searchParams.get('v')!==requested) return
              seconds=player.getCurrentTime()
              duration=player.getDuration()
            } catch {return}
          }
          window.webkit.messageHandlers.videoState.postMessage({type,seconds,duration,generation})
        }
        function unavailable(){
          activePlayer=null
          clearInterval(poll)
          statusUpdate('failed')
        }
        function onYouTubeIframeAPIReady(){
          new YT.Player('video',{
            width:'100%',height:'100%',\(selected)
            playerVars:{origin:'https://\(origin.host!)',hl:'\(NekoLanguage.current)',playsinline:1\(list)\(start)},
            events:{
              onReady(event){
                activePlayer=event.target
                statusUpdate('ready')
                \(silent)
                \(startPaused ? "statusUpdate('paused')" : "event.target.playVideo()")
              },
              onAutoplayBlocked(){statusUpdate('blocked')},
              onError:unavailable,
              onStateChange(event){
                clearInterval(poll)
                const player=event.target
                switch (event.data) {
                  case YT.PlayerState.PLAYING:
                    statusUpdate('playing',player)
                    if (requested) poll=setInterval(()=>statusUpdate('progress',player),1000)
                    break
                  case YT.PlayerState.PAUSED:
                    statusUpdate('paused',player)
                    break
                  case YT.PlayerState.ENDED:
                    if (requested) statusUpdate('ended',player)
                    break
                }
              }
            }
          })
        }
        </script>
        <script src="https://www.youtube.com/iframe_api" onerror="unavailable()"></script>
        </body></html>
        """
    }
}

@MainActor private final class ChannelRelay: NSObject, WKScriptMessageHandler {
    weak var session: ChannelSession?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let session, message.webView === session.view, message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.protocol == "https",
              message.frameInfo.securityOrigin.host == session.origin.host,
              let data = message.body as? [String:Any],
              data["generation"] as? Int == session.generation, let type = data["type"] as? String else { return }
        session.update(type, seconds:data["seconds"] as? Double ?? 0, duration:data["duration"] as? Double ?? 0)
    }
}

@MainActor final class ChannelSession: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    enum Phase: String { case waiting, ready, playing, paused, ended, blocked, failed }
    @Published private(set) var phase = Phase.waiting
    let video: ChannelVideo
    let view: WKWebView
    let origin: URL
    private var stopped = false
    private(set) var generation = 0
    private var resume: Int
    private var startPaused: Bool
    private var pauseOnStart = false
    private let onEvent: (String, Double, Double) -> Void
    private var bootstrap: WKNavigation?
    private var timer: Task<Void,Never>?

    init(_ video: ChannelVideo, resume: Int = 0, startPaused: Bool = false, onEvent: @escaping (String, Double, Double) -> Void = {_,_,_ in}) {
        self.video = video
        self.startPaused = startPaused
        self.resume = (0...86_400).contains(resume) ? resume : 0
        self.onEvent = onEvent
        let bundle = Bundle.main.bundleIdentifier ?? "local.neko.jkanime"
        origin = URL(string:"https://\(bundle.lowercased())/")!
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.preferences.isElementFullscreenEnabled = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        #endif
        let relay = ChannelRelay()
        config.userContentController.add(relay,name:"videoState")
        view = WKWebView(frame:.zero, configuration:config)
        super.init()
        relay.session = self
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsLinkPreview = false
        #if os(iOS)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.keyboardDismissMode = .interactive
        view.backgroundColor = UIColor(red:0.067, green:0.063, blue:0.09, alpha:1)
        view.underPageBackgroundColor = view.backgroundColor
        #else
        view.underPageBackgroundColor = NSColor(white:0.06,alpha:1)
        #endif
    }

    func load() {
        guard !stopped else { return }
        timer?.cancel()
        generation += 1
        pauseOnStart = false
        phase = .waiting
        view.stopLoading()
        view.pauseAllMediaPlayback(completionHandler:nil)
        bootstrap = view.loadHTMLString(video.document(origin:origin,resume:resume,generation:generation,startPaused:startPaused),baseURL:origin)
        timer = Task { [weak self] in
            do { try await Task.sleep(for:.seconds(18)) } catch { return }
            if self?.phase == .waiting { self?.update("failed") }
        }
    }

    func transport(_ key:String) {
        guard !stopped, phase != .failed, ["toggle","rewind","forward","pause"].contains(key) else { return }
        if phase == .waiting || phase == .ready {
            if key == "pause" { pauseOnStart = true }
            if phase == .waiting { return }
        }
        if key == "toggle" { pauseOnStart = false }
        view.callAsyncJavaScript("channelTransport(command, expectedGeneration)",
            arguments:["command":key, "expectedGeneration":generation], in:nil, in:.page, completionHandler:nil)
    }

    fileprivate func update(_ state:String,seconds:Double = 0,duration:Double = 0) {
        guard !stopped, phase != .failed else { return }
        if state == "progress" {
            guard phase == .playing else { return }
        } else {
            guard let next = Phase(rawValue:state), next != .waiting else { return }
            timer?.cancel()
            phase = next
            if next == .ready {
                #if os(macOS)
                view.window?.makeFirstResponder(view)
                #endif
                return
            }
            if next == .playing { startPaused = false }
            if next == .playing && pauseOnStart {
                pauseOnStart = false
                transport("pause")
            }
            if next == .paused || next == .blocked { pauseOnStart = false }
            if next == .blocked { return }
            if next == .failed { view.pauseAllMediaPlayback(completionHandler:nil) }
        }
        guard !video.playlist else {
            if state == "failed" || state == "playing" || state == "paused" { onEvent(state,0,0) }
            return
        }
        if seconds.isFinite && duration.isFinite && duration > 0 && duration <= 86_400 && (0...duration+1).contains(seconds) {
            resume = state == "ended" ? 0 : Int(seconds)
        }
        onEvent(state,seconds,duration)
    }

    func stop() {
        stopped = true
        timer?.cancel()
        view.stopLoading()
        view.setAllMediaPlaybackSuspended(true,completionHandler:nil)
        view.closeAllMediaPresentations(completionHandler:nil)
        view.configuration.userContentController.removeScriptMessageHandler(forName:"videoState")
        view.navigationDelegate = nil
        view.uiDelegate = nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard !stopped, let frame = action.targetFrame, !action.shouldPerformDownload,
              let target = action.request.url else { decisionHandler(.cancel); return }
        if frame.isMainFrame {
            decisionHandler(target == origin && action.sourceFrame.isMainFrame && phase == .waiting ? .allow:.cancel)
        } else {
            decisionHandler(target.scheme == "https" || target.scheme == "about" ? .allow:.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let http = response.response as? HTTPURLResponse
        let attachment = http?.value(forHTTPHeaderField:"Content-Disposition")?.lowercased().contains("attachment") == true
        decisionHandler(!stopped && !attachment && response.canShowMIMEType ? .allow:.cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if navigation === bootstrap { update("failed") }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if navigation === bootstrap { update("failed") }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { update("failed") }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.deny) }
    @available(iOS 18.4, *)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) { completionHandler(nil) }
}

#if os(macOS)
struct ChannelView: View {
    @StateObject private var session: ChannelSession
    private let title: String
    private let mini: Bool
    private let onMini: () -> Void
    private let onCast: () -> Void
    private let onClose: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduced

    init(video: ChannelVideo, title: String = "", resume: Int = 0, startPaused: Bool = false,
         mini: Bool = false, onMini: @escaping () -> Void = {}, onCast: @escaping () -> Void = {},
         onEvent: @escaping (String, Double, Double) -> Void = {_,_,_ in}, onClose: @escaping () -> Void) {
        self.init(session:ChannelSession(video,resume:resume,startPaused:startPaused,onEvent:onEvent),title:title,
                  mini:mini,onMini:onMini,onCast:onCast,onClose:onClose)
    }

    init(session: @autoclosure @escaping () -> ChannelSession, title: String, mini: Bool,
         onMini: @escaping () -> Void, onCast: @escaping () -> Void = {}, onClose: @escaping () -> Void) {
        _session = StateObject(wrappedValue:session())
        self.title = title
        self.mini = mini
        self.onMini = onMini
        self.onCast = onCast
        self.onClose = onClose
    }

    private var label: String {
        switch session.phase {
        case .waiting: return NekoLanguage.text("Preparing playback…")
        case .failed: return NekoLanguage.text("Video unavailable")
        case .blocked: return NekoLanguage.text("Press Play to start")
        case .ready,.playing,.paused,.ended:
            if !title.isEmpty { return title }
            return session.video.playlist ? NekoLanguage.text("Playlist") : NekoLanguage.text("Playing in Neko")
        }
    }

    private var miniLabel: String {
        mini ? NekoLanguage.text("Restore window") : NekoLanguage.text("Open mini player")
    }

    private var compactHeader: some View {
        HStack(spacing:6) {
            if session.phase == .waiting {
                ProgressView().controlSize(.mini)
            } else {
                Image(systemName:"rectangle.stack.badge.play.fill")
                    .foregroundStyle(Color(red:1,green:0.46,blue:0.29)).accessibilityHidden(true)
            }
            Text(label).font(.system(size:12,weight:.semibold)).lineLimit(1)
                .truncationMode(.tail).frame(maxWidth:.infinity,alignment:.leading)
            if session.phase == .failed {
                Button { session.load() } label: {
                    Image(systemName:"arrow.clockwise").frame(width:30,height:30)
                }
                .help(NekoLanguage.text("Retry")).accessibilityLabel(NekoLanguage.text("Retry"))
            }
            Button(action:onCast) {Image(systemName:"tv").frame(width:30,height:30)}
                .help(NekoLanguage.text("Cast (⌘⇧T)")).accessibilityLabel(NekoLanguage.text("Cast to another screen"))
            Button(action:onMini) {
                Image(systemName:"pip.exit").frame(width:30,height:30)
            }
            .keyboardShortcut(.cancelAction)
            .help(miniLabel+" (Esc)").accessibilityLabel(miniLabel)
            Button(action:onClose) {
                Image(systemName:"xmark").frame(width:30,height:30)
            }
            .help(NekoLanguage.text("Close video")).accessibilityLabel(NekoLanguage.text("Close video"))
        }
        .font(.system(size:14,weight:.semibold))
        .buttonStyle(.borderless)
        .padding(.leading,12).padding(.trailing,6).frame(height:36)
    }

    private var regularHeader: some View {
        HStack(spacing:14) {
            if let url = Bundle.main.url(forResource:"mark",withExtension:"svg"), let image = NSImage(contentsOf:url) {
                Image(nsImage:image).resizable().frame(width:32,height:32).accessibilityHidden(true)
            }
            VStack(alignment:.leading,spacing:2) {
                Text("YOUTUBE").font(.system(size:11,weight:.heavy)).tracking(1.2).foregroundStyle(Color(red:1,green:0.46,blue:0.29))
                Text(label).font(.system(size:16,weight:.bold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            if session.phase == .waiting { ProgressView().controlSize(.small) }
            Spacer()
            Button {
                session.load()
            } label: {
                if session.phase == .failed {
                    Label(NekoLanguage.text("Retry"),systemImage:"arrow.clockwise")
                } else {
                    Image(systemName:"arrow.clockwise")
                }
            }
            .buttonStyle(ServiceButton(accent:session.phase == .failed))
            .help(NekoLanguage.text("Reload")).accessibilityLabel(NekoLanguage.text("Reload"))
            Button(action:onCast) { Image(systemName:"tv") }
                .buttonStyle(ServiceButton())
                .help(NekoLanguage.text("Cast (⌘⇧T)")).accessibilityLabel(NekoLanguage.text("Cast to another screen"))
            Button(action:onMini) { Image(systemName:"pip.enter") }
                .buttonStyle(ServiceButton())
                .help(miniLabel+" (⌘⇧M)").accessibilityLabel(miniLabel)
            Button(action:onClose) { Label(NekoLanguage.text("Return to Neko"),systemImage:"arrow.left") }
                .buttonStyle(ServiceButton()).keyboardShortcut(.cancelAction)
        }
        .padding(.leading,88).padding(.trailing,24).padding(.top,7).frame(height:70)
        .animation(reduced ? nil : .easeOut(duration:0.16),value:session.phase)
    }

    var body: some View {
        VStack(spacing:0) {
            if mini { compactHeader }
            else { regularHeader }
            Rectangle().fill(.white.opacity(0.14)).frame(height:1)
                .overlay(alignment:.leading) {
                    Capsule().fill(Color(red:1,green:0.46,blue:0.29)).frame(width:36,height:3).padding(.leading,mini ? 12 : 87)
                }.accessibilityHidden(true)
            Surface(view:session.view)
        }
        .background(Color(red:16/255,green:16/255,blue:19/255))
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("NekoTransport"))) { note in
            if let command = note.object as? String { session.transport(command) }
        }
        .onAppear { if session.generation == 0 && session.phase == .waiting { session.load() } }
        .onDisappear { session.stop() }
    }
}

#endif
