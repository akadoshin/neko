#!/bin/zsh
set -eu
cd "$0:h/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-identify.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT

cat > "$base/Identify.swift" <<'SWIFT'
import Foundation

@main struct Identify {
    static var checks=0
    static func check(_ pass:Bool, _ label:String) {
        guard pass else {print("FALLO " + label);exit(1)}
        checks+=1
        print("OK " + label)
    }
    static func request(_ message:String,_ hint:String?) -> Companion.Input {
        Companion.Input(message:message,previous:"Busca Frieren",tastes:["Comedia","Romance"],
                        options:["Frieren","Sousou no Frieren 2nd Season"],genres:["Drama"],
                        mode:"route",hint:hint,providers:["anthropic","openai"])
    }
    struct Result:Decodable {
        let id:UUID
        let intent,model,reasoning,reply,query:String
        let guesses:[String]?
        let guessStatus:String?
    }
    static func evaluate(_ message:String,_ hint:String?) async throws -> Result {
        let json=try JSONEncoder().encode(request(message,hint))
        let data=try await Companion.ask(String(decoding:json,as:UTF8.self))
        return try JSONDecoder().decode(Result.self,from:Data(data.utf8))
    }
    @MainActor static func main() async throws {
        let original="hay una serie de dos hermanos que son alquimistas, como se llama?"
        for term in [original,"https://example.org","sk-"+String(repeating:"t",count:26),
                     String(repeating:"年",count:60),"Mi nombre\nes","correo@example.org",
                     "Perfil #33","www.example.org","<b>Hola</b>","..\\datos","123456789"] {
            check(Companion.Route.titles([term],for:original).isEmpty,"Descarta una hipótesis no utilizable")
        }
        let clean=Companion.Route.titles(["«Steins;Gate»","STEINS GATE","千と千尋の神隠し"],for:original)
        check(clean==["Steins;Gate","千と千尋の神隠し"],"Unifica variantes conservando grafía y títulos multilingües")
        check(Companion.Route.titles(["A","B","C","D"],for:original)==["A","B","C"],"Acota los títulos")
        check(Companion.Route.intents(for:request(original,nil)).contains("identify"),"Admite reconocer la obra sin pista previa")
        let other=["me quiero reír","¿Cómo se llama el protagonista de Naruto?","¿Cómo se llama la canción del opening de Death Note?",
                   "¿Cómo se llama la técnica de Luffy que convierte su cuerpo en goma?","¿Cómo se llama la mamá de Edward?",
                   "¿Qué nota tiene Naruto?","Busca «Fullmetal Alchemist»","¿Cuántos capítulos tiene la segunda?"]
        for text in other {
            check(!Companion.Route.intents(for:request(text,nil)).contains("identify"),"Conserva otra intención en «"+text+"»")
        }
        if ProcessInfo.processInfo.environment["NEKO_AI_LIVE"]=="1" {
            guard Companion.status=="available" else {print("Apple Intelligence no disponible");exit(2)}
            var ids=Set<UUID>()
            let cases:[(String,String?,[String])]=[
                (original,"identify",["fullmetalalchemist","haganenorenkinjutsushi"]),
                (original,nil,["fullmetalalchemist","haganenorenkinjutsushi"]),
                ("me acuerdo de dos hermanos q hacen alkimia, uno era una armadura","identify",["fullmetalalchemist","haganenorenkinjutsushi"]),
                ("Busco una peli donde dos chicos intercambian cuerpos y hay un cometa","identify",["yourname","kiminonawa"]),
                ("What is the anime with the bald superhero who beats every enemy with a single punch?","identify",["onepunchman"]),
                ("Vi un anime sobre un científico que manda mensajes al pasado con un microondas","identify",["steinsgate"]),
                ("¿En qué serie sale Edward Elric? No me acuerdo del nombre","identify",["fullmetalalchemist","haganenorenkinjutsushi"])
            ]
            for (question,hint,expected) in cases {
                let result=try await evaluate(question,hint)
                check(ids.insert(result.id).inserted && result.intent=="identify" &&
                      result.model=="apple" && result.reasoning=="direct","Decisión de reconocimiento en el Mac")
                check(result.reply.isEmpty && result.query.isEmpty,"Hipótesis aisladas de búsquedas y respuestas")
                let raw=result.guesses ?? []
                let names=raw.map{$0.lowercased().filter{$0.isLetter || $0.isNumber}}
                check(result.guessStatus=="ok" && (1...3).contains(raw.count) &&
                      names.contains{ name in expected.contains{ name.hasPrefix($0) } },
                      "Candidato para «"+question+"» → "+raw.joined(separator:" · "))
            }
            for text in other.prefix(3) {
                let result=try await evaluate(text,nil)
                check(result.intent != "identify" && result.guesses==nil && result.guessStatus==nil,
                      "Sin hipótesis para «"+text+"»")
            }
        }
        print("Comprobaciones de identificación superadas \(checks)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{Companion,Glossary,StoryModel,SettingHelp}.swift "$base/Identify.swift" -o "$base/Identify"
"$base/Identify"
