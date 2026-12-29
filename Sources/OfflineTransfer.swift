import AVFoundation
import Foundation
import Network
import Security

private enum TransferFailure: LocalizedError {
    case address, http, connection, timeout, file, space, size, format, interrupted, protectedMedia
    var errorDescription:String? {
        switch self {
        case .address:return NekoLanguage.text("Use a direct HTTPS link to a video on a public server.")
        case .http:return NekoLanguage.text("The server didn't provide a direct file. Try another copy.")
        case .connection:return NekoLanguage.text("Couldn't connect to the video server.")
        case .timeout:return NekoLanguage.text("Server response timed out. Try again.")
        case .file:return NekoLanguage.text("Couldn't save the file. Check the downloads folder.")
        case .space:return NekoLanguage.text("Not enough free space. Neko keeps 512 MiB in reserve.")
        case .size:return NekoLanguage.text("This video exceeds the 8 GiB file limit.")
        case .format:return NekoLanguage.text("Choose a playable MP4, M4V or MOV file.")
        case .interrupted:return NekoLanguage.text("Download incomplete. Try again.")
        case .protectedMedia:return NekoLanguage.text("This video requires a playback license.")
        }
    }
}

@MainActor final class OfflineTransfer {
    nonisolated static let maximumBytes:Int64 = 8 << 30
    nonisolated static let reserveBytes:Int64 = 512 << 20
    private(set) var duration:Double=0
    var progress:((Int64,Int64?)->Void)?
    var finished:((Result<URL,Error>)->Void)?
    private var worker:FileReceiver?
    private var paused=false
    private var pending:Result<Double,Error>?
    private var identity=UUID()

