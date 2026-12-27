export function json(value,status=200,extra={}){
  return new Response(status===304?null:JSON.stringify(value),{status,headers:{
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin',...extra
  }})
}
export function limit(){return json({error:'rate_limited'},429,{'Retry-After':'60'})}
export function method(allowed){return json({error:'method'},405,{Allow:allowed})}

// Check the envelope's base64 shape and size without decoding its contents.
export function validBox(box,maximum){
  return typeof box==='string'&&box.length>=40&&box.length<=maximum&&box.length%4===0&&
    !/[^A-Za-z0-9+/=]/.test(box)&&(!box.includes('=')||box.indexOf('=')===box.length-1||
      (box.indexOf('=')===box.length-2&&box.endsWith('==')))
}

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
