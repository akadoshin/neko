#!/bin/zsh
set -euo pipefail
cd "$0:h/.."
base=$(mktemp -d "$TMPDIR/neko-imdb.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
printf 'tconst\taverageRating\tnumVotes\ntt0000001\t8.2\t300\ntt0000002\t7.6\t21\ntt0000003\t5.7\t6\ntt0000004\t11.4\t21\ntt0000005\t7.3\t0\ntt12345678\t10.0\t11111\n' | gzip -c >"$base/test.gz"
cat > "$base/Test.swift" <<'SWIFT'
import Foundation

@main struct Test {
    typealias Row = [String:Any]
    @MainActor static func main() async throws {
        var checks = 0
        func check(_ condition:Bool, _ message:String) {
            guard condition else { print("ERROR \(message)");exit(1) }
            print("OK \(message)")
            checks += 1
        }
        func read(_ source:String) throws -> Row {
            try JSONSerialization.jsonObject(with:Data(source.utf8)) as! Row
        }
        let root = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let file = root.appendingPathComponent("imdb-v1.json")
        try? FileManager.default.removeItem(at:file)
        check(try await IMDb.lookup(anilist:0,mal:0,movie:false) == "{}", "Faltan los dos identificadores")
        check(try await IMDb.lookup(anilist:-7,mal:99,movie:false) == "{}", "No se aceptan identificadores negativos")
        check(try await IMDb.lookup(anilist:10_000_000,mal:0,movie:false) == "{}", "Límite de identificadores")
        let data = try Data(contentsOf:root.appendingPathComponent("test.gz"))
        let values:[Row] = [
            ["anilist_id":1,"mal_id":11,"imdb_id":["tt0000001"],"type":"TV","themoviedb_id":["tv":100]],
            ["anilist_id":2,"mal_id":12,"imdb_id":["tt0000001"],"type":"TV","themoviedb_id":["tv":100]],
            ["anilist_id":3,"mal_id":13,"imdb_id":["tt0000002"],"type":"MOVIE","themoviedb_id":["movie":[100]]],
            ["anilist_id":4,"mal_id":14,"imdb_id":["tt0000003"],"type":"MOVIE","themoviedb_id":["tv":100]],
            ["anilist_id":5,"mal_id":15,"imdb_id":["tt0000004"],"type":"TV","themoviedb_id":["tv":110]],
            ["anilist_id":6,"mal_id":16,"imdb_id":["tt0000005"],"type":"TV","themoviedb_id":["tv":111]],
            ["anilist_id":7,"mal_id":17,"imdb_id":["tt0000001","tt0000003"],"type":"TV","themoviedb_id":["tv":112]],
            ["anilist_id":8,"mal_id":18,"imdb_id":["tt12345678"],"type":"TV","themoviedb_id":["tv":114]],
            ["mal_id":19,"imdb_id":["tt0000003"],"type":"TV","themoviedb_id":["tv":115]]
        ]
        let date="2026-01-01"
        func index(_ links:[Row],_ archive:Data) throws -> IMDb.Index {
            try IMDb.build(links:JSONSerialization.data(withJSONObject:links),gzip:archive,run:date)
        }
        let sample = try index(values,data)
        let series = try read(sample.response(anilist:1,mal:11,movie:false))
        check(series["id"] as? String=="tt0000001" && series["votes"] as? Int==300 && series["score"] as? Double==8.2,
              "Calificación y votos de la serie")
        check(series["shared"] as? Bool==true && series["scope"] as? String=="series" && series["date"] as? String==date,
              "Serie compartida por varias temporadas")
        let movie = try read(sample.response(anilist:3,mal:13,movie:true))
        check(movie["id"] as? String=="tt0000002" && movie["shared"] as? Bool==false && movie["scope"] as? String=="movie",
              "Película con el mismo número TMDB que la serie")
        check(try sample.response(anilist:1,mal:13,movie:false)=="{}", "Conflicto entre MAL y AniList")
        check(try sample.response(anilist:3,mal:13,movie:false)=="{}", "No se atribuye la nota de una película a una serie")
        check(try sample.response(anilist:4,mal:14,movie:true)=="{}", "Una película asignada a TV se omite")
        check(sample.entries[5]==nil && sample.entries[6]==nil, "Puntuación o cantidad de votos fuera de rango")
        check(sample.entries[7]==nil, "Correspondencia con varios títulos IMDb")
        check(try read(sample.response(anilist:8,mal:0,movie:false))["score"] as? Double==10, "IMDb de ocho dígitos")
        check(try read(sample.response(anilist:0,mal:19,movie:false))["votes"] as? Int==6, "Consulta por MAL únicamente")
        var duplicate = values[0]
        duplicate["anilist_id"] = 10
        let collision = try index(values+[duplicate],data)
        check(try collision.response(anilist:0,mal:11,movie:false)=="{}", "Dos fichas con un mismo MAL")
        let inconsistent = try index(values+[["anilist_id":3,"mal_id":123]],data)
        check(inconsistent.entries[3]==nil,"Mismo AniList con dos identificadores MAL")
        duplicate["mal_id"] = 100
        duplicate["themoviedb_id"] = ["tv":101]
        let conflict = try index(values+[duplicate],data)
        check(conflict.entries[1]==nil && conflict.entries[10]==nil,"IMDb ambiguo entre dos series diferentes")
        do {
            _ = try index(values,Data(data.dropLast(7)))
            check(false,"Archivo parcial")
        } catch { check(true,"Se rechaza el archivo incompleto") }
        if ProcessInfo.processInfo.environment["NEKO_IMDB_LIVE"]=="1" {
            async let episode = IMDb.lookup(anilist:20,mal:20,movie:false)
            async let film = IMDb.lookup(anilist:142770,mal:50594,movie:true)
            let results = try await [episode,film]
            for (title,id,payload) in [("Naruto","tt0409591",results[0]),("Suzume","tt16428256",results[1])] {
                let row = try read(payload)
                check(row["id"] as? String==id && (row["votes"] as? Int ?? 0)>0 && (1...10).contains(row["score"] as? Double ?? 0),
                      "\(title) · \(payload)")
            }
            check(try await IMDb.lookup(anilist:20,mal:50594,movie:false)=="{}","Conflicto de identificadores reales")
            check(try read(await IMDb.lookup(anilist:0,mal:20,movie:false))["id"] as? String=="tt0409591","Naruto por MAL")
            check(try read(await IMDb.lookup(anilist:101922,mal:38000,movie:false))["shared"] as? Bool==true,"Demon Slayer comparte serie IMDb")
        } else {
            try JSONEncoder().encode(sample).write(to:file)
            check(try read(await IMDb.lookup(anilist:1,mal:11,movie:false))["votes"] as? Int==300,
                  "Caché diaria en disco sin red")
        }
        print("Pruebas de IMDb superadas \(checks)")
    }
}
SWIFT
xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors -D IMDB_FIXTURES Sources/IMDb.swift "$base/Test.swift" -o "$base/Test"
"$base/Test" "$base"
