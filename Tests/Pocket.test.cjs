const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/pocketCore.js')
const {amount,convert,currency,numeral,tokyoNow,broadcast,era,marathon}=NekoPocketCore

test('Amounts accept pasted symbols, decimals and whole thousands from either locale',()=>{
  for(const en of [false,true]){
    for(const [input,expected] of [
      ['0',0],['.5',0.5],[',5',0.5],['0.123',0.123],['0,123',0.123],['0007',7],
      ['  ¥ 42  ',42],['￥1,234.50',1234.5],['$ 1.234,50',1234.5],
      ['€ 23\u202f456,78',23456.78],['£1\u00a0234\u00a0567.89',1234567.89],
      ['1 000 000',1000000],['100,000,000',100000000],['100.000.000',100000000],
      ['1.234.567,89',1234567.89],['999999999999999',999999999999999]
    ])assert.equal(amount(input,en),expected,input)
  }
  assert.equal(amount('1.500',false),1500)
  assert.equal(amount('1,500',false),1.5)
  assert.equal(amount('1.500',true),1.5)
  assert.equal(amount('1,500',true),1500)
})

test('Malformed amounts cannot silently change the conversion',()=>{
  for(const en of [false,true]){
    for(const input of ['',null,undefined,' ','.',',','¥','-1','+5','1e3','0x10','123abc','2¥5',
      '$¥3','2 3','1\n2','1,2,3','1..1','12,34.56','12.34,56','1.234,567.89','1,234.5,00',
      '1 234,5 6','1,00 000','1.000.000.000.000.000',1e15,Infinity,NaN]){
      assert.equal(amount(input,en),null,String(input))
    }
  }
})

test('Conversions use the same rate in both directions without rounding intermediate values',()=>{
  assert.equal(convert(0,26.5),0)
  assert.equal(convert(amount('¥ 1.200',false),26.5),31800)
  assert.equal(convert(amount('$ 31.800',false),26.5,true),1200)
  assert.equal(convert(1,0.00625),0.00625)
  for(const [value,rate,inverse] of [[1,0],[1,0,true],[1,-1],[-1,2],[NaN,1],[1,NaN],
    [Infinity,1],[1,Infinity],['12',1],[1,'20'],[Number.MAX_VALUE,2],[1,Number.MIN_VALUE,true]]){
    assert.equal(convert(value,rate,inverse),null)
  }
})

test('The currency follows a valid preference, region or device with a non-yen fallback',()=>{
  assert.equal(currency({currency:'EUR',region:'CO'},'USD'),'EUR')
  for(const [region,code] of Object.entries({CO:'COP',ES:'EUR',MX:'MXN',AR:'ARS',CL:'CLP',PE:'PEN',EC:'USD',US:'USD'})){
    assert.equal(currency({region},'CAD'),code)
  }
  assert.equal(currency({currency:'JPY',region:'MX'},'USD'),'MXN')
  assert.equal(currency({currency:'bad',region:'JP'},'CAD'),'CAD')
  assert.equal(currency({currency:12,region:'constructor'},'JPY'),'COP')
  assert.equal(currency(null,'JPY'),'COP')
  assert.equal(currency(),'COP')
})

test('Japanese number readings cover irregular hundreds, thousands and empty groups',()=>{
  for(const [n,kanji,reading] of [
    [0,'零','rei'],[1,'一','ichi'],[10,'十','jū'],[100,'百','hyaku'],[1000,'千','sen'],
    [300,'三百','sanbyaku'],[600,'六百','roppyaku'],[800,'八百','happyaku'],
    [3000,'三千','sanzen'],[8000,'八千','hassen'],[10000,'一万','ichi man'],
    [10001,'一万一','ichi man ichi'],[100000000,'一億','ichi oku'],[100000010,'一億十','ichi oku jū'],
    [123456789,'一億二千三百四十五万六千七百八十九','ichi oku nisen sanbyaku yonjū go man rokusen nanahyaku hachijū kyū'],
    [999999999999,'九千九百九十九億九千九百九十九万九千九百九十九','kyūsen kyūhyaku kyūjū kyū oku kyūsen kyūhyaku kyūjū kyū man kyūsen kyūhyaku kyūjū kyū']
  ])assert.deepEqual(numeral(n),{kanji,reading},String(n))
  for(const n of [-1,'1',null,1.5,1e12,NaN,Infinity,Number.MAX_SAFE_INTEGER])assert.equal(numeral(n),null)
})

