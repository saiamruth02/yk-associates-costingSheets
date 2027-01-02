"use strict";

globalThis.ExpenseRegister = (() => {
  const {numberText} = typeof module === "undefined" ? globalThis.Costing : require("./costing");
  const fields = [
    ["company","Company name","text"], ["billDate","Bill date","date"],
    ["invoice","Bill ref. / invoice #","text"], ["gstin","GSTIN","text"],
    ["billAmount","Bill amount","decimal"], ["gstRate","GST %","decimal"],
    ["paidAmount","Paid amount","decimal"],
    ["paidDate","Paid date","date"], ["paymentMode","Mode of payment","text"], ["paidBy","Paid by","text"],
    ["siteRef","Site Ref.","text"],
    ["remarks","Remarks","text"]
  ];
  const columns = [
    ["serial","S.No."], ...fields.slice(0,6), ["gross","Bill amount (with GST)"],
    ...fields.slice(6,8), ["balance","Balance to pay"], ...fields.slice(8)
  ];
  const billFields = new Set(["billDate","invoice","gstin","billAmount","gstRate","gross"]);
  const paymentFields = new Set(["paidAmount","paidDate","balance","paymentMode","paidBy"]);
  const columnGroup = key => billFields.has(key) ? "bill" : paymentFields.has(key) ? "payment" : "";
  const moneyFields = new Set(["billAmount","gross","paidAmount","balance"]);

  function hundredths(value, max, allowBlank) {
    const text = numberText(value ?? "");
    if (!text) return allowBlank ? 0 : null;
    if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(text) || Number(text) > max) return null;
    return Math.round(Number(text) * 100);
  }

  function amounts(entry) {
    const bill = hundredths(entry.billAmount, 99999999.99, false);
    const gst = hundredths(entry.gstRate, 100, true);
    const paid = hundredths(entry.paidAmount, 99999999.99, true);
    const invalid = Object.entries({billAmount:bill, gstRate:gst, paidAmount:paid}).find(([,value]) => value === null);
    if (invalid) return {invalid:invalid[0]};
    const gross = bill + Number((BigInt(bill) * BigInt(gst) + 5000n) / 10000n);
    return {billAmount:bill, gross, paidAmount:paid, balance:gross-paid};
  }

  function valid(entry) {
    return entry && fields.every(([key]) => typeof entry[key] === "string") &&
      (entry.projectId == null || typeof entry.projectId === "string") &&
      entry.company.trim() && !amounts(entry).invalid;
  }

  return {fields,columns,columnGroup,moneyFields,amounts,valid};
})();
if (typeof module !== "undefined") module.exports = globalThis.ExpenseRegister;
