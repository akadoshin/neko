import SwiftUI
import WebKit
import Network

private struct RatingsRequest: Decodable {
    enum Provider: String, Decodable { case mal, imdb }
    let provider: Provider
    let anilist: Int
    let mal: Int
    let movie: Bool

    static func parse(_ message: Any) -> Self? {
        guard let raw = message as? String, raw.utf8.count <= 180,
              let query = try? JSONDecoder().decode(Self.self, from: Data(raw.utf8)),
              (0...9_999_999).contains(query.mal), (0...9_999_999).contains(query.anilist),
              query.mal > 0 || (query.anilist > 0 && query.provider == .imdb) else { return nil }
        return query
    }
}

@MainActor private protocol CatalogPlanner: AnyObject {
    var generation: Int { get }
    func cancel()
    func plan(_ raw: String, generation: Int?) async -> String
}
extension HomeModel: CatalogPlanner {}
extension ExploreModel: CatalogPlanner {}

@MainActor final class Channel: NSObject, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    weak var browser: Browser?

    enum CompanionTarget {
        case director, localTool

        // Conversation requests belong exclusively to secondOpinion. Routing
        // and presentation use the deterministic director on both platforms.
        static func parse(_ input: String) -> Self? {
            guard input.utf8.count <= 16_384,
                  let fields = try? JSONSerialization.jsonObject(with: Data(input.utf8)) as? [String:Any],
                  fields["stage"] == nil else { return nil }
            if fields["mode"] == nil { return .localTool } // Onboarding preferences.
            switch fields["mode"] as? String {
            case "route", "present", "consensus": return .director
            case "preflight", "editorial", "perspective", "measurement", "describePlot", "verifyPlot", "expandPlot": return .localTool
            default: return nil
            }
        }
    }

    private func trusted(_ message: WKScriptMessage) -> Bool {
        let origin = message.frameInfo.securityOrigin
        guard let browser else { return false }
        return message.frameInfo.isMainFrame && message.webView === browser.view
            && origin.protocol == "https" && origin.host == Source.url.host && (origin.port == 0 || origin.port == 443)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard trusted(message), message.name == "neko",
              let object = message.body as? [String: Any], let action = object["action"] as? String else { return }
        guard let browser else { return }
        if ["duoQuick","duoJoin","duoLink","duoAccept","duoDismiss","duoAttention","language","persist","clearProgress","serverStats","filter","downloads","download","detailDownload","localPlay","localProgress","localClosed","automaticDownload","playbackBusy","exportJournal","phoneSleep","tvClosed","tvPulse","tvAdvance"].contains(action) || object["session"] != nil {
            guard browser.accepts(object) else { return }
        }
        browser.handle(action, value: object["value"])
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void) {
        #if !CHECKS
        if message.name == "nekoPocket" {
            guard trusted(message), let browser, browser.ready,
                  let action = message.body as? String, action == "rates" || action == "refresh" else {
                replyHandler(nil,"Unavailable")
                return
            }
            Task {
                let result = await PocketRates.shared.rates(refresh: action == "refresh")
                guard browser.ready, self.trusted(message) else { replyHandler(nil,"Unavailable"); return }
                replyHandler(result.payload(),nil)
            }
            return
        }
        if message.name == "nekoUsage" {
            guard trusted(message), let browser, browser.ready,
                  let input = message.body as? [String:Any], browser.accepts(input),
                  let status = browser.usage.handle(input["value"]) else {
                replyHandler(nil,"Unavailable")
                return
            }
            replyHandler(status,nil)
            return
        }
        #endif
        #if !CHECKS || ACCOUNT_CHECKS
        if message.name == "nekoAccount" {
            guard trusted(message), let browser, let input = message.body as? [String:Any],
                  browser.ready, browser.accepts(input) else {
                replyHandler(AccountFailure.changed.result,nil)
                return
            }
            Task {
                let result = await browser.accountRequest(input)
                replyHandler(browser.ready && browser.accepts(input) ? result : AccountFailure.changed.result,nil)
            }
            return
        }
        #endif
        if trusted(message), ["premieres","profiles","companion","trends","secondOpinion","knowledge","leaderboard","homePlan","explorePlan"].contains(message.name),
           let browser, let object = message.body as? [String:Any],
           let input = object["value"] as? String, browser.accepts(object), browser.ready {
            if message.name == "homePlan" || message.name == "explorePlan" {
                let exploring = message.name == "explorePlan"
                let model: any CatalogPlanner = exploring ? browser.exploreModel : browser.homeModel
                model.cancel()
                guard input != "stop", browser.canPlanCatalog, input.utf8.count <= (exploring ? 8192 : 24_576),
                      exploring || !browser.exploreModel.busy else {
                    replyHandler(HomeModel.stopped, nil)
                    return
                }
                if exploring { browser.homeModel.cancel() }
                let stamp = model.generation
                Task {
                    @MainActor func current() -> Bool {
                        browser.canPlanCatalog && browser.accepts(object) && model.generation == stamp &&
                            (exploring || !browser.exploreModel.busy)
                    }
                    guard current() else { replyHandler(HomeModel.stopped, nil); return }
                    let result = await model.plan(input, generation:stamp)
                    replyHandler(current() ? result : HomeModel.stopped, nil)
                }
            } else if message.name == "leaderboard" {
                #if CHECKS
                replyHandler(nil,NekoLanguage.text("Rankings require an online session."))
                #else
                guard !browser.watching, input.utf8.count<=4096 else {replyHandler("{}",nil);return}
                Task {
                    guard browser.ready,!browser.watching,browser.accepts(object) else {replyHandler("{}",nil);return}
                    do {
                        let op=(try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? [String:Any])?["op"] as? String
                        let snapshot:String
                        if op=="reviews" {snapshot=try await ReviewSample.shared.handle(input)}
                        else {snapshot=try await Reception.shared.handle(input)}
                        guard browser.ready,!browser.watching,browser.accepts(object) else {throw CancellationError()}
                        replyHandler(snapshot,nil)
                    } catch {replyHandler(nil,NekoLanguage.text("Couldn't load ratings."))}
                }
                #endif
            } else if message.name == "knowledge" {
                if input=="release" {
                    Task {await Knowledge.shared.releaseVectors();replyHandler("{}",nil)}
                    return
                }
                let player=browser.watching
                guard input.utf8.count<=60000, !player || browser.canCheckEpisode(input) else {replyHandler("{}",nil);return}
                Task {
                    @MainActor func current() -> Bool {
                        browser.ready && browser.watching==player && browser.accepts(object) &&
                            (!player || browser.canCheckEpisode(input))
                    }
                    guard current() else {replyHandler("{}",nil);return}
                    let response=try? await Knowledge.shared.handle(input)
                    guard current() else {replyHandler("{}",nil);return}
                    replyHandler(response ?? "{}",nil)
                }
            } else if message.name == "secondOpinion" {
                if input == "connect" {
                    replyHandler("cancel",nil)
                } else if input == "legacy" {
                    replyHandler(SecondOpinion.hasLegacy ? "true":"false",nil)
                } else if input == "providers" || input == "configured" {
                    #if CHECKS || OPINION_TESTS
                    replyHandler(input=="providers" ? "[]":"false",nil)
                    #else
                    let enabled=browser.externalAllowed
                    let providers=enabled ? #"["openai","anthropic"]"# : "[]"
                    replyHandler(input=="providers" ? providers:(enabled ? "true":"false"),nil)
                    #endif
                } else if input == "forget" {
                    SecondOpinion.forgetCredentials()
                    #if os(iOS)
                    guard PhoneCredentials.lastForgetSucceeded else {replyHandler("false",nil);return}
                    #elseif !CHECKS && !OPINION_TESTS
                    guard MikaCredentials.lastForgetSucceeded else {replyHandler("false",nil);return}
                    #endif
                    replyHandler("true",nil)
                } else if input == "stop" {
                    SecondOpinion.cancel()
                    replyHandler("{}",nil)
                } else {
                    #if CHECKS || OPINION_TESTS
                    replyHandler("{}",nil)
                    #else
                    guard browser.externalAllowed else {replyHandler("{}",nil);return}
                    let generation = SecondOpinion.generation
                    Task {
                        guard generation == SecondOpinion.generation else {replyHandler("{}",nil);return}
                        replyHandler(await browser.requestMika(input,stamp:object),nil)
                    }
                    #endif
                }
            } else if message.name == "trends" {
                guard ["read","refresh","calendar","catalog"].contains(input), !browser.watching else {
                    replyHandler(nil,NekoLanguage.text("Trends unavailable."))
                    return
                }
                Task {
                    do {
                        let json = try await (input=="catalog" ? SharedCatalog.shared.affinities() : input=="calendar" ? Atlas.shared.calendar() : Atlas.shared.snapshot(waitForFresh:input=="refresh"))
                        guard browser.ready, browser.accepts(object) else { throw CancellationError() }
                        replyHandler(json,nil)
                    } catch { replyHandler(nil,NekoLanguage.text("Couldn't refresh trends.")) }
                }
            } else if message.name == "premieres" {
                #if CHECKS
                replyHandler([:],nil)
                #else
                guard input=="sync" || input=="enable" || input.hasPrefix("ready:") && input.utf8.count<=200 else {
                    replyHandler([:],nil)
                    return
                }
                Task {
                    let result=await PremiereAlerts.shared.request(input) { browser.ready && browser.accepts(object) }
                    replyHandler(browser.accepts(object) ? result:[:],nil)
                }
                #endif
            } else if message.name == "profiles" {
                do { replyHandler(try browser.changeProfile(input),nil) }
                catch { replyHandler(nil,error.localizedDescription) }
            } else if input == "stop" {
                Companion.cancel()
                replyHandler("{}",nil)
            } else if input == "prewarm" || input == "prewarmPreflight" {
                if !browser.watching && browser.activeChannel == nil {
                    if input == "prewarm" { browser.cancelPlans() }
                    Companion.prewarm(screening:input == "prewarmPreflight")
                }
                replyHandler("{}",nil)
            } else if input == "status" {
                replyHandler(Companion.status,nil)
            } else if !browser.watching {
                guard let target = CompanionTarget.parse(input) else {
                    replyHandler(nil,NekoLanguage.text("Local AI couldn't respond."))
                    return
                }
                browser.cancelPlans()
                browser.companionRequests += 1
                Task {
                    defer { browser.companionRequests -= 1 }
                    do {
                        guard browser.ready, !browser.watching, browser.accepts(object) else { throw CancellationError() }
                        let response:String
                        switch target {
                        case .director:
                            #if !CHECKS && !OPINION_TESTS
                            response=try await LocalService.direct(input)
                            #else
                            throw Companion.Failure.unavailable
                            #endif
                        case .localTool:
                            response=try await Companion.ask(input)
                        }
                        guard browser.ready, !browser.watching, browser.accepts(object) else { throw CancellationError() }
                        replyHandler(response,nil)
                    } catch { replyHandler(nil,NekoLanguage.text("Local AI couldn't respond.")) }
                }
            } else { replyHandler(nil,NekoLanguage.text("A video is already open.")) }
            return
        }
        if trusted(message), message.name == "ratings", let q = RatingsRequest.parse(message.body) {
            Task {
                do {
                    switch q.provider {
                    case .imdb: replyHandler(try await IMDb.lookup(anilist:q.anilist, mal:q.mal, movie:q.movie), nil)
                    case .mal: replyHandler(try await MyAnimeList.lookup(mal:q.mal), nil)
                    }
                } catch { replyHandler(nil, NekoLanguage.text("Rating unavailable.")) }
            }
            return
        }
        if trusted(message), message.name=="availability", let request=message.body as? String {
            Task {
                do { replyHandler(try await Availability.lookup(request),nil) }
                catch { replyHandler(nil,NekoLanguage.text("Regional availability unconfirmed.")) }
            }
            return
        }
        if trusted(message),message.name=="platforms",let title=message.body as? String {
            Task {
                do { replyHandler(try await Platforms.search(title),nil) }
                catch { replyHandler(nil,NekoLanguage.text("Couldn't check other platforms.")) }
            }
            return
        }
        guard trusted(message), message.name == "nekoCatalog",
              let url = SecondaryCatalog.resolve(message.body) else {
            replyHandler(nil, NekoLanguage.text("Invalid catalog path."))
            return
        }
        Task {
            do { replyHandler(try await SecondaryCatalog.fetch(url), nil) }
            catch { replyHandler(nil, NekoLanguage.text("Couldn't load this catalog.")) }
        }
    }
}

