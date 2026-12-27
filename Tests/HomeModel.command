#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-home.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Test.swift" <<'SWIFT'
import Foundation

@main struct HomeTests {
    typealias Row = [String:Any]
    static var checks = 0
    static func check(_ ok: Bool, _ label: String) {
        guard ok else { print("FALLO " + label); exit(1) }
        checks += 1
        print("OK " + label)
    }
    static func raw(_ row: Row) -> String {
        String(decoding:try! JSONSerialization.data(withJSONObject:row,options:.sortedKeys),as:UTF8.self)
    }
    static func result(_ value: String) -> Row {
        (try? JSONSerialization.jsonObject(with:Data(value.utf8)) as? Row) ?? [:]
    }
    static func card(_ id: Int, _ title: String, _ genres: [String], _ themes: [String], _ type: String = "series") -> Row {
        ["id":id,"title":title,"genres":genres,"themes":themes,"format":type,"year":""]
    }
    static let catalog: [Row] = [
        card(1,"Haikyuu!!",["Deportes","Comedia"],["Superación","Deportes de equipo"]),
        card(2,"Perfect Blue",["Misterio","Drama"],["Investigación"],"movie"),
        card(3,"Kuroko no Basket",["Deportes"],["Rivalidad","Deportes de equipo"]),
        card(4,"Serial Experiments Lain",["Ciencia ficción","Misterio"],[]),
        card(5,"Slam Dunk",["Deportes","Comedia"],["Amistad","Deportes de equipo"]),
        card(6,"Your Name",["Romance","Fantasía"],["Viajes en el tiempo"],"movie"),
        card(7,"Monster",["Misterio","Suspenso"],["Investigación"]),
        card(8,"Steins;Gate",["Ciencia ficción","Suspenso"],["Viajes en el tiempo"]),
        card(9,"Shirobako",["Recuentos de la vida"],["Mundo laboral"]),
        card(10,"Blue Lock",["Deportes"],["Rivalidad"]),
        card(11,"Psycho-Pass",["Ciencia ficción","Suspenso"],["Investigación"]),
        card(12,"Kaguya-sama",["Romance","Comedia"],["Vida escolar"]),
        card(13,"Death Note",["Misterio","Suspenso"],["Investigación"]),
        card(14,"Toki wo Kakeru Shoujo",["Ciencia ficción","Romance"],["Viajes en el tiempo"],"movie"),
        card(15,"Shigatsu wa Kimi no Uso",["Romance","Música"],["Vida escolar"]),
        card(16,"Cowboy Bebop",["Ciencia ficción","Acción"],["Espacio"])
    ]
    static func profile(_ genres: [String], _ themes: [String] = [], _ format: String = "any",
                        _ seeds: [Row] = [], choices: [Row] = catalog) -> Row {
        ["genres":genres,"themes":themes,"format":format,"seeds":seeds,"choices":choices]
    }

