#!/bin/zsh
set -euo pipefail
cd "$0:h/.."
base=$(mktemp -d "$TMPDIR/neko-atlas.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Fixture.swift" <<'SWIFT'
import Foundation

private final class Clock: @unchecked Sendable {
    private let lock=NSLock()
    private var time=Date(timeIntervalSince1970:1_800_000_000)
    func read() -> Date { lock.withLock { time } }
    func add(_ seconds:TimeInterval) { lock.withLock { time.addTimeInterval(seconds) } }
}

private final class Fixture:URLProtocol {
    private static let lock=NSLock()
    private static var calls=0, action="ok"
    static var count:Int { lock.withLock { calls } }
    static func mode(_ value:String) { lock.withLock { action=value } }
    override class func canInit(with request:URLRequest) -> Bool { true }
    override class func canonicalRequest(for request:URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let url=request.url!
        precondition(url.absoluteString=="https://graphql.anilist.co/")
        precondition(request.httpMethod=="POST")
        precondition(request.value(forHTTPHeaderField:"Authorization")==nil && request.value(forHTTPHeaderField:"Cookie")==nil)
        let mode=Self.lock.withLock { Self.calls+=1; return Self.action }
        typealias Row=[String:Any]
        func tag(_ name:String, adult:Bool=false, general:Bool=false, spoiler:Bool=false, rank:Int=80) -> Row {
            ["name":name,"rank":rank,"isAdult":adult,"isGeneralSpoiler":general,"isMediaSpoiler":spoiler]
        }
        var row:Row=[
            "id":7,"idMal":23,"isAdult":false,"type":"ANIME","status":"FINISHED","format":"TV",
            "title":["romaji":"Luna","english":"Moon","native":"Luna"],"genres":["Comedy","Adventure"],
            "description":"Una <b>noche</b> &amp; otra.","averageScore":76,"trending":455,
            "startDate":["year":2008],"seasonYear":2009,"studios":["nodes":[["name":"Astro"]]],
            "stats":["scoreDistribution":[["score":40,"amount":10],["score":60,"amount":15]]],
            "tags":[tag("Space"),tag("Time",rank:98),tag("Space"),tag("General",general:true),tag("Hidden",spoiler:true),
                     tag("Private",adult:true),tag("Hentai"),tag("Minor",rank:13),["name":"Unknown","rank":100]]
        ]
        func change(_ extras:Row) -> Row { row.merging(extras) { _,value in value } }
        var media=[row,row,change(["id":11,"isAdult":true]),change(["id":12,"isAdult":NSNull()]),
                   change(["id":13,"type":"MANGA"]),change(["id":14,"status":"NOT_YET_RELEASED"]),
                   change(["id":15,"genres":["Hentai"]]),change(["id":16,"genres":["Ecchi"]])]
        var status=200, headers=["Content-Type":"application/json"]
        switch mode {
        case "ok": headers["Cache-Control"]="no-cache, private"
        case "update": media=[change(["id":99])]
        case "ratelimit": status=429; headers["Retry-After"]="90"; headers["X-RateLimit-Reset"]="1800000120"
        case "outage": status=503; headers["Retry-After"]="Fri, 15 Jan 2027 08:02:00 GMT"
        case "invalid": row["averageScore"]=110; row["trending"] = -10; row["description"]="~!Spoiler!~"
            row["stats"]=["scoreDistribution":[["score":40,"amount":10],["score":40,"amount":10]]]; media=[row]
        case "html": headers["Content-Type"]="text/html"
        case "oversize": headers["Content-Length"]="999999"
        case "nostore": headers["Cache-Control"]="private, no-store"
        case "empty": media=[]
        case "toomany": media=Array(repeating:row,count:25)
        case "private": media=[change(["isAdult":true])]
        default: break
        }
        var payload:Row=["data":["Page":["media":media]]]
        if mode=="errors" { payload["errors"]=[["message":"Incomplete"]] }
        let data=try! JSONSerialization.data(withJSONObject:payload)
        let http=HTTPURLResponse(url:url,statusCode:status,httpVersion:"HTTP/1.1",headerFields:headers)!
        client?.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:data)
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main enum Tests {
    typealias Row=[String:Any]
    static func parse(_ raw:String) throws -> Row {
        try JSONSerialization.jsonObject(with:Data(raw.utf8)) as! Row
    }
    static func items(_ value:Row) -> [Row] { value["items"] as! [Row] }
    static func main() async throws {
        var count=0
        func check(_ valid:Bool,_ label:String) {
            if !valid { print("FALLO",label); exit(1) }
            count+=1
            print("OK",label)
        }
        let dir=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let file=dir.appendingPathComponent("atlas.json")
        let config=URLSessionConfiguration.ephemeral
        config.protocolClasses=[Fixture.self]
        let fake=URLSession(configuration:config)
        defer { fake.invalidateAndCancel() }
        let clock=Clock()
        func make(_ timer:Clock) -> Atlas { Atlas(file:file,session:fake,now:{timer.read()}) }
        let a=make(clock)
        async let first=a.snapshot()
        async let second=a.snapshot()
        let fresh=try await parse(first)
        let same=try await parse(second)
        check(Fixture.count==1 && items(same).count==items(fresh).count,"Una consulta para dos lectores")
        check(fresh["fetchedAt"] as? Int==1_800_000_000 && fresh["stale"] as? Bool==false,"Marca temporal en segundos")
        check(items(fresh).count==1,"Elimina duplicados y excluye adultos, manga y futuros estrenos")
        let row=items(fresh)[0]
        check(row["id"] as? Int==7 && row["idMal"] as? Int==23 && row["title"] as? String=="Luna" &&
              row["aliases"] as? [String]==["Moon"],"Identificadores y nombres sin duplicados")
        check(row["score"] as? Int==76 && row["trend"] as? Int==455 && row["votes"] as? Int==25,"Actividad distinta de votos y puntuación")
        check(row["studio"] as? String=="Astro" && row["year"] as? Int==2008 && row["format"] as? String=="TV","Estudio y año de estreno")
        check(row["summary"] as? String=="Una noche & otra.","Descripción sin HTML")
        check(row["tags"] as? [String]==["Time","Space"],"Descarta etiquetas menos fiables, adultas y con spoilers")
        let disk=try String(contentsOf:file,encoding:.utf8)
        check(!disk.contains("scoreDistribution") && !disk.contains("Hidden") && !disk.contains("Private"),"Disco solo con datos públicos seleccionados")
        clock.add(3599)
        let b=make(clock)
        let warm=try await parse(b.snapshot())
        check(Fixture.count==1 && warm["stale"] as? Bool==false,"Reinicio con caché fresca")
        clock.add(1)
        Fixture.mode("update")
        let old=try await parse(b.snapshot())
        check(old["stale"] as? Bool==true && items(old)[0]["id"] as? Int==7,"La respuesta vencida está etiquetada")
        let refreshed=try await parse(b.snapshot(waitForFresh:true))
        check(Fixture.count==2 && refreshed["stale"] as? Bool==false && items(refreshed)[0]["id"] as? Int==99,"Revalidación compartida completa")
        clock.add(3600)
        Fixture.mode("outage")
        let offline=try await parse(b.snapshot())
        let missed=try? await b.snapshot(waitForFresh:true)
        let stale=try await parse(b.snapshot())
        check(missed==nil && Fixture.count==3 && offline["stale"] as? Bool==true && stale["stale"] as? Bool==true,"503 conserva la última copia con aviso")
        clock.add(82_800)
        let expired=try? await b.snapshot()
        check(expired==nil && !FileManager.default.fileExists(atPath:file.path),"A las 24 h deja de servir y elimina el archivo")
        for mode in ["ratelimit","outage"] {
            Fixture.mode(mode)
            let timer=Clock()
            let c=make(timer), start=Fixture.count
            _=try? await c.snapshot()
            Fixture.mode("ok")
            timer.add(119)
            let paused=try? await c.snapshot()
            check(paused==nil && Fixture.count==start+1,"Espera Retry-After y X-RateLimit-Reset ante \(mode)")
            timer.add(1)
            _=try await c.snapshot()
            check(Fixture.count==start+2,"Recuperación ante \(mode)")
            try FileManager.default.removeItem(at:file)
        }
        Fixture.mode("nostore")
        let noStore=make(clock)
        _=try await noStore.snapshot()
        let reuse=try? await noStore.snapshot()
        check(reuse==nil && !FileManager.default.fileExists(atPath:file.path),"No guarda respuestas no-store")
        for mode in ["html","oversize","errors","empty","toomany","private"] {
            Fixture.mode(mode)
            let bad=try? await make(clock).snapshot()
            check(bad==nil && !FileManager.default.fileExists(atPath:file.path),"Rechaza \(mode) sin contaminar la caché")
        }
        Fixture.mode("invalid")
        try Data("archivo roto".utf8).write(to:file)
        let fixed=try await parse(make(clock).snapshot())
        let result=items(fixed)[0]
        check(result["score"]==nil && result["votes"]==nil && result["summary"]==nil && result["trend"]==nil,
              "Repara datos corruptos y descarta estadísticas inválidas y texto con spoilers")
        if ProcessInfo.processInfo.environment["NEKO_ATLAS_LIVE"]=="1" {
            let live=Atlas(file:dir.appendingPathComponent("live.json"))
            let liveResult=try await parse(live.snapshot())
            let rows=items(liveResult)
            check((1...24).contains(rows.count) && liveResult["stale"] as? Bool==false,"AniList respondió con \(rows.count) títulos aptos")
            check(rows.contains { $0["score"] != nil && $0["votes"] != nil && $0["trend"] != nil && $0["tags"] != nil },"Hay señales reales de actividad, género y valoraciones")
            let liveSecond=try await parse(live.snapshot())
            check(items(liveSecond).count==rows.count && liveResult["fetchedAt"] as? Int==liveSecond["fetchedAt"] as? Int,"Siguiente lectura inmediata del índice")
        }
        print("Pruebas de Atlas superadas \(count)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/Atlas.swift "$base/Fixture.swift" -o "$base/Checks"
"$base/Checks" "$base"
