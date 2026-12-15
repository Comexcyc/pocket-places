// Optional local search service. Serves the app, card enrichment, and Maps share resolve.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export async function search(query,recent,key,request=fetch,language=""){
 const url=new URL('https://api.search.brave.com/res/v1/web/search')
 url.searchParams.set('q',query+(recent?' reviews 评价':''))
 url.searchParams.set('count',recent?'4':'2')
 url.searchParams.set('text_decorations','false')
 if(language)url.searchParams.set('search_lang',language)
 if(recent)url.searchParams.set('freshness','pm')
 const response=await request(url,{headers:{'X-Subscription-Token':key,Accept:'application/json'},signal:AbortSignal.timeout(4500)})
 if(!response.ok)throw Error('Search unavailable')
 const {web}=await response.json()
 return (web?.results||[]).filter(r=>r.title&&r.description&&r.url?.startsWith('https://'))
   .map(({title,url,description})=>({title,url,description}))
}

const searchLanguages={en:'en',es:'es',pt:'pt-pt',zh:'zh-hans',fr:'fr',de:'de',it:'it',ja:'ja',ko:'ko'}

function normalizeTitle(value=''){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}

function titlesClose(a,b){
 const left=normalizeTitle(a),right=normalizeTitle(b)
 if(!left||!right)return false
 return left===right||left.startsWith(right+' ')||right.startsWith(left+' ')||left.includes(right)||right.includes(left)
}

function mapReview(entry={},source='google_maps'){
 const text=String(entry.text||'').trim()
 if(!text)return null
 return {
  author:String(entry.author||''),
  date:String(entry.date||''),
  rating:Number(entry.rating)||0,
  original:String(entry.original||'').trim(),
  translated:String(entry.translated||'').trim(),
  text,
  source
 }
}

export async function latestReviews(dataId,language,key,request=fetch){
 if(!key||!/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(dataId||''))return []
 const params=new URLSearchParams({engine:'google_maps_reviews',data_id:dataId,hl:language,sort_by:'newestFirst',no_cache:'true',api_key:key})
 const response=await request('https://serpapi.com/search.json?'+params,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)throw Error('Reviews unavailable')
 const {reviews}=await response.json()
 return (reviews||[]).slice(0,8).map(review=>mapReview({
  author:review.user?.name,date:review.iso_date||review.date,rating:review.rating,
  original:review.extracted_snippet?.original,
  translated:review.extracted_snippet?.translated,
  text:review.extracted_snippet?.translated||review.extracted_snippet?.original||review.snippet
 },'google_maps')).filter(Boolean).slice(0,5)
}

/** Normalize Tripadvisor search hits (`places` or `locations` / location_id). */
function tripadvisorHits(payload={}){
 const rows=[...(payload.places||[]),...(payload.locations||[])]
 return rows.map(p=>{
  if(!p)return null
  const placeId=p.place_id??p.location_id
  const type=p.place_type||p.location_type||''
  if(placeId==null||type==='GEO'||type==='ATTRACTION_PRODUCT')return null
  return {title:p.title||'',place_id:placeId,place_type:type}
 }).filter(Boolean)
}

/** TripAdvisor: search by name → reviews for the best matching place_id. Soft-fails. */
export async function tripadvisorReviews(name,area='',key,request=fetch){
 if(!key||!String(name||'').trim())return []
 const query=[name,area].filter(Boolean).join(' ').trim()
 const search=new URLSearchParams({engine:'tripadvisor',q:query,ssrc:'a',limit:'8',api_key:key})
 const found=await request('https://serpapi.com/search.json?'+search,{signal:AbortSignal.timeout(8000)})
 if(!found.ok)return []
 const ranked=tripadvisorHits(await found.json())
 const pick=ranked.find(p=>titlesClose(p.title,name))||ranked.find(p=>p.title)||ranked[0]
 if(!pick)return []
 const reviewsParams=new URLSearchParams({
  engine:'tripadvisor_reviews',place_id:String(pick.place_id),sort_by:'most_recent',limit:'5',api_key:key
 })
 const response=await request('https://serpapi.com/search.json?'+reviewsParams,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)return []
 const {reviews}=await response.json()
 return (reviews||[]).slice(0,8).map(review=>{
  const who=review.author||review.user||{}
  return mapReview({
   author:who.username||who.display_name||who.name,
   date:review.date,
   rating:review.rating,
   text:review.snippet||[review.title,review.text].filter(Boolean).join(' — ')
  },'tripadvisor')
 }).filter(Boolean).slice(0,3)
}

