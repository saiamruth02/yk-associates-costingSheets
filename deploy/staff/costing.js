"use strict";

globalThis.Costing = (() => {
  const materialKeys = ["cost", "transport", "labour", "materialRate"];
  const installationKeys = ["install", "accessories", "crew", "miscellaneous", "installRate"];
  const keys = [...materialKeys, ...installationKeys];
  const fieldNames = Object.freeze({
    materialQuantity:"Quantity", materialMeasure:"Unit", installationQuantity:"Quantity", installationMeasure:"Unit",
    cost:"Purchase rate", transport:"Transport", labour:"Labour", materialRate:"Margin",
    install:"Installation rate", accessories:"Accessories", crew:"Labour", miscellaneous:"Miscellaneous", installRate:"Margin"
  });
  const fieldName = (project, key) => project.costFieldNames?.[key]?.trim() || fieldNames[key];
  const defaultPercentages = new Set(["labour", "transport", "materialRate", "installRate"]);
  const isUnitPrice = key => key === "cost" || key === "install";
  const isRate = (key, row) => !isUnitPrice(key) && (row[key + "Unit"] ? row[key + "Unit"] === "pct" : defaultPercentages.has(key));
  const blank = () => Object.fromEntries(["name", ...keys].map(key => [key, ""]));
  const quantityKeys = ["materialQuantity", "installationQuantity"];
  const quantity = (row, type) => row[type + "Quantity"] ?? "1";
  const measure = (row, type) => row[type + "Measure"]?.trim() || "lot";
  const chargesFor = (row, type) => row[type + "Charges"] ?? [];
  const chargeKey = (type, index) => `${type}-charge-${index}`;

  function remarksFor(row) {
    const remarks = row.remarks ?? "";
    const previousDetailRemarks = row.detailRemarks ?? "";
    if (!previousDetailRemarks.trim() || remarks.trim() === previousDetailRemarks.trim()) return remarks;
    return remarks.trim() ? remarks + "\n\n" + previousDetailRemarks : previousDetailRemarks;
  }

  function numberText(value) {
    const text = String(value).trim();
    const grouped = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d*)?$/;
    return grouped.test(text) ? text.replaceAll(",", "") : text;
  }

  function quantityInThousandths(value) {
    const text = numberText(value);
    if (!/^(?:\d+\.?\d{0,3}|\.\d{1,3})$/.test(text)) return null;
    const number = Number(text);
    if (number <= 0 || number > 1000000) return null;
    return BigInt(Math.round(number * 1000));
  }

  function validate(raw, percent, grossMargin = false) {
    const s = numberText(raw);
    if (!s) return "";
    if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(s)) return "Use a positive number or zero, with up to two decimal places.";
    if (percent && grossMargin && Number(s) >= 100) return "Gross margin must be below 100%.";
    if (percent && Number(s) > 1000) return "Enter a percentage up to 1,000%.";
    if (!percent && Number(s) >= 100000000) return "Enter an amount below ₹10 crore per field.";
    return "";
  }

  // Keep full precision for section totals. Round the displayed breakdown separately.
  function calculate(row, method) {
    const errors = {};
    function parse(key, value, percent, grossMargin) {
      const error = validate(value, percent, grossMargin);
      if (error) errors[key] = error;
      return error ? 0n : BigInt(Math.round(Number(numberText(value)) * 100));
    }
    /** @type {Record<string,bigint>} */
    const values = Object.fromEntries(keys.map(key =>
      [key,parse(key, row[key] ?? "", isRate(key,row), method === "margin" && key.endsWith("Rate"))]));
    const materialQuantity = quantityInThousandths(quantity(row, "material"));
    const installationQuantity = quantityInThousandths(quantity(row, "installation"));
    const quantityError = "Enter a quantity from 0.001 to 1,000,000, with up to 3 decimals.";
    if (materialQuantity == null) errors.materialQuantity = quantityError;
    if (installationQuantity == null) errors.installationQuantity = quantityError;
    const scale = 10000n;
    const amountScale = 1000n * scale;
    const amounts = {};
    const roundPaise = (numerator, denominator = amountScale) => (numerator + denominator / 2n) / denominator;

    /** @param {string} type @param {string[]} sectionKeys @param {bigint|null} quantity */
    function quoteSection(type, sectionKeys, quantity) {
      const extraCharges = chargesFor(row,type).map((charge,index) => {
        const key = chargeKey(type,index);
        const percent = charge.unit === "pct";
        return {key, percent, value:parse(key, charge.value ?? "", percent)};
      });
      if (quantity == null || sectionKeys.some(key => errors[key]) || extraCharges.some(charge => errors[charge.key])) return null;
      const rateKey = sectionKeys[0];
      const charges = sectionKeys.slice(1, -1);
      const marginKey = sectionKeys[sectionKeys.length - 1];
      const base = values[rateKey] * quantity;
      const chargeAmounts = charges.map(charge =>
        isRate(charge,row) ? base * values[charge] : values[charge] * amountScale);
      const subtotal = chargeAmounts.reduce((sum, charge) => sum + charge, base * scale);
      const margin = values[marginKey];
      const percentageMargin = isRate(marginKey,row);
      const marginScale = percentageMargin ? (method === "margin" ? scale - margin : scale) : 1n;
      const marginDenominator = amountScale * marginScale;
      const marginNumerator = percentageMargin ? subtotal * margin : margin * marginDenominator;
      const extraAmounts = extraCharges.map(charge => charge.percent ? base * charge.value : charge.value * amountScale);
      const extraTotal = extraAmounts.reduce((sum, amount) => sum + amount, 0n);
      const total = roundPaise((subtotal + extraTotal) * marginScale + marginNumerator, marginDenominator);

      if (total <= BigInt(Number.MAX_SAFE_INTEGER)) {
        amounts[rateKey] = Number(roundPaise(base * scale));
        charges.forEach((charge, index) => { amounts[charge] = Number(roundPaise(chargeAmounts[index])); });
        amounts[marginKey] = Number(roundPaise(marginNumerator, marginDenominator));
        extraCharges.forEach((charge, index) => { amounts[charge.key] = Number(roundPaise(extraAmounts[index])); });
      }
      return total;
    }
    const material = quoteSection("material", materialKeys, materialQuantity);
    const installation = quoteSection("installation", installationKeys, installationQuantity);
    if (material == null || installation == null) return {errors, amounts, material: null, installation: null, selling: null};
    const selling = material + installation;
    if (!Number.isSafeInteger(Number(selling))) {
      errors.materialQuantity = "The line total is too large. Check quantities and rates.";
      return {errors, amounts, material: null, installation: null, selling: null};
    }
    return {errors, amounts, material: Number(material), installation: Number(installation), selling: Number(selling)};
  }

  function totals(results) {
    let material = 0, installation = 0;
    for (const result of results) {
      if (result.selling == null) return null;
      material += result.material;
      installation += result.installation;
    }
    if (!Number.isSafeInteger(material + installation)) return null;
    return {material, installation, selling: material + installation};
  }

  function projectTotals(results, rawOverhead = "") {
    const base = totals(results);
    const error = validate(rawOverhead, true);
    if (!base || error) return {base, selling: null, overhead: null, error};
    const basisPoints = Math.round(Number(numberText(rawOverhead)) * 100);
    const overhead = Number((BigInt(base.selling) * BigInt(basisPoints) + 5000n) / 10000n);
    const selling = base.selling + overhead;
    if (!Number.isSafeInteger(selling)) {
      return {base, selling: null, overhead: null, error: "Project selling price exceeds the supported range."};
    }
    return {base, selling, overhead, error: ""};
  }

  function demo() {
    const rows = [
      ["VRF Outdoor Unit", 185000, 5, 2, 15, 12000, 3500, 4500, 12],
      ["Cassette AC Unit", 48000, 4, 2, 15, 4500, 1500, 2000, 10],
      ["Copper Piping", 32000, 6, 3, 12, 6000, 2000, 3500, 10],
      ["GI Ducting", 65000, 8, 4, 15, 8500, 2500, 5000, 12],
      ["Duct Insulation", 18000, 5, 2, 10, 3200, 800, 2000, 10],
      ["Air Diffuser", 12500, 4, 2, 12, 2000, 500, 1500, 10]
    ].map(([name, cost, labour, transport, materialRate, install, accessories, crew, installRate]) =>
      Object.fromEntries(Object.entries({name,cost,labour,transport,materialRate,install,accessories,crew,installRate}).map(([key,value]) => [key,String(value)])));
    rows[2].installRateUnit = "inr";
    rows[2].installRate = "1200";
    rows[4].materialRateUnit = "inr";
    rows[4].materialRate = "2000";
    return {name: "Meridian Business Park", sample: true, method: "markup", rows, updated: Date.now()};
  }
  return {keys, materialKeys, installationKeys, fieldNames, fieldName, isUnitPrice, isRate, calculate, totals, projectTotals, blank, demo, quantityKeys, quantity, measure, numberText, chargesFor, chargeKey, remarksFor};
})();
if (typeof module !== "undefined") module.exports = globalThis.Costing;
