import {defineConfig} from '@playwright/test';
const dotnet=process.env.DOTNET_EXE||'dotnet';
const quote=s=>'"'+s+'"';
const env={ASPNETCORE_ENVIRONMENT:'Development',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
export default defineConfig({
 testDir:'.',testMatch:'console.spec.ts',retries:0,workers:1,timeout:60000,
 reporter:'list',outputDir:'../../test-results/agent',
 webServer:process.env.AGENT_EXTERNAL_SERVERS?undefined:[
  {cwd:'../..',command:'node tests/agent-e2e/fixture.mjs',url:'http://127.0.0.1:15080/health',reuseExistingServer:false},
  {cwd:'../..',command:quote(dotnet)+' run --project services/merchant-business-mcp --no-build --no-launch-profile',
   url:'http://127.0.0.1:15093/health/live',env:{...env,ASPNETCORE_URLS:'http://127.0.0.1:15093',Pos__Url:'http://127.0.0.1:15080/'},reuseExistingServer:false},
  {cwd:'../..',command:quote(dotnet)+' run --project services/merchant-agent --no-build --no-launch-profile',
   url:'http://127.0.0.1:5092/health/live',env:{...env,ASPNETCORE_URLS:'http://127.0.0.1:5092',Pos__Url:'http://127.0.0.1:15080/',Mcp__Url:'http://127.0.0.1:15093/mcp'},reuseExistingServer:false},
  {command:'node node_modules/@angular/cli/bin/ng.js serve --host 127.0.0.1 --port 4201 --proxy-config proxy.conf.json',
   cwd:'../../apps/operations-console',url:'http://127.0.0.1:4201',reuseExistingServer:false}
 ],
 projects:[{name:'desktop',use:{viewport:{width:1440,height:900}}},{name:'mobile',use:{viewport:{width:390,height:844}}}]
});
