import Foundation
import UserNotifications
#if os(iOS)
import BackgroundTasks
#endif

/// Only a public, explicitly followed edition can trigger a device notification.
/// Delivery receipts are local to a profile, separate from watch history.
struct PremiereSubscription: Decodable {
    let source:String, slug:String, title:String
    let id:String?, airAt:Double?, presentation:String?, premiereDate:String?, year:String?
    var key:String {source+":"+slug}
    var valid:Bool {
        ["jk","av","tio"].contains(source) && !title.isEmpty && title.count<=425 &&
        slug.range(of:#"\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,179}\z"#,options:.regularExpression) != nil &&
        (id == nil || id?.range(of:#"\A[1-9][0-9]{0,9}\z"#,options:.regularExpression) != nil)
    }
    var earliest:Date {
        if let airAt, airAt>0 {return Date(timeIntervalSince1970:airAt/1000)}
        let fields=(premiereDate ?? year ?? "").split(separator:"-").compactMap{Int($0)}
        guard let y=fields.first, (1900...2099).contains(y) else {return .distantPast}
        let date=DateComponents(year:y,month:fields.count>1 ? fields[1]:1,day:fields.count>2 ? fields[2]:1)
        return Calendar.current.date(from:date)?.addingTimeInterval(-86400) ?? .distantPast
    }
    var url:URL? {
        guard valid else {return nil}
        if source=="jk" {return URL(string:"https://jkanime.net/"+slug+"/1/")}
        return SecondaryCatalog.resolve(["source":source,"path":source=="tio" ? "/ver/"+slug+"-1":"/media/"+slug+"/1"])
    }
    func matches(_ html:String)->Bool {
        guard valid else {return false}
        func has(_ pattern:String)->Bool {html.range(of:pattern,options:.regularExpression) != nil}
        switch source {
        case "jk":
            guard let id else {return false}
            return has(#"\bid=["']video_box["']"#) &&
                (html.contains("/ajax/episodes/"+id+"/") || has(#"data-anime=["']"# + id + #"["']"#)) &&
                has(#"\bid=["']marcar_visto["']"#) && has(#"(?i)(<iframe\b|\bservers\s*=|\bvideo\s*=)"#)
        case "tio":
            return html.contains("https://tioanime.com/ver/"+slug+"-1\"") &&
                html.contains("/anime/"+slug+"\"") && has(#"\bvideos\s*=\s*\[\s*\[\s*"[^"]+"\s*,\s*"https://"#)
        case "av":
            guard let id else {return false}
            return html.contains("slug:\""+slug+"\"") && has(#"episode:\s*\{[^{}]*\bmediaId:\s*"# + id + #"\b"#) &&
                has(#"episode:\s*\{[^{}]*\bnumber:\s*1\s*[,}]"#) && has(#"embeds:\s*\{[^}]*\burl:\s*"https://"#)
        default:return false
        }
    }
}

@MainActor final class PremiereAlerts:NSObject,UNUserNotificationCenterDelegate {
    static let shared=PremiereAlerts()
    static let taskID="co.akadoshingames.neko.premieres"
    private var profiles:ProfileStore?
    private var wake:(()->Void)?
    private var opening:(String,String)?
    private var sending=Set<String>()
    private var offset=0
    private var enabled=false
    private var scheduled:Date?
    #if os(macOS)
    private var clock:Task<Void,Never>?
    #endif
    private var defaults:UserDefaults {.standard}
    private var center:UNUserNotificationCenter { .current() }

    func install(_ store:ProfileStore,wake:@escaping ()->Void) {
        profiles=store
        self.wake=wake
        center.delegate=self
    }
    private func watched(_ store:ProfileStore)->[PremiereSubscription] {
        struct List:Decodable {let premieres:[PremiereSubscription]}
        guard let data=defaults.data(forKey:store.key("shelfUnified")),
              let list=try? JSONDecoder().decode(List.self,from:data) else {return []}
        return Array(list.premieres.filter(\.valid).prefix(40))
    }
    private func receipts(_ store:ProfileStore)->[String:Double] {
        defaults.dictionary(forKey:store.key("premiereReceipts")) as? [String:Double] ?? [:]
    }
    private func token(_ store:ProfileStore,_ key:String)->String {
        "neko.premiere."+store.id+"."+key
    }
    private func permission(_ ask:Bool=false) async -> Bool {
        if ask {
            _ = try? await center.requestAuthorization(options:[.alert,.sound])
        }
        let status=await center.notificationSettings().authorizationStatus
        return status == .authorized || status == .provisional
    }
    func changeProfile(_ previous:String){
        opening=nil
        scheduled=nil
        #if os(iOS)
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier:Self.taskID)
        #else
        clock?.cancel()
        #endif
        Task {
            let removed=await center.deliveredNotifications().map(\.request.identifier)
                .filter{$0.hasPrefix("neko.premiere."+previous+".")}
            if !removed.isEmpty {center.removeDeliveredNotifications(withIdentifiers:removed)}
        }
    }
    func request(_ command:String,current:()->Bool) async ->[String:Any] {
        guard let store=profiles,current() else {return [:]}
        let profile=store.id
        let allowed=await permission(command=="enable")
        guard current(),profile==store.id else {return [:]}
        enabled=allowed
        let rows=watched(store)
        let all=receipts(store)
        let subscribed=Set(rows.map(\.key))
        let removed=all.keys.filter{!subscribed.contains($0)}
        if !removed.isEmpty {
            center.removeDeliveredNotifications(withIdentifiers:removed.map{token(store,$0)})
            defaults.set(all.filter{subscribed.contains($0.key)},forKey:store.key("premiereReceipts"))
        }
        if command.hasPrefix("ready:"),let row=rows.first(where:{"ready:"+$0.key==command}) {
            await deliver(row,store:store,profile:profile)
        }
        guard current(),profile==store.id else {return [:]}
        let done=receipts(store)
        let pending=rows.filter{done[$0.key]==nil}
        schedule(allowed ? pending:[])
        var response:[String:Any]=["permission":allowed ? "allowed":"denied","ready":done]
        if let (owner,key)=opening,owner==profile,subscribed.contains(key) {
            response["open"]=key
            opening=nil
        }
        return response
    }
    private func deliver(_ row:PremiereSubscription,store:ProfileStore,profile:String) async {
        guard profile==store.id,enabled,receipts(store)[row.key]==nil else {return}
        let identifier=token(store,row.key)
        guard sending.insert(identifier).inserted else {return}
        defer {sending.remove(identifier)}
        let content=UNMutableNotificationContent()
        let en=NekoLanguage.isEnglish
        let film=row.presentation=="film" || row.presentation=="single"
        content.title=film ? (en ? "Now available":"Ya disponible") :
            (en ? "The first episode is ready":"Ya está el primer episodio")
        content.body=String(row.title.prefix(180))
        content.sound = .default
        content.userInfo=["profile":profile,"premiere":row.key]
        guard watched(store).contains(where:{$0.key==row.key}) else {return}
        do {
            try await center.add(UNNotificationRequest(identifier:identifier,content:content,trigger:nil))
            guard store.id==profile,watched(store).contains(where:{$0.key==row.key}) else {
                center.removeDeliveredNotifications(withIdentifiers:[identifier])
                return
            }
            var done=receipts(store)
            done[row.key]=Date().timeIntervalSince1970*1000
            defaults.set(done,forKey:store.key("premiereReceipts"))
        } catch { /* Leave the receipt unset so the next check can retry. */ }
    }
    private func schedule(_ rows:[PremiereSubscription]){
        guard let first=rows.map(\.earliest).min() else {
            scheduled=nil
            #if os(iOS)
            BGTaskScheduler.shared.cancel(taskRequestWithIdentifier:Self.taskID)
            #else
            clock?.cancel()
            #endif
            return
        }
        let date=max(first,Date().addingTimeInterval(15*60))
        if let scheduled,scheduled>Date(),scheduled<=date{return}
        #if os(iOS)
        let request=BGAppRefreshTaskRequest(identifier:Self.taskID)
        request.earliestBeginDate=date
        do {try BGTaskScheduler.shared.submit(request);scheduled=date}
        catch {scheduled=nil}
        #else
        scheduled=date
        clock?.cancel()
        clock=Task {
            do {try await Task.sleep(for:.seconds(min(date.timeIntervalSinceNow,24*3600)))} catch {return}
            await refresh()
        }
        #endif
    }
    // System refreshes are opportunistic. Never schedule an alert for an estimated date.
    func refresh() async {
        scheduled=nil
        let store=profiles ?? ProfileStore(.standard)
        let profile=store.id
        enabled=await permission()
        guard enabled,store.id==profile else {return}
        let done=receipts(store)
        let rows=watched(store).filter{done[$0.key]==nil}
        schedule(rows)
        let due=rows.filter{$0.earliest<=Date()}
        guard !due.isEmpty else {return}
        for _ in 0..<min(3,due.count){
            let row=due[offset%due.count]
            offset=(offset+1)%due.count
            guard !Task.isCancelled,profile==store.id else {return}
            guard let url=row.url,let html=try? await SecondaryCatalog.fetch(url),
                  !Task.isCancelled,row.matches(html) else {continue}
            await deliver(row,store:store,profile:profile)
        }
        wake?()
    }
    nonisolated func userNotificationCenter(_ center:UNUserNotificationCenter,willPresent notification:UNNotification,
        withCompletionHandler completion:@escaping(UNNotificationPresentationOptions)->Void){
        completion([.banner,.sound])
    }
    nonisolated func userNotificationCenter(_ center:UNUserNotificationCenter,didReceive response:UNNotificationResponse,
        withCompletionHandler completion:@escaping()->Void){
        let meta=response.notification.request.content.userInfo
        if let owner=meta["profile"] as? String,let key=meta["premiere"] as? String,
           response.actionIdentifier==UNNotificationDefaultActionIdentifier {
            Task { @MainActor in
                if self.profiles?.id==owner {self.opening=(owner,key);self.wake?()}
            }
        }
        completion()
    }
}
