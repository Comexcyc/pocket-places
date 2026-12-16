// Distance and ranking use only this session's position and the user's collection.
function distanceMeters(a,b){
 const rad=Math.PI/180
 const h=Math.sin((b[0]-a[0])*rad/2)**2+
  Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2
 return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
function distanceIndex(places,origin,coordsOf){
 const result=new Map()
 if(!origin)return result
 for(const place of places){
  const value=coordsOf(place)
  if(!value||place.approximate)continue
  const coords=value.split(',').map(Number)
  if(coords.length!==2||!coords.every(Number.isFinite)||Math.abs(coords[0])>90||Math.abs(coords[1])>180)continue
  result.set(place,distanceMeters(origin,coords))
 }
 return result
}
function nearestSaved(distances,limit){
 return [...distances].filter(([,d])=>d<=limit).sort((a,b)=>a[1]-b[1]).map(([place])=>place)
}
function dailyRank(places,distances,{cat=-1,visit=-1,company=0,range=0}={},day=new Date().toDateString()){
 const keywords=[null,/一个人|独自|独处|安静|看书|办公|quiet|solo|alone|reading|sozinh|tranquil|sol[ao]\b/i,
  /朋友|聚会|约会|家人|聚餐|分享|friend|date night|family|group|amig|fam[ií]lia|grupo/i]
 return places.filter(p=>(cat<0||p.cat===cat)&&(visit<0||(visit===0?p.stage===0:p.stage>0))&&
   (!range||(distances.get(p)??Infinity)<=range))
  .map(place=>{
   // Stable within a day. Explicit choices are filters, company is a soft preference.
   let seed=2166136261
   for(const char of [place.name,place.area,day].join('|'))seed=Math.imul(seed^char.charCodeAt(0),16777619)
   const distance=distances.get(place)
   const preferred=keywords[company]?.test([place.tags,place.note,place.collection].join(' '))
   const score=(preferred?5:0)+(distance<=3000?3:distance<=10000?2:0)+
    (place.stage===0?1.2:place.stage===2?1:0)+(seed>>>0)/4294967296
   return {place,score}
  }).sort((a,b)=>b.score-a.score).map(x=>x.place)
}
if(typeof module!=='undefined')module.exports={distanceMeters,distanceIndex,nearestSaved,dailyRank}

const todayWords={
 '今日':['Today','Hoje','Hoy'],
 '收藏':['Saved','Guardados','Guardados'],
 '地球':['Atlas','Globo','Globo'],
 '今天去哪儿？':['Where to today?','Para onde?','¿Adónde vamos?'],
 '挑一挑':['Choose','Escolher','Elegir'],
 '换一个':['Shuffle','Trocar','Otro lugar'],
 '去这里':['Map','Mapa','Mapa'],
 '附近收藏':['Nearby','Por perto','Cerca de mí'],
 '最近收藏':['Recently saved','Recentes','Recientes'],
 '查看全部':['See all','Ver tudo','Ver todo'],
 '添加地点':['Add a place','Adicionar local','Añadir lugar'],
 '从一个喜欢的地方开始':['Save your first place','Guarde o primeiro local','Guarda tu primer lugar'],
 '从 Google Maps 分享地点，也可以粘贴链接。':['Share from Google Maps or paste a link.','Partilhe do Google Maps ou cole um link.','Comparte desde Google Maps o pega un enlace.'],
 '选择想去的地方':['Choose a destination','Escolha um destino','Elige un destino'],
 '想做什么？':['What sounds good?','O que apetece?','¿Qué te apetece?'],
 '和谁去？':['Who’s coming?','Com quem?','¿Con quién?'],
 '随意':['Any','Tanto faz','Da igual'],
 '一个人':['Solo','A sós','A solas'],
 '和朋友':['Friends','Com amigos','Con amigos'],
 '优先推荐备注或标签里提到的场景。':['Matches in notes and tags come first.','Priorizamos as suas notas e etiquetas.','Priorizamos tus notas y etiquetas.'],
 '第一次去':['New to me','Primeira visita','Primera vez'],
 '再去一次':['Revisit','Voltar','Volver'],
 '距离':['Distance','Distância','Distancia'],
 '不限':['Any','Todos','Todos'],
 '换一组':['Shuffle','Trocar','Otra selección'],
 '重置':['Reset','Limpar','Restablecer'],
 '没有符合条件的收藏，试试放宽筛选。':['No matches. Try fewer filters.','Sem resultados. Remova filtros.','Sin resultados. Prueba con menos filtros.'],
 '按这个条件推荐':['Use these filters','Aplicar filtros','Aplicar filtros'],
 '试试其他条件':['Change filters','Alterar filtros','Cambiar filtros'],
 '使用当前位置':['Use my location','Usar localização','Usar mi ubicación'],
 '更新位置':['Refresh location','Atualizar localização','Actualizar ubicación'],
 '按直线距离排序，位置仅在本机使用。':['Sorted by straight-line distance. Your location stays on this device.','Distância em linha reta. A posição fica neste dispositivo.','Distancia en línea recta. Tu ubicación se queda en este dispositivo.'],
 '正在获取位置…':['Locating…','A localizar…','Buscando ubicación…'],
 '没有定位权限。可在系统设置中允许定位，或按城市查找。':['Location access is off. Allow it in Settings or search by city.','Ative a localização nas definições ou pesquise por cidade.','Activa la ubicación en los ajustes o busca por ciudad.'],
 '暂时无法定位，请重试或按城市查找。':['Location unavailable. Retry or search by city.','Sem localização. Tente de novo ou pesquise por cidade.','Ubicación no disponible. Reintenta o busca por ciudad.'],
 '按城市查找':['Find by city','Por cidade','Por ciudad'],
 '输入城市或街区':['City or neighborhood','Cidade ou bairro','Ciudad o barrio'],
 '没有匹配的城市或街区':['No matching locations','Nenhum local encontrado','No hay lugares coincidentes'],
 '直线距离':['Straight-line distance','Em linha reta','En línea recta'],
 '大致位置，距离仅供参考':['Approximate location and distances','Posição e distâncias aproximadas','Ubicación y distancias aproximadas'],
 '附近 3 km 内没有收藏，下面是离你最近的地点。':['Nothing within 3 km. Here are your closest places.','Nada num raio de 3 km. Estes são os mais próximos.','Nada en 3 km. Estos son los lugares más cercanos.'],
 '没有可计算距离的坐标，去地球页补充地址。':['Add addresses in Atlas to see distances.','Adicione endereços no globo para ver distâncias.','Añade direcciones en Globo para ver distancias.'],
 '{n} 处缺少具体坐标':['{n} without exact coordinates','{n} sem coordenadas exatas','{n} sin coordenadas exactas'],
 '地点详情':['Place details','Detalhes do local','Detalles del lugar'],
 '返回':['Back','Voltar','Volver'],
 '关闭':['Close','Fechar','Cerrar'],
 '推荐':['Picks','Escolhas','Sugerencias'],
 '全部距离':['All distances','Tudo','Todas'],
 '直线约 {d}':['About {d} away','A cerca de {d}','A unos {d}'],
 '上次位置已过期，请重新定位。':['Refresh your location to see nearby places.','Atualize a posição para ver locais próximos.','Actualiza tu ubicación para ver lugares cercanos.']
}

function createToday(){
 const defaults=()=>({cat:-1,visit:-1,company:0,range:0})
 let filters=defaults(),draft=defaults(),deck=[],preview=[],chosen=null
 let rankedDay='',lastOrigin=null
 let position=null,distances=new Map(),locationState='',requestId=0,timeout,expiry
 let nearbyRadius=3000,showCity=false,detailPlace=null
 const sheets=['pickSheet','nearSheet','detailSheet']
 const busy=()=>sheets.some(id=>$(id).open)
 const rowMeta=(place,withDistance=true)=>{
  const d=distances.get(place)
  return [tr(categories[place.cat][1]),withDistance&&d!=null?tr('直线约 {d}',{d:formatDistance(d)}):'',place.area].filter(Boolean).join(' · ')
 }
 function formatDistance(d){
  const rounded=position?.accuracy>250?Math.max(100,Math.round(d/100)*100):Math.max(10,Math.round(d/10)*10)
  const km=rounded>=1000
  const n=km?rounded/1000:rounded
  return n.toLocaleString(locale,{maximumFractionDigits:km&&n<10?1:0})+(km?' km':' m')
 }
 function row(place,select=openDetail){
  const button=node('button',''),text=node('span',''),sub=node('small',rowMeta(place))
  button.className='placeRow'
  button.style.setProperty('--tint',categories[place.cat][2])
  text.append(node('strong',place.name),sub)
  button.append(categoryIcon(categories[place.cat][0]),text,node('em','›'))
  button.onclick=()=>select(place)
  return button
 }
 function openDetail(place){
  detailPlace=place
  const modal=$('detailSheet'),card=placeCard(place,()=>modal.close())
  modal.replaceChildren(card)
  if(!modal.open)modal.showModal()
  card.querySelector('.front').click()
  modal.scrollTop=0
 }
 function choices(id,options,current,change){
  $(id).replaceChildren(...options.map(([value,label])=>{
   const b=node('button',label)
   b.setAttribute('aria-pressed',current===value)
   b.onclick=()=>change(value)
   return b
  }))
 }
 function renderHero(animate=false){
  const empty=!items.length,pick=chosen
  $('pickFilters').hidden=empty
  $('heroTitle').textContent=pick?.name||tr(empty?'从一个喜欢的地方开始':'没有符合条件的收藏，试试放宽筛选。')
  $('heroMeta').textContent=pick?rowMeta(pick):empty?tr('从 Google Maps 分享地点，也可以粘贴链接。'):''
  $('heroNote').textContent=displayNote(pick)
  $('heroNote').hidden=!pick?.note
  $('heroContent').onclick=()=>pick?openDetail(pick):empty?openSheet():openPicker()
  $('heroTag').hidden=!pick
  if(pick){
   $('heroTag').textContent=states[pick.stage]
   $('heroMap').href=mapLink(pick)
   if(!navigator.userAgent.includes('Android')&&!window.webkit?.messageHandlers?.done){$('heroMap').target='_blank';$('heroMap').rel='noopener noreferrer'}
  }else $('heroMap').removeAttribute('href')
  $('heroMap').hidden=!pick
  $('shuffle').hidden=deck.length<2
  $('heroAction').hidden=!!pick
  $('heroAction').textContent=tr(empty?'添加地点':'试试其他条件')
  $('heroAction').onclick=empty?()=>openSheet():openPicker
  $('tryDemo').hidden=!empty
  $('pickFilters').classList.toggle('filtered',JSON.stringify(filters)!==JSON.stringify(defaults()))
  if(animate&&!reducedMotion.matches)$('heroCopy').animate?.([{transform:'translateY(6px)',opacity:.3},{transform:'none',opacity:1}],{duration:235,easing:'ease-out'})
 }
 function rank(){
  distances=distanceIndex(items,position?.coords,exactCoords)
  const day=new Date().toDateString()
  deck=dailyRank(items,distances,filters,day)
  const index=deck.indexOf(chosen)
  if(day===rankedDay&&lastOrigin===position&&index>0)rotate(deck,index)
  chosen=deck[0]||null
  rankedDay=day
  lastOrigin=position
 }
 function home(){
  rank()
  renderHero()
  $('nearSection').hidden=$('recentSection').hidden=!items.length
  $('recentRows').replaceChildren(...[...items].sort((a,b)=>b.added-a.added).slice(0,4).map(x=>row(x)))
  renderNear()
 }
 function rotate(list,n=1){
  if(list.length>1)list.push(...list.splice(0,Math.min(n,list.length-1)))
 }
 function openPicker(){
  draft={...filters}
  renderPicker()
  $('pickSheet').showModal()
 }
 function renderPicker(){
  const choose=(id,key,options)=>choices(id,options,draft[key],value=>{
   draft[key]=value
   renderPicker()
  })
  choose('pickCats','cat',[[-1,tr('不限')],...categories.map((c,i)=>[i,tr(c[1])])])
  choose('pickVisits','visit',[[-1,tr('不限')],[0,tr('第一次去')],[1,tr('再去一次')]])
  choose('pickCompany','company',[[0,tr('随意')],[1,tr('一个人')],[2,tr('和朋友')]])
  $('companyHint').hidden=!draft.company
  $('pickLocate').hidden=!!position
  $('pickLocate').textContent=tr(locationState==='pending'?'正在获取位置…':'使用当前位置')
  $('pickLocate').disabled=locationState==='pending'
  $('pickError').textContent=locationMessage()
  $('pickRanges').hidden=!position
  if(position)choose('pickRanges','range',[[0,tr('不限')],[1000,'1 km'],[3000,'3 km'],[10000,'10 km']])
  preview=dailyRank(items,distances,draft)
  renderPreview()
 }
 function apply(place){
  filters={...draft}
  deck=[place,...preview.filter(p=>p!==place)]
  chosen=place
  $('pickSheet').close()
  renderHero(true)
 }
 function renderPreview(){
  $('pickResults').replaceChildren(...preview.slice(0,3).map(p=>row(p,apply)))
  $('pickEmpty').hidden=!!preview.length
  $('applyPick').disabled=!preview.length
  $('morePicks').hidden=preview.length<=3
  $('pickCount').textContent=tr('推荐')+' · '+preview.length
 }
 function locationMessage(){
  return tr(({denied:'没有定位权限。可在系统设置中允许定位，或按城市查找。',failed:'暂时无法定位，请重试或按城市查找。',expired:'上次位置已过期，请重新定位。'})[locationState]||'')
 }
 function renderNear(){
  const waiting=locationState==='pending'
  const nearest=nearestSaved(distances,Infinity),local=nearestSaved(distances,3000)
  $('nearToggle').hidden=$('locateAgain').hidden=!position
  $('locateAgain').disabled=waiting
  $('nearPrompt').hidden=!!position
  $('locate').disabled=$('refreshPosition').disabled=waiting
  $('locateText').textContent=tr(waiting?'正在获取位置…':'使用当前位置')
  $('nearStatus').textContent=locationMessage()||tr('按直线距离排序，位置仅在本机使用。')
  $('nearCaption').textContent=position&&waiting?tr('正在获取位置…'):!position?'':!nearest.length?tr('没有可计算距离的坐标，去地球页补充地址。'):
   !local.length?tr('附近 3 km 内没有收藏，下面是离你最近的地点。'):
   position.accuracy>250?tr('大致位置，距离仅供参考'):tr('直线距离')+' · 3 km'
  $('nearRows').replaceChildren(...(local.length?local:nearest).slice(0,3).map(x=>row(x)))
  $('fixCoords').hidden=!position||items.length===nearest.length
  $('fixCoords').textContent=tr('{n} 处缺少具体坐标',{n:items.length-nearest.length})+' ›'
  if($('nearSheet').open)nearSheet()
 }
 function nearSheet(){
  $('cityQuery').hidden=!showCity
  $('nearRanges').hidden=showCity||!position
  $('nearTitle').textContent=tr(showCity?'按城市查找':'附近收藏')
  $('cityToggle').hidden=!position
  $('cityToggle').textContent=tr(showCity?'附近收藏':'按城市查找')
  $('refreshPosition').textContent=tr(locationState==='pending'?'正在获取位置…':position?'更新位置':'使用当前位置')
  $('nearError').textContent=locationMessage()||(!showCity&&position?tr(position.accuracy>250?'大致位置，距离仅供参考':'直线距离'):'')
  choices('nearRanges',[[1000,'1 km'],[3000,'3 km'],[10000,'10 km'],[Infinity,tr('全部距离')]],nearbyRadius,value=>{nearbyRadius=value;nearSheet()})
  const q=cityKey($('cityQuery').value)
  const city=showCity&&q.length>1?cityEstimate(q):''
  const rows=showCity?items.filter(x=>cityKey([x.area,x.name].join(' ')).includes(q)||
    (city&&estimatedCoords(x)===city)):nearestSaved(distances,nearbyRadius)
  $('nearAll').replaceChildren(...rows.map(x=>row(x)))
  $('nearNone').hidden=!!rows.length
  $('nearNone').textContent=tr(showCity?'没有匹配的城市或街区':'没有符合条件的收藏，试试放宽筛选。')
 }
 function openNear(city){
  showCity=city
  nearbyRadius=nearestSaved(distances,3000).length?3000:Infinity
  $('cityQuery').value=''
  nearSheet()
  $('nearSheet').showModal()
  if(city)$('cityQuery').focus()
 }
 function forgetPosition(state){
  position=null
  locationState=state
  filters.range=draft.range=0
  showCity=true
  home()
  if($('pickSheet').open)renderPicker()
 }
 function received(id,lat,lng,accuracy,error){
  if(id!==requestId||locationState!=='pending')return
  clearTimeout(timeout)
  if(error||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){
   forgetPosition(error==='denied'?'denied':'failed')
   return
  }
  position={coords:[lat,lng],accuracy,at:Date.now()}
  clearTimeout(expiry)
  expiry=setTimeout(()=>{if(position&&locationState!=='pending')forgetPosition('expired')},600000)
  locationState=''
  if($('nearSheet').open)showCity=false
  home()
  if($('pickSheet').open)renderPicker()
 }
 function locate(){
  if(locationState==='pending')return
  locationState='pending'
  renderNear()
  if($('pickSheet').open)renderPicker()
  const id=++requestId
  const failure=err=>received(id,null,null,null,err?.code===1?'denied':'failed')
  timeout=setTimeout(failure,45000)
  try{
   const bridge=window.webkit?.messageHandlers?.nearbyLocation
   if(bridge)bridge.postMessage(id)
   else if(window.NearbyLocation)window.NearbyLocation.locate(id)
   else navigator.geolocation.getCurrentPosition(
    p=>received(id,p.coords.latitude,p.coords.longitude,p.coords.accuracy),failure,
    {enableHighAccuracy:true,timeout:15000,maximumAge:60000})
  }catch{failure()}
 }
 function onResume(){
  if(position&&Date.now()-position.at>600000&&locationState!=='pending')forgetPosition('expired')
  else if(view==='home'&&rankedDay!==new Date().toDateString())home()
 }
 window.nearbyResult=received
 document.addEventListener('visibilitychange',onResume)
 $('pickFilters').onclick=openPicker
 $('resetPick').onclick=()=>{draft=defaults();renderPicker()}
 $('morePicks').onclick=()=>{rotate(preview,3);renderPreview()}
 $('applyPick').onclick=()=>apply(preview[0])
 $('shuffle').onclick=()=>{rotate(deck);chosen=deck[0];renderHero(true)}
 $('locateAgain').onclick=$('locate').onclick=$('refreshPosition').onclick=$('pickLocate').onclick=locate
 $('nearToggle').onclick=()=>openNear(false)
 $('manualCity').onclick=()=>openNear(true)
 $('cityToggle').onclick=()=>{showCity=!showCity;nearSheet()}
 $('cityQuery').oninput=nearSheet
 $('fixCoords').onclick=()=>{resetBrowse();setView('map')}
 $('allSaved').onclick=()=>{resetBrowse();setView('list')}
 $('tryDemo').onclick=()=>$('demo').click()
 $('todayAdd').onclick=()=>openSheet()
 for(const id of sheets){
  const sheet=$(id)
  sheet.onclose=()=>{if(id==='detailSheet'){detailPlace=null;sheet.replaceChildren()}nextShare()}
  sheet.onclick=e=>{if(e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top)sheet.close()}
  sheet.querySelector('[data-close]')?.addEventListener('click',()=>sheet.close())
 }
 return {home,busy,
  refreshDetail(){if($('detailSheet').open&&detailPlace)openDetail(detailPlace)},
  closeDetail(){if($('detailSheet').open)$('detailSheet').close()}
 }
}
