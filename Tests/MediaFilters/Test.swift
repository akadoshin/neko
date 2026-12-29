import AppKit
import WebKit

private final class OffscreenWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
}

@main struct MediaFilterChecks {
    enum Failure: Error { case load, blocked(String), leaked(String) }

    @MainActor static func main() async throws {
        NSApplication.shared.setActivationPolicy(.prohibited)
        let rules = try Rules.read()
        let blocked = ["/ads/clip.mp4","/embed/mid-roll/manifest.m3u8","/roll/PRE_ROLL.mp4",
                       "/video/postroll/file.ts","/ads-media/clip","/ad-10s.mp4","/preroll_45s.webm",
                       "/adbreak/3/stream.ts","/ads3.m4s","/service/vast.xml","/vmap?client=web","/vast","/AD.MP4?sig=c",
                       "/cdn/publicidad/item.mpd","/video-ads/a.mov","/ad.mp4","/adserver/anuncio.webm"]
        let allowed = ["/episode.m3u8","/audio/downloads/audio.mp4","/ad.mp4upload/main","/my-ads/story.mp4",
                       "/premiere/adventure.webm","/advertising-studio/1/","/vista/12/",
                       "/episode.mp4?next=https://ads.example/ads/other.mp4","/cdn/video.m3u8?sig=vast.xml"]
        for path in blocked + allowed {
            let url=URL(string:"https://cdn.example"+path)!
            guard rules.blocksFrame(url)==blocked.contains(path) else {throw Failure.load}
        }
        for raw in ["https://ads2.example/","https://ADSERVER.example/","https://cdn.doubleclick.net./play",
                    "https://cdn.example/roll/%70reroll/index","https://domain.test@ads.example/"] {
            guard rules.blocksFrame(URL(string:raw)!) else {throw Failure.leaked(raw)}
        }
        let origin = URL(string:CommandLine.arguments[1])!
        for strict in [false,true] {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            config.userContentController.add(try await rules.compile(strict:strict))
            config.mediaTypesRequiringUserActionForPlayback = []
            let view = WKWebView(frame:NSRect(x:0,y:0,width:480,height:300),configuration:config)
            let window = OffscreenWindow(contentRect:view.frame,styleMask:.borderless,backing:.buffered,defer:false)
            window.contentView = view
            defer { window.contentView = nil }
            NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
            let navigation = view.load(URLRequest(url:origin))
            for _ in 0..<150 {
                if view.url==origin && !view.isLoading {break}
                try await Task.sleep(for:.milliseconds(40))
            }
            guard navigation != nil,view.url==origin,!view.isLoading else {throw Failure.load}
            let requests = blocked + allowed + ["/redirect"]
            let result = try await view.callAsyncJavaScript("""
                return await Promise.all(paths.map(path=>fetch(path).then(r=>r.ok).catch(()=>false)))
                """,arguments:["paths":requests],in:nil,contentWorld:.page)
            guard let status=result as? [Bool], status.count==requests.count else {throw Failure.load}
            for (path,succeeded) in zip(requests,status) {
                if succeeded && !allowed.contains(path) {throw Failure.leaked(path)}
                if !succeeded && allowed.contains(path) {throw Failure.blocked(path)}
            }
            let playable = try await view.callAsyncJavaScript("""
                const ready=src=>new Promise(resolve=>{
                  const video=document.createElement('video')
                  const timer=setTimeout(()=>resolve('timeout'),6000)
                  const finish=state=>{clearTimeout(timer);resolve(state)}
                  video.onloadeddata=()=>finish(video.videoWidth===160?'ready':'invalid')
                  video.onerror=()=>finish('error')
                  video.preload='auto'
                  video.muted=true
                  document.body.appendChild(video)
                  video.src=src
                  video.load()
                  video.play().catch(()=>finish('error'))
                })
                return await Promise.all(['/clean/video.mp4','/preroll/video.mp4'].map(ready))
                """,arguments:[:],in:nil,contentWorld:.page)
            guard let states=playable as? [String],states==["ready","error"] else {
                fputs("Unexpected playback states \(playable ?? "none")\n",stderr)
                throw Failure.load
            }
            print("Verified",requests.count,"WebKit requests and two video elements, strict =",strict)
        }
    }
}
