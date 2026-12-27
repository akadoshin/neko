#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-opinion.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
# Compile the same request and validation code shipped with Neko.
# The local extension checks data boundaries without network or Keychain writes.
cat Sources/{NekoLanguage,Account,SecondOpinion}.swift > "$tmp/Check.swift"
cat >> "$tmp/Check.swift" <<'SWIFT'

extension SecondOpinion {
    static func checkRequests() async throws {
        let samplePublisher: Object=["mode":"reason","question":"¿Qué es un shōnen?","evidence":[]]
        let inputs: [Object]=[
            samplePublisher,
            ["mode":"identify","question":"Anime de una niña conectada a una red y a otro mundo.","provider":"mika"],
            ["mode":"episode","synopsis":"Una joven regresa a su casa para contarle a su amigo lo que aprendió el día anterior.","provider":"anthropic"],
            ["title":"La hermana","summary":"Dos amigos buscan a su hermana en la montaña y se encuentran con una bruja.","type":"serie","genres":["Aventura"],"provider":"openai"]
        ]
        for sample in inputs {
            let (_,bytes)=try await prepare(encode(sample),allowRecap:false)
            let result=try JSONSerialization.jsonObject(with:bytes) as! Object
            precondition(result["language"] as? String == (NekoLanguage.isEnglish ? "en" : nil))
            precondition(result["task"]==nil && result["mode"] as? String == sample["mode"] as? String && result["provider"] != nil)
        }
        let rejected:[Object]=[
            ["mode":"recap","mal":1,"number":1],
            samplePublisher.merging(["provider":"https://texto.test"]){_,x in x},
            samplePublisher.merging(["profile":"abc"]){_,x in x},
            samplePublisher.merging(["question":"clave neko1-abcde oculta"]){_,x in x},
            samplePublisher.merging(["question":"NekoGuest abc def"]){_,x in x},
            samplePublisher.merging(["question":String(repeating:"a",count:43)]){_,x in x},
            samplePublisher.merging(["question":"token de https://ejemplo.org"]){_,x in x}
        ]
        for sample in rejected {
            let result=try? await prepare(encode(sample),allowRecap:false)
            precondition(result==nil)
        }
        let key=AccountKey(), other=AccountKey()
        precondition(key.guest.count==43 && key.scope("main").count==43)
        precondition(key.guest != key.token && key.guest != key.scope("main") && key.scope("main") != key.scope("two"))
        precondition(key.guest != other.guest && key.scope("main") != other.scope("main"))
        let again=try AccountKey(secret:key.secret)
        precondition(key.guest==again.guest && key.scope("main")==again.scope("main"))
        // Validate transport format only. These rows never appear as model results.
        let (target,_)=try await prepare(encode(inputs[1]),allowRecap:false)
        let envelope:Object=["line":"Título de validación","provider":"openai","model":"gpt-6-luna",
                             "requestedModel":"gpt-6-luna","http":200,"cached":false,"tokensIn":31,"tokensOut":14]
        func fields(_ values:Object)throws->Object {
            let wire=try encode(envelope.merging(values){_,new in new})
            return try answer(Data(wire.utf8),value:target)
        }
        for (p,m,suffix) in [("openai","gpt-6-luna",""),("openai","gpt-5.4-mini","-2026-03-17"),
                             ("anthropic","claude-haiku-5-5","-20260101")] {
            let r=try fields(["provider":p,"requestedModel":m,"model":m+suffix,"cached":true,"scope":"ignored"])
            precondition(r["managed"] as? Bool==true && r["cached"] as? Bool==true && r["scope"]==nil)
        }
        let invalid:[Object]=[
            ["model":"otro"],["provider":"anthropic"],["requestedModel":"gpt-5.4-mini"],["http":401],
            ["model":"gpt-6-luna-invalido"],["line":"https://example.test"],["line":key.recovery],
            ["line":key.guest],["line":"NekoGuest "+key.guest],["line":key.token],["themes":["Magia"]]
        ]
        for sample in invalid {precondition((try? fields(sample))==nil)}
        let (editorial,_)=try await prepare(encode(inputs[3]),allowRecap:false)
        let note:Object=["line":"Una búsqueda familiar pone a prueba la amistad de dos compañeros.","themes":["Familia","Amistad"]]
        _=try validateReview(note,value:editorial)
        for fragment:Object in [["themes":["Familia","Familia"]],["themes":[]],["themes":["No existe"]],
                                ["line":editorial.summary!],["line":"<tag>"],["url":"privado"]] {
            precondition((try? validateReview(note.merging(fragment){_,new in new},value:editorial))==nil)
        }
        let (ep,_)=try await prepare(encode(inputs[2]),allowRecap:false)
        let digest:Object=["line":"La protagonista volvió para compartir la lección con su amigo.",
                           "quote":"regresa a su casa para contarle"]
        _=try validateReview(digest,value:ep)
        precondition((try? validateReview(digest.merging(["quote":"Frase ausente de la sinopsis"]){_,new in new},value:ep))==nil)
        let over=Usage(limit:8,remaining:9,resetAt:1,linked:false,available:true)
        precondition((try? over.fields())==nil)
        let initial=generation
        cancel()
        precondition(generation != initial)
        print("Mika · contract, privacy, profiles, quotas, sources and cancellation verified offline")
    }
}
@main struct NativeMikaChecks {
    @MainActor static func main() async throws { try await SecondOpinion.checkRequests() }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{ProfileStore,Editorial,LocalService,MikaCredentials,MyAnimeList}.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check" -NekoLanguage es
"$tmp/check" -NekoLanguage en
