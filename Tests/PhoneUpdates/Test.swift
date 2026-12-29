import Foundation

@main struct PhoneUpdateTests {
    @MainActor static func testSigningExpiry() throws {
        let expiry = ISO8601DateFormatter().date(from: "2027-01-04T12:34:56Z")!
        let sample: [String: Any] = [
            "Platform": ["iOS", "visionOS"],
            "ProvisionedDevices": ["example-device"],
            "ExpirationDate": expiry,
            "CreationDate": expiry.addingTimeInterval(-7 * 86400),
            "Entitlements": ["get-task-allow": true]
        ]
        func envelope(_ payload: [String: Any]) throws -> Data {
            let xml = try PropertyListSerialization.data(fromPropertyList: payload, format: .xml, options: 0)
            return Data([0x30, 0x82, 0xff, 0]) + xml + Data([0x80, 0, 0xff])
        }
        let profile = try envelope(sample)
        precondition(PhoneSigningProfile.expiry(in: profile) == .profile(expiry))
        var signed = sample
        let earlier = expiry.addingTimeInterval(-86400)
        signed["DeveloperCertificates"] = [Data([1]), Data([2])]
        let multiple = try envelope(signed)
        precondition(PhoneSigningProfile.expiry(in: multiple) { _ in
            fatalError("A profile with multiple signers cannot identify the signing certificate")
        } == .profile(expiry))
        signed["DeveloperCertificates"] = [Data([1])]
        let single = try envelope(signed)
        precondition(PhoneSigningProfile.expiry(in: single) == .profile(expiry)) // malformed certificate
        precondition(PhoneSigningProfile.expiry(in: single) { _ in nil } == .profile(expiry)) // API unavailable
        precondition(PhoneSigningProfile.expiry(in: single) { _ in expiry } == .profile(expiry))
        precondition(PhoneSigningProfile.expiry(in: single) { _ in expiry.addingTimeInterval(1) } == .profile(expiry))
        let certificateFirst = PhoneSigningProfile.expiry(in: single) { _ in earlier }
        precondition(certificateFirst == .certificate(earlier))
        for invalid in [Data(), Data("<plist>".utf8), Data("</plist><plist>".utf8),
                        Data("<plist><dict>broken</plist>".utf8)] {
            precondition(PhoneSigningProfile.expiry(in: invalid) == nil)
        }
        for (key, value): (String, Any?) in [
            ("ProvisionedDevices", nil), ("ProvisionedDevices", [String]()),
            ("Platform", ["macOS"]), ("ProvisionsAllDevices", true),
            ("ExpirationDate", nil), ("ExpirationDate", "2027-01-04T12:34:56Z")
        ] {
            var invalid = sample
            invalid[key] = value
            let data = try envelope(invalid)
            precondition(PhoneSigningProfile.expiry(in: data) == nil)
        }

        let suite = "local.neko.signing.\(UUID())"
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let boundary = expiry.addingTimeInterval(-48 * 3600)
        func local(_ date: PhoneSigningExpiry?) -> PhoneUpdates {
            PhoneUpdates(channel: .local, defaults: defaults, profileExpiry: date) {
                fatalError("Signing reminders must work offline")
            }
        }
        for channel in [PhoneRelease.Channel.appstore, .testflight] {
            let production = PhoneUpdates(channel: channel, defaults: defaults, profileExpiry: .profile(expiry))
            precondition(production.signingExpiry == nil && production.takeExpiryReminder(now: boundary) == nil)
        }
        precondition(local(nil).takeExpiryReminder(now: boundary) == nil)
        let certificateBoundary = earlier.addingTimeInterval(-48 * 3600)
        precondition(local(certificateFirst).takeExpiryReminder(now: certificateBoundary) == .certificate(earlier))
        precondition(local(certificateFirst).takeExpiryReminder(now: certificateBoundary) == nil)
        let updates = local(PhoneSigningProfile.expiry(in: profile))
        precondition(updates.signingExpiry == .profile(expiry) && updates.expiryReminders)
        updates.automatic = false
        precondition(updates.takeExpiryReminder(now: boundary.addingTimeInterval(-1)) == nil)
        precondition(updates.takeExpiryReminder(now: expiry) == nil)
        precondition(updates.takeExpiryReminder(now: expiry.addingTimeInterval(1)) == nil)
        precondition(updates.takeExpiryReminder(now: boundary) == .profile(expiry))
        precondition(updates.takeExpiryReminder(now: boundary) == nil)
        precondition(local(.profile(expiry)).takeExpiryReminder(now: expiry.addingTimeInterval(-1)) == nil)
        let renewed = expiry.addingTimeInterval(14 * 86400)
        let lastHour = renewed.addingTimeInterval(-3600)
        updates.expiryReminders = false
        let optedOut = local(.profile(renewed))
        precondition(optedOut.signingExpiry == .profile(renewed) && optedOut.takeExpiryReminder(now: lastHour) == nil)
        optedOut.expiryReminders = true
        precondition(local(.profile(renewed)).takeExpiryReminder(now: lastHour) == .profile(renewed))
    }

