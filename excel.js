"use strict";

// A browser-side OOXML export. All user text is stored as inline strings, never formulas.
globalThis.EstimateExcel = (() => {
  const pricing = typeof module === "undefined" ? globalThis.Costing : require("./costing");
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const escape = text => String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/_x[\da-f]{4}_/gi, m => "_x005F_" + m.slice(1)).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const str = (cell, value, style) => `<c r="${cell}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  const num = (cell, value, style, formula="") => `<c r="${cell}" s="${style}">${formula ? "<f>"+escape(formula)+"</f>" : ""}<v>${value}</v></c>`;
  const row = (id, data, height=24) => `<row r="${id}" ht="${height}" customHeight="1">${data}</row>`;
  const wrappedHeight = (value, charactersPerLine) => Math.ceil((value || "").length / charactersPerLine) * 16;
  const currency = 164;

  const cellStyle = {
    text: 0, title: 1, project: 2, header: 3, cost: 4, combined: 5, totalLabel: 6, totalCost: 7, number: 8
  };

  function styles() {
    const fonts = [
      ["182D44", 10, false], ["162C44", 14, true], ["174F9A", 10, true],
      ["FFFFFF", 10, true], ["006456", 10, true]
    ].map(([color, size, bold]) =>
      `<font>${bold ? "<b/>" : ""}<sz val="${size}"/><color rgb="FF${color}"/><name val="Helvetica Neue"/></font>`);
    const fills = ["174F9A","E8F2FF","E0F5ED"].map(color =>
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`);
    const xf = (font, fill = 0, format = 0, align = "left") =>
      `<xf fontId="${font}" fillId="${fill}" numFmtId="${format}" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
    const fmts = [
      xf(0), xf(1), xf(2), xf(3,2), xf(0,0,currency,"right"), xf(2,3,currency,"right"),
      xf(4,4), xf(4,4,currency,"right"), xf(0,0,0,"right")
    ];
    return `<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00"/></numFmts>
      <fonts count="${fonts.length}">${fonts.join("")}</fonts>
      <fills count="${fills.length+2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join("")}</fills>
      <borders count="1"><border/></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="${fmts.length}">${fmts.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }

  const sections = [
    {
      type: "material", rateKey: "cost", quantity: "G", measure: "H", rate: "I", base: "J",
      charges: [["transport","K","L"], ["labour","M","N"]], margin: ["materialRate","O","P"]
    },
    {
      type: "installation", rateKey: "install", quantity: "Q", measure: "R", rate: "S", base: "T",
      charges: [["accessories","U","V"], ["crew","W","X"], ["miscellaneous","Y","Z"]], margin: ["installRate","AA","AB"]
    }
  ];

  function sectionBreakdown(item, n, section, method) {
    const {type, rateKey, quantity, measure, rate, base, charges, margin} = section;
    const count = Number(pricing.numberText(pricing.quantity(item,type)));
    const unitRate = Number(pricing.numberText(item[rateKey] ?? ""));
    const baseCell = base+n;
    const cells = [
      num(quantity+n,count,cellStyle.number), str(measure+n,pricing.measure(item,type),cellStyle.text),
      num(rate+n,unitRate,cellStyle.cost), num(baseCell,count*unitRate,cellStyle.cost,`${quantity}${n}*${rate}${n}`)
    ];
    for (const [key, column, unit] of [...charges, margin]) {
      const percent = pricing.isRate(key,item);
      cells.push(num(column+n,Number(pricing.numberText(item[key] ?? "")),percent ? cellStyle.number : cellStyle.cost),
        str(unit+n,percent ? "%" : "₹",cellStyle.text));
    }
    const chargeFormulas = charges.map(([,column,unit]) =>
      `IF(${unit}${n}="%",${baseCell}*${column}${n}/100,${column}${n})`);
    const subtotal = `SUM(${[baseCell,...chargeFormulas].join(",")})`;
    const [,marginColumn,marginUnit] = margin;
    const percentMargin = method === "margin" ? `${subtotal}/(1-${marginColumn}${n}/100)` : `${subtotal}*(1+${marginColumn}${n}/100)`;
    const formula = `ROUND(IF(${marginUnit}${n}="₹",${subtotal}+${marginColumn}${n},${percentMargin}),2)`;
    return {cells: cells.join(""), formula};
  }

  function sheet(project, results, total) {
    const columns = [
      ["A","Material name",34], ["B","Material detail",36], ["C","Material costing",21],
      ["D","Installation costing",22], ["E","Combined costing",21], ["F","Item subtotal",19],
      ["G","Material quantity",18], ["H","Material unit",16], ["I","Purchase rate",16], ["J","Material base cost",19],
      ["K","Transport",14], ["L","Transport unit",16], ["M","Labour",14], ["N","Labour unit",15],
      ["O","Margin",14], ["P","Margin unit",15],
      ["Q","Installation quantity",22], ["R","Installation unit",18], ["S","Installation rate",18], ["T","Installation base cost",22],
      ["U","Accessories",15], ["V","Accessories unit",18], ["W","Labour",14], ["X","Labour unit",15],
      ["Y","Miscellaneous",18], ["Z","Miscellaneous unit",20], ["AA","Margin",14], ["AB","Margin unit",15]
    ];
    const cols = columns.map(([, ,width],i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("");
    const headerRow = 7;
    const firstItem = headerRow + 1;
    const totalRow = firstItem + project.rows.length;
    const groups = new Map();
    project.rows.forEach((item,i) => {
      if (!item.groupId) return;
      if (!groups.has(item.groupId)) groups.set(item.groupId,[]);
      groups.get(item.groupId).push(i);
    });
    const method = project.method === "margin" ? "gross margin" : "markup on cost";
    const rows = [
      row(1,str("A1","YK Associates / Cost Estimate" + (project.sample ? " (Sample)" : ""),cellStyle.title)+
        str("G1",`Enter 15 for 15%. Percentage charges use the section base cost and fixed charges apply once per line. Percentage margins use ${method}.`,cellStyle.text),30),
      row(2,str("A2","Project name : " + project.name,cellStyle.project)),
      row(3,str("A3","Client",cellStyle.project)+str("B3",project.client || "",cellStyle.text)+
        str("C3","Architect",cellStyle.project)+str("D3",project.architect || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.client,26),wrappedHeight(project.architect,32))),
      row(4,str("A4","Quotation reference",cellStyle.project)+str("B4",project.reference || "",cellStyle.text)+
        str("C4","Date",cellStyle.project)+str("D4",project.estimateDate || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.reference,26))),
      row(5,str("A5","Revision",cellStyle.project)+str("B5",project.revision || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.revision,26))),
      row(6,str("G6","Material breakdown",cellStyle.project)+str("Q6","Installation breakdown",cellStyle.project)),
      row(headerRow,columns.map(([column,name]) => str(column+headerRow,name,cellStyle.header)).join(""),28)
    ];

    project.rows.forEach((item,i) => {
      const n = firstItem + i;
      const result = results[i];
      const spec = item.specification || "";
      const [material, installation] = sections.map(section => sectionBreakdown(item,n,section,project.method));
      const group = groups.get(item.groupId);
      const subtotal = group?.length > 1 && group[0] === i ?
        num("F"+n,group.reduce((sum,index) => sum + results[index].selling,0)/100,cellStyle.combined,
          `ROUND(${group.map(index => "E"+(index+firstItem)).join("+")},2)`) : "";
      rows.push(row(n,str("A"+n,item.name,cellStyle.text)+str("B"+n,spec,cellStyle.text)+
        num("C"+n,result.material/100,cellStyle.cost,material.formula)+
        num("D"+n,result.installation/100,cellStyle.cost,installation.formula)+
        num("E"+n,result.selling/100,cellStyle.combined,`ROUND(SUM(C${n}:D${n}),2)`)+subtotal+material.cells+installation.cells,
        Math.max(24,wrappedHeight(item.name,24),wrappedHeight(spec,26))));
    });

    const sum = (column,amount) =>
      num(column+totalRow,amount/100,cellStyle.totalCost,`ROUND(SUM(${column}${firstItem}:${column}${totalRow-1}),2)`);
    rows.push(row(totalRow,str("A"+totalRow,"Grand total",cellStyle.totalLabel)+str("B"+totalRow,"",cellStyle.totalLabel)+
      sum("C",total.material)+sum("D",total.installation)+sum("E",total.selling),30));

    const lastItem = totalRow - 1;
    const unitRanges = sections.flatMap(({charges,margin}) => [...charges,margin])
      .map(([, ,unit]) => `${unit}${firstItem}:${unit}${lastItem}`).join(" ");
    return `<worksheet xmlns="${ns}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="2" ySplit="${headerRow}" topLeftCell="C${firstItem}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
      <cols>${cols}</cols><sheetData>${rows.join("")}</sheetData>
      <mergeCells count="7"><mergeCell ref="A1:E1"/><mergeCell ref="A2:E2"/><mergeCell ref="D3:E3"/><mergeCell ref="D4:E4"/>
        <mergeCell ref="G1:AB1"/><mergeCell ref="G6:P6"/><mergeCell ref="Q6:AB6"/></mergeCells>
      <dataValidations count="1"><dataValidation type="list" showErrorMessage="1" sqref="${unitRanges}"><formula1>"%,₹"</formula1></dataValidation></dataValidations></worksheet>`;
  }

  // Store the small XML parts uncompressed. ZIP offsets and checksums use UTF-8 bytes.
  function zip(parts) {
    const encoder = new TextEncoder();
    const local = [], directory = [];
    let offset=0, length=0;
    const word = n => [n&255,(n>>>8)&255];
    const long = n => [...word(n),...word(n>>>16)];
    for (const [path,body] of Object.entries(parts)) {
      const name = encoder.encode(path), data = encoder.encode(xml+body);
      let crc = -1;
      for (const byte of data) {
        crc ^= byte;
        for (let i=0;i<8;i++) crc = (crc>>>1) ^ (crc&1 ? 0xedb88320 : 0);
      }
      const fields = [20,0,0,0,0,0,0,0,33,0,...long(~crc),...long(data.length),...long(data.length),...word(name.length),0,0];
      const header = new Uint8Array([80,75,3,4,...fields,...name]);
      const entry = new Uint8Array([80,75,1,2,20,0,...fields,...Array(10).fill(0),...long(offset),...name]);
      local.push(header,data);
      directory.push(entry);
      offset += header.length + data.length;
      length += entry.length;
    }
    const count = word(directory.length);
    const end = new Uint8Array([80,75,5,6,0,0,0,0,...count,...count,...long(length),...long(offset),0,0]);
    return new Blob([...local,...directory,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }

  function build(project,results,total) {
    const pkg = "http://schemas.openxmlformats.org/package/2006";
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    return zip({
      "[Content_Types].xml":`<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/></Types>`,
      "_rels/.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml":`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Cost Estimate" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
      "xl/_rels/workbook.xml.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml":styles(),
      "xl/worksheets/sheet1.xml":sheet(project,results,total)
    });
  }
  return {build};
})();
if (typeof module !== "undefined") module.exports = globalThis.EstimateExcel;
