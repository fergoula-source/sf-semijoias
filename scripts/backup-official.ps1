# Executar em sessão privada com pg_dump/pg_restore da versão adequada e pgpass configurado.
param([Parameter(Mandatory)][string]$PrivateDirectory,[Parameter(Mandatory)][string]$KeyDirectory)
$ErrorActionPreference='Stop'
$ref='lydxjkgnlvqmezjhzxhl'
if($env:PGHOST -eq "db.$ref.supabase.co"){ $env:PGUSER='postgres' }
elseif($env:PGHOST -match '^[a-z0-9-]+\.pooler\.supabase\.com$'){ $env:PGUSER="postgres.$ref" }
else{throw 'Configure PGHOST para conexão direta ou Session pooler oficial.'}
if($env:PGSERVICE -or $env:PGHOSTADDR){throw 'Remova overrides de conexão'}
$env:PGPORT='5432'
$env:PGDATABASE='postgres'
$env:PGSSLMODE='verify-full'
$env:PGOPTIONS='-c default_transaction_read_only=on'
$repo=(Resolve-Path "$PSScriptRoot/..").Path
$out=(Resolve-Path -LiteralPath $PrivateDirectory).Path
$keys=(Resolve-Path -LiteralPath $KeyDirectory).Path
if($out.StartsWith($repo) -or $keys.StartsWith($repo) -or $out -eq $keys){throw 'Use dois destinos privados separados fora do repositório.'}
$base='SF-'+[guid]::NewGuid().ToString()
$file=Join-Path $out "$base.dump"
$key=Join-Path $keys "$base.key"
$check="$file.check"
Get-Command pg_dump,pg_restore,node | Out-Null
try {
 & pg_dump --no-password --format=custom --file=$file
 if($LASTEXITCODE -ne 0){throw 'Exportação incompleta'}
 $toc=& pg_restore --list $file
 if($LASTEXITCODE -ne 0){throw 'Arquivo ilegível'}
 foreach($t in 'auth users','auth identities','public products','public sales','storage objects','supabase_migrations schema_migrations'){
  if(!($toc -match "TABLE DATA $t ")){throw "Ausente $t"}
 }
 & node "$PSScriptRoot/protect-backup.mjs" seal $file "$file.aes" $key
 if($LASTEXITCODE -ne 0){throw 'Falha na proteção'}
 & node "$PSScriptRoot/protect-backup.mjs" open "$file.aes" $check $key
 if($LASTEXITCODE -ne 0 -or (Get-FileHash $file).Hash -ne (Get-FileHash $check).Hash){throw 'Falha de integridade'}
 & pg_restore --file=NUL $check
 if($LASTEXITCODE -ne 0){throw 'Falha lendo o dump'}
 (Get-FileHash "$file.aes").Hash | Set-Content -LiteralPath "$file.aes.sha256"
 Write-Output 'Dump conferido. Restaurar em projeto descartável e conferir também as fotos antes da implantação.'
}finally{
 foreach($p in $file,$check){if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p}}
}
