import SwiftUI

@main @MainActor private struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String){
        guard condition else{print("FAIL",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle(_ ms:Int=230) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func run() async throws {
        let a=DuoRoom(),b=DuoRoom(),w=DuoWindow(),other=DuoWindow()
        var refreshes=0
        a.refreshHousehold={refreshes+=1}
        w.show(a)
        func capture(_ name:String,_ window:DuoWindow) async throws {
            try await settle(350)
            guard let panel=window.panel,let view=panel.contentView else{throw URLError(.cannotCreateFile)}
            print(name,view.bounds.size,view.fittingSize)
            if let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
               let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds) {
                view.cacheDisplay(in:view.bounds,to:rep)
                try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
            }
            check(view.bounds.width==378 && (320...635).contains(view.bounds.height) && abs(view.bounds.height-view.fittingSize.height)<2 && view.fittingSize.width<=379,"Fitted size "+name)
        }
        try await capture("crear",w)
        check(refreshes==1,"Opening the panel refreshes the household inbox")
        let code=DuoInvitation.make(address:DuoRoom.managedAddress,remote:true).text
        a.householdInvite(code,from:"Nova")
        try await capture("household",w)
        check(a.phase == .idle && a.invitationHeading.contains("Nova"),"Invitation stays pending until explicit acceptance")
        a.householdInvite(nil)
        a.acceptHousehold()
        check(a.phase == .idle,"Accepting an expired notice never starts another room")
        check(DuoReaction.allCases.allSatisfy{ r in
            let layers=DuoInk.sticker(r)
            return layers.count>=4 && layers.allSatisfy{!$0.path.isEmpty && $0.path.boundingRect.width>3}
        },"Render all layers of six reaction cats")
        check(DuoInk.duo.count>=10 && DuoInk.duo.allSatisfy{!$0.path.isEmpty},"Full room logo")
        for sym in ["eye.slash","person.2.fill","ticket.fill","playpause.fill","arrow.uturn.backward","cup.and.saucer.fill"] {
            check(NSImage(systemSymbolName:sym,accessibilityDescription:nil) != nil,"Symbol "+sym)
        }
        a.create()
        for _ in 0..<50 where a.invitation.isEmpty {try await settle(60)}
        check(!a.invitation.isEmpty,"Ready invitation code")
        try await capture("espera",w)
        a.householdStatus=NekoLanguage.isEnglish ? "Invitation sent to the other profiles on this account." : "Invitación enviada a los demás perfiles de esta cuenta."
        try await capture("sent",w)
        a.householdStatus=""
        other.show(b)
        b.join(a.invitation)
        for _ in 0..<50 where a.phase != .paired || b.phase != .paired {try await settle(60)}
        check(a.phase == .paired && b.phase == .paired,"Two paired panels")
        let info:[String:Any]=["mode":"media","seconds":350.0,"duration":1450.0,"speed":1.0,"paused":true,"slug":"estacion","source":"jk","number":"7","title":"La estación de las luciérnagas","label":"Episodio 7","duoNext":"8"]
        a.input("pulse",info)
        try await capture("propuesta",w)
        a.propose()
        try await capture("invitacion",other)
        b.input("pulse",info)
        a.setMarathon(true);b.setMarathon(true)
        a.toggleReady()
        b.toggleReady()
        try await capture("cuenta",w)
        // The host starts its clock before the other window receives the message.
        for _ in 0..<65 where !a.active || !b.active {try await settle(70)}
        check(a.active && b.active,"Shared start")
        a.chat("¿Viste la luz en la ventana?")
        for _ in 0..<50 where b.messages.last?.text != "¿Viste la luz en la ventana?" {try await settle(20)}
        check(b.messages.last?.text=="¿Viste la luz en la ventana?","Message from host received")
        b.chat("Sí, ¡retrocedamos un poco!")
        for _ in 0..<50 where a.messages.last?.text != "Sí, ¡retrocedamos un poco!" {try await settle(20)}
        check(a.messages.last?.text=="Sí, ¡retrocedamos un poco!","Message from the guest received")
        b.react(.heart)
        try await capture("juntos",w)
        a.takeBreak()
        try await capture("pausa",other)
        check(a.paused && b.paused && b.messages.last?.text==NekoLanguage.text("Let's take a break. Be right back."),"Pause and warning received in the other window")
        a.input("screen")
        a.input("pulse",info.merging(["title":String(repeating:"Una serie cuyo nombre es muy largo ",count:5)]){_,new in new})
        try await capture("largo",w)
        a.leave()
        try await capture("fin",other)
        w.reset();other.reset()
        check(w.panel==nil && other.panel==nil,"Both panels released")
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
