import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
import {createHmac,randomUUID} from 'node:crypto'
const origin='https://sf-semijoias-homologacao.pages.dev',id=randomUUID()
const env={SUPABASE_URL:'https://ofloqgmtyzukpxxdreuz.supabase.co',SUPABASE_SERVICE_ROLE_KEY:randomUUID(),MERCADOPAGO_ACCESS_TOKEN:'APP_USR-'+randomUUID(),MERCADOPAGO_WEBHOOK_SECRET:randomUUID(),MP_APPLICATION_ID:'9',MP_COLLECTOR_ID:'42',PUBLIC_STORE_URL:origin}
let failNetwork=false,handler,orderBody,applied=0,live=false,retry=false,lastState
const db={auth:{getUser:async()=>({data:{user:{id,app_metadata:{sf_test:true},email:'teste@example.invalid',email_confirmed_at:'ok'}}})},from(table){
 const row={store_settings:{checkout_enabled:true},products:[{id,name:'Anel',sale_price:25,stock:3,active:true}],online_orders:{id}}[table]
 return {select(){return this},eq(){return this},update(){return this},insert(){return this},single(){return {data:row}},in(){return {data:row}}}
},rpc:async(name,params)=>{if(name==='prepare_checkout')return {data:{id,created:true}};if(params.p_state==='approved'){assert.equal(name,'settle_sf_order');assert.equal(params.p_advance,1);assert.equal(params.p_fee,2);assert.equal(params.p_installments,3)}else assert.equal(name,'apply_sf_order');assert.equal(params.p_order,id);lastState=params.p_state;applied++;return {}}}
const mockFetch=async(url,options)=>{
 if(url.endsWith('/users/me'))return Response.json({id:42,tags:['test_user']});if(url.endsWith('/v1/orders')){
  if(failNetwork)throw Error('offline')
  assert.equal(options.headers['X-Idempotency-Key'],id);orderBody=JSON.parse(options.body)
  return Response.json({id:'ORDTST123',user_id:42,integration_data:{application_id:9},external_reference:id,total_amount:'50.00',currency:'BRL',checkout_url:'https://www.mercadopago.com.br/checkout/v1/redirect?order_id=ORDTST123&pref_id=42-6448a59e-e68f-431e-b871-131d24a5a026'})
 }
 if(url.endsWith('/v1/payments/123'))return Response.json({id:123,collector_id:42,currency_id:'BRL',external_reference:id,transaction_amount:50,status:'approved',date_last_updated:new Date().toISOString(),installments:3,transaction_details:{net_received_amount:47},charges_details:[{name:'financing_transfer',accounts:{from:'payer'},amounts:{original:9.64}},{name:'financing_fee',accounts:{from:'collector'},amounts:{original:9.64}},{name:'financed_advance_fee',amounts:{original:1}},{name:'mercadopago_fee',amounts:{original:2}}]})
 assert.equal(url,'https://api.mercadopago.com/v1/orders/ORDTST123')
 return Response.json({id:'ORDTST123',live_mode:live,user_id:42,integration_data:{application_id:9},currency:'BRL',external_reference:id,total_amount:'50.00',total_paid_amount:'50.00',status:retry?'action_required':'processed',status_detail:retry?'waiting_retry':'accredited',transactions:{payments:[{reference_id:'123',status:retry?'failed':'processed'}]}})
}
function load(name){
 const code=readFileSync('supabase/functions/'+name+'/index.ts','utf8').replace(/^import .*$/m,'')
 runInNewContext(stripTypeScriptTypes(code),{createClient:()=>db,Deno:{serve:fn=>handler=fn,env:{get:k=>env[k]}},fetch:mockFetch,Response,URL,crypto,TextEncoder})
}
load('create-checkout')
const checkout=(qty=2)=>handler(new Request(origin,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+randomUUID()},body:JSON.stringify({requestId:id,items:[{id,qty,price:1}],buyer:{name:'Teste',email:'teste@example.invalid',phone:'11999999999'}})}))
assert.equal((await checkout()).status,400)
env.MP_MODE='sandbox';load('create-checkout')
assert.equal((await checkout(4)).status,400)
assert.equal((await checkout()).status,200)
assert.equal(orderBody.items[0].unit_price,'25.00')
assert.equal(orderBody.external_reference,id);assert.ok((orderBody.items[0].external_code||'').length<=30)
failNetwork=true
assert.equal((await checkout()).status,503)
console.log('OK interrupção ao gerar order retorna conferência')
load('mercadopago-webhook')
const ts=Date.now(),rid=randomUUID()
const sig=createHmac('sha256',env.MERCADOPAGO_WEBHOOK_SECRET).update('id:ordtst123;request-id:'+rid+';ts:'+ts+';').digest('hex')
const notify=signature=>handler(new Request(origin+'?data.id=ORDTST123',{method:'POST',headers:{'x-signature':'ts='+ts+',v1='+signature,'x-request-id':rid},body:JSON.stringify({type:'order',live_mode:false,user_id:42,application_id:9,data:{id:'ORDTST123'}})}))
assert.equal((await notify('invalid')).status,401)
assert.equal((await notify(sig)).status,200)
live=true
assert.equal((await notify(sig)).status,422)
assert.equal(applied,1);live=false;retry=true;assert.equal((await notify(sig)).status,200);assert.equal(lastState,'rejected')
console.log('OK Edge simulada, desativação, preço, saldo, order, assinatura e rejeição de modo real')
Object.assign(env,{MP_MODE:'production',SF_LIVE_SUPABASE_URL:'https://lydxjkgnlvqmezjhzxhl.supabase.co',SUPABASE_URL:'https://lydxjkgnlvqmezjhzxhl.supabase.co',LIVE_PUBLIC_STORE_URL:origin+'/',LIVE_PAYMENTS_ENABLED:'true',LIVE_MP_COLLECTOR_ID:'42',LIVE_MP_APPLICATION_ID:'5698282314328677',LIVE_MERCADOPAGO_WEBHOOK_SECRET:randomUUID(),LIVE_MERCADOPAGO_ACCESS_TOKEN:randomUUID()})
load('create-checkout')
assert.equal((await handler(new Request('https://sfsemijoias.app.br/',{method:'POST',headers:{Origin:'https://sfsemijoias.app.br'}}))).status,400)
console.log('OK bloqueio comercial mesmo com segredos simulados e variável de pagamento')
