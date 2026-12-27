#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-episode.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation
@main struct Check {
    static func main() throws {
        let text="The group returned home after spending several months away from the city."
        typealias Row=[String:Any]
        let episode:Row=["url":"https://myanimelist.net/anime/38/Test/episode/2","mal_id":2,"synopsis":text,"aired":"2022-01-01T00:00:00+00:00"]
        func read(_ changes:Row) throws ->String {
            let data=try JSONSerialization.data(withJSONObject:["data":episode.merging(changes){_,new in new}])
            return MyAnimeList.Store.verifiedSynopsis(data,mal:38,number:2,now:Date())
        }
        let valid=try read([:])
        precondition(valid==text)
        for change:Row in [["mal_id":3],["url":"https://myanimelist.net/anime/38/Test/episode/3"],
            ["url":"https://myanimelist.net/anime/39/Test/episode/2"],["url":"https://example.net/anime/38/Test/episode/2"],
            ["aired":"2999-01-01T00:00:00+00:00"],["synopsis":text+" Next episode"],["synopsis":""],["synopsis":NSNull()]] {
            let rejected=try read(change)
            precondition(rejected.isEmpty)
        }
        print("Mika · edición, episodio y fecha comprobados")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -parse-as-library -warnings-as-errors Sources/MyAnimeList.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check"