    @MainActor static func main() async throws {
        try testSigningExpiry()
        let suite = "local.neko.phone-updates.\(UUID())"
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let installed = PhoneBuild("10.9.3", 14)!
        let latest = PhoneBuild("10.10.0", 15)!
        precondition(installed < latest && PhoneBuild("10.9.3", 99)! < latest)
        precondition(PhoneBuild("10.10.0", 14)! < latest && latest < PhoneBuild("11.0.0", 1)!)
        for bad in ["", "10..2", "1.2", "1.02.0", "-1.0.0", "+1.0.0", "1.0.0-beta", "1.2.3\n", "1.2.3.4", "100000.0.1"] {
            precondition(PhoneBuild(bad, 1) == nil)
        }
        precondition(PhoneBuild("10.10.0", 0) == nil)

        let sample = #"{"version":"10.10.0","build":15,"minimumOS":"17.0","appStoreID":null,"testFlightCode":null}"#
        func release(_ pair: String) throws -> PhoneRelease {
            let data = Data(sample.replacingOccurrences(of: #""appStoreID":null,"testFlightCode":null"#, with: pair).utf8)
            return try JSONDecoder().decode(PhoneRelease.self, from: data)
        }
        let local = try release(#""url":"https://example.org/fake""#)
        precondition(local.link(for: .local, english: false)?.absoluteString == "https://neko.akadoshingames.co/#iphone")
        precondition(local.link(for: .local, english: true)?.absoluteString == "https://neko.akadoshingames.co/en/#iphone")
        precondition(local.link(for: .appstore, english: true) == nil && local.link(for: .testflight, english: true) == nil)
        let apple = try release(#""appStoreID":"1234567890","testFlightCode":"AbCd1z89""#)
        precondition(apple.link(for: .appstore, english: false)?.absoluteString == "https://apps.apple.com/app/id1234567890")
        precondition(apple.link(for: .testflight, english: true)?.absoluteString == "https://testflight.apple.com/join/AbCd1z89")
        for invalid in ["0", "00000000", "１２３４５６７８", "../12345", "#2345678", "a%2f1234", "12?45678", "1234567/", "3456789012345"] {
            let bad = try release(#""appStoreID":"\#(invalid)","testFlightCode":"\#(invalid)""#)
            precondition(bad.link(for: .appstore, english: true) == nil)
            if invalid != "00000000" { precondition(bad.link(for: .testflight, english: false) == nil) }
        }

        var fetches = 0
        var response: Data? = Data(sample.utf8)
        let now = Date()
        let system = OperatingSystemVersion(majorVersion: 17, minorVersion: 0, patchVersion: 0)
        func launch(_ build: PhoneBuild = installed, channel: PhoneRelease.Channel = .local) -> PhoneUpdates {
            PhoneUpdates(installed: build, system: system, channel: channel, defaults: defaults) {
                fetches += 1
                guard let response else { throw URLError(.notConnectedToInternet) }
                return response
            }
        }
        var updates = launch()
        func check(_ seconds: TimeInterval, manual: Bool = false) async {
            await updates.check(manual: manual, english: true, now: now.addingTimeInterval(seconds))
        }
        await check(0)
        precondition(fetches == 1 && updates.notice == latest)
        updates.remindLater(latest, now: now)
        updates = launch()
        await check(59)
        precondition(fetches == 1 && updates.notice == nil)
        await check(3599)
        precondition(fetches == 1 && updates.notice == nil)
        await check(3600)
        precondition(fetches == 2 && updates.notice == nil)
        await check(24 * 3600)
        precondition(fetches == 3 && updates.notice == latest)
        updates.skip(latest)
        updates = launch()
        await check(24 * 3600 + 1)
        precondition(fetches == 3 && updates.notice == nil)
        await check(24 * 3600 + 2, manual: true)
        precondition(fetches == 4 && updates.status == .available(latest, local.link(for: .local, english: true)!))
        response = Data(sample.replacingOccurrences(of: "15", with: "16").utf8)
        await check(31 * 3600)
        precondition(updates.notice == PhoneBuild("10.10.0", 16))
        updates.automatic = false
        updates = launch()
        await check(48 * 3600)
        precondition(!updates.automatic && fetches == 5 && updates.notice == nil)
        await check(48 * 3600, manual: true)
        precondition(fetches == 6 && updates.notice == nil)
        updates.automatic = true

        response = nil
        await check(60 * 3600)
        precondition(updates.status == .failed && updates.notice == nil && fetches == 7)
        await check(60 * 3600 + 899)
        precondition(fetches == 7)
        response = Data(sample.utf8)
        updates = launch(latest)
        await check(60 * 3600 + 900)
        precondition(fetches == 8 && updates.status == .current && updates.notice == nil)
        updates = launch(PhoneBuild("11.0.0", 1)!)
        await check(60 * 3600 + 901)
        precondition(fetches == 8 && updates.status == .current)

        updates = launch()
        response = Data(sample.replacingOccurrences(of: "17.0", with: "17.0.1").utf8)
        await check(0, manual: true)
        precondition(updates.status == .requiresOS("17.0.1") && updates.notice == nil)
        for bad in [Data(), Data(sample.replacingOccurrences(of: "17.0", with: "17.xyz").utf8),
                    Data(sample.replacingOccurrences(of: "15", with: "-2").utf8),
                    Data((sample + String(repeating: " ", count: 8192)).utf8)] {
            response = bad
            await check(0, manual: true)
            precondition(updates.status == .failed && updates.notice == nil)
        }
        response = Data(sample.utf8)
        updates = launch(channel: .appstore)
        await check(0, manual: true)
        precondition(updates.status == .failed && updates.notice == nil)
        updates = launch(channel: .testflight)
        await check(0, manual: true)
        precondition(updates.status == .failed && updates.notice == nil)
        print("Phone update checks passed")
    }
}
