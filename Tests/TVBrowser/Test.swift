import Foundation
@main @MainActor struct TVReceiverCheck {
    static func main() async throws {
        let folder=URL(fileURLWithPath:CommandLine.arguments[1])
        let file=folder.appendingPathComponent("sample.mp4")
        let encoder=TVEncoder(folder:folder,offset:0,browserOutput:true)
        let tv=TVRenderer(name:"Local",host:"127.0.0.1",local:"127.0.0.1",control:URL(string:"http://127.0.0.1/")!)
        var titles=true
        let guest=TVBrowser(root:URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Resources"),showTitles:{titles})
        let url=try await guest.open(tv)
        defer {guest.close();encoder.stop()}
        try await encoder.start(source:file,expected:32)
        let stream=try TVRelay(file:encoder.output,receiver:tv,progressive:true)
        defer {stream.stop()}
        let address=try await stream.open()
        guest.load(address,title:"Neko • Episode 1",duration:32,fragments:stream)
        guest.together=true
        guest.controls=["mode":"watch","reactions":true,"count":2,"avatar":3,"color":0,"hasNext":true,
                        "title":"Test show","label":"Episode 1","previous":"0.125","next":"2"]
        let asking=TVBrowser.CheckIn(["id":123,"phase":"asking","seconds":43,"private":"ignored"])
        let paused=TVBrowser.CheckIn(["id":123,"phase":"paused","seconds":0])
        guard asking?.payload.count==4,asking?.accepts("here",id:123)==true,
              asking?.accepts("resume",id:123)==false,asking?.accepts("pause",id:124)==false,
              paused?.accepts("dismiss",id:123)==true,paused?.accepts("here",id:123)==false,
              paused?.accepts("stop",id:123)==false,
              TVBrowser.CheckIn(["id":true,"phase":"paused","seconds":0])==nil,
              TVBrowser.CheckIn(["id":0,"phase":"asking","seconds":12])==nil,
              TVBrowser.CheckIn(["id":1.2,"phase":"asking","seconds":10])==nil,
              TVBrowser.CheckIn(["id":1,"phase":"asking","seconds":61])==nil,
              TVBrowser.CheckIn(["id":1,"phase":"running","seconds":60])==nil else{throw TVFailure.response}
        var reactions=[String]()
        var answers=[TVBrowser.Input]()
        guest.onInput={ [weak guest] input in
            if case .checkIn = input {
                answers.append(input)
                guest?.checkIn=answers.count==1 ? paused:nil
                return true
            }
            guard case .react(let name)=input else{return false}
            reactions.append(name)
            titles=false
            guest?.checkIn=asking
            return true
        }
        try url.write(to:folder.appendingPathComponent("url"),atomically:true,encoding:.utf8)
        var phase=0
        for _ in 0..<600 {
            if encoder.complete {stream.finish()}
            try await Task.sleep(for:.milliseconds(100))
            guard guest.ready else{continue}
            let (status,position)=try guest.transport()
            if phase==0,status=="PLAYING",(position.second ?? 0)>=2 {
                guest.sticker="heart";guest.stickerID=1
                try guest.control(.pause,owner:address)
                phase=1
            }else if phase==1,status=="PAUSED_PLAYBACK" {
                if reactions.isEmpty || answers.count<2 {continue}
                guard answers==[.checkIn(id:123,value:"pause"),.checkIn(id:123,value:"resume")] else{throw TVFailure.response}
                print("PASS Check-in, remote and pointer answers, stale action and phase validation")
                guard reactions==["laugh"] else{throw TVFailure.response}
                print("PASS Received one reaction selected with the TV arrow keys")
                try await Task.sleep(for:.seconds(1))
                print("Paused",guest.displayTime,guest.width,guest.painted,guest.ahead,guest.canSeek(1),guest.waiting);fflush(stdout)
                guard guest.painted==1,guest.width>0,!guest.canSeek(-1),!guest.canSeek(32) else{throw TVFailure.response}
                let tick=ProcessInfo.processInfo.systemUptime
                guard try await guest.seek(1,owner:address,paused:true),
                      try guest.transport().0=="PAUSED_PLAYBACK" else{throw TVFailure.response}
                print("PASS confirmed sticker and buffered seek",ProcessInfo.processInfo.systemUptime-tick)
                try guest.control(.play,owner:address)
                phase=2
            }else if phase==2,status=="PLAYING",(position.second ?? 0)>=4,guest.canSeek(30) {
                guard try await guest.seek(30,owner:address,paused:true) else{throw TVFailure.response}
                try await Task.sleep(for:.milliseconds(600))
                guard try guest.transport().0=="PAUSED_PLAYBACK" else{throw TVFailure.response}
                try guest.control(.play,owner:address)
                phase=3
            }else if phase==3,status=="STOPPED",(position.second ?? 0)>=31 {
                print("PASS User pause and sealed stream completion without a browser ended flag")
                titles=true
                guest.load(address,title:"Neko • Episode 2",duration:32)
                phase=4
            }else if phase==4,status=="PLAYING",(position.second ?? 0)>=1 {
                try await Task.sleep(for:.seconds(1))
                guard reactions==["laugh"],answers.count==2 else{throw TVFailure.response}
                print("PASS Decoded video, sticker, pause, resume and episode replacement")
                return
            }
        }
        throw TVFailure.timedOut
    }
}
