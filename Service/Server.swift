import Foundation
import Darwin

// Transporte local de una sola sesión. Solo acepta operaciones por los canales del proceso padre.
@main struct NekoService {
    typealias Object = [String:Any]
    @MainActor private static func handle(_ bytes:Data) async -> Object {
        let bad:Object=["error":SecondOpinion.Failure.invalid.rawValue]
        guard let envelope = try? JSONSerialization.jsonObject(with:bytes) as? Object,
              let op=envelope["op"] as? String else {return bad}
        if op=="health", envelope.count==1 {return ["service":"NekoService","version":1]}
        if op=="reset", envelope.count==1 {
            SecondOpinion.reset()
            return ["reset":true]
        }
        guard let input=envelope["card"] as? String else {return bad}
        do {
            if op=="direct", envelope.count==2 { return ["result":try Director.handle(input)] }
            if op=="lookup", envelope.count==2 {
                guard let hit=try SecondOpinion.cached(input) else {return ["cached":false]}
                return ["result":hit]
            }
            guard op=="analyze", envelope.count==3,
                  let key=envelope["credential"] as? String,!key.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return bad}
            let p=try SecondOpinion.preview(input).provider
            try SecondOpinion.use(provider:p,key:key)
            let result=try await SecondOpinion.read(input)
            return ["result":result]
        } catch let error as SecondOpinion.Failure { return ["error":error.rawValue] }
        catch {return bad}
    }
    @MainActor static func main() async {
        guard CommandLine.arguments==[CommandLine.arguments[0],"--serve"] else {exit(64)}
        var pending=Data(), chunk=[UInt8](repeating:0,count:4096)
        while true {
            let n=Darwin.read(STDIN_FILENO,&chunk,chunk.count)
            if n<0 && errno==EINTR {continue}
            if n<=0 {break}
            pending.append(contentsOf:chunk.prefix(n))
            while let end=pending.firstIndex(of:10) {
                guard end-pending.startIndex<=49152 else {exit(65)}
                let input=Data(pending[..<end])
                pending.removeSubrange(...end)
                let output=await handle(input)
                guard var data=try? JSONSerialization.data(withJSONObject:output,options:[.sortedKeys]),
                      data.count<16384 else {exit(65)}
                data.append(10)
                do {try FileHandle.standardOutput.write(contentsOf:data)} catch {return}
            }
            if pending.count>49152 {exit(65)}
        }
        SecondOpinion.reset()
    }
}
