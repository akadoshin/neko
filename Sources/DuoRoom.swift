import Foundation
import Combine
import CryptoKit
import CoreImage
import SwiftUI

struct DuoRoomQR:View {
    let link:String
    @State private var picture:CGImage?
    @State private var visible=false
    var body:some View {
        Button {
            if picture==nil,let qr=CIFilter(name:"CIQRCodeGenerator") {
                qr.setValue(Data(link.utf8),forKey:"inputMessage")
                qr.setValue("M",forKey:"inputCorrectionLevel")
                if let image=qr.outputImage {
                    picture=CIContext().createCGImage(image,from:image.extent)
                }
            }
            visible.toggle()
        } label:{
            Image(systemName:"qrcode").font(.title3).frame(width:44,height:44)
        }
        .accessibilityLabel(NekoLanguage.isEnglish ? "Room QR code":"Código QR de la sala")
        .popover(isPresented:$visible){
            VStack(spacing:10) {
                Text(NekoLanguage.isEnglish ? "Scan with your phone":"Escanea con tu celular").font(.headline)
                if let picture {
                    Image(decorative:picture,scale:1).interpolation(.none).resizable()
                        .frame(width:CGFloat(picture.width)*3,height:CGFloat(picture.height)*3)
                        .padding(14).background(.white,in:RoundedRectangle(cornerRadius:10))
                }
                Button(NekoLanguage.isEnglish ? "Done":"Listo"){visible=false}.frame(minHeight:40)
            }
            .padding(18).presentationCompactAdaptation(.popover)
        }
    }
}

private func duoText(_ s:String,limit:Int)->String {
    String(s.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) &&
        !(0x202a...0x202e).contains($0.value) && !(0x2066...0x2069).contains($0.value) }
        .prefix(limit)).trimmingCharacters(in:.whitespacesAndNewlines)
}

struct DuoMovie:Codable,Equatable {
    let id:String
    let title:String
    let part:String
    let duration:Double
    var source:String?
    var slug:String?
    var number:String?
    // Keep the private placeholder stable on the wire across languages and versions.
    var displayTitle: String { shareable ? title : NekoLanguage.text("Private video") }
    var shareable:Bool { source != nil }
    static func digest(_ identity:String,room:String)->String {
        SHA256.hash(data:Data("\(room)/\(identity)".utf8)).map{String(format:"%02x",$0)}.joined()
    }
    func consistent(in room:String)->Bool {
        guard valid else{return false}
        guard let source,let slug,let number else{return !shareable}
        return id == Self.digest("\(source)/\(slug)/\(number)",room:room)
    }
    var valid:Bool {
        guard id.utf8.count==64,id.allSatisfy({$0.isASCII && $0.isHexDigit}),!title.isEmpty,
              title==duoText(title,limit:160),part==duoText(part,limit:60),(1...86400).contains(duration) else{return false}
        if let source,let slug,let number {
            return ["jk","av","tio"].contains(source) && slug.utf8.count<=180 &&
                slug.range(of:"^[a-z0-9_.-]+\\z",options:[.regularExpression,.caseInsensitive]) != nil &&
                slug.range(of:"[a-zA-Z0-9]",options:.regularExpression) != nil &&
                number.range(of:"^[0-9]{1,6}(\\.[0-9]{1,3})?\\z",options:.regularExpression) != nil
        }
        return source==nil && slug==nil && number==nil && title=="Vídeo privado" && part.isEmpty
    }
}

private struct DuoSample {
    var title:String,part:String,identity:String
    var seconds:Double,speed:Double,duration:Double
    var paused:Bool,waiting:Bool,seeking:Bool
    var ahead:Double?,readyState:Int?
    var locator:[String:String]?
    var next:String?
    var manualNext:String?
    var time=ProcessInfo.processInfo.systemUptime
    var position:Double {
        min(duration,seconds + (paused || waiting || seeking ? 0:max(0,ProcessInfo.processInfo.systemUptime-time)*speed))
    }
    init?(_ d:[String:Any]) {
        guard d["mode"] as? String == "media",let t=d["seconds"] as? Double,(0...86400).contains(t),
              let n=d["duration"] as? Double,(1...86400).contains(n),let p=d["paused"] as? Bool,
              let rate=d["speed"] as? Double,DuoClock.rates.contains(rate),
              let s=d["source"] as? String,let slug=d["slug"] as? String,!slug.isEmpty,
              let ep=d["number"] as? String,!ep.isEmpty else{return nil}
        seconds=min(t,n);duration=n;paused=p;speed=rate;waiting=d["waiting"] as? Bool == true
        seeking=d["seeking"] as? Bool == true
        ahead=(d["ahead"] as? Double).flatMap{(0...86400).contains($0) ? $0:nil}
        readyState=d["readyState"] as? Int
        identity="\(s)/\(slug)/\(ep)"
        let hidden=d["privateVideo"] as? Bool == true || !["jk","av","tio"].contains(s)
        title=hidden ? "Vídeo privado":duoText(d["title"] as? String ?? "Neko",limit:160)
        part=hidden ? "":duoText(d["label"] as? String ?? "",limit:60)
        if !hidden {
            locator=["source":s,"slug":slug,"number":ep]
            next=Self.following(d["duoNext"],after:ep)
            manualNext=Self.following(d["duoPlanNext"] ?? d["duoNext"],after:ep)
        }
    }
    static func following(_ value:Any?,after episode:String)->String? {
        guard let number=value as? String,number.utf8.count<=10,
              number.range(of:"^[0-9]{1,6}(\\.[0-9]{1,3})?\\z",options:.regularExpression) != nil,
              let n=Double(number),let first=Double(episode),n>first else{return nil}
        return number
    }
    func movie(room:String)->DuoMovie {
        let digest=DuoMovie.digest(identity,room:room)
        return DuoMovie(id:digest,title:title,part:part,duration:duration,source:locator?["source"],slug:locator?["slug"],number:locator?["number"])
    }
}

struct DuoClock:Codable {
    static let rates:[Double]=[0.5,0.75,1,1.25,1.5,1.75,2]
    var seconds:Double
    var speed:Double
    var paused:Bool
    var force=false
    var commandID:UUID?
    // The host echoes this only while the exact break pause still owns the clock.
    // Older peers ignore it and can still use the regular transport controls.
    var breakID:UUID?
    var valid:Bool {(0...86400).contains(seconds) && Self.rates.contains(speed)}
}

enum DuoReaction:String,CaseIterable {
    case heart,laugh,wow,cry,hug,fire,kiss,blush,sleepy,nervous,cool,dizzy
    var label:String {
        switch self {
        case .heart:return NekoLanguage.text("Love it")
        case .laugh:return NekoLanguage.text("So funny")
        case .wow:return NekoLanguage.text("What a surprise!")
        case .cry:return NekoLanguage.text("That made me cry")
        case .hug:return NekoLanguage.text("A hug")
        case .fire:return NekoLanguage.text("Epic!")
        case .kiss:return NekoLanguage.text("A kiss")
        case .blush:return NekoLanguage.text("Blushing")
        case .sleepy:return NekoLanguage.text("Sleepy")
        case .nervous:return NekoLanguage.text("So nervous")
        case .cool:return NekoLanguage.text("So cool")
        case .dizzy:return NekoLanguage.text("Dizzy")
        }
    }
}
enum DuoBreakNotice:String {
    case pause,away,back
    var text:String {
        switch self {
        case .pause:return NekoLanguage.text("Let's take a break. Be right back.")
        case .away:return NekoLanguage.text("Be right back")
        case .back:return NekoLanguage.text("I'm back!")
        }
    }
}
struct DuoNote:Identifiable {
    let id:UUID
    let addressable:Bool
    let mine:Bool
    let text:String
    let reaction:DuoReaction?
    let at:Int?
    let ticket:UUID?
    var replyTo:UUID?
    var notice:DuoBreakNotice?
    var mineReply:DuoReaction?
    var peerReply:DuoReaction?
}
enum DuoPlan:String,CaseIterable {
    case here,next,choose,done
    var label:String {
        let en=NekoLanguage.isEnglish
        switch self {
        case .here:return en ? "I’m here":"Aquí estoy"
        case .next:return en ? "Next":"Siguiente"
        case .choose:return en ? "Other title":"Otro título"
        case .done:return en ? "Done for today":"Lo dejo por hoy"
        }
    }
}

private struct DuoPacket:Codable {
    enum Kind:String,Codable {case ping,pong,turn,offer,withdraw,loaded,ready,count,start,control,state,wait,resync,chat,reaction,noteReaction,consent,finished,advance,halt}
    let kind:Kind
    var ticket:UUID?
    var movie:DuoMovie?
    var clock:DuoClock?
    var flag:Bool?
    var seconds:Double?
    var text:String?
    var sentAt:Double?
    var noteID:UUID?
    var supportsReplies:Bool?
    var supportsPlans:Bool?
    var plan:String?
    var planNumber:String?
    var replyTo:UUID?
    var breakNotice:String?
    init(_ kind:Kind,ticket:UUID?=nil,movie:DuoMovie?=nil,clock:DuoClock?=nil,flag:Bool?=nil,seconds:Double?=nil,text:String?=nil,noteID:UUID?=nil){
        self.kind=kind;self.ticket=ticket;self.movie=movie;self.clock=clock;self.flag=flag;self.seconds=seconds;self.text=text
        self.noteID=noteID
    }
}

