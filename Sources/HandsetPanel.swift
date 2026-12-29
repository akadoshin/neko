#if !CHECKS
import SwiftUI
import CoreImage.CIFilterBuiltins

private let peach=Color(red:1,green:0.51,blue:0.34)
private let mint=Color(red:0.31,green:0.88,blue:0.82)
private let night=Color(red:0.075,green:0.071,blue:0.101)
private let tr=handsetText

private struct Cut:Shape {
    func path(in rect:CGRect)->Path {
        let w=rect.width,h=rect.height,k=min(12,min(w,h)/4)
        var p=Path()
        p.addLines([.init(x:k,y:0),.init(x:w,y:0),.init(x:w,y:h-k),.init(x:w-k,y:h),.init(x:0,y:h),.init(x:0,y:k)])
        p.closeSubpath()
        return p
    }
}

private struct Press:ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduce
    func makeBody(configuration:Configuration)->some View{
        configuration.label.contentShape(Rectangle()).opacity(configuration.isPressed ? 0.7:1)
            .scaleEffect(configuration.isPressed && !reduce ? 0.91:1)
            .animation(reduce ? nil:.spring(duration:0.2),value:configuration.isPressed)
    }
}
struct HandsetBar:View {
    @ObservedObject var model:Handset
    var body:some View {
        if let s=model.state {
            HStack(spacing:6){
                Button{model.show()} label:{
                    HStack(spacing:11){
                        DuoArt(reaction:(s.canReact ? s.sticker:nil).flatMap(DuoReaction.init) ?? .cool).frame(width:42,height:42)
                        VStack(alignment:.leading,spacing:3){
                            Label(model.connected ? s.screenName:tr("Reconectando…","Reconnecting…"),systemImage:"tv").font(.caption.bold()).foregroundStyle(mint)
                            Text(s.title).font(.subheadline.bold())
                        }.lineLimit(1)
                        Spacer(minLength:0)
                    }
                }
                Button{model.submit(s.paused ? .play:.pause)}label:{
                    Image(systemName:s.paused ? "play.fill":"pause.fill").frame(width:46,height:46)
                }.accessibilityLabel(tr("Reproducir o pausar","Play or pause")).disabled(!model.connected)
            }.buttonStyle(Press()).foregroundStyle(.white).padding(.horizontal,12).padding(.vertical,5)
                .background(Color(red:0.13,green:0.12,blue:0.17),in:Cut())
                .overlay(alignment:.bottom){
                    GeometryReader {geo in
                        Rectangle().fill(mint).frame(width:geo.size.width*Double(s.position)/Double(s.duration))
                    }.frame(height:2)
                }.accessibilityIdentifier("remote.strip")
        }else if model.isVisitor {
            Button {model.revoke()} label:{
                Label(tr("Esperando permiso del Mac · Cancelar","Waiting for permission · Cancel"),systemImage:"xmark")
                    .font(.subheadline.bold()).padding().background(night,in:Cut())
            }.buttonStyle(Press())
        }
    }
}

