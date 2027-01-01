const {test} = require("node:test");
const assert = require("node:assert/strict");
const {blank, calculate, totals, demo} = require("../costing");
const {build} = require("../excel");
const quote = (values, mode="markup") => calculate({...blank(),...values},mode);

test("both material surcharges use original cost, with markup on their sum", () => {
  const actual = quote({cost:1000,labour:10,transport:5,materialRate:20,install:200,accessories:50,crew:100,installRate:10});
  assert.deepEqual(actual, {
    errors:{}, material:138000, installation:38500, selling:176500,
    amounts:{cost:100000, transport:5000, labour:10000, materialRate:23000, install:20000, accessories:5000, crew:10000, miscellaneous:0, installRate:3500}
  });
});
test("fixed material and installation margins are independent", () => {
  const values = {cost:1000,materialRate:20,install:500,installRate:20};
  assert.equal(quote({...values,materialRateUnit:"inr"}).selling,162000);
  assert.equal(quote({...values,installRateUnit:"inr"}).selling,172000);
  assert.equal(quote({...values,materialRateUnit:"inr",installRateUnit:"inr"},"margin").selling,154000);
  const gross = quote(values,"margin");
  assert.equal(gross.selling,187500);
  assert.equal(gross.amounts.materialRate,25000);
  assert.equal(gross.amounts.installRate,12500);
});
test("round each quoted component once, consistently at half a paise", () => {
  const result = quote({cost:"0.05",labour:"10",install:"0.05",installRate:"10"});
  assert.equal(result.selling,12);
  assert.equal(quote({cost:1,labour:"0.25",transport:"0.25"}).material,101);
});
test("reject invalid inputs and withhold totals", () => {
  for (const cost of ["-1","NaN","abc","1.345","1e9"]) {
    assert.equal(totals([quote({cost}),quote({cost:2})]),null);
  }
  assert.equal(quote({materialRate:100},"margin").selling,null);
  assert.equal(quote({materialRate:100,materialRateUnit:"inr"},"margin").selling,10000);
  assert.equal(quote({}).selling,0);
});
test("use independent quantities and apply installation charges once per line", () => {
  const result = quote({
    cost:500, materialQuantity:2, materialMeasure:"piece", labour:10, transport:5, materialRate:20,
    install:10, installationQuantity:12.375, installationMeasure:"sq ft", accessories:50, crew:26.25,
    installRate:40, installRateUnit:"inr"
  });
  assert.deepEqual(result, {
    errors:{}, material:138000, installation:24000, selling:162000,
    amounts:{cost:100000, transport:5000, labour:10000, materialRate:23000, install:12375, accessories:5000, crew:2625, miscellaneous:0, installRate:4000}
  });
  assert.equal(quote({cost:"1.00",materialQuantity:".005"}).material,1);
  for (const materialQuantity of ["","0","-1","0.0005","1000001"]) {
    assert.ok(quote({materialQuantity}).errors.materialQuantity);
  }
  assert.ok(quote({installationQuantity:"no"}).errors.installationQuantity);
});
test("accept valid Indian and Western number grouping in estimates and Excel", async () => {
  const item = {...blank(), name:"Copper wire", materialQuantity:"1,000.125", cost:"1,25,000.25",
    installationQuantity:"1,200", install:"12.50", crew:"1,200", materialRate:"10"};
  const plain = {...item, materialQuantity:"1000.125", cost:"125000.25", installationQuantity:"1200", crew:"1200"};
  const result = calculate(item,"markup");
  assert.deepEqual(result, calculate(plain,"markup"));
  assert.ok(quote({cost:"5,00"}).errors.cost);
  assert.ok(quote({materialQuantity:"1,0,000"}).errors.materialQuantity);
  const workbook = await build({name:"Grouped numbers",rows:[item],method:"markup"},[result],totals([result])).text();
  assert.match(workbook, /<c r="H8"[^>]*><v>1000\.125<\/v>/);
  assert.match(workbook, /<c r="J8"[^>]*><v>125000\.25<\/v>/);
  assert.match(workbook, /<c r="Y8"[^>]*><v>1200<\/v>/);
});
test("calculate mixed currency and percentage charges using the section bases", () => {
  const row = {
    cost:250, materialQuantity:2, transport:50, transportUnit:"inr", labour:10,
    materialRate:25, materialRateUnit:"inr",
    install:200, installationQuantity:3,
    accessories:5, accessoriesUnit:"pct", crew:40, miscellaneous:10, miscellaneousUnit:"pct", installRate:10
  };
  assert.deepEqual(quote(row), {
    errors:{}, material:62500, installation:80300, selling:142800,
    amounts:{cost:50000, transport:5000, labour:5000, materialRate:2500, install:60000, accessories:3000, crew:4000, miscellaneous:6000, installRate:7300}
  });
  assert.equal(quote({...row,costUnit:"pct",installUnit:"pct"}).selling,142800);
});
test("preview the example breakdown and keep valid installation amounts visible", () => {
  const row = {cost:1350, materialQuantity:1, transport:2, labour:7, materialRate:10, install:500, installationQuantity:2};
  const result = quote(row);
  assert.equal(result.amounts.cost,135000);
  assert.equal(result.amounts.transport,2700);
  assert.equal(result.amounts.labour,9450);
  assert.equal(result.amounts.materialRate,14715);
  assert.equal(result.material,161865);
  const invalid = quote({...row,materialQuantity:""});
  assert.equal(invalid.amounts.cost,undefined);
  assert.equal(invalid.amounts.install,100000);
  assert.equal(invalid.selling,null);
});
test("export one costing row per material detail with item and project totals", async () => {
  const first = {...blank(), name:"GI ducting", specification:"24 gauge", groupId:"duct",
    cost:"50", materialQuantity:"10", install:"20", installationQuantity:"10", miscellaneous:"30", installRate:"10",
    remarks:"Confirm finish", detailRemarks:"For exposed ductwork"};
  const second = {...first,specification:"22 gauge", materialQuantity:"8", miscellaneous:"", installRate:"",
    remarks:"For concealed ductwork", detailRemarks:""};
  const other = {...blank(),name:"Air diffuser",cost:"100"};
  const project = {name:"Duct estimate",client:"Test client",reference:"YK-01",revision:"02",rows:[first,other,second],method:"markup"};
  const results = project.rows.map(row => calculate(row,project.method));
  assert.equal(results[0].installation,25300);
  assert.equal(totals(results).selling,145300);
  const bytes = await build(project,results,totals(results)).text();
  assert.ok(bytes.includes("Test client"));
  assert.match(bytes, /<c r="A2"[^>]+><is><t[^>]+>Project name : Duct estimate<\/t>/);
  assert.match(bytes, /<c r="C8"[^>]+><is><t[^>]+>24 gauge<\/t>/);
  assert.match(bytes, /<c r="C10"[^>]+><is><t[^>]+>22 gauge<\/t>/);
  assert.match(bytes, /<c r="F7"[^>]+><is><t[^>]+>Item remarks<\/t>/);
  assert.match(bytes, /<c r="F8"[^>]+><is><t[^>]+>Confirm finish\n\nFor exposed ductwork<\/t>/);
  assert.match(bytes, /<c r="F10"[^>]+><is><t[^>]+>For concealed ductwork<\/t>/);
  assert.ok(!bytes.includes("Material detail remarks"));
  assert.match(bytes, /<c r="AE8"[^>]+><f>[^<]+<\/f><v>253<\/v>/);
  assert.ok(bytes.includes('<f>ROUND(AF8+AF10,2)</f><v>1353</v>'));
  assert.ok(bytes.includes('<f>ROUND(SUM(AF8:AF10),2)</f><v>1453</v>'));
});
test("group material and installation columns and put the combined total last",async () => {
  const p = demo();
  p.rows[0].name = "=2+2 & <test>";
  p.rows[0].specification = "22 gauge & <600 × 400>";
  p.rows[0].materialMeasure = "piece";
  p.rows[0].installationMeasure = "sq ft";
  const list = p.rows.map(r=>calculate(r,p.method));
  const sums = totals(list);
  assert.deepEqual(sums,{material:44504010,installation:7282000,selling:51786010});
  const bytes = await build(p,list,sums).text();
  assert.ok(bytes.includes('=2+2 &amp; &lt;test&gt;</t>'));
  assert.match(bytes, /<c r="C8"[^>]+><is><t[^>]+>22 gauge &amp; &lt;600 × 400&gt;<\/t>/);
  const headings = [...bytes.matchAll(/<c r="([A-Z]+)7"[^>]+><is><t[^>]+>([^<]+)<\/t>/g)]
    .map(([,column,name]) => [column,name]);
  assert.deepEqual(headings.slice(0,7), [
    ["A","Material name"], ["B","Make"], ["C","Material detail"], ["D","UOM"], ["E","Qty"], ["F","Item remarks"], ["G","Item subtotal"]
  ]);
  assert.equal(headings.length,32);
  assert.deepEqual(headings.slice(-3), [["AD","Margin unit"], ["AE","Installation total"], ["AF","Material + Installation"]]);
  assert.ok(bytes.includes('<mergeCell ref="H6:R6"/>'));
  assert.ok(bytes.includes('<mergeCell ref="S6:AE6"/>'));
  assert.ok(bytes.includes('<f>ROUND(R8+AE8,2)</f><v>250042.5</v>'));
  assert.ok(bytes.includes('<f>ROUND(SUM(AF8:AF13),2)</f><v>517860.1</v>'));
  assert.match(bytes, /<c r="D8"[^>]*><is><t[^>]*>piece<\/t>/);
  assert.match(bytes, /<c r="E8"[^>]*><f>H8<\/f><v>1<\/v>/);
  assert.match(bytes, /<c r="I8"[^>]*><is><t[^>]*>piece<\/t>/);
  assert.match(bytes, /<c r="T8"[^>]*><is><t[^>]*>sq ft<\/t>/);
  assert.ok(bytes.includes('<f>H8*J8</f><v>185000</v>'));
  assert.ok(bytes.includes('<f>S8*U8</f><v>12000</v>'));
  assert.ok(bytes.includes('IF(M8="%",K8*L8/100,L8)'));
  assert.ok(bytes.includes('IF(AB8="%",V8*AA8/100,AA8)'));
});

