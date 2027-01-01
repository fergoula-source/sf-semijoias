import {useState,useEffect} from 'react'
import {supabase} from './supabase'
import {brl} from './types'
export type Choice={service:string,label:string,charge:number,direct:number,days:number,rev:number,subsidy:number}
export type Address={postal_code:string;address:string;district:string;city:string;state_abbr:string}
export type Delivery=Choice & {to:Address,key:string}
export async function ship(op:string,body:object={}){
 if(!supabase)throw Error()
 const {data,error}=await supabase.functions.invoke('shipping',{body:{op,...body}})
 if(error||!data)throw Error()
 return data
}
export function Freight({items,choice,onPick,phone}:{items:{id:string,qty:number}[],choice?:Delivery,onPick?:(v?:Delivery)=>void,phone:string}){
 const [zip,Z]=useState(choice?.to.postal_code||''),[waiting,W]=useState(false),[error,E]=useState(false)
 const [result,R]=useState<{to:Address,options:Choice[]}>()
 const key=JSON.stringify(items)
 useEffect(()=>{R(undefined);E(false)},[key])
 async function quote(){
 W(true);R(undefined);E(false);onPick?.()
 try{const r=await ship('quote',{zip,items});R(r);E(!r.options.length)}
 catch{E(true)}finally{W(false)}
 }
 const current=choice?.key===key?choice:undefined
 return <div className="form-stack sf-delivery">
 <strong>Entrega e retirada</strong>
 <div style={{display:'flex',gap:8}}><input inputMode="numeric" aria-label="CEP de destino" placeholder="Seu CEP" disabled={waiting} value={zip} style={{minWidth:0}} onChange={e=>{Z(e.target.value.replace(/\D/g,'').slice(0,8));R(undefined);E(false);onPick?.()}}/>
 <button type="button" className="btn btn-soft" disabled={waiting||zip.length!==8} onClick={quote}>{waiting?'Calculando…':'Calcular'}</button></div>
 {result&&<small>{result.to.address} {result.to.city} / {result.to.state_abbr}</small>}
 {onPick?<button type="button" className={'btn '+(!current?'btn-primary':'btn-outline')} aria-pressed={!current} onClick={()=>onPick()}>Retirada presencial grátis</button>:<small>Retirada presencial grátis</small>}
 {(result?.options??(current?[current]:[])).map(o=><div key={o.service}>
 <button type="button" className={'btn wide '+(current?.service===o.service?'btn-primary':'btn-outline')} style={{whiteSpace:'normal',height:'auto',padding:12}} disabled={!onPick} onClick={()=>onPick?.({...o,key,to:(result?.to??current!.to)})}>
 {o.label} · {o.charge?brl(o.charge):'Grátis'} · {o.days?o.days+' dia(s) úteis':'Hoje'}</button>
 <small>WhatsApp {brl(o.direct)}{o.subsidy>0?' · Subsídio '+brl(o.subsidy):''}</small></div>)}
 {(result?.options.length||current)?<small>Prazo após postagem ou saída para entrega. O frete online já considera o processamento.</small>:null}
 {error&&<small role="status">Sem cotação para este CEP. Confira os números, retire grátis ou <a href={'https://wa.me/'+phone.replace(/\D/g,'')} target="_blank" rel="noreferrer">consulte pelo WhatsApp</a>.</small>}
 </div>
}
export function MyTracking({row}:{row?:{service:string,state:string,tracking:string}}){
 return row?<div>{row.service} · {row.state}{row.tracking&&<p>Rastreio <strong>{row.tracking}</strong> · <a href="https://rastreamento.correios.com.br/app/index.php" target="_blank" rel="noreferrer">Correios</a></p>}</div>:null
}
