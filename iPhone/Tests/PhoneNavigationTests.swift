import XCTest

final class PhoneNavigationTests: XCTestCase {
    #if targetEnvironment(simulator)
    @MainActor func testPadNavigationAndRotation() throws {
        guard UIDevice.current.userInterfaceIdiom == .pad else { throw XCTSkip("Needs an iPad") }
        let device=XCUIDevice.shared
        defer {device.orientation = .portrait}
        device.orientation = .landscapeLeft
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchArguments=["-NekoUpdates.disabled","YES","-NekoLanguage","es"]
        app.launch()
        let web=app.webViews.firstMatch
        func capture(_ name:String) {
            RunLoop.current.run(until:Date().addingTimeInterval(0.7))
            let shot=XCTAttachment(screenshot:XCUIScreen.main.screenshot())
            shot.name=name
            shot.lifetime = .keepAlways
            add(shot)
        }
        func tap(_ label:String) {
            let target=web.buttons[label].firstMatch
            XCTAssertTrue(target.wait(for:\.isHittable,toEqual:true,timeout:12), label)
            target.press(forDuration:0.12)
        }
        XCTAssertTrue(web.waitForExistence(timeout:30))
        let skip=web.buttons["Omitir"].firstMatch
        if skip.waitForExistence(timeout:6) {
            capture("Welcome")
            tap("Omitir")
            if !skip.waitForNonExistence(timeout:3), skip.isHittable {skip.tap()}
        }
        let sidebar=web.buttons["Expandir barra lateral"].firstMatch
        XCTAssertTrue(sidebar.wait(for:\.isHittable,toEqual:true,timeout:20))
        let explore=web.buttons["Explorar"].firstMatch
        XCTAssertLessThan(explore.frame.maxX,app.frame.width / 4)
        capture("Home landscape")
        tap("Expandir barra lateral")
        capture("Sidebar")
        tap("Contraer barra lateral")
        tap("Explorar")
        tap("Combinar filtros")
        XCTAssertTrue(web.buttons["Cerrar filtros"].firstMatch.waitForExistence(timeout:8))
        capture("Explore landscape")
        device.orientation = .portrait
        capture("Explore portrait")
        tap("Cerrar filtros")
        tap("Inicio")
        XCTAssertTrue(web.buttons["Combinar filtros"].firstMatch.waitForNonExistence(timeout:8))
        capture("Home portrait")
        tap("Preguntar a Mika")
        capture("Mika opening")
        let input=web.textFields["Preguntar a Mika"].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:10))
        capture("Assistant portrait")
        device.orientation = .landscapeRight
        tap("Explorar")
        XCTAssertTrue(input.waitForExistence(timeout:5))
        capture("Assistant landscape")
    }
    #endif

    #if targetEnvironment(simulator)
    @MainActor func testSparks() throws {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        device.orientation = .portrait
        defer { device.orientation = .portrait }
        let app = XCUIApplication()
        app.launchArguments = ["-NekoUpdates.disabled", "YES", "-NekoLanguage", "es"]
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 25))
        func tap(_ name: String) {
            let control = web.buttons[name].firstMatch
            XCTAssertTrue(control.wait(for: \.isHittable, toEqual: true, timeout: 12), name)
            // Send a sustained touch across multiple display frames. Verify
            // each transition before interacting with the next web control.
            control.press(forDuration: 0.15)
        }
        func capture(_ name: String) {
            let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        let skip = web.buttons["Omitir"].firstMatch
        if skip.waitForExistence(timeout: 7) {
            XCTAssertTrue(skip.wait(for: \.isHittable, toEqual: true, timeout: 12))
            // The launch curtain can cover the web view during a cold start.
            skip.tap()
            if !skip.waitForNonExistence(timeout: 3), skip.isHittable {
                skip.tap()
            }
            XCTAssertTrue(skip.waitForNonExistence(timeout: 8))
        }
        tap("Amigos y Ver juntos")
        let rooms = web.switches["Ver juntos"].firstMatch
        XCTAssertTrue(rooms.wait(for: \.isHittable, toEqual: true, timeout: 8))
        rooms.press(forDuration: 0.15)
        XCTAssertTrue(web.buttons["Elegir qué ver"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertEqual(rooms.value as? String, "1")
        capture("Sparks navigation")
        tap("Elegir qué ver")
        tap("Flechazo")
        let pass = web.buttons["Paso"].firstMatch
        XCTAssertTrue(pass.wait(for: \.isHittable, toEqual: true, timeout: 12))
        capture("Sparks portrait")
        let start = web.coordinate(withNormalizedOffset: CGVector(dx: 0.73, dy: 0.4))
        let end = web.coordinate(withNormalizedOffset: CGVector(dx: 0.24, dy: 0.4))
        start.press(forDuration: 0.06, thenDragTo: end)
        let undo = web.buttons["Deshacer"].firstMatch
        XCTAssertTrue(undo.wait(for: \.isEnabled, toEqual: true, timeout: 6))
        undo.press(forDuration: 0.15)
        XCTAssertTrue(undo.wait(for: \.isEnabled, toEqual: false, timeout: 6))
        device.orientation = .landscapeLeft
        XCTAssertTrue(pass.wait(for: \.isHittable, toEqual: true, timeout: 10))
        capture("Sparks landscape")
        tap("Sobre este título")
        tap("Volver a la carta")
        tap("Elegir")
        XCTAssertTrue(web.buttons["Crear sala privada"].firstMatch.waitForExistence(timeout: 10))
    }
    #endif

    @MainActor func testNavigationAndRotation() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("El recorrido automático usa un perfil de prueba en el simulador.")
        #else
        continueAfterFailure=false
        let device=XCUIDevice.shared
        device.orientation = .portrait
        defer {device.orientation = .portrait}
        let app=XCUIApplication()
        app.launchArguments = ["-NekoUpdates.disabled", "YES", "-NekoLanguage", "es"]
        app.launch()
        let web=app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout:20))
        let skip=web.buttons["Omitir"].firstMatch
        if skip.waitForExistence(timeout:7) {
            XCTAssertTrue(skip.wait(for:\.isHittable,toEqual:true,timeout:5))
            capture("Bienvenida")
            skip.tap()
            XCTAssertTrue(skip.waitForNonExistence(timeout:5),"La bienvenida no se cerró")
        }
        func tap(_ text:String) {
            let button=web.buttons[text].firstMatch
            XCTAssertTrue(button.waitForExistence(timeout:12),"Falta \(text)")
            XCTAssertTrue(button.isHittable,"No se puede tocar \(text)")
            button.tap()
        }
        func capture(_ name:String) {
            Thread.sleep(forTimeInterval:0.65)
            let item=XCTAttachment(screenshot:XCUIScreen.main.screenshot())
            item.name=name
            item.lifetime = .keepAlways
            add(item)
        }
        func selectJournal(_ name:String) {
            let tab=web.switches[name].firstMatch
            XCTAssertTrue(tab.waitForExistence(timeout:6))
            XCTAssertTrue(tab.wait(for:\.isHittable,toEqual:true,timeout:5))
            tab.tap()
            XCTAssertEqual(tab.value as? String,"1")
        }
        tap("Amigos y Ver juntos")
        capture("Personas")
        selectJournal("Ver juntos")
        capture("Salas")
        tap("Entrar con enlace o QR")
        let createRoom=app.buttons["neko.room.create"].firstMatch
        XCTAssertTrue(createRoom.wait(for:\.isHittable,toEqual:true,timeout:5))
        createRoom.tap()
        XCTAssertTrue(app.navigationBars["Ver juntos"].waitForExistence(timeout:6))
        let connections=app.descendants(matching:.any)["neko.room.connections"].firstMatch
        XCTAssertTrue(connections.wait(for:\.isHittable,toEqual:true,timeout:5))
        connections.tap()
        let local=app.buttons["neko.room.local"].firstMatch
        let away=app.buttons["neko.room.relay"].firstMatch
        let invite=app.buttons["neko.room.invite"].firstMatch
        XCTAssertTrue(local.waitForExistence(timeout:5))
        XCTAssertTrue(local.isSelected)
        XCTAssertTrue(invite.wait(for:\.isHittable,toEqual:true,timeout:5))
        capture("Sala local")
        away.tap()
        XCTAssertTrue(away.wait(for:\.isSelected,toEqual:true,timeout:5))
        XCTAssertEqual(away.label,"Servidor propio")
        let relay=app.textFields.firstMatch
        XCTAssertTrue(relay.waitForExistence(timeout:5))
        XCTAssertTrue(relay.isHittable)
        XCTAssertFalse(invite.isEnabled)
        capture("Sala a distancia")
        let join=app.buttons["neko.room.join"].firstMatch
        join.tap()
        XCTAssertTrue(join.wait(for:\.isSelected,toEqual:true,timeout:5))
        let invitation=app.secureTextFields.firstMatch
        XCTAssertTrue(invitation.waitForExistence(timeout:5))
        XCTAssertTrue(invitation.isHittable)
        XCTAssertFalse(app.buttons["Unirme a la sala"].firstMatch.isEnabled)
        capture("Unirme")
        app.buttons["Listo"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Ver juntos"].waitForNonExistence(timeout:6))
        tap("Buscar")
        let cancel=web.buttons["Cancelar búsqueda"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout:5))
        cancel.tap()
        tap("Explorar")
        tap("Novedades")
        tap("Mi lista")
        tap("Mi bitácora")
        selectJournal("Calendario")
        capture("Calendario vertical")
        device.orientation = .landscapeLeft
        XCTAssertTrue(web.wait(for:\.isHittable,toEqual:true,timeout:5))
        selectJournal("Escenas")
        capture("Bitácora horizontal")
        selectJournal("Sincronizar")
        XCTAssertTrue(web.buttons["Exportar perfil"].firstMatch.waitForExistence(timeout:4))
        capture("Sincronizar horizontal")
        tap("Cerrar")
        device.orientation = .portrait
        let downloads=web.buttons.matching(NSPredicate(format:"label BEGINSWITH 'Descargas'")).firstMatch
        XCTAssertTrue(downloads.waitForExistence(timeout:8))
        downloads.tap()
        XCTAssertTrue(app.navigationBars["Descargas"].waitForExistence(timeout:6))
        app.buttons["Listo"].firstMatch.tap()
        device.orientation = .landscapeLeft
        XCTAssertTrue(web.wait(for:\.isHittable,toEqual:true,timeout:5))
        XCTAssertGreaterThan(web.frame.width,web.frame.height)
        tap("Inicio")
        capture("Inicio horizontal")
        tap("Explorar")
        capture("Explorar horizontal")
        tap("Preguntar a Mika")
        capture("Mika horizontal")
        device.orientation = .portrait
        XCTAssertTrue(web.wait(for:\.isHittable,toEqual:true,timeout:5))
        XCTAssertLessThan(web.frame.width,web.frame.height)
        capture("Mika vertical")
        #endif
    }
}