// Each endpoint timestamps packets relative to joining this room. The
// shortest recent round trip is the least queue-biased estimate of the two
// clock origins. Recalibrate periodically without consulting wall time.
struct DuoTransit {
    private struct Probe {
        let received:Double
        let rtt:Double
        let offset:Double?
    }
    private var samples=[Probe]()
    mutating func observe(sent:Double,remote:Double?,received:Double)->Int? {
        let rtt=received-sent
        guard (0...16).contains(rtt) else{return nil}
        samples.removeAll {received-$0.received>60}
        if samples.count==5 {samples.removeFirst()}
        let offset=remote.map {sent+rtt/2-$0}
        samples.append(Probe(received:received,rtt:rtt,offset:offset))
        // A delayed pong should not bias several subsequent corrections.
        let sorted=samples.map(\.rtt).sorted()
        return Int(sorted[(sorted.count-1)/2]*1000)
    }
    func age(of stamp:Double?,at now:Double,latency:Int?)->Double {
        let fallback=min(0.5,Double(latency ?? 0)/2000)
        guard let stamp,stamp>=0,
              let offset=samples.filter({$0.offset != nil && now-$0.received<=60})
                .min(by:{$0.rtt<$1.rtt})?.offset else{return fallback}
        let elapsed=now-stamp-offset
        guard (-0.5...16).contains(elapsed) else{return fallback}
        return min(2,max(0,elapsed))
    }
}

// Only the host orders timeline changes. Give each proposal a new identifier,
// even when reopening the same video.
@MainActor final class DuoRoom:ObservableObject {
    static let managedAddress="wss://neko-api.akadoshingames.co/v1/duo"
    private let relayAddress:String
    init(){relayAddress=Self.managedAddress}
    #if CHECKS
    init(testRelay:String){
        precondition(DuoRelay.valid(testRelay) && URLComponents(string:testRelay)?.host=="127.0.0.1")
        relayAddress=testRelay
    }
    #endif
    enum Phase {case idle,connecting,waiting,paired}
    private enum Launch {
        case host(String?), guest(replacing:String?), opening(UUID,replacing:String?)
    }
    @Published private var initialLaunch:Launch?
    // A new pick can inherit the room only after both players actually
    // started the last shared cut. Manual proposals remain opt-in.
    private var sharedIdentity:String?
    var continuing:Bool {sharedIdentity != nil}
    var continuationHint:String {
        if host {
            return NekoLanguage.isEnglish ? "Pick another video. Both players will start together." :
                "Elige otro vídeo. Los dos empezarán juntos."
        }
        return NekoLanguage.isEnglish ? "Your partner is choosing. Your player will wait for both of you." :
            "Tu pareja está eligiendo. La reproducción esperará a que ambos estén listos."
    }
    private var launchDeadline:Task<Void,Never>?
    private var inviteDeadline:Task<Void,Never>?
    private var incomingCode:String?
    private var incomingSentAt:TimeInterval?
    private var published=false
    private(set) var autoPrepared=false
    @Published private(set) var hasHouseholdInvite=false
    @Published private(set) var invitingProfile=""
    @Published var householdStatus=""
    enum Delivery { case link, sending, sent }
    @Published private(set) var delivery:Delivery = .link
    var publishInvite:((String?)->Void)?
    var refreshHousehold:(()->Void)?
    @Published private(set) var phase:Phase = .idle
    @Published private(set) var host=false
    @Published private(set) var remote=false
    @Published private(set) var invitation=""
    @Published var joinPreview:String?
    var roomLink:String {DuoInvitation.link(invitation)}
    func previewInvitation(_ text:String?){
        guard phase == .idle else{return}
        joinPreview=text ?? ""
    }
    @Published private(set) var status=""
    @Published private(set) var current:DuoMovie?
    @Published private(set) var offer:DuoMovie?
    @Published private(set) var meReady=false
    @Published private(set) var peerReady=false
    @Published private(set) var peerLoaded=false
    @Published private(set) var countdown=0
    @Published private(set) var active=false
    @Published private(set) var paused=true
    @Published private(set) var stalled=false
    @Published private(set) var peerWaiting=false
    @Published private(set) var messages=[DuoNote]()
    @Published private(set) var replyingTo:UUID?
    @Published private(set) var myBreak:UUID?
    @Published private(set) var partnerAway=false
    @Published private var confirmedBreak:UUID?
    var breakScope:UUID? {active && matches && (!ended || supportsPlans) && !advancing ? ticket:nil}
    var canPauseForBreak:Bool {!ended && breakScope != nil && myBreak==nil && !(requested?.paused ?? paused)}
    var canResumeBreak:Bool {
        !ended && breakScope != nil && myBreak != nil && myBreak==confirmedBreak &&
            paused && requested==nil && !partnerAway && !peerWaiting && !stalled
    }
    @Published private(set) var supportsReplies=false
    private var partnerName=""
    @Published private(set) var latency:Int?
    @Published private(set) var nextNumber:String?
    @Published private(set) var marathon=false
    @Published private(set) var peerNext:String?
    @Published private(set) var advancing=false
    @Published private(set) var ended=false
    @Published private(set) var peerEnded=false
    @Published private(set) var supportsPlans=false
    @Published private(set) var myPlan:DuoPlan?
    @Published private(set) var peerPlan:DuoPlan?
    @Published private var manualNext:String?
    @Published private var partnerChoice:String?
    private var hereExpiry:Task<Void,Never>?
    private var peerHereExpiry:Task<Void,Never>?
    private var incomingIdentity:String?
    private var nextDeadline:Task<Void,Never>?
    @Published var muted=false
    var display:(([String:Any])->Void)?
    var notify:(()->Void)?
    private var link:DuoLink?
    private var sample:DuoSample?
    private var deferredNotes=[DuoPacket]()
    private var lastAnimated:(mine:Bool,time:Double)?
    private var ticket:UUID? {
        didSet {
            if oldValue != ticket {resetPlans()}
            lastReaction = 0
            lastPeerAnimation = 0
            lastAnimated=nil
            deferredNotes.removeAll()
        }
    }
    @Published private(set) var joining=false
    private var timer:Task<Void,Never>?
    private var recovery:Task<Void,Never>?
    private var refill:Task<Void,Never>?
    private var checkingMotion=false
    private var refillPoint=0.0
    private var rangesSeen=false
    private var recoveredAt:Double?
    // Allow a single in-flight playback sample before holding a scene note.
    private static let spoilerWindow = 1.5
    private static let reactionInterval = 0.32
    private var lastUpdate=0.0,lastPing=0.0,lastReaction=0.0,lastPeerAnimation=0.0
    private var joinedAt=0.0
    private var outstandingPing:Double?
    private var transit=DuoTransit()
    private var clockTime=0.0
    private var target=DuoClock(seconds:0,speed:1,paused:true)
    // Local transport controls take effect before the host's round trip. Keep
    // only the newest request and never wait beyond the relay's response window.
    private var pending:(clock:DuoClock,sent:Double)?
    private var requested:DuoClock? {
        guard let pending,now-pending.sent<5 else{return nil}
        return pending.clock
    }
    private var now:Double {ProcessInfo.processInfo.systemUptime}
    var matches:Bool {
        guard let offer,let current else{return false}
        return current.id==offer.id && abs(current.duration-offer.duration)<=3
    }
    var wrongCut:Bool {offer != nil && offer?.id==current?.id && !matches}
    var canOpen:Bool {!host && offer?.shareable==true && !matches && !wrongCut}
    private var awaitingFirstVideo:Bool {
        guard host,case .host=initialLaunch else{return false}
        return true
    }
    var holding:Bool {awaitingFirstVideo || advancing || (matches && (active || meReady || host || joining))}
    var playingTogether:Bool {active && !ended && !paused && !peerWaiting && !stalled}
    var automatic:Bool {initialLaunch != nil}
    var preparing:Bool {automatic && sample != nil && !readyToStart && (host || matches)}
    var invitationHeading:String {
        if invitingProfile.isEmpty {
            return NekoLanguage.isEnglish ? "Your household is waiting" : "Te esperan en casa"
        }
        return NekoLanguage.isEnglish ? "\(invitingProfile) invited you" : "\(invitingProfile) te invita"
    }
    var acceptLabel:String {
        NekoLanguage.isEnglish ? "Join room" : "Entrar a la sala"
    }
    var waitingHeading:String {
        switch delivery {
        case .link: return NekoLanguage.text("Invite your partner")
        case .sending: return NekoLanguage.isEnglish ? "Sending invitation…" : "Enviando invitación…"
        case .sent: return NekoLanguage.isEnglish ? "Invitation sent" : "Invitación enviada"
        }
    }
    var pickLabel:String {
        NekoLanguage.isEnglish ? "Choose for both of us" : "Elegir para los dos"
    }
    var browseLabel:String {
        NekoLanguage.isEnglish ? "Keep browsing" : "Seguir explorando"
    }
    var waitingHint:String {
        NekoLanguage.isEnglish
            ? "Keep browsing while you wait. You can pick a title together once you’re both here."
            : "Puedes seguir explorando mientras esperas. Si aún no tienen título, elijan juntos cuando estén los dos."
    }
    var startDetail:String {
        if hasHouseholdInvite {return launchHint}
        return NekoLanguage.isEnglish
            ? "Other profiles on this account receive an invitation. For a different account, share a private code."
            : "Los demás perfiles de esta cuenta recibirán una invitación. Si usan cuentas distintas, comparte un código privado."
    }
    var sharingHint:String {
        NekoLanguage.isEnglish
            ? "Send the link privately or scan the QR with your phone. Only one person can join."
            : "Envía el enlace en privado o escanea el QR con tu celular. Solo puede entrar una persona."
    }
    var launchHint:String {
        if host {
            if sample?.locator != nil {
                return NekoLanguage.isEnglish
                    ? "Video paused. You’ll start together after the countdown."
                    : "Vídeo en pausa. Empezarán juntos tras la cuenta atrás."
            }
            if phase != .paired {return waitingHint}
            return NekoLanguage.isEnglish ? "You’re both here. Pick a title or pass the turn."
                : "Ya están los dos. Elige un título o pasa el turno."
        }
        if phase == .paired {
            return NekoLanguage.isEnglish ? "Your partner is choosing. You can chat while you wait."
                : "Tu pareja está eligiendo. Pueden chatear mientras esperan."
        }
        return NekoLanguage.isEnglish
            ? "You can join before choosing a title. If you’re already watching something, you decide when to switch."
            : "Pueden elegir qué ver dentro de la sala. Si ya ves otro video, tú decides cuándo cambiar."
    }