    // Recover only temporary files created by this engine. The exclusive lock
    // protects downloads still open in another instance of Neko.
    nonisolated static func cleanOrphans(in dir:URL){
        let files=(try? FileManager.default.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil)) ?? []
        let cutoff=time(nil)-86400
        for f in files where f.lastPathComponent.hasPrefix(".neko-") && ["mp4","m4v","mov"].contains(f.pathExtension.lowercased()){
            let name=f.deletingPathExtension().lastPathComponent.dropFirst(6)
            guard name.count==36,UUID(uuidString:String(name)) != nil else{continue}
            let fd=open(f.path,O_RDONLY|O_NOFOLLOW|O_EXLOCK|O_NONBLOCK|O_CLOEXEC)
            guard fd>=0 else{continue}
            defer {close(fd)}
            var info=stat()
            if fstat(fd,&info)==0,info.st_mode & S_IFMT == S_IFREG,info.st_uid==geteuid(),info.st_nlink==1,
               info.st_mtimespec.tv_sec<cutoff {unlink(f.path)}
        }
    }

    nonisolated static func allowed(_ url:URL, forTV:Bool=false)->Bool {
        guard url.absoluteString.utf8.count<=8192,
              let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
              let host=parts.percentEncodedHost?.lowercased(),host.utf8.count<=253,
              parts.user==nil,parts.password==nil,parts.fragment==nil,url.baseURL==nil,
              parts.percentEncodedPath.count>1,!url.absoluteString.contains("\\"),
              let route=(parts.percentEncodedPath+(parts.percentEncodedQuery.map{"?"+$0} ?? "")).removingPercentEncoding,
              route.range(of:#"\.(?:m3u8?|mpd|m4s|ts|ism|html?)(?:$|[/?&;])|[?&](?:type|format|protocol)=(?:hls|dash)(?:$|&)"#,
                          options:[.regularExpression,.caseInsensitive])==nil
        else{return false}
        #if CHECKS
        if host=="127.0.0.1",parts.scheme=="http",let port=parts.port,(1024...65535).contains(port){return true}
        #endif
        // MP4Upload serves media from its TLS edge on a separate port.
        let edge=forTV && parts.port==183 && host.hasSuffix(".mp4upload.com") && parts.path.lowercased().hasSuffix(".mp4")
        guard parts.scheme?.lowercased()=="https",parts.port==nil || parts.port==443 || edge else{return false}
        let labels=host.split(separator:".",omittingEmptySubsequences:false)
        let reserved:Set<String>=["localhost","local","localdomain","home","corp","lan","internal","onion","test","example","invalid","arpa","alt","intranet"]
        guard labels.count>=2,let suffix=labels.last,suffix.count>1,suffix.first?.isLetter==true,
              !reserved.contains(String(suffix)) else{return false}
        return labels.allSatisfy { part in
            !part.isEmpty && part.count<=63 && part.first != "-" && part.last != "-" &&
            part.allSatisfy{$0.isASCII && ($0.isLetter || $0.isNumber || $0=="-")}
        }
    }

    nonisolated static func validateFile(_ url:URL) async throws -> Double {
        do {
            guard url.isFileURL,["mp4","mov","m4v"].contains(url.pathExtension.lowercased()),
                  let attributes=try? url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
                  attributes.isRegularFile==true,attributes.isSymbolicLink==false,let size=attributes.fileSize,size>=16
            else{throw TransferFailure.format}
            guard size<=maximumBytes else{throw TransferFailure.size}
            try checkContainer(url,bytes:UInt64(size))
            var options:[String:Any]=[AVURLAssetReferenceRestrictionsKey:NSNumber(value:AVAssetReferenceRestrictions.forbidAll.rawValue)]
            #if os(macOS)
            options[AVURLAssetShouldSupportAliasDataReferencesKey]=false
            #endif
            let asset=AVURLAsset(url:url,options:options)
            guard try await !asset.load(.hasProtectedContent) else{throw TransferFailure.protectedMedia}
            guard try await asset.load(.isPlayable),let track=try await asset.loadTracks(withMediaType:.video).first,
                  try await track.load(.isDecodable) else{throw TransferFailure.format}
            let duration=try await asset.load(.duration).seconds
            guard duration.isFinite,duration>0 else{throw TransferFailure.format}
            try Task.checkCancellation()
            // Verify that the container includes samples the Mac can decode.
            let probe=AVAssetImageGenerator(asset:asset)
            probe.maximumSize=CGSize(width:64,height:64)
            _ = try await probe.image(at:.zero)
            return duration
        } catch let reason as TransferFailure {throw reason}
        catch {throw TransferFailure.format}
    }

    private nonisolated static func checkContainer(_ url:URL,bytes:UInt64)throws {
        let input=try FileHandle(forReadingFrom:url)
        defer {try? input.close()}
        var offset:UInt64=0,boxes=0,media=false,metadata=false
        while offset<bytes {
            try Task.checkCancellation()
            guard boxes<65_536 else{throw TransferFailure.format}
            try input.seek(toOffset:offset)
            guard let header=try input.read(upToCount:16),header.count>=8 else{throw TransferFailure.format}
            let name=String(decoding:header[4..<8],as:UTF8.self)
            guard offset != 0 || ["ftyp","moov","mdat","free","wide","skip"].contains(name) else{throw TransferFailure.format}
            var length=header.prefix(4).reduce(UInt64(0)){$0 << 8 | UInt64($1)}
            if length==1 {
                guard header.count==16 else{throw TransferFailure.format}
                length=header[8...].reduce(UInt64(0)){$0 << 8 | UInt64($1)}
                guard length>=16 else{throw TransferFailure.format}
            }else if length==0 {length=bytes-offset}
            guard length>=8,length<=bytes-offset else{throw TransferFailure.interrupted}
            if name=="mdat" && length>8 {media=true}
            if name=="moov" {metadata=true}
            offset+=length
            boxes+=1
        }
        guard metadata,media else{throw TransferFailure.format}
    }

    func start(_ url:URL,to destination:URL,forTV:Bool=false) {
        cancel()
        duration=0
        let token=identity
        let job=FileReceiver(destination:destination)
        worker=job
        job.update={ [weak self] count,total in
            DispatchQueue.main.async {
                guard let self,self.identity==token,!self.paused else{return}
                self.progress?(count,total)
            }
        }
        job.completion={ [weak self] result in
            DispatchQueue.main.async {
                guard let self,self.identity==token else{return}
                if self.paused {self.pending=result}
                else {self.finish(result)}
            }
        }
        job.start(url,forTV:forTV)
    }
    private func finish(_ result:Result<Double,Error>) {
        guard let job=worker else{return}
        let outcome:Result<URL,Error>
        switch result {
        case .failure(let reason):outcome = .failure(reason)
        case .success(let seconds):
            do {
                try FileManager.default.moveItem(at:job.temporary,to:job.destination)
                duration=seconds
                outcome = .success(job.destination)
            }catch{outcome = .failure(TransferFailure.file)}
        }
        cancel()
        finished?(outcome)
    }
    func pause(){
        guard !paused,let worker else{return}
        paused=true
        worker.pause()
    }
    func resume(){
        guard paused,let worker else{return}
        paused=false
        if let pending {finish(pending)} else {worker.resume()}
    }
    func cancel(){
        identity=UUID()
        paused=false
        pending=nil
        worker?.stop()
        worker=nil
    }
    deinit {worker?.stop()}
}

