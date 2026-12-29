#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
[[ "${1:-}" == --local || "${1:-}" == --live || "${1:-}" == --live-ui ]] || { echo "Use --local for offline evidence, --live for five metered requests or --live-ui for six in WebKit."; exit 2; }
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-dialogue.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat Sources/{NekoLanguage,Account,SecondOpinion}.swift > "$tmp/Live.swift"
cat >> "$tmp/Live.swift" <<'SWIFT'

extension SecondOpinion {
    // One in-memory guest and profile for the entire run. No Keychain access.
    static func exercise() async throws {
        let key=AccountKey()
        let url=URL(string:"https://neko-api.akadoshingames.co/v1/mika")!
        let auth="NekoGuest "+key.guest,scope=key.scope("test")
        let (status,raw)=try await AccountTransport.shared.mika(url.appendingPathComponent("usage"),auth:auth,scope:scope,body:nil,goalVersion:nil)
        guard status==200,let budget=try JSONSerialization.jsonObject(with:raw) as? Object,
              budget["available"] as? Bool==true,let available=budget["remaining"] as? Int,available>=(CommandLine.arguments.last == "--live-ui" ? 6 : 5) else {
            print(try encode(["http":status,"code":status==200 ? "not_enough_quota":"meter_unavailable"]))
            fflush(stdout)
            return
        }
        var remaining:Int?=available
        while let input=readLine() {
            let data=try JSONSerialization.jsonObject(with:Data(input.utf8)) as! Object
            UserDefaults.standard.setVolatileDomain([NekoLanguage.key:data["language"] as! String],forName:UserDefaults.argumentDomain)
            let (request,body)=try await prepare(data["input"] as! String,allowRecap:false)
            let (status,raw)=try await AccountTransport.shared.mika(url,auth:auth,scope:scope,body:body,goalVersion:request.goalVersion)
            let response=try JSONSerialization.jsonObject(with:raw) as! Object
            guard status==200,let left=response["remaining"] as? Int else {
                print(try encode(["code":response["error"] as? String ?? "unavailable","http":status]))
                fflush(stdout)
                remaining=nil
                continue
            }
            if let remaining {precondition(left==remaining-1)}
            remaining=left
            var result=try answer(raw,value:request)
            result["remaining"]=left
            print(try encode(result))
            fflush(stdout)
        }
    }
}
@main struct LiveMika {
    @MainActor static func main() async throws {
        if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--knowledge" {
            let file=URL(fileURLWithPath:"Resources/NekoIndex.sqlite")
            print(try await Knowledge(file:file).handle(CommandLine.arguments[2]))
        } else if CommandLine.arguments.count == 2, ["--live","--live-ui"].contains(CommandLine.arguments[1]) {
            try await SecondOpinion.exercise()
        }
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{ProfileStore,Editorial,LocalService,MikaCredentials,MyAnimeList,Knowledge,PlotVectors,Multilingual}.swift "$tmp/Live.swift" -o "$tmp/check"
if [[ "$1" == --live-ui ]]; then
  node Tests/MikaLiveUI.cjs "$tmp/check" "$1"
  exit
fi
node - "$tmp/check" "$1" <<'JS'
const assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
for(const mod of ['locale','platforms','taste','clues-data','clues','plot-words','story-tags','story-terms',
  'story-prior','story-supplement','story-search','story-match','explore-index','identify','mika'])require('./Resources/'+mod+'.js')
const live=process.argv[3]==='--live'
let proc
const knowledge=async(key,input)=>{
  assert.equal(key,'knowledge')
  assert.equal(JSON.parse(input).op,'plots')
  return execFileSync(process.argv[2],['--knowledge',input],{encoding:'utf8'})
}
async function check(){
  const engines=new Set()
  const state={assistantAI:true,assistantCloud:true}
  // This test uses the public index and native vector encoders. Apple
  // language-model preflight runs separately in MikaApple.command.
  const prepared=[]
  const failures=[]
  for(const [language,message,hint,pattern] of [
    ['es','Niña rara conectada al internet mundo alterno, que serie es?','discover',/lain/i],
    ['es','¿Qué tengo en mi lista?','saved',/lista|guardad/i],
    ['en','Explain how Frieren uses the passage of time to explore friendship without spoilers.','analysis',/time|friend|memory/i],
    ['es','Hay una serie de dos hermanos que son alquimistas, ¿cómo se llama?','identify',/alchemist|alquimista/i],
    ['es','Contrasta dos lecturas de la soledad en Frieren y Barakamon sin spoilers.','compare',/Frieren|Barakamon/i]
  ]){
    const identifying=['identify','discover'].includes(hint)
    const references=identifying?await NekoIdentify.evidence({text:message,
      format:NekoTaste.identificationFormat(message),call:knowledge}):
      hint==='saved'?[]:NekoMika.mentioned(message,NekoExploreIndex.rows())
    const evidence=NekoMika.evidence(references)
    if(identifying)assert.match(evidence.map(v=>v.title).join(' '),pattern)
    else assert.equal(evidence.length,hint==='saved'?0:hint==='compare'?2:1)
    console.log('Local',language,hint,evidence.map(v=>v.title))
    prepared.push({language,message,hint,pattern,references,evidence})
  }
  if(!live)return
  // Finish all offline evidence checks before opening a metered session.
  proc=spawn(process.argv[2],['--live'],{stdio:['pipe','pipe','inherit']})
  const lines=require('node:readline').createInterface({input:proc.stdout})[Symbol.asyncIterator]()
  for(const {language,message,hint,pattern,references,evidence} of prepared){
    let calls=0
    const call=async(key,input)=>{
      calls++
      assert.equal(key,'secondOpinion')
      assert.equal(JSON.parse(input).question,hint==='saved'?'':message)
      assert.deepEqual(JSON.parse(input).evidence,evidence)
      proc.stdin.write(JSON.stringify({language,input})+'\n')
      const {value}=await lines.next()
      const r=JSON.parse(value)
      console.log(language,hint,r.http,r.model||r.code,r.intent,r.tokensIn,r.tokensOut,r.remaining,r.line)
      if(r.http!==200||r.code)return value
      assert.equal(r.cached,false)
      assert(r.tokensIn>0&&r.tokensOut>0)
      return value
    }
    const result=await NekoMika.plan({state,message,hint,references,live:()=>true,status:()=>{},call})
    assert.equal(calls,1)
    if(result.error){failures.push(hint);break}
    assert.match(result.reply,pattern)
    assert.equal(result.routing.managed,true)
    if(['identify','discover'].includes(hint))assert.match(result.guesses.join(' '),pattern)
    engines.add(result.routing.used)
  }
  assert.deepEqual(failures,[])
  assert.deepEqual([...engines].sort(),['anthropic','openai'])
}
check().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>proc?.stdin.end())
JS
