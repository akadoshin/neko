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

// Observe only dialogue replies before presentation. Forward requests and
// replies unchanged through the production bridge. Never log raw receipts.
@MainActor private final class DialogueProbe: NSObject, WKScriptMessageHandlerWithReply {
    private let channel=Channel()
    var replies=[[String:Any]]()

    func install(_ browser:Browser) {
        channel.browser=browser
        let content=browser.view.configuration.userContentController
        content.removeScriptMessageHandler(forName:"secondOpinion",contentWorld:browser.world)
        content.addScriptMessageHandler(self,contentWorld:browser.world,name:"secondOpinion")
    }

    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,
                               replyHandler:@escaping @MainActor (Any?,String?)->Void) {
        let input=(message.body as? [String:Any])?["value"] as? String ?? ""
        let request=try? JSONSerialization.jsonObject(with:Data(input.utf8)) as? [String:Any]
        let dialogue=request?["mode"] as? String=="dialogue"
        channel.userContentController(controller,didReceive:message) { value,error in
            if dialogue,let raw=value as? String,let receipt=try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any] {
                self.replies.append(receipt)
            }
            replyHandler(value,error)
        }
    }
}

@main @MainActor enum AuditUI {
    private static let probe=DialogueProbe()
    private typealias Prompt=(key:String,question:String,aliases:[String],year:String)
    private static var prompts:[Prompt] {
        switch mode {
        case "holdout":
            return [
                ("film","¿Cómo se llama la película donde un piloto con cara de cerdo pelea contra piratas del aire sobre el Adriático?",["Kurenai no Buta","Porco Rosso"],"1992"),
                ("orbit","What is the anime about a crew collecting space debris in Earth's orbit? One of them dreams of owning his own spaceship.",["Planetes"],"2003"),
                ("skating","¿Cómo se llama el anime en el que un patinador japonés vuelve a casa y el campeón ruso de patinaje artístico acaba entrenándolo?",["Yuri!!! on Ice","Yuuri!!! on Ice"],"2016"),
                ("ambiguous","¿Cómo se llama el anime donde dos personas conversan? Es lo único que recuerdo.",[],"")
            ]
        case "clues":
            let aliases=["Saint☆Onii-san","Saint Young Men"]
            return [
                ("first","hay una serie de un monje y un man que parece jesus, como se llama?",aliases,"2012"),
                ("correction","creo se llama sait algo",aliases,"2012"),
                ("semantic","Niña rara conectada al internet mundo alterno, que serie es?",["Serial Experiments Lain","Lain"],"1998")
            ]
        default:
            return [
                ("tiempo","¿Por qué crees que en Frieren el paso del tiempo cambia la forma de ver la amistad?",[],""),
                ("identidad","Contrasta dos hipótesis sobre la identidad de Lain en «Serial Experiments Lain» con argumentos a favor y en contra, sin spoilers.",[],"")
            ]
        }
    }

