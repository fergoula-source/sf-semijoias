import {useEffect,useState} from 'react'
import {supabase} from './supabase'
import {brl} from './types'

const labels=['Pix','Crédito à vista','Crédito parcelado (comprador)','Saldo Mercado Pago','Mercado Parcelado','Cartão pré-pago','Open Finance','Boleto']
type Rates={rates:number[],revision:number}
const format=(v:number)=>(v/100).toFixed(2).replace('.',',')
function read(s:string){
  if(!/^\d{1,6}([,.]\d{1,2})?$/.test(s.trim()))return NaN
  return Math.round(Number(s.replace(',','.'))*100)
}
function gross(cents:number,r:number[]){
  return Math.max(Math.ceil(cents*10000/(10000-Math.max(...r.slice(0,7)))),cents+r[7])
}
export function Pricing({reload,apply}:{reload?:()=>Promise<unknown>,apply?:(s:string)=>void}){
 const [cfg,set]=useState<Rates>()
 const [rates,edit]=useState<string[]>([])
 const [target,input]=useState(apply?'':'69,00')
 const [busy,lock]=useState(false)
 const [note,msg]=useState('')
 function show(c:Rates){set(c);edit(c.rates.map(format))}
 useEffect(()=>{
   let active=true
   if(supabase)void supabase.rpc('sf_checkout_rates').then(({data,error})=>{
     if(!active)return
     if(error||!data)msg('Não foi possível consultar as tarifas. Atualize a página.')
     else show(data)
   })
   return ()=>{active=false}
 },[])
 if(!cfg)return note?<p role="alert">{note}</p>:null
 const r=rates.map(read), n=read(target)
 const valid=r.every(x=>x>=0&&x<=5000)
 const amount=valid&&n>0?gross(n,r):0
 async function publish(){
   if(!cfg||busy||!valid||!supabase||!window.confirm('Publicar as tarifas e recalcular os preços de venda e de referência de todo o catálogo? Os valores líquidos atuais serão preservados como base. Pedidos anteriores não mudam.'))return
   lock(true)
   try{
     const {data,error}=await supabase.rpc('sf_checkout_rates',{expected:cfg.revision,proposed:r})
     if(error||!data){msg('Confira as tarifas e atualize a página antes de tentar de novo.');return}
     show(data)
     msg('Tarifas publicadas. Produtos com preço atualizado '+data.changed+'.')
     await reload?.()
   }catch{msg('Atualize a página para conferir os valores publicados.')}finally{lock(false)}
 }
 return <div className="form-stack">
 <strong>{apply?'Calcular preço com taxas':'Taxas do checkout'}</strong>
 {!apply&&<><small>Informe as taxas da conta para recebimento na hora. O preço padrão cobre a maior taxa percentual ou o custo fixo do boleto. Juros de parcelamento são do comprador. Estes campos não alteram o contrato do Mercado Pago.</small>
 <div className="form-grid-2">{labels.map((label,i)=><label key={label}>{label} {i===7?'(R$)':'(%)'}
 <input inputMode="decimal" disabled={busy} value={rates[i]} onChange={e=>edit(rates.map((x,j)=>j===i?e.target.value:x))}/></label>)}</div>
 {!valid&&<small role="alert">Use de 0 a 50, com até duas casas decimais.</small>}</>}
 <label>Líquido desejado por unidade (R$)<input inputMode="decimal" placeholder="Ex.: 69,00" value={target} onChange={e=>input(e.target.value)}/></label>
 {amount>0&&<><strong>Preço padrão {brl(amount/100)}</strong>
 <small>Valores líquidos estimados após processamento, antes do custo do produto.</small>
 {!apply&&<div className="checkout-summary">{labels.map((label,i)=><div key={label}>{label}<b>{brl((amount-(i===7?r[i]:Math.round(amount*r[i]/10000)))/100)}</b></div>)}</div>}</>}
 {apply?<button type="button" className="btn btn-soft" disabled={!amount} onClick={()=>apply((amount/100).toFixed(2))}>Usar preço calculado</button>:<>
 <small>A simulação não altera produtos. Ao publicar novas taxas, o sistema recalcula o catálogo inteiro, inclusive promoções, a partir do líquido anterior. A conciliação usa as taxas reais.</small>
 <button type="button" className="btn btn-soft" disabled={busy||!valid||r.every((v,i)=>v===cfg.rates[i])} onClick={publish}>Publicar taxas e recalcular catálogo</button>
 <small role="status">{note}</small></>}
 </div>
}
