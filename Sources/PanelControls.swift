import SwiftUI

/// Campo compartido por los paneles flotantes de macOS. Conserva el editor nativo.
struct PanelInput:ViewModifier {
    let icon:String
    let tint:Color
    @FocusState private var focused:Bool
    func body(content:Content)->some View {
        HStack(spacing:9) {
            Image(systemName:icon).frame(width:18)
                .foregroundStyle(focused ? tint:.white.opacity(0.67)).accessibilityHidden(true)
            content.textFieldStyle(.plain).focused($focused)
                .font(.system(size:14)).tint(tint)
                .padding(.vertical,8).frame(maxWidth:.infinity,minHeight:38)
        }
        .padding(.horizontal,10)
        .background(.white.opacity(focused ? 0.09:0.055))
        .overlay(alignment:.bottom) {
            Rectangle().fill(focused ? tint:.white.opacity(0.22)).frame(height:focused ? 2:1)
        }
        .contentShape(Rectangle())
        .onTapGesture {focused=true}
    }
}
