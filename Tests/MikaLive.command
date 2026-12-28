#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/.."
[[ "${1:-}" == --live ]] || { echo "Use --live for five metered requests to the production service."; exit 2; }
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-dialogue.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cat Sources/{NekoLanguage,Account,SecondOpinion}.swift > "$tmp/Live.swift"
cat >> "$tmp/Live.swift" <<'SWIFT'

extension SecondOpinion {
    // One in-memory guest and profile for the entire run. No Keychain access.
    static func exercise() async throws {
        let key=AccountKey()
        let url=URL(string:"https://neko-api.akadoshingames.co/v1/mika")!
        var remaining:Int?
        while let input=readLine() {
            let data=try JSONSerialization.jsonObject(with:Data(input.utf8)) as! Object
            UserDefaults.standard.setVolatileDomain([NekoLanguage.key:data["language"] as! String],forName:UserDefaults.argumentDomain)
            let (request,body)=try await prepare(data["input"] as! String,allowRecap:false)
            let (status,raw)=try await AccountTransport.shared.mika(url,auth:"NekoGuest "+key.guest,scope:key.scope("test"),body:body)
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
    @MainActor static func main() async throws { try await SecondOpinion.exercise() }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/{ProfileStore,Editorial,LocalService,MikaCredentials,MyAnimeList}.swift "$tmp/Live.swift" -o "$tmp/check"
node - "$tmp/check" <<'JS'
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
for(const mod of ['platforms','taste','mika'])require('./Resources/'+mod+'.js')
const proc=spawn(process.argv[2],[],{stdio:['pipe','pipe','inherit']})
const lines=require('node:readline').createInterface({input:proc.stdout})[Symbol.asyncIterator]()
async function check(){
  const engines=new Set()
  const state={assistantAI:true,assistantCloud:true}
  globalThis.companionStatus='available'
  const failures=[]
  for(const [language,message,hint,pattern] of [
    ['es','Niña rara conectada al internet mundo alterno, que serie es?','discover',/lain/i],
    ['es','¿Qué tengo en mi lista?','saved',/lista|guardad/i],
    ['en','Explain how Frieren uses the passage of time to explore friendship without spoilers.','analysis',/time|friend|memory/i],
    ['es','Hay una serie de dos hermanos que son alquimistas, ¿cómo se llama?','identify',/alchemist|alquimista/i],
    ['es','Contrasta dos lecturas de la soledad en Frieren y Barakamon sin spoilers.','compare',/Frieren|Barakamon/i]
  ]){
    const references=hint==='compare'?[
      {item:{source:'jk',title:'Barakamon',year:2014,genres:['Comedia'],summary:'Un calígrafo se instala en una aldea en una isla remota.'}},
      {item:{source:'jk',title:'Sousou no Frieren',year:2023,genres:['Fantasía'],summary:'Una elfa inmortal descubre lo poco que conocía a sus compañeros de viaje.'}}
    ]:[]
    let calls=0
    const call=async(key,input)=>{
      calls++
      assert.equal(key,'secondOpinion')
      assert.equal(JSON.parse(input).question,hint==='saved'?'':message)
      proc.stdin.write(JSON.stringify({language,input})+'\n')
      const {value}=await lines.next()
      const r=JSON.parse(value)
      console.log(language,hint,r.http,r.model||r.code,r.intent,r.tokensIn,r.tokensOut,r.remaining,r.line)
      if(r.http!==200)return value
      assert.equal(r.cached,false)
      assert(r.tokensIn>0&&r.tokensOut>0)
      return value
    }
    const result=await NekoMika.plan({state,message,hint,references,live:()=>true,status:()=>{},call})
    assert.equal(calls,1)
    if(result.error){failures.push(hint);continue}
    assert.match(result.reply,pattern)
    assert.equal(result.routing.managed,true)
    if(['identify','discover'].includes(hint))assert.match(result.guesses.join(' '),pattern)
    engines.add(result.routing.used)
  }
  assert.deepEqual(failures,[])
  assert.deepEqual([...engines].sort(),['anthropic','openai'])
}
check().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>proc.stdin.end())
JS
