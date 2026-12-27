#!/bin/zsh
set -euo pipefail
cd "$0:h/.."
base=$(mktemp -d "$TMPDIR/neko-mal.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT

cat > "$base/Fixtures.swift" <<'SWIFT'
import Foundation

private final class Clock: @unchecked Sendable {
    private let lock=NSLock()
    private var time=Date(timeIntervalSince1970:1_800_000_000)
    func read() -> Date { lock.withLock { time } }
    func advance(_ seconds:TimeInterval) { lock.withLock { time.addTimeInterval(seconds) } }
}

private final class Fixture:URLProtocol {
    private static let lock=NSLock()
    private static var log=[Int]()
    static var count:Int { lock.withLock { log.count } }
    override class func canInit(with request:URLRequest) -> Bool { true }
    override class func canonicalRequest(for request:URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let url=request.url!, id=Int(url.lastPathComponent)!
        precondition(url.absoluteString == "https://api.tenrai.org/v1/anime/\(id)")
        precondition(request.httpMethod == "GET" && request.httpBody == nil)
        precondition(request.value(forHTTPHeaderField:"Authorization") == nil)
        precondition(request.value(forHTTPHeaderField:"Cookie") == nil)
        Self.lock.withLock { Self.log.append(id) }
        var row:[String:Any]=["mal_id":id,"type":"TV","score":8.57,"scored_by":13_400,"year":2001,"members":4_000_000]
        var status=200, headers=["Content-Type":"application/json"]
        switch id {
        case 2:
            row["type"]="Movie"
            row["year"]=NSNull()
            row["aired"]=["from":"2022-11-11T00:00:00+00:00"]
        case 3: row["mal_id"]=13
        case 4: row["score"]=NSNull()
        case 5: row["scored_by"]=NSNull()
        case 6: row["scored_by"]=0
        case 7: row["score"]=10.1
        case 8: row["score"]=false
        case 9: row["type"]="<script>"
        case 10: row["year"]=nil
        case 11: row["score"]=0
        case 12: headers["Content-Type"]="text/html"
        case 13: status=404
        case 14: status=429; headers["Retry-After"]="90"
        case 15: status=503; headers["Retry-After"]="Fri, 15 Jan 2027 08:02:00 GMT"
        case 16: headers["Content-Length"]="300000"
        case 17: status=429
        default: break
        }
        let data=try! JSONSerialization.data(withJSONObject:["data":row])
        let response=HTTPURLResponse(url:url,statusCode:status,httpVersion:"HTTP/1.1",headerFields:headers)!
        client?.urlProtocol(self,didReceive:response,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:data)
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main struct Check {
    static func main() async throws {
        let clock=Clock()
        let config=URLSessionConfiguration.ephemeral
        config.protocolClasses=[Fixture.self]
        let session=URLSession(configuration:config)
        defer { session.invalidateAndCancel() }
        let store=MyAnimeList.Store(session:session,now:{ clock.read() })
        var total=0
        func check(_ ok:Bool,_ name:String) {
            guard ok else { print("FALLO",name); exit(1) }
            total+=1
            print("OK",name)
        }
        func lookup(_ id:Int) async -> [String:Any] {
            guard let raw=try? await store.lookup(mal:id),
                  let fields=try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any]
            else { return [:] }
            return fields
        }
        for id in [-1,0,10_000_000] {
            let value=await lookup(id)
            check(value.isEmpty && Fixture.count == 0,"Rechaza un ID inválido \(id) antes de consultar")
        }
        async let one=store.lookup(mal:1)
        async let two=store.lookup(mal:1)
        let pair=try await [one,two]
        check(pair[0] == pair[1] && Fixture.count == 1,"Reutiliza la misma consulta")
        let a=await lookup(1)
        check(a["id"] as? Int == 1 && a["scale"] as? Int == 10 && a["score"] as? Double == 8.57 &&
              a["votes"] as? Int == 13_400 && a["year"] as? Int == 2001 && a["format"] as? String == "TV" && a.count == 6,
              "Cuenta votos emitidos y conserva la escala")
        let b=await lookup(2)
        check(b["format"] as? String == "Movie" && b["year"] as? Int == 2022,"Estreno de película sin año de temporada")
        let c=await lookup(22)
        check(c.isEmpty && Fixture.count == 2,"Limita la ráfaga a dos consultas")
        clock.advance(599)
        _=await lookup(1)
        check(Fixture.count == 2,"Usa la caché dentro de diez minutos")
        clock.advance(1)
        _=await lookup(1)
        check(Fixture.count == 3,"Renueva resultados caducados")
        for (id,name) in [(3,"ID ajeno"),(4,"sin nota"),(5,"sin votos"),(6,"cero votos"),(7,"nota excesiva"),
                          (8,"tipo erróneo"),(9,"formato desconocido"),(11,"cero"),(12,"HTML"),(13,"404"),(16,"tamaño excesivo")] {
            clock.advance(2)
            let count=Fixture.count
            let result=await lookup(id)
            check(result.isEmpty && Fixture.count == count+1,"Rechaza \(name)")
        }
        let unknown=await lookup(10)
        check(unknown["year"] as? Int == 0,"Año desconocido")
        for (id,delay) in [(14,90),(17,60)] {
            clock.advance(120)
            let count=Fixture.count
            _=await lookup(id)
            clock.advance(TimeInterval(delay-1))
            _=await lookup(100+id)
            check(Fixture.count == count+1,"Pausa de \(delay) segundos tras 429")
            clock.advance(1)
            _=await lookup(100+id)
            check(Fixture.count == count+2,"Reanuda al vencer la pausa de \(delay) segundos")
        }
        clock.advance(120)
        let count=Fixture.count
        for id in 200...230 {
            _=await lookup(id)
            clock.advance(1)
        }
        check(Fixture.count == count+30,"Respeta el límite por minuto")
        let nextClock=Clock()
        let second=MyAnimeList.Store(session:session,now:{ nextClock.read() })
        let previous=Fixture.count
        _=try? await second.lookup(mal:15)
        nextClock.advance(119)
        let paused=try await second.lookup(mal:1)
        check(paused == "{}" && Fixture.count == previous+1,"Interpreta Retry-After con fecha HTTP")
        nextClock.advance(1)
        let ready=try await second.lookup(mal:1)
        check(ready != "{}" && Fixture.count == previous+2,"Se recupera después de un 503")
        let rapid=MyAnimeList.Store(session:session)
        let old=Fixture.count
        _=try await rapid.lookup(mal:60)
        let hits=try await withThrowingTaskGroup(of:Bool.self,returning:Int.self) { group in
            for id in 61...64 {
                group.addTask { try await rapid.lookup(mal:id,queueIfBusy:true) != "{}" }
            }
            var n=0
            for try await hit in group {if hit {n+=1}}
            return n
        }
        check(hits==4 && Fixture.count==old+5,"Cuatro referencias tras una ficha reciente, sin perder la última ni repetir solicitudes")
        print("Pruebas de MyAnimeList superadas \(total)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/MyAnimeList.swift "$base/Fixtures.swift" -o "$base/Fixtures"
"$base/Fixtures"