// Resolve off the main actor. Connect the socket to the verified public
// address and let TLS validate the original hostname.
enum PublicOrigin {
    static func endpoints(_ name:String)->[NWEndpoint.Host] {
        #if CHECKS
        if name=="127.0.0.1" {return [.ipv4(.loopback)]}
        #endif
        var hints=addrinfo()
        hints.ai_family=AF_UNSPEC
        hints.ai_socktype=SOCK_STREAM
        hints.ai_protocol=IPPROTO_TCP
        var head:UnsafeMutablePointer<addrinfo>?
        guard getaddrinfo(name+".",nil,&hints,&head)==0,let head else{return []}
        defer {freeaddrinfo(head)}
        var hosts=[NWEndpoint.Host]()
        for line in sequence(first:head,next:{$0.pointee.ai_next}){
            guard let socket=line.pointee.ai_addr else{continue}
            switch line.pointee.ai_family {
            case AF_INET:
                var data=UnsafeRawPointer(socket).assumingMemoryBound(to:sockaddr_in.self).pointee.sin_addr
                let b=Data(bytes:&data,count:4)
                guard let address=IPv4Address(b),isPublicV4(b) else{return []}
                hosts.append(.ipv4(address))
            case AF_INET6:
                var data=UnsafeRawPointer(socket).assumingMemoryBound(to:sockaddr_in6.self).pointee.sin6_addr
                let b=Data(bytes:&data,count:16)
                guard let address=IPv6Address(b),isPublicV6(b) else{return []}
                hosts.append(.ipv6(address))
            default:return []
            }
        }
        return hosts
    }
    static func isPublicV4(_ b:Data)->Bool {
        guard b.count==4 else{return false}
        switch b[0] {
        case 0,10,127,224...255:return false
        case 100:return !(64...127).contains(b[1])
        case 169:return b[1] != 254
        case 172:return !(16...31).contains(b[1])
        case 192:return b[1] != 168 && !(b[1]==0 && (b[2]==0 || b[2]==2)) && !(b[1]==88 && b[2]==99)
        case 198:return b[1] != 18 && b[1] != 19 && !(b[1]==51 && b[2]==100)
        case 203:return !(b[1]==0 && b[2]==113)
        default:return true
        }
    }
    static func isPublicV6(_ b:Data)->Bool {
        guard b.count==16,b[0] & 0xe0 == 0x20 else{return false}
        if b[0]==0x20 && b[1]==1 && (b[2]<2 || (b[2]==0x0d && b[3]==0xb8)){return false}
        if b[0]==0x20 && b[1]==2 {return false}
        return !(b[0]==0x3f && b[1]==0xff && b[2] & 0xf0 == 0)
    }
}

// Track one response and one file. Keep network reads and file writes off
// the UI thread. Pausing stops demand on the TCP connection.
private final class FileReceiver:@unchecked Sendable {
    let destination:URL
    let temporary:URL
    var update:((Int64,Int64?)->Void)?
    var completion:((Result<Double,Error>)->Void)?
    private let io=DispatchQueue(label:"neko.archivos",qos:.utility)
    private var connection:NWConnection?
    private var deadline:DispatchSourceTimer?
    private var validation:Task<Void,Never>?
    private var file:FileHandle?
    private var created=false,stopped=false,paused=false
    private var deferred:(()->Void)?
    private var header=Data()
    private var total:Int64?
    private var count:Int64=0,lastSpaceCheck:Int64=0
    private var lastProgress:TimeInterval=0

