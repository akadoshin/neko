import Foundation

#if !CHECKS
#error("Este banco trabaja exclusivamente en 127.0.0.1 y un directorio temporal")
#endif

@main @MainActor private struct Test {
    static var passed=0
    static func check(_ ok:Bool,_ label:String,line:UInt=#line) {
        guard ok else{print("FALLO",line,label);exit(1)}
        passed+=1
        print("OK",label)
    }
    static func until(_ label:String,_ ready:()->Bool,line:UInt=#line) async throws {
        for _ in 0..<400 {
            if ready(){break}
            try await Task.sleep(for:.milliseconds(20))
        }
        check(ready(),label,line:line)
    }
    static func failed(_ job:OfflineJob?)->Bool {
        guard let job,case .failed(let reason)=job.state else{return false}
        return !reason.isEmpty
    }
    static func main() async throws {
        let fm=FileManager.default
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let port=CommandLine.arguments[2]
        let root=area.appendingPathComponent("library",isDirectory:true)
        let source=area.appendingPathComponent("original.mp4")
        let videoBytes=Int64(try source.resourceValues(forKeys:[.fileSizeKey]).fileSize!)
        let slow=URL(string:"http://127.0.0.1:\(port)/slow.mp4?sig=solo-memoria")!
        let full=URL(string:"http://127.0.0.1:\(port)/full.mp4?sig=solo-memoria")!
        let otherID=UUID().uuidString.lowercased()
        func proposal(_ episode:String,_ origin:String="jk",_ title:String="Estación nocturna")->OfflineClip {
            var info:[String:Any]=["source":origin,"slug":"estacion","number":episode,
                                   "title":title,"label":"Episodio "+episode,"height":270,"presentation":"series"]
            info["url"]=full.absoluteString
            return OfflineClip.create(info,url:full)!
        }
        func containsURL(_ json:String)->Bool {
            let value=json.replacingOccurrences(of:"\\/",with:"/")
            return ["solo-memoria","127.0.0.1","http://","https://","file://",source.path,area.lastPathComponent].contains(where:{value.contains($0)})
        }
        check((try? OfflineShelf(root:root,profile:"../otro"))==nil,"Descartar perfiles sin identificación válida")
        let shelf=try OfflineShelf(root:root,profile:"main")
        let peer=try OfflineShelf(root:root,profile:otherID)
        let index=shelf.directory.appendingPathComponent("index.json")
        defer {shelf.shutdown();peer.shutdown()}
        check(shelf.clips.isEmpty && shelf.jobs.isEmpty && !shelf.preferLocal && shelf.used==0,"Estado inicial del perfil")
        check(shelf.directory != peer.directory,"Directorios independientes")
        let bad:[String:Any]=["source":"official","slug":"otra","number":"1","title":"Sin descarga"]
        check(OfflineClip.create(bad,url:full)==nil,"No convertir una ficha externa en un episodio descargable")
        check(proposal("2","hl").hidden && proposal("3","ht").hidden,"Conservar la marca privada del catálogo")
        check(proposal("4","jk","  Luz\u{202e}\n  ").title=="Luz","Sanear el título")
        let film=OfflineClip.create(["source":"av","slug":"film","number":"1","title":"Órbita","presentation":"film"],url:full)!
        check(film.presentation=="film" && film.key=="av/film/1","Conservar el formato de película")
        var changes=0
        shelf.onChange={changes+=1}
        let local=OfflineClip.own(source)!
        let copy=OfflineClip.own(source,title:"Otro nombre")!
        check(local.id != copy.id && local.key==copy.key && local.title=="original" && local.source=="local","El mismo original conserva su identidad aunque cambie el título")
        shelf.enqueue(local,url:source)
        shelf.enqueue(copy,url:source)
        check(shelf.jobs.count==1 && !shelf.notice.isEmpty,"Evitar una segunda importación en curso")
        try await until("Importar el MP4 y vaciar la cola"){shelf.jobs.isEmpty && shelf.clips.count==1}
        guard let (clip,url)=shelf.available(local.id) else{throw URLError(.fileDoesNotExist)}
        check(clip.id==local.id && clip.bytes==videoBytes && shelf.used==videoBytes && abs(clip.duration-30)<0.1,"Validar tamaño y duración con el decodificador")
        check(changes>0 && shelf.contains(copy) && !peer.contains(copy) && peer.available(local.id)==nil,"Actualizar la interfaz y aislar la copia del otro perfil")
        check(url != source && fm.contentsEqual(atPath:source.path,andPath:url.path),"El original y la copia coinciden en archivos distintos")
        shelf.enqueue(copy,url:source)
        check(shelf.jobs.isEmpty && shelf.clips.count==1 && !shelf.notice.isEmpty,"Evitar un duplicado ya guardado")
        shelf.setPreference(true)
        shelf.remember(local.id,seconds:8)
        check(shelf.preferLocal && !peer.preferLocal && shelf.clips.first?.seconds==0,"Preferencia independiente y progreso solo del vídeo activo")
        shelf.current=local.id
        shelf.remember(local.id,seconds:9.75)
        shelf.remember(local.id,seconds:Double.nan)
        shelf.remember(local.id,seconds:Double.infinity)
        shelf.remember(local.id,seconds:-15)
        shelf.remember(UUID(),seconds:24)
        check(shelf.clips.first?.remaining==9.75 && shelf.clips.first?.complete==false,"Reanudar en la posición válida e ignorar pulsos ajenos")
        shelf.remove(local.id)
        check(shelf.available(local.id) != nil,"No eliminar la copia en reproducción")
        shelf.stopPlaying()
        let again=try OfflineShelf(root:root,profile:"main")
        check(again.preferLocal && again.current==nil && again.clips.count==1 && again.clips[0].seconds==9.75,"Reabrir con preferencia y progreso persistidos")
        again.shutdown()
        shelf.current=local.id
        shelf.remember(local.id,seconds:4000)
        check(shelf.clips[0].complete && shelf.clips[0].seconds==clip.duration && shelf.clips[0].remaining==0,"Al terminar, volver a empezar")
        shelf.stopPlaying()
        shelf.clearProgress()
        check(try OfflineShelf(root:root,profile:"main").clips.first?.seconds==0,"Borrar el progreso también en disco")
        peer.enqueue(copy,url:source)
        try await until("El otro perfil puede crear su propia copia"){peer.clips.count==1}
        let foreign=peer.file(copy)
        peer.remove(copy.id)
        check(!fm.fileExists(atPath:foreign.path) && shelf.available(local.id) != nil && fm.fileExists(atPath:source.path),"Borrar una copia no afecta al original ni al otro perfil")
        let broken=area.appendingPathComponent("incorrecto.mp4")
        try Data("<html>No es vídeo</html>".utf8).write(to:broken)
        let wrong=OfflineClip.own(broken)!
        shelf.enqueue(wrong,url:broken)
        try await until("Detectar un MP4 que solo contiene texto"){failed(shelf.jobs.first)}
        check(shelf.clips.count==1 && !fm.fileExists(atPath:shelf.file(wrong).path),"No registrar ni dejar la importación fallida")
        try fm.removeItem(at:broken)
        try fm.copyItem(at:source,to:broken)
        shelf.resume(wrong.id)
        try await until("Reintentar después de corregir el archivo"){shelf.jobs.isEmpty && shelf.available(wrong.id) != nil}
        try Data([1]).write(to:shelf.file(wrong),options:.atomic)
        check(shelf.available(wrong.id)==nil && !shelf.contains(wrong) && !shelf.notice.isEmpty,"Descartar la referencia si cambió el tamaño")
        check(try OfflineShelf(root:root,profile:"main").clips.count==1,"La referencia dañada tampoco reaparece al reiniciar")
        shelf.enqueue(proposal("80"),url:URL(string:"http://example.invalid/video.mp4")!)
        shelf.enqueue(proposal("81"),url:URL(string:"https://video.example.org/file.m3u8")!)
        check(shelf.jobs.isEmpty,"Ignorar HTTP público y manifiestos por segmentos")
        let request:[String:Any]=["source":"jk","slug":"origen","number":"42","title":"El tren","expectedSeconds":1440.0]
        let mismatch=OfflineClip.create(request,url:full)!
        check(mismatch.matchesPlayback(1441.5) && !mismatch.matchesPlayback(240) && !mismatch.matchesPlayback(2400),"Contrastar la duración real con el vídeo en pantalla")
        shelf.enqueue(mismatch,url:full,automatic:true)
        try await until("Una descarga de duración distinta falla aunque el MP4 sea válido"){failed(shelf.jobs.first)}
        check(!fm.fileExists(atPath:shelf.file(mismatch).path) && shelf.clips.count==1,"Descartar la copia incorrecta sin tocar la biblioteca")
        shelf.cancel(mismatch.id)
        var right=request
        right["expectedSeconds"]=30.05
        let background=OfflineClip.create(right,url:slow)!
        shelf.prioritizePlayback(true)
        shelf.enqueue(background,url:slow,automatic:true)
        check(shelf.jobs.first?.state == .queued,"Retener el inicio automático durante un salto")
        shelf.prioritizePlayback(false)
        try await until("El búfer vuelve a permitir la descarga"){shelf.jobs.first?.bytes ?? 0 > 0}
        shelf.prioritizePlayback(true)
        let mark=shelf.jobs.first?.bytes
        try await Task.sleep(for:.milliseconds(190))
        check(shelf.jobs.first?.held==true && shelf.jobs.first?.bytes==mark,"El búfer bajo pausa la transferencia en curso")
        shelf.prioritizePlayback(false)
        try await until("El retorno del búfer reanuda la misma copia"){shelf.available(background.id) != nil}
        check(shelf.available(background.id)?.0.expectedSeconds==nil,"La expectativa de duración no se conserva en el índice")
        shelf.remove(background.id)
        let explicit=proposal("76")
        shelf.enqueue(explicit,url:slow,automatic:true)
        shelf.pause(explicit.id)
        shelf.prioritizePlayback(true)
        shelf.prioritizePlayback(false)
        check(shelf.jobs.first?.state == .paused && shelf.jobs.first?.held==false,"Respetar una pausa solicitada por la persona")
        shelf.cancel(explicit.id)
        shelf.prioritizePlayback(true)
        let manual=proposal("77")
        shelf.enqueue(manual,url:full)
        try await until("El modo automático no bloquea una descarga manual"){shelf.available(manual.id) != nil}
        shelf.remove(manual.id)
        shelf.prioritizePlayback(false)
        let first=proposal("1"),second=proposal("2"),third=proposal("3")
        shelf.enqueue(first,url:slow)
        shelf.enqueue(second,url:full)
        shelf.enqueue(third,url:full)
        shelf.enqueue(proposal("1"),url:full)
        check(shelf.jobs.map(\.state)==[.loading,.queued,.queued],"Un trabajo activo, dos en espera y ninguno duplicado")
        shelf.pause(second.id)
        check(shelf.jobs[1].state == .paused,"Pausar antes de llegar al primer puesto")
        try await until("Descarga en loopback con progreso parcial y total real"){
            guard let job=shelf.jobs.first,let portion=job.progress else{return false}
            return job.id==first.id && job.size==videoBytes && job.bytes>0 && portion>0 && portion<1
        }
        shelf.pause(first.id)
        let received=shelf.jobs[0].bytes
        try await Task.sleep(for:.milliseconds(210))
        check(shelf.jobs[0].state == .paused && shelf.jobs[0].bytes==received && shelf.jobs[2].state == .queued,"Pausar el trabajo activo detiene la cola")
        shelf.cancel(first.id)
        try await until("Cancelar el primero permite avanzar al tercero"){shelf.available(third.id) != nil && shelf.jobs.count==1}
        check(shelf.available(first.id)==nil && !fm.fileExists(atPath:shelf.file(first).path) && shelf.jobs.first?.id==second.id,"No queda copia del trabajo cancelado")
        shelf.resume(second.id)
        try await until("Reanudar el segundo al terminar el tercero"){shelf.jobs.isEmpty && shelf.available(second.id) != nil}
        check(shelf.used==videoBytes*3 && shelf.clips.first?.id==second.id,"Contar bytes de las copias verificadas")
        let signed=OfflineClip.own(full)!
        let renewed=OfflineClip.own(URL(string:"http://127.0.0.1:\(port)/full.mp4?sig=nueva")!)!
        check(signed.key==renewed.key && signed.title=="Mi vídeo","Renovar la URL no altera la identidad del archivo personal")
        let a=OfflineClip.own(URL(string:"https://example.org/video?id=10&sig=tmp")!)!
        let b=OfflineClip.own(URL(string:"https://example.org/video?id=11&sig=tmp")!)!
        check(a.key != b.key,"Distinguir vídeos que varían solo en el identificador de consulta")
        shelf.enqueue(signed,url:full)
        try await until("Guardar un enlace personal directo en un archivo local"){shelf.available(signed.id) != nil}
        let manifest=try String(contentsOf:index,encoding:.utf8)
        check(!containsURL(manifest),"El índice persistido no contiene enlaces, tokens ni rutas del original")
        let exported=try JSONSerialization.data(withJSONObject:shelf.clips.map{$0.record})
        check(!containsURL(String(decoding:exported,as:UTF8.self)),"Los metadatos para la interfaz tampoco contienen enlaces ni rutas")
        shelf.remove(local.id)
        check(shelf.available(local.id)==nil && !fm.fileExists(atPath:url.path) && fm.fileExists(atPath:source.path),"Eliminar únicamente la copia gestionada")
        let pending=proposal("9")
        shelf.enqueue(pending,url:slow)
        for i in 10...34 {shelf.enqueue(proposal(String(i)),url:full)}
        check(shelf.jobs.count==25 && !shelf.notice.isEmpty,"Limitar la cola a 25 archivos")
        shelf.cancel(shelf.jobs.last!.id)
        check(shelf.jobs.count==24 && shelf.jobs[0].id==pending.id,"Cancelar una descarga en espera sin alterar la primera")
        try await until("Recibir datos antes del cierre"){shelf.jobs.first?.bytes ?? 0 > 0}
        shelf.shutdown()
        try await Task.sleep(for:.milliseconds(230))
        let files=try fm.contentsOfDirectory(atPath:shelf.directory.path)
        check(shelf.jobs.isEmpty && !files.contains(where:{$0.hasPrefix(".neko-")}) && !fm.fileExists(atPath:shelf.file(pending).path),"Cerrar y retirar los archivos parciales")
        let reopened=try OfflineShelf(root:root,profile:"main")
        check(reopened.clips.count==3 && reopened.jobs.isEmpty && reopened.preferLocal,"Conservar descargas terminadas sin arrastrar enlaces pendientes")
        try fm.removeItem(at:reopened.file(signed))
        let missing=try OfflineShelf(root:root,profile:"main")
        check(missing.clips.count==2 && !missing.notice.isEmpty,"Ignorar archivos eliminados fuera de Neko")
        try Data("índice ilegible".utf8).write(to:index,options:.atomic)
        check((try? OfflineShelf(root:root,profile:"main"))==nil && fm.fileExists(atPath:missing.file(second).path),"Conservar los vídeos si el índice deja de ser legible")
        print("OfflineShelf · \(passed) comprobaciones superadas")
    }
}
