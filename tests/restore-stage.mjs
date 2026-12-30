import {spawn,execFileSync} from 'node:child_process'
import {rmSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
const deps=resolve(process.env.SF_LAB||'../lab')
const {Client}=createRequire(join(deps,'package.json'))('pg')
const bin=join(deps,'node_modules/@embedded-postgres/windows-x64/native/bin')
const root=mkdtempSync(join(tmpdir(),'sfpg-')),data=join(root,'data'),password=randomUUID(),port=52000+Math.floor(Math.random()*9000)
const run=(name,...args)=>execFileSync(join(bin,name+'.exe'),args,{windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']})
writeFileSync(join(root,'pw'),password,{mode:0o600})
const clients=[]
let started=false
try{
 run('initdb','-U','postgres','-A','scram-sha-256','--pwfile='+join(root,'pw'),'-D',data,'--locale=C','-E','UTF8')
 started=spawn(join(bin,'postgres.exe'),['-D',data,'-h','127.0.0.1','-p',String(port)],{windowsHide:true,stdio:['ignore','ignore','pipe']})
 let logs=''
 started.stderr.on('data',b=>logs+=b)
 for(let i=0;i<100&&!logs.includes('ready to accept connections')&&started.exitCode===null;i++)await new Promise(r=>setTimeout(r,100))
 if(started.exitCode!==null)throw Error(logs.slice(-400))
 for(let i=0;i<4;i++){const c=new Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',password});await c.connect();clients.push(c)}
 const q=(s,args)=>clients[0].query(s,args)
 await q(`create role anon;create role authenticated;create role service_role;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text);`)
 const dir='supabase/migrations',files=readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()
 const migrate=f=>q(readFileSync(join(dir,f),'utf8').replace('create extension if not exists pgcrypto;',''))

 const source=resolve(process.argv[2])
 const backup=JSON.parse(readFileSync(join(source,'banco/snapshot.json'),'utf8'))
 for(const f of files)if(f<=backup.schema)await migrate(f)
 const names=["categories","products","customers","sales","sale_items","receivables","cash_entries","stock_movements","shopper_profiles","admin_users","online_orders","online_order_items","store_settings"]
 if(backup.mp_settlements)names.push('mp_settlements')
 await q("begin;set local timezone='UTC'")
 for(const id of backup.identities)await q('insert into auth.users(id) values ($1)',[id])
 for(const name of names){
   const key=name==='admin_users'||name==='shopper_profiles'?'user_id':'id'
   await q('alter table public.'+name+' disable trigger user')
   const seeded=(await q('select count(*)::int n from public.'+name)).rows[0].n
   if(seeded)await q('delete from public.'+name)
   const cols=(await q("select string_agg(quote_ident(attname),',' order by attnum) names from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped and attgenerated=''",['public.'+name])).rows[0].names
   await q('insert into public.'+name+'('+cols+') select '+cols+' from jsonb_populate_recordset(null::public.'+name+',$1::jsonb)',[JSON.stringify(backup[name])])
   await q('alter table public.'+name+' enable trigger user')
   const rows=(await q('select to_jsonb(t) v from public.'+name+' t')).rows.map(r=>r.v)
   const sort=(a,b)=>String(a[key]).localeCompare(String(b[key]))
   rows.sort(sort);backup[name].sort(sort)
   for(const [i,row] of rows.entries())for(const k in row)if(JSON.stringify(row[k])!==JSON.stringify(backup[name][i]?.[k]))console.log('diferença',name,k)
   assert.deepEqual(rows,backup[name],name+' divergente')
   console.log('OK',name,rows.length)
 }
 if(process.argv.includes('--rehearse')){
   const compare=async()=>{
    for(const name of names){
     const columns=(await q("select string_agg(quote_ident(attname),',' order by attnum) names from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped",['baseline_'+name])).rows[0].names
     const diff=await q('select count(*)::int n from ((select '+columns+' from public.'+name+' except all select * from baseline_'+name+') union all (select * from baseline_'+name+' except all select '+columns+' from public.'+name+')) d')
     assert.equal(diff.rows[0].n,0,name+' alterada')
    }
   }
   for(const name of names)await q('create temp table baseline_'+name+' as select * from public.'+name)
   await q('savepoint prior')
   const upgrade=async()=>{
    for(const file of files)if(file>backup.schema)await migrate(file)
    await q(readFileSync('scripts/production-orders-after-approval.sql','utf8'))
    await compare()
   }
   await upgrade();await q('rollback to prior');await compare();await upgrade()
   console.log('OK migração, reversão e reaplicação. Todas as colunas anteriores preservadas')
 }
 await q('rollback')
 console.log('OK PostgreSQL isolado, dados conferidos e transação encerrada')
}catch(e){console.error(e.code||'erro',e.message.split('\n')[0].slice(0,85));process.exitCode=1}
finally{for(const c of clients)await c.end();if(started&&started.exitCode===null){started.kill();await new Promise(r=>started.once('exit',r))}if(root.startsWith(join(tmpdir(),'sfpg-')))rmSync(root,{recursive:true,force:true,maxRetries:3})}
