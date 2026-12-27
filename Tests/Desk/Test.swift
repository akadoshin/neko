import SwiftUI
import WebKit

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String) {
        if !condition {print("FALLO",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle() async throws {try await Task.sleep(for:.milliseconds(230))}
    static func capture(_ name:String,_ panel:NSWindow) throws {
        guard let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
              let hosted=panel.contentView,let rep=hosted.bitmapImageRepForCachingDisplay(in:hosted.bounds) else{return}
        hosted.cacheDisplay(in:hosted.bounds,to:rep)
        try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
    }
    static func run() async throws {
        let b=Browser(), win=DeskWindow()
        b.start()
        for _ in 0..<80 where !b.ready && b.error==nil {try await settle()}
        check(b.ready && !b.watching,"Inicio aislado")
        b.setMini(true)
        b.setSleep(30)
        check(!b.mini && b.desk.sleep==0,"Inicio sin vídeo no activa miniatura ni temporizador")
        let test:[String:Any]=["title":"Viaje al amanecer","mode":"media","label":"E7","seconds":356,"duration":1461,"paused":false,"next":true,"previous":true]
        b.handle("pulse",value:test)
        check(b.desk.current==nil,"Descartar datos sin reproductor")
        check(NekoMark.menu.isTemplate && NekoMark.menu.size.width==20,"Icono de la barra")
        win.show(true,browser:b)
        try await settle()
        guard let panel=NSApp.windows.first(where:{$0.title=="Panel de Neko"}) else{throw URLError(.cannotCreateFile)}
        func size(_ name:String) async throws {
            try await settle()
            guard let content=panel.contentView else{throw URLError(.cannotOpenFile)}
            let fitting=content.fittingSize
            print(name,"real",panel.frame.size,"esperado",fitting)
            try capture(name,panel)
            check(abs(panel.frame.width-344)<1 && abs(panel.frame.height-fitting.height)<2,"Tamaño ajustado de "+name)
        }
        try await size("inicio")
        b.handle("deskResume",value:test)
        check(b.desk.resume?.seconds==356 && b.desk.resume?.title=="Viaje al amanecer","Continuar desde el mismo segundo")
        try await size("continuar")
        b.handle("screen",value:"player")
        var duoSignals=[String]()
        b.onDuo={action,_ in duoSignals.append(action)}
        b.handle("pulse",value:test)
        b.handle("duo",value:nil)
        b.handle("duoAction",value:["type":"pause"])
        check(duoSignals==["pulse","duo","duoAction"],"Llegan el pulso, la apertura de la sala y la acción del usuario")
        b.duoEvent(["kind":"sync","seconds":2.5,"paused":true])
        let duoReceived=try await b.view.callAsyncJavaScript("return duoTest.kind==='sync' && duoTest.seconds===2.5 && duoTest.paused",arguments:[:],in:nil,contentWorld:b.world)
        check(duoReceived as? Bool==true,"El puente devuelve una orden estructurada al mundo aislado")
        b.command("mini")
        try await settle()
        let small=try await b.view.callAsyncJavaScript("return document.body.classList.contains('mini')",arguments:[:],in:nil,contentWorld:b.world)
        check(b.mini && small as? Bool==true && b.desk.current?.next==true,"Entrar en miniatura con barra sincronizada")
        try await size("activo")
        let running=NekoMark.playing(b.desk.current)
        check(running.isTemplate && running.size.width>20,"La barra incluye el indicador de avance")
        let expanded=NSPanel(contentRect:NSRect(x:-10000,y:-10000,width:344,height:240),styleMask:[.borderless],backing:.buffered,defer:false)
        let hosted=NSHostingView(rootView:DeskControls(b:b,desk:b.desk,floating:false))
        expanded.contentView=hosted
        expanded.setContentSize(hosted.fittingSize)
        try await settle()
        try capture("barra",expanded)
        check(expanded.frame.width==344 && expanded.frame.height>220,"El panel de barra muestra los controles")
        b.handle("pulse",value:test.merging(["title":String(repeating:"Una historia muy larga · ",count:8),"paused":true]){_,new in new})
        b.setSleep(15)
        check(b.desk.sleep==15 && b.desk.deadline != nil,"Programar la pausa")
        try await size("pausa")
        check(NekoMark.playing(b.desk.current).tiffRepresentation != running.tiffRepresentation,"Pausa diferenciada en la barra")
        b.setSleep(-1)
        check(b.desk.sleep == -1 && b.desk.deadline==nil,"El fin de episodio sustituye al reloj")
        b.handle("sleepDone",value:nil)
        check(b.desk.sleep==0,"El temporizador de episodio se usa una sola vez")
        b.setSleep(30)
        b.setSleep(0)
        b.expireSleep()
        b.command("rewind")
        b.command("forward")
        b.command("toggle")
        b.command("next")
        b.setSleep(45)
        b.expireSleep()
        b.expireSleep()
        try await settle()
        let received=try await b.view.callAsyncJavaScript("return received.map(item=>item[0]).join(',')",arguments:[:],in:nil,contentWorld:b.world)
        check(received as? String=="sleepEnd,sleepOff,rewind,forward,toggle,next,pause","Órdenes sin duplicados y una única pausa")
        b.handle("screen",value:"player")
        check(b.mini && b.desk.current==nil,"El paso al siguiente mantiene la ventana y limpia la ficha")
        b.setSleep(60)
        b.handle("screen",value:"home")
        check(!b.mini && !b.watching && b.desk.sleep==0 && b.desk.deadline==nil,"Cerrar el reproductor restaura la ventana y cancela la pausa")
        b.handle("deskResume",value:NSNull())
        check(b.desk.resume==nil,"Eliminar la tarjeta de progreso")
        win.show(false,browser:b)
        check(panel.contentView==nil,"Liberar el panel de escritorio")
        check(PlaybackDesk.Item(["title":String(repeating:"x",count:1025)])==nil,"Límite de texto en la barra")
        let corrupt=PlaybackDesk.Item(["title":"Ejemplo","seconds":Double.nan,"speed":-22,"duration":Double.infinity])
        check(corrupt?.seconds==0 && corrupt?.duration==0 && corrupt?.speed==1,"Ignorar tiempos no válidos")
        print("Pruebas de panel superadas",total)
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)}catch{print(error);exit(2)}
        }
        app.run()
    }
}
