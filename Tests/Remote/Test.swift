import CryptoKit
import Foundation

@main struct Test {
    @MainActor static func main() async throws {
        let seed=SymmetricKey(size:.bits256)
        let one=RemoteKey(seed),two=RemoteKey(seed)
        let first=UUID(),second=UUID()
        let command=RemotePacket(action:.seek,sender:second,session:first,position:23)
        let encrypted=try two.seal(command)
        let packet=try one.open(encrypted)
        precondition(packet.id==command.id && packet.position==23 && packet.fresh)
        var late=command
        late.sent=Date().addingTimeInterval(-45)
        precondition(!late.fresh)
        let qr=RemoteInvitation(),scanned=RemoteInvitation(),other=RemoteInvitation()
        let visitor=try scanned.pair(with:qr.publicKey)
        let host=try qr.pair(with:scanned.publicKey)
        let stranger=try other.pair(with:qr.publicKey)
        precondition(host.mailbox==visitor.mailbox && stranger.mailbox != host.mailbox)
        var s=RemoteState(session:first,screen:"Living room",title:"Test",label:"Episode",
            position:10,duration:130,buffer:30,paused:false,waiting:false)
        s.overlay=true
        precondition(!s.canReact && !s.canTransfer)
        s.screen="[TV] Living room"
        precondition(s.screenName=="Living room")
        s.slug="series";s.source="jk";s.number="1"
        precondition(s.canTransfer)
        s.canChat=true
        precondition(s.canReact && s.visitor.canReact && !s.visitor.canTransfer)
        s.overlay=false
        precondition(!s.canReact)
        s.shared=true;s.room=true
        precondition(s.canReact && !s.canTransfer)
        s.onBreak=true;s.resumeBreak=true;s.next=true;s.previous=true;s.canSave=true;s.canVote=true
        s.messages=[RemoteLine(id:"one",name:"A",text:"Private",mine:false,sticker:nil)]
        precondition(s.valid && s.visitor.guest && s.visitor.messages.isEmpty && !s.visitor.canSave &&
                    !s.visitor.onBreak && !s.visitor.resumeBreak && !s.visitor.canVote && !s.visitor.previous && !s.visitor.next && s.visitor.slug==nil)
        s.position=999
        precondition(!s.valid)
        precondition(!RemotePick(title:"Bad",slug:"https://example.org",source:"jk").valid)
        print("PASS synced keys, approved QR session, separate guest, stale commands and restricted visitor data")
        guard ProcessInfo.processInfo.environment["NEKO_REMOTE_URL"] != nil else{return}
        let a=RemoteWire(),b=RemoteWire()
        defer{a.close();b.close()}
        var got=false,ack=false
        a.received={p in
            if p.id==command.id {
                got=true
                a.send(RemotePacket(action:.ack,sender:first,reply:p.id,ok:true))
            }
        }
        b.received={p in ack=p.reply==command.id && p.ok==true}
        b.joined={b.send(command)}
        a.connect(one)
        b.connect(two)
        for _ in 0..<100 where !ack {try await Task.sleep(for:.milliseconds(100))}
        precondition(got && ack)
        print("PASS two Swift clients, live command and acknowledgement")
    }
}
