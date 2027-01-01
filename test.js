const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Company purchase, payments, edits and isolation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddyledger-test-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: __dirname, env: { ...process.env, HOST:'127.0.0.1', PORT:'0', DISABLE_BACKUP:'1', DISABLE_AUTOMATION:'1', DISABLE_SMTP:'1', DB_PATH:path.join(dir,'test.sqlite') },
    stdio:['ignore','pipe','pipe']
  });
  let errors = '';
  child.stderr.on('data', b => errors += b);
  try {
    const base = await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('Server startup timed out: '+errors)), 10000);
      child.stdout.on('data', b => {
        const m = String(b).match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/);
        if (m) { clearTimeout(timer); resolve('http://127.0.0.1:'+m[1]); }
      });
      child.on('exit', code => { clearTimeout(timer); reject(Error('Server exited '+code+': '+errors)); });
    });
    async function call(route, method='GET', body, cookie, ip) {
      const res = await fetch(base+'/api/'+route, { method, headers:{
        ...(body ? {'Content-Type':'application/json'} : {}), ...(cookie ? {Cookie:cookie} : {}),
        ...(ip ? {'x-forwarded-for':ip} : {})
      }, body:body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(5000) });
      return { status:res.status, cookie:res.headers.get('set-cookie')?.split(';')[0], data:await res.json() };
    }
    const a = await call('signup','POST',{name:'Owner A',company:'Farm A',email:'a@example.com',password:'password123'});
    const b = await call('signup','POST',{name:'Owner B',company:'Farm B',email:'b@example.com',password:'password123'});
    assert.equal(a.status,201); assert.equal(a.data.code, undefined); assert.equal(b.status,201);
    assert.equal((await call('team','POST',{name:'Buyer',email:'buyer@example.com',password:'password123'},a.cookie)).status,201);
    const employee = await call('login','POST',{email:'buyer@example.com',password:'password123'});
    assert.equal(employee.status,200);
    const entry = {farmer:'Ramesh',location:'Kothapeta',phone:'9848011223',farmerEmail:'farmer@example.com',notes:'14% moisture',price:2200,bags:40,bagWeight:65,extraKg:30,
      variety:'Common',feesApplicable:true,marketFeeRate:23,cashApplicable:true,cashPercent:1,requestKey:'purchase-one',
      initialPaid:40000,paidAt:new Date().toISOString(),method:'Cash',
      commitments:[
        {dueAt:new Date(Date.now()+10*86400000).toISOString(),amount:10000},
        {dueAt:new Date(Date.now()+5*86400000).toISOString(),amount:6338.4}
      ]};
    const created = await call('purchases','POST',entry,employee.cookie);
    assert.equal(created.status,201);
    const id=created.data.id;
    assert.equal((await call('purchases','POST',entry,employee.cookie)).data.id,id);
    const rows=(await call('data','GET',null,a.cookie)).data.purchases;
    assert.equal(rows.length,1);
    const p=rows[0];
    assert.equal(p.totalKg,2630); assert.equal(p.gross,5786000); assert.equal(p.marketFee,94300);
    assert.equal(p.cash,57860); assert.equal(p.fees,152160);
    assert.equal(p.net,5633840); assert.equal(p.due,1633840); assert.equal(p.employee,'Buyer');
    assert.equal(p.phone,'9848011223'); assert.equal(p.notes,'14% moisture');
    assert.equal(p.commitments.length,2);
    assert.equal(p.commitments[0].amount,633840);
    assert.equal(p.commitments[1].amount,1000000);
    assert.equal(p.dueAt,p.commitments[0].dueAt);
    assert.equal((await call('purchases/'+id+'/commitment','PATCH',{commitments:[{dueAt:new Date(Date.now()+86400000).toISOString(),amount:999999}]},employee.cookie)).status,400);
    assert.equal((await call('purchases/'+id+'/commitment','PATCH',{commitments:[
      {dueAt:new Date(Date.now()+3*86400000).toISOString(),amount:5000},
      {dueAt:new Date(Date.now()+7*86400000).toISOString(),amount:5000},
      {dueAt:new Date(Date.now()+14*86400000).toISOString(),amount:6338.4}
    ]},employee.cookie)).status,200);
    assert.equal((await call('data','GET',null,a.cookie)).data.purchases[0].commitments.length,3);
    // Independent Market fee (MF) and Cash cutting checkboxes + settings default update
    // Also verify Mobile Number is mandatory and Farmer Unique ID normalizes across formats
    assert.equal((await call('purchases','POST',{farmer:'NoPhone',location:'Bhimavaram',price:2000,bags:10,bagWeight:65,extraKg:0,variety:'Common',feesApplicable:true,cashApplicable:false},employee.cookie)).status,400);
    assert.equal((await call('purchases','POST',{farmer:'ShortPhone',location:'Bhimavaram',phone:'12345',price:2000,bags:10,bagWeight:65,extraKg:0,variety:'Common',feesApplicable:true,cashApplicable:false},employee.cookie)).status,400);
    assert.equal(p.farmerId,'FRM-9848011223');
    const mfOnly = await call('purchases','POST',{farmer:'Suresh',location:'Bhimavaram',phone:'+91 98480-22334',price:2000,bags:10,bagWeight:65,extraKg:0,variety:'Common',feesApplicable:true,cashApplicable:false},employee.cookie);
    assert.equal(mfOnly.status,201);
    const mfOnlyRow = (await call('data','GET',null,a.cookie)).data.purchases.find(x=>x.id===mfOnly.data.id);
    assert.equal(mfOnlyRow.phone,'9848022334'); assert.equal(mfOnlyRow.farmerId,'FRM-9848022334');
    assert.equal(mfOnlyRow.marketFee,23000); assert.equal(mfOnlyRow.cash,0); assert.equal(mfOnlyRow.fees,23000);
    const cashOnly = await call('purchases','POST',{farmer:'Naresh',location:'Eluru',phone:'9848033445',price:2000,bags:10,bagWeight:65,extraKg:0,variety:'Common',feesApplicable:false,cashApplicable:true,cashPercent:1},employee.cookie);
    assert.equal(cashOnly.status,201);
    const cashOnlyRow = (await call('data','GET',null,a.cookie)).data.purchases.find(x=>x.id===cashOnly.data.id);
    assert.equal(cashOnlyRow.marketFee,0); assert.equal(cashOnlyRow.cash,13000); assert.equal(cashOnlyRow.fees,13000);
    assert.equal((await call('settings','PUT',{name:'Farm A',bagWeight:65,marketFee:25,cashPercent:1,varieties:['Common','Grade A']},a.cookie)).status,200);
    assert.equal((await call('data','GET',null,a.cookie)).data.company.settings.marketFee,25);
    // Owner-only Trader PIN for Settings & Management
    assert.equal((await call('settings/pin','PUT',{pin:'1234'},employee.cookie)).status,403);
    assert.equal((await call('settings/pin/verify','POST',{pin:'1234'},employee.cookie)).status,403);
    assert.equal((await call('settings/pin/reset','POST',{accountPassword:'password123',pin:'1234'},employee.cookie)).status,403);
    assert.equal((await call('data','GET',null,a.cookie)).data.company.hasSettingsPin,false);
    assert.equal((await call('settings/pin','PUT',{pin:'1234'},a.cookie)).status,200);
    const compWithPin = (await call('data','GET',null,a.cookie)).data.company;
    assert.equal(compWithPin.hasSettingsPin,true);
    assert.equal(compWithPin.settings.pinHash,undefined);
    assert.equal((await call('settings','PUT',{name:'Farm A',bagWeight:65,marketFee:25,cashPercent:1,varieties:['Common','Grade A']},a.cookie)).status,200);
    assert.equal((await call('data','GET',null,a.cookie)).data.company.hasSettingsPin,true);
    assert.equal((await call('settings/pin/verify','POST',{pin:'9999'},a.cookie)).status,401);
    assert.equal((await call('settings/pin/verify','POST',{pin:'1234'},a.cookie)).status,200);
    assert.equal((await call('settings/pin','PUT',{currentPin:'1234',pin:'5678'},a.cookie)).status,200);
    assert.equal((await call('settings/pin/verify','POST',{pin:'1234'},a.cookie)).status,401);
    assert.equal((await call('settings/pin/verify','POST',{pin:'5678'},a.cookie)).status,200);
    assert.equal((await call('settings/pin/reset','POST',{accountPassword:'password123',pin:'4321'},a.cookie)).status,200);
    assert.equal((await call('settings/pin/verify','POST',{pin:'4321'},a.cookie)).status,200);
    // Per-employee PIN selection & verification on purchases, payments, commitments, and edits
    assert.equal((await call('team','POST',{name:'Suresh',email:'suresh@example.com',password:'password123',pin:'2468'},a.cookie)).status,201);
    const teamList = (await call('data','GET',null,a.cookie)).data.team;
    const suresh = teamList.find(t => t.email === 'suresh@example.com');
    assert.ok(suresh); assert.equal(suresh.hasPin, true); assert.equal(suresh.pin_hash, undefined);
    const baseOp = {farmer:'Kiran',location:'Tanuku',phone:'9848044556',price:2100,bags:10,bagWeight:65,extraKg:0,variety:'Common',feesApplicable:false,cashApplicable:false};
    assert.equal((await call('team/verify-pin','POST',{actedBy:suresh.id},a.cookie)).status,400);
    assert.equal((await call('team/verify-pin','POST',{actedBy:suresh.id,actorPin:'9999'},a.cookie)).status,401);
    const verifiedOp = await call('team/verify-pin','POST',{actedBy:suresh.id,actorPin:'2468'},a.cookie);
    assert.equal(verifiedOp.status,200); assert.equal(verifiedOp.data.actor.name,'Suresh');
    assert.equal((await call('purchases','POST',{...baseOp,actedBy:suresh.id},a.cookie)).status,400);
    assert.equal((await call('purchases','POST',{...baseOp,actedBy:suresh.id,actorPin:'9999'},a.cookie)).status,401);
    const opCreated = await call('purchases','POST',{...baseOp,actedBy:suresh.id,actorPin:'2468'},a.cookie);
    assert.equal(opCreated.status,201);
    const opPurchase = (await call('data','GET',null,a.cookie)).data.purchases.find(x=>x.id===opCreated.data.id);
    assert.equal(opPurchase.employee,'Suresh');
    assert.equal((await call('purchases/'+opCreated.data.id+'/payments','POST',{amount:1000,requestKey:'op-pay',actedBy:suresh.id,actorPin:'1111'},a.cookie)).status,401);
    assert.equal((await call('purchases/'+opCreated.data.id+'/payments','POST',{amount:1000,requestKey:'op-pay',actedBy:suresh.id,actorPin:'2468'},a.cookie)).status,201);
    const opPaid = (await call('data','GET',null,a.cookie)).data.purchases.find(x=>x.id===opCreated.data.id);
    assert.equal(opPaid.payments[0].userName,'Suresh');
    assert.equal((await call('purchases/'+opCreated.data.id+'/commitment','PATCH',{commitments:[{dueAt:new Date(Date.now()+5*86400000).toISOString(),amount:1000}],actedBy:suresh.id,actorPin:'2468'},a.cookie)).status,200);
    assert.equal((await call('team/'+suresh.id,'PATCH',{pin:'1357'},a.cookie)).status,200);
    assert.equal((await call('purchases/'+opCreated.data.id,'PATCH',{...baseOp,price:2150,actedBy:suresh.id,actorPin:'2468'},a.cookie)).status,401);
    assert.equal((await call('purchases/'+opCreated.data.id,'PATCH',{...baseOp,price:2150,actedBy:suresh.id,actorPin:'1357'},a.cookie)).status,200);
    // Sales & Stock: Add Buyer + Dispatches (PAID & DUE, required Driver Mobile 1, optional Mobile 2, Payment Received By)
    const sale = await call('sales','POST',{buyer:'Sri Mill',location:'Eluru',vehicle:'AP 37 TC 1234',
      variety:'Common',bags:20,bagWeight:65,extraKg:0,price:2350,transport:500,requestKey:'sale-one',
      initialReceived:15000,method:'Bank Transfer'},employee.cookie);
    assert.equal(sale.status,201);
    assert.equal((await call('sales','POST',{buyer:'Sri Mill',location:'Eluru',vehicle:'AP 37 TC 1234',
      variety:'Common',bags:20,bagWeight:65,extraKg:0,price:2350,transport:500,requestKey:'sale-one'},employee.cookie)).data.id,sale.data.id);
    assert.equal((await call('sales/'+sale.data.id+'/payments','POST',{amount:5000,requestKey:'sp-2'},employee.cookie)).status,201);
    assert.equal((await call('sales/'+sale.data.id,'PATCH',{buyer:'Sri Mill',location:'Eluru',vehicle:'AP 37 TC 1234',
      variety:'Common',bags:20,bagWeight:65,extraKg:0,price:2350,transport:500},b.cookie)).status,404);
    const salesRows = (await call('data','GET',null,a.cookie)).data.sales;
    assert.equal(salesRows.length,1);
    assert.equal(salesRows[0].net,3005000); assert.equal(salesRows[0].received,2000000); assert.equal(salesRows[0].due,1005000);
    // Reject dispatch missing required Driver Mobile 1
    assert.equal((await call('sales/'+sale.data.id+'/dispatches','POST',{
      vehicleNumber:'AP 37 ZZ 9999',dropLocation:'Rajahmundry',driverMobile1:'',bags:10,weightKg:650,travelExpenses:400,dispatchValue:10050,paymentMethod:'UPI',paymentStatus:'DUE'
    },employee.cookie)).status,400);
    // Add DUE dispatch with optional Mobile 2
    const disp1 = await call('sales/'+sale.data.id+'/dispatches','POST',{
      vehicleNumber:'AP 37 ZZ 1111',dropLocation:'Rajahmundry Mill',driverMobile1:'9876543210',driverMobile2:'9123456780',
      bags:10,weightKg:650,travelExpenses:450,dispatchValue:5000,dispatchedAt:new Date().toISOString(),
      notes:'Morning load',paymentMethod:'UPI',paymentStatus:'DUE',paymentReceivedBy:''
    },employee.cookie);
    assert.equal(disp1.status,201);
    // Tenant isolation on dispatches
    assert.equal((await call('sales/'+sale.data.id+'/dispatches','POST',{
      vehicleNumber:'AP 01 XX 0001',dropLocation:'Nowhere',driverMobile1:'9876543210',bags:5,weightKg:325,travelExpenses:100,dispatchValue:1000,paymentMethod:'Cash',paymentStatus:'DUE'
    },b.cookie)).status,404);
    // Mark DUE dispatch as PAID -> creates linked payment & updates received/due
    assert.equal((await call('sales/'+sale.data.id+'/dispatches/'+disp1.data.id,'PATCH',{
      vehicleNumber:'AP 37 ZZ 1111',dropLocation:'Rajahmundry Mill',driverMobile1:'9876543210',driverMobile2:'9123456780',
      bags:10,weightKg:650,travelExpenses:450,dispatchValue:5000,dispatchedAt:new Date().toISOString(),
      notes:'Paid on delivery',paymentMethod:'Cash',paymentStatus:'PAID',paymentReceivedBy:'Ravi Manager'
    },employee.cookie)).status,200);
    const afterDispPaid = (await call('data','GET',null,a.cookie)).data.sales.find(x=>x.id===sale.data.id);
    assert.equal(afterDispPaid.dispatches.length,1);
    assert.equal(afterDispPaid.dispatches[0].paymentStatus,'PAID');
    assert.equal(afterDispPaid.dispatches[0].paymentReceivedBy,'Ravi Manager');
    assert.equal(afterDispPaid.dispatches[0].driverMobile2,'9123456780');
    assert.equal(afterDispPaid.received,2500000);
    assert.equal(afterDispPaid.due,505000);
    // Refuse deleting PAID dispatch
    assert.equal((await call('sales/'+sale.data.id+'/dispatches/'+disp1.data.id,'DELETE',{},employee.cookie)).status,400);
    // Create Buyer with an inline PAID dispatch + DUE dispatch
    const buyerWithDisp = await call('sales','POST',{
      buyer:'Lakshmi Rice Mill',location:'Kakinada',phone:'9988776655',variety:'Common',price:2400,bags:10,bagWeight:65,extraKg:0,transport:200,notes:'Contract lot',
      dispatches:[
        {vehicleNumber:'AP 05 AB 2222',dropLocation:'Kakinada Port',driverMobile1:'9000111222',bags:5,weightKg:325,travelExpenses:300,dispatchValue:5000,paymentMethod:'UPI',paymentStatus:'PAID',paymentReceivedBy:'Suresh'},
        {vehicleNumber:'AP 05 AB 3333',dropLocation:'Samalkot',driverMobile1:'9000333444',bags:5,weightKg:325,travelExpenses:250,dispatchValue:10400,paymentMethod:'Bank Transfer',paymentStatus:'DUE',paymentReceivedBy:''}
      ]
    },employee.cookie);
    assert.equal(buyerWithDisp.status,201);
    const bwdRow = (await call('data','GET',null,a.cookie)).data.sales.find(x=>x.id===buyerWithDisp.data.id);
    assert.equal(bwdRow.dispatches.length,2);
    assert.equal(bwdRow.dispatchedBags,10);
    assert.equal(bwdRow.dispatchedKg,650);
    assert.equal(bwdRow.totalTravelExpenses,55000);
    assert.equal(bwdRow.received,500000);
    // Delete DUE dispatch succeeds
    const dueDisp = bwdRow.dispatches.find(d=>d.paymentStatus==='DUE');
    assert.equal((await call('sales/'+buyerWithDisp.data.id+'/dispatches/'+dueDisp.id,'DELETE',{},employee.cookie)).status,200);
    // Sale/Buyer audit history: edit buyer, verify Recorded payment / Added dispatch / Edited dispatch / Edited buyer / Deleted dispatch, and tenant isolation
    assert.equal((await call('sales/'+sale.data.id,'PATCH',{buyer:'Sri Mill',location:'Eluru',vehicle:'AP 37 TC 1234',
      variety:'Common',bags:20,bagWeight:65,extraKg:0,price:2400,transport:500},employee.cookie)).status,200);
    assert.equal((await call('sales/'+sale.data.id+'/audit','GET',null,b.cookie)).status,404);
    const saleAuditA = (await call('sales/'+sale.data.id+'/audit','GET',null,a.cookie)).data.audit;
    assert.ok(saleAuditA.some(x=>x.action==='Recorded payment'));
    assert.ok(saleAuditA.some(x=>x.action==='Added dispatch'));
    assert.ok(saleAuditA.some(x=>x.action==='Edited dispatch #1' && x.changes.some(c=>c.field==='paymentStatus' && c.old==='DUE' && c.new==='PAID')));
    assert.ok(saleAuditA.some(x=>x.action==='Edited buyer' && x.changes.some(c=>c.field==='price' && c.old===2350 && c.new===2400)));
    const bwdAudit = (await call('sales/'+buyerWithDisp.data.id+'/audit','GET',null,a.cookie)).data.audit;
    assert.ok(bwdAudit.some(x=>x.action==='Deleted dispatch'));
    assert.equal((await call('data','GET',null,a.cookie)).data.sales.find(x=>x.id===buyerWithDisp.data.id).dispatches.length,1);
    // Team Member Co-owner role: create with PIN, verify owner-gated access, role toggle, self-disable guard
    assert.equal((await call('team','POST',{name:'BadRole',email:'badrole@example.com',password:'password123',role:'superadmin'},a.cookie)).status,400);
    assert.equal((await call('team','POST',{name:'Partner Co',email:'coowner@example.com',password:'password123',role:'co_owner',pin:'6543'},a.cookie)).status,201);
    const coTeamRow = (await call('data','GET',null,a.cookie)).data.team.find(t=>t.email==='coowner@example.com');
    assert.equal(coTeamRow.role,'co_owner'); assert.equal(coTeamRow.hasPin,true);
    const coLogin = await call('login','POST',{email:'coowner@example.com',password:'password123'});
    assert.equal(coLogin.status,200); assert.equal(coLogin.data.user.role,'co_owner');
    const coVerifyPin = await call('team/verify-pin','POST',{actedBy:coTeamRow.id,actorPin:'6543'},coLogin.cookie);
    assert.equal(coVerifyPin.status,200); assert.equal(coVerifyPin.data.actor.role,'co_owner');
    // Co-owner can manage settings & team; cannot disable self or change own role
    assert.equal((await call('settings','PUT',{name:'Farm A',bagWeight:65,marketFee:25,cashPercent:1,varieties:['Common','Grade A']},coLogin.cookie)).status,200);
    assert.equal((await call('team/'+coTeamRow.id,'PATCH',{active:false},coLogin.cookie)).status,400);
    assert.equal((await call('team/'+coTeamRow.id,'PATCH',{role:'employee'},coLogin.cookie)).status,400);
    // Owner can switch Co-owner role to employee and back
    assert.equal((await call('team/'+coTeamRow.id,'PATCH',{role:'employee'},a.cookie)).status,200);
    assert.equal((await call('settings','PUT',{name:'Farm A',bagWeight:65,marketFee:25,cashPercent:1,varieties:['Common','Grade A']},coLogin.cookie)).status,403);
    assert.equal((await call('team/'+coTeamRow.id,'PATCH',{role:'co_owner'},a.cookie)).status,200);
    assert.equal((await call('settings','PUT',{name:'Farm A',bagWeight:65,marketFee:25,cashPercent:1,varieties:['Common','Grade A']},coLogin.cookie)).status,200);
    assert.equal((await call('data','GET',null,b.cookie)).data.purchases.length,0);
    assert.equal((await call('purchases/'+id+'/audit','GET',null,b.cookie)).status,404);
    assert.equal((await call('purchases/'+id,'PATCH',{...entry,price:2250},b.cookie)).status,404);
    assert.equal((await call('purchases/'+id+'/payments','POST',{amount:10000,requestKey:'pay-two'},employee.cookie)).status,201);
    assert.equal((await call('purchases/'+id+'/payments','POST',{amount:10000,requestKey:'pay-two'},employee.cookie)).status,201);
    assert.equal((await call('purchases/'+id+'/payments','POST',{amount:100000,requestKey:'too-much'},employee.cookie)).status,400);
    assert.equal((await call('purchases/'+id,'PATCH',{...entry,price:2250},employee.cookie)).status,200);
    assert.equal((await call('purchases/'+id,'PATCH',{...entry,revision:1},employee.cookie)).status,409);
    const updated=(await call('data','GET',null,a.cookie)).data.purchases.find(x=>x.id===id);
    assert.equal(updated.revision,2);
    assert.equal(updated.paid,5000000);
    const history=(await call('purchases/'+id+'/audit','GET',null,a.cookie)).data.audit;
    assert.ok(history.some(x=>x.action==='Edited purchase' && x.userName==='Buyer' && x.changes.some(c=>c.field==='price' && c.old===2200 && c.new===2250)));
    assert.equal((await call('settings','PUT',{},employee.cookie)).status,403);
    // Helper to extract latest OTP code for an email from the test SQLite database
    const { DatabaseSync } = require('node:sqlite');
    const getLatestOtp = async mail => {
      const tmpDb = new DatabaseSync(path.join(dir, 'test.sqlite'), { readOnly: true });
      try {
        const row = tmpDb.prepare("SELECT html FROM email_logs WHERE event_type='password_reset_otp' AND recipients LIKE ? ORDER BY id DESC LIMIT 1").get('%' + mail + '%');
        if (!row) return '';
        const m = /OTP\)<\/td><td[^>]*>(\d{6})<\/td>/.exec(row.html) || /code to reset your PaddyLedger password: (\d{6})/.exec(row.html);
        return m ? m[1] : '';
      } finally { tmpDb.close(); }
    };
    // 2-step OTP password recovery: reject direct reset without OTP, reject wrong OTP, accept valid OTP, invalidate reuse
    assert.equal((await call('recover','POST',{email:'a@example.com',password:'newpassword123'})).status,400);
    assert.equal((await call('recover/request','POST',{email:'nobody@example.com'},null,'10.0.1.1')).status,200);
    assert.equal((await call('recover/request','POST',{email:'a@example.com'},null,'10.0.1.2')).status,200);
    const otpA = await getLatestOtp('a@example.com');
    assert.match(otpA, /^\d{6}$/);
    assert.equal((await call('recover','POST',{email:'a@example.com',code:'000000',password:'newpassword123'},null,'10.0.1.2')).status,401);
    const recovery=await call('recover','POST',{email:'a@example.com',code:otpA,password:'newpassword123'},null,'10.0.1.2');
    assert.equal(recovery.status,200);
    assert.equal((await call('recover','POST',{email:'a@example.com',code:otpA,password:'anotherpass123'},null,'10.0.1.2')).status,400);
    assert.equal((await call('me','GET',null,a.cookie)).status,401);
    assert.equal((await call('login','POST',{email:'a@example.com',password:'newpassword123'},null,'10.0.1.2')).status,200);
    // Admin portal route, first-time setup, portal role enforcement, and admin 2-step OTP password reset
    const adminPageRes = await fetch(base+'/admin', { signal:AbortSignal.timeout(5000) });
    assert.equal(adminPageRes.status, 200);
    assert.ok(adminPageRes.headers.get('strict-transport-security'));
    assert.ok(adminPageRes.headers.get('permissions-policy'));
    assert.ok(adminPageRes.headers.get('x-request-id'));
    const i18nRes = await fetch(base+'/i18n.js', { signal:AbortSignal.timeout(5000) });
    assert.equal(i18nRes.status, 200);
    assert.equal((await call('meta','GET')).data.hasAdmin, false);
    const adminSetup = await call('admin/setup','POST',{name:'Super Admin',email:'admin@example.com',password:'adminpass123'},null,'10.0.0.2');
    assert.equal(adminSetup.status, 201); assert.equal(adminSetup.data.code, undefined);
    assert.equal((await call('meta','GET')).data.hasAdmin, true);
    assert.equal((await call('admin/setup','POST',{name:'Second',email:'admin2@example.com',password:'adminpass123'},null,'10.0.0.2')).status, 409);
    assert.equal((await call('login','POST',{email:'a@example.com',password:'newpassword123',portal:'admin'},null,'10.0.0.2')).status, 403);
    assert.equal((await call('recover/request','POST',{email:'a@example.com',portal:'admin'},null,'10.0.1.3')).status, 403);
    assert.equal((await call('recover','POST',{email:'a@example.com',code:'123456',password:'anotherpass123',portal:'admin'},null,'10.0.1.3')).status, 403);
    assert.equal((await call('login','POST',{email:'admin@example.com',password:'adminpass123',portal:'admin'},null,'10.0.0.2')).status, 200);
    assert.equal((await call('recover/request','POST',{email:'admin@example.com',portal:'admin'},null,'10.0.1.4')).status, 200);
    const otpAdmin = await getLatestOtp('admin@example.com');
    assert.match(otpAdmin, /^\d{6}$/);
    assert.equal((await call('recover','POST',{email:'admin@example.com',code:otpAdmin,password:'newadminpass123',portal:'admin'},null,'10.0.1.4')).status, 200);
    assert.equal((await call('login','POST',{email:'admin@example.com',password:'newadminpass123',portal:'admin'},null,'10.0.0.2')).status, 200);
    // Rate limit enforcement on /api/recover/request (5 per 15 min per IP)
    for (let i = 0; i < 5; i++) {
      assert.equal((await call('recover/request','POST',{email:'rl@example.com'},null,'10.0.9.9')).status, 200);
    }
    assert.equal((await call('recover/request','POST',{email:'rl@example.com'},null,'10.0.9.9')).status, 429);
    // Notifications flow: trader payment/commitment, admin signup/request, admin update & custom notice, mark read
    const a2 = await call('login','POST',{email:'a@example.com',password:'newpassword123'},null,'10.0.0.2');
    assert.equal((await call('subscription/request','POST',{plan:'Monthly'},a2.cookie)).status, 201);
    const adminLogin = await call('login','POST',{email:'admin@example.com',password:'newadminpass123',portal:'admin'},null,'10.0.0.2');
    const adminData = (await call('admin','GET',null,adminLogin.cookie)).data;
    assert.ok(adminData.notifications.some(n => n.title === 'New company registered'));
    assert.ok(adminData.notifications.some(n => n.title === 'Subscription request'));
    const compA = adminData.companies.find(c => c.name === 'Farm A');
    assert.equal((await call('admin/companies/'+compA.id,'PATCH',{plan:'Monthly',expires:new Date(Date.now()+30*86400000).toISOString(),amount:999,active:true,note:'Thanks for renewing'},adminLogin.cookie)).status, 200);
    assert.equal((await call('admin/notifications','POST',{companyId:'all',title:'System update',body:'Maintenance tonight at 11 PM'},adminLogin.cookie)).status, 201);
    const traderNotifs = (await call('data','GET',null,a2.cookie)).data.notifications;
    assert.ok(traderNotifs.some(n => n.category === 'payment' && n.title === 'Payment recorded'));
    assert.ok(traderNotifs.some(n => n.category === 'reminder' && n.title === 'Commitment updated'));
    assert.ok(traderNotifs.some(n => n.category === 'admin' && n.body.includes('Thanks for renewing')));
    assert.ok(traderNotifs.some(n => n.category === 'admin' && n.title === 'System update'));
    assert.equal((await call('notifications/read','POST',{},a2.cookie)).status, 200);
    assert.ok((await call('data','GET',null,a2.cookie)).data.notifications.every(n => n.is_read === 1));
    assert.equal((await call('notifications/read','POST',{},adminLogin.cookie)).status, 200);
    assert.ok((await call('admin','GET',null,adminLogin.cookie)).data.notifications.every(n => n.is_read === 1));
    // Automated 3-language email verification
    const emailList = (await call('data','GET',null,a2.cookie)).data.emails;
    const purchaseMail = emailList.find(e => e.event_type === 'purchase_created' && e.recipients.includes('farmer@example.com'));
    assert.ok(purchaseMail);
    assert.ok(purchaseMail.recipients.includes('farmer@example.com'));
    assert.ok(purchaseMail.recipients.includes('a@example.com'));
    assert.ok(purchaseMail.recipients.includes('traderledgeradmin@gmail.com'));
    assert.ok(emailList.some(e => e.event_type === 'payment_recorded'));
    assert.ok(emailList.some(e => e.event_type === 'commitment_updated'));
    assert.ok(emailList.some(e => e.event_type === 'purchase_updated'));
    const fullMail = (await call('emails/'+purchaseMail.id,'GET',null,a2.cookie)).data.email;
    assert.ok(fullMail.html.includes('తెలుగు'));
    assert.ok(fullMail.html.includes('हिन्दी'));
    assert.ok(fullMail.html.includes('data-email-lang="en"'));
    assert.ok(fullMail.html.includes('/logo.png'));
    const logoRes = await fetch(base+'/logo.png', { signal:AbortSignal.timeout(5000) });
    assert.equal(logoRes.status, 200);
    assert.ok(logoRes.headers.get('content-type').includes('image/png'));
    const gifRes = await fetch(base+'/festivals/harvest.gif', { signal:AbortSignal.timeout(5000) });
    assert.equal(gifRes.status, 200);
    assert.ok(gifRes.headers.get('content-type').includes('image/gif'));
    const gifBuf = Buffer.from(await gifRes.arrayBuffer());
    assert.equal(gifBuf.subarray(0, 6).toString('ascii'), 'GIF89a');
    assert.equal((await call('emails/'+purchaseMail.id,'GET',null,b.cookie)).status, 404);
    const webViewRes = await fetch(base+'/email/'+purchaseMail.view_token, { signal:AbortSignal.timeout(5000) });
    assert.equal(webViewRes.status, 200);
    assert.ok((await webViewRes.text()).includes('email-view.js'));
    assert.equal((await call('admin/email-settings','PUT',{companyEmail:'traderledgeradmin@gmail.com',smtpHost:'smtp.gmail.com',smtpPort:465,smtpUser:'traderledgeradmin@gmail.com',smtpPass:'supersecretapppass',autoPaymentAlerts:true,autoFestivalGreetings:true},adminLogin.cookie)).status, 200);
    // Verify SMTP password is encrypted at rest (enc:v1:...)
    {
      const checkDb = new DatabaseSync(path.join(dir, 'test.sqlite'), { readOnly: true });
      try {
        const ps = checkDb.prepare("SELECT value FROM platform_settings WHERE key='email'").get();
        const parsed = JSON.parse(ps.value);
        assert.ok(parsed.smtpPass.startsWith('enc:v1:'), 'smtpPass must be encrypted at rest');
        assert.ok(!parsed.smtpPass.includes('supersecretapppass'));
      } finally { checkDb.close(); }
    }
    // Health, readiness & admin metrics endpoints
    const healthRes = await call('health', 'GET');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.status, 'ok');
    assert.equal(healthRes.data.storage, 'sqlite');
    const readyRes = await call('ready', 'GET');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.data.ready, true);
    assert.equal((await call('admin/metrics', 'GET', null, a2.cookie)).status, 403);
    const metricsRes = await call('admin/metrics', 'GET', null, adminLogin.cookie);
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.data.requests.total > 0);
    assert.ok(metricsRes.data.cache);
    assert.ok(metricsRes.data.emailQueue);
    assert.equal((await call('admin/festivals/send','POST',{festivalId:'sankranti'},adminLogin.cookie)).status, 201);
    assert.equal((await call('admin/reminders/run','POST',{},adminLogin.cookie)).status, 200);
    const adminEmails = (await call('admin','GET',null,adminLogin.cookie)).data.emails;
    const festMailEntry = adminEmails.find(e => e.event_type === 'festival_sankranti');
    assert.ok(festMailEntry);
    const fullFestMail = (await call('emails/'+festMailEntry.id,'GET',null,adminLogin.cookie)).data.email;
    assert.ok(fullFestMail.html.includes('/logo.png'));
    assert.ok(fullFestMail.html.includes('/festivals/harvest.gif'));
    // Enriched admin console: platformStats, company drill-down, reset owner password
    const adminOverview = (await call('admin','GET',null,adminLogin.cookie)).data;
    assert.ok(adminOverview.platformStats.totalCompanies >= 2);
    assert.ok(adminOverview.platformStats.totalPurchases >= 1);
    const enrichedA = adminOverview.companies.find(c => c.id === compA.id);
    assert.equal(enrichedA.ownerEmail, 'a@example.com');
    assert.equal(enrichedA.purchaseCount, 4);
    const compDetail = (await call('admin/companies/'+compA.id,'GET',null,adminLogin.cookie)).data;
    assert.equal(compDetail.recentPurchases.length, 4);
    assert.equal(compDetail.team.length, 4);
    assert.equal((await call('admin/companies/'+compA.id+'/reset-owner-password','POST',{password:'ownerreset123'},adminLogin.cookie)).status, 200);
    const a3 = await call('login','POST',{email:'a@example.com',password:'ownerreset123'},null,'10.0.0.3');
    assert.equal(a3.status, 200);

    // Scenario A: Individual Installment CC (manual cooling period; user controls CC per installment)
    const todayIso = new Date().toISOString();
    const tomorrowIso = new Date(Date.now() + 86400000).toISOString();
    const afterCoolingIso = new Date(Date.now() + 10 * 86400000).toISOString();
    const baseFiveLakh = {
      farmer: 'Venkatesh', location: 'Guntur', phone: '9848055667', price: 2000, bags: 250, bagWeight: 100, extraKg: 0,
      variety: 'Common', feesApplicable: false, ccOnGpv: false, cashPercent: 1, purchaseAt: todayIso,
      actorPin: '4321'
    };
    // Manual cooling period: +10 day installment with CC checked is allowed
    const manualCcRes = await call('purchases', 'POST', {
      ...baseFiveLakh,
      installments: [{ amount: 300000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: true, ccPercent: 1 }]
    }, a3.cookie, '10.0.0.4');
    assert.equal(manualCcRes.status, 201);
    const manualCcPurchase = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === manualCcRes.data.id);
    assert.equal(manualCcPurchase.installments[0].ccApplicable, true);
    assert.equal(manualCcPurchase.installments[0].ccAmount, 300000);
    // Reject installments exceeding GPV
    const badCap = await call('purchases', 'POST', {
      ...baseFiveLakh,
      installments: [{ amount: 500001, method: 'Cash', status: 'DUE', scheduledAt: todayIso, ccApplicable: false }]
    }, a3.cookie, '10.0.0.4');
    assert.equal(badCap.status, 400);
    // Valid 3-installment purchase
    const instRes = await call('purchases', 'POST', {
      ...baseFiveLakh,
      installments: [
        { amount: 100000, method: 'Cash', status: 'PAID', scheduledAt: todayIso, ccApplicable: true, ccPercent: 1 },
        { amount: 100000, method: 'UPI', status: 'DUE', scheduledAt: tomorrowIso, ccApplicable: true, ccPercent: 1 },
        { amount: 300000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, ccPercent: 1 }
      ]
    }, a3.cookie, '10.0.0.4');
    assert.equal(instRes.status, 201);
    const pInst = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === instRes.data.id);
    assert.equal(pInst.gross, 50000000);
    assert.equal(pInst.ccOnGpv, false);
    assert.equal(pInst.cash, 200000);
    assert.equal(pInst.net, 49800000);
    assert.equal(pInst.paid, 9900000);
    assert.equal(pInst.due, 39900000);
    assert.equal(pInst.status, 'Partially Paid');
    assert.equal(pInst.installments.length, 3);
    assert.equal(pInst.installments[0].ccAmount, 100000);
    assert.equal(pInst.installments[0].netAmount, 9900000);
    assert.equal(pInst.installments[1].ccAmount, 100000);
    assert.equal(pInst.installments[2].ccAmount, 0);
    assert.equal(pInst.installments[2].netAmount, 30000000);
    // Prevent duplicate CC on edit
    assert.equal((await call('purchases/' + pInst.id, 'PATCH', { ...baseFiveLakh, ccOnGpv: true }, a3.cookie, '10.0.0.4')).status, 400);
    // Mark Installment #2 as Paid
    const inst2Id = pInst.installments[1].id;
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + inst2Id + '/pay', 'PATCH', {
      scheduledAt: tomorrowIso, method: 'UPI', ccApplicable: true, ccPercent: 1, actorPin: '4321'
    }, a3.cookie, '10.0.0.4')).status, 200);
    const pAfterPay2 = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === pInst.id);
    assert.equal(pAfterPay2.paid, 19800000);
    assert.equal(pAfterPay2.due, 30000000);
    assert.equal(pAfterPay2.payments.length, 2);
    // Refuse deleting PAID installment
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + inst2Id, 'DELETE', { actorPin: '4321' }, a3.cookie, '10.0.0.4')).status, 400);
    // Add a DUE installment exceeding GPV -> 400
    assert.equal((await call('purchases/' + pInst.id + '/installments', 'POST', {
      amount: 1, method: 'Cash', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '4321'
    }, a3.cookie, '10.0.0.4')).status, 400);
    // Delete DUE installment #3 -> 200, then re-add it via POST -> 201
    const inst3Id = pAfterPay2.installments[2].id;
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + inst3Id, 'DELETE', { actorPin: '4321' }, a3.cookie, '10.0.0.4')).status, 200);
    const reAdd = await call('purchases/' + pInst.id + '/installments', 'POST', {
      amount: 300000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '4321', requestKey: 'inst-readd-idemp-1'
    }, a3.cookie, '10.0.0.4');
    assert.equal(reAdd.status, 201);
    const reAddDup = await call('purchases/' + pInst.id + '/installments', 'POST', {
      amount: 300000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '4321', requestKey: 'inst-readd-idemp-1'
    }, a3.cookie, '10.0.0.4');
    assert.equal(reAddDup.status, 201);
    assert.equal(reAddDup.data.id, reAdd.data.id);
    assert.equal(reAddDup.data.deduplicated, true);
    const pAfterReAdd = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === pInst.id);
    assert.equal(pAfterReAdd.installments.length, 3);
    assert.equal(pAfterReAdd.due, 30000000);
    // Edit individual installments via PATCH: reject wrong PIN (401) and exceeding GPV (400)
    const editedInst3Id = pAfterReAdd.installments[2].id;
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + editedInst3Id, 'PATCH', {
      amount: 200000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '9999'
    }, a3.cookie, '10.0.0.4')).status, 401);
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + editedInst3Id, 'PATCH', {
      amount: 300001, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '4321'
    }, a3.cookie, '10.0.0.4')).status, 400);
    // Edit DUE installment #3: ₹3,00,000 -> ₹2,00,000 (leaves ₹1,00,000 unallocated from Net Payable)
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + editedInst3Id, 'PATCH', {
      amount: 200000, method: 'Bank Transfer', status: 'DUE', scheduledAt: afterCoolingIso, ccApplicable: false, actorPin: '4321'
    }, a3.cookie, '10.0.0.4')).status, 200);
    const pAfterEditDue = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === pInst.id);
    assert.equal(pAfterEditDue.installments[2].amount, 20000000);
    assert.equal(pAfterEditDue.due, 30000000);
    const allocatedAfterEdit = pAfterEditDue.installments.reduce((sum, x) => sum + Number(x.netAmount || 0), 0);
    assert.equal(pAfterEditDue.net - allocatedAfterEdit, 10000000);
    const instAudit1 = (await call('purchases/' + pInst.id + '/audit', 'GET', null, a3.cookie)).data.audit;
    assert.ok(instAudit1.some(a => a.action === 'Edited installment #3' && a.changes.some(c => c.field === 'instAmount' && c.old === 30000000 && c.new === 20000000)));
    // Edit PAID installment #2: change amount, method, and disable CC -> linked payment stays in sync
    assert.equal((await call('purchases/' + pInst.id + '/installments/' + inst2Id, 'PATCH', {
      amount: 80000, method: 'Bank Transfer', status: 'PAID', scheduledAt: tomorrowIso, ccApplicable: false, actorPin: '4321'
    }, a3.cookie, '10.0.0.4')).status, 200);
    const pAfterEditPaid = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === pInst.id);
    const updatedInst2 = pAfterEditPaid.installments.find(x => x.id === inst2Id);
    const linkedPay2 = pAfterEditPaid.payments.find(x => x.id === updatedInst2.paymentId);
    assert.ok(linkedPay2);
    assert.equal(linkedPay2.amount, 8000000);
    assert.equal(linkedPay2.method, 'Bank Transfer');
    assert.equal(linkedPay2.ccApplicable, false);
    assert.equal(pAfterEditPaid.paid, 17900000); // 99,000 + 80,000
    assert.equal(pAfterEditPaid.cash, 100000); // only inst #1 has CC now
    const instAudit2 = (await call('purchases/' + pInst.id + '/audit', 'GET', null, a3.cookie)).data.audit;
    assert.ok(instAudit2.some(a => a.action === 'Edited installment #2' && a.changes.some(c => c.field === 'instAmount' && c.old === 10000000 && c.new === 8000000) && a.changes.some(c => c.field === 'instMethod' && c.old === 'UPI' && c.new === 'Bank Transfer')));

    // Scenario B: CC on GPV priority (prevents duplicate CC even if payload sets installment ccApplicable: true)
    const gpvRes = await call('purchases', 'POST', {
      ...baseFiveLakh,
      ccOnGpv: true,
      installments: [
        { amount: 100000, method: 'Cash', status: 'PAID', scheduledAt: todayIso, ccApplicable: true, ccPercent: 1 },
        { amount: 100000, method: 'UPI', status: 'DUE', scheduledAt: tomorrowIso, ccApplicable: true, ccPercent: 1 }
      ]
    }, a3.cookie, '10.0.0.5');
    assert.equal(gpvRes.status, 201);
    const pGpv = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === gpvRes.data.id);
    assert.equal(pGpv.ccOnGpv, true);
    assert.equal(pGpv.cash, 500000);
    assert.equal(pGpv.net, 49500000);
    assert.equal(pGpv.installments[0].ccApplicable, false);
    assert.equal(pGpv.installments[0].ccAmount, 0);
    assert.equal(pGpv.installments[1].ccApplicable, false);
    assert.equal(pGpv.installments[1].ccAmount, 0);
    assert.equal(pGpv.paid, 10000000);
    assert.equal(pGpv.due, 39500000);

    // Extra KG's Limit for BAG setting (enabled by default at 15 kg, per company) & market fee calculation
    assert.equal((await call('data', 'GET', null, b.cookie)).data.company.settings.extraKgFeeEnabled, true);
    assert.equal((await call('data', 'GET', null, b.cookie)).data.company.settings.extraKgThreshold, 15);
    assert.equal((await call('settings', 'PUT', {
      name: 'Farm B', bagWeight: 65, marketFee: 23, cashPercent: 1,
      extraKgFeeEnabled: false, extraKgThreshold: 15, varieties: ['Common', 'Grade A', 'Basmati']
    }, b.cookie, '10.0.0.7')).status, 200);
    assert.equal((await call('settings', 'PUT', {
      name: 'Farm A', bagWeight: 65, marketFee: 23, cashPercent: 1,
      extraKgFeeEnabled: true, extraKgThreshold: 15, varieties: ['Common', 'Grade A']
    }, a3.cookie, '10.0.0.6')).status, 200);
    assert.equal((await call('data', 'GET', null, a3.cookie)).data.company.settings.extraKgFeeEnabled, true);
    assert.equal((await call('data', 'GET', null, a3.cookie)).data.company.settings.extraKgThreshold, 15);
    assert.equal((await call('data', 'GET', null, b.cookie)).data.company.settings.extraKgFeeEnabled, false);
    const feeBase = { farmer: 'Satish', location: 'Kakinada', phone: '9848066778', price: 2000, bags: 40, bagWeight: 65, variety: 'Common', feesApplicable: true, marketFeeRate: 23, ccOnGpv: false, actorPin: '4321' };
    const r10 = await call('purchases', 'POST', { ...feeBase, extraKg: 10 }, a3.cookie, '10.0.0.6');
    const r15 = await call('purchases', 'POST', { ...feeBase, extraKg: 15 }, a3.cookie, '10.0.0.6');
    const r30 = await call('purchases', 'POST', { ...feeBase, extraKg: 30 }, a3.cookie, '10.0.0.6');
    assert.equal(r10.status, 201); assert.equal(r15.status, 201); assert.equal(r30.status, 201);
    const aRows = (await call('data', 'GET', null, a3.cookie)).data.purchases;
    const p10 = aRows.find(x => x.id === r10.data.id);
    const p15 = aRows.find(x => x.id === r15.data.id);
    const p30 = aRows.find(x => x.id === r30.data.id);
    assert.equal(p10.totalKg, 2610); assert.equal(p10.extraFeeBag, 0); assert.equal(p10.feeBags, 40); assert.equal(p10.marketFee, 92000);
    assert.equal(p15.totalKg, 2615); assert.equal(p15.quintals, 26.15); assert.equal(p15.bags, 40); assert.equal(p15.extraKg, 15);
    assert.equal(p15.extraFeeBag, 1); assert.equal(p15.feeBags, 41); assert.equal(p15.marketFee, 94300);
    assert.equal(p30.totalKg, 2630); assert.equal(p30.bags, 40); assert.equal(p30.extraKg, 30);
    assert.equal(p30.extraFeeBag, 1); assert.equal(p30.feeBags, 41); assert.equal(p30.marketFee, 94300);
    // Edit 40+10 kg -> 40+15 kg and verify audit history tracks feeBags & marketFee
    assert.equal((await call('purchases/' + p10.id, 'PATCH', { ...feeBase, extraKg: 15 }, a3.cookie, '10.0.0.6')).status, 200);
    const p10Edited = (await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === p10.id);
    assert.equal(p10Edited.extraFeeBag, 1); assert.equal(p10Edited.feeBags, 41); assert.equal(p10Edited.marketFee, 94300);
    const p10Audit = (await call('purchases/' + p10.id + '/audit', 'GET', null, a3.cookie)).data.audit;
    assert.ok(p10Audit.some(a => Array.isArray(a.changes) && a.changes.some(c => c.field === 'feeBags' && c.old === 40 && c.new === 41)));
    assert.ok(p10Audit.some(a => Array.isArray(a.changes) && a.changes.some(c => c.field === 'marketFee' && c.old === 92000 && c.new === 94300)));
    // Company B remains unaffected (setting disabled)
    const b30 = await call('purchases', 'POST', { farmer: 'B Farmer', location: 'Eluru', phone: '9848077889', price: 2000, bags: 40, bagWeight: 65, extraKg: 30, variety: 'Common', feesApplicable: true, marketFeeRate: 23, ccOnGpv: false }, b.cookie, '10.0.0.7');
    assert.equal(b30.status, 201);
    const pb30 = (await call('data', 'GET', null, b.cookie)).data.purchases.find(x => x.id === b30.data.id);
    assert.equal(pb30.extraFeeBag, 0); assert.equal(pb30.feeBags, 40); assert.equal(pb30.marketFee, 92000);
    // Change Company A threshold to 20 kg -> 15 kg no longer adds fee bag, 20 kg does
    assert.equal((await call('settings', 'PUT', {
      name: 'Farm A', bagWeight: 65, marketFee: 23, cashPercent: 1,
      extraKgFeeEnabled: true, extraKgThreshold: 20, varieties: ['Common', 'Grade A']
    }, a3.cookie, '10.0.0.6')).status, 200);
    const r20_15 = await call('purchases', 'POST', { ...feeBase, extraKg: 15 }, a3.cookie, '10.0.0.6');
    const r20_20 = await call('purchases', 'POST', { ...feeBase, extraKg: 20 }, a3.cookie, '10.0.0.6');
    const aRows2 = (await call('data', 'GET', null, a3.cookie)).data.purchases;
    assert.equal(aRows2.find(x => x.id === r20_15.data.id).feeBags, 40);
    assert.equal(aRows2.find(x => x.id === r20_20.data.id).feeBags, 41);
    // Pagination & cached dashboard summary invalidation
    const pagedPurchases = await call('purchases?page=1&limit=2', 'GET', null, a3.cookie);
    assert.equal(pagedPurchases.status, 200);
    assert.equal(pagedPurchases.data.items.length, 2);
    assert.equal(pagedPurchases.data.page, 1);
    assert.equal(pagedPurchases.data.limit, 2);
    assert.ok(pagedPurchases.data.total >= 5);
    const pagedSales = await call('sales?page=1&limit=1', 'GET', null, a3.cookie);
    assert.equal(pagedSales.status, 200);
    assert.equal(pagedSales.data.items.length, 1);
    const sum1 = await call('dashboard/summary', 'GET', null, a3.cookie);
    assert.equal(sum1.status, 200);
    assert.equal(sum1.data.cached, false);
    const sum2 = await call('dashboard/summary', 'GET', null, a3.cookie);
    assert.equal(sum2.status, 200);
    assert.equal(sum2.data.cached, true);
    const countBefore = sum2.data.purchaseCount;
    assert.equal((await call('purchases', 'POST', { ...feeBase, extraKg: 5, requestKey: 'cache-inv-test' }, a3.cookie, '10.0.0.6')).status, 201);
    const sum3 = await call('dashboard/summary', 'GET', null, a3.cookie);
    assert.equal(sum3.status, 200);
    assert.equal(sum3.data.cached, false);
    assert.equal(sum3.data.purchaseCount, countBefore + 1);

    // Manual Subscription Payment System (14-day trial + Monthly ₹799, 6 Months ₹5,499, Annually ₹9,999)
    const initDataA = (await call('data', 'GET', null, a3.cookie)).data;
    assert.equal(initDataA.subscriptionPricing.trialDays, 14);
    const spMap = Object.fromEntries(initDataA.subscriptionPricing.plans.map(x => [x.name, x]));
    assert.equal(spMap['Monthly'].price, 79900); assert.equal(spMap['Monthly'].durationDays, 30);
    assert.equal(spMap['6 Months'].price, 549900); assert.equal(spMap['6 Months'].durationDays, 180);
    assert.equal(spMap['Annually'].price, 999900); assert.equal(spMap['Annually'].durationDays, 365);
    assert.ok(initDataA.bankDetails && initDataA.bankDetails.accountHolder);
    // Check 14-day free trial on signup for Farm B
    const bExpDays = Math.round((Date.parse((await call('data', 'GET', null, b.cookie)).data.company.expires) - Date.now()) / 86400000);
    assert.ok(bExpDays >= 13 && bExpDays <= 14, 'Signup must give a 14-day free trial, got ' + bExpDays);
    // Non-admin cannot edit bank details
    assert.equal((await call('admin/bank-details', 'PUT', {
      accountHolder: 'Fake', accountNumber: '123', ifsc: 'FAKE0001', bankName: 'X', branch: 'Y', upiId: 'x@upi'
    }, a3.cookie)).status, 403);
    // Admin updates bank details
    assert.equal((await call('admin/bank-details', 'PUT', {
      accountHolder: 'PaddyLedger Agro Pvt Ltd', accountNumber: '123456789012',
      ifsc: 'HDFC0001234', bankName: 'HDFC Bank', branch: 'Guntur Main', upiId: 'paddyledger@hdfcbank'
    }, adminLogin.cookie)).status, 200);
    const updatedBank = (await call('data', 'GET', null, a3.cookie)).data.bankDetails;
    assert.equal(updatedBank.accountNumber, '123456789012');
    assert.equal(updatedBank.ifsc, 'HDFC0001234');
    // Tiny valid 1x1 PNG receipt & forged payload
    const validPngB64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const forgedB64 = 'data:image/png;base64,' + Buffer.from('NOT_A_REAL_PNG').toString('base64');
    const payBase = { plan: 'Monthly', paymentMode: 'UPI', utrNumber: 'UTR436123456', paidAt: new Date().toISOString(), notes: 'Monthly renewal', receiptName: 'receipt.png', receiptMime: 'image/png', receiptBase64: validPngB64, requestKey: 'sub-pay-req-1' };
    // Reject employee, missing/invalid plan, invalid mode, invalid UTR, and forged receipt bytes
    assert.equal((await call('subscription/payments', 'POST', payBase, employee.cookie)).status, 403);
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, plan: '' }, a3.cookie)).status, 400);
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, plan: 'Quarterly' }, a3.cookie)).status, 400);
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, paymentMode: 'Crypto' }, a3.cookie)).status, 400);
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, utrNumber: '12' }, a3.cookie)).status, 400);
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, receiptBase64: forgedB64 }, a3.cookie)).status, 400);
    const expiryBefore = (await call('data', 'GET', null, a3.cookie)).data.company.expires;
    // Valid Monthly submission creates Pending payment (₹799) & does NOT extend expiry yet
    const sub1 = await call('subscription/payments', 'POST', payBase, a3.cookie);
    assert.equal(sub1.status, 201);
    assert.equal(sub1.data.status, 'Pending');
    assert.equal(sub1.data.plan, 'Monthly');
    assert.equal(sub1.data.amount, 79900);
    assert.equal(sub1.data.durationDays, 30);
    const sub1Id = sub1.data.id;
    // Idempotent requestKey deduplication
    const sub1DupKey = await call('subscription/payments', 'POST', payBase, a3.cookie);
    assert.equal(sub1DupKey.status, 201);
    assert.equal(sub1DupKey.data.id, sub1Id);
    assert.equal(sub1DupKey.data.deduplicated, true);
    // Duplicate UTR rejected with 409
    assert.equal((await call('subscription/payments', 'POST', { ...payBase, requestKey: 'sub-pay-req-2' }, a3.cookie)).status, 409);
    assert.equal((await call('data', 'GET', null, a3.cookie)).data.company.expires, expiryBefore);
    // Tenant isolation on receipt & invoice
    const receiptA = await fetch(base + '/api/subscription/payments/' + sub1Id + '/receipt', { headers: { Cookie: a3.cookie }, signal: AbortSignal.timeout(5000) });
    assert.equal(receiptA.status, 200);
    assert.equal(receiptA.headers.get('content-type'), 'image/png');
    assert.equal(receiptA.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(receiptA.headers.get('content-security-policy').includes('sandbox'));
    assert.equal((await fetch(base + '/api/subscription/payments/' + sub1Id + '/receipt', { headers: { Cookie: b.cookie }, signal: AbortSignal.timeout(5000) })).status, 404);
    assert.equal((await call('subscription/payments/' + sub1Id + '/invoice', 'GET', null, a3.cookie)).status, 400);
    // Admin rejects without reason -> 400; rejects with reason -> 200, expiry unchanged, audit logged
    assert.equal((await call('admin/subscription-payments/' + sub1Id + '/reject', 'PATCH', { adminNote: '' }, adminLogin.cookie)).status, 400);
    assert.equal((await call('admin/subscription-payments/' + sub1Id + '/reject', 'PATCH', { adminNote: 'UTR not found in bank statement' }, adminLogin.cookie)).status, 200);
    assert.equal((await call('data', 'GET', null, a3.cookie)).data.company.expires, expiryBefore);
    // Resubmit Monthly with new UTR, admin approves -> activates/renews for 30 days & generates ₹799 invoice
    const sub2 = await call('subscription/payments', 'POST', { ...payBase, utrNumber: 'UTR999888777', requestKey: 'sub-pay-req-3' }, a3.cookie);
    assert.equal(sub2.status, 201);
    const sub2Id = sub2.data.id;
    const approve1 = await call('admin/subscription-payments/' + sub2Id + '/approve', 'PATCH', { adminNote: 'Matched HDFC statement' }, adminLogin.cookie);
    assert.equal(approve1.status, 200);
    assert.equal(approve1.data.plan, 'Monthly');
    assert.equal(approve1.data.durationDays, 30);
    assert.match(approve1.data.invoiceNumber, /^PL-INV-\d{6}-\d{4}$/);
    const diffDays1 = Math.round((Date.parse(approve1.data.periodEnd) - Date.parse(approve1.data.periodStart)) / 86400000);
    assert.equal(diffDays1, 30);
    // Double approve rejected with 409
    assert.equal((await call('admin/subscription-payments/' + sub2Id + '/approve', 'PATCH', { adminNote: 'Again' }, adminLogin.cookie)).status, 409);
    const dataAfterApprove = (await call('data', 'GET', null, a3.cookie)).data;
    assert.equal(dataAfterApprove.company.plan, 'Monthly');
    assert.equal(dataAfterApprove.company.expires, approve1.data.periodEnd);
    assert.equal(dataAfterApprove.manualPayments.find(x => x.id === sub2Id).maintenanceFee, 0);
    assert.ok(dataAfterApprove.subscriptionAudit.some(x => x.action === 'Submitted payment'));
    assert.ok(dataAfterApprove.subscriptionAudit.some(x => x.action === 'Rejected payment'));
    assert.ok(dataAfterApprove.subscriptionAudit.some(x => x.action === 'Approved payment'));
    // Download invoice HTML & verify tenant isolation
    const invRes = await fetch(base + '/api/subscription/payments/' + sub2Id + '/invoice?download=1', { headers: { Cookie: a3.cookie }, signal: AbortSignal.timeout(5000) });
    assert.equal(invRes.status, 200);
    assert.ok(invRes.headers.get('content-disposition').includes('attachment'));
    const invHtml = await invRes.text();
    assert.ok(invHtml.includes(approve1.data.invoiceNumber));
    assert.ok(invHtml.includes('799.00'));
    assert.ok(!invHtml.includes('Maintenance Charges'));
    assert.ok(invHtml.includes('UTR999888777'));
    assert.equal((await fetch(base + '/api/subscription/payments/' + sub2Id + '/invoice', { headers: { Cookie: b.cookie }, signal: AbortSignal.timeout(5000) })).status, 404);
    // 6 Months plan (₹5,499, +180 days)
    const sub3 = await call('subscription/payments', 'POST', { ...payBase, plan: '6 Months', paymentMode: 'NEFT', utrNumber: 'NEFT11223344', requestKey: 'sub-pay-req-4' }, a3.cookie);
    assert.equal(sub3.status, 201);
    assert.equal(sub3.data.amount, 549900);
    assert.equal(sub3.data.durationDays, 180);
    const approve2 = await call('admin/subscription-payments/' + sub3.data.id + '/approve', 'PATCH', { adminNote: '6 months verified' }, adminLogin.cookie);
    assert.equal(approve2.status, 200);
    assert.equal(approve2.data.plan, '6 Months');
    assert.equal(approve2.data.periodStart, approve1.data.periodEnd);
    assert.equal(Math.round((Date.parse(approve2.data.periodEnd) - Date.parse(approve1.data.periodEnd)) / 86400000), 180);
    // Annually plan (₹9,999, +365 days)
    const sub4 = await call('subscription/payments', 'POST', { ...payBase, plan: 'Annually', paymentMode: 'RTGS', utrNumber: 'RTGS55667788', requestKey: 'sub-pay-req-5' }, a3.cookie);
    assert.equal(sub4.status, 201);
    assert.equal(sub4.data.amount, 999900);
    assert.equal(sub4.data.durationDays, 365);
    const approve3 = await call('admin/subscription-payments/' + sub4.data.id + '/approve', 'PATCH', { adminNote: 'Annual verified' }, adminLogin.cookie);
    assert.equal(approve3.status, 200);
    assert.equal(approve3.data.plan, 'Annually');
    assert.equal(approve3.data.periodStart, approve2.data.periodEnd);
    assert.equal(Math.round((Date.parse(approve3.data.periodEnd) - Date.parse(approve2.data.periodEnd)) / 86400000), 365);
    const invAnn = await (await fetch(base + '/api/subscription/payments/' + sub4.data.id + '/invoice', { headers: { Cookie: a3.cookie }, signal: AbortSignal.timeout(5000) })).text();
    assert.ok(invAnn.includes('Annually Subscription'));
    assert.ok(invAnn.includes('9,999.00'));
    assert.ok(invAnn.includes('365 days'));

    // Delete Employee + Delete Purchase + Delete Buyer + Permanent BIN Archive
    // 1. Delete Purchase (requires active actor/PIN)
    const delTargetPur = await call('purchases', 'POST', {
      farmer: 'ToDeleteFarmer', location: 'VZG', phone: '9848099887', price: 2100, bags: 10, bagWeight: 65, extraKg: 0,
      variety: 'Common', feesApplicable: false, ccOnGpv: false, actorPin: '4321'
    }, a3.cookie, '10.0.0.9');
    assert.equal(delTargetPur.status, 201);
    const delPurId = delTargetPur.data.id;
    assert.equal((await call('purchases/' + delPurId, 'DELETE', { actorPin: '9999' }, a3.cookie)).status, 401);
    assert.equal((await call('purchases/' + delPurId, 'DELETE', { actorPin: '4321' }, a3.cookie)).status, 200);
    assert.ok(!(await call('data', 'GET', null, a3.cookie)).data.purchases.some(x => x.id === delPurId));

    // 2. Delete Buyer / Sale (cascades dispatches & logs to BIN)
    const delTargetSale = await call('sales', 'POST', {
      buyer: 'ToDeleteBuyer', location: 'VJA', phone: '9848077665', variety: 'Common', price: 2200, bags: 5, bagWeight: 65, extraKg: 0, transport: 0,
      dispatches: [{ vehicleNumber: 'AP 16 ZZ 0001', dropLocation: 'VJA Mill', driverMobile1: '9000123456', bags: 5, weightKg: 325, travelExpenses: 100, dispatchValue: 7150, paymentMethod: 'Cash', paymentStatus: 'DUE' }]
    }, a3.cookie, '10.0.0.9');
    assert.equal(delTargetSale.status, 201);
    assert.equal((await call('sales/' + delTargetSale.data.id, 'DELETE', {}, a3.cookie)).status, 200);
    assert.ok(!(await call('data', 'GET', null, a3.cookie)).data.sales.some(x => x.id === delTargetSale.data.id));

    // 3. Delete Employee (soft-delete preserves FK on existing purchases, revokes session, frees email)
    assert.equal((await call('team/' + a3.data.user.id, 'DELETE', {}, a3.cookie)).status, 400); // cannot delete self
    assert.equal((await call('team/' + employee.data.user.id, 'DELETE', {}, employee.cookie)).status, 403); // employee cannot delete
    assert.equal((await call('team/' + employee.data.user.id, 'DELETE', {}, a3.cookie)).status, 200);
    assert.ok(!(await call('data', 'GET', null, a3.cookie)).data.team.some(x => x.id === employee.data.user.id));
    assert.equal((await call('me', 'GET', null, employee.cookie)).status, 401);
    assert.equal((await call('login', 'POST', { email: 'buyer@example.com', password: 'password123' })).status, 401);
    // Original purchase created by deleted employee still exists with their name
    assert.equal((await call('data', 'GET', null, a3.cookie)).data.purchases.find(x => x.id === id).employee, 'Buyer');
    // Re-creating a new team member with the freed email works
    assert.equal((await call('team', 'POST', { name: 'New Buyer', email: 'buyer@example.com', password: 'password123', role: 'employee' }, a3.cookie)).status, 201);

    // 4. Verify BIN contains permanent entries for installment, dispatch, purchase, sale, and employee
    const binA = (await call('bin', 'GET', null, a3.cookie)).data;
    assert.ok(binA.items.some(r => r.entityType === 'employee' && r.title === 'Buyer' && r.deletedByName && r.deletedAt));
    assert.ok(binA.items.some(r => r.entityType === 'purchase' && r.entityId === delPurId && r.snapshot.farmer === 'ToDeleteFarmer'));
    assert.ok(binA.items.some(r => r.entityType === 'sale' && r.entityId === delTargetSale.data.id && r.snapshot.buyer === 'ToDeleteBuyer' && Array.isArray(r.snapshot.audit)));
    assert.ok(binA.items.some(r => r.entityType === 'installment'));
    assert.ok(binA.items.some(r => r.entityType === 'dispatch'));
    // Tenant isolation & permanence (no DELETE endpoints for BIN)
    assert.equal((await call('bin', 'GET', null, b.cookie)).data.total, 0);
    assert.equal((await call('bin', 'DELETE', {}, a3.cookie)).status, 404);
    assert.equal((await call('bin/' + binA.items[0].id, 'DELETE', {}, a3.cookie)).status, 404);
    assert.equal((await call('bin?type=employee', 'GET', null, a3.cookie)).data.items.length, 1);
  } finally {
    child.kill();
    await new Promise(resolve=>child.exitCode!==null ? resolve() : child.once('exit',resolve));
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

test('Workspace screens render with sample records', () => {
  const vm=require('node:vm');
  const elements={
    '#app':{innerHTML:''},
    '#modal':{open:false,addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}},
    '#modal-content':{innerHTML:''}
  };
  const document={querySelector(s){return elements[s] || null;},addEventListener(){}};
  const context=vm.createContext({document,window:{addEventListener(){},scrollTo(){}},console,Date,Map,Set,Math});
  const i18nSource=fs.readFileSync(path.join(__dirname,'public','i18n.js'),'utf8');
  vm.runInContext(i18nSource,context);
  const source=fs.readFileSync(path.join(__dirname,'public','app.js'),'utf8').replace(/\ninit\(\);\s*$/,'');
  vm.runInContext(source,context);
  assert.equal(vm.runInContext('S.lang',context),'en');
  assert.equal(vm.runInContext('S.period',context),'Day');
  vm.runInContext(`
    S.user={id:1,companyId:1,name:'Owner',role:'owner'};
    S.company={name:'Test trader',plan:'Monthly',expires:new Date().toISOString(),
      settings:{bagWeight:65,marketFee:23,cashPercent:1,extraKgFeeEnabled:true,extraKgThreshold:15,varieties:['Common']}};
    S.purchases=[{id:1,revision:1,farmer:'Ramesh',farmerId:'FRM-9848011223',phone:'9848011223',location:'Village',price:2200,bags:40,bagWeight:65,
      extraKg:30,extraFeeBag:1,feeBags:41,variety:'Common',feesApplicable:true,marketFeeRate:23,marketFee:94300,ccOnGpv:false,cashApplicable:false,cash:100000,cashPercent:1,
      purchaseAt:new Date().toISOString(),gross:5786000,fees:194300,net:5591700,paid:990000,
      due:4601700,overpaid:0,totalKg:2630,quintals:26.3,status:'Partially Paid',payments:[],employee:'Buyer',
      installments:[
        {id:1,seq:1,amount:1000000,ccApplicable:true,ccPercent:1,ccAmount:10000,netAmount:990000,method:'Cash',status:'PAID',scheduledAt:new Date(Date.now()-86400000).toISOString(),notes:'Installment #1 · CC 1%',paymentId:1,userName:'Buyer'},
        {id:2,seq:2,amount:2000000,ccApplicable:false,ccPercent:0,ccAmount:0,netAmount:2000000,method:'UPI',status:'DUE',scheduledAt:new Date(Date.now()+86400000).toISOString(),notes:'Second settlement',paymentId:null,userName:'Buyer'}
      ],
      commitments:[]}];
    S.sales=[{id:1,revision:1,buyer:'Sri Mill',location:'Eluru',phone:'9848011223',vehicle:'AP 37 TC 1234',
      price:2350,bags:20,bagWeight:65,extraKg:0,variety:'Common',transport:500,saleAt:new Date().toISOString(),
      gross:3055000,expenses:50000,net:3005000,received:2000000,due:1005000,overpaid:0,totalKg:1300,quintals:13,
      status:'Partially Received',payments:[],employee:'Buyer',notes:''}];
    S.team=[{id:2,name:'Staff One',email:'staff@example.com',role:'employee',active:1,hasPin:true}]; S.plans=[]; S.requests=[];
    S.bin=[{id:1,entityType:'employee',entityId:9,title:'Old Staff',summary:'Employee · old@example.com',deletedByName:'Owner',deletedByRole:'owner',deletedAt:new Date().toISOString(),snapshot:{name:'Old Staff',email:'old@example.com',role:'employee'}}];
    S.emails=[{id:1,event_type:'purchase_created',recipients:'farmer@example.com, traderledgeradmin@gmail.com',subject:'New Purchase #1',status:'queued',created_at:new Date().toISOString()}];
    S.admin={companies:[{id:1,name:'Test trader',plan:'Monthly',expires:new Date().toISOString(),active:true}],plans:[{name:'Monthly',price:99900,months:1}],requests:[],payments:[],revenue:0,notifications:[],emails:S.emails,emailSettings:{companyEmail:'traderledgeradmin@gmail.com',smtpHost:'smtp.gmail.com',smtpPort:465,smtpUser:'traderledgeradmin@gmail.com',hasSmtpPass:false,autoPaymentAlerts:true,autoFestivalGreetings:true,publicUrl:''},festivals:[{id:'sankranti',en:'Makar Sankranti',te:'మకర సంక్రాంతి',hi:'मकर संक्रांति'}]};
    S.notifications=[
      {id:1,category:'payment',title:'Payment recorded',body:'₹10,000.00 paid to Ramesh',ref_type:'purchase',ref_id:1,created_at:new Date().toISOString(),is_read:0},
      {id:2,category:'admin',title:'Subscription updated by Admin',body:'Plan: Monthly · Payment ₹999.00 recorded',ref_type:'subscription',ref_id:1,created_at:new Date().toISOString(),is_read:0}
    ];
  `,context);
  for (const lang of ['en','te','hi']) {
    vm.runInContext('S.lang=setLang('+JSON.stringify(lang)+'); S.settingsUnlocked=false; S.company.hasSettingsPin=true;',context);
    for (const page of ['Overview','Purchases','Farmers','Sales & Stock','Payments','Analytics','BIN','Settings']) {
      vm.runInContext('S.page='+JSON.stringify(page)+'; render();',context);
      assert.ok(elements['#app'].innerHTML.includes('PaddyLedger'),lang+':'+page);
      assert.ok(!elements['#app'].innerHTML.includes('undefined'),lang+':'+page);
    }
    vm.runInContext('S.settingsUnlocked=true; S.page="Settings";',context);
    for (const tab of ['Company','Team','Subscription']) {
      vm.runInContext('S.settingsTab='+JSON.stringify(tab)+'; render();',context);
      assert.ok(!elements['#app'].innerHTML.includes('undefined'),lang+':Settings:'+tab);
    }
    if (lang==='te') assert.ok(elements['#app'].innerHTML.includes('సెట్టింగ్స్'));
    if (lang==='hi') assert.ok(elements['#app'].innerHTML.includes('सेटिंग्स'));
    vm.runInContext('purchaseForm(); paymentForm(S.purchases[0]); detailForm(S.purchases[0]); receiptForm(S.purchases[0]); saleForm(); salePaymentForm(S.sales[0]); notificationsModal(); adminEmailModal();',context);
    assert.ok(!elements['#modal-content'].innerHTML.includes('undefined'),lang+':modals');
  }
  vm.runInContext('S.lang=setLang("en"); purchaseForm(); S.opPopoverOpen=false;',context);
  const pfHtml=elements['#modal-content'].innerHTML;
  assert.ok(!pfHtml.includes('class="operator-box"'));
  assert.ok(pfHtml.includes('CC on GPV'));
  assert.ok(pfHtml.includes('Create Installment'));
  assert.ok(pfHtml.includes('Deductions'));
  assert.ok(pfHtml.includes('deductions-row'));
  assert.ok(pfHtml.includes('No. of bags'));
  assert.ok(pfHtml.includes('Extra kgs'));
  assert.ok(pfHtml.includes('inst-farmer-hint'));
  assert.ok(pfHtml.includes('Fill all required Farmer details and Purchase details before creating installments.'));
  // Prerequisite check for Farmer details (including mandatory mobile number) & Purchase details
  const makeForm = vals => ({ elements: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { value: String(v ?? '') }])) });
  const complete = { farmer: 'Ramesh', location: 'Kothapeta', phone: '9848011223', variety: 'Common', purchaseAt: '2026-12-26T10:00', bagWeight: '65', price: '2200', bags: '40', extraKg: '' };
  assert.equal(context.installmentPrerequisitesMet(makeForm(complete)), true);
  assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, extraKg: '0' })), true);
  assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, phone: '12345' })), false, 'Short mobile number');
  for (const key of ['farmer', 'location', 'phone', 'variety', 'purchaseAt', 'bagWeight', 'price', 'bags']) {
    assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, [key]: '' })), false, 'Missing ' + key);
  }
  assert.ok(pfHtml.includes('Mobile number'));
  assert.ok(pfHtml.includes('farmer-id-preview'));
  assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, bags: '0', extraKg: '0' })), false, 'Zero total weight');
  assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, bagWeight: '0' })), false, 'Zero bagWeight');
  assert.equal(context.installmentPrerequisitesMet(makeForm({ ...complete, price: '0' })), false, 'Zero price');
  assert.ok(!pfHtml.includes('f-coolingPeriodDays'));
  assert.ok(!pfHtml.includes('Cooling period'));
  const idx = name => pfHtml.indexOf('name="' + name + '"');
  assert.ok(idx('variety') > 0 && idx('variety') < idx('purchaseAt') && idx('purchaseAt') < idx('bagWeight') && idx('bagWeight') < idx('price') && idx('price') < idx('bags') && idx('bags') < idx('extraKg'), 'Purchase details field order');
  const instHtml=vm.runInContext('installmentCardHtml(1,{status:"",method:"",ccApplicable:false});',context);
  assert.ok(!instHtml.includes('checked'), 'New installment CC checkbox must be unticked by default');
  assert.ok(instHtml.includes('Date &amp; Time'));
  assert.ok(instHtml.includes('dt-combined'));
  assert.ok(instHtml.includes('Select status'));
  assert.ok(!instHtml.includes('active-paid'));
  assert.ok(!instHtml.includes('active-due'));
  const cardHtml=vm.runInContext('card(S.purchases[0]);',context);
  assert.ok(cardHtml.includes('Net payable'), 'Purchase register card must display Net payable under GPV');
  vm.runInContext('S.settingsUnlocked=true; S.page="Settings"; S.settingsTab="Company"; render();',context);
  assert.ok(elements['#app'].innerHTML.includes("Extra KG&#39;s Limit for BAG"));
  assert.ok(elements['#app'].innerHTML.includes('Extra KG Threshold'));
  vm.runInContext('paymentForm(S.purchases[0]);',context);
  const payHtml=elements['#modal-content'].innerHTML;
  assert.ok(!payHtml.includes('class="operator-box"'));
  assert.ok(payHtml.includes('gpv-row'));
  assert.ok(payHtml.includes('Gross Purchase Value (GPV)'));
  assert.ok(payHtml.includes('Net payable'));
  assert.ok(payHtml.includes('Unallocated'));
  assert.ok(payHtml.includes('inst-table'));
  assert.ok(payHtml.includes('open-edit-inst'));
  assert.ok(payHtml.includes('open-add-inst'));
  assert.ok(payHtml.includes('print-inst-receipt'), 'Installment rows must have individual Print button');
  assert.ok(payHtml.includes('Print Receipt'), 'Update Payment must include Print Receipt button');
  assert.ok(!payHtml.includes('open-commit'), 'Payment commitment option must be removed from Update Payment');
  assert.ok(!payHtml.includes('Payment commitment'), 'Payment commitment label must be removed from Update Payment');
  assert.ok(!payHtml.includes('inst-summary-grid'), 'Installments should render in single-row table, not separate cards');
  // Purchase Register View Options (Grid 2/row, Grid 3/row, List View)
  vm.runInContext('S.page="Purchases"; S.purchaseView="grid"; S.purchaseGridCols=2; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('cards cols-2'));
  assert.ok(elements['#app'].innerHTML.includes('FRM-9848011223'));
  vm.runInContext('S.purchaseGridCols=3; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('cards cols-3'));
  vm.runInContext('S.purchaseView="list"; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('purchase-list-table'));
  vm.runInContext('S.purchaseView="grid"; S.purchaseGridCols=2;', context);
  // Print Receipt (Full & Individual Installment): NO CC anywhere, ONLY GPV & Net Payable Value, includes all installments
  vm.runInContext('receiptForm(S.purchases[0], null);', context);
  const fullRecHtml = elements['#modal-content'].innerHTML;
  const fullSheet = fullRecHtml.slice(fullRecHtml.indexOf('<div class="receipt-sheet">'));
  assert.ok(fullSheet.includes('Gross Purchase Value (GPV)'));
  assert.ok(fullSheet.includes('Net Payable Value'));
  assert.ok(fullSheet.includes('FRM-9848011223'));
  assert.ok(fullSheet.includes('print-table'));
  assert.ok(fullSheet.includes('#1') && fullSheet.includes('#2'));
  assert.ok(!/\bCC\b/.test(fullSheet), 'Full printed receipt must not mention CC anywhere');
  assert.ok(!/Cash cutting/i.test(fullSheet), 'Full printed receipt must not mention Cash cutting');
  assert.ok(!/Market fees/i.test(fullSheet), 'Full printed receipt must only show GPV and Net Payable Value');
  vm.runInContext('receiptForm(S.purchases[0], 1);', context);
  const instRecHtml = elements['#modal-content'].innerHTML;
  const instSheet = instRecHtml.slice(instRecHtml.indexOf('<div class="receipt-sheet">'));
  assert.ok(instSheet.includes('Installment #1 Receipt'));
  assert.ok(instSheet.includes('Paid up to this date'));
  assert.ok(instSheet.includes('Balance remaining as of this date'));
  assert.ok(!/\bCC\b/.test(instSheet), 'Individual installment receipt must not mention CC anywhere');
  assert.ok(!instSheet.includes('Second settlement'), 'Installment #1 up-to-date receipt must exclude future installment #2');
  // Mobile responsive markup & CSS assertions
  vm.runInContext('S.page="Overview"; render();',context);
  assert.ok(elements['#app'].innerHTML.includes('data-value="Day" class="selected">Today</button>'), 'Overview must default to Today');
  assert.ok(elements['#app'].innerHTML.includes('op-trigger-btn'), 'Topbar must render Handled By & PIN button');
  assert.ok(elements['#app'].innerHTML.includes('class="mobile-nav"'));
  assert.ok(elements['#app'].innerHTML.includes('crumb-prefix'));
  assert.ok(elements['#app'].innerHTML.includes('class="responsive-table"'));
  assert.ok(elements['#app'].innerHTML.includes('data-label="'));
  for (const page of ['Farmers','Sales & Stock']) {
    vm.runInContext('S.page='+JSON.stringify(page)+'; render();',context);
    assert.ok(elements['#app'].innerHTML.includes('class="responsive-table"'), 'responsive-table:'+page);
  }
  // Verify Sales & Stock Add Buyer, Buyer Details, hidden Dispatch Details, Dispatch Card, Buyer Card Parity, Team Co-owner, and 3 Subscription Plans
  vm.runInContext('S.sales[0].dispatches=[{id:1,seq:1,vehicleNumber:"AP 37 ZZ 1111",dropLocation:"Eluru Mill",driverMobile1:"9876543210",driverMobile2:"9123456780",bags:10,weightKg:650,travelExpenses:50000,dispatchValue:1500000,dispatchedAt:new Date().toISOString(),notes:"Morning",paymentMethod:"UPI",paymentStatus:"PAID",paymentReceivedBy:"Ravi"}];', context);
  vm.runInContext('S.lang=setLang("en"); S.page="Sales & Stock"; S.salesView="grid"; S.salesGridCols=2; render();', context);
  const salesPageHtml = elements['#app'].innerHTML;
  assert.ok(salesPageHtml.includes('Add Buyer'));
  assert.ok(salesPageHtml.includes('cards cols-2'));
  assert.ok(salesPageHtml.includes('id="status-filter"'));
  assert.ok(salesPageHtml.includes('id="filter-from"'));
  assert.ok(salesPageHtml.includes('id="filter-to"'));
  assert.ok(salesPageHtml.includes('data-action="sale-receipt"'), 'Buyer card must include Receipt button');
  assert.ok(salesPageHtml.includes('data-action="sale-audit"'), 'Buyer card must include Edits button');
  assert.ok(salesPageHtml.includes('data-action="print-disp-receipt"'), 'Dispatch item must include Print button');
  assert.ok(salesPageHtml.includes('Edit Details'), 'Buyer card must include Edit Details button');
  assert.ok(salesPageHtml.includes('data-action="delete-sale"'), 'Buyer card must include Delete button');
  vm.runInContext('S.salesGridCols=3; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('cards cols-3'));
  vm.runInContext('S.salesView="list"; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('sale-list-table'));
  vm.runInContext('S.salesView="grid"; S.salesGridCols=2;', context);
  for (const lang of ['en','te','hi']) {
    vm.runInContext('S.lang=setLang('+JSON.stringify(lang)+'); saleReceiptForm(S.sales[0], null);', context);
    const fullBuyerRec = elements['#modal-content'].innerHTML;
    assert.ok(fullBuyerRec.includes('receipt-sheet'), lang+':buyer-receipt-sheet');
    assert.ok(fullBuyerRec.includes('print-table'), lang+':buyer-print-table');
    assert.ok(fullBuyerRec.includes('AP 37 ZZ 1111'), lang+':buyer-receipt-vehicle');
    assert.ok(fullBuyerRec.includes('9876543210'), lang+':buyer-receipt-driver');
    assert.ok(fullBuyerRec.includes('Ravi'), lang+':buyer-receipt-receivedby');
    assert.ok(!fullBuyerRec.includes('undefined'), lang+':buyer-receipt-undef');
    vm.runInContext('saleReceiptForm(S.sales[0], 1);', context);
    const dispRec = elements['#modal-content'].innerHTML;
    assert.ok(dispRec.includes('inst-highlight-box'), lang+':disp-receipt-highlight');
    assert.ok(dispRec.includes('PAID'), lang+':disp-receipt-status');
    assert.ok(!dispRec.includes('undefined'), lang+':disp-receipt-undef');
  }
  vm.runInContext('S.lang=setLang("en");', context);
  vm.runInContext('saleForm();', context);
  const sfHtml = elements['#modal-content'].innerHTML;
  for (const lbl of ['Buyer Details','Buyer Name','Location','Mobile No.','Selling Price','Variety','No. of Bags','Extra Kg','Weight/Bag (Kg)','Transport Charges/Expenses','Notes','Create Dispatch','Dispatch Details']) {
    assert.ok(sfHtml.includes(lbl), 'saleForm missing: '+lbl);
  }
  assert.ok(sfHtml.includes('id="dispatch-details-section" class="form-section" style="display:none"'), 'Dispatch Details must be hidden until Create Dispatch is clicked');
  const dispHtml = vm.runInContext('dispatchCardHtml(1,{});', context);
  for (const lbl of ['Vehicle Number','Drop Location','Mobile 1 (Required)','Mobile 2 (Optional)','No. of Bags','Weight','Travel Expenses for this Dispatch','Value of the Dispatch','Date &amp; Time','Notes','Payment Method','Payment Status','PAID','DUE','Payment Received By']) {
    assert.ok(dispHtml.includes(lbl), 'dispatchCardHtml missing: '+lbl);
  }
  vm.runInContext('teamForm();', context);
  const tfHtml = elements['#modal-content'].innerHTML;
  assert.ok(tfHtml.includes('name="role"'));
  assert.ok(tfHtml.includes('Co-owner'));
  vm.runInContext('S.settingsUnlocked=true; S.page="Settings"; S.settingsTab="Team"; render();', context);
  assert.ok(elements['#app'].innerHTML.includes('delete-team'), 'Team table must include Delete action button');
  vm.runInContext('S.page="BIN"; render();', context);
  const binHtml = elements['#app'].innerHTML;
  assert.ok(binHtml.includes('Old Staff'));
  assert.ok(binHtml.includes('Deleted By'));
  assert.ok(binHtml.includes('Permanent archive'));
  assert.ok(!binHtml.includes('Clear BIN') && !binHtml.includes('Empty BIN'));
  vm.runInContext('binDetailModal(S.bin[0]); deleteTeamModal(2); deletePurchaseModal(S.purchases[0]); deleteSaleModal(S.sales[0]);', context);
  assert.ok(!elements['#modal-content'].innerHTML.includes('undefined'));
  vm.runInContext('S.settingsUnlocked=true; S.page="Settings"; S.settingsTab="Subscription"; render();', context);
  const subHtml = elements['#app'].innerHTML;
  for (const tok of ['Monthly','6 Months','Annually','799','5,499','9,999','14-day free trial','Choose your subscription plan']) {
    assert.ok(subHtml.includes(tok), 'subscription panel missing: '+tok);
  }
  const indexHtml=fs.readFileSync(path.join(__dirname,'public','index.html'),'utf8');
  assert.ok(indexHtml.includes('viewport-fit=cover'));
  const styleCss=fs.readFileSync(path.join(__dirname,'public','style.css'),'utf8');
  for (const token of ['@media(max-width:960px)','@media(max-width:850px)','@media(max-width:680px)','@media(max-width:620px)','@media(max-width:390px)','table.responsive-table','display:contents','font-size:16px','.mobile-nav','.cards.cols-3','overflow:visible!important','position:static!important']) {
    assert.ok(styleCss.includes(token), 'Missing CSS rule: '+token);
  }
  const rootMatch = /:root\{([^}]+)\}/.exec(styleCss);
  assert.ok(rootMatch, 'Missing :root block in style.css');
  const definedVars = new Set([...rootMatch[1].matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map(m => m[1]));
  const usedVars = new Set([
    ...[...styleCss.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)].map(m => m[1]),
    ...[...source.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)].map(m => m[1])
  ]);
  for (const v of usedVars) {
    assert.ok(definedVars.has(v), 'Undefined CSS variable used: ' + v);
  }
  assert.ok(!source.includes('grid-template-columns:repeat(4'));
  // Verify CSV formula-injection neutralization
  assert.ok(source.includes("if (/^[=+\\-@\\t\\r]/.test(s) && !/^-\\d+(\\.\\d+)?$/.test(s)) return \"'\" + s;"));
  // Verify 2-step OTP recover UI renders in all 3 languages
  vm.runInContext('S.user=null; S.auth="recover";', context);
  for (const lang of ['en','te','hi']) {
    vm.runInContext('S.lang=setLang('+JSON.stringify(lang)+'); S.recoverStep="request"; authPage();', context);
    assert.ok(elements['#app'].innerHTML.includes('id="recover-request-form"'), 'recover request:'+lang);
    assert.ok(!elements['#app'].innerHTML.includes('undefined'), 'recover request undef:'+lang);
    vm.runInContext('S.recoverStep="verify"; S.recoverEmail="test@example.com"; authPage();', context);
    assert.ok(elements['#app'].innerHTML.includes('name="code"'), 'recover verify code:'+lang);
    assert.ok(elements['#app'].innerHTML.includes('resend-recover'), 'recover resend:'+lang);
    assert.ok(!elements['#app'].innerHTML.includes('undefined'), 'recover verify undef:'+lang);
  }
  vm.runInContext('S.lang=setLang("en"); S.user={id:1,companyId:1,name:"Owner",role:"owner"}; S.auth="login"; S.recoverStep="request";', context);
  vm.runInContext('detailForm(S.purchases[0]); receiptForm(S.purchases[0]); saleForm(); salePaymentForm(S.sales[0]);',context);
  assert.ok(elements['#modal-content'].innerHTML.includes('Record mill receipt'));
  vm.runInContext(`
    S.bankDetails={accountHolder:'PaddyLedger Agro',accountNumber:'123456789012',ifsc:'HDFC0001234',bankName:'HDFC Bank',branch:'Guntur',upiId:'paddyledger@hdfcbank'};
    S.subscriptionPricing={plan:'Monthly',subscriptionFee:150000,maintenanceFee:50000,totalAmount:200000,durationDays:30};
    S.manualPayments=[{id:1,companyId:1,companyName:'Test trader',submittedByName:'Owner',ownerEmail:'owner@test.com',plan:'Monthly',subscriptionFee:150000,maintenanceFee:50000,amount:200000,paymentMode:'UPI',utrNumber:'UTR123456789',paidAt:new Date().toISOString(),notes:'',receiptName:'r.png',receiptMime:'image/png',hasReceipt:true,status:'Pending',adminNote:'',invoiceNumber:'',periodStart:null,periodEnd:null}];
    S.subscriptionAudit=[{id:1,companyName:'Test trader',actor_name:'Owner',action:'Submitted payment',details:{utrNumber:'UTR123456789'},at:new Date().toISOString()}];
    S.admin.bankDetails=S.bankDetails; S.admin.subscriptionPricing=S.subscriptionPricing; S.admin.manualPayments=S.manualPayments; S.admin.subscriptionAudit=S.subscriptionAudit;
    S.settingsUnlocked=true; S.page='Settings'; S.settingsTab='Subscription'; render();
  `, context);
  const traderSubHtml = elements['#app'].innerHTML;
  assert.ok(traderSubHtml.includes('1,500.00'));
  assert.ok(traderSubHtml.includes('500.00'));
  assert.ok(traderSubHtml.includes('2,000.00'));
  assert.ok(traderSubHtml.includes('123456789012'));
  assert.ok(traderSubHtml.includes('HDFC0001234'));
  assert.ok(traderSubHtml.includes('paddyledger@hdfcbank'));
  assert.ok(traderSubHtml.includes('id="manual-sub-pay-form"'));
  assert.ok(traderSubHtml.includes('sub-receipt-file'));
  assert.ok(!traderSubHtml.includes('undefined'));
  vm.runInContext("S.user={id:99,role:'admin',name:'Admin'};",context);
  for (const lang of ['en','te','hi']) {
    vm.runInContext('S.lang=setLang('+JSON.stringify(lang)+');',context);
    for (const page of ['Admin console','Traders','Billing & plans','Email automation']) {
      vm.runInContext('S.page='+JSON.stringify(page)+'; render();',context);
      assert.ok(elements['#app'].innerHTML.includes('PaddyLedger'),lang+':'+page);
      assert.ok(elements['#app'].innerHTML.includes('class="mobile-nav"'),lang+':mobile-nav:'+page);
      assert.ok(!elements['#app'].innerHTML.includes('undefined'),lang+':'+page);
    }
  }
  vm.runInContext('S.lang=setLang("en"); adminReviewPaymentModal(1);', context);
  assert.ok(elements['#modal-content'].innerHTML.includes('Approve &amp; activate 30 days'));
  assert.ok(elements['#modal-content'].innerHTML.includes('Reject payment'));
  assert.ok(elements['#modal-content'].innerHTML.includes('UTR123456789'));
});

test('Vercel serverless handler responds with VERCEL=1 and pre-parsed body', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddyledger-vercel-'));
  const script = `
    const handler = require('./api/index.js');
    const assert = require('node:assert/strict');
    function invoke(req) {
      return new Promise(resolve => {
        const headers = {};
        let status = 200;
        const res = {
          headersSent: false,
          setHeader(k, v) { headers[k.toLowerCase()] = v; },
          writeHead(s, h) { status = s; Object.assign(headers, h || {}); this.headersSent = true; },
          end(body) { resolve({ status, headers, body: body ? JSON.parse(String(body)) : null }); }
        };
        handler(req, res);
      });
    }
    (async () => {
      assert.equal(typeof handler, 'function');
      const meta = await invoke({ method: 'GET', url: '/api/index.js?__path=/api/meta', headers: { host: 'example.vercel.app' }, socket: {} });
      assert.equal(meta.status, 200);
      assert.equal(meta.body.ok, true);
      assert.equal(meta.body.hasAdmin, false);
      assert.equal(meta.body.storage, 'sqlite');
      assert.equal(meta.body.persistent, false);
      const signup = await invoke({
        method: 'POST', url: '/api/index.js?__path=/api/signup',
        headers: { host: 'example.vercel.app', origin: 'https://example.vercel.app', 'x-forwarded-host': 'example.vercel.app, internal.vercel.app', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' },
        body: { name: 'Vercel Owner', company: 'V Farm', email: 'v@example.com', password: 'password123' },
        socket: {}
      });
      assert.equal(signup.status, 201);
      const setCookie = String(signup.headers['set-cookie']);
      assert.ok(setCookie.includes('paddy_session='));
      assert.ok(setCookie.includes('Secure'));
      assert.ok(setCookie.includes('SameSite=Lax'));
      const cookie = setCookie.split(';')[0];
      const login = await invoke({
        method: 'POST', url: '/api/index.js?__path=/api/login',
        headers: { host: 'example.vercel.app', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' },
        body: Buffer.from(JSON.stringify({ email: 'v@example.com', password: 'password123' })),
        socket: {}
      });
      assert.equal(login.status, 200);
      const data = await invoke({
        method: 'GET', url: '/api/index.js?__path=/api/data',
        headers: { host: 'example.vercel.app', cookie },
        socket: {}
      });
      assert.equal(data.status, 200);
      assert.equal(data.body.company.name, 'V Farm');
      assert.equal(data.body.user.email, 'v@example.com');
      const noEmailPurchase = await invoke({
        method: 'POST', url: '/api/index.js?__path=/api/purchases',
        headers: { host: 'example.vercel.app', cookie, 'content-type': 'application/json' },
        body: {
          farmer: 'Ravi', location: 'Eluru', phone: '9848088990', farmerEmail: '', price: 2200,
          bags: 10, bagWeight: 65, extraKg: 0, variety: 'Common', feesApplicable: false
        },
        socket: {}
      });
      assert.equal(noEmailPurchase.status, 201);
      const dataAfter = await invoke({
        method: 'GET', url: '/api/index.js?__path=/api/data',
        headers: { host: 'example.vercel.app', cookie },
        socket: {}
      });
      assert.equal(dataAfter.body.purchases[0].farmerEmail, '');
      const adminSetup = await invoke({
        method: 'POST', url: '/api/index.js?__path=/api/admin/setup',
        headers: { host: 'example.vercel.app', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' },
        body: { name: 'Vercel Admin', email: 'admin@example.com', password: 'password123' },
        socket: {}
      });
      assert.equal(adminSetup.status, 201);
      assert.equal(adminSetup.body.user.role, 'admin');
      const auto1 = await handler.runDailyAutomation({ executionId: 'test-exec-1' });
      assert.equal(auto1.ok, true);
      assert.equal(auto1.executionId, 'test-exec-1');
      assert.equal(auto1.skipped, undefined);
      const auto2 = await handler.runDailyAutomation({ executionId: 'test-exec-1' });
      assert.equal(auto2.ok, true);
      assert.equal(auto2.skipped, true);
      const cronUnauth = await invoke({
        method: 'GET', url: '/api/index.js?__path=/api/cron/daily-automation',
        headers: { host: 'example.vercel.app' }, socket: {}
      });
      assert.equal(cronUnauth.status, 401);
      const cronWrong = await invoke({
        method: 'GET', url: '/api/index.js?__path=/api/cron/daily-automation',
        headers: { host: 'example.vercel.app', authorization: 'Bearer wrong-secret' }, socket: {}
      });
      assert.equal(cronWrong.status, 401);
      const cronOk = await invoke({
        method: 'GET', url: '/api/index.js?__path=/api/cron/daily-automation',
        headers: { host: 'example.vercel.app', authorization: 'Bearer test-cron-secret-123456', 'x-vercel-id': 'cron-run-1' }, socket: {}
      });
      assert.equal(cronOk.status, 200);
      assert.equal(cronOk.body.ok, true);
      assert.ok(cronOk.body.reminders);
      assert.ok(cronOk.body.festivals);
      console.log('VERCEL_TEST_OK');
    })().catch(err => { console.error(err); process.exit(1); });
  `;
  const res = require('node:child_process').spawnSync(process.execPath, ['-e', script], {
    cwd: __dirname,
    env: { ...process.env, VERCEL: '1', DISABLE_SMTP: '1', CRON_SECRET: 'test-cron-secret-123456', DB_PATH: path.join(dir, 'v.sqlite') },
    encoding: 'utf8'
  });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(res.status, 0, res.stderr + res.stdout);
  assert.ok(res.stdout.includes('VERCEL_TEST_OK'));
});

