import AppKit
import WebKit

@main struct Scenes {
    @MainActor static func main() async throws {
        NSApplication.shared.setActivationPolicy(.prohibited)
        let url=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("matrix.html")
        let window=NSWindow(contentRect:NSRect(x:-4000,y:-4000,width:1250,height:820),styleMask:.borderless,backing:.buffered,defer:false)
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let view=WKWebView(frame:window.contentView!.bounds,configuration:config)
        window.contentView=view
        view.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
        for _ in 0..<80 {
          try await Task.sleep(for:.milliseconds(100))
          if !view.isLoading {break}
        }
        guard !view.isLoading else {print("No cargó la matriz de WebKit");exit(1)}
        let views=["guide":6,"ranking":20,"duel":20,"comparison":32,"pace":8,"runtime":4,"calendar":4,"profile":18,
                   "index":8,"shelf":8,"pulse":8,"connections":8,
                   "resume":8,"budget":8,"taste":8,"selection":8,"detail":2,"compare":6,
                   "benchmark":10,"ties":10,"clues":8,"score":4,"scores":8,"leaderboard":8,"reviews":4,"affinity":8]
        let sizes=[(1280,646),(1080,685),(860,556),(760,455),(710,416),(590,305),(570,270),(1280,530),
                   (1280,460),(1280,480),(1280,580),(1280,586)]
        var failed=false
        for (screen,w) in sizes {
          window.setContentSize(NSSize(width:screen,height:850))
          try await Task.sleep(for:.milliseconds(100))
          do {
            let js="document.querySelector('.ns-studio').style.width='\(w)px';run()"
            guard let raw=try await view.evaluateJavaScript(js) as? String,
                let result=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any] else {exit(1)}
            print(w,raw)
            guard result["count"] as? Int==0, result["pages"] as? Int==244, result["cards"] as? Int==586,
                  result["buttons"] as? Int==2506, result["views"] as? [String:Int]==views,
                  result["width"] as? Int==screen, result["panel"] as? Int==w else {failed=true;continue}
          } catch {print(error as NSError);exit(1)}
        }
        if failed {exit(1)}
    }
}
