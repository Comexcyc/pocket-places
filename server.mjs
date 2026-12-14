// Optional local search service. Only exposes the app document and two fixed searches.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export async function search(query,recent,key,request=fetch){
 const url=new URL('https://api.search.brave.com/res/v1/web/search')
 url.searchParams.set('q',query+(recent?' reviews 评价':''))
 url.searchParams.set('count',recent?'4':'2')
 url.searchParams.set('text_decorations','false')
 if(recent)url.searchParams.set('freshness','pm')
 const response=await request(url,{headers:{'X-Subscription-Token':key,Accept:'application/json'},signal:AbortSignal.timeout(4500)})
 if(!response.ok)throw Error('Search unavailable')
 const {web}=await response.json()
 return (web?.results||[]).filter(r=>r.title&&r.description&&r.url?.startsWith('https://'))
   .map(({title,url,description})=>({title,url,description}))
}

export function localApp(key){
 const html=readFileSync(new URL('./web/index.html',import.meta.url),'utf8')
 return createServer(async(req,res)=>{
  function send(code,body='',type='text/plain'){
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
   res.end(body)
  }
  if(req.method==='GET'&&req.url==='/'){
   return send(200,key?html.replace('<title>','<meta name="place-search" content="brave"><title>'):html,'text/html')
  }
  if(!key||req.url!=='/api/places'||req.method!=='POST')return send(404)
  if(req.headers.origin!=='http://127.0.0.1:'+req.socket.localPort||req.headers['content-type']!=='application/json')return send(403)
  try{
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){body+=part;if(body.length>2000)return send(413)}
   const {query}=JSON.parse(body)
   if(typeof query!=='string'||!query.trim()||query.length>300)return send(400)
   const recent=await search(query,true,key).catch(()=>null)
   const about=await search(query,false,key).catch(()=>null)
   if(!recent&&!about)return send(502)
   send(200,JSON.stringify({recent,about}),'application/json')
  }catch{send(400)}
 })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 localApp(process.env.BRAVE_SEARCH_API_KEY).listen(8413,'127.0.0.1')
}
