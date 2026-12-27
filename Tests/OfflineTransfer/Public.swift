import Foundation
import AVFoundation

// Prueba opcional con el vídeo de descarga de la página de MDN sobre <video>.
@main struct PublicDownload {
    @MainActor static func main() async throws {
        let source=URL(string:"https://developer.mozilla.org/shared-assets/videos/flower.mp4")!
        let root=FileManager.default.temporaryDirectory.appendingPathComponent("neko-mdn-"+UUID().uuidString)
        defer {try? FileManager.default.removeItem(at:root)}
        let shelf=try OfflineShelf(root:root,profile:"main")
        guard let clip=OfflineClip.own(source,title:"Vídeo de ejemplo de MDN") else{exit(1)}
        shelf.enqueue(clip,url:source)
        for _ in 0..<600 {
            if let first=shelf.jobs.first {
                if case .failed(let problem)=first.state {print(problem);exit(2)}
                try await Task.sleep(for:.milliseconds(100))
            } else {break}
        }
        guard let (item,file)=shelf.available(clip.id),item.bytes>0,item.duration>0 else {exit(3)}
        print("OK HTTPS · \(item.bytes) bytes · \(item.duration) s")
        shelf.shutdown()
        let restored=try OfflineShelf(root:root,profile:"main")
        guard restored.available(clip.id)?.1==file else {exit(4)}
        let asset=AVURLAsset(url:file)
        let generator=AVAssetImageGenerator(asset:asset)
        let frame=try await generator.image(at:CMTime(seconds:item.duration/2,preferredTimescale:600))
        print("OK Reabrir y decodificar · \(frame.image.width) × \(frame.image.height)")
    }
}
