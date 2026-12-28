#if !CHECKS || SOCIAL_CHECKS
import Foundation
import CryptoKit
import CoreImage
import ImageIO
import Combine

private final class SocialRedirectPolicy:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void) { completionHandler(nil) }
}

// Only social operations can cross this bridge. The account token, profile
// secret and plaintext private room invitation never enter the web view.
@MainActor final class TogetherTransport {
    typealias JSON = [String:Any]
    private let url:URL
    private let client:URLSession
    private weak var room:DuoRoom?
    private var pendingID:String?
    private var peerID:String?
    private var identity:String?
    private var changes:AnyCancellable?
    private var pendingCancel:(()->Void)?
    private var sending=false
    private var generation=0
    var open:(()->Void)?
    var peerChanged:((String?)->Void)?

    init(room:DuoRoom, endpoint:URL=URL(string:"https://neko-api.akadoshingames.co/v1/social")!) {
        self.room=room
        url=endpoint
        let config=URLSessionConfiguration.ephemeral
        config.httpCookieStorage=nil
        config.urlCache=nil
        config.urlCredentialStorage=nil
        config.timeoutIntervalForRequest=12
        config.timeoutIntervalForResource=18
        client=URLSession(configuration:config,delegate:SocialRedirectPolicy(),delegateQueue:nil)
        changes=room.$phase.removeDuplicates().sink{[weak self] phase in
            guard let self else{return}
            if phase == .paired { self.pendingCancel=nil;self.pendingID=nil }
            if phase == .idle { self.cleanup() }
        }
    }
    deinit {client.invalidateAndCancel()}