    @MainActor static func main() async throws {
        let sports = profile(["Deportes"],["Deportes de equipo"],"series",
                           [["title":"Ao Ashi","genres":["Deportes"],"themes":["Deportes de equipo"]]])
        let genres = profile(["Misterio","Suspenso"],["Investigación"],"series")
        let mix = profile(["Deportes","Misterio","Suspenso","Ciencia ficción","Romance","Comedia","Recuentos de la vida"])
        let movies = profile(["Romance"],[],"movie")
        let seed = profile([],[],"any",[["title":"Space Brothers","genres":[],"themes":["Espacio"]]])
        let format = profile([],[],"movie")
        let single = profile(["Deportes"],choices:[catalog[2]])
        let input = HomeModel.Input.parse(raw(sports))!
        check(input.choices.count == 16 && input.seeds.count == 1,"16 fichas, una referencia")
        check(HomeModel.Input.parse(raw(profile([]))) == nil,"Sin señal no se inventa una preferencia")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[]))) == nil,"Catálogo vacío")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:catalog+[catalog[1]]))) == nil,"Límite de fichas")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[catalog[1],catalog[1]]))) == nil,"Identidad repetida")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[card(17,"Anime",[],[])]))) == nil,"Fuera de rango")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[card(1,"https://example.com",[],[])]))) == nil,"URL excluida")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[card(1,"Correo@example.com",[],[]),catalog[2]])))?.choices.count == 1,"Aísla fichas inválidas")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[card(1,"+18",[],[])]))) == nil,"Excluye ficha restringida")
        check(HomeModel.Input.parse(raw(profile(["Misterio"],choices:[card(1,"sk-"+String(repeating:"z",count:26),[],[])]))) == nil,"Excluye credenciales")
        check(HomeModel.Input.parse(raw(profile(["Mis datos\n"],choices:[catalog[0]]))) == nil,"Descarta etiquetas manipuladas")
        var privateInput = sports
        privateInput["conversation"] = "texto privado"
        let minimal = try JSONEncoder().encode(HomeModel.Input.parse(raw(privateInput))!)
        check(!String(decoding:minimal,as:UTF8.self).contains("privado"),"Sin conversación en la inferencia")
        check(input.validate(lead:2,picks:[],focus:"Misterio") == nil,"La portada respeta formato y señales")
        let valid = result(input.validate(lead:3,picks:[3,18,1,1,0,-1,5],focus:"Terror")!)
        check(valid["picks"] as? [Int] == [3,1,5],"Solo IDs habilitados, sin duplicados")
        check(valid["focus"] as? String == "","Descarta el tema sin respaldo")
        check(input.threads == ["Deportes"], "Solo intereses compartidos por cuatro candidatas si existen")
        let grouped = result(input.validate(lead:3,picks:[3,18,1,1,0,-1,5],focus:"Deportes",
                                            thread:"Deportes",headline:"Deportes en equipo")!)
        let collection = grouped["collection"] as? Row
        check(collection?["title"] as? String == "Deportes en equipo" &&
              collection?["picks"] as? [Int] == [1,5,10], "Trío por afinidad, sin repetir portada")
        for bad in ["Deportes y misterio","Deportes con Naruto","Deportes mejores del año","The top sports",
                    "Deportes en <script>","Deportes\nfantasía","Deportes de equipo","Deportes en 2035"] {
            let guarded = result(input.validate(lead:1,picks:[3,5,10],focus:"Deportes",thread:"Deportes",headline:bad)!)
            check((guarded["collection"] as? Row)?["title"] as? String == "Deportes",
                  "Se conserva solo el tema ante un título inválido")
        }
        let unsupported = result(input.validate(lead:1,picks:[3,5,10],focus:"Deportes",thread:"Música",headline:"Música en la noche")!)
        check(unsupported["collection"] == nil && unsupported["lead"] as? Int == 1, "Tema inventado no afecta la portada")
        let four = HomeModel.Input.parse(raw(profile(["Deportes","Misterio"],
            choices:[catalog[0],catalog[2],catalog[4],catalog[6]])))!
        let small = result(four.validate(lead:1,picks:[3,5,7],focus:"Deportes",thread:"Deportes")!)
        check(small["collection"] == nil, "No completar un tema con títulos ajenos ni repetir la portada")
        let together = result(four.validate(lead:7,picks:[3,1,5],focus:"Misterio",thread:"Deportes",
                                           headline:"deportes: al límite")!)
        let trio = together["collection"] as? Row
        check(trio?["picks"] as? [Int] == [3,1,5] && trio?["title"] as? String == "Deportes, al límite",
              "En un grupo justo, orden del modelo y puntuación normalizada")
        let expression = result(four.validate(lead:7,picks:[3,1,5],focus:"Misterio",thread:"Deportes",
                                            headline:"pasión en cada paso")!)
        check((expression["collection"] as? Row)?["title"] as? String == "Deportes, pasión en cada paso",
              "La metáfora conserva el tema comprobado")
        let model = HomeModel()
        let stamp = model.generation
        model.cancel()
        let old = await model.plan(raw(sports),generation:stamp)
        check(old == HomeModel.stopped,"Generación caducada")
        if ProcessInfo.processInfo.environment["NEKO_AI_LIVE"] == "1" {
            guard Companion.status == "available" else { print("Apple Intelligence no disponible");exit(2) }
            let task = Task { await model.plan(raw(sports)) }
            try await Task.sleep(for:.milliseconds(50))
            model.cancel()
            let stopped = await task.value
            check(stopped == HomeModel.stopped,"Cancelación durante la inferencia real")
            let cases: [(String, Row, [Int])] = [
                ("deportes",sports,[1,3,5,10]), ("investigación",genres,[4,7,8,11,13]),
                ("cine romántico",movies,[6,14]), ("afinidad de referencia",seed,[16]),
                ("solo formato",format,[2,6,14]), ("un candidato",single,[3]),
                ("catálogo variado",mix,Array(1...16))
            ]
            for (label,row,expected) in cases {
                let start = Date()
                let response = await model.plan(raw(row))
                let elapsed = Int(Date().timeIntervalSince(start) * 1000)
                let answer = result(response)
                let lead = answer["lead"] as? Int ?? 0
                let picks = answer["picks"] as? [Int] ?? []
                let focus = answer["focus"] as? String ?? ""
                let prepared = HomeModel.Input.parse(raw(row))!
                check(answer["status"] as? String == "ok" && expected.contains(lead),
                      "Apple Intelligence · \(label) · \(elapsed) ms · \(response)")
                check(picks.first == lead && Set(picks).count == picks.count &&
                      picks.allSatisfy({ id in expected.contains(id) && prepared.choices.contains { $0.id == id } }),
                      "Orden de candidatos válido")
                check(focus.isEmpty && prepared.interests.isEmpty || prepared.interests.contains(focus) &&
                      prepared.choices.contains(where: { $0.id == lead && $0.tags.contains(focus) }),
                      "Tema de portada verificable")
                if expected.count >= 4 {
                    let collection = answer["collection"] as? Row
                    let ids = collection?["picks"] as? [Int] ?? []
                    let title = collection?["title"] as? String ?? ""
                    check(ids.count == 3 && Set(ids).count == 3 && !ids.contains(lead) && ids.allSatisfy(expected.contains),
                          "Tres sugerencias válidas distintas de portada")
                    check(prepared.threads.contains { tag in
                        EditorialPolicy.fold(title).contains(EditorialPolicy.fold(tag)) &&
                        ids.allSatisfy { id in prepared.covers.contains { $0.id == id && $0.tags.contains(tag) } }
                    }, "El tema del título está respaldado en las tres fichas")
                } else {
                    check(answer["collection"] == nil, "No se inventa una colección escasa")
                }
            }
        }
        print("Comprobaciones de portada superadas \(checks)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{HomeModel,Editorial,Companion,Glossary,StoryModel,SettingHelp}.swift "$base/Test.swift" -o "$base/home"
"$base/home"
