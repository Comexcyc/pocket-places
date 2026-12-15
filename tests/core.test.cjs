const test=require('node:test')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/../web/index.html','utf8')
const scripts=[...html.matchAll(/<script[^>]*>([^]*?)<\/script>/g)]
scripts.forEach(s=>new Function(s[1]))
const {classify,extract,parseShare,placeFromShare}=new Function(scripts[0][1]+';return {classify,extract,parseShare,placeFromShare}')()
const short='https://maps.app.goo.gl/xyz'
for(const [raw,name,cat] of [
 [short,'',5],['Cafe Rio · Lisboa\n'+short,'Cafe Rio',1],
 ['https://www.google.com/maps/place/Sushi+Bar/@38,9','Sushi Bar',0],
 ['https://maps.google.pt/?q=Jardim+Verde','Jardim Verde',3],
 ['https://google.com/maps/search/?api=1&query=City%20Museum','City Museum',4],
 ['面包店 '+short,'面包店',2]
])test(raw,()=>{const p=extract(raw);assert.ok(p.url);assert.equal(p.name,name);assert.equal(classify(p.name),cat)})
test('ignore unrelated URLs',()=>{for(const s of ['javascript:1','https://example.com/maps','https://maps.app.goo.gl.example.org/'])assert.equal(extract(s).url,'')})
test('parseShare fills name, area and category from Maps share text',()=>{
 const p=parseShare('Cafe Rio\n4.8 ★★★★☆ · Cafe\nRua da Prata 52, Lisboa\n'+short)
 assert.equal(p.name,'Cafe Rio')
 assert.equal(p.area,'Rua da Prata 52, Lisboa')
 assert.equal(p.cat,1)
 assert.equal(p.note,'')
 assert.equal(parseShare('Cafe Rio · Lisboa\n'+short).area,'Lisboa')
 assert.equal(parseShare('Check out Sushi Bar.\n'+short).name,'Sushi Bar')
 assert.equal(parseShare('Jardim Verde\n3.9 (120) · Park\n'+short).cat,3)
})
test('placeFromShare creates want-to-go records and skips nameless short links',()=>{
 assert.equal(placeFromShare(short),null)
 const place=placeFromShare('City Museum\nBaixa\n'+short)
 assert.equal(place.name,'City Museum')
 assert.equal(place.area,'Baixa')
 assert.equal(place.cat,4)
 assert.equal(place.stage,0)
 assert.equal(place.url,short)
})
const {importPlaces}=new Function(scripts[0][1]+';return {importPlaces}')()
test('CSV with description, multiline notes, escaped quotes, tags and repeated imports',()=>{
 const csv='\uFEFFLisboa\r\n\r\nTitle,Note,URL,Tags\r\n"Rio, ""Sul""","Try\nthis",'+short+',coffee\r\nOther,,https://example.com/,\r\n'
 const seen=new Set()
 const result=importPlaces(csv,'餐馆',seen)
 assert.equal(result.skipped,1)
 assert.equal(result.added[0].name,'Rio, "Sul"')
 assert.equal(result.added[0].note,'Try\nthis')
 assert.equal(result.added[0].cat,1)
 assert.equal(importPlaces(csv,'餐馆',seen).duplicates,1)
})
test('CSV fallback categories and invalid input',()=>{
 const rows=importPlaces('名称,网址,备注\nRio,'+short+',日落\n,https://maps.app.goo.gl/empty,', '散步',new Set())
 assert.equal(rows.added[0].cat,3)
 assert.equal(rows.skipped,1)
 assert.throws(()=>importPlaces('Title,Note\nRio,foo','',new Set()))
})
const {guideFor,searchLinks}=new Function(scripts[0][1]+';return {guideFor,searchLinks}')()
test('sample notes are not used for a different branch or custom place',()=>{
 const x={name:'Manteigaria',area:'Lisboa',note:'示例 · 趁热吃蛋挞',url:''}
 assert.equal(guideFor(x).reviews.length,2)
 assert.equal(guideFor({...x,url:short}),null)
 assert.equal(guideFor({...x,note:'my place'}),null)
 assert.equal(guideFor({...x,area:'Porto'}),null)
})
test('review query includes area and month filter but excludes notes',()=>{
 const [link]=searchLinks({name:'A & B',area:'Lisboa',note:'private'})
 const params=new URL(link).searchParams
 assert.equal(params.get('tbs'),'qdr:m')
 assert.equal(params.get('q'),'A & B Lisboa reviews 评价')
})
test('online search uses freshness only on review results',async()=>{
 const {search}=await import('../server.mjs')
 for(const recent of [true,false]){
  const result=await search('Cafe',recent,'fixture',async url=>{
   assert.equal(url.searchParams.get('freshness'),recent?'pm':null)
   return Response.json({web:{results:[{title:'One',description:'Text',url:'https://example.com'},{title:'Other',description:'Text',url:'javascript:1'}]}})
  })
  assert.equal(result.length,1)
 }
})
test('encyclopedia results must match the name instead of just the area',()=>{
 const {titleMatch}=new Function(scripts[0][1]+';return {titleMatch}')()
 assert.equal(titleMatch('Jardim da Estrela','Jardim Zoológico de Lisboa'),false)
 assert.equal(titleMatch('Jardim da Estrela','Jardim da Estrela (Lisboa)'),true)
 assert.equal(titleMatch('Cafe Rio','Café Rio'),true)
 assert.equal(titleMatch('Rio','Riomar'),false)
})
