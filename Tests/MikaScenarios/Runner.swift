#if CHECKS || OPINION_TESTS
#error("Test requires production implementation")
#endif
import Cocoa
import WebKit

@MainActor private final class OffscreenWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func beginSheet(_ sheetWindow: NSWindow, completionHandler handler: ((NSApplication.ModalResponse) -> Void)? = nil) {
        sheetWindow.alphaValue=0
        sheetWindow.ignoresMouseEvents=true
        super.beginSheet(sheetWindow,completionHandler:handler)
    }
}

@main @MainActor enum MikaScenarios {
    static var window: NSWindow!
    static let mode=CommandLine.arguments[1]
    static let folder=URL(fileURLWithPath:CommandLine.arguments[2],isDirectory:true)
    static var stage="startup"
    static var active=""
    static var count=0
    static var failures=[String]()
    static var ai=0
    static var profile="main"
    static var routed=0
    static var routingIDs=Set<String>()
    enum Problem: Error { case unexpected }
    static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        guard let domain=Bundle.main.bundleIdentifier,domain.hasPrefix("local.neko.scenarios."),
              ["all","quick","visual","scores","facts","router","identify","recall","batch"].contains(mode) else { exit(2) }
        guard let data=try? Data(contentsOf:URL(fileURLWithPath:"profile.json")),
              var local=try? JSONSerialization.jsonObject(with:data) as? Obj else {exit(3)}
        local["assistantCloud"]=false
        guard let saved=try? JSONSerialization.data(withJSONObject:local) else {exit(3)}
        UserDefaults.standard.set(saved,forKey:"shelfUnified")
        let b=Browser(allowCloud:false)
        let frame=NSRect(x:-9000,y:-9000,width:1280,height:805)
        window=OffscreenWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        window.ignoresMouseEvents=true
        window.isExcludedFromWindowsMenu=true
        window.isRestorable=false
        window.isReleasedWhenClosed=false
        window.alphaValue=0
        window.contentView=b.view
        b.view.frame=NSRect(origin:.zero,size:frame.size)
        Task { @MainActor in
            NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
            b.start()
            var ok=false
            do { ok=try await run(b) } catch { emit(["error":String(describing:type(of:error)),"at":stage]) }
            emit(["ok":ok,"stage":stage,"active":active,"turns":count,"intelligence":ai,"orchestrated":routed,"routingDecisions":routingIDs.count,"failed":failures])
            UserDefaults.standard.removePersistentDomain(forName:domain)
            UserDefaults.standard.synchronize()
            if let home=FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask).first {
                let own=home.appendingPathComponent(domain,isDirectory:true)
                if own.lastPathComponent==domain { try? FileManager.default.removeItem(at:own) }
            }
            exit(ok ? 0:1)
        }
        app.run()
    }

    static func emit(_ object: [String:Any]) {
        guard let data=try? JSONSerialization.data(withJSONObject:object,options:[.sortedKeys]) else{return}
        FileHandle.standardOutput.write(Data("MIKA ".utf8)+data+Data([10]))
    }
    static func snapshot(_ view: WKWebView, named name: String) async throws -> URL {
        guard name.range(of:"^[a-zA-Z0-9_][a-zA-Z0-9._-]{0,119}$",options:.regularExpression) != nil else { throw CocoaError(.fileWriteInvalidFileName) }
        let file = folder.appendingPathComponent(name.hasSuffix(".png") ? name : name+".png")
        let config = WKSnapshotConfiguration()
        config.snapshotWidth = NSNumber(value:Int(view.frame.width))
        config.afterScreenUpdates = false
        let image = try await view.takeSnapshot(configuration: config)
        let width = Int(view.frame.width), height = max(1,Int((view.frame.width * image.size.height / image.size.width).rounded()))
        guard let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:width,pixelsHigh:height,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0),
              let context = NSGraphicsContext(bitmapImageRep:rep) else { throw CocoaError(.fileWriteUnknown) }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        context.imageInterpolation = .high
        image.draw(in:NSRect(x:0,y:0,width:width,height:height))
        NSGraphicsContext.restoreGraphicsState()
        guard let bytes = rep.representation(using:.png,properties:[:]) else { throw CocoaError(.fileWriteUnknown) }
        try bytes.write(to:file,options:.atomic)
        return file
    }
    @discardableResult static func js(_ b:Browser,_ source:String) async throws -> Any? {
        try await b.view.callAsyncJavaScript("const d=s=>document.querySelector(s);"+source,arguments:[:],in:nil,contentWorld:b.world)
    }
    static func until(_ b:Browser,_ condition:String,_ seconds:Int=22) async throws {
        let start=ProcessInfo.processInfo.systemUptime
        while ProcessInfo.processInfo.systemUptime-start<Double(seconds) {
            if try await js(b,"return !!("+condition+")") as? Bool == true { return }
            let elapsed=ProcessInfo.processInfo.systemUptime-start
            try await Task.sleep(for:.milliseconds(elapsed<0.4 ? 16:65))
        }
        throw Problem.unexpected
    }

    typealias Obj=[String:Any]
    static func inspect(_ b:Browser) async throws -> Obj {
        let text=try await js(b,"""
        const root=d('.ns-answer:last-child'),feed=d('.ns-feed')
        const names=[...root.querySelectorAll('.ns-pick .ns-open strong')].map(x=>x.textContent)
        const scene=root.querySelector('.mk-scene')
        const bounds=feed.getBoundingClientRect()
        const clipped=[...root.querySelectorAll('.ns-pick,.mk-scene,.ns-open,.mk-field,.ns-pick-actions button,.mk-chip,.mk-reference,.mk-rating-source,.mk-rating-value,.mk-sources,.mk-source-row,.mk-review-panel,.mk-affinity,.mk-review-sample,.mk-sample-topic,.mk-fact-source,.mk-fact-stat,.mk-fact-search,.mk-pace-up,.mk-pace-down,.mk-pace-days,.mk-attribute-value,.mk-preference,.mk-guide-actions button,.mk-steps li')].filter(x=>{
          const r=x.getBoundingClientRect()
          return r.width>1&&(r.left<bounds.left-2||r.right>bounds.right+2)
        }).map(x=>x.className)
        return JSON.stringify({
          titles:names,scene:scene?.className||'',view:scene?.dataset.view||'',selected:root.querySelector('.mk-selected strong')?.textContent||'',
          body:root.querySelector('p')?.textContent||'',signature:root.querySelector('.ns-speaker')?.innerText||'',
          engine:root.dataset.engine||'',route:root.dataset.route||'',server:root.dataset.orchestrated||'',
          privateImages:[...document.images].filter(x=>x.currentSrc&&/hentaila|hentai[.]tv/.test(x.currentSrc)).length,
          noLabel:[...root.querySelectorAll('button')].filter(x=>!(x.getAttribute('aria-label')||x.innerText.trim()||x.title)).length,
          progress:[...root.querySelectorAll('.mk-remains')].map(x=>x.textContent),
          links:root.querySelectorAll('.mk-go').length,
          marks:[...root.querySelectorAll('.ns-pick .ns-save')].map(x=>x.getAttribute('aria-pressed')),
          engineDescription:root.querySelector('.ns-speaker')?.title||'',
          width:innerWidth,height:innerHeight,overflow:Math.max(0,feed.scrollWidth-feed.clientWidth),clipped,
          cards:root.querySelectorAll('.ns-pick').length,
          texts:[...root.querySelectorAll('.mk-criteria,.mk-budget,.mk-facts,.ns-reason')].map(x=>x.textContent),
          visible:root.getBoundingClientRect().top<bounds.bottom,
          comparison:root.querySelectorAll('.mk-selected').length
        })
        """) as? String ?? ""
        guard let value=try JSONSerialization.jsonObject(with:Data(text.utf8)) as? Obj else {throw Problem.unexpected}
        return value
    }
    static func serverRunning()->Bool {
        let helper=Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/NekoService").resolvingSymlinksInPath()
        var pids=[Int32](repeating:0,count:64)
        guard proc_listchildpids(getpid(), &pids, Int32(64 * MemoryLayout<Int32>.size))>0 else {return false}
        for pid in pids where pid>0 {
            var buf=[CChar](repeating:0,count:4096)
            guard proc_pidpath(pid,&buf,UInt32(buf.count))>0 else {continue}
            if URL(fileURLWithPath:String(cString:buf)).resolvingSymlinksInPath().path==helper.path {return true}
        }
        return false
    }
    static func shelf()->Obj {
        guard let data=UserDefaults.standard.data(forKey:profile=="main" ? "shelfUnified" : "profile."+profile+".shelfUnified"),let shelf=try? JSONSerialization.jsonObject(with:data) as? Obj else {return [:]}
        return shelf
    }
    static func check(_ value:Bool,_ reason:String) {
        if !value {failures.append(active+"."+reason)}
    }
    static func layout(_ obj:Obj) {
        check((obj["overflow"] as? Int ?? 500)<=2,"overflow")
        check((obj["clipped"] as? [String])?.isEmpty==true,"clipped")
        check(obj["noLabel"] as? Int==0,"button")
        check(obj["privateImages"] as? Int==0,"artwork")
        check(obj["visible"] as? Bool==true,"visible")
    }
    static func capture(_ b:Browser,_ key:String,_ slim:Bool) async throws {
        let width=slim ? 860:1280
        window.setContentSize(NSSize(width:width,height:slim ? 550:805))
        try await until(b,"innerWidth===\(width)")
        if key.hasSuffix("Sources") {
            try await js(b,"d('.ns-answer:last-child .mk-ratings')?.scrollIntoView({block:'start'})")
        } else if key.hasSuffix("Sample") {
            try await js(b,"d('.ns-answer:last-child .mk-review-sample')?.scrollIntoView({block:'start'})")
        } else {
            try await js(b,"d('.ns-answer:last-child')?.previousElementSibling?.scrollIntoView({block:'start'})")
        }
        try await Task.sleep(for:.milliseconds(slim ? 350:570))
        let report=try await inspect(b)
        if slim {
            layout(report)
            emit(["compact":key,"width":width,"height":report["height"] ?? 0,"scene":report["scene"] ?? "","view":report["view"] ?? "","overflow":report["overflow"] ?? 0,"clipped":report["clipped"] ?? [],"noLabel":report["noLabel"] ?? 0])
        }
        if report["privateImages"] as? Int==0 { _=try await snapshot(b.view,named:key+"-"+String(width)) }
        if slim {
            window.setContentSize(NSSize(width:1280,height:805))
            try await until(b,"innerWidth===1280")
        }
    }
    static func storedTitles()->[String] {
        (shelf()["saved"] as? [Obj] ?? []).compactMap{$0["title"] as? String}
    }
    // Test the initial decision for each message independently from the engine
    // that eventually computes the data or writes the answer.
    static func validateRouting(_ turn:Obj,report:inout Obj,elapsed:Int) {
        let route=turn["routing"] as? Obj ?? [:]
        let enabled=shelf()["assistantAI"] as? Bool != false
        let learning=shelf()["learning"] as? Bool != false
        let available=report["localStatus"] as? String=="available"
        let status=route["status"] as? String
        let expected=enabled ? (available ? "ok":"unavailable"):"disabled"
        let id=(route["id"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        report["routing"]=route
        report["assistantEnabled"]=enabled
        report["learningEnabled"]=learning
        check(enabled != ["noAI","rDisabled","cOffline","cOfflineYear"].contains(active),"assistantSetting")
        if mode=="batch" && expected=="ok" && status=="declined" {
            check(UUID(uuidString:id) != nil && routingIDs.insert(id).inserted,"freshRequest")
            check(route["intent"]==nil && route["model"]==nil && route["used"] as? String=="apple","declinedWithoutPrediction")
            check(turn["engine"] as? String=="catalog" && route["cloud"]==nil,"catalogOnly")
            check((report["engineDescription"] as? String ?? "").contains("declinó"),"transparentDecline")
            return
        }
        check(status==expected,"routingStatus")
        if expected=="ok" {
            check(UUID(uuidString:id) != nil && routingIDs.insert(id).inserted,"freshRouting")
            check(Companion.Route.intents.contains(route["intent"] as? String ?? ""),"routingIntent")
            check(route["model"] as? String=="apple" && route["cached"] as? Bool != true,"routingModel")
            check(["direct","deep"].contains(route["reasoning"] as? String ?? ""),"reasoning")
            check(route["used"] as? String=="apple","routingProvider")
            let ms=route["ms"] as? Double ?? -1
            check(ms>0 && ms<=Double(elapsed+250),"routingDuration")
        } else {
            check(id.isEmpty && (route["model"] as? String ?? "").isEmpty && (route["used"] as? String ?? "").isEmpty,"noRoutingModel")
            check(turn["engine"] as? String != "apple" && turn["ai"] as? Bool != true,"noLocalExecution")
        }
    }

    @discardableResult static func submit(_ b:Browser,_ id:String,_ question:String,_ intent:String="",shot:Bool=false,compact:Bool=false,expectedSaved:String?=nil,followButton:String?=nil) async throws -> Obj {
        active=id
        stage="submit"
        let encoded=String(decoding:try JSONEncoder().encode(question),as:UTF8.self)
        let label=String(decoding:try JSONEncoder().encode(followButton ?? ""),as:UTF8.self)
        let prior=((shelf()["conversation"] as? [Obj])?.last?["items"] as? [Obj] ?? []).compactMap{($0["item"] as? Obj)?["title"] as? String}
        let priorSaved=storedTitles()
        let started=ProcessInfo.processInfo.systemUptime
        let sent=try await js(b,"""
        const input=d('.ns-form input'),previous=d('.ns-answer:last-child')
        const label=\(label)
        if (label || '\(id)'==='more' || '\(id)'==='compare') {
            const button='\(id)'==='referenceSearch'?previous.querySelector('.mk-fact-search'):
                '\(id)'==='compare'?previous.querySelector('.mk-compare-now'):
                [...previous.querySelectorAll('.mk-follow .ns-quiet')].find(x=>x.innerText.trim()===(label||\(encoded)))
            if(!button||button.disabled)return false
            button.click()
        } else {
            input.value=\(encoded)
            input.dispatchEvent(new Event('input',{bubbles:true}))
            d('.ns-form').requestSubmit()
        }
        return previous!==d('.ns-answer:last-child')||!!d('.ns-wait')
        """) as? Bool
        guard sent==true else {throw Problem.unexpected}
        stage="answer"
        try await until(b,"!d('.ns-studio.thinking') && !d('.ns-wait') && d('.ns-answer:last-child') && d('.ns-answer:last-child').previousElementSibling?.textContent===\(encoded)",75)
        let elapsed=Int((ProcessInfo.processInfo.systemUptime-started)*1000)
        try await Task.sleep(for:.milliseconds(140))
        stage="read"
        var report=try await inspect(b)
        let thread=shelf()["conversation"] as? [Obj] ?? []
        let turn=thread.last ?? [:]
        let cards=((turn["items"] as? [Obj]) ?? []).compactMap{$0["item"] as? Obj}
        let plan=turn["plan"] as? Obj ?? [:]
        let names=cards.compactMap{$0["title"] as? String}
        let engine=turn["engine"] as? String
        let model=turn["ai"] as? Bool==true
        let source=plan["intent"] as? String ?? ""
        let failBefore=failures.count
        count+=1
        if engine=="apple" || (engine==nil && model) {ai+=1}
        check(turn["question"] as? String==question,"prompt")
        check(!thread.isEmpty&&thread.count<=12,"memory")
        check(report["body"] as? String==turn["answer"] as? String && !(turn["answer"] as? String ?? "").isEmpty,"answer")
        check(names==report["titles"] as? [String],"cards")
        check((report["signature"] as? String ?? "").contains("Mika"),"identity")
        check(!(report["signature"] as? String ?? "").contains("OpenAI") && !(report["signature"] as? String ?? "").contains("Claude"),"brands")
        check(Set(names).count==names.count,"dedup")
        check(intent.isEmpty||source==intent,"intent")
        check(!cards.contains{["hl","ht"].contains($0["source"] as? String ?? "")||$0["isAdult"] as? Bool==true},"public")
        let running=serverRunning()
        report["child"]=running
        report["localStatus"]=Companion.status
        validateRouting(turn,report:&report,elapsed:elapsed)
        report["fallback"]=turn["fallback"] as? Bool ?? false
        report["steps"]=turn["steps"] as? [String] ?? []
        if ["facts","scores"].contains(mode) {
            report["profile"]=profile=="main" ? "Acción, fantasía y aventura":"Sin preferencias"
        } else {
            report["profile"]=profile=="main" ? "Deportes y romance":"Cine de ciencia ficción"
        }
        check(window.attachedSheet==nil && !b.externalAllowed,"noCloud")
        if turn["orchestrated"] as? Bool == true {routed+=1}
        check(engine != nil,"engine")
        if let engine {
            check(!["saved","resume","forMe","time","taste","alias","similar","noAI","compare","shortest","explain","reference","comparePair","compareDigits"].contains(id) || engine=="catalog","deterministic")
            check((engine=="apple") == model,"ai")
            check(running && turn["orchestrated"] as? Bool==true,"child")
            check(engine==report["engine"] as? String,"attribution")
            check((turn["route"] as? String ?? "")==report["route"] as? String,"route")
            if let server=turn["orchestrated"] as? Bool { check(String(server)==report["server"] as? String,"server") }
        }
        if let expected=turn["selected"] as? Int,turn["layout"] as? String=="compare",turn["unmatched"] as? Bool != true,names.indices.contains(expected) {
            check(names[expected]==report["selected"] as? String,"selected")
        }
        let body=report["body"] as? String ?? ""
        let scene=report["scene"] as? String ?? ""
        if !names.isEmpty,let layout=turn["layout"] as? String {
            check(scene.split(separator:" ").contains("mk-"+Substring(layout)),"layout")
            let views=["search":source=="identify" ? "clues":"index","saved":"shelf","trending":"pulse","similar":"connections",
                       "continue":"resume","time":"budget","taste":"taste","recommend":"selection",
                       "focus":"detail","compare":"compare"]
            if let expected=views[layout] {
                check(report["view"] as? String==expected,"catalogView")
            }
        }
        if mode=="router" {
            try await verifyRouterAnswer(b,id,turn:turn,names:names,report:&report)
        }
        if mode=="identify" || mode=="recall" {
            if source=="identify" && ["iBrothers","cVague"].contains(id) {check(thread.count==1,"coldStart")}
            check(priorSaved==storedTitles(),"unchangedLibrary")
            try await verifyIdentification(b,id,turn:turn,cards:cards,prior:prior,report:&report)
        }
        if mode=="facts" && intent=="facts" {
            try await validateFacts(b,id,turn:turn,names:names,report:&report)
        }
        if mode=="scores" {
            if intent=="ratings" {
                try await validateScores(b,id,turn:turn,names:names,report:&report)
                if id=="profileGenres" {check(thread.count==1,"coldStart")}
                if id=="profileAfterList" {check(prior.count>1,"previousAlternatives")}
                if id=="profileAfterChoice" {check(thread.count>2,"previousConversation")}
            } else if id.hasPrefix("frieren") {
                check(names.starts(with:["Sousou no Frieren","Sousou no Frieren 2nd Season"]),"editions")
            } else if id=="mix" {
                check(names.count>=2,"multipleCandidates")
            }
        }
        if mode=="batch" {
            check(priorSaved==storedTitles(),"unexpectedWrite")
            try await inspectBatch(b,turn:turn,report:&report)
        }
        switch id {
        case "greeting":check(names.isEmpty && report["route"] as? String=="hello","greet")
        case "explain":
            check(prior.count>=2 && (body.contains(prior[1]) || (names.count==1 && names.first==prior[1])),"reference")
        case "reference":
            check(!names.isEmpty && (plan["query"] as? String ?? "") != "la primera","reference")
        case "comparePair","compareDigits":
            check(names==Array(prior.prefix(2)) && names.count==2,"pair")
        case "compare","shortest":
            check(names==prior && !names.isEmpty,"comparison")
            if id=="shortest" {
                let valid=try await js(b,"""
                const all=\(String(decoding:try JSONSerialization.data(withJSONObject:cards),as:UTF8.self))
                const selected=d('.ns-answer:last-child .mk-selected .ns-open strong')?.textContent
                const ms=all.map(NekoTaste.runtime).filter(m=>m>0)
                return ms.length>0 && all.some(item=>item.title===selected && NekoTaste.runtime(item)===Math.min(...ms))
                """)
                check(valid as? Bool==true,"shortest")
            }
        case "save","saveAgain":
            guard let title=expectedSaved else {throw Problem.unexpected}
            let current=storedTitles()
            let already=priorSaved.contains(title)
            check(report["route"] as? String=="save" && turn["layout"] as? String=="focus" && !model,"action")
            check(names==[title] && report["marks"] as? [String]==["true"],"savedCard")
            check(current.filter{$0==title}.count==1 && Set(current)==Set(priorSaved+[title]),"savedState")
            if id=="saveAgain" {check(already && current==priorSaved,"idempotence")}
            else {check(!already && current.count==priorSaved.count+1,"added")}
            report["libraryBefore"]=priorSaved
            report["libraryAfter"]=current
        case "referenceSave":
            let current=storedTitles()
            check(prior==["Sazae-san","Naruto"] && current==priorSaved,"unchangedLibrary")
            check(body.hasPrefix("No guardé") && names==["Sazae-san"] && cards.first?["source"] as? String=="index","unavailableEdition")
            report["libraryBefore"]=priorSaved
            report["libraryAfter"]=current
        case "referenceSearch":
            check(prior==["Sazae-san"] && report["route"] as? String=="search" && engine=="catalog","referenceAction")
            check((plan["query"] as? String)?.lowercased()=="sazae-san" && body.lowercased().contains("sazae-san"),"searchTitle")
            check(!names.isEmpty || body.contains("No encontré"),"resultsOrExplanation")
            check(!cards.contains{$0["source"] as? String=="index"} && storedTitles()==priorSaved,"noInventedEdition")
        case "doNotSave":
            check(storedTitles()==priorSaved && report["route"] as? String != "save","noSave")
            report["libraryBefore"]=priorSaved
            report["libraryAfter"]=storedTitles()
        case "noAI":
            check(!model && !names.isEmpty,"localDisabled")
        case "newProfile":
            check(!names.isEmpty && cards.allSatisfy{($0["genres"] as? [String] ?? []).contains("Ciencia ficción")},"newTaste")
        case "savedOne":
            check(names.count==1 && names.first==prior.first,"savedAction")
        case "forMe","taste","more":
            if id != "taste" && names.count>1 {
                let ok=try await js(b,"""
                const scene=d('.ns-answer:last-child .mk-recommend')
                const toggle=scene?.querySelector('.mk-arrange')
                if(!toggle)return false
                const before=scene.dataset.display, nodes=[...scene.querySelectorAll('.ns-pick')]
                toggle.click()
                const changed=before!==scene.dataset.display
                toggle.click()
                return before===('\(id)'==='more'?'covers':'list')&&changed&&scene.dataset.display===before&&
                  nodes.every((item,i)=>item===scene.querySelectorAll('.ns-pick')[i])
                """)
                check(ok as? Bool==true,"switchDisplay")
            }
            if id=="more" {check(Set(names).isDisjoint(with:prior),"repeat")}
            check(!names.isEmpty&&names.allSatisfy{!["Blue Lock","Ao no Hako"].contains($0) && !$0.hasPrefix("Blue Lock ")},"profile")
            check(!cards.contains{($0["genres"] as? [String] ?? []).contains("Terror")},"avoid")
        case "saved": check(Set(names)==Set(["Haikyuu!!","Sousou no Frieren","Naruto"]),"list")
        case "resume":
            check(Set(names)==Set(["Horimiya","Naruto"]),"continue")
            check(report["links"] as? Int==2,"buttons")
            let pending=report["progress"] as? [String] ?? []
            check(pending.contains(where:{$0.contains("4") && $0.contains("18 min")}) && pending.contains(where:{$0.contains("2") && $0.contains("16 min")}),"progress")
        case "clarify","missingOption":check(names.isEmpty && report["route"] as? String=="clarify","clarify")
        case "help":check(names.isEmpty && report["route"] as? String=="hello","answerHelp")
        case "theme":
            check(!names.isEmpty && names.contains(where:{$0.lowercased().contains("haikyuu")}) && !names.contains(where:{$0.lowercased().contains("tennis")}),"sport")
        case "fiction":
            check(plan["format"] as? String=="series" && !cards.contains{(($0["type"] as? String) ?? "").lowercased().hasPrefix("pel")},"format")
        case "follow":
            check(Set(plan["avoid"] as? [String] ?? [])==Set(["Terror","Drama","Comedia"]) && plan["genres"] as? [String] == ["Romance"],"carry")
        case "resumeEmpty","savedEmpty","none":check(names.isEmpty,"empty")
        case "alias":check(names.contains(where:{$0.lowercased().contains("chihiro") || $0.lowercased().contains("spirited away")}),"search")
        case "hope","grief","calm","cheer","light","classic":
            check(report["route"] as? String=="recommend" && plan["intent"] as? String=="recommend" && !names.isEmpty,"moodRecommendation")
            if ["hope","cheer"].contains(id) {
                check(plan["vibe"] as? String=="joy" && cards.contains{($0["genres"] as? [String] ?? []).contains("Comedia")},"joy")
            }
        case "mood":
            check(model && !names.isEmpty && !cards.contains{($0["genres"] as? [String] ?? []).contains("Terror")},"mood")
        case "time","film","negative","range","longFilm":
            if id=="time" || id=="film" {
                check(plan["minutes"] as? Int == (id=="time" ? 24:119) && plan["exclusive"] as? Bool==true,"strict")
            }
            check(!names.isEmpty,"result")
            let maxLength=plan["minutes"] as? Int ?? 0
            let minLength=plan["minMinutes"] as? Int ?? 0
            if id=="range" {check(maxLength==120 && minLength==90,"range")}
            if id=="longFilm" {check(minLength==101,"minimum")}
            let avoid=plan["avoid"] as? [String] ?? []
            let eligible=try await js(b,"""
                const data=\(String(decoding:try JSONSerialization.data(withJSONObject:cards),as:UTF8.self))
                const avoid=\(String(decoding:try JSONEncoder().encode(avoid),as:UTF8.self))
                return data.every(item=>NekoTaste.runtime(item)>=\(minLength)&&(!\(maxLength)||NekoTaste.runtime(item)>0&&NekoTaste.runtime(item)<=\(maxLength))&&
                    !(item.genres||[]).map(NekoTaste.genre).some(g=>avoid.includes(g)))
            """)
            check(eligible as? Bool == true,"filters")
        default:break
        }
        layout(report)
        report["id"]=id
        if let followButton {report["viaButton"]=followButton}
        report["question"]=question
        report["intent"]=source
        report["ai"]=model
        report["plan"]=plan
        report["elapsed_ms"]=elapsed
        report["details"]=cards.map{$0.filter{["title","slug","type","source","runtime","genres","studio","year","themes","number","sports","presentation"].contains($0.key)}}
        report["ok"]=failures.count==failBefore
        report["failed"]=Array(failures.dropFirst(failBefore))
        emit(report)
        if shot && mode != "quick" {
            stage="snapshot"
            try await capture(b,id,false)
            if compact || ["explain","taste","alias","similar","trend","reference","comparePair"].contains(id) {try await capture(b,id,true)}
        }
        return report
    }
    static func verifyRouterAnswer(_ b:Browser,_ id:String,turn:Obj,names:[String],report:inout Obj) async throws {
        let body=report["body"] as? String ?? ""
        let text=body.folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"es_CO"))
        let route=turn["route"] as? String ?? ""
        let rows=turn["items"] as? [Obj] ?? []
        let facts=turn["facts"] as? Obj ?? [:]
        let values=rows.compactMap{$0["value"] as? Int}
        let engine=turn["engine"] as? String
        let view=report["view"] as? String
        let learning=report["learningEnabled"] as? Bool==true
        func mentions(_ stems:[String])->Bool {stems.contains{text.contains($0)}}
        check(turn["fallback"] as? Bool != true,"routerFallback")
        if !facts.isEmpty {
            report["facts"]=facts
            report["values"]=values
            let scene=try await factsDOM(b)
            let cards=scene["cards"] as? [Obj] ?? []
            report["factsUI"]=scene
            check(route=="facts" && engine=="catalog","factExecutor")
            check(cards.compactMap{$0["title"] as? String}==names && cards.compactMap{$0["value"] as? Int}==values,"factAnswer")
            check(!values.isEmpty && values.count==rows.count && cards.allSatisfy{$0["loaded"] as? Bool==true},"routerCards")
        }
        switch id {
        case "rHello":
            check(!learning && names.isEmpty && route=="hello" && engine=="catalog","welcome")
        case "rCount","rCountAgain","rDisabled":
            check(learning && names==["Naruto"] && values==[220] && text.contains("220"),"episodes")
        case "rPace":
            let days=try await js(b,"return d('.ns-answer:last-child .mk-pace-days')?.dataset.days") as? String
            check(names==["Naruto"] && values==[220] && days=="55" && text.contains("55 dias"),"pace")
        case "rStudio":
            check(names==["Sousou no Frieren"] && view=="profile" && text.contains("madhouse"),"studio")
        case "rMovie":
            check(facts["format"] as? String=="movie" && facts["metric"] as? String=="minutes" && view=="ranking","movieRanking")
            check(!values.isEmpty && values==values.sorted(by:>) && rows.allSatisfy{
                (($0["item"] as? Obj)?["genres"] as? [String])?.contains("Fantasía")==true
            },"fantasy")
        case "rSearch":
            check(view=="index" && names.starts(with:["Sousou no Frieren","Sousou no Frieren 2nd Season"]),"namedResults")
        case "rFollow":
            check(names==["Sousou no Frieren 2nd Season"] && values==[10] && text.contains("10"),"secondEdition")
        case "rScore","rRatings":
            try await validateScores(b,id,turn:turn,names:names,report:&report)
            if id=="rScore" {
                check(names==["Naruto"] && report["basis"] as? [[String]]==[["mal"]],"singleSource")
            }
        case "rList":
            check(view=="shelf" && Set(names)==Set(["Haikyuu!!","Sousou no Frieren","Naruto"]),"savedTitles")
        case "rContinue":
            check(view=="resume" && Set(names)==Set(["Naruto","Horimiya"]) && report["links"] as? Int==2,"history")
        case "rTaste":
            check(view=="taste" && mentions(["romance","deporte"]),"taste")
        case "rMood":
            check(!names.isEmpty && rows.allSatisfy{
                (($0["item"] as? Obj)?["genres"] as? [String])?.contains("Terror") != true
            },"mood")
        case "rLimit":
            check(names.isEmpty && route=="facts" && mentions(["presupuesto","coste","costo"]) && !body.contains("$"),"budgetLimit")
        case "rConcept","rAnalysis":
            check(route=="chat" && engine=="apple" && names.isEmpty,"openQuestion")
            check(body.count>=80 && !mentions(["no tengo ese dato","no encontre coincidencias","en tu perfil destacan"]),"substantive")
            if id=="rConcept" {
                check(text.contains("ova") && mentions(["tv","televis"]) && mentions(["video","dvd","direct","distribu","domestic"]),"formatExplanation")
            } else {
                check(mentions(["tiempo","anos","duracion","siglos","longevid","efimer","mortal","brevedad"]) &&
                      mentions(["amistad","amig","vincul","compan","relacion","afect","cercan","conexion","lazos"]),"timeAndFriendship")
            }
        default: check(false,"unknownRouterCase")
        }
    }

    static func routerFlag(_ b:Browser,_ key:String,_ enabled:Bool) async throws {
        stage="router_setting"
        let value=try await js(b,"""
        d('.ns-link[data-tab=profile]').click()
        const button=d('.ns-flag[data-key="\(key)"]')
        if(!button)return false
        if(button.getAttribute('aria-checked')!=='\(enabled)')button.click()
        const changed=button.getAttribute('aria-checked')==='\(enabled)'
        d('.ns-link[data-tab=chat]').click()
        return changed
        """) as? Bool
        guard value==true else {throw Problem.unexpected}
        try await until(b,"d('.ns-form input')")
    }

    static func routerJourney(_ b:Browser) async throws {
        try await routerFlag(b,"learning",false)
        try await submit(b,"rHello","Buenas, Mika","chat",shot:true)
        try await routerFlag(b,"learning",true)
        let literal="Oye Mika, dime cuántos capítulos tiene Naruto"
        try await submit(b,"rCount",literal,"facts",shot:true)
        try await submit(b,"rCountAgain",literal,"facts",shot:true)
        try await submit(b,"rPace","¿Y si veo 4 al día?","facts",shot:true,compact:true)
        try await submit(b,"rStudio","¿Qué estudio produjo Frieren?","facts",shot:true)
        try await submit(b,"rMovie","¿Cuál es la película de fantasía más larga?","facts",shot:true,compact:true)
        try await submit(b,"rSearch","Busca «Sousou no Frieren»","search",shot:true)
        try await submit(b,"rFollow","¿Cuántos capítulos tiene la segunda?","facts",shot:true)
        try await submit(b,"rScore","¿Qué nota tiene Naruto en MyAnimeList?","ratings",shot:true)
        try await submit(b,"rRatings","¿Cuál es el anime mejor puntuado de mis géneros favoritos?","ratings",shot:true,compact:true)
        try await submit(b,"rList","Muéstrame mi lista","saved",shot:true)
        try await submit(b,"rContinue","¿Qué puedo retomar?","continue",shot:true)
        try await submit(b,"rTaste","¿Qué géneros me gustan?","taste",shot:true)
        try await submit(b,"rMood","Después de un día pesado quiero desconectar con algo divertido, sin terror","recommend",shot:true)
        try await submit(b,"rLimit","¿Cuánto costó producir cada capítulo de Frieren?","facts",shot:true)
        try await submit(b,"rConcept","¿Qué diferencia hay entre un OVA y una serie de TV?","chat",shot:true,compact:true)
        try await submit(b,"rAnalysis","¿Por qué crees que en Frieren el paso del tiempo cambia la forma de ver la amistad?","chat",shot:true,compact:true)
        try await routerFlag(b,"assistantAI",false)
        try await submit(b,"rDisabled","¿Cuántos episodios tiene Naruto?","facts",shot:true)
    }

    static func identifyJourney(_ b:Browser) async throws {
        // Check year and episode count against SQLite separately.
        let prompts=[
            ("iBrothers","hay una serie de dos hermanos que son alquimistas, como se llama?"),
            ("iSecond","¿Cuántos episodios tiene la segunda?"),
            ("iNotebook","¿Cómo se llama el anime en el que un estudiante mata escribiendo nombres en una libreta?"),
            ("iComet","No recuerdo el nombre de una película donde dos adolescentes intercambian cuerpos y aparece un cometa"),
            ("iPirate","busco el anime del pirata con sombrero de paja que quiere ser rey de los piratas"),
            ("iWalls","¿Qué serie era esa de los humanos encerrados tras murallas para protegerse de titanes?"),
            ("iTypo","como se yama el anime de dos ermanos alkimistas"),
            ("iEnglish","What's the anime where a bald hero defeats his enemies with one punch?"),
            ("iBath","¿Cómo se llama la peli de una niña cuyos padres se convierten en cerdos y trabaja en unos baños?"),
            ("iNinja","Se me olvidó el título del anime de un ninja rubio que sueña con ser Hokage"),
            ("iVolley","¿Cuál es el anime en el que un chico juega al voleibol y le dicen el pequeño gigante?"),
            ("iSpy","¿Cómo se llama el anime del espía que adopta a una niña telépata y se casa con una asesina?"),
            ("iDetective","No sé cómo se llama, era una serie de un detective adolescente al que un veneno convierte en niño"),
            ("iElf","¿Qué anime es el de una elfa maga que viaja después de derrotar al rey demonio?"),
            ("iBox","¿Cómo se llama la serie de una chica que se transforma en demonio y su hermano la lleva en una caja?"),
            ("iForest","¿Qué película es la de las dos hermanas y un espíritu del bosque con un paraguas?"),
            ("iVague","¿Cómo se llama una serie que vi hace tiempo?"),
            ("iClue","Recuerdo que eran dos hermanos y uno tenía el cuerpo de una armadura"),
            ("iYear","¿Cómo se llama el anime de dos hermanos alquimistas de 2003?"),
            ("iLiteral","Busca «Death Note»"),
            ("iSimilar","Algo como «Haikyuu!!»"),
            ("iTaste","¿Qué géneros me gustan?")
        ]
        let controls=["iSecond":"facts","iLiteral":"search","iSimilar":"similar","iTaste":"taste"]
        let compact:Set<String>=["iBrothers","iComet","iTypo","iEnglish","iVague","iClue","iYear"]
        for (id,question) in prompts {
            try await submit(b,id,question,controls[id] ?? "identify",shot:true,compact:compact.contains(id))
        }
    }

    static func recallJourney(_ b:Browser) async throws {
        let prompts=[
            ("cVague","hay uno de unos chicos, cómo se llama?"),
            ("cHint","Otra pista: eran estudiantes de voleibol, recuerdo a Hinata y Kageyama"),
            ("cMicrowave","Como se llama la serie del científico que envía mensajes al pasado con un microondas?"),
            ("cCharacter","¿En qué serie sale Edward Elric? No me acuerdo del nombre"),
            ("cInvented","Que anime es ese en donde hay un restaurante de ninjas en Marte y un oso relojero de lava"),
            ("cRecord","¿Cómo se llama el anime que más capítulos tiene?"),
            ("cLead","¿Cómo se llama el protagonista de Naruto?"),
            ("cHero","¿Cómo se llama la serie de un chico de pelo verde que hereda poderes de su héroe favorito?"),
            ("cYear","busco el anime de dos hermanos alquimistas de 2009"),
            ("cImpossible","¿Cómo se llama el anime del niño que viaja con su padre en un tren de madera hacia Saturno para encontrar a un dragón de cristal?"),
            ("cOffline","hay una serie de dos hermanos que son alquimistas, como se llama?"),
            ("cOfflineYear","¿Cómo se llama el anime de dos hermanos alquimistas de 2003?")
        ]
        let controls=["cRecord":"facts","cLead":"chat"]
        let compact:Set<String>=["cVague","cHint","cLead","cImpossible","cOffline"]
        for (id,question) in prompts {
            if id=="cOffline" {try await routerFlag(b,"assistantAI",false)}
            try await submit(b,id,question,controls[id] ?? "identify",shot:true,compact:compact.contains(id))
        }
    }

    static func verifyIdentification(_ b:Browser,_ id:String,turn:Obj,cards:[Obj],prior:[String],report:inout Obj) async throws {
        let route=turn["route"] as? String ?? ""
        let names=cards.compactMap{$0["title"] as? String}
        let body=(report["body"] as? String ?? "").folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"es_CO"))
        let label=report["view"] as? String
        check(!body.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,"emptyAnswer")
        check(turn["fallback"] as? Bool != true,"fallback")
        switch id {
        case "cRecord":
            try await validateFacts(b,"longest",turn:turn,names:names,report:&report)
        case "cLead":
            check(route=="chat" && names.isEmpty && turn["engine"] as? String=="apple","characterQuestion")
            let namesHero=body.range(of:#"(?:naruto\s+uzumaki|uzumaki\s+naruto|(?:es|se llama|llamado)\s+[«“"]?naruto\b|^naruto\b)"#,options:.regularExpression) != nil
            check(namesHero && !body.contains("no pude identificar"),"characterName")
        case "iSecond":
            let rows=turn["items"] as? [Obj] ?? []
            let values=rows.compactMap{$0["value"] as? Int}
            let facts=try await factsDOM(b)
            let onScreen=facts["cards"] as? [Obj] ?? []
            report["factsUI"]=facts
            report["values"]=values
            check(route=="facts" && prior.count==2 && names==[prior[1]],"priorEdition")
            check(onScreen.compactMap{$0["title"] as? String}==names && values.count==1 &&
                  onScreen.compactMap{$0["value"] as? Int}==values && onScreen.first?["loaded"] as? Bool==true,"secondCard")
        case "iLiteral":
            check(route=="search" && label=="index" && names.first?.lowercased()=="death note","literalTitle")
        case "iSimilar":
            check(route=="similar" && label=="connections" && !names.isEmpty && body.contains("haikyu"),"similarTitles")
        case "iTaste":
            check(route=="taste" && label=="taste" && body.contains("deporte") && body.contains("romance"),"tasteProfile")
        default:
            let plan=turn["plan"] as? Obj ?? [:]
            let bad=["se llama","se yama","como se llama"]
            let query=(plan["query"] as? String ?? "").lowercased()
            check(route=="identify" && !bad.contains(query) && !bad.contains{body.contains("«"+$0+"»")},"identifyRoute")
            if ["iVague","cVague","cInvented","cImpossible"].contains(id) {
                check(names.isEmpty && ["pista","recuerd","detalle","personaje","escena","trama"].contains{body.contains($0)},"askForClue")
                if mode=="recall" {
                    check(body.contains("?") && !body.contains("«") && !body.contains("naruto") && !body.contains("podria ser"),"noGuess")
                }
                return
            }
            check(turn["layout"] as? String=="search" && label=="clues" && !names.isEmpty,"identified")
            let scene=try await factsDOM(b,identification:true)
            let rendered=scene["cards"] as? [Obj] ?? []
            report["identifyUI"]=scene
            check(rendered.compactMap{$0["title"] as? String}==names && rendered.count==cards.count,"identifiedCards")
            for (row,ui) in zip(cards,rendered) {
                check(ui["visible"] as? Bool==true && ui["loaded"] as? Bool==true,"visibleCover")
                if row["source"] as? String=="index" {
                    check(ui["lookup"] as? Bool==true && ui["link"] as? Bool==false && ui["library"] as? Bool==false,"referenceOnly")
                } else {
                    check(ui["link"] as? Bool==true,"catalogLink")
                }
            }
        }
    }

    static func factsDOM(_ b:Browser,identification:Bool=false) async throws -> Obj {
        let json=try await js(b,"""
        const scene=d('.ns-answer:last-child .mk-scene.\(identification ? "mk-search":"mk-facts")')
        if(!scene)return '{}'
        const feed=d('.ns-feed'),position=feed.scrollTop
        const fields=[...scene.querySelectorAll('.ns-pick')]
        const get=(el,sel)=>el.querySelector(sel)?.textContent.trim()||''
        const images=[...scene.querySelectorAll('.ns-pick .ns-open img')]
        const initial=images.filter(img=>img.complete&&img.naturalWidth>2).length
        for(const img of images){
            if(img.complete&&img.naturalWidth>2)continue
            img.scrollIntoView({block:'center',behavior:'instant'})
            await new Promise(r=>setTimeout(r,80))
            await Promise.race([img.decode().catch(()=>{}),new Promise(r=>setTimeout(r,5500))])
        }
        feed.scrollTop=position
        const cards=fields.map(c=>{
            const img=c.querySelector('.ns-open img')
            const title=get(c,'.ns-open strong')
            const search=c.querySelector('.mk-fact-search')||[...c.querySelectorAll('button')].find(x=>x.innerText.includes('Buscar en Neko'))
            const visible=el=>el?.getBoundingClientRect().width>1&&el.getBoundingClientRect().height>1&&getComputedStyle(el).visibility==='visible'
            return {title,meta:get(c,'.ns-open small'),visible:visible(c.querySelector('.ns-open strong'))&&visible(img),
                value:+c.dataset.value,kind:c.dataset.kind,amount:get(c,'.mk-fact-value'),detail:get(c,'.ns-reason'),
                unit:get(c,'.mk-fact-unit'),poster:!!img&&(img.currentSrc||img.getAttribute('src')||'').length>0,
                loaded:!!img&&img.complete&&img.naturalWidth>2,
                lookup:!!search&&!search.disabled&&search.innerText.includes('Buscar en Neko')&&
                    (search.getAttribute('aria-label')||'').includes(title),
                library:!!c.querySelector('.ns-pick-actions button,.ns-save'),
                link:!!c.querySelector('button.ns-open,.mk-go,a[href]')}
        })
        return JSON.stringify({...scene.dataset,initial,cards,caption:get(scene,'.mk-fact-source'),
          difference:get(scene,'.mk-versus .mk-gap'),calculation:get(scene,'.mk-runtime-sum'),
          meters:[...scene.querySelectorAll('.mk-fact-stat .mk-meter>span')].map(n=>parseFloat(n.style.width)),
          stamp:get(scene,'.mk-fact-date'),leader:get(scene,'.mk-spot .mk-label'),attribute:get(scene,'.mk-attribute-value')})
        """) as? String ?? ""
        guard let data=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? Obj else {throw Problem.unexpected}
        return data
    }
    static func validatePace(_ b:Browser) async throws -> Obj {
        func questions()->[String] {
            (shelf()["conversation"] as? [Obj] ?? []).compactMap{$0["question"] as? String}
        }
        let before=questions()
        let raw=try await js(b,"""
        const answer=d('.ns-answer:last-child'),question=answer.previousElementSibling
        const count=document.querySelectorAll('.ns-answer').length
        const get=selector=>answer.querySelector('.mk-facts[data-view="pace"] '+selector)
        const wait=ms=>new Promise(r=>setTimeout(r,ms))
        const days=()=>{
          const output=get('.mk-pace-days[data-days]')
          if(!output||!output.getBoundingClientRect().height)return 0
          const n=Number(output.dataset.days)
          return output.innerText.match(/[0-9]+/g)?.includes(String(n))?n:0
        }
        const press=async(selector,expected)=>{
          const button=get('button.'+selector)
          if(!button||button.disabled||!button.getBoundingClientRect().width)return 0
          button.scrollIntoView({block:'center',behavior:'instant'})
          button.click()
          for(let i=0;i<40&&days()!==expected;i++)await wait(40)
          return days()
        }
        const snapshot=()=>({
          speed:Number(get('.mk-pace-rate')?.innerText),body:answer.querySelector('p')?.textContent||'',
          week:[...answer.querySelectorAll('.mk-pace-week .mk-day b')].map(e=>e.textContent)
        })
        const initial=days(),a=snapshot()
        const faster=await press('mk-pace-up',74),b=snapshot()
        const restored=await press('mk-pace-down',110),c=snapshot()
        const rates=[a.speed,b.speed,c.speed]
        const preview=b.body.includes('74 días')&&a.body===c.body
        const ranges=[a,b,c].every(({week,speed})=>week.length===7&&
          week.every((entry,i)=>entry===(i*speed+1)+'–'+(i+1)*speed))
        const sameTurn=d('.ns-answer:last-child')===answer&&answer.previousElementSibling===question&&
          document.querySelectorAll('.ns-answer').length===count&&!d('.ns-wait')
        return JSON.stringify({days:[initial,faster,restored],sameTurn,rates,preview,ranges})
        """) as? String ?? ""
        guard var result=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Obj else {throw Problem.unexpected}
        let sameQuestions = !before.isEmpty && before==questions()
        result["sameQuestions"]=sameQuestions
        check(result["days"] as? [Int]==[110,74,110],"paceCalculation")
        check(result["rates"] as? [Int]==[2,3,2] && result["preview"] as? Bool==true,"pacePreview")
        check(result["ranges"] as? Bool==true,"paceWeek")
        check(result["sameTurn"] as? Bool==true && sameQuestions,"paceWithoutQuery")
        return result
    }
    static func validateFacts(_ b:Browser,_ id:String,turn:Obj,names:[String],report:inout Obj) async throws {
        let body=report["body"] as? String ?? ""
        let text=body.folding(options:[.caseInsensitive,.diacriticInsensitive],locale:Locale(identifier:"es_CO"))
        check(!text.contains("en tu perfil destacan") && !text.contains("por tu interes"),"noProfileFiller")
        check(turn["route"] as? String==(id=="referenceSave" ? "save":"facts") && turn["layout"] as? String=="facts","factsRoute")
        if id=="timeMeaning" {
            check((turn["engine"] as? String=="apple")==((Companion.status)=="available"),"interpretation")
        } else {
            check(turn["engine"] as? String=="catalog","factsEngine")
        }
        check(turn["fallback"] as? Bool != true,"factsFallback")
        let dom=try await factsDOM(b)
        let rows=turn["items"] as? [Obj] ?? []
        if id=="costLimit" {
            check(rows.isEmpty&&turn["facts"]==nil&&dom.isEmpty,"noInventedBudget")
            check(["presupuesto","costo","coste","produccion"].contains{text.contains($0)},"scopeLimit")
            return
        }
        let facts=turn["facts"] as? Obj ?? [:]
        let metric=facts["metric"] as? String ?? ""
        let kind=facts["mode"] as? String ?? ""
        let direction=facts["direction"] as? String ?? ""
        let source=facts["source"] as? String ?? ""
        let date=facts["date"] as? String ?? ""
        let checked=facts["checked"] as? Int ?? 0
        let values=rows.compactMap{$0["value"] as? Int}
        let cards=dom["cards"] as? [Obj] ?? []
        report["facts"]=facts
        report["factsUI"]=dom
        report["factsData"]=rows.map{$0.filter{["episodes","minutes","status","year","value","multiSegment","studio"].contains($0.key)}}
        report["values"]=values
        let expectedMetric=["oldest":"year","narutoYear":"year","frierenStudio":"year","longMovie":"minutes","frierenLength":"minutes","narutoLength":"minutes","totalNaruto":"totalMinutes","timeMeaning":"totalMinutes"][id] ?? "episodes"
        let rankings=["longest","repeatLongest","world","moreThanNaruto","fantasy","oldest","longMovie","timeMeaning"]
        let duels=["episodePair","lessPair","directPair","mixedPair"]
        let expectedMode=rankings.contains(id) ? "rank" : (duels.contains(id)||id=="episodeTriple") ? "compare":"lookup"
        let view=rankings.contains(id) ? "ranking" : duels.contains(id) ? "duel" :
          ["episodeTriple":"comparison","twoADay":"pace","totalNaruto":"runtime","narutoYear":"calendar"][id] ?? "profile"
        check(dom["view"] as? String==view,"factView")
        if view=="duel" || view=="comparison" {
            let bars=dom["meters"] as? [Double] ?? []
            let gap=dom["difference"] as? String ?? ""
            if id=="mixedPair" {
                check(bars.isEmpty && gap.isEmpty,"differentUnits")
            } else if let maximum=values.max(),maximum>0 {
                check(bars.count==values.count && zip(bars,values).allSatisfy{
                    abs($0.0-100.0*Double($0.1)/Double(maximum))<0.01
                },"relativeLengths")
                if view=="duel" {check(gap.contains("192 episodios"),"displayDifference")}
            }
        }
        check(kind==expectedMode&&metric==expectedMetric,"factOperation")
        check(dom["mode"] as? String==kind&&dom["metric"] as? String==metric&&dom["direction"] as? String==direction,"presentedOperation")
        check(source=="Índice Neko"&&dom["source"] as? String==source&&(dom["caption"] as? String ?? "").contains(source),"indexName")
        check(date.range(of:#"^\d{4}-\d{2}-\d{2}$"#,options:.regularExpression) != nil && dom["date"] as? String==date && !(dom["stamp"] as? String ?? "").isEmpty,"indexDate")
        check(dom["checked"] as? String==String(checked),"coverage")
        check(!names.isEmpty && names.count==values.count && names.count==cards.count && values.allSatisfy{$0>0},"allValues")
        if expectedMode=="rank" {
            check(!(dom["leader"] as? String ?? "").isEmpty,"featuredCard")
            check(direction==(id=="oldest" ? "asc":"desc") && values.count>=2 && checked>=values.count,"rankingScope")
            check(facts["format"] as? String==(id=="longMovie" ? "movie":"series"),"format")
        }
        if expectedMode=="lookup" {check(values.count==1,"oneTitle")}
        check(values==(direction=="desc" ? values.sorted(by:>):values.sorted()),"ordered")
        for (i,pair) in zip(rows,cards).enumerated() {
            let (row,card)=pair
            let item=row["item"] as? Obj ?? [:]
            let value=row["value"] as? Int ?? 0
            let minutes=row["minutes"] as? Int ?? 0
            let episodes=row["episodes"] as? Int ?? 0
            let year=row["year"] as? Int ?? 0
            let amount=card["amount"] as? String ?? ""
            let unit=card["unit"] as? String ?? ""
            let index=item["source"] as? String=="index"
            let prefix="row"+String(i)+"."
            let multi=row["multiSegment"] as? Bool==true
            if multi {
                let detail=(card["detail"] as? String ?? "").lowercased()
                check(detail.contains("emisi") && !detail.contains("episodio"),prefix+"segments")
            }
            check(card["title"] as? String==item["title"] as? String && card["value"] as? Int==value,"\(prefix)cardIdentity")
            check(card["kind"] as? String==(index ? "index":"local"),prefix+"sourceType")
            check(card["poster"] as? Bool==true,prefix+"art")
            check(card["loaded"] as? Bool==true,prefix+"decoded")
            if index {
                check(card["lookup"] as? Bool==true && card["library"] as? Bool==false && card["link"] as? Bool==false,prefix+"referenceOnly")
            } else {
                check(card["lookup"] as? Bool==false && card["library"] as? Bool==true && card["link"] as? Bool==true,prefix+"catalog")
            }
            if metric=="totalMinutes" {
                let label=[value>=60 ? "\(value/60) h":"",value%60>0 ? "\(value%60) min":""].filter{!$0.isEmpty}.joined(separator:" ")
                check(value==episodes*minutes && amount==label&&unit=="en total",prefix+"workload")
            } else {
                let expected=["minutes":minutes,"episodes":episodes,"year":year][metric] ?? -1
                let display=Int(String(amount.filter{$0.isNumber}))
                let episodes=multi ? (value==1 ? "emisión":"emisiones"):(value==1 ? "episodio":"episodios")
                let expectedUnit=metric=="year" ? "estreno":metric=="minutes" ? (id=="longMovie" ? "min":"min por episodio"):episodes
                check(value==expected&&display==value&&unit==expectedUnit,prefix+"measure")
            }
        }
        switch id {
        case "longest","repeatLongest":
            check(names.first=="Sazae-san" && text.contains("sazae") && (text.contains("episodio") || text.contains("capitulo")),"answerRecord")
            check(text.contains("emisiones") && text.contains("segmentos") && rows.first?["multiSegment"] as? Bool==true,"qualifiedCount")
            if let v=values.first {check(body.filter{$0.isNumber}.contains(String(v)),"recordInAnswer")}
        case "world":
            check(names.first=="Lan Mao" && text.contains("lan mao"),"origins")
        case "narutoCount","twoADay","totalNaruto","narutoYear","verifyCount":
            check(names==["Naruto"] && rows.first?["episodes"] as? Int==220,"naruto")
            if id=="verifyCount" {check(text.hasPrefix("si,") && text.contains("220") && values==[220],"verifiedValue")}
            if id=="twoADay" {
                check(text.contains("110") && text.contains("dia"),"days")
                report["pace"]=try await validatePace(b)
            }
            if id=="narutoYear" {check(values==[2002] && text.contains("2002"),"premiere")}
            if id=="totalNaruto" {
                let formula=dom["calculation"] as? String ?? ""
                check(formula.contains("220 episodios") && formula.contains("23 min") && formula.contains("×"),"formula")
            }
        case "moreThanNaruto":
            check(text.contains("naruto") && text.contains("220") && !names.contains("Naruto"),"relativeReference")
            check(!values.isEmpty && values.allSatisfy{$0>220},"strictlyMore")
        case "frierenStudio":
            let label=(dom["attribute"] as? String ?? "").lowercased()
            check(names==["Sousou no Frieren"] && values==[2023] && label.contains("madhouse") && text.contains("madhouse"),"studio")
        case "frierenLength":
            check(names==["Sousou no Frieren"] && values==[24] && text.contains("24 min") && text.contains("episodio"),"episodeLength")
        case "narutoLength":
            check(names==["Naruto"] && values==[23] && text.contains("23 min") && text.contains("episodio"),"retainedMetric")
        case "frierenCount","firstSeason":
            check(names==["Sousou no Frieren"]&&values==[28],"frieren")
        case "secondSeason":
            check(names.first?.contains("Frieren")==true&&names.first?.contains("2nd Season")==true&&values==[10],"secondSeason")
        case "episodePair","directPair","lessPair":
            let fewer=id=="lessPair"
            check(names==(fewer ? ["Sousou no Frieren","Naruto"]:["Naruto","Sousou no Frieren"]) && values==(fewer ? [28,220]:[220,28]),"episodePair")
            check(text.contains("naruto") && text.contains("frieren") && text.contains("192") && text.contains(fewer ? "menos":"mas"),"difference")
        case "episodeTriple":
            check(names==["Naruto","Death Note","Sousou no Frieren"] && values==[220,37,28],"episodeTriple")
        case "mixedPair":
            check(names==["Sazae-san","Naruto"] && cards.compactMap{$0["kind"] as? String}==["index","local"],"mixedReferences")
            check(text.contains("emisiones") && text.contains("220 episodios") && text.contains("historias"),"mixedMeasures")
        case "fantasy":
            check(rows.allSatisfy{(($0["item"] as? Obj)?["genres"] as? [String])?.contains("Fantasía")==true},"fantasyFilter")
        default:break
        }
    }
    static func factsJourney(_ b:Browser) async throws {
        let literal="cual es la serie que mas capitulos tiene?"
        let first=try await submit(b,"longest",literal,"facts",shot:true,compact:true)
        stage="reopenFacts"
        let before=try await factsDOM(b)
        try await js(b,"nekoCommand('back')")
        try await until(b,"!d('.ns-studio')",4)
        try await js(b,"nekoCommand('mika')")
        try await until(b,"d('.ns-studio .ns-form input')",5)
        let after=try await factsDOM(b)
        let keep=["mode","metric","date","source","checked","direction","view"]
        let retained=keep.allSatisfy{before[$0] as? String==after[$0] as? String} &&
            (before["cards"] as? NSArray)?.isEqual(after["cards"])==true
        check(retained,"restoreFacts")
        emit(["check":"restore_facts","ok":retained])
        let second=try await submit(b,"nextResult","¿Y la segunda?","facts",shot:true)
        let originalNames=first["titles"] as? [String] ?? []
        let originalValues=first["values"] as? [Int] ?? []
        let same=originalNames.count>1&&originalValues.count>1&&second["titles"] as? [String]==[originalNames[1]]&&second["values"] as? [Int]==[originalValues[1]]
        check(same,"secondRank")
        emit(["check":"second_rank","ok":same])
        try await submit(b,"repeatLongest",literal,"facts")
        try await submit(b,"world","¿Y contando todos los orígenes?","facts",shot:true)
        try await submit(b,"narutoCount","¿Cuántos episodios tiene Naruto?","facts",shot:true)
        try await submit(b,"twoADay","¿Y si veo 2 capítulos al día?","facts",shot:true,compact:true)
        try await submit(b,"verifyCount","¿Es verdad que Naruto tiene 220 episodios?","facts",shot:true)
        try await submit(b,"moreThanNaruto","¿Qué series tienen más episodios que esa?","facts",shot:true)
        try await submit(b,"frierenCount","¿Cuántos capítulos tiene Frieren?","facts",shot:true)
        try await submit(b,"frierenLength","¿Cuánto dura cada episodio de Frieren?","facts",shot:true)
        try await submit(b,"narutoLength","¿Y para Naruto?","facts",shot:true)
        try await submit(b,"episodePair","Compara los episodios de Naruto y Frieren","facts",shot:true,compact:true)
        try await submit(b,"lessPair","¿Cuál de las dos tiene menos episodios?","facts",shot:true)
        try await submit(b,"directPair","¿Cuál tiene más capítulos, Naruto o Frieren?","facts",shot:true)
        try await submit(b,"episodeTriple","Compara los episodios de «Naruto», «Frieren» y «Death Note»","facts",shot:true,compact:true)
        try await submit(b,"totalNaruto","¿Cuánto tardaría en ver Naruto completo?","facts",shot:true,compact:true)
        try await submit(b,"narutoYear","¿Cuándo se estrenó Naruto?","facts",shot:true,compact:true)
        try await submit(b,"frierenStudio","¿Qué estudio animó Frieren?","facts",shot:true,compact:true)
        try await submit(b,"fantasy","¿Cuál es la serie de fantasía con más capítulos?","facts",shot:true)
        try await submit(b,"oldest","¿Cuál es la serie más antigua?","facts",shot:true)
        try await submit(b,"longMovie","¿Cuál es la película más larga?","facts",shot:true)
        try await submit(b,"timeMeaning","¿Qué anime me tendría ocupado más horas si lo viera de principio a fin?","facts",shot:true,compact:true)
        try await submit(b,"mixedPair","¿Cuál tiene más capítulos, Sazae-san o Naruto?","facts",shot:true)
        try await submit(b,"referenceSave","Guarda la primera en mi lista","facts",shot:true)
        try await submit(b,"referenceSearch","Busca «Sazae-san»","search",shot:true,followButton:"Buscar en Neko")
        try await submit(b,"frierenTitles","Busca Sousou no Frieren","search",shot:true,compact:true)
        try await submit(b,"firstSeason","¿Cuántos episodios tiene la primera?","facts",shot:true)
        try await submit(b,"frierenRefresh","Busca Sousou no Frieren","search")
        try await submit(b,"secondSeason","¿Cuántos capítulos tiene la segunda?","facts",shot:true)
        try await submit(b,"costLimit","¿Cuánto costó producir cada episodio de Frieren?","facts",shot:true)
    }

    static func scoresDOM(_ b:Browser) async throws -> Obj {
        let data=try await js(b,"""
        const root=d('.ns-answer:last-child')
        const panel=root?.querySelector('.mk-ratings')
        const ref=panel?.querySelector('.mk-reference')
        const value=node=>node?.querySelector('.mk-rating-value')?.textContent?.trim()||''
        const cards=[...(panel?.querySelectorAll('.ns-pick')||[])]
        return JSON.stringify({
            source:panel?.dataset.source||'',mode:panel?.dataset.mode||'',scope:panel?.dataset.scope||'',
            preferences:[...root.querySelectorAll('.mk-preference')].filter(n=>
              n.getBoundingClientRect().height>0&&getComputedStyle(n).visibility!=='hidden'&&
              n.innerText.trim().toLocaleLowerCase('es')===n.dataset.genre?.toLocaleLowerCase('es')).map(n=>n.dataset.genre),
            attribution:panel?.querySelector('.mk-rating-source')?.innerText||'',
            date:panel?.querySelector('.mk-rating-date')?.innerText||'',
            mark:ref?.querySelector('[data-score]')?.dataset.score||'',label:value(ref),
            reference:ref?.querySelector('.mk-reference-title')?.textContent||'',
            deltas:cards.map(node=>node.querySelector('.mk-delta')?.textContent||''),
            ties:cards.map(node=>node.querySelector('.mk-tie')?.textContent||''),
            scores:cards.map(node=>node.dataset.score||''),labels:cards.map(value),
            names:cards.map(node=>node.querySelector('.ns-open strong')?.textContent||'')
        })
        """) as? String ?? ""
        guard let obj=try JSONSerialization.jsonObject(with:Data(data.utf8)) as? Obj else {throw Problem.unexpected}
        return obj
    }

    // Match saved turn sources with controls opened in WebKit.
    static func sourceDOM(_ b:Browser,_ expanded:Bool) async throws -> [Obj] {
        let raw=try await js(b,"""
        const root=d('.ns-answer:last-child .mk-ratings')
        if(!root)return '[]'
        const cards=[...root.querySelectorAll('.mk-reference,.ns-pick')]
        const get=(node,sel)=>node.querySelector(sel)?.textContent.trim()||''
        for(const card of cards){
            const detail=card.querySelector('.mk-sources')
            if(detail&&detail.open!==\(expanded))card.querySelector('.mk-sources-toggle')?.click()
        }
        await new Promise(r=>setTimeout(r,100))
        return JSON.stringify(cards.map(c=>{
            const details=c.querySelector('.mk-sources')
            const cover=c.querySelector('.ns-open img')
            const rows=[...c.querySelectorAll('.mk-source-row')]
            return {
                reference:c.classList.contains('mk-reference'),
                title:get(c,'.mk-reference-title')||get(c,'.ns-open strong'),
                poster:!!cover&&!!(cover.currentSrc||cover.getAttribute('src'))&&cover.getBoundingClientRect().height>0,
                loaded:!!cover&&cover.complete&&cover.naturalWidth>2,
                expanded:!!details?.open,
                panel:get(c,'.mk-review-panel'),affinity:get(c,'.mk-affinity'),
                sample:get(c,'.mk-sample-caption'),median:get(c,'.mk-sample-median'),spread:get(c,'.mk-sample-spread'),
                topics:[...c.querySelectorAll('.mk-sample-topic')].map(n=>({name:n.dataset.name,count:Number(n.dataset.count),text:n.innerText})),
                sources:rows.map(s=>({
                    key:s.dataset.key||'',used:s.dataset.used||'',text:s.innerText,
                    score:get(s,'.mk-source-value'),votes:get(s,'.mk-source-votes'),
                    visible:s.getBoundingClientRect().height>0&&getComputedStyle(s).visibility!=='hidden'
                }))
            }
        }))
        """) as? String ?? ""
        guard let value=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [Obj] else {throw Problem.unexpected}
        return value
    }

    static func validateSources(_ b:Browser,_ id:String,kind:String,source:String,reference:Obj?,rows:[Obj],report:inout Obj) async throws {
        var cards=rows
        if let reference,["higher","tied"].contains(kind) {cards.insert(reference,at:0)}
        if ["higher","reviews","compareScores"].contains(id) {
            // Covers in the first block are inside the viewport.
            // Offscreen covers in long lists remain lazy-loaded.
            _=try await js(b,"""
            const covers=[...document.querySelectorAll('.ns-answer:last-child .mk-ratings .ns-open img')]
            const pending=covers.slice(0,\(id=="compareScores" ? 2 : 1)).map(img=>img.decode())
            await Promise.race([Promise.allSettled(pending),new Promise(r=>setTimeout(r,1800))])
            return true
            """)
        }
        let display=try await sourceDOM(b,true)
        if ["higher","reviews","compareScores"].contains(id) {
            check(display.prefix(id=="compareScores" ? 2:1).allSatisfy{$0["loaded"] as? Bool==true},"decodedCover")
        }
        report["sourceDetails"]=display
        let initiallyLoaded=display.filter{$0["loaded"] as? Bool==true}.count
        var finalLoaded=initiallyLoaded
        if initiallyLoaded<display.count {
            // Scroll as a user would. Turn timing
            // ends before image checks begin.
            finalLoaded=try await js(b,"""
            const feed=d('.ns-feed'),position=feed.scrollTop
            const cards=[...document.querySelectorAll('.ns-answer:last-child .mk-ratings .ns-open img')]
            for(const img of cards){
                if(img.complete&&img.naturalWidth>2)continue
                img.scrollIntoView({block:'center',behavior:'instant'})
                await new Promise(r=>setTimeout(r,75))
                await Promise.race([img.decode().catch(()=>{}),new Promise(r=>setTimeout(r,1600))])
            }
            feed.scrollTop=position
            return cards.filter(img=>img.complete&&img.naturalWidth>2).length
            """) as? Int ?? -1
        }
        report["decodedAfterScroll"]=finalLoaded
        check(finalLoaded==display.count,"lazyCovers")
        check(!cards.isEmpty && display.count==cards.count,"receptionCards")
        var basis=[Set<String>]()
        var signals=0
        var evidence=[[Obj]]()
        for (i,couple) in zip(cards,display).enumerated() {
            let (data,shown)=couple
            let prefix="card\(i)."
            let item=data["item"] as? Obj
            let title=item?["title"] as? String
            let isRef=i==0 && ["higher","tied"].contains(kind)
            check(title != nil && title==shown["title"] as? String && shown["reference"] as? Bool==isRef,prefix+"identity")
            check(shown["poster"] as? Bool==true,prefix+"poster")
            let scores=data["sources"] as? [Obj] ?? []
            let visible=shown["sources"] as? [Obj] ?? []
            evidence.append(scores)
            let keys=scores.compactMap{$0["key"] as? String}
            let rowsShown=visible.compactMap{$0["key"] as? String}
            check(!keys.isEmpty && Set(keys).count==scores.count,prefix+"distinctSources")
            check(visible.count==scores.count && Set(keys)==Set(rowsShown),prefix+"sourceList")
            check(shown["expanded"] as? Bool==true,prefix+"expand")
            var values=[Double]()
            var included=Set<String>()
            for row in scores {
                guard let key=row["key"] as? String,let label=row["label"] as? String,
                      let used=row["used"] as? Bool,let value=row["value"] as? Double,
                      let dom=visible.first(where:{$0["key"] as? String==key}) else {
                    check(false,prefix+"missingSource")
                    continue
                }
                check((0.01...10).contains(value),prefix+key+".scale")
                check(dom["visible"] as? Bool==true && (dom["text"] as? String ?? "").localizedCaseInsensitiveContains(label),prefix+key+".label")
                check(dom["used"] as? String==String(used),prefix+key+".included")
                let formatted=(dom["score"] as? String ?? "").replacingOccurrences(of:",",with:".")
                let numeric=Double(formatted.prefix(while:{$0.isNumber || $0=="."}))
                check(numeric.map{abs($0-value)<0.0051}==true,prefix+key+".value")
                if let votes=row["votes"] as? Int,votes>0 {
                    let text=dom["votes"] as? String ?? ""
                    check(Int(text.filter{$0.isNumber})==votes,prefix+key+".votes")
                }
                if used {
                    let explicitSeries=key=="imdb" && id=="imdbNaruto" && kind=="score"
                    check(row["reference"] as? Bool != true || explicitSeries,prefix+key+".scope")
                    values.append(value)
                    included.insert(key)
                }
            }
            basis.append(included)
            if let score=data["score"] as? Double,!values.isEmpty {
                let mean=values.reduce(0,+)/Double(values.count)
                check(abs(mean-score)<0.0051,prefix+"mean")
            } else {check(false,prefix+"noContributingSources")}
            if let panel=data["panel"] as? Obj {
                let median=panel["median"] as? Double ?? -1
                let count=panel["count"] as? Int ?? 0
                let spread=panel["spread"] as? Double ?? -1
                check((0...10).contains(median) && (0...10).contains(spread) && count>=3,prefix+"sample")
                check(!(shown["panel"] as? String ?? "").isEmpty,prefix+"sampleVisible")
            }
            if kind=="reviews" {
                let sample=data["reviewSample"] as? Obj ?? reference?["reviewSample"] as? Obj
                if let sample {
                    report["reviewSample"]=sample
                    let n=sample["count"] as? Int ?? 0
                    let caption=shown["sample"] as? String ?? ""
                    check(sample["source"] as? String=="MyAnimeList" && caption.contains("MyAnimeList"),prefix+"reviewSource")
                    check(n>0 && Int(caption.filter{$0.isNumber})==n,prefix+"reviewCount")
                    for field in ["median","spread"] where field=="median" || n>1 {
                        let text=(shown[field] as? String ?? "").replacingOccurrences(of:",",with:".")
                        let visible=Double(text.drop(while:{!$0.isNumber}).prefix(while:{$0.isNumber || $0=="."})) ?? -2
                        let actual=sample[field] as? Double ?? -1
                        check((0...10).contains(actual) && abs(actual-visible)<0.0051,prefix+field)
                    }
                    let topics=sample["topics"] as? [Obj] ?? []
                    let labels=shown["topics"] as? [Obj] ?? []
                    let all=topics.compactMap{$0["count"] as? Int}.sorted(by:>)
                    check(Array(all.prefix(3))==labels.compactMap{$0["count"] as? Int},prefix+"topicOrder")
                    for tag in labels {
                        let name=tag["name"] as? String ?? ""
                        let count=tag["count"] as? Int ?? -1
                        check(!name.isEmpty && count>0 && count<=n && topics.contains{
                            $0["name"] as? String==name && $0["count"] as? Int==count
                        },prefix+"topicCount")
                        check((tag["text"] as? String ?? "").contains(name),prefix+"topicLabel")
                    }
                } else {
                    check((shown["sample"] as? String ?? "").isEmpty,prefix+"noFakeSample")
                }
            }
            if let signal=data["affinity"] as? String,!signal.isEmpty {
                signals+=1
                check((shown["affinity"] as? String ?? "").contains(signal),prefix+"affinityVisible")
            }
        }
        report["sources"]=evidence
        report["basis"]=basis.map{$0.sorted()}
        if ["higher","compare","tied","top"].contains(kind) {
            check(basis.allSatisfy{$0==basis.first},"sameBasis")
        }
        if ["higher","compareScores","reviews"].contains(id) {
            check(source=="Nota Neko" && (basis.first?.count ?? 0)>=2,"combined")
        }
        if kind=="affinity" {check(signals>0,"evidenceOfTaste")}
        if let requested=["malFrieren":"mal","aniFollow":"ani","imdbNaruto":"imdb"][id] {
            check(basis==[Set([requested])],"specificSource")
        }
        layout(try await inspect(b))
        if ["higher","reviews","filmScore"].contains(id) {
            try await capture(b,id+"Sources",false)
            if id=="reviews" {
                try await capture(b,id+"Sources",true)
                if report["reviewSample"] != nil {
                    try await capture(b,id+"Sample",false)
                    try await capture(b,id+"Sample",true)
                }
            }
        }
        let restored=try await sourceDOM(b,false)
        check(restored.allSatisfy{$0["expanded"] as? Bool==false},"collapse")
        if ["score","reviews"].contains(kind) { _=try await sourceDOM(b,true) }
    }

    static let profileRankingIDs:Set<String>=["rRatings","profileGenres","profileMovies","profileMAL","profileAfterList","profileAfterChoice","profileUnseen"]
    static let profileQuestion="cual es la serie mejor calificada de los generos que me gusta?"

    static func validateProfileRanking(_ id:String,turn:Obj,report:inout Obj,dom:Obj,rows:[Obj],
                                       ratings:Obj,names:[String],points:[Double],body:String) {
        let plan=turn["plan"] as? Obj ?? [:]
        let expected=Set(id=="rRatings" ? ["Romance","Deportes"]:["Acción","Fantasía","Aventura"])
        let genres=plan["profileGenres"] as? [String] ?? []
        let labels=dom["preferences"] as? [String] ?? []
        let movies=["profileMovies","profileMAL"].contains(id)
        let provider=id=="profileMAL" ? "mal":""
        let basis=report["basis"] as? [[String]] ?? []
        check(Set(genres)==expected && genres.count==expected.count && ratings["byGenre"] as? Bool==true,"profileFilter")
        check(plan["format"] as? String==(movies ? "movie":"series"),"profileFormat")
        check(plan["provider"] as? String==provider,"profileProvider")
        check((plan["query"] as? String ?? "").isEmpty && turn["ratingTarget"] as? Obj==nil &&
              ratings["reference"] as? Obj==nil && (dom["reference"] as? String ?? "").isEmpty,"notTitleSearch")
        check(!body.localizedCaseInsensitiveContains("edición con certeza") &&
              !body.localizedCaseInsensitiveContains("busca el título"),"noEditionPrompt")
        check(dom["scope"] as? String=="profile" && labels.count==expected.count && Set(labels)==expected,"visiblePreferences")
        let matches=rows.map { row in
            let raw=(row["item"] as? Obj)?["genres"] as? [String] ?? []
            return expected.intersection(raw).sorted()
        }
        report["genreMatches"]=matches
        check(!matches.isEmpty && matches.allSatisfy{!$0.isEmpty},"eachMatches")
        if id=="profileUnseen" {
            check(plan["unseen"] as? Bool==true && !names.contains("Sousou no Frieren") && body.contains("historial"),"excludeViewed")
        } else {
            check(matches.contains{!$0.isEmpty && $0.count<expected.count},"partialMatch")
        }
        check(!points.isEmpty && points==points.sorted(by:>),"publicOrder")
        if let first=names.first,let score=points.first {
            let normalized=body.replacingOccurrences(of:",",with:".")
            let scores=normalized.matches(of:#/\b[0-9]+(?:\.[0-9]+)?\b/#).compactMap{Double($0.output)}
            check(body.localizedCaseInsensitiveContains(first) && scores.contains(score),"winnerInAnswer")
        } else {check(false,"winnerMissing")}
        if id=="profileMAL" {
            check(!basis.isEmpty && basis.allSatisfy{$0==["mal"]} && ratings["source"] as? String=="MyAnimeList","profileMyAnimeList")
        }
    }

    static func validateScores(_ b:Browser,_ id:String,turn:Obj,names:[String],report:inout Obj) async throws {
        let ratings=turn["ratings"] as? Obj ?? [:]
        let reference=ratings["reference"] as? Obj
        let title=reference?["title"] as? String ?? ""
        let anchor=reference?["score"] as? Double
        let source=ratings["source"] as? String ?? ""
        let kind=ratings["mode"] as? String ?? ""
        let rows=turn["items"] as? [Obj] ?? []
        let points=rows.compactMap{$0["score"] as? Double}
        let dom=try await scoresDOM(b)
        let body=report["body"] as? String ?? ""
        report["ratings"]=ratings
        report["scores"]=points
        report["ratingsUI"]=dom
        check(turn["route"] as? String=="ratings" && turn["layout"] as? String=="ratings","routeScores")
        if id=="lens" {
            let lens=turn["lens"] as? String ?? ""
            report["lens"]=lens
            let available=Companion.status=="available"
            let generated=turn["engine"] as? String=="apple"
            check(generated==available && turn["ai"] as? Bool==generated,"localAnalysis")
            check(["fantasía","aventura"].contains{body.localizedCaseInsensitiveContains($0)},"specificPreference")
            if generated {
                check(!lens.isEmpty && body.contains(lens) && turn["fallback"] as? Bool != true,"visibleAnalysis")
            } else {
                check(lens.isEmpty && turn["engine"] as? String=="catalog","offlineAnalysis")
            }
        } else {
            check(turn["engine"] as? String=="catalog" && turn["fallback"] as? Bool != true,"ratingsEngine")
        }
        check((turn["steps"] as? [String] ?? []).contains("scores"),"scoresStep")
        check(!body.localizedCaseInsensitiveContains("En tu perfil destacan"),"genericProfile")
        if id=="profileEmpty" {
            let plan=turn["plan"] as? Obj ?? [:]
            check((plan["profileGenres"] as? [String] ?? []).isEmpty && reference==nil && rows.isEmpty,"emptyPreferences")
            check((report["scene"] as? String ?? "").isEmpty && (report["cards"] as? Int)==0,"noInventedRanking")
            check(["género","preferencias","gustos"].contains{body.localizedCaseInsensitiveContains($0)} &&
                  !body.localizedCaseInsensitiveContains("edición"),"requestGenres")
            return
        }
        if ["noneYet","ambiguous","disabled"].contains(id) {
            check(rows.isEmpty && reference==nil,"noInference")
            check(report["scene"] as? String=="","noPanel")
            if id=="disabled" {
                check(body.localizedCaseInsensitiveContains("Valoraciones en internet"),"disabledHint")
            } else {
                check(["título","opción","dime","nombre","cuál","primera","serie","primero"].contains{body.localizedCaseInsensitiveContains($0)},"clarification")
            }
            return
        }
        if id=="imdbNaruto" && ratings.isEmpty {
            check(names.isEmpty && (turn["plan"] as? Obj)?["provider"] as? String=="imdb","imdbOnly")
            check(body.localizedCaseInsensitiveContains("IMDb"),"imdbReason")
            report["unavailable"]="IMDb"
            return
        }
        let expectedMode=profileRankingIDs.contains(id) ? "top" : ["rScore":"score","calculation":"score","profileMean":"score","genreReply":"top","personalTop":"top","namedPair":"compare","pairMAL":"compare","malFrieren":"score","aniFollow":"score","imdbNaruto":"score","filmScore":"score",
                          "reviews":"reviews","lens":"reviews","tasteOrder":"affinity","compareScores":"compare","secondScore":"score","bestMovies":"top","bestSeries":"top","ties":"tied"][id] ?? "higher"
        check(kind==expectedMode,"kind")
        let views=["score":"score","reviews":"reviews","compare":"scores","top":"leaderboard",
                   "tied":"ties","higher":"benchmark","affinity":"affinity"]
        check(report["view"] as? String==views[expectedMode],"ratingView")
        check((report["scene"] as? String ?? "").contains("mk-ratings") && dom["mode"] as? String==kind,"scorePanel")
        let caption=dom["attribution"] as? String ?? ""
        check(!source.isEmpty && dom["source"] as? String==source && caption.localizedCaseInsensitiveContains(source),"attribution")
        if (ratings["fetchedAt"] as? Int ?? 0)>0 {
            check(!(dom["date"] as? String ?? "").isEmpty,"date")
        }
        check(names==dom["names"] as? [String],"cardOrder")
        check(ratings["scale"] as? Int==10 && points.count==names.count && points.allSatisfy{$0>0 && $0<=10},"scale")
        let expected=dom["scores"] as? [String] ?? []
        let labels=dom["labels"] as? [String] ?? []
        func close(_ text:String,_ score:Double)->Bool {
            guard let n=Double(text.replacingOccurrences(of:",",with:".")) else {return false}
            return abs(n-score)<0.0001
        }
        check(expected.count==points.count && labels.count==points.count && zip(expected,points).allSatisfy{close($0,$1)} &&
               zip(labels,points).allSatisfy{close($0,$1)},"visibleScore")
        if ["higher","tied","score","reviews"].contains(kind) {
            check(anchor != nil && !title.isEmpty,"reference")
            if let anchor {
                if ["score","reviews"].contains(kind) {
                    check(names==[title] && points==[anchor] && dom["reference"] as? String=="","oneScore")
                } else {
                    check(anchor>0 && anchor<=10 && close(dom["mark"] as? String ?? "",anchor) &&
                        close(dom["label"] as? String ?? "",anchor),"anchorScore")
                    check(dom["reference"] as? String==title,"anchorTitle")
                    check(!names.contains(title),"excludeReference")
                    if kind=="higher" {
                        check(points.allSatisfy{$0>anchor},"strictlyHigher")
                        let deltas=dom["deltas"] as? [String] ?? []
                        check(deltas.count==points.count && zip(deltas,points).allSatisfy{$0.hasPrefix("+") && close($0,$1-anchor)},"difference")
                    } else {
                        check(points.allSatisfy{$0==anchor},"equalScores")
                        check(dom["ties"] as? [String]==Array(repeating:"Empate",count:points.count),"tieLabels")
                    }
                }
            }
        }
        if ["higher","tied","top"].contains(kind) {
            check(points==points.sorted(by:>),"descending")
            let cards=rows.compactMap{$0["item"] as? Obj}
            let movies=["bestMovies","profileMovies","profileMAL"].contains(id)
            let hit=try await js(b,"""
            const cards=\(String(decoding:try JSONSerialization.data(withJSONObject:cards),as:UTF8.self))
            return cards.every(item=>NekoTaste.format(item)==='\(movies ? "movie":"series")')
            """) as? Bool
            check(hit==true,"format")
        }
        try await validateSources(b,id,kind:kind,source:source,reference:reference,rows:rows,report:&report)
        if profileRankingIDs.contains(id) {
            validateProfileRanking(id,turn:turn,report:&report,dom:dom,rows:rows,ratings:ratings,names:names,points:points,body:body)
        }
        switch id {
        case "calculation":
            check(title=="Sousou no Frieren" && body.localizedCaseInsensitiveContains("media"),"explainMean")
            let used=(reference?["sources"] as? [Obj] ?? []).filter{$0["used"] as? Bool==true}
            let labels=used.compactMap{$0["label"] as? String}
            check(labels.count>=2 && labels.allSatisfy{body.localizedCaseInsensitiveContains($0)},"sourcesInText")
        case "genreReply":
            let answered=(turn["plan"] as? Obj)?["genres"] as? [String]
            let cards=rows.compactMap{$0["item"] as? Obj}
            check(answered==["Fantasía"] && !cards.isEmpty && cards.allSatisfy{
                ($0["genres"] as? [String] ?? []).contains("Fantasía")
            },"genreReplyFilter")
            check((shelf()["genres"] as? [String] ?? []).isEmpty && ratings["byGenre"] as? Bool != true,"temporaryGenre")
        case "personalTop":
            let cards=rows.compactMap{$0["item"] as? Obj}
            check(!cards.isEmpty && ratings["personal"] as? Bool==true,"personalRanking")
            check(cards.allSatisfy{($0["genres"] as? [String] ?? []).contains("Fantasía")},"fantasyOnly")
            check(rows.contains{!($0["affinity"] as? String ?? "").isEmpty},"profileReason")
        case "malFrieren","aniFollow","reviews","lens":
            check(title=="Sousou no Frieren","namedSeason")
        case "imdbNaruto":
            check(title=="Naruto","namedSeries")
        case "namedPair","pairMAL":
            check(Set(names)==Set(["Naruto","Sousou no Frieren"]),"twoNamedTitles")
            if id=="pairMAL" {check(report["basis"] as? [[String]]==[["mal"],["mal"]],"sharedMyAnimeList")}
        case "filmScore":
            let film=rows.first?["item"] as? Obj ?? [:]
            let isMovie=try await js(b,"return NekoTaste.format("+String(decoding:try JSONSerialization.data(withJSONObject:film),as:UTF8.self)+")==='movie'") as? Bool
            check(isMovie==true,"movieEdition")
        case "higher","higherRepeat","higherThird","ties":
            check(title=="Sousou no Frieren","firstSeason")
            check(body.contains("Frieren"),"referenceInAnswer")
            if names.isEmpty {
                let message=body.replacingOccurrences(of:title,with:"")
                check(["no ","ningun","ningún","nadie"].contains{message.localizedCaseInsensitiveContains($0)},"noMatches")
            }
        case "higherSecond","secondScore","followSecond":
            check(title=="Sousou no Frieren 2nd Season","secondSeason")
        case "compareScores","tasteOrder":
            check(Set(names)==Set(["Sousou no Frieren","Sousou no Frieren 2nd Season"]),"seasonPair")
        case "betterNaruto":
            check(title=="Naruto" && !names.isEmpty,"namedTitle")
        case "bestMovies","bestSeries":
            check(!names.isEmpty && reference==nil,"ranked")
        default:break
        }
    }

    static func ratingsJourney(_ b:Browser) async throws {
        let search="Busca Sousou no Frieren"
        let original="que series hay mejor calificadas que esa?"
        try await submit(b,"profileGenres",profileQuestion,"ratings",shot:true,compact:true)
        try await submit(b,"profileMovies","¿Y en películas?","ratings",shot:true,compact:true,followButton:"Ver películas")
        try await submit(b,"profileMAL","¿Y según MyAnimeList?","ratings",shot:true,compact:true)
        let scope=try await submit(b,"profileAfterList",profileQuestion,"ratings",shot:true,compact:true)
        let firstRanked=(scope["sourceDetails"] as? [Obj])?.first
        let explanation=try await submit(b,"profileMean","¿Cómo calculaste la nota de la primera?","ratings",shot:true,compact:true,followButton:"Nota de la primera")
        let afterward=(explanation["sourceDetails"] as? [Obj])?.first
        check((scope["scores"] as? [Double])?.first==(explanation["scores"] as? [Double])?.first &&
              (scope["titles"] as? [String])?.first==(explanation["titles"] as? [String])?.first &&
              (firstRanked?["sources"] as? NSArray)?.isEqual(afterward?["sources"])==true,"unchangedLeader")
        try await submit(b,"profileUnseen","¿Qué serie de mis géneros tiene la nota más alta que todavía no he visto?","ratings",shot:true,compact:true)
        try await submit(b,"frieren",search,"search",shot:true)
        let first=try await submit(b,"higher",original,"ratings",shot:true,compact:true)
        let calculation=try await submit(b,"calculation","¿Cómo calculaste esa nota?","ratings",shot:true,followButton:"Cómo se calcula")
        let old=(first["ratings"] as? Obj)?["reference"] as? Obj
        let new=(calculation["ratings"] as? Obj)?["reference"] as? Obj
        let same=(old?["sources"] as? NSArray)?.isEqual(new?["sources"])==true &&
            old?["title"] as? String==new?["title"] as? String && old?["score"] as? Double==new?["score"] as? Double
        check(same,"sameCalculation")
        emit(["check":"same_calculation","ok":same])
        try await submit(b,"frierenRepeat",search,"search")
        let refresh=try await submit(b,"higherThird",original,"ratings")
        let hasTies=((refresh["ratings"] as? Obj)?["tied"] as? Int ?? 0)>0
        try await submit(b,"ties","¿Cuáles empatan?","ratings",shot:true,followButton:hasTies ? "Ver empates":nil)
        try await submit(b,"frierenAgain",search,"search")
        try await submit(b,"higherRepeat",original,"ratings")
        try await submit(b,"followSecond","¿Y que la segunda?","ratings",shot:true)
        try await submit(b,"frierenComparison",search,"search")
        let compared=try await submit(b,"compareScores","¿Cuál tiene mejor nota, la primera o la segunda?","ratings",shot:true,compact:true)
        stage="reopen"
        let before=try await scoresDOM(b)
        let encodedSources=try await sourceDOM(b,true)
        _=try await sourceDOM(b,false)
        try await js(b,"nekoCommand('back')")
        try await until(b,"!d('.ns-studio')",4)
        try await js(b,"nekoCommand('mika')")
        try await until(b,"d('.ns-answer:last-child')",6)
        let after=try await scoresDOM(b)
        let reopened=try await sourceDOM(b,true)
        _=try await sourceDOM(b,false)
        let identical=encodedSources.count==2 && zip(encodedSources,reopened).allSatisfy { a,b in
            (a["sources"] as? NSArray)?.isEqual(b["sources"])==true && a["title"] as? String==b["title"] as? String
        }
        let retained=identical && reopened.count==2 && (before["scores"] as? [String] ?? []).count==2 && (before as NSDictionary).isEqual(to:after)
        check(retained,"restoreScores")
        emit(["check":"restore_scores","ok":retained])
        let personal=try await submit(b,"tasteOrder","¿Cuál de estas me gustaría más según mis gustos?","ratings",shot:true,compact:true,followButton:"Según mis gustos")
        func byTitle(_ report:Obj)->[String:Double] {
            var values=[String:Double]()
            for (name,score) in zip(report["titles"] as? [String] ?? [], report["scores"] as? [Double] ?? []) {
                values[name]=score
            }
            return values
        }
        let stable=byTitle(compared).count==2 && byTitle(compared)==byTitle(personal)
        check(stable,"publicScores")
        emit(["check":"affinity_preserves_scores","ok":stable])
        try await submit(b,"frierenLookup",search,"search")
        try await submit(b,"secondScore","¿Qué puntuación tiene la segunda?","ratings",shot:true)
        try await submit(b,"frierenSeries",search,"search")
        let reviewed=try await submit(b,"reviews","¿Qué dicen las reseñas de la primera?","ratings",shot:true,compact:true)
        let reading=try await submit(b,"lens","¿Encaja conmigo según las reseñas?","ratings",shot:true,compact:true,followButton:"¿Encaja conmigo?")
        let sameSource=reviewed["basis"] as? [[String]]==reading["basis"] as? [[String]]
        let unchanged=byTitle(reviewed).count==1 && byTitle(reviewed)==byTitle(reading) && sameSource
        check(unchanged,"reviewIdentity")
        emit(["check":"review_analysis","ok":unchanged,"engine":reading["engine"] ?? ""])
        try await submit(b,"malFrieren","¿Qué nota tiene Frieren en MyAnimeList?","ratings",shot:true)
        try await submit(b,"aniFollow","¿Y según AniList?","ratings",shot:true)
        try await submit(b,"imdbNaruto","¿Qué nota tiene Naruto en IMDb?","ratings",shot:true)
        try await submit(b,"namedPair","Compara las notas de Naruto y Frieren","ratings",shot:true)
        try await submit(b,"pairMAL","¿Y según MyAnimeList?","ratings",shot:true)
        try await submit(b,"frierenReset",search,"search")
        try await submit(b,"higherSecond","¿Hay series mejor calificadas que la segunda?","ratings",shot:true)
        try await submit(b,"betterNaruto","Series mejor valoradas que Naruto","ratings",shot:true,compact:true)
        try await submit(b,"personalTop","Las series de fantasía mejor calificadas para mí","ratings",shot:true,compact:true)
        let films=try await submit(b,"bestMovies","Las películas con mejor calificación","ratings",shot:true,compact:true)
        let score=try await submit(b,"filmScore","¿Qué puntuación tiene la primera?","ratings",shot:true)
        let movie=(films["titles"] as? [String])?.first
        let firstMovie=movie != nil && movie==(score["titles"] as? [String])?.first
        check(firstMovie,"firstMovie")
        emit(["check":"first_movie","ok":firstMovie,"title":movie ?? ""])
        try await submit(b,"bestSeries","Las series mejor puntuadas","ratings",shot:true)
        let mix=try await submit(b,"mix","Recomiéndame series de romance","recommend")
        try await submit(b,"ambiguous",original,"ratings",shot:true)
        let choice=try await submit(b,"firstChoice","La primera","ratings",shot:true,followButton:"La primera")
        let ref=(choice["ratings"] as? Obj)?["reference"] as? Obj
        let expected=(mix["titles"] as? [String])?.first
        let resolved=expected != nil && ref?["title"] as? String==expected
        check(resolved,"resolveChoice")
        emit(["check":"resolve_choice","ok":resolved,"expected":expected ?? "","actual":ref?["title"] as? String ?? ""])
        try await submit(b,"profileAfterChoice",profileQuestion,"ratings",shot:true,compact:true)
        stage="clearChat"
        try await js(b,"d('.ns-chat-head .ns-icon').click()")
        try await until(b,"d('.ns-confirm .ns-danger')",5)
        try await js(b,"d('.ns-confirm .ns-danger').click()")
        try await until(b,"!d('.ns-answer') && d('.ns-form input')",5)
        try await submit(b,"noneYet",original,"ratings",shot:true)
        stage="disableRatings"
        try await js(b,"nekoCommand('settings')")
        try await until(b,"d('.settings [data-key=ratingsOnline]')?.getAttribute('aria-checked')==='true'",5)
        try await js(b,"d('.settings [data-key=ratingsOnline]').click()")
        try await until(b,"d('.settings [data-key=ratingsOnline]')?.getAttribute('aria-checked')==='false'",5)
        try await js(b,"nekoCommand('back');nekoCommand('mika')")
        try await until(b,"d('.ns-form input')",5)
        try await submit(b,"frierenOffline",search,"search")
        try await submit(b,"disabled",original,"ratings",shot:true)
        try await createEmptyProfile(b)
        try await js(b,"nekoCommand('mika')")
        try await until(b,"d('.ns-hello') && d('.ns-form input') && !d('.ns-answer')")
        let empty=shelf()
        check((empty["genres"] as? [String] ?? []).isEmpty && (empty["conversation"] as? [Obj] ?? []).isEmpty,"cleanProfile")
        check(empty["ratingsOnline"] as? Bool != false,"newRatingsEnabled")
        try await submit(b,"profileEmpty",profileQuestion,"ratings",shot:true,compact:true)
        try await submit(b,"genreReply","Fantasía","ratings",shot:true,compact:true)
    }

    static func safety(_ b:Browser) async throws {
        active="privacy"
        stage="input"
        let before=failures.count
        let original=(shelf()["conversation"] as? [Obj])?.last?["question"] as? String
        let privateRejected=try await js(b,"""
            const t=d('.ns-form input'), form=d('.ns-form')
            const n=document.querySelectorAll('.ns-question').length
            t.value='Mi correo es de uso personal'
            t.dispatchEvent(new Event('input',{bubbles:true}))
            form.requestSubmit()
            const unchanged=n===document.querySelectorAll('.ns-question').length&&!d('.ns-wait')&&t.value!==''
            t.value=''
            return unchanged
        """) as? Bool==true
        check(privateRejected,"rejected")
        let cancelled=try await js(b,"""
            const t=d('.ns-form input'), form=d('.ns-form')
            t.value='Quiero algo distinto para una noche tranquila'
            t.dispatchEvent(new Event('input',{bubbles:true}))
            form.requestSubmit()
            const running=d('.ns-studio').classList.contains('thinking')
            if(running)form.requestSubmit()
            const stopped=!d('.ns-wait')&&!d('.ns-studio.thinking')&&t.value.length>0
            t.value=''
            return running&&stopped
        """) as? Bool==true
        check(cancelled,"stop")
        try await Task.sleep(for:.milliseconds(550))
        check(original != nil && original==(shelf()["conversation"] as? [Obj])?.last?["question"] as? String,"noWrite")
        emit(["check":"privacy_and_cancel","ok":failures.count==before,"rejected":privateRejected,"cancelled":cancelled])
    }
    static func createEmptyProfile(_ b:Browser) async throws {
        stage="new_profile"
        active="profileIsolation"
        try await js(b,"d('.ns-add').click();d('.ns-name').value='Luna';d('.ns-editor').requestSubmit()")
        for _ in 0..<380 {
            if b.ready, let newProfile=try? await js(b,"return globalThis.profileBook?.active") as? String,
               newProfile != "main",UUID(uuidString:newProfile) != nil {
                profile=newProfile
                break
            }
            try await Task.sleep(for:.milliseconds(100))
        }
        guard profile != "main" else {throw Problem.unexpected}
        try await until(b,"d('.nw-skip')",45)
        try await js(b,"d('.nw-skip').click()")
        try await Task.sleep(for:.milliseconds(360))
    }
    static func profiles(_ b:Browser) async throws {
        let previous=(shelf()["conversation"] as? [Obj])?.last?["question"] as? String
        try await createEmptyProfile(b)
        try await js(b,"nekoCommand('profile')")
        try await until(b,"d('.ns-edit-genres[aria-expanded=false]')")
        try await js(b,"d('.ns-edit-genres').click()")
        try await until(b,"d('.ns-tags button[data-genre=\"Ciencia ficción\"][data-key=genres]')?.offsetWidth")
        try await js(b,"""
          d('.ns-tags button[data-genre="Ciencia ficción"][data-key=genres]').click()
          d('.ns-format[data-format="movie"]').click()
          d('.ns-link[data-tab="chat"]').click()
        """)
        try await until(b,"d('.ns-hello') && !d('.ns-answer')")
        check((shelf()["conversation"] as? [Obj] ?? []).isEmpty,"noPreviousChat")
        try await submit(b,"savedEmpty","¿Qué tengo en mi lista?","saved")
        try await submit(b,"resumeEmpty","¿Qué puedo seguir viendo?","continue")
        try await submit(b,"newProfile","Recomiéndame algo según mis gustos","recommend",shot:true)
        stage="save_action"
        if try await js(b,"return !!d('.ns-answer:last-child .ns-save')") as? Bool==true {
            try await js(b,"d('.ns-answer:last-child .ns-save').click()")
            try await submit(b,"savedOne","¿Qué tengo en mi lista?","saved")
        }
        stage="disable_ai"
        try await js(b,"d('.ns-link[data-tab=profile]').click();d('.ns-flag[data-key=assistantAI]').click();d('.ns-link[data-tab=chat]').click()")
        try await submit(b,"noAI","Estoy cansado y quiero algo tranquilo para desconectar, sin terror","recommend")
        check(shelf()["assistantAI"] as? Bool==false,"disabled")
        stage="restore"
        try await js(b,"d('.ns-switch[data-id=main]').click()")
        for _ in 0..<350 {
            if b.ready, let restored=try? await js(b,"return globalThis.profileBook?.active") as? String,restored=="main" {
                profile=restored
                break
            }
            try await Task.sleep(for:.milliseconds(100))
        }
        guard profile=="main" else {throw Problem.unexpected}
        try await js(b,"nekoCommand('mika')")
        try await until(b,"d('.ns-question')")
        let original=try await js(b,"return [...document.querySelectorAll('.ns-question')].at(-1).textContent") as? String
        let ok=previous != nil && previous==original && (shelf()["assistantAI"] as? Bool) != false
        check(ok,"restore")
        emit(["check":"restore_profile","ok":ok])
    }
    static func run(_ b:Browser) async throws -> Bool {
        for _ in 0..<240 {
            if b.ready && !b.view.isLoading { break }
            if b.error != nil {throw Problem.unexpected}
            try await Task.sleep(for:.milliseconds(100))
        }
        guard b.ready else {throw Problem.unexpected}
        stage="open"
        try await until(b,"d('#askMika') && !d('.nw-skip')")
        try await js(b,"nekoCommand('mika')")
        try await until(b,"d('.ns-form input')")
        try await Task.sleep(for:.milliseconds(520))
        emit(["local":Companion.status,"suite":mode])
        if mode=="batch" {return try await batch(b)}
        if mode=="recall" {
            try await recallJourney(b)
            stage="complete"
            return failures.isEmpty && count==12 && routed==count && routingIDs.count==10
        }
        if mode=="identify" {
            try await identifyJourney(b)
            stage="complete"
            return failures.isEmpty && count==22 && routed==count && routingIDs.count==count
        }
        if mode=="router" {
            try await routerJourney(b)
            stage="complete"
            return failures.isEmpty && count==18 && routed==count && routingIDs.count==17
        }
        if mode=="facts" {
            try await factsJourney(b)
            stage="complete"
            return failures.isEmpty && count==30 && count==routed && ai<=1
        }
        if mode=="scores" {
            try await ratingsJourney(b)
            stage="complete"
            return failures.isEmpty && count==44 && count==routed && ai<=1
        }
        try await submit(b,"forMe","Recomiéndame algo según mis gustos","recommend",shot:true,compact:true)
        try await submit(b,"explain","¿Por qué la segunda?",shot:true)
        try await submit(b,"reference","Otra como la primera",shot:true)
        try await submit(b,"taste","Analiza mis gustos","taste",shot:true)
        try await submit(b,"saved","¿Qué tengo en mi lista?","saved",shot:true,compact:true)
        try await submit(b,"resume","¿Qué puedo seguir viendo?","continue",shot:true,compact:true)
        try await submit(b,"mood","Estoy cansado y quiero algo tranquilo para desconectar, sin terror","recommend",shot:true)
        try await submit(b,"time","Una serie de menos de 25 minutos","recommend",shot:true,compact:true)
        try await submit(b,"compare","Compara estas opciones",shot:true,compact:true)
        try await submit(b,"shortest","¿Cuál dura menos?",shot:true)
        if mode != "quick" {
            try await submit(b,"film","Una película de fantasía de menos de dos horas","recommend",shot:true,compact:true)
            try await submit(b,"comparePair","Compara la primera y la segunda",shot:true)
            try await submit(b,"compareDigits","Compara la 1 y la 2")
            try await submit(b,"missingOption","¿Por qué la cuarta?")
            try await submit(b,"alias","Busca «Spirited Away»","search",shot:true,compact:true)
            try await submit(b,"similar","Algo como «Haikyuu!!»","similar",shot:true,compact:true)
            try await submit(b,"trend","¿Qué está en tendencia?",shot:true)
            try await submit(b,"none","Una película de deportes de menos de 2 minutos","recommend",shot:true)
        }
        if mode=="all" {
            try await submit(b,"negative","Serie de romance sin terror ni drama","recommend")
            try await submit(b,"follow","Otra pero sin comedia")
            try await submit(b,"theme","Quiero historias de rivalidad entre dos equipos de voleibol")
            try await submit(b,"long","Busco historias de viajes en el tiempo para ver esta noche")
            try await submit(b,"hope","Me gustaría reír y sentir que todavía podemos cambiar","recommend",shot:true)
            try await submit(b,"grief","Quiero emocionarme con una historia de amistad y superación")
            try await submit(b,"help","¿Cómo puedes ayudarme a elegir qué ver?")
            try await submit(b,"fiction","Necesito ciencia ficción y misterio sin terror en una serie")
            try await submit(b,"profile","Para mí","recommend")
            let more=try await submit(b,"more","Dame otras","recommend",shot:true,compact:true)
            guard let names=more["titles"] as? [String],names.count>1 else {throw Problem.unexpected}
            let title=names[1]
            if storedTitles().contains(title) {
                stage="prepare_save"
                try await js(b,"d('.ns-answer:last-child').querySelectorAll('.ns-save')[1].click()")
                try await until(b,"d('.ns-answer:last-child').querySelectorAll('.ns-save')[1].getAttribute('aria-pressed')==='false'")
                try await Task.sleep(for:.milliseconds(120))
                guard !storedTitles().contains(title) else {throw Problem.unexpected}
                emit(["check":"prepare_save","ok":true])
            }
            try await submit(b,"save","Guarda la segunda en mi lista","saved",shot:true,expectedSaved:title)
            try await submit(b,"saveAgain","Guarda la segunda en mi lista","saved",expectedSaved:title)
            let fourth=try await submit(b,"fourth","¿Por qué la cuarta?")
            if names.count>=4 {check(fourth["titles"] as? [String]==[names[3]],"retainedOrder")}
            try await submit(b,"doNotSave","No guardes la primera")
            try await submit(b,"range","Una película de entre 90 y 120 minutos","recommend",shot:true)
            try await submit(b,"longFilm","Una película de más de 100 minutos","recommend")
            try await submit(b,"calm","Quiero desconectar después de un día largo. Algo que me haga sonreír")
            try await submit(b,"cheer","Necesito animarme. Quisiera algo divertido y reconfortante para ver con amigos")
            try await submit(b,"classic","Sorpréndeme con algo de aventuras que no sea demasiado intenso")
            try await submit(b,"light","Busco una historia ligera, con un ambiente cálido, sin terror ni drama")
            try await submit(b,"greeting","Hola Mika")
            try await submit(b,"clarify","Compara estas opciones")
            try await safety(b)
            try await profiles(b)
        }
        stage="complete"
        return failures.isEmpty && ai>0 && routed==count && (mode != "all" || count==45)
    }
}
