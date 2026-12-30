export function lowStock<T extends {stock:number}>(products:T[],threshold:number):T[]{
 return products.filter(p=>p.stock<=threshold);
}
export function formatHalalas(value:number):string{
 return new Intl.NumberFormat('en-SA',{style:'currency',currency:'SAR'}).format(value/100);
}
