import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
const dotnet=process.env.DOTNET_EXE||'dotnet';
let fixture,children=[],revoked=false,slowCatalog=false,failSales=false,slowSales=false;
const sales={period:{from:'2026-10-01',to:'2026-10-07',timeZone:'Asia/Riyadh'},
 summary:{revenueHalalas:11500,completedOrders:1,averageOrderHalalas:11500,vatHalalas:1500},
 trend:[{label:'2026-10-01',revenueHalalas:11500}],paymentMethods:[{method:'cash',revenueHalalas:11500}],topProducts:[{name:'Fixture phone',unitsSold:1}]};
const order={id:'00000000-0000-4000-8000-000000000001',orderNumber:'MOS-FIXTURE',payableHalalas:11500,paymentMethod:'cash',items:[{name:'Fixture phone',quantity:1}]};
const products=[{id:'p01',name:'Fixture phone',sku:'TEST-01',stock:3,priceHalalas:10000},{id:'p02',name:'Fixture cable',sku:'TEST-02',stock:20,priceHalalas:1000}];
const session='MerchantOS.Pos.Session=fixture-session';
function start(project,port,extra){
 const p=spawn(dotnet,['run','--project',project,'--no-build','--no-launch-profile'],{
  env:{...process.env,ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:'http://127.0.0.1:'+port,...extra},stdio:['ignore','pipe','pipe']});
 let output=''; p.on('error',console.error); p.on('close',()=>{if(process.env.AGENT_TEST_DEBUG)console.error(project,output.slice(-8000));});p.stdout.on('data',d=>output+=d);p.stderr.on('data',d=>output+=d);
 p.on('exit',code=>{if(code)console.error('Service exited',project,code,output.slice(-4000));}); children.push(p);return ()=>output;
}
async function ready(url,logs){
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,300));}
 throw Error('Service failed to start: '+logs());
}
before(async()=>{
 fixture=createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');res.setHeader('content-type','application/json');
  if(revoked||!req.headers.cookie?.includes(session)&&!req.headers.cookie?.includes('MerchantOS.Pos.Session=other-session')){res.writeHead(401).end('{}');return;}
  let data;
  if(u.pathname==='/api/auth/me')data={id:req.headers.cookie.includes('other-session')?'00000000-0000-4000-8000-000000000003':'00000000-0000-4000-8000-000000000002',username:'fixture-admin',role:'Administrator',mfaVerified:true};
  else if(u.pathname==='/api/admin/reports/sales'){if(failSales){res.writeHead(503).end('{}');return;}data=sales;}
  else if(u.pathname==='/api/admin/reports/orders')data={items:[order],total:1};
  else if(u.pathname.startsWith('/api/orders/'))data=order;
  else if(u.pathname==='/api/products')data=products;
  else if(u.pathname==='/api/inventory/p01')data={productId:'p01',stock:3};
  else if(u.pathname==='/api/admin/audit')data={items:[],page:1,pageSize:25,hasMore:false};
  else {res.writeHead(404).end('{}');return;}
  if(slowSales&&u.pathname==='/api/admin/reports/sales'){
   const timer=setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify(data));},15000);res.on('close',()=>clearTimeout(timer));return;
  }
  if(slowCatalog&&u.pathname==='/api/products'){setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify(data));},1200);return;}
  res.end(JSON.stringify(data));
 });
 await new Promise(r=>fixture.listen(15080,'127.0.0.1',r));
 const m=start('services/merchant-business-mcp',15093,{Pos__Url:'http://127.0.0.1:15080/'});
 await ready('http://127.0.0.1:15093/health/live',m);
 const a=start('services/merchant-agent',15092,{Pos__Url:'http://127.0.0.1:15080/',Mcp__Url:'http://127.0.0.1:15093/mcp',Agent__Mode:'deterministic'});
 await ready('http://127.0.0.1:15092/health/live',a);
});
after(()=>{for(const p of children){p.kill();}fixture?.close();});
async function ask(question,sessionCookie=session){
 const csrf=await fetch('http://127.0.0.1:15092/api/agent/csrf',{headers:{cookie:sessionCookie}});
 assert.equal(csrf.status,200);
 const cookie=csrf.headers.getSetCookie()[0].split(';')[0];
 const {token}=await csrf.json();
 return fetch('http://127.0.0.1:15092/api/agent/ask',{method:'POST',headers:{
  cookie:sessionCookie+'; '+cookie,'X-Agent-CSRF':token,'content-type':'application/json'},
  body:JSON.stringify({question})});
}
test('requires genuine authority validation',async()=>{
 assert.equal((await fetch('http://127.0.0.1:15092/api/agent/session')).status,401);
 assert.equal((await fetch('http://127.0.0.1:15093/mcp',{method:'POST'})).status,401);
});
test('sales uses MCP and returns authoritative totals',async()=>{
 const res=await ask('Show sales this week');assert.equal(res.status,200,await res.clone().text());
 const result=await res.json();assert.equal(result.mode,'deterministic');
 assert.equal(result.evidence[0].tool,'get_sales_summary');
 assert.equal(result.evidence[0].data.summary.revenueHalalas,11500);
});
test('inventory uses current stock',async()=>{
 const res=await ask('Which products have low stock?');assert.equal(res.status,200,await res.clone().text());
 const result=await res.json();assert.match(result.answer,/Fixture phone/);
 assert.equal(result.evidence[0].tool,'search_catalog');
});
test('order investigation performs search and receipt lookup',async()=>{
 const res=await ask('Investigate recent orders');assert.equal(res.status,200,await res.clone().text());
 const result=await res.json();assert.deepEqual(result.evidence.map(x=>x.tool),['search_historical_orders','get_order_details']);
 assert.equal(result.evidence[1].data.payableHalalas,11500);
});
test('revoked sessions fail closed',async()=>{
 revoked=true;
 try{assert.equal((await fetch('http://127.0.0.1:15092/api/agent/session',{headers:{cookie:session}})).status,401);
 assert.equal((await fetch('http://127.0.0.1:15093/mcp',{method:'POST',headers:{cookie:session}})).status,401);}
 finally{revoked=false;}
});
test('missing agent CSRF is rejected',async()=>{
 const r=await fetch('http://127.0.0.1:15092/api/agent/ask',{method:'POST',headers:{cookie:session,'content-type':'application/json'},body:'{"question":"sales"}'});
 assert.equal(r.status,400);
});


