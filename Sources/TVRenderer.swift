#if os(macOS)
import Foundation
import Darwin

private final class TVHTTP:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void) {
        completionHandler(nil)
    }
    static func read(_ request:URLRequest) async throws -> TVDocument {
        let config=URLSessionConfiguration.ephemeral
        config.urlCredentialStorage=nil
        config.httpCookieStorage=nil
        config.urlCache=nil
        config.connectionProxyDictionary=["HTTPEnable":0,"HTTPSEnable":0,"ProxyAutoConfigEnable":0]
        config.timeoutIntervalForResource=request.timeoutInterval
        let session=URLSession(configuration:config,delegate:TVHTTP(),delegateQueue:nil)
        defer {session.invalidateAndCancel()}
        let (bytes,response)=try await session.bytes(for:request)
        guard let http=response as? HTTPURLResponse,http.expectedContentLength<=131072 else{throw TVFailure.response}
        var data=Data()
        for try await byte in bytes {
            guard data.count<131072 else{throw TVFailure.response}
            data.append(byte)
        }
        let doc=try TVDocument(data)
        guard http.statusCode==200 else{throw TVFailure.transport(Int(doc.fields["errorCode"] ?? "") ?? http.statusCode)}
        return doc
    }
}

enum TVFailure:Error {case response, busy, changed, transport(Int), unsupported, timedOut}

private final class TVDocument:NSObject,XMLParserDelegate {
    var fields=[String:String]()
    var transport:String?
    private var service=[String:String]()
    private var value=""
    init(_ data:Data)throws {
        super.init()
        guard let text=String(data:data,encoding:.utf8),!text.contains("<!DOCTYPE"),!text.contains("<!ENTITY") else{throw TVFailure.response}
        let parser=XMLParser(data:data)
        parser.shouldProcessNamespaces=true
        parser.shouldResolveExternalEntities=false
        parser.externalEntityResolvingPolicy = .never
        parser.delegate=self
        guard parser.parse() else{throw TVFailure.response}
    }
    func parser(_ p:XMLParser,didStartElement name:String,namespaceURI:String?,qualifiedName:String?,attributes:[String:String]){
        value=""
        if name=="service" {service.removeAll()}
    }
    func parser(_ p:XMLParser,foundCharacters string:String){value+=string}
    func parser(_ p:XMLParser,didEndElement name:String,namespaceURI:String?,qualifiedName:String?){
        let text=value.trimmingCharacters(in:.whitespacesAndNewlines)
        if !text.isEmpty && fields[name]==nil {fields[name]=text}
        if name=="serviceType" || name=="controlURL" {service[name]=text}
        if name=="service",service["serviceType"]==TVRenderer.service {transport=service["controlURL"]}
        value=""
    }
}

struct TVRenderer:Identifiable,Sendable {
    static let service="urn:schemas-upnp-org:service:AVTransport:1"
    static let device="urn:schemas-upnp-org:device:MediaRenderer:1"
    let name:String
    let host:String
    let local:String
    let control:URL
    var id:String {control.absoluteString}

    static func sameLAN(_ host:String)->String? {
        var ip=in_addr(),head:UnsafeMutablePointer<ifaddrs>?
        guard inet_pton(AF_INET,host,&ip)==1,getifaddrs(&head)==0,let head else{return nil}
        defer {freeifaddrs(head)}
        let n=UInt32(bigEndian:ip.s_addr)
        guard n>>24==10 || n>>20==0xac1 || n>>16==0xc0a8 || n>>16==0xa9fe else{return nil}
        for entry in sequence(first:head,next:{$0.pointee.ifa_next}){
            let iface=entry.pointee
            guard let addr=iface.ifa_addr,let mask=iface.ifa_netmask,addr.pointee.sa_family==AF_INET,
                  iface.ifa_flags & UInt32(IFF_UP|IFF_LOOPBACK|IFF_POINTOPOINT)==UInt32(IFF_UP) else{continue}
            var local=UnsafeRawPointer(addr).assumingMemoryBound(to:sockaddr_in.self).pointee.sin_addr
            let bits=UnsafeRawPointer(mask).assumingMemoryBound(to:sockaddr_in.self).pointee.sin_addr.s_addr
            if local.s_addr==ip.s_addr{return nil}
            if bits != 0,local.s_addr & bits == ip.s_addr & bits,ip.s_addr & ~bits != ~bits,ip.s_addr & ~bits != 0 {
                var address=[CChar](repeating:0,count:16)
                if inet_ntop(AF_INET,&local,&address,16) != nil{return String(cString:address)}
            }
        }
        return nil
    }

