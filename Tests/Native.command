#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-nativo.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.native.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
for asset in Resources/*.{js,css,svg}; do
    : > "$root/Resources/${asset:t}"
done
cat > "$root/Resources/shell.html" <<'HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><title>Pruebas locales de Neko</title><body></body></html>
HTML
cat > "$base/Native.swift" <<'SWIFT'
import AppKit
import WebKit

@main struct Native {
    @MainActor static var total = 0
    @MainActor static func check(_ ok: Bool, _ label: String) {
        if !ok { print("ERROR " + label); exit(1) }
        total += 1
        print("OK " + label)
    }

    @MainActor static func wait(_ seconds: Int, _ ready: () -> Bool) async -> Bool {
        for _ in 0..<(seconds * 10) {
            if ready() { return true }
            try? await Task.sleep(for:.milliseconds(100))
        }
        return ready()
    }

    @MainActor static func run() async throws {
        let browser = Browser()
        let name = "local.neko.tests2." + String(ProcessInfo.processInfo.processIdentifier)
        let defaults = UserDefaults(suiteName:name)!
        defer { defaults.removePersistentDomain(forName:name) }
        func read(_ key:String) -> NSDictionary {
            guard let data = defaults.data(forKey:key), let value = try? JSONSerialization.jsonObject(with:data) as? NSDictionary else { return [:] }
            return value
        }
        let shelves = ["shelf2","shelfHL"]
        for key in shelves {
            let data = try JSONSerialization.data(withJSONObject:["saved":[key],"history":["prev"],"remember":false,"autoNext":true])
            defaults.set(data,forKey:key)
        }
        let original = #"{"saved":["one"],"history":["chapter"],"motion":true}"#
        browser.handle("persist",value:original)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Guardar progreso normal")
        let tooLarge = String(repeating:"á",count:3_000_000)
        browser.handle("persist",value:#"{"saved":[],"history":[],"value":"\#(tooLarge)"}"#)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Una biblioteca demasiado grande preserva el último estado guardado")
        browser.handle("clearProgress",value:original)
        browser.handle("clearProgress",value:#"{"history":[]}"#)
        check(shelves.allSatisfy{ read($0)["history"] as? [String] == ["prev"] },"Una petición inválida conserva los registros")
        browser.handle("clearProgress",value:#"{"saved":["one"],"history":[],"progressV1":{"episodes":[[0,{}]]}}"#)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Una petición de borrado con datos archivados es inválida")
        let cleared = #"{"saved":["one"],"history":[],"motion":true}"#
        browser.handle("clearProgress",value:cleared)
        check(read("shelfUnified").isEqual(to:["saved":["one"],"history":[],"motion":true]),"Borrado actual sin eliminar favoritos ni preferencias")
        for key in shelves {
            check(read(key).isEqual(to:["saved":[key],"history":[],"remember":false,"autoNext":true]),"Borrado de " + key + " sin eliminar favoritos ni preferencias")
        }
        browser.handle("persist",value:original)
        check(read("shelfUnified")["history"] as? [String] == ["chapter"],"Guardar de nuevo tras el borrado")
        check(SecondaryCatalog.address(for:"/catalogo?search=Serie&page=2") != nil,"Aceptar una búsqueda válida")
        check(SecondaryCatalog.address(for:"/catalogo?page=2&page=3") == nil,"Descartar parámetros duplicados")
        func route(_ key:String,_ path:String) -> URL? { SecondaryCatalog.resolve(["source":key,"path":path]) }
        check(route("av","/media/serie/1")?.host=="animeav1.com","Ruta de episodio de AnimeAV1")
        check(route("tio","/directorio?genero%5B%5D=accion&year=2002%2C2003&p=2")?.host=="tioanime.com","Género, año y paginación de TioAnime")
        check(route("ht","/api/search?q=ejemplo&limit=40")?.host=="hentai.tv","Búsqueda de Hentai.tv")
        check(route("ht","/api/search?q=ejemplo&limit=500")==nil && route("tio","/ver/../inicio")==nil,"Rechazar límites y rutas incorrectos")
        check(route("av","//example.invalid/")==nil && route("av","/catalogo?search=uno&search=dos")==nil && route("x","/")==nil,"No aceptar otro origen ni parámetros duplicados")
        check(Platforms.url("https://www.youtube.com/watch?v=80npsOIuT5U") != nil && Platforms.url("https://www.youtube.com/watch?v=80npsOIuT5U&redirect=x")==nil,"Vídeo identificado sin redirección")
        check(Platforms.url("https://www.crunchyroll.com/series/ABCDEF123/example") != nil,"Reconocer la ficha externa")
        check(Platforms.url("https://www.crunchyroll.com/login") == nil,"Mantener la autenticación fuera del panel")
        let search=Platforms.crunchyrollSearch("A + B & próximo #?/")?.absoluteString
        check(search=="https://www.crunchyroll.com/es/search?q=A%20%2B%20B%20%26%20pr%C3%B3ximo%20%23%3F%2F","Codificar el título sin cambiar el destino de Crunchyroll")
        check(Platforms.crunchyrollSearch("  ")==nil && Platforms.crunchyrollSearch("a\nb")==nil,"Descartar búsquedas inválidas")
        check(Platforms.url("https://www.crunchyroll.com/es/series/GY9PJ5KWR/naruto")?.host=="www.crunchyroll.com","Aceptar la serie oficial de Naruto en el navegador")
        check(Platforms.url("https://www.crunchyroll.com.invalid/series/ABCDEF123/example")==nil,"Rechazar un dominio parecido al de Crunchyroll")
        browser.start()
        check(await wait(20) { browser.error != nil } && !browser.ready,"Recuperación si la interfaz no avisa de que arrancó")
        let app = Bundle.main.resourceURL!.appendingPathComponent("app.js")
        try #"window.webkit.messageHandlers.neko.postMessage({action:'ready'})"#.write(to:app,atomically:true,encoding:.utf8)
        browser.start(force:true)
        check(await wait(8) { browser.ready } && browser.error == nil,"Reintentar y recibir ready")
        func checkNetworkSignal() async throws {
            let code="return typeof globalThis.nekoLimitPrefetch"
            let inside=try await browser.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:browser.world)
            let outside=try await browser.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:.page)
            check(inside as? String == "boolean" && outside as? String == "undefined","Política de red en el mundo aislado de Neko")
        }
        try await checkNetworkSignal()
        browser.handle("filter",value:false)
        check(await wait(5) { !browser.strict } && defaults.bool(forKey:"compatibility"),"Aplicar el filtro básico y guardar la preferencia")
        browser.handle("filter",value:true)
        check(await wait(5) { browser.strict } && !defaults.bool(forKey:"compatibility"),"Volver al filtro estricto")
        browser.handle("screen",value:"player")
        browser.webViewWebContentProcessDidTerminate(browser.view)
        check(!browser.ready && !browser.watching && browser.error != nil,"Restablecer el estado ante cierre del proceso WebKit")
        browser.start(force:true)
        check(await wait(8) { browser.ready } && browser.error == nil,"Reiniciar después del cierre")
        try await checkNetworkSignal()
        print("Pruebas nativas superadas",total)
    }

    @MainActor static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do { try await run(); exit(0) } catch { print("ERROR",error); exit(1) }
        }
        app.run()
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS "$base/Native.swift" Sources/{Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,OfflineScheme,Browser,Source,Rules,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,Availability}.swift -o "$root/MacOS/Neko"
"$root/MacOS/Neko"
