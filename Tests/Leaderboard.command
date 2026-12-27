#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-rank.XXXXXXXX")
trap 'unlink "$tmp/Check.swift"; if [[ -f "$tmp/check" ]]; then unlink "$tmp/check"; fi; rmdir "$tmp"' EXIT
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation

@main enum LeaderboardCheck {
    struct Row:Decodable {
        let id,averageScore,votes:Int
        let title,format:String
        let aliases,genres:[String]
        let year:Int?
    }
    struct Board:Decodable {
        let source:String
        let fetchedAt:Int
        let stale:Bool
        let items:[Row]
        let matches:[[Row]]
    }
    static func main() async {
        do { try await verify() }
        catch {
            print("Fallo · No se pudo consultar el ranking · \(error.localizedDescription)")
            exit(1)
        }
    }
    static func verify() async throws {
        var checks=0
        func require(_ ok:Bool,_ name:String) {
            guard ok else {print("Fallo · "+name);exit(1)}
            checks+=1
        }
        let service=Leaderboard.shared
        func query(_ titles:[String],_ format:String="series") throws -> String {
            let data=try JSONSerialization.data(withJSONObject:["op":"scores","format":format,"titles":titles])
            return String(decoding:data,as:UTF8.self)
        }
        func review(_ response:String,_ count:Int,_ kinds:Set<String>) throws -> Board {
            let board=try JSONDecoder().decode(Board.self,from:Data(response.utf8))
            let fresh=Int(Date().timeIntervalSince1970)-board.fetchedAt
            require(board.source=="AniList" && !board.stale && (0...30).contains(fresh),"Fuente y hora actuales")
            require(board.matches.count==count && board.matches.allSatisfy{$0.count<=8},"Correspondencia en orden")
            require((1...50).contains(board.items.count),"Tamaño del ranking")
            require(Set(board.items.map(\.id)).count==board.items.count,"Sin identificadores duplicados")
            require(board.items.allSatisfy{kinds.contains($0.format)},"Formato del ranking")
            let all=board.items+board.matches.flatMap{$0}
            require(all.allSatisfy{(1...100).contains($0.averageScore) && $0.votes>0 && $0.id>0},"Escala y votos")
            require(!all.contains{!Set($0.genres).isDisjoint(with:["Hentai","Ecchi","Adult"])},"Contenido general")
            require(zip(board.items,board.items.dropFirst()).allSatisfy{$0.averageScore>=$1.averageScore},"Orden por nota")
            return board
        }
        let invalid=try [
            "{}",query([""]),query(["Frieren\nperfil"]),query(["mi correo"]),
            query(["https://example.com"]),query(["prueba@example.org"]),query(["+18"]),
            query(["Hentai"]),query(["Ecchi"]),query(["A","B","C","D","E"]),query([], "genre"),
            query([String(repeating:"a",count:181)]),
            #"{"op":"scores","titles":["Naruto"],"format":"series","profile":"privado"}"#
        ]
        for bad in invalid {
            do {
                _=try await service.handle(bad)
                require(false,"Rechazo de entradas ajenas al ranking")
            } catch let e as URLError {
                require(e.code == .badURL,"Validación antes de consultar la red")
            }
        }
        let input=try query(["Sousou no Frieren","Haikyuu!!","Naruto","Steins;Gate"])
        async let first=service.handle(input)
        async let same=service.handle(input)
        let (fresh,combined)=try await (first,same)
        require(fresh==combined,"Solicitudes simultáneas")
        let list=try review(fresh,4,["TV","TV_SHORT","ONA"])
        let ids=[154587,20464,20,9253]
        for (i,id) in ids.enumerated() {
            guard let item=list.matches[i].first(where:{$0.id==id}) else {
                print("No se identificó la referencia \(id)"); exit(1)
            }
            require(item.format=="TV","Formato de la referencia")
            let other=list.items.filter{$0.id != id}
            let higher=other.filter{$0.averageScore>item.averageScore}
            let equal=other.filter{$0.averageScore==item.averageScore}
            require(Set(higher.map(\.id)).isDisjoint(with:Set(equal.map(\.id))),"Separación de empates")
            if let top=list.items.first(where:{$0.id==id}) {
                require(item.averageScore==top.averageScore,"Coincidencia de nota en ambas consultas")
            }
            print("\(item.title) · \(item.averageScore)/100 · \(item.votes) votos · \(higher.count) superiores y \(equal.count) empates entre \(list.items.count) series")
        }
        try await Task.sleep(for:.milliseconds(1100))
        let reused=try await service.handle(input)
        require(fresh==reused,"Reutilización de la misma instantánea")
        let films=try await service.handle(query(["Sousou no Frieren"],"movie"))
        let movies=try review(films,1,["MOVIE"])
        require(movies.matches[0].contains{$0.id==154587 && $0.format=="TV"},"Referencia independiente del formato pedido")
        let all=try await service.handle(query([],"any"))
        _=try review(all,0,["MOVIE","TV","TV_SHORT","ONA","SPECIAL","OVA"])
        print("\(checks) verificaciones aprobadas con datos reales de AniList.")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -warnings-as-errors -parse-as-library Sources/Leaderboard.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check"
