import SwiftUI
import ActivityKit

@MainActor final class NowWatching: ObservableObject {
    private let authorization = ActivityAuthorizationInfo()
    private var current: Activity<Watching>?
    private var previous: Watching.ContentState?
    private var dismissed = false
    private var update:Task<Void,Never>?

    func attach(to browser:Browser) {
        for old in Activity<Watching>.activities {
            Task {await old.end(nil,dismissalPolicy:.immediate)}
        }
        ToggleWatching.activate = { [weak browser,weak self] id in
            guard let browser,let current = self?.current, current.attributes.session == id,
                  current.activityState == .active, browser.watching else {return}
            browser.command("toggle")
        }
    }

    func refresh(_ item:PlaybackDesk.Item?) {
        guard let item, ["media","channel"].contains(item.mode),item.duration>0,
              item.seconds < item.duration,authorization.areActivitiesEnabled else {
            finish()
            return
        }
        if current?.activityState == .dismissed || current?.activityState == .ended {
            dismissed = true
            current = nil
        }
        guard !dismissed else {return}
        let now = Date()
        let state = Watching.ContentState(title:String(item.title.prefix(80)),label:String(item.label.prefix(36)),
                                          paused:item.paused,waiting:item.waiting,
                                          position:item.seconds,duration:item.duration,speed:item.speed,sampled:now)
        if let old=previous,current?.activityState == .active,old.title==state.title,old.label==state.label,old.paused==state.paused,old.waiting==state.waiting,
           old.speed==state.speed,abs(old.duration-state.duration)<1 {
            let since=now.timeIntervalSince(old.sampled)
            let expected=old.position + (old.playing ? old.speed*since : 0)
            if since>=0 && since<75 && abs(state.position-expected)<3 {return}
        }
        let stale = state.playing ? state.clock.upperBound.addingTimeInterval(10) : now.addingTimeInterval(600)
        let content = ActivityContent(state:state,staleDate:stale)
        if let current {
            update?.cancel()
            update = Task {
                guard !Task.isCancelled else {return}
                await current.update(content)
            }
        } else {
            guard UIApplication.shared.applicationState == .active, state.playing else {return}
            do {
                current = try Activity.request(attributes:Watching(session:UUID().uuidString,language:NekoLanguage.current),content:content)
            } catch {
                // Avoid requesting an activity on every player update.
                dismissed = true
                return
            }
        }
        previous=state
    }

    func finish() {
        dismissed = false
        previous = nil
        update?.cancel()
        update = nil
        guard let old=current else {return}
        current=nil
        Task {await old.end(nil,dismissalPolicy:.immediate)}
    }
}