struct HandsetPanel:View {
    @ObservedObject var model:Handset
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var bodyHeight:CGFloat=382
    @State private var headingHeight:CGFloat=48
    @State private var draft=""
    @State private var dragging:Double?
    @State private var chat=false
    @State private var burst:DuoReaction?
    @State private var flash=0
    @State private var stop=false
    @State private var breakChoice=false
    @FocusState private var typing:Bool
    private func clock(_ n:Int)->String {
        n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
    }
    private func action(_ name:String,_ icon:String,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Label(name,systemImage:icon).font(.subheadline.weight(.semibold))
                .frame(maxWidth:.infinity,minHeight:46,alignment:.leading)
        }
    }
    private func key(_ name:String,_ icon:String,_ run:@escaping ()->Void)->some View {
        Button(action:run){
            Image(systemName:icon).font(.title3.weight(.semibold)).frame(minWidth:44,minHeight:48)
        }.accessibilityLabel(name)
    }
    private func hero(_ s:RemoteState)->some View{
        HStack(spacing:10){
            VStack(alignment:.leading,spacing:6){
                Text(s.label.isEmpty ? "NEKO TV":s.label.uppercased()).font(.caption.bold()).foregroundStyle(peach).tracking(1)
                Text(s.title).font(.title.bold().width(.condensed)).lineLimit(3)
                Text(!model.connected ? tr("Reconectando…","Reconnecting…"):s.waiting ? tr("Cargando en la TV…","Buffering on TV…"):s.paused ? tr("En pausa","Paused"):tr("En reproducción","Playing"))
                    .foregroundStyle(mint).font(.footnote.weight(.semibold))
            }
            Spacer(minLength:0)
            DuoArt(reaction:(s.canReact ? burst:nil) ?? (s.paused ? .sleepy:.cool)).frame(width:78,height:78)
                .rotationEffect(.degrees(-7)).id(flash).transition(reduce ? .opacity:.scale(scale:0.4).combined(with:.opacity))
        }.padding(.vertical,14).padding(.horizontal,16)
        .background{ZStack{
            LinearGradient(colors:[Color.white.opacity(0.035),peach.opacity(0.14)],startPoint:.leading,endPoint:.trailing)
            Canvas {c,size in
                for x in stride(from:size.width-4,through:size.width*0.5,by:-8) {
                    for y in stride(from:4.0,to:size.height,by:8){
                        let a=(x/size.width-0.5)*4
                        c.fill(Path(ellipseIn:CGRect(x:x,y:y,width:a,height:a)),with:.color(peach.opacity(0.45)))
                    }
                }
            }
        }.clipShape(Cut())}
    }
    private func transport(_ s:RemoteState)->some View {
        VStack(spacing:9){
            let maxTime=max(1,s.duration-1)
            let shown=dragging ?? Double(min(s.position,maxTime))
            Slider(value:Binding(get:{shown},set:{dragging=$0}),in:0...Double(maxTime),onEditingChanged:{editing in
                if !editing,let value=dragging {model.submit(.seek,position:Int(value));dragging=nil}
            }).tint(peach).accessibilityLabel(tr("Posición en el televisor","TV position")).accessibilityValue(clock(Int(shown)))
                .accessibilityAdjustableAction{direction in model.submit(.seek,position:min(maxTime,max(0,s.position+(direction == .increment ? 10:-10))))}
            HStack{
                Text(clock(Int(shown))).monospacedDigit()
                Spacer()
                if s.buffer>s.position {Text(tr("Cargado hasta ","Buffered to ")+clock(s.buffer)).foregroundStyle(.secondary)}
                Spacer()
                Text(clock(s.duration)).monospacedDigit()
            }.font(.caption).padding(.top,-7)
            HStack(spacing:0){
                if s.previous || s.next {
                    key(tr("Anterior","Previous"),"backward.end.fill"){model.submit(.previous)}.disabled(!s.previous).opacity(s.previous ? 1:0.25)
                } else {Spacer()}
                Spacer()
                key(tr("Retroceder 10 segundos","Back 10 seconds"),"gobackward.10"){model.submit(.seek,position:max(0,s.position-10))}
                Spacer()
                Button{model.submit(s.paused ? .play:.pause)} label:{
                    Image(systemName:s.paused ? "play.fill":"pause.fill").font(.title.bold()).foregroundStyle(night)
                        .frame(width:66,height:56).background(peach,in:Cut())
                }.accessibilityIdentifier("remote.toggle").accessibilityLabel(tr("Reproducir o pausar","Play or pause"))
                Spacer()
                key(tr("Adelantar 10 segundos","Forward 10 seconds"),"goforward.10"){model.submit(.seek,position:min(maxTime,s.position+10))}
                Spacer()
                if s.previous || s.next {
                    let enabled=s.next && (!s.shared || s.canVote)
                    key(s.shared ? tr("Votar por el siguiente","Vote for next"):tr("Siguiente","Next"),s.voted ? "checkmark":"forward.end.fill"){model.submit(.next)}.disabled(!enabled).opacity(enabled ? 1:0.25)
                } else {Spacer()}
            }
            if s.next && s.shared {
                Text(s.voted ? tr("Votaste por el siguiente","Voted for next"):s.canVote ? tr("Pulsa siguiente para votar","Press next to vote"):tr("Podrán votar al final","Voting opens at the end")).font(.caption).foregroundStyle(mint)
            }
        }.disabled(!model.connected)
    }
    private func react(_ sticker:DuoReaction){
        model.submit(.react,text:sticker.rawValue){ok in
            if ok {animate(sticker)}
        }
    }
    private func animate(_ value:DuoReaction){
        guard model.state?.canReact==true else{return}
        withAnimation(reduce ? nil:.spring(duration:0.32)){burst=value;flash+=1}
        let code=flash
        Task {try? await Task.sleep(for:.seconds(2));if flash==code {burst=nil}}
    }
    private func stickers(_ s:RemoteState)->some View{
        VStack(alignment:.leading,spacing:8){
            Text(s.overlay ? tr("Reaccionar en la TV","React on TV"):tr("Reaccionar en la sala","React in the room")).font(.headline)
            LazyVGrid(columns:Array(repeating:GridItem(.flexible(minimum:40,maximum:65),spacing:6),count:6),spacing:6){
                ForEach(DuoReaction.allCases,id:\.rawValue){value in
                    Button{react(value)}label:{DuoArt(reaction:value).aspectRatio(1,contentMode:.fit).frame(minHeight:44)}
                        .accessibilityLabel(value.label).accessibilityIdentifier("remote."+value.rawValue)
                }
            }
        }.disabled(!model.connected)
    }
    private func conversation(_ s:RemoteState)->some View{
        VStack(alignment:.leading,spacing:10){
            if s.messages.isEmpty {Text(tr("El chat no se muestra en la TV.","Chat stays off the TV.")).foregroundStyle(.secondary)}
            ForEach(s.messages){line in
                HStack(alignment:.top){
                    if line.mine {Spacer(minLength:26)}
                    VStack(alignment:line.mine ? .trailing:.leading,spacing:3) {
                        Text(line.mine ? tr("Tú","You"):line.name).font(.caption.bold()).foregroundStyle(line.mine ? mint:peach)
                        if let raw=line.sticker,let value=DuoReaction(rawValue:raw){DuoArt(reaction:value).frame(width:54,height:54).accessibilityLabel(value.label)}
                        else{Text(line.text).textSelection(.enabled)}
                    }.padding(.vertical,10).padding(.horizontal,14)
                     .background((line.mine ? mint:peach).opacity(0.09),in:Cut())
                     .overlay(alignment:line.mine ? .bottomTrailing:.bottomLeading){
                        Circle().fill(line.mine ? mint:peach).frame(width:5,height:5)
                    }
                    if !line.mine {Spacer(minLength:26)}
                }
            }
        }
    }
    private func compose()->some View {
        HStack(spacing:4){
            TextField(tr("Escribe un mensaje","Write a message"),text:$draft,axis:.vertical).focused($typing)
                .lineLimit(1...4).textFieldStyle(.plain).onChange(of:draft){_,v in if v.count>240{draft=String(v.prefix(240))}}
            key(tr("Enviar","Send"),"paperplane.fill"){
                let text=draft
                model.submit(.chat,text:text){ok in if ok && draft==text{draft=""}}
            }.foregroundStyle(mint).disabled(!model.connected||draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
        }.padding(.horizontal,14).background(.white.opacity(0.08),in:Cut())
    }
    private func queue(_ s:RemoteState)->some View {
        VStack(alignment:.leading,spacing:5){
            Text(tr("Para después","Up next")).font(.headline)
            ForEach(s.picks){pick in
                HStack {
                    action(pick.title,"rectangle.stack"){model.details(pick)}
                    if !s.guest {key(tr("Quitar","Remove"),"xmark"){model.discard(pick)}}
                }
            }
        }
    }
    private func breakButton(_ s:RemoteState)->some View {
        action(tr("Ya vuelvo","Be right back"),"cup.and.saucer"){breakChoice=true}
            .disabled(!model.connected)
            .confirmationDialog(s.paused ? tr("Vídeo en pausa","Video paused"):tr("¿Pausamos el vídeo?","Pause the video?"),
                                isPresented:$breakChoice,titleVisibility:.visible){
                if !s.paused {
                    Button(tr("Pausar y avisar","Pause and notify")){model.submit(.away,text:"pause")}
                }
                Button(s.paused ? tr("Avisar que ya vuelvo","Send a break notice"):tr("Que siga el vídeo","Keep playing")){
                    model.submit(.away,text:"notify")
                }
                Button(tr("Cancelar","Cancel"),role:.cancel){}
            }
    }
    // Keep episode tools separate from changing or ending the video output.
    @ViewBuilder private func tools(_ s:RemoteState)->some View {
        let layout=typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing:8)):AnyLayout(HStackLayout(spacing:10))
        layout {
            if s.canSave {
                Button{model.submit(.pin)}label:{
                    HStack(spacing:10){
                        Image(systemName:"bookmark.fill").font(.system(size:28,weight:.bold))
                            .foregroundStyle(mint)
                            .overlay{Image(systemName:"plus").font(.system(size:12,weight:.heavy)).foregroundStyle(night).offset(y:-3)}
                            .rotationEffect(.degrees(-8)).frame(width:32,height:34).accessibilityHidden(true)
                        Text(tr("Guardar escena","Save scene")).fixedSize(horizontal:false,vertical:true)
                    }.frame(maxWidth:.infinity,minHeight:64,alignment:.leading)
                    .padding(.horizontal,12).background(mint.opacity(0.095),in:Cut())
                }.disabled(!model.connected).accessibilityIdentifier("remote.pin")
            }
            Button{model.mika()}label:{
                HStack(spacing:10){
                    #if os(iOS)
                    Image("Mika").resizable().scaledToFit().frame(width:34,height:34)
                        .rotationEffect(.degrees(-6)).accessibilityHidden(true)
                    #else
                    Image(systemName:"sparkles").font(.title2).foregroundStyle(.purple).frame(width:32)
                    #endif
                    Text(tr("Preguntar a Mika","Ask Mika")).fixedSize(horizontal:false,vertical:true)
                }.frame(maxWidth:.infinity,minHeight:64,alignment:.leading)
                .padding(.horizontal,12).background(Color(red:0.65,green:0.56,blue:1).opacity(0.14),in:Cut())
            }.accessibilityIdentifier("remote.mika")
        }.font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
    }
    @ViewBuilder private func output(_ s:RemoteState)->some View {
        if s.guest {
            action(tr("Desconectar mando","Disconnect remote"),"xmark"){model.revoke()}
        } else if !s.shared {
            let layout=typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:4)):AnyLayout(HStackLayout(spacing:12))
            layout {
                if s.canTransfer {
                    Menu {
                        Button{model.transfer()}label:{
                            #if os(iOS)
                            Label(tr("Continuar aquí","Continue here"),systemImage:"iphone")
                            #else
                            Label(tr("Continuar aquí","Continue here"),systemImage:"desktopcomputer")
                            #endif
                        }
                        Button{model.submit(.back)}label:{
                            Label(tr("Volver al Mac","Return to Mac"),systemImage:"macbook")
                        }
                    } label:{
                        HStack(spacing:8){
                            Image(systemName:"airplayvideo")
                            Text(tr("Cambiar pantalla","Switch screen"))
                            Image(systemName:"chevron.down").font(.caption.bold()).foregroundStyle(.secondary)
                        }.frame(minHeight:46).contentShape(Rectangle())
                    }.menuIndicator(.hidden).foregroundStyle(.white).accessibilityIdentifier("remote.output")
                }else{
                    Button{model.submit(.back)}label:{
                        Label(tr("Volver al Mac","Return to Mac"),systemImage:"macbook").frame(minHeight:46)
                    }
                }
                if !typeSize.isAccessibilitySize {Spacer(minLength:0)}
                Button{stop=true}label:{
                    HStack(spacing:7){
                        Image(systemName:"stop.fill").font(.footnote)
                        Text(tr("Detener","Stop"))
                    }.frame(minHeight:46)
                }.foregroundStyle(peach).accessibilityLabel(tr("Detener transmisión","Stop casting"))
                    .accessibilityIdentifier("remote.stop")
                    .confirmationDialog(tr("¿Detener la transmisión?","Stop casting?"),isPresented:$stop,titleVisibility:.visible){
                        Button(tr("Detener transmisión","Stop casting"),role:.destructive){model.submit(.stop)}
                        Button(tr("Cancelar","Cancel"),role:.cancel){}
                    }
            }.disabled(!model.connected).font(.subheadline.weight(.semibold)).padding(.horizontal,4)
        }
    }
    @ViewBuilder private func socialActions(_ s:RemoteState)->some View {
        if s.canChat {
            if s.canReact {stickers(s)}
            if s.onBreak {
                action(tr("Ya volví","I’m back"),"hand.wave"){model.submit(.returned)}
                if s.resumeBreak {action(tr("Volver y reanudar","Return and resume"),"play.circle"){model.submit(.returned,text:"resume")}}
            }
            let layout=typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing:0)):AnyLayout(HStackLayout(spacing:10))
            layout {
                if !s.onBreak {breakButton(s)}
                action(tr("Compartir escena","Share scene"),"paperplane"){
                    model.submit(.chat,text:tr("Mira esta escena · ","Check this scene · ")+clock(s.position))
                }.disabled(!model.connected)
            }
        }
    }
    private func playback(_ s:RemoteState)->some View{
        VStack(spacing:8){
            if s.canChat {
                HStack{
                    action(tr("Mando","Remote"),"av.remote"){chat=false;typing=false}.foregroundStyle(chat ? .secondary:mint)
                        .accessibilityAddTraits(chat ? []:.isSelected)
                    action(tr("Conversación","Chat"),"bubble.left.and.bubble.right"){chat=true}.foregroundStyle(chat ? mint:.secondary)
                        .accessibilityIdentifier("remote.chat").accessibilityAddTraits(chat ? .isSelected:[])
                }
            }
            ScrollViewReader {reader in
                ScrollView{
                    VStack(alignment:.leading,spacing:14){
                        if chat && s.canChat {
                            conversation(s)
                            Color.clear.frame(height:1).id("end")
                        }else{
                            hero(s)
                            transport(s)
                            socialActions(s)
                            tools(s)
                            if !s.picks.isEmpty {queue(s)}
                            output(s)
                        }
                    }.padding(.bottom,8)
                        .onGeometryChange(for:CGFloat.self){$0.size.height}action:{bodyHeight=$0.rounded(.up)}
                }.onChange(of:s.messages.last?.id){_,_ in if chat {reader.scrollTo("end")}}
                .onChange(of:chat){_,v in if v {reader.scrollTo("end")}}
            }
            if chat && s.canChat {
                HStack {
                    key(tr("Reproducir o pausar","Play or pause"),s.paused ? "play.fill":"pause.fill"){model.submit(s.paused ? .play:.pause)}
                    Text(clock(s.position)).font(.caption.monospacedDigit())
                    Spacer()
                    ForEach(s.canReact ? [DuoReaction.heart,.laugh,.hug]:[],id:\.rawValue){value in
                        Button{react(value)}label:{DuoArt(reaction:value).frame(width:44,height:44)}.accessibilityLabel(value.label)
                    }
                }.disabled(!model.connected)
                compose()
            }
        }.onChange(of:s.sequence){_,_ in if let raw=s.sticker,let value=DuoReaction(rawValue:raw){animate(value)}}
            .onChange(of:s.session){_,_ in dragging=nil;draft="";chat=false;breakChoice=false;stop=false}
            .onChange(of:s.canChat){_,enabled in
                if !enabled {chat=false;draft="";typing=false;burst=nil;breakChoice=false}
            }
    }
    var body:some View{
        VStack(alignment:.leading,spacing:6){
            VStack(alignment:.leading,spacing:6){
                HStack(spacing:10){
                    Image(systemName:"tv").foregroundStyle(peach)
                    Text(model.state?.screenName ?? tr("Mando del celular","Phone remote")).font(.headline).lineLimit(2)
                    Spacer()
                    key(tr("Cerrar","Close"),"xmark"){model.expanded=false}
                }
                if !model.notice.isEmpty {Text(model.notice).font(.callout).foregroundStyle(mint)}
            }.onGeometryChange(for:CGFloat.self){$0.size.height}action:{headingHeight=$0.rounded(.up)}
            if let state=model.state {playback(state)}
            if model.state==nil && !model.hosting && model.showHelp {
                Spacer()
                DuoArt(reaction:.sleepy).frame(height:94).frame(maxWidth:.infinity)
                Text(tr("Aún no hay una TV conectada","No TV connected yet")).font(.title2.bold())
                Text(tr("En el Mac, abre un episodio y selecciona tu TV. Usa el mismo perfil sincronizado o escanea el QR de Mando del celular.","On Mac, open an episode and choose your TV. Use the same synced profile or scan the Phone remote QR.")).foregroundStyle(.secondary)
                Spacer()
            }
            #if os(macOS)
            if model.hosting {HostPanel(model:model)}
            #endif
        }.buttonStyle(Press()).padding(.horizontal,19).padding(.vertical,12)
            .background(night.ignoresSafeArea()).preferredColorScheme(.dark)
            .sensoryFeedback(.impact,trigger:flash)
            #if os(macOS)
            .frame(width:395,height:model.hosting ? 510:670)
            #else
            .presentationDetents(model.state?.canChat==false
                ? [.height(headingHeight+bodyHeight+30),.large]:[.large])
            #endif
    }
}

