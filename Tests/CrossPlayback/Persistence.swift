import WebKit

extension Screen {
    func verifySavedEpisode() async throws {
        guard let data=try await page.evaluateJavaScript("exportProgress()") as? JSON,
              let rows=data["episodes"] as? [[Any]],rows.count==1,
              rows[0].count==12,rows[0][7] as? Bool==false,
              data["sharedProgress"]==nil else {throw Failure("Invalid episode export")}
        let initial=try await auth("pull")
        guard initial["revision"] as? Int==0, initial["remote"] is NSNull else {
            throw Failure("New profile already has another viewer's history")
        }
        try await auth("push",["data":data,"revision":0])
        try await auth("accept",["revision":1])

        // Keep the linked identity, but give the fresh client an empty vault.
        // Only a network read and successful decryption can recover the entry.
        let reader=NekoAccount(defaults:defaults,url:accountURL,
            directory:storage.appendingPathComponent("empty"),service:suite)
        let result=await reader.handle(["action":"pull"],profile:"main",current:{true})
        guard result["ok"] as? Bool==true,result["revision"] as? Int==1,
              result["base"] is NSNull,result["unchanged"] as? Bool==false,
              let remote=result["remote"] as? JSON,(remote as NSDictionary).isEqual(to:data) else {
            throw Failure("Profile progress did not round-trip through the relay")
        }
        let matches=try await page.callAsyncJavaScript("""
            const {history}=NekoAccount.decode(remote)
            const local=JSON.parse(inspectProgress()).history[0]
            return history.length===1 && ['source','slug','number','seconds','seenAt'].every(k=>history[0][k]===local[k])
                && !history[0].completed
            """,arguments:["remote":remote],in:nil,contentWorld:.page)
        guard matches as? Bool==true else {throw Failure("The restored resume point changed")}
    }
}
