// Usage: xcrun swift Tools/MacDisk/Background.swift Resources/lockup.svg <directory>
import AppKit

let args = CommandLine.arguments
guard args.count == 3, let logo = NSImage(contentsOfFile: args[1]) else {
    fatalError("Expected the Neko lockup SVG and an output directory")
}
let destination = URL(fileURLWithPath: args[2], isDirectory: true)
let width = 664, height = 390
typealias Point = CGPoint

func color(_ value: Int, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat(value >> 16) / 255, green: CGFloat(value >> 8 & 255) / 255,
            blue: CGFloat(value & 255) / 255, alpha: alpha)
}

func draw(_ c: CGContext) {
    let ink = color(0x0c0e20), cream = color(0xfff4d9), orange = color(0xff7241)
    let gradient = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
        colors: [color(0x0d1025), color(0x1e2345), color(0x413656),
                 color(0x9e5363), color(0xff935d), color(0xffceb0)] as CFArray,
        locations: [0, 0.45, 0.67, 0.78, 0.84, 1])!
    c.drawLinearGradient(gradient, start: .zero, end: Point(x: 0, y: height), options: [])

    // Re-seed for each representation so the stars and apartment lights stay in register.
    var state: UInt64 = 61
    func random() -> CGFloat {
        state = state &* 6364136223846793005 &+ 1
        return CGFloat(state >> 32) / CGFloat(UInt32.max)
    }
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ fill: CGColor) {
        c.setFillColor(fill)
        c.fill(CGRect(x: x, y: y, width: w, height: h))
    }
    func dot(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ fill: CGColor) {
        c.setFillColor(fill)
        c.fillEllipse(in: CGRect(x: x-r, y: y-r, width: 2*r, height: 2*r))
    }
    func polygon(_ points: [(CGFloat, CGFloat)], _ fill: CGColor) {
        c.addLines(between: points.map { Point(x: $0.0, y: $0.1) })
        c.setFillColor(fill)
        c.fillPath()
    }
    func glint(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ fill: CGColor) {
        c.move(to: Point(x: x, y: y-r))
        for (a, b) in [(0.85, 0.0), (0, 1), (-0.85, 0), (0, -1)] {
            c.addQuadCurve(to: Point(x: x + a*r, y: y + b*r), control: Point(x: x, y: y))
        }
        c.setFillColor(fill)
        c.fillPath()
    }

    // Fading, diagonal screentone at the page corners.
    for i in 0...36 {
        for j in 0...28 {
            let x = CGFloat(i * 8 + j % 2 * 4), y = CGFloat(j * 5)
            let r = 2.5 - x / 96 - y / 53
            guard r > 0.28 else { continue }
            dot(x, y, r, color(0x788ac6, 0.24))
            dot(664-x, y, r, color(0x788ac6, 0.24))
        }
    }
    for _ in 0..<155 {
        let x = random() * 664, y = random() * 242
        if abs(x-332) < 120 && y < 125 { continue }
        dot(x, y, 0.22 + random() * 0.72, color(0xffefd8, 0.12 + random() * 0.57))
    }
    glint(93, 102, 8, cream)
    glint(106, 91, 3, orange)
    glint(546, 51, 5, cream)
    glint(600, 184, 4, cream)
    glint(218, 49, 4, orange)
    polygon([(485,103), (568,73), (489,104)], color(0xffd5c3, 0.5))
    glint(486, 104, 4, cream)

    // A receding cityscape with staggered eaves and a few warm windows.
    for (depth, shade) in [color(0x9e5363), color(0x563755), color(0x2b233d), ink].enumerated() {
        let z = CGFloat(depth)
        var x: CGFloat = -14
        while x < 664 {
            let w = floor(6 + z*6 + random() * (10 + z*7))
            let y = floor(335 + z*13 - random() * (18 + z*5) - pow(abs(x-332)/332, 5)*30)
            rect(x, y, w, 400-y, shade)
            if random() < 0.65 { rect(x+w/4, y-4, w*0.49, 4, shade) }
            if random() < 0.3 { rect(x+w/3, y-15, 1, 16, shade) }
            if depth > 0 {
                rect(x, y, w, 1, color(0xffb982, 0.36))
                for a in stride(from: x+3, to: x+w-4, by: 6) {
                    for b in stride(from: y+5, to: 390, by: 8) where random() < 0.25 {
                        rect(a, b, 2 + z*0.7, 2, color(0xffb376, 0.12 + random()*0.71))
                    }
                }
            }
            x += w
        }
    }
    // Utility pole and sagging lines frame the city without crossing Finder's labels.
    for (x, y, end) in [(45.0, 212.0, 332.0), (613, 263, 459)] {
        let direction: CGFloat = x < 332 ? 1 : -1
        rect(x-3, y-9, 6, 200, ink)
        rect(x-21, y, 42, 3, ink)
        rect(x-17, y+21, 34, 3, ink)
        for n in 0...2 {
            let start = x + (CGFloat(n)-1)*15
            let top = y - 5 + CGFloat(n)*11
            rect(start-2, top, 4, 7, ink)
            c.move(to: Point(x: start-direction*94, y: top-111))
            c.addQuadCurve(to: Point(x: start, y: top), control: Point(x: start-direction*22, y: top-7))
            c.addQuadCurve(to: Point(x: end, y: 357), control: Point(x: x+direction*72, y: 345))
            c.setLineWidth(n == 0 ? 1.6 : 0.85)
            c.setStrokeColor(ink)
            c.strokePath()
        }
    }

    // A rooftop cat looking up at the shooting star.
    rect(289, 356, 91, 34, ink)
    rect(286, 355, 97, 3, ink)
    rect(287, 354, 38, 1, color(0xffad79))
    rect(344, 354, 38, 1, color(0xffad79))
    c.move(to: Point(x: 323, y: 354))
    c.addCurve(to: Point(x: 327, y: 329), control1: Point(x: 315, y: 347), control2: Point(x: 325, y: 337))
    c.addLine(to: Point(x: 325, y: 317))
    c.addLine(to: Point(x: 331, y: 321))
    c.addLine(to: Point(x: 338, y: 320))
    c.addLine(to: Point(x: 343, y: 315))
    c.addLine(to: Point(x: 344, y: 328))
    c.addLine(to: Point(x: 340, y: 333))
    c.addQuadCurve(to: Point(x: 343, y: 356), control: Point(x: 344, y: 345))
    c.addLine(to: Point(x: 323, y: 356))
    c.setFillColor(ink)
    c.fillPath()
    c.move(to: Point(x: 327, y: 352))
    c.addCurve(to: Point(x: 302, y: 342), control1: Point(x: 304, y: 353), control2: Point(x: 313, y: 340))
    c.setLineCap(.round)
    c.setLineWidth(4)
    c.setStrokeColor(ink)
    c.strokePath()

    // A brush arrow centered between the two 112 pt icons.
    let arrow: [(CGFloat, CGFloat)] = [(282,206), (350,201), (337,184), (383,209),
                                      (338,235), (350,216), (272,213), (299,210)]
    polygon(arrow.map { ($0.0, $0.1+4) }, orange)
    polygon(arrow, cream)
    polygon([(268,200), (329,197), (323,200)], orange)
    polygon([(286,221), (328,220), (334,224)], orange)
    glint(308, 188, 9, cream)
    glint(297, 181, 3.5, orange)
    logo.draw(in: CGRect(x: 234, y: 46, width: 196, height: 196 * 160 / 515.0),
              from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
}

for scale in [1, 2] {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width*scale,
        pixelsHigh: height*scale, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
        isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let graphics = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.saveGraphicsState()
    let c = graphics.cgContext
    c.translateBy(x: 0, y: CGFloat(height*scale))
    c.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: true)
    draw(c)
    NSGraphicsContext.restoreGraphicsState()
    let name = scale == 1 ? "Neko.png" : "Neko@2x.png"
    try bitmap.representation(using: .png, properties: [:])!
        .write(to: destination.appendingPathComponent(name))
}
