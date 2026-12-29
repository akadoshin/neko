import Foundation

@main struct Test {
    static func main() async throws {
        let decoder=JSONDecoder()
        func row(_ source:String,_ slug:String,_ id:String) throws ->PremiereSubscription {
            let data=try JSONSerialization.data(withJSONObject:["source":source,"slug":slug,"title":"Series","id":id])
            return try decoder.decode(PremiereSubscription.self,from:data)
        }
        let jk=try row("jk","example","15")
        let player=#"<a id="marcar_visto"></a><div id="video_box"><iframe src="/view"></iframe></div><a data-anime="15">"#
        precondition(jk.matches(player))
        precondition(!jk.matches(player.replacingOccurrences(of:"15",with:"150")))
        precondition(!jk.matches("<a data-anime='15'>"))
        let tio=try row("tio","example","24")
        precondition(tio.matches(#"<meta content="https://tioanime.com/ver/example-1"><a href="/anime/example"><script>var videos=[["Server","https://player.example/1"]];</script>"#))
        let av=try row("av","example","57")
        precondition(av.matches(#"{media:{slug:"example"},episode:{mediaId:57,number:1},embeds:{SUB:[{url:"https://player.example/1"}]}}"#))
        precondition(!av.matches(#"{media:{slug:"example"},episode:{mediaId:57,number:10},embeds:{SUB:[{url:"https://player.example/1"}]}}"#))
        for invalid in [try row("jk","../foo","14"),try row("hl","example","24"),try row("jk","example","1.*")] {
            precondition(invalid.url==nil && !invalid.matches(player))
        }
        print("Validated first-episode pages, edition identity, private sources and route boundaries.")
        if CommandLine.arguments.count==3 {
            let sample=try row("jk",CommandLine.arguments[1],CommandLine.arguments[2])
            if let url=sample.url,let html=try? await SecondaryCatalog.fetch(url) {
                print("Live check:",sample.slug,"available:",sample.matches(html))
            }else{
                print("Live check: no verified player page, suppressing notification.")
            }
        }
    }
}
