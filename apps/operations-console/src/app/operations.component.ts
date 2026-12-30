import { lowStock, formatHalalas } from './business-results';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
interface Operator { id:string; username:string; role:string; mfaVerified:boolean }
interface Product { id:string; name:string; sku:string; stock:number; priceHalalas:number }
interface Sales { period:{from:string;to:string;timeZone:string}; summary:{revenueHalalas:number; completedOrders:number; averageOrderHalalas:number; vatHalalas:number}; trend:{label:string;revenueHalalas:number}[]; paymentMethods:{method:string;revenueHalalas:number}[]; topProducts:{name:string;unitsSold:number}[] }
interface Order {id:string;orderNumber:string;payableHalalas:number;paymentMethod:string;items?:{name:string;quantity:number;unitPriceHalalas:number}[]}
interface Evidence {tool:string;source:string;data:unknown}
interface Result {lowStockThreshold:number;conversationId:string;answer:string;mode:string;evidence:Evidence[];correlationId:string}
interface Activity {correlationId:string;time:string;mode:string;tools:string[]}
@Component({selector:'mos-operations',standalone:true,imports:[FormsModule],templateUrl:'./operations.component.html'})
export class OperationsComponent {
 private http=inject(HttpClient);
 private runSub?:Subscription;
 readonly user=signal<Operator|null>(null);
 readonly checking=signal(true);
 readonly busy=signal(false);
 readonly error=signal('');
 readonly step=signal('');
 readonly enrollment=signal('');
 readonly recoveryCodes=signal<string[]>([]);
 readonly result=signal<Result|null>(null);
 readonly turns=signal<{question:string;answer:string}[]>([]);
 readonly activity=signal<Activity[]>([]);
 readonly view=signal<'workspace'|'activity'>('workspace');
 readonly question=signal('');
 readonly draft=signal('');
 readonly selected=signal('Sales performance');
 readonly examples=['Sales performance','Inventory exceptions','Order investigation','Policy review'];
 username=''; password=''; code=''; recovery=''; newPassword='';
 private posToken=''; private agentToken=''; private conversation='';
 constructor(){inject(DestroyRef).onDestroy(()=>this.runSub?.unsubscribe());void this.initialize();}
 private async initialize(){
  try {const u=await firstValueFrom(this.http.get<Operator>('/api/agent/session'));this.user.set(u);await this.loadActivity();}
  catch {this.user.set(null);}finally{this.checking.set(false);}
 }
 private async csrf(){this.posToken=(await firstValueFrom(this.http.get<{token:string}>('/api/agent-auth/csrf'))).token;}
 private async auth<T>(path:string,body:unknown):Promise<T>{
  await this.csrf();
  return firstValueFrom(this.http.post<T>('/api/agent-auth/'+path,body,{headers:new HttpHeaders({'X-CSRF-TOKEN':this.posToken})}));
 }
 async login(){
  this.busy.set(true);this.error.set('');
  try{
   const r=await this.auth<{step?:string}>('login',{username:this.username,password:this.password});
   this.password='';
   if(r.step==='verify'||r.step==='enroll'){
    this.step.set(r.step);
    if(r.step==='enroll'){
     const e=await this.auth<{secret:string}>('mfa/enrollment',{});this.enrollment.set(e.secret);
    }
   }else {await this.initialize();if(!this.user())this.error.set('Administrator MFA access is required.');}
  }catch{this.password='';this.error.set('Sign-in failed. Check your credentials or retry.');}
  finally{this.busy.set(false);}
 }
 async complete(){
  this.busy.set(true);this.error.set('');
  try{
   const r=await this.auth<{user:Operator;recoveryCodes:string[]}>('mfa/complete',{
    code:this.code||null,recoveryCode:this.recovery||null,newPassword:this.newPassword||null
   });
   this.code=this.recovery=this.newPassword='';this.enrollment.set('');this.step.set('');
   this.recoveryCodes.set(r.recoveryCodes??[]);await this.initialize();
  }catch{this.error.set('Verification failed. Check the code and required password policy.');}
  finally{this.busy.set(false);}
 }
 async cancelLogin(){
  try{await this.auth('mfa/cancel',{});}catch{}
  this.code=this.recovery=this.newPassword='';this.enrollment.set('');this.step.set('');this.error.set('');
 }
 async logout(){
  this.cancel();
  try{await this.auth('logout',{});}catch{this.error.set('Sign out failed. Retry.');return;}
  this.user.set(null);this.result.set(null);this.turns.set([]);this.activity.set([]);this.recoveryCodes.set([]);this.conversation='';this.question.set('');
 }
 choose(label:string){
  this.selected.set(label);this.view.set('workspace');
  this.question.set(label==='Sales performance'?'How did sales perform this week?':
    label==='Inventory exceptions'?'Which products have low stock?':label==='Policy review'?'Review inventory replenishment policy':'Investigate recent orders this month.');
 }
 async loadActivity(){
  try{this.activity.set(await firstValueFrom(this.http.get<Activity[]>('/api/agent/activity')));}catch{this.activity.set([]);}
 }
 async ask(){
  const q=this.question().trim();if(!q||this.busy())return;
  this.busy.set(true);this.error.set('');
  try{
   this.agentToken=(await firstValueFrom(this.http.get<{token:string}>('/api/agent/csrf'))).token;
   if(!this.busy())return;
   this.draft.set('');
   this.runSub=this.stream({question:q,conversationId:this.conversation||null}).subscribe({     next:r=>{this.turns.update(t=>[...t,{question:q,answer:r.answer}].slice(-10));this.result.set(r);this.conversation=r.conversationId;this.question.set('');this.busy.set(false);void this.loadActivity();},
      error:(e:HttpErrorResponse)=>{this.draft.set('');this.busy.set(false);this.error.set(e.status===401?'Session expired. Sign in again.':'The request could not be completed. Retry.');
       if(e.status===401){this.user.set(null);this.result.set(null);this.turns.set([]);this.activity.set([]);}}
     });
  }catch{this.busy.set(false);this.error.set('Unable to start the request. Sign in again if your session expired.');}
 }
 private stream(payload:unknown):Observable<Result>{
  return new Observable(subscriber=>{
   const controller=new AbortController();
   void (async()=>{
    try{
     const response=await fetch('/api/agent/stream',{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','X-Agent-CSRF':this.agentToken},body:JSON.stringify(payload),signal:controller.signal});
     if(!response.ok||!response.body)throw new HttpErrorResponse({status:response.status});
     const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='';
     while(true){
      const chunk=await reader.read();if(chunk.done)break;
      buffer+=decoder.decode(chunk.value,{stream:true});
      let end:number;
      while((end=buffer.indexOf('\n\n'))>=0){
       const frame=buffer.slice(0,end);buffer=buffer.slice(end+2);
       const lines=frame.split('\n');const type=lines.find(l=>l.startsWith('event: '))?.slice(7);
       const raw=lines.find(l=>l.startsWith('data: '))?.slice(6);if(!raw)continue;
       const data=JSON.parse(raw);
       if(type==='draft')this.draft.update(v=>v+data.text);
       else if(type==='result'){subscriber.next(data as Result);subscriber.complete();return;}
       else if(type==='failure')throw new Error('Analysis unavailable');
      }
     }
     if(!subscriber.closed)subscriber.error(new Error('Stream ended before results.'));
    }catch(error){if(!subscriber.closed)subscriber.error(error);}
   })();
   return ()=>controller.abort();
  });
 } cancel(){this.runSub?.unsubscribe();this.draft.set('');this.busy.set(false);}
 newConversation(){this.cancel();this.conversation='';this.result.set(null);this.turns.set([]);this.question.set('');this.error.set('');this.view.set('workspace');}
 sales(e:Evidence):Sales|null{return e.tool==='get_sales_summary'?e.data as Sales:null;}
 products(e:Evidence):Product[]{return e.tool==='search_catalog'&&Array.isArray(e.data)?lowStock(e.data as Product[],this.result()?.lowStockThreshold??5):[];}
 orders(e:Evidence):Order[]{return e.tool==='search_historical_orders'?(e.data as {items:Order[]}).items:
  e.tool==='get_order_details'?[e.data as Order]:[];}
 policy(e:Evidence):{citation:string;text:string}[]{return e.tool==='search_retail_policies'?(e.data as {sources:{citation:string;text:string}[]}).sources:[];}
 detail(e:Evidence):{label:string;value:string}[]{
  if(e.tool==='get_inventory_level'){
   const d=e.data as {productId:string;stock:number};return [{label:d.productId,value:d.stock+' on hand'}];
  }
  if(e.tool==='get_product_details'){
   const d=e.data as Product;return [{label:d.name+' · '+d.sku,value:this.money(d.priceHalalas)+' · '+d.stock+' on hand'}];
  }
  if(e.tool==='get_inventory_audit'){
   const d=e.data as {items:{action:string;timestamp:string}[]};
   return d.items.map(x=>({label:x.action,value:x.timestamp}));
  }
  return [];
 } money(n:number){return formatHalalas(n);}
 maxTrend(s:Sales){return Math.max(1,...s.trend.map(x=>x.revenueHalalas));}
 title(tool:string){return ({search_retail_policies:'Retail policy evidence',get_sales_summary:'Sales summary',search_catalog:'Catalog inventory',search_historical_orders:'Historical orders',get_order_details:'Order receipt',get_inventory_level:'Inventory level',get_inventory_audit:'Inventory audit',get_product_details:'Product details'} as Record<string,string>)[tool]??tool;}
}
