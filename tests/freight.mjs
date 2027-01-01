import {readFileSync} from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
const file=readFileSync('supabase/functions/_shared/freight.ts','utf8')
const mock={SUPABASE_URL:'https://ofloqgmtyzukpxxdreuz.supabase.co',SUPERFRETE_SANDBOX_TOKEN:'mock'}
const f={}
let down=false
const api=async(url,options)=>{
 if(url.startsWith('https://viacep.com.br/'))return Response.json({cep:'98050-071',localidade:'Cruz Alta',uf:'RS',logradouro:'Rua A',bairro:'Centro'})
 assert(url.startsWith('https://sandbox.superfrete.com/'))
 if(down)throw Error()
 if(url.endsWith('services/info'))return Response.json(Object.fromEntries([1,2].map(id=>[id,{restrictions:{insurance_value:{min:27,max:45000}}}])))
 const payload=JSON.parse(options.body)
 assert.equal(payload.package.weight,0.55)
 assert([120,26].includes(payload.options.insurance_value))
 return Response.json([{id:1,price:19,delivery_time:7},{id:2,price:32,delivery_time:3},{id:3,price:1,delivery_time:1}])
}
new Function('Deno','exports','fetch',ts.transpile(file,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))({env:{get:key=>mock[key]}},f,api)
const cfg={enabled:true,local:true,localCost:10,localPack:1,localDays:1,limit:500,cap:20,sender:{state_abbr:'RS',city:'Cruz Alta',postal_code:'98050071',email:'qa@example.invalid'},sizes:{c10:{allowed:true,h:2,w:10,l:11,g:250}},boxes:[{g:50,h:5,w:12,l:16,cost:1}],rules:[{states:'RS,SC',minimum:100}]}
const id='12345678-1234-4123-8123-123456789123',items=[{id,qty:2}],zip='98050071'
let unit=60
const db={rpc:()=>({data:{cfg,rev:1,rate:499}}),from:()=>({select:()=>({in:()=>({data:[{id,stock:3,active:true,category_id:10,sale_price:unit}]})})})}
const {options}=await f.offers(db,items,zip)
assert.equal(options.length,3)
assert.equal(options[1].charge,0)
assert.equal(options[2].charge,12.64)
assert.equal(f.priceFor(19,499,99,cfg,'RS').charge,20)
assert.equal(f.priceFor(19,499,120,cfg,'SP').charge,20)
cfg.localZips='98005-150,98050-070 a 98050-080'
assert.equal((await f.offers(db,items,zip)).options.length,3)
cfg.localZips='98005-150'
assert.equal((await f.offers(db,items,zip)).options.length,2)
cfg.localZips=''
cfg.localCost=0
assert.equal((await f.offers(db,items,zip)).options.length,2)
cfg.localCost=10
assert.throws(()=>f.priceFor(0,499,120,cfg,'RS'))
const buyer={...options[2],number:'2',street:'rua falsa'}
const select=b=>f.selectFreight(db,items,b,zip,'Cliente','qa@example.invalid','55999999999')
assert.equal((await select(buyer)).to.address,'Rua A')
for(const change of [{charge:0},{days:1},{rev:0},{number:''},{service:'4'}])await assert.rejects(select({...buyer,...change}))
cfg.sizes['p'+id]={allowed:false}
assert.equal((await f.offers(db,items,zip)).options.length,1)
delete cfg.sizes['p'+id]
unit=13
assert.equal((await f.offers(db,items,zip)).options.length,1)
unit=60
down=true
assert.equal((await f.offers(db,items,zip)).options.length,1)
cfg.local=false
assert.equal((await f.offers(db,items,zip)).options.length,0)
console.log('OK medidas, seguro, cotação PAC e Sedex, local, limite, região, revisão, fraude e indisponibilidade simuladas')

