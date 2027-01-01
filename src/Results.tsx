import {useState,useEffect} from 'react'
import {supabase} from './supabase'
import {brl} from './types'
export type Results={freight:number;transport:number;packing:number;today:number;sold:number;count:number;cost:number;fees:number;retained:number;expenses:number;refunds:number;expected:number;balance:number;unmatched:boolean;mismatch:string[];ranking:[string,number][];income:number;outcome:number;allIn:number;allOut:number;chart:Record<string,[number,number]>}
export async function results(first_day:string,last_day:string):Promise<Results>{
 const {data,error}=await supabase!.rpc('sf_results',{first_day,last_day})
 if(error||!data)throw Error('Não foi possível conferir os indicadores.')
 return data
}
export function Period({revision}:{revision:unknown}){
 const day=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
 const [from,F]=useState(day.slice(0,8)+'01'),[to,T]=useState(day),[r,R]=useState<Results>(),[failed,E]=useState(false)
 useEffect(()=>{let active=true;R(undefined);E(false)
 if(from&&to&&from<=to)results(from,to).then(v=>{if(active)R(v)}).catch(()=>{if(active)E(true)})
 return()=>{active=false}},[from,to,revision])
 const net=Number(r?.sold||0)-Number(r?.refunds||0)-Number(r?.fees||0)
 return <section className="panel sf-summary"><h3>Conferir resultados</h3>
 <div className="form-grid-2"><label>De <input type="date" value={from} max={to} onChange={e=>F(e.target.value)}/></label><label>Até <input type="date" value={to} min={from} onChange={e=>T(e.target.value)}/></label></div>
 {!from||!to||from>to?'Confira as datas.':!r?(failed?'Falha ao conferir indicadores. Atualize a página.':'Conferindo…'):<>
 <p>Vendas de hoje · {brl(r.today)}</p><p>Vendido · {brl(r.sold)} | Lucro bruto · {brl(r.sold-r.cost)}</p>
 <p>Produtos e demais vendas {brl(Number(r.sold)-Number(r.freight||0))} · Frete cobrado {brl(r.freight||0)}</p>
 <p>Despesas já incluídas · Transporte {brl(r.transport||0)} · Embalagens {brl(r.packing||0)}</p>
 <p>Estornos parciais · {brl(r.refunds)} | Taxas e antecipações · {brl(Number(r.fees)+Number(r.retained))}</p>
 <p>Vendas líquidas · {brl(net)} | {r.unmatched?'Resultado provisório':'Lucro após custos registrados'} · {brl(net-r.cost-r.expenses-r.retained)}</p>
 <p>Repasses futuros previstos · {brl(r.expected)} | Movimento líquido de caixa · {brl(r.balance)}</p>
 <small>Exclui testes marcados e cancelamentos de teste. Fretes e tributos não registrados ficam de fora. O movimento inclui valores ainda não liberados.</small>
 <h4>Mais vendidos</h4>{r.ranking?.map(([name,n])=><p key={name}>{name} · {n} un.</p>)}
 <p>{r.mismatch?.length?'Conferir vendas com diferença entre total, recebimentos e saldo: '+r.mismatch.join(', '):'Sem diferenças nas vendas do período.'}</p></>}
 </section>
}