extension PhoneNavigationTests {
    @MainActor func testRoomInvitationIsNotReusedAfterDismissal() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("Use a dedicated simulator profile for navigation tests.")
        #else
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchArguments=["-NekoUpdates.disabled","YES","-NekoLanguage","en"]
        app.launch()
        let web=app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout:20))
        let skip=web.buttons["Skip"].firstMatch
        if skip.waitForExistence(timeout:5) {
            XCTAssertTrue(skip.wait(for:\.isHittable,toEqual:true,timeout:5))
            skip.tap()
            XCTAssertTrue(skip.waitForNonExistence(timeout:5))
        }
        let open=web.buttons["Friends & Watch Together"].firstMatch
        let join=app.buttons["neko.room.join"].firstMatch
        let code=app.secureTextFields.firstMatch
        let submit=app.buttons["Join room"].firstMatch
        for attempt in 0...1 {
            XCTAssertTrue(open.wait(for:\.isHittable,toEqual:true,timeout:8))
            open.tap()
            let rooms=web.switches["Watch together"].firstMatch
            XCTAssertTrue(rooms.wait(for:\.isHittable,toEqual:true,timeout:6))
            rooms.tap()
            let temporary=web.buttons["Join by link or QR"].firstMatch
            XCTAssertTrue(temporary.wait(for:\.isHittable,toEqual:true,timeout:6))
            temporary.tap()
            XCTAssertTrue(join.wait(for:\.isSelected,toEqual:true,timeout:5))
            XCTAssertTrue(code.wait(for:\.isHittable,toEqual:true,timeout:5))
            XCTAssertTrue(submit.waitForExistence(timeout:5))
            XCTAssertFalse(submit.isEnabled)
            if attempt==0 {
                code.tap()
                code.typeText("invalid-invitation")
                let warning=app.staticTexts["Check the code. It may be incomplete or expired."].firstMatch
                XCTAssertTrue(warning.waitForExistence(timeout:5))
                XCTAssertFalse(submit.isEnabled)
            } else {
                let hint=app.staticTexts["Paste the invitation or scan the room QR with Camera. Valid for 10 minutes."].firstMatch
                XCTAssertTrue(hint.waitForExistence(timeout:5))
            }
            app.navigationBars["Watch Together"].buttons["Done"].firstMatch.tap()
            XCTAssertTrue(join.waitForNonExistence(timeout:5))
        }
        #endif
    }

    @MainActor func testMikaComposer() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("This test uses a simulator profile.")
        #else
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        app.launchArguments = ["-NekoUpdates.disabled", "YES", "-NekoLanguage", "es"]
        app.launch()
        defer { app.terminate() }
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout:20))
        let skip = web.buttons["Omitir"].firstMatch
        if skip.waitForExistence(timeout:5) {
            XCTAssertTrue(skip.wait(for:\.isHittable,toEqual:true,timeout:6))
            skip.tap()
            XCTAssertTrue(skip.waitForNonExistence(timeout:6))
        }
        app.open(URL(string:"neko-pocket://mika")!)
        let faces = web.buttons.matching(NSPredicate(format:"label == %@", "Saludar a Mika"))
        XCTAssertTrue(faces.firstMatch.waitForExistence(timeout:12))
        let face = faces.element(boundBy:faces.count-1)
        XCTAssertTrue(face.wait(for:\.isHittable,toEqual:true,timeout:5))
        let welcome = XCTAttachment(screenshot:app.screenshot())
        welcome.name = "Mika welcome"
        welcome.lifetime = .keepAlways
        add(welcome)
        face.tap()
        let live = ProcessInfo.processInfo.environment["NEKO_LIVE_MIKA"] == "1"
        let duration = web.sliders["Tiempo disponible"].firstMatch
        if live || duration.exists {
            XCTAssertTrue(duration.wait(for:\.isHittable,toEqual:true,timeout:5))
            let start = duration.coordinate(withNormalizedOffset:CGVector(dx:0.04, dy:0.5))
            let end = duration.coordinate(withNormalizedOffset:CGVector(dx:0.5, dy:0.5))
            start.press(forDuration:0.12, thenDragTo:end)
            let plan = web.buttons["Armar mi plan · 90 min"].firstMatch
            if !plan.waitForExistence(timeout:2) { end.tap() }
            XCTAssertTrue(plan.waitForExistence(timeout:5))
            let preview = XCTAttachment(screenshot:app.screenshot())
            preview.name = "Mika time preview"
            preview.lifetime = .keepAlways
            add(preview)
        }
        let input = web.textFields["Preguntar a Mika"].firstMatch
        XCTAssertTrue(input.wait(for:\.isHittable,toEqual:true,timeout:5))
        input.tap()
        let draft = live ? "¿Cómo se llama el anime de dos hermanos alquimistas donde uno vive en una armadura?" : "Busco una serie"
        input.typeText(draft)
        XCTAssertTrue(web.buttons["Enviar mensaje"].firstMatch.isHittable)
        let minimize = web.buttons["Minimizar chat"].firstMatch
        XCTAssertTrue(minimize.isHittable)
        XCTAssertTrue(faces.firstMatch.wait(for:\.isHittable,toEqual:true,timeout:5))
        if app.keyboards.firstMatch.exists {
            XCTAssertLessThanOrEqual(input.frame.maxY,app.keyboards.firstMatch.frame.minY)
        }
        minimize.press(forDuration:0.16)
        XCTAssertTrue(minimize.waitForNonExistence(timeout:5))
        let resume = web.buttons["Preguntar a Mika"].firstMatch
        XCTAssertTrue(resume.wait(for:\.isHittable,toEqual:true,timeout:5))
        resume.tap()
        XCTAssertTrue(input.wait(for:\.isHittable,toEqual:true,timeout:5))
        XCTAssertEqual(input.value as? String, draft)
        if live {
            web.buttons["Enviar mensaje"].firstMatch.tap()
            minimize.press(forDuration:0.16)
            let reply = web.buttons["Mika respondió"].firstMatch
            XCTAssertTrue(reply.wait(for:\.isHittable,toEqual:true,timeout:50))
            reply.tap()
            let route = web.buttons.matching(NSPredicate(format:"label CONTAINS 'Anthropic' OR label CONTAINS 'OpenAI'")).firstMatch
            XCTAssertTrue(route.waitForExistence(timeout:6))
            let answer = web.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] 'Alchemist'")).firstMatch
            XCTAssertTrue(answer.waitForExistence(timeout:8))
            let card = web.buttons.matching(NSPredicate(format:"label CONTAINS[c] 'Alchemist'")).firstMatch
            XCTAssertTrue(card.waitForExistence(timeout:6))
            let shot = XCTAttachment(screenshot:app.screenshot())
            shot.name = "Mika live reply"
            shot.lifetime = .keepAlways
            add(shot)
            route.tap()
            let model = web.staticTexts.matching(NSPredicate(format:"label BEGINSWITH 'Anthropic · ' OR label BEGINSWITH 'OpenAI · '")).firstMatch
            XCTAssertTrue(model.waitForExistence(timeout:6))
            // Only freshly generated responses include provider token counts.
            let usage = web.staticTexts.matching(NSPredicate(format:"label MATCHES '.*[0-9]+ tokens de entrada · [0-9]+ de salida.*'")).firstMatch
            XCTAssertTrue(usage.waitForExistence(timeout:6))
            let trace = XCTAttachment(string: model.label + " · " + usage.label)
            trace.name = "Mika live provider"
            trace.lifetime = .keepAlways
            add(trace)
        }
        #endif
    }

    @MainActor func testWidgetLinks() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("Los enlaces se prueban en el simulador.")
        #else
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-NekoUpdates.disabled", "YES"]
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout:20))
        let omit=web.buttons["Omitir"].firstMatch
        if omit.waitForExistence(timeout:5) {
            XCTAssertTrue(omit.wait(for:\.isHittable,toEqual:true,timeout:5))
            omit.tap()
            XCTAssertTrue(omit.waitForNonExistence(timeout:6))
        }
        app.terminate()
        func open(_ route:String) {
            app.open(URL(string:"neko-pocket://" + route)!)
        }
        open("mika")
        XCTAssertTrue(web.buttons["Enviar mensaje"].firstMatch.waitForExistence(timeout:15))
        open("explore")
        XCTAssertTrue(web.buttons["Combinar filtros"].firstMatch.waitForExistence(timeout:8))
        open("downloads")
        XCTAssertTrue(app.navigationBars["Descargas"].waitForExistence(timeout:8))
        app.buttons["Listo"].firstMatch.tap()
        open("resume")
        let downloads=web.buttons.matching(NSPredicate(format:"label BEGINSWITH 'Descargas'")).firstMatch
        XCTAssertTrue(downloads.waitForExistence(timeout:8))
        #endif
    }
}

