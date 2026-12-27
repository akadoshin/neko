import Foundation

@main @MainActor private struct TransferTest {
    static var total=0
    static let fm=FileManager.default
    static func check(_ test:Bool,_ text:String){
        guard test else{print("FALLO",text);exit(1)}
        total+=1;print("OK",text)
    }
    static func until(_ label:String,_ test:()->Bool) async throws {
        for _ in 0..<200 where !test(){try await Task.sleep(for:.milliseconds(25))}
        check(test(),label)
    }
    static func main() async throws {
        #if !CHECKS
        for link in ["http://127.0.0.1:8787/clip","https://127.0.0.1/clip","http://cdn.example.com/clip",
                     "https://192.168.1.3/clip","https://[::1]/clip","https://example.local/clip","https://localhost/clip",
                     "https://localhost.localdomain/clip","https://home/clip","file:///film.mp4","https://a:b@cdn.example.com/clip",
                     "https://cdn.example.com:444/clip","https://cdn.example.com/clip.mpd","https://cdn.example.com/clip.m3u8?q=1",
                     "https://cdn.example.com/clip.m4s","blob:https://cdn.example.com/clip",
                     "https://cdn.example.com/","https://cdn.example.com/index.m3u8/segment",
                     "https://cdn.example.com/watch?type=hls","https://cdn.example.com/play?format=DASH&quality=720",
                     "https://cdn.example.com/v?path=main%2Em3u8","https://cdn.example.com/page.html?file=test.mp4"] {
            check(!OfflineTransfer.allowed(URL(string:link)!),"Descartar dirección ajena a la descarga \(total+1)")
        }
        for media in ["clip.mp4","movie.mov","e1.m4v","watch?example=A%2FB"] {
            check(OfflineTransfer.allowed(URL(string:"https://cdn.example.com/"+media)!),"Formato público \(media)")
        }
        print("Validación de producción · \(total) comprobaciones superadas")
        #else
        let root=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        func local(_ path:String)->URL {root.appendingPathComponent(path)}
        let original=try Data(contentsOf:local("fixture.mp4"))
        let port=try String(contentsOf:local("port"),encoding:.utf8)
        func address(_ route:String)->URL {URL(string:"http://127.0.0.1:\(port)/"+route)!}
        func partial()->URL? {try? fm.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).first{$0.lastPathComponent.hasPrefix(".neko-")}}
        let job=OfflineTransfer()
        var result:Result<URL,Error>?
        var progress=[Int64]()
        var expected:Int64?
        var completions=0
        job.progress={ count,length in progress.append(count);expected=length }
        job.finished={result=$0;completions+=1}
        let target=local("download.mp4")
        let orphan=local(".neko-"+UUID().uuidString+".mp4")
        try original.write(to:orphan)
        try fm.setAttributes([.modificationDate:Date(timeIntervalSinceNow:-172800)],ofItemAtPath:orphan.path)
        job.start(address("slow"),to:target)
        try await until("Primer progreso de red"){progress.last ?? 0 > 0}
        check(!fm.fileExists(atPath:orphan.path),"Limpiar residuos antiguos de una interrupción")
        check(!fm.fileExists(atPath:target.path) && partial() != nil,"No publicar el archivo en curso")
        check(expected==Int64(original.count),"Longitud comunicada al usuario")
        job.pause()
        try await Task.sleep(for:.milliseconds(160))
        let pending=try partial()!.resourceValues(forKeys:[.fileSizeKey]).fileSize
        let previous=progress.count
        try await Task.sleep(for:.milliseconds(340))
        let unchanged=try partial()!.resourceValues(forKeys:[.fileSizeKey]).fileSize
        check(pending==unchanged && pending != original.count && progress.count==previous && result==nil,"La pausa también detiene las escrituras en disco")
        job.resume()
        try await until("Finalizar tras reanudar"){result != nil}
        let output=try result!.get()
        let saved=try Data(contentsOf:output)
        check(saved==original && output==target && completions==1,"Vídeo H.264 íntegro publicado una sola vez")
        check(abs(job.duration-5)<0.1 && progress==progress.sorted() && progress.last==Int64(original.count),"Duración y progreso finales")
        check(partial()==nil,"Sin archivo temporal tras publicar")
        result=nil
        job.start(address("video"),to:target)
        try await until("Rechazar un destino ocupado"){result != nil}
        let stillPresent=try Data(contentsOf:output)
        check((try? result!.get())==nil && stillPresent==original,"Se conserva la copia anterior")
        try fm.removeItem(at:output)
        result=nil
        job.start(address("signed?example=A%2FB&n=7"),to:target)
        try await until("Ruta directa con parámetros codificados"){result != nil}
        check((try? result!.get())==target,"El servidor confirmó la ruta original sin cookies")
        try fm.removeItem(at:target)
        result=nil
        progress=[]
        let count=completions
        job.start(address("slow"),to:target)
        try await until("Descarga cancelable"){progress.count>0}
        job.pause()
        job.cancel()
        try await until("Cancelar en pausa borra la copia parcial"){partial()==nil}
        try await Task.sleep(for:.milliseconds(125))
        check(count==completions && result==nil && !fm.fileExists(atPath:target.path),"Cancelación silenciosa y sin archivos finales")
        for bad in ["failed","redirect","hls","partial","html","fake","truncated","broken","audio","huge","ambiguous","unsized","encoded"]{
            result=nil
            job.start(address(bad+"?example=NO-MOSTRAR"),to:target)
            try await until("Respuesta de prueba \(bad)"){result != nil}
            guard case .failure(let error)=result else{print("FALLO se guardó",bad);exit(1)}
            check(partial()==nil && !fm.fileExists(atPath:target.path) && !error.localizedDescription.contains("NO-MOSTRAR"),"Rechazo limpio de \(bad)")
        }
        let alias=local("link.mp4")
        try fm.createSymbolicLink(at:alias,withDestinationURL:local("fixture.mp4"))
        let invalid=try? await OfflineTransfer.validateFile(alias)
        check(invalid==nil,"Rechazo de enlace simbólico en importación")
        print("Descarga local · \(total) comprobaciones superadas")
        #endif
    }
}
