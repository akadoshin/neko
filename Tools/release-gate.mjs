// All GitHub I/O is supplied by the publisher. Tests never need credentials.
import assert from 'node:assert/strict'

const check='Neko CI'
const actions=15368

export function requireMain(api,rev,{legacyRetry=false}={}) {
  const branch=api('branches/main')
  assert.equal(branch.commit.sha,rev,'Merge the release PR, fast-forward main and prepare that exact revision.')
  assert.equal(branch.protected,true,'GitHub must protect main.')
  if(legacyRetry)return // Older public versions predate the push workflow.
  const rules=api('rules/branches/main')
  assert(rules.some(r=>r.type==='pull_request'),'Require pull requests on main.')
  assert(rules.some(r=>r.type==='required_status_checks'&&r.parameters.required_status_checks.some(
    c=>c.context===check&&c.integration_id===actions)),'Require the Neko CI check from GitHub Actions on main.')
  const [run]=api('actions/workflows/ci.yml/runs?branch=main&event=push&head_sha='+rev+'&per_page=1').workflow_runs
  const passed=r=>r?.head_sha===rev&&r.status==='completed'&&r.conclusion==='success'
  const retry='Wait for a successful Neko CI push run on this exact main revision, then retry publish.'
  assert(passed(run)&&run.head_branch==='main'&&run.event==='push',retry)
  const jobs=api('actions/runs/'+run.id+'/jobs?filter=latest&per_page=100').jobs
  assert(jobs.some(job=>job.name===check&&passed(job)),retry)
}

export function inspectRelease(remote,expected,{draft=false,partial=false}={}) {
  const {tag,rev,notes,hashes}=expected
  assert.equal(remote.tag_name,tag,'Unexpected release tag.')
  assert.equal(remote.target_commitish,rev,'Release target differs from the prepared revision.')
  assert.equal(remote.name,'Neko '+tag.slice(1),'Unexpected release title.')
  assert.equal(remote.body?.trim().replaceAll('\r\n','\n'),notes,'Release notes differ from the reviewed notes.')
  assert.equal(remote.draft,draft)
  assert.equal(remote.prerelease,false)
  if(!draft&&!expected.legacyRetry)assert.equal(remote.immutable,true,'The release is not immutable. Stop before deploying.')
  const missing=new Set(Object.keys(hashes))
  for(const asset of remote.assets){
    assert(missing.delete(asset.name),'Unexpected or duplicate asset: '+asset.name)
    assert.equal(asset.state,'uploaded','Incomplete upload: '+asset.name)
    assert.equal(asset.digest,'sha256:'+hashes[asset.name],'Wrong digest: '+asset.name)
  }
  if(!partial)assert.equal(missing.size,0,'Missing release assets: '+[...missing].join(', '))
  return [...missing]
}

// A draft can exist without a Git ref until GitHub publishes it. Never move an
// existing tag, replace a mismatched upload or silently accept an unrelated draft.
export function publishDraft(github,expected,previous) {
  const {api,find,create,upload,publish,tagRevision,clean}=github
  const {tag,rev}=expected
  const gate=()=>{
    clean()
    requireMain(api,rev)
    assert.equal(api('immutable-releases').enabled,true,'Enable immutable releases before publishing.')
    assert.equal(api('releases/latest').tag_name,previous,'The latest release changed. Recheck the version.')
  }
  gate()
  const ids=find(tag)
  assert(ids.length<=1,'More than one release uses this tag. Review drafts first.')
  const ref=tagRevision()
  assert(!ref||(ids.length===1&&ref===rev),'The release tag is already taken.')
  const id=ids[0]??create().id
  assert(Number.isSafeInteger(id)&&id>0,'Invalid release ID.')
  const readDraft=()=>api('releases/'+id)
  const missing=inspectRelease(readDraft(),expected,{draft:true,partial:true})
  if(missing.length)upload(missing)
  gate()
  const target=tagRevision()
  assert(!target||target===rev,'Release tag moved during upload.')
  inspectRelease(readDraft(),expected,{draft:true})
  inspectRelease(publish(id),expected)
}
