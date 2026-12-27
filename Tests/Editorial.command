#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-editorial.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation
@main struct Check {
    static func main() throws {
        let folder=URL(fileURLWithPath:CommandLine.arguments[1])
        let file=folder.appending(path:"indice.json")
        let alias=folder.appending(path:"enlace.json")
        let record:[String:Any]=["title":"Ejemplo","type":"serie","year":2007,"provider":"openai","line":"Una historia de amistad.","themes":["Amistad"]]
        func read(_ row:[String:Any], _ version:Int = 1) throws -> String {
            try JSONSerialization.data(withJSONObject:["version":version,"items":[row]]).write(to:file)
            return Editorial.read(at:file)
        }
        var total = 0
        func check(_ ok:Bool) { precondition(ok); total+=1 }
        check(Editorial.read(at:file)=="[]")
        check(try read(record).contains("Ejemplo"))
        check(try read(record,2)=="[]")
        for key in ["line","type","provider"]{
            check(try read(record.merging([key:"https://invalid.test/"]){_,new in new})=="[]")
        }
        check(try read(record.merging(["themes":[]]){_,new in new})=="[]")
        check(try read(record.merging(["provider":"anthropic"]){_,new in new}).contains("anthropic"))
        for row: [String:Any] in [
            ["themes":["Amistad","Amistad"]], ["themes":["Inventado"]],
            ["line":"Un dato de acceso sk-" + String(repeating:"x",count:45)],
            ["line":"Llamar a 300 111 2233 para más detalles."],
            ["title":"Contenido +18"], ["title":"Texto con una dirección de contacto."],
            ["line":"Texto de ejemplo con\\otra lectura."], ["line":"Corta"]
        ] {
            check(try read(record.merging(row){_,new in new})=="[]")
        }
        check(Editorial.read(at:folder)=="[]")
        try FileManager.default.createSymbolicLink(at:alias,withDestinationURL:file)
        check(Editorial.read(at:alias)=="[]")
        try Data(repeating:32,count:1_000_001).write(to:file)
        check(Editorial.read(at:file)=="[]")
        print("Comprobaciones editoriales superadas",total)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/Editorial.swift "$tmp/Check.swift" -o "$tmp/Check"
"$tmp/Check" "$tmp"