    private static func verify(_ prompt:Prompt,_ turn:[String:String])->Bool {
        guard probe.replies.count==1,let receipt=probe.replies.first,
              receipt["managed"] as? Bool==true,receipt["http"] as? Int==200,receipt["cached"] as? Bool==false,
              (receipt["tokensIn"] as? Int ?? 0)>0,(receipt["tokensOut"] as? Int ?? 0)>0,
              receipt["provider"] as? String==turn["inference"],receipt["model"] as? String==turn["model"],
              let intent=receipt["intent"] as? String,let titles=receipt["titles"] as? [String],
              let line=receipt["line"] as? String else {
            emit(["case":prompt.key,"freshReceipt":false,"requests":probe.replies.count])
            return false
        }
        func normalize(_ text:String)->String {
            text.folding(options:.diacriticInsensitive,locale:nil).lowercased().filter{$0.isLetter || $0.isNumber}
        }
        // Several names may describe one edition. Every name must belong
        // to this fixture's alias set. A single unrelated proposal fails.
        let expected=Set(prompt.aliases.map(normalize))
        let proposed=Set(titles.map(normalize))
        let clarification=expected.isEmpty
        let intentOK=clarification ? intent=="clarify" && line.contains("?") : intent=="identify"
        let aliasesOK=clarification ? titles.isEmpty : !proposed.isEmpty && proposed.isSubset(of:expected)
        let cards=Int(turn["cards"] ?? "") ?? -1
        let rendered=normalize(turn["card"] ?? "")
        let titleOK=clarification ? cards==0 : cards==1 && expected.contains(rendered)
        let numbers=(turn["meta"] ?? "").split(whereSeparator:{!$0.isNumber})
        let metadataOK=clarification ? numbers.isEmpty : numbers.contains(Substring(prompt.year))
        let sameText=line.trimmingCharacters(in:.whitespacesAndNewlines)==turn["line"]
        let matchOK=turn["match"]==(clarification ? "uncertain":"supported")
        let ok=intentOK && aliasesOK && titleOK && metadataOK && sameText && matchOK &&
            turn["answerSource"]=="provider" && turn["route"]=="identify"
        emit(["case":prompt.key,"freshReceipt":true,"verbatim":sameText,"intent":intent,"intentOK":intentOK,
              "titles":titles.count,"aliasesOK":aliasesOK,"cards":cards,"titleOK":titleOK,"metadataOK":metadataOK,
              "source":turn["answerSource"] ?? "none","route":turn["route"] ?? "none",
              "match":turn["match"] ?? "none","verified":ok])
        return ok
    }

