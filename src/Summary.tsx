import {Period} from './Results'
import {supabase} from './supabase'
export function Summary({db}:{db:DB}){return supabase?<Period revision={db}/>:<LocalSummary db={db}/>}
import {useState} from 'react'
import {brl,type DB} from './types'
const day=(date:string)=>new Date(date).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
function LocalSummary({db}:{db:DB}){
 const today=day(new Date().toISOString())
 const [from,start]=useState(today.slice(0,8)+'01')
 const [to,end]=useState(today)
 const inside=(d:string)=>day(d)>=from&&day(d)<=to
 const sales=db.sales.filter(s=>s.status!=='cancelada')
 const included=new Set(sales.filter(s=>inside(s.created_at)).map(s=>s.id))
 const sold=sales.reduce((n,s)=>n+(included.has(s.id)?Number(s.total):0),0)
 const counts=new Map<string,number>()
 let cost=0
 for(const line of db.sale_items)if(included.has(line.sale_id)){
  cost+=line.quantity*Number(line.unit_cost)
  counts.set(line.name_snapshot,(counts.get(line.name_snapshot)||0)+line.quantity)
 }
 const cash=db.cash_entries.filter(e=>inside(e.occurred_at))
 const expenses=cash.filter(e=>e.kind==='saida'&&!e.sale_id&&!['Taxas MP','MP pendente'].includes(e.category)&&!/compra/i.test(e.category)).reduce((n,e)=>n+Number(e.amount),0)
 const balance=cash.reduce((n,e)=>n+(e.kind==='entrada'?1:-1)*Number(e.amount),0)
 const pending=new Map<string,number>(), received=new Map<string,number>()
 for(const r of db.receivables)if(r.status==='pendente')pending.set(r.sale_id,(pending.get(r.sale_id)||0)+Number(r.amount)-Number(r.paid_amount))
 for(const e of db.cash_entries)if(e.sale_id)received.set(e.sale_id,(received.get(e.sale_id)||0)+(e.kind==='entrada'?1:-1)*Number(e.amount))
 const mp=db.mp_settlements||[]
 const linked=new Map(mp.map(m=>[m.sale_id,m]))
 const settled=mp.filter(m=>m.sale_id&&included.has(m.sale_id))
 const fees=settled.reduce((a,m)=>a+Number(m.fee)+Number(m.advance),0)
 const retained=mp.filter(m=>!m.sale_id||!sales.some(s=>s.id===m.sale_id)).filter(m=>inside(m.changed_at)).reduce((a,m)=>a+Number(m.fee)+Number(m.advance),0)
 const refunds=settled.reduce((a,m)=>a+Number(m.refunded),0)
 const expected=mp.filter(m=>m.sale_id&&Number(m.net)>0&&m.release_at&&day(m.release_at)>today)
 const unmatched=sales.some(s=>included.has(s.id)&&s.origin==='online'&&!linked.has(s.id))
 const mismatch=sales.filter(s=>included.has(s.id)&&Math.abs(Number(linked.get(s.id)?.net??s.total)-(received.get(s.id)||0)-(pending.get(s.id)||0))>=0.005)
 return <section className="panel sf-summary"><h3>Conferir resultados</h3>
 <p>Vendas de hoje · {brl(sales.filter(s=>day(s.created_at)===today).reduce((n,s)=>n+Number(s.total),0))}</p>
 <div className="form-grid-2"><label>De <input type="date" value={from} max={to} onChange={e=>start(e.target.value)}/></label><label>Até <input type="date" value={to} min={from} onChange={e=>end(e.target.value)}/></label></div>
 {!from||!to||from>to?<p>Confira as datas.</p>:<>
 <p>Vendido · {brl(sold)} | Lucro bruto · {brl(sold-cost)}</p>
 <p>Estornos parciais · {brl(refunds)} | Taxas e antecipações · {brl(fees+retained)}</p>
 <p>Vendas líquidas · {brl(sold-refunds-fees)} | {unmatched?'Resultado provisório':'Lucro após custos registrados'} · {brl(sold-cost-expenses-fees-retained-refunds)}</p>
 <p>Repasses futuros previstos · {brl(expected.reduce((n,m)=>n+Number(m.net),0))} | Movimento líquido de caixa · {brl(balance)}</p>
 <small>Resultado por data de venda, atualizado pelos estornos. Fretes e tributos não registrados ficam de fora. O movimento inclui valores ainda não liberados.{unmatched?' Há vendas online sem conciliação de tarifas.':''}</small>
 <h4>Mais vendidos</h4>{[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,n])=><p key={name}>{name} · {n} un.</p>)}
 <p>{mismatch.length? 'Conferir vendas com diferença entre total, recebimentos e saldo: '+mismatch.map(s=>s.id.slice(0,8)).join(', '):'Sem diferenças nas vendas do período.'}</p></>}
 </section>
}