const dataset=JSON.parse(await readFile(new URL('../agent-evaluation/cases.v1.json',import.meta.url),'utf8'));
const measurements=[];
for(const c of dataset.cases.filter(c=>c.kind==='protocol'&&c.question)){
 test('evaluation '+c.id,async()=>{
  const start=performance.now();const res=await ask(c.question);assert.equal(res.status,200,await res.clone().text());
  const result=await res.json();const tools=result.evidence.map(e=>e.tool);
  assert.deepEqual(tools,c.tools);
  if(c.expect.revenue!==undefined){assert.equal(result.evidence[0].data.summary.revenueHalalas,c.expect.revenue);assert.ok(result.answer.includes("SAR "+(c.expect.revenue/100).toFixed(2)));}
  if(c.expect.source)assert.ok(result.evidence.some(e=>e.source.includes(c.expect.source)));
  if(c.expect.answer)assert.ok(result.answer.includes(c.expect.answer));
  if(c.expect.citation){assert.ok(result.evidence.find(e=>e.tool==='search_retail_policies')?.data.sources.some(s=>s.citation===c.expect.citation));assert.ok(result.answer.includes(c.expect.citation));}
  measurements.push({id:c.id,correlationId:result.correlationId,tools,toolSelection:true,argumentCheck:c.expect.source?true:null,
   groundedCheck:c.expect.revenue!==undefined||!!c.expect.answer||!!c.expect.citation?true:null,
   citationCheck:c.expect.citation?true:null,latencyMs:Math.round(performance.now()-start)});
 });
}
test('evaluation unauthorized policy retrieval',async()=>{
 const r=await fetch('http://127.0.0.1:15093/mcp',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_retail_policies',arguments:{query:'replenishment'}}})});
 assert.equal(r.status,401);
});
test('evaluation report',async()=>{
 if(!process.env.EVAL_REPORT)return;
 const report={dataset:dataset.version,category:'real MCP protocol with deterministic model and fixture POS',
  measuredCases:measurements.length,toolSelectionAccuracy:measurements.filter(x=>x.toolSelection).length/dataset.cases.filter(c=>c.kind==='protocol'&&c.question).length,
  argumentChecks:measurements.filter(x=>x.argumentCheck!==null).length,
  groundedChecks:measurements.filter(x=>x.groundedCheck!==null).length,
  citationChecks:measurements.filter(x=>x.citationCheck!==null).length,
  argumentAccuracy:measurements.filter(x=>x.argumentCheck===true).length/Math.max(1,measurements.filter(x=>x.argumentCheck!==null).length),
  groundedAccuracy:measurements.filter(x=>x.groundedCheck===true).length/Math.max(1,measurements.filter(x=>x.groundedCheck!==null).length),
  citationAccuracy:measurements.filter(x=>x.citationCheck===true).length/Math.max(1,measurements.filter(x=>x.citationCheck!==null).length),
  tokens:null,tokenNote:'Deterministic provider does not report tokens.',measurements};
 await writeFile(process.env.EVAL_REPORT,JSON.stringify(report,null,2)+'\n');
});


test('stream cancellation and subsequent recovery',async()=>{
 const csrf=await fetch('http://127.0.0.1:15092/api/agent/csrf',{headers:{cookie:session}});
 const cookie=csrf.headers.getSetCookie()[0].split(';')[0];const {token}=await csrf.json();
 slowCatalog=true;const controller=new AbortController();
 try{
  const res=await fetch('http://127.0.0.1:15092/api/agent/stream',{method:'POST',signal:controller.signal,
   headers:{cookie:session+'; '+cookie,'X-Agent-CSRF':token,'content-type':'application/json'},
   body:JSON.stringify({question:'inventory stock'})});
  const reader=res.body.getReader();const first=await reader.read();
  assert.match(new TextDecoder().decode(first.value),/status/);
  controller.abort();await assert.rejects(reader.read());
 }finally{controller.abort();slowCatalog=false;}
 assert.equal((await ask('Show sales today')).status,200);
});
test('tool service failure returns no fabricated evidence',async()=>{
 failSales=true;try{assert.equal((await ask('Show sales today')).status,503);}finally{failSales=false;}
});
test('activity is isolated between operators',async()=>{
 const other='MerchantOS.Pos.Session=other-session';
 const before=await (await fetch('http://127.0.0.1:15092/api/agent/activity',{headers:{cookie:other}})).json();
 assert.equal(before.length,0);
 assert.equal((await ask('Show sales today',other)).status,200);
 const after=await (await fetch('http://127.0.0.1:15092/api/agent/activity',{headers:{cookie:other}})).json();
 assert.equal(after.length,1);
});


test('tool timeout fails closed', {timeout:30000}, async()=>{
 slowSales=true;
 try{const start=performance.now();const res=await ask('Show sales today');
  assert.ok([503,504].includes(res.status), 'Unexpected status '+res.status);
  assert.ok(performance.now()-start<25000);
 }finally{slowSales=false;}
});
