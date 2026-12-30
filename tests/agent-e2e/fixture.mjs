import {createServer} from 'node:http';
const sales={period:{from:'2026-10-01',to:'2026-10-07',timeZone:'Asia/Riyadh'},
 summary:{revenueHalalas:684250,completedOrders:12,averageOrderHalalas:57021,vatHalalas:89250},
 trend:[48000,86000,63000,104000,95000,138000,150250].map((n,i)=>({label:'Day '+(i+1),revenueHalalas:n})),
 paymentMethods:[{method:'cash',revenueHalalas:284250},{method:'card',revenueHalalas:400000}],
 topProducts:[{name:'Wireless headphones',unitsSold:5},{name:'Portable charger',unitsSold:4}]};
const order={id:'00000000-0000-4000-8000-000000000001',orderNumber:'MOS-FIXTURE',payableHalalas:11500,paymentMethod:'cash',items:[{name:'Wireless headphones',quantity:1}]};
const products=[{id:'p01',name:'Wireless headphones',sku:'DEMO-A01',stock:3,priceHalalas:10000},
 {id:'p02',name:'Portable charger',sku:'DEMO-P02',stock:0,priceHalalas:1000},
 {id:'p03',name:'USB-C cable',sku:'DEMO-C03',stock:28,priceHalalas:500}];
createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');res.setHeader('content-type','application/json');
 if(u.pathname==='/health'){res.end('{}');return;}
 if(!req.headers.cookie?.includes('MerchantOS.Pos.Session=fixture-session')){res.writeHead(401).end('{}');return;}
 let data;
 if(u.pathname==='/api/auth/me')data={id:'00000000-0000-4000-8000-000000000002',username:'demo.operator',role:'Administrator',mfaVerified:true};
 else if(u.pathname==='/api/admin/reports/sales')data=sales;
 else if(u.pathname==='/api/admin/reports/orders')data={items:[order],total:1};
 else if(u.pathname.startsWith('/api/orders/'))data=order;
 else if(u.pathname==='/api/products')data=products;
 else if(u.pathname==='/api/admin/audit')data={items:[]};
 else {res.writeHead(404).end('{}');return;}
 res.end(JSON.stringify(data));
}).listen(15080,'127.0.0.1');
