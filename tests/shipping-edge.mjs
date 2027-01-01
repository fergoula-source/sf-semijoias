// Exercita a função no processo local. Sem rede, credenciais ou pagamento.
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
const env={SUPABASE_URL:'https://ofloqgmtyzukpxxdreuz.supabase.co',SUPERFRETE_SANDBOX_TOKEN:'mock'}
let run,admin=false,sends=0,fail=false
const deno={env:{get:k=>env[k]},serve:fn=>{run=fn}}
const helper={}
const localFetch=async(url,init)=>{
 assert(url.startsWith('https://sandbox.superfrete.com/api/v0/'))
 sends++
 if(fail)throw Error()
 const payload=JSON.parse(init.body||'{}')
 if(url.endsWith('/cart')){
 assert.equal(payload.volumes.weight,0.5)
 assert.equal(payload.options.invoice.number.length,44)
 assert.equal(payload.to.document.length,11)
 assert.equal(payload.options.tags[0].tag,'mock-order')
 assert.equal(payload.options.insurance_value,69)
 assert.equal(payload.products,undefined)
 return Response.json({id:'mock-123',price:12.50,status:'pending'})
 }
 if(url.endsWith('/checkout')){
 assert.deepEqual(payload.orders,['mock-123'])
 return Response.json({success:true,purchase:{status:'paid',orders:[{id:'mock-123',price:12.50,tracking:'AA123456785BR'}]}})
 }
 if(url.endsWith('tag/print'))return Response.json({url:'https://sandbox.superfrete.com/_etiqueta/pdf/mock'})
 if(url.endsWith('order/info/mock-123'))return Response.json({id:'mock-123',status:'posted',generated_at:'2026-12-30',tracking:'AA123456785BR'})
 throw Error()
}
const js=file=>ts.transpile(readFileSync(file,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
new Function('Deno','exports','fetch',js('supabase/functions/_shared/freight.ts'))(deno,helper,localFetch)
const parcel={spec:{sender:{email:'loja@example.invalid'},volumes:{weight:0.5},to:{},service:'1',insured:69}}
const db={auth:{getUser:async()=>({data:{user:{}}})},rpc:async(k,params)=>{
 if(k==='is_admin')return {data:admin}
 const op=params.op
 if(op==='created')Object.assign(parcel,params.payload,{state:'pendente'})
 if(op==='settled')Object.assign(parcel,params.payload,{state:'etiqueta'})
 if(op==='sync')parcel.state=params.payload.state
 return {data:parcel}
}}
new Function('Deno','exports','require','fetch',js('supabase/functions/shipping/index.ts'))(deno,{},p=>p.includes('freight')?helper:{createClient:()=>db},localFetch)
async function request(op,params={}){
 return await run(new Request('https://local.invalid/',{method:'POST',headers:{Origin:'https://sf-semijoias-homologacao.pages.dev',Authorization:'Bearer local'},body:JSON.stringify({op,id:'mock-order',...params})}))
}
assert.equal((await request('list')).status,403)
admin=true
assert.equal((await request('create',{invoice:'1'})).status,422)
assert.equal((await request('buy',{price:12.5})).status,409)
assert.equal(sends,0)
assert.equal((await request('create',{invoice:'43270100000000000191550010000001221123456780',recipient:'52998224725'})).status,200)
assert.equal((await request('buy',{price:12.5,confirmed:true})).status,200)
assert.equal(parcel.cost,12.5)
assert.equal((await (await request('print')).json()).link,'https://sandbox.superfrete.com/_etiqueta/pdf/mock')
parcel.tracking=null
assert.equal((await (await request('print')).json()).link,'https://sandbox.superfrete.com/_etiqueta/pdf/mock')
assert.equal((await request('sync')).status,200)
assert.equal(parcel.state,'posted')
fail=true
assert.equal((await request('sync')).status,409)
console.log('OK contrato simulado de emissão, confirmação, impressão, rastreio e falha de rede')
