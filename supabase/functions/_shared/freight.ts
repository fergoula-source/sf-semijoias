type Row=Record<string,any>
export const clean=(s:unknown,n=90)=>String(s??'').trim().replace(/[\x00-\x1f]/g,' ').slice(0,n)
export const cash=(v:number)=>Math.round(v*100)/100
export const money=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100000&&cash(v)===v
const stage=Deno.env.get('SUPABASE_URL')==='https://ofloqgmtyzukpxxdreuz.supabase.co'
const live=Deno.env.get('SUPABASE_URL')==='https://lydxjkgnlvqmezjhzxhl.supabase.co'
const token=Deno.env.get(stage?'SUPERFRETE_SANDBOX_TOKEN':'SUPERFRETE_TOKEN')
export function validDocument(d:string){
 if(!/^(?:\d{11}|\d{14})$/.test(d)||/^(\d)\1+$/.test(d))return false
 for(let n=d.length-2;n<d.length;n++){
 const sum=[...d.slice(0,n)].reduce((s,x,i)=>s+Number(x)*(d.length===11?n+1-i:2+((n-1-i)%8)),0)
 if(Number(d[n])!==((11-sum%11)%11)%10)return false
 }
 return true
}
export function validInvoice(v:string){
 if(!/^\d{44}$/.test(v)||v.slice(20,22)!=='55'||Number(v.slice(4,6))<1||Number(v.slice(4,6))>12)return false
 const sum=[...v.slice(0,-1)].reverse().reduce((s,x,i)=>s+Number(x)*(2+i%8),0)
 return Number(v[43])===((11-sum%11)%11)%10
}
export async function provider(path:string,body:Row|null,email:string){
 if((!stage&&!live)||!token||!/^[-.\w+]+@[\w.-]+\.[a-z]+$/i.test(email))throw Error('Configuração')
 const res=await fetch((stage?'https://sandbox.superfrete.com':'https://api.superfrete.com')+'/api/v0/'+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(path==='calculator'?9000:38000),headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json','User-Agent':'SF-Semijoias/1.0 ('+email+')'},body:body?JSON.stringify(body):undefined})
 if(!res.ok){
 if(path==='cart'&&res.status===400)throw Error('rejeitada')
 if(path==='checkout'&&res.status===409&&/sem saldo na carteira/i.test(await res.text()))throw Error('sem-saldo')
 throw Error('SuperFrete')
 }
 return await res.json()
}
export async function freightDB(db:any,op:string,payload:Row={}){
 const {data,error}=await db.rpc('sf_shipping',{op,payload})
 if(error||!data)throw Error('Conferir expedição')
 return data
}
export async function locate(zip:string){
 if(!/^\d{8}$/.test(zip))throw Error('CEP')
 const r=await fetch('https://viacep.com.br/ws/'+zip+'/json/',{signal:AbortSignal.timeout(4800),redirect:'error'})
 if(!r.ok)throw Error('CEP')
 const d=await r.json()
 if(d.erro||d.cep?.replace('-','')!==zip||!d.localidade||!d.uf)throw Error('CEP')
 return {postal_code:zip,city:d.localidade,state_abbr:d.uf,address:d.logradouro||'',district:d.bairro||''}
}
export function boxFor(cfg:Row,rows:Row[]){
 const pieces:number[][]=[];let grams=0
 for(const p of rows){
  const size=cfg.sizes?.['p'+p.id]??cfg.sizes?.['c'+p.category_id]
  if(!size||size.allowed!==true||![size.g,size.h,size.w,size.l].every(x=>Number.isInteger(x)&&x>0))return
  grams+=size.g*p.qty
  for(let i=0;i<p.qty;i++)pieces.push([size.h,size.w,size.l].sort((a,b)=>a-b))
 }
 // Conservative single column, only boxes guaranteed to fit the whole stack.
 for(const b of [...(cfg.boxes||[])].sort((a,b)=>a.h*a.l*a.w-b.h*b.l*b.w)){
  if(!money(b.cost)||![b.h,b.l,b.w,b.g].every(x=>Number.isInteger(x)&&x>0)||b.h<2||b.l<15||b.w<10||Math.max(b.h,b.l,b.w)>100||b.h+b.l+b.w>200||grams+b.g>30000)continue
  const dims=[b.h,b.w,b.l].sort((a,b)=>a-b)
  if(pieces.reduce((s,p)=>s+p[0],0)>dims[0]||pieces.some(p=>p[1]>dims[1]||p[2]>dims[2]))continue
  return {volumes:{height:b.h,length:b.l,width:b.w,weight:(grams+b.g)/1000},pack:b.cost,box:clean(b.name)}
 }
}
export function priceFor(cost:number,rate:number,base:number,cfg:Row,uf:string){
 if(!money(cost)||cost<=0||!Number.isInteger(rate)||rate<0||rate>5000)throw Error('Custo')
 const match=(cfg.rules||[]).some((r:Row)=>money(r.minimum)&&r.minimum>0&&base>=r.minimum&&String(r.states).toUpperCase().split(/[,\s]+/).includes(uf))
 const subsidy=match&&money(cfg.cap)?Math.min(cfg.cap,cost):0
 return {direct:cash(cost-subsidy),charge:Math.ceil(Math.round((cost-subsidy)*100)*10000/(10000-rate))/100,subsidy}
}
let serviceLimits:{until:number,data:Row}|undefined
async function limitsFor(email:string){
 if(!serviceLimits||Date.now()>=serviceLimits.until){
 const data=await provider('services/info',null,email)
 serviceLimits={until:Date.now()+900000,data}
 }
 return serviceLimits.data
}
export function localRanges(value:unknown){
 const raw=String(value??'').trim()
 if(!raw)return []
 return raw.split(/[,;\n]/).map(v=>{
 const parts=v.trim().replace(/(\d{5})-(\d{3})\b/g,'$1$2').split(/\s*(?:a|–|-)\s*/i)
 const [lo,hi=lo]=parts
 if(parts.length>2||!/^\d{8}$/.test(lo)||!/^\d{8}$/.test(hi)||lo>hi)throw Error('CEP local')
 return {lo,hi}
 })
}
export async function offers(db:any,items:Row[],zip:string){
 if(!Array.isArray(items)||!items.length||items.length>15||items.some(i=>!i||!Number.isInteger(i.qty)||i.qty<1||i.qty>50||!/^[-0-9a-f]{36}$/.test(i.id)))throw Error('Itens')
 const ids=items.map(i=>i.id)
 const [{cfg,rev,rate},to,{data}]=await Promise.all([freightDB(db,'config'),locate(zip),db.from('products').select('id,category_id,sale_price,stock,active').in('id',ids)])
 if(data?.length!==ids.length)throw Error('Catálogo')
 let total=0
 const rows=items.map(i=>{const p=data.find((x:Row)=>x.id===i.id)
 if(!p?.active||p.stock<i.qty||Number(p.sale_price)<=0)throw Error('Produto')
 total+=Number(p.sale_price)*i.qty
 return {...p,qty:i.qty}})
 total=cash(total)
 const options:Row[]=[]
 const add=(service:string,label:string,cost:number,days:number,b:Row)=>{
 if(!money(cost)||cost<=0||!Number.isInteger(days)||days<0||days>365)return
 options.push({rev,service,label,cost,days,...b,...priceFor(cost,rate,total,cfg,to.state_abbr),insured:total})}
 const s=cfg.sender||{}
 if(cfg.local===true&&s.city===to.city&&s.state_abbr===to.state_abbr&&money(cfg.localPack)){
 try{
 const ranges=localRanges(cfg.localZips)
 if(!ranges.length||ranges.some(({lo,hi})=>zip>=lo&&zip<=hi))add('local','Entrega local',cfg.localCost,cfg.localDays,{pack:cfg.localPack})
 }catch{/* CEP inválido não autoriza entrega local. */}
 }
 const box=boxFor(cfg,rows)
 if(cfg.enabled===true&&box&&money(cfg.limit)&&total<=cfg.limit){
 try{
 const limits=await limitsFor(s.email)
 const values=await provider('calculator',{from:{postal_code:s.postal_code},to:{postal_code:zip},services:'1,2',package:box.volumes,options:{receipt:false,own_hand:false,use_insurance_value:true,insurance_value:total}},s.email)
 for(const p of values){
 if(p.has_error||p.error||!['1','2'].includes(String(p.id))||!(Number(p.price)>0)||p.delivery_time==null)continue
 const range=limits[p.id]?.restrictions?.insurance_value
 const min=Number(range?.min),max=Number(range?.max)
 if(!(min>=0&&max>=min&&Number.isFinite(max))||total<Math.max(25.63,min)||total>Math.min(max,Number(p.id)===1?4184.84:35571.17))continue
 add(String(p.id),Number(p.id)===1?'Correios PAC · econômico':'Correios Sedex · expresso',Number(p.price),Number(p.delivery_time),box)
 }
 }catch{/* Local and pickup remain available. */}
 }
 return {to,options}
}
export async function selectFreight(db:any,items:Row[],buyer:Row,zip:string,name:string,email:string,phone:string){
 const {to,options}=await offers(db,items,zip)
 const chosen=options.find(o=>o.service===buyer.service)
 const address=to.address||clean(buyer.street),district=to.district||clean(buyer.district),number=clean(buyer.number,12),complement=clean(buyer.complement,50)
 if(!chosen||chosen.charge!==buyer.charge||chosen.days!==buyer.days||chosen.rev!==buyer.rev||!address||!district||!number||phone.length>11)throw Error('Cotação divergente')
 return {...chosen,to:{...to,address,district,number,complement,name,email,phone},full:[address,number,complement,district,to.city,to.state_abbr].filter(Boolean).join(', ')}
}
