import SwiftUI
import WebKit
enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String){
        if !condition {print("FALLO",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle(_ ms:Int=280) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func run() async throws {
        let b=Browser()
        let tv=TVController()
        let win=NSWindow(contentRect:NSRect(x:-11000,y:-11000,width:920,height:590),
                         styleMask:[.titled,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        win.contentView=b.view
        tv.attach(b)
        b.start()
        for _ in 0..<120 where !b.ready && b.error==nil {try await settle(100)}
        check(b.ready && !b.watching && tv.panel==nil,"Inicio aislado sin transmitir")
        check(b.view.configuration.allowsAirPlayForMediaPlayback,"Permiso de reproducción AirPlay de WebKit")
        check(TVController.castPage?.isFileURL==true,"Chrome recibe una página local")
        check(TVController.Settings.sound.url.scheme=="x-apple.systempreferences" && TVController.Settings.screens.url.scheme=="x-apple.systempreferences","Ajustes nativos de macOS")
        func size(_ name:String) async throws {
            try await settle(460)
            guard let panel=tv.panel,let content=panel.contentView else{throw URLError(.cannotOpenFile)}
            let frame=panel.frame.size
            print(name,frame,content.fittingSize)
            if let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
               let rep=content.bitmapImageRepForCachingDisplay(in:content.bounds){
                content.cacheDisplay(in:content.bounds,to:rep)
                try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
            }
            check(abs(frame.width-388)<1 && frame.height<590 && abs(frame.height-content.fittingSize.height)<2,"Panel adaptable "+name)
        }
        func air(_ active:Bool,_ compatible:Bool){
            b.handle("airplay",value:["active":active,"compatible":compatible])
        }
        func received() async throws -> String {
            try await b.view.callAsyncJavaScript("return received.map(i=>i[0]).join(',')",arguments:[:],in:nil,contentWorld:b.world) as? String ?? ""
        }
        air(true,true)
        b.command("cast")
        check(!b.wireless && !b.supportsAirPlay && tv.panel==nil,"Descartar avisos sin reproductor")
        b.handle("screen",value:"player")
        let pulse:[String:Any]=["title":"El tren de medianoche","label":"E3","mode":"media","seconds":528.0,"duration":1420.0,"paused":false,"next":true,"previous":true]
        b.handle("pulse",value:pulse)
        b.handle("cast",value:nil)
        try await size("destinos")
        b.handle("airplay",value:["active":"sí"])
        check(!b.wireless && !b.supportsAirPlay,"La señal incompleta se ignora")
        air(false,true)
        try await size("opciones")
        check(b.supportsAirPlay && !b.wireless,"La compatibilidad no indica una conexión")
        tv.picker()
        try await settle()
        check(try await received()=="pickAirPlay","Abrir selector sin establecer una ruta")
        air(true,true)
        b.command("cast")
        try await size("inalambrico")
        check(b.wireless && !tv.output.active,"El aviso de WebKit actualiza el mando")
        let screen=NSScreen.screens[0]
        tv.send(to:screen)
        try await settle()
        check(!tv.output.active && !tv.busy,"Nunca se mezclan salida directa y presentación")
        air(false,false)
        b.command("cast")
        let original=win.frame
        tv.send(to:screen)
        try await size("mando")
        check(b.presenting && tv.output.active && win.styleMask == .borderless,"Neko entra en presentación")
        tv.collapse()
        try await size("compacto")
        check(tv.compact && tv.panel!.frame.height<=84 && tv.output.active,"Reducir el mando mantiene la TV")
        b.command("cast")
        check(!tv.compact && tv.output.active,"Recuperar el mando desde el menú")
        b.command("toggle");b.command("forward");b.command("rewind")
        try await settle()
        check(try await received()=="pickAirPlay,tvOn,toggle,forward,rewind","Los mandos se dirigen al mismo visor")
        b.handle("fullscreen",value:nil)
        try await settle()
        check(win.styleMask.contains(.titled) && !tv.output.active && !b.presenting && original==win.frame,"Pantalla completa restaura la geometría")
        check(try await received().hasSuffix("tvOff"),"El reproductor recupera los controles normales")
        b.command("cast")
        tv.send(to:screen)
        try await settle()
        b.command("mini")
        check(!b.presenting && !tv.output.active && b.mini,"Miniatura retira la ventana de la TV")
        b.command("cast")
        tv.send(to:screen)
        try await settle(600)
        check(!b.mini && b.presenting && tv.output.active,"Presentar desde miniatura")
        b.handle("screen",value:"player")
        check(b.presenting && tv.output.active,"La presentación continúa al cambiar de episodio")
        b.handle("screen",value:"home")
        check(!b.presenting && !tv.output.active && tv.panel==nil && !b.watching,"Salir al catálogo cierra el mando y retira la ventana")
        b.handle("screen",value:"player")
        b.command("mini")
        b.command("cast")
        tv.send(to:screen)
        b.handle("screen",value:"saved")
        try await settle(640)
        check(!tv.busy && !tv.output.active && tv.panel==nil,"Salir mientras se restaura la miniatura cancela el envío")
        print("Pruebas del mando superadas",total)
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
