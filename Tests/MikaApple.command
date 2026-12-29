#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cat > "$dir/Compare.swift" <<'SWIFT'
import Foundation
@main struct Compare {
    @MainActor static func main() async throws {
        guard Companion.status=="available" else { print("Apple Intelligence unavailable");exit(2) }
        let model=ExploreModel()
        let cases=[
            ("Tenemos 45 minutos para ver juntos algo de nuestra lista","watch",45),
            ("Tengo 20 min, arma una sesión para esta noche","watch",20),
            ("Prepare 90 minutes of episodes to download for a flight","download",90),
            ("Crea una lista de películas de fantasía","list",0),
            ("Stop after this episode","stop",0),
            ("Avísame cuando termine esta serie","remember",0),
            ("Continúa en mi otro dispositivo","handoff",0),
            ("Mejor 35 minutos, sin terror","edit",35),
            ("¿Cuál es la serie con más episodios?","none",0),
            ("What happened last episode? Catch me up","recap",0)
        ]
        var passed=0
        for (text,expected,time) in cases {
            let payload:[String:Any]=["operation":"arrange","text":text,"themes":[],"genres":["Acción","Comedia","Terror","Fantasía","Drama","Romance","Recuentos de la vida"]]
            let raw=String(decoding:try JSONSerialization.data(withJSONObject:payload),as:UTF8.self)
            let start=Date()
            let reply=await model.plan(raw)
            let result=try JSONSerialization.jsonObject(with:Data(reply.utf8)) as? [String:Any]
            let ok=result?["action"] as? String == expected && result?["minutes"] as? Int == time
            if ok {passed+=1}
            print("\(ok ? "OK" : "MISS") · \(expected) · \(Int(Date().timeIntervalSince(start)*1000)) ms · \(reply)")
        }
        print("Apple task and time extraction \(passed)/\(cases.count)")
        if passed != cases.count { exit(1) }
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{NekoLanguage,ExploreModel,HomeModel,Editorial,Companion,Glossary,StoryModel,SettingHelp}.swift "$dir/Compare.swift" -o "$dir/compare"
"$dir/compare"
