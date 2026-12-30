import Foundation

private struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ label: String) { description = label }
}

// Independent installations use separate defaults, Keychain items, native
// invitation listeners and real WebSockets. Only playback pulses are synthetic.
@MainActor private final class Device {
    private let suite = "local.neko.duo.test." + UUID().uuidString
    private let defaults: UserDefaults
    private let directory: URL
    let account: NekoAccount
    let room: DuoRoom
    let name: String
    private var notices = [[String:Any]]()
    private var playback = [[String:Any]]()
    private(set) var mailbox: DuoHousehold!

    init(_ name: String, accountURL: URL, relay: String) {
        self.name = name
        defaults = UserDefaults(suiteName:suite)!
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        account = NekoAccount(defaults:defaults,url:accountURL,directory:directory,service:suite)
        room = relay == DuoRoom.managedAddress ? DuoRoom() : DuoRoom(testRelay:relay)
        room.display = { [weak self] row in self?.playback.append(row) }
        mailbox = DuoHousehold(room:room,name:{ [weak self] in
            self?.account.householdName(profile:"main") ?? ""
        }) { [weak self] row in self?.notices.append(row) }
        mailbox.useLocalRelay(relay)
    }

    var inviteID: String { notices.last?["id"] as? String ?? "" }
    var invitationCount: Int { notices.filter { ($0["id"] as? String)?.count == 32 }.count }
    var notice: [String:Any] { notices.last ?? [:] }
    var opened: [[String:Any]] { playback.filter { $0["kind"] as? String == "open" } }
    var position: Double? { playback.last { $0["kind"] as? String == "sync" }?["seconds"] as? Double }

    func bind() throws {
        guard let credentials = try account.duoCredentials(profile:"main") else { throw Failure("Missing account") }
        mailbox.bind(credentials)
    }

    @discardableResult func call(_ action: String, _ fields: [String:Any] = [:]) async throws -> [String:Any] {
        var data = fields
        data["action"] = action
        data["identity"] = ["name":name,"avatar":2,"color":1] as [String:Any]
        let response = await account.handle(data,profile:"main",current:{ true })
        guard response["ok"] as? Bool == true else {
            throw Failure(action + " failed: " + (response["code"] as? String ?? "unknown"))
        }
        return response
    }

    func play() {
        room.input("pulse",["mode":"media","source":"jk","slug":"orbit","number":"11",
            "duration":1400.0,"seconds":94.0,"paused":true,"waiting":false,"speed":1.0,
            "privateVideo":false,"title":"Orbit","label":"11","stream":"https://example.invalid/secret"] as [String:Any])
    }

    func close() {
        room.leave()
        mailbox.bind(nil)
        try? account.forget("main")
        defaults.removePersistentDomain(forName:suite)
        try? FileManager.default.removeItem(at:directory)
    }
}

@main @MainActor private struct HouseholdChecks {
    static var passed = 0
    static func check(_ value: Bool, _ label: String) throws {
        guard value else { throw Failure(label) }
        passed += 1
        print("OK ·",label)
    }
    static func until(_ label: String, _ condition: () -> Bool) async throws {
        for _ in 0..<400 {
            if condition() { break }
            try await Task.sleep(for:.milliseconds(25))
        }
        try check(condition(),label)
    }

    static func run() async throws {
        let deployed = CommandLine.arguments.dropFirst().contains("--deployed")
        let port = UInt16(ProcessInfo.processInfo.environment["NEKO_ACCOUNT_TEST_PORT"] ?? "") ?? 8753
        let relay = deployed ? DuoRoom.managedAddress : "ws://127.0.0.1:\(port)/v1/duo"
        let root = deployed ? "https://neko-api.akadoshingames.co" : "http://127.0.0.1:\(port)"
        let url = URL(string:root + "/v1/account")!
        let host = Device("Sky",accountURL:url,relay:relay)
        let guest = Device("Moon",accountURL:url,relay:relay)
        let same = Device("Sky",accountURL:url,relay:relay)
        defer { for device in [host,guest,same] { device.close() } }
        try await host.call("create")
        do {
            guard let key = try await host.call("reveal")["key"] as? String else { throw Failure("Temporary recovery") }
            try await guest.call("addMember",["key":key])
            try await same.call("selectMember",["key":key,"memberID":"main"])
            try host.bind()
            try guest.bind()
            try same.bind()
            try await exercise(host,guest,same,relay)
            try await host.call("erase",["confirm":true,"all":true])
            try await until("A deleted account retracts its pending invitation") {
                !guest.room.hasHouseholdInvite && guest.inviteID.isEmpty
            }
            try check(try host.account.duoCredentials(profile:"main") == nil,"Deletion clears local Duo credentials")
        } catch {
            if (try? await host.call("erase",["confirm":true,"all":true])) == nil {
                print("Check failed before the test account could be removed.")
            }
            throw error
        }
    }

