import ActivityKit
import AppIntents
import Foundation

enum PocketLink:String {
    case mika, explore, resume, downloads, playing
    var url:URL {URL(string:"neko-pocket://" + rawValue)!}
    init?(url:URL) {
        guard let route = url.host.flatMap(PocketLink.init(rawValue:)), route.url.absoluteString == url.absoluteString else {return nil}
        self = route
    }
}

struct Watching:ActivityAttributes {
    let session:String
    let language: String?
    struct ContentState:Codable,Hashable {
        let title:String
        let label:String
        let paused:Bool
        let waiting:Bool
        var playing:Bool {!paused && !waiting}
        let position:Double
        let duration:Double
        let speed:Double
        let sampled:Date
        var clock:ClosedRange<Date> {
            sampled.addingTimeInterval(-position / speed)...sampled.addingTimeInterval((duration-position) / speed)
        }
        var fraction:Double {duration>0 ? position/duration : 0}
    }
}

// Run transport actions in the Neko process without exposing viewing history.
struct ToggleWatching:LiveActivityIntent {
    static let title:LocalizedStringResource = "Play or pause in Neko"
    static let isDiscoverable = false
    @Parameter(title:"Session") var session:String
    @MainActor static var activate:((String)->Void)?
    init() {}
    init(session:String) {self.session=session}
    @MainActor func perform() async throws -> some IntentResult {
        Self.activate?(session)
        return .result()
    }
}