    static func accepts(_ url:URL,from peer:String,port:Int?=nil)->Bool {
        guard url.scheme=="http",url.host==peer,url.user==nil,url.password==nil,url.fragment==nil,
              !url.absoluteString.contains("\\"),url.absoluteString.utf8.count<2048 else{return false}
        let value=url.port ?? 80
        return (value==80 || (1024...65535).contains(value)) && (port==nil || port==value)
    }

    private static func scan()->[URL:String] {
        let fd=socket(AF_INET,SOCK_DGRAM,IPPROTO_UDP)
        guard fd>=0 else{return [:]}
        defer {close(fd)}
        var ttl:UInt8=1
        setsockopt(fd,IPPROTO_IP,IP_MULTICAST_TTL,&ttl,1)
        var dst=sockaddr_in()
        dst.sin_len=UInt8(MemoryLayout<sockaddr_in>.size)
        dst.sin_family=sa_family_t(AF_INET);dst.sin_port=UInt16(1900).bigEndian
        inet_pton(AF_INET,"239.255.255.250",&dst.sin_addr)
        let msg="M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: \(device)\r\n\r\n"
        let size=socklen_t(dst.sin_len)
        var found=[URL:String]()
        var packet=[UInt8](repeating:0,count:8192)
        for _ in 0..<2 {
            let sent=withUnsafePointer(to:&dst){p in
                p.withMemoryRebound(to:sockaddr.self,capacity:1){sendto(fd,msg,msg.utf8.count,0,$0,size)}
            }
            if sent<0 {break}
            let end=ProcessInfo.processInfo.systemUptime+1.15
            while ProcessInfo.processInfo.systemUptime<end && found.count<12 {
                var watch=pollfd(fd:fd,events:Int16(POLLIN),revents:0)
                guard poll(&watch,1,120)>0 else{continue}
                var src=sockaddr_in(),len=size
                let count=withUnsafeMutablePointer(to:&src){p in
                    p.withMemoryRebound(to:sockaddr.self,capacity:1){recvfrom(fd,&packet,8192,MSG_DONTWAIT,$0,&len)}
                }
                guard count>0,count<8192 else{continue}
                let info=String(decoding:packet.prefix(count),as:UTF8.self)
                guard info.hasPrefix("HTTP/1.1 200 ") else{continue}
                var headers=[String:String]()
                for line in info.components(separatedBy:"\r\n") {
                    let pair=line.split(separator:":",maxSplits:1)
                    if pair.count==2 {headers[pair[0].lowercased()]=pair[1].trimmingCharacters(in:.whitespaces)}
                }
                var buf=[CChar](repeating:0,count:16)
                guard inet_ntop(AF_INET,&src.sin_addr,&buf,16) != nil,headers["st"]==device,
                      let location=headers["location"],let url=URL(string:location),
                      accepts(url,from:String(cString:buf)),let local=sameLAN(String(cString:buf)) else{continue}
                found[url]=local
            }
            if !found.isEmpty {break}
        }
        return found
    }

    static func discover() async ->[TVRenderer] {
        let found=await Task.detached(priority:.userInitiated) {scan()}.value
        guard !Task.isCancelled else{return []}
        return await withTaskGroup(of:TVRenderer?.self){ group in
            for (url,local) in found {
                group.addTask {
                    guard let host=url.host,let doc=try? await TVHTTP.read(URLRequest(url:url,timeoutInterval:3)),
                          doc.fields["deviceType"]==device,let path=doc.transport,
                          let endpoint=URL(string:path,relativeTo:url)?.absoluteURL,
                          accepts(endpoint,from:host,port:url.port ?? 80) else{return nil}
                    let name=String((doc.fields["friendlyName"] ?? host).prefix(64))
                    return TVRenderer(name:name,host:host,local:local,control:endpoint)
                }
            }
            var list=[TVRenderer]()
            for await item in group {if let item,!list.contains(where:{$0.id==item.id}) {list.append(item)}}
            return list.sorted{$0.name<$1.name}
        }
    }

