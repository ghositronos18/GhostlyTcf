export function effectivePromoPrice(baseMinor:number,currency:"XAF"|"USD",discountType:"percent"|"fixed",discountValue:number):number{
 const base=Math.max(0,Math.trunc(baseMinor)); const discount=Math.max(0,Math.trunc(discountValue));
 const effective=discountType=== "percent"?base-Math.floor(base*Math.min(100,discount)/100):base-discount;
 return Math.max(0,effective);
}
export function promoFloor(currency:"XAF"|"USD") { return currency=== "USD"?14:8000; }
