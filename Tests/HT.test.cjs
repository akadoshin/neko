const {strict:assert}=require('node:assert')
require('../Resources/ht.js')
const make=(ep,overrides={})=>({id:'eid'+ep,slug:'fiction-episode-'+ep,title:'Fiction',titleId:'tid',titleSlug:'fiction',ep,description:'Married adults at their workplace',tags:['Romance'],year:2026,language:'SUB',duration:'25:19',cover:'/uploads/test/cover.jpg',embedUrl:'https://nhplayer.com/v/abc'+ep+'/',releasedAt:'2026-05-01',...overrides})
const frame=obj=>{
 const line='9:'+JSON.stringify(obj)+'\n'
 return [line.slice(0,15),line.slice(15)].map(s=>'<script>self.__next_f.push('+JSON.stringify([1,s])+')</script>').join('')
}
let names=[],entries=[make(2),make(1),make(1)]
globalThis.getHTText=async path=>{
 names.push(path)
 if(path==='/')return frame({items:entries})
 if(path==='/series/fiction')return frame({children:entries.map(v=>({v}))})
 if(path==='/browse')return frame({initialVideos:entries,initialPages:2,initialFilters:{page:1}})
 if(path==='/api/search?q=fiction&limit=40')return JSON.stringify({videos:entries})
 throw new Error('Unexpected path')
}
;(async()=>{
 const show=await HTCatalog.series('fiction')
 assert.equal(show.total,2)
 assert.equal(show.id,'tid')
 assert.equal(show.source,'ht')
 assert.equal((await HTCatalog.home()).latest.length,2)
 assert.equal((await HTCatalog.list({q:'fiction'})).items.length,1)
 assert.equal((await HTCatalog.list({q:'student'})).items.length,0)
 assert.equal((await HTCatalog.list({genero:'romance'})).items.length,1)
 assert.equal((await HTCatalog.list({fecha:'1999'})).items.length,0)
 assert.equal((await HTCatalog.list({letra:'F'})).items.length,1)
 assert.equal((await HTCatalog.list({p:2,q:'fiction'})).items.length,0)
 const e=await HTCatalog.episode('fiction',2)
 assert.equal(e.next,'')
 assert.equal(e.prev,'1')
 assert.equal(e.embeds.SUB[0].url,'https://nhplayer.com/v/abc2/')
 assert.equal(e.externalURL,'https://hentai.tv/hentai/fiction-episode-2')
 assert.equal(names.filter(x=>x==='/series/fiction').length,1)
 await assert.rejects(HTCatalog.episodes({...show,id:'wrong'}))
 await assert.rejects(HTCatalog.series('http://fake'))
 await assert.rejects(HTCatalog.episode('fiction',3))
 for(const overrides of [{embedUrl:'https://nhplayer.com.fake/v/test/'},{description:'unknown'},{description:'a 16-year-old student at workplace'},{description:'child or teenager at a workplace'},{tags:['school']},{titleSlug:'../wrong'},{titleId:'<script>'}]){
  HTCatalog.clear();entries=[make(1,overrides)]
  await assert.rejects(HTCatalog.series('fiction'))
 }
 HTCatalog.clear();entries=[make(1,{cover:'https://hentai.tv/uploads/image.png'})]
 assert.equal((await HTCatalog.series('fiction')).poster,'')
 console.log('HTCatalog synthetic metadata tests passed')
})().catch(x=>{console.error(x);process.exit(1)})
