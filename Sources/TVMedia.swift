#if os(macOS)
import AVFoundation
import Foundation

/// A session has its own private temporary directory, including during conversion.
@MainActor final class TVMedia {
    let folder:URL
    private var transfer:OfflineTransfer?
    private var waiter:CheckedContinuation<URL,Error>?
    private var conversion:AVAssetExportSession?
    var update:((String,Double)->Void)?
    init() throws {
        folder=FileManager.default.temporaryDirectory.appendingPathComponent("neko-tv-"+UUID().uuidString,isDirectory:true)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
    }
    deinit {try? FileManager.default.removeItem(at:folder)}
    func cancel(){
        transfer?.cancel()
        transfer=nil
        waiter?.resume(throwing:CancellationError())
        waiter=nil
        conversion?.cancelExport()
    }

    func library(_ access:OfflineScheme) async throws ->URL {
        let file=folder.appendingPathComponent("source.mp4")
        try await access.snapshotForTV(to:file)
        return file
    }

    func receive(_ url:URL) async throws ->URL {
        guard OfflineTransfer.allowed(url,forTV:true) else{throw TVFailure.unsupported}
        try Task.checkCancellation()
        let job=OfflineTransfer()
        transfer=job
        job.progress={ [weak self] bytes,total in
            if let total,total>0 {self?.update?("Preparing video on Mac",Double(bytes)/Double(total))}
        }
        job.finished={ [weak self] result in
            self?.waiter?.resume(with:result)
            self?.waiter=nil
            self?.transfer=nil
        }
        return try await withCheckedThrowingContinuation { c in
            waiter=c
            job.start(url,to:folder.appendingPathComponent("source.mp4"),forTV:true)
        }
    }

    func fileForTV(_ file:URL,expected:Double) async throws ->URL {
        try Task.checkCancellation()
        let seconds=try await OfflineTransfer.validateFile(file)
        guard expected.isFinite,expected>0,expected<=86400,abs(seconds-expected)<max(2,expected*0.01) else{throw TVFailure.unsupported}
        let asset=AVURLAsset(url:file,options:[
            AVURLAssetReferenceRestrictionsKey:NSNumber(value:AVAssetReferenceRestrictions.forbidAll.rawValue),
            AVURLAssetShouldSupportAliasDataReferencesKey:false])
        guard let video=try await asset.loadTracks(withMediaType:.video).first else{throw TVFailure.unsupported}
        let codecs=try await video.load(.formatDescriptions)
        let sounds=try await asset.loadTracks(withMediaType:.audio)
        var audioOK=true
        for track in sounds {
            let types=try await track.load(.formatDescriptions)
            if !types.allSatisfy({CMFormatDescriptionGetMediaSubType($0)==kAudioFormatMPEG4AAC}) {audioOK=false}
        }
        let size=try await video.load(.naturalSize)
        let high=max(abs(size.width),abs(size.height))
        if !codecs.isEmpty,codecs.allSatisfy({CMFormatDescriptionGetMediaSubType($0)==kCMVideoCodecType_H264}),
           audioOK,high<=1920,file.pathExtension.lowercased()=="mp4" {return file}

        // Older sets accept H.264/AAC but advertise video/mp4 even for unsupported AV1.
        let preset=high>1280 ? AVAssetExportPreset1920x1080:AVAssetExportPreset1280x720
        guard let export=AVAssetExportSession(asset:asset,presetName:preset) else{throw TVFailure.unsupported}
        let output=folder.appendingPathComponent("video.mp4")
        export.outputURL=output
        export.outputFileType = .mp4
        export.shouldOptimizeForNetworkUse=true
        let free=try folder.resourceValues(forKeys:[.volumeAvailableCapacityKey]).volumeAvailableCapacity ?? 0
        guard free>Int(OfflineTransfer.reserveBytes)+Int(seconds*(high>1280 ? 1_100_000:750_000)) else {
            throw CocoaError(.fileWriteOutOfSpace)
        }
        export.fileLengthLimit=Int64(free)-OfflineTransfer.reserveBytes
        try Task.checkCancellation()
        conversion=export
        let monitor=Task { [weak self] in
            while !Task.isCancelled {
                self?.update?("Converting for TV",Double(export.progress))
                try? await Task.sleep(for:.milliseconds(350))
            }
        }
        defer {monitor.cancel();conversion=nil}
        await export.export()
        try Task.checkCancellation()
        guard export.status == .completed else{throw export.error ?? TVFailure.unsupported}
        let actual=try await OfflineTransfer.validateFile(output)
        guard abs(actual-seconds)<2 else{throw TVFailure.unsupported}
        return output
    }
}
#endif
