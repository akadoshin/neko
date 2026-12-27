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
            guard ok else {print("Fallo · "+label);exit(1)}
            checks+=1
        }
        let topics:Set<String>=["Ritmo","Animación","Personajes","Música","Trama","Mundo","Emoción"]
        expect(ReviewSample.mentions("OST, soundtrack, música y banda sonora.")==["Música"],"Varias palabras, una mención")
        expect(ReviewSample.mentions("Ritmo, animación, personajes, música, trama, ambientación y emoción.")==topics,"Texto español")
        expect(ReviewSample.mentions("Pacing, animation, characters, soundtrack, storyline, world-building, emotional.")==topics,"Texto inglés")
        expect(ReviewSample.mentions("ghost, cost, musicology, worlds, animationscene, tramaX").isEmpty,"Palabras completas")
        let api=ReviewSample.shared
        func input(_ id:Int)->String {#"{"op":"reviews","mal":\#(id)}"#}
        for bad in ["", "{}", input(-1),input(0),input(10000000),#"{"op":"reviews","mal":false}"#,
            #"{"op":"reviews","mal":true}"#,#"{"op":"reviews","mal":"52991"}"#,#"{"op":"reviews","mal":52.991}"#,
            #"{"op":"other","mal":52991}"#,#"{"op":"reviews","mal":52991,"text":"privado"}"#,
            #"{"op":"reviews","mal":52991,"url":"https://example.invalid"}"#,input(52991)+String(repeating:" ",count:200)] {
            do {_=try await api.handle(bad);expect(false,"Petición no válida")}
            catch let e as URLError {expect(e.code == .badURL,"Rechazo antes de la red")}
        }
        func inspect(_ raw:String,_ id:Int) throws {
            let data=Data(raw.utf8)
            let fields=try JSONSerialization.jsonObject(with:data) as? [String:Any] ?? [:]
            let pairs=fields["topics"] as? [[String:Any]] ?? []
            expect(Set(fields.keys)==["mal","scores","source","topics","fetchedAt"],"Solo datos agregados")
            expect(pairs.allSatisfy{Set($0.keys)==["name","count"]},"Sin citas ni usuarios")
            let value=try JSONDecoder().decode(Sample.self,from:data)
            expect(value.source=="MyAnimeList" && value.mal==id,"Procedencia")
            expect((0..<30).contains(Int(Date().timeIntervalSince1970)-value.fetchedAt),"Fecha de consulta")
            expect((1...20).contains(value.scores.count) && value.scores.allSatisfy{(1...10).contains($0)},"Notas válidas")
            expect(!value.topics.isEmpty && value.topics.allSatisfy{topics.contains($0.name)},"Diccionario cerrado")
            expect(Set(value.topics.map(\.name)).count==value.topics.count,"Temas únicos")
            expect(value.topics.allSatisfy{(1...value.scores.count).contains($0.count)},"Un voto por reseña y tema")
            let counts=value.topics.map(\.count)
            expect(counts==counts.sorted(by:>),"Orden descendente")
            print("MAL \(id) · \(value.scores.count) notas · "+value.topics.map{"\($0.name) \($0.count)"}.joined(separator:", "))
        }
        let request=input(52991)
        async let first=api.handle(request)
        async let same=api.handle(request)
        let (one,two)=try await(first,same)
        expect(one==two,"Fusión de solicitudes simultáneas")
        try inspect(one,52991)
        try inspect(await api.handle(input(20)),20)
        try await Task.sleep(for:.milliseconds(1100))
        expect(try await api.handle(request)==one,"Reutilización de la muestra")
        try inspect(await api.handle(input(50594)),50594)
        print("\(checks) verificaciones de reseñas superadas.")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -warnings-as-errors -parse-as-library Sources/ReviewSample.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check"
