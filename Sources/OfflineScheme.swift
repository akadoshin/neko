import Foundation
import WebKit
import Darwin

/// A single temporary read capability for the local video now playing.
@MainActor final class OfflineScheme:NSObject,WKURLSchemeHandler {
    static let scheme="neko-media"
    private var access:URL?
    private var source:SourceFile?
    private var running=[ObjectIdentifier:Reading]()
    private static let origin="https://jkanime.net"

    private static func localPage(_ url:URL?)->Bool {
        guard let url else{return false}
        return url.scheme=="https" && url.host=="jkanime.net" && (url.port==nil || url.port==443)
            && url.user==nil && url.password==nil
    }
    private final class Reading {
        let request:WKURLSchemeTask
        var worker:Task<Void,Never>?
        init(_ request:WKURLSchemeTask){self.request=request}
        deinit {worker?.cancel()}
    }

    // Keep the same file descriptor when seeking. pread isolates the concurrent
    // byte ranges WebKit requests.
    private final class SourceFile:@unchecked Sendable {
        let fd:Int32
        let size:Int64
        let type:String
        init?(_ url:URL) {
            guard url.isFileURL,url.host==nil || url.host=="" || url.host=="localhost" else{return nil}
            switch url.pathExtension.lowercased() {
            case "mp4","m4v":type="video/mp4"
            case "mov":type="video/quicktime"
            default:return nil
            }
            let descriptor=url.withUnsafeFileSystemRepresentation { ptr -> Int32 in
                guard let ptr else{return -1}
                return open(ptr,O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK)
            }
            guard descriptor>=0 else{return nil}
            var info=stat()
            guard fstat(descriptor,&info)==0,(info.st_mode & S_IFMT)==S_IFREG,info.st_size>0 else{
                Darwin.close(descriptor)
                return nil
            }
            fd=descriptor;size=info.st_size
        }
        deinit {Darwin.close(fd)}
        func read(offset:Int64,count:Int) async throws -> Data {
            var result=Data(count:count)
            let n=result.withUnsafeMutableBytes{buffer in pread(fd,buffer.baseAddress,count,offset)}
            guard n>0 else{throw URLError(.cannotOpenFile)}
            if n != count {result.removeSubrange(n..<count)}
            return result
        }
    }
    #if os(macOS)
    func snapshotForTV(to destination:URL) async throws {
        guard let source,source.type=="video/mp4",source.size<=8<<30 else{throw URLError(.cannotOpenFile)}
        // APFS clones the already-open video without a second full copy.
        let cloned=await Task.detached(priority:.userInitiated) {
            fclonefileat(source.fd,AT_FDCWD,destination.path,0)==0
        }.value
        try Task.checkCancellation()
        guard self.source===source else{throw CancellationError()}
        if cloned {return}
        let available=try destination.deletingLastPathComponent().resourceValues(forKeys:[.volumeAvailableCapacityKey])
        guard Int64(available.volumeAvailableCapacity ?? 0)>source.size+(512<<20) else{throw CocoaError(.fileWriteOutOfSpace)}
        let handle=try await Task.detached(priority:.userInitiated) {
            let output=Darwin.open(destination.path,O_CREAT|O_EXCL|O_WRONLY|O_CLOEXEC|O_NOFOLLOW,0o600)
            guard output>=0 else{throw URLError(.cannotCreateFile)}
            return FileHandle(fileDescriptor:output,closeOnDealloc:true)
        }.value
        defer {try? handle.close()}
        var offset:Int64=0
        while offset<source.size {
            try Task.checkCancellation()
            guard self.source===source else{throw CancellationError()}
            let block=try await source.read(offset:offset,count:Int(min(1<<20,source.size-offset)))
            try await Task.detached(priority:.utility){try handle.write(contentsOf:block)}.value
            offset+=Int64(block.count)
        }
    }
    #endif
    func grant(_ file:URL)->URL? {
        revoke()
        guard let item=SourceFile(file),let url=URL(string:"\(Self.scheme)://video/\(UUID().uuidString.lowercased()).\(file.pathExtension.lowercased())") else{return nil}
        source=item;access=url
        return url
    }
    func revoke(){
        source=nil;access=nil
        // WebKit may cancel other reads during a callback. Recheck each read
        // before reporting it.
        for (id,job) in running {
            guard running[id]===job else{continue}
            running[id]=nil
            job.worker?.cancel()
            job.request.didFailWithError(URLError(.cancelled))
        }
    }