test("custom charges use base cost or a fixed rupee value and are added after margin", async () => {
  const line = {...blank(),name:"GI ducting",cost:"1000",transport:"10",materialRate:"20",
    install:"200",installRate:"10",materialCharges:[{name:"Handling",unit:"pct",value:"5"}],
    installationCharges:[{name:"Site access",unit:"inr",value:"100"}]};
  const result = calculate(line,"margin");
  assert.equal(result.material,142500);
  assert.equal(result.installation,32222);
  assert.equal(result.amounts["material-charge-0"],5000);
  assert.equal(result.amounts["installation-charge-0"],10000);
  assert.match(quote({...line,materialCharges:[{name:"Handling",unit:"pct",value:"1001"}]}).errors["material-charge-0"],/1,000%/);

  const project = {name:"Duct estimate",rows:[line],method:"margin"};
  project.costFieldNames = {cost:"Vendor rate", materialRate:"Margin & overhead", installationQuantity:"TR count"};
  const bytes = await build(project,[result],totals([result])).text();
  assert.match(bytes, /<c r="J7"[^>]*><is><t[^>]*>Vendor rate<\/t>/);
  assert.match(bytes, /<c r="Q7"[^>]*><is><t[^>]*>Margin &amp; overhead unit<\/t>/);
  assert.match(bytes, /<c r="W7"[^>]*><is><t[^>]*>Installation TR count<\/t>/);
  assert.match(bytes, /<c r="R8"[^>]*><is><t[^>]*>Handling<\/t>/);
  assert.match(bytes, /<c r="AI8"[^>]*><is><t[^>]*>Site access<\/t>/);
  assert.match(bytes, /<c r="U8"[^>]*><f>IF\(T8="%",K8\*S8\/100,S8\)<\/f><v>50<\/v>/);
  assert.match(bytes, /<c r="V8"[^>]*><f>[^<]+\+U8,2\)<\/f><v>1425<\/v>/);
  assert.match(bytes, /<c r="AM8"[^>]*><f>[^<]+\+AL8,2\)<\/f><v>322.22<\/v>/);
  assert.match(bytes, /<c r="AN8"[^>]*><f>ROUND\(V8\+AM8,2\)<\/f><v>1747.22<\/v>/);
});
