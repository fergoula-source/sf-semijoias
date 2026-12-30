import type {CatalogProduct} from './types'
export async function readPages<T>(fetchPage:(start:number,end:number)=>PromiseLike<{data:T[]|null,error:unknown}>){
 const data:T[]=[]
 for(;;){
  const result=await fetchPage(data.length,data.length+249)
  if(result.error)throw result.error
  if(!result.data?.length)break
  data.push(...result.data)
  if(result.data.length<250)break
 }
 return {data,error:null}
}
const fold=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
export function selectProducts(items:CatalogProduct[],search:string,category:string,sort:string){
 const term=fold(search)
 const result=items.filter(p=>(category==='all'||p.category_id===category)&&fold([p.name,p.description,p.sku,p.variant].join(' ')).includes(term))
 if(sort==='name')result.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
 if(sort==='low'||sort==='high')result.sort((a,b)=>(Number(a.sale_price)-Number(b.sale_price))*(sort==='low'?1:-1))
 return result
}
