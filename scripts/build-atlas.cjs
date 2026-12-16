// node scripts/build-atlas.cjs ne_50m_admin_0_countries.geojson
// npm dependencies: d3-geo, d3-array, internmap, esbuild, topojson-{client,server,simplify}
const fs=require('node:fs'),path=require('node:path')
const {topology}=require('topojson-server'),{feature}=require('topojson-client')
const {simplify,presimplify}=require('topojson-simplify')
const src=JSON.parse(fs.readFileSync(process.argv[2]))
for(const f of src.features){
 const p=f.properties
 f.properties={code:({'N. Cyprus':'CY','Somaliland':'SO'})[p.NAME]||p.ISO_A2_EH,name:p.NAME}
}
const topo=presimplify(topology({world:src},100000))
const outline=feature(simplify(topo,0.009),topo.objects.world)
const modules=['d3-geo','d3-array','internmap']
const license=modules.map(m=>m+'\n'+fs.readFileSync(path.resolve(path.dirname(require.resolve(m)),'../LICENSE'),'utf8')).join('\n')
const code=require('esbuild').buildSync({stdin:{contents:'export {geoOrthographic,geoPath,geoContains} from "d3-geo"',resolveDir:process.cwd()},bundle:true,globalName:'PocketGeo',minify:true,write:false}).outputFiles[0].text
const data=outline.features.map(({geometry,properties})=>JSON.stringify({...properties,geometry},(k,v)=>typeof v==='number'?+v.toFixed(3):v))
fs.writeFileSync(path.resolve(__dirname,'../web/atlas.js'),'// Natural Earth 1:50m public domain, simplified boundaries. https://naturalearthdata.com\n/*\n'+license+'*/\n'+code+'\nPocketGeo.countries=[\n'+data.join(',\n')+'\n]\n')