    private func cleanup(){
        generation+=1
        pendingCancel?()
        pendingCancel=nil; pendingID=nil
        if peerID != nil {peerID=nil;peerChanged?(nil)}
    }
    func reset(){
        if peerID != nil {room?.leave()}
        cleanup()
        identity=nil
    }
    private func call(_ data:JSON,keys:DuoCredentials) async throws -> JSON {
        var r=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData)
        r.httpMethod="POST"
        r.setValue("Bearer "+keys.bearer,forHTTPHeaderField:"Authorization")
        r.setValue(keys.address,forHTTPHeaderField:"X-Neko-Profile")
        r.setValue("application/json",forHTTPHeaderField:"Content-Type")
        guard JSONSerialization.isValidJSONObject(data) else{throw AccountFailure.invalid}
        r.httpBody=try JSONSerialization.data(withJSONObject:data)
        guard (r.httpBody?.count ?? 0)<100_000 else{throw AccountFailure.limit}
        let (payload,response)=try await client.data(for:r)
        guard let http=response as? HTTPURLResponse,payload.count<=2_000_000 else{throw AccountFailure.invalid}
        guard let obj=(try? JSONSerialization.jsonObject(with:payload)) as? JSON else{
            throw http.statusCode==429 ? AccountFailure.rate:AccountFailure.offline
        }
        if !(200...299).contains(http.statusCode) {
            return ["ok":false,"error":obj["error"] as? String ?? "offline"]
        }
        return obj
    }
    private func sessionKey(_ me:Curve25519.KeyAgreement.PrivateKey,_ peer:String) throws -> SymmetricKey {
        guard let raw=Data(base64Encoded:peer) else{throw AccountFailure.invalid}
        let key=try Curve25519.KeyAgreement.PublicKey(rawRepresentation:raw)
        let shared=try me.sharedSecretFromKeyAgreement(with:key)
        return shared.hkdfDerivedSymmetricKey(using:SHA256.self,salt:Data("Neko.social.v1".utf8),
                                             sharedInfo:Data("private-room".utf8),outputByteCount:32)
    }
    private func ensure(_ check:()->Bool,_ keys:DuoCredentials)throws {
        guard check(),identity==keys.address else{throw AccountFailure.changed}
    }
    func request(_ fields:JSON,keys:DuoCredentials,profile:JSON,current:@escaping @MainActor ()->Bool) async -> JSON {
        do {
            guard current(),let op=fields["op"] as? String,op.count<64 else{throw AccountFailure.invalid}
            if identity != keys.address {reset();identity=keys.address}
            let privateKey=try keys.agreement.withUnsafeBytes {try Curve25519.KeyAgreement.PrivateKey(rawRepresentation:Data($0))}
            let own=privateKey.publicKey.rawRepresentation.base64EncodedString()
            var body=fields
            body["name"]=profile["name"] as? String ?? "Neko"
            body["avatar"]=profile["avatar"] as? Int ?? 0
            if op=="friendLink" { body["color"]=profile["color"] as? Int ?? 0 }
            body["publicKey"]=own
            if op=="invite" || op=="accept" {
                guard let room,room.phase == .idle,!sending else{return ["ok":false,"error":"busy"]}
                sending=true
                defer {sending=false}
                if op=="invite" {
                    guard let peer=fields["peer"] as? String,let key=fields["publicKey"] as? String,key != own else{throw AccountFailure.invalid}
                    let agreement=try sessionKey(privateKey,key)
                    let epoch=generation
                    peerID=peer
                    room.startDirected()
                    open?()
                    do {
                        for _ in 0..<125 where room.phase == .connecting {try await Task.sleep(for:.milliseconds(80))}
                        try ensure(current,keys)
                        guard epoch==generation,room.phase == .waiting,!room.invitation.isEmpty else{throw AccountFailure.offline}
                        let plain=Data(room.invitation.utf8)
                        let packet=try AES.GCM.seal(plain,using:agreement,authenticating:Data((own+key).utf8))
                        guard let box=packet.combined else{throw AccountFailure.invalid}
                        body["box"]=box.base64EncodedString()
                        let result=try await call(body,keys:keys)
                        guard result["ok"] as? Bool==true,let id=result["id"] as? String else{
                            if epoch==generation {room.leave()}
                            return result
                        }
                        let cancel={ [weak self] in
                            var withdraw=body
                            withdraw.removeValue(forKey:"box")
                            withdraw.removeValue(forKey:"peer")
                            withdraw["op"]="dismiss"
                            withdraw["id"]=id
                            Task { [weak self] in _=try? await self?.call(withdraw,keys:keys) }
                        }
                        guard current(),epoch==generation else{cancel();throw AccountFailure.changed}
                        if room.phase == .waiting {pendingCancel=cancel;pendingID=id}
                        peerChanged?(peer)
                        return result
                    } catch {
                        if epoch==generation {room.leave()}
                        throw error
                    }
                }
                let result=try await call(body,keys:keys)
                try ensure(current,keys)
                guard result["ok"] as? Bool==true else{return result}
                guard let from=result["from"] as? String,let key=result["publicKey"] as? String,
                      let raw=result["box"] as? String,let box=Data(base64Encoded:raw),room.phase == .idle else{throw AccountFailure.invalid}
                let data=try AES.GCM.open(AES.GCM.SealedBox(combined:box),using:sessionKey(privateKey,key),authenticating:Data((key+own).utf8))
                guard let code=String(data:data,encoding:.utf8) else{throw AccountFailure.invalid}
                peerID=from
                room.acceptTogether(code)
                guard room.phase != .idle else{cleanup();throw AccountFailure.invalid}
                peerChanged?(from);open?()
                return ["ok":true,"from":from]
            }
            let result=try await call(body,keys:keys)
            try ensure(current,keys)
            if result["ok"] as? Bool==true,let peerID {
                if (op=="dismiss" && pendingID != nil && fields["id"] as? String==pendingID) ||
                    (["remove","block","unlink"].contains(op) && fields["peer"] as? String==peerID) ||
                    (op=="state" && (result["contacts"] as? [JSON])?.contains(where:{$0["id"] as? String==peerID})==false) {
                    room?.leave()
                }
            }
            return result
        } catch let e as AccountFailure {return ["ok":false,"error":e.rawValue]}
        catch {return ["ok":false,"error":"offline"]}
    }
}

enum SocialQR {
    static func process(_ fields:[String:Any]) -> [String:Any] {
        let failure:[String:Any]=["ok":false,"error":"qr"]
        if let text=fields["value"] as? String,text.utf8.count<=256,!text.isEmpty,
           let filter=CIFilter(name:"CIQRCodeGenerator") {
            filter.setValue(Data(text.utf8),forKey:"inputMessage")
            filter.setValue("M",forKey:"inputCorrectionLevel")
            guard let image=filter.outputImage?.transformed(by:.init(scaleX:9,y:9)),
                  let png=CIContext().pngRepresentation(of:image,format:.RGBA8,colorSpace:CGColorSpaceCreateDeviceRGB()) else{return failure}
            return ["ok":true,"src":"data:image/png;base64,"+png.base64EncodedString()]
        }
        guard let input=fields["image"] as? String,input.utf8.count<=12_000_000,let data=Data(base64Encoded:input),
              let source=CGImageSourceCreateWithData(data as CFData,nil),
              let thumb=CGImageSourceCreateThumbnailAtIndex(source,0,[
                kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,
                kCGImageSourceThumbnailMaxPixelSize:1600] as CFDictionary),
              let detector=CIDetector(ofType:CIDetectorTypeQRCode,context:nil,options:[CIDetectorAccuracy:CIDetectorAccuracyHigh]),
              let qr=detector.features(in:CIImage(cgImage:thumb)).first as? CIQRCodeFeature,let message=qr.messageString,
              message.utf8.count<=256 else{return failure}
        return ["ok":true,"value":message]
    }
}
#endif
