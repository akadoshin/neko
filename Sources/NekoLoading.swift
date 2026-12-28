import SwiftUI

/// Scoped to one browser so its sheets and detached panels follow the same profile.
@Observable final class NekoLoadingAppearance {
    private static let colors = [0xff744a, 0xff85b2, 0xb794ff, 0x71aaff, 0x4cdcc9, 0xa0dc65, 0xffca56, 0xff6579]
    var motion = false
    var colorIndex = 0
    var accent: Color {
        let rgb = Self.colors[Self.colors.indices.contains(colorIndex) ? colorIndex : 0]
        return Color(red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}

/// Without a caption, place the mark beside an existing status or give it a spoken label.
struct NekoLoading: View {
    @Environment(NekoLoadingAppearance.self) private var appearance: NekoLoadingAppearance?
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.scenePhase) private var phase
    @State private var start = Date()
    private let caption: String?
    private let spoken: String?
    private let size: CGFloat

    init(_ caption: String? = nil, size: CGFloat = 22, spoken: String? = nil) {
        self.caption = caption
        self.spoken = spoken
        self.size = size
    }

    var body: some View {
        HStack(spacing: 9) {
            let accent = appearance?.accent ?? Color(red: 1, green: 0.46, blue: 0.29)
            Group {
                if !reduce && phase == .active && appearance?.motion != false {
                    TimelineView(.animation(minimumInterval: 1 / 24)) { timeline in
                        mark(at: timeline.date.timeIntervalSince(start), accent: accent)
                    }
                } else {
                    mark(at: 0, accent: accent)
                }
            }
            .frame(width: size, height: size)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: spoken ?? ""))
            .accessibilityHidden(spoken == nil)
            if let caption { Text(verbatim: caption).fixedSize(horizontal: false, vertical: true) }
        }
        .allowsHitTesting(false)
    }

    // Same ink paths and timing as the tiny WebKit mark, parsed once.
    private static let head = Path("9 80 m 14 35 26 11 q 28 7 34 9 q 54 21 65 36 q 82 33 94 36 q 110 17 128 9 q 133 7 135 12 q 148 42 152 80 q 157 90 155 98 q 132 102 l 151 109 l 143 135 107 146 80 146 c 46 146 16 132 9 109 c 28 102 l 5 98 l 4 88 9 80 q h") ?? Path()
    private static let eye = Path("55 48 m 58 68 63 75 81 79 c 63 83 58 90 55 109 c 51 90 46 83 28 79 c 46 75 51 68 55 48 c h") ?? Path()
    private static let wink = Path("90 91 m 97 68 121 64 132 78 c 134 83 127 82 q 110 81 98 94 q 88 102 90 91 q h") ?? Path()
    private static let star = Path("158 4 m 160 22 176 25 q 159 28 156 45 q 154 28 139 26 q 154 23 158 4 q h") ?? Path()
    private static let shadow = Path("28 160 m 55 152 142 156 q 124 162 l 49 165 l 55 161 l h") ?? Path()

    private func mark(at time: TimeInterval, accent: Color) -> some View {
        Canvas { context, bounds in
            let t = CGFloat(max(0, time).truncatingRemainder(dividingBy: 1.8) / 1.8)
            func pulse(_ center: CGFloat, _ span: CGFloat) -> CGFloat {
                let v = max(0, 1 - abs(t - center) / span)
                return v * v * (3 - 2 * v)
            }
            let jump = pulse(0.285, 0.165)
            let crouch = pulse(0.12, 0.08) + pulse(0.45, 0.075)
            let blink = pulse(0.28, 0.085)
            let large = bounds.width >= 32
            let unit = bounds.width / (large ? 198 : 166)
            context.scaleBy(x: unit, y: unit)
            context.translateBy(x: large ? 16 : 3, y: large ? 25 : 11)
            if large {
                var shadow = context
                shadow.translateBy(x: 80, y: 0)
                shadow.scaleBy(x: 1 - 0.37 * jump, y: 1)
                shadow.translateBy(x: -80, y: 0)
                shadow.fill(Self.shadow, with: .color(accent.opacity(0.32 - 0.18 * jump)))
            }
            context.translateBy(x: 80, y: 145 - 13 * jump)
            context.scaleBy(x: 1 + 0.04 * crouch, y: 1 - 0.075 * crouch)
            context.translateBy(x: -80, y: -145)
            var face = context
            face.translateBy(x: 80, y: 80)
            face.rotate(by: .degrees(-5))
            face.translateBy(x: -80, y: -80)
            var shape = Self.head
            shape.addPath(Self.wink)
            shape.addPath(Self.eye, transform: CGAffineTransform(translationX: 0, y: 79 * blink * 0.86)
                .scaledBy(x: 1, y: 1 - 0.86 * blink))
            let ink = Color(red: 0.098, green: 0.082, blue: 0.129)
            if large { face.stroke(Self.head, with: .color(ink), lineWidth: 5) }
            face.fill(shape, with: .color(accent), style: FillStyle(eoFill: true))
            if large {
                let glint = pulse(0.31, 0.19)
                let scale = 0.38 + 0.76 * glint
                context.translateBy(x: 157, y: 25)
                context.scaleBy(x: scale, y: scale)
                context.translateBy(x: -157, y: -25)
                context.opacity = 0.35 + 0.65 * glint
                context.fill(Self.star, with: .color(Color(red: 1, green: 0.965, blue: 0.875)))
            }
        }
    }
}
