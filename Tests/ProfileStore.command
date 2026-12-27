#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-profiles.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Profiles.swift" <<'SWIFT'
import Foundation

private struct Directory: Decodable, Equatable {
    struct Row: Decodable, Equatable {
        let id: String
        let name: String
        let avatar: Int
        let color: Int
        let created: String
    }
    let active: String
    let profiles: [Row]
}

@main struct Check {
    @MainActor static func main() throws {
        let suite = "local.neko.profiles.test." + UUID().uuidString
        let defaults = UserDefaults(suiteName:suite)!
        defer { defaults.removePersistentDomain(forName:suite) }
        var total = 0
        func check(_ ok: Bool, _ name: String) {
            guard ok else { fatalError("FALLO · " + name) }
            total += 1
            print("OK",name)
        }
        let migration = ProfileStore(defaults)
        check(migration.archiveForImport()=="{}","En una instalación nueva no se activa la migración")
        defaults.set(Data(#"{"saved":[{"slug":"primera"}],"history":[{"slug":"segunda"}]}"#.utf8),forKey:"shelf2")
        check(migration.archiveForImport().contains("primera"),"Ofrece la importación al arrancar por primera vez")
        defaults.set(Data(#"{"saved":[],"history":[]}"#.utf8),forKey:"shelfUnified")
        check(!migration.archiveForImport().contains("segunda") && migration.archiveForImport().contains("hasProgress"),"No reinyecta listas antiguas en una biblioteca unificada")
        migration.clearArchivedProgress()
        check(migration.archiveForImport()=="{}" && migration.startingData("shelf2").contains("primera"),"Olvidar progreso conserva la lista")
        let keys = ["shelfUnified","shelfHL","shelf2","saved","serverStats","compatibility","assistant"]
        for key in keys { defaults.set(Data(("privado."+key).utf8),forKey:key) }
        defaults.set(true,forKey:"compatibility")
        let original = defaults.data(forKey:"shelfUnified")
        var store = ProfileStore(defaults)
        func decoded(_ raw: String) throws -> Directory {
            try JSONDecoder().decode(Directory.self,from:Data(raw.utf8))
        }
        func request(_ action: String, _ fields: [String:Any] = [:]) throws -> String {
            var value = fields
            value["action"] = action
            if value["active"] == nil { value["active"] = store.id }
            return String(decoding:try JSONSerialization.data(withJSONObject:value),as:UTF8.self)
        }
        @discardableResult func change(_ action: String, _ fields: [String:Any] = [:]) throws -> Directory {
            let raw = try store.change(request(action,fields))
            guard raw == store.snapshot() else { fatalError("Estado desactualizado") }
            return try decoded(raw)
        }
        func refused(_ raw: String, _ name: String) {
            let before = store.snapshot()
            do {
                try store.change(raw)
                check(false,name)
            } catch {
                check(error is LocalizedError && !error.localizedDescription.isEmpty &&
                      store.snapshot() == before,name)
            }
        }
        let initial = try decoded(store.snapshot())
        check(store.main && store.id == "main" && initial.active == "main" && initial.profiles.count == 1,
              "Inicio en el perfil principal")
        let first = initial.profiles[0]
        check(first.id == "main" && first.name == "Mi perfil" && first.avatar == 0 && first.color == 0 &&
              first.created.range(of:#"^\d{4}-\d{2}-\d{2}$"#,options:.regularExpression) != nil,
              "Datos iniciales del selector")
        check(keys.allSatisfy { key in store.key(key) == key && defaults.object(forKey:store.key(key)) != nil } &&
              defaults.data(forKey:store.key("shelfUnified")) == original,
              "La biblioteca original permanece en las claves de 6.8")
        let json = try JSONSerialization.jsonObject(with:Data(store.snapshot().utf8)) as! [String:Any]
        let firstJSON = (json["profiles"] as! [[String:Any]])[0]
        check(Set(json.keys) == ["profiles","active"] && Set(firstJSON.keys) == ["id","name","avatar","color","created"],
              "Solo información pública del selector")
        let edit = try change("edit",["id":"main","name":"  Léa   Ruiz  ","avatar":7,"color":5])
        check(edit.profiles[0].name == "Léa Ruiz" && edit.profiles[0].created == first.created &&
              edit.profiles[0].avatar == 7 && edit.profiles[0].color == 5 && store.main,
              "Editar conservando identidad, fecha y espacios normalizados")
        for invalid in ["","  ","\nLuz","Sol\tMía","\u{200B}","\u{202E}A","\u{FE0F}","a\u{2028}b",String(repeating:"星",count:25)] {
            refused(try request("create",["name":invalid]),"Nombre invisible, demasiado largo o con controles")
        }
        refused(try request("create",["name":" LE\u{0301}A    RUIZ "]),"Evitar duplicados incluso con Unicode equivalente")
        for invalid in [["avatar":8],["avatar":-1],["color":8],["color":-1]] {
            var fields:[String:Any] = invalid
            fields["id"] = "main"
            refused(try request("edit",fields),"Rechazar avatar o color fuera de rango")
        }
        refused(try request("edit",["id":"main","color":true]),"Rechazar booleanos en el selector")
        refused(try request("delete",["id":"main"]),"Principal protegido")
        refused(try request("switch",["id":"main.private"]),"No permitir prefijos externos")
        refused(try request("edit",["id":"otro","name":"Cambio"]),"No editar perfiles inexistentes")
        refused(try request("delete",["id":""]),"No borrar claves arbitrarias")
        refused(try request("other"),"Acción no válida")
        refused("{}", "Petición incompleta")
        refused("{", "JSON truncado")
        refused(String(repeating:" ",count:4097),"Petición demasiado grande")
        let old = ProfileStore(defaults)
        let stale = try request("create",["name":"Perfil tardío"])
        let child = try change("create",["id":"main","name":"日向","avatar":3,"color":7])
        let a = child.active
        check(!store.main && a == store.id && UUID(uuidString:a) != nil && child.profiles.count == 2 &&
              child.profiles.last?.id == a,"Al crear se activa una identidad nueva generada por Neko")
        check(keys.allSatisfy { defaults.object(forKey:store.key($0)) == nil } &&
              !defaults.bool(forKey:store.key("compatibility")),"El perfil nuevo empieza sin biblioteca ni ajustes heredados")
        refused(stale,"Rechazar petición enviada antes del cambio")
        check((try? old.change(stale)) == nil,"Otro selector desactualizado tampoco sobrescribe la biblioteca")
        let scoped = keys.map(store.key)
        for key in scoped { defaults.set(Data("privado.perfil.2".utf8),forKey:key) }
        defaults.set("sin cambios",forKey:"other.key")
        let other = try change("create",["name":String(repeating:"月",count:24)])
        let b = other.active
        check(b != a && other.profiles.last?.name.count == 24,"Nombre de 24 caracteres completos")
        check(keys.allSatisfy { defaults.object(forKey:store.key($0)) == nil },"Aislamiento entre perfiles secundarios")
        let remaining = store.key("shelfUnified")
        defaults.set(Data("privado.perfil.3".utf8),forKey:remaining)
        let update = try change("edit",["id":a,"color":6])
        check(update.active == b && update.profiles[1].avatar == 3 && update.profiles[1].color == 6 &&
              update.profiles[1].name == "日向","Edición parcial de un perfil inactivo")
        refused(try request("edit",["id":a,"name":"léa ruiz"]),"No renombrar con el mismo nombre de otro perfil")
        refused(try request("delete",["id":b]),"No borrar el perfil en uso")
        refused(try request("delete",["id":"main"]),"No borrar el perfil principal aunque esté inactivo")
        store = ProfileStore(defaults)
        let restored = try decoded(store.snapshot())
        check(restored == update && store.id == b && store.key("shelfUnified") == remaining,
              "Se conserva el último perfil al reiniciar")
        try change("switch",["id":a])
        check(store.id == a && scoped == keys.map(store.key) &&
              scoped.allSatisfy { defaults.data(forKey:$0) == Data("privado.perfil.2".utf8) },
              "Cambiar recupera solo los datos del perfil elegido")
        try change("switch",["id":"main"])
        let after = try change("delete",["id":a])
        check(after.profiles.map(\.id) == ["main",b] && scoped.allSatisfy { defaults.object(forKey:$0) == nil },
              "Borrar el perfil elimina sus datos incluidos ajustes y conversaciones")
        check(defaults.data(forKey:remaining) == Data("privado.perfil.3".utf8) &&
              defaults.data(forKey:"shelfUnified") == original && defaults.string(forKey:"other.key") == "sin cambios",
              "Se conservan otros perfiles, claves antiguas y ajustes ajenos")
        check(!store.snapshot().contains("privado") && !store.snapshot().contains(a),
              "No filtrar datos del usuario ni perfiles eliminados al selector")
        for n in 3...8 { try change("create",["name":"Perfil \(n)"]) }
        refused(try request("create",["name":"Perfil 9"]),"Máximo de ocho perfiles")
        let before = store.snapshot()
        let later = try decoded(before)
        check(later.profiles.count == 8 && later.profiles[0].name == "Léa Ruiz","Selector completo")
        defaults.set(Data("[".utf8),forKey:"profiles.v1")
        store = ProfileStore(defaults)
        check(store.snapshot() == before,"Recuperar el índice si el archivo principal quedó truncado")
        var tampered = try JSONSerialization.jsonObject(with:Data(before.utf8)) as! [String:Any]
        var rows = tampered["profiles"] as! [[String:Any]]
        rows[1]["id"] = "malformado"
        tampered["profiles"] = rows
        let badIndex = try JSONSerialization.data(withJSONObject:tampered)
        defaults.set(badIndex,forKey:"profiles.v1")
        defaults.set(badIndex,forKey:"profiles.v1.backup")
        store = ProfileStore(defaults)
        check(store.main && defaults.data(forKey:"shelfUnified") == original && defaults.object(forKey:remaining) != nil,
              "Una identidad malformada nunca determina qué claves se eliminan")
        print("Pruebas de perfiles superadas",total)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -warnings-as-errors -parse-as-library Sources/ProfileStore.swift "$base/Profiles.swift" -o "$base/ProfileTests"
"$base/ProfileTests"
