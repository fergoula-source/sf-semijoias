import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.121.0'
import {localRanges,validDocument,validInvoice,clean,money,provider,freightDB,offers,locate} from '../_shared/freight.ts'
const url=Deno.env.get('SUPABASE_URL')!
const stage=url==='https://ofloqgmtyzukpxxdreuz.supabase.co'
const origin=stage?'https://sf-semijoias-homologacao.pages.dev':'https://sfsemijoias.app.br'
const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'}
const result=(body:any,status=200)=>Response.json(body,{headers,status})
const validId=(v:any)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{6,100}$/.test(v)
Deno.serve(async req=>{
 if(req.headers.get('Origin')!==origin)return result({},403)
 if(req.method==='OPTIONS')return result({})
 if(req.method!=='POST')return result({},405)
 try{
 const raw=await req.text()
 if(raw.length>250000)return result({},413)
 const {op,items,zip,cfg,rev,id,invoice,recipient,price,confirmed,page}=JSON.parse(raw)
 if(op==='quote'){
 await freightDB(db,'budget')
 const {to,options}=await offers(db,items,zip)
 return result({to,options:options.map(({label,service,charge,direct,days,rev,subsidy})=>({label,service,charge,direct,days,rev,subsidy}))})
 }
 const auth=req.headers.get('Authorization')||''
 if(!auth.startsWith('Bearer '))return result({},401)
 const client=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}},auth:{persistSession:false}})
 const {data:user,error}=await client.auth.getUser(auth.slice(7))
 if(error||!user.user||!(await client.rpc('is_admin')).data)return result({},403)
 const run=(a:string,p:Record<string,unknown>={})=>freightDB(db,a,{id,...p})
 if(op==='config'){
 const c=await run('config')
 return result({cfg:c.cfg,rev:c.rev,sandbox:stage,connected:!!Deno.env.get(stage?'SUPERFRETE_SANDBOX_TOKEN':'SUPERFRETE_TOKEN')})
 }
 if(op==='save'){
 if(!cfg||!Array.isArray(cfg.boxes)||!Array.isArray(cfg.rules)||!cfg.sizes||cfg.boxes.length>40||cfg.rules.length>30)throw Error()
 if(cfg.enabled||cfg.local){
 const s=cfg.sender,place=await locate(s.postal_code)
 if(!s.name.trim().includes(' ')||!s.number||!s.address||!s.district||!/^[-.\w+]+@[\w.-]+\.[a-z]+$/i.test(s.email))throw Error()
 cfg.sender={...s,city:place.city,state_abbr:place.state_abbr,address:place.address||s.address,district:place.district||s.district}
 if(cfg.local)localRanges(cfg.localZips)
 if(cfg.local&&(!money(cfg.localCost)||cfg.localCost<=0||!money(cfg.localPack)||!Number.isInteger(cfg.localDays)||cfg.localDays<0))throw Error()
 if(cfg.enabled&&(!money(cfg.limit)||!cfg.limit||!cfg.boxes.length||!Deno.env.get(stage?'SUPERFRETE_SANDBOX_TOKEN':'SUPERFRETE_TOKEN')))throw Error()
 }
 const saved=await run('save',{rev,cfg})
 return result({rev:saved.rev,cfg:saved.cfg})
 }
 if(op==='list')return result(await run('list',{page}))
 if(!validId(id))throw Error()
 if(op==='create'){
 const document=String(recipient??'').replace(/[.\-\/ ]/g,'')
 if(typeof invoice!=='string'||!validInvoice(invoice)||!validDocument(document))return result({error:'Confira a NF-e e o CPF ou CNPJ do destinatário.'},422)
 const v=await run('create'),s=v.spec
 const r=await provider('cart',{from:s.sender,to:{...s.to,document},service:Number(s.service),volumes:s.volumes,options:{tags:[{tag:id}],invoice:{number:invoice},insurance_value:s.insured,use_insurance_value:true,receipt:false,own_hand:false},platform:'SF Semijoias'},s.sender.email).catch(async e=>{if(e.message==='rejeitada')await run('rejected');throw e})
 if(!validId(r.id)||r.status!=='pending'||!money(Number(r.price))||!(Number(r.price)>0))throw Error()
 await run('created',{remote:r.id,price:Number(r.price)})
 }else if(op==='buy'){
 if(confirmed!==true||!money(price)||!price)throw Error()
 const v=await run('buy',{price})
 const r=await provider('checkout',{orders:[v.remote]},v.spec.sender.email).catch(async e=>{if(e.message==='sem-saldo')await run('unpaid');throw e})
 const paid=r.purchase?.orders?.find((x:any)=>x.id===v.remote)
 if(!r.success||r.purchase.status!=='paid'||!paid||!money(Number(paid.price))||Number(paid.price)<=0)throw Error()
 await run('settled',{remote:v.remote,cost:Number(paid.price),tracking:clean(paid.tracking,45)})
 }else if(op==='print'||op==='sync'){
 const v=await run('inspect')
 if(!validId(v.remote))throw Error()
 if(op==='print'){
 if(!['etiqueta','enviado','entregue'].includes(v.state))throw Error()
 if(!v.tracking){
 for(let attempt=0;attempt<3;attempt++){
 if(attempt)await new Promise(resolve=>setTimeout(resolve,1000))
 const current=await provider('order/info/'+v.remote,null,v.spec.sender.email)
 if(current.id!==v.remote)throw Error()
 if(current.generated_at&&current.tracking&&['released','posted','delivered'].includes(current.status)){
 await run('sync',{remote:v.remote,state:current.status,tracking:clean(current.tracking,45)})
 break
 }
 if(attempt===2)return result({waiting:true})
 }
 }
 const pdf=new URL((await provider('tag/print',{orders:[v.remote]},v.spec.sender.email)).url)
 const trusted=/(^|\.)superfrete\.com$/.test(pdf.hostname)||(stage&&pdf.hostname==='us-central1-sandbox-api-superfrete.cloudfunctions.net')
 if(pdf.protocol!=='https:'||!trusted||pdf.port||pdf.username||pdf.password)throw Error()
 return result({link:pdf.href})
 }
 const info=await provider('order/info/'+v.remote,null,v.spec.sender.email)
 if(info.id!==v.remote)throw Error()
 if(v.state==='comprando'&&['released','posted','delivered'].includes(info.status)&&money(Number(info.price?.total??info.price))&&Number(info.price?.total??info.price)>0)await run('settled',{remote:v.remote,cost:Number(info.price?.total??info.price),tracking:clean(info.tracking,45)})
 await run('sync',{remote:v.remote,state:info.status,tracking:clean(info.tracking,45)})
 }else if(op==='send'&&confirmed===true&&money(price))await run('send',{cost:price})
 else if(op==='deliver')await run('deliver')
 else return result({},400)
 return result({ok:true})
 }catch{return result({error:'Confira a configuração e o estado do envio antes de repetir.'},409)}
})
