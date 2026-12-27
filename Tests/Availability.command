#!/bin/zsh
set -euo pipefail
cd "$0:h/.."
base=$(mktemp -d "$TMPDIR/neko-disponibilidad.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
unset TMDB_API_KEY TMDB_READ_TOKEN
cat > "$base/Fixtures.swift" <<'SWIFT'
import Foundation

final class AvailabilityProtocol: URLProtocol {
    private static let lock = NSLock()
    private static var log:[URLRequest] = []
    static var requests:[URLRequest] { lock.withLock { log } }
    override class func canInit(with request:URLRequest) -> Bool { true }
    override class func canonicalRequest(for request:URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        Self.lock.withLock { Self.log.append(request) }
        let url = request.url!
        precondition(url.scheme == "https" && url.host == "api.themoviedb.org" && url.port == nil)
        let items = URLComponents(url:url,resolvingAgainstBaseURL:false)!.queryItems!
        let title = items.first { $0.name == "query" }?.value
        let id = Int(url.pathComponents.dropFirst(3).first ?? "") ?? 0
        let labels = ["Anime", "Alias", "Doble", "Película", "Adulto", "Año", "Otra temporada", "Amazon", "Alquiler", "Otro país",
                      "Otro ID", "Referencia", "No coincide", "Etiqueta", "Enlace", "Vacío", "Truncado", "Formato", "Límite", "Fecha"]
        let index = title.flatMap { labels.firstIndex(of:$0) }.map { $0+1 } ?? id
        let key = labels[index-1]
        let edition = 1000 + index
        let number = key == "Alias" ? 2 : 1
        let start = key == "Alias" ? 2021 : 2020
        typealias Row = [String:Any]
        var output:Row = [:]
        var code = 200
        var headers = ["Content-Type":"application/json"]
        switch url.path {
        case "/3/search/tv":
            let row:Row = ["adult":key == "Adulto", "id":index, "genre_ids":[key == "Película" ? 18 : 16],
                           "name":key == "Alias" ? "Other name" : key == "No coincide" ? "Secuela" : key,
                           "original_name":"オリジナル","first_air_date":"2020-04-05"]
            var copy = row
            copy["id"] = 99
            let hits = key == "Doble" ? [row,copy] : [row]
            output = ["results":hits, "total_pages":key == "Truncado" ? 2 : 1, "page":1, "total_results":hits.count]
            if key == "Formato" { headers["Content-Type"] = "text/html" }
            if key == "Límite" { code = 429; headers["Retry-After"] = "120" }
            if key == "Fecha" { headers["Content-Length"] = "8388608" }
        case "/3/tv/\(index)":
            let season:Row = ["id":edition,"season_number":key == "Otra temporada" ? 3 : number,
                              "air_date":key == "Año" ? "2018-04-05" : "\(start)-04-05", "episode_count":key == "Vacío" ? 0 : 12]
            output = ["id":index, "seasons":[season]]
        case "/3/tv/\(index)/season/\(number)/watch/providers":
            let direct:Row = ["provider_name":key == "Etiqueta" ? "Crunchyroll Amazon Channel" : "Crunchyroll", "provider_id":key == "Otro ID" ? 1968 : 283]
            let amazon:Row = ["provider_name":"Crunchyroll Amazon Channel","provider_id":1968]
            let catalog:Row = ["link":key == "Enlace" ? "https://www.themoviedb.org.ejemplo.invalid/tv/\(id)/watch?locale=CO" : "https://www.themoviedb.org/tv/\(id)-ejemplo/watch?locale=CO",
                               key == "Alquiler" ? "rent" : "flatrate":key == "Amazon" ? [amazon] : [amazon,direct]]
            output = ["id":key == "Referencia" ? index : edition, "results":[key == "Otro país" ? "US" : "CO":catalog]]
        default: fatalError("Ruta inesperada")
        }
        let http = HTTPURLResponse(url:url,statusCode:code,httpVersion:nil,headerFields:headers)!
        client?.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:try! JSONSerialization.data(withJSONObject:output))
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main @MainActor struct Cases {
    static var count = 0
    static func check(_ valid:Bool,_ label:String) {
        guard valid else { print("ERROR "+label); exit(1) }
        count += 1
        print("OK "+label)
    }
    static var requests:[URLRequest] { AvailabilityProtocol.requests }

    typealias Row = [String:Any]
    static func load(_ title:String, _ extras:Row = [:]) async -> Row {
        var q:Row = ["title":title,"aliases":[],"region":"CO","format":"TV","season":1,"year":2020]
        q.merge(extras) { _,v in v }
        let raw = String(decoding:try! JSONSerialization.data(withJSONObject:q),as:UTF8.self)
        guard let value = try? await Availability.lookup(raw),
              let result = try? JSONSerialization.jsonObject(with:Data(value.utf8)) as? Row else { return [:] }
        return result
    }
    static func state(_ title:String, _ extras:Row = [:]) async -> String {
        await load(title,extras)["status"] as? String ?? "invalid"
    }

    static func main() async {
        let mode = CommandLine.arguments[1]
        if mode == "offline" {
            check(!Availability.configured,"Sin credencial configurada")
            check(await state("Anime") == "unavailable" && requests.isEmpty,"Sin credencial no hay tráfico")
        } else if mode == "key" {
            check(Availability.configured,"Configuración de clave v3")
            check(await state("Anime") == "direct","Respuesta con clave v3")
            check(requests.count == 3 && requests.allSatisfy { $0.value(forHTTPHeaderField:"Authorization") == nil &&
                URLComponents(url:$0.url!,resolvingAgainstBaseURL:false)!.queryItems!.contains { $0.name == "api_key" }
            }, "Clave v3 restringida al servicio de metadatos")
        } else {
            check(Availability.configured,"Configuración de token de lectura")
            for extras:Row in [["season":0], ["format":"OVA"], ["aliases":["Anime Part 2"]], ["title":"Anime 2nd Season"],
                          ["region":"CO&otro=1"], ["year":1500], ["title":"Texto\nextra"]] {
                check(await state("Anime",extras) == "invalid" && requests.isEmpty,"Rechazar consulta ambigua o inválida · "+extras.keys.first!)
            }
            async let first = load("Anime")
            async let duplicate = load("Anime")
            let (a,b) = await (first,duplicate)
            check(a["status"] as? String == "direct" && b["status"] as? String == "direct" && requests.count == 3,"Dos solicitudes simultáneas comparten una sola consulta de temporada")
            check(a["region"] as? String == "CO" && a["season"] as? Int == 1 && a["tmdbID"] as? Int == 1 && a["link"] as? String == "https://www.themoviedb.org/tv/1-ejemplo/watch?locale=CO","Identidad, enlace y región confirmados")
            check(requests.allSatisfy { $0.value(forHTTPHeaderField:"Authorization")?.hasPrefix("Bearer ") == true && !$0.url!.absoluteString.contains("api_key") }, "El token viaja solo en el encabezado")
            check(await state("Anime") == "direct" && requests.count == 3,"Resultados en memoria")
            check(await state("Anime",["region":"MX"]) == "unknown" && requests.count == 6,"Separar los países")
            check(await state("Alias",["season":2,"year":2021,"aliases":["Other name"]]) == "direct","Validar temporada posterior por alias y año propio")
            check(requests.last?.url?.path == "/3/tv/2/season/2/watch/providers","Disponibilidad consultada por temporada")
            for (input,expected) in [("Doble","unknown"),("Película","unknown"),("Adulto","unknown"),("Año","unknown"),
                                     ("Otra temporada","unknown"),("Amazon","other"),("Alquiler","unknown"),
                                     ("Otro país","unknown"),("Otro ID","other"),("Referencia","unknown"),
                                     ("No coincide","unknown"),("Etiqueta","other"),("Vacío","unknown"),("Truncado","unknown"),
                                     ("Formato","unknown"),("Fecha","unknown")] {
                check(await state(input) == expected,"Control de coincidencia · "+input)
            }
            let external = await load("Enlace")
            check(external["status"] as? String == "direct" && external["link"] == nil,"Descartar enlace ajeno")
            check(await state("Límite") == "unknown","Límite de consultas")
            let previous = requests.count
            check(await state("Anime",["region":"CL"]) == "unknown" && requests.count == previous,"Respetar Retry-After")
            check(await state("Anime") == "direct" && requests.count == previous,"Conservar la caché sin nuevas llamadas tras el límite")
        }
        print("Pruebas de disponibilidad superadas",count)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors -D AVAILABILITY_FIXTURES Sources/Availability.swift "$base/Fixtures.swift" -o "$base/Fixtures"
"$base/Fixtures" offline
TMDB_API_KEY=$(printf '0%.0s' {1..32}) "$base/Fixtures" key
TMDB_READ_TOKEN=fixture.lectura.simulada "$base/Fixtures" token
