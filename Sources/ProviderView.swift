import SwiftUI

struct ServiceButton: ButtonStyle {
    var accent = false
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorSchemeContrast) private var contrast
    @State private var hovered = false

    func makeBody(configuration:Configuration) -> some View {
        configuration.label
            .font(.system(size:13,weight:.semibold))
            .padding(.horizontal,12)
            .frame(minWidth:38,minHeight:37)
            .foregroundStyle(accent ? Color.black : Color.white)
            .background(accent ? Color(red:1,green:hovered ? 0.6 : 0.47,blue:0.30) : .white.opacity(hovered ? 0.17 : 0.075),in:RoundedRectangle(cornerRadius:7))
            .overlay(RoundedRectangle(cornerRadius:7).stroke(.white.opacity(contrast == .increased || hovered ? 0.6 : 0.22)))
            .opacity(configuration.isPressed ? 0.77 : 1)
            .scaleEffect(configuration.isPressed && !reduced ? 0.97 : 1)
            .contentShape(Rectangle())
            .onHover { hovered = $0 }
            .animation(reduced ? nil : .easeOut(duration:0.10), value:configuration.isPressed)
            .animation(reduced ? nil : .easeOut(duration:0.13), value:hovered)
    }
}
