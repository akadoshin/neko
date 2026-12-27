#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-reason.XXXXXXXX")
trap 'for file in "$tmp/Validation.swift" "$tmp/validation"; do [[ ! -f "$file" ]] || unlink "$file"; done; rmdir "$tmp"' EXIT
# Pruebas locales del contenido permitido. CHECKS deshabilita el entorno de API y el transporte.
cat Sources/SecondOpinion.swift > "$tmp/Validation.swift"
cat >> "$tmp/Validation.swift" <<'SWIFT'

extension SecondOpinion {
    static func checkReason() throws {
        typealias Row = [String:Any]
        let question = "¿Qué diferencia hay entre una OVA y una serie?"
        let item: Row = ["title":"El secreto del jardín", "year":2021, "genres":["Drama","Comedia","Comedia"],
                         "summary":"Una artista intenta recuperar un jardín de su barrio.", "score":8.4]
        let base: Row = ["mode":"reason", "provider":"openai", "question":question, "evidence":[item]]
        func input(_ extra: Row) throws -> String {
            try encode(base.merging(extra) { _,new in new })
        }
        func reject(_ extra: Row) throws {
            let raw = try input(extra)
            precondition((try? submission(raw)) == nil, "Se aceptaron datos privados o inválidos")
        }
        for provider in ["mika","openai","anthropic"] {
            let raw = try input(["provider":provider])
            let checked = try submission(raw)
            precondition(Set(checked.fields.keys) == ["question","evidence"])
            let source = (checked.fields["evidence"] as! [Row])[0]
            precondition(source["genres"] as? [String] == ["Comedia","Drama"])
            precondition(source["title"] as? String == item["title"] as? String)
            precondition(source["score"] as? Double == 8.4)
        }
        _ = try submission(input(["evidence":[]]))
        _ = try submission(input(["evidence":Array(repeating:item,count:4),"question":String(repeating:"a",count:420)]))
        for row: Row in [
            ["provider":"other"],["mode":"other"],["profile":"privado"],["evidence":NSNull()],
            ["history":[]],["evidence":Array(repeating:item,count:5)],["question":""],
            ["question":String(repeating:"a",count:421)],["question":"Mira sitio.com"],
            ["question":"Correo de prueba@ejemplo.com"],["question":"Nombre\notra línea"],
            ["question":"Llama a 555 012 8899"],["question":"Mi password"],["question":"Bearer valor"]
        ] { try reject(row) }
        for bad: Row in [
            ["score":true],["score":"8.4"],["score":11],["score":0],["year":1900.5],
            ["genres":["Ecchi"]],["genres":[],"summary":""],["summary":"https://example.org"],
            ["summary":"ghp_ejemplo"],["title":"a@b.com"],["title":"El taller +18"],
            ["url":"texto"],["user":"perfil"],["slug":"una-edicion"]
        ] { try reject(["evidence":[item.merging(bad){ _,new in new }]]) }
        let visible = try submission(input([:])).fields
        try validateReason("La nota de 2021 es 8,4/10.",fields:visible)
        try validateReason("La diferencia clave entre los formatos es el canal original de distribución.",fields:visible)
        try validateReason(String(repeating:"a",count:600),fields:visible)
        for bad in ["","Mi clave de API","La diferencia clave de API","**título**","<b>texto</b>","[texto](sitio.com)","https://example.org","ejemplo.biz",
                    "Un dato\notro dato","Año 1999","9,7 sobre 10","alert(1)",String(repeating:"a",count:601)] {
            precondition((try? validateReason(bad,fields:visible)) == nil, "Respuesta no admitida")
        }
        print("Mika · preguntas, límites, referencias públicas y texto plano validados sin red")
    }
}

@main struct Verification {
    @MainActor static func main() throws { try SecondOpinion.checkReason() }
}
SWIFT
xcrun swiftc -swift-version 5 -warnings-as-errors -parse-as-library -D CHECKS Sources/Editorial.swift "$tmp/Validation.swift" -o "$tmp/validation"
"$tmp/validation"