    init(destination:URL){
        self.destination=destination
        temporary=destination.deletingLastPathComponent().appendingPathComponent(".neko-\(UUID().uuidString).\(destination.pathExtension)")
    }
    func start(_ url:URL,forTV:Bool){
        io.async { [self] in
            guard OfflineTransfer.allowed(url,forTV:forTV),let host=url.host?.lowercased(),
                  let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
                  let port=NWEndpoint.Port(rawValue:UInt16(url.port ?? 443)) else{end(.address);return}
            guard destination.isFileURL,["mp4","mov","m4v"].contains(destination.pathExtension.lowercased()),
                  !FileManager.default.fileExists(atPath:destination.path) else {end(.file);return}
            OfflineTransfer.cleanOrphans(in:destination.deletingLastPathComponent())
            let path=parts.percentEncodedPath+(parts.percentEncodedQuery.map{"?"+$0} ?? "")
            guard !path.utf8.contains(where:{$0<=32 || $0==127}) else{end(.address);return}
            let request="GET \(path) HTTP/1.1\r\nHost: \(host)\(url.port.map{":\($0)"} ?? "")\r\nAccept: video/mp4, video/quicktime, video/x-m4v, application/octet-stream\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n"
            let timer=DispatchSource.makeTimerSource(queue:io)
            timer.setEventHandler { [weak self] in self?.end(.timeout) }
            deadline=timer
            arm()
            timer.resume()
            DispatchQueue.global(qos:.utility).async { [weak self] in
                let addresses=PublicOrigin.endpoints(host)
                self?.io.async { [weak self] in
                    guard let self,!self.stopped else{return}
                    guard !addresses.isEmpty else {self.end(.address);return}
                    self.connect(addresses,host:host,port:port,request:Data(request.utf8))
                }
            }
        }
    }
    private func arm(){
        deadline?.schedule(deadline:paused ? .distantFuture:.now()+35)
    }
    private func connect(_ addresses:[NWEndpoint.Host],host:String,port:NWEndpoint.Port,request:Data){
        guard let address=addresses.first else{end(.connection);return}
        let tcp=NWProtocolTCP.Options()
        tcp.connectionTimeout=8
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
        let stream=NWConnection(host:address,port:port,using:transport)
        connection=stream
        stream.stateUpdateHandler={ [weak self,weak stream] state in
            guard let self,let stream,!self.stopped,self.connection===stream else{return}
            switch state {
            case .ready:
                stream.stateUpdateHandler=nil
                self.arm()
                stream.send(content:request,completion:.contentProcessed { [weak self] error in
                    guard let self,!self.stopped else{return}
                    if error != nil {self.end(.connection)}
                    else {self.read()}
                })
            case .failed,.waiting:
                stream.stateUpdateHandler=nil
                stream.cancel()
                self.connect(Array(addresses.dropFirst()),host:host,port:port,request:request)
            default:break
            }
        }
        stream.start(queue:io)
    }
    func pause(){io.async { [self] in paused=true;arm() }}
    func resume(){
        io.async { [self] in
            guard paused,!stopped else{return}
            paused=false
            arm()
            let action=deferred
            deferred=nil
            action?()
        }
    }
    func stop(){io.async { [self] in end(nil) }}
    private func closeStream(){
        connection?.stateUpdateHandler=nil
        connection?.cancel()
        connection=nil
        try? file?.close()
        file=nil
    }
    private func end(_ problem:TransferFailure?){
        stopped=true
        deferred=nil
        deadline?.cancel()
        deadline=nil
        validation?.cancel()
        validation=nil
        closeStream()
        if created {try? FileManager.default.removeItem(at:temporary);created=false}
        if let problem {completion?(.failure(problem))}
        completion=nil
        update=nil
    }
    private func read(){
        guard !stopped else{return}
        if paused {deferred={ [weak self] in self?.read() };return}
        connection?.receive(minimumIncompleteLength:1,maximumLength:192*1024){[weak self] bytes,_,done,error in
            guard let self,!self.stopped else{return}
            self.arm()
            do{
                if let bytes,!bytes.isEmpty {try self.accept(bytes)}
                if let total=self.total,self.count==total {
                    try self.verify()
                }else if done || error != nil{self.end(.interrupted)}
                else{self.read()}
            }catch let problem as TransferFailure {self.end(problem)}
            catch {self.end(.file)}
        }
    }
    private func checkSpace(_ needed:Int64)throws{
        let dir=destination.deletingLastPathComponent()
        let stats=try FileManager.default.attributesOfFileSystem(forPath:dir.path)
        guard let free=stats[.systemFreeSize] as? NSNumber,free.int64Value>=needed+OfflineTransfer.reserveBytes
        else{throw TransferFailure.space}
        lastSpaceCheck=count
    }
    private func responseLength(_ bytes:Data)throws -> Int64{
        guard let raw=String(data:bytes,encoding:.isoLatin1) else{throw TransferFailure.http}
        let lines=raw.components(separatedBy:"\r\n")
        let status=lines.first?.split(separator:" ",maxSplits:2)
        guard let status,status.count>=2,["HTTP/1.1","HTTP/1.0"].contains(status[0]),status[1]=="200" else{throw TransferFailure.http}
        var length:Int64?
        var media:String?
        for line in lines.dropFirst(){
            guard let i=line.firstIndex(of:":"),line.first?.isWhitespace==false else{throw TransferFailure.http}
            let name=line[..<i].trimmingCharacters(in:.whitespaces).lowercased()
            let value=line[line.index(after:i)...].trimmingCharacters(in:.whitespaces).lowercased()
            switch name {
            case "content-length":
                guard length==nil,value.utf8.allSatisfy({(48...57).contains($0)}),let n=Int64(value),n>=16 else{throw TransferFailure.http}
                length=n
            case "content-type":
                guard media==nil else{throw TransferFailure.http}
                media=value.components(separatedBy:";")[0].trimmingCharacters(in:.whitespaces)
            case "content-encoding":guard value=="identity" else{throw TransferFailure.http}
            case "content-range","transfer-encoding":throw TransferFailure.http
            default:break
            }
        }
        guard let media,["video/mp4","video/x-m4v","video/m4v","video/quicktime","application/octet-stream","binary/octet-stream"].contains(media) else{throw TransferFailure.format}
        guard let length else{throw TransferFailure.http}
        guard length<=OfflineTransfer.maximumBytes else{throw TransferFailure.size}
        return length
    }
    private func accept(_ input:Data)throws{
        var bytes=input
        if total==nil {
            header.append(input)
            guard let marker=header.range(of:Data([13,10,13,10])) else{
                guard header.count<=64*1024 else{throw TransferFailure.http}
                return
            }
            guard marker.lowerBound<=64*1024 else{throw TransferFailure.http}
            let expected=try responseLength(Data(header[..<marker.lowerBound]))
            try checkSpace(expected)
            let fd=open(temporary.path,O_CREAT|O_EXCL|O_WRONLY|O_CLOEXEC|O_NOFOLLOW|O_EXLOCK,0o600)
            guard fd>=0 else{throw TransferFailure.file}
            file=FileHandle(fileDescriptor:fd,closeOnDealloc:true)
            created=true
            total=expected
            bytes=Data(header[marker.upperBound...])
            header=Data()
        }
        guard let total,let file,count+Int64(bytes.count)<=total else{throw TransferFailure.interrupted}
        if count-lastSpaceCheck>=8<<20 {try checkSpace(total-count)}
        try file.write(contentsOf:bytes)
        count+=Int64(bytes.count)
        let now=ProcessInfo.processInfo.systemUptime
        if count==total || now-lastProgress>=0.15 {
            lastProgress=now
            update?(count,total)
        }
    }
    private func verify()throws {
        try file?.synchronize()
        closeStream()
        guard !paused else{deferred={ [weak self] in self?.validate() };return}
        validate()
    }
    private func validate(){
        let url=temporary
        validation=Task.detached(priority:.utility){[weak self] in
            let result:Result<Double,Error>
            do {result = .success(try await OfflineTransfer.validateFile(url))}
            catch {result = .failure(error)}
            self?.io.async { [weak self] in
                guard let self,!self.stopped else{return}
                self.deadline?.cancel()
                self.deadline=nil
                switch result {
                case .success:self.completion?(result)
                case .failure(let error):self.end(error as? TransferFailure ?? .format)
                }
            }
        }
    }
}
