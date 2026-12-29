import Foundation
import AVFoundation

@main @MainActor struct Test {
    static func main() async {
        do {
            var probe=TVOrigin.Index(6_000_000,"test")
            let part=Data(repeating:8,count:65536)
            probe.insert(part.prefix(2),at:0)
            probe.insert(part,at:0)
            probe.insert(part,at:32768)
            probe.insert(part,at:110000)
            probe.insert(part,at:5_900_000)
            probe.insert(part,at:5_880_000)
            guard probe.prefixBytes==98304,probe.suffixBytes==85536 else{throw TVFailure.response}
            let input=URL(fileURLWithPath:CommandLine.arguments[1])
            let duration=try await OfflineTransfer.validateFile(input)
            let remote=URL(string:"http://127.0.0.1:"+CommandLine.arguments[2]+"/episode.mp4")!
            for (url,offset) in [(input,0),(remote,0),(remote,Int(duration/2))] {
                let encoder=TVEncoder(folder:input.deletingLastPathComponent(),offset:offset)
                defer {encoder.stop()}
                let time=Date()
                try await encoder.start(source:url,expected:duration)
                let bytes=try encoder.output.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0
                guard !encoder.failed,bytes>0 else{throw TVFailure.response}
                let reader=try FileHandle(forReadingFrom:encoder.output)
                let sample=try reader.read(upToCount:188*10) ?? Data()
                try reader.close()
                guard sample.count==188*10,stride(from:0,to:sample.count,by:188).allSatisfy({sample[$0]==0x47}) else{throw TVFailure.response}
                if offset==0 && !url.isFileURL {
                    let next=TVEncoder(folder:input.deletingLastPathComponent(),offset:16)
                    defer {next.stop()}
                    try await next.start(source:remote,expected:duration,reusing:encoder)
                    encoder.stop()
                    for _ in 0..<140 where !next.complete {try await Task.sleep(for:.milliseconds(100))}
                    let last=await next.timeline.update(next.output)
                    guard !next.failed,next.complete,last>=Int(duration)-19 else{throw TVFailure.response}
                    print("Independent seek continued after previous converter exited",last)
                }
                if offset==0 && url.isFileURL {
                    for _ in 0..<140 where !encoder.complete {try await Task.sleep(for:.milliseconds(100))}
                    let end=await encoder.timeline.update(encoder.output)
                    guard !encoder.failed,end>=Int(duration)-3,
                          let frame=await encoder.timeline.point(at:10),frame.byte>0,frame.byte%188==0,
                          (9...10).contains(frame.second),await encoder.timeline.point(at:Int(duration)+30)==nil else{throw TVFailure.response}
                    print("Indexed",end,"seconds. Seek",frame.second,frame.byte)
                }
                print("Ready",url.isFileURL ? "file":"range",offset,Date().timeIntervalSince(time),"seconds; bytes",bytes,"still encoding",!encoder.complete)
            }
        } catch {print("Failed",error.localizedDescription);exit(1)}
    }
}
