#if CHECKS || OPINION_TESTS
#error("La prueba exige la implementación de producción")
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

@main @MainActor enum AuditUI {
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
              ["openai","anthropic","both","preflight","manage","compact","chat","routing","recap"].contains(mode) else { exit(2) }
        let b=Browser()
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
            guard Set(SecondOpinion.providers)==Set(["anthropic","openai"]) else {throw Problem.unexpected}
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
            return {safe,model:first.routing?.version||'',cached:!!cache.routing?.cached,ok:first.answer.length>55&&first.answer.endsWith('episodio 2.')&&first.answer===cache.answer}
            """) as? [String:Any]
            guard let result else {throw Problem.unexpected}
            emit(result)
            guard result["safe"] as? Bool==true,result["cached"] as? Bool==true,result["ok"] as? Bool==true,
                  window.attachedSheet==nil,runningService() else {throw Problem.unexpected}
            stage="complete"
            return true
        }
        if mode=="routing" {
            guard Set(SecondOpinion.providers)==Set(["anthropic","openai"]) else {throw Problem.unexpected}
            try await js(b,"nekoCommand('mika')")
            try await until(b,"d('.ns-form input')")
            // Solo preguntas públicas de este recorrido, una consulta real por proveedor.
            let prompts=[
                ("anthropic","¿Por qué crees que en Frieren el paso del tiempo cambia la forma de ver la amistad?"),
                ("openai","Contrasta dos hipótesis sobre la identidad de Lain en «Serial Experiments Lain» con argumentos a favor y en contra, sin spoilers.")
            ]
            for (provider,question) in prompts {
                stage="question_"+provider
                let literal=String(decoding:try JSONEncoder().encode(question),as:UTF8.self)
                try await js(b,"d('.ns-form input').value=\(literal);d('.ns-form').requestSubmit()")
                let model=provider=="anthropic" ? "claude-sonnet-4-6":"gpt-5.4"
                stage="response_"+provider
                let start=Date()
                try await until(b,"!d('.ns-wait') && d('.ns-answer:last-child')",80)
                guard window.attachedSheet==nil,consulted.insert(provider).inserted else {throw Problem.unexpected}
                let elapsed=Int(Date().timeIntervalSince(start)*1000)
                let check=try await js(b,"return d('.ns-answer:last-child')?.dataset.inference||'none'") as? String ?? "none"
                if check != provider {
                    let notice=try await js(b,"return d('.ns-answer:last-child .ns-route-info')?.textContent || ''") as? String ?? ""
                    emit(["used":check,"provider":provider,"status":String(notice.prefix(380))])
                    throw Problem.unexpected
                }
                guard let turn=try await js(b,"""
                  const t=d('.ns-answer:last-child')
                  t.querySelector('.ns-route')?.click()
                  return {line:t.querySelector('p')?.innerText||'',used:t.dataset.inference||'',details:t.querySelector('.ns-route-info')?.innerText||'',orchestrated:t.dataset.orchestrated}
                """) as? [String:Any],turn["used"] as? String==provider,turn["orchestrated"] as? String=="true",
                  let detail=turn["details"] as? String,detail.contains(model),detail.contains("Apple Intelligence"),detail.contains("tokens de entrada"),
                  let line=turn["line"] as? String,(40...600).contains(line.count),runningService() else {throw Problem.unexpected}
                emit(["provider":provider,"question":question,"model":model,"elapsed_ms":elapsed,"line":line,"automatic":true,"server":true,"details":detail])
                stage="capture_"+provider
                try await Task.sleep(for:.milliseconds(340))
                _=try await snapshot(b.view,named:"routing-"+provider)
            }
            stage="complete"
            return consulted.count==2
        }
        if mode=="chat" {
            stage="chat_profile"
            try await js(b,"nekoCommand('profile')")
            try await until(b,"d('.ns-chip[data-genre=Deportes]') && d('.ns-link[data-tab=chat]')")
            try await js(b,"d('.ns-chip[data-genre=Deportes]').click();d('.ns-link[data-tab=chat]').click()")
            try await until(b,"d('.ns-form input')")
            for q in ["Busca «Haikyuu!!»","¿Por qué la primera?"] {
                stage="chat_title"
                try await js(b,"d('.ns-form input').value='\(q)';d('.ns-form').requestSubmit()")
                try await until(b,"!d('.ns-wait') && d('.ns-answer:last-child .ns-open strong')?.textContent==='Haikyuu!!'",30)
            }
            try await until(b,"d('.ns-answer:last-child[data-route=focus] .nr-deepen')")
            try await js(b,"d('.ns-answer:last-child .nr-deepen').click()")
            stage="chat_result"
            let start=Date()
            try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",75)
            let elapsed=Int(Date().timeIntervalSince(start)*1000)
            guard window.attachedSheet==nil,
              let id=try await js(b,"return d('.nr-cloud-reading')?.dataset.provider") as? String,
              ["openai","anthropic"].contains(id),consulted.insert(id).inserted else {throw Problem.unexpected}
            let model=id=="anthropic" ? "claude-haiku-5-5":"gpt-5.4-nano"
            guard let answer=try await reading(b,label:id,model:model,cached:false),runningService() else {throw Problem.unexpected}
            let link=try await js(b,"return d('.nr-affinity')?.textContent||''") as? String ?? ""
            let personalized=link.contains("deportes")
            emit(["provider":id,"title":"Haikyuu!!","model":answer.model,"tokens_in":answer.sent,"tokens_out":answer.received,
                "elapsed_ms":elapsed,"line":answer.line,"themes":answer.themes,"personalized":personalized,"automatic":true])
            try await capture(b,"chat")
            stage="complete"
            return personalized
        }
        if mode=="manage" {
            stage="open_profile"
            guard Set(SecondOpinion.providers)==Set(["openai","anthropic"]) else {throw Problem.unexpected}
            try await js(b,"nekoCommand('profile')")
            try await until(b,"d('.ns-forget-api')",8)
            try await js(b,"d('.ns-forget-api').scrollIntoView({block:'center'})")
            try await Task.sleep(for:.milliseconds(750))
            _=try await snapshot(b.view,named:"profile")
            stage="forget"
            try await js(b,"d('.ns-forget-api').click()")
            try await until(b,"!d('.ns-forget-api') && d('.ns-session-cleared small')?.textContent.includes('borradas')",5)
            guard SecondOpinion.providers.isEmpty,!runningService() else {throw Problem.unexpected}
            emit(["credentialsCleared":true,"attempted":false])
            try await js(b,"d('.ns-dismiss').click()")
            try await until(b,"!d('.ns-studio')",5)
        }
        let live=mode != "preflight" && mode != "manage"
        if !live {try checkHealth()}
        if !live {
            try await openCard(b,"naruto")
            try await click(b,label:"Profundizar")
            stage="credentials"
            try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",5)
            guard consulted.isEmpty,window.attachedSheet==nil,SecondOpinion.providers.isEmpty,
              try await js(b,"return !d('.nr-cloud-reading')") as? Bool==true else {throw Problem.unexpected}
            emit(["localFallback":true,"attempted":false,"dialogs":0])
        } else {
            var ok=true
            for (id,slug,title,model) in [("openai","barakamon","Barakamon","gpt-5.4-nano"),("anthropic","naruto","Naruto","claude-haiku-5-5")] {
                if ![id,"both"].contains(mode) && !(mode=="compact" && id=="openai"){continue}
                active=id
                try await openCard(b,slug)
                try await click(b,label:"Profundizar")
                stage="generation"
                let start=Date()
                try await until(b,"d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'",75)
                guard window.attachedSheet==nil,consulted.insert(id).inserted else {throw Problem.unexpected}
                let ms=Int(Date().timeIntervalSince(start)*1000)
                guard let answer=try await reading(b,label:id,model:model,cached:false),runningService() else {
                    let failure=try await js(b,"return d('.nr-cloud-status')?.textContent||''") as? String ?? ""
                    emit(["provider":id,"sent":true,"reason":SecondOpinion.Failure(rawValue:failure)?.rawValue ?? "invalid_response"])
                    ok=false
                    try await close(b)
                    continue
                }
                emit(["provider":id,"ok":true,"title":title,"model":answer.model,"tokens_in":answer.sent,
                      "tokens_out":answer.received,"line":answer.line,"themes":answer.themes,"elapsed_ms":ms,"automatic":true])
                try await capture(b,slug+"-"+id)
                try await close(b)
                try await openCard(b,slug)
                let then=Date()
                try await click(b,label:"Profundizar")
                stage="cache"
                for _ in 0..<160 {
                    guard window.attachedSheet==nil else {throw Problem.unexpected}
                    if try await js(b,"return d('.nr-cloud-controls')?.getAttribute('aria-busy')==='false'") as? Bool == true {break}
                    try await Task.sleep(for:.milliseconds(20))
                }
                let elapsed=Int(Date().timeIntervalSince(then)*1000)
                let hit=try await reading(b,label:id,model:model,cached:true)
                guard hit==answer,runningService(),window.attachedSheet==nil else {throw Problem.unexpected}
                emit(["provider":id,"cached":true,"elapsed_ms":elapsed])
                try await close(b)
            }
            if !ok{return false}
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
        stage="naruto"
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
        let model:String,sent:Int,received:Int,line:String,themes:[String]
    }
    static func reading(_ b:Browser,label:String,model:String,cached:Bool) async throws ->Reading? {
        let check=try await js(b,"""
            const cards=[...document.querySelectorAll('.nr-cloud-reading')].filter(block=>block.dataset.provider==='\(label)')
            if(cards.length!==1)return []
            const card=cards[0],m=card.dataset,meta=card.querySelector('.nr-engine')
            if(!d('.nr-cloud-controls button')?.disabled||!meta.textContent.includes(m.model)||meta.open||
               meta.querySelector('summary').textContent!==(m.cached==='true'?'Lectura guardada':'Cómo lo analicé'))return []
            return [m.model,m.tokensIn,m.tokensOut,m.cached,card.querySelector('.nr-line').textContent,...Array.from(card.querySelectorAll('.nr-tags span'),tag=>tag.textContent)]
            """) as? [String] ?? []
        guard check.count>=6,check[0]==model || (check[0].hasPrefix(model+"-") && check[0].dropFirst(model.count+1).allSatisfy({$0.isNumber || $0=="-"})),
              let sent=Int(check[1]),sent>0,let received=Int(check[2]),received>0,check[3]==String(cached),
              EditorialPolicy.validAssessment(themes:Array(check.dropFirst(5)),line:check[4]) else {return nil}
        return Reading(model:check[0],sent:sent,received:received,line:check[4],themes:Array(check.dropFirst(5)))
    }
}