/** Yelp: needs a location string. Soft-fails when area is missing or API errors. */
export async function yelpReviews(name,area='',key,request=fetch){
 if(!key||!String(name||'').trim()||!String(area||'').trim())return []
 const search=new URLSearchParams({
  engine:'yelp',find_desc:String(name).trim(),find_loc:String(area).trim(),api_key:key
 })
 const found=await request('https://serpapi.com/search.json?'+search,{signal:AbortSignal.timeout(8000)})
 if(!found.ok)return []
 const {organic_results}=await found.json()
 const rows=organic_results||[]
 const pick=rows.find(p=>titlesClose(p.title,name)&&Array.isArray(p.place_ids)&&p.place_ids[0])||
  rows.find(p=>Array.isArray(p.place_ids)&&p.place_ids[0])
 const placeId=pick?.place_ids?.[0]
 if(!placeId)return []
 const reviewsParams=new URLSearchParams({
  engine:'yelp_reviews',place_id:placeId,sortby:'date_desc',num:'5',api_key:key
 })
 const response=await request('https://serpapi.com/search.json?'+reviewsParams,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)return []
 const {reviews}=await response.json()
 return (reviews||[]).slice(0,8).map(review=>mapReview({
  author:review.user?.name,
  date:review.date,
  rating:review.rating,
  text:review.comment?.text||review.snippet||review.text
 },'yelp')).filter(Boolean).slice(0,3)
}

/** In-app review pack: Maps first (resolve data_id when missing), then TripAdvisor / Yelp. */
export async function onlineReviews({dataId='',name='',area='',language='en'}={},key,request=fetch){
 const empty={reviews:[],tripadvisor:[],yelp:[],dataId:''}
 if(!key)return empty
 let resolvedId=String(dataId||'').replace(/%3a/i,':')
 if(!/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(resolvedId)&&String(name||'').trim()){
  try{
   const hit=await mapsPlace([name,area].filter(Boolean).join(' ').trim(),language,key,request)
   if(hit?.dataId&&/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(hit.dataId))resolvedId=hit.dataId
  }catch{}
 }
 const [reviews,tripadvisor,yelp]=await Promise.all([
  latestReviews(resolvedId,language,key,request).catch(()=>[]),
  tripadvisorReviews(name,area,key,request).catch(()=>[]),
  yelpReviews(name,area,key,request).catch(()=>[])
 ])
 return {reviews,tripadvisor,yelp,dataId:resolvedId||''}
}

function mapsHostOk(hostname,pathname=''){
 const h=hostname.toLowerCase()
 if(h==='maps.app.goo.gl')return true
 if(h==='goo.gl'&&pathname.startsWith('/maps/'))return true
 return /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(h)&&
  (h.startsWith('maps.')||/^\/maps(\/|$)/.test(pathname))
}

function isShortMaps(url){
 const h=url.hostname.toLowerCase()
 return h==='maps.app.goo.gl'||(h==='goo.gl'&&url.pathname.startsWith('/maps/'))
}

/** Maps place slugs use + for spaces and often embed "Name, Street, City". */
export function decodeMapsLabel(raw=''){
 let text=String(raw||'').replace(/\+/g,' ')
 try{text=decodeURIComponent(text)}catch{}
 return text.replace(/\s+/g,' ').trim()
}

export function looksLikeMapsSlug(raw=''){
 const text=String(raw||'')
 if(!text)return false
 if(/\+/.test(text))return true
 if(text.length>48&&text.includes(','))return true
 return /,\s*(?:R\.|Rua|Av\.?|Avenida|Street|St\.|Rd\.|Road|Calle|Travessa|Largo|Praça|Plaza|\d{4}-\d{3}|\d{5})/i.test(text)
}

