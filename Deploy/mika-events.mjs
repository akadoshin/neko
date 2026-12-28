const tasks={dialogue:'aiReason',reason:'aiReason',identify:'aiIdentify',editorial:'aiEditorial',episode:'aiEpisode'}
const errors={quota:'aiQuota',rate:'aiRate',unsupported:'aiUnsupported',invalid:'aiInvalid'}

// Report only identifiers from the fixed vocabulary. Future response fields,
// exception messages and provider error strings must never turn into labels.
export function mikaEvents(task,result){
  if(!Object.hasOwn(tasks,task))return []
  const name=tasks[task]
  if(!result||result.error){
    return [name,Object.hasOwn(errors,result?.error)?errors[result.error]:'aiUnavailable']
  }
  return result.cached?[name,'aiAnswered','aiCached']:[name,'aiAnswered']
}
