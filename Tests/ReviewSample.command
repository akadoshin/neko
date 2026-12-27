#!/bin/zsh
set -eu
cd "$0:h/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-reviews.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation

@main enum Check {
    struct Sample:Decodable {
        struct Topic:Decodable {let name:String,count:Int}
        let source:String,mal:Int,scores:[Int],topics:[Topic],fetchedAt:Int
    }
    static func main() async throws {
        var checks=0
        func expect(_ ok:Bool,_ label:String) {
            guard ok else {print("Failure · "+label);exit(1)}
            checks+=1
        }
        let topics:Set<String>=["Ritmo","Animación","Personajes","Música","Trama","Mundo","Emoción"]
        expect(ReviewSample.mentions("OST, soundtrack, música y banda sonora.")==["Música"],"Several words, one mention")
        expect(ReviewSample.mentions("Ritmo, animación, personajes, música, trama, ambientación y emoción.")==topics,"Spanish text")
        expect(ReviewSample.mentions("Pacing, animation, characters, soundtrack, storyline, world-building, emotional.")==topics,"English text")
        expect(ReviewSample.mentions("ghost, cost, musicology, worlds, animationscene, tramaX").isEmpty,"Complete Words")
        let api=ReviewSample.shared
        func input(_ id:Int)->String {#"{"op":"reviews","mal":\#(id)}"#}
        for bad in ["", "{}", input(-1),input(0),input(10000000),#"{"op":"reviews","mal":false}"#,
            #"{"op":"reviews","mal":true}"#,#"{"op":"reviews","mal":"52991"}"#,#"{"op":"reviews","mal":52.991}"#,
            #"{"op":"other","mal":52991}"#,#"{"op":"reviews","mal":52991,"text":"privado"}"#,
            #"{"op":"reviews","mal":52991,"url":"https://example.invalid"}"#,input(52991)+String(repeating:" ",count:200)] {
            do {_=try await api.handle(bad);expect(false,"Invalid request")}
            catch let e as URLError {expect(e.code == .badURL,"Rejection before network")}
        }
        func inspect(_ raw:String,_ id:Int) throws {
            let data=Data(raw.utf8)
            let fields=try JSONSerialization.jsonObject(with:data) as? [String:Any] ?? [:]
            let pairs=fields["topics"] as? [[String:Any]] ?? []
            expect(Set(fields.keys)==["mal","scores","source","topics","fetchedAt"],"Aggregated data only")
            expect(pairs.allSatisfy{Set($0.keys)==["name","count"]},"No quotes or users")
            let value=try JSONDecoder().decode(Sample.self,from:data)
            expect(value.source=="MyAnimeList" && value.mal==id,"Procedencia")
            expect((0..<30).contains(Int(Date().timeIntervalSince1970)-value.fetchedAt),"Query date")
            expect((1...20).contains(value.scores.count) && value.scores.allSatisfy{(1...10).contains($0)},"Valid ratings")
            expect(!value.topics.isEmpty && value.topics.allSatisfy{topics.contains($0.name)},"Closed dictionary")
            expect(Set(value.topics.map(\.name)).count==value.topics.count,"Unique themes")
            expect(value.topics.allSatisfy{(1...value.scores.count).contains($0.count)},"One vote per review and theme")
            let counts=value.topics.map(\.count)
            expect(counts==counts.sorted(by:>),"Descending order")
            print("MAL \(id) · \(value.scores.count) ratings · "+value.topics.map{"\($0.name) \($0.count)"}.joined(separator:", "))
        }
        let request=input(52991)
        async let first=api.handle(request)
        async let same=api.handle(request)
        let (one,two)=try await(first,same)
        expect(one==two,"Coalesce concurrent requests")
        try inspect(one,52991)
        try inspect(await api.handle(input(20)),20)
        try await Task.sleep(for:.milliseconds(1100))
        expect(try await api.handle(request)==one,"Reuse of the sample")
        try inspect(await api.handle(input(50594)),50594)
        print("\(checks) review checks passed.")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -warnings-as-errors -parse-as-library Sources/ReviewSample.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check"
