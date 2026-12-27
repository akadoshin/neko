import Foundation
extension MikaScenarios {
    struct Question: Decodable {
        let id:String
        let q:String
        let follow:Bool?
        let shot:Bool?
    }
    static func batch(_ b:Browser) async throws -> Bool {
        let file=URL(fileURLWithPath:"questions.json")
        let questions=try JSONDecoder().decode([Question].self,from:Data(contentsOf:file))
        guard !questions.isEmpty,questions.first?.follow != true else {throw Problem.unexpected}
        for question in questions {
            guard question.id.range(of:"^[a-zA-Z][a-zA-Z0-9_]{1,39}$",options:.regularExpression) != nil else {throw Problem.unexpected}
            if question.follow != true && count>0 {
                stage="clearChat"
                try await js(b,"d('.ns-chat-head .ns-icon').click();d('.ns-confirm .ns-danger').click()")
                try await until(b,"!d('.ns-answer') && d('.ns-form input')",5)
            }
            let result=try await submit(b,question.id,question.q)
            if question.shot==true {try await capture(b,question.id,false)}
            let before=failures.count
            window.setContentSize(NSSize(width:860,height:550))
            try await until(b,"innerWidth===860")
            try await js(b,"d('.ns-answer:last-child').scrollIntoView({block:'start',behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            let small=try await inspect(b)
            layout(small)
            for field in ["view","body","scene"] {check(result[field] as? String==small[field] as? String,"compact."+field)}
            check(result["titles"] as? [String]==small["titles"] as? [String],"compact.cards")
            emit(["compact":question.id,"scene":small["scene"] ?? "","view":small["view"] ?? "","width":small["width"] ?? 0,"overflow":small["overflow"] ?? -1,"failed":Array(failures.dropFirst(before))])
            if question.shot==true && small["privateImages"] as? Int==0 {
                try await js(b,"d('.ns-answer:last-child').previousElementSibling.scrollIntoView({block:'start',behavior:'instant'})")
                try await Task.sleep(for:.milliseconds(300))
                _=try await snapshot(b.view,named:question.id+"-860")
            }
            window.setContentSize(NSSize(width:1280,height:805))
            try await until(b,"innerWidth===1280")
        }
        stage="complete"
        return failures.isEmpty && count==questions.count && routed==count && routingIDs.count==count
    }

    static func inspectBatch(_ b:Browser,turn:Obj,report:inout Obj) async throws {
        let items=turn["items"] as? [Obj] ?? []
        report["values"]=items.compactMap{$0["value"] as? Int}
        report["scores"]=items.compactMap{$0["score"] as? Double}
        report["facts"]=turn["facts"]
        report["ratings"]=turn["ratings"]
        let json=try await js(b,"""
        const root=d('.ns-answer:last-child'),feed=d('.ns-feed'),pos=feed.scrollTop
        const picks=[...root.querySelectorAll('.ns-pick')]
        for(const card of picks){
          const img=card.querySelector('.ns-open img')
          if(!img||img.complete&&img.naturalWidth>1)continue
          img.scrollIntoView({block:'center',behavior:'instant'})
          await new Promise(r=>setTimeout(r,50))
          await Promise.race([img.decode().catch(()=>{}),new Promise(r=>setTimeout(r,2600))])
        }
        feed.scrollTop=pos
        const scene=root.querySelector('.mk-scene')
        const visible=node=>node&&node.getBoundingClientRect().width>1&&node.getBoundingClientRect().height>1&&getComputedStyle(node).visibility==='visible'
        const cards=picks.map(card=>{
            const img=card.querySelector('.ns-open img')
            return {title:!!visible(card.querySelector('.ns-open strong')),image:!!visible(img),loaded:!!img&&img.complete&&img.naturalWidth>1,
                value:card.dataset.value,buttons:card.querySelectorAll('button:not([disabled])').length}
        })
        return JSON.stringify({text:scene?.innerText||'',cards})
        """) as? String ?? ""
        guard let ui=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? Obj else {throw Problem.unexpected}
        let cards=ui["cards"] as? [Obj] ?? []
        report["ui"]=ui
        check(cards.count==items.count,"rendered")
        check(cards.allSatisfy{$0["title"] as? Bool==true && $0["image"] as? Bool==true},"artworkLayout")
        check(cards.allSatisfy{($0["buttons"] as? Int ?? 0)>0},"actionable")
        check(Companion.status=="available","localModel")
        check(turn["fallback"] as? Bool != true,"fallback")
    }
}