export function splitMapsPlaceLabel(raw=''){
 const text=decodeMapsLabel(raw)
 if(!text)return {name:'',area:''}
 const clipped=text.split('@')[0].trim()
 if(!clipped)return {name:'',area:''}
 if(!clipped.includes(','))return {name:clipped,area:''}
 const parts=clipped.split(/\s*,\s*/).map(part=>part.trim()).filter(Boolean)
 if(parts.length<2)return {name:clipped,area:''}
 const addressy=/^(?:R\.|Rua|Av\.?|Avenida|Street|St\.|Rd\.|Road|Calle|Travessa|Largo|Praça|Plaza|Alameda|Str\.|C\.|Camino|Via|\d)/i
 const postal=/\b\d{4}-\d{3}\b|\b\d{5}(?:-\d{4})?\b/
 let cut=parts.findIndex((part,index)=>index>0&&(addressy.test(part)||postal.test(part)))
 if(cut<0){
  // "Name, Neighborhood, City" — keep first token as name when later parts look geographic.
  const geo=/^(?:Lisboa|Porto|Portugal|Spain|France|Germany|Italy|Brazil|China|Japan|USA|UK|United Kingdom|London|Paris|Berlin|Madrid|Barcelona|New York|Tokyo|Beijing|Shanghai|Hong Kong|Macau|Singapore)/i
  cut=parts.findIndex((part,index)=>index>0&&geo.test(part))
  if(cut>1)cut=cut // name may include a comma'd subtitle before city
  if(cut===1&&parts.length>=3){/* Name, Area, City */}
  else if(cut<0)return {name:clipped,area:''}
 }
 if(cut<=0)cut=1
 return {name:parts.slice(0,cut).join(', ').trim()||clipped,area:parts.slice(cut).join(', ').trim()}
}

export function detailsFromMapsUrl(raw){
 try{
  const u=new URL(raw)
  if(!mapsHostOk(u.hostname,u.pathname)||u.username||u.password)return {url:'',name:'',area:'',dataId:'',coords:''}
  const path=u.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1]
  let label=path?decodeMapsLabel(path):decodeMapsLabel(u.searchParams.get('query')||u.searchParams.get('q')||'')
  if(/^(@|[-+]?\d+\.\d+,|place_id:)/.test(label))label=''
  label=label.split('@')[0].trim()
  const split=splitMapsPlaceLabel(label)
  const dataId=(raw.match(/0x[0-9a-f]+(?::|%3a)0x[0-9a-f]+/i)||[])[0]?.replace(/%3a/i,':')||''
  const coords=(u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)||u.searchParams.get('ll')?.match(/(-?\d+\.\d+),(-?\d+\.\d+)/)||[])
  return {url:u.href,name:split.name,area:split.area,dataId,coords:coords[1]?`${coords[1]},${coords[2]}`:''}
 }catch{return {url:'',name:'',area:'',dataId:'',coords:''}}
}

const CONSENT_COOKIE='CONSENT=YES+; SOCS=CAESHAgBEhIaAB'

export function isConsentHost(hostname=''){
 return /^consent\./i.test(String(hostname||''))
}

/** Google EU/PT consent interstitial titles must never become place names. */
export function isConsentTitle(raw=''){
 const n=String(raw||'')
  .normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/\s+/g,' ').trim()
 if(!n)return false
 return /antes de continuar/.test(n)||
  /before you continue/.test(n)||
  /avant de continuer/.test(n)||
  /prima di continuare/.test(n)||
  /bevor (sie |du )?fortfahren/.test(n)||
  /voordat u doorgaat/.test(n)||
  /zanim (przejdziesz|zaczniesz)/.test(n)||
  /mielott folytat/.test(n)||
  /inainte (de a continua|sa continui)/.test(n)||
  /antes de seguir/.test(n)||
  /계속하기 전에/.test(n)||
  /继续之前|繼續之前/.test(n)||
  /続行する前|続ける前/.test(n)
}

export function scrubMapsTitle(raw=''){
 const cleaned=decodeMapsLabel(String(raw||'')
  .replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"')
  .replace(/\s*[-–—|·•]\s*Google Maps\s*$/i,'')
  .replace(/\s*·\s*Google\s*$/i,''))
 return isConsentTitle(cleaned)?'':cleaned
}

/** Prefer the real Maps target buried in consent.google.com?continue=… */
export function unwrapConsentUrl(raw='',base=''){
 try{
  const u=base?new URL(raw,base):new URL(raw)
  if(isConsentHost(u.hostname)||/\/consent/i.test(u.pathname)){
   const cont=u.searchParams.get('continue')
   if(cont){
    try{return new URL(cont).href}catch{return cont}
   }
  }
  return u.href
 }catch{return ''}
}

