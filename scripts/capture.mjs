// Exportação somente leitura. Usa PGSERVICE e pgpass locais. Não aceita hosts de produção.
import {createClient} from '@supabase/supabase-js'
import {mkdir,writeFile,mkdtemp} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {transfer} from './backup.mjs'
const [target]=process.argv.slice(2)
const {SF_STORAGE_URL:url,SF_BACKUP_KEY:key,PGSERVICE:service,SF_STAGE_REF:ref}=process.env
if(!target||!service||!key||!ref||!/^[a-z0-9]{20}$/.test(ref)||ref==='lydxjkgnlvqmezjhzxhl'||url!=='https://'+ref+'.supabase.co')throw Error('Configure apenas o projeto de homologação e um serviço PostgreSQL de leitura.')
const pg=(program,args)=>execFileSync(program,args,{windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,PGOPTIONS:'-c default_transaction_read_only=on'}})
if(pg('psql',['-XAtw','-c','select current_setting(\'app.sf_stage_ref\',true)']).trim()!==ref)throw Error('Identidade da base de homologação não confirmada')
const root=await mkdtemp(resolve(target)+'-origem-')
await mkdir(join(root,'banco'))
pg('pg_dump',['-w','-Fc','--no-owner','-f',join(root,'banco','base.dump')])
pg('pg_restore',['--list',join(root,'banco','base.dump')])
const bucket=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}).storage.from('product-images')
async function copy(prefix=''){
 for(let offset=0;;offset+=100){
  const {data,error}=await bucket.list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}})
  if(error)throw Error('Falha ao listar o bucket')
  for(const x of data){
   if(!x.name||/[\\/:]/.test(x.name)||['.','..'].includes(x.name))throw Error('Caminho inválido')
   const path=prefix?prefix+'/'+x.name:x.name
   if(!x.id){await copy(path);continue}
   const file=await bucket.download(path)
   if(file.error||!file.data||file.data.size!==Number(x.metadata.size))throw Error('Download incompleto')
   await mkdir(join(root,'fotos',prefix),{recursive:true})
   await writeFile(join(root,'fotos',path),Buffer.from(await file.data.arrayBuffer()),{flag:'wx'})
  }
  if(data.length<100)break
 }
}
await copy()
console.log(await transfer('backup',root,target),'arquivos conferidos. Proteja também a pasta de origem.')
