export function json(value,status=200,extra={}){
  return new Response(status===304?null:JSON.stringify(value),{status,headers:{
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin',...extra
  }})
}
export function limit(){return json({error:'rate_limited'},429,{'Retry-After':'60'})}
export function method(allowed){return json({error:'method'},405,{Allow:allowed})}

export async function readJSON(message,max){
  if(Number(message.headers.get('Content-Length'))>max)throw new RangeError()
  const reader=message.body?.getReader()
  if(!reader)throw new SyntaxError()
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let body='',size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>max)throw new RangeError()
      body+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(body+decoder.decode())
  }catch(e){
    await reader.cancel().catch(()=>{})
    throw e
  }
}
