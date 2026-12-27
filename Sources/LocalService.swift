#if !NEKO_SERVICE && !OPINION_TESTS && !CHECKS
import Foundation
import Darwin

@MainActor enum LocalService {
    typealias Failure = SecondOpinion.Failure
    private final class Worker {
        let process=Process()
        let input=Pipe(),output=Pipe()
        init() throws {
            let path=Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/NekoService")
            guard FileManager.default.isExecutableFile(atPath:path.path) else {throw Failure.service}
            process.executableURL=path
            process.arguments=["--serve"]
            process.environment=[:]
            process.standardInput=input
            process.standardOutput=output
            process.standardError=FileHandle.nullDevice
            _=fcntl(input.fileHandleForWriting.fileDescriptor,F_SETNOSIGPIPE,1)
            try process.run()
        }
        func stop(){
            if process.isRunning {process.terminate()}
        }
    }
    private static var worker:Worker?
    static func reset(){
        worker?.stop()
        worker=nil
        request=nil
    }
    // Una operación a la vez. El propietario de la sesión se ocupa de las cancelaciones.
    private static var request: UUID?
    static func analyze(_ card:String,key:String) async throws -> String {
        try await send(card,key:key)
    }
    static func direct(_ input:String) async throws -> String {
        try await send(input,key:nil)
    }
    private static func send(_ card:String,key:String?) async throws -> String {
        guard request==nil else {throw Failure.busy}
        let id=UUID()
        request=id
        defer {if request==id {request=nil}}
        guard !Task.isCancelled else {throw Failure.cancelled}
        let instance:Worker
        if let current=worker,current.process.isRunning {instance=current}
        else {
            do {instance=try Worker()} catch {throw Failure.service}
            worker=instance
        }
        let input=instance.input.fileHandleForWriting,output=instance.output.fileHandleForReading
        var envelope=["op":key==nil ? "direct":"analyze","card":card]
        envelope["credential"]=key
        let payload=try JSONSerialization.data(withJSONObject:envelope)
        guard payload.count<=49152 else {throw Failure.invalid}
        let response:Data
        do {
            response=try await Task.detached(priority:.userInitiated) {
                try input.write(contentsOf:payload+Data([10]))
                var out=Data()
                let deadline=ProcessInfo.processInfo.systemUptime+(key==nil ? 2:36)
                while out.count<16384 {
                    let remaining=deadline-ProcessInfo.processInfo.systemUptime
                    guard remaining>0 else {throw Failure.service}
                    var fd=pollfd(fd:output.fileDescriptor,events:Int16(POLLIN),revents:0)
                    let n=poll(&fd,1,Int32(remaining*1000))
                    if n<0&&errno==EINTR {continue}
                    guard n>0,fd.revents&Int16(POLLIN) != 0 else {throw Failure.service}
                    var buf=[UInt8](repeating:0,count:4096)
                    let received=Darwin.read(fd.fd,&buf,buf.count)
                    if received<0&&errno==EINTR {continue}
                    guard received>0 else {throw Failure.service}
                    out.append(contentsOf:buf.prefix(received))
                    if out.last==10&&out.count<=16384 {return out}
                }
                throw Failure.service
            }.value
        } catch {
            if worker === instance {reset()}
            throw Failure.service
        }
        guard worker === instance,!Task.isCancelled else {throw Failure.cancelled}
        guard let reply=try? JSONSerialization.jsonObject(with:response) as? [String:String] else {throw Failure.service}
        if let message=reply["error"] {throw Failure(rawValue:message) ?? Failure.service}
        guard let note=reply["result"],!(key.map{note.contains($0)} ?? false) else {throw Failure.service}
        return note
    }
}
#endif
