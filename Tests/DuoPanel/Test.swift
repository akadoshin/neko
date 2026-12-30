import SwiftUI

@main @MainActor private struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String){
        guard condition else{print("FAIL",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle(_ ms:Int=230) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func descendants(_ view:NSView)->[NSView] {
        [view]+view.subviews.flatMap{descendants($0)}
    }
    static func positions(){
        let external=NSRect(x:-1920,y:105,width:1920,height:980)
        let small=NSRect(x:0,y:58,width:1024,height:505)
        let compact=NSSize(width:378,height:104),expanded=NSSize(width:378,height:570)
        for anchor in [DuoPosition.topLeft,.topRight,.bottomLeft,.bottomRight]{
            let folded=anchor.frame(for:compact,in:external)
            let open=anchor.frame(for:expanded,in:external)
            check(external.contains(open) && open.contains(folded) && DuoPosition(frame:folded,in:external)==anchor,
                  "Expanding keeps the selected corner")
            check(small.contains(anchor.frame(for:expanded,in:small)),"Moving to a short display keeps panel in bounds")
        }
        let dragged=NSRect(x:-1602,y:563,width:378,height:104)
        let saved=DuoPosition(frame:dragged,in:external).saved
        check(DuoPosition(saved:saved).frame(for:compact,in:external)==dragged,"Restore a dragged panel")
        check(small.contains(DuoPosition(saved:saved).frame(for:compact,in:small)),"Restore after unplugging a display")
        check(DuoPosition(saved:[.nan,0]) == .topRight,"Recover from invalid position")
    }
    static func run() async throws {
        if let language=ProcessInfo.processInfo.environment["NEKO_DUOTEST_LANGUAGE"] {
            UserDefaults.standard.register(defaults:[NekoLanguage.key:language])
        }
        positions()
        let suite="duo-panel-tests-"+UUID().uuidString
        let defaults=UserDefaults(suiteName:suite)!
        defer {defaults.removePersistentDomain(forName:suite)}
        let a=DuoRoom(),b=DuoRoom(),w=DuoWindow(defaults:defaults),other=DuoWindow(defaults:defaults)
        var refreshes=0
        a.refreshHousehold={refreshes+=1}
        w.show(a)
        func capture(_ name:String,_ window:DuoWindow,compact:Bool=false) async throws {
            try await settle(350)
            guard let panel=window.panel,let view=panel.contentView else{throw URLError(.cannotCreateFile)}
            func dragReady()->Bool {
                view.layoutSubtreeIfNeeded()
                guard let handle=descendants(view).first(where:{$0.identifier?.rawValue=="DuoDragHandle"}) else{return false}
                let center=handle.convert(NSPoint(x:handle.bounds.midX,y:handle.bounds.midY),to:view.superview)
                return handle.bounds.width>160 && handle.bounds.height>=32 && view.hitTest(center) === handle
            }
            // SwiftUI reports the content size before AppKit applies it to the floating panel.
            for _ in 0..<50 {
                if dragReady() && abs(view.bounds.height-view.fittingSize.height)<2 {break}
                try await settle(20)
            }
            check(dragReady(),"Title receives drag events "+name)
            print(name,view.bounds.size,view.fittingSize)
            if let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
               let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds) {
                view.cacheDisplay(in:view.bounds,to:rep)
                try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
            }
            let heights:ClosedRange<CGFloat>=compact ? 92...125:320...635
            check(view.bounds.width==378 && heights.contains(view.bounds.height) && abs(view.bounds.height-view.fittingSize.height)<2 && view.fittingSize.width<=379,"Fitted size "+name)
        }
        try await capture("crear",w)
        check(refreshes==1,"Opening the panel refreshes the household inbox")
        w.state.place?(.bottomLeft)
        check(w.position == .bottomLeft && DuoWindow(defaults:defaults).position == .bottomLeft,"Panel position persists")
        let code=DuoInvitation.make(address:DuoRoom.managedAddress,remote:true).text
        a.householdInvite(code,from:"Nova")
        try await capture("household",w)
        check(a.phase == .idle && a.invitationHeading.contains("Nova"),"Invitation stays pending until explicit acceptance")
        a.householdInvite(nil)
        a.acceptHousehold()
        check(a.phase == .idle,"Accepting an expired notice never starts another room")
        check(DuoReaction.allCases.count==12 && DuoReaction.allCases.allSatisfy{ r in
            let layers=DuoInk.sticker(r)
            return layers.count>=4 && layers.allSatisfy{!$0.path.isEmpty && $0.path.boundingRect.width>3}
        },"Render both pages of reaction cats")
        check(DuoInk.duo.count>=10 && DuoInk.duo.allSatisfy{!$0.path.isEmpty},"Full room logo")
        for sym in ["arrow.down.right.and.arrow.up.left","arrow.up.and.down.and.arrow.left.and.right","bubble.left.and.bubble.right.fill","person.2.fill","person.wave.2","ticket.fill","playpause.fill","arrow.uturn.backward","cup.and.saucer.fill"] {
            check(NSImage(systemSymbolName:sym,accessibilityDescription:nil) != nil,"Symbol "+sym)
        }
        let phrases=DuoQuickPhrase.allCases
        check(phrases.contains(.check) && phrases.contains(.here) && Set(phrases.map(\.text)).count==phrases.count,
              "Quick phrases include a check-in and a voluntary response")
        for choice in DuoPlan.allCases {
            check(NSImage(systemSymbolName:choice.symbol,accessibilityDescription:nil) != nil && !choice.hint.isEmpty,
                  "Status has an icon and accessible explanation "+choice.rawValue)
        }
        for phrase in phrases {
            let count=phrase.text.unicodeScalars.count
            let draft=String(repeating:"✨",count:239-count)
            check(phrase.inserting(into:" \n ")==phrase.text && phrase.inserting(into:"  ✨ ")=="✨ "+phrase.text,
                  "A quick phrase appends to an editable draft")
            check(phrase.inserting(into:draft)?.unicodeScalars.count==240 && phrase.inserting(into:draft+"✨")==nil,
                  "A phrase fits exactly or is refused in full")
        }
        a.create()
        for _ in 0..<50 where a.invitation.isEmpty {try await settle(60)}
        check(!a.invitation.isEmpty,"Ready invitation code")
        try await capture("espera",w)
        a.householdStatus=NekoLanguage.isEnglish ? "Invitation sent to the other profiles on this account." : "Invitación enviada a los demás perfiles de esta cuenta."
        try await capture("sent",w)
        a.householdStatus=""
        other.show(b)
        let sent=a.roomLink
        b.previewInvitation(sent)
        try await capture("preview",other)
        check(b.phase == .idle,"Preview does not join a private room")
        b.join(sent)
        for _ in 0..<50 where a.phase != .paired || b.phase != .paired {try await settle(60)}
        check(a.phase == .paired && b.phase == .paired,"Two paired panels")
        try await capture("paired-empty",w)
        let info:[String:Any]=["mode":"media","seconds":350.0,"duration":1450.0,"speed":1.0,"paused":true,"slug":"estacion","source":"jk","number":"7","title":"La estación de las luciérnagas","label":"Episodio 7","duoNext":"8"]
        a.input("pulse",info)
        try await capture("propuesta",w)
        a.propose()
        try await capture("invitacion",other)
        b.input("pulse",info)
        // Wait for the proposal and its acknowledgement, not a snapshot delay.
        for _ in 0..<200 where !b.matches || !a.peerLoaded {try await settle(20)}
        check(b.matches && a.peerLoaded,"Both panels acknowledge the same episode before ready")
        a.setMarathon(true);b.setMarathon(true)
        a.toggleReady()
        b.toggleReady()
        try await capture("cuenta",w)
        // The host starts its clock before the other window receives the message.
        for _ in 0..<115 where !a.active || !b.active {try await settle(70)}
        check(a.active && b.active,"Shared start")
        try await capture("compact",w,compact:true)
        check(w.state.compact && other.state.compact,"Starting playback folds the console")
        a.chat("¿Viste la luz en la ventana?")
        for _ in 0..<50 where b.messages.last?.text != "¿Viste la luz en la ventana?" {try await settle(20)}
        check(b.messages.last?.text=="¿Viste la luz en la ventana?","Message from host received")
        b.chat("Sí, ¡retrocedamos un poco!")
        for _ in 0..<50 where a.messages.last?.text != "Sí, ¡retrocedamos un poco!" {try await settle(20)}
        check(a.messages.last?.text=="Sí, ¡retrocedamos un poco!","Message from the guest received")
        b.react(.heart)
        try await settle()
        check(w.state.hasActivity,"New activity visible while compact")
        w.state.compact=false
        other.state.compact=false
        try await capture("chat",w)
        check((w.panel?.frame.height ?? 999)<410,"Chat fits without the full console")
        if let original=a.messages.first {
            a.beginReply(to:original)
            try await capture("reply-draft",w)
            check(a.replyingTo==original.id,"Reply opens with the selected message")
            a.chat(NekoLanguage.isEnglish ? "Exactly this moment!":"¡Justo este momento!")
            try await capture("reply",other)
            check(b.messages.last?.replyTo==original.id && a.replyingTo==nil,"Quote carried in both chats")
        }
        w.state.controlsExpanded=true
        try await capture("juntos",w)
        check(!w.state.hasActivity,"Opening chat clears the unread dot")
        let sentCount=a.messages.count
        w.state.draft=DuoQuickPhrase.heart.inserting(into:"♥")!
        try await capture("phrase-draft",w)
        check(a.messages.count==sentCount,"Picking a phrase never sends automatically")
        w.state.draft="I noticed something…"
        w.state.compact=true
        try await settle()
        w.panel?.orderOut(nil)
        w.show(a)
        w.state.compact=false
        try await settle()
        check(w.state.draft=="I noticed something…" && w.position == .bottomLeft && a.active,"Draft and position survive folding and reopening")
        let fullHeight=w.state.maxHeight
        w.state.maxHeight=455
        try await capture("short",w)
        check((w.panel?.frame.height ?? 999)<=455,"Room scrolls on short screens")
        w.state.maxHeight=fullHeight
        w.state.controlsExpanded=false
        a.takeBreak()
        try await capture("pausa",other)
        check(a.paused && b.paused && b.messages.last?.text==NekoLanguage.text("Let's take a break. Be right back."),"Pause and warning received in the other window")
        check(a.canResumeBreak && b.partnerAway,"Resume only offered to whoever paused")
        try await capture("return",w)
        a.returnFromBreak(resume:false)
        try await settle()
        check(a.paused && b.paused && !b.partnerAway,"Return can leave both players paused")
        for i in 1...8 {a.chat("Message \(i)")}
        try await settle(450)
        guard let view=w.panel?.contentView,
              let scroll=descendants(view).compactMap({$0 as? NSScrollView}).first(where:{abs($0.bounds.height-132)<1}),
              let document=scroll.documentView else {
            check(false,"Missing native chat scroll view")
            return
        }
        let clip=scroll.contentView
        b.chat("Still following")
        for _ in 0..<50 where a.messages.last?.text != "Still following" {try await settle(20)}
        try await settle()
        check(a.messages.last?.text=="Still following" && clip.bounds.minY>20 && abs(clip.bounds.maxY-document.bounds.maxY)<2,"Chat follows incoming messages at the end")
        clip.scroll(to:NSPoint(x:0,y:0))
        scroll.reflectScrolledClipView(clip)
        try await settle()
        b.chat("A new message")
        for _ in 0..<50 where a.messages.last?.text != "A new message" {try await settle(20)}
        try await settle()
        check(a.messages.last?.text=="A new message" && document.bounds.height>132 && clip.bounds.minY<20,"Reading earlier messages keeps the scroll position")
        check(a.canPlan && b.canPlan,"Both partners can express a preference")
        a.setPlan(.done)
        try await capture("chat-decision",w)
        check(!a.marathon && !a.canChooseNext && a.active,"Calling it a night does not interrupt this episode")
        a.setPlan(nil)
        a.setMarathon(true)
        w.state.compact=true
        b.setPlan(.here)
        for _ in 0..<50 where a.peerPlan != .here {try await settle(20)}
        try await capture("compact-status",w,compact:true)
        check(a.peerPlan == .here && w.state.hasActivity,"A check-in reaches the compact dock")
        w.state.compact=false
        b.setPlan(.choose)
        for _ in 0..<50 where a.peerPlan != .choose {try await settle(20)}
        let finished=info.merging(["mode":"ended","seconds":1450.0]){_,new in new}
        a.input("pulse",finished)
        b.input("pulse",finished)
        for _ in 0..<100 where !a.showPlans || !b.showPlans {try await settle(20)}
        check(a.showPlans && b.showPlans && !a.advancing && !b.advancing,"An alternate choice reveals decisions on both screens")
        try await capture("plans",w)
        a.setMarathon(false)
        check(!a.marathon && a.showPlans,"Opting out of autoplay preserves the end panel")
        check(a.breakScope != nil && !a.canPauseForBreak,"A break at the end only sends a notice")
        a.takeBreak()
        for _ in 0..<50 where !b.partnerAway {try await settle(20)}
        check(b.partnerAway && !a.canResumeBreak && !a.canChooseNext,"A break blocks the next selection without playback controls")
        try await capture("plans-away",w)
        a.returnFromBreak(resume:false)
        for _ in 0..<50 where b.partnerAway {try await settle(20)}
        check(!b.partnerAway && a.showPlans && b.showPlans,"Returning leaves both viewers free to choose")
        a.setPlan(.done)
        for _ in 0..<50 where b.peerPlan != .done {try await settle(20)}
        check(b.peerPlan == .done && !a.canChooseNext && a.phase == .paired,"Calling it a night keeps the chat open and stops another pick")
        try await capture("plans-done",w)
        w.state.maxHeight=455
        try await capture("plans-short",w)
        w.state.maxHeight=fullHeight
        check(w.state.draft=="I noticed something…","An unfinished chat draft survives episode decisions")
        a.setPlan(nil)
        a.input("screen")
        a.input("pulse",info.merging(["title":String(repeating:"Una serie cuyo nombre es muy largo ",count:5)]){_,new in new})
        try await capture("largo",w)
        a.leave()
        try await capture("fin",other)
        check(w.state.draft.isEmpty,"Leaving the room discards private drafts")
        w.reset();other.reset()
        check(w.panel==nil && other.panel==nil,"Both panels released")
        if let relay=ProcessInfo.processInfo.environment["NEKO_DUO_TEST_RELAY"],
           URLComponents(string:relay)?.host=="127.0.0.1" {
            let host=DuoRoom(testRelay:relay),guest=DuoRoom(testRelay:relay)
            defer {host.leave();guest.leave();w.reset();other.reset()}
            w.show(host)
            host.startDirected()
            for _ in 0..<50 where host.phase != .waiting {try await settle(60)}
            check(host.phase == .waiting && host.delivery == .link,"Private link waiting state")
            try await capture("waiting-link",w)
            host.leave()
            host.startDirected(toFriend:true)
            for _ in 0..<50 where host.phase != .waiting {try await settle(60)}
            host.markInvitationSent()
            check(host.delivery == .sent,"Friend-specific waiting state")
            try await capture("waiting-friend",w)
            other.show(guest)
            guest.acceptTogether(host.invitation)
            for _ in 0..<50 where host.phase != .paired || guest.phase != .paired {try await settle(60)}
            check(host.phase == .paired && guest.phase == .paired,"Both panels paired before choosing a title")
            try await capture("choose-host",w)
            try await capture("choose-guest",other)
        }
        print("Duo panel tests passed",total)
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)} catch {print(error);exit(2)}
        }
        app.run()
    }
}
