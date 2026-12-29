#if os(macOS)
import Foundation
import Network
import Security

// Serve a single eligible MP4 to the converter on loopback. Rebuild each
// request instead of handing any signed URL, credentials or redirects to a
// subprocess or TV. The same public-address checks apply as for downloads.
final class TVOrigin:@unchecked Sendable {
    private let queue=DispatchQueue(label:"Neko.TVOrigin",qos:.userInitiated)
    private let listener:NWListener
    private let address:NWEndpoint.Host
    private let host:String
    private let port:NWEndpoint.Port
    private let resource:String
    private let path="/"+UUID().uuidString+"/source.mp4"
    private var openCallback:CheckedContinuation<URL,Error>?
    private var clients=[ObjectIdentifier:NWConnection]()
    private var streams=[ObjectIdentifier:NWConnection]()
    private var headersPending=Set<ObjectIdentifier>()
    private var fileLength:Int64?
    private var stopped=false

    // Only immutable MP4 initialization data from the exact same source may
    // survive a seek. No disk cache or sharing between viewers or episodes.
    struct Index:Sendable {
        fileprivate var size:Int64
        fileprivate var tag:String
        fileprivate var head=Data()
        fileprivate var tail=Data()
        fileprivate var base:Int64=0
        #if CHECKS
        var prefixBytes:Int{head.count}
        var suffixBytes:Int{tail.count}
        #endif
        init(_ size:Int64,_ tag:String){self.size=size;self.tag=tag}
        // A two-byte probe and concurrent readers may overlap. Extend only
        // contiguous data, never fill a gap with bytes from a later request.
        mutating func insert(_ bytes:Data,at:Int64){
            let limit=2*1024*1024
            guard !bytes.isEmpty,at>=0,at<=size,bytes.count<=size-at else{return}
            if head.count<limit,at<=Int64(head.count) {
                let skip=head.count-Int(at)
                if skip<bytes.count {
                    head.append(bytes.dropFirst(skip).prefix(limit-head.count))
                }
            }
            guard size-at<=Int64(limit) else{return}
            let end=at+Int64(bytes.count)
            if tail.isEmpty || end<base {
                tail=bytes;base=at
            }else if at<base {
                let prefix=Int(base-at)
                tail=bytes+tail.dropFirst(bytes.count-prefix)
                base=at
            }else if at<=base+Int64(tail.count) {
                tail.append(bytes.dropFirst(tail.count-Int(at-base)))
            }
        }
    }
    private var index:Index?
    private let reused:Bool
    func snapshot()->Index? {
        queue.sync {
            guard let index,index.head.count>=65536 else{return nil}
            return index
        }
    }
    private func remember(_ bytes:Data,at:Int64){
        index?.insert(bytes,at:at)
    }

