# YK Associates | Cost Estimate
## Customer review before the PRD

**Goal** — Check that the estimate matches how YK prices an HVAC project. Use a fictional example or a completed job with identifying information removed.

### Try one item

1. Open **YK-Estimate.html** in a desktop browser. Choose **New project**, enter a name, then select **Add item**.
2. Search for **Copper Piping**, then select a saved material detail or type one. To manage the saved options, use **Materials**. The project name appears in Project contacts. Enter the quantity, measuring unit and rate in each costing section. Leave **Calculations** set to **Markup on cost**.
3. Enter the following figures. Use the selector next to the installation margin to choose ₹.

| Entry | Material | Installation |
|---|---:|---:|
| Quantity and unit | 2 coils | 25 m |
| Unit rate | ₹5,000 per coil | ₹80 per m |
| Labour | 5% | ₹500 |
| Transport | 2% | — |
| Accessories | — | ₹300 |
| Margin | 10% | ₹400 |
| Expected total | ₹11,770 | ₹3,200 |

**Expected selling price is ₹14,970.** The material base is ₹10,000 + ₹500 + ₹200. The 10% margin adds ₹1,070. Installation adds ₹2,000 + ₹500 + ₹300 + ₹400.

4. Switch the installation margin to **10%**. The installation total should be ₹3,080 and the selling price ₹14,850. Switch back to ₹ to restore the previous ₹400.
5. Use **Add material detail** to cost another size or gauge under the same item. The item subtotal adds the selling prices of its details.
6. Fill in the project details and select **Export Excel**. Check the project name on its own line, the material name next to its detail, and the three costing columns. Scroll right to review quantities, units, rates, charges, margins and item subtotals.

### Decisions for the PRD

| Decision | Customer feedback |
|---|---|
| For ₹1,000 with 20%, does YK quote ₹1,200 or ₹1,250? Does this differ between supply and installation? | |
| Are labour and transport based on the original material amount? Are installation labour and accessories always rupee amounts? | |
| Which rows need quantity, unit, rate, make, material detail or a separate installation quantity? | |
| Which taxes, discounts and rounding rules apply? Which columns should appear on the customer quotation? | |
| Who can view costs, edit, approve and export? How should receipts, supplier payments and outstanding balances link to each project? | |

**Prototype limits** — The browser stores projects locally. Moving the file, clearing browser data or changing browsers may make saved projects unavailable. Excel exports are independent copies. This version records estimates only. It has no shared login, approval workflow or cash ledger.
