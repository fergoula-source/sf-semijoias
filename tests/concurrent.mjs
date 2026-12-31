import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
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
writeFileSync(join(root,'pw'),password)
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
 const pending=files.splice(files.indexOf('20261229220112_orders_average.sql'))
 const migratePending=async()=>{for(const f of pending)await migrate(f)}
 for(const f of files)await migrate(f)
 const id=randomUUID()
 await q(`insert into auth.users(id) values ('${id}');insert into admin_users(user_id,must_change_password) values ('${id}',false);
 insert into products(id,name,stock,sale_price) values ('${id}','Teste',1,25);insert into customers(name) values ('Teste');`)
 const snapshot=async()=>{const result={};for(const {tablename:t} of (await q("select tablename from pg_tables where schemaname='public'")).rows)result[t]=(await q('select * from public.'+t)).rows;return result}
 const before=await snapshot()
 await q('begin');await migratePending();await q('rollback');assert.deepEqual(await snapshot(),before)
 await q('begin');await migratePending();await q('commit')
 const after=await snapshot()
 for(const row of after.products){
   assert.equal(row.last_purchase_cost,null)
   delete row.last_purchase_cost
   row.cost_price=Number(row.cost_price).toFixed(2)
 }
 assert.deepEqual(after.mp_settlements,[]);delete after.mp_settlements
 for(const row of after.store_settings){assert.deepEqual(row.home,{});assert.equal(Number(row.revision),0);delete row.home;delete row.revision}
 assert.deepEqual(after,before)
 console.log('OK PostgreSQL 17.12, rollback e aplicação preservaram registros em',Object.keys(before).length,'tabelas públicas')
 const key=randomUUID()
 const order=(c,valid)=>c.query("select prepare_checkout($1,$2,$3,$4,0) as result",[id,key,{name:'Teste',phone:'00',email:'test@example.invalid',mode:'retirada'},JSON.stringify([{product_id:id,quantity:1,unit_price:25,name_snapshot:valid?'Teste':null}])])
 await assert.rejects(order(clients[0],false),/name_snapshot/)
 assert.equal((await q('select * from online_orders')).rowCount,0)
 const replies=await Promise.all(clients.map(c=>order(c,true)))
 assert.equal(replies.filter(r=>r.rows[0].result.created).length,1)
 assert.equal((await q('select * from online_order_items')).rowCount,1)
 console.log('OK falha no item reverte pedido, quatro conexões criaram um pedido e um item')
 for(const c of clients)await c.query("set role authenticated;set test.uid='"+id+"'")
 const inserts=await Promise.allSettled(clients.map(c=>c.query("insert into products(name,sku) values ('Outra peça','ONE')")))
 assert.equal(inserts.filter(r=>r.status==='fulfilled').length,1)
 console.log('OK quatro cadastros concorrentes resultaram em um produto')
 const buy=(c,k)=>c.query("select post_operation($1,'register_purchase',$2)",[k,{p_product_id:id,p_quantity:1,p_unit_cost:1,p_paid:true}])
 await Promise.all(clients.map(c=>buy(c,key)))
 assert.equal((await q('select stock from products where sku is null')).rows[0].stock,2)
 const sales=await Promise.allSettled(clients.map(c=>c.query("select register_sale(null,$1,0,50,1,'Pix')",[JSON.stringify([{id,qty:2}])])))
 assert.equal(sales.filter(r=>r.status==='fulfilled').length,1)
 assert.equal((await q('select stock from products where sku is null')).rows[0].stock,0)
 assert.equal((await q('select * from cash_entries')).rowCount,2)
 console.log('OK quatro conexões, uma compra, uma venda, saldo zero e dois lançamentos')
 for(const c of clients)await c.query('reset role')
 await q("update products set stock=2 where sku is null;update online_orders set preference_state='review'")
 const notify=(c,refund=0,state='approved')=>c.query("select settle_sf_order((select id from online_orders),'ORDTST456',$1,25,$2,'1234',case when $2::numeric=25 then 0 else 1 end,0,3,now(),now())",[state,refund])
 await Promise.all(clients.map(c=>notify(c)))
 assert.equal((await q("select stock from products where sku is null")).rows[0].stock,1)
 assert.equal((await q("select * from sales where origin='online'")).rowCount,1)
 await assert.rejects(q("select apply_sf_order((select id from online_orders),'ORDTST999','approved',25,0)"),/divergente/)
 await Promise.all(clients.map(c=>notify(c,5)))
 await Promise.all(clients.map(c=>notify(c,25,'refunded')))
 assert.equal((await q("select sum(amount)::int as total from cash_entries where description='Mercado Pago ORDTST456'")).rows[0].total,25)
 console.log('OK recuperação de Order, notificações simultâneas, uma baixa, recusa de segunda Order e estornos sem duplicação')
 assert.equal((await q("select net::int n from mp_settlements")).rows[0].n,0)
 assert.equal((await q("select installments from sales where origin='online'")).rows[0].installments,3)
 const more=await q("select prepare_checkout($1,$2,$3,$4,0) as result",[id,randomUUID(),{name:'Teste',phone:'00',email:'test@example.invalid',mode:'retirada'},JSON.stringify([{product_id:id,quantity:1,unit_price:25,name_snapshot:'Teste'}])])
 const oid=more.rows[0].result.id
 await q('update products set stock=0')
 const pay=(c,s)=>c.query("select settle_sf_order($1,'ORDTST777',$2,25,0,'9876',0,0,1,null,now())",[oid,s])
 await Promise.all(clients.map(c=>pay(c,'approved')))
 assert.equal((await q('select status from online_orders where id=$1',[oid])).rows[0].status,'revisao_estoque')
 assert.equal((await q("select * from sales where origin='online'")).rowCount,1)
 await Promise.all(clients.map(c=>pay(c,'refunded')))
 assert.equal((await q("select * from cash_entries where category='MP pendente'")).rowCount,2)
 console.log('OK parcelas, taxas, falta de estoque sem venda e reversão do recebimento pendente')
}catch(e){console.error(e.stderr?.toString().slice(-350)||e.message);process.exitCode=1}
finally{for(const c of clients)await c.end();if(started&&started.exitCode===null)started.kill()}
