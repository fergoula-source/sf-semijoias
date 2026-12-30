import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,dirname,sep} from 'node:path'
const root=resolve(process.argv[2])
const files=JSON.parse(readFileSync(resolve(root,'banco/snapshot.json'),'utf8')).objects
for(const name of files){
 const dst=resolve(root,'fotos',name)
 if(!dst.startsWith(resolve(root,'fotos')+sep)||name.split('/').some(x=>!x||x==='.'||x==='..'||/[:\\]/.test(x)))throw Error('Caminho inválido')
 const url='https://lydxjkgnlvqmezjhzxhl.supabase.co/storage/v1/object/public/product-images/'+name.split('/').map(encodeURIComponent).join('/')
 const r=await fetch(url,{redirect:'error'})
 if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Error('Foto inválida')
 const bytes=Buffer.from(await r.arrayBuffer())
 if(!bytes.length)throw Error('Foto vazia')
 mkdirSync(dirname(dst),{recursive:true})
 writeFileSync(dst,bytes,{flag:'wx'})
}
console.log('OK fotos',files.length)