test('Postgres adapter translates SQL, appends RETURNING id, and manages transactions', async () => {
  const { toPgSql, createPostgresAdapter } = require('./db');
  assert.equal(
    toPgSql("SELECT * FROM users WHERE note='why?' AND email=? AND name=? AND quote='it''s ?'"),
    "SELECT * FROM users WHERE note='why?' AND email=$1 AND name=$2 AND quote='it''s ?'"
  );
  const log = [];
  const makeClient = () => ({
    async query(sql, params) {
      log.push({ scoped: true, sql, params });
      if (/RETURNING id/i.test(sql)) return { rows: [{ id: '42' }], rowCount: 1 };
      return { rows: [], rowCount: 3 };
    },
    release() { log.push({ released: true }); }
  });
  const pool = {
    async connect() { return makeClient(); },
    async query(sql, params) {
      log.push({ scoped: false, sql, params });
      if (/RETURNING id/i.test(sql)) return { rows: [{ id: '99' }], rowCount: 1 };
      return { rows: [{ id: 1, name: 'Demo' }], rowCount: 2 };
    },
    async end() {}
  };
  const pg = createPostgresAdapter(pool);
  assert.equal(await pg.insert('INSERT INTO companies(name) VALUES(?)', ['Sri Mill']), 99);
  assert.match(log[0].sql, /VALUES\(\$1\) RETURNING id$/);
  const upd = await pg.run('UPDATE companies SET name=? WHERE id=?', ['New', 99]);
  assert.equal(upd.changes, 2);
  log.length = 0;
  const id = await pg.tx(async () => {
    return pg.tx(async () => pg.insert('INSERT INTO users(name) VALUES(?)', ['Alice']));
  });
  assert.equal(id, 42);
  assert.deepEqual(log.map(x => x.released ? 'RELEASE' : x.sql), [
    'BEGIN',
    'INSERT INTO users(name) VALUES($1) RETURNING id',
    'COMMIT',
    'RELEASE'
  ]);
  log.length = 0;
  await assert.rejects(() => pg.tx(async () => {
    await pg.run('DELETE FROM users WHERE id=?', [42]);
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(log.map(x => x.released ? 'RELEASE' : x.sql), [
    'BEGIN',
    'DELETE FROM users WHERE id=$1',
    'ROLLBACK',
    'RELEASE'
  ]);
});

test('Blob SQLite adapter persists data across fresh instances and batches tx uploads', async () => {
  const { Readable } = require('node:stream');
  const { createBlobSqliteAdapter } = require('./db');
  let storedBuf = null;
  let storedEtag = null;
  let putCount = 0;
  const mockBlob = {
    async get(_pathname, opts) {
      assert.equal(opts.access, 'private');
      assert.equal(opts.useCache, false);
      if (!storedBuf) return null;
      if (opts.ifNoneMatch && opts.ifNoneMatch === storedEtag) return { statusCode: 304 };
      return {
        statusCode: 200,
        stream: Readable.from([storedBuf]),
        blob: { etag: storedEtag }
      };
    },
    async put(_pathname, data, opts) {
      assert.equal(opts.access, 'private');
      assert.equal(opts.addRandomSuffix, false);
      assert.equal(opts.allowOverwrite, true);
      putCount++;
      storedBuf = Buffer.from(data);
      storedEtag = '"etag-' + putCount + '"';
      return { etag: storedEtag };
    }
  };
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'paddyledger-blob1-'));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'paddyledger-blob2-'));
  try {
    const db1 = createBlobSqliteAdapter(mockBlob, { dataDir: dir1, dbPath: path.join(dir1, 'app.sqlite') });
    await db1.init();
    assert.equal(putCount, 0);
    await db1.tx(async () => {
      const cid = await db1.insert('INSERT INTO companies(name,settings,expires) VALUES(?,?,?)', ['Persistent Farm', '{}', new Date().toISOString()]);
      await db1.insert('INSERT INTO users(company_id,name,email,password,role) VALUES(?,?,?,?,?)', [cid, 'Owner', 'persist@example.com', 'hash', 'owner']);
    });
    assert.equal(putCount, 1);
    await db1.close();

    // Fresh instance in a brand-new empty directory simulates a new Vercel deployment
    const db2 = createBlobSqliteAdapter(mockBlob, { dataDir: dir2, dbPath: path.join(dir2, 'app.sqlite') });
    await db2.init();
    const user = await db2.get('SELECT name,email,role FROM users WHERE email=?', ['persist@example.com']);
    assert.ok(user);
    assert.equal(user.name, 'Owner');
    assert.equal(user.role, 'owner');
    const comp = await db2.get('SELECT name FROM companies');
    assert.equal(comp.name, 'Persistent Farm');
    await db2.close();
  } finally {
    fs.rmSync(dir1, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});
