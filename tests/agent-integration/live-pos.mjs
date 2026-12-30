import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,createHmac} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
if(process.env.MERCHANTOS_ALLOW_DISPOSABLE_TESTS!=='true')throw Error('Explicit disposable-test authorization required.');
const root=process.cwd();
const dir=process.env.MERCHANTOS_TEST_DIR;
if(!dir||!path.isAbsolute(dir)||fs.existsSync(dir))throw Error('Provide a new absolute disposable test directory.');
if(!process.env.PG_BIN)throw Error('PG_BIN must identify the PostgreSQL bin directory.');
const pg=name=>path.join(process.env.PG_BIN,name+(process.platform==='win32'?'.exe':''));const dot=process.env.DOTNET_EXE||'dotnet';
fs.mkdirSync(dir,{recursive:false});const data=path.join(dir,'pgdata'),pwfile=path.join(dir,'pw'),pw=fs.existsSync(pwfile)?fs.readFileSync(pwfile,'utf8'):randomBytes(32).toString('hex');
const password=randomBytes(32).toString('hex'),secret=randomBytes(32);
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(b){let bits=0,v=0,out='';for(const x of b){v=(v<<8)|x;bits+=8;while(bits>=5){out+=alphabet[(v>>>(bits-5))&31];bits-=5;}}if(bits)out+=alphabet[(v<<(5-bits))&31];return out;}
const encoded=base32(secret);
function totp(){const c=Buffer.alloc(8);c.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',secret).update(c).digest();const o=h[19]&15;return ((h.readUInt32BE(o)&0x7fffffff)%1000000).toString().padStart(6,'0');}
const env={...process.env,ASPNETCORE_ENVIRONMENT:'Development',Security__AllowLoopbackHttp:'true',
 ConnectionStrings__MerchantDb:'Host=127.0.0.1;Port=15433;Database=merchantos;Username=merchant_test;Password='+pw,
 PGPASSWORD:pw,PGCLIENTENCODING:'UTF8',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
function cmd(exe,args,e=env){const r=spawnSync(exe,args,{env:e,encoding:'utf8',windowsHide:true,...(path.basename(exe).startsWith('pg_ctl')?{stdio:'ignore',timeout:30000}:{})});if(r.status!==0)throw Error(path.basename(exe)+' failed (exit '+r.status+')');}
const children=[];let pgStarted=false;
function start(exe,args,extra){const p=spawn(exe,args,{env:{...env,...extra},stdio:'ignore',windowsHide:true});children.push(p);}
async function wait(url){for(let i=0;i<100;i++){try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,300));}throw Error('Service not ready');}
try{
 fs.writeFileSync(pwfile,pw,{mode:0o600});
 if(!fs.existsSync(path.join(data,'PG_VERSION')))cmd(pg('initdb'),['-D',data,'-U','merchant_test','--auth=scram-sha-256','--pwfile='+pwfile,'--encoding=UTF8','--locale=C','--no-instructions']);
 const pgOptions='-h 127.0.0.1 -p 15433'+(process.platform==='linux'?' -c unix_socket_directories=':'');
 cmd(pg('pg_ctl'),['-D',data,'-l',path.join(dir,'postgres.log'),'-o',pgOptions,'start']);pgStarted=true;
 cmd(pg('createdb'),['-h','127.0.0.1','-p','15433','-U','merchant_test','merchantos']);
 const sql=['db/init/001_schema.sql','db/init/002_seed.sql',...fs.readdirSync('db/migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>'db/migrations/'+f)];
 for(const f of sql)cmd(pg('psql'),['-h','127.0.0.1','-p','15433','-U','merchant_test','-d','merchantos','-v','ON_ERROR_STOP=1','-f',f]);
 if(process.env.MERCHANTOS_VERIFY_STOREFRONT_TESTS==='true'){
  const check=spawnSync(dot,['test','services/merchant-api.Tests','-c','Release','--no-build'],{
   env:{...env,STOREFRONT_TEST_DB:env.ConnectionStrings__MerchantDb},encoding:'utf8',windowsHide:true});
  if(check.status!==0)throw Error('Isolated POS regression suite failed (exit '+check.status+')');
  const summary=check.stdout.split(/\r?\n/).find(line=>line.startsWith('Passed!'));
  console.log('Isolated POS regression:',summary??'passed');
 }
 const account={...env,Operations__AllowAccountCommand:'true',Account__Operation:'create',Account__Username:'local-review-admin',Account__Password:password,Account__Role:'Administrator'};
 const dll='services/merchant-api/bin/Release/net10.0/MerchantOS.Api.dll';
 cmd(dot,[dll,'--account'],account);
 const cashierPassword=randomBytes(32).toString('hex');
 cmd(dot,[dll,'--account'],{...account,Account__Username:'local-review-cashier',Account__Password:cashierPassword,Account__Role:'Cashier'}); const sf=path.join(dir,'mfa-secret'),cf=path.join(dir,'mfa-code'),rf=path.join(dir,'recovery');
 fs.writeFileSync(sf,encoded,{mode:0o600});fs.writeFileSync(cf,totp(),{mode:0o600});
 cmd(dot,[dll,'--account'],{...account,Account__Operation:'mfa-seed',Operations__AllowMfaEnrollment:'true',
 Account__MfaSecretFile:sf,Account__CodeFile:cf,Account__RecoveryFile:rf});
 start(dot,[dll],{ASPNETCORE_URLS:'http://127.0.0.1:15081'});await wait('http://127.0.0.1:15081/api/health/live');
 start(dot,['services/merchant-business-mcp/bin/Debug/net10.0/merchant-business-mcp.dll'],{ASPNETCORE_URLS:'http://127.0.0.1:15093',Pos__Url:'http://127.0.0.1:15081/'});
 await wait('http://127.0.0.1:15093/health/live');
 start(dot,['services/merchant-agent/bin/Debug/net10.0/merchant-agent.dll'],{ASPNETCORE_URLS:'http://127.0.0.1:5092',Pos__Url:'http://127.0.0.1:15081/',Mcp__Url:'http://127.0.0.1:15093/mcp'});
 await wait('http://127.0.0.1:5092/health/live');
 const cookies=new Map();
 async function request(base,route,body,header={}){
  if(route.startsWith('/api/auth/')){base='http://127.0.0.1:5092';route=route.replace('/api/auth/','/api/agent-auth/');}
  const res=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{
   cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...(body===undefined?{}:{'content-type':'application/json'}),...header},
   body:body===undefined?undefined:JSON.stringify(body)});
  for(const c of res.headers.getSetCookie()){const [pair]=c.split(';');const i=pair.indexOf('=');cookies.set(pair.slice(0,i),pair.slice(i+1));}
  return res;
 }
 const pos='http://127.0.0.1:15081',agent='http://127.0.0.1:5092';
 async function csrf(){return (await (await request(pos,'/api/auth/csrf')).json()).token;}
 let token=await csrf();
 let r=await request(pos,'/api/auth/login',{username:'local-review-admin',password},{'X-CSRF-TOKEN':token});
 if(r.status!==202)throw Error('Login status '+r.status);
 token=await csrf();
 // Enrollment consumed the current TOTP step. Wait for a fresh step.
 const waitMs=30000-Date.now()%30000+500;await new Promise(r=>setTimeout(r,waitMs));
 r=await request(pos,'/api/auth/mfa/complete',{code:totp()},{'X-CSRF-TOKEN':token});
 if(r.status!==200)throw Error('MFA status '+r.status);
 r=await request(agent,'/api/agent/session');if(r.status!==200)throw Error('Session status '+r.status);
 const adminCookies=new Map(cookies);cookies.clear();
 let cashierToken=await csrf();
 let sale=await request(pos,'/api/auth/login',{username:'local-review-cashier',password:cashierPassword},{'X-CSRF-TOKEN':cashierToken});
 if(sale.status!==200)throw Error('Cashier login failed');
 const denied=await request(agent,'/api/agent/session');if(denied.status!==401)throw Error('Cashier access was not denied');
 cashierToken=await csrf();
 sale=await request(pos,'/api/checkout',{items:[{productId:'p01',quantity:1}],discountPercent:0,paymentMethod:'card',
  cashTenderedHalalas:null,idempotencyKey:randomBytes(16).toString('hex'),cardScenario:'success'},{'X-CSRF-TOKEN':cashierToken});
 if(sale.status!==200)throw Error('Simulated checkout failed '+sale.status);
 const receipt=await sale.json();
 cookies.clear();for(const [k,v] of adminCookies)cookies.set(k,v);
 const anti=(await (await request(agent,'/api/agent/csrf')).json()).token;
 for(const q of ['sales this week','inventory low stock','investigate recent orders','review inventory replenishment policy']){
  r=await request(agent,'/api/agent/ask',{question:q},{'X-Agent-CSRF':anti});
  if(r.status!==200)throw Error('Agent status '+r.status);
  const result=await r.json();if(!result.evidence.length)throw Error('No evidence');
  if(q.startsWith('sales')&&result.evidence[0].data.summary.revenueHalalas!==receipt.payableHalalas)throw Error('Revenue mismatch');
  if(q.startsWith('investigate')&&!result.evidence.some(e=>e.tool==='get_order_details'&&e.data.id===receipt.id))throw Error('Receipt mismatch');
  if(q.includes('policy')&&!result.evidence.some(e=>e.tool==='search_retail_policies'&&e.data.sources.length))throw Error('Policy missing');
  console.log('Real POS + PostgreSQL + MFA + MCP:',q,'tools:',result.evidence.map(e=>e.tool).join(','));
 }
 const noCsrf=await request(agent,'/api/agent/ask',{question:'sales'});
 if(noCsrf.status!==400)throw Error('Agent CSRF boundary failed');
 const noPosCsrf=await request(pos,'/api/auth/logout',{});
 if(noPosCsrf.status!==400)throw Error('POS CSRF boundary failed');
 const stolen=new Map(cookies);token=await csrf();r=await request(pos,'/api/auth/logout',{}, {'X-CSRF-TOKEN':token});
 if(r.status!==204)throw Error('Logout failed');
 cookies.clear();for(const [k,v] of stolen)cookies.set(k,v);
 r=await request(agent,'/api/agent/session');if(r.status!==401)throw Error('Revocation failed');
 console.log('Real POS session revocation and CSRF verified.');
 cookies.clear();token=await csrf();
 r=await request(pos,'/api/auth/login',{username:'local-review-admin',password},{'X-CSRF-TOKEN':token});
 if(r.status!==202)throw Error('Repeat MFA challenge failed');
 token=await csrf();
 const recoveryCode=fs.readFileSync(rf,'utf8').split(/\r?\n/).find(Boolean);
 r=await request(pos,'/api/auth/mfa/complete',{recoveryCode},{'X-CSRF-TOKEN':token});
 if(r.status!==200)throw Error('Repeat MFA verification failed');
 cmd(pg('psql'),['-h','127.0.0.1','-p','15433','-U','merchant_test','-d','merchantos','-v','ON_ERROR_STOP=1','-c',
  "UPDATE auth_sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=(SELECT id FROM auth_users WHERE username='local-review-admin')"]);
 if((await request(agent,'/api/agent/session')).status!==401)throw Error('Expired session accepted');
 console.log('Real POS session expiry verified.');
}finally{
 for(const p of children)p.kill();
 if(pgStarted)cmd(pg('pg_ctl'),['-D',data,'-m','fast','stop']);
 // Remove only the temporary secret files created by this check.
 for(const f of [pwfile,path.join(dir,'mfa-secret'),path.join(dir,'mfa-code'),path.join(dir,'recovery')])if(fs.existsSync(f))fs.unlinkSync(f);
}