#if os(macOS)
private struct HostPanel:View {
    @ObservedObject var model:Handset
    @State var draft=""
    func code(_ url:URL)->NSImage? {
        let maker=CIFilter.qrCodeGenerator()
        maker.message=Data(url.absoluteString.utf8)
        guard let image=maker.outputImage?.transformed(by:.init(scaleX:7,y:7)) else{return nil}
        let rep=NSCIImageRep(ciImage:image)
        let result=NSImage(size:rep.size)
        result.addRepresentation(rep)
        return result
    }
    var body:some View {
        ScrollView{
            VStack(alignment:.leading,spacing:14){
                Text(model.paired ? tr("Abre Neko con este perfil en tu celular. Toca el nombre de la TV para controlarla.","Open Neko with this profile on your phone. Tap the TV name to control it."):tr("Puedes usar un mando temporal con Neko en el teléfono.","Use a temporary remote with Neko on your phone."))
                ForEach(model.picks){pick in
                    HStack{
                        Button(pick.title){model.details(pick)}
                        Spacer()
                        Button{model.discard(pick)}label:{Image(systemName:"xmark")}.accessibilityLabel(tr("Quitar","Remove"))
                    }
                }
                Divider()
                if model.privateRoom {
                    Text(tr("En Ver juntos, cada persona usa su propio perfil sincronizado como mando. El chat de la sala queda entre ustedes.","During Watch Together each person uses their own synced profile as a remote. Your chat stays private."))
                } else if model.guestPresent {
                    Label(model.guestName,systemImage:"iphone.radiowaves.left.and.right").foregroundStyle(mint)
                    ForEach(model.conversation){m in Text(m.name+" · "+m.text).frame(maxWidth:.infinity,alignment:.leading)}
                    HStack{
                        TextField(tr("Mensaje","Message"),text:$draft).textFieldStyle(.roundedBorder)
                        Button(tr("Enviar","Send")){model.tellGuest(draft);draft=""}.foregroundStyle(mint)
                    }
                } else if let link=model.invitation,let image=code(link){
                    if model.guestName.isEmpty {
                        Image(nsImage:image).interpolation(.none).resizable().frame(width:190,height:190)
                            .padding(12).background(.white).frame(maxWidth:.infinity)
                        Text(tr("Escanea con la cámara del iPhone. Vence en dos minutos.","Scan with the iPhone camera. Expires in two minutes.")).font(.callout)
                    }else{
                        Text(model.guestName+" · "+tr("solicita el mando","wants to control this TV")).font(.headline)
                        Button(tr("Permitir","Allow")){model.accept()}.foregroundStyle(mint)
                    }
                }else{
                    DuoArt().frame(height:116).frame(maxWidth:.infinity)
                    Text(tr("Invita a alguien a controlar esta transmisión sin compartir tu cuenta o historial.","Invite someone to control this session without sharing your account or history."))
                    Button{model.invite()}label:{Label(tr("Crear QR temporal","Create temporary QR"),systemImage:"qrcode")}.foregroundStyle(mint)
                }
                if model.guestPresent || model.invitation != nil{
                    Button(tr("Revocar acceso","Revoke access")){model.revoke()}.foregroundStyle(peach)
                }
            }.font(.body).padding(.vertical,8)
        }
    }
}
#endif
#endif
