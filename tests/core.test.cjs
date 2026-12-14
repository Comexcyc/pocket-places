const test=require('node:test')
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync(__dirname+'/../web/index.html','utf8')
const scripts=[...html.matchAll(/<script[^>]*>([^]*?)<\/script>/g)]
scripts.forEach(s=>new Function(s[1]))
const {classify,extract}=new Function(scripts[0][1]+';return {classify,extract}')()
const short='https://maps.app.goo.gl/xyz'
for(const [raw,name,cat] of [
 [short,'',5],['Cafe Rio · Lisboa\n'+short,'Cafe Rio',1],
 ['https://www.google.com/maps/place/Sushi+Bar/@38,9','Sushi Bar',0],
 ['https://maps.google.pt/?q=Jardim+Verde','Jardim Verde',3],
 ['https://google.com/maps/search/?api=1&query=City%20Museum','City Museum',4],
 ['面包店 '+short,'面包店',2]
])test(raw,()=>{const p=extract(raw);assert.ok(p.url);assert.equal(p.name,name);assert.equal(classify(p.name),cat)})
test('ignore unrelated URLs',()=>{for(const s of ['javascript:1','https://example.com/maps','https://maps.app.goo.gl.example.org/'])assert.equal(extract(s).url,'')})
