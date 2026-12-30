// Ensaio de publicação local. Sem acesso a DNS, APIs ou credenciais.
import {readFileSync,writeFileSync,renameSync,readdirSync,mkdirSync,cpSync,existsSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {join} from 'node:path'
const root='.sf-releases',state=join(root,'active.json')
const digest=dir=>{
 const h=createHash('sha256')
 for(const file of readdirSync(dir,{recursive:true,withFileTypes:true}).sort((a,b)=>(a.parentPath+a.name).localeCompare(b.parentPath+b.name))){
  if(file.isDirectory())continue
  if(!file.isFile())throw Error('Link não permitido')
  const bytes=readFileSync(join(file.parentPath,file.name))
  if(/\.map$|^\.env/.test(file.name)||/-----BEGIN [A-Z ]*PRIVATE KEY|sb_secret_[a-z0-9_-]{12,}|APP_USR-[a-z0-9_-]{12,}|service_role|[\w.+-]+@(gmail|outlook|hotmail)\.com\b/i.test(bytes.toString('latin1')))throw Error('Revisar arquivo '+file.name)
  h.update(file.parentPath.slice(dir.length)+'/'+file.name).update(bytes)
 }
 return h.digest('hex')
}
const mode=process.argv[2]
if(mode==='check'){console.log('Artefato conferido',digest('dist'));process.exit()}
mkdirSync(root,{recursive:true})
const current=existsSync(state)?JSON.parse(readFileSync(state)):null
let next
if(mode==='stage'){
 const id=randomUUID(),path=join(root,id)
 const hash=digest('dist')
 cpSync('dist',path,{recursive:true,errorOnExist:true,force:false})
 if(digest(path)!==hash)throw Error('Cópia divergente')
 next={id,hash}
}else if(mode==='rollback'&&current?.previous){
 next=current.previous
 if(!/^[a-f0-9-]{36}$/.test(next.id)||digest(join(root,next.id))!==next.hash)throw Error('Versão anterior não confere')
}else throw Error('Use stage ou rollback com uma versão anterior')
const temp=state+'.'+randomUUID()
writeFileSync(temp,JSON.stringify({active:next,previous:current?.active}),{flag:'wx'})
renameSync(temp,state)
console.log(mode,next.id,next.hash)
