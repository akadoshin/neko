#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d "$TMPDIR/neko-suggestions.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
cat > "$scratch/Check.swift" <<'SWIFT'
import Foundation
@main struct Check {
    typealias Object=[String:Any]
    enum Failure:Error {case check(String)}
    static func main() async throws {
        let file=URL(fileURLWithPath:"Resources/NekoIndex.sqlite")
        let engine=Knowledge(file:file)
        var checks=0
        func check(_ condition:Bool,_ reason:String) throws {
            guard condition else {throw Failure.check(reason)}
            checks+=1
        }
        func request(_ text:String,_ kind:String="any",enabled:Bool=true) async throws -> (rows:[Object],semantic:Bool,ms:Double) {
            let body=try JSONSerialization.data(withJSONObject:["op":"suggest","text":text,"semantic":enabled,"format":kind])
            let start=ProcessInfo.processInfo.systemUptime
            let result=try await engine.handle(String(decoding:body,as:UTF8.self))
            let ms=(ProcessInfo.processInfo.systemUptime-start)*1000
            guard let reply=try JSONSerialization.jsonObject(with:Data(result.utf8)) as? Object,
                  let rows=reply["items"] as? [Object],let semantic=reply["semantic"] as? Bool else {throw Failure.check("JSON")}
            return (rows,semantic,ms)
        }
        let questions=[
            ("Niña rara conectada al internet mundo alterno, que serie es?","Serial Experiments Lain"),
            ("hay una serie de dos hermanos que son alquimistas, como se llama?","Fullmetal Alchemist: Brotherhood"),
            ("hermanos alquimistas","Fullmetal Alchemist: Brotherhood"),
            ("humanidad vive tras muros para protegerse de gigantes","Shingeki no Kyojin"),
            ("padre espía madre asesina y niña lee mentes","Spy x Family"),
            ("aventuras de una elfa después de derrotar al rey demonio","Sousou no Frieren"),
            ("un estudiante encuentra un cuaderno de la muerte","Death Note"),
            ("padres convertidos en cerdos","Sen to Chihiro no Kamikakushi"),
            ("un héroe calvo que derrota a todos de un puñetazo","One Punch Man"),
            ("un niño descubre que su padre es un cazador","Hunter x Hunter"),
            ("voleibol","Haikyuu!!"),
            ("viajes en el tiempo","Steins;Gate"),
            ("a school volleyball team","Haikyuu!!"),
            ("two brothers who are alchemists","Fullmetal Alchemist: Brotherhood")
        ]
        var warm=[Double](),signals=Set<String>()
        for (i,(text,target)) in questions.enumerated() {
            let (rows,semantic,ms)=try await request(text)
            let first=rows.first?["title"] as? String ?? "-"
            print(String(format:"%.2f ms",ms),text,"→",first)
            if i>0 {warm.append(ms)}
            try check(first.hasPrefix(target),text)
            try check(semantic && rows.contains(where:{$0["semantic"] as? Bool==true}),"embeddings "+text)
            let ids=rows.compactMap{$0["id"] as? Int}
            try check(Set(ids).count==rows.count && rows.count<=35,"identidad "+text)
            let scores=rows.compactMap{$0["score"] as? Double}
            try check(scores.count==rows.count && scores==scores.sorted(by:>),"orden "+text)
            for row in rows {signals.formUnion(row["signals"] as? [String] ?? [])}
        }
        try check(signals==["spanish","multilingual","words","topics"],"Fusión de señales")
        for (text,format,allowed) in [("viajes en el tiempo sin terror","series",["TV","ONA"]),("viajes en el tiempo","movie",["MOVIE"]),("comedia romántica","series",["TV","ONA"])] {
            let (rows,_,ms)=try await request(text,format)
            warm.append(ms)
            try check(!rows.isEmpty && rows.allSatisfy{allowed.contains($0["type"] as? String ?? "")},"formato "+format)
            if text.contains("sin terror"){try check(rows.allSatisfy{($0["genres"] as? [String])?.contains("Terror") != true},"exclusión")}
        }
        for text in [""," ",String(repeating:"a",count:641),"no","quiero ver","nombre de una serie","qwertyui sdfghjkl","zzqwertrsas","zzzzzzzz","1234567","https://example.invalid/lain","correo prueba@example.invalid","teléfono 12345678","clave\0privada"] {
            let (rows,semantic,_)=try await request(text)
            try check(rows.isEmpty && !semantic,"abstención o privacidad")
        }
        let disabled=try await request(questions[0].0,enabled:false)
        try check(disabled.rows.isEmpty && !disabled.semantic,"IA desactivada")
        let unknown=try await request(questions[0].0,"unknown")
        try check(unknown.rows.isEmpty,"Formato desconocido")
        await engine.releaseVectors()
        let reloaded=try await request(questions[0].0)
        try check(reloaded.semantic && reloaded.rows.first?["title"] as? String==questions[0].1,"recarga")
        print("Mediana en caliente",String(format:"%.2f ms",warm.sorted()[warm.count/2]))
        print("Comprobaciones de búsqueda semántica superadas",checks)
    }
}
SWIFT
xcrun swiftc -O -warnings-as-errors -parse-as-library -target arm64-apple-macos14.0 -swift-version 5 Sources/{PlotVectors,Multilingual,Knowledge}.swift "$scratch/Check.swift" -o "$scratch/test"
"$scratch/test"
