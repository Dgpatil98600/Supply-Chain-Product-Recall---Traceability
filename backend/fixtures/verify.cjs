const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const data = {};
for (const name of ['locations','ingredients','batches','inputs','shipments','sales','notices']) {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname,'json',name+'.json'),'utf8'));
  assert.equal(new Set(rows.map(x=>x._id)).size, rows.length, name+' IDs must be unique');
  data[name]=rows;
}
const {locations,ingredients,batches,inputs,shipments,sales,notices}=data;
const roles = new Map(locations.map(site=>[site._id,site.role]));
const lotIds = new Set(ingredients.map(x=>x._id));
const balances = {};
function adjust(site,batch,units){
  assert(roles.has(site) && batches.some(b=>b._id===batch));
  const key=site+'/'+batch;
  balances[key]=(balances[key]??0)+units;
  assert(balances[key]>=0, 'Negative inventory for '+key);
}
for(const row of inputs){
  assert(lotIds.has(row.lotId) && batches.some(x=>x._id===row.batchId) && row.kg>0);
}
for(const lot of ingredients) {
  assert.equal(inputs.filter(x=>x.lotId===lot._id).reduce((n,x)=>n+x.kg,0),lot.receivedKg);
}
for(const b of batches) adjust(b.factoryId,b._id,b.units);
for(const m of shipments){
  assert(roles.has(m.toId) && Number.isInteger(m.units) && m.units>0);
  adjust(m.fromId,m.batchId,-m.units);
  if(m.status==='DELIVERED') adjust(m.toId,m.batchId,m.units);
  else assert.equal(m.status,'IN_TRANSIT');
}
for(const sale of sales) {
  assert.equal(roles.get(sale.storeId),'retailer');
  assert(sale.units>0 && Number.isInteger(sale.units));
  adjust(sale.storeId,sale.batchId,-sale.units);
}
for(const b of batches){
  const remaining=Object.entries(balances).filter(([k])=>k.endsWith('/'+b._id)).reduce((v,[,q])=>v+q,0);
  const other=[...sales,...shipments.filter(m=>m.status==='IN_TRANSIT')].filter(x=>x.batchId===b._id).reduce((v,x)=>v+x.units,0);
  assert.equal(remaining+other,b.units);
}
const affected=new Set(inputs.filter(x=>x.lotId===notices[0].lotId).map(x=>x.batchId));
assert.deepEqual([...affected].sort(),['PB-101','PB-102']);
const scope = r=>affected.has(r.batchId);
const sum = rows=>rows.reduce((n,x)=>n+x.units,0);
const result = {
  affectedUnits:sum(batches.filter(b=>affected.has(b._id))),
  inTransit:sum(shipments.filter(m=>scope(m)&&m.status==='IN_TRANSIT')),
  linkedSales:sum(sales.filter(s=>scope(s)&&s.customerRef)),
  anonymousSales:sum(sales.filter(s=>scope(s)&&!s.customerRef)),
  onHand:{}
};
for(const [key,n] of Object.entries(balances)){
  const [site,batch]=key.split('/');
  if(n && affected.has(batch)) result.onHand[site]=(result.onHand[site]||0)+n;
}
assert.deepEqual(result,{affectedUnits:1600,inTransit:100,linkedSales:350,anonymousSales:150,onHand:{W1:100,W2:100,S1:400,S2:100,S3:300}});
assert.equal(balances['S1/PB-103'],140);
if(require.main===module) {
  console.log('Checks passed. DEMO-01 at the initial snapshot',result);
  console.log('Distinct linked customers',new Set(sales.filter(s=>scope(s)&&s.customerRef).map(s=>s.customerRef)).size);
}
module.exports=data;
