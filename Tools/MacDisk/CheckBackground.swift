import Foundation
import ImageIO

let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      CGImageSourceGetCount(source) == 2 else {
    fatalError("Expected a two-resolution Finder background")
}
for scale in [1, 2] {
    guard let image = CGImageSourceCreateImageAtIndex(source, scale - 1, nil),
          let info = CGImageSourceCopyPropertiesAtIndex(source, scale - 1, nil) as? [String: Any],
          image.width == 664 * scale, image.height == 390 * scale,
          info["DPIWidth"] as? Int == 72 * scale, info["DPIHeight"] as? Int == 72 * scale else {
        fatalError("Unexpected Finder background dimensions or pixel density")
    }
}
