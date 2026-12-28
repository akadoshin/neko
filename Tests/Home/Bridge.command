#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-home-bridge.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.native.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
for asset in Resources/*.{js,css,svg}; do
    : > "$root/Resources/${asset:t}"
done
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
        let name = "local.neko.tests2." + String(ProcessInfo.processInfo.processIdentifier)
        let defaults = UserDefaults(suiteName:name)!
        defer { defaults.removePersistentDomain(forName:name) }
        let asset = Bundle.main.resourceURL!.appendingPathComponent("app.js")
        try """
        const sample = JSON.stringify({
          format:"series",genres:["Misterio"],themes:["Investigación"],seeds:[],
          choices:[{id:1,title:"Monster",genres:["Misterio"],themes:["Investigación"],format:"series",year:"2004"},
                   {id:2,title:"Haikyuu!!",genres:["Deportes"],themes:[],format:"series",year:"2014"}]
        })
        globalThis.homeProbe = async (value = sample, change={}) => {
           try {
             const reply = await window.webkit.messageHandlers.homePlan.postMessage({
               session:globalThis.nekoSession, profileID:globalThis.profileBook.active, value, ...change
             })
             const result = JSON.parse(reply)
             return result.status === "ok" ? 'ok-'+result.lead : result.status || 'empty'
           } catch { return 'rejected' }
        }
        window.webkit.messageHandlers.neko.postMessage({action:'ready'})
        """.write(to:asset,atomically:true,encoding:.utf8)
        let style = Bundle.main.resourceURL!.appendingPathComponent("home.css")
        try "".write(to:style, atomically:true, encoding:.utf8)
        browser.handle("persist",value:#"{"assistantAI":false}"#)
        browser.start(force:true)
        check(await wait(8){browser.ready} && browser.error == nil,"Arranque")
        @MainActor func runJS(_ script:String = "return await homeProbe()") async throws -> String {
           try await browser.view.callAsyncJavaScript(script,arguments:[:],in:nil,contentWorld:browser.world) as? String ?? ""
        }
        check(try await runJS() == "cancelled","AI disabled when starting")
        browser.handle("persist",value:#"{"assistantAI":true}"#)
        check(try await runJS("return await homeProbe(undefined,{profileID:'copia'})") == "rejected","Different Profile")
        check(try await runJS("return await homeProbe(undefined,{session:'antigua'})") == "rejected","Different session")
        check(try await runJS("return await homeProbe('x'.repeat(24577))") == "cancelled","Request too big")
        check(try await runJS("return await homeProbe('{}')") == "invalid","Invalid schema")
        check(try await runJS("return await Promise.all([homeProbe(),homeProbe('stop')]).then(x=>x.join('|'))")=="cancelled|cancelled","Cancellation before starting")
        check(try await runJS()=="ok-1","Real selection returned to client")
        check(try await runJS("return await Promise.all([homeProbe(),homeProbe()]).then(x=>x.join('|'))")=="cancelled|ok-1","Only the latest response is accepted")
        check(try await runJS("globalThis.task=homeProbe();return 'started'")=="started","Start calculation")
        browser.handle("persist",value:#"{"assistantAI":false}"#)
        check(try await runJS("return await globalThis.task")=="cancelled","Revoke AI during calculation")
        check(try await runJS()=="cancelled","Revocation persists")
        browser.handle("persist",value:#"{"assistantAI":true}"#)
        browser.handle("screen",value:"player")
        check(try await runJS()=="cancelled","Do not calculate during the video")
        browser.handle("screen",value:"home")
        check(try await runJS("globalThis.task=homeProbe();return 'started'")=="started","Calculation after the video")
        browser.handle("persist",value:#"{"assistantAI":true,"learning":false}"#)
        check(try await runJS("return await globalThis.task")=="cancelled","Learning changes cancel computation")
        check(try await runJS("globalThis.task=homeProbe();return 'started'")=="started","Calculate without learning")
        browser.handle("persist",value:#"{"assistantAI":true,"learning":false,"remember":false}"#)
        check(try await runJS("return await globalThis.task")=="cancelled","Disabling history cancels computation")
        check(try await runJS("return await Promise.all([homeProbe(),window.webkit.messageHandlers.companion.postMessage({session:globalThis.nekoSession,profileID:globalThis.profileBook.active,value:'prewarm'})]).then(x=>x[0])")=="cancelled","Mika takes priority")
        print("Bridge tests passed",total)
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
