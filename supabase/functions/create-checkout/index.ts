import {selectFreight} from '../_shared/freight.ts'
// Checkout Pro Orders. Não armazenar tokens neste arquivo.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.121.0'

// Trava de versão. Configurar segredos não autoriza vendas reais.
const stageProject='https://ofloqgmtyzukpxxdreuz.supabase.co'
const stage=Deno.env.get('SUPABASE_URL')===stageProject
const liveProject='https://lydxjkgnlvqmezjhzxhl.supabase.co'
const live=!stage&&Deno.env.get('SUPABASE_URL')===liveProject&&Deno.env.get('MP_MODE')==='production'&&Deno.env.get('LIVE_MP_APPLICATION_ID')==='5698282314328677'
const configured=stage?Deno.env.get('MP_MODE')==='sandbox':live
const setting=(name:string)=>Deno.env.get(stage?name:'LIVE_'+name)
const orderPattern=stage?/^ORDTST[A-Z0-9]+$/:/^ORD(?!TST)[A-Z0-9]+$/
const approvedForRealCharges=true
const url=Deno.env.get('SUPABASE_URL') || ''
const secretKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const mpToken=setting('MERCADOPAGO_ACCESS_TOKEN') || ''
const storeUrl=stage?'https://sf-semijoias-homologacao.pages.dev/':'https://sfsemijoias.app.br/'
const allowedOrigins=/^https:\/\/[a-z0-9.-]+\/$/.test(storeUrl)?[new URL(storeUrl).origin]:[]
const db=url&&secretKey?createClient(url,secretKey,{auth:{persistSession:false}}):null
const respond=(body:Record<string,unknown>,status=200,origin='')=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...(allowedOrigins.includes(origin)?{'Access-Control-Allow-Origin':origin}:{}),'Vary':'Origin','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}})
const round=(n:number)=>Math.round(n*100)/100
const integer=(n:unknown)=>Number.isInteger(n)&&Number(n)>0&&Number(n)<=50
const okUuid=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
Deno.serve(async(req)=>{
 const origin=req.headers.get('Origin')||''
 if(!allowedOrigins.includes(origin))return respond({error:'Origem não autorizada'},403,origin)
 if(req.method==='OPTIONS')return respond({},200,origin)
 if(req.method!=='POST')return respond({error:'Método não permitido'},405,origin)
 try{
  if(!configured||(!stage&&(!approvedForRealCharges||setting('PAYMENTS_ENABLED')!=='true'))||!mpToken||!setting('MP_APPLICATION_ID')||!setting('MERCADOPAGO_WEBHOOK_SECRET')||!setting('MP_COLLECTOR_ID')||!db)throw Error('Checkout ainda não configurado. Fale com a loja pelo WhatsApp.')
  // Somente compradores autenticados com e-mail verificado podem pagar online.
  const authorization=req.headers.get('Authorization')||''
  if(!authorization.startsWith('Bearer '))return respond({error:'Entre na sua conta para finalizar a compra'},401,origin)
  const jwt=authorization.slice(7)
  const {data:identity,error:authError}=await db.auth.getUser(jwt)
  const user=identity?.user
  if(authError||!user)return respond({error:'Sessão inválida. Entre novamente.'},401,origin)
  if(stage?user.app_metadata?.sf_test!==true:user.app_metadata?.sf_test===true)return respond({error:'Somente contas de teste'},403,origin)
  if(!user.email_confirmed_at)return respond({error:'Confirme seu e-mail antes de comprar'},403,origin)
  const {items,buyer,requestId,totalCents}=await req.json()
  if(!okUuid(requestId))throw Error('Identificador do pedido inválido')
  if(!Array.isArray(items)||!items.length||items.length>15||!items.every((i:{id:unknown;qty:unknown})=>okUuid(i.id)&&integer(i.qty)))throw Error('Carrinho inválido')
  const ids=new Set(items.map((i:{id:string})=>i.id))
  if(ids.size!==items.length)throw Error('Há itens repetidos no carrinho')
  const name=String(buyer?.name||'').trim(),phone=String(buyer?.phone||'').replace(/\D/g,''),email=String(buyer?.email||'').trim().toLowerCase()
  if(name.length<3||name.length>120||phone.length<10||phone.length>13||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw Error('Dados do comprador inválidos')
  if(!user.email||email!==user.email.toLowerCase())throw Error('Use o mesmo e-mail da sua conta verificada')
  if(!['entrega','retirada'].includes(buyer?.shipping_mode)||(buyer.shipping_mode==='retirada'&&(buyer.service||buyer.charge||buyer.zip_code)))return respond({error:'Escolha a entrega ou retirada'},412,origin)
  const mode=buyer?.shipping_mode==='entrega'?'entrega':'retirada'
  const zip=String(buyer?.zip_code||'').replace(/\D/g,'')
  if(mode==='entrega'&&(zip.length!==8))throw Error('Endereço de entrega inválido')
  const {data:settings,error:sErr}=await db.from('store_settings').select('checkout_enabled,shipping_enabled,shipping_flat').eq('id',1).single()
  if(sErr||!settings?.checkout_enabled)throw Error('Pagamento online indisponível')

  const {data:products,error:pErr}=await db.from('products').select('id,name,variant,sale_price,stock,active').in('id',[...ids])
  if(pErr||!products||products.length!==items.length)throw Error('Um dos produtos não está mais disponível')
  let subtotal=0
  const lines=items.map((i:{id:string;qty:number})=>{
    const p=products.find(p=>p.id===i.id)
    if(!p?.active||p.stock<i.qty||p.sale_price<=0)throw Error('Produto esgotado ou indisponível')
    const unit=round(Number(p.sale_price));subtotal=round(subtotal+unit*i.qty)
    return {product_id:p.id,name_snapshot:[p.name,p.variant].filter(Boolean).join(" · "),quantity:i.qty,unit_price:unit}
  })
  let spec=null
  if(mode==='entrega'){
    try{spec=await selectFreight(db,items,buyer,zip,name,email,phone)}catch{return respond({error:'Atualize o frete e confira o endereço'},412,origin)}
    if(spec.insured!==subtotal)return respond({error:'Atualize a sacola'},412,origin)
  }
  const shipping=spec?.charge??0
  const total=round(subtotal+shipping)
  if(!Number.isFinite(total)||total<=0||total>100000)throw Error('Valor de pedido inválido')
  if((!stage||totalCents!==undefined)&&(totalCents!==Math.round(total*100)||lines.some((l,i)=>items[i].priceCents!==Math.round(l.unit_price*100))))return respond({error:'Atualize os preços da sacola'},412,origin)
  const headers={Authorization:'Bearer '+mpToken}
  const seller=await fetch('https://api.mercadopago.com/users/me',{headers})
  if(!seller.ok)throw Error('Verifique o vendedor de teste.')
  const account=await seller.json()
  if(String(account.id)!==setting('MP_COLLECTOR_ID')||!Array.isArray(account.tags)||account.tags.includes('test_user')!==stage||(!stage&&account.site_id!=='MLB'))throw Error('Exige vendedor de teste.')
  const {data:order,error:oErr}=await db.rpc(spec?'sf_prepare_shipping':'prepare_checkout',{...(spec?{spec}:{}),p_user:user.id,p_key:requestId,p_lines:lines,p_shipping:shipping,
   p_buyer:{name,phone,email,mode,address:spec?.full??null,zip:mode==='entrega'?zip:null}})
  if(oErr||!order)throw Error('Confira o estoque e os preços da sacola.')
  if(!order.created)return order.url?respond({url:order.url,order_id:order.id},200,origin):respond({error:'Pedido em conferência. Consulte seus pedidos.'},409,origin)
  try{
  const mpItems=lines.map((x:{product_id:string,name_snapshot:string,quantity:number,unit_price:number})=>({
    title:x.name_snapshot.slice(0,200),quantity:x.quantity,unit_price:x.unit_price.toFixed(2)
  }))
  if(shipping>0)mpItems.push({external_code:'frete',title:'Entrega',quantity:1,unit_price:shipping.toFixed(2)})
  const mp=await fetch('https://api.mercadopago.com/v1/orders',{
   method:'POST',headers:{...headers,'Content-Type':'application/json','X-Idempotency-Key':order.id},
   body:JSON.stringify({type:'online',processing_mode:'manual',total_amount:total.toFixed(2),external_reference:order.id,
    items:mpItems,payer:{email},config:{online:{success_url:storeUrl+'?resultado=sucesso',failure_url:storeUrl+'?resultado=falha',pending_url:storeUrl+'?resultado=pendente',auto_return:'approved'}}})
  })
  if(!mp.ok)throw Error('Falha na criação')
  const result=await mp.json()
  const link=new URL(result.checkout_url)
  if(link.username||link.password||link.hash||!orderPattern.test(result.id)||(stage?result.live_mode===true:result.live_mode===false)||String(result.user_id)!==String(account.id)||
    String(result.integration_data?.application_id)!==setting('MP_APPLICATION_ID')||result.external_reference!==order.id||
    result.currency!=='BRL'||Number(result.total_amount)!==total||link.origin!=='https://www.mercadopago.com.br'||
    link.pathname!=='/checkout/v1/redirect'||!/^\?order_id=ORD[A-Z0-9]+(?:&pref_id=\d+-[a-f0-9-]{36})?$/.test(link.search)||link.searchParams.get('order_id')!==result.id)throw Error('Order divergente')
  const {error}=await db.from('online_orders').update({mp_order_id:result.id,checkout_url:link.href,preference_state:'linked'})
   .eq('id',order.id).eq('status','aguardando_pagamento').select('id').single()
  if(error)throw Error('Falha na vinculação')
  return respond({url:link.href,order_id:order.id},200,origin)
  }catch{
   await db.from('online_orders').update({preference_state:'review'}).eq('id',order.id).eq('preference_state','processing')
   return respond({error:'Pedido em conferência. Não repita o pagamento.'},503,origin)
  }
 }catch{return respond({error:'Confira estoque, cadastro e configuração de teste.'},400,origin)}
})
