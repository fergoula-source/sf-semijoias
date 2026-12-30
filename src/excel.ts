import type {DB,Product} from './types'
export const headings=['Nome','Codigo','Categoria','Custo','Venda','Estoque','EstoqueMinimo','Fornecedor','Variacao','PrecoOriginal','Descricao']
export async function download(name:string,rows:Record<string,unknown>[],keys=Object.keys(rows[0]||{})){
 const {default:write}=await import('write-excel-file/browser')
 const body=rows.map(row=>keys.map(k=>typeof row[k]==='number'?Number(row[k]):String(row[k]??'')))
 await write([keys.map(value=>({value,fontWeight:'bold' as const,backgroundColor:'#CCEFEC'})),...body],{columns:keys.map(()=>({width:22}))}).toFile(name.replace('.csv','.xlsx'))
}
export function validate(rows:unknown[][],db:DB){
 if(!rows.length||rows.length>1001||rows.length===1)throw Error('Preencha de 1 a 1.000 produtos no modelo.')
 const columns=rows[0].map(v=>String(v).trim())
 if(headings.some(h=>!columns.includes(h))||new Set(columns).size!==columns.length)throw Error('Use os títulos do modelo do Excel.')
 const seen=new Set(db.products.flatMap(p=>identities(p)))
 return rows.slice(1).map((r,i)=>{
  function fail(msg:string):never{throw Error('Linha '+(i+2)+' — '+msg)}
  const get=(k:string)=>String(r[columns.indexOf(k)]??'').trim()
  const number=(k:string,integer=false)=>{
   const v=get(k).replace(',','.')
   if(!(integer?/^\d+$/:/^\d+(\.\d{1,2})?$/).test(v)||Number(v)>999999999)fail('Confira '+k)
   return Number(v)
  }
  const category=db.categories.find(c=>c.name.toLowerCase()===get('Categoria').toLowerCase())
  if(!category&&get('Categoria'))fail('Cadastre a categoria primeiro.')
  const item={name:get('Nome'),sku:get('Codigo')||null,category_id:category?.id??null,cost_price:number('Custo'),sale_price:number('Venda'),stock:number('Estoque',true),min_stock:number('EstoqueMinimo',true),supplier:get('Fornecedor')||null,description:get('Descricao')||null,variant:get('Variacao')||null,regular_price:get('PrecoOriginal')?number('PrecoOriginal'):null,active:false,photo_urls:[]}
  if(item.name.length<2||item.name.length>160||!item.sale_price||(item.regular_price!==null&&item.regular_price<=item.sale_price))fail('Confira nome e preços.')
  for(const key of identities(item)){if(seen.has(key))fail('Código ou produto com a mesma variação já cadastrado.');seen.add(key)}
  return item
 })
}
export function identities(p:Pick<Product,'name'|'sku'|'variant'>){
 return ['nome:'+p.name.trim()+'|'+(p.variant||'').trim(),...(p.sku?['sku:'+p.sku.trim()]:[])].map(v=>v.toLowerCase())
}
export async function preview(file:File,db:DB){
 if(!/\.xlsx$/i.test(file.name)||file.size>2000000)throw Error('Use uma planilha .xlsx de até 2 MB.')
 const {readSheet}=await import('read-excel-file/browser')
 return validate(await readSheet(file),db)
}