extension PhoneNavigationTests {
    @MainActor func testSigningReminder() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("The signing fixture is available only in the simulator.")
        #else
        continueAfterFailure = false
        let app = XCUIApplication()
        for english in [true, false] {
            app.launchArguments = ["-NekoLanguage", english ? "en" : "es", "-NekoExpiryFixture"]
            app.launch()
            let web = app.webViews.firstMatch
            XCTAssertTrue(web.waitForExistence(timeout: 20))
            let skip = web.buttons[english ? "Skip" : "Omitir"].firstMatch
            let notice = app.buttons["neko.expiry.notice"].firstMatch
            if skip.waitForExistence(timeout: 4) {
                XCTAssertFalse(notice.exists)
                XCTAssertTrue(skip.wait(for: \.isHittable, toEqual: true, timeout: 5))
                skip.tap()
                if !skip.waitForNonExistence(timeout: 2) {
                    // The first launch can finish reloading the welcome panel during the tap.
                    skip.tap()
                    XCTAssertTrue(skip.waitForNonExistence(timeout: 5))
                }
            }
            XCTAssertTrue(notice.waitForExistence(timeout: 12))
            XCTAssertTrue(notice.label.contains(english ? "Signing profile expires" : "El perfil de firma vence"))
            XCTAssertFalse(app.buttons["neko.update.notice"].exists)
            XCTAssertTrue(notice.wait(for: \.isHittable, toEqual: true, timeout: 4))
            notice.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).tap()
            let title = app.navigationBars[english ? "Neko updates" : "Actualizaciones de Neko"]
            XCTAssertTrue(title.waitForExistence(timeout: 6))
            XCTAssertTrue(app.descendants(matching: .any)["neko.expiry.date"].firstMatch.exists)
            let instructions = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Refresh All'")).firstMatch
            XCTAssertTrue(instructions.label.contains("Xcode"))
            let reminder = app.switches["neko.expiry.reminders"].firstMatch
            XCTAssertEqual(reminder.value as? String, "1")
            reminder.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
            XCTAssertEqual(reminder.value as? String, "0")
            app.buttons[english ? "Done" : "Listo"].tap()
            XCTAssertTrue(title.waitForNonExistence(timeout: 5))
            XCTAssertFalse(notice.exists)
            app.terminate()
        }
        #endif
    }

    @MainActor func testUpdateNoticeAndManualCheck() throws {
        #if !targetEnvironment(simulator)
        throw XCTSkip("The release fixture is available only in the simulator.")
        #else
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-NekoLanguage", "en", "-NekoUpdateFixture"]
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        let welcome = web.buttons["Skip"].firstMatch
        let notice = app.buttons["neko.update.notice"].firstMatch
        if welcome.waitForExistence(timeout: 4) {
            XCTAssertFalse(notice.exists)
            welcome.tap()
        }
        XCTAssertTrue(notice.waitForExistence(timeout: 12))
        XCTAssertTrue(notice.wait(for: \.isHittable, toEqual: true, timeout: 4))
        notice.tap()
        let title = app.navigationBars["Neko updates"]
        XCTAssertTrue(title.waitForExistence(timeout: 6))
        XCTAssertTrue(app.staticTexts["Neko 99.1.0 (42) is available"].exists)
        XCTAssertTrue(app.descendants(matching: .any)["neko.update.instructions"].firstMatch.isHittable)
        app.buttons["Skip this build"].tap()
        XCTAssertTrue(title.waitForNonExistence(timeout: 5))
        XCTAssertFalse(notice.exists)
        app.terminate()
        app.launchArguments = ["-NekoLanguage", "es", "-NekoUpdateFixture"]
        app.launch()
        let profile = web.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Perfil y preferencias'")).firstMatch
        XCTAssertTrue(profile.waitForExistence(timeout: 15))
        profile.tap()
        let row = web.buttons["Actualizaciones de Neko"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 6))
        if !row.isHittable { web.swipeUp() }
        row.tap()
        XCTAssertTrue(app.navigationBars["Actualizaciones de Neko"].waitForExistence(timeout: 6))
        let automatic = app.switches["Buscar automáticamente"].firstMatch
        XCTAssertTrue(automatic.waitForExistence(timeout: 5))
        if !automatic.isHittable { app.swipeUp() }
        automatic.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertEqual(automatic.value as? String, "0")
        app.buttons["Buscar ahora"].tap()
        XCTAssertTrue(app.staticTexts["Neko 99.1.0 (42) está disponible"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Omitir esta compilación"].exists)
        app.buttons["Listo"].tap()
        #endif
    }
}

