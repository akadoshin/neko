import Foundation

// La planificación y la presentación son locales. Esta capa no conoce claves ni llama a la red.
enum Director {
    typealias Object=[String:Any]
    static func handle(_ text:String) throws -> String {
        guard text.utf8.count<=16384,
              let request=try JSONSerialization.jsonObject(with:Data(text.utf8)) as? Object,
              let op=request["mode"] as? String else {throw SecondOpinion.Failure.invalid}
        let result:Object
        switch op {
        case "consensus": result=try Consensus.rank(request)
        case "route": result=try route(request)
        case "present": result=try present(request)
        case "select": result=try select(request)
        default: throw SecondOpinion.Failure.invalid
        }
        return String(decoding:try JSONSerialization.data(withJSONObject:result,options:.sortedKeys),as:UTF8.self)
    }

    private static func route(_ r:Object)throws -> Object {
        guard let message=r["message"] as? String,!message.isEmpty,message.utf8.count<=1700,
              let intent=r["intent"] as? String,["recommend","search","similar","taste","saved","continue","chat","identify"].contains(intent),
              let count=r["count"] as? Int,(0...4).contains(count) else {throw SecondOpinion.Failure.invalid}
        let clean=EditorialPolicy.fold(message).replacingOccurrences(of:#"[^\p{L}\p{N}]+"#,with:" ",options:.regularExpression)
            .trimmingCharacters(in:.whitespaces)
        func has(_ pattern:String)->Bool {clean.range(of:pattern,options:.regularExpression) != nil}
        func flag(_ key:String)->Bool {r[key] as? Bool == true}
        let direct=flag("direct")
        if !direct && intent=="chat" && flag("instructions") {
            return ["route":"guide","refs":[Int](),"engine":"catalog","steps":["guide"],"model":"apple"]
        }
        if !direct && intent=="identify" {
            return ["route":"identify","refs":[Int](),"engine":"catalog","steps":["clues","aliases","index","catalog"],"model":"apple"]
        }
        let literal=direct || (["search","similar"].contains(intent) && !flag("inherited"))
        var refs=[Int]()
        if !direct && (intent != "search" || !literal) {
            let numbers=["primero":0,"primera":0,"primer":0,"1":0,"uno":0,"una":0,
                         "segunda":1,"segundo":1,"2":1,"dos":1,"tercer":2,"tercero":2,"tercera":2,"3":2,"tres":2,
                         "cuarto":3,"cuarta":3,"4":3,"cuatro":3,"ultimo":count-1,"ultima":count-1]
            let words=clean.split(separator:" ").map(String.init)
            for (i,w) in words.enumerated() {
                guard let index=numbers[w],!refs.contains(index) else {continue}
                let before=i==0 ? "" : words[i-1]
                if ["una","uno"].contains(w) {continue}
                if ["1","2","3","4","dos","tres","cuatro"].contains(w) &&
                    (!["el","la","numero","opcion","y","entre","con","compara"].contains(before) ||
                      i+1<words.count && ["horas","hora","minutos","capitulos","episodios"].contains(words[i+1])) {continue}
                refs.append(index)
            }
        }
        let followLike=has(#"\b(?:como|parecid\w* a|similar\w* a|al estilo de)\b"#)
        let followWhy=has(#"\b(?:por que|explic\w*|de que (?:va|trata)|cuentame|hablame|que tiene|cuanto dura|mas detalles|amplia|por cual)\b"#)
        let compare=flag("compare") || has(#"\b(?:compara\w*|entre (?:las|los|estas|estos)|cual (?:dura|elijo|me conviene|recomiendas))\b"#)
        let hasReference=(!refs.isEmpty && (followLike || followWhy || compare || has(#"^(?:la|el|quiero la|quiero el) \w+$"#))) ||
            (count>0 && followWhy && !literal && has(#"\b(?:esa|ese|esta|este|elegiste|recomiendas|elegirias|la recomiendas|esa opcion|por que esa|por que ese|por que)\b"#))
        let inference=r["inference"] as? Object
        let proposed=inference?["intent"] as? String
        let reasoning=inference?["reasoning"] as? String
        let cloud=["openai","anthropic"].filter{(r["providers"] as? [String] ?? []).contains($0)}
        let remote=inference?["model"] as? String ?? ""
        var action=intent
        let save=has(#"^(?:mika )?(?:por favor )?(?:guarda(?:me)?|agrega(?:me)?|anade(?:me)?) (?:la |el )(?:opcion |numero )?(?:primera?|primero|segunda|segundo|tercera?|tercero|cuarta|cuarto|ultima|ultimo|[1-4])(?: (?:a|en) (?:mi |la )?lista)?(?: por favor)?$"#)
        let scores = ["higher","top","compare","score","tied","reviews","affinity","unsupported"].contains(r["ratingMode"] as? String ?? "")
        let facts=["rank","lookup","compare","interpret","unsupported"].contains(r["factMode"] as? String ?? "")
        if direct {action="similar"}
        else if scores {action="ratings"}
        else if facts {action="facts"}
        else if !literal && save {action=refs.count==1 && refs[0]>=0 && refs[0]<count ? "save":"clarify"}
        else if !literal && has(#"^(?:mika )?no (?:guardes|agregues|anadas)\b"#) {action="skip"}
        else if flag("conversation") && !literal {action="chat"}
        else if hasReference && (refs.contains(where:{$0<0 || $0>=count}) || count==0) {action="clarify"}
        else if hasReference && followLike {action="related"}
        else if compare && count>1 && (!literal || refs.count>1) {action="compare"}
        else if hasReference {action="focus"}
        else if !literal && compare && (count<2) && has(#"^compara(?:las|los|me|r)?(?: estas| estos| las| los| opciones| alternativas| titulos| peliculas| series| entre| si)*$"#) {action="clarify"}
        else if flag("trending") && !literal {action="trending"}
        else if flag("useProfile") && !literal {action="profile"}
        else if !literal && has(#"^(?:hola|hola mika|mika|buenas|buenas mika|buenas noches|buenos dias|ayuda|que puedes hacer|como me ayudas|como puedes ayudarme(?: a elegir que ver)?|como me puedes ayudar|gracias|muchas gracias|gracias mika)$"#) {action="hello"}
        // La interpretación solo puede seleccionar herramientas de lectura. Guardar y
        // las referencias posicionales se autorizan exclusivamente por el texto original.
        if action=="chat" && !flag("conversation") && !literal && flag("localEnabled"),
           let proposed, ["saved","continue","taste","recommend"].contains(proposed) {
            action=proposed
        }
        let open = ["recommend","chat","compare"].contains(action)
        let perspective = action=="ratings" && r["ratingMode"] as? String=="reviews" && flag("perspective") && flag("localEnabled")
        let measure = action=="facts" && flag("interpretFact") && flag("localEnabled")
        let interpret = measure || perspective || open && !flag("conversation") && !literal && flag("needsModel") && flag("localEnabled")
            && !has(#"^(?:compara(?:las|los|r)?|entre)\b"#)
        let steps:[String]
        switch action {
        case "hello","clarify","skip":steps=[]
        case "facts":
            steps=(measure ? ["interpret"]:[])+(r["factMode"] as? String=="unsupported" ? ["scope"]:["context","index","measure"])
        case "ratings":
            if r["ratingMode"] as? String=="reviews" {
                steps=["context","scores","reviews","catalog"]+(perspective ? ["interpret"]:[])
            } else {steps=["context","scores","catalog"]}
        case "save":steps=["context","library"]
        case "saved","continue":steps=["library"]
        case "profile","taste":steps=["profile","metadata","rank"]
        case "trending":steps=["trends","rank"]
        case "focus","compare":steps=["context","metadata"]
        case "search":steps=["aliases","catalog"]
        default:steps=["index","catalog","rank"]
        }
        var result:Object=["route":action,"refs":Array(refs.prefix(4)),"engine":interpret ? "apple":"catalog","steps":steps]
        // Una caída del modelo local no amplía los tipos de consulta que se
        // pueden proponer a una cuenta externa.
        let eligible=["chat","focus","compare","recommend","related","ratings","similar"].contains(action)
        let personal=has(#"\b(?:mi (?:lista|perfil|biblioteca|historial|progreso)|mis (?:gustos|preferencias|favoritos|generos)|donde (?:me )?quede)\b"#)
        if eligible && !personal && flag("analysis") && !cloud.isEmpty {
            let structured=has(#"\b(?:hipotesis|contrasta|argumentos|pros y contras|estructura)\b"#)
            let preferred=structured ? "openai":"anthropic"
            result["model"]=cloud.contains(remote) && reasoning=="deep" ? remote :
                (cloud.contains(preferred) ? preferred:cloud[0])
        } else if flag("localEnabled") && inference != nil {
            result["model"]=eligible && !personal && reasoning=="deep" && cloud.contains(remote) ? remote:"apple"
        } else if eligible, !personal, flag("remoteFallback"), let provider=cloud.first {
            result["model"]=provider
        }
        return result
    }

    private static func present(_ r:Object)throws -> Object {
        guard let items=r["items"] as? [Object],items.count<=4,let intent=r["intent"] as? String else {throw SecondOpinion.Failure.invalid}
        let route=r["route"] as? String ?? intent
        let budget=r["minutes"] as? Int ?? 0
        let hasTime=items.contains{($0["minutes"] as? Int ?? 0)>0}
        let layout:String
        if route=="facts" {layout="facts"}
        else if route=="ratings" {layout="ratings"}
        else if items.isEmpty {layout="empty"}
        else if route=="identify" {layout="search"}
        else if route=="focus" || route=="save" {layout="focus"}
        else if route=="compare" && items.count>=2 {layout="compare"}
        else if intent=="continue" {layout="continue"}
        else if budget>0 && hasTime {layout="time"}
        else if r["trending"] as? Bool == true {layout="trending"}
        else if ["taste","search","continue","saved","similar"].contains(intent) {layout=intent}
        else {layout="recommend"}
        let prefs=r["prefs"] as? Object ?? [:]
        let proof=items.map { item -> [String:String] in
            for field in ["themes","studio","genres"] {
                let preferred=Set((prefs[field] as? [String] ?? []).prefix(12).map(EditorialPolicy.fold))
                if let shared=(item[field] as? [String] ?? []).prefix(12).first(where:{!$0.isEmpty && preferred.contains(EditorialPolicy.fold($0))}) {
                    return ["kind":field,"value":String(shared.prefix(100))]
                }
            }
            return [:]
        }
        return ["layout":layout,"proof":proof]
    }

    private static func select(_ r:Object)throws -> Object {
        let allowed=["openai","anthropic"]
        let available=allowed.filter{(r["available"] as? [String] ?? []).contains($0)}
        let cached=available.filter{(r["cached"] as? [String] ?? []).contains($0)}
        let length=r["length"] as? Int ?? 0
        let n=r["genres"] as? Int ?? 0
        guard (30...1800).contains(length),(1...14).contains(n) else {throw SecondOpinion.Failure.invalid}
        let detailed=(length>=550 || n>=5 || r["deep"] as? Bool == true)
        let preferred=detailed ? "anthropic":"openai"
        let pool=cached.isEmpty ? (available.isEmpty ? allowed : available) : cached
        return ["provider":pool.contains(preferred) ? preferred:pool[0],
                "strategy":!cached.isEmpty ? "cache":(available.count==1 ? "configured":(detailed ? "detail":"compact"))]
    }
}
