import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectRelease,publishDraft,requireMain} from './release-gate.mjs'

const rev='a'.repeat(40)
const expected={rev,tag:'v1.2.3',notes:'Release notes',hashes:{'build.zip':'1'.repeat(64),'feed.xml':'2'.repeat(64)}}
const asset=name=>({name,state:'uploaded',digest:'sha256:'+expected.hashes[name]})
const draft=()=>({id:42,draft:true,prerelease:false,immutable:false,tag_name:expected.tag,
  target_commitish:rev,name:'Neko 1.2.3',body:expected.notes+'\n',assets:[]})

function fixture(){
  const success={head_sha:rev,status:'completed',conclusion:'success'}
  const state={
    branch:{protected:true,commit:{sha:rev}},
    rules:[{type:'pull_request'},{type:'required_status_checks',parameters:{
      required_status_checks:[{context:'Neko CI',integration_id:15368}]}}],
    run:{...success,id:15,head_branch:'main',event:'push'},
    job:{...success,name:'Neko CI'},immutable:true,latest:'v1.2.2',tag:'',writes:[]
  }
  const github={
    api:path=>{
      switch(path){
        case 'branches/main':return state.branch
        case 'rules/branches/main':return state.rules
        case 'actions/workflows/ci.yml/runs?branch=main&event=push&head_sha='+rev+'&per_page=1':return {workflow_runs:[state.run]}
        case 'actions/runs/15/jobs?filter=latest&per_page=100':return {jobs:[state.job]}
        case 'immutable-releases':return {enabled:state.immutable}
        case 'releases/latest':return {tag_name:state.latest}
        case 'releases/42':return state.release
        default:throw Error('Unexpected endpoint '+path)
      }
    },
    clean(){},tagRevision:()=>state.tag,find:()=>state.release?[42]:[],
    create:()=>{state.writes.push('create');return state.release=draft()},
    upload:names=>{
      state.writes.push(names)
      state.release.assets.push(...names.map(asset))
      state.afterUpload?.()
    },
    publish:id=>{
      assert.equal(id,42)
      state.writes.push('publish')
      return {...state.release,draft:false,immutable:true}
    }
  }
  return {state,github,run:()=>publishDraft(github,expected,'v1.2.2')}
}

test('a release with no tag yet is published only after all files are in the draft',()=>{
  const {state,run}=fixture()
  run()
  assert.deepEqual(state.writes,['create',['build.zip','feed.xml'],'publish'])
})

test('resume an interrupted draft without overwriting its verified assets',()=>{
  const {state,run}=fixture()
  state.release=draft()
  state.release.assets.push(asset('build.zip'))
  run()
  assert.deepEqual(state.writes,[['feed.xml'],'publish'])
})

test('unprotected or stale main, missing or failing push checks and tag collisions stop before writes',()=>{
  for(const change of [
    s=>s.branch.protected=false,s=>s.branch.commit.sha='different',s=>s.rules.shift(),
    s=>s.rules[1].parameters.required_status_checks[0].integration_id=-1,
    s=>s.run=undefined,s=>s.run.head_sha='other',s=>s.run.event='pull_request',
    s=>s.run.conclusion='failure',s=>s.job.status='in_progress',s=>s.job.conclusion='skipped',
    s=>s.job.name='Other',s=>s.immutable=false,s=>s.tag=rev,s=>s.latest='v2.0.0'
  ]){
    const {state,run}=fixture()
    change(state)
    assert.throws(run,assert.AssertionError)
    assert.deepEqual(state.writes,[])
  }
})

test('unexpected drafts and incorrect or partial uploads cannot be published',()=>{
  for(const change of [
    r=>r.body='different',r=>r.target_commitish='wrong',r=>r.prerelease=true,r=>r.draft=false,
    r=>r.assets.push({name:'unknown'}),r=>r.assets.push(asset('build.zip'),asset('build.zip')),
    r=>r.assets.push({...asset('build.zip'),state:'starter'}),r=>r.assets.push({...asset('build.zip'),digest:'wrong'})
  ]){
    const {state,run}=fixture()
    state.release=draft()
    change(state.release)
    assert.throws(run,assert.AssertionError)
    assert.deepEqual(state.writes,[])
  }
})

test('recheck branch, policy, checks, tag, latest version and digests after upload',()=>{
  for(const change of [
    s=>s.branch.commit.sha='different',s=>s.immutable=false,s=>s.job.conclusion='failure',
    s=>s.tag='another',s=>s.latest='v2.0.0',s=>s.release.assets.pop(),s=>s.release.assets[0].digest='wrong'
  ]){
    const {state,run}=fixture()
    state.afterUpload=()=>change(state)
    assert.throws(run,assert.AssertionError)
    assert(!state.writes.includes('publish'))
  }
})

test('only a retry of an existing public legacy version can skip the new immutability marker and push check',()=>{
  const {state,github}=fixture()
  const published={...draft(),assets:Object.keys(expected.hashes).map(asset),draft:false}
  assert.throws(()=>inspectRelease(published,expected),/immutable/)
  const legacy={...expected,legacyRetry:true}
  inspectRelease(published,legacy)
  state.run=undefined
  requireMain(github.api,rev,legacy)
  state.branch.commit.sha='moved'
  assert.throws(()=>requireMain(github.api,rev,legacy),/fast-forward/)
  assert.throws(()=>inspectRelease({...published,assets:[]},legacy),/Missing/)
})
