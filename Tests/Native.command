#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-native.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.native.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
for asset in Resources/*.{js,css,svg}; do
    : > "$root/Resources/${asset:t}"
done
cp Resources/locale.js "$root/Resources/"
cat > "$root/Resources/shell.html" <<'HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><title>Local Neko tests</title><body></body></html>
HTML
cat > "$base/Native.swift" <<'SWIFT'
import AppKit
import WebKit

@main struct Native {
    @MainActor static var total = 0
    @MainActor static func check(_ ok: Bool, _ label: String) {
        if !ok { print("ERROR " + label); exit(1) }
        total += 1
        print("OK " + label)
    }

    @MainActor static func wait(_ seconds: Int, _ ready: () -> Bool) async -> Bool {
        for _ in 0..<(seconds * 10) {
            if ready() { return true }
            try? await Task.sleep(for:.milliseconds(100))
        }
        return ready()
    }

    @MainActor static func run() async throws {
        let browser = Browser()
        let target = Channel.CompanionTarget.parse
        for mode in ["route","present","consensus"] {
            check(target(#"{"mode":"\#(mode)"}"#) == .director,"Use deterministic director for " + mode)
        }
        for mode in ["preflight","editorial","perspective","measurement","describePlot","verifyPlot","expandPlot"] {
            check(target(#"{"mode":"\#(mode)"}"#) == .localTool,"Keep local analysis for " + mode)
        }
        check(target(#"{"message":"Drama"}"#) == .localTool,"Keep preference onboarding on device")
        for raw in [#"{"mode":"dialogue"}"#, #"{"mode":"reason"}"#, #"{"mode":"route","stage":"planner"}"#,
                    #"{"stage":"planner"}"#, #"{"mode":false}"#, #"{"mode":"chat"}"#, "[]"] {
            check(target(raw) == nil,"Reject chat and unknown instructions on the Apple bridge")
        }
        let name = "local.neko.tests2." + String(ProcessInfo.processInfo.processIdentifier)
        let defaults = UserDefaults(suiteName:name)!
        defer { defaults.removePersistentDomain(forName:name) }
        func read(_ key:String) -> NSDictionary {
            guard let data = defaults.data(forKey:key), let value = try? JSONSerialization.jsonObject(with:data) as? NSDictionary else { return [:] }
            return value
        }
        let shelves = ["shelf2","shelfHL"]
        for key in shelves {
            let data = try JSONSerialization.data(withJSONObject:["saved":[key],"history":["prev"],"remember":false,"autoNext":true])
            defaults.set(data,forKey:key)
        }
        let original = #"{"saved":["one"],"history":["chapter"],"motion":true}"#
        browser.handle("persist",value:original)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Save regular progress")
        let tooLarge = String(repeating:"á",count:3_000_000)
        browser.handle("persist",value:#"{"saved":[],"history":[],"value":"\#(tooLarge)"}"#)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Too large a library preserves the last saved state")
        browser.handle("clearProgress",value:original)
        browser.handle("clearProgress",value:#"{"history":[]}"#)
        check(shelves.allSatisfy{ read($0)["history"] as? [String] == ["prev"] },"Invalid requests preserve records")
        browser.handle("clearProgress",value:#"{"saved":["one"],"history":[],"progressV1":{"episodes":[[0,{}]]}}"#)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"A request for deletion with archived data is invalid")
        let cleared = #"{"saved":["one"],"history":[],"motion":true}"#
        browser.handle("clearProgress",value:cleared)
        check(read("shelfUnified").isEqual(to:["saved":["one"],"history":[],"motion":true]),"Clear progress without deleting favorites or preferences")
        for key in shelves {
            check(read(key).isEqual(to:["saved":[key],"history":[],"remember":false,"autoNext":true]),"Deleting " + key + " without deleting favorites or preferences")
        }
        browser.handle("persist",value:original)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Save again after deletion")
        check(SecondaryCatalog.address(for:"/catalogo?search=Serie&page=2") != nil,"Accept a valid search")
        check(SecondaryCatalog.address(for:"/catalogo?page=2&page=3") == nil,"Discard Duplicate Parameters")
        func route(_ key:String,_ path:String) -> URL? { SecondaryCatalog.resolve(["source":key,"path":path]) }
        check(route("av","/media/serie/1")?.host=="animeav1.com","AnimeAV1 episode route")
        check(route("tio","/directorio?genero%5B%5D=accion&year=2002%2C2003&p=2")?.host=="tioanime.com","Genre, year and pagination of TioAnime")
        check(route("ht","/api/search?q=ejemplo&limit=40")?.host=="hentai.tv","Search for Hentai.tv")
        check(route("ht","/api/search?q=ejemplo&limit=500")==nil && route("tio","/ver/../inicio")==nil,"Reject incorrect boundaries and routes")
        check(route("av","//example.invalid/")==nil && route("av","/catalogo?search=uno&search=dos")==nil && route("x","/")==nil,"Do not accept another origin or duplicate parameters")
        check(Platforms.url("https://www.youtube.com/watch?v=80npsOIuT5U") != nil && Platforms.url("https://www.youtube.com/watch?v=80npsOIuT5U&redirect=x")==nil,"Video identified without redirection")
        check(Platforms.url("https://www.crunchyroll.com/series/ABCDEF123/example") != nil,"Recognize external details")
        check(Platforms.url("https://www.crunchyroll.com/login") == nil,"Keep authentication out of the panel")
        let search=Platforms.crunchyrollSearch("A + B & próximo #?/")?.absoluteString
        check(search=="https://www.crunchyroll.com/es/search?q=A%20%2B%20B%20%26%20pr%C3%B3ximo%20%23%3F%2F","Encode the title without changing the destination of Crunchyroll")
        check(Platforms.crunchyrollSearch("  ")==nil && Platforms.crunchyrollSearch("a\nb")==nil,"Discard Invalid Searches")
        check(Platforms.url("https://www.crunchyroll.com/es/series/GY9PJ5KWR/naruto")?.host=="www.crunchyroll.com","Accept the official Naruto series in the browser")
        check(Platforms.url("https://www.crunchyroll.com.invalid/series/ABCDEF123/example")==nil,"Reject a domain similar to that of Crunchyroll")
        browser.start()
        check(await wait(20) { browser.error != nil } && !browser.ready,"Recover when startup notification is missing")
        let app = Bundle.main.resourceURL!.appendingPathComponent("app.js")
        try #"globalThis.received=[];globalThis.nekoDuo=e=>received.push(e.kind+'/'+e.code);window.webkit.messageHandlers.neko.postMessage({action:'ready'})"#.write(to:app,atomically:true,encoding:.utf8)
        let handle=String(repeating:"1A",count:16)
        check(browser.friendLink(URL(string:"neko-pocket://friend/"+handle)!),"Queue friend link before startup")
        browser.start(force:true)
        check(await wait(8) { browser.ready } && browser.error == nil,"Retry and receive ready")
        func invitations() async throws -> [String] {
            let value=try await browser.view.callAsyncJavaScript("return received",arguments:[:],in:nil,contentWorld:browser.world)
            return value as? [String] ?? []
        }
        let pending=try await invitations()
        check(pending==["friendCode/"+handle],"Cold start sends one invitation review to the isolated UI")
        let host="https://neko.akadoshingames.co/friend/"
        check(browser.friendLink(URL(string:host+handle.lowercased())!) &&
              browser.friendLink(URL(string:host+handle+"/?lang=en")!) &&
              !browser.friendLink(URL(string:host+handle+"?approve=true")!) &&
              !browser.friendLink(URL(string:host+handle+"?lang=es&send=true")!) &&
              !browser.friendLink(URL(string:host+handle+"#deny")!) &&
              !browser.friendLink(URL(string:"https://neko.akadoshingames.co.example/friend/"+handle)!),
              "Only canonical web handles may prefill a friend review")
        let reopened=try await invitations()
        check(reopened==pending+["friendCode/"+handle,"friendCode/"+handle],"Warm start normalizes and forwards only the requested invitations")
        check(browser.friendLink(URL(string:"neko-pocket://activity")!),"Open a notification in the current profile")
        let activity=try await invitations()
        check(activity==reopened+["roomActivity/"],"An alert only navigates to activity")
        let supported=["friend/ABCD234567","friend/"+String(repeating:"A",count:32),"pair/ACD302TV"]
        let invalid=["activity?join=1","activity#room","activity/guest","activity:443","activity@bad","pair/ABCD1234?approve","pair/0000U000","friend/ABCD234567/drop","friend/neko1-private","room/1234"]
        check(supported.allSatisfy{browser.friendLink(URL(string:"neko-pocket://"+$0)!)} &&
              invalid.allSatisfy{!browser.friendLink(URL(string:"neko-pocket://"+$0)!)},"Only recognized codes may open invitation forms")
        func checkNetworkSignal() async throws {
            let code="return typeof globalThis.nekoLimitPrefetch"
            let inside=try await browser.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:browser.world)
            let outside=try await browser.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:.page)
            check(inside as? String == "boolean" && outside as? String == "undefined","Network policy in the isolated world of Neko")
        }
        try await checkNetworkSignal()
        check(NekoLanguage.resolve("system",preferredLanguages:["en-GB"]) == "en" &&
              NekoLanguage.resolve("system",preferredLanguages:["es-CO"]) == "es" &&
              NekoLanguage.resolve("system",preferredLanguages:["pt-BR","en-US"]) == "es" &&
              NekoLanguage.resolve("en",preferredLanguages:[]) == "en" &&
              NekoLanguage.resolve("es",preferredLanguages:["en-US"]) == "es","Language choice and regional defaults")
        let originalLanguage=NekoLanguage.choice
        defer { NekoLanguage.select(originalLanguage) }
        func script(_ code:String) async throws -> String {
            let value = try await browser.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:browser.world)
            return value as? String ?? ""
        }
        let stamp = try await script("return nekoSession")
        let rejected = try await script("""
          const invoke = (name,input) => webkit.messageHandlers[name].postMessage({
            value:JSON.stringify(input),session:nekoSession,profileID:profileBook.active
          });
          const request = {mode:'dialogue',provider:'mika',question:'Hello',hint:'chat',evidence:[]};
          const planner = {mode:'route',stage:'planner',message:'Hello',previous:'',options:[],genres:[],tastes:[]};
          for (const attempt of [request,planner]) {
            try { await invoke('companion',attempt); return 'accepted'; } catch {}
          }
          return await invoke('secondOpinion',request);
        """)
        check(rejected == "{}","A disconnected chat cannot obtain an Apple answer through either bridge")
        _ = try await script("""
          const post = values => webkit.messageHandlers.neko.postMessage({action:'language',value:'en',...values});
          post({}); post({session:'old',profileID:profileBook.active});
          post({session:nekoSession,profileID:'other'});
          post({session:nekoSession,profileID:profileBook.active,value:'invalid'});
          return '';
        """)
        try? await Task.sleep(for:.milliseconds(100))
        let afterRejected=try await script("return nekoSession")
        check(stamp == afterRejected && NekoLanguage.choice == originalLanguage,"Reject invalid or stale language messages")
        for selection in ["en","es","system"] where NekoLanguage.choice != selection {
            let old=try await script("return nekoSession")
            let change = """
              const picker=NekoLocale.picker(false,value=>webkit.messageHandlers.neko.postMessage({
                action:'language',session:nekoSession,profileID:profileBook.active,value
              })).querySelector('select');
              picker.value='\(selection)';
              picker.dispatchEvent(new Event('change'));
              return '';
            """
            _ = try? await script(change)
            check(await wait(8) { browser.ready && NekoLanguage.choice == selection },"Apply device language \(selection)")
            let expected=NekoLanguage.resolve(selection)
            check(browser.libraryName == (expected=="en" ? "My profile":"Mi perfil"),"Fresh profile follows device language")
            let current=try await script("return [document.documentElement.lang,nekoLanguage,NekoLocale.language,NekoLocale.preference,nekoLanguageChoice].join('/')")
            let next=try await script("return nekoSession")
            check(current == [expected,expected,expected,selection,selection].joined(separator:"/") && old != next &&
                  NekoLanguage.text("Playback") == (expected == "en" ? "Playback":"Reproducción"), "Native and WebKit agree on \(selection)")
        }
        browser.handle("filter",value:false)
        check(await wait(5) { !browser.strict } && defaults.bool(forKey:"compatibility"),"Apply the basic filter and save preference")
        browser.handle("filter",value:true)
        check(await wait(5) { browser.strict } && !defaults.bool(forKey:"compatibility"),"Back to strict filter")
        browser.handle("screen",value:"player")
        browser.webViewWebContentProcessDidTerminate(browser.view)
        check(!browser.ready && !browser.watching && browser.error == nil,"Clear playback state while recovering the trusted document")
        check(await wait(8){browser.ready} && browser.error == nil,"Recover once after WebKit exits")
        let recovered=try await invitations()
        check(recovered.isEmpty,"Recovery never replays old links")
        browser.webViewWebContentProcessDidTerminate(browser.view)
        check(!browser.ready && !browser.watching && browser.error != nil,"A second WebKit exit pauses recovery until explicit retry")
        browser.start(force:true)
        check(await wait(8) { browser.ready } && browser.error == nil,"Restart after closing")
        try await checkNetworkSignal()
        print("Native tests passed",total)
    }

    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do { try await run(); exit(0) } catch { print("ERROR",error); exit(1) }
        }
        app.run()
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS "$base/Native.swift" Sources/{NekoLanguage,Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,OfflineScheme,NekoLoading,Browser,Source,Rules,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,Availability}.swift -o "$root/MacOS/Neko"
"$root/MacOS/Neko"