function headerGet(headers,name){
 if(!headers)return ''
 if(typeof headers.get==='function')return headers.get(name)||headers.get(name.toLowerCase())||''
 const key=Object.keys(headers).find(k=>k.toLowerCase()===name.toLowerCase())
 return key?String(headers[key]||''):''
}

export function hintsFromMapsHtml(html=''){
 const text=String(html||'').slice(0,180_000)
 const refresh=text.match(/http-equiv=["']?refresh["'][^>]*content=["'][^"']*url=([^"'>\s]+)/i)||
  text.match(/content=["'][^"']*url=([^"'>\s]+)["'][^>]*http-equiv=["']?refresh/i)
 let redirect=''
 if(refresh?.[1]){
  try{redirect=decodeURIComponent(refresh[1].replace(/&amp;/g,'&'))}catch{redirect=refresh[1]}
 }
 const cont=text.match(/[?&]continue=([^&"'<\s]+)/i)?.[1]
 if(!redirect&&cont){
  try{redirect=decodeURIComponent(cont.replace(/&amp;/g,'&'))}catch{redirect=cont}
 }
 const og=text.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i)||
  text.match(/content=["']([^"']+)["'][^>]*property=["']og:title["']/i)
 const title=text.match(/<title[^>]*>([^<]+)<\/title>/i)
 const name=scrubMapsTitle(og?.[1]||title?.[1]||'')
 const dataId=(text.match(/0x[0-9a-f]+(?::|%3a)0x[0-9a-f]+/i)||[])[0]?.replace(/%3a/i,':')||''
 const coords=(text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)||[])
 return {redirect,name,dataId,coords:coords[1]?`${coords[1]},${coords[2]}`:''}
}

export async function expandMapsUrl(url,request=fetch){
 let current=String(url||'').trim()
 if(!current)return {url:'',html:'',name:'',area:'',dataId:'',coords:''}
 let parsed
 try{parsed=new URL(current)}catch{return {url:'',html:'',name:'',area:'',dataId:'',coords:''}}
 if(isConsentHost(parsed.hostname)){
  const cont=unwrapConsentUrl(current)
  if(cont)current=cont
  else return {url:'',html:'',name:'',area:'',dataId:'',coords:''}
  try{parsed=new URL(current)}catch{return {url:'',html:'',name:'',area:'',dataId:'',coords:''}}
 }
 if(!mapsHostOk(parsed.hostname,parsed.pathname)&&!isShortMaps(parsed)){
  return {url:'',html:'',name:'',area:'',dataId:'',coords:''}
 }
 if(!isShortMaps(parsed)&&mapsHostOk(parsed.hostname,parsed.pathname)){
  const details=detailsFromMapsUrl(current)
  return {url:current,html:'',name:details.name,area:details.area||'',dataId:details.dataId,coords:details.coords}
 }
 let html=''
 let final=current
 for(let hop=0;hop<8;hop++){
  let here
  try{here=new URL(current)}catch{break}
  if(isConsentHost(here.hostname)){
   const cont=unwrapConsentUrl(current)
   if(cont&&cont!==current){current=cont;continue}
   break
  }
  if(!isShortMaps(here)&&mapsHostOk(here.hostname,here.pathname)){
   final=current
   break
  }
  if(!mapsHostOk(here.hostname,here.pathname)&&!isShortMaps(here))break
  const response=await request(current,{
   method:'GET',
   redirect:'manual',
   signal:AbortSignal.timeout(6500),
   headers:{
    Accept:'text/html,application/xhtml+xml',
    'User-Agent':'PocketPlaces/0.1',
    Cookie:CONSENT_COOKIE
   }
  })
  const status=Number(response.status)||0
  const location=headerGet(response.headers,'location')
  if(location&&(status===0||(status>=300&&status<400))){
   let next=unwrapConsentUrl(location,current)
   if(!next){
    try{next=new URL(location,current).href}catch{break}
   }
   try{
    const n=new URL(next)
    if(isConsentHost(n.hostname)){
     const cont=unwrapConsentUrl(next)
     if(cont)next=cont
    }
   }catch{}
   current=next
   continue
  }
  final=response.url||current
  try{
   const landed=new URL(final)
   if(isConsentHost(landed.hostname)){
    const cont=unwrapConsentUrl(final)
    if(cont&&cont!==final){current=cont;continue}
   }
  }catch{}
  try{html=await response.text()}catch{html=''}
  html=String(html||'').slice(0,180_000)
  const hints=hintsFromMapsHtml(html)
  if(hints.redirect){
   try{
    let next=unwrapConsentUrl(hints.redirect,final)||new URL(hints.redirect,final).href
    const n=new URL(next)
    if(isConsentHost(n.hostname)){
     const cont=unwrapConsentUrl(next)
     if(cont)next=cont
    }
    const target=new URL(next)
    if(mapsHostOk(target.hostname,target.pathname)||isConsentHost(target.hostname)||isShortMaps(target)){
     current=next
     html=''
     continue
    }
   }catch{}
  }
  break
 }
 try{
  let done=new URL(final)
  if(isConsentHost(done.hostname)){
   const cont=unwrapConsentUrl(final)
   if(cont){final=cont;done=new URL(final)}
  }
  if(!mapsHostOk(done.hostname,done.pathname))final=String(url||'').trim()
 }catch{final=String(url||'').trim()}
 const details=detailsFromMapsUrl(final)
 const hints=hintsFromMapsHtml(html)
 let label=details.name||hints.name||''
 if(isConsentTitle(label))label=''
 const split=splitMapsPlaceLabel(label)
 let outUrl=details.url
 if(!outUrl){
  try{
   const u=new URL(final)
   if(mapsHostOk(u.hostname,u.pathname))outUrl=final
  }catch{}
 }
 return {
  url:outUrl,
  html,
  name:split.name,
  area:details.area||split.area||'',
  dataId:details.dataId||hints.dataId||'',
  coords:details.coords||hints.coords||''
 }
}

export async function mapsPlace(query,language,key,request=fetch,ll=''){
 if(!key||!query)return null
 const params=new URLSearchParams({engine:'google_maps',type:'search',q:query,hl:language||'en',api_key:key})
 if(ll&&/^-?\d+\.\d+,-?\d+\.\d+$/.test(ll))params.set('ll',`@${ll},14z`)
 const response=await request('https://serpapi.com/search.json?'+params,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)throw Error('Maps lookup unavailable')
 const data=await response.json()
 const place=data.place_results||data.local_results?.[0]
 if(!place?.title)return null
 const category=[place.type,...(place.types||[])].filter(Boolean).join(' ')
 const rating=typeof place.rating==='number'?place.rating:Number(place.rating)||0
 const gps=place.gps_coordinates||{}
 const lat=Number(gps.latitude??gps.lat),lng=Number(gps.longitude??gps.lng??gps.lon)
 const coords=Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180?`${lat},${lng}`:''
 return {
  name:place.title,
  area:place.address||place.complete_address||'',
  category,
  dataId:place.data_id||'',
  rating:rating||0,
  intro:place.description||place.extensions?.["About"]?.[0]||'',
  coords,
  url:coords?`https://www.google.com/maps/search/?api=1&query=${lat}%2C${lng}`:(place.gps_coordinates?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.title+' '+(place.address||''))}`:'')
 }
}

export function normalizeServerCoords(raw=''){
 const text=String(raw||'').trim()
 const m=text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s|,|$)/)
 if(!m)return ''
 const lat=Number(m[1]),lng=Number(m[2])
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return ''
 return `${lat},${lng}`
}

export async function geocodePlace({name='',area='',language='en'}={},request=fetch){
 const hit=await nominatimLookup({name,area,language},request)
 return {coords:normalizeServerCoords(hit?.coords||''),area:hit?.area||'',name:hit?.name||name||''}
}

export async function nominatimLookup({name='',area='',coords='',language='en'}={},request=fetch){
 const headers={Accept:'application/json','User-Agent':'PocketPlaces/0.1'}
 const lang=language||'en'
 const query=[name,area].map(s=>String(s||'').trim()).filter(Boolean).join(', ')
 // Prefer search-by-name/address when we already know the shop; reverse geocode is a fallback for nameless pins.
 if(query){
  const url=new URL('https://nominatim.openstreetmap.org/search')
  url.searchParams.set('q',query)
  url.searchParams.set('format','json')
  url.searchParams.set('limit','1')
  url.searchParams.set('accept-language',lang)
  if(coords&&/^-?\d+\.\d+,-?\d+\.\d+$/.test(coords)){
   const [lat,lon]=coords.split(',')
   url.searchParams.set('viewbox',`${Number(lon)-0.02},${Number(lat)+0.02},${Number(lon)+0.02},${Number(lat)-0.02}`)
   url.searchParams.set('bounded','0')
  }
  const response=await request(url,{headers,signal:AbortSignal.timeout(6500)})
  if(response.ok){
   const [hit]=await response.json()
   if(hit?.display_name){
    const hitCoords=Number.isFinite(Number(hit.lat))&&Number.isFinite(Number(hit.lon))?`${hit.lat},${hit.lon}`:''
    const category=[hit.type,hit.class].filter(Boolean).join(' ')
    return {name:hit.name||name||query,area:hit.display_name,category,coords:hitCoords||coords||''}
   }
  }
 }
 if(coords&&/^-?\d+\.\d+,-?\d+\.\d+$/.test(coords)){
  const [lat,lon]=coords.split(',')
  const url=new URL('https://nominatim.openstreetmap.org/reverse')
  url.searchParams.set('lat',lat)
  url.searchParams.set('lon',lon)
  url.searchParams.set('format','json')
  url.searchParams.set('accept-language',lang)
  const response=await request(url,{headers,signal:AbortSignal.timeout(6500)})
  if(!response.ok)return null
  const data=await response.json()
  const area=data.display_name||''
  const placeName=data.name||data.address?.tourism||data.address?.amenity||data.address?.shop||''
  const category=[data.type,data.class].filter(Boolean).join(' ')
  return area||placeName?{name:placeName,area,category,coords}:null
 }
 return null
}

function emptyResolve(){
 return {url:'',name:'',area:'',category:'',dataId:'',source:'',rating:0,intro:'',reviews:[],coords:''}
}

export async function resolveMapsShare({url='',text='',locale='en'}={},braveKey='',serpKey='',request=fetch){
 const seed=String(url||text||'').trim()
 if(!seed)return emptyResolve()
 const token=seed.match(/https?:\/\/[^\s<>，。]+/i)?.[0]?.replace(/[.,;!）】]+$/,'')||''
 if(!token)return emptyResolve()
 let expanded={url:'',html:'',name:'',area:'',dataId:'',coords:''}
 try{expanded=await expandMapsUrl(token,request)}catch{
  expanded={url:token,html:'',name:'',area:'',dataId:'',coords:''}
 }
 const fromUrl=detailsFromMapsUrl(expanded.url||token)
 if(!fromUrl.url&&!expanded.url){
  try{
   const u=new URL(token)
   if(!mapsHostOk(u.hostname,u.pathname))return emptyResolve()
  }catch{return emptyResolve()}
 }
 const language=typeof locale==='string'&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)?locale.split('-')[0]:'en'
 let name=fromUrl.name||expanded.name||''
 let area=fromUrl.area||expanded.area||''
 if(isConsentTitle(name))name=''
 if(looksLikeMapsSlug(name)&&!area){
  const split=splitMapsPlaceLabel(name)
  name=split.name
  area=split.area||area
 }
 name=decodeMapsLabel(name)
 if(isConsentTitle(name))name=''
 let category='',dataId=fromUrl.dataId||expanded.dataId||'',source=name?'url':''
 let rating=0,intro='',reviews=[]
 let coords=fromUrl.coords||expanded.coords||''
 // Never query enrichment APIs with a consent interstitial title; prefer place URL / short token.
 const query=name||expanded.url||token
 if(serpKey){
  try{
   const hit=await mapsPlace(query,language,serpKey,request,coords)
   if(hit){
    // Prefer SerpAPI over URL slugs / consent junk — it never hits consent HTML.
    if(!name||isConsentTitle(name)||looksLikeMapsSlug(name))name=hit.name
    if(!area||looksLikeMapsSlug(area))area=hit.area||area
    else area=area||hit.area
    category=hit.category||category
    dataId=dataId||hit.dataId
    rating=hit.rating||rating
    intro=hit.intro||intro
    if(hit.coords)coords=coords||hit.coords
    source=source||'serpapi'
   }
  }catch{}
 }
 if(braveKey&&(!name||!area||!category||!intro)){
  try{
   const preferred=searchLanguages[language]
   const rows=preferred?await search(query+(area?' '+area:''),false,braveKey,request,preferred).catch(()=>[]):[]
   const about=rows.length?rows:await search(query,false,braveKey,request).catch(()=>[])
   const top=about[0]
   if(top){
    if(!name){
     name=scrubMapsTitle(top.title.replace(/\s*[-–—|·].*$/,'').replace(/\s*[|].*$/,'').trim())
     if(isConsentTitle(name))name=''
     else source=source||'brave'
    }
    if(!area){
     const snip=top.description||''
     const addr=snip.match(/\b(?:at|em|en|在)\s+([^.;]+)/i)?.[1]?.trim()||
      snip.match(/((?:Rua|Av\.?|Avenida|Street|St\.|Calle|路|街)[^.;]{4,80})/i)?.[1]?.trim()||''
     if(addr)area=addr
    }
    if(!category)category=top.title+' '+top.description
    if(!intro&&top.description)intro=top.description
    source=source||'brave'
   }
  }catch{}
 }
 if(!area||!name||!coords||!category){
  try{
   const geo=await nominatimLookup({name,area,coords,language},request)
   if(geo){
    if(!name||isConsentTitle(name))name=geo.name
    if(isConsentTitle(name))name=''
    area=area||geo.area
    category=category||geo.category
    if(geo.coords)coords=coords||geo.coords
    source=source||'nominatim'
   }
  }catch{}
 }
 if(serpKey&&dataId){
  try{
   reviews=await latestReviews(dataId,language,serpKey,request)
  }catch{reviews=[]}
 }
 if(isConsentTitle(name))name=''
 return {
  url:fromUrl.url||expanded.url||token,
  name:name||'',
  area:area||'',
  category:category||'',
  dataId:dataId||'',
  source:source||(fromUrl.url||expanded.url?'url':''),
  rating:rating||0,
  intro:intro||'',
  reviews,
  coords:coords||''
 }
}

/** In-memory rate limit for public phone-app traffic (IP → timestamps). */
const rateBuckets=new Map()
function rateLimit(ip='',limit=30,windowMs=60_000){
 const key=ip||'unknown'
 const now=Date.now()
 const rows=(rateBuckets.get(key)||[]).filter(t=>now-t<windowMs)
 if(rows.length>=limit){rateBuckets.set(key,rows);return false}
 rows.push(now)
 rateBuckets.set(key,rows)
 return true
}

export function localApp(key,reviewsKey,{publicApi=false,appToken=''}={}){
 const html=readFileSync(new URL('./web/index.html',import.meta.url),'utf8')
 return createServer(async(req,res)=>{
  const publicMode=!!publicApi
  function cors(){
   if(!publicMode)return
   res.setHeader('Access-Control-Allow-Origin','*')
   res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS')
   res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization,X-Pocket-Token')
  }
  function send(code,body='',type='text/plain'){
   cors()
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
   res.end(body)
  }
  function allowOrigin(){
   if(publicMode){
    if(appToken){
     const header=String(req.headers['x-pocket-token']||req.headers.authorization||'')
     const token=header.replace(/^Bearer\s+/i,'').trim()
     if(token!==appToken)return false
    }
    const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim()
    return rateLimit(ip)
   }
   return req.headers.origin==='http://127.0.0.1:'+req.socket.localPort&&req.headers['content-type']==='application/json'
  }
  async function readJson(limit=2000){
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){body+=part;if(body.length>limit){send(413);return null}}
   return JSON.parse(body)
  }
  if(req.method==='OPTIONS'&&publicMode)return send(204)
  if(req.method==='GET'&&(req.url==='/'||req.url?.startsWith('/?'))){
   const tags=['<meta name="place-resolve" content="1">']
   if(reviewsKey)tags.push('<meta name="place-search" content="serpapi">')
   else if(key)tags.push('<meta name="place-search" content="brave">')
   return send(200,html.replace('<title>',tags.join('')+'<title>'),'text/html')
  }
  if(req.method==='GET'&&req.url==='/api/health'){
   return send(200,JSON.stringify({ok:true,reviews:!!reviewsKey,public:publicMode}),'application/json')
  }
  if(req.url==='/api/resolve'&&req.method==='POST'){
   if(!allowOrigin())return send(403)
   try{
    const data=await readJson()
    if(data==null)return
    const url=typeof data.url==='string'?data.url:''
    const text=typeof data.text==='string'?data.text:''
    const locale=typeof data.locale==='string'?data.locale:'en'
    if(!(url||text).trim()||(url+text).length>1800)return send(400)
    const resolved=await resolveMapsShare({url,text,locale},key,reviewsKey)
    return send(200,JSON.stringify(resolved),'application/json')
   }catch{return send(400)}
  }
  if(req.url==='/api/geocode'&&req.method==='POST'){
   if(!allowOrigin())return send(403)
   try{
    const data=await readJson()
    if(data==null)return
    const name=typeof data.name==='string'?data.name.trim():''
    const area=typeof data.area==='string'?data.area.trim():''
    const locale=typeof data.locale==='string'?data.locale:'en'
    if(!(name||area)|| (name+area).length>400)return send(400)
    const language=typeof locale==='string'&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)?locale.split('-')[0]:'en'
    const hit=await geocodePlace({name,area,language})
    return send(200,JSON.stringify(hit),'application/json')
   }catch{return send(400)}
  }
  if(req.url!=='/api/places'||req.method!=='POST')return send(404)
  if(!reviewsKey&&!key)return send(503,JSON.stringify({error:'reviews_unavailable'}),'application/json')
  if(!allowOrigin())return send(403)
  try{
   const body=await readJson()
   if(body==null)return
   const {query,locale,dataId,name,area}=body
   if(typeof query!=='string'||!query.trim()||query.length>300)return send(400)
   const language=typeof locale==='string'&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)?locale.split('-')[0]:'en'
   const placeName=typeof name==='string'&&name.trim()?name.trim():query.trim()
   const placeArea=typeof area==='string'?area.trim():''
   const web=async recent=>{
    // Prefer SerpAPI Maps / TripAdvisor / Yelp for reviews; Brave web search is about-only.
    if(!key||recent)return []
    const preferred=searchLanguages[language]
    const rows=preferred?await search(query,false,key,fetch,preferred).catch(()=>[]):[]
    return rows.length?rows:search(query,false,key).catch(()=>[])
   }
   const pack=reviewsKey
    ?await onlineReviews({
     dataId:typeof dataId==='string'?dataId:'',
     name:placeName,
     area:placeArea,
     language
    },reviewsKey).catch(()=>({reviews:[],tripadvisor:[],yelp:[],dataId:''}))
    :{reviews:[],tripadvisor:[],yelp:[],dataId:''}
   const [about]=await Promise.all([web(false)])
   send(200,JSON.stringify({
    recent:[],
    about,
    reviews:pack.reviews,
    tripadvisor:pack.tripadvisor,
    yelp:pack.yelp,
    dataId:pack.dataId||(typeof dataId==='string'?dataId:'')
   }),'application/json')
  }catch{send(400)}
 })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const port=Number(process.env.PORT)||8413
 const host=process.env.HOST||(process.env.PLACE_API_PUBLIC==='1'?'0.0.0.0':'127.0.0.1')
 const publicApi=process.env.PLACE_API_PUBLIC==='1'
 // Cursor App Secrets / CI / shell: SERPAPI_KEY from the environment only — never bake into client UI.
 const serpKey=String(process.env.SERPAPI_KEY||'').trim()
 const braveKey=String(process.env.BRAVE_SEARCH_API_KEY||'').trim()
 if(publicApi&&!serpKey){
  console.warn('PLACE_API_PUBLIC=1 but SERPAPI_KEY is empty — /api/places will return 503 until the key is set (serpapi.com → env / Cursor App Secrets).')
 }
 localApp(braveKey,serpKey,{
  publicApi,
  appToken:String(process.env.POCKET_APP_TOKEN||'').trim()
 }).listen(port,host,()=>{
  console.log(`Pocket Places API on http://${host}:${port}/ (public=${publicApi}, reviews=${!!serpKey})`)
 })
}
