const test=require('node:test')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/../web/index.html','utf8')
const scripts=[...html.matchAll(/<script[^>]*>([^]*?)<\/script>/g)]
scripts.forEach(s=>new Function(s[1]))
const {classify,extract,parseShare,placeFromShare,mergeResolved,coordsFromMapsUrl,normalizeCoords,ratingFromShareHints}=new Function(scripts[0][1]+';return {classify,extract,parseShare,placeFromShare,mergeResolved,coordsFromMapsUrl,normalizeCoords,ratingFromShareHints}')()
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
 assert.equal(p.rating,4.8)
 assert.equal(parseShare('Cafe Rio · Lisboa\n'+short).area,'Lisboa')
 assert.equal(parseShare('Check out Sushi Bar.\n'+short).name,'Sushi Bar')
 assert.equal(parseShare('Jardim Verde\n3.9 (120) · Park\n'+short).cat,3)
})
test('share text rating is captured without any API key',()=>{
 assert.equal(ratingFromShareHints(['4.5 ★★★★☆ · Korean restaurant']),4.5)
 assert.equal(parseShare('MaMa Chicken\n4.5 ★★★★☆ (120)\n252 Broad Ave\n'+short).rating,4.5)
 assert.equal(placeFromShare('MaMa Chicken\n4.5 ★★★★☆\n252 Broad Ave\n'+short).rating,4.5)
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
test('MaMa Chicken classifies as restaurant from name or Nominatim type',()=>{
 assert.equal(classify('MaMa Chicken'),0)
 assert.equal(classify('fast_food amenity'),0)
 assert.equal(classify('restaurant'),0)
 const local=parseShare('MaMa Chicken\n'+short)
 assert.equal(local.cat,0)
 const long='https://www.google.com/maps/place/MaMa+Chicken/@40.847207,-73.998065,17z/data=!3m1!4b1!4m6!3m5!1s0x89c2f711c9881011:0x1acb5465b43634d4'
 const place=mergeResolved(local,{
  url:long,name:'MaMa Chicken',area:'252 Broad Ave, Palisades Park NJ',
  category:'restaurant',dataId:'0x89c2f711c9881011:0x1acb5465b43634d4',coords:'40.847207,-73.998065'
 })
 assert.equal(place.cat,0)
 assert.equal(place.dataId,'0x89c2f711c9881011:0x1acb5465b43634d4')
 assert.equal(place.coords,'40.847207,-73.998065')
})
test('canOnlineReviews requires place-search meta or hosted place-api (not bare PlaceReviews)',()=>{
 const match=html.match(/function canOnlineReviews\(\)\{[\s\S]*?\n\}/)
 assert.ok(match)
 assert.match(match[0],/meta\[name=place-search\]/)
 assert.match(match[0],/placeApiBase/)
 assert.ok(!/PlaceReviews\?\.lookup/.test(match[0]))
})
test('globe uses bundled continent coastline rings',()=>{
 assert.match(html,/const continentRings=/)
 assert.match(html,/"na":\[/)
 assert.ok(!/const landPatches=/.test(html))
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
 const resolved=await resolveMapsShare({url:short,locale:'en'},'', 'serp-key',async(url,opts)=>{
  if(String(url).includes('maps.app.goo.gl'))return {url:long,ok:true,text:async()=>''}
  const target=String(url)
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
 assert.equal(resolved.reviews.length,1)
 assert.match(resolved.reviews[0].text,/sushi/i)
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
test('onlineReviews returns Maps then Tripadvisor/Yelp snippets',async()=>{
 const {onlineReviews}=await import('../server.mjs')
 const pack=await onlineReviews({dataId:'0x1:0x2',name:'Cafe Rio',area:'Lisboa',language:'en'},'serp-key',async url=>{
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
 assert.equal(pack.reviews.length,1)
 assert.equal(pack.reviews[0].source,'google_maps')
 assert.equal(pack.tripadvisor.length,1)
 assert.equal(pack.tripadvisor[0].source,'tripadvisor')
 assert.equal(pack.tripadvisor[0].author,'Bo')
 assert.equal(pack.yelp.length,1)
 assert.equal(pack.yelp[0].source,'yelp')
 assert.equal(pack.dataId,'0x1:0x2')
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
 assert.equal(pack.tripadvisor.length,1)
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