    init(_ url:URL,reusing prior:Index?=nil) async throws {
        index=prior;fileLength=prior?.size;reused=prior != nil
        guard OfflineTransfer.allowed(url,forTV:true),
              let host=url.host?.lowercased(),let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
              let port=NWEndpoint.Port(rawValue:UInt16(url.port ?? 443)),
              let address=await Task.detached(priority:.userInitiated,operation:{
                  let addresses=PublicOrigin.endpoints(host)
                  return addresses.first { if case .ipv4=$0 {return true};return false } ?? addresses.first
              }).value else{throw TVFailure.unsupported}
        self.address=address;self.host=host;self.port=port
        resource=parts.percentEncodedPath+(parts.percentEncodedQuery.map{"?"+$0} ?? "")
        guard !resource.utf8.contains(where:{$0<=32 || $0==127}) else{throw TVFailure.unsupported}
        let params=NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host:.ipv4(.loopback),port:.any)
        listener=try NWListener(using:params)
    }

    func open() async throws ->URL {
        try Task.checkCancellation()
        return try await withCheckedThrowingContinuation { done in
            queue.async { [self] in
                guard !stopped else{done.resume(throwing:CancellationError());return}
                openCallback=done
                listener.newConnectionHandler={ [weak self] client in
                    guard let self,!self.stopped,self.clients.count<6,
                          case let .hostPort(.ipv4(ip),_)=client.endpoint,ip.rawValue==IPv4Address.loopback.rawValue else{client.cancel();return}
                    self.accept(client)
                }
                listener.stateUpdateHandler={ [weak self] state in
                    guard let self else{return}
                    switch state {
                    case .ready:
                        if let port=self.listener.port,let url=URL(string:"http://127.0.0.1:\(port.rawValue)\(self.path)") {
                            self.openCallback?.resume(returning:url)
                            self.openCallback=nil
                        }
                    case .failed,.cancelled:self.shutdown()
                    default:break
                    }
                }
                listener.start(queue:queue)
                queue.asyncAfter(deadline:.now()+4){[weak self] in if self?.openCallback != nil {self?.shutdown()}}
            }
        }
    }
    func stop(){queue.async{[self] in shutdown()}}
    private func shutdown(){
        guard !stopped else{return}
        stopped=true
        openCallback?.resume(throwing:TVFailure.timedOut);openCallback=nil
        listener.cancel()
        for c in clients.values {c.cancel()}
        for c in streams.values {c.cancel()}
        clients.removeAll();streams.removeAll()
    }
    private func accept(_ client:NWConnection){
        let id=ObjectIdentifier(client)
        clients[id]=client
        client.stateUpdateHandler={ [weak self] state in
            switch state {
            case .failed,.cancelled:
                self?.headersPending.remove(id)
                self?.streams.removeValue(forKey:id)?.cancel()
                self?.clients.removeValue(forKey:id)?.cancel()
            default:break
            }
        }
        client.start(queue:queue)
        request(client,Data())
        queue.asyncAfter(deadline:.now()+8){ [weak self,weak client] in
            if self?.streams[id]==nil {client?.cancel()}
        }
    }
    private func request(_ client:NWConnection,_ previous:Data){
        client.receive(minimumIncompleteLength:1,maximumLength:8192){ [weak self] chunk,_,done,error in
            guard let self,!self.stopped,let chunk,error==nil,previous.count+chunk.count<=16384 else{client.cancel();return}
            let all=previous+chunk
            guard let marker=all.range(of:Data([13,10,13,10])) else{
                if done {client.cancel()}else{self.request(client,all)}
                return
            }
            let lines=String(decoding:all[..<marker.lowerBound],as:UTF8.self).components(separatedBy:"\r\n")
            let words=lines[0].split(separator:" ")
            let ranges=lines.filter{$0.lowercased().hasPrefix("range:")}.map{$0.dropFirst(6).trimmingCharacters(in:.whitespaces)}
            guard words.count==3,words[1]==self.path,words[0]=="GET" || words[0]=="HEAD",ranges.count<=1,
                  OfflineScheme.interval(ranges.first,size:OfflineTransfer.maximumBytes) != nil else{client.cancel();return}
            let head=words[0]=="HEAD"
            if self.cached(client,range:ranges.first,head:head){return}
            self.fetch(client,range:ranges.first,head:head)
        }
    }
    private func cached(_ client:NWConnection,range:String?,head:Bool)->Bool {
        guard let index,let part=OfflineScheme.interval(range,size:index.size) else{return false}
        let offset=part.lowerBound
        let window:Data
        if head {window=Data()}
        else if offset<Int64(index.head.count) {
            window=Data(index.head.dropFirst(Int(offset)).prefix(part.count))
        }else if !index.tail.isEmpty,offset>=index.base,offset<index.base+Int64(index.tail.count) {
            window=Data(index.tail.dropFirst(Int(offset-index.base)).prefix(part.count))
        }else{return false}
        guard head || window.count==part.count || window.count>=65536 else{return false}
        var header="HTTP/1.1 "+(range==nil ? "200 OK":"206 Partial Content")+"\r\nContent-Type: video/mp4\r\nAccept-Ranges: bytes\r\nContent-Length: \(part.count)\r\nConnection: close\r\nCache-Control: no-store\r\n"
        if range != nil {header+="Content-Range: bytes \(offset)-\(part.upperBound-1)/\(index.size)\r\n"}
        client.send(content:Data((header+"\r\n").utf8)+window,completion:.contentProcessed { [weak self] error in
            guard let self,!self.stopped,error==nil,!head,window.count<part.count else{client.cancel();return}
            let start=offset+Int64(window.count)
            let remaining="bytes=\(start)-\(part.upperBound-1)"
            if self.reused && offset==0 {
                // A demuxer opens byte zero to read the index just before
                // seeking. Don't race that seek with an abandoned origin GET.
                client.receive(minimumIncompleteLength:1,maximumLength:1){ _,_,closed,error in
                    if closed || error != nil {client.cancel()}
                }
                self.queue.asyncAfter(deadline:.now()+0.1){[weak self] in
                    guard let self,!self.stopped,self.clients[ObjectIdentifier(client)] != nil else{return}
                    self.fetch(client,range:remaining,head:false,continuation:true)
                }
            }else{self.fetch(client,range:remaining,head:false,continuation:true)}
        })
        return true
    }
    private func fetch(_ client:NWConnection,range:String?,head:Bool,continuation:Bool=false){
        let tcp=NWProtocolTCP.Options();tcp.connectionTimeout=7
        let tls=NWProtocolTLS.Options()
        sec_protocol_options_set_tls_server_name(tls.securityProtocolOptions,host)
        sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions,.TLSv12)
        sec_protocol_options_add_tls_application_protocol(tls.securityProtocolOptions,"http/1.1")
        let parameters=NWParameters(tls:tls,tcp:tcp)
        #if CHECKS
        let transport=host=="127.0.0.1" ? NWParameters(tls:nil,tcp:tcp):parameters
        #else
        let transport=parameters
        #endif
        let upstream=NWConnection(host:address,port:port,using:transport)
        let id=ObjectIdentifier(client)
        streams[id]=upstream
        headersPending.insert(id)
        queue.asyncAfter(deadline:.now()+9){[weak self,weak client] in
            if self?.headersPending.contains(id)==true {client?.cancel()}
        }
        let headers="GET \(resource) HTTP/1.1\r\nHost: \(host):\(port.rawValue)\r\nAccept-Encoding: identity\r\nRange: \(range ?? "bytes=0-")\r\nConnection: close\r\n\r\n"
        upstream.stateUpdateHandler={ [weak upstream] state in
            switch state {case .failed,.waiting:client.cancel();upstream?.cancel();default:break}
        }
        upstream.start(queue:queue)
        upstream.send(content:Data(headers.utf8),completion:.contentProcessed { [weak self] error in
            guard let self,error==nil else{client.cancel();return}
            self.response(client,upstream,range:range,head:head,buffer:Data(),continuation:continuation)
        })
    }

    private func response(_ client:NWConnection,_ upstream:NWConnection,range:String?,head:Bool,buffer:Data,continuation:Bool){
        upstream.receive(minimumIncompleteLength:1,maximumLength:65536){ [weak self] chunk,_,done,error in
            guard let self,!self.stopped,let chunk,error==nil else{client.cancel();return}
            let all=buffer+chunk
            guard let marker=all.range(of:Data([13,10,13,10])) else{
                if done || all.count>65536 {client.cancel()}else{self.response(client,upstream,range:range,head:head,buffer:all,continuation:continuation)}
                return
            }
            let rawLines=String(decoding:all[..<marker.lowerBound],as:UTF8.self).components(separatedBy:"\r\n")
            let lines=rawLines.map{$0.lowercased()}
            let tags=rawLines.filter{$0.lowercased().hasPrefix("etag:")}.map{$0.dropFirst(5).trimmingCharacters(in:.whitespaces)}
            let tag=tags.count==1 && tags[0].hasPrefix("\"") && tags[0].hasSuffix("\"") && tags[0].utf8.count<=256 ? tags[0]:""
            var values=[String:String]()
            for line in lines.dropFirst(){
                let pair=line.split(separator:":",maxSplits:1)
                guard pair.count==2 else{continue}
                let key=String(pair[0])
                if ["content-range","content-length","content-type","content-encoding"].contains(key),values[key] != nil {client.cancel();return}
                values[key]=pair[1].trimmingCharacters(in:.whitespaces)
            }
            guard lines[0].hasPrefix("http/1.1 206 ") || lines[0].hasPrefix("http/1.0 206 "),
                  values["transfer-encoding"]==nil,(values["content-encoding"] ?? "identity")=="identity",
                  let type=values["content-type"]?.components(separatedBy:";").first,
                  ["video/mp4","video/x-m4v","application/octet-stream","binary/octet-stream"].contains(type),
                  let cr=values["content-range"],let raw=cr.split(separator:"/").last,let size=Int64(raw),
                  size>16,size<=OfflineTransfer.maximumBytes,self.fileLength==nil || self.fileLength==size,
                  let interval=OfflineScheme.interval(range,size:size),let length=Int64(values["content-length"] ?? ""),
                  length==interval.count,cr=="bytes \(interval.lowerBound)-\(interval.upperBound-1)/\(size)" else{client.cancel();return}
            self.headersPending.remove(ObjectIdentifier(client))
            if let prior=self.index,tag != prior.tag {client.cancel();return}
            if self.fileLength==nil,!tag.isEmpty {self.index=Index(size,tag)}
            self.fileLength=size
            var headers="HTTP/1.1 "+(range==nil ? "200 OK":"206 Partial Content")+"\r\nContent-Type: video/mp4\r\nContent-Length: \(length)\r\nAccept-Ranges: bytes\r\nConnection: close\r\nCache-Control: no-store\r\n"
            if range != nil {headers+="Content-Range: \(cr)\r\n"}
            let body=all[marker.upperBound...]
            guard body.count<=length else{client.cancel();return}
            if !head {self.remember(Data(body),at:interval.lowerBound)}
            let data=(continuation ? Data():Data((headers+"\r\n").utf8))+(head ? Data():Data(body))
            self.forward(client,upstream,data:data,left:head ? 0:length-Int64(body.count),end:interval.upperBound)
        }
    }
    private func forward(_ client:NWConnection,_ upstream:NWConnection,data:Data,left:Int64,end:Int64){
        client.send(content:data,completion:.contentProcessed { [weak self] error in
            guard let self,!self.stopped,error==nil,left>0 else{client.cancel();return}
            upstream.receive(minimumIncompleteLength:1,maximumLength:128*1024){ [weak self] bytes,_,_,error in
                guard let self,error==nil,let bytes,!bytes.isEmpty,bytes.count<=left else{client.cancel();return}
                self.remember(bytes,at:end-left)
                self.forward(client,upstream,data:bytes,left:left-Int64(bytes.count),end:end)
            }
        })
    }
}
#endif
