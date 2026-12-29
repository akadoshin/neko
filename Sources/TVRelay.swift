#if os(macOS)
import Foundation
import Network
import Darwin

// One listener, one unguessable URL and one selected peer. No directory or
// upstream URL is reachable. Socket state belongs to the serial queue.
final class TVRelay:@unchecked Sendable {
    private let queue=DispatchQueue(label:"Neko.TVRelay",qos:.userInitiated)
    private let listener:NWListener
    private let host:IPv4Address
    private let local:String
    private let path:String
    typealias Page = @Sendable (String) async -> (String,Data)?
    private let page:Page?
    private let browserOutput:Bool
    private let progressive:Bool
    private let fd:Int32
    private let start:Int64
    let size:Int64
    private var connections=[ObjectIdentifier:NWConnection]()
    private var callback:CheckedContinuation<String,Error>?
    private var stopped=false,finished=false
    private var pending=Set<ObjectIdentifier>()

    init(file:URL,receiver:TVRenderer,progressive:Bool=false,start:Int64=0,page:Page?=nil)throws {
        self.page=page
        browserOutput=progressive && file.pathExtension=="mp4"
        self.start=start
        self.progressive=progressive
        path="/"+UUID().uuidString+"/video."+(progressive && !browserOutput ? "ts":"mp4")
        guard let remote=IPv4Address(receiver.host),let address=IPv4Address(receiver.local),
              file.isFileURL else {throw TVFailure.changed}
        var allowed=TVRenderer.sameLAN(receiver.host)==receiver.local
        #if CHECKS
        if receiver.host=="127.0.0.1",receiver.local==receiver.host {allowed=true}
        #endif
        guard allowed else{throw TVFailure.changed}
        let params=NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host:.ipv4(address),port:.any)
        listener=try NWListener(using:params)
        local=receiver.local
        host=remote
        let source=Darwin.open(file.path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK)
        var attrs=stat()
        guard source>=0 else{throw TVFailure.unsupported}
        guard fstat(source,&attrs)==0,(attrs.st_mode & S_IFMT)==S_IFREG,start>=0,start<attrs.st_size,start%188==0,progressive || start==0 else{
            close(source);throw TVFailure.unsupported
        }
        fd=source;size=attrs.st_size
    }
    deinit {listener.cancel();for c in connections.values{c.cancel()};close(fd)}

    func open() async throws ->String {
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { done in
                queue.async { [self] in
                    guard !stopped,callback==nil else{done.resume(throwing:TVFailure.changed);return}
                    callback=done
                    listener.newConnectionHandler={ [weak self] c in
                        guard let self, !self.stopped,self.connections.count<6,
                              case let .hostPort(.ipv4(peer),_)=c.endpoint,peer.rawValue==self.host.rawValue else{c.cancel();return}
                        self.accept(c)
                    }
                    listener.stateUpdateHandler={ [weak self] state in
                        guard let self else{return}
                        switch state {
                        case .ready:
                            if let port=self.listener.port {
                                self.callback?.resume(returning:"http://\(self.local):\(port.rawValue)\(self.path)")
                                self.callback=nil
                            }
                        case .failed,.cancelled:self.shutdown()
                        default:break
                        }
                    }
                    listener.start(queue:queue)
                    queue.asyncAfter(deadline:.now()+5){ [weak self] in
                        if self?.callback != nil {self?.shutdown()}
                    }
                }
            }
        } onCancel:{self.stop()}
    }

    // The receiver reads directly from the already-open descriptor. Never
    // take a file path from the network or block the main actor on disk I/O.
    func fragment(at offset:Int64) async ->(String,Data)? {
        await withCheckedContinuation { done in
            queue.async { [self] in
                var attrs=stat()
                guard !stopped,page==nil,(!progressive || browserOutput),start==0,
                      offset>=0,fstat(fd,&attrs)==0,offset<=attrs.st_size else{done.resume(returning:nil);return}
                let count=Int(min(512*1024,attrs.st_size-offset))
                guard count>0 else {
                    done.resume(returning:(finished || !progressive ? "application/x-neko-end":"application/x-neko-wait",Data()))
                    return
                }
                var bytes=Data(count:count)
                let n=bytes.withUnsafeMutableBytes{pread(fd,$0.baseAddress,count,offset)}
                guard n>0 else{done.resume(returning:nil);return}
                bytes.count=n
                done.resume(returning:("application/octet-stream",bytes))
            }
        }
    }
    func finish(){queue.async { [self] in finished=true }}
    func stop(){queue.async { [self] in shutdown() }}
    private func shutdown(){
        guard !stopped else{return}
        stopped=true
        listener.cancel()
        for c in connections.values {c.cancel()}
        connections.removeAll();pending.removeAll()
        callback?.resume(throwing:TVFailure.changed)
        callback=nil
    }
    private func accept(_ c:NWConnection){
        let id=ObjectIdentifier(c)
        connections[id]=c;pending.insert(id)
        c.stateUpdateHandler={ [weak self,weak c] state in
            switch state {
            case .failed,.cancelled:c?.cancel();self?.connections[id]=nil;self?.pending.remove(id)
            default:break
            }
        }
        c.start(queue:queue)
        read(c,Data())
        queue.asyncAfter(deadline:.now()+10){ [weak c,weak self] in
            if self?.pending.contains(id)==true {c?.cancel()}
        }
    }
    private func read(_ c:NWConnection,_ buffer:Data){
        c.receive(minimumIncompleteLength:1,maximumLength:8192){ [weak self] part,_,end,error in
            guard let self,!self.stopped,error==nil,let part,buffer.count+part.count<=16384 else{c.cancel();return}
            let input=buffer+part
            if let end=input.range(of:Data([13,10,13,10])) {
                self.respond(c,String(decoding:input[..<end.lowerBound],as:UTF8.self))
            }else if !end {self.read(c,input)} else{c.cancel()}
        }
    }
    private func respond(_ c:NWConnection,_ request:String){
        pending.remove(ObjectIdentifier(c))
        let lines=request.components(separatedBy:"\r\n")
        let first=lines[0].split(separator:" ")
        if let page {
            guard first.count==3,first[0]=="GET",let port=listener.port?.rawValue else{c.cancel();return}
            let address="\(local):\(port)"
            let fields=lines.dropFirst().compactMap { line -> (String,String)? in
                let kv=line.split(separator:":",maxSplits:1)
                guard kv.count==2 else{return nil}
                return (kv[0].lowercased(),kv[1].trimmingCharacters(in:.whitespaces))
            }
            guard fields.filter({$0.0=="host"}).map({$0.1})==[address],
                  !fields.contains(where:{($0.0=="origin" && $0.1 != "http://"+address) ||
                       ($0.0=="sec-fetch-site" && !["same-origin","none"].contains($0.1))}) else{c.cancel();return}
            let url=String(first[1]),ip=local
            Task {
                guard let (mime,bytes)=await page(url) else{c.cancel();return}
                let policy="default-src 'none'; connect-src 'self'; img-src 'self' data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src blob: http://\(ip):*; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
                let headers=["HTTP/1.1 200 OK","Content-Type: "+mime,"Content-Length: \(bytes.count)",
                             "Content-Security-Policy: "+policy,"Cache-Control: no-store","X-Content-Type-Options: nosniff",
                             "Referrer-Policy: no-referrer","Connection: close"]
                let head=Data((headers.joined(separator:"\r\n")+"\r\n\r\n").utf8)
                c.send(content:head+bytes,completion:.contentProcessed { _ in c.cancel() })
            }
            return
        }
        guard first.count==3,first[1]==path,first[0]=="GET" || first[0]=="HEAD",
              ["HTTP/1.0","HTTP/1.1"].contains(String(first[2])) else{c.cancel();return}
        if progressive {
            let headers=browserOutput ? ["HTTP/1.1 200 OK","Content-Type: video/mp4","Cache-Control: no-store","Connection: close","Accept-Ranges: none"]:
                         ["HTTP/1.1 200 OK","Content-Type: video/mpeg","Connection: close","Cache-Control: no-store",
                         "transferMode.dlna.org: Streaming","contentFeatures.dlna.org: DLNA.ORG_OP=00;DLNA.ORG_CI=1;DLNA.ORG_FLAGS=01700000000000000000000000000000"]
            let head=Data((headers.joined(separator:"\r\n")+"\r\n\r\n").utf8)
            c.send(content:head,completion:.contentProcessed { [weak self] err in
                guard err==nil,let self,first[0]=="GET" else{c.cancel();return}
                self.pump(c,self.start..<Int64.max)
            })
            return
        }
        let ranges=lines.dropFirst().compactMap{line->String? in
            guard line.lowercased().hasPrefix("range:") else{return nil}
            return line.dropFirst(6).trimmingCharacters(in:.whitespaces)
        }
        let interval=ranges.count>1 ? nil:OfflineScheme.interval(ranges.first,size:size)
        let status=interval==nil ? "416 Range Not Satisfiable":ranges.isEmpty ? "200 OK":"206 Partial Content"
        var headers=["HTTP/1.1 "+status,"Content-Type: video/mp4","Connection: close","Accept-Ranges: bytes",
                     "Content-Length: \(interval?.count ?? 0)","Cache-Control: no-store","transferMode.dlna.org: Streaming",
                     "contentFeatures.dlna.org: DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000"]
        if let interval,!ranges.isEmpty {
            headers.append("Content-Range: bytes \(interval.lowerBound)-\(interval.upperBound-1)/\(size)")
        }else if interval==nil {headers.append("Content-Range: bytes */\(size)")}
        let head=Data((headers.joined(separator:"\r\n")+"\r\n\r\n").utf8)
        c.send(content:head,completion:.contentProcessed { [weak self] err in
            guard err==nil,let self,first[0]=="GET",let interval else{c.cancel();return}
            self.pump(c,interval)
        })
    }
    private func pump(_ c:NWConnection,_ interval:Range<Int64>,idle:Int=0){
        guard !stopped,!interval.isEmpty else{c.cancel();return}
        let length=min(128*1024,interval.count)
        var bytes=Data(count:length)
        let count=bytes.withUnsafeMutableBytes {pread(fd,$0.baseAddress,length,interval.lowerBound)}
        if progressive,!finished,count==0,idle<600,connections[ObjectIdentifier(c)] != nil {
            queue.asyncAfter(deadline:.now()+0.1){ [weak self] in self?.pump(c,interval,idle:idle+1) }
            return
        }
        guard count>0 else{c.cancel();return}
        if count<length {bytes.count=count}
        c.send(content:bytes,completion:.contentProcessed { [weak self] err in
            guard err==nil,let self else{c.cancel();return}
            self.pump(c,(interval.lowerBound+Int64(count))..<interval.upperBound)
        })
    }
}
#endif