    nonisolated static func interval(_ range:String?,size:Int64)->Range<Int64>? {
        guard size>0 else{return nil}
        guard let range else{return 0..<size}
        guard range.utf8.count<=64,range.lowercased().hasPrefix("bytes=") else{return nil}
        let ends=range.dropFirst(6).split(separator:"-",omittingEmptySubsequences:false)
        guard ends.count==2,ends.allSatisfy({$0.utf8.allSatisfy{(48...57).contains($0)}}) else{return nil}
        if ends[0].isEmpty {
            guard let tail=Int64(ends[1]),tail>0 else{return nil}
            return max(0,size-tail)..<size
        }
        guard let start=Int64(ends[0]),start<size else{return nil}
        if ends[1].isEmpty {return start..<size}
        guard let end=Int64(ends[1]),end>=start else{return nil}
        return start..<(min(end,size-1)+1)
    }

    func webView(_ webView:WKWebView,start task:WKURLSchemeTask){
        let req=task.request
        guard let url=access,let item=source,req.url?.absoluteString==url.absoluteString,
              Self.localPage(webView.url),Self.localPage(req.mainDocumentURL ?? webView.url),
              (req.value(forHTTPHeaderField:"Origin") ?? Self.origin)==Self.origin,
              req.httpMethod=="GET" || req.httpMethod=="HEAD" else{
            task.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }
        let value=req.value(forHTTPHeaderField:"Range")
        let interval=Self.interval(value,size:item.size)
        let code=interval==nil ? 416 : value==nil ? 200:206
        var fields=["Content-Type":item.type,"Content-Length":String(interval?.count ?? 0),"Cache-Control":"no-store","Accept-Ranges":"bytes","Access-Control-Allow-Origin":Self.origin,"X-Content-Type-Options":"nosniff"]
        if let interval,value != nil {fields["Content-Range"]="bytes \(interval.lowerBound)-\(interval.upperBound-1)/\(item.size)"}
        else if interval==nil {fields["Content-Range"]="bytes */\(item.size)"}
        guard let response=HTTPURLResponse(url:url,statusCode:code,httpVersion:"HTTP/1.1",headerFields:fields) else{
            task.didFailWithError(URLError(.badServerResponse))
            return
        }
        let id=ObjectIdentifier(task),job=Reading(task)
        running[id]=job
        task.didReceive(response)
        guard running[id]===job else{return}
        guard let interval,req.httpMethod=="GET" else{
            running[id]=nil
            task.didFinish()
            return
        }
        job.worker=Task { @MainActor [weak self,weak job] in
            var offset=interval.lowerBound
            do{
                while offset<interval.upperBound {
                    try Task.checkCancellation()
                    let count=Int(min(192*1024,interval.upperBound-offset))
                    let bytes=try await item.read(offset:offset,count:count)
                    guard let job,self?.running[id]===job else{return}
                    job.request.didReceive(bytes)
                    offset+=Int64(bytes.count)
                }
                guard let job,self?.running[id]===job else{return}
                self?.running[id]=nil
                job.request.didFinish()
            } catch {
                guard let job,self?.running[id]===job else{return}
                self?.running[id]=nil
                job.request.didFailWithError(URLError(.cannotOpenFile))
            }
        }
    }
    func webView(_ webView:WKWebView,stop task:WKURLSchemeTask){
        running.removeValue(forKey:ObjectIdentifier(task))?.worker?.cancel()
    }
}