    static var window: NSWindow!
    static let mode=CommandLine.arguments[1]
    static let folder=URL(fileURLWithPath:CommandLine.arguments[2],isDirectory:true)
    static var stage="startup"
    static var active=""
    static var consulted=Set<String>()
    enum Problem: Error { case unexpected }
    static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        guard let domain=Bundle.main.bundleIdentifier,domain.hasPrefix("local.neko.audit.ui."),
              ["status","both","preflight","compact","chat","routing","clues","holdout","recap"].contains(mode) else { exit(2) }
        let b=Browser()
        if mode=="clues" || mode=="holdout" {probe.install(b)}
        let frame=NSRect(x:-9000,y:-9000,width:1280,height:900)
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
            do { ok=try await run(b) } catch {}
            if !ok && b.ready {
                _=try? await snapshot(b.view,named:"failure-"+stage)
            }
            emit(["ok":ok,"stage":stage,"active":active,"consulted":consulted.sorted()])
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
        FileHandle.standardOutput.write(Data("UI_RESULT ".utf8)+data+Data([10]))
    }
    private static func snapshot(_ view: WKWebView, named name: String) async throws -> URL {
        guard name.range(of:"^[a-zA-Z0-9_][a-zA-Z0-9._-]{0,119}$",options:.regularExpression) != nil else { throw CocoaError(.fileWriteInvalidFileName) }
        let file = folder.appendingPathComponent(name.hasSuffix(".png") ? name : name+".png")
        let config = WKSnapshotConfiguration()
        config.snapshotWidth = 1250
        config.afterScreenUpdates = false
        let image = try await view.takeSnapshot(configuration: config)
        let width = 1250, height = max(1,Int((1250 * image.size.height / image.size.width).rounded()))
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
        for _ in 0..<(seconds*10) {
            guard window.attachedSheet==nil else {throw Problem.unexpected}
            if try await js(b,"return !!("+condition+")") as? Bool == true { return }
            try await Task.sleep(for:.milliseconds(100))
        }
        throw Problem.unexpected
    }
    static func run(_ b:Browser) async throws -> Bool {
        for _ in 0..<160 {
            if b.ready && !b.view.isLoading { break }
            if b.error != nil {throw Problem.unexpected}
            try await Task.sleep(for:.milliseconds(100))
        }
        guard b.ready else {throw Problem.unexpected}
        stage="welcome"
        try await until(b,"d('.nw-skip')",32)
        try await js(b,"d('.nw-skip').click()")
        try await Task.sleep(for:.milliseconds(400))
        if mode=="recap" {
            stage="episode"
            let result=try await js(b,"""
            const item={title:'Sousou no Frieren',slug:'sousou-no-frieren',year:2023,type:'Serie',source:'jk'}
            const state={assistantAI:true,assistantCloud:true,remember:true,ratingsOnline:true,history:[{...item,completed:true,number:'1'}]}
            const reference={...item,recap:{through:1,following:true}}
            const sent=[]
            const call=async(key,value)=>{
              if(key==='secondOpinion'&&value!=='providers')sent.push(value)
              return await window.webkit.messageHandlers[key].postMessage({value,profileID:profileBook.active,session:nekoSession})
            }
            const ask=()=>NekoMika.recap({reference,state,call,live:()=>true,status:()=>{},message:'Resumen',pack:r=>({...r})})
            const first=await ask()
            const cache=await ask()
            const ids=sent.map(s=>JSON.parse(s))
            const safe=ids.length===2&&ids.every(r=>Object.keys(r).length===3&&r.mode==='recap'&&r.mal===52991&&r.number===1)
            return {safe,model:first.routing?.version||'',failure:first.routing?.cloud||'',cached:!!cache.routing?.cached,ok:first.routing?.managed===true&&cache.routing?.managed===true&&first.answer.length>55&&first.answer.endsWith('episodio 2.')&&first.answer===cache.answer}
            """) as? [String:Any]
            guard let result else {throw Problem.unexpected}
            emit(result)
            guard result["safe"] as? Bool==true,result["cached"] as? Bool==true,result["ok"] as? Bool==true,
                  window.attachedSheet==nil else {throw Problem.unexpected}
            stage="complete"
            return true
        }
        if mode=="routing" || mode=="clues" || mode=="holdout" {
            try await js(b,"nekoCommand('mika')")
            try await until(b,"d('.ns-form input')?.getAttribute('aria-describedby')==='ns-online-notice' && d('.ns-disclosure button')")
            // This run sends only public questions. The server selects the model.
            var allVerified=true
            for prompt in prompts {
                let key=prompt.key,question=prompt.question
                probe.replies.removeAll()
                stage="question_"+key
                let literal=String(decoding:try JSONEncoder().encode(question),as:UTF8.self)
                try await js(b,"d('.ns-form input').value=\(literal);d('.ns-form').requestSubmit()")
                stage="response_"+key
                let start=Date()
                try await until(b,"!d('.ns-wait') && d('.ns-answer:last-child')",80)
                guard window.attachedSheet==nil else {throw Problem.unexpected}
                let elapsed=Int(Date().timeIntervalSince(start)*1000)
                guard let turn=try await js(b,"""
                  const t=d('.ns-answer:last-child')
                  t.querySelector('.ns-route')?.click()
                  t.scrollIntoView({block:'nearest'})
                  const card=t.querySelector('[data-view=clues] .ns-open')
                  return {...t.dataset,line:t.querySelector('.ns-analysis,p')?.textContent||'',
                    details:t.querySelector('.ns-route-info')?.innerText||'',cards:String(t.querySelectorAll('.ns-open').length),
                    card:card?.querySelector('strong')?.innerText||'',meta:card?.querySelector('small')?.innerText||''}
                """) as? [String:String],turn["managed"]=="true",
                  let id=turn["inference"],["openai","anthropic"].contains(id),
                  let model=turn["model"],let detail=turn["details"],detail.contains(model),
                  let line=turn["line"],(12...600).contains(line.count) else {
                    let route=try await js(b,"return d('.ns-answer:last-child')?.dataset.inference || 'none'") as? String ?? "none"
                    let code=probe.replies.first?["code"] as? String ?? "none"
                    emit(["case":key,"route":route,"managed":false,"failure":code])
                    throw Problem.unexpected
                }
                if mode != "routing" {
                    if !verify(prompt,turn) {allVerified=false}
                    try await js(b,"d('.ns-answer:last-child .ns-route')?.click()")
                    probe.replies.removeAll()
                }
                consulted.insert(id)
                emit(["provider":id,"case":key,"model":model,"elapsed_ms":elapsed,"cached":turn["cached"]=="true","managed":true])
                stage="capture_"+key
                try await Task.sleep(for:.milliseconds(340))
                _=try await snapshot(b.view,named:mode+"-"+key)
            }
            stage=allVerified ? "complete":"verification"
            return allVerified && !consulted.isEmpty
        }
        if mode=="chat" {
            stage="chat_profile"
            try await js(b,"nekoCommand('profile')")
            try await until(b,"d('.ns-edit-genres[aria-expanded=false]') && d('.ns-link[data-tab=chat]')")
            try await js(b,"d('.ns-edit-genres').click()")
            try await until(b,"d('.ns-tags button[data-genre=Deportes][data-key=genres]')?.offsetWidth")
            try await js(b,"""
              const sports=d('.ns-tags button[data-genre=Deportes][data-key=genres]')
              if(sports.getAttribute('aria-pressed')!=='true')sports.click()
              d('.ns-link[data-tab=chat]').click()
            """)
            try await until(b,"d('.ns-form input')?.getAttribute('aria-describedby')==='ns-online-notice' && d('.ns-disclosure button')")
            for q in ["Busca «Haikyuu!!»","¿Por qué la primera?"] {
                stage="chat_title"
                try await js(b,"d('.ns-form input').value='\(q)';d('.ns-form').requestSubmit()")
                try await until(b,"!d('.ns-wait') && d('.ns-answer:last-child .ns-open strong')?.textContent==='Haikyuu!!'",30)
            }
            try await until(b,"d('.ns-answer:last-child[data-route=focus] .nr-deepen')")
            stage="choice_context"
            guard try await js(b,"""
              const t=d('.ns-answer:last-child')
              return !t.querySelector('.ns-analysis') && t.dataset.managed!=='true' &&
                t.querySelector('p')?.textContent.includes('Haikyuu!!')
            """) as? Bool==true else {throw Problem.unexpected}
            try await js(b,"d('.ns-answer:last-child .nr-deepen').click()")
            stage="chat_result"
            let start=Date()
            try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",75)
            let elapsed=Int(Date().timeIntervalSince(start)*1000)
            guard window.attachedSheet==nil,
              let id=try await js(b,"return d('.nr-cloud-reading')?.dataset.provider") as? String,
              ["openai","anthropic"].contains(id),consulted.insert(id).inserted else {
                let failure=try await js(b,"return d('.nr-cloud-status')?.textContent||''") as? String ?? ""
                emit(["sent":true,"reason":String(failure.prefix(160))])
                throw Problem.unexpected
            }
            guard let answer=try await reading(b,label:id) else {throw Problem.unexpected}
            let link=try await js(b,"return d('.nr-affinity')?.textContent||''") as? String ?? ""
            let personalized=link.contains("deportes")
            emit(["provider":id,"title":"Haikyuu!!","model":answer.model,"tokens_in":answer.sent,"tokens_out":answer.received,
                "elapsed_ms":elapsed,"line":answer.line,"themes":answer.themes,"personalized":personalized,"automatic":true])
            try await capture(b,"chat")
            stage="complete"
            return personalized
        }
        if mode=="preflight" || mode=="status" {
            try checkHealth()
            stage="open_profile"
            try await js(b,"nekoCommand('profile')")
            try await until(b,"d('.ns-quota') && !d('.ns-connect-api') && d('.ns-flag[data-key=assistantCloud]')?.getAttribute('aria-checked')==='true'")
            try await until(b,"d('.ns-quota')?.dataset.status==='idle' && !!d('.ns-quota-action')")
            if mode=="status" {
                try await js(b,"d('.ns-quota-action').click()")
                try await until(b,"!['idle','loading'].includes(d('.ns-quota')?.dataset.status)",35)
            }
            let state=try await js(b,"return d('.ns-quota').dataset.status") as? String ?? "unknown"
            emit(["usage":state,"dialogs":0,"attempted":mode=="status"])
            if mode=="status" && !["ready","empty"].contains(state) {throw Problem.unexpected}
            try await js(b,"d('.ns-quota').scrollIntoView({block:'center'})")
            try await Task.sleep(for:.milliseconds(750))
            _=try await snapshot(b.view,named:"profile")
            stage="opt_out"
            try await js(b,"d('.ns-flag[data-key=assistantCloud]').click()")
            try await until(b,"d('.ns-quota').hidden && d('.ns-flag[data-key=assistantCloud]').getAttribute('aria-checked')==='false'")
            try await js(b,"d('.ns-flag[data-key=assistantCloud]').click()")
            try await until(b,"!d('.ns-quota').hidden && d('.ns-quota').dataset.status==='idle'")
            if mode=="preflight" {
                stage="blocked_turn"
                try await js(b,"d('.ns-link[data-tab=chat]').click()")
                try await until(b,"d('.ns-form input') && typeof NekoMikaPolicy === 'object'")
                try await js(b,"d('.ns-form input').value='Mika, weather in Lima?';d('.ns-form').requestSubmit()")
                try await until(b,"!d('.ns-wait') && d('.ns-answer[data-transient] .mk-follow button:not(:disabled)')")
                let edited=try await js(b,"""
                  const buttons=document.querySelectorAll('.ns-answer[data-transient] .mk-follow button')
                  if(buttons.length!==1||!buttons[0].querySelector('svg'))return false
                  buttons[0].click()
                  const field=d('.ns-form input')
                  return field.value==='Mika, weather in Lima?' && field.selectionStart===0 &&
                    field.selectionEnd===field.value.length && !d('.ns-answer[data-transient] .ns-route')
                """) as? Bool
                guard edited==true else {throw Problem.unexpected}
                try await Task.sleep(for:.milliseconds(700))
                _=try await snapshot(b.view,named:"preflight")
            } else {
                try await js(b,"d('.ns-flag[data-key=assistantCloud]').click()")
            }
            guard window.attachedSheet==nil,consulted.isEmpty else {throw Problem.unexpected}
            stage="complete"
            return true
        } else {
            let titles=[("barakamon","Barakamon"),("naruto","Naruto")]
            for (slug,title) in titles.prefix(mode=="both" ? 2:1) {
                active=slug
                try await openCard(b,slug)
                try await click(b,label:"Profundizar")
                stage="generation"
                let start=Date()
                try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",75)
                guard window.attachedSheet==nil else {throw Problem.unexpected}
                let ms=Int(Date().timeIntervalSince(start)*1000)
                guard let id=try await js(b,"return d('.nr-cloud-reading')?.dataset.provider || ''") as? String,
                      ["openai","anthropic"].contains(id),let answer=try await reading(b,label:id) else {
                    let failure=try await js(b,"return d('.nr-cloud-status')?.textContent||''") as? String ?? ""
                    emit(["sent":true,"reason":String(failure.prefix(160))])
                    throw Problem.unexpected
                }
                consulted.insert(id)
                emit(["provider":id,"ok":true,"title":title,"model":answer.model,"tokens_in":answer.sent,
                      "tokens_out":answer.received,"cached":answer.cached,"themes":answer.themes,"elapsed_ms":ms,"automatic":true])
                try await capture(b,slug+"-"+id)
                try await close(b)
                try await openCard(b,slug)
                let then=Date()
                try await click(b,label:"Profundizar")
                stage="cache"
                try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",18)
                let elapsed=Int(Date().timeIntervalSince(then)*1000)
                guard let hit=try await reading(b,label:id), hit.cached, hit.model==answer.model,hit.line==answer.line,
                      hit.themes==answer.themes,window.attachedSheet==nil else {throw Problem.unexpected}
                emit(["provider":id,"cached":true,"elapsed_ms":elapsed])
                try await close(b)
            }
        }
        stage="complete"
        active=""
        return true
    }
    static func close(_ b:Browser) async throws {
        try await js(b,"d('.sheet .close-details').click()")
        try await until(b,"!d('.sheet')",5)
    }
    static let helper=Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/NekoService").resolvingSymlinksInPath()
    static var serverID:Int32?
    static func runningService()->Bool {
        var pids=[Int32](repeating:0,count:64)
        guard proc_listchildpids(getpid(), &pids, Int32(64 * MemoryLayout<Int32>.size))>0 else {return false}
        for pid in pids where pid>0 {
            var buf=[CChar](repeating:0,count:4096)
            guard proc_pidpath(pid,&buf,UInt32(buf.count))>0,
                  URL(fileURLWithPath:String(cString:buf)).resolvingSymlinksInPath().path==helper.path else {continue}
            if serverID==nil {serverID=pid}
            return pid==serverID
        }
        return false
    }
    static func checkHealth() throws {
        stage="health"
        let child=Process(),input=Pipe(),output=Pipe()
        child.executableURL=helper
        child.arguments=["--serve"]
        child.environment=[:]
        child.standardInput=input
        child.standardOutput=output
        child.standardError=FileHandle.nullDevice
        try child.run()
        defer { if child.isRunning {child.terminate()};serverID=nil }
        try input.fileHandleForWriting.write(contentsOf:Data("{\"op\":\"health\"}\n".utf8))
        guard runningService(),serverID==child.processIdentifier else {throw Problem.unexpected}
        try input.fileHandleForWriting.close()
        let data=try output.fileHandleForReading.readToEnd() ?? Data()
        guard let reply=try JSONSerialization.jsonObject(with:data) as? [String:Any],reply["service"] as? String=="NekoService",reply["version"] as? Int==1 else {throw Problem.unexpected}
        child.waitUntilExit()
        guard child.terminationStatus==0 else {throw Problem.unexpected}
        emit(["health":true,"server":true])
    }
    static func openCard(_ b:Browser,_ slug:String) async throws {
        stage=slug
        try await js(b,"""
            nekoCommand("search")
            const q=d("#query")
            q.value="https://jkanime.net/\(slug)/"
            q.dispatchEvent(new Event("input",{bubbles:true}))
            q.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}))
            """)
        try await until(b,"d('.sheet[data-slug=\(slug)][data-source=jk] .nr-read')",30)
        try await js(b,"d('.sheet[data-slug=\(slug)] .nr-read').click()")
        stage="buttons"
        try await until(b,"document.querySelectorAll('.nr-cloud-controls button').length===1")
        try await js(b,"d('.nr-cloud').scrollIntoView({block:'center'})")
        try await Task.sleep(for:.milliseconds(450))
    }
    static func click(_ b:Browser,label buttonLabel:String) async throws {
            stage="button"
            let ready=try await js(b,"""
                const button=[...document.querySelectorAll('.nr-cloud-controls button')].find(node=>node.innerText.trim()==='\(buttonLabel)')
                if (!d('.sheet[data-source=jk]') || !button || button.disabled) return false
                button.click()
                return true
                """)
            guard ready as? Bool == true else {throw Problem.unexpected}
    }
    static func capture(_ b:Browser,_ name:String) async throws {
        stage="screenshot"
        try await js(b,"d('.nr-cloud').scrollIntoView({block:'center'})")
        try await Task.sleep(for:.milliseconds(730))
        _=try await snapshot(b.view,named:name)
    }
    struct Reading:Equatable {
        let model:String,sent:Int,received:Int,line:String,themes:[String],cached:Bool
    }
    static func reading(_ b:Browser,label:String) async throws ->Reading? {
        let check=try await js(b,"""
            const cards=[...document.querySelectorAll('.nr-cloud-reading')].filter(block=>block.dataset.provider==='\(label)')
            if(cards.length!==1)return []
            const card=cards[0],m=card.dataset,meta=card.querySelector('.nr-engine')
            if(m.managed!=='true'||!d('.nr-cloud-controls button')?.disabled||!meta.textContent.includes(m.model)||meta.open||
               meta.querySelector('summary').textContent!==(m.cached==='true'?'Lectura guardada':'Cómo lo analicé'))return []
            return [m.model,m.tokensIn||'0',m.tokensOut||'0',m.cached,card.querySelector('.nr-line').textContent,...Array.from(card.querySelectorAll('.nr-tags span'),tag=>tag.textContent)]
            """) as? [String] ?? []
        guard check.count>=6,!check[0].isEmpty,
              let sent=Int(check[1]),let received=Int(check[2]),let cached=Bool(check[3]),
              cached || (sent>0 && received>0),
              EditorialPolicy.validAssessment(themes:Array(check.dropFirst(5)),line:check[4]) else {return nil}
        return Reading(model:check[0],sent:sent,received:received,line:check[4],themes:Array(check.dropFirst(5)),cached:cached)
    }
}
