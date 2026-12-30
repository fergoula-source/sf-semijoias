// Notificação Checkout Pro: validar HMAC, CONSULTAR order no MP e processar uma única vez.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.121.0'
// Trava de versão. Configurar segredos não autoriza vendas reais.
const stageProject='https://ofloqgmtyzukpxxdreuz.supabase.co'
const stage=Deno.env.get('SUPABASE_URL')===stageProject
const liveProject='https://lydxjkgnlvqmezjhzxhl.supabase.co'
const live=!stage&&Deno.env.get('SUPABASE_URL')===liveProject&&Deno.env.get('MP_MODE')==='production'&&Deno.env.get('LIVE_MP_APPLICATION_ID')==='5698282314328677'
const configured=stage?Deno.env.get('MP_MODE')==='sandbox':live
const setting=(name:string)=>Deno.env.get(stage?name:'LIVE_'+name)
const orderPattern=stage?/^ORDTST[A-Z0-9]+$/:/^ORD(?!TST)[A-Z0-9]+$/
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
const mpToken=setting('MERCADOPAGO_ACCESS_TOKEN')!
const signingKey=setting('MERCADOPAGO_WEBHOOK_SECRET')!
const plain=(message:string,status=200)=>new Response(message,{status})
const hex=(a:Uint8Array)=>[...a].map(x=>x.toString(16).padStart(2,'0')).join('')
async function verify(signature:string,requestId:string,dataId:string){
 const match=Object.fromEntries(signature.split(',').map(x=>x.trim().split('=')))
 if(!match.ts||!match.v1||!/^[0-9a-f]{64}$/i.test(match.v1)||!/^\d+$/.test(match.ts)||Math.abs(Date.now()-Number(match.ts)*(match.ts.length===10?1000:1))>300000)return false
 // MP assina template: id:[data.id];request-id:[x-request-id];ts:[ts];
 const template=`id:${dataId.toLowerCase()};request-id:${requestId};ts:${match.ts};`
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(signingKey),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const hmac=hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(template))))
 let diff=0;for(let i=0;i<hmac.length;i++)diff|=hmac.charCodeAt(i)^match.v1.toLowerCase().charCodeAt(i)
 return diff===0
}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return plain('Método não permitido',405)
 if(!configured||!mpToken||!signingKey||!setting('MP_APPLICATION_ID')||!setting('MP_COLLECTOR_ID'))return plain('Desativado',503)
 try{
  const event=await req.json()
  const id=new URL(req.url).searchParams.get('data.id')||''
  const sig=req.headers.get('x-signature'),rid=req.headers.get('x-request-id')
  if(!sig||!rid||!orderPattern.test(id)||event.data?.id!==id||!await verify(sig,rid,id))return plain('Assinatura inválida',401)
  if(event.live_mode!==!stage||event.type!=='order'||String(event.application_id)!==setting('MP_APPLICATION_ID')||String(event.user_id)!==setting('MP_COLLECTOR_ID'))return plain('Evento divergente',422)
  const response=await fetch('https://api.mercadopago.com/v1/orders/'+id,{headers:{Authorization:'Bearer '+mpToken}})
  if(!response.ok)return plain('Consulta indisponível',503)
  const mp=await response.json()
  if(mp.id!==id||(stage?mp.live_mode===true:mp.live_mode===false)||String(mp.user_id)!==setting('MP_COLLECTOR_ID')||
   String(mp.integration_data?.application_id)!==setting('MP_APPLICATION_ID')||mp.currency!=='BRL'||!mp.external_reference||!(Number(mp.total_amount)>0))return plain('Dados divergentes',422)
  const state:Record<string,string>={created:'pending',processing:'in_process',action_required:'pending',failed:'rejected',canceled:'cancelled',cancelled:'cancelled',expired:'cancelled',processed:'approved',refunded:'refunded',charged_back:'charged_back',partially_refunded:'approved'}
  const retry=mp.status==='action_required'&&mp.status_detail==='waiting_retry'&&mp.transactions?.payments?.some((p:{status:string})=>p.status==='failed')
  const status=retry?'rejected':Object.hasOwn(state,mp.status)?state[mp.status]:null
  if(!status)return plain('Revisar status',422)
  const amount=Number(mp.total_amount)
  const args={p_order:mp.external_reference,p_payment:id,p_amount:amount,p_state:status,p_refund:0}
  if(!['approved','refunded','charged_back'].includes(status)){
   const {error}=await db.rpc('apply_sf_order',args)
   return error?plain('Conferir pedido',503):plain('OK')
  }
  const paid=(mp.transactions?.payments||[]).filter((p:{status:string})=>['processed','refunded','partially_refunded','charged_back'].includes(p.status))
  if(paid.length!==1)return plain('Conferir transações',503)
  const ref=String(paid[0].reference_id??paid[0].reference?.id??'')
  if(!/^\d+$/.test(ref))return plain('Pagamento sem referência',503)
  const res=await fetch('https://api.mercadopago.com/v1/payments/'+ref,{headers:{Authorization:'Bearer '+mpToken}})
  if(!res.ok)return plain('Consulta de liquidação indisponível',503)
  const pay=await res.json()
  if((!stage&&pay.live_mode!==true)||String(pay.id)!==ref||String(pay.collector_id)!==setting('MP_COLLECTOR_ID')||pay.currency_id!=='BRL'||
    pay.external_reference!==args.p_order||Number(pay.transaction_amount)!==amount||
    !['approved','refunded','charged_back'].includes(pay.status)||!pay.date_last_updated||
    !Array.isArray(pay.charges_details))return plain('Conferir liquidação',503)
  const cents=(n:unknown)=>Math.round(Number(n)*100)
  let fees=0,advance=0,transfer=0,financing=0
  for(const c of pay.charges_details){

   const fee=cents(c.amounts?.original)-cents(c.amounts?.refunded??0)
   if(!Number.isSafeInteger(fee)||fee<0)return plain('Conferir tarifa',503)
   if(c.name==='financing_transfer'&&c.accounts?.from==='payer'){transfer+=fee;continue}
   if(c.accounts?.from!=='collector'&&c.accounts?.from!=null)continue
   if(c.name==='financing_fee'){financing+=fee;continue}
   if(c.name==='financed_advance_fee')advance+=fee
   else fees+=fee
  }
  fees+=Math.max(0,financing-transfer)
  const refund=cents(pay.transaction_amount_refunded??0)
  if(!Number.isSafeInteger(refund)||refund<0||refund>cents(amount)||
     (status==='refunded'&&refund!==cents(amount))||
     (status==='approved'&&(!refund&&mp.status_detail!=='accredited'||pay.status!=='approved'||Number(mp.total_paid_amount)<amount||!Number.isFinite(Number(mp.total_paid_amount)))))return plain('Conferir pagamento',503)
  const net=pay.transaction_details?.net_received_amount
  if(!refund&&status==='approved'&&net!=null&&cents(net)!==cents(amount)-fees-advance)return plain('Conferir valor líquido',503)
  const {error}=await db.rpc('settle_sf_order',{...args,p_refund:refund/100,p_ref:ref,p_fee:fees/100,
    p_advance:advance/100,p_installments:pay.installments||1,p_release:pay.money_release_date||null,p_changed:pay.date_last_updated})
  return error?plain('Conferir pedido',503):plain('OK')
 }catch{return plain('Falha temporária',503)}
})
