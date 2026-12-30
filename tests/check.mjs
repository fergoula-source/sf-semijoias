import assert from 'node:assert/strict'
import {readPages,selectProducts} from '../src/catalog.ts'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
for(const n of [300,500,1000]){
 const items=Array.from({length:n},(_,i)=>({id:i,name:'Pérola',category_id:String(i%2),sale_price:i}))
 const result=await readPages(async(a,b)=>({data:items.slice(a,b+1)}))
 assert.deepEqual(result.data,items)
 const filtered=selectProducts(result.data,'perola','1','high')
 assert.equal(filtered.length,n/2)
 assert.equal(filtered[0].id,n-1)
 console.log('OK catálogo',n)
}
await assert.rejects(readPages(async()=>({error:Error('offline')})),/offline/)
console.log('OK falha de rede')
const code=readFileSync('src/supabase.ts','utf8').replace(/^import .*$/m,'').replaceAll('import.meta.env','env').replaceAll('export const','const').replace('finish:()=>void','finish').replace('Promise<void>','Promise')+'\nrecovery'
for(const mode of ['normal','expired','query','changed','invalid','valid','proof','used']){
 const session={access_token:'abc',user:{id:'1'}}
 let cb
 const auth={async verifyOtp({type,token_hash}){assert.equal(type,'recovery');assert.equal(token_hash,'sample');return mode==='proof'?{data:{session}}:{data:{},error:true}},onAuthStateChange(fn){cb=fn},async initialize(){if(['changed','invalid','valid'].includes(mode))setTimeout(()=>cb('PASSWORD_RECOVERY',session),5)},async getSession(){return {data:{session}}},async getUser(){return {data:{user:session.user},error:mode==='invalid'}}}
 const hash=['proof','used'].includes(mode)?'#recovery_hash=sample':mode==='expired'?'#error_code=otp_expired':['normal','query'].includes(mode)?'':'#type=recovery&access_token=abc'
 const r=runInNewContext(code,{location:{hash,search:mode==='query'?'?admin-recovery=1':''},URLSearchParams,setTimeout,history:{replaceState(){}},env:{VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'test'},createClient:()=>({auth})})
 await r.ready
 if(mode==='changed')cb('SIGNED_OUT',null)
 if(['valid','proof'].includes(mode))await r.validate()
 else await assert.rejects(r.validate())
 assert.equal(r.invalid,['expired','query','used'].includes(mode))
 console.log('OK recuperação',mode)
}
