// O diretório de entrada contém a exportação SQL e a cópia local do Storage.
import {mkdir,readdir,readFile,writeFile,copyFile,realpath,lstat} from 'node:fs/promises'
import {createReadStream,constants} from 'node:fs'
import {join,resolve,relative,isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
async function inventory(root,dir=root){
 const rows=[]
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name)
  if(entry.isDirectory()){rows.push(...await inventory(root,path));continue}
  if(!entry.isFile())throw Error('Remova links e atalhos da origem.')
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path))hash.update(chunk)
  rows.push([relative(root,path).split('\\').join('/'),hash.digest('hex')])
 }
 return rows.sort(([a],[b])=>a<b?-1:a>b?1:0)
}
export async function transfer(mode,source,target){
 if(!['backup','restore'].includes(mode)||!source||!target)throw Error('Use backup ou restore, origem e destino novo.')
 const root=await realpath(source)
 const input=mode==='backup'?root:join(root,'dados')
 if((await lstat(input)).isSymbolicLink())throw Error('Origem inválida')
 const destination=resolve(target)
 const diff=relative(root,destination)
 if(!isAbsolute(diff)&&!/^\.\.([\\/]|$)/.test(diff))throw Error('Escolha outro destino.')
 const rows=await inventory(input)
 if(!rows.some(([p])=>p.startsWith('fotos/'))||!rows.some(([p])=>p.startsWith('banco/')))throw Error('Inclua as pastas banco e fotos com conteúdo.')
 const manifest=JSON.stringify(rows)
 if(mode==='restore'&&manifest!==await readFile(join(root,'manifest.json'),'utf8'))throw Error('Falha de integridade')
 await mkdir(destination)
 const output=mode==='backup'?join(destination,'dados'):destination
 for(const [path] of rows){
  const file=join(output,path)
  await mkdir(resolve(file,'..'),{recursive:true})
  await copyFile(join(input,path),file,constants.COPYFILE_EXCL)
 }
 if(JSON.stringify(await inventory(output))!==manifest)throw Error('Falha na conferência da cópia')
 if(mode==='backup')await writeFile(join(destination,'manifest.json'),manifest,{flag:'wx'})
 return rows.length
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(await transfer(...process.argv.slice(2)),'arquivos verificados')
