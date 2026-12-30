import AppKit
import WebKit

@MainActor final class LocalOnly: NSObject,WKNavigationDelegate {
    private(set) var blocked=0
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void){
        let allowed = action.request.url?.scheme=="about"
        if !allowed {blocked+=1}
        decisionHandler(allowed ? .allow : .cancel)
    }
}
private final class OffscreenWindow:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState { .visible }
}
@main struct Test {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {
                let path=CommandLine.arguments[1]+"/"
                let css=try ["app.css","details.css","player.css","pocket.css","source.css","ink.css","stream.css","crunchy.css","cinema.css","advance.css","ratings.css","studio.css","radar.css","welcome.css","scenes.css","discovery.css","home.css","explore.css","autocomplete.css","latest.css","roof.css","editorial.css","press.css","finish.css","journal.css","watch.css","watchStage.css","watchMessages.css","watchBreak.css","watchStatus.css","social.css","match-deck.css","presence.css","together.css","checkIn.css","collections.css","mikaTasks.css","mikaAgent.css","mikaPresence.css"].map{try String(contentsOfFile:path+$0,encoding:.utf8)}.joined(separator:"\n")
                let rails = ProcessInfo.processInfo.environment["NEKO_RAILS"]
                let fixtures: [String], cases: [String]
                switch rails {
                case nil:
                    fixtures = ["mock.js"]
                    cases = ["cases.js","lists.js","cinema.js","profile.js","welcome.js"]
                case "home":
                    fixtures = ["mock.js","mock-home.js",path+"usage.js"]
                    cases = ["access.js","home.js"]
                case "profiles", "profiles-en":
                    fixtures = ["mock.js","mock-profiles.js",path+"locale.js"]
                    cases = ["profiles.js"]
                case "account":
                    fixtures = ["mock.js","mock-account.js",path+"locale.js",path+"account.js",path+"devices.js"]
                    cases = ["account.js"]
                default:
                    fixtures = ["mock.js","mock-rails.js"]
                    cases = ["rails.js","news.js"]
                }
                let bundle=["catalog","routing","plan","icons","platforms","crunchy","grid","cinema","premieres","ratings","standby","pocketCore","pocketJapanese","pocketArt","pocket","mika-policy","taste","signals","starters","shortlist","avatars","scenes","knowledge","radar","guide","mika","curator","library","studio","welcome","tuning","home","explore-index","explore","typeahead","autocomplete","journal","shared-progress","checkIn","checkInUI","watchStage","watchMessages","watchBreakArt","watchBreak", "watchStatus","watch","presence","match-catalog","match-deck","social","together","collections","mikaGoals","mikaWatch","mikaTasks","mikaAgent","mikaPresence","app"].map{path+$0+".js"}
                let language=rails=="profiles-en" ? "globalThis.nekoLanguage='en';" : ""
                let js=try language+(fixtures+bundle+cases).map{try String(contentsOfFile:$0,encoding:.utf8)}.joined(separator:"\n;\n")
                let cfg=WKWebViewConfiguration()
                cfg.websiteDataStore = .nonPersistent()
                let frame = rails=="desktop" ? NSRect(x:0,y:0,width:1440,height:950) : NSRect(x:0,y:0,width:860,height:550)
                let view=WKWebView(frame:frame,configuration:cfg)
                let window=OffscreenWindow(contentRect:frame.offsetBy(dx:-9000,dy:-9000),styleMask:.borderless,backing:.buffered,defer:false)
                window.ignoresMouseEvents=true
                window.isExcludedFromWindowsMenu=true
                window.isRestorable=false
                window.alphaValue=0
                window.contentView=view
                NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
                let guardrail=LocalOnly()
                view.navigationDelegate=guardrail
                var body=try String(contentsOfFile:path+"shell.html",encoding:.utf8)
                body=body.replacingOccurrences(of:"{{css}}",with:css)
                    .replacingOccurrences(of:"script-src 'none'",with:"script-src 'unsafe-inline'")
                    .replacingOccurrences(of:"connect-src 'self'",with:"connect-src 'none'")
                    .replacingOccurrences(of:"{{images}}",with:"")
                    .replacingOccurrences(of:"{{frames}}",with:"'none'")
                    .replacingOccurrences(of:"{{brand}}",with:try String(contentsOfFile:path+"lockup.svg",encoding:.utf8))
                body=body.replacingOccurrences(of:"</body>",with:"<script>\(js)</script></body>")
                view.loadHTMLString(body,baseURL:nil)
                for _ in 0..<160 {
                    if (try? await view.evaluateJavaScript("typeof runAll === 'function'") as? Bool)==true { break }
                    try await Task.sleep(for:.milliseconds(75))
                }
                let result=try await view.callAsyncJavaScript("return await runAll()",arguments:[:],in:nil,contentWorld:.page)
                window.orderOut(nil);print(result ?? "No results")
                let rows=(result as? String ?? "").split(separator:"\n")
                let good=rows.filter{$0.hasPrefix("OK ")}.count
                print("Tests passed \(good)/\(rows.count). External navigations blocked \(guardrail.blocked).")
                guard !rows.isEmpty,good==rows.count,guardrail.blocked==0 else { exit(1) }
                exit(0)
            }catch{print((error as NSError).userInfo);exit(2)}
        }
        app.run()
    }
}
