import {generate} from '../../Deploy/bulletin.mjs'
import {downloads} from './data.mjs'

// This bundle only gets a command name. No credentials, private counters or
// caller-provided query text ever become part of a provider request.
async function anonymous(url,options){
  const response=await fetch(url,{
    ...options,headers:options.method==='POST'?{'Content-Type':'application/json',Accept:'application/json'}:
      {Accept:'application/vnd.github+json'},
    mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'
  })
  if(/no-store/i.test(response.headers.get('cache-control')||''))throw Error('Storage disabled')
  return response
}

export async function counts(){
  try{
    const files=await downloads(anonymous)
    return files.length&&files.length<=1000?files:null
  }catch{return null}
}

export async function feeds(selection){
  const names=['calendar','trends'].filter(name=>selection==='both'||name===selection)
  const result={}
  await Promise.all(names.map(async name=>{
    try{
      const {value,ttl}=await generate(name,anonymous)
      if(ttl)result[name]=value
    }catch{} // A missing projection falls back to the server's own publisher.
  }))
  return Object.keys(result).length?result:null
}
