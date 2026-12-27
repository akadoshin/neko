import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import CoreGraphics

// Run from the repository root. The desktop handoff goes to the public guide, never to a custom URL scheme.
let context = CIContext()
for (locale, suffix) in [("es",""),("en","en/")] {
    let address = "https://neko.akadoshingames.co/\(suffix)?setup=source#iphone"
    let code = CIFilter.qrCodeGenerator()
    code.message = Data(address.utf8)
    code.correctionLevel = "Q"
    let grid = code.outputImage!
    let bounds = grid.extent.insetBy(dx:-4,dy:-4)
    let pixels = grid.composited(over: CIImage(color:.white))
        .cropped(to:bounds).transformed(by:.init(scaleX:10,y:10))
    let path = URL(fileURLWithPath:"Web/assets/setup-\(locale).png")
    try context.writePNGRepresentation(of:pixels,to:path,format:.RGBA8,colorSpace:CGColorSpaceCreateDeviceRGB())
    let detector = CIDetector(ofType:CIDetectorTypeQRCode,context:context,options:nil)!
    let result = detector.features(in:CIImage(contentsOf:path)!).compactMap{($0 as? CIQRCodeFeature)?.messageString}
    precondition(result == [address])
    print("Verified \(locale) QR → \(address)")
}
