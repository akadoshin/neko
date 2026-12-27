import AppKit
#if !OPINION_TESTS || CHECKS
#error("El test requiere OPINION_TESTS")
#endif

@MainActor final class Browser {
    let view=NSView()
    var ready=true
    var watching=false
    var activeChannel:Int?
    func accepts(_ stamp:[String:Any])->Bool {stamp["session"] as? String=="private-test-session"}
}

// No API key or real model is needed to verify the unavailable-provider path.
// The production transport and UI are covered separately in Tests/CloudUI.
@main @MainActor struct VerifyPanel {
    static func main() async throws {
        let browser=Browser()
        let stamp=["session":"private-test-session"]
        for raw in ["{}",#"{"provider":"mika","type":"serie"}"#,#"{"mode":"reason","provider":"openai"}"#] {
            let response=await browser.confirmOpinion(raw,stamp:stamp)
            let data=try JSONDecoder().decode([String:String].self,from:Data(response.utf8))
            precondition(data==["error":SecondOpinion.Failure.disconnected.rawValue])
            precondition(!response.contains("private-test-session"))
            precondition(browser.view.window?.attachedSheet==nil && SecondOpinion.providers.isEmpty)
        }
        print("Mika · sin credenciales, sin diálogos ni solicitudes externas")
    }
}
