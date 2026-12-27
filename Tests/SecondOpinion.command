#!/bin/zsh
set -eu
cd "${0:A:h}/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-opinion.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation

@main struct Check {
    typealias Row = [String:Any]
    @MainActor static func main() async throws {
        let a = "sk-" + String(repeating:"x", count:44)
        let b = "sk-ant-" + String(repeating:"y", count:44)
        let synopsis = "Dos estudiantes se hacen amigos al intentar salvar el taller de cocina del barrio."
        let card: Row = ["title":"El taller","provider":"openai","year":2007,"type":"serie","genres":["Comedia"],"summary":synopsis]
        func json(_ row: Row) throws -> String {
            String(decoding:try JSONSerialization.data(withJSONObject:row),as:UTF8.self)
        }
        func read(_ overrides: Row = [:]) async throws -> Row {
            let output = try await SecondOpinion.read(json(card.merging(overrides){ _,new in new }))
            return try JSONSerialization.jsonObject(with: Data(output.utf8)) as! Row
        }
        func reject(_ overrides: Row = [:], _ message: String = "") async {
            do {
                _ = try await read(overrides)
                preconditionFailure("Ficha aceptada")
            } catch {
                precondition(!error.localizedDescription.contains(a) && !error.localizedDescription.contains(b))
                if !message.isEmpty { precondition(error.localizedDescription.contains(message)) }
            }
        }
        precondition(SecondOpinion.providers.isEmpty)
        let preview = try SecondOpinion.preview(json(card))
        precondition(preview.provider == "openai" && preview.model == "gpt-5.4-nano")
        precondition(Set(preview.data.keys) == ["title","year","type","genres","summary"])
        precondition(preview.data["summary"] as? String == synopsis)
        do {
            _ = try SecondOpinion.preview(json(card.merging(["profile":"privado"]){ _,new in new }))
            preconditionFailure()
        } catch {}
        await reject([:], "clave")
        for (provider,key) in [("anthropic",a),("openai",b),("openai",a+"\rInjected"),("url",a)] {
            do { try SecondOpinion.use(provider:provider, key:key); preconditionFailure() } catch {}
        }
        try SecondOpinion.use(provider:"openai",key:a)
        try SecondOpinion.use(provider:"anthropic",key:b)
        precondition(SecondOpinion.providers == ["openai","anthropic"])
        var calls = 0
        let line = "La cocina convierte una amistad inesperada en un proyecto compartido."
        var review: Row = ["themes":["Amistad","Cocina"],"line":line]
        var status = 200, mime = "application/json", delay = false, wrongURL = false, oversized = false
        SecondOpinion.mock = { request in
            calls += 1
            let url = request.url!
            precondition(request.httpMethod == "POST")
            let body = try JSONSerialization.jsonObject(with:request.httpBody!) as! Row
            let text = try json(review)
            let response: Row
            let input: String
            if url.absoluteString == "https://api.openai.com/v1/responses" {
                precondition(request.value(forHTTPHeaderField:"Authorization") == "Bearer "+a)
                precondition(request.value(forHTTPHeaderField:"x-api-key") == nil)
                precondition(body["store"] as? Bool == false && body["model"] as? String == "gpt-5.4-nano")
                let format = (body["text"] as! Row)["format"] as! Row
                precondition(format["strict"] as? Bool == true)
                input = body["input"] as! String
                let message: Row = ["type":"message","role":"assistant","status":"completed","content":[["type":"output_text","text":text]]]
                response = ["status":"completed","output":[["type":"reasoning"],message]]
            } else {
                precondition(url.absoluteString == "https://api.anthropic.com/v1/messages")
                precondition(request.value(forHTTPHeaderField:"x-api-key") == b)
                precondition(request.value(forHTTPHeaderField:"Authorization") == nil)
                precondition(body["model"] as? String == "claude-haiku-5-5" && body["output_config"] != nil)
                input = (body["messages"] as! [Row])[0]["content"] as! String
                response = ["type":"message","role":"assistant","stop_reason":"end_turn","content":[["type":"text","text":text]]]
            }
            let fields = try JSONSerialization.jsonObject(with:Data(input.utf8)) as! Row
            precondition(Set(fields.keys).isSubset(of:["title","summary","genres","type","year"]))
            if calls == 1 { precondition((fields as NSDictionary).isEqual(to:preview.data)) }
            if delay { try? await Task.sleep(nanoseconds:200_000_000) }
            let bytes = oversized ? Data(count:65537) : try JSONSerialization.data(withJSONObject:response)
            return (bytes, HTTPURLResponse(url:wrongURL ? URL(string:"https://example.invalid")! : url,
                        statusCode:status,httpVersion:nil,headerFields:["Content-Type":mime])!)
        }
        for row: Row in [["title":"Etcétera +18"],["genres":["Hentai"]],["type":"Ecchi"],["year":99],
            ["profile":"privado"],["provider":"otra"],["title":"sk-prueba"],["genres":[]],["title":"Día\nNuevo"],
            ["summary":synopsis+" prueba@example.org"],["summary":synopsis+" Mi contraseña"],["summary":"Corta"],
            ["summary":String(repeating:"a",count:1801)],["summary":synopsis+" 555-234-4567"]] {
            await reject(row, "ficha")
        }
        precondition(calls == 0)
        let first = try await read()
        precondition(first["line"] as? String == line && first["cached"] as? Bool == false)
        _ = try await read()
        _ = try await read(["genres":["Comedia","Comedia"]])
        precondition(calls == 1)
        let second = try await read(["provider":"anthropic","year":NSNull()])
        precondition(second["provider"] as? String == "anthropic" && calls == 2)
        // El primer resultado se consulta de nuevo antes de superar el límite.
        for i in 0..<30 { _ = try await read(["title":"Otro título " + String(i)]) }
        _ = try await read()
        _ = try await read(["title":"Otro título final"])
        let filled = calls
        _ = try await read()
        precondition(calls == filled)
        _ = try await read(["provider":"anthropic","year":NSNull()])
        precondition(calls == filled+1)
        let other: Row = ["title":"Otra"]
        for bad: Row in [["themes":["Amistad","Amistad"]],["themes":["Otro"]],["line":synopsis],["line":a],["url":"a"],
                         ["line":"Lee también https://example.org"],["line":"Esta historia es para adultos"] ] {
            review = ["themes":["Amistad"],"line":line].merging(bad){ _,new in new }
            await reject(other,"validación")
        }
        review = ["themes":[],"line":""]
        await reject(other,"evidencia")
        let before = calls
        await reject(other,"evidencia")
        precondition(calls == before)
        review = ["themes":["Amistad"],"line":line]
        let fresh: Row = ["title":"Nueva"]
        status = 401; await reject(fresh,"rechazó")
        status = 429; await reject(fresh,"saldo")
        status = 302; await reject(fresh,"validación")
        status = 200; mime = "text/html"; await reject(fresh,"validación")
        mime = "application/json"; wrongURL = true; await reject(fresh,"validación")
        wrongURL = false; oversized = true; await reject(fresh,"validación")
        oversized = false; delay = true
        let previous = calls
        let job = Task { await reject(fresh,"canceló") }
        while calls == previous { await Task.yield() }
        await reject(fresh,"curso")
        SecondOpinion.cancel()
        await job.value
        precondition(calls == previous+1)
        try SecondOpinion.use(provider:"openai",key:"")
        precondition(SecondOpinion.providers == ["anthropic"])
        SecondOpinion.reset()
        precondition(SecondOpinion.providers.isEmpty)
        await reject([:],"clave")
        print("SecondOpinion · validación, proveedores, caché y cancelación sin red ✓")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -parse-as-library -warnings-as-errors -D OPINION_TESTS Sources/{Editorial,SecondOpinion}.swift "$tmp/Check.swift" -o "$tmp/check"
"$tmp/check"
