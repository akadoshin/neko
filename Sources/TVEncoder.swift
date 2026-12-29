#if os(macOS)
import Foundation
import AVFoundation

/// The signed helper only receives local files or an app-owned loopback URL.
/// All external media references and authentication remain outside the process.
@MainActor final class TVEncoder {
    private let process=Process()
    private var origin:TVOrigin?
    private var verifiedDuration:Double?
    private var timeout:Task<Void,Never>?
    var source:URL?
    let output:URL
    let timeline=TVTimeline()
    let offset:Int
    private(set) var started=false
    var complete:Bool {started && !process.isRunning}
    var failed:Bool {complete && process.terminationStatus != 0}
    static var executable:URL? {
        #if CHECKS
        if let path=ProcessInfo.processInfo.environment["NEKO_CONVERTER"] {
            return URL(fileURLWithPath:path)
        }
        #endif
        let bundled=Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/NekoConverter")
        guard FileManager.default.isExecutableFile(atPath:bundled.path),
              (try? bundled.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink)==false else{return nil}
        return bundled
    }
    let browserOutput:Bool
    init(folder:URL,offset:Int,browserOutput:Bool=false){
        self.browserOutput=browserOutput
        self.offset=offset
        output=folder.appendingPathComponent("stream-"+UUID().uuidString+(browserOutput ? ".mp4":".ts"))
    }
    func start(source:URL,expected:Double,reusing prior:TVEncoder?=nil) async throws {
        self.source=source
        if source.isFileURL {try await start(file:source,expected:expected);return}
        let cached=prior?.source==source ? prior?.origin?.snapshot():nil
        let server=try await TVOrigin(source,reusing:cached)
        try Task.checkCancellation()
        origin=server
        let local=try await server.open()
        timeout=Task { [weak self] in
            do {try await Task.sleep(for:.seconds(28))}catch{return}
            self?.stop()
        }
        defer {timeout?.cancel();timeout=nil}
        // Only reuse a successful inspection of this exact URL with a
        // strong ETag. TVOrigin verifies the tag and size on every new range.
        let verified:Double?
        if cached != nil,let prior,!prior.failed,let duration=prior.verifiedDuration,
           abs(duration-expected)<max(2,expected*0.01) {verified=duration}
        else{verified=nil}
        try await start(file:local,expected:expected,verified:verified)
    }
    private func validate(_ file:URL,expected:Double) async throws ->Double {
        let asset=AVURLAsset(url:file,options:[AVURLAssetReferenceRestrictionsKey:NSNumber(value:AVAssetReferenceRestrictions.forbidAll.rawValue),AVURLAssetShouldSupportAliasDataReferencesKey:false])
        guard try await !asset.load(.hasProtectedContent),try await asset.load(.isPlayable),
              let track=try await asset.loadTracks(withMediaType:.video).first,
              try await track.load(.isDecodable) else{throw TVFailure.unsupported}
        let duration=try await asset.load(.duration).seconds
        guard abs(duration-expected)<max(2,expected*0.01) else{throw TVFailure.unsupported}
        let size=try await track.load(.naturalSize)
        guard size.width>0,size.height>0,size.width<=4096,size.height<=4096 else{throw TVFailure.unsupported}
        return duration
    }
    private func start(file:URL,expected:Double,verified:Double?=nil) async throws {
        guard let executable=Self.executable,file.isFileURL || (origin != nil && file.host=="127.0.0.1"),expected.isFinite,expected>0,expected<=86400,
              offset>=0,Double(offset)<expected else{throw TVFailure.unsupported}
        try Task.checkCancellation()
        // Process the approved loopback stream in parallel with the independent
        // AVFoundation check. No relay is created until both have succeeded.
        async let validated:Double = {
            if let verified{return verified}
            return try await self.validate(file,expected:expected)
        }()
        let free=try output.deletingLastPathComponent().resourceValues(forKeys:[.volumeAvailableCapacityKey]).volumeAvailableCapacity ?? 0
        let budget=Int64(free)-OfflineTransfer.reserveBytes
        guard budget>Int64((expected-Double(offset))*700000) else{throw CocoaError(.fileWriteOutOfSpace)}
        try Task.checkCancellation()
        process.executableURL=executable
        process.environment=["PATH":"/usr/bin:/bin","LC_ALL":"C"]
        process.standardInput=FileHandle.nullDevice
        process.standardOutput=FileHandle.nullDevice
        process.standardError=FileHandle.nullDevice
        let input=file.isFileURL ? file.path:file.absoluteString
        process.arguments=["-max_alloc","134217728","-nostdin","-hide_banner","-loglevel","error","-n","-protocol_whitelist",file.isFileURL ? "file":"http,tcp",
                           "-probesize","65536","-analyzeduration","100000","-threads","4",
                           "-enable_drefs","0","-use_absolute_path","0","-f","mov","-ss",String(offset),"-i",input,
                           "-map","0:v:0","-map","0:a:0?","-sn","-dn","-map_metadata","-1",
                           "-vf","scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                           "-c:v","h264_videotoolbox","-realtime","1","-bf","0","-b:v","4200k","-maxrate","5500k","-g","24","-pix_fmt","yuv420p",
                           "-c:a","aac","-b:a","160k","-ac","2","-ar","48000","-flush_packets","1",
                           "-fs",String(budget)]
        if browserOutput {
            process.arguments?.append(contentsOf:["-movflags","+frag_keyframe+empty_moov+default_base_moof","-f","mp4",output.path])
        }else{
            process.arguments?.append(contentsOf:["-muxdelay","0","-mpegts_flags","+resend_headers","-f","mpegts",output.path])
        }
        if !file.isFileURL,let index=process.arguments?.firstIndex(of:"-i"){
            process.arguments?.insert(contentsOf:["-reconnect","1","-reconnect_on_network_error","1",
                "-reconnect_delay_max","3","-reconnect_max_retries","3","-rw_timeout","12000000"],at:index)
        }
        try process.run()
        started=true
        do { verifiedDuration=try await validated } catch {stop();throw error}
        for _ in 0..<(file.isFileURL ? 140:480) {
            try Task.checkCancellation()
            if failed {throw TVFailure.unsupported}
            if let bytes=try? output.resourceValues(forKeys:[.fileSizeKey]).fileSize,bytes>=245_760 || (bytes>0 && complete) {return}
            try await Task.sleep(for:.milliseconds(100))
        }
        throw TVFailure.timedOut
    }
    func catchUp(to elapsed:Int) async throws ->Int {
        var ready=await timeline.update(output)
        guard elapsed>ready+2,elapsed<=ready+36 else{return ready}
        for _ in 0..<36 {
            try Task.checkCancellation()
            if complete || ready+1>=elapsed {break}
            try await Task.sleep(for:.milliseconds(100))
            ready=await timeline.update(output)
        }
        return ready
    }
    func stop(){
        timeout?.cancel()
        origin?.stop()
        if process.isRunning {process.terminate()}
    }
    deinit {
        timeout?.cancel();origin?.stop()
        if process.isRunning {process.terminate()}
        try? FileManager.default.removeItem(at:output)
    }
}
#endif

