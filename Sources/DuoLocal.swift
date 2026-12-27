import Foundation
import Darwin
import Network
import SystemConfiguration

/// Transporte de una sola pareja. La capa de sesión se encarga de autenticar
/// y cifrar cada mensaje antes de enviarlo. La red se abre solo al pedirlo.
@MainActor final class DuoLocal {
    var onEvent:((String,Data?) -> Void)?
    private static let maxFrame=12*1024
    private var listener:NWListener?
    private var peer:NWConnection?
    private var connected=false
    private var pending=0
    private var timeout:Task<Void,Never>?

    deinit {
        timeout?.cancel()
        listener?.cancel()
        peer?.cancel()
    }

    private static func isPrivate(_ ip:IPv4Address) -> Bool {
        let octets=ip.rawValue
        return octets[0]==10 || (octets[0]==172 && (16...31).contains(octets[1])) ||
            (octets[0]==192 && octets[1]==168)
    }

    private static func localAddress() -> IPv4Address? {
        #if CHECKS
        // Los tests nunca anuncian ni escuchan en la LAN.
        return IPv4Address.loopback
        #else
        #if os(iOS)
        let primary: String? = "en0"
        #else
        let key=SCDynamicStoreKeyCreateNetworkGlobalEntity(nil,kSCDynamicStoreDomainState,kSCEntNetIPv4)
        let global=SCDynamicStoreCopyValue(nil,key) as? [String:Any]
        let primary=global?[kSCDynamicStorePropNetPrimaryInterface as String] as? String
        #endif
        var first:UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&first)==0,let first else{return nil}
        defer {freeifaddrs(first)}
        var candidate:IPv4Address?
        for p in sequence(first:first,next:{$0.pointee.ifa_next}) {
            let entry=p.pointee
            guard let raw=entry.ifa_addr,raw.pointee.sa_family==AF_INET,
                  entry.ifa_flags & UInt32(IFF_UP | IFF_RUNNING | IFF_LOOPBACK)==UInt32(IFF_UP | IFF_RUNNING)
            else{continue}
            let name=String(cString:entry.ifa_name)
            guard name.hasPrefix("en") || name==primary && name.hasPrefix("bridge") else{continue}
            var address=UnsafeRawPointer(raw).assumingMemoryBound(to:sockaddr_in.self).pointee.sin_addr
            guard let ip=IPv4Address(Data(bytes:&address,count:4)),isPrivate(ip) else{continue}
            if name==primary {return ip}
            if candidate==nil {candidate=ip}
        }
        return candidate
        #endif
    }

    static func endpoint(_ input:String) -> NWEndpoint? {
        guard input.utf8.count<=21 else{return nil}
        let parts=input.split(separator:":",omittingEmptySubsequences:false)
        guard parts.count==2,let ip=IPv4Address(String(parts[0])),
              parts[0]==ip.rawValue.map(String.init).joined(separator:"."),
              isPrivate(ip) || ip == .loopback,
              let port=UInt16(parts[1]),port>=1024,parts[1]==String(port),
              let number=NWEndpoint.Port(rawValue:port) else{return nil}
        return .hostPort(host:.ipv4(ip),port:number)
    }

    private static func parameters() -> NWParameters {
        let tcp=NWProtocolTCP.Options()
        tcp.noDelay=true
        tcp.enableKeepalive=true
        tcp.keepaliveIdle=12
        tcp.keepaliveInterval=4
        tcp.keepaliveCount=3
        return NWParameters(tls:nil,tcp:tcp)
    }

    func host(){
        close()
        guard let ip=Self.localAddress() else{finish("error");return}
        let parameters=Self.parameters()
        parameters.requiredLocalEndpoint = .hostPort(host:.ipv4(ip),port:.any)
        do {
            let server=try NWListener(using:parameters)
            listener=server
            server.newConnectionHandler={ [weak self, weak server] connection in
                MainActor.assumeIsolated {
                    guard let self,let server,self.listener === server,
                          case let .hostPort(.ipv4(remote),_)=connection.endpoint,
                          Self.isPrivate(remote) || remote == .loopback
                    else {connection.cancel();return}
                    self.listener=nil
                    server.cancel()
                    self.start(connection)
                }
            }
            server.stateUpdateHandler={ [weak self,weak server] state in
                MainActor.assumeIsolated {
                    guard let self,let server,self.listener === server else{return}
                    switch state {
                    case .ready:
                        guard let port=server.port else{self.finish("error");return}
                        self.timeout?.cancel()
                        self.timeout=nil
                        let address=ip.rawValue.map(String.init).joined(separator:".")+":"+String(port.rawValue)
                        self.onEvent?("address",Data(address.utf8))
                    case .failed,.cancelled:self.finish("error")
                    default:break
                    }
                }
            }
            armTimeout()
            server.start(queue:.main)
        }catch{finish("error")}
    }

    func join(_ address:String){
        close()
        guard let endpoint=Self.endpoint(address) else{finish("error");return}
        start(NWConnection(to:endpoint,using:Self.parameters()))
    }

    func close(){
        timeout?.cancel()
        timeout=nil
        listener?.cancel()
        peer?.cancel()
        listener=nil
        peer=nil
        connected=false
        pending=0
    }

    private func armTimeout(){
        timeout?.cancel()
        timeout=Task { @MainActor [weak self] in
            do {try await Task.sleep(for:.seconds(20))} catch{return}
            guard !Task.isCancelled else{return}
            self?.finish("error")
        }
    }

    private func finish(_ reason:String) {
        close()
        onEvent?(reason,nil)
    }

    private func start(_ connection:NWConnection) {
        peer=connection
        armTimeout()
        connection.stateUpdateHandler={ [weak self,weak connection] state in
            MainActor.assumeIsolated {
                guard let self,let connection,self.peer === connection else{return}
                switch state {
                case .ready:
                    guard !self.connected else{return}
                    self.timeout?.cancel()
                    self.timeout=nil
                    self.connected=true
                    self.read(connection)
                    self.onEvent?("connected",nil)
                case .failed,.cancelled:self.finish(self.connected ? "closed":"error")
                default:break
                }
            }
        }
        connection.start(queue:.main)
    }

    func send(_ bytes:Data){
        guard connected,let connection=peer else{return}
        guard (1...Self.maxFrame).contains(bytes.count),pending<64 else{finish("error");return}
        var size=UInt32(bytes.count).bigEndian
        var packet=Data(bytes:&size,count:4)
        packet.append(bytes)
        pending+=1
        connection.send(content:packet,completion:.contentProcessed { [weak self,weak connection] error in
            MainActor.assumeIsolated {
                guard let self,let connection,self.peer === connection else{return}
                self.pending-=1
                if error != nil {self.finish("closed")}
            }
        })
    }

    private func read(_ connection:NWConnection,payload:Int?=nil){
        let length=payload ?? 4
        connection.receive(minimumIncompleteLength:length,maximumLength:length) {
            [weak self,weak connection] bytes,_,complete,error in
            MainActor.assumeIsolated {
                guard let self,let connection,self.peer === connection else{return}
                guard error==nil,let bytes,bytes.count==length else{
                    self.finish(error != nil || (payload==nil && (bytes?.isEmpty ?? true)) ? "closed":"error")
                    return
                }
                if payload==nil {
                    let count=bytes.reduce(0){($0<<8) | Int($1)}
                    guard !complete,(1...Self.maxFrame).contains(count) else{self.finish("error");return}
                    self.read(connection,payload:count)
                }else{
                    self.onEvent?("data",bytes)
                    guard self.peer === connection else{return}
                    if complete {self.finish("closed")} else {self.read(connection)}
                }
            }
        }
    }
}
