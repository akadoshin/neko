#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-stories.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
# El índice portátil tiene su propio modelo y puede usarse sin NLEmbedding.
cp Resources/{NekoMulti.bin,NekoIndex.sqlite} "$scratch/"
cat > "$scratch/Test.swift" <<'SWIFT'
import Foundation

@main struct Check {
    static func main() async throws {
        let base = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let engine = Knowledge(file:base.appendingPathComponent("NekoIndex.sqlite"))
        let result = try await engine.handle(CommandLine.arguments[2])
        print(result)
    }
}
SWIFT
xcrun swiftc -swift-version 5 -parse-as-library Sources/{PlotVectors,Multilingual,Knowledge}.swift "$scratch/Test.swift" -o "$scratch/test"
node - "$scratch" <<'JS'
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
for(const name of ['taste','platforms','facts','clues-data','clues','plot-words','story-tags','story-terms','story-prior','story-supplement','story-search','story-match','identify']){
  require('./Resources/'+name+'.js')
}
const path=process.argv[2]
let queries=0
async function call(handler,body){
  assert.equal(handler,'knowledge')
  const result=execFileSync(path+'/test',[path,body],{encoding:'utf8'})
  if(JSON.parse(body).op==='plots'){
    const data=JSON.parse(result)
    assert.equal(data.neighbors.length,0)
    assert.ok(data.multilingual.length)
    queries++
  }
  return result
}
async function ask(text,status='unavailable'){
  const format=NekoTaste.identificationFormat(text)
  return NekoIdentify.resolve({text,format,call,known:[],pack:item=>item,
    live:()=>true,status:()=>{},routing:{status}})
}
async function verify(){
  const corpus=require('./Tests/MikaScenarios/relatos/core.json')
  for(const test of corpus.filter(t=>['s1','s2','s6'].includes(t.id))){
    const turn=await ask(test.q)
    assert.match(turn.items[0]?.item.title,new RegExp(test.first,'i'))
    assert.equal(turn.layout,'search')
  }
  const query='Niña rara conectada al internet mundo alterno, ¿qué serie es?'
  const result=await ask(query,'failed')
  assert.equal(result.items.length,1)
  assert.equal(result.items[0].item.title,'Serial Experiments Lain')
  assert.equal(result.items[0].item.year,'1998')
  assert.notEqual(result.items[0].item.source,'index')
  assert.deepEqual((await ask('una chica con pelo azul')).items,[])
  assert.ok(queries>0)
  const count=queries
  assert.deepEqual((await ask(query,'disabled')).items,[])
  assert.equal(queries,count)
  console.log('Mika · Identificación local sin modelo de español ni conexión externa verificada')
}
verify().catch(e=>{console.error(e);process.exitCode=1})
JS