#if os(macOS)
/// Index the converter's MPEG-TS output once, in the background. Each entry
/// includes the PAT/PMT preceding a random-access H.264 frame.
actor TVTimeline {
    struct Point: Sendable {
        let second:Int
        let byte:Int64
    }
    private var cursor:Int64=0
    private var table:Int64=0
    private var firstPTS:Int64?
    private var points=[Point]()
    func update(_ file:URL) ->Int {
        guard let input=try? FileHandle(forReadingFrom:file) else{return 0}
        defer{try? input.close()}
        do {
            try input.seek(toOffset:UInt64(cursor))
            while !Task.isCancelled,let data=try input.read(upToCount:188*4096),data.count>=188 {
                let count=data.count/188*188
                data.withUnsafeBytes { (raw:UnsafeRawBufferPointer) in
                    for i in stride(from:0,to:count,by:188) {
                        guard raw[i]==0x47,raw[i+1]&64 != 0 else{continue}
                        if raw[i+1]&31==0 && raw[i+2]==0 {table=cursor+Int64(i);continue}
                        guard raw[i+3]&48==48,raw[i+4]>0,raw[i+5]&64 != 0 else{continue}
                        let p=i+5+Int(raw[i+4])
                        guard p+14<=i+188,raw[p]==0,raw[p+1]==0,raw[p+2]==1,
                              raw[p+3]&240==224,raw[p+7]&128 != 0 else{continue}
                        let high=Int64(raw[p+9]&14)<<29
                        let middle=Int64(raw[p+10])<<22 | Int64(raw[p+11]&254)<<14
                        let low=Int64(raw[p+12])<<7 | Int64(raw[p+13]>>1)
                        let pts=high|middle|low
                        if firstPTS==nil {firstPTS=pts}
                        let t=Int((Double(pts-(firstPTS ?? pts))/90000).rounded())
                        if t>(points.last?.second ?? -1) {points.append(Point(second:t,byte:table))}
                    }
                }
                cursor+=Int64(count)
                if count<data.count {break}
            }
        }catch{}
        return points.last?.second ?? 0
    }
    func point(at second:Int)->Point? {
        guard second>=0,second<=(points.last?.second ?? -1) else{return nil}
        return points.last(where:{$0.second<=second})
    }
}
#endif
