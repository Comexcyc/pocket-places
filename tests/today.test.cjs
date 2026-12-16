const test=require('node:test')
const assert=require('node:assert/strict')
const {distanceMeters,distanceIndex,nearestSaved,dailyRank}=require('../web/today.js')
const origin=[38.71,-9.14]
const sample=[
 {name:'Cafe A',cat:1,stage:0,coords:'38.712,-9.14',note:'安静，适合一个人读书'},
 {name:'Cafe B',cat:1,stage:2,coords:'38.713,-9.14',tags:'friends'},
 {name:'Park',cat:3,stage:1,coords:'38.73,-9.14'},
 {name:'Out of town',cat:0,stage:0,coords:'41.15,-8.61'},
 {name:'City estimate',cat:3,stage:0,approximate:true,coords:'38.7101,-9.14'},
 {name:'No point',cat:1,stage:0,area:'Lisboa'}
]
const distances=distanceIndex(sample,origin,p=>p.coords)
test('great-circle distance uses meters and handles the date line',()=>{
 assert.equal(distanceMeters(origin,origin),0)
 assert.ok(Math.abs(distanceMeters([0,0],[1,0])-111195)<1)
 assert.ok(distanceMeters([0,179.99],[0,-179.99])<2300)
 assert.ok(Number.isFinite(distanceMeters([0,0],[0,180])))
})
test('nearby ignores estimates, missing and invalid points and sorts by distance',()=>{
 assert.deepEqual(nearestSaved(distances,3000),sample.slice(0,3))
 assert.deepEqual(nearestSaved(distances,1000),sample.slice(0,2))
 assert.equal(distanceIndex(sample,null,p=>p.coords).size,0)
 assert.equal(distanceIndex([{coords:'91,0'},{coords:'x,3'}],origin,p=>p.coords).size,0)
})
test('a distance filter never fills gaps with faraway or city-only entries',()=>{
 assert.deepEqual(dailyRank(sample,distances,{range:1000,cat:3}),[])
 assert.deepEqual(dailyRank(sample,distances,{range:1000,visit:1}),[sample[1]])
 assert.deepEqual(dailyRank(sample,distances,{range:1000,visit:0}),[sample[0]])
 assert.deepEqual(dailyRank(sample,new Map(),{range:1000}),[])
})
test('unfiltered recommendations work without location and do not mutate favorites',()=>{
 const before=JSON.stringify(sample)
 const a=dailyRank(sample,new Map(),{},'2026-01-03')
 assert.equal(a.length,sample.length)
 assert.deepEqual(a,dailyRank(sample,new Map(),{},'2026-01-03'))
 assert.equal(JSON.stringify(sample),before)
 assert.deepEqual(dailyRank([],new Map()),[])
})
test('companion preferences prioritize a note or tag, without inventing hard restrictions',()=>{
 assert.equal(dailyRank(sample,distances,{company:1})[0],sample[0])
 assert.equal(dailyRank(sample,distances,{company:2})[0],sample[1])
 assert.equal(dailyRank(sample,distances,{company:2,cat:0})[0],sample[3])
})
