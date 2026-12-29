import SwiftUI
import WidgetKit
import ActivityKit

private struct Track:View {
    let context:ActivityViewContext<Watching>
    var state:Watching.ContentState {context.state}
    var body:some View {
        Group {
            if context.isStale {
                Text(NekoLanguage.text("Return to Neko", language: context.attributes.language)).font(.caption.bold())
            } else if state.waiting && !state.paused {
                HStack(spacing:6) {
                    ProgressView(value:state.fraction)
                    Text(NekoLanguage.text("Preparing playback…", language:context.attributes.language))
                        .font(.caption2).lineLimit(1).minimumScaleFactor(0.8)
                }
            } else if state.playing {
                ProgressView(timerInterval:state.clock,countsDown:false).labelsHidden()
            } else {
                ProgressView(value:state.fraction)
            }
        }.tint(Color.neko)
    }
}

private struct LockPanel:View {
    let context:ActivityViewContext<Watching>
    var body:some View {
        HStack(spacing:12) {
            Cat(size:36)
            VStack(alignment:.leading,spacing:5) {
                HStack(spacing:4) {
                    Text("neko").font(.system(size:15,weight:.black)).italic()
                    if !context.state.label.isEmpty {
                        Text(context.state.label).font(.caption.bold()).lineLimit(1).privacySensitive()
                    }
                }.foregroundStyle(Color.neko)
                Text(context.state.title).font(.headline).lineLimit(1).privacySensitive()
                Track(context:context)
            }
            Transport(context:context)
        }
        .padding(16)
        .foregroundStyle(Color.paper)
        .activityBackgroundTint(Color.ink)
        .activitySystemActionForegroundColor(Color.neko)
        .widgetURL(PocketLink.playing.url)
    }
}

private struct Transport:View {
    let context:ActivityViewContext<Watching>
    var body:some View {
        if !context.isStale {
            Button(intent:ToggleWatching(session:context.attributes.session)) {
                PocketMark(symbol:context.state.paused ? .play : .pause)
                    .frame(width:22,height:22).foregroundStyle(Color.ink)
                    .frame(width:44,height:44).background(Color.neko,in:Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(context.state.paused ? NekoLanguage.text("Continue", language: context.attributes.language) : NekoLanguage.text("Pause playback", language: context.attributes.language))
        }
    }
}

struct WatchPanel:Widget {
    var body:some WidgetConfiguration {
        ActivityConfiguration(for:Watching.self) {context in
            LockPanel(context:context)
        } dynamicIsland: {context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {Cat(size:32)}
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment:.leading,spacing:2) {
                        Text(context.state.label.isEmpty ? "neko" : context.state.label)
                            .foregroundStyle(Color.neko).font(.caption.bold()).lineLimit(1)
                        Text(context.state.title).font(.headline).lineLimit(1)
                    }.privacySensitive()
                }
                DynamicIslandExpandedRegion(.trailing) {Transport(context:context)}
                DynamicIslandExpandedRegion(.bottom) {Track(context:context).padding(.horizontal,8)}
            } compactLeading: {
                Cat(size:20)
            } compactTrailing: {
                if !context.isStale && context.state.playing {
                    Text(timerInterval:context.state.clock,countsDown:true)
                        .font(.caption2.bold()).monospacedDigit().frame(width:45)
                } else {
                    Image(systemName:context.isStale ? "moon.fill" : context.state.paused ? "pause.fill":"hourglass").foregroundStyle(Color.neko)
                }
            } minimal: {Cat(size:18)}
            .widgetURL(PocketLink.playing.url)
            .keylineTint(Color.neko)
        }
    }
}
