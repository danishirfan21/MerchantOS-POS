import {spawn} from 'node:child_process';
const dotnet=process.env.DOTNET_EXE||'dotnet';
const children=[];let recent='';let unexpectedExit='';
function start(command,args,extra={},cwd=process.cwd()){
 const p=spawn(command,args,{cwd,env:{...process.env,ASPNETCORE_ENVIRONMENT:'Development',DOTNET_CLI_TELEMETRY_OPTOUT:'1',...extra},stdio:['ignore','pipe','inherit']});
 p.stdout.on('data',d=>{recent=(recent+d.toString()).slice(-4000);});
 p.on('exit',code=>{if(code!==null&&code!==0)unexpectedExit=command+' exited '+code;});
 children.push(p);return p;
}
async function ready(url){
 for(let i=0;i<360;i++){if(unexpectedExit)throw Error(unexpectedExit+'\n'+recent);try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}
 throw Error('Timed out starting '+url+'\n'+recent);
}
try{
 start(process.execPath,['tests/agent-e2e/fixture.mjs']);
 await ready('http://127.0.0.1:15080/health');
 start(dotnet,['services/merchant-business-mcp/bin/Debug/net10.0/merchant-business-mcp.dll'],{ASPNETCORE_URLS:'http://127.0.0.1:15093',Pos__Url:'http://127.0.0.1:15080/'});
 await ready('http://127.0.0.1:15093/health/live');
 start(dotnet,['services/merchant-agent/bin/Debug/net10.0/merchant-agent.dll'],{ASPNETCORE_URLS:'http://127.0.0.1:5092',Pos__Url:'http://127.0.0.1:15080/',Mcp__Url:'http://127.0.0.1:15093/mcp'});
 await ready('http://127.0.0.1:5092/health/live');
 start(process.execPath,['node_modules/@angular/cli/bin/ng.js','serve','--host','127.0.0.1','--port','4201','--proxy-config','proxy.conf.json'],{},'apps/operations-console');
 await ready('http://127.0.0.1:4201');
 const test=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','--config','tests/agent-e2e/playwright.config.ts'],{
  env:{...process.env,AGENT_EXTERNAL_SERVERS:'1'},stdio:'inherit'});
 const code=await new Promise(r=>test.on('exit',r));process.exitCode=code??1;
}finally{for(const child of children)child.kill();}