    static func exercise(_ host: Device, _ guest: Device, _ same: Device, _ relay: String) async throws {
        let left = host.room, right = guest.room
        host.play()
        left.startTogether()
        left.startTogether()
        try await until("Two taps while connecting publish a single invitation") {
            left.phase == .waiting && right.hasHouseholdInvite && guest.invitationCount == 1
        }
        try check(right.phase == .idle && right.invitingProfile == host.name && guest.inviteID.count == 32 &&
                  Set(guest.notice.keys) == Set(["kind","id","name"]),
                  "Only the name and invitation ID are visible before consent")
        try check(!same.room.hasHouseholdInvite && same.invitationCount == 0 && !left.hasHouseholdInvite,
                  "No self-invitation on either host device")
        let id = guest.inviteID
        guest.mailbox.dismiss("not-the-pending-id")
        try check(right.hasHouseholdInvite,"A stale close event cannot dismiss a newer invitation")
        guest.mailbox.dismiss(id)
        try check(!right.hasHouseholdInvite && guest.inviteID.isEmpty,"Dismiss clears both surfaces")
        guest.mailbox.foreground(false)
        guest.mailbox.foreground(true)
        try await Task.sleep(for:.milliseconds(450))
        try check(guest.invitationCount == 1 && !right.hasHouseholdInvite,"Dismissal survives a foreground refresh")
        left.leave()
        left.startTogether()
        try await until("A new invitation replaces the dismissed one") {
            right.hasHouseholdInvite && guest.inviteID != id
        }
        let second = guest.inviteID
        guest.mailbox.foreground(false)
        try check(!right.hasHouseholdInvite && guest.inviteID.isEmpty,"Backgrounding clears pending UI")
        guest.mailbox.foreground(true)
        try await until("An active invitation returns on foreground") { guest.inviteID == second }
        guest.mailbox.bind(nil)
        try check(!right.hasHouseholdInvite && guest.inviteID.isEmpty,"Disconnect clears pending invitation")
        guest.mailbox.bind(try same.account.duoCredentials(profile:"main"))
        try await Task.sleep(for:.milliseconds(450))
        try check(!right.hasHouseholdInvite,"Switching to the sending profile does not revive an invitation")
        try guest.bind()
        try await until("Switching back reloads the encrypted letter") { guest.inviteID == second }
        right.startTogether()
        try await until("Accepting once opens the catalog episode on the partner's device") {
            guest.opened.count == 1 && left.meReady && !right.hasHouseholdInvite && guest.inviteID.isEmpty
        }
        let open = guest.opened[0]
        try check(open["slug"] as? String == "orbit" && open["number"] as? String == "11" &&
                  open["stream"] == nil && open["automatic"] as? Bool == true && !right.meReady,
                  "Opening uses the catalog and waits for local media")
        right.input("screen")
        guest.play()
        try await until("Both viewers reach the same playback position") { left.active && right.active }
        try check(abs((host.position ?? -1) - 94) < 1 && abs((guest.position ?? -1) - 94) < 1,
                  "Host and guest start at the host timestamp")
        right.react(.heart)
        try await until("Reactions travel through the managed relay") { left.messages.contains { $0.reaction == .heart } }
        left.input("reset")
        try await until("Changing profile ends the playback room") { right.phase == .idle }
        right.input("reset")
        guest.mailbox.foreground(false)
        guest.mailbox.foreground(true)
        try await Task.sleep(for:.milliseconds(450))
        try check(!right.hasHouseholdInvite,"Paired sessions withdraw their invitation")
        left.startTogether()
        try await until("A new room can be started before picking a title") { right.hasHouseholdInvite }
        left.leave()
        try await until("Leaving a waiting room removes the letter from the other screen") {
            !right.hasHouseholdInvite && guest.inviteID.isEmpty
        }
        left.startTogether()
        right.startTogether()
        try await until("Simultaneous household invites converge into one room") {
            left.phase == .paired && right.phase == .paired
        }
        try check(left.host != right.host && left.offer==nil && right.offer==nil &&
                  left.automatic && right.automatic && guest.opened.count==1 && host.opened.isEmpty,
                  "A merged room has a single host and opens no video")
        left.input("reset")
        try await until("The merged room can be closed from either side") { right.phase == .idle }
        right.input("reset")
        left.startTogether()
        try await until("A fresh invite can still be dismissed after the merge") {right.hasHouseholdInvite}
        guest.mailbox.dismiss(guest.inviteID)
        right.startTogether()
        same.room.startTogether()
        try await until("A dismissed invite and another device of the sender never auto-pair") {
            left.phase == .waiting && right.phase == .waiting && same.room.phase == .waiting &&
            !right.householdStatus.isEmpty && !same.room.householdStatus.isEmpty
        }
        left.leave()
        right.leave()
        same.room.leave()
        let example = DuoInvitation.make(address:relay,remote:true)
        let brief = DuoInvitation(room:example.room,key:example.key,expires:Int(Date().timeIntervalSince1970)+3,
                                  address:relay,remote:true)
        left.publishInvite?(brief.text)
        try await until("A short-lived native invitation arrives") { right.hasHouseholdInvite }
        try await until("The shorter invitation deadline clears the banner") {
            !right.hasHouseholdInvite && guest.inviteID.isEmpty
        }
        left.publishInvite?(nil)
        left.startTogether()
        try await until("An active invitation exists before account removal") { right.hasHouseholdInvite }
    }

    static func main() async {
        do {
            try await run()
            print("Household Duo ·",passed,"checks passed")
        } catch {
            print("Household Duo · ERROR",error)
            exit(1)
        }
    }
}