test('Tokyo broadcast dates round-trip across midnight, leap days and New Year',()=>{
  assert.equal(tokyoNow(0),'1970-01-01T09:00')
  assert.equal(tokyoNow(Date.parse('2024-12-31T14:59:59.999Z')),'2024-12-31T23:59')
  assert.equal(tokyoNow(Date.parse('2024-12-31T15:00Z')),'2025-01-01T00:00')
  for(const [day,hour,minute,utc,local] of [
    ['2024-01-01',0,0,'2023-12-31T15:00:00.000Z','2024-01-01T00:00'],
    ['2024-02-28',24,0,'2024-02-28T15:00:00.000Z','2024-02-29T00:00'],
    ['2024-02-29',25,30,'2024-02-29T16:30:00.000Z','2024-03-01T01:30'],
    ['2024-12-31',47,59,'2025-01-01T14:59:00.000Z','2025-01-01T23:59']
  ]){
    const time=broadcast(day,hour,minute)
    assert.equal(time.toISOString(),utc)
    assert.equal(tokyoNow(time.getTime()),local)
  }
  for(const day of ['2024-00-01','2024-13-01','2025-02-29','2024-04-31','1900-02-29','2024-1-1','',null]){
    assert.equal(broadcast(day,9,0),null)
    assert.equal(era(day),null)
  }
  for(const [h,m] of [[-1,0],[48,0],[1.5,0],[0,-1],[0,60],[0,1.5],[1,NaN],['24',0]]){
    assert.equal(broadcast('2024-02-29',h,m),null)
  }
})

test('The real ICU Japanese calendar changes era on the exact civil date',()=>{
  assert.equal(era('1872-12-31'),null)
  for(const [day,kanji,roman,year] of [
    ['1873-01-01','明治','Meiji',6],['1912-07-29','明治','Meiji',45],['1912-07-30','大正','Taisho',1],
    ['1926-12-24','大正','Taisho',15],['1926-12-25','昭和','Showa',1],
    ['1989-01-07','昭和','Showa',64],['1989-01-08','平成','Heisei',1],
    ['2019-04-30','平成','Heisei',31],['2019-05-01','令和','Reiwa',1],['2020-01-01','令和','Reiwa',2]
  ]){
    const result=era(day)
    assert.equal(result.year,year,day)
    assert.equal(result.name.normalize('NFD').replace(/\p{M}/gu,''),roman,day)
    assert.ok(result.jp.startsWith(kanji),day)
    if(year===1)assert.match(result.jp,/元年|1年/)
  }
})

test('Marathon time discounts the current position once and keeps breaks at real speed',()=>{
  assert.equal(marathon({duration:1440}),1440)
  assert.equal(marathon({duration:1440,count:3,position:300,speed:1.5,gap:2}),2920)
  assert.equal(marathon({duration:100,position:25,speed:2,gap:10}),38)
  assert.equal(marathon({duration:10,position:-1,speed:0.5}),20)
  assert.equal(marathon({duration:10,position:11}),0)
  assert.equal(marathon({duration:10,position:11,count:2,gap:1}),70)
  for(const values of [{duration:0},{duration:-1},{position:Infinity},{speed:0},{speed:-1},{speed:'1'},
    {count:NaN},{count:0},{count:1.5},{gap:-1},{gap:Infinity},{duration:Number.MAX_VALUE,count:2}]){
    assert.equal(marathon({duration:60,...values}),null)
  }
})

test('Japanese year ranges include both eras for cutover years',()=>{
  const ranges=NekoPocketCore.eras('2025-11-05')
  assert.deepEqual(ranges.map(({start,min,max})=>[start,min,max]),[
    [2019,1,7],[1989,1,31],[1926,1,64],[1912,1,15],[1868,6,45]
  ])
  assert.equal(ranges[0].jp,'令和')
  assert.equal(NekoPocketCore.eras('2019-04-30')[0].jp,'平成')
})

test('Only the explicit currency preference syncs, including across legacy clients',()=>{
  require('../Resources/account.js')
  const {capture,encode,decode,transaction,apply}=NekoAccount
  const base=capture({}),settings={pocketCurrency:'COP',amount:2745,manual:{COP:125}}
  const incoming=decode(encode(capture(settings)))
  assert.deepEqual(incoming,{...base,pocketCurrency:'COP'})
  const target={saved:[],likes:[],dislikes:[],history:[]}
  const merge=transaction(target,base,incoming,true)
  const change=apply(target,merge.next,{reset(){},encode:()=>JSON.stringify(target)})
  assert.equal(target.pocketCurrency,'COP')
  change.rollback()
  assert.equal(target.pocketCurrency,undefined)
  assert.equal(transaction(settings,incoming,base,false).next.pocketCurrency,'COP')
  assert.equal(transaction({pocketCurrency:'EUR'},incoming,incoming,false).next.pocketCurrency,'EUR')
  assert.equal(transaction(settings,incoming,capture({pocketCurrency:'USD'}),false).next.pocketCurrency,'USD')
  for(const code of ['JPY','abc','abcd',null,['USD'],123])assert.deepEqual(capture({pocketCurrency:code}),base)
})
