#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-knowledge.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cat > "$scratch/Test.swift" <<'SWIFT'
import Foundation

@main struct Check {
    typealias Object=[String:Any]
    enum Failure:Error {case check(String)}
    static func main() async throws {
        let engine=Knowledge(file:URL(fileURLWithPath:"Resources/NekoIndex.sqlite"))
        var total=0,latencies=[Double]()
        func check(_ condition:Bool,_ label:String) throws {
            if !condition {throw Failure.check(label)}
            total+=1
        }
        func send(_ request:Object) async throws -> Object {
            let data=try JSONSerialization.data(withJSONObject:request)
            let result=try await engine.handle(String(decoding:data,as:UTF8.self))
            guard let value=try JSONSerialization.jsonObject(with:Data(result.utf8)) as? Object else {throw Failure.check("JSON")}
            return value
        }
        func rows(_ result:Object) throws -> [Object] {
            guard let list=result["items"] as? [Object] else {throw Failure.check("items")}
            return list
        }
        let available=try await send(["op":"status"])["semantic"] as? Bool==true
        print("Embeddings disponibles",available)
        let cases:[(String,[String],[String])]=[
            ("una serie de viajes en el tiempo",["Viajes en el tiempo"],["Steins;Gate","Summertime Render","Gnosia","Re:Zero","Suzumiya Haruhi","Boku dake ga Inai Machi"]),
            ("Quiero ver un anime sobre voleibol",["voleibol"],["Haikyuu!!","Attack No.1","2.43:","Attacker You!","Ashita e Attack!"]),
            ("cocina",["Cocina"],["Dungeon Meshi","Tondemo Skill","Isekai Shokudou","Hibi wa Sugiredo","Yume-iro","Ristorante","Chuuka Ichiban"]),
            ("quiero volver al pasado y evitar una tragedia",["Viajes en el tiempo","drama triste y tragedia","viajar al pasado y cambiar el futuro"],["Steins;Gate","Summertime Render","Re:Zero","Boku dake ga Inai Machi","Higurashi","Mahou Shoujo Madoka"])
        ]
        for semantic in [false,true] {
            var hits=0
            for (text,required,expected) in cases {
                let start=Date()
                let result=try await send(["op":"search","text":text,"semantic":semantic])
                let ms=Date().timeIntervalSince(start)*1000
                latencies.append(ms)
                let list=try rows(result)
                try check((3...32).contains(list.count),"cantidad "+text)
                try check(list.allSatisfy{Set(required).isSubset(of:Set($0["terms"] as? [String] ?? []))},"etiquetas "+text)
                try check((result["semantic"] as? Bool)==(available && semantic),"ruta "+text)
                let names=list.prefix(3).compactMap{$0["title"] as? String}
                let matches=names.filter{title in expected.contains(where:title.hasPrefix)}.count
                hits+=matches
                try check(Set(names.map{$0.components(separatedBy:"!!")[0]}).count==3,"diversidad "+text)
                print(String(format:"%.2f ms",ms),text,names)
            }
            print("Aciertos sobre 12 posiciones en cuatro consultas de control",hits,"semántica solicitada",semantic)
            try check(hits>=10,"regresión de relevancia")
        }
        let noHorror=try rows(await send(["op":"search","text":"viajes en el tiempo sin terror","semantic":true,"format":"series","minutes":25]))
        try check(!noHorror.isEmpty && noHorror.allSatisfy{card in
            let minutes=card["minutes"] as? Int ?? 0
            return ["TV","ONA"].contains(card["type"] as? String ?? "") && (1...25).contains(minutes)
             && !(card["genres"] as? [String] ?? []).contains("Terror")
        },"restricciones de género, formato y duración")
        let alias=try rows(await send(["op":"titles","text":"Spirited Away"]))
        try check(alias.first?["exact"] as? Bool==true && alias.first?["title"] as? String=="Sen to Chihiro no Kamikakushi","alias")
        try check(alias.allSatisfy{$0["terms"]==nil},"títulos sin etiquetas técnicas")
        let filtered=try rows(await send(["op":"titles","text":"Spirited Away","format":"series"]))
        try check(!filtered.contains{$0["exact"] as? Bool==true},"formato en alias exacto")
        let lookup=try rows(await send(["op":"lookup","names":["Steins;Gate","_0_0_0_0_"]]))
        try check(lookup.count==1 && lookup.first?["at"] as? Int==0 && lookup.first?["aliases"]==nil && lookup.first?["terms"]==nil,"consulta por lotes")
        await engine.releaseVectors()
        let status=try await send(["op":"status"])
        try check(status["ready"] as? Bool==false,"descarga")
        let lexical=try rows(await send(["op":"search","text":"vóley","semantic":false]))
        try check(lexical.count>0,"alias y acentos sin vectores")
        let cold=try await send(["op":"status"])
        try check(cold["ready"] as? Bool==false,"sin inferencia")
        for bad in [#"{"op":"search","text":"hola","minutes":-1}"#,#"{"op":"write"}"#,#"{"op":"titles","text":"   "}"#] {
            let rejected=(try? await engine.handle(bad))==nil
            try check(rejected,"entrada inválida")
        }
        let board=try await send(["op":"facts","format":"series","metric":"episodes","direction":"desc"])
        let leaders=try rows(board)
        let episodes=leaders.compactMap{$0["episodes"] as? Int}
        try check((board["checked"] as? Int ?? 0)>4000 && board["date"] as? String=="2026-07-04","muestra JP")
        try check(leaders.count==12 && episodes==episodes.sorted(by:>),"orden total de episodios")
        try check(leaders.first?["title"] as? String=="Sazae-san" && episodes.first==2858,"primera sin sumar espejos")
        try check(leaders.first?["conflict"] as? Bool==true && leaders.first?["multiSegment"] as? Bool==true,"ficha con segmentos")
        try check(leaders.first?["totalMinutes"] as? Int==2858*24,"minutos estimados")
        try check(leaders.allSatisfy{($0["sources"] as? Int ?? 0)>=2 && $0["origin"] as? String=="jp" &&
            ($0["picture"] as? String ?? "").hasPrefix("https://") && ["ONA","TV"].contains($0["type"] as? String ?? "")},"origen y formatos de serie")
        let other=try await send(["op":"facts","origin":"all"])
        try check((board["alternateLeader"] as? Object)?["id"] as? Int == (other["items"] as? [Object])?.first?["id"] as? Int &&
            board["alternateChecked"] as? Int==other["checked"] as? Int,"otras procedencias")
        let complete=try rows(await send(["op":"facts","status":"finished","metric":"episodes","genres":["Accion"],"min":24,"max":200]))
        try check(!complete.isEmpty && complete.allSatisfy{(24...200).contains($0["episodes"] as? Int ?? 0) &&
            $0["status"] as? String=="finished" && ($0["genres"] as? [String] ?? []).contains("Acción")},"acotación de género y recuento")
        let oldest=try rows(await send(["op":"facts","direction":"asc","metric":"year","format":"series"]))
        try check(oldest.first?["year"] as? Int==1961 && oldest.first?["title"] as? String=="Instant History","orden por estreno")
        let ghibli=try rows(await send(["op":"facts","format":"movie","metric":"minutes","studio":"Ghibli"]))
        try check(!ghibli.isEmpty && ghibli.allSatisfy{ $0["type"] as? String=="MOVIE" &&
            ($0["studios"] as? [String] ?? []).contains{ $0.lowercased().contains("ghibli") }},"filtrar por estudio")
        let seasons=try rows(await send(["op":"facts","season":"spring","year":2024]))
        try check(!seasons.isEmpty && seasons.allSatisfy{$0["season"] as? String=="spring" && $0["year"] as? Int==2024},"temporada y año")
        let timeRows=try rows(await send(["op":"facts","metric":"totalMinutes","format":"series"]))
        let estimates=timeRows.compactMap{$0["totalMinutes"] as? Int}
        try check(!estimates.isEmpty && estimates==estimates.sorted(by:>) && timeRows.allSatisfy{
            $0["totalMinutes"] as? Int==($0["episodes"] as? Int ?? 0)*($0["minutes"] as? Int ?? 0)
        },"duración estimada")
        let matchNames=["Naruto","Frieren","Sousou no Frieren 2nd Season","Detective Conan","One Piece","Sazae-san","no-existe-908722"]
        let matchBoard=try await send(["op":"facts","format":"series","names":matchNames])
        let matched=matchBoard["matches"] as? [[Object]] ?? []
        try check(matched.count==matchNames.count && matched.last?.isEmpty==true,"correspondencia de nombres")
        try check(matched.compactMap{$0.first?["episodes"] as? Int}==[220,28,10,1205,1168,2858],"capítulos por edición")
        try check(matched[3].count==1 && matched[3][0]["conflict"] as? Bool==true,"deduplicación por alias con otra fuente")
        try check(matched[1].first?["idMal"] as? Int==52991 && matched[1].first?["anilist"] as? Int==154587,"ids de catálogo")
        let invalid:[Object]=[["metric":"media"],["direction":"random"],["format":"ova"],["origin":"maybe"],
            ["min":-2],["min":5,"max":4],["year":-1],["season":"verano"],["status":"FINISHED"],
            ["names":Array(repeating:"A",count:9)],["genres":[""]],["studio":" "]]
        for input in invalid {
            let body=input.merging(["op":"facts"]){_,new in new}
            let accepted=(try? await send(body)) != nil
            try check(!accepted,"filtros de datos no válidos")
        }
        let noInjection=try rows(await send(["op":"facts","studio":"x' OR 1=1 --"]))
        try check(noInjection.isEmpty,"predicados parametrizados")
        let coldFacts=try await send(["op":"status"])
        try check(coldFacts["ready"] as? Bool==false,"datos sin cargar vectores")
        print("Series de Japón",board["checked"] ?? "", "todas las procedencias",other["checked"] ?? "","primera",leaders.first?["title"] ?? "",episodes.first ?? 0)

        let samples=latencies.sorted()
        print("Mediana de consultas en ms",(samples[samples.count/2]+samples[(samples.count-1)/2])/2)
        print("Comprobaciones del índice superadas",total)
    }
}
SWIFT
xcrun swiftc -O -warnings-as-errors -parse-as-library -target arm64-apple-macos14.0 -swift-version 5 Sources/{PlotVectors,Multilingual,Knowledge}.swift "$scratch/Test.swift" -o "$scratch/test"
"$scratch/test"
