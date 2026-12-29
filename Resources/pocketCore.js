;(() => {
  'use strict'

  // A single separator follows the input locale for ambiguous groups. Accept
  // pasted currency amounts in either notation without dropping bad digits.
  function amount(text,en) {
    let value=String(text).trim().replace(/^[¥￥$€£]\s*/, '')
    if(/\s/.test(value)){
      if(!/^[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+(?:[,.]\d+)?$/.test(value))return null
      value=value.replace(/[ \u00a0\u202f]/g,'')
    }
    if(!/^[\d.,]+$/.test(value))return null
    const grouping=en?',':'.', decimal=en?'.':','
    if(value.includes(grouping)&&value.includes(decimal)){
      if(!/^(?:\d{1,3}(?:,\d{3})+\.\d+|\d{1,3}(?:\.\d{3})+,\d+)$/.test(value))return null
      value=value.replace(/[,\.](?=.*[,\.])/g,'').replace(',','.')
    }else if(/^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(value)&&(value.includes(grouping)||value.split(decimal).length>2)){
      value=value.replace(/[.,]/g,'')
    }else value=value.replace(',','.')
    if(!/^(?:\d+\.?\d*|\.\d+)$/.test(value))return null
    const n=Number(value)
    return Number.isFinite(n)&&n<1e15?n:null
  }

  function convert(value,rate,inverse=false){
    if(!Number.isFinite(value)||value<0||!Number.isFinite(rate)||rate<=0)return null
    const total=inverse?value/rate:value*rate
    return Number.isFinite(total)?total:null
  }

  const digits='零一二三四五六七八九'
  const readings=['','ichi','ni','san','yon','go','roku','nana','hachi','kyū']
  const sounds={300:'sanbyaku',600:'roppyaku',800:'happyaku',3000:'sanzen',8000:'hassen'}
  function numeral(value){
    if(!Number.isSafeInteger(value)||value<0||value>=1e12)return null
    if(!value)return {kanji:'零',reading:'rei'}
    let kanji=''
    const words=[]
    for(let unit=2;unit>=0;unit--){
      const group=Math.floor(value/(10000**unit))%10000
      if(!group)continue
      for(let power=3;power>=0;power--){
        const base=10**power,digit=Math.floor(group/base)%10
        if(!digit)continue
        const include=digit!==1||power===0
        kanji+=(include?digits[digit]:'')+['','十','百','千'][power]
        words.push(sounds[digit*base]||((include?readings[digit]:'')+['','jū','hyaku','sen'][power]))
      }
      kanji+=['','万','億'][unit]
      if(unit)words.push(unit===1?'man':'oku')
    }
    return {kanji,reading:words.join(' ')}
  }

  // Japanese late-night listings keep the broadcast date past midnight.
  const tokyoNow=(now=Date.now())=>new Date(now+9*3600000).toISOString().slice(0,16)
  function broadcast(day,hour,minute){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isInteger(hour)||hour<0||hour>47||
      !Number.isInteger(minute)||minute<0||minute>59)return null
    const date=new Date(day+'T00:00:00Z')
    if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==day)return null
    date.setUTCHours(hour-9,minute)
    return date
  }

  function era(day){
    if(!broadcast(day,9,0)||day<'1873-01-01')return null
    const date=new Date(day+'T12:00:00Z')
    const options={era:'long',year:'numeric',timeZone:'UTC'}
    const japanese=new Intl.DateTimeFormat('ja-JP-u-ca-japanese',options)
    if(japanese.resolvedOptions().calendar!=='japanese')return null
    const parts=new Intl.DateTimeFormat('en-US-u-ca-japanese',options).formatToParts(date)
    return {jp:japanese.format(date),name:parts.find(p=>p.type==='era').value,year:Number(parts.find(p=>p.type==='year').value)}
  }

  // Walk back across era boundaries using the system calendar. In a transition
  // year both the former and the new era can describe the same Gregorian year.
  function eras(until){
    const ranges=[]
    let day=until,entry=era(day)
    while(entry&&entry.year>0){
      const start=Number(day.slice(0,4))-entry.year+1
      ranges.push({name:entry.name,jp:entry.jp.replace(/[元0-9]+年$/u,''),start,
        min:Math.max(1,1873-start+1),max:entry.year})
      if(start<=1873)break
      day=start+'-01-01'
      if(era(day)?.name===entry.name)day=(start-1)+'-12-31'
      entry=era(day)
    }
    return ranges
  }

  function marathon({duration,position=0,speed=1,count=1,gap=0}){
    if(![duration,position,speed,count,gap].every(Number.isFinite)||duration<=0||
      speed<=0||!Number.isInteger(count)||count<1||gap<0)return null
    const total=Math.ceil((duration*count-Math.min(Math.max(position,0),duration))/speed+(count-1)*gap*60)
    return Number.isSafeInteger(total)?total:null
  }

  const currencyByRegion={CO:'COP',ES:'EUR',MX:'MXN',AR:'ARS',CL:'CLP',PE:'PEN',EC:'USD',US:'USD'}
  globalThis.NekoPocketCore={amount,convert,numeral,tokyoNow,broadcast,era,eras,marathon,
    currency:(prefs,native)=>[prefs?.currency,currencyByRegion[prefs?.region],native,'COP'].find(code=>typeof code==='string'&&/^[A-Z]{3}$/.test(code)&&code!=='JPY')}
})()
