// Optional local search service. Only exposes the app document and two fixed searches.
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
export async function latestReviews(dataId,language,key,request=fetch){
 if(!key||!/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(dataId||''))return []
 const params=new URLSearchParams({engine:'google_maps_reviews',data_id:dataId,hl:language,sort_by:'newestFirst',no_cache:'true',api_key:key})
 const response=await request('https://serpapi.com/search.json?'+params,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)throw Error('Reviews unavailable')
 const {reviews}=await response.json()
 return (reviews||[]).slice(0,8).map(review=>({
  author:review.user?.name,date:review.iso_date||review.date,rating:review.rating,
  original:review.extracted_snippet?.original,
  translated:review.extracted_snippet?.translated,
  text:review.extracted_snippet?.translated||review.extracted_snippet?.original||review.snippet
 })).filter(review=>review.text).slice(0,5)
}

export function localApp(key,reviewsKey){
 const html=readFileSync(new URL('./web/index.html',import.meta.url),'utf8')
 return createServer(async(req,res)=>{
  function send(code,body='',type='text/plain'){
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
   res.end(body)
  }
  if(req.method==='GET'&&req.url==='/'){
   return send(200,(key||reviewsKey)?html.replace('<title>','<meta name="place-search" content="brave"><title>'):html,'text/html')
  }
  if((!key&&!reviewsKey)||req.url!=='/api/places'||req.method!=='POST')return send(404)
  if(req.headers.origin!=='http://127.0.0.1:'+req.socket.localPort||req.headers['content-type']!=='application/json')return send(403)
  try{
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){body+=part;if(body.length>2000)return send(413)}
   const {query,locale,dataId}=JSON.parse(body)
   if(typeof query!=='string'||!query.trim()||query.length>300)return send(400)
   const language=typeof locale==='string'&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)?locale.split('-')[0]:'en'
   const web=async recent=>{
    if(!key)return []
    const preferred=searchLanguages[language]
    const rows=preferred?await search(query,recent,key,fetch,preferred).catch(()=>[]):[]
    return rows.length?rows:search(query,recent,key).catch(()=>[])
   }
   const [recent,about,reviews]=await Promise.all([web(true),web(false),latestReviews(dataId,language,reviewsKey).catch(()=>[])])
   send(200,JSON.stringify({recent,about,reviews}),'application/json')
  }catch{send(400)}
 })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 localApp(process.env.BRAVE_SEARCH_API_KEY,process.env.SERPAPI_KEY).listen(8413,'127.0.0.1')
}
