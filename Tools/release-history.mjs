// GitHub enforces immutability on new releases. Pin the earlier ones in protected source.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function fingerprint(release,commit) {
  const files=release.assets.map(a=>[a.name,a.id,a.size,a.digest])
    .sort(([a],[b])=>a<b?-1:a>b?1:0)
  return createHash('sha256').update(JSON.stringify([release.id,commit,files])).digest('hex')
}

export function checkHistory(releases,tags,baseline) {
  const remaining=new Map(Object.entries(baseline))
  const commits=new Map(tags.map(t=>[t.name,t.commit.sha]))
  const seen=new Set()
  let count=0
  for(const release of releases){
    if(release.draft)continue
    const tag=release.tag_name
    const commit=commits.get(tag)
    assert(commit&&!seen.has(tag),'Missing tag or duplicate release: '+tag)
    seen.add(tag)
    assert.equal(release.target_commitish,commit,'Unexpected release target: '+tag)
    assert(release.assets.length&&release.assets.every(a=>a.state==='uploaded'&&a.size>0&&/^sha256:[a-f0-9]{64}$/.test(a.digest)),
      'Incomplete assets: '+tag)
    if(remaining.has(tag)){
      assert.equal(fingerprint(release,commit),remaining.get(tag),'Historical release changed: '+tag)
      remaining.delete(tag)
    }else assert.equal(release.immutable,true,'New public release is mutable: '+tag)
    count+=release.assets.length
  }
  assert.equal(remaining.size,0,'Missing historical releases: '+[...remaining.keys()].join(', '))
  return {releases:seen.size,assets:count}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const list=resource=>JSON.parse(execFileSync('gh',['api','--hostname','github.com','--paginate','--slurp',
    'repos/akadoshin/neko/'+resource+'?per_page=100'],{encoding:'utf8',maxBuffer:32*1024*1024})).flat()
  const baseline=JSON.parse(readFileSync(new URL('release-history.json',import.meta.url),'utf8'))
  const result=checkHistory(list('releases'),list('tags'),baseline)
  console.log('Verified',result.releases,'published release tags and',result.assets,'asset records.')
}
