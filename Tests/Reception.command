#!/bin/zsh
set -eu
cd "$0:h/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-reception.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/Verify.swift" <<'SWIFT'
import Foundation

// No fixed vote counts or ratings. Query all three providers
// live and check each channel using those same responses.
@main enum Verify {
    struct Roll:Decodable {
        struct Source:Decodable {let count:Int, stale:Bool, fetchedAt:Int}
        struct Card:Decodable {
            struct Sample:Decodable {
                struct Point:Decodable {let score:Int}
                let nodes:[Point]
            }
            let id:Int, idMal:Int?,title:String, year:Int?, format:String
            let minutes:Int?,studio:String?,reviews:Sample?
            let averageScore:Int?,votes:Int?
            let mal:Reception.MALScore?, imdb:Reception.IMDbScore?
        }
        let items:[Card],matches:[[Card]],source:String,fetchedAt:Int
        let channels:[String:Source]
    }
    static func main() async {
        do { try await verify() }
        catch {
            print("Failure · Could not verify reception · \(error.localizedDescription)")
            exit(1)
        }
    }
    static func verify() async throws {
        var checks=0
        func expect(_ ok:Bool,_ reason:String) {
            guard ok else {print("Failure · "+reason);exit(1)}
            checks+=1
        }
        func query(_ titles:[String],_ format:String="series") throws -> String {
            let d=try JSONSerialization.data(withJSONObject:["op":"scores","titles":titles,"format":format])
            return String(decoding:d,as:UTF8.self)
        }
        func inspect(_ json:String,_ count:Int,_ formats:Set<String>) throws -> Roll {
            let roll=try JSONDecoder().decode(Roll.self,from:Data(json.utf8))
            let all=roll.items+roll.matches.flatMap{$0}
            expect(roll.source=="Neko" && roll.fetchedAt>0,"Source and date")
            print("Active sources · "+roll.channels.keys.sorted().joined(separator:", "))
            expect(Set(roll.channels.keys)==["ani","mal","imdb"],"Three active providers")
            expect(roll.channels.values.allSatisfy{$0.fetchedAt>0 && !$0.stale && $0.count>0},"Current data")
            expect((1...50).contains(roll.channels["ani"]?.count ?? 0),"AniList boundary")
            expect((1...100).contains(roll.channels["mal"]?.count ?? 0),"MyAnimeList boundary")
            expect(roll.matches.count==count && roll.matches.allSatisfy{$0.count<=12},"References in order")
            expect(roll.items.count<=150 && roll.items.allSatisfy{formats.contains($0.format)},"Format and size")
            let malIDs=roll.items.compactMap(\.idMal)
            expect(malIDs.count==Set(malIDs).count,"Identity by edition")
            expect(roll.items.contains{$0.id==0 && $0.idMal != nil && $0.mal != nil},"MAL adds results")
            expect(roll.items.contains{$0.id>0 && $0.mal != nil && $0.imdb != nil},"Match across three sources")
            expect(all.filter{$0.id==0}.allSatisfy{$0.averageScore==nil && $0.votes==nil && $0.mal != nil},"No invented AniList scores")
            expect(all.filter{$0.id>0}.allSatisfy{(1...100).contains($0.averageScore ?? 0) && ($0.votes ?? 0)>0},"AniList ratings")
            expect(all.allSatisfy{card in
                guard let mal=card.mal else {return true}
                return mal.id==card.idMal && mal.year==card.year && (1...10).contains(mal.score) && mal.votes>0 && mal.scale==10
            },"MAL identity, scale and votes")
            expect(all.allSatisfy{card in
                guard let imdb=card.imdb else {return true}
                return imdb.scope==(card.format=="MOVIE" ? "movie":"series") && (!imdb.shared || imdb.scope=="series")
                    && imdb.scale==10 && (1...10).contains(imdb.score) && imdb.votes>0
            },"IMDb scope and votes")
            print("\(roll.items.count) editions · \(roll.channels["ani"]!.count) AniList + \(roll.channels["mal"]!.count) MyAnimeList · \(roll.channels["imdb"]!.count) with IMDb links")
            return roll
        }
        let api=Reception.shared
        for invalid in try [query([""]),query(["Correo nombre@example.org"]),query(["https://invalid.invalid"]),
                            query(["perfil\nsecreto"]),query(["A","B","C","D","E"]),query([],"not-a-format"),
                            #"{"op":"scores","titles":["Naruto"],"format":"series","profile":"nombre"}"#] {
            do {_=try await api.handle(invalid);expect(false,"Entry Validation")}
            catch let error as URLError {expect(error.code == .badURL,"Rejection before query")}
        }
        // Start without an on-disk index. The first request starts the download and
        // a subsequent detail query reuses that task.
        let input=try query(["Sousou no Frieren","Sousou no Frieren 2nd Season","Steins;Gate","Naruto"])
        async let first=api.handle(input)
        async let same=api.handle(input)
        let (one,two)=try await (first,same)
        expect(one==two,"Coalesce concurrent queries")
        _=try await IMDb.lookup(anilist:20,mal:20,movie:false)
        let series=try inspect(await api.handle(input),4,["TV","TV_SHORT","ONA"])
        let ids=[52991,59978,9253,20]
        var editions=[Roll.Card]()
        for (i,id) in ids.enumerated() {
            guard let match=series.matches[i].first(where:{$0.idMal==id}) else {print("Missing reference \(id)");exit(1)}
            expect(match.mal != nil && match.id>0 && match.imdb != nil,"Ratings from all three providers")
            expect(match.minutes != nil && match.studio != nil,"Runtime and studio by edition")
            let sample=match.reviews?.nodes ?? []
            expect((1...8).contains(sample.count) && sample.allSatisfy{(0...100).contains($0.score)},"Sample of reviews")
            print("\(match.title) · AniList \(match.averageScore!)/100 · MAL \(match.mal!.score)/10 · IMDb \(match.imdb!.score)/10 · \(sample.count) reviews")
            editions.append(match)
        }
        expect(editions[0].year != editions[1].year && editions[0].imdb?.id==editions[1].imdb?.id &&
               editions[0].imdb?.shared==true && editions[1].imdb?.shared==true,"Full series IMDb")
        let bundle=try query(["Bleach","Dragon Ball","Soul Eater","Fairy Tail"])
        let four=try JSONDecoder().decode(Roll.self,from:Data(try await api.handle(bundle).utf8))
        for (i,id) in [269,223,3588,6702].enumerated() {
            expect(four.matches[i].contains{$0.idMal==id && $0.mal?.id==id},"Four MAL ratings outside top results · \(id)")
        }
        // Check merging separately on real pages without waiting
        // for a server outage.
        let req=try Leaderboard.Request(input)
        let ani=try await Leaderboard.shared.board(req)
        let mal=try await TenraiPages.shared.list(.ranking(.series))
        let index=await IMDb.rankingIndex()
        let onlyAni=Reception.combine(req,ani:ani,mal:nil,references:[:],index:index)
        expect(onlyAni.items.count==ani.items.count && onlyAni.items.allSatisfy{$0.mal==nil},"AniList without MAL")
        try await Task.sleep(for:.milliseconds(1050))
        let search=try await TenraiPages.shared.list(.search(req.titles[3]))
        let onlyMAL=Reception.combine(req,ani:nil,mal:mal,references:[3:search],index:index)
        expect(onlyMAL.items.count==mal.rows.count && onlyMAL.items.allSatisfy{$0.id==0 && $0.averageScore==nil},"MAL without AniList")
        expect(onlyMAL.matches[0].contains{$0.idMal==52991 && $0.imdb?.shared==true},"Frieren by MAL")
        expect(onlyMAL.matches[3].contains{$0.idMal==20 && $0.imdb?.id=="tt0409591"},"Naruto outside MAL top results")
        let movies=try inspect(await api.handle(query(["Sousou no Frieren"],"movie")),1,["MOVIE"])
        expect(movies.matches[0].contains{$0.idMal==52991 && $0.format=="TV"},"Series reference against movies")
        print("\(checks) cross-source checks passed with live data.")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -warnings-as-errors -D IMDB_FIXTURES -parse-as-library Sources/{Leaderboard,MyAnimeList,IMDb,Reception}.swift "$tmp/Verify.swift" -o "$tmp/verify"
"$tmp/verify" "$tmp"