    private static func escape(_ s:String)->String {
        s.replacingOccurrences(of:"&",with:"&amp;").replacingOccurrences(of:"<",with:"&lt;").replacingOccurrences(of:">",with:"&gt;")
    }
    @discardableResult
    private func call(_ action:String,_ args:[(String,String)]=[]) async throws ->[String:String] {
        guard Self.sameLAN(host)==local,Self.accepts(control,from:host) else{throw TVFailure.changed}
        let xml=args.map{"<\($0.0)>\(Self.escape($0.1))</\($0.0)>"}.joined()
        var req=URLRequest(url:control,timeoutInterval:action=="SetAVTransportURI" ? 16:5)
        req.httpMethod="POST"
        req.setValue("text/xml; charset=\"utf-8\"",forHTTPHeaderField:"Content-Type")
        req.setValue("\"\(Self.service)#\(action)\"",forHTTPHeaderField:"SOAPAction")
        req.httpBody=Data("""
        <?xml version="1.0" encoding="utf-8"?>
        <s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:\(action) xmlns:u="\(Self.service)"><InstanceID>0</InstanceID>\(xml)</u:\(action)></s:Body></s:Envelope>
        """.utf8)
        return try await TVHTTP.read(req).fields
    }

    static func clock(_ seconds:Int)->String {
        String(format:"%02d:%02d:%02d",seconds/3600,seconds/60%60,seconds%60)
    }
    static func seconds(_ value:String?)->Int? {
        guard let value else{return nil}
        let parts=value.split(separator:":",omittingEmptySubsequences:false)
        guard parts.count==3,let h=Int(parts[0]),(0...999).contains(h),let m=Int(parts[1]),(0...59).contains(m),
              let s=Double(parts[2]),s>=0,s<60 else{return nil}
        return h*3600+m*60+Int(s)
    }

    func state() async throws ->String {
        guard let value=try await call("GetTransportInfo")["CurrentTransportState"] else{throw TVFailure.response}
        return value
    }
    struct Position {let url:String;let second:Int?;let duration:Int?}
    func position() async throws ->Position {
        let data=try await call("GetPositionInfo")
        return Position(url:data["TrackURI"] ?? "",second:Self.seconds(data["RelTime"]),duration:Self.seconds(data["TrackDuration"]))
    }
    func start(_ url:String,size:Int64,duration:Int,title:String,progressive:Bool=false) async throws {
        let status=try await state()
        guard ["NO_MEDIA_PRESENT","STOPPED"].contains(status) else{throw TVFailure.busy}
        let properties=progressive ? "protocolInfo=\"http-get:*:video/mpeg:*\"" : "protocolInfo=\"http-get:*:video/mp4:*\" size=\"\(size)\""
        let metadata="""
        <DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="1" parentID="0" restricted="1"><dc:title>\(Self.escape(title))</dc:title><upnp:class>object.item.videoItem</upnp:class><res \(properties) duration="\(Self.clock(duration))">\(Self.escape(url))</res></item></DIDL-Lite>
        """
        try Task.checkCancellation()
        try await call("SetAVTransportURI",[("CurrentURI",url),("CurrentURIMetaData",metadata)])
        try Task.checkCancellation()
        try await call("Play",[("Speed","1")])
    }
    enum Action {case play,pause,stop,seek(Int)}
    func drive(_ action:Action,owner:String) async throws {
        guard try await position().url==owner else{throw TVFailure.changed}
        try Task.checkCancellation()
        switch action {
        case .play:try await call("Play",[("Speed","1")])
        case .pause:try await call("Pause")
        case .stop:try await call("Stop")
        case .seek(let seconds):try await call("Seek",[("Unit","REL_TIME"),("Target",Self.clock(seconds))])
        }
    }
}
#endif
