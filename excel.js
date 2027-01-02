"use strict";

// A browser-side OOXML export. All user text is stored as inline strings, never formulas.
globalThis.EstimateExcel = (() => {
  const pricing = typeof module === "undefined" ? globalThis.Costing : require("./costing");
  const expenses = typeof module === "undefined" ? globalThis.ExpenseRegister : require("./expenses");
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const escape = text => String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/_x[\da-f]{4}_/gi, m => "_x005F_" + m.slice(1)).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const str = (cell, value, style) => `<c r="${cell}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  const num = (cell, value, style, formula="") => `<c r="${cell}" s="${style}">${formula ? "<f>"+escape(formula)+"</f>" : ""}<v>${value}</v></c>`;
  const row = (id, data, height=24) => `<row r="${id}" ht="${height}" customHeight="1">${data}</row>`;
  const wrappedHeight = (value, charactersPerLine) =>
    Math.min(400,(value || "").split(/\r?\n/).reduce((lines, line) =>
      lines + Math.max(1, Math.ceil(line.length / charactersPerLine)),0) * 16);
  const currency = 164;

  const cellStyle = {
    text: 0, title: 1, project: 2, header: 3, cost: 4, combined: 5, totalLabel: 6, totalCost: 7, number: 8
  };
  const expenseStyles = {
    neutral:{text:[0,9],header:3},
    bill:{text:[10,11],money:[12,13],header:11},
    payment:{text:[14,15],money:[16,17],header:15}
  };

  function styles() {
    const fonts = [
      ["182D44", 10, false], ["162C44", 14, true], ["174F9A", 10, true],
      ["FFFFFF", 10, true], ["006456", 10, true]
    ].map(([color, size, bold]) =>
      `<font>${bold ? "<b/>" : ""}<sz val="${size}"/><color rgb="FF${color}"/><name val="Helvetica Neue"/></font>`);
    const fills = ["174F9A","E8F2FF","E0F5ED","EDF2FA","ECF8EE","DEF1E2","FFF3E6","FBE8D4"].map(color =>
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`);
    const xf = (font, fill = 0, format = 0, align = "left") =>
      `<xf fontId="${font}" fillId="${fill}" numFmtId="${format}" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
    const fmts = [
      xf(0), xf(1), xf(2), xf(3,2), xf(0,0,currency,"right"), xf(2,3,currency,"right"),
      xf(4,4), xf(4,4,currency,"right"), xf(0,0,0,"right"),
      xf(0,5), xf(0,6), xf(0,7), xf(0,6,currency,"right"), xf(0,7,currency,"right"),
      xf(0,8), xf(0,9), xf(0,8,currency,"right"), xf(0,9,currency,"right")
    ];
    return `<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00"/></numFmts>
      <fonts count="${fonts.length}">${fonts.join("")}</fonts>
      <fills count="${fills.length+2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join("")}</fills>
      <borders count="1"><border/></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="${fmts.length}">${fmts.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }

  function columnName(index) {
    let name = "";
    for (; index > 0; index = Math.floor((index - 1) / 26)) {
      name = String.fromCharCode(65 + (index - 1) % 26) + name;
    }
    return name;
  }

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
    const formula = `IF(${marginUnit}${n}="₹",${subtotal}+${marginColumn}${n},${percentMargin})`;
    return {cells: cells.join(""), formula};
  }

  function customBreakdown(item, n, section, columns, amounts) {
    const cells = [], costCells = [];
    pricing.chargesFor(item,section.type).forEach((charge,index) => {
      const [name, value, unit, amount] = columns[index].map(column => column + n);
      const percent = charge.unit === "pct";
      cells.push(str(name,charge.name,cellStyle.text),
        num(value,Number(pricing.numberText(charge.value ?? "")),percent ? cellStyle.number : cellStyle.cost),
        str(unit,percent ? "%" : "₹",cellStyle.text),
        num(amount,amounts[pricing.chargeKey(section.type,index)]/100,cellStyle.cost,
          `IF(${unit}="%",${section.base}${n}*${value}/100,${value})`));
      costCells.push(amount);
    });
    const formula = costCells.length ? "+" + costCells.join("+") : "";
    return {cells: cells.join(""), formula};
  }

  function sheet(project, results, total, withLogo) {
    const columns = [
      ["A","Material name",29], ["B","Make",20], ["C","Material detail",30],
      ["D","UOM",15], ["E","Qty",15], ["F","Item remarks",36], ["G","Item subtotal",19]
    ];
    function addColumn(heading, width) {
      const column = columnName(columns.length + 1);
      columns.push([column,heading,width]);
      return column;
    }
    function addSection(type, group, keys) {
      const [rateKey,...chargeKeys] = keys;
      const quantityName = pricing.fieldName(project,type + "Quantity");
      const measureName = pricing.fieldName(project,type + "Measure");
      const quantity = addColumn(group + " " + (quantityName === "Quantity" ? "quantity" : quantityName),22);
      const measure = addColumn(group + " " + (measureName === "Unit" ? "unit" : measureName),18);
      const rate = addColumn(pricing.fieldName(project,rateKey),18);
      const base = addColumn(group + " base cost",22);
      const chargeColumns = chargeKeys.map(key => {
        const name = pricing.fieldName(project,key);
        return [key,addColumn(name,16),addColumn(name + " unit",19)];
      });
      const margin = chargeColumns.pop();
      const count = project.rows.reduce((max,item) => Math.max(max,pricing.chargesFor(item,type).length),0);
      const custom = Array.from({length:count}, (_,index) => {
        const label = `Charge ${index + 1}`;
        return [addColumn(label + " name",25),addColumn(label + " value",16),
          addColumn(label + " unit",15),addColumn(label + " amount",19)];
      });
      const totalColumn = addColumn(group + " total",21);
      return {type,group,rateKey,quantity,measure,rate,base,charges:chargeColumns,margin,custom,totalColumn};
    }
    const material = addSection("material","Material",pricing.materialKeys);
    const installation = addSection("installation","Installation",pricing.installationKeys);
    const sections = [material,installation];
    const combinedColumn = addColumn("Material + Installation",25);
    const cols = columns.map(([, ,width],i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("");
    const headerRow = 7;
    const headerHeight = Math.max(28,...columns.map(([,name,width]) => wrappedHeight(name,Math.max(1,width-2))));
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
      row(1,str(withLogo ? "B1" : "A1","YK Associates / Cost Estimate" + (project.sample ? " (Sample)" : ""),cellStyle.title)+
        str("I1",`Enter 15 for 15%. Percentage charges use the section base cost and fixed charges apply once per line. Percentage margins use ${method}.${sections.some(section => section.custom.length) ? " Custom charges are added after margin." : ""}`,cellStyle.text),withLogo ? 78 : 30),
      row(2,str("A2","Project name : " + project.name,cellStyle.project)),
      row(3,str("A3","Client",cellStyle.project)+str("B3",project.client || "",cellStyle.text)+
        str("C3","Architect",cellStyle.project)+str("D3",project.architect || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.client,26),wrappedHeight(project.architect,32))),
      row(4,str("A4","Quotation reference",cellStyle.project)+str("B4",project.reference || "",cellStyle.text)+
        str("C4","Date",cellStyle.project)+str("D4",project.estimateDate || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.reference,26))),
      row(5,str("A5","Revision",cellStyle.project)+str("B5",project.revision || "",cellStyle.text),
        Math.max(24,wrappedHeight(project.revision,26))),
      row(6,sections.map(section => str(section.quantity+"6",section.group + " costing",cellStyle.project)).join("")),
      row(headerRow,columns.map(([column,name]) => str(column+headerRow,name,cellStyle.header)).join(""),headerHeight)
    ];

    project.rows.forEach((item,i) => {
      const n = firstItem + i;
      const result = results[i];
      const spec = item.specification || "";
      const breakdown = sections.map(section => {
        const standard = sectionBreakdown(item,n,section,project.method);
        const custom = customBreakdown(item,n,section,section.custom,result.amounts);
        return standard.cells+custom.cells+num(section.totalColumn+n,result[section.type]/100,cellStyle.cost,
          `ROUND(${standard.formula}${custom.formula},2)`);
      }).join("");
      const group = groups.get(item.groupId);
      const subtotal = group?.length > 1 && group[0] === i ?
        num("G"+n,group.reduce((sum,index) => sum + results[index].selling,0)/100,cellStyle.combined,
          `ROUND(${group.map(index => combinedColumn+(index+firstItem)).join("+")},2)`) : "";
      const itemRemarks = pricing.remarksFor(item);
      rows.push(row(n,str("A"+n,item.name,cellStyle.text)+str("B"+n,item.make || "",cellStyle.text)+str("C"+n,spec,cellStyle.text)+
        str("D"+n,pricing.measure(item,"material"),cellStyle.text)+num("E"+n,Number(pricing.numberText(pricing.quantity(item,"material"))),cellStyle.number,material.quantity+n)+str("F"+n,itemRemarks,cellStyle.text)+subtotal+breakdown+
        num(combinedColumn+n,result.selling/100,cellStyle.combined,`ROUND(${material.totalColumn}${n}+${installation.totalColumn}${n},2)`),
        Math.max(24,wrappedHeight(item.name,24),wrappedHeight(spec,26),wrappedHeight(itemRemarks,34),
          ...sections.flatMap(section => pricing.chargesFor(item,section.type).map(charge => wrappedHeight(charge.name,23))))));
    });

    const sum = (column,amount) =>
      num(column+totalRow,amount/100,cellStyle.totalCost,`ROUND(SUM(${column}${firstItem}:${column}${totalRow-1}),2)`);
    const overheadPercent = Number(pricing.numberText(project.overhead ?? ""));
    const subtotalLabel = overheadPercent > 0 ? "Total before overhead" : "Grand total";
    rows.push(row(totalRow,str("A"+totalRow,subtotalLabel,cellStyle.totalLabel)+str("B"+totalRow,"",cellStyle.totalLabel)+
      sum(material.totalColumn,total.material)+sum(installation.totalColumn,total.installation)+sum(combinedColumn,total.selling),30));
    if (overheadPercent > 0) {
      const price = pricing.projectTotals(results, project.overhead);
      const overheadRow = totalRow + 1;
      const sellingRow = totalRow + 2;
      const subtotalCell = combinedColumn + totalRow;
      const overheadCell = combinedColumn + overheadRow;
      rows.push(row(overheadRow,str("A"+overheadRow,"Project Overhead (%)",cellStyle.totalLabel)+
        num("B"+overheadRow,overheadPercent,cellStyle.number)+
        num(overheadCell,price.overhead/100,cellStyle.totalCost,`ROUND(${subtotalCell}*B${overheadRow}/100,2)`)));
      rows.push(row(sellingRow,str("A"+sellingRow,"Project selling price",cellStyle.totalLabel)+
        num(combinedColumn+sellingRow,price.selling/100,cellStyle.totalCost,`ROUND(${subtotalCell}+${overheadCell},2)`)));
    }

    const lastItem = totalRow - 1;
    const unitColumns = sections.flatMap(({charges,margin,custom}) =>
      [...charges,margin,...custom].map(([, ,unit]) => unit));
    const unitRanges = unitColumns.map(unit => `${unit}${firstItem}:${unit}${lastItem}`).join(" ");
    return `<worksheet xmlns="${ns}" xmlns:r="${rel}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="2" ySplit="${headerRow}" topLeftCell="C${firstItem}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
      <cols>${cols}</cols><sheetData>${rows.join("")}</sheetData>
      <mergeCells count="7"><mergeCell ref="${withLogo ? "B1:E1" : "A1:E1"}"/><mergeCell ref="A2:E2"/><mergeCell ref="D3:E3"/><mergeCell ref="D4:E4"/>
        <mergeCell ref="I1:${combinedColumn}1"/>
        ${sections.map(section => `<mergeCell ref="${section.quantity}6:${section.totalColumn}6"/>`).join("")}</mergeCells>
      <dataValidations count="1"><dataValidation type="list" showErrorMessage="1" sqref="${unitRanges}"><formula1>"%,₹"</formula1></dataValidation></dataValidations>
      ${withLogo ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
  }

  // Store package parts uncompressed. ZIP offsets and checksums use bytes.
  function zip(parts) {
    const encoder = new TextEncoder();
    const local = [], directory = [];
    let offset=0, length=0;
    const word = n => [n&255,(n>>>8)&255];
    const long = n => [...word(n),...word(n>>>16)];
    for (const [path,body] of Object.entries(parts)) {
      const name = encoder.encode(path);
      const data = typeof body === "string" ? encoder.encode(xml+body) : new Uint8Array(body);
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

  function logoParts(logo, pkg) {
    const drawing = "http://schemas.openxmlformats.org/drawingml/2006";
    const logoWidth = 90 * 9525, logoHeight = 64 * 9525;
    return {
      "xl/worksheets/_rels/sheet1.xml.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
      "xl/drawings/drawing1.xml":`<xdr:wsDr xmlns:xdr="${drawing}/spreadsheetDrawing" xmlns:a="${drawing}/main" xmlns:r="${rel}">
        <xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>47625</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>47625</xdr:rowOff></xdr:from>
          <xdr:ext cx="${logoWidth}" cy="${logoHeight}"/>
          <xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="YK Associates logo" descr="YK Associates"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
            <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
            <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${logoWidth}" cy="${logoHeight}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>
          <xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`,
      "xl/drawings/_rels/drawing1.xml.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/image" Target="../media/yk-logo.png"/></Relationships>`,
      "xl/media/yk-logo.png":logo
    };
  }

  function packWorkbook(sheetName,worksheet,logo) {
    const pkg = "http://schemas.openxmlformats.org/package/2006";
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    const withLogo = Boolean(logo?.byteLength);
    return zip({
      "[Content_Types].xml":`<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${withLogo ? '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ""}<Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/></Types>`,
      "_rels/.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml":`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
      "xl/_rels/workbook.xml.rels":`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml":styles(),
      "xl/worksheets/sheet1.xml":worksheet,
      ...(withLogo ? logoParts(logo,pkg) : {})
    });
  }

  function build(project,results,total,logo) {
    return packWorkbook("Cost Estimate",sheet(project,results,total,Boolean(logo?.byteLength)),logo);
  }

  function buildExpenses(entries) {
    const widths = {serial:8,company:36,gstin:24,siteRef:45,remarks:105};
    const columns = expenses.columns.map(([key,label],i) => ({
      key,label,column:columnName(i+1),width:widths[key] ?? Math.max(15,label.length + 3),
      style:expenseStyles[expenses.columnGroup(key) || "neutral"]
    }));
    const cols = columns.map(({width},i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("");
    const header = row(1,columns.map(({column,label,style}) => str(column+"1",label,style.header)).join(""),28);
    const rows = entries.map(({entry,index,site,amounts},i) => {
      const n = i+2;
      const stripe = i % 2;
      const cells = columns.map(({key,column,style}) => {
        const cell = column+n;
        if (key === "serial") return num(cell,index+1,style.text[stripe]);
        if (expenses.moneyFields.has(key)) return num(cell,amounts[key]/100,style.money[stripe]);
        if (key === "gstRate" && entry.gstRate) return num(cell,Number(pricing.numberText(entry.gstRate)),style.text[stripe]);
        return str(cell,key === "siteRef" ? site : entry[key] ?? "",style.text[stripe]);
      }).join("");
      return row(n,cells,Math.max(18,wrappedHeight(entry.company,32),wrappedHeight(site,41),wrappedHeight(entry.remarks,100)));
    });
    const lastCell = columns.at(-1).column + (entries.length+1);
    return packWorkbook("Expenses",`<worksheet xmlns="${ns}">
      <sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${cols}</cols><sheetData>${header}${rows.join("")}</sheetData>
      <autoFilter ref="A1:${lastCell}"/></worksheet>`);
  }

  return {build,buildExpenses};
})();
if (typeof module !== "undefined") module.exports = globalThis.EstimateExcel;