    func destination(_ target:DuoInvitation)->String {
        if target.remote && target.address==relayAddress {
            return NekoLanguage.isEnglish ? "Private Neko room":"Sala privada de Neko"
        }
        return target.address
    }
    var invitationAdvice:String {
        NekoLanguage.isEnglish ? "Only join if you know who sent this invitation.":
            "Únete solo si conoces a quien te envió la invitación."
    }
    private func managedInvitation(_ code:String)->DuoInvitation? {
        guard let invite=DuoInvitation.parse(code),invite.remote,invite.address==relayAddress else{return nil}
        return invite
    }
    static func concurrentInvite(sentAt:TimeInterval?,started:TimeInterval,now:TimeInterval)->Bool {
        guard let sentAt else{return false}
        return abs(started-sentAt)<=15 && (0...25).contains(now-started) && abs(now-sentAt)<=25
    }
    func householdInvite(_ code:String?,from name:String="",sentAt:TimeInterval?=nil){
        guard phase == .idle,let code,let invite=managedInvitation(code) else{
            inviteDeadline?.cancel();inviteDeadline=nil
            incomingCode=nil;incomingSentAt=nil
            if hasHouseholdInvite {hasHouseholdInvite=false;invitingProfile=""}
            return
        }
        let profile=duoText(name,limit:40)
        if invitingProfile != profile {invitingProfile=profile}
        guard incomingCode != code else{return}
        incomingCode=code;incomingSentAt=sentAt;hasHouseholdInvite=true
        inviteDeadline?.cancel()
        let remaining=max(0,Double(invite.expires)-Date().timeIntervalSince1970)
        inviteDeadline=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(remaining))}catch{return}
            self?.householdInvite(nil)
        }
    }
    func startTogether(){
        guard phase == .idle else{return}
        if let incomingCode {
            // The invitation may arrive just before the user taps Invite.
            // Leave older and undated invitations on screen for explicit review.
            let now=Date().timeIntervalSince1970
            if Self.concurrentInvite(sentAt:incomingSentAt,started:now,now:now) {acceptTogether(incomingCode)}
            return
        }
        connect(host:true,invite:.make(address:relayAddress,remote:true),automatic:true)
    }
    // The caller delivers this invitation through a single recipient's inbox.
    // Never consume a pending household invitation or broadcast a private room.
    func startDirected(toFriend:Bool=false) {
        guard phase == .idle else{return}
        delivery=toFriend ? .sending:.link
        connect(host:true,invite:.make(address:relayAddress,remote:true),automatic:true,directed:true)
    }
    func markInvitationSent() {
        guard host,phase == .waiting,delivery == .sending else{return}
        delivery = .sent
    }
    func pickTogether() {
        guard phase == .paired,host,!continuationBlocked else{return}
        if canChooseNext,let ticket {
            display?(["kind":"pick","after":ticket.uuidString])
            return
        }
        guard offer==nil,current==nil,automatic || continuing else{return}
        display?(["kind":"pick"])
    }
    func acceptHousehold(){
        guard let incomingCode else{return}
        acceptTogether(incomingCode)
    }
    func acceptTogether(_ code:String,replacingCurrent:Bool=false){
        guard phase == .idle else{return}
        guard let invite=managedInvitation(code) else{
            if incomingCode==code {householdInvite(nil)}
            status=NekoLanguage.text("This code is incorrect or expired. Ask for another invitation.")
            return
        }
        connect(host:false,invite:invite,automatic:true,replacingCurrent:replacingCurrent)
    }
    private func unpublish(){
        if published {published=false;publishInvite?(nil)}
        householdStatus=""
    }
    private func stopLaunch(){
        initialLaunch=nil
        launchDeadline?.cancel();launchDeadline=nil
    }
    private func armLaunch(_ launch:Launch,seconds:Int){
        stopLaunch()
        initialLaunch=launch
        launchDeadline=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(seconds))}catch{return}
            guard let self else{return}
            // The invite can expire while an already-paired couple chats.
            // Keep the picker, but discard any old permission to switch videos.
            if self.phase == .paired,self.offer==nil {
                switch self.initialLaunch {
                case .host(nil):return
                case .guest:self.initialLaunch = .guest(replacing:nil);return
                default:break
                }
            }
            self.stopLaunch()
            self.joining=false
            self.status=NekoLanguage.isEnglish
                ? "Automatic start expired. You can still choose a video together."
                : "El inicio automático caducó. Aún pueden elegir un video juntos."
            self.updateMode()
        }
    }
    private var readyToStart:Bool {
        guard let sample else{return false}
        guard !sample.waiting,!sample.seeking,refill==nil else{return false}
        #if os(iOS)
        // Paused WKWebView video may stay at HAVE_METADATA until the
        // first play command. A real stall will still pause both clocks.
        if sample.paused && sample.readyState==1 {return true}
        #endif
        return (sample.readyState ?? 2)>=2
    }
    private func proposeFirstVideo(){
        guard case .host(let expected)=initialLaunch,host,!continuationBlocked,let sample else{return}
        guard sample.locator != nil,expected == nil || expected==sample.identity else{stopLaunch();updateMode();return}
        if phase != .paired || !readyToStart {
            if expected==nil {initialLaunch = .host(sample.identity)}
            // There is no negotiated offer yet. Pause only this public locator
            // locally, without transmitting its title or advancing either clock.
            if !sample.paused {
                display?(["kind":"sync","seconds":sample.position,"paused":true,"speed":sample.speed,
                          "force":false,"waiting":true,"identity":sample.identity])
            }
            return
        }
        stopLaunch()
        guard current?.shareable==true,offer==nil else{return}
        propose(continuing:sharedIdentity != nil)
        autoPrepared=true
        toggleReady()
    }
    private func acceptFirstVideo(_ id:UUID,previous:String?=nil,replacing:String?=nil){
        guard offer?.shareable==true,!wrongCut else{return}
        if matches,current?.shareable==true {
            armLaunch(.opening(id,replacing:nil),seconds:90)
            updateMode()
            readyFirstVideo()
        }
        else if (sample==nil || sample?.identity==previous || sample?.identity==replacing),canOpen {
            armLaunch(.opening(id,replacing:sample?.identity),seconds:90)
            updateMode()
            // Never treat a viewer's previous solo video as a shared episode.
            // WebKit independently verifies their acceptance and current player.
            openOffer(previous:previous)
        }
    }
    private func readyFirstVideo(){
        guard case .opening(let expected,_)=initialLaunch,expected==ticket,matches,
              readyToStart else{return}
        stopLaunch()
        guard current?.shareable==true,!meReady else{return}
        autoPrepared=true
        toggleReady()
    }

    func create(address:String=""){
        let url=address.trimmingCharacters(in:.whitespacesAndNewlines)
        guard url.isEmpty || DuoRelay.valid(url) else{status=NekoLanguage.text("Check the secure relay address.");return}
        connect(host:true,invite:.make(address:url,remote:!url.isEmpty))
    }
    func join(_ code:String){
        guard let v=DuoInvitation.parse(code.trimmingCharacters(in:.whitespacesAndNewlines)) else{status=NekoLanguage.text("This code is incorrect or expired. Ask for another invitation.");return}
        connect(host:false,invite:v,automatic:v.remote && v.address==relayAddress)
    }
    private func connect(host:Bool,invite:DuoInvitation,automatic:Bool=false,directed:Bool=false,
                         replacingCurrent:Bool=false){
        guard phase == .idle else{return}
        partnerName = !host && incomingCode==invite.text ? invitingProfile:""
        householdInvite(nil)
        householdStatus=""
        let channel=DuoLink(host:host,invitation:invite)
        link=channel
        self.host=host;remote=invite.remote;status="";phase = .connecting
        if automatic {
            let replacing=replacingCurrent && sample?.locator != nil ? sample?.identity:nil
            armLaunch(host ? .host(sample?.identity) : .guest(replacing:replacing),seconds:600)
            updateMode()
            proposeFirstVideo()
        }
        channel.onReady={ [weak self] code in
            guard let self else{return}
            self.invitation=code;self.phase = .waiting
            if automatic,host,!directed,let publish=self.publishInvite {
                self.published=true
                publish(code)
            }
        }
        channel.onClose={ [weak self] reason in self?.leave(reason) }
        channel.onMessage={ [weak self] bytes in self?.receive(bytes) }
        channel.onPair={ [weak self] in
            guard let self else{return}
            self.joinedAt=self.now
            self.transit=DuoTransit()
            self.phase = .paired;self.invitation="";self.refresh()
            self.unpublish()
            self.updateMode()
            self.ping()
            self.proposeFirstVideo()
            if self.host && self.automatic && self.current==nil {self.notify?()}
        }
        channel.start()
    }
    func leave(_ reason:String=""){
        guard phase != .idle else{status=reason;return}
        sharedIdentity=nil
        link?.close();link=nil
        unpublish()
        stopLaunch()
        clearOffer()
        phase = .idle;invitation="";status=reason;latency=nil
        host=false;remote=false;delivery = .link;messages=[];replyingTo=nil;muted=false;nextNumber=nil
        supportsReplies=false;supportsPlans=false;manualNext=nil;resetPlans();partnerName=""
        current=nil
        updateMode()
        if !reason.isEmpty {notify?()}
    }
    private func updateMode(){
        display?(["kind":"room","paired":phase == .paired,"holding":holding,"ticket":ticket?.uuidString ?? "",
                  "host":host,"automatic":automatic,"waiting":phase == .connecting || phase == .waiting,
                  "follow":host && (continuing || automatic) && !continuationBlocked,"continuing":continuing,
                  "decisions":supportsPlans,"blockPick":continuationBlocked,"canPick":canChooseNext,
                  "countdown":countdown,"active":active])
    }
    private func send(_ packet:DuoPacket){
        var packet=packet
        // Advertise in an existing packet so older peers can ignore the field.
        if packet.kind == .ping || packet.kind == .pong {
            packet.supportsReplies=true
            packet.supportsPlans=true
        }
        switch packet.kind {
        case .pong,.start,.state:packet.sentAt=now-joinedAt
        default:break
        }
        guard phase == .paired,let data=try? JSONEncoder().encode(packet) else{return}
        link?.send(data)
    }
    private func ping(){
        lastPing=now
        // The echo only needs a unique token. Milliseconds round-trip exactly
        // even through JSON decoders with different decimal representations.
        outstandingPing=((lastPing-joinedAt)*1000).rounded()
        send(.init(.ping,seconds:outstandingPing))
    }
    private func refresh(){
        let movie=sample?.movie(room:link?.invitation.room ?? "")
        let value=movie?.valid==true ? movie:nil
        if current != value {current=value}
        let choice=value?.shareable==true ? sample?.manualNext:nil
        if manualNext != choice {
            manualNext=choice
            if myPlan == .next {setPlan(nil)}
        }
        let next=value?.shareable==true ? sample?.next:nil
        if nextNumber != next {
            nextNumber=next
            if marathon && !advancing && matches {publishConsent()}
        }
    }

    func input(_ action:String,_ value:Any?=nil){
        if action=="reset" {joinPreview=nil;sample=nil;householdInvite(nil);householdStatus="";leave();return}
        if advancing && (action=="duoError" || action=="screen") {
            sample=nil;refresh();cancelAdvance();return
        }
        if action=="duoError" {stopLaunch();joining=false;status=NekoLanguage.text("Couldn't open this. Find the same episode in Neko.");updateMode();return}
        let d=value as? [String:Any] ?? [:]
        if action=="tvContinue" {
            if active,matches,let requested=value as? Bool {setMarathon(requested)}
            return
        }
        if action=="tvReaction" {
            if active,matches,let name=value as? String,let sticker=DuoReaction(rawValue:name){react(sticker)}
            return
        }
        if action=="duoAction" {
            guard active, !ended, matches,let seconds=d["seconds"] as? Double,let speed=d["speed"] as? Double,
                  d["paused"] is Bool,let type=d["type"] as? String,["rate","seek","pause","play"].contains(type) else{return}
            let intent=type=="pause" ? true:type=="play" ? false:(requested?.paused ?? paused)
            command(.init(seconds:seconds,speed:speed,paused:intent,force:type=="seek"))
            return
        }
        guard action=="pulse" || action=="screen" else{return}
        let wasMatching=matches
        let mode=d["mode"] as? String
        let next=action=="pulse" ? DuoSample(d):nil
        if joining,case .opening(let expected,let replacing?)=initialLaunch,
           expected==ticket,next?.identity==replacing {return}
        if advancing {
            if mode=="loading" || (mode=="media" && next==nil) {return}
            guard let next,next.identity==incomingIdentity else {cancelAdvance();return}
            let previous=sample
            sample=next;refresh()
            observeRefill(after:previous)
            prepareNext()
            return
        }
        if active && wasMatching && mode=="ended",
           supportsPlans || (agreed && d["duoNext"] as? String==nextNumber),
           let source=offer?.source,let slug=offer?.slug,let part=offer?.number,
           d["source"] as? String==source,d["slug"] as? String==slug,d["number"] as? String==part {
            if !ended {
                // A sleep timer, a hidden screen or a changed catalogue can
                // revoke permission between the last frame and the end pulse.
                if nextNumber != DuoSample.following(d["duoNext"],after:part) {
                    nextNumber=nil
                    if marathon {marathon=false;publishConsent()}
                }
                if manualNext != DuoSample.following(d["duoPlanNext"] ?? d["duoNext"],after:part) {
                    manualNext=nil
                    if myPlan == .next {setPlan(nil)}
                }
                ended=true
                send(.init(.finished,ticket:ticket,text:marathon ? nextNumber:nil))
                updateMode()
                reconcilePlans()
                if showPlans {notify?()}
            }
            return
        }
        if ended || (peerEnded && (next?.identity != sample?.identity || (!supportsPlans && next?.next != peerNext))) {cancelAdvance()}
        if phase == .paired && wasMatching && (mode=="loading" || (mode=="media" && next==nil)),
           let previous=sample,let source=d["source"] as? String,let slug=d["slug"] as? String,let number=d["number"] as? String,
           previous.identity=="\(source)/\(slug)/\(number)" {
            recover()
            return
        }
        let reloaded=recovery != nil
        recovery?.cancel();recovery=nil
        if joining && (mode=="error" || mode=="external") {input("duoError")}
        let previous=sample
        sample=next
        observeRefill(after:previous)
        if case .host(.some)=initialLaunch,action=="screen" {
            // Browsing while waiting must not cancel the room's pause gate.
            // Forget the old title so it can never be offered after dismissal.
            if phase == .waiting || phase == .connecting {initialLaunch = .host(nil)}
            else {stopLaunch();updateMode()}
        }
        guard phase == .paired else{proposeFirstVideo();return}
        refresh()
        if host,sharedIdentity != nil,!continuationBlocked,offer==nil,!automatic,let next,next.locator != nil,
           previous?.identity != next.identity,d["duoFollow"] as? Bool == true {
            armLaunch(.host(next.identity),seconds:90)
        }
        proposeFirstVideo()
        if next != nil,!matches {
            if joining {joining=false}
            if case .opening=initialLaunch {stopLaunch()}
        }
        if !matches {
            if wasMatching {
                if host {withdraw(keepSession:!continuationBlocked,finished:mode=="ended")}
                else {
                    send(.init(.loaded,ticket:ticket,flag:false))
                    resetSync()
                }
            }
            return
        }
        if !host && !wasMatching {
            status=""
            send(.init(.loaded,ticket:ticket,flag:true))
            joining=false
            updateMode()
        }
        readyFirstVideo()
        guard let sample else{return}
        if !active {
            if holding && !sample.paused {hold()}
            return
        }
        if !deferredNotes.isEmpty {
            let ready=deferredNotes.filter{($0.seconds ?? 0)<=sample.position+Self.spoilerWindow}
            deferredNotes.removeAll{($0.seconds ?? 0)<=sample.position+Self.spoilerWindow}
            for note in ready {showNote(note)}
        }
        if now-lastPing>8 {ping()}
        if updateWait(reloaded:reloaded) {return}
        if host && !peerEnded && !sample.seeking && now-lastUpdate>=0.88 {
            if playingTogether && !sample.paused {setTarget(.init(seconds:sample.seconds,speed:sample.speed,paused:false))}
            broadcast(force:false,local:sample.paused != !playingTogether && !stalled)
        }
    }

    private func clearRefill(){
        refill?.cancel()
        refill=nil
        checkingMotion=false
    }
    // A decoded frame can raise readyState to 4 while the requested range is
    // still empty. Hold the other screen only after a real wait or seek. A
    // moving playhead also proves recovery for streams with opaque ranges.
    private func observeRefill(after previous:DuoSample?){
        if previous?.identity != sample?.identity {clearRefill();rangesSeen=false}
        guard let sample,let ahead=sample.ahead,sample.readyState != nil else{clearRefill();return}
        if ahead>=0.8*sample.speed {rangesSeen=true}
        guard (active && !sample.paused) || automatic || advancing,!sample.seeking,!sample.waiting,
              ahead+0.05<min(0.8*sample.speed,sample.duration-sample.seconds) else{clearRefill();return}
        if refill != nil {
            if abs(sample.seconds-refillPoint)>0.2 {clearRefill()}
            return
        }
        guard previous?.identity==sample.identity,
              previous?.waiting==true || previous?.seeking==true else{return}
        refillPoint=sample.seconds
        let delay=rangesSeen && ahead==0 ? 16.0:1.45
        // A quick local seek often lands before WebKit refreshes its ranges.
        // Allow two timeupdates to confirm motion. A real wait or a previously
        // blocked peer keeps the existing hold throughout recovery.
        let probe=active && !stalled && !peerWaiting && previous?.seeking==true &&
            previous?.waiting != true && (sample.readyState ?? 0)>=3
        let grace=probe ? max(0.62,0.28/sample.speed+0.3):0
        checkingMotion=probe
        refill=Task { @MainActor [weak self] in
            if probe {
                do {try await Task.sleep(for:.seconds(grace))}catch{return}
                guard let self,!Task.isCancelled else{return}
                self.checkingMotion=false
                _=self.updateWait(reloaded:false)
            }
            do {try await Task.sleep(for:.seconds(delay-grace))}catch{return}
            guard let self,!Task.isCancelled else{return}
            self.refill=nil
            if self.active {_=self.updateWait(reloaded:false)}
            else if self.advancing {self.prepareNext()}
            else if self.automatic {self.proposeFirstVideo();self.readyFirstVideo()}
        }
    }
    private func updateWait(reloaded:Bool)->Bool {
        guard let sample,active,matches else{return false}
        let wait=sample.waiting || (refill != nil && !checkingMotion)
        guard stalled != wait else{return false}
        let position=bufferPosition(waiting:wait,at:sample.seconds)
        stalled=wait
        setTarget(position)
        if !host {recoveredAt=playingTogether ? now:nil}
        send(.init(.wait,ticket:ticket,flag:wait,seconds:wait ? position.seconds:nil))
        if host {broadcast(force:reloaded,local:true)}
        else {
            // Both players can run dry together. A guest that recovers
            // first must hold now, before the host receives its recovery.
            if !wait && peerWaiting {apply(position)}
            if reloaded {send(.init(.resync,ticket:ticket))}
        }
        return true
    }

    // A plan is an explicit statement in one room, never a device activity
    // tracker. A single next-episode choice expires at the next proposal.
    var canPlan:Bool {phase == .paired && supportsPlans && !advancing && (offer==nil || (matches && active))}
    var showPlans:Bool {canPlan && ended}
    var continuationBlocked:Bool {
        myPlan == .done || peerPlan == .done || myBreak != nil || partnerAway
    }
    var canChooseNext:Bool {host && showPlans && peerEnded && !continuationBlocked && continuing}
    var planOptions:[DuoPlan] {
        guard canPlan else{return []}
        if myBreak != nil {return [.here]}
        return DuoPlan.allCases.filter {choice in
            choice != .next || (active && manualNext != nil)
        }
    }
    var peerStatus:String {
        let en=NekoLanguage.isEnglish
        guard phase == .paired else {
            return phase == .connecting ? (en ? "Connecting…":"Conectando…") :
                phase == .waiting ? (en ? "Waiting to join":"Esperando a tu pareja") :
                (en ? "Room closed":"Sala cerrada")
        }
        if partnerAway {return en ? "Be right back":"Ya vuelve"}
        if peerWaiting && !peerEnded {return en ? "Buffering":"Cargando el vídeo"}
        if advancing {return en ? "Opening next episode":"Abriendo el siguiente"}
        switch peerPlan {
        case .here:return en ? "Just checked in":"Acaba de responder"
        case .next:return en ? "Wants the next one":"Quiere el siguiente"
        case .choose:return en ? "Wants a different title":"Quiere ver otra cosa"
        case .done:return en ? "Done for today":"Lo deja por hoy"
        case nil:break
        }
        if peerEnded {return en ? "Finished watching":"Ya terminó"}
        if active {
            if ended {return en ? "Hasn’t finished yet":"Aún no termina"}
            if paused {return en ? "Paused":"En pausa"}
            if stalled {return en ? "Waiting for you":"Te espera"}
            return en ? "Watching together":"Viendo contigo"
        }
        if peerReady {return en ? "Ready":"Todo listo"}
        if offer != nil && !peerLoaded {return en ? "Hasn’t opened it yet":"Aún no abrió el vídeo"}
        return en ? "In the room":"En la sala"
    }
    var planHint:String {
        let en=NekoLanguage.isEnglish
        if myPlan == .done {return en ? "I’ll keep the room open until you leave.":"La sala seguirá abierta hasta que salgas."}
        if peerPlan == .done {return en ? "You can say goodnight in chat.":"Pueden despedirse por el chat."}
        if myBreak != nil || partnerAway {return en ? "The next episode will wait.":"El próximo episodio esperará."}
        if ended && !peerEnded {return en ? "Let’s wait for the other screen to finish.":"Esperemos a que termine la otra pantalla."}
        if myPlan == .choose || peerPlan == .choose {
            if active && !ended {return en ? "You can pick a different title after this one.":"Al terminar podrán elegir otro título."}
            return host ? (en ? "Pick a title to watch together.":"Elige qué ver juntos.") :
                (en ? "Suggest a title in chat. Your partner can open it.":"Propón un título por el chat. Tu pareja podrá abrirlo.")
        }
        if let local=localContinuation,let other=peerContinuation {
            if local != other {return NekoLanguage.text("The next episodes don't match")}
            return en ? "Episode \(local) starts when both screens finish." :
                "El episodio \(local) empezará cuando ambos terminen."
        }
        if myPlan == .next {return en ? "Waiting for your partner’s choice.":"Esperando la decisión de tu pareja."}
        if peerPlan == .next && manualNext==nil {
            return en ? "No next episode is available on this screen.":"Aquí no hay otro episodio disponible."
        }
        if let number=manualNext,active {
            return en ? "Episode \(number) needs both of you.":"Para ver el episodio \(number) deben aceptar los dos."
        }
        return en ? "What would you like to do?":"¿Qué quieren hacer?"
    }
    private func resetPlans(){
        hereExpiry?.cancel();hereExpiry=nil
        peerHereExpiry?.cancel();peerHereExpiry=nil
        myPlan=nil;peerPlan=nil;partnerChoice=nil
    }
    private func expireCheckIn(mine:Bool)->Task<Void,Never>{
        Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(60))}catch{return}
            guard let self,!Task.isCancelled else{return}
            if mine {
                if self.myPlan == .here {self.setPlan(nil)}
            }else if self.peerPlan == .here {self.peerPlan=nil}
        }
    }
    func setPlan(_ plan:DuoPlan?){
        guard canPlan,plan==nil || planOptions.contains(where:{$0==plan}),plan != myPlan else{return}
        if plan == .here,myBreak != nil {
            returnFromBreak(resume:false)
            guard canPlan else{return}
        }
        if let plan,plan != .here,marathon {
            marathon=false
            publishConsent()
        }
        hereExpiry?.cancel()
        myPlan=plan
        if plan == .here {hereExpiry=expireCheckIn(mine:true)}
        var packet=DuoPacket(.ping,ticket:ticket)
        packet.plan=plan?.rawValue ?? ""
        if plan == .next {packet.planNumber=manualNext}
        send(packet)
        updateMode()
        reconcilePlans()
    }
    private func receivePlan(_ packet:DuoPacket){
        guard canPlan,packet.ticket==ticket,let value=packet.plan else{return}
        let plan=DuoPlan(rawValue:value)
        guard value.isEmpty || plan != nil else{return}
        var number:String?
        if plan == .next {
            guard let part=offer?.number,
                  let valid=DuoSample.following(packet.planNumber,after:part) else{return}
            number=valid
        }
        guard plan != peerPlan || number != partnerChoice else{return}
        peerHereExpiry?.cancel()
        peerPlan=plan
        partnerChoice=number
        if plan == .here {peerHereExpiry=expireCheckIn(mine:false)}
        updateMode()
        if plan != nil {notify?()}
        reconcilePlans()
    }
    private var localContinuation:String? {
        if myPlan == .choose || myPlan == .done {return nil}
        return myPlan == .next ? manualNext : (marathon ? nextNumber:nil)
    }
    private var peerContinuation:String? {
        if peerPlan == .choose || peerPlan == .done {return nil}
        return peerPlan == .next ? partnerChoice:peerNext
    }
    private var agreedNumber:String? {
        guard !continuationBlocked,let number=localContinuation,number==peerContinuation else{return nil}
        return number
    }
    private func reconcilePlans(){
        guard !advancing,ended || peerEnded else{return}
        guard agreedNumber != nil else{
            nextDeadline?.cancel();nextDeadline=nil
            return
        }
        if nextDeadline==nil {armDeadline()}
        advanceIfReady()
    }
    var agreed:Bool {marathon && nextNumber != nil && nextNumber==peerNext && agreedNumber != nil}
    var marathonText:String {
        if supportsPlans && (ended || continuationBlocked || myPlan != nil || peerPlan != nil) {return planHint}
        if ended {return NekoLanguage.text("Waiting for the other screen to finish")}
        if agreed {return (NekoLanguage.isEnglish ? "You’ll both continue with episode \(nextNumber ?? "")" : "Ambos seguirán con el episodio \(nextNumber ?? "")")}
        if marathon {return peerNext==nil ? NekoLanguage.text("Your partner needs to turn this on"):NekoLanguage.text("The next episodes don't match")}
        return peerNext==nil ? NekoLanguage.text("Next episode together"):NekoLanguage.text("Your partner wants to keep watching")
    }
    func setMarathon(_ on:Bool) {
        guard matches,!advancing,!on || (!ended && nextNumber != nil) else{return}
        if on,myPlan != .here,myPlan != nil {setPlan(nil)}
        marathon=on
        publishConsent()
        if supportsPlans {reconcilePlans()}
        else if !on {cancelAdvance()}
    }
    private func publishConsent(){
        send(.init(.consent,ticket:ticket,text:marathon ? nextNumber:nil))
    }
    private func armDeadline(){
        nextDeadline?.cancel()
        nextDeadline=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(45))}catch{return}
            self?.cancelAdvance()
        }
    }
    private func clearAdvance(){
        nextDeadline?.cancel();nextDeadline=nil
        ended=false;peerEnded=false;advancing=false;incomingIdentity=nil
    }
    func cancelAdvance(notifyPeer:Bool=true) {
        guard advancing || ended || peerEnded else{return}
        if notifyPeer {send(.init(.halt,ticket:ticket))}
        if continuationBlocked {sharedIdentity=nil}
        clearOffer()
        status=NekoLanguage.text("Joint autoplay stopped. You can choose again.")
    }
    private func advanceIfReady(){
        guard host,agreedNumber != nil,ended,peerEnded else{return}
        let id=UUID()
        send(.init(.advance,ticket:ticket,text:id.uuidString))
        advance(id)
    }
    private func advance(_ id:UUID) {
        guard active,ended,peerEnded,let source=offer?.source,let slug=offer?.slug,
              let previous=sample?.identity,let number=agreedNumber else{return}
        let manual=myPlan == .next
        advancing=true;ended=false;peerEnded=false
        incomingIdentity="\(source)/\(slug)/\(number)"
        sample=nil;current=nil;nextNumber=nil;manualNext=nil;peerNext=nil
        offer=nil;peerLoaded=false;ticket=id
        resetSync()
        armDeadline()
        display?(["kind":"advance","manual":manual,"previous":previous,"source":source,"slug":slug,"number":number,"ticket":id.uuidString])
    }
    private func prepareNext(){
        guard advancing,let current else{return}
        guard current.shareable else{cancelAdvance();return}
        guard readyToStart else{return}
        if host && offer==nil {
            offer=current
            send(.init(.offer,ticket:ticket,movie:current))
        }
        guard offer != nil else{return}
        guard matches else{cancelAdvance();return}
        if !meReady {
            if !host {send(.init(.loaded,ticket:ticket,flag:true))}
            if peerLoaded {toggleReady()}
        }
        if sample?.paused==false {hold()}
    }

    // Keep the proposal when switching providers for the same episode.
    // A long absence or incompatible cut requires both viewers to agree again.
    private func recover(){
        guard recovery==nil else{return}
        clearRefill()
        if countdown>0 || (!active && meReady) {
            resetSync()
            send(.init(.ready,ticket:ticket,flag:false))
        }
        if active && !stalled {
            let position=timeline()
            stalled=true;setTarget(position)
            send(.init(.wait,ticket:ticket,flag:true))
        }
        recovery=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(35))}catch{return}
            guard let self else{return}
            self.input("screen")
            self.status=NekoLanguage.text("The video took too long to resume. Check playback before continuing.")
        }
    }
    func passTurn(){
        guard phase == .paired,host,offer==nil else{return}
        let choosing=awaitingFirstVideo && sample==nil
        if choosing {armLaunch(.guest(replacing:nil),seconds:600)} else {stopLaunch()}
        host=false
        sharedIdentity=nil
        updateMode()
        send(.init(.turn,flag:choosing))
    }
    func propose(continuing:Bool=false){
        guard phase == .paired,host,let current else{return}
        if !continuing {sharedIdentity=nil}
        clearOffer()
        ticket=UUID();offer=current;status=""
        updateMode();hold()
        send(.init(.offer,ticket:ticket,movie:current,flag:continuing))
    }
    func withdraw(keepSession:Bool=false,finished:Bool=false){
        guard host,offer != nil else{return}
        if !keepSession {sharedIdentity=nil}
        send(.init(.withdraw,ticket:ticket,flag:keepSession,text:finished ? "ended":nil))
        clearOffer()
    }
    func openOffer(previous:String?=nil){
        guard !(joining && automatic),canOpen,let source=offer?.source,let slug=offer?.slug,let number=offer?.number,let ticket else{return}
        joining=true;status=""
        display?(["kind":"open","source":source,"slug":slug,"number":number,"ticket":ticket.uuidString,"automatic":automatic,"previous":previous ?? ""])
    }
    func toggleReady(){
        guard matches,!active,recovery==nil else{return}
        if meReady {
            resetSync()
            send(.init(.ready,ticket:ticket,flag:false))
        } else {
            meReady=true
            updateMode()
            hold()
            send(.init(.ready,ticket:ticket,flag:true))
            beginIfReady()
        }
    }
    private func hold(){
        guard matches,let sample else{return}
        apply(.init(seconds:sample.position,speed:sample.speed,paused:true))
    }
    private func resetSync(){
        resetPlans()
        myBreak=nil;confirmedBreak=nil;partnerAway=false
        pending=nil
        recoveredAt=nil
        clearRefill()
        rangesSeen=false
        stopLaunch()
        autoPrepared=false
        if active || countdown>0 {hold()}
        timer?.cancel();timer=nil
        if recovery != nil {recovery?.cancel();recovery=nil;sample=nil;current=nil}
        countdown=0;active=false;meReady=false;peerReady=false;joining=false
        stalled=false;peerWaiting=false;paused=true
        updateMode()
    }
    private func clearOffer(){
        if ended {sample=nil;current=nil;nextNumber=nil;manualNext=nil}
        clearAdvance()
        marathon=false;peerNext=nil
        resetSync()
        offer=nil;ticket=nil;peerLoaded=false;status=""
        updateMode()
    }
    private func beginIfReady(){
        guard host,matches,peerLoaded,meReady,peerReady,!active,countdown==0,let sample else{return}
        let start=DuoClock(seconds:sample.position,speed:sample.speed,paused:true,force:true)
        send(.init(.count,ticket:ticket,clock:start))
        count(start)
    }
    private func count(_ start:DuoClock){
        guard matches,meReady,peerReady,!active,countdown==0 else{return}
        if now-lastPing>2 {ping()}
        apply(start)
        countdown=3
        updateMode()
        timer=Task { @MainActor [weak self] in
            for step in [2,1,0] {
                do {try await Task.sleep(for:.seconds(1))}catch{return}
                guard let self,self.meReady,self.peerReady,self.matches else{return}
                if step>0 {self.countdown=step}
                else if self.host {
                    let play=DuoClock(seconds:start.seconds,speed:start.speed,paused:false)
                    self.activate(play)
                    self.send(.init(.start,ticket:self.ticket,clock:play))
                    if self.marathon {self.publishConsent()}
                }
            }
        }
    }
    private func activate(_ clock:DuoClock){
        pending=nil
        if advancing {
            if nextNumber==nil {marathon=false}
            clearAdvance()
        }
        sharedIdentity=offer?.shareable == true ? sample?.identity:nil
        timer?.cancel();timer=nil;countdown=0;active=true;lastUpdate=now
        setTarget(clock)
        apply(clock)
        updateMode()
        if !host && marathon {publishConsent()}
    }
    private func setTarget(_ clock:DuoClock){
        target=clock;clockTime=now
        let owner=clock.paused ? clock.breakID:nil
        if confirmedBreak != owner {confirmedBreak=owner}
        if paused != clock.paused {paused=clock.paused}
    }
    private func timeline()->DuoClock {
        var state=target
        if playingTogether {state.seconds=min(offer?.duration ?? 86400,state.seconds+max(0,now-clockTime)*state.speed)}
        state.force=false
        state.commandID=nil
        return state
    }
    // Freeze on the starved screen's media position. A late wait packet from
    // before a seek must never pull both players back across that seek.
    private func bufferPosition(waiting:Bool,at seconds:Double?)->DuoClock {
        var position=timeline()
        if waiting,playingTogether,let seconds,(0...(offer?.duration ?? 0)).contains(seconds),
           abs(position.seconds-seconds)<=1.25*position.speed {
            position.seconds=seconds
        }
        return position
    }
    // Project only a moving host clock. Store this corrected position as
    // well as rendering it, so a guest pause cannot jump back by half an RTT.
    private func received(_ clock:DuoClock,sentAt:Double?)->DuoClock {
        guard !clock.paused,!peerWaiting,!stalled else{return clock}
        var state=clock
        let delay=transit.age(of:sentAt,at:now,latency:latency)
        state.seconds=min(offer?.duration ?? 86400,clock.seconds+delay*clock.speed)
        // After an underrun the host may present several frames before its
        // next pulse. Catch up once inside a known forward range. Outside the
        // recovery window regular playback keeps the gentle rate correction.
        let settling=recoveredAt.map{now-$0<2.5} ?? false
        if let sample,!sample.seeking,(sample.readyState ?? 0)>=3,
           (paused && sample.paused || settling && now-sample.time<1.6),
           state.seconds-sample.position>0.3,
           state.seconds-sample.seconds+0.2*clock.speed<=(sample.ahead ?? 0) {
            state.force=true
            recoveredAt=nil
        }
        return state
    }
    private func apply(_ clock:DuoClock){
        guard matches,!ended,clock.valid,let sample else{return}
        // Let a buffering player recover.
        let stop=clock.paused || (peerWaiting && !stalled)
        if stalled && !stop && !clock.force {return}
        let position=min(sample.duration,clock.seconds)
        display?(["kind":"sync","seconds":position,"paused":stop,"speed":clock.speed,"force":clock.force,"waiting":peerWaiting || stalled,"identity":sample.identity])
    }
    private func broadcast(force:Bool,local:Bool,reply:UUID?=nil){
        var state=timeline()
        state.force=force
        state.commandID=reply
        lastUpdate=now
        if local {apply(state)}
        send(.init(.state,ticket:ticket,clock:state))
    }
    private func command(_ clock:DuoClock,fromPeer:Bool=false){
        guard active,matches,clock.valid,clock.seconds<=(offer?.duration ?? 0)+3 else{return}
        if host {
            var next=clock
            if let owner=clock.breakID {
                // Treat break controls as conditional pause/play, never as
                // a seek or rate change. Reject stale replies with a fresh clock.
                next=timeline()
                let allowed=clock.paused ? !paused :
                    (paused && confirmedBreak==owner && !stalled && !peerWaiting &&
                        (fromPeer ? myBreak==nil : !partnerAway))
                if allowed {
                    next.paused=clock.paused
                    next.breakID=clock.paused ? owner:nil
                }
            }
            setTarget(next)
            broadcast(force:next.force,local:true,reply:clock.commandID)
        }
        else {
            var request=clock
            request.commandID=UUID()
            pending=(request,now)
            send(.init(.control,ticket:ticket,clock:request))
        }
    }
    func togglePlayback(){
        var clock=requested ?? timeline()
        clock.breakID=nil
        clock.paused.toggle()
        command(clock)
    }
    func resync(){
        guard active,matches else{return}
        if host {broadcast(force:true,local:true)}
        else {send(.init(.resync,ticket:ticket))}
    }

    func canReturn(to note:DuoNote)->Bool {
        active && !ended && !advancing && matches && note.at != nil && note.ticket==ticket && messages.contains{$0.id==note.id}
    }
    func returnTo(_ note:DuoNote){
        guard canReturn(to:note),let at=note.at else{return}
        let state=requested ?? target
        command(.init(seconds:Double(at),speed:state.speed,paused:state.paused,force:true))
    }
    func takeBreak(pause:Bool=true){
        guard breakScope != nil,myBreak==nil else{return}
        let shouldPause=pause && canPauseForBreak
        let id=UUID()
        myBreak=id
        if myPlan == .here || myPlan == .next {setPlan(nil)}
        if ended && marathon {setMarathon(false)}
        updateMode()
        reconcilePlans()
        if shouldPause {
            var clock=timeline()
            clock.paused=true
            clock.breakID=id
            command(clock)
        }
        let notice:DuoBreakNotice=shouldPause ? .pause:.away
        sendChat(notice.text,notice:notice)
    }
    func returnFromBreak(resume:Bool){
        guard breakScope != nil,let id=myBreak else{return}
        if resume && canResumeBreak {
            var clock=timeline()
            clock.paused=false
            clock.breakID=id
            command(clock)
        }
        myBreak=nil
        sendChat(DuoBreakNotice.back.text,notice:.back)
        updateMode()
        reconcilePlans()
    }
    func original(_ id:UUID?)->DuoNote? {
        guard let id else{return nil}
        return messages.first{$0.id==id && $0.addressable}
    }
    func beginReply(to note:DuoNote){
        guard phase == .paired,supportsReplies,original(note.id) != nil else{return}
        replyingTo=note.id
    }
    func cancelReply(){replyingTo=nil}
    func chat(_ text:String){sendChat(text,notice:nil)}
    private func sendChat(_ text:String,notice:DuoBreakNotice?){
        let value=duoText(text,limit:240)
        guard phase == .paired,!value.isEmpty else{return}
        // Availability is immediate. A pause can otherwise leave the other
        // viewer just short of the chat timestamp until playback resumes.
        let stamp=active && notice==nil ? sample?.position:nil,id=UUID()
        // A reference contains only the room-local ID. Never serialize a
        // duplicate of a quote or send a preview before its scene is visible.
        let reply=notice==nil ? replyingTo:nil
        if reply != nil {cancelReply()}
        append(true,value,nil,stamp,proposal:ticket,id:id,notice:notice,replyTo:reply)
        var packet=DuoPacket(.chat,ticket:ticket,seconds:stamp,text:value,noteID:id)
        packet.replyTo=reply
        packet.breakNotice=notice?.rawValue
        send(packet)
    }
    func react(_ reaction:DuoReaction){
        guard phase == .paired,now-lastReaction>=Self.reactionInterval else{return}
        lastReaction=now
        let stamp=active ? sample?.position:nil,id=UUID()
        append(true,reaction.label,reaction,stamp,proposal:ticket,id:id)
        send(.init(.reaction,ticket:ticket,seconds:stamp,text:reaction.rawValue,noteID:id))
    }
    func react(_ reaction:DuoReaction,to note:DuoNote){
        guard phase == .paired,supportsReplies,let i=messages.firstIndex(where:{$0.id==note.id && $0.addressable}) else{return}
        let value=messages[i].mineReply==reaction ? nil:reaction
        messages[i].mineReply=value
        // Send the resulting choice, never a toggle. A duplicate stays idempotent.
        send(.init(.noteReaction,ticket:ticket,seconds:active ? sample?.position:nil,text:value?.rawValue ?? "",noteID:note.id))
    }
    private func append(_ mine:Bool,_ text:String,_ reaction:DuoReaction?,_ time:Double?,proposal:UUID?,id:UUID?,notice:DuoBreakNotice?=nil,replyTo:UUID?=nil){
        guard !text.isEmpty,!messages.contains(where:{$0.id==id}) else{return}
        // Chat spans the room. Scene links and animations belong to a single proposal.
        let sameProposal=proposal != nil && proposal==ticket
        let at=(sameProposal ? time:nil).flatMap { (0...(offer?.duration ?? 0)).contains($0) ? Int($0):nil }
        if !mine,sameProposal,breakScope != nil,let notice {
            partnerAway=notice != .back
            updateMode()
            reconcilePlans()
        }
        let note=DuoNote(id:id ?? UUID(),addressable:id != nil,mine:mine,text:text,reaction:reaction,at:at,ticket:at==nil ? nil:ticket,replyTo:replyTo,notice:notice)
        if messages.count>=48 {
            if messages.removeFirst().id==replyingTo {cancelReply()}
        }
        messages.append(note)
        showOverlay(mine,text,reaction,proposal:proposal)
        if !mine {notify?()}
    }
    private func showOverlay(_ mine:Bool,_ text:String,_ reaction:DuoReaction?,proposal:UUID?,reply:Bool=false){
        guard let ticket,ticket==proposal,let sample,!muted,matches else{return}
        var event:[String:Any]=["identity":sample.identity,"ticket":ticket.uuidString,"mine":mine]
        if !mine,!partnerName.isEmpty {event["name"]=partnerName}
        if let reaction {
            guard mine || now-lastPeerAnimation>=Self.reactionInterval else{return}
            if !mine {lastPeerAnimation=now}
            let combo = !reply && (lastAnimated.map{$0.mine != mine && now-$0.time<1.4} ?? false)
            if !reply {lastAnimated=combo ? nil:(mine,now)}
            event["kind"]="reaction";event["value"]=reaction.rawValue;event["combo"]=combo;event["reply"]=reply
        } else {
            guard !mine else{return}
            event["kind"]="chat";event["text"]=text
        }
        display?(event)
    }
    private func showNote(_ p:DuoPacket){
        if p.kind == .chat,let text=p.text {
            let notice=p.breakNotice.flatMap(DuoBreakNotice.init(rawValue:))
            append(false,notice?.text ?? duoText(text,limit:240),nil,p.seconds,proposal:p.ticket,id:p.noteID,notice:notice,replyTo:notice==nil && p.replyTo != p.noteID ? p.replyTo:nil)
        } else if p.kind == .reaction,let reaction=DuoReaction(rawValue:p.text ?? "") {
            append(false,reaction.label,reaction,p.seconds,proposal:p.ticket,id:p.noteID)
        } else if p.kind == .noteReaction,let text=p.text,let i=messages.firstIndex(where:{$0.id==p.noteID && $0.addressable}) {
            let value=DuoReaction(rawValue:text)
            guard text.isEmpty || value != nil,messages[i].peerReply != value else{return}
            messages[i].peerReply=value
            if messages[i].mine,let value {
                if messages[i].ticket==p.ticket {showOverlay(false,"",value,proposal:p.ticket,reply:true)}
                notify?()
            }
        }
    }
    private func receive(_ bytes:Data){
        guard phase == .paired,let p=try? JSONDecoder().decode(DuoPacket.self,from:bytes) else{return}
        if p.kind == .ping || p.kind == .pong {
            if !supportsReplies,p.supportsReplies==true {supportsReplies=true}
            if !supportsPlans,p.supportsPlans==true {supportsPlans=true;updateMode()}
        }
        switch p.kind {
        case .ping:
            if p.plan != nil {receivePlan(p)}
            if let t=p.seconds {send(.init(.pong,seconds:t))}
        case .pong:
            if let t=p.seconds,t==outstandingPing {
                outstandingPing=nil
                if let ms=transit.observe(sent:lastPing,remote:p.sentAt,received:now) {latency=ms}
            }
        case .chat,.reaction,.noteReaction:
            var note=p
            if p.kind == .noteReaction {
                guard supportsReplies,let id=p.noteID,let text=p.text,text.isEmpty || DuoReaction(rawValue:text) != nil else{return}
                // A later choice after a rewind supersedes the old pending one.
                deferredNotes.removeAll{$0.kind == .noteReaction && $0.noteID==id}
                if let original=deferredNotes.first(where:{$0.noteID==id}) {
                    note.seconds=max(original.seconds ?? 0,p.seconds ?? 0)
                } else if !messages.contains(where:{$0.id==id && $0.addressable}) {return}
            }
            if active,!ended,matches,ticket != nil,ticket==p.ticket,let sample,let at=note.seconds,
               at>sample.position+Self.spoilerWindow,at<=sample.duration {
                if deferredNotes.count>=48 {deferredNotes.removeFirst()}
                deferredNotes.append(note)
            } else {showNote(p)}
        case .turn:
            guard !host,offer==nil else{return}
            // A handoff only transfers the empty picker. A guest's own
            // playing title must never become a proposal through this event.
            if case .guest=initialLaunch,p.flag==true,sample==nil {
                armLaunch(.host(nil),seconds:600)
            } else {stopLaunch()}
            host=true
            sharedIdentity=nil
            updateMode()
            notify?()
        case .offer:
            guard !host,let room=link?.invitation.room,let movie=p.movie,movie.consistent(in:room) else{return}
            if advancing {
                guard ticket==p.ticket,offer==nil,
                      let source=movie.source,let slug=movie.slug,let number=movie.number,
                      incomingIdentity=="\(source)/\(slug)/\(number)" else{return}
                offer=movie;peerLoaded=true
                prepareNext()
                return
            }
            guard let id=p.ticket,id != ticket else{return}
            let first:Bool,replacing:String?
            if case .guest(let identity)=initialLaunch {first=true;replacing=identity}
            else {first=false;replacing=nil}
            let allowed = !continuationBlocked
            let previous = p.flag==true && movie.shareable ? sharedIdentity:nil
            sharedIdentity=nil
            clearOffer()
            offer=movie;ticket=id;peerLoaded=true
            updateMode()
            if matches {send(.init(.loaded,ticket:id,flag:true))}
            if allowed && (first || previous != nil) {acceptFirstVideo(id,previous:previous,replacing:replacing)}
            notify?()
        default:
            guard ticket != nil,p.ticket==ticket else{return}
            if let state=p.clock,(!state.valid || state.seconds>(offer?.duration ?? 0)+3) {return}
            switch p.kind {
            case .consent:
                guard !advancing else{return}
                if let number=p.text {
                    guard let part=offer?.number,DuoSample.following(number,after:part) != nil else{return}
                }
                peerNext=p.text
                if supportsPlans {reconcilePlans()}
                else if !agreed {cancelAdvance()}
            case .finished:
                guard active,!peerEnded,supportsPlans || (agreed && p.text==nextNumber) else{return}
                peerEnded=true
                updateMode()
                reconcilePlans()
            case .advance:
                guard !host,let raw=p.text,let id=UUID(uuidString:raw),id != ticket else{return}
                advance(id)
            case .halt:cancelAdvance(notifyPeer:false)
            case .withdraw:
                guard !host else{return}
                if p.flag != true {sharedIdentity=nil}
                // Let the last frame reach the finale before retiring the
                // player. A normal hold here parks WebKit just shy of ended.
                if p.text=="ended",active,matches,let sample,!sample.seeking,
                   sample.duration-sample.position<=0.4 {
                    apply(.init(seconds:sample.duration,speed:sample.speed,paused:true,force:true))
                    active=false
                }
                clearOffer()
            case .loaded:
                guard host,let loaded=p.flag else{return}
                peerLoaded=loaded
                if advancing && loaded {prepareNext()}
                if !loaded {
                    if ended || peerEnded || advancing {cancelAdvance()}
                    else {resetSync()}
                }
            case .ready:
                guard let ready=p.flag else{return}
                if ready {
                    guard peerLoaded else{return}
                    peerReady=true
                    beginIfReady()
                } else {resetSync()}
            case .count:
                if !host,let state=p.clock,state.paused {count(state)}
            case .start:
                if !host,countdown>0,meReady,peerReady,matches,let state=p.clock {
                    activate(received(state,sentAt:p.sentAt))
                }
            case .wait:
                guard active,let wait=p.flag,wait != peerWaiting else{return}
                let position=bufferPosition(waiting:wait,at:p.seconds)
                peerWaiting=wait;setTarget(position)
                if host {broadcast(force:false,local:true)}
                else {
                    recoveredAt=playingTogether ? now:nil
                    apply(position)
                }
            case .control:
                if host,let state=p.clock {command(state,fromPeer:true)}
            case .state:
                if !host,active,matches,var state=p.clock {
                    if let request=requested,state.commandID != request.commandID {
                        // Older hosts do not echo command IDs. Accept their
                        // matching reply but ignore a stale heartbeat.
                        guard state.commandID==nil,state.paused==request.paused,state.speed==request.speed,
                              !request.force || (state.force && abs(state.seconds-request.seconds)<0.5) else{return}
                    }
                    // A seek from the guest's scrubber has already reached
                    // WebKit. Its echo must not restart the same range while
                    // the first frame decodes. A new host seek still wins.
                    if let request=requested,request.force,state.force,
                       let sample,sample.seeking,abs(sample.seconds-request.seconds)<0.35,
                       abs(state.seconds-request.seconds)<0.35 {state.force=false}
                    pending=nil
                    state=received(state,sentAt:p.sentAt)
                    setTarget(state)
                    apply(state)
                }
            case .resync:if host {resync()}
            default:break
            }
        }
    }
}
