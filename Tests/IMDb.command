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
        check(try await IMDb.lookup(anilist:0,mal:0,movie:false) == "{}", "Both identifiers missing")
        check(try await IMDb.lookup(anilist:-7,mal:99,movie:false) == "{}", "Negative identifiers not accepted")
        check(try await IMDb.lookup(anilist:10_000_000,mal:0,movie:false) == "{}", "Identifier limit")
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
              "Rating and votes in the series")
        check(series["shared"] as? Bool==true && series["scope"] as? String=="series" && series["date"] as? String==date,
              "Series shared for several seasons")
        let movie = try read(sample.response(anilist:3,mal:13,movie:true))
        check(movie["id"] as? String=="tt0000002" && movie["shared"] as? Bool==false && movie["scope"] as? String=="movie",
              "Film with the same TMDB number as the series")
        check(try sample.response(anilist:1,mal:13,movie:false)=="{}", "Conflicting MAL and AniList IDs")
        check(try sample.response(anilist:3,mal:13,movie:false)=="{}", "Never attribute movie ratings to series")
        check(try sample.response(anilist:4,mal:14,movie:true)=="{}", "Omit movies assigned to TV")
        check(sample.entries[5]==nil && sample.entries[6]==nil, "Score or number of votes out of range")
        check(sample.entries[7]==nil, "Correspondence with several IMDb titles")
        check(try read(sample.response(anilist:8,mal:0,movie:false))["score"] as? Double==10, "Eight-digit IMDb")
        check(try read(sample.response(anilist:0,mal:19,movie:false))["votes"] as? Int==6, "Lookup by MAL alone")
        var duplicate = values[0]
        duplicate["anilist_id"] = 10
        let collision = try index(values+[duplicate],data)
        check(try collision.response(anilist:0,mal:11,movie:false)=="{}", "Two cards with the same MAL ID")
        let inconsistent = try index(values+[["anilist_id":3,"mal_id":123]],data)
        check(inconsistent.entries[3]==nil,"Same AniList with two MAL identifiers")
        duplicate["mal_id"] = 100
        duplicate["themoviedb_id"] = ["tv":101]
        let conflict = try index(values+[duplicate],data)
        check(conflict.entries[1]==nil && conflict.entries[10]==nil,"IMDb ambiguous between two different series")
        do {
            _ = try index(values,Data(data.dropLast(7)))
            check(false,"Partial file")
        } catch { check(true,"Incomplete file rejected") }
        if ProcessInfo.processInfo.environment["NEKO_IMDB_LIVE"]=="1" {
            async let episode = IMDb.lookup(anilist:20,mal:20,movie:false)
            async let film = IMDb.lookup(anilist:142770,mal:50594,movie:true)
            let results = try await [episode,film]
            for (title,id,payload) in [("Naruto","tt0409591",results[0]),("Suzume","tt16428256",results[1])] {
                let row = try read(payload)
                check(row["id"] as? String==id && (row["votes"] as? Int ?? 0)>0 && (1...10).contains(row["score"] as? Double ?? 0),
                      "\(title) · \(payload)")
            }
            check(try await IMDb.lookup(anilist:20,mal:50594,movie:false)=="{}","Real identifier conflict")
            check(try read(await IMDb.lookup(anilist:0,mal:20,movie:false))["id"] as? String=="tt0409591","Naruto by MAL")
            check(try read(await IMDb.lookup(anilist:101922,mal:38000,movie:false))["shared"] as? Bool==true,"Demon Slayer shares IMDb series")
        } else {
            try JSONEncoder().encode(sample).write(to:file)
            check(try read(await IMDb.lookup(anilist:1,mal:11,movie:false))["votes"] as? Int==300,
                  "Daily cache on disk without network")
        }
        print("IMDb tests passed \(checks)")
    }
}
SWIFT
xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors -D IMDB_FIXTURES Sources/IMDb.swift "$base/Test.swift" -o "$base/Test"
"$base/Test" "$base"