#if targetEnvironment(simulator)
extension PhoneNavigationTests {
    @MainActor func testFriendsListsAndDownloadsFromHome() throws {
        continueAfterFailure = false
        let device = XCUIDevice.shared
        device.orientation = .portrait
        let app = XCUIApplication()
        app.launchArguments = ["-NekoUpdates.disabled", "YES", "-NekoLanguage", "es"]
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 25))
        func tap(_ name: String) {
            let button = web.buttons[name].firstMatch
            XCTAssertTrue(button.wait(for: \.isHittable, toEqual: true, timeout: 12), name)
            button.tap()
        }
        func record(_ label: String) {
            let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            image.name = label
            image.lifetime = .keepAlways
            add(image)
        }
        let skip = web.buttons["Omitir"].firstMatch
        // The initial catalog can finish after WebKit exposes navigation.
        // Wait for the welcome sheet or the loaded Home screen first.
        let ready = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'En portada · ' OR label == 'Omitir' OR label == 'Reintentar'")).firstMatch
        _ = ready.waitForExistence(timeout: 30)
        if skip.waitForExistence(timeout: 7) {
            tap("Omitir")
            if !skip.waitForNonExistence(timeout: 3), skip.isHittable { skip.tap() }
            XCTAssertTrue(skip.waitForNonExistence(timeout: 8))
        }
        record("Home")
        tap("Amigos y Ver juntos")
        let lists = web.switches["Listas"].firstMatch
        XCTAssertTrue(lists.wait(for: \.isHittable, toEqual: true, timeout: 10))
        record("Friends")
        lists.tap()
        XCTAssertTrue(web.buttons["Conectar mi perfil"].firstMatch.waitForExistence(timeout: 8))
        record("Shared lists")
        let close = web.buttons["Cerrar"].firstMatch
        close.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(lists.waitForNonExistence(timeout: 6))
        tap("Descargas")
        XCTAssertTrue(app.navigationBars["Descargas"].waitForExistence(timeout: 10))
        app.buttons["Listo"].firstMatch.tap()
        tap("Mi lista")
        tap("Crear lista")
        let name = web.textFields.firstMatch
        XCTAssertTrue(name.wait(for: \.isHittable, toEqual: true, timeout: 10))
        name.tap()
        name.typeText("Para el domingo")
        record("List editor")
        tap("Crear lista")
        XCTAssertTrue(web.buttons["Editar lista"].firstMatch.waitForExistence(timeout: 10))
        record("My List")
        tap("Editar lista")
        tap("Eliminar lista")
        tap("Eliminar")
        XCTAssertTrue(web.buttons["Editar lista"].firstMatch.waitForNonExistence(timeout: 8))
        tap("Listas compartidas")
        XCTAssertTrue(lists.waitForExistence(timeout: 8))
    }
}
#endif
