const test=require('node:test')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/../web/index.html','utf8')
const scripts=[...html.matchAll(/<script[^>]*>([^]*?)<\/script>/g)]
scripts.forEach(s=>new Function(s[1]))
const {classify,extract,parseShare,placeFromShare,mergeResolved,coordsFromMapsUrl,normalizeCoords}=new Function(scripts[0][1]+';return {classify,extract,parseShare,placeFromShare,mergeResolved,coordsFromMapsUrl,normalizeCoords}')()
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
test('mergeResolved prefers online name/area and category hints',()=>{
 const local=parseShare(short)
 assert.equal(mergeResolved(local,null),null)
 const place=mergeResolved(local,{url:'https://www.google.com/maps/place/Cafe+Rio/@38,-9',name:'Cafe Rio',area:'Rua da Prata 52, Lisboa',category:'Cafe'})
 assert.equal(place.name,'Cafe Rio')
 assert.equal(place.area,'Rua da Prata 52, Lisboa')
 assert.equal(place.cat,1)
 assert.match(place.url,/maps\/place\/Cafe/)
})
test('mergeResolved can auto-create from local share text when resolve is empty',()=>{
 const local=parseShare('Cafe Rio\nLisboa\n'+short)
 const place=mergeResolved(local,{})
 assert.equal(place.name,'Cafe Rio')
 assert.equal(place.url,short)
 assert.equal(place.area,'Lisboa')
})
test('withTimeout rejects hung place resolve work',async()=>{
 const match=html.match(/function withTimeout\(promise,ms\)\{[\s\S]*?\n\}/)
 assert.ok(match)
 const {withTimeout}=new Function(match[0]+';return {withTimeout}')()
 const started=Date.now()
 await assert.rejects(()=>withTimeout(new Promise(()=>{}),25))
 assert.ok(Date.now()-started<400)
})
test('expandMapsUrl follows short redirects and resolveMapsShare fills SerpAPI fields',async()=>{
 const {expandMapsUrl,detailsFromMapsUrl,resolveMapsShare,hintsFromMapsHtml,scrubMapsTitle}=await import('../server.mjs')
 const long='https://www.google.com/maps/place/Sushi+Bar/@38.72,-9.14,17z/data=!3m1!4b1!4m6!3m5!1s0x1:0x2'
 assert.equal(detailsFromMapsUrl(long).name,'Sushi Bar')
 assert.equal(detailsFromMapsUrl(long).dataId,'0x1:0x2')
 assert.equal(scrubMapsTitle('Cafe Rio - Google Maps'),'Cafe Rio')
 assert.equal(hintsFromMapsHtml('<title>Cafe Rio - Google Maps</title><meta property="og:title" content="Cafe Rio - Google Maps">').name,'Cafe Rio')
 const expanded=await expandMapsUrl(short,async()=>({url:long,ok:true,text:async()=>''}))
 assert.equal(expanded.url,long)
 assert.equal(expanded.name,'Sushi Bar')
 const calls=[]
 const resolved=await resolveMapsShare({url:short,locale:'en'},'', 'serp-key',async(url,opts)=>{
  if(String(url).includes('maps.app.goo.gl'))return {url:long,ok:true,text:async()=>''}
  const target=String(url)
  calls.push(new URL(target).searchParams.get('engine'))
  assert.match(target,/serpapi\.com/)
  if(/engine=google_maps_reviews/.test(target)){
   return Response.json({reviews:[{user:{name:'Ada'},iso_date:'2026-12-01',rating:5,extracted_snippet:{original:'Great sushi',translated:'Great sushi'}}]})
  }
  assert.match(target,/engine=google_maps/)
  return Response.json({local_results:[{title:'Sushi Bar',address:'Rua Nova, Lisboa',type:'Sushi restaurant',data_id:'0x1:0x2',rating:4.6}]})
 })
 assert.equal(resolved.name,'Sushi Bar')
 assert.equal(resolved.area,'Rua Nova, Lisboa')
 assert.match(resolved.category,/Sushi/i)
 assert.equal(resolved.dataId,'0x1:0x2')
 assert.equal(resolved.rating,4.6)
 assert.deepEqual(resolved.reviews,[])
 assert.deepEqual(calls,['google_maps'])
})
test('resolveMapsShare uses Nominatim when no API keys',async()=>{
 const {resolveMapsShare}=await import('../server.mjs')
 const long='https://www.google.com/maps/place/Cafe+Rio/@38.72,-9.14,17z'
 const resolved=await resolveMapsShare({url:short,locale:'en'},'','',async(url)=>{
  if(String(url).includes('maps.app.goo.gl'))return {url:long,ok:true,text:async()=>'<title>Cafe Rio - Google Maps</title>'}
  assert.match(String(url),/nominatim\.openstreetmap\.org\/search/)
  return Response.json([{display_name:'Rua da Prata 52, Lisboa',name:'Cafe Rio',type:'cafe'}])
 })
 assert.equal(resolved.name,'Cafe Rio')
 assert.equal(resolved.area,'Rua da Prata 52, Lisboa')
 assert.ok(['url','nominatim'].includes(resolved.source))
 assert.equal(resolved.reviews.length,0)
})
test('nominatimLookup prefers name search over reverse geocode',async()=>{
 const {nominatimLookup}=await import('../server.mjs')
 const hit=await nominatimLookup({name:'Cafe Rio',coords:'38.72,-9.14',language:'en'},async url=>{
  assert.match(String(url),/nominatim\.openstreetmap\.org\/search/)
  assert.match(String(url),/viewbox=/)
  return Response.json([{display_name:'Rua da Prata 52, Lisboa',name:'Cafe Rio',type:'cafe',lat:'38.71',lon:'-9.14'}])
 })
 assert.equal(hit.name,'Cafe Rio')
 assert.equal(hit.area,'Rua da Prata 52, Lisboa')
 assert.equal(hit.coords,'38.71,-9.14')
})
test('nominatimLookup and geocodePlace use name+area when coords missing',async()=>{
 const {nominatimLookup,geocodePlace}=await import('../server.mjs')
 const hit=await nominatimLookup({name:'Manteigaria',area:'Lisboa',language:'pt'},async url=>{
  assert.match(String(url),/nominatim\.openstreetmap\.org\/search/)
  assert.equal(new URL(String(url)).searchParams.get('q'),'Manteigaria, Lisboa')
  return Response.json([{display_name:'Rua do Loreto 2, Lisboa',name:'Manteigaria',type:'bakery',lat:'38.71075',lon:'-9.14412'}])
 })
 assert.equal(hit.coords,'38.71075,-9.14412')
 const geo=await geocodePlace({name:'Time Out Market',area:'Lisboa',language:'en'},async url=>{
  assert.match(String(url),/search/)
  assert.equal(new URL(String(url)).searchParams.get('q'),'Time Out Market, Lisboa')
  return Response.json([{display_name:'Lisboa',name:'Time Out Market',lat:'38.707',lon:'-9.145'}])
 })
 assert.equal(geo.coords,'38.707,-9.145')
})
test('resolveMapsShare geocodes when name and area exist but coords do not',async()=>{
 const {resolveMapsShare}=await import('../server.mjs')
 const short='https://maps.app.goo.gl/xyz'
 const long='https://www.google.com/maps/place/Cafe+Rio'
 const resolved=await resolveMapsShare({url:short,text:'Cafe Rio\nLisboa\n'+short,locale:'en'},'','',async(url)=>{
  if(String(url).includes('maps.app.goo.gl'))return {url:long,ok:true,text:async()=>'<title>Cafe Rio - Google Maps</title>'}
  assert.match(String(url),/nominatim\.openstreetmap\.org\/search/)
  return Response.json([{display_name:'Rua da Prata 52, Lisboa',name:'Cafe Rio',type:'cafe',lat:'38.71',lon:'-9.14'}])
 })
 assert.equal(resolved.name,'Cafe Rio')
 assert.equal(resolved.coords,'38.71,-9.14')
})
test('expandMapsUrl recovers name from HTML when final URL is nameless',async()=>{
 const {expandMapsUrl}=await import('../server.mjs')
 const dest='https://www.google.com/maps/place//@38.72,-9.14,17z/data=!3m1!4b1!4m6!3m5!1s0xabc:0xdef'
 const expanded=await expandMapsUrl(short,async()=>({
  url:dest,ok:true,
  text:async()=>'<html><head><title>Padaria Portuguesa - Google Maps</title><meta property="og:title" content="Padaria Portuguesa - Google Maps"></head></html>'
 }))
 assert.equal(expanded.url,dest)
 assert.equal(expanded.name,'Padaria Portuguesa')
 assert.equal(expanded.dataId,'0xabc:0xdef')
 assert.equal(expanded.coords,'38.72,-9.14')
})
test('Maps place slugs decode + and split name from address',async()=>{
 const {detailsFromMapsUrl,splitMapsPlaceLabel,decodeMapsLabel,looksLikeMapsSlug,resolveMapsShare}=await import('../server.mjs')
 const slug='Sky+City+Si+Chuan+Restaurant,+R.+Guilhermina+Suggia+14+A,+1700-226+Lisboa,+Portugal'
 assert.equal(decodeMapsLabel(slug),'Sky City Si Chuan Restaurant, R. Guilhermina Suggia 14 A, 1700-226 Lisboa, Portugal')
 assert.equal(looksLikeMapsSlug(slug),true)
 const split=splitMapsPlaceLabel(slug)
 assert.equal(split.name,'Sky City Si Chuan Restaurant')
 assert.match(split.area,/Guilhermina/)
 assert.match(split.area,/Lisboa/)
 const long='https://www.google.com/maps/place/'+slug+'/@38.75,-9.14,17z'
 const details=detailsFromMapsUrl(long)
 assert.equal(details.name,'Sky City Si Chuan Restaurant')
 assert.match(details.area,/1700-226 Lisboa/)
 assert.equal(details.name.includes('+'),false)
 const resolved=await resolveMapsShare({url:long,locale:'pt'},'','serp-key',async(url)=>{
  assert.match(String(url),/serpapi\.com/)
  return Response.json({place_results:{title:'Sky City Si Chuan Restaurant',address:'R. Guilhermina Suggia 14 A, 1700-226 Lisboa, Portugal',type:'Sichuan restaurant',data_id:'0xabc:0xdef',rating:4.2}})
 })
 assert.equal(resolved.name,'Sky City Si Chuan Restaurant')
 assert.match(resolved.area,/Guilhermina/)
 assert.equal(resolved.name.includes('+'),false)
})
test('extract and mergeResolved split plus-encoded Maps slugs',()=>{
 const slug='https://www.google.com/maps/place/Sky+City+Si+Chuan+Restaurant,+R.+Guilhermina+Suggia+14+A,+1700-226+Lisboa,+Portugal/@38.75,-9.14,17z'
 const local=parseShare(slug)
 assert.equal(local.name,'Sky City Si Chuan Restaurant')
 assert.match(local.area,/Lisboa/)
 const place=mergeResolved(parseShare(short),{url:slug,name:slug.split('/place/')[1].split('/')[0],area:''})
 assert.equal(place.name,'Sky City Si Chuan Restaurant')
 assert.match(place.area,/Guilhermina/)
})
test('consent titles are rejected and continue= targets are unwrapped',async()=>{
 const {isConsentTitle,unwrapConsentUrl,scrubMapsTitle,hintsFromMapsHtml,expandMapsUrl,resolveMapsShare}=await import('../server.mjs')
 assert.equal(isConsentTitle('Antes de continuar'),true)
 assert.equal(isConsentTitle('Antes De Continuar'),true)
 assert.equal(isConsentTitle('Before you continue'),true)
 assert.equal(isConsentTitle('Cafe Rio'),false)
 assert.equal(scrubMapsTitle('Antes de continuar'),'')
 assert.equal(hintsFromMapsHtml('<title>Antes de continuar</title>').name,'')
 const long='https://www.google.com/maps/place/Sushi+Bar/@38.72,-9.14,17z/data=!3m1!4b1!4m6!3m5!1s0x1:0x2'
 const consent='https://consent.google.com/m?continue='+encodeURIComponent(long)+'&hl=pt-PT'
 assert.equal(unwrapConsentUrl(consent),long)
 const viaLocation=await expandMapsUrl(short,async(url)=>{
  if(String(url).includes('maps.app.goo.gl')){
   return {
    status:302,ok:false,url:String(url),
    headers:{get:name=>String(name).toLowerCase()==='location'?consent:null},
    text:async()=>''
   }
  }
  return {status:200,ok:true,url:long,text:async()=>''}
 })
 assert.equal(viaLocation.url,long)
 assert.equal(viaLocation.name,'Sushi Bar')
 const viaLanded=await expandMapsUrl(short,async()=>({
  status:200,ok:true,url:consent,
  text:async()=>'<title>Antes de continuar</title>'
 }))
 assert.equal(viaLanded.url,long)
 assert.equal(viaLanded.name,'Sushi Bar')
 assert.notEqual(viaLanded.name,'Antes de continuar')
 const resolved=await resolveMapsShare({url:short,locale:'pt-PT'},'','serp-key',async(url)=>{
  if(String(url).includes('maps.app.goo.gl')){
   return {status:302,ok:false,url:String(url),headers:{get:()=>consent},text:async()=>''}
  }
  if(String(url).includes('serpapi.com')){
   return Response.json({place_results:{title:'Sushi Bar',address:'Rua Nova, Lisboa',type:'Sushi',data_id:'0x1:0x2',rating:4.5}})
  }
  return {status:200,ok:true,url:long,text:async()=>''}
 })
 assert.equal(resolved.name,'Sushi Bar')
 assert.equal(/antes de continuar/i.test(resolved.name),false)
 assert.equal(resolved.area,'Rua Nova, Lisboa')
})
test('mergeResolved refuses consent interstitial titles',()=>{
 assert.equal(mergeResolved(parseShare(short),{url:short,name:'Antes de continuar'}),null)
 assert.equal(mergeResolved(parseShare(short),{url:short,name:'Before you continue'}),null)
})
test('mergeResolved keeps reviews, intro, rating and dataId from resolve',()=>{
 const local=parseShare(short)
 const place=mergeResolved(local,{
  url:'https://www.google.com/maps/place/Cafe+Rio/@38,-9',
  name:'Cafe Rio',area:'Lisboa',category:'Cafe',dataId:'0x1:0x2',
  rating:4.8,intro:'Neighborhood cafe',reviews:[{text:'Lovely',date:'2026-12-01',author:'Bo',rating:5}]
 })
 assert.equal(place.dataId,'0x1:0x2')
 assert.equal(place.rating,4.8)
 assert.equal(place.intro,'Neighborhood cafe')
 assert.equal(place.reviews.length,1)
 assert.equal(place.reviews[0].text,'Lovely')
})
test('coordsFromMapsUrl reads @lat,lng and query params',()=>{
 assert.equal(coordsFromMapsUrl('https://www.google.com/maps/place/Cafe/@38.72,-9.14,17z'),'38.72,-9.14')
 assert.equal(coordsFromMapsUrl('https://maps.google.com/?ll=40.71,-74.00'),'40.71,-74')
 assert.equal(normalizeCoords('91,0'),'')
 assert.equal(extract('https://www.google.com/maps/place/Sushi+Bar/@38.72,-9.14,17z').coords,'38.72,-9.14')
})
test('mergeResolved and parseShare persist coords from URL or resolve',()=>{
 const local=parseShare('https://www.google.com/maps/place/Cafe+Rio/@38.71,-9.14,17z')
 assert.equal(local.coords,'38.71,-9.14')
 const fromRemote=mergeResolved(parseShare(short),{url:short,name:'Cafe Rio',area:'Lisboa',coords:'38.7101,-9.1422'})
 assert.equal(fromRemote.coords,'38.7101,-9.1422')
 const fromUrl=mergeResolved(parseShare(short),{url:'https://www.google.com/maps/place/Cafe/@41.15,-8.61,17z',name:'Cafe',area:'Porto'})
 assert.equal(fromUrl.coords,'41.15,-8.61')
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
test('searchLinks prefer Tripadvisor/Yelp over bare Google reviews search',()=>{
 const links=searchLinks({name:'A & B',area:'Lisboa',note:'private'})
 assert.match(links.tripadvisor,/tripadvisor\.com\/Search/)
 assert.match(links.tripadvisor,/A\+%26\+B|A%20%26%20B|A \+ B/)
 assert.match(links.yelp,/yelp\.com\/search/)
 assert.match(links.about,/google\.com\/search/)
 assert.equal(new URL(links.about).searchParams.get('q'),'A & B Lisboa')
 assert.ok(!/reviews|avalia|reseñas|评价/i.test(new URL(links.about).searchParams.get('q')))
})
test('onlineReviews fetches exactly one requested platform and allows provider caching',async()=>{
 const {onlineReviews}=await import('../server.mjs')
 const seen=[]
 const load=source=>onlineReviews({source,dataId:'0x1:0x2',name:'Cafe Rio',area:'Lisboa',language:'en'},'serp-key',async url=>{
  seen.push(new URL(url).searchParams)
  const target=String(url)
  if(/engine=google_maps_reviews/.test(target)){
   return Response.json({reviews:[{user:{name:'Ada'},iso_date:'2026-12-01',rating:5,extracted_snippet:{original:'Great coffee',translated:'Great coffee'}}]})
  }
  if(/engine=tripadvisor_reviews/.test(target)){
   return Response.json({reviews:[{author:{username:'Bo'},date:'2026-11-01',rating:4,snippet:'Lovely brunch'}]})
  }
  if(/engine=tripadvisor/.test(target)){
   return Response.json({places:[{title:'Cafe Rio',place_id:99,place_type:'EATERY'}]})
  }
  if(/engine=yelp_reviews/.test(target)){
   return Response.json({reviews:[{user:{name:'Cy'},date:'2026-10-01',rating:5,comment:{text:'Perfect espresso'}}]})
  }
  if(/engine=yelp/.test(target)){
   return Response.json({organic_results:[{title:'Cafe Rio',place_ids:['abc123','cafe-rio-lisboa']}]})
  }
  throw new Error('unexpected '+target)
 })
 const pack=await load()
 assert.equal(pack.reviews[0].source,'google_maps')
 assert.equal(pack.dataId,'0x1:0x2')
 assert.deepEqual(pack.tripadvisor,[])
 assert.deepEqual(pack.yelp,[])
 assert.equal(seen.length,1)
 assert.equal(seen[0].get('sort_by'),'newestFirst')
 assert.equal(seen[0].has('no_cache'),false)
 const trip=await load('tripadvisor')
 assert.equal(trip.tripadvisor[0].source,'tripadvisor')
 assert.equal(trip.tripadvisor[0].author,'Bo')
 const yelp=await load('yelp')
 assert.equal(yelp.yelp[0].source,'yelp')
 await load('unknown')
 assert.deepEqual(seen.map(q=>q.get('engine')),['google_maps_reviews','tripadvisor','tripadvisor_reviews','yelp','yelp_reviews'])
})
test('onlineReviews resolves Maps data_id when missing',async()=>{
 const {onlineReviews}=await import('../server.mjs')
 const seen=[]
 const pack=await onlineReviews({dataId:'',name:'Cafe Rio',area:'Lisboa',language:'en'},'serp-key',async url=>{
  const target=String(url)
  seen.push(target)
  if(/engine=google_maps(?:&|$)/.test(target)&&!/google_maps_reviews/.test(target)){
   return Response.json({local_results:[{title:'Cafe Rio',data_id:'0xabc:0xdef',address:'Lisboa'}]})
  }
  if(/engine=google_maps_reviews/.test(target)){
   assert.match(target,/data_id=0xabc%3A0xdef|data_id=0xabc:0xdef/i)
   return Response.json({reviews:[{user:{name:'Ada'},iso_date:'2026-12-01',rating:5,snippet:'Great coffee'}]})
  }
  if(/engine=tripadvisor_reviews/.test(target)){
   return Response.json({reviews:[{author:{username:'Bo'},date:'2026-11-01',rating:4,title:'Nice',text:'Brunch'}]})
  }
  if(/engine=tripadvisor/.test(target)){
   return Response.json({locations:[{title:'Cafe Rio',location_id:42,location_type:'EATERY'}]})
  }
  if(/engine=yelp/.test(target)){
   return Response.json({organic_results:[]})
  }
  throw new Error('unexpected '+target)
 })
 assert.equal(pack.dataId,'0xabc:0xdef')
 assert.equal(pack.reviews.length,1)
 assert.equal(pack.tripadvisor.length,0)
 assert.equal(seen.length,2)
 assert.ok(seen.some(u=>/engine=google_maps(?:&|$)/.test(u)&&!/google_maps_reviews/.test(u)))
})
test('yelpReviews skips when area is missing',async()=>{
 const {yelpReviews}=await import('../server.mjs')
 const rows=await yelpReviews('Cafe Rio','','serp-key',async()=>{throw new Error('should not fetch')})
 assert.equal(rows.length,0)
})
test('online search about path does not require freshness',async()=>{
 const {search}=await import('../server.mjs')
 const result=await search('Cafe',false,'fixture',async url=>{
  assert.equal(url.searchParams.get('freshness'),null)
  return Response.json({web:{results:[{title:'One',description:'Text',url:'https://example.com'},{title:'Other',description:'Text',url:'javascript:1'}]}})
 })
 assert.equal(result.length,1)
})
test('encyclopedia results must match the name instead of just the area',()=>{
 const {titleMatch}=new Function(scripts[0][1]+';return {titleMatch}')()
 assert.equal(titleMatch('Jardim da Estrela','Jardim Zoológico de Lisboa'),false)
 assert.equal(titleMatch('Jardim da Estrela','Jardim da Estrela (Lisboa)'),true)
 assert.equal(titleMatch('Cafe Rio','Café Rio'),true)
 assert.equal(titleMatch('Rio','Riomar'),false)
})

const globeSource=scripts.map(m=>m[1]).find(s=>s.includes('function drawGlobeFrame'))
const geo=new Function(
 globeSource.slice(globeSource.indexOf('function latLngToVec('),globeSource.indexOf('function hideGlobeTip('))+
 'return {latLngToVec,rotateVec,centroid}'
)()
test('globe centers Lisbon with east to the right and north up',()=>{
 const c=geo.centroid([{lat:38.71,lng:-9.14}])
 const project=(lat,lon)=>geo.rotateVec(geo.latLngToVec(lat,lon),c.x,c.y)
 assert.ok(project(38.71,-9.14).z>.99999)
 assert.ok(-project(38.71,0).x>0)
 assert.ok(project(45,-9.14).y>0)
})
test('globe centers points across the date line over the Pacific',()=>{
 const c=geo.centroid([{lat:0,lng:179},{lat:0,lng:-179}])
 assert.ok(geo.rotateVec(geo.latLngToVec(0,180),c.x,c.y).z>.99999)
})
test('screenshot matches only unambiguous saved places, including branch area',()=>{
 const src=scripts.find(m=>m[1].includes('function matchNote('))[1]
 const match=new Function(src.slice(src.indexOf('function matchNote('),src.indexOf('function reviewNote('))+';return matchNote')()
 const cafes=[{name:'Café Lua',area:'Porto'},{name:'Café Lua',area:'Lisboa'},{name:'小茶馆',area:''}]
 assert.equal(match('CAFÉ LUA',cafes),null)
 assert.equal(match('Café Lua • Lisboa',cafes),cafes[1])
 assert.equal(match('小茶馆 好喝',cafes),cafes[2])
 assert.equal(match('',cafes),null)
})

const placesSource=scripts.find(m=>m[1].includes('function estimatedCoords('))[1]
const citiesSource=require('node:fs').readFileSync(__dirname+'/../web/cities.js','utf8')
const geoFallback=new Function('window',scripts[0][1]+citiesSource+
 placesSource.slice(placesSource.indexOf('function cityKey('),placesSource.indexOf('function filteredRows('))+
 ';return {estimatedCoords,exactCoords}')({})
test('old text-only locations can be plotted offline without saving invented coordinates',()=>{
 const old={area:'Rua Augusta, 1100-053 Lisboa, Portugal'}
 assert.equal(geoFallback.estimatedCoords(old),'38.725,-9.15')
 assert.equal(old.coords,undefined)
 assert.equal(geoFallback.estimatedCoords({area:'波尔图'}),'41.148,-8.611')
 assert.equal(geoFallback.estimatedCoords({area:'上海市黄浦区'}),'31.222,121.458')
 assert.equal(geoFallback.estimatedCoords({area:'London, Canada'}),'42.983,-81.233')
 assert.equal(geoFallback.estimatedCoords({name:'Cafe · Lisbon Portugal'}),'38.725,-9.15')
 assert.equal(geoFallback.estimatedCoords({area:'Unknown Street'}),'')
})
test('shared Maps marker overrides viewport and stale map center',()=>{
 const url='https://www.google.com/maps/place/Cafe/@38.1,-9.1,17z/data=!3d38.713!4d-9.148'
 assert.equal(coordsFromMapsUrl(url),'38.713,-9.148')
 assert.equal(geoFallback.exactCoords({url,coords:'38.1,-9.1'}),'38.713,-9.148')
 assert.equal(geoFallback.exactCoords({coords:'32.5,-8.2',area:'Lisboa'}),'32.5,-8.2')
})

const PocketGeo=new Function(require('node:fs').readFileSync(__dirname+'/../web/atlas.js','utf8')+';return PocketGeo')()
const atlas=new Function('window','PocketGeo','locale','lang','tr',
 placesSource.slice(placesSource.indexOf('function cityKey('),placesSource.indexOf('function exactCoords('))+
 globeSource.slice(globeSource.indexOf('function latLngToVec('),globeSource.indexOf('function hideGlobeTip('))+
 globeSource.slice(globeSource.indexOf('const locationCache='),globeSource.indexOf('function pickRegion('))+
 'return {groupAtlas,reliefHeight}'
)(new Function('window',citiesSource+';return window')({}),PocketGeo,'zh-CN','zh',s=>s)
test('countries aggregate filtered places, cities group within countries',()=>{
 const rows=[[38.72,-9.14,'Lisboa'],[38.71,-9.14,'Lisboa'],[41.15,-8.61,'Porto'],[40.42,-3.7,'Madrid']]
 const points=rows.map(([lat,lng,area])=>({lat,lng,x:{area},coords:lat+','+lng}))
 const {countries,cityList}=atlas.groupAtlas(points)
 assert.equal(countries.get('PT').points.length,3)
 assert.equal(countries.get('ES').points.length,1)
 assert.equal(cityList.find(c=>c.label==='里斯本').points.length,2)
 assert.equal(atlas.groupAtlas(points.slice(0,2)).countries.size,1)
 assert.equal(atlas.groupAtlas([]).cityList.length,0)
})
test('country relief starts flat and climbs with count up to a cap',()=>{
 assert.equal(atlas.reliefHeight(0),0)
 assert.ok(atlas.reliefHeight(1)<atlas.reliefHeight(10))
 assert.ok(atlas.reliefHeight(10000)<=14)
})

// iPhone Google Maps share and the first 302 Location (tracking fields omitted).
const iphoneShare='https://maps.app.goo.gl/MeWiHH9dHVrim2c5A?g_st=i&utm_campaign=ac-im'
const belemId='0xd1ecb452efd715b:0xffeff6c6b46d9665'
const belemUrl='https://maps.google.com?q=Past%C3%A9is+de+Bel%C3%A9m,+R.+de+Bel%C3%A9m+84+92,+1300-085+Lisboa,+Portugal&ftid='+belemId
const belemArea='R. de Belém 84 92, 1300-085 Lisboa, Portugal'

async function receiveLink(lookup){
 const window={PlaceResolve:{lookup}}
 let saved
 const source=(start,end)=>placesSource.slice(placesSource.indexOf(start),placesSource.indexOf(end,placesSource.indexOf(start)))
 const receive=new Function('window','commit',scripts[0][1]+citiesSource+
  source('function cityKey(','function filteredRows(')+
  source('function latLngToVec(','function rotateVec(')+
  source('const RESOLVE_MS=','function parseLink(')+
  source('let sharing=false','async function wikiIntro(')+
  source('async function ingestShare(','function commit(')+
  source('function nextShare()',"$('sheet').onclose")+
  'let active=null,inbox=[],items=[];const today={busy:()=>false},$=()=>({open:false}),tr=s=>s,toast=()=>{};return window.receive'
 )(window,rows=>{saved=rows[0];return true})
 receive('fixture.share',iphoneShare)
 await new Promise(resolve=>setImmediate(resolve))
 assert.ok(saved)
 return saved
}
function shareCountry(place){
 const coords=geoFallback.exactCoords(place)||geoFallback.estimatedCoords(place)
 const [lat,lng]=coords.split(',').map(Number)
 return [...atlas.groupAtlas([{lat,lng,coords,x:place}]).countries.keys()][0]
}
test('iPhone share keeps the Maps address and rejects another business with different data ID',async()=>{
 const {resolveMapsShare}=await import('../server.mjs')
 let query,received
 const place=await receiveLink((text,url)=>{
  received=[text,url]
  return resolveMapsShare({text,url},'','test',async target=>{
   if(target===iphoneShare)return new Response(null,{status:302,headers:{Location:belemUrl}})
   if(new URL(target).hostname==='serpapi.com'){
    query=new URL(target).searchParams.get('q')
    return Response.json({local_results:[{title:'Pastéis de Belém',address:'Toronto, Canada',
     data_id:'0x1:0x2',rating:4.9,gps_coordinates:{latitude:43.65,longitude:-79.38}}]})
   }
   return Response.json([])
  })
 })
 assert.deepEqual(received,[iphoneShare,iphoneShare])
 assert.equal(shareCountry(place),'PT')
 assert.equal(place.name,'Pastéis de Belém')
 assert.equal(place.area,belemArea)
 assert.equal(place.dataId,belemId)
 assert.equal(place.coords,'')
 assert.equal(place.rating,0)
 assert.equal(query,'Pastéis de Belém, '+belemArea)
})
test('native share rejects distant inferred coordinates but keeps nearby results',async()=>{
 for(const coords of ['43.65,-79.38','38.697,-9.203']){
  const place=await receiveLink(async()=>({url:belemUrl,name:'Pastéis de Belém',area:belemArea,coords}))
  assert.equal(shareCountry(place),'PT')
  assert.equal(place.coords,coords.startsWith('43')?'':coords)
 }
})
test('iPhone share keeps the Lisbon address even when the search result has no ID or coordinates',async()=>{
 const {resolveMapsShare}=await import('../server.mjs')
 const place=await receiveLink((text,url)=>resolveMapsShare({text,url},'','test',async target=>{
  if(target===iphoneShare)return new Response(null,{status:302,headers:{Location:belemUrl}})
  if(new URL(target).hostname==='serpapi.com'){
   return Response.json({local_results:[{title:'Pastéis de Belém',address:'1346 Queen St W, Toronto, On M6K'}]})
  }
  return Response.json([])
 }))
 assert.equal(place.name,'Pastéis de Belém')
 assert.equal(place.area,belemArea)
 assert.equal(place.dataId,belemId)
 assert.equal(place.coords,'')
 assert.equal(shareCountry(place),'PT')
})
