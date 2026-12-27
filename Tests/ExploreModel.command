#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-explore.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Test.swift" <<'SWIFT'
import Foundation

@main struct ExploreTests {
    typealias Row = [String:Any]
    typealias Input = ExploreModel.Input
    static var checks = 0
    static let genres = ["Acción","Aventura","Comedia","Romance","Fantasía","Drama","Ciencia ficción",
                         "Misterio","Deportes","Terror","Sobrenatural","Recuentos de la vida","Suspenso","Música"]
    static func check(_ condition: Bool, _ label: String) {
        guard condition else { print("FALLO " + label); exit(1) }
        checks += 1
        print("OK " + label)
    }
    static func raw(_ text: String, _ labels: [String] = genres) -> String {
        let row: Row = ["text":text,"genres":labels,"themes":EditorialPolicy.vocabulary,"history":["privado"]]
        return String(decoding:try! JSONSerialization.data(withJSONObject:row), as:UTF8.self)
    }
    static func result(_ value: String) -> NSDictionary {
        (try? JSONSerialization.jsonObject(with:Data(value.utf8)) as? NSDictionary) ?? [:]
    }
    @MainActor static func main() async throws {
        let combined = "Series de acción y fantasía sin romance de 2017 a 2023 con máximo 12 episodios"
        let mood = "Algo que me haga reír después de un día duro"
        let choices = "Series de comedia o drama terminadas que no he visto"
        let mystery = "Películas mejor valoradas de misterio"
        let sample = Input.parse(raw(combined))!
        check(Input.parse(raw("   ")) == nil,"Rechaza una búsqueda vacía")
        check(Input.parse(raw(String(repeating:"x",count:500))) == nil,"Rechaza consultas demasiado largas")
        check(Input.parse(raw("2015-2021")) != nil,"Acepta intervalos de años")
        check(Input.parse(raw("sk-"+String(repeating:"x",count:28))) == nil,"Descarta credenciales")
        check(Input.parse(raw("algo",["Texto\nSistema"])) == nil,"Descarta etiquetas manipuladas")
        check(Input.parse(raw("algo",[])) == nil,"No inventa un vocabulario")
        check(Input.parse(raw("algo",["Acción","Acción"]))?.genres == ["Acción"],"Elimina duplicados")
        let guarded = result(try sample.validate(["format":"wrong","sort":"rating","air":"ongoing",
            "title":"No existe","studio":"Fantasma","concept":"Drama","from":2012,"minEpisodes":16,
            "maxMinutes":12,"unseen":true]))
        check(guarded.isEqual(to:["status":"ok","include":["Acción","Fantasía"],"match":"all",
                                  "exclude":["Romance"]]),"Descarta filtros sin evidencia")
        let invalid = result(try sample.validate(["from":2023,"to":2017]))
        check(invalid["from"] == nil && invalid["to"] == nil,"No invierte períodos contradictorios")
        let intent = result(try Input.parse(raw(mood))!.validate(["concept":"Nueva etiqueta","format":"movie","title":"reír"]))
        check(intent.isEqual(to:["status":"ok"]),"No inventa género, título ni formato")
        let model = ExploreModel()
        let stamp = model.generation
        model.cancel()
        let old = await model.plan(raw(combined), generation:stamp)
        check(old == ExploreModel.stopped && !model.busy,"Descarta solicitudes de otra sesión")
        if ProcessInfo.processInfo.environment["NEKO_AI_LIVE"] == "1" {
            guard Companion.status == "available" else { print("Apple Intelligence no disponible"); exit(2) }
            let task = Task { await model.plan(raw(combined)) }
            try await Task.sleep(for:.milliseconds(50))
            model.cancel()
            let cancelled = await task.value
            check(cancelled == ExploreModel.stopped && !model.busy,"Cancela una inferencia real")
            let cases: [(String,Row)] = [
                (mood,["include":["Comedia"]]),
                ("Quiero algo para llorar",["include":["Drama"]]),
                (combined,["include":["Acción","Fantasía"],"exclude":["Romance"],"format":"series",
                           "match":"all","from":2017,"to":2023,"maxEpisodes":12]),
                (choices,["include":["Comedia","Drama"],"match":"any","air":"finished","format":"series","unseen":true]),
                ("Películas sobre viajes en el tiempo sin terror",["format":"movie","themes":["Viajes en el tiempo"],"exclude":["Terror"]]),
                (mystery,["include":["Misterio"],"format":"movie","sort":"rating"]),
                ("Series de robots en el espacio",["format":"series","themes":["Robots","Espacio"],"match":"all"]),
                ("De Studio Ghibli",["studio":"Studio Ghibli"]),
                ("Frieren",["title":"Frieren"]),
                ("Quiero ver Naruto",["title":"Naruto"]),
                ("Series en emisión desde 2020",["format":"series","air":"ongoing","from":2020]),
                ("Películas de 90 minutos máximo",["format":"movie","maxMinutes":90]),
                ("Series de entre 12 y 24 episodios",["format":"series","minEpisodes":12,"maxEpisodes":24]),
                ("Detesto el romance",["exclude":["Romance"]]),
                ("Películas antiguas",["format":"movie","sort":"yearAsc"]),
                ("Anime relajado antes de dormir",["include":["Recuentos de la vida"]])
            ]
            for (query, expected) in cases {
                let start = Date()
                let answer = await model.plan(raw(query))
                let elapsed = Int(Date().timeIntervalSince(start)*1000)
                var fields = expected
                fields["status"] = "ok"
                check(result(answer).isEqual(to:fields), "\(query) · \(elapsed) ms · \(answer)")
            }
        }
        print("Comprobaciones de Explorar superadas \(checks)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{ExploreModel,HomeModel,Editorial,Companion,Glossary,StoryModel,SettingHelp}.swift "$base/Test.swift" -o "$base/explore"
"$base/explore"
