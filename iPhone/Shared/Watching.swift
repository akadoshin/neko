import ActivityKit
import AppIntents
import Foundation

enum PocketLink:String {
    case mika, explore, resume, downloads, playing, remote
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
            let length=duration.isFinite ? min(max(duration,1),86400):1
            let point=position.isFinite ? min(max(position,0),length):0
            let rate=speed.isFinite && speed>0 ? min(max(0.25,speed),4):1
            return sampled.addingTimeInterval(-point/rate)...sampled.addingTimeInterval((length-point)/rate)
        }
        var fraction:Double {duration.isFinite && position.isFinite && duration>0 ? min(max(position/duration,0),1):0}
    }
}

// Run transport actions in the Neko process without exposing viewing history.
struct ToggleWatching:LiveActivityIntent {
    static let title:LocalizedStringResource = "Play or pause in Neko"
    static let isDiscoverable = false
    @Parameter(title:"Session") var session:String
    @MainActor static var activate:((String)async->Void)?
    init() {}
    init(session:String) {self.session=session}
    @MainActor func perform() async throws -> some IntentResult {
        await Self.activate?(session)
        return .result()
    }
}

struct OpenRemoteIntent:AppIntent {
    static let title:LocalizedStringResource="Open Neko TV remote"
    static var openAppWhenRun:Bool{true}
    @MainActor static var request:(()->Void)?
    @MainActor static var pending=false
    @MainActor func perform() async throws ->some IntentResult {
        if let start=Self.request {start()}else{Self.pending=true}
        return .result()
    }
}
