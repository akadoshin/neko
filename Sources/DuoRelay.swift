import Foundation

private final class DuoRelayDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let trust = challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust
        completionHandler(trust ? .performDefaultHandling : .cancelAuthenticationChallenge, nil)
    }
}

@MainActor final class DuoRelay {
    var onEvent: ((String, Data?) -> Void)?
    private enum Phase { case opening, waiting, paired }
    private var phase = Phase.opening
    private var web: URLSessionWebSocketTask?
    private var session: URLSession?
    private var deadline: Task<Void, Never>?
    private var queued = [Data]()
    private static let limit = 12 * 1024

    static func valid(_ address: String) -> Bool {
        guard address.utf8.count <= 400,
              let parts = URLComponents(string: address), let url = parts.url,
              url.absoluteString == address, let host = parts.host, host.utf8.count <= 253,
              parts.user == nil, parts.password == nil, parts.fragment == nil, parts.query == nil,
              !address.contains("%"), !address.contains("\\"),
              !(parts.port.map { !(1...65535).contains($0) } ?? false),
              parts.percentEncodedPath.utf8.allSatisfy({ b in
                  (48...57).contains(b) || (65...90).contains(b) || (97...122).contains(b) || [45,46,47,95,126].contains(b)
              }), !parts.path.contains("//"),
              !parts.path.split(separator:"/").contains(where: { $0 == "." || $0 == ".." }) else { return false }
        let authority = host + (parts.port.map { ":\($0)" } ?? "")
        guard address == (parts.scheme ?? "") + "://" + authority + parts.path else { return false }
        #if CHECKS
        if parts.scheme == "ws", host == "127.0.0.1" { return true }
        #endif
        let labels = host.split(separator:".",omittingEmptySubsequences:false)
        return parts.scheme == "wss" && labels.count > 1 && labels.last?.first?.isLetter == true &&
            labels.allSatisfy { part in
                !part.isEmpty && part.utf8.count <= 63 && part.first != "-" && part.last != "-" &&
                    part.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
            }
    }

    func connect(_ address: String, room: String) {
        close()
        guard Self.valid(address), let url = URL(string: address),
              room.utf8.count == 32, room.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }) else {
            onEvent?("error", nil)
            return
        }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        cfg.httpCookieAcceptPolicy = .never
        cfg.httpCookieStorage = nil
        cfg.urlCredentialStorage = nil
        cfg.urlCache = nil
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.waitsForConnectivity = false
        let session = URLSession(configuration:cfg,delegate:DuoRelayDelegate(),delegateQueue:nil)
        var request = URLRequest(url:url)
        request.setValue(room,forHTTPHeaderField:"X-Neko-Room")
        let web = session.webSocketTask(with:request)
        web.maximumMessageSize = Self.limit
        self.session = session
        self.web = web
        phase = .opening
        web.resume()
        expire(web, after:15)
        read(web)
    }

    func send(_ bytes: Data) {
        guard let web, phase == .paired else { return }
        guard !bytes.isEmpty, bytes.count <= Self.limit, queued.count < 48 else {
            finish(web, "error")
            return
        }
        queued.append(bytes)
        if queued.count == 1 { write(web) }
    }

    func close() {
        let previous = web
        web = nil
        deadline?.cancel()
        deadline = nil
        queued.removeAll()
        previous?.cancel(with:.goingAway, reason:nil)
        session?.invalidateAndCancel()
        session = nil
        phase = .opening
    }

    private func finish(_ web: URLSessionWebSocketTask, _ event: String) {
        guard self.web === web else { return }
        close()
        onEvent?(event,nil)
    }

    private func expire(_ web: URLSessionWebSocketTask, after seconds: Int) {
        deadline?.cancel()
        deadline = Task { @MainActor [weak self,weak web] in
            do { try await Task.sleep(for:.seconds(seconds)) } catch { return }
            guard let self, let web, !Task.isCancelled else { return }
            self.finish(web, "error")
        }
    }

    private func read(_ web: URLSessionWebSocketTask) {
        web.receive { [weak self, weak web] message in
            Task { @MainActor in
                guard let self, let web, self.web === web else { return }
                switch message {
                case .success(.string("waiting")) where self.phase == .opening:
                    self.phase = .waiting
                    self.expire(web,after:600)
                    self.onEvent?("waiting",nil)
                case .success(.string("paired")) where self.phase != .paired:
                    self.phase = .paired
                    self.expire(web,after:28800)
                    self.onEvent?("connected",nil)
                case .success(.data(let bytes)) where self.phase == .paired && !bytes.isEmpty && bytes.count <= Self.limit:
                    self.onEvent?("data",bytes)
                case .failure:
                    self.finish(web, self.phase == .paired ? "closed" : "error")
                default:
                    self.finish(web,"error")
                }
                if self.web === web { self.read(web) }
            }
        }
    }

    private func write(_ web: URLSessionWebSocketTask) {
        guard let bytes = queued.first else { return }
        web.send(.data(bytes)) { [weak self, weak web] error in
            Task { @MainActor in
                guard let self, let web, self.web === web else { return }
                if error != nil { self.finish(web, "closed"); return }
                self.queued.removeFirst()
                self.write(web)
            }
        }
    }

    deinit {
        deadline?.cancel()
        session?.invalidateAndCancel()
    }
}
