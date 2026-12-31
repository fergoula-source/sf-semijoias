import {useEffect,useState} from 'react'
import {supabase} from './supabase'
import {brl,shortDate,type DB} from './types'
import {useRows} from './Pages'
const groups={products:'Produtos',customers:'Clientes',sales:'Vendas de balcão',cash_entries:'Lançamentos avulsos'}
type Group=keyof typeof groups
type Preview={proof:string,rows:{id:string,title:string,effect:string,stock?:number,amount?:number,details:{parcelas?:number,caixa?:number,itens?:{nome:string,qtde:number,custo:number}[]}}[]}
export default function Manage({db,reload}:{db:DB,reload:()=>Promise<void>}){
 const [delta,D]=useState('')
 const [group,G]=useState<Group>('products'),[ids,I]=useState<string[]>([]),[flags,F]=useState<string[]>([]),[mode,M]=useState('mark'),[why,W]=useState(''),[preview,P]=useState<Preview|null>(null),[busy,B]=useState(false),[msg,T]=useState(''),[confirm,C]=useState('')
 async function load(){const r=await supabase?.rpc('sf_marks');if(r?.error)T('Falha ao buscar marcações. Atualize antes de continuar.');else F(r?.data||[])}
 useEffect(()=>{void load()},[])
 function reset(){P(null);C('');T('')}
 const items=db[group].flatMap(x=>{
  let title=''
  if('name'in x)title=x.name+('stock'in x?' · '+x.stock+' un. · '+(x.sku||''):' · '+(x.phone||''))
  else if('origin'in x){if(x.origin!=='balcao'||x.status==='cancelada')return [];title=shortDate(x.created_at)+' · '+brl(x.total)+' · '+(db.customers.find(c=>c.id===x.customer_id)?.name||'Balcão')}
  else{if(x.sale_id||x.receivable_id||['Estorno','Compra de estoque'].includes(x.category))return [];title=x.description+' · '+brl(x.amount)}
  return [{title,id:x.id,flag:flags.includes(x.id)?'Teste':'Sem marcação'}]
 })
 const list=useRows(items,'registros',x=>x.flag,x=>x.title+' '+x.id)
 async function run(){
  if(!supabase||busy)return
  B(true);T('')
  try{
   if(mode==='adjust'){
    const row=db.products.find(x=>x.id===ids[0]),n=Number(delta)
    if(!row||group!=='products'||ids.length!==1||!Number.isSafeInteger(n)||!n||row.stock+n<0)throw Error('Selecione um produto e informe uma variação inteira válida.')
    if(!preview){P({rows:[{id:row.id,title:row.name,effect:'Ajustar de '+row.stock+' para '+(row.stock+n)+' unidades',details:{}}],proof:String(row.stock)});return}
    const {error}=await supabase.rpc('adjust_inventory',{p_id:row.id,p_expected:Number(preview.proof),p_delta:n,p_reason:why})
    if(error)throw error
    I([]);W('');D('');reset();await reload();T('Ajuste registrado no histórico de estoque.');return
   }
   const {data,error}=await supabase.rpc('sf_manage',{entity_name:group,ids,mode_name:mode,reason_text:why,proof:preview?.proof||null})
   if(error)throw error
   if(!preview)P(data)
   else{I([]);W('');reset();await reload();await load();T('Operação registrada na auditoria.')}
  }catch(e){reset();T((e as Error).message+' Confira os registros antes de tentar novamente.')}
  finally{B(false)}
 }
 return <section className="panel sf-manage"><h2>Gerenciamento de dados</h2>
 <p>Marque apenas testes confirmados. Vendas de balcão são canceladas com estorno e reposição. Pedidos online e lançamentos vinculados ficam protegidos. Para corrigir o saldo de uma peça, use o ajuste em Produtos & estoque.</p>
 <fieldset disabled={busy||!!preview}><label>Registros<select value={group} onChange={e=>{G(e.target.value as Group);M('mark');I([]);reset()}}>{Object.entries(groups).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {list.controls}<button className="simple-link" type="button" onClick={()=>I(list.rows.slice(0,50).map(x=>x.id))}>Selecionar página (até 50)</button> · <button className="simple-link" onClick={()=>I([])}>Limpar seleção</button>
 {list.rows.map(x=><label className="sf-record" key={x.id}><input type="checkbox" checked={ids.includes(x.id)} disabled={ids.length>=50&&!ids.includes(x.id)} onChange={e=>I(e.target.checked?[...ids,x.id]:ids.filter(id=>id!==x.id))}/><span>{x.title}<small>{x.flag} · {x.id.slice(0,8)}</small></span></label>)}
 <label>Ação<select value={mode} onChange={e=>M(e.target.value)}><option value="mark">Marcar como teste</option><option value="unmark">Remover marcação</option><option value="remove">Excluir testes ou cancelar vendas de teste</option>{group==='products'&&<option value="adjust">Corrigir estoque</option>}</select></label>
 {mode==='adjust'&&<label>Variação em unidades (exemplo +2 ou -1)<input type="number" step="1" value={delta} onChange={e=>D(e.target.value)}/></label>}
 <label>Motivo<input value={why} maxLength={200} onChange={e=>W(e.target.value)}/></label></fieldset>
 {!preview?<button className="btn btn-soft" disabled={busy||!ids.length||why.trim().length<4} onClick={run}>Ver prévia ({ids.length})</button>:<div><h3>Confira antes de confirmar</h3>{preview.rows.map(r=><div key={r.id}><strong>{r.title} · {r.id.slice(0,8)}</strong><p>{r.effect} {r.stock!=null&&' · Estoque '+r.stock} {r.amount!=null&&brl(r.amount)}</p>
 {r.details.parcelas!=null&&<p>{r.details.parcelas} parcela(s) · Estorno {brl(r.details.caixa)} · {r.details.itens?.map(i=>i.nome+' × '+i.qtde+' (custo '+brl(i.custo)+')').join(', ')}</p>}</div>)}
 <label>Digite CONFIRMAR<input autoComplete="off" value={confirm} onChange={e=>C(e.target.value)}/></label>
 <button disabled={busy} className="btn btn-soft" onClick={reset}>Voltar</button> <button className="btn btn-primary" disabled={confirm!=='CONFIRMAR'||busy} onClick={run}>Confirmar operação</button></div>}
 <p role="status">{msg}</p></section>
}