@MainActor final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    private var lastInviteSignal = Date.distantPast
    let view: WKWebView
    let offline=OfflineScheme()
    var onOffline:((String,Any?)->Void)?
    var prepareDownloadsRemoval: (([String],Bool) throws -> Void)?
    var libraryProfile:String {profiles.id}
    var libraryName:String {profiles.activeName}
    @Published private(set) var error: String?
    var onHouseholdChange:(()->Void)?
    var onHouseholdVisibility:((Bool)->Void)?
    var currentInvitation:((String)->Bool)?
    var onHouseholdDismiss:((String)->Void)?
    #if !CHECKS
    var together:TogetherTransport?
    var remoteChange:(()->Void)?
    weak var handset:Handset?
    var socialKeys:DuoCredentials? {
        didSet {
            if oldValue?.address != socialKeys?.address {alertCode=nil}
            remoteChange?()
        }
    }
    private var alertCode:(value:String, address:String, expires:Date)?
    private var friendOutput:(handle:String, address:String, expires:ContinuousClock.Instant)?
    #endif
    @Published private(set) var ready = false {
        didSet {
            guard ready != oldValue else { return }
            #if !CHECKS
            if !ready { usage.leave() }
            #endif
            onHouseholdChange?()
        }
    }
    @Published private(set) var watching = false
    @Published private(set) var mini = false
    private var miniAfterExit = false
    @Published private(set) var wireless = false
    @Published private(set) var supportsAirPlay = false
    @Published private(set) var presenting = false
    enum DisplayEvent {case open, restore, stop}
    var onDisplay:((DisplayEvent)->Void)?
    var onTVScreenChange:((UUID?)->Void)?
    #if os(macOS)
    var onTVEvent:((UUID,[String:Any]?)->Void)?
    var onTVIntent:((Bool)->Void)?
    var onTVCommand:((String)->Bool)?
    func tvRoom(_ action:String,id:UUID,data:[String:Any]=[:]) async throws ->Any? {
        guard ready,activeChannel==nil,watching || desk.television != nil else{return nil}
        return try await view.callAsyncJavaScript("""
            if(globalThis.nekoSession!==stamp)return null;
            return globalThis.nekoTVSession?.receive(id,action,data) ?? null;
            """,arguments:["stamp":session,"id":id.uuidString,"action":action,"data":data],
            in:nil,contentWorld:world)
    }
    func localTV(_ action:String,id:UUID,seconds:Int=0) async throws ->Any? {
        guard ready,activeChannel==nil,watching || ["release","resume","sync","next","previous","commit","cancelChapter"].contains(action) else{return nil}
        return try await view.callAsyncJavaScript("""
            if(globalThis.nekoSession!==stamp)return null;
            return await globalThis.nekoTVControl?.(action,id,seconds) ?? null;
            """,arguments:["stamp":session,"id":id.uuidString,"action":action,"seconds":seconds],
            in:nil,contentWorld:world)
    }
    #endif
    func presentationChanged(_ active:Bool){
        guard presenting != active else{return}
        presenting=active
        if ready {sendWeb(active ? "tvOn":"tvOff")}
    }
    private func resetWireless(){
        if wireless {wireless=false}
        if supportsAirPlay {supportsAirPlay=false}
    }
    let desk = PlaybackDesk()
    private var sleepTask:Task<Void,Never>?
    func setMini(_ enabled:Bool) {
#if os(macOS)
        miniAfterExit=false
        if enabled {
            guard ready, watching else { return }
            onDisplay?(.restore)
            if let window=view.window, window.styleMask.contains(.fullScreen) {
                miniAfterExit=true
                window.toggleFullScreen(nil)
                return
            }
        }
        guard mini != enabled else {return}
        mini=enabled
        guard ready else {return}
        view.callAsyncJavaScript("""
            if (globalThis.nekoSession!==stamp) return;
            document.body.classList.toggle('mini', small);
            window.dispatchEvent(new Event('neko-mini'));
            """,arguments:["small":enabled,"stamp":session],in:nil,in:world,completionHandler:nil)
#else
        if enabled, ready, watching { phoneControl("phonePiP") }
#endif
    }

    #if os(iOS)
    private func publishSleep() {
        guard ready,watching,activeChannel == nil else {return}
        let state:[String:Any] = ["minutes":desk.sleep,"deadline":(desk.deadline?.timeIntervalSince1970 ?? 0)*1000]
        view.callAsyncJavaScript("""
            if (globalThis.nekoSession === stamp) window.dispatchEvent(new CustomEvent('nekoSleep',{detail:state}))
            """, arguments:["state":state,"stamp":session],in:nil,in:world,completionHandler:nil)
    }
    #endif

    func setSleep(_ minutes:Int) {
        guard minutes==0 || ready && watching && [-1,15,30,45,60].contains(minutes) else { return }
        sleepTask?.cancel()
        sleepTask=nil
        let previous=desk.sleep
        desk.sleep=minutes
        desk.deadline=minutes>0 ? Date().addingTimeInterval(Double(minutes)*60) : nil
        if previous == -1 || minutes == -1 {
            if ready { sendWeb(minutes == -1 ? "sleepEnd":"sleepOff") }
        }
        #if os(iOS)
        publishSleep()
        #endif
        guard minutes>0 else {return}
        sleepTask=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(minutes*60))}catch{return}
            guard let self,!Task.isCancelled else{return}
            self.expireSleep()
        }
    }

    func expireSleep() {
        guard desk.sleep>0 else{return}
        setSleep(0)
        if watching {
            if activeChannel==nil && desk.current==nil {sendWeb("pauseWhenReady")}
            else {command("pause")}
        }
    }

    private var pendingLink:(kind:String,code:String)?
    @discardableResult func friendLink(_ url:URL) -> Bool {
        // A link only fills a form. It never sends a request or joins a room.
        let value=url.absoluteString
        guard value.utf8.count<=1800,let code=value.split(separator:"/").last else{return false}
        if value=="neko-pocket://activity" {
            pendingLink=("roomActivity","")
        } else if value.range(of:"^neko-pocket://friend/([A-Fa-f0-9]{32}|[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10})$",options:.regularExpression) != nil ||
            value.range(of:"^https://neko[.]akadoshingames[.]co/friend/[A-Fa-f0-9]{32}/?([?]lang=(es|en))?$",options:.regularExpression) != nil {
            pendingLink=("friendCode",url.lastPathComponent.uppercased())
        } else if value.range(of:"^neko-pocket://pair/[0-9A-HJKMNP-TV-Z]{8}$",options:.regularExpression) != nil {
            pendingLink=("pairCode",String(code))
        } else if value.range(of:"^neko-pocket://room/[A-Za-z0-9_-]{32,1700}$",options:.regularExpression) != nil {
            pendingLink=("roomLink",value)
        } else {return false}
        presentPendingLink()
        return true
    }
    private func presentPendingLink(){
        guard ready,let link=pendingLink else{return}
        pendingLink=nil
        if link.kind=="roomLink" {onDuo?("duoJoin",link.code)}
        else {duoEvent(["kind":link.kind,"code":link.code])}
    }
    var onDuo:((String,Any?)->Void)?
    func duoEvent(_ info:[String:Any]){
        guard ready else{return}
        view.callAsyncJavaScript("if(globalThis.nekoSession===stamp)globalThis.nekoDuo?.(packet)",
            arguments:["stamp":session,"packet":info],in:nil,in:world,completionHandler:nil)
    }
    private func resetPlayback(clearResume:Bool=false) {
        playbackCheckpoint = nil
        onDisplay?(.stop)
        offline.revoke()
        onOffline?("stopped",nil)
        resetWireless()
        onDuo?(clearResume ? "reset":"screen",nil)
        setMini(false)
        setSleep(0)
        desk.current=nil
        if clearResume { desk.resume=nil }
    }
    struct ChannelRequest: Identifiable {
        let id = UUID()
        let url: URL
        let title: String
        let token: String
        let resume: Int
        let startPaused: Bool

        init?(_ value: Any?) {
            let record = value as? [String:Any]
            guard let raw = (record?["url"] as? String) ?? (value as? String),
                  let url = Platforms.url(raw),
                  ["www.youtube.com","youtube.com"].contains(url.host),
                  url.path == "/watch" || url.path == "/playlist",
                  !raw.hasSuffix("/") else { return nil }
            self.url = url
            let title = (record?["title"] as? String) ?? ""
            self.title = String(title.prefix(240)).trimmingCharacters(in:.whitespacesAndNewlines)
            let token = (record?["token"] as? String) ?? UUID().uuidString
            guard !token.isEmpty, token.utf8.count <= 256 else { return nil }
            self.token = token
            let position = (record?["resume"] as? NSNumber)?.doubleValue ?? 0
            self.startPaused = url.path == "/watch" && record?["startPaused"] as? Bool == true
            self.resume = url.path == "/watch" && position.isFinite && (0...86_400).contains(position) ? Int(position) : 0
        }
    }
    @Published private(set) var activeChannel: ChannelRequest?
    private var channelSeconds = 0.0
    private var channelDuration = 0.0
    fileprivate let homeModel = HomeModel()
    fileprivate let exploreModel = ExploreModel()
    fileprivate func cancelPlans() {
        homeModel.cancel()
        exploreModel.cancel()
    }
    fileprivate var companionRequests = 0
    private var planningAllowed = false
    private let allowCloud: Bool
    private(set) var externalAllowed = false
    private var homeLearning = false
    private var homeRemember = false
    private var ratingsOnline = false
    let loadingAppearance = NekoLoadingAppearance()
    fileprivate var canPlanCatalog: Bool {
        ready && !watching && activeChannel == nil && companionRequests == 0 && planningAllowed
    }
    private func applyProfileSettings(_ shelf: [String:Any]) {
        loadingAppearance.motion = shelf["motion"] as? Bool != false
        loadingAppearance.colorIndex = profiles.activeIdentity["color"] as? Int ?? 0
        let allowed = shelf["assistantAI"] as? Bool != false
        let learning = shelf["learning"] as? Bool != false
        let remember = shelf["remember"] as? Bool != false
        let ratings = shelf["ratingsOnline"] as? Bool != false
        if !allowed || learning != homeLearning || remember != homeRemember { cancelPlans() }
        let connected=allowCloud && allowed && shelf["assistantCloud"] as? Bool != false
        if externalAllowed && (!connected || learning != homeLearning || remember != homeRemember || ratings != ratingsOnline) {
            SecondOpinion.reset()
        }
        externalAllowed=connected
        ratingsOnline=ratings
        planningAllowed = allowed
        homeLearning = learning
        homeRemember = remember
        if !remember { playbackCheckpoint = nil; pendingRecovery = nil }
    }
    #if !CHECKS
    fileprivate let usage: UsageMeter
    private var usageForeground: Bool {
        #if os(macOS)
        NSApp?.isActive == true
        #else
        UIApplication.shared.applicationState == .active
        #endif
    }
    private func observeUsage() {
        usage.changed = { [weak self] _ in self?.syncUsage() }
        usage.foreground(usageForeground)
        #if os(macOS)
        let on = NSApplication.didBecomeActiveNotification, off = NSApplication.willResignActiveNotification
        let quit = NSApplication.willTerminateNotification
        #else
        let on = UIApplication.didBecomeActiveNotification, off = UIApplication.willResignActiveNotification
        let quit = UIApplication.willTerminateNotification
        #endif
        NotificationCenter.default.addObserver(self,selector:#selector(usageActive),name:on,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(usageInactive),name:off,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(usageQuit),name:quit,object:nil)
    }
    @objc private func usageActive() { usage.foreground(true); syncUsage(visible:true) }
    @objc private func usageInactive() { usage.foreground(false); syncUsage(visible:false) }
    @objc private func usageQuit() { usage.terminate() }

    private func syncUsage(visible: Bool? = nil) {
        guard ready else { return }
        view.callAsyncJavaScript("""
            if(globalThis.nekoSession !== stamp)return;
            const changed = globalThis.nekoUsageLive !== live;
            globalThis.nekoUsageLive=live;
            if(globalThis.nekoAnalyticsChoice !== choice || changed) {
                globalThis.nekoAnalyticsChoice=choice;
                window.dispatchEvent(new CustomEvent('neko-usage-choice',{detail:choice}));
            }
            if(globalThis.nekoUsageForeground !== active) {
                globalThis.nekoUsageForeground=active;
                window.dispatchEvent(new CustomEvent('neko-usage-foreground',{detail:active}));
            }
            """,arguments:["stamp":session,"choice":usage.choice.rawValue,"active":visible ?? usageForeground,"live":usage.liveEnabled],
            in:nil,in:world,completionHandler:nil)
    }
    #endif
    private let settings: UserDefaults
    private let profiles: ProfileStore
    #if !CHECKS || ACCOUNT_CHECKS
    let account: NekoAccount
    func accountRequest(_ input: [String:Any]) async -> [String:Any] {
        guard ready, accepts(input) else { return AccountFailure.changed.result }
        #if !CHECKS
        if input["action"] as? String=="queueForTV" {
            guard let handset,let title=input["title"] as? String,let source=input["source"] as? String,
                  let slug=input["slug"] as? String else{return ["ok":false]}
            let choice=RemotePick(title:title,slug:slug,source:source)
            return ["ok":await handset.enqueue(choice)]
        }
        if input["action"] as? String=="roomAlerts" {
            guard let current=socialKeys?.address,let method=input["method"] as? String else{return ["ok":false]}
            if method=="open",let url=URL(string:"https://neko.akadoshingames.co/alerts/") {
                #if os(macOS)
                return ["ok":NSWorkspace.shared.open(url)]
                #else
                return ["ok":await UIApplication.shared.open(url)]
                #endif
            }
            // Only a current, server-issued code can enter the clipboard.
            guard method=="copy",let issued=alertCode,current==issued.address,issued.expires>Date(),
                  input["code"] as? String==issued.value else{return ["ok":false]}
            #if os(macOS)
            let board=NSPasteboard.general
            board.clearContents()
            board.setData(Data(),forType:NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))
            guard board.setString(issued.value,forType:.string) else{return ["ok":false]}
            let revision=board.changeCount,delay=issued.expires.timeIntervalSinceNow
            Task { @MainActor in
                try? await Task.sleep(for:.seconds(max(0,delay)))
                if board.changeCount==revision {board.clearContents()}
            }
            #else
            UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier:issued.value]],
                 options:[.localOnly:true,.expirationDate:issued.expires])
            #endif
            return ["ok":true]
        }
        if input["action"] as? String=="friendOutput" {
            // Never let a web message copy arbitrary text or present an arbitrary URL.
            // A successful share request grants one short-lived, account-bound action.
            guard let issued=friendOutput,issued.expires > .now,
                  issued.address==socialKeys?.address,input["handle"] as? String==issued.handle,
                  let method=input["method"] as? String,["share","copy"].contains(method),
                  let url=URL(string:"https://neko.akadoshingames.co/friend/"+issued.handle)
            else{return ["ok":false,"error":"changed"]}
            friendOutput=nil
            return ["ok":outputFriendLink(url,copy:method=="copy")]
        }
        if input["action"] as? String=="social",let body=input["body"] as? [String:Any] {
            let op=body["op"] as? String
            if op=="qr" {return SocialQR.process(body)}
            if op=="localRead" || op=="localStore" || op=="localAck" {
                return profiles.sofa(body)
            }
            guard let together,let keys=socialKeys else{
                return ["ok":false,"error":account.locked(profile:profiles.id) ? "locked" : "missing"]
            }
            if op=="friendLink" || op=="rotate" {friendOutput=nil}
            if op=="pushPair" || op=="pushRevoke" {alertCode=nil}
            let response=await together.request(body,keys:keys,profile:profiles.activeIdentity) { [weak self] in
                guard let self else{return false}
                return self.ready && self.accepts(input) && self.socialKeys?.address==keys.address
            }
            if op=="pushPair",ready,accepts(input),socialKeys?.address==keys.address,
               response["ok"] as? Bool==true,let value=response["code"] as? String,
               value.utf8.count==12,value.range(of:"^[A-Z0-9]{12}$",options:.regularExpression) != nil,
               let milliseconds=(response["expiresAt"] as? NSNumber)?.doubleValue,milliseconds.isFinite {
                let expires=Date(timeIntervalSince1970:milliseconds/1000)
                alertCode=(value,keys.address,min(expires,Date().addingTimeInterval(600)))
            }
            if op=="friendLink",ready,accepts(input),socialKeys?.address==keys.address,
               response["ok"] as? Bool==true,let handle=response["handle"] as? String,
               handle.utf8.count==32,handle.range(of:"^[A-F0-9]{32}$",options:.regularExpression) != nil {
                friendOutput=(handle,keys.address,.now.advanced(by:.seconds(8)))
            }
            return response
        }
        #endif
        if input["action"] as? String == "persist" {
            guard let value = input["value"] as? String else { return AccountFailure.invalid.result }
            guard value.utf8.count < 6_000_000 else { return AccountFailure.limit.result }
            guard saveShelf(value,clear:false,verify:true) else { return AccountFailure.storage.result }
            return ["ok":true]
        }
        guard let action=input["action"] as? String else {return AccountFailure.invalid.result}
        let current = { @MainActor in self.ready && self.accepts(input) }
        var result:[String:Any]
        if action=="importMembers" || action=="createMember" {
            do {
                if action=="createMember" {result=try await account.createMember(input,profiles:profiles,current:current)}
                else {
                    guard input["memberIDs"]==nil || input["memberIDs"] is [String] else{return AccountFailure.invalid.result}
                    result=try await account.importMembers(profiles:profiles,memberIDs:input["memberIDs"] as? [String],current:current)
                }
            }
            catch let error as AccountFailure {return error.result}
            catch {return AccountFailure.invalid.result}
        } else {
            var fields=input
            fields["identity"]=profiles.activeIdentity
            result=await account.handle(fields,profile:profiles.id,current:current)
        }
        if action=="unlock" && !current() { onHouseholdChange?() }
        guard current() else {return AccountFailure.changed.result}
        if result["code"] as? String=="locked" && account.locked(profile:profiles.id) {
            onHouseholdChange?()
        }
        if result["ok"] as? Bool==true {
            if ["create","link","selectMember","pairSelect","addMember","unlink","erase","household","pairApprove","unlock"].contains(action) {
                if let member=result["member"] as? [String:Any] {profiles.adoptIfAutomatic(identity:member)}
                SecondOpinion.reset()
                onHouseholdChange?()
            }
            if action=="importMembers" || result["member"] != nil {result["profileBook"]=profiles.snapshot()}
        }
        return result
    }
    #endif
    // During playback only a single, local edition check may reach the index.
    // Keep embeddings, recommendations and broad searches suspended.
    fileprivate func canCheckEpisode(_ input:String) -> Bool {
        guard activeChannel==nil,externalAllowed,homeRemember,ratingsOnline,input.utf8.count<=2048,
              let fields=try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? [String:Any],
              fields.count==5,fields["op"] as? String=="facts",fields["metric"] as? String=="year",
              fields["format"] as? String=="series",fields["origin"] as? String=="all",
              let names=fields["names"] as? [String],names.count==1,(1...180).contains(names[0].utf16.count)
        else {return false}
        return true
    }
    #if !CHECKS && !OPINION_TESTS
    fileprivate func requestMika(_ input:String,stamp:[String:Any]) async -> String {
        guard let window=view.window else {return "{}"}
        let player=watching
        if player {
            guard homeRemember,ratingsOnline,input.utf8.count<=4096,
                  let request=try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? [String:Any],
                  request["mode"] as? String=="recap" else {return "{}"}
        }
        let generation=SecondOpinion.generation
        func current() -> Bool {
            !Task.isCancelled && generation==SecondOpinion.generation && view.window===window &&
              ready && externalAllowed && watching==player && activeChannel==nil && accepts(stamp)
        }
        guard current() else {return "{}"}
        let answer=await SecondOpinion.managed(input,profile:profiles.id,account:account,allowRecap:homeRemember && ratingsOnline)
        return current() ? answer : "{}"
    }
    #endif

    private var session = UUID().uuidString {
        didSet {
            #if !CHECKS
            friendOutput=nil
            alertCode=nil
            #endif
            #if !CHECKS || ACCOUNT_CHECKS
            account.reset()
            #endif
        }
    }
    func accepts(_ object: [String:Any]) -> Bool {
        object["session"] as? String == session && object["profileID"] as? String == profiles.id
    }
    func changeProfile(_ input: String) throws -> String {
        guard ready, !configuring, !watching, activeChannel == nil else {
            throw NSError(domain:"Neko.Profile", code:1, userInfo:[NSLocalizedDescriptionKey:
                configuring ? NekoLanguage.text("Wait for the filter to take effect and try again.") : NekoLanguage.text("Return to Home to switch profiles.")])
        }
        let previous = profiles.id
        let result = try profiles.change(input)
        loadingAppearance.colorIndex = profiles.activeIdentity["color"] as? Int ?? 0
        if profiles.id != previous {
            #if !CHECKS
            PremiereAlerts.shared.changeProfile(previous)
            #endif
            loadingAppearance.motion = false
            onOffline?("switch",profiles.id)
            SecondOpinion.reset()
            #if os(iOS)
            PhoneCredentials.activate(profiles.id)
            #endif
            Task {await Knowledge.shared.releaseVectors()}
            strict = !settings.bool(forKey: profiles.key("compatibility"))
            start(force:true)
        }
        return result
    }
    private var configuring = false
    private var booting = false
    private var startupNavigation: WKNavigation?
    private var startupTimer: Task<Void, Never>?
    private var lastRecovery: ContinuousClock.Instant?
    private var playbackCheckpoint: PlaybackCheckpoint?
    private var pendingRecovery: PlaybackCheckpoint?

    // Only a public episode identifier and position can cross document lifetimes.
    // Never retain a media URL, the original pulse, a title or room credentials.
    private struct PlaybackCheckpoint {
        let profileID: String
        let packet: [String:Any]

        init?(_ value: Any?, item: PlaybackDesk.Item?, profileID: String, previous: PlaybackCheckpoint?) {
            guard let item, item.mode == "media", item.seconds >= 2, item.seconds < item.duration,
                  let pulse = value as? [String:Any], pulse["canRecover"] as? Bool == true,
                  pulse["privateVideo"] as? Bool == false,
                  let source = pulse["source"] as? String, ["jk","av","tio"].contains(source),
                  let slug = pulse["slug"] as? String, slug.utf8.count <= 180,
                  slug.range(of:#"\A[A-Za-z0-9_.-]+\z"#,options:.regularExpression) != nil,
                  slug.range(of:"[a-zA-Z0-9]",options:.regularExpression) != nil,
                  let number = pulse["number"] as? String,
                  number.range(of:#"\A[0-9]{1,6}(\.[0-9]{1,3})?\z"#,options:.regularExpression) != nil else { return nil }
            // The decoder can report the target before it has actually reached it.
            if pulse["seeking"] as? Bool == true {
                guard let previous, previous.profileID == profileID,
                      previous.packet["source"] as? String == source,
                      previous.packet["slug"] as? String == slug,
                      previous.packet["number"] as? String == number else { return nil }
                self = previous
                return
            }
            self.profileID = profileID
            packet = ["profileId":profileID,"source":source,"slug":slug,"number":number,
                      "seconds":item.seconds,"duration":item.duration]
        }
    }
    private let channel = Channel()
    private let pathMonitor = NWPathMonitor()
    private var limitPrefetch = false
    private var taskWifi = false
    private var frameRules: Rules?
    var strict = true
    let world = WKContentWorld.defaultClient

    init(allowCloud: Bool = true) {
        self.allowCloud=allowCloud
        #if CHECKS
        let suite = "local.neko.tests2." + String(ProcessInfo.processInfo.processIdentifier)
        settings = UserDefaults(suiteName:suite)!
        settings.removePersistentDomain(forName:suite)
        #else
        settings = .standard
        usage = UsageMeter.device(settings)
        #endif
        profiles = ProfileStore(settings)
        #if !CHECKS || ACCOUNT_CHECKS
        account = NekoAccount(defaults:settings)
        #endif
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(offline,forURLScheme:OfflineScheme.scheme)
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.preferences.isElementFullscreenEnabled = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        #endif
        config.suppressesIncrementalRendering = false
        view = WKWebView(frame:.zero, configuration:config)
        super.init()
        #if !CHECKS
        PremiereAlerts.shared.install(profiles) { [weak self] in
            guard let self,self.ready else {return}
            self.view.callAsyncJavaScript("if(globalThis.nekoSession===stamp)await globalThis.nekoPremiereWake?.()",
                arguments:["stamp":self.session],in:nil,in:self.world,completionHandler:nil)
        }
        #endif
        profiles.beforeRemoving = { [weak self] ids, all in
            guard let self else { throw CancellationError() }
            try self.prepareDownloadsRemoval?(ids,all)
            #if !CHECKS || ACCOUNT_CHECKS
            try self.account.prepareLocalRemoval(ids,wholeDevice:all)
            #endif
        }
        profiles.afterRemoving = { [weak self] ids, all in
            guard let self else { return }
            for id in ids {
                self.onOffline?("deleted",id)
                #if os(iOS)
                PhoneCredentials.remove(id)
                #endif
            }
            if all {
                #if !CHECKS
                self.usage.withdraw()
                #endif
                self.onOffline?("resetDevice",self.profiles.id)
                #if os(macOS) && !CHECKS && !OPINION_TESTS
                if MikaCredentials.hasLegacy { MikaCredentials.forget() }
                #endif
            }
            #if !CHECKS || ACCOUNT_CHECKS
            self.account.cleanDetachedKeys()
            #endif
        }
        #if !CHECKS || ACCOUNT_CHECKS
        account.onAccessExpired = { [weak self] in self?.onHouseholdChange?() }
        #endif
        strict = !settings.bool(forKey:profiles.key("compatibility"))
        #if os(iOS)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.keyboardDismissMode = .interactive
        view.backgroundColor = UIColor(red:0.067, green:0.063, blue:0.09, alpha:1)
        view.underPageBackgroundColor = view.backgroundColor
        #else
        view.underPageBackgroundColor = NSColor(white:0.045, alpha:1)
        #endif
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = false
        view.allowsLinkPreview = false
        channel.browser = self
        config.userContentController.add(channel, contentWorld:world, name:"neko")
        #if !CHECKS
        config.userContentController.addScriptMessageHandler(channel,contentWorld:world,name:"nekoUsage")
        config.userContentController.addScriptMessageHandler(channel,contentWorld:world,name:"nekoPocket")
        observeUsage()
        #endif
        #if !CHECKS || ACCOUNT_CHECKS
        config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:"nekoAccount")
        #endif
        config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:"nekoCatalog")
        config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:"platforms")
        config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:"availability")
        config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:"ratings")
        for name in ["premieres","profiles","companion","trends","secondOpinion","knowledge","leaderboard","homePlan","explorePlan"] {
            config.userContentController.addScriptMessageHandler(channel, contentWorld:world, name:name)
        }
        // currentPath may report offline until the first update.
        pathMonitor.pathUpdateHandler = { [weak self] path in
            let limited = path.isConstrained || path.isExpensive || path.status == .unsatisfied
            let wifi = path.status == .satisfied && path.usesInterfaceType(.wifi) && !limited
            MainActor.assumeIsolated {
                guard let self, self.limitPrefetch != limited || self.taskWifi != wifi else { return }
                if self.limitPrefetch != limited { self.onOffline?("networkLimit",limited) }
                self.limitPrefetch = limited
                self.taskWifi = wifi
                self.syncNetworkPolicy()
            }
        }
        pathMonitor.start(queue:.main)
    }

    deinit { pathMonitor.cancel() }

    private func syncNetworkPolicy() {
        guard ready else { return }
        view.callAsyncJavaScript("""
            if (globalThis.nekoSession !== session || (globalThis.nekoLimitPrefetch === limited && globalThis.nekoTaskWifi === wifi)) return;
            globalThis.nekoLimitPrefetch = limited;
            globalThis.nekoTaskWifi = wifi;
            window.dispatchEvent(new Event('neko-network-policy'));
            """, arguments:["session":session,"limited":limitPrefetch,"wifi":taskWifi], in:nil, in:world, completionHandler:nil)
    }

    private func endStartup(_ issue: String? = nil) {
        startupTimer?.cancel()
        startupTimer = nil
        startupNavigation = nil
        booting = false
        ready = issue == nil
        error = issue
        if issue != nil {
            pendingRecovery = nil
            SecondOpinion.cancel()
            Companion.cancel()
            cancelPlans()
            session = UUID().uuidString
            activeChannel = nil
            watching = false
            resetPlayback(clearResume:true)
        }
    }

    func start(force:Bool = false) {
        guard (!ready || force), !configuring else { return }
        if force { lastRecovery = nil }
        startDocument(force:force, recovery:nil)
    }

    private func startDocument(force:Bool, recovery:PlaybackCheckpoint?) {
        pendingRecovery = recovery
        configuring = true
        SecondOpinion.cancel()
        Companion.cancel()
        cancelPlans()
        session = UUID().uuidString
        error = nil
        activeChannel = nil
        ready = false
        watching = false
        resetPlayback(clearResume:true)
        Task {
            defer { configuring = false }
            do {
                if force {
                    view.stopLoading()
                    _ = try? await view.callAsyncJavaScript("""
                        document.querySelectorAll('iframe').forEach(frame => frame.remove())
                        try { sessionStorage.clear() } catch {}
                        """, arguments:[:], in:nil, contentWorld:world)
                    let store = view.configuration.websiteDataStore
                    await store.removeData(ofTypes:WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince:.distantPast)
                }
                let policy = try Rules.read()
                let rules = try await policy.compile(strict:strict)
                frameRules = policy
                let controller = view.configuration.userContentController
                controller.removeAllContentRuleLists()
                controller.add(rules)
                controller.removeAllUserScripts()
                let frameCSS = String(decoding:try JSONEncoder().encode(Assets.read("embedded.css")), as:UTF8.self)
                let embed = """
                (() => {
                  if (window === window.top || window.parent !== window.top || !['jkanime.net','www.jkanime.net'].includes(location.hostname)) return;
                  document.documentElement.classList.add('neko-embedded');
                  const css = document.createElement('style');
                  css.textContent = \(frameCSS);
                  document.documentElement.appendChild(css);
                  addEventListener('DOMContentLoaded', () => {
                    document.querySelectorAll('#jk_thread,#jkcomments,iframe[src*="/api/comentarios"]').forEach(n=>n.remove());
                  }, {once:true});
                })()
                """
                let hosts = String(decoding:try JSONEncoder().encode(Source.hosts), as:UTF8.self)
                controller.addUserScript(WKUserScript(source:try Assets.read("guard.js"),injectionTime:.atDocumentStart,forMainFrameOnly:false,in:world))
                controller.addUserScript(WKUserScript(source:embed,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:world))
                let blocked = String(decoding:try JSONEncoder().encode(policy.dominiosBloqueados), as:UTF8.self)
                var helper = try "globalThis.nekoHosts=\(hosts);globalThis.nekoBlockedDomains=Object.freeze(\(blocked));\n" + Assets.read("remote.js")
                #if CHECKS
                helper = "globalThis.testing=true;\n" + helper
                #endif
                controller.addUserScript(WKUserScript(source:helper,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:world))
                let sharedCSS = try ["app.css","details.css","player.css","pocket.css","source.css","ink.css","stream.css","crunchy.css","cinema.css","advance.css","ratings.css","studio.css","radar.css","welcome.css","scenes.css","discovery.css","home.css","explore.css","autocomplete.css","latest.css","roof.css","editorial.css","press.css","finish.css","journal.css","watch.css","watchStage.css","watchMessages.css","watchBreak.css","watchStatus.css","social.css","match-deck.css","presence.css","together.css","checkIn.css","collections.css","mikaTasks.css","mikaAgent.css","mikaPresence.css"].map(Assets.read).joined(separator:"\n")
                var script = try ["locale.js","base.js","icons.js","data.js","hl.js","extra.js","ht.js","channels.js","catalog.js","routing.js","plan.js","platforms.js","colombia.js","crunchy.js","cinema.js","premieres.js","ratings.js","advance.js","standby.js","pocketCore.js","pocketJapanese.js","pocketArt.js","pocket.js","player.js","grid.js","mika-policy.js","taste.js","signals.js","starters.js","shortlist.js","avatars.js","discovery.js","scenes.js","knowledge.js","radar.js","reception.js","scoreboard.js","facts.js","clues-data.js","clues.js","plot-words.js","story-tags.js","story-terms.js","story-prior.js","story-supplement.js","story-search.js","story-match.js","identify.js","guide.js","mika.js","curator.js","library.js","studio.js","welcome.js","tuning.js","home.js","explore-index.js","explore.js","typeahead.js","autocomplete.js","account.js","devices.js","journal.js","shared-progress.js","checkIn.js","checkInUI.js","watchStage.js","watchMessages.js","watchBreakArt.js","watchBreak.js","watchStatus.js","watch.js","presence.js","match-catalog.js","match-deck.js","social.js","together.js","usage.js","collections.js","mikaGoals.js","mikaWatch.js","mikaTasks.js","mikaAgent.js","mikaPresence.js","app.js"].map(Assets.read).joined(separator:"\n;\n")
                #if os(iOS)
                let tablet = UIDevice.current.userInterfaceIdiom == .pad
                let tabletCSS = tablet ? try Assets.read("tablet.css") : ""
                let tabletJS = tablet ? try Assets.read("tablet.js") : ""
                let css = try sharedCSS + "\n" + ["phone.css","catalogMobile.css","studioMobile.css","videoMobile.css"].map(Assets.read).joined(separator:"\n") + "\n" + tabletCSS
                let phone = try ["phone.js","catalogMobile.js","studioMobile.js","videoMobile.js"].map(Assets.read).joined(separator:"\n;\n")
                script = "globalThis.nekoPhone=true;globalThis.nekoTablet=\(tablet);\n" + script + "\n;" + phone + "\n;" + tabletJS
                #else
                let css = sharedCSS
                #endif
                #if CHECKS
                script = "globalThis.testing = true;\n" + script
                #else
                script = "globalThis.nekoAnalyticsChoice='\(usage.choice.rawValue)';globalThis.nekoUsageForeground=\(usageForeground);globalThis.nekoUsageLive=\(usage.liveEnabled);\n" + script
                #endif
                @MainActor func seed(_ key: String) throws -> String {
                    String(decoding:try JSONEncoder().encode(profiles.startingData(key)), as:UTF8.self)
                }
                let editorial = await Task.detached(priority:.utility){ Editorial.load() }.value
                let shelf = profiles.startingData("shelfUnified")
                applyProfileSettings((try? JSONSerialization.jsonObject(with:Data(shelf.utf8)) as? [String:Any]) ?? [:])
                let boot = """
                  if (location.origin !== "https://\(Source.url.host!)") throw new Error("Unexpected origin");
                  globalThis.getHL = path => window.webkit.messageHandlers.nekoCatalog.postMessage(path);
                  globalThis.requestCatalog = (source,path) => window.webkit.messageHandlers.nekoCatalog.postMessage({source,path});
                  globalThis.nekoLanguage = "\(NekoLanguage.current)";
                  globalThis.nekoLanguageChoice = "\(NekoLanguage.choice)";
                  globalThis.nekoHosts = \(hosts);
                  globalThis.nekoEditorial = JSON.parse(\(String(decoding:try JSONEncoder().encode(editorial),as:UTF8.self)));
                  globalThis.nekoSession = "\(session)";
                  globalThis.nekoLimitPrefetch = \(limitPrefetch);
                  globalThis.nekoTaskWifi = \(taskWifi);
                  globalThis.profileBook = JSON.parse(\(String(decoding:try JSONEncoder().encode(profiles.snapshot()), as:UTF8.self)));
                  globalThis.companionStatus = "\(Companion.status)";
                  globalThis.initialState = JSON.parse(\(String(decoding:try JSONEncoder().encode(shelf),as:UTF8.self)));
                  globalThis.serverStats = JSON.parse(\(try seed("serverStats")));
                  globalThis.nekoImport = JSON.parse(\(String(decoding:try JSONEncoder().encode(profiles.archiveForImport()),as:UTF8.self)));
                  globalThis.strictMode = \(strict);
                  globalThis.tmdbConfigured = \(Availability.configured);
                  \(script)
                """
                controller.addUserScript(WKUserScript(source:boot,injectionTime:.atDocumentEnd,forMainFrameOnly:true,in:world))
                var shell = try Assets.read("shell.html")
                #if os(iOS)
                shell = shell.replacingOccurrences(of:"width=device-width, initial-scale=1",with:"width=device-width, initial-scale=1, viewport-fit=cover")
                #endif
                let typography = Bundle.main.url(forResource:"barlow",withExtension:"woff2")
                    .flatMap { try? Data(contentsOf:$0) }
                    .map { "@font-face{font-family:'Neko Display';src:url(data:font/woff2;base64,\($0.base64EncodedString())) format('woff2');font-style:italic;font-weight:900;font-display:swap}" } ?? ""
                let markup = try shell.replacingOccurrences(of:"{{css}}",with:typography + "\n" + css)
                    .replacingOccurrences(of:"{{brand}}",with:Assets.read("lockup.svg"))
                    .replacingOccurrences(of:"{{frames}}",with:Source.frames)
                    .replacingOccurrences(of:"{{images}}",with:Source.images)
                booting = true
                guard let navigation = view.loadHTMLString(markup,baseURL:Source.url) else {
                    endStartup(NekoLanguage.text("Couldn't open Neko."))
                    return
                }
                startupNavigation = navigation
                startupTimer = Task { [weak self] in
                    do { try await Task.sleep(for:.seconds(12)) } catch { return }
                    guard let self, !Task.isCancelled, !ready else { return }
                    endStartup(NekoLanguage.text("Neko took too long to start."))
                    view.stopLoading()
                }
            } catch {
                NSLog("Neko %@", String(describing:error))
                endStartup(NekoLanguage.text("Couldn't start Neko's protection."))
            }
        }
    }

    func channelEvent(_ request:ChannelRequest, type:String, seconds:Double, duration:Double) {
        guard activeChannel?.id == request.id, ready else { return }
        if request.url.path == "/watch", seconds.isFinite, duration.isFinite,
           duration > 0, duration <= 86_400, seconds >= 0, seconds <= duration+1 {
            channelDuration = duration
            channelSeconds = type == "ended" ? duration : min(seconds,duration)
        }
        if var item=desk.current {
            if type=="progress" || type=="playing" { item.paused=false }
            if ["paused","pause","ended","failed"].contains(type){item.paused=true}
            item.seconds=channelSeconds
            item.duration=channelDuration
            desk.current=item
        }
        let event:[String:Any] = ["type":type,"token":request.token,"url":request.url.absoluteString,
                                  "seconds":channelSeconds,"duration":channelDuration]
        view.callAsyncJavaScript("globalThis.nekoChannel?.(event)",arguments:["event":event],in:nil,in:world,completionHandler:nil)
    }

    func closeChannel(_ request:ChannelRequest) {
        guard activeChannel?.id == request.id else { return }
        channelEvent(request,type:"closed",seconds:channelSeconds,duration:channelDuration)
        activeChannel = nil
        watching = false
        resetPlayback()
        #if os(macOS)
        view.window?.makeFirstResponder(view)
        #endif
        command("providerClosed")
    }

    private func openProvider(_ url:URL) {
        #if os(macOS)
        NSWorkspace.shared.open(url)
        #else
        UIApplication.shared.open(url)
        #endif
    }
    private func togglePlayer() {
        #if os(macOS)
        view.window?.toggleFullScreen(nil)
        #else
        if watching {phoneControl("phoneFull")}
        #endif
    }
    private func saveShelf(_ string: String, clear: Bool, verify: Bool = false) -> Bool {
        guard let data = string.data(using:.utf8),
              let shelf = (try? JSONSerialization.jsonObject(with:data)) as? [String:Any] else { return false }
        if clear {
            guard (shelf["history"] as? [Any])?.isEmpty == true, shelf["saved"] is [Any], shelf["progressV1"] == nil else { return false }
            playbackCheckpoint = nil
            pendingRecovery = nil
            cancelPlans()
            SecondOpinion.reset()
            profiles.clearArchivedProgress()
            settings.removeObject(forKey:profiles.key("sofa.receipts"))
            onOffline?("clearProgress",nil)
        }
        applyProfileSettings(shelf)
        let key = profiles.key("shelfUnified")
        settings.set(data,forKey:key)
        return !verify || settings.data(forKey:key) == data
    }

    func handle(_ action: String, value: Any?) {
        switch action {
        case "ready":
            guard startupNavigation != nil, !booting else { return }
            endStartup()
            #if !CHECKS
            usage.start()
            syncUsage()
            #endif
            if let hint = pendingRecovery {
                pendingRecovery = nil
                if homeRemember, !watching, activeChannel == nil, pendingLink == nil, profiles.id == hint.profileID {
                    view.callAsyncJavaScript("""
                        if (globalThis.nekoSession === stamp && globalThis.profileBook?.active === packet.profileId)
                            window.dispatchEvent(new CustomEvent('neko-recovered',{detail:packet}));
                        """,arguments:["stamp":session,"packet":hint.packet],in:nil,in:world,completionHandler:nil)
                }
            }
            presentPendingLink()
            onOffline?("networkLimit",limitPrefetch)
            onOffline?("sync",nil)
            // The network may have changed between script creation and execution.
            syncNetworkPolicy()
            #if os(macOS)
            view.window?.makeFirstResponder(view)
            if view.window?.styleMask.contains(.fullScreen) == true { command("entered") }
            #endif
        case "language":
            guard ready, !configuring, !watching, activeChannel == nil,
                  let selection = value as? String, NekoLanguage.select(selection) else { return }
            // Invalidate localized responses before installing a fresh document and session.
            profiles.refreshDefaultName()
            SecondOpinion.reset()
            start(force: true)
        case "downloads","localPlay","localProgress","localClosed":
            if ready {onOffline?(action,value)}
        case "exportJournal":
            guard ready, !watching, let content=value as? String, content.utf8.count<6_000_000,
                  content.hasPrefix("{\"format\":\"neko-journal-1\"") else{return}
            exportJournal(content)
        case "playbackBusy":
            if ready && watching && activeChannel==nil,let busy=value as? Bool {onOffline?("playbackBusy",busy)}
        case "automaticDownload":
            if ready && watching && activeChannel==nil && !limitPrefetch { onOffline?(action,value) }
        case "download":
            if ready && watching && activeChannel==nil {onOffline?(action,value)}
        case "detailDownload":
            // Catalog requests can only open an explicit confirmation for a measured edition.
            guard ready,!watching,!configuring,activeChannel==nil,let details=value as? [String:Any],
                  details["reason"] as? String == "direct",let seconds=details["expectedSeconds"] as? Double,
                  seconds.isFinite,seconds>0,seconds<=36000 else{return}
            onOffline?("download",details)
        case "cast": if ready && watching {onDisplay?(.open)}
        #if os(macOS)
        case "tvPulse":
            if ready,activeChannel==nil,let event=value as? [String:Any],let key=event["id"] as? String,
               let id=UUID(uuidString:key),let sample=event["sample"] as? [String:Any],sample["tv"] as? Bool==true {
                onTVEvent?(id,sample)
            }
        case "tvAdvance":
            if ready,activeChannel==nil,let key=value as? String,let id=UUID(uuidString:key) {onTVEvent?(id,nil)}
        case "tvIntent":
            if ready,watching,activeChannel==nil,!limitPrefetch {onTVIntent?(true)}
        #endif
        case "tvClosed":
            if let value=value as? String,let token=UUID(uuidString:value) {onTVScreenChange?(token)}
        case "airplay":
            guard ready,watching,activeChannel==nil,let info=value as? [String:Any],
                  let active=info["active"] as? Bool,let capable=info["compatible"] as? Bool else{return}
            if active && presenting {onDisplay?(.restore)}
            if wireless != active {wireless=active}
            if supportsAirPlay != capable {supportsAirPlay=capable}
        case "mini": if watching {setMini(!mini)}
        case "duoAttention":
            guard ready, Date().timeIntervalSince(lastInviteSignal) >= 15 else { return }
            lastInviteSignal = Date()
            #if os(macOS)
            if !NSApp.isActive { NSApp.requestUserAttention(.informationalRequest) }
            #elseif os(iOS)
            if UIApplication.shared.applicationState == .active {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            }
            #endif
        case "duoDismiss": if ready,let id=value as? String {onHouseholdDismiss?(id)}
        case "duoAccept": if ready,let id=value as? String,currentInvitation?(id)==true {onDuo?(action,nil)}
        case "duo","duoQuick","duoLink","duoJoin","duoAction","duoError": if ready {onDuo?(action,value)}
        case "pulse":
            guard ready,watching,activeChannel==nil else{return}
            let wasPlayable=desk.current?.mode=="media"
            desk.current=PlaybackDesk.Item(value)
            playbackCheckpoint = homeRemember ? PlaybackCheckpoint(value,item:desk.current,profileID:profiles.id,
                                                                   previous:playbackCheckpoint) : nil
            #if os(macOS)
            if !wasPlayable,desk.current?.mode=="media",!limitPrefetch {onTVIntent?(false)}
            #endif
            onDuo?("pulse",value)
        case "deskResume":
            let item=PlaybackDesk.Item(value)
            if desk.resume != item {desk.resume=item}
        #if os(iOS)
        case "phoneSleep":
            guard ready,watching,activeChannel == nil else {return}
            if let minutes=value as? Int,[-1,0,15,30,45,60].contains(minutes) {
                setSleep(minutes)
            } else {publishSleep()}
        #endif
        case "sleepDone":
            if desk.sleep == -1 {setSleep(0)}
        case "screen":
            playbackCheckpoint = nil
            let wasWatching=watching
            watching = activeChannel != nil || (value as? String) == "player"
            if wasWatching && !watching {SecondOpinion.cancel()}
            if !watching && desk.television != nil {
                // The television remains the room's active player while browsing.
                resetWireless();setMini(false);desk.current=nil
            }else if !watching { resetPlayback() }
            else if activeChannel==nil {onTVScreenChange?(nil);resetWireless();desk.current=nil;onDuo?("screen",nil)}
            if watching { cancelPlans();Companion.cancel();SecondOpinion.cancel();Task { await Knowledge.shared.releaseVectors() } }
        case "provider":
            if let address = value as? String, let url = Platforms.url(address),
               ["crunchyroll.com","www.crunchyroll.com"].contains(url.host) { openProvider(url) }
        case "searchCrunchyroll":
            if let title=value as? String,let url=Platforms.crunchyrollSearch(title) { openProvider(url) }
        case "watchProvider":
            guard !watching || activeChannel != nil, let request = ChannelRequest(value) else { return }
            resetWireless()
            onDuo?("screen",nil)
            channelSeconds = Double(request.resume)
            channelDuration = 0
            onOffline?("playbackBusy",true)
            activeChannel = request
            desk.current=PlaybackDesk.Item(["title":request.title.isEmpty ? NekoLanguage.text("Video channel"):request.title,"mode":"channel","seconds":Double(request.resume),"paused":request.startPaused])
            cancelPlans()
            watching = true
        case "closeChannel":
            if let request = activeChannel, request.token == value as? String { closeChannel(request) }
        case "serverStats":
            if let json=value as? String,json.utf8.count<120_000,let data=json.data(using:.utf8),
               (try? JSONSerialization.jsonObject(with:data)) is [String:Any] {
                settings.set(data,forKey:profiles.key("serverStats"))
            }
        case "persist", "clearProgress":
            if let string=value as? String,string.utf8.count>=6_000_000 {
                sendWeb("storageFull")
                return
            }
            if let string = value as? String { _ = saveShelf(string,clear:action == "clearProgress") }
        case "fullscreen":
            if presenting {onDisplay?(.restore)} else if mini {setMini(false)} else {togglePlayer()}
        case "filter":
            guard let on = value as? Bool, !configuring else { return }
            configuring = true
            Task {
                defer { configuring = false }
                do {
                    let rules = try await Rules.read().compile(strict:on)
                    let controller = view.configuration.userContentController
                    controller.removeAllContentRuleLists()
                    controller.add(rules)
                    strict = on
                    settings.set(!on,forKey:profiles.key("compatibility"))
                    command(on ? "strictOn":"strictOff")
                } catch { command("filterError") }
            }
        default: break
        }
    }

    func command(_ key:String) {
        guard ready else { return }
        if key=="downloads" {onOffline?("downloads",nil);return}
        if key=="download" {
            if watching && activeChannel==nil {sendWeb(key)}
            else {onOffline?("downloads",nil)}
            return
        }
        #if os(macOS)
        if onTVCommand?(key)==true {return}
        #endif
        if key=="cast" {if watching {onDisplay?(.open)};return}
        if presenting && ["fullscreen","entered"].contains(key){onDisplay?(.restore);return}
        if key=="pickAirPlay" {
            if watching && activeChannel==nil && (wireless || supportsAirPlay) {sendWeb(key)}
            return
        }
        if key=="mini" { setMini(!mini);return }
        if key=="exited" && miniAfterExit {setMini(true)}
        if key=="fullscreen" && mini {setMini(false);return}
        if ["toggle","rewind","forward","pause","next","previous"].contains(key) {
            guard watching else{return}
            if activeChannel != nil {
                NotificationCenter.default.post(name:Notification.Name("NekoTransport"),object:key)
            } else {sendWeb(key)}
            return
        }
        if key=="settings" && mini { setMini(false) }
        if let request = activeChannel {
            if key == "back" { closeChannel(request) }
            if key == "fullscreen" { togglePlayer() }
            return
        }
        sendWeb(key)
    }
    func offlineEvent(_ info:[String:Any]){
        guard ready else{return}
        view.callAsyncJavaScript("if(globalThis.nekoSession===stamp)globalThis.nekoOffline?.(packet)",
            arguments:["stamp":session,"packet":info],in:nil,in:world,completionHandler:nil)
    }
    private func sendWeb(_ key:String) {
        view.callAsyncJavaScript("if(globalThis.nekoSession===stamp)globalThis.nekoCommand?.(key)",arguments:["key":key,"stamp":session], in:nil, in:world, completionHandler:nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let frame = action.targetFrame, let target = action.request.url, !action.shouldPerformDownload else {
            decisionHandler(.cancel); return
        }
        if frame.isMainFrame {
            let allow = booting && target == Source.url
            if allow { booting = false }
            decisionHandler(allow ? .allow:.cancel)
            return
        }
        let schemeOK = ["https","about","blob","data"].contains(target.scheme)
        let comments = target.path.lowercased().contains("comentario") || target.host == "login.jkanime.net"
        let parentOK = !action.sourceFrame.isMainFrame || Source.permits(target) || target.scheme == "about"
        // An embedded link may operate its own player, but a click anywhere
        // on that player must not turn the frame into an external landing page.
        let linkOK = action.navigationType != .linkActivated || Source.permits(target)
            || action.sourceFrame.securityOrigin.host == target.host
        let blocked = frameRules?.blocksFrame(target) == true
        decisionHandler(schemeOK && !comments && parentOK && linkOK && !blocked ? .allow:.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let blocked = response.response.url.map { frameRules?.blocksFrame($0) == true } ?? false
        decisionHandler(response.canShowMIMEType && !blocked ? .allow:.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.deny) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard let navigation, navigation === startupNavigation else { return }
        endStartup(NekoLanguage.text("Couldn't open Neko."))
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard let navigation, navigation === startupNavigation else { return }
        endStartup(NekoLanguage.text("Couldn't open Neko."))
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard webView === view, ready || startupNavigation != nil else { return }
        let now = ContinuousClock.now
        // A crash while booting or immediately after a restore requires explicit retry.
        guard ready, !configuring, lastRecovery.map({ now - $0 >= .seconds(120) }) ?? true else {
            endStartup(NekoLanguage.text("The app stopped responding."))
            return
        }
        lastRecovery = now
        let mayResume = watching && homeRemember && activeChannel == nil && !presenting && !wireless && desk.television == nil
        // Rebuild the trusted shell with a fresh bridge session. Never reload a provider,
        // auto-play, rejoin a room, or clear the profile's settings during recovery.
        startDocument(force:false, recovery:mayResume ? playbackCheckpoint : nil)
    }
}

@MainActor final class PlaybackDesk:ObservableObject {
    struct Item:Equatable {
        let title:String
        let label:String
        let mode:String
        let next:Bool
        let previous:Bool
        let speed:Double
        let waiting:Bool
        var seconds:Double
        var duration:Double
        var paused:Bool
        init?(_ value:Any?) {
            guard let data=value as? [String:Any],let raw=data["title"] as? String,!raw.isEmpty,raw.utf8.count<=1024 else{return nil}
            func clean(_ text:String)->String {
                String(text.prefix(150)).components(separatedBy:.controlCharacters).joined(separator:" ").trimmingCharacters(in:.whitespacesAndNewlines)
            }
            func number(_ key:String,_ max:Double,_ fallback:Double=0)->Double{
                guard let n=(data[key] as? NSNumber)?.doubleValue,n.isFinite,(0...max).contains(n) else{return fallback}
                return n
            }
            title=clean(raw)
            label=clean(data["label"] as? String ?? "")
            mode=data["mode"] as? String ?? "resume"
            next=data["next"] as? Bool ?? false
            previous=data["previous"] as? Bool ?? false
            paused=data["paused"] as? Bool ?? true
            waiting=data["waiting"] as? Bool ?? false
            duration=number("duration",86400)
            seconds=number("seconds",86400)
            speed=max(0.5,number("speed",2,1))
        }
    }
    @Published var television:Item?
    @Published var current:Item?
    @Published var resume:Item?
    @Published var sleep=0
    @Published var deadline:Date?
}

import UniformTypeIdentifiers
extension Browser {
    private func outputFriendLink(_ url:URL,copy:Bool) -> Bool {
        #if os(macOS)
        guard view.window != nil else{return false}
        if copy {
            let board=NSPasteboard.general
            board.clearContents()
            return board.setString(url.absoluteString,forType:.string)
        }
        let anchor=NSRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1)
        NSSharingServicePicker(items:[url]).show(relativeTo:anchor,of:view,preferredEdge:.minY)
        #else
        if copy {
            UIPasteboard.general.items=[[UTType.url.identifier:url,UTType.utf8PlainText.identifier:url.absoluteString]]
            return true
        }
        guard var controller=view.window?.rootViewController else{return false}
        while let presented=controller.presentedViewController {controller=presented}
        guard !controller.isBeingDismissed,!(controller is UIActivityViewController) else{return false}
        let sheet=UIActivityViewController(activityItems:[url],applicationActivities:nil)
        if let popover=sheet.popoverPresentationController {
            popover.sourceView=view
            popover.sourceRect=CGRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1)
        }
        controller.present(sheet,animated:true)
        #endif
        return true
    }
    #if os(macOS)
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,
                 initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?) -> Void) {
        guard frame.isMainFrame,webView === view,ready,let window=view.window else {completionHandler(nil);return}
        let panel=NSOpenPanel()
        panel.canChooseDirectories=false
        panel.allowsMultipleSelection=false
        panel.allowedContentTypes=[.json, .plainText, .image]+["srt","vtt"].compactMap { UTType(filenameExtension:$0) }
        panel.beginSheetModal(for:window) { response in completionHandler(response == .OK ? panel.urls:nil) }
    }
    #endif
    fileprivate func exportJournal(_ content:String) {
        let data=Data(content.utf8)
        #if os(macOS)
        guard let window=view.window else{return}
        let panel=NSSavePanel()
        panel.allowedContentTypes=[.json]
        panel.nameFieldStringValue="Neko.json"
        panel.beginSheetModal(for:window) { r in
            guard r == .OK,let url=panel.url else{return}
            do {try data.write(to:url,options:.atomic)}
            catch {NSAlert(error:error).runModal()}
        }
        #else
        guard var controller=view.window?.rootViewController else{return}
        while let presented=controller.presentedViewController {controller=presented}
        let file=FileManager.default.temporaryDirectory.appendingPathComponent("Neko-\(UUID().uuidString).json")
        do {try data.write(to:file,options:[.atomic,.completeFileProtection])} catch {return}
        let share=UIActivityViewController(activityItems:[file],applicationActivities:nil)
        share.completionWithItemsHandler={_,_,_,_ in try? FileManager.default.removeItem(at:file)}
        controller.present(share,animated:true)
        #endif
    }
}
