'use strict';
const {execFile}=require('child_process');
const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding
[Console]::InputEncoding=New-Object System.Text.UTF8Encoding
$c=New-Object System.Data.SqlClient.SqlConnection
$c.ConnectionString='Server=.\SQLEXPRESS;Database=RelaxCapsConnectedDB;Integrated Security=True;Encrypt=True;TrustServerCertificate=True;Connect Timeout=10'
try {
 $inputData=[Console]::In.ReadToEnd() | ConvertFrom-Json
 $c.Open()
 $cmd=$c.CreateCommand()
 $cmd.CommandText=$inputData.query
 foreach($param in $inputData.params) {
  $type=[Enum]::Parse([System.Data.SqlDbType],[string]$param.type)
  $sp=$cmd.Parameters.Add($param.name,$type)
  if($type -eq [System.Data.SqlDbType]::Decimal) {$sp.Precision=12; $sp.Scale=4}
  $sp.Value=if($null -eq $param.value) {[DBNull]::Value} else {$param.value}
 }
 $reader=$cmd.ExecuteReader()
 $rows=@(while($reader.Read()) {
  $row=@{}
  for($i=0;$i -lt $reader.FieldCount;$i++) {
   $value=$reader.GetValue($i)
   if($value -is [DBNull]) {$value=$null}
   $row[$reader.GetName($i)]=$value
  }
  $row
 })
 $reader.Close()
 ConvertTo-Json -InputObject $rows -Depth 5 -Compress
} catch {
 [Console]::Error.WriteLine($_.Exception.Message)
 exit 1
} finally {$c.Dispose()}
`;
const encoded=Buffer.from(script,'utf16le').toString('base64');
function query(query,params=[]) {
 return new Promise((resolve,reject)=>{
  const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',encoded],
   {encoding:'utf8',timeout:25000,maxBuffer:4*1024*1024},(err,out,stderr)=>{
    if(err) return reject(new Error(stderr || err.message));
    try {resolve(JSON.parse(out.trim()));} catch(e) {reject(e);}
   });
  child.stdin.on('error',()=>{});
  child.stdin.end(JSON.stringify({query,params}));
 });
}
const param=(name,type,value)=>({name,type,value});

module.exports={query,param};
