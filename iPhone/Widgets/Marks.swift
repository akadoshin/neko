import SwiftUI

struct PocketMark:View {
    enum Symbol {case mika, explore, download, play, pause}
    let symbol:Symbol
    var body:some View {
        Canvas { context,size in
            let scale = min(size.width,size.height) / 24
            context.scaleBy(x:scale,y:scale)
            func line(_ points:[CGPoint],close:Bool = false) -> Path {
                var shape=Path()
                shape.addLines(points)
                if close {shape.closeSubpath()}
                return shape
            }
            func p(_ x:CGFloat,_ y:CGFloat)->CGPoint {CGPoint(x:x,y:y)}
            func fill(_ path:Path) {context.fill(path,with:.foreground)}
            func trace(_ path:Path) {
                context.stroke(path,with:.foreground,
                    style:StrokeStyle(lineWidth:2.1,lineCap:.round,lineJoin:.round))
            }
            switch symbol {
            case .mika:
                var shine=Path()
                shine.move(to:p(10,2))
                shine.addQuadCurve(to:p(19,12),control:p(11.5,11))
                shine.addQuadCurve(to:p(9,22),control:p(11,14))
                shine.addQuadCurve(to:p(1,12),control:p(8,14))
                shine.addQuadCurve(to:p(10,2),control:p(8,11))
                fill(shine)
                fill(line([p(19,1),p(20,4),p(23,5),p(20,6),p(18,9),p(17,6),p(14,5),p(17,4)],close:true))
            case .explore:
                trace(line([p(6,3),p(22,3),p(18,21),p(2,21)],close:true))
                fill(line([p(17,7),p(13,14),p(7,17),p(11,10)],close:true))
            case .download:
                trace(line([p(14,3),p(11,15)]))
                trace(line([p(7,9),p(11,15),p(18,9)]))
                trace(line([p(4,15),p(3,20),p(19,20),p(20,15)]))
            case .play:
                fill(line([p(5,3),p(22,12),p(2,21),p(5,14),p(13,12),p(5,10)],close:true))
            case .pause:
                fill(line([p(6,3),p(12,3),p(8,21),p(2,21)],close:true))
                fill(line([p(16,3),p(22,3),p(18,21),p(12,21)],close:true))
            }
        }.accessibilityHidden(true)
    }
}
