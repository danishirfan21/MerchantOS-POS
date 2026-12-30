import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
const dotnet=process.env.DOTNET_EXE||'dotnet';
let fixture,children=[],revoked=false;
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
  if(revoked||!req.headers.cookie?.includes(session)){res.writeHead(401).end('{}');return;}
  let data;
  if(u.pathname==='/api/auth/me')data={id:'00000000-0000-4000-8000-000000000002',username:'fixture-admin',role:'Administrator',mfaVerified:true};
  else if(u.pathname==='/api/admin/reports/sales')data=sales;
  else if(u.pathname==='/api/admin/reports/orders')data={items:[order],total:1};
  else if(u.pathname.startsWith('/api/orders/'))data=order;
  else if(u.pathname==='/api/products')data=products;
  else if(u.pathname==='/api/inventory/p01')data={productId:'p01',stock:3};
  else if(u.pathname==='/api/admin/audit')data={items:[],page:1,pageSize:25,hasMore:false};
  else {res.writeHead(404).end('{}');return;}
  res.end(JSON.stringify(data));
 });
 await new Promise(r=>fixture.listen(15080,'127.0.0.1',r));
 const m=start('services/merchant-business-mcp',15093,{Pos__Url:'http://127.0.0.1:15080/'});
 await ready('http://127.0.0.1:15093/health/live',m);
 const a=start('services/merchant-agent',15092,{Pos__Url:'http://127.0.0.1:15080/',Mcp__Url:'http://127.0.0.1:15093/mcp',Agent__Mode:'deterministic'});
 await ready('http://127.0.0.1:15092/health/live',a);
});
after(()=>{for(const p of children){p.kill();}fixture?.close();});
async function ask(question){
 const csrf=await fetch('http://127.0.0.1:15092/api/agent/csrf',{headers:{cookie:session}});
 assert.equal(csrf.status,200);
 const cookie=csrf.headers.getSetCookie()[0].split(';')[0];
 const {token}=await csrf.json();
 return fetch('http://127.0.0.1:15092/api/agent/ask',{method:'POST',headers:{
  cookie:session+'; '+cookie,'X-Agent-CSRF':token,'content-type':'application/json'},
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
