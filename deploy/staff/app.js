"use strict";
(() => {
  const {icon} = globalThis.Art;
  const {Costing, EstimateExcel, ExpenseRegister} = globalThis;
  const {keys, materialKeys, installationKeys, isUnitPrice, calculate, totals, isRate, quantityKeys, quantity, measure, numberText, chargesFor, chargeKey} = Costing;
  const $ = selector => document.querySelector(selector);
  const main = $("#screen"), modal = $("dialog"), popup = $("#popup");
  const sidebarToggle = $(".sidebar-toggle");
  const sidebarCollapse = $(".sidebar-collapse");
  const workspaceNav = $("#workspace-nav");
  const logoUrl = $("#yk-logo")?.href;
  const workbookLogo = logoUrl ? fetch(logoUrl).then(response => response.ok ? response.arrayBuffer() : null).catch(() => null) : null;
  const hosted = document.documentElement?.hasAttribute("data-staff");
  const storeKey = "yk.cost-estimates.v1";
  const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;").replaceAll(">", "&gt;");
  const formats = [0, 2].map(digits => new Intl.NumberFormat("en-IN", {minimumFractionDigits: digits, maximumFractionDigits: digits}));
  const format = n => formats[Number(!Number.isInteger(n))].format(n);
  const money = p => p == null ? "—" : "₹" + format(p / 100);
  function price(input = "") {
    const value = Number(numberText(input));
    return input !== "" && Number.isFinite(value) ? format(value) : input;
  }
  let state, storedSnapshot = null, storageOK = true, storagePaused = false;
  let timer, popupOwner, focusNewItem = false, selected = 0, catalogQuery = "", projectQuery = "";
  let staffPage = hosted ? "loading" : "workspace", staffMessage = "", staffEmail = "";
  let staffClient, staffWriter, staffProfile, staffPoll, staffAttempt = 0, cloudStatus = "saved";
  let staffSignedIn = false, staffLoggingOut = false;
  const superAdmin = () => staffProfile?.approved && staffProfile.role === "super_admin";

  function readWorkspace(snapshot) {
    const workspace = JSON.parse(snapshot);
    const isText = value => typeof value === "string";
    const fieldKeys = ["specification", "materialMeasure", "installationMeasure", "remarks", "detailRemarks", "make"];
    const numericKeys = [...keys, ...quantityKeys];
    const isAmount = value => value == null || isText(value) || typeof value === "number";
    const isCharge = charge => charge && isText(charge.name) && ["inr","pct"].includes(charge.unit) &&
      [charge.value,charge.inr,charge.pct].every(isAmount);
    const isChargeList = value => value == null || (Array.isArray(value) && value.every(isCharge));
    const isRow = row => row && isText(row.name) &&
      fieldKeys.every(key => row[key] == null || isText(row[key])) &&
      numericKeys.every(key => isAmount(row[key])) &&
      isChargeList(row.materialCharges) && isChargeList(row.installationCharges);
    const isFieldNames = value => value == null || (typeof value === "object" && !Array.isArray(value) &&
      Object.values(value).every(isText));
    const isProject = project => project && isText(project.name) && isAmount(project.overhead) && isFieldNames(project.costFieldNames) &&
      (project.expenseSiteId == null || isText(project.expenseSiteId)) &&
      (project.expensesEnabled == null || typeof project.expensesEnabled === "boolean") &&
      Array.isArray(project.rows) && project.rows.every(isRow);
    const isMaterial = material => material && isText(material.name) &&
      Array.isArray(material.specifications) && material.specifications.every(isText);
    if (!workspace || !Array.isArray(workspace.projects) || !workspace.projects.every(isProject) ||
      (workspace.materials != null && (!Array.isArray(workspace.materials) || !workspace.materials.every(isMaterial))) ||
      (workspace.expenses != null && (!Array.isArray(workspace.expenses) || !workspace.expenses.every(ExpenseRegister.valid)))) {
      throw new Error("Invalid workspace data");
    }
    if (!Number.isInteger(workspace.active) || !workspace.projects[workspace.active]) workspace.active = 0;
    workspace.expenses ??= [];
    return workspace;
  }

  if (!hosted) {
    try {
      storedSnapshot = localStorage.getItem(storeKey);
      if (storedSnapshot !== null) state = readWorkspace(storedSnapshot);
    } catch {
      storagePaused = true;
      storageOK = false;
    }
  }
  state ??= {projects:hosted ? [] : [Costing.demo()], active:0};
  state.expenses ??= [];
  const current = () => state.projects[state.active];
  const normalize = value => value.trim().toLocaleLowerCase("en-IN");
  const demoSpecifications = [
    ["14 HP · 3 phase", "18 HP · 3 phase"], ["2 TR · 4-way"], ["15.88 mm OD · 1 mm wall", "19.05 mm OD · 1 mm wall"],
    ["22 gauge · 600 × 400 mm", "24 gauge · 400 × 250 mm"], ["19 mm · closed cell"], ["300 × 300 mm · 4-way"]
  ];
  state.materials ??= hosted ? [] : Costing.demo().rows.map((row, index) => ({name:row.name, specifications:demoSpecifications[index]}));
  const projectRoutes = {estimate:"#estimate", expenses:"#estimate/expenses", summary:"#estimate/summary", "project-materials":"#estimate/materials"};
  const estimateLists = {"cost-projects":"estimate", "expense-projects":"expenses"};
  function page() {
    const route = location.hash.slice(1);
    if (Object.hasOwn(estimateLists,route)) return route;
    if (current() && location.hash === projectRoutes.estimate) return "estimate";
    if (location.hash === projectRoutes.expenses) return "expense-projects";
    if (current() && location.hash === projectRoutes.summary) return "summary";
    if (current() && location.hash === projectRoutes["project-materials"]) return "project-materials";
    return "home";
  }
  const catalogMatch = name => state.materials.find(material => normalize(material.name) === normalize(name));
  const results = p => p.rows.map(r => calculate(r, p.method));
  const projectPrice = (project, list = results(project)) => Costing.projectTotals(list, project.overhead ?? "");
  const cloudLabels = {saved:"Saved online", pending:"Saving changes…", error:"Changes not saved", conflict:"Workspace changed elsewhere"};
  const status = () => hosted ? icon(cloudStatus === "saved" ? "saved" : "info",17) + cloudLabels[cloudStatus] :
    storageOK ? icon("saved", 17) + "Saved locally" : icon("info") + "Storage unavailable";

  function updateCloudStatus(next) {
    const changed = next !== cloudStatus;
    cloudStatus = next;
    if ($("#status")) $("#status").innerHTML = status();
    $("#retry-save").hidden = next !== "error";
    if (changed && next === "error") notify("Your changes are still in this tab. Use Retry save to try again.");
    if (changed && next === "conflict") notify("Another session changed the workspace or your access changed. Review your unsaved work before reloading.");
  }

  function showStorageWarning(message) {
    storageOK = false;
    if ($("#status")) $("#status").innerHTML = status();
    notify(message);
  }

  function save(changed = true) {
    if (changed && current()) current().updated = Date.now();
    if (hosted) {
      staffWriter?.queue({projects:state.projects,materials:state.materials,expenses:state.expenses});
      return false;
    }
    if (!storagePaused) {
      try {
        if (localStorage.getItem(storeKey) !== storedSnapshot) {
          storagePaused = true;
          showStorageWarning("This workspace changed in another tab. Changes here are only in memory.");
          return false;
        }
        const snapshot = JSON.stringify(state);
        localStorage.setItem(storeKey, snapshot);
        storedSnapshot = snapshot;
        storageOK = true;
      } catch {
        storageOK = false;
      }
    }
    if (!storageOK) {
      showStorageWarning("Changes are only in memory. Export your estimate before closing or reloading.");
      return false;
    }
    if ($("#status")) $("#status").innerHTML = status();
    return true;
  }
  function notify(text) {
    clearTimeout(timer);
    $("#toast").textContent = text;
    timer = setTimeout(() => { $("#toast").textContent = ""; }, 3500);
  }
  function button(action, title, symbol, cls = "", extra = "") {
    return `<button type="button" class="${cls}" data-action="${action}" ${extra}>${symbol ? icon(symbol) : ""}${title}</button>`;
  }
  const small = (action, title, symbol, extra = "") => button(action, "", symbol, "icon-button", `aria-label="${title}" title="${title}" ${extra}`);
  const projectsByRecent = () => state.projects.map((p,i) => ({p,i})).sort((a,b) => b.p.updated-a.p.updated);
  const projectType = project => project.startView === "expenses" ? "expenses" : "estimate";
  const hasExpenses = project => projectType(project) === "expenses" || project.expensesEnabled === true;
  const expenseAction = (project,index) => button("addToExpenses",hasExpenses(project) ? "Open Expenses" : "Add to Expenses",hasExpenses(project) ? "right" : "plus","outline expense-project-action",`data-id="${index}"`);
  let dashboardFilter = "all", costProjectQuery = "";
  let focusExpensesHeading = false;
  let expenseSiteFilter = "all", expenseQuery = "";
  const listSort = {projects:"oldest", expenses:"oldest"};
  function sortEntries(entries, order, name) {
    if (order === "latest") return entries.reverse();
    if (order === "name") return entries.sort((a,b) => name(a).localeCompare(name(b)));
    return entries;
  }

  function sortControl(key, alphabeticLabel) {
    const choices = [["oldest","Oldest added"],["latest","Latest added"],["name",alphabeticLabel]];
    return `<label class="field">Sort by<select class="expense-link-select" data-list-sort="${key}">
      ${choices.map(([value,label]) => `<option value="${value}"${listSort[key] === value ? " selected" : ""}>${label}</option>`).join("")}
    </select></label>`;
  }
  const listPages = new Map();
  const pageSize = 15;
  let lastRailSelection;
  function paginate(items, key, label, size = pageSize) {
    const last = Math.max(0,Math.ceil(items.length / size) - 1);
    const pageIndex = Math.min(last,Math.max(0,listPages.get(key) ?? 0));
    listPages.set(key,pageIndex);
    const start = pageIndex * size;
    const attrs = `data-list="${key}"`;
    return {
      items:items.slice(start,start + size),
      controls:last ? `<div class="pagination" role="group" aria-label="${label} pages">
        ${button("pageList","","left","outline",`${attrs} data-step="-1" aria-label="Previous page"${pageIndex === 0 ? " disabled" : ""}`)}
        <span tabindex="-1" role="status">${start + 1}–${Math.min(start + size,items.length)} of ${items.length}</span>
        ${button("pageList","","right","outline",`${attrs} data-step="1" aria-label="Next page"${pageIndex === last ? " disabled" : ""}`)}
      </div>` : ""
    };
  }

  function quotationTags(project) {
    const date = String(project.estimateDate ?? "").trim();
    const displayDate = date.replace(/^(\d{4})-(\d{2})-(\d{2})$/,"$3/$2/$1");
    const details = [["Quotation reference",project.reference],["Date",displayDate],["Revision",project.revision]];
    return `<span class="quotation-tags">${details.map(([label,value]) =>
      `<span class="quotation-tag"><span>${label}</span> ${esc(String(value ?? "").trim() || "—")}</span>`).join("")}</span>`;
  }

  function projectsInEntryOrder(filter) {
    return state.projects.map((p,i) => ({p,i})).filter(({p}) =>
      filter === "all" || (filter === "expenses" ? hasExpenses(p) : projectType(p) === "estimate"));
  }

  function matchingProjects(filter, isCostList) {
    const query = isCostList ? normalize(costProjectQuery) : "";
    const projects = projectsInEntryOrder(filter).map((project,index) => ({...project,serial:index+1}))
      .filter(({p}) => !query || [p.name,p.reference,p.revision].some(value => normalize(value ?? "").includes(query)));
    return isCostList ? sortEntries(projects,listSort.projects,({p}) => p.name) : projects;
  }

  function projectList(view,filter,label) {
    const type = estimateLists[view];
    const projects = matchingProjects(filter,type === "estimate");
    const paging = paginate(projects,view,"Projects");
    return `<div class="toolbar"><h2>${label} <span class="count" role="status">${projects.length}</span></h2></div>
      ${paging.items.map(({p,i,serial}) => `<div class="project">
      <button class="open" data-action="open" data-id="${i}" ${filter === "expenses" ? 'data-destination="expenses"' : ""}>
        ${type === "estimate" ? `<span class="tile">${icon("folder",22)}</span>` : `<span class="project-serial" title="Serial number">#${serial}</span>`}
        <span class="project-list-details">
          <span class="project-title-line"><strong>${esc(p.name)}${p.sample ? ' <em>Sample</em>' : ""}</strong>${type === "estimate" ? quotationTags(p) : ""}</span>
          <small>${filter === "expenses" ? projectType(p) === "estimate" ? "Linked to Cost Estimate" : "Expense project" : `${p.rows.length} line item${p.rows.length === 1 ? "" : "s"}`}</small>
        </span>
        ${filter !== "expenses" && projectType(p) === "estimate" ? `<b>${money(projectPrice(p).selling)}</b>` : ""}${icon("right")}</button>
      <div class="project-row-actions">${type === "estimate" ? expenseAction(p,i) : ""}
      ${small("projectMenu","Project actions","more",`data-id="${i}"`)}</div></div>`).join("") ||
      `<div class="empty">${type === "estimate" && normalize(costProjectQuery) ? "No projects match your search." : "No projects in this view yet."}</div>`}${paging.controls}`;
  }

  function homeView(view) {
    const sections = [["all","All projects","folder"],["estimate","Cost estimates","sheet"],["expenses","Expenses","rupee"]];
    const type = estimateLists[view];
    const filter = type ?? dashboardFilter;
    const listLabel = type ? "Projects" : sections.find(([name]) => name === filter)[1];
    const title = type === "expenses" ? "Expenses" : type === "estimate" ? "Cost Estimate" : "Dashboard";
    const newCost = button("new","New cost project","plus","primary");
    const newExpense = button("newExpense","New expense project","plus",type ? "primary" : "outline");
    const actions = type === "expenses" ? newExpense + button("linkExpense","Add from Cost Estimate","plus","outline") :
      type === "estimate" ? newCost : newCost + `<a class="outline" href="#expense-projects" data-action="openExpensesRegister">${icon("rupee")}Expenses</a>`;
    return `<div class="heading"><div><h1>${title}</h1><span id="status" role="status">${status()}</span></div>
      <div class="actions">${actions}</div></div>
      ${type ? "" : `<section class="dashboard-overview" aria-label="Filter projects">
      ${sections.map(([type,label,symbol]) => `<button type="button" data-action="projectFilter" data-filter="${type}" aria-pressed="${dashboardFilter === type}" class="panel dashboard-card">
        <span class="tile ${type === "expenses" ? "installation" : "material"}">${icon(symbol,18)}</span><span>${label}</span><strong>${projectsInEntryOrder(type).length}</strong>
      </button>`).join("")}
      </section>`}
      ${type === "estimate" ? `<div class="expense-filters"><label class="field">Search projects
        <span class="search-box">${icon("search",16)}<input type="search" id="cost-project-search" placeholder="Name, quotation or revision" value="${esc(costProjectQuery)}"></span>
      </label>${sortControl("projects","Project name A–Z")}</div>` : ""}
      <section class="panel">
      <div id="project-list-results">${projectList(view,filter,listLabel)}</div></section>
      <p class="footnote">${icon("info",16)} ${hosted ? "Projects and materials are saved to the shared YK Associates workspace." : "Projects are stored in this browser only. Clearing site data removes them."}</p>`;
  }
  function navigate(index, destination = "estimate") {
    if (state.active !== index) listPages.delete("summary");
    if (state.active !== index || page() !== "estimate") selected = 0;
    state.active = index;
    let hash = projectRoutes[destination];
    if (destination === "expenses") {
      const project = current();
      project.expenseSiteId ??= crypto.randomUUID();
      expenseSiteFilter = "project:" + project.expenseSiteId;
      expenseQuery = "";
      listPages.delete("expenses");
      focusExpensesHeading = true;
      hash = "#expense-projects";
    }
    save(false);
    if (location.hash !== hash) location.hash = hash;
    else render();
  }
  function openProjectExpenses(index) {
    const project = state.projects[index];
    if (!project) return;
    if (!hasExpenses(project)) {
      project.expensesEnabled = true;
      notify("Project added to Expenses.");
    }
    navigate(index,"expenses");
  }
  function linkExpenseDialog() {
    const available = projectsByRecent().filter(({p}) => !hasExpenses(p));
    if (!available.length) {
      dialog("Add from Cost Estimate","<p>No cost projects are available to add. Create a cost project first or open an existing project in Expenses.</p>");
      return;
    }
    dialog("Add project as Site Ref.",`<label class="field">Cost project
      <select name="project" class="expense-link-select" required autofocus>
        <option value="" disabled selected>Select a project</option>
        ${available.map(({p,i}) => `<option value="${i}">${esc(p.name)}</option>`).join("")}
      </select></label>`,"Add to Expenses", data => {
      const raw = data.get("project");
      const index = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : -1;
      const entry = available.find(({i}) => i === index);
      if (!entry || state.projects[index] !== entry.p) {
        modal.close();
        return notify("The project list changed. Open it again to select a project.");
      }
      modal.close();
      openProjectExpenses(index);
    });
  }
  function closeMenu() {
    popup.hidden = true;
    popup.innerHTML = "";
  }
  function menu(owner, content) {
    popupOwner = owner;
    popup.innerHTML = content;
    popup.hidden = false;
    const pos = owner.getBoundingClientRect();
    const scale = Number.parseFloat(getComputedStyle(document.body).zoom) || 1;
    const viewportWidth = innerWidth / scale, viewportHeight = innerHeight / scale;
    const left = pos.left / scale, right = pos.right / scale;
    const top = pos.top / scale, bottom = pos.bottom / scale;
    const alignedLeft = left > viewportWidth / 2 ? right - popup.offsetWidth : left;
    popup.style.left = Math.max(10,Math.min(viewportWidth - popup.offsetWidth - 12,alignedLeft)) + "px";
    popup.style.top = (bottom + popup.offsetHeight + 12 > viewportHeight ? Math.max(10,top - popup.offsetHeight - 4) : bottom + 4) + "px";
    popup.querySelector("button").focus({preventScroll:true});
  }
  function dialog(title, body, submit = "", fn = null, danger = false) {
    modal.innerHTML = `<form><div class="modal-head"><h2 id="modal-heading">${title}</h2>${small("close","Close","close")}</div>${body}
      <div class="modal-actions">${submit ? button("close","Cancel","","outline",danger ? "autofocus" : "") + `<button class="${danger ? "danger" : "primary"}">${submit}</button>` : button("close","Got it","","primary")}</div></form>`;
    modal.querySelector("form").onsubmit = e => {
      e.preventDefault();
      if (fn) fn(new FormData(e.currentTarget));
    };
    modal.showModal();
  }
  function projectDialog(index, destination = "estimate") {
    const p = state.projects[index];
    dialog(p ? "Rename project" : destination === "expenses" ? "New expense project" : "New cost project",
      `<label class="field">Project name<input name="name" autocomplete="off" maxlength="80" required autofocus pattern=".*\\S.*" placeholder="Enter project name" value="${esc(p?.name || "")}"></label>`,
      p ? "Save name" : "Create project", data => {
        const name = data.get("name").trim();
        if (!name) return;
        modal.close();
        if (p) {
          p.name = name;
          p.updated = Date.now();
          save(false);
          render();
        } else {
          state.projects.push({name, startView:destination, rows:[], method:"markup", updated:Date.now()});
          if (destination === "estimate") {
            costProjectQuery = "";
            const position = matchingProjects("estimate",true).findIndex(({i}) => i === state.projects.length - 1);
            listPages.set("cost-projects",Math.floor(position / pageSize));
          }
          if (dashboardFilter === "all" || dashboardFilter === destination) {
            const lastDashboardPage = Math.floor((projectsInEntryOrder(dashboardFilter).length - 1) / pageSize);
            listPages.set("home",lastDashboardPage);
          }
          focusNewItem = destination === "estimate";
          navigate(state.projects.length-1,destination);
        }
      });
  }
  async function download(p) {
    const logo = await workbookLogo;
    if (!p.rows.length) return notify("Add at least one material before exporting.");
    for (const [i,row] of p.rows.entries()) {
      const key = Object.keys(calculate(row,p.method).errors)[0];
      if (!row.name.trim() || key) {
        selected = i;
        render();
        focusField(row.name.trim() ? key : "name");
        return notify(row.name.trim() ? "Correct the highlighted value before exporting." : "Select a material name for row " + (i+1) + ".");
      }
    }
    const list = results(p);
    const price = projectPrice(p,list);
    if (price.error) return notify(price.error);
    if (!price.base) return notify("Project total exceeds the supported range.");
    try {
      downloadWorkbook(EstimateExcel.build(p,list,price.base,logo),p.name.replace(/[\\/:*?"<>|]/g,"-") + " - Cost Estimate.xlsx");
      notify("Excel file prepared.");
    } catch { notify("Could not create the Excel file. Your estimate is unchanged."); }
  }
  function downloadWorkbook(workbook,filename) {
    const url = URL.createObjectURL(workbook);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  }
  const itemName = row => row.name.trim() || "Untitled item";
  function groupItems(rows) {
    const groups = new Map();
    rows.forEach((row,index) => {
      const id = row.groupId ?? index;
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(index);
    });
    return [...groups.values()];
  }
  const activeGroup = rows => groupItems(rows).find(group => group.includes(selected)) || [];
  const groupTotal = (list, indexes) => totals(indexes.map(index => list[index]))?.selling;
  const costHead = (title, symbol, theme = "") => `<div class="section-title"><span class="tile ${theme}">${icon(symbol,19)}</span><h2>${title}</h2></div>`;
  function summary(project) {
    return `<aside class="panel estimate-summary" aria-labelledby="project-totals-heading">
      <h2 id="project-totals-heading">Project totals</h2>
      <dl><div class="summary-material"><dt>Project material total</dt><dd data-sum="material"></dd></div>
      <div class="summary-installation"><dt>Project installation total</dt><dd data-sum="installation"></dd></div></dl>
      <label class="field" for="project-overhead">Project Overhead (%)
        <input id="project-overhead" data-project-key="overhead" inputmode="decimal" placeholder="0" value="${esc(project.overhead ?? "")}" aria-describedby="overhead-error">
      </label>
      <p id="overhead-error" class="field-error" role="status"></p>
      <dl><div class="summary-selling"><dt>Project selling price</dt><dd data-sum="selling" aria-live="polite"></dd></div></dl>
      <p id="error" role="status"></p></aside>`;
  }
  function costField(row, key, result, section, custom) {
    const error = result.errors[key];
    const value = custom ? custom.charge.value : row[key];
    const label = custom ? custom.charge.name : Costing.fieldName(current(),key);
    const percent = custom ? custom.charge.unit === "pct" : isRate(key,row);
    const fixed = isUnitPrice(key);
    const fieldType = fixed ? " rate-field" : "";
    const field = `<div class="input-shell">
      <input id="${key}" data-key="${key}" inputmode="decimal" autocomplete="off" aria-invalid="${!!error}" aria-describedby="${key}-error" placeholder="0" value="${esc(error ? value : price(value ?? ""))}">
      ${fixed ? '<span class="fixed-unit">₹</span>' : ""}</div>`;
    const chargeAttrs = custom ? ` data-charge-type="${custom.type}" data-charge-index="${custom.index}"` : "";
    return `<div class="field price-field${fieldType}"${chargeAttrs}>
      <label for="${key}">${esc(label)}</label>
      ${field}${fixed ? "" : pricingToggle(key,section,label,percent)}
      <output class="calculated-cost" for="${key}" data-amount="${key}" aria-label="${section} ${fixed ? "base cost" : esc(label) + " amount"}" aria-live="off">${money(result.amounts[key])}</output>
      <p class="field-error" id="${key}-error">${esc(error || "")}</p></div>`;
  }
  function pricingToggle(key, section, label, percent) {
    return `<div class="margin-toggle" role="radiogroup" aria-label="${section} ${esc(label)} unit">
      <input type="radio" id="${key}-pct" name="${key}-unit" data-price-unit="${key}" value="pct" aria-label="Percentage" ${percent ? "checked" : ""}>
      <label for="${key}-pct">%</label>
      <input type="radio" id="${key}-inr" name="${key}-unit" data-price-unit="${key}" value="inr" ${!percent ? "checked" : ""} aria-label="Rupees">
      <label for="${key}-inr">₹</label>
      <span class="margin-thumb" aria-hidden="true"></span>
      </div>`;
  }
  function measureField(key, label, value, accessibleLabel = label) {
    return `<div class="field"><label for="${key}">${esc(label)}</label><div class="input-shell">
      <input id="${key}" name="${key}" data-key="${key}" aria-label="${esc(accessibleLabel)}" autocomplete="off" maxlength="40" placeholder="e.g. sq ft" value="${esc(value)}">
      </div></div>`;
  }
  function costSection(row, result, type, title, symbol, fields) {
    const group = type === "installation" ? "Installation" : "Material";
    const key = type + "Quantity";
    const measureKey = type + "Measure";
    const quantityLabel = Costing.fieldName(current(),key);
    const measureLabel = Costing.fieldName(current(),measureKey);
    const measureAccessibleLabel = measureLabel === "Unit" ? group + " measuring unit" : group + " " + measureLabel;
    const error = result.errors[key];
    const customFields = chargesFor(row,type).map((charge,index) =>
      costField(row,chargeKey(type,index),result,group,{type,index,charge})).join("");
    return `<section class="cost-section ${type}" aria-label="${title}">
      <div class="editor-title">${costHead(title,symbol,type)}
        <div class="actions">
          ${small("editCostFields","Edit " + type + " fields","edit",`data-charge-type="${type}"`)}
          ${small("addCharge","Add " + type + " charge","plus",`data-charge-type="${type}"`)}
        </div></div>
      <div class="fields measurement-fields">
      <div class="field"><label for="${key}">${esc(quantityLabel)}</label><div class="input-shell"><input id="${key}" data-key="${key}" aria-label="${esc(group + " " + quantityLabel)}" inputmode="decimal" autocomplete="off" aria-invalid="${!!error}" aria-describedby="${key}-error" value="${esc(quantity(row,type))}"></div>
      <p class="field-error" id="${key}-error">${esc(error || "")}</p></div>
      ${measureField(measureKey,measureLabel,measure(row,type),measureAccessibleLabel)}</div>
      <div class="pricing-fields"><div class="pricing-heading" aria-hidden="true"><span>Calculated cost</span></div>
        ${fields.map(key => costField(row,key,result,group)).join("")}${customFields}</div>
      <div class="section-total"><span>${group} total</span><b data-result="${type}">${money(result[type])}</b></div></section>`;
  }

  function picker(id, label, value, placeholder) {
    const searchLabel = id === "name" ? "Search materials" : "Search material details";
    return `<div class="field picker"><label id="${id}-label" for="${id}">${label}</label>
      <button type="button" id="${id}" class="input-shell picker-toggle" data-key="${id}" data-action="picker"
        data-placeholder="${placeholder}" aria-expanded="false" aria-controls="${id}-dropdown" aria-labelledby="${id}-label ${id}-value">
        <span id="${id}-value" class="picker-value${value ? "" : " placeholder"}">${esc(value || placeholder)}</span>${icon("down",16)}
      </button>
      <div class="picker-dropdown" id="${id}-dropdown" hidden>
        <input type="search" class="picker-search" aria-label="${searchLabel}" placeholder="${searchLabel}" autocomplete="off">
        <ul class="choices" aria-label="${label} options"></ul>
        <p class="choice-message" role="status"></p>
      </div></div>`;
  }
  function projectHeader(project) {
    const field = (key,label,placeholder = "",type = "text") =>
      `<label class="field">${label}<input data-project-key="${key}" type="${type}" maxlength="100"
        placeholder="${placeholder}" value="${esc(project[key] || "")}"></label>`;
    return `<div class="project-details">
      <section class="panel project-detail-card contacts" aria-label="Project contacts">
        ${costHead("Project contacts","people","material")}
        <div class="contact-fields">
          ${field("name","Project name")}
          ${field("client","Client","Client name")}
          ${field("architect","Architect","Architect name")}
        </div>
      </section>
      <section class="panel project-detail-card quotation" aria-label="Quotation details">
        ${costHead("Quotation details","sheet","installation")}
        <div class="quotation-fields">
          ${field("reference","Quotation reference","e.g. YK-025")}
          ${field("estimateDate","Date","","date")}
          ${field("revision","Revision","e.g. 01")}
        </div>
      </section>
    </div>`;
  }
  const variantName = (row,order) => row.specification?.trim() || "Material detail " + (order + 1);
  function variantList(rows, list, group) {
    if (group.length < 2) return "";
    return `<div class="variants" aria-label="Material details">${group.map((index,order) =>
      `<button class="variant-entry" data-action="selectVariant" data-id="${index}" aria-pressed="${index === selected}">
      <span>${esc(variantName(rows[index],order))}</span><b>${money(list[index].selling)}</b></button>`).join("")}</div>`;
  }
  function estimateView(project) {
    const list = results(project), groups = groupItems(project.rows);
    const group = groups.find(indexes => indexes.includes(selected)) || [];
    const row = project.rows[selected], result = list[selected];
    if (row !== lastRailSelection) {
      lastRailSelection = row;
      listPages.set("items",Math.floor(Math.max(0,groups.indexOf(group)) / 8));
    }
    const paging = paginate(groups,"items","Estimate items",8);
    const itemList = paging.items.map(indexes => {
      const index = indexes[0], item = project.rows[index];
      return `<button class="item-entry" data-action="selectItem" data-id="${index}" aria-pressed="${indexes.includes(selected)}"><span><strong>${esc(itemName(item))}</strong><small>${esc(indexes.length > 1 ? indexes.length + " material details" : item.specification || "")}</small></span><span class="item-amount">${money(groupTotal(list,indexes))}</span></button>`;
    }).join("");
    return `<div class="project-page-head">
      <div class="breadcrumb"><a href="#cost-projects">Cost projects</a></div>
      <div class="heading"><div><h1>Cost Estimate</h1>
      <div class="project-meta">${project.sample ? '<span class="sample">Sample project</span>' : ""}<span id="status" role="status">${status()}</span></div></div>
      <div class="actions">${expenseAction(project,state.active)}${button("switch","Switch project","down","outline")}${button("settings","Calculations","sliders","outline")}${button("export","Export Excel","download","primary")}</div></div>
      </div>
      <div class="project-workspace"><div class="project-workspace-main">
      ${projectHeader(project)}
      <div class="estimate-layout${row ? "" : " empty-estimate"}">
      ${row ? `<aside class="panel item-rail" aria-label="Estimate items"><div class="rail-heading"><h2>Items <span class="count">${groups.length}</span></h2></div>
      <div class="item-list">${itemList}</div>${paging.controls}
      <label class="mobile-items">Editing item<select id="item-select">${groups.map(indexes => `<option value="${indexes[0]}" ${indexes.includes(selected) ? "selected" : ""}>${esc(itemName(project.rows[indexes[0]]))}</option>`).join("")}</select></label>
      ${button("add","Add item","plus","outline add-item")}</aside>` : ""}
      <div class="item-editor">
      ${row ? `<article class="panel costing-sheet"><section class="editor-card details">
        <div class="editor-title">${costHead("Item details","box")}<div class="actions">${button("addVariant","Add material detail","plus","outline")}${small("rowMenu","Item actions","more")}</div></div>
        <div class="detail-fields">${picker("name","Material name",row.name,"Select material")}
        <label class="field" for="make">Make<input id="make" data-key="make" maxlength="100" autocomplete="off" placeholder="e.g. Blue Star" value="${esc(row.make || "")}"></label>
        ${picker("specification","Material detail",row.specification || "","Select detail")}</div>
        ${variantList(project.rows,list,group)}
        </section>
        <div class="cost-columns">
        ${costSection(row,result,"material","Material costing","box",materialKeys)}
        ${costSection(row,result,"installation","Installation costing","wrench",installationKeys)}
        </div>
        <div class="item-total"><strong>${group.length > 1 ? "Selling price for this detail" : "Item selling price"}</strong><b data-result="selling">${money(result.selling)}</b>
        ${group.length > 1 ? `<div class="group-total"><strong>Item subtotal</strong><b id="group-total">${money(groupTotal(list,group))}</b></div>` : ""}</div>
        </article>
        <section class="panel editor-card field remarks-field" aria-labelledby="remarks-label">
          <label id="remarks-label" for="item-remarks">Item remarks</label>
          <textarea id="item-remarks" rows="2" placeholder="e.g. Confirm delivery date">\n${esc(Costing.remarksFor(row))}</textarea>
        </section>` : `<section class="panel empty"><span class="tile">${icon("box",24)}</span><h2>Add your first item</h2><p>Select a material from your library to start costing.</p>${button("add","Add item","plus","primary")}</section>`}
      </div></div></div>${summary(project)}</div>`;
  }

  const sortedMaterials = () => state.materials.map((material,index) => ({material,index}))
    .sort((a,b) => a.material.name.localeCompare(b.material.name));

  function catalogList() {
    const query = normalize(catalogQuery);
    const entries = sortedMaterials().filter(({material}) =>
      [material.name,...material.specifications].some(value => normalize(value).includes(query)));
    if (!entries.length) return `<div class="empty"><span class="tile">${icon(query ? "search" : "box",24)}</span>
      <h2>${query ? "No matching materials" : "Add your first material"}</h2>${query ? button("clearSearch","Clear search","","outline") : button("newMaterial","Add material","plus","primary")}</div>`;
    const paging = paginate(entries,"materials","Materials");
    return paging.items.map(({material,index}) => `<button class="catalog-entry" data-action="editMaterial" data-id="${index}">
      <span class="tile">${icon("box",18)}</span><span class="catalog-text"><strong>${esc(material.name)}</strong>
      <small>${material.specifications.length ? material.specifications.length + " material detail" + (material.specifications.length === 1 ? "" : "s") : "No material details"}</small></span>
      <span class="spec-tags">${material.specifications.slice(0,2).map(value => `<span>${esc(value)}</span>`).join("")}${material.specifications.length > 2 ? `<span>+${material.specifications.length - 2}</span>` : ""}</span>${icon("right",18)}</button>`).join("") + paging.controls;
  }

  function projectOverviewList() {
    const query = normalize(projectQuery);
    const projects = projectsByRecent().filter(({p}) => normalize(p.name).includes(query));
    if (!projects.length) return `<p class="project-overview-empty">${state.projects.length ? "No matching projects." : "No projects yet."}</p>`;
    const paging = paginate(projects,"project-overview","Project overview");
    return paging.items.map(({p,i}) => `<button type="button" class="project-overview-entry" data-action="open" data-id="${i}">
      <span><strong>${esc(p.name)}</strong><small>${p.rows.length} line item${p.rows.length === 1 ? "" : "s"}</small></span>${icon("right",16)}</button>`).join("") + paging.controls;
  }

  function catalogView() {
    return `<div class="heading catalog-heading"><div><h1>Materials</h1><span id="status" role="status">${status()}</span></div>
      <div class="actions"><a class="outline" href="${projectRoutes.estimate}">Back to estimate</a>${button("newMaterial","Add material","plus","primary")}</div></div>
      <div class="materials-layout">
      <section class="panel catalog-panel" aria-labelledby="material-library-heading"><div class="catalog-toolbar"><h2 id="material-library-heading">Material library <span class="count">${state.materials.length}</span></h2>
      <div class="search-box">${icon("search",18)}<input id="catalog-search" type="search" aria-label="Search materials and their details" placeholder="Search materials" value="${esc(catalogQuery)}"></div></div>
      <div id="catalog-list" class="materials-list">${catalogList()}</div></section>
      <section class="panel" aria-labelledby="project-overview-heading">
        <div class="catalog-toolbar"><h2 id="project-overview-heading">Projects <span class="count">${state.projects.length}</span></h2>
        <div class="search-box">${icon("search",16)}<input id="project-search" type="search" aria-label="Search projects by name" placeholder="Search projects" value="${esc(projectQuery)}"></div></div>
        <div id="project-overview-list" class="materials-list project-overview-list">${projectOverviewList()}</div>
      </section></div>`;
  }

  function expenseSites() {
    const usedSiteIds = new Set(state.expenses.map(entry => entry.projectId));
    const sites = new Map(state.projects.filter(p => p.expenseSiteId && (hasExpenses(p) || usedSiteIds.has(p.expenseSiteId)))
      .map(p => [p.expenseSiteId,p]));
    const name = entry => sites.get(entry.projectId)?.name ?? entry.siteRef;
    const key = entry => sites.has(entry.projectId) ? "project:" + entry.projectId :
      entry.siteRef ? "site:" + normalize(entry.siteRef) : "none";
    return {sites,name,key};
  }

  function matchingExpenses() {
    const {name,key} = expenseSites();
    const query = normalize(expenseQuery);
    const rows = state.expenses.map((entry,index) => ({entry,index,site:name(entry),amounts:ExpenseRegister.amounts(entry)}))
      .filter(({entry,site}) => (expenseSiteFilter === "all" || key(entry) === expenseSiteFilter) &&
        [entry.company, entry.invoice, entry.gstin, site, entry.paidBy, entry.remarks].some(value => normalize(value).includes(query)));
    return sortEntries(rows,listSort.expenses,({entry}) => entry.company);
  }

  function exportExpenses() {
    const rows = matchingExpenses();
    if (!rows.length) return notify("No expenses match the current filters.");
    try {
      downloadWorkbook(EstimateExcel.buildExpenses(rows),"YK Associates - Expenses.xlsx");
      notify("Excel file prepared.");
    } catch { notify("Could not create the Excel file."); }
  }

  const expenseColumnAttrs = key => `data-expense-column="${key}" data-expense-group="${ExpenseRegister.columnGroup(key)}"`;

  function expenseResults() {
    const rows = matchingExpenses();
    const paging = paginate(rows,"expenses","Expenses");
    const totals = rows.reduce((sum,{amounts}) => ({
      gross:sum.gross + amounts.gross, paid:sum.paid + amounts.paidAmount, balance:sum.balance + amounts.balance
    }),{gross:0,paid:0,balance:0});
    return `<dl class="expense-totals">
        <div class="panel summary-material"><dt>Billed with GST</dt><dd>${money(totals.gross)}</dd></div>
        <div class="panel summary-selling"><dt>Paid</dt><dd>${money(totals.paid)}</dd></div>
        <div class="panel summary-installation"><dt>Balance to pay</dt><dd>${money(totals.balance)}</dd></div>
      </dl>
      <div class="expense-result-count"><span role="status">${rows.length} ${rows.length === 1 ? "expense" : "expenses"}</span><span>Scroll sideways for all columns</span></div>
      <div class="panel expense-table-wrap" tabindex="0" role="region" aria-label="Expense register, scroll horizontally to see all columns">
        <table class="expense-table"><thead><tr>${ExpenseRegister.columns.map(([field,label]) => `<th scope="col" ${expenseColumnAttrs(field)}>${esc(label)}</th>`).join("")}<th scope="col">Actions</th></tr></thead>
        <tbody>${paging.items.map(({entry,index,site,amounts}) => `<tr>${ExpenseRegister.columns.map(([field]) => {
          if (field === "company") return `<th scope="row" ${expenseColumnAttrs(field)}>${esc(entry.company)}</th>`;
          const value = field === "serial" ? index + 1 : field === "siteRef" ? site :
            ExpenseRegister.moneyFields.has(field) ? money(amounts[field]) :
            field === "gstRate" && entry.gstRate ? entry.gstRate + "%" : entry[field];
          return `<td ${expenseColumnAttrs(field)}${ExpenseRegister.moneyFields.has(field) ? ' class="expense-money"' : ""}>${esc(value || "—")}</td>`;
        }).join("")}<td><div class="expense-row-actions">
          ${small("editExpense","Edit expense for " + esc(entry.company),"edit",`data-id="${index}"`)}
          ${small("deleteExpense","Delete expense for " + esc(entry.company),"trash",`data-id="${index}"`)}
        </div></td></tr>`).join("")}
        ${rows.length ? "" : `<tr><td colspan="${ExpenseRegister.columns.length + 1}" class="expense-empty"><strong>${state.expenses.length ? "No expenses match these filters." : "No expenses yet."}</strong></td></tr>`}
        </tbody></table>
      </div>${paging.controls}`;
  }

  function expensesView() {
    const {sites,name,key} = expenseSites();
    const options = new Map([["all","All Site Refs"],["none","No Site Ref"]]);
    for (const [id,project] of sites) options.set("project:" + id,project.name);
    for (const entry of state.expenses) {
      if (name(entry) && !options.has(key(entry))) options.set(key(entry),name(entry));
    }
    if (!options.has(expenseSiteFilter)) expenseSiteFilter = "all";
    return `<div class="heading expense-heading"><div><h1 id="expenses-heading" tabindex="-1">Expenses</h1>
      <p>Company-wide supplier bills and payments</p><span id="status" role="status">${status()}</span></div>
      <div class="actions">${button("newExpenseEntry","Add expense","plus","primary")}${button("exportExpenses","Export to Excel","download","outline")}${button("linkExpense","Add project as Site Ref.","folder","outline")}</div></div>
      <div class="expense-filters">
        <label class="field">Search expenses<span class="search-box">${icon("search",16)}<input id="expense-search" type="search" placeholder="Company, invoice or reference" value="${esc(expenseQuery)}"></span></label>
        ${sortControl("expenses","Company name A–Z")}
        <label class="field">Site Ref.<select id="expense-site-filter" class="expense-link-select">${[...options].map(([value,label]) =>
          `<option value="${esc(value)}"${value === expenseSiteFilter ? " selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
      </div>
      <div id="expense-results">${expenseResults()}</div>`;
  }

  function expenseDialog(index = -1) {
    const existing = state.expenses[index];
    const entry = existing ?? {};
    const {sites} = expenseSites();
    const choices = projectsByRecent().filter(({p}) => hasExpenses(p) || sites.has(p.expenseSiteId));
    const selectedProject = existing ? sites.get(entry.projectId) : sites.get(expenseSiteFilter.slice("project:".length));
    const siteChoices = [...new Set(state.expenses.filter(item => item.siteRef && !item.projectId).map(item => item.siteRef))];
    const defaultSite = !existing && expenseSiteFilter.startsWith("site:") ? siteChoices.find(value => "site:" + normalize(value) === expenseSiteFilter) : "";
    const field = key => {
      const [,label,kind] = ExpenseRegister.fields.find(([name]) => name === key);
      const value = esc(entry[key] ?? (key === "siteRef" ? defaultSite ?? "" : ""));
      if (key === "remarks") return `<label class="field expense-wide">${label}<textarea name="remarks" maxlength="1000" rows="2">${value}</textarea></label>`;
      const required = ["company","billAmount"].includes(key) ? " required" : "";
      return `<label class="field">${label}<input name="${key}" type="${kind === "date" ? "date" : "text"}"${kind === "decimal" ? ' inputmode="decimal"' : ""}
        maxlength="140" value="${value}"${key === "siteRef" ? ' list="expense-site-suggestions" placeholder="e.g. Office or a site name"' + (selectedProject ? " disabled" : "") : ""}${required}></label>`;
    };
    const calc = existing ? ExpenseRegister.amounts(existing) : null;
    dialog(existing ? "Edit expense" : "Add expense",`<div class="expense-form">
      <fieldset><legend>Supplier bill</legend><div class="expense-form-grid">
        ${["company","billDate","invoice","gstin","billAmount","gstRate"].map(field).join("")}
      </div><div class="expense-form-totals" aria-live="polite">
        <span>Bill amount with GST <strong id="expense-gross">${money(calc?.gross)}</strong></span>
      </div></fieldset>
      <fieldset><legend>Payment</legend><div class="expense-form-grid">
        ${["paidAmount","paidDate","paymentMode","paidBy"].map(field).join("")}
      </div><div class="expense-form-totals" aria-live="polite">
        <span>Balance to pay <strong id="expense-balance">${money(calc?.balance)}</strong></span>
      </div></fieldset>
      <fieldset><legend>Site Ref. and remarks</legend><div class="expense-form-grid">
        <label class="field">Linked project <select name="siteProject" class="expense-link-select">
          <option value="">No linked project</option>${choices.map(({p,i}) => `<option value="${i}"${selectedProject === p ? " selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select></label>
        ${field("siteRef")}<datalist id="expense-site-suggestions">${siteChoices.map(value => `<option value="${esc(value)}"></option>`).join("")}</datalist>
        <p class="expense-wide expense-field-help">Link a project to use its name as the Site Ref. and find the expense under that project. For general expenses, leave the project blank and enter a Site Ref. if needed.</p>
        ${field("remarks")}
      </div></fieldset>
      <p class="field-error" id="expense-form-error" role="alert"></p>
      </div>`,"Save expense", data => {
      const draft = {...existing, ...Object.fromEntries(ExpenseRegister.fields.map(([key]) => [key,String(data.get(key) ?? "").trim()]))};
      const amounts = ExpenseRegister.amounts(draft);
      if (!draft.company || amounts.invalid) {
        const key = amounts.invalid || "company";
        $("#expense-form-error").textContent = key === "company" ? "Enter a company name." :
          key === "gstRate" ? "Enter GST between 0 and 100, with up to two decimal places." :
          "Enter a nonnegative amount below ₹10 crore, with up to two decimal places.";
        modal.querySelector(`[name="${key}"]`)?.focus();
        return;
      }
      const raw = data.get("siteProject");
      const selection = choices.find(({i}) => String(i) === raw);
      if ((raw && (!selection || state.projects[selection.i] !== selection.p)) ||
          (existing && state.expenses[index] !== existing)) {
        $("#expense-form-error").textContent = "This list has changed. Close and reopen the expense to continue.";
        return;
      }
      if (selection) {
        selection.p.expenseSiteId ??= crypto.randomUUID();
        draft.projectId = selection.p.expenseSiteId;
        draft.siteRef = selection.p.name;
      } else delete draft.projectId;
      if (existing) state.expenses[index] = draft;
      else {
        state.expenses.push(draft);
        const position = matchingExpenses().findIndex(({entry}) => entry === draft);
        if (position >= 0) listPages.set("expenses",Math.floor(position / pageSize));
      }
      modal.close();
      save(false);
      render();
      $("#expenses-heading").focus();
    });
  }

  function summaryView(project) {
    const list = results(project), price = projectPrice(project,list), total = price.base;
    const margin = (row,key) => {
      const raw = row[key] ?? "";
      return raw === "" ? "—" : isRate(key,row) ? esc(raw) + "%" : "₹" + esc(raw);
    };
    const paging = paginate(project.rows.map((row,index) => ({row,result:list[index]})),"summary","Summary");
    const entries = paging.items.map(({row,result}) => {
      return `<tr>
        <th scope="row">${esc(itemName(row))}</th><td>${esc(row.make || "—")}</td><td>${esc(row.specification || "—")}</td>
        <td>${esc(measure(row,"material"))}</td><td>${esc(quantity(row,"material"))}</td><td>${money(result.amounts.cost)}</td><td>${margin(row,"materialRate")}</td><td>${money(result.material)}</td>
        <td>${money(result.amounts.install)}</td><td>${margin(row,"installRate")}</td><td>${money(result.installation)}</td><td>${money(result.selling)}</td>
      </tr>`;
    }).join("");
    return `<div class="heading summary-heading"><div><h1>Summary</h1><p>${esc(project.name)}</p>
      <span id="status" role="status">${status()}</span></div>
      <div class="actions"><a class="outline" href="${projectRoutes.estimate}">Back to estimate</a>${button("switch","Switch project","down","outline")}${button("export","Export Excel","download","primary")}</div></div>
      ${project.rows.length ? `<div class="panel summary-table-wrap" tabindex="0" role="region" aria-label="Project costing summary, scroll horizontally for all columns">
        <table class="summary-table"><thead><tr><th scope="col">Material name</th><th scope="col">Make</th><th scope="col">Material detail</th>
          <th scope="col">UOM</th><th scope="col">Qty</th><th scope="col">Material cost</th><th scope="col">Margin % / ₹</th><th scope="col">Subtotal materials</th>
          <th scope="col">Installation cost</th><th scope="col">Margin % / ₹</th><th scope="col">Subtotal installation</th><th scope="col">Total selling price</th></tr></thead>
        <tbody>${entries}</tbody><tfoot><tr><th scope="row" colspan="7">Project total</th><td>${money(total?.material)}</td>
          <td colspan="2"></td><td>${money(total?.installation)}</td><td>${money(total?.selling)}</td></tr>
        ${total && Number(numberText(project.overhead ?? "")) > 0 && !price.error ? `<tr><th scope="row" colspan="11">Project Overhead (${esc(project.overhead)}%)</th><td>${money(price.overhead)}</td></tr>
          <tr><th scope="row" colspan="11">Project selling price</th><td>${money(price.selling)}</td></tr>` : ""}</tfoot></table></div>${paging.controls}
        <p class="summary-caption">Costs show quantity × rate. Subtotals include charges and margin. Scroll to see all columns.</p>
        ${price.error || !total ? `<p class="summary-error" role="status">${esc(price.error || "Check invalid amounts in the estimate to calculate totals.")}</p>` : ""}`
      : `<section class="panel empty summary-empty"><h2>No items yet</h2><p>Add an item to this project to see its summary.</p></section>`}`;
  }

  function renderStaffGate() {
    document.title = "Staff access | YK Associates";
    const configured = Boolean(globalThis.YKStaffConfig);
    const accountForm = signup => `<form id="${signup ? "staff-signup" : "staff-login"}">
      <label class="field" for="staff-username">Username<input id="staff-username" name="username" autocomplete="username" minlength="3" maxlength="30" pattern="[A-Za-z0-9_]{3,30}" required value="${esc(staffEmail)}"></label>
      <label class="field" for="staff-password">Password<input id="staff-password" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" ${signup ? "minlength=\"8\"" : ""} required></label>
      ${staffMessage ? `<p class="login-error" role="alert">${esc(staffMessage)}</p>` : ""}
      <button type="submit" class="primary" ${configured ? "" : "disabled"}>${signup ? "Create account" : "Sign in"}</button>
    </form>`;
    const content = {
      loading: `<h1>Opening your workspace</h1><p role="status">Connecting to YK Associates…</p>`,
      error: `<h1>Workspace unavailable</h1><p role="alert">${esc(staffMessage)}</p>${button("retry-login","Try again","","outline")}`,
      login: `<h1>Sign in</h1><p>Access the YK Associates workspace.</p>${accountForm(false)}
        ${button("show-signup","Create an account","","text-button staff-link")}`,
      signup: `<h1>Create account</h1><p>Choose a username and password. A Super Admin must approve your account.</p>${accountForm(true)}
        ${button("show-login","Back to sign-in","","text-button staff-link")}`,
      verify: `<h1>Account created</h1><p>A Super Admin must approve your account before you can access the workspace.</p>
        ${button("show-login","Back to sign-in","","outline")}`,
      pending: `<h1>Approval pending</h1><p>Your account needs approval from a Super Admin before you can open the workspace.</p>
        ${button("retry-login","Check approval","","outline")}`
    };
    main.innerHTML = `<section class="panel staff-card">
      ${logoUrl ? `<img class="staff-logo" src="${esc(logoUrl)}" width="150" height="107" alt="YK Associates">` : ""}
      ${content[staffPage]}</section>`;
  }

  function closeStaffWorkspace() {
    const wasSignedIn = staffSignedIn;
    ++staffAttempt;
    clearInterval(staffPoll);
    staffWriter?.close();
    staffWriter = null;
    staffProfile = null;
    staffSignedIn = false;
    state = {projects:[],materials:[],expenses:[],active:0};
    listPages.clear();
    listSort.projects = listSort.expenses = "oldest";
    costProjectQuery = "";
    lastRailSelection = undefined;
    expenseSiteFilter = "all";
    expenseQuery = "";
    selected = 0;
    catalogQuery = "";
    projectQuery = "";
    staffPage = "login";
    staffMessage = "";
    staffEmail = "";
    updateCloudStatus("saved");
    modal.close();
    if (wasSignedIn) history.replaceState(null,"",location.pathname);
    render();
    if (wasSignedIn) $("#staff-username")?.focus();
  }

  async function openStaffWorkspace(user) {
    const attempt = ++staffAttempt;
    staffSignedIn = true;
    render();
    try {
      const profile = await globalThis.YKCloud.profile(staffClient,user.id);
      if (attempt !== staffAttempt) return;
      staffProfile = profile;
      if (!profile?.approved) {
        staffPage = "pending";
        render();
        return;
      }
      const workspace = await globalThis.YKCloud.load(staffClient);
      if (attempt !== staffAttempt) return;
      state = readWorkspace(JSON.stringify(workspace.data));
      staffWriter = globalThis.YKCloud.writer(staffClient,workspace,updateCloudStatus);
      staffPage = "workspace";
      if (location.hash !== "#home") history.replaceState(null,"","#home");
      render();
      clearInterval(staffPoll);
      if (superAdmin()) {
        refreshPending();
        staffPoll = setInterval(refreshPending,30000);
      }
    } catch {
      if (attempt !== staffAttempt) return;
      staffPage = "error";
      staffMessage = "Could not load the workspace. Check your connection and try again.";
      render();
    }
  }

  async function initializeStaff() {
    if (!globalThis.YKStaffConfig) {
      staffPage = "login";
      staffMessage = "Workspace setup is pending. Sign-in will be available once it’s connected.";
      render();
      return;
    }
    const attempt = ++staffAttempt;
    staffPage = "loading";
    render();
    try {
      const returningFromSignup = new URLSearchParams(location.search).get("verified") === "1" ||
        new URLSearchParams(location.hash.slice(1)).get("type") === "signup";
      if (!staffClient) {
        staffClient = await globalThis.YKCloud.connect(globalThis.YKStaffConfig);
        staffClient.auth.onAuthStateChange(event => {
          if (event === "SIGNED_OUT") closeStaffWorkspace();
        });
      }
      const {data,error} = await staffClient.auth.getSession();
      if (attempt !== staffAttempt) return;
      if (error) throw error;
      if (returningFromSignup) {
        if (data.session) await staffClient.auth.signOut({scope:"local"});
        history.replaceState(null,"",location.pathname);
        closeStaffWorkspace();
      } else if (data.session) await openStaffWorkspace(data.session.user);
      else closeStaffWorkspace();
    } catch {
      if (attempt !== staffAttempt) return;
      staffPage = "error";
      staffMessage = "Could not connect to the workspace. Check your connection and try again.";
      render();
    }
  }

  async function refreshPending() {
    if (!superAdmin() || staffPage !== "workspace") return;
    const attempt = staffAttempt;
    try {
      const count = await globalThis.YKCloud.pendingCount(staffClient);
      if (attempt !== staffAttempt) return;
      const badge = $("#approval-count");
      badge.textContent = count;
      badge.hidden = !count;
      $("#account-settings").setAttribute("aria-label", count ? `Settings, ${count} pending approval${count === 1 ? "" : "s"}` : "Settings");
    } catch {
      // Settings can retry the request and report a connection error there.
    }
  }

  async function accountSettings() {
    if (!superAdmin() || staffPage !== "workspace") return;
    const attempt = staffAttempt;
    try {
      const members = await globalThis.YKCloud.staffList(staffClient);
      if (attempt !== staffAttempt) return;
      const approvalSummary = () => {
        const pending = members.filter(member => !member.approved).length;
        return pending ? `${pending} pending approval${pending === 1 ? "" : "s"}` : "No pending approvals";
      };
      const rows = members.map((member,index) => {
        const locked = member.is_owner || member.user_id === staffProfile.user_id;
        const label = member.is_owner ? "Owner · Super Admin" : member.role === "super_admin" ? "Super Admin" : "Normal";
        const statusLabel = member.approved ? "Approved" : "Pending approval";
        return `<li class="staff-member"><div><strong>${esc(member.username)}</strong><small>${statusLabel}</small></div>
          ${locked ? `<strong>${label}</strong>` : `<div class="staff-role-controls">
            <select aria-label="Role for ${esc(member.username)}" data-role-index="${index}">
              <option value="normal" ${member.role === "normal" ? "selected" : ""}>Normal</option>
              <option value="super_admin" ${member.role === "super_admin" ? "selected" : ""}>Super Admin</option>
            </select><button type="button" class="outline" data-member-index="${index}">${member.approved ? "Save role" : "Approve"}</button>
            <button type="button" class="outline" data-reset-index="${index}">Reset password</button></div>`}</li>`;
      });
      dialog("Account settings",`<p id="approval-summary">${approvalSummary()}</p><ul class="staff-list">${rows.join("")}</ul>
        <p id="member-update" role="status"></p>`);
      modal.querySelector(".staff-list").addEventListener("click",async event => {
        const reset = event.target.closest("[data-reset-index]");
        if (reset && superAdmin()) {
          const member = members[Number(reset.dataset.resetIndex)];
          if (!member || member.is_owner || member.user_id === staffProfile.user_id) return;
          modal.close();
          dialog("Reset password",`<p>Set a new password for <strong>${esc(member.username)}</strong>.</p>
            <label class="field" for="new-staff-password">New password<input id="new-staff-password" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
            <p id="password-reset-status" role="status"></p>`,"Reset password",async data => {
              const password = String(data.get("password") || "");
              const message = $("#password-reset-status");
              const submit = modal.querySelector('button[type="submit"]');
              submit.disabled = true;
              try {
                await globalThis.YKCloud.resetPassword(staffClient,member.user_id,password);
                modal.close();
                notify("Password reset.");
                accountSettings();
              } catch {
                message.textContent = "Could not reset the password. Please try again.";
                submit.disabled = false;
              }
            });
          return;
        }
        const action = event.target.closest("[data-member-index]");
        if (!action || action.disabled || !superAdmin()) return;
        const index = Number(action.dataset.memberIndex);
        const member = members[index];
        const role = modal.querySelector(`[data-role-index="${index}"]`).value;
        const message = modal.querySelector("#member-update");
        action.disabled = true;
        try {
          const updated = await globalThis.YKCloud.saveRole(staffClient,member,{role,approved:true});
          if (attempt !== staffAttempt || !message.isConnected) return;
          if (!updated) {
            message.textContent = "This account changed elsewhere. Reopen Settings to see its current status.";
            return;
          }
          Object.assign(member,updated);
          const wasApproval = action.textContent === "Approve";
          action.textContent = "Save role";
          action.closest("li").querySelector("small").textContent = "Approved";
          modal.querySelector("#approval-summary").textContent = approvalSummary();
          message.textContent = wasApproval ? "Account approved." : "Role saved.";
          refreshPending();
        } catch {
          message.textContent = "Could not save this account. Try again.";
        } finally {
          action.disabled = false;
        }
      });
    } catch {
      notify("Could not load accounts. Open Settings to try again.");
    }
  }

  async function signOutStaff() {
    if (!staffSignedIn || staffLoggingOut) return;
    const logOutButton = $(".staff-sign-out");
    async function signOut() {
      try {
        const {error} = await staffClient.auth.signOut({scope:"local"});
        if (error) throw error;
        if (staffSignedIn) closeStaffWorkspace();
      } catch {
        notify("Could not log out. Please try again.");
      }
    }
    staffLoggingOut = logOutButton.disabled = true;
    try {
      if (!staffWriter || await staffWriter.flush()) await signOut();
      else if (staffSignedIn) dialog("Log out with unsaved changes?","<p>Changes that haven’t saved will be lost.</p>","Log out anyway",() => {
        modal.close();
        signOut();
      },true);
    } finally {
      staffLoggingOut = logOutButton.disabled = false;
    }
  }

  function render() {
    closeMenu();
    sidebarToggle.setAttribute("aria-expanded","false");
    if (hosted) {
      const ready = staffPage === "workspace";
      document.documentElement.classList.toggle("staff-ready",ready);
      document.documentElement.classList.toggle("staff-signed-in",staffSignedIn);
      $(".storage-label").textContent = superAdmin() ? "Super Admin" : "Account";
      $(".staff-sign-out").hidden = !staffSignedIn;
      $("#account-settings").hidden = !ready || !superAdmin();
      if (!ready) return renderStaffGate();
    }
    const view = page();
    const projectOpen = Object.hasOwn(projectRoutes,view);
    workspaceNav.querySelectorAll("[data-project-nav]").forEach(link => { link.hidden = !projectOpen; });
    const activeHref = view === "estimate" ? "#cost-projects" : view === "expenses" ? "#expense-projects" : projectRoutes[view] ?? "#" + view;
    workspaceNav.querySelectorAll("a").forEach(a => a.getAttribute("href") === activeHref ? a.setAttribute("aria-current","page") : a.removeAttribute("aria-current"));
    document.title = (activeHref === "#cost-projects" ? "Cost Estimate" : activeHref === "#expense-projects" ? "Expenses" : view === "home" ? "Dashboard" : view === "summary" ? "Summary" : "Materials") + " | YK Associates";
    main.innerHTML = view === "estimate" ? estimateView(current()) : view === "expense-projects" ? expensesView() :
      view === "summary" ? summaryView(current()) : view === "project-materials" ? catalogView() : homeView(view);
    if (focusExpensesHeading) {
      focusExpensesHeading = false;
      $("#expenses-heading")?.focus();
    }
    if (view === "estimate") updateEstimate();
    if (focusNewItem) {
      focusNewItem = false;
      $('[data-action="add"]')?.focus();
    }
  }
  const focusField = (key, options) => $(`[data-key="${key}"]`)?.focus(options);
  function updateEstimate() {
    const project = current(), row = project.rows[selected], list = results(project), price = projectPrice(project,list);
    const total = price.base;
    document.querySelectorAll("[data-sum]").forEach(el => {
      const key = el.dataset.sum;
      el.textContent = money(key === "selling" ? price.selling : total?.[key]);
    });
    $("#project-overhead").setAttribute("aria-invalid", String(!!price.error));
    $("#overhead-error").textContent = price.error;
    document.querySelectorAll("[data-result]").forEach(el => { el.textContent = money(list[selected]?.[el.getAttribute("data-result")]); });
    document.querySelectorAll("[data-amount]").forEach(el => { el.textContent = money(list[selected]?.amounts[el.dataset.amount]); });
    const group = activeGroup(project.rows);
    const active = $(`.item-entry[data-id="${group[0]}"]`);
    if (active) {
      active.querySelector("strong").textContent = itemName(row);
      active.querySelector("small").textContent = group.length > 1 ? group.length + " material details" : row.specification || "";
      active.querySelector(".item-amount").textContent = money(groupTotal(list,group));
      $("#item-select").selectedOptions[0].textContent = itemName(row);
      const variant = $(`.variant-entry[data-id="${selected}"]`);
      if (variant) {
        variant.querySelector("span").textContent = variantName(row,group.indexOf(selected));
        variant.querySelector("b").textContent = money(list[selected].selling);
        $("#group-total").textContent = money(groupTotal(list,group));
      }
      main.querySelectorAll("input[data-key][aria-invalid]").forEach(input => {
        const error = list[selected].errors[input.dataset.key] || "";
        input.setAttribute("aria-invalid", String(!!error));
        $(`#${input.id}-error`).textContent = error;
      });
    }
    const invalid = list.findIndex(result => result.selling == null);
    $("#error").textContent = invalid >= 0 ? "Check the amounts in " + itemName(project.rows[invalid]) + "." : !total ? "Project total exceeds the supported range." : "";
  }
  function changeRows(index, operation) {
    const rows = current().rows;
    if (operation === "delete") {
      const [removed] = rows.splice(index,1);
      if (removed.groupId) {
        const remaining = rows.filter(row => row.groupId === removed.groupId);
        if (remaining.length && rows[index]?.groupId !== removed.groupId) index -= 1;
        if (remaining.length === 1) delete remaining[0].groupId;
      }
    } else rows.splice(index,0,operation === "copy" ? structuredClone(rows[index-1]) : Costing.blank());
    selected = Math.max(0, Math.min(index,rows.length-1));
    save(); render();
    if (rows.length) focusField("name");
    else $("[data-action=add]").focus();
  }
  function addVariant() {
    const rows = current().rows, row = rows[selected];
    const group = activeGroup(rows);
    let id = row.groupId;
    if (!id) {
      id = "item-" + rows.length;
      while (rows.some(item => item.groupId === id)) id += "-";
      row.groupId = id;
    }
    selected = group[group.length - 1] + 1;
    rows.splice(selected,0,{
      ...Costing.blank(), groupId:id, name:row.name, make:row.make,
      materialMeasure:row.materialMeasure, installationMeasure:row.installationMeasure
    });
    save(); render(); focusField("specification");
  }
  function setItemField(key, value) {
    const rows = current().rows;
    activeGroup(rows).forEach(index => { rows[index][key] = value; });
  }
  function customCharge(input, row) {
    const field = input.closest("[data-charge-index]");
    if (field) return chargesFor(row,field.dataset.chargeType)[Number(field.dataset.chargeIndex)];
  }
  function chargeDialog(type) {
    const row = current().rows[selected];
    const charges = chargesFor(row,type);
    dialog(`Add ${type} charge`,
      `<label class="field">Charge name<input name="charge-name" maxlength="60" required autofocus
        pattern=".*\\S.*" placeholder="Enter a charge name"></label>`,
      "Add charge", data => {
        const name = String(data.get("charge-name")).trim();
        if (!name) return;
        const addedIndex = charges.length;
        charges.push({name,unit:"inr",value:""});
        row[type + "Charges"] = charges;
        modal.close();
        save();
        render();
        focusField(chargeKey(type,addedIndex));
      });
  }
  function editCostFields(type) {
    const project = current(), row = project.rows[selected];
    const standardKeys = [type + "Quantity", type + "Measure", ...(type === "material" ? materialKeys : installationKeys)];
    const standardFields = standardKeys.map(key =>
      `<label class="field">${Costing.fieldNames[key]}<input name="${key}" maxlength="60"
        placeholder="${Costing.fieldNames[key]}" value="${esc(Costing.fieldName(project,key))}"></label>`).join("");
    const charges = chargesFor(row,type);
    const customFields = charges.map((charge,index) =>
      `<div class="custom-name-row">
        <label class="field">Charge ${index + 1}<input name="charge-${index}" maxlength="60" required
          pattern=".*\\S.*" value="${esc(charge.name)}"></label>
        <label class="remove-cost-field"><input type="checkbox" name="remove-${index}" data-remove-charge="${index}"
          aria-label="Remove ${esc(charge.name)}"> Remove</label>
      </div>`).join("");
    dialog(`Edit ${type} fields`,
      `<p>Built-in names apply to the whole estimate and its Excel export. Clear a name to restore the default.</p>
        <div class="cost-name-grid">${standardFields}</div>
        ${customFields ? `<div class="custom-cost-names"><h3>Custom charges for this detail</h3>${customFields}</div>` : ""}`,
      "Save changes", data => {
        const names = {...project.costFieldNames};
        for (const key of standardKeys) {
          const name = String(data.get(key)).trim();
          if (!name || name === Costing.fieldNames[key]) delete names[key];
          else names[key] = name;
        }
        if (Object.keys(names).length) project.costFieldNames = names;
        else delete project.costFieldNames;
        if (charges.length) row[type + "Charges"] = charges.flatMap((charge,index) =>
          data.has(`remove-${index}`) ? [] : [{...charge,name:String(data.get(`charge-${index}`)).trim()}]);
        modal.close();
        save();
        render();
        $(`[data-action="editCostFields"][data-charge-type="${type}"]`).focus();
      });
    modal.querySelectorAll("[data-remove-charge]").forEach(control => {
      control.addEventListener("change", () => {
        modal.querySelector(`[name="charge-${control.dataset.removeCharge}"]`).disabled = control.checked;
      });
    });
  }
  function specificationField(value = "") {
    const field = document.createElement("div");
    field.className = "spec-field";
    field.innerHTML = `<input name="specification" maxlength="180" aria-label="Material detail" placeholder="e.g. 22 gauge, 600 × 400 mm" value="${esc(value)}">
      ${small("removeSpec","Remove material detail","close")}`;
    return field;
  }
  function materialDialog(index) {
    const material = state.materials[index];
    dialog(material ? "Edit material" : "Add material",
      `<label class="field">Material name<input name="name" maxlength="100" required autofocus pattern=".*\\S.*" placeholder="e.g. GI ducting" value="${esc(material?.name || "")}"></label>
      <div class="spec-editor"><h3>Material details</h3><p>Add each size, gauge or configuration as a separate option.</p>
      <div id="spec-fields"></div>${button("addSpec","Add material detail","plus","text-button")}</div>
      ${material ? button("deleteMaterial","Delete material","trash","text-button red",`data-id="${index}"`) : ""}`,
      "Save material",data => {
        const name = String(data.get("name")).trim();
        if (!name) return;
        const duplicate = state.materials.some((item,i) => i !== index && normalize(item.name) === normalize(name));
        if (duplicate) {
          const input = modal.querySelector("input[name=name]");
          input.setCustomValidity("A material with this name already exists.");
          input.reportValidity();
          return;
        }
        const specs = data.getAll("specification").map(value => String(value).trim()).filter(Boolean);
        const specifications = specs.filter((spec,i) => specs.findIndex(option => normalize(option) === normalize(spec)) === i);
        const entry = {name,specifications};
        if (material) state.materials[index] = entry;
        else state.materials.push(entry);
        catalogQuery = "";
        const savedIndex = material ? index : state.materials.length-1;
        const position = sortedMaterials().findIndex(({index}) => index === savedIndex);
        listPages.set("materials",Math.floor(position / pageSize));
        modal.close();
        const saved = save(false);
        render();
        $(`[data-action=editMaterial][data-id="${savedIndex}"]`)?.focus();
        if (saved) notify("Material saved.");
      });
    const fields = $("#spec-fields");
    (material?.specifications.length ? material.specifications : [""]).forEach(value => fields.append(specificationField(value)));
  }

  function closeChoices(trigger) {
    trigger.setAttribute("aria-expanded","false");
    trigger.closest(".picker").querySelector(".picker-dropdown").hidden = true;
  }
  function showChoices(trigger) {
    const row = current().rows[selected];
    const isMaterial = trigger.id === "name";
    const choices = isMaterial ? state.materials.map(item => item.name).sort((a,b) => a.localeCompare(b)) :
      catalogMatch(row.name)?.specifications || [];
    const picker = trigger.closest(".picker");
    const search = picker.querySelector(".picker-search");
    const query = normalize(search.value);
    const values = choices.filter(value => normalize(value).includes(query));
    const list = picker.querySelector(".choices"), message = picker.querySelector(".choice-message");
    const selectedValue = normalize(row[trigger.id] || "");
    list.innerHTML = values.map(value => `<li><button type="button" data-choice${normalize(value) === selectedValue ? ' aria-current="true"' : ""}>${esc(value)}</button></li>`).join("");
    search.hidden = !choices.length;
    list.hidden = !values.length;
    message.hidden = !!values.length;
    message.textContent = values.length ? "" : query ? "No matches." : isMaterial ?
      "Add a material in the Materials tab." : row.name ? "Add details for this material in the Materials tab." : "Select a material name first.";
  }
  function openChoices(trigger) {
    const picker = trigger.closest(".picker");
    picker.querySelector(".picker-search").value = "";
    showChoices(trigger);
    trigger.setAttribute("aria-expanded","true");
    picker.querySelector(".picker-dropdown").hidden = false;
  }
  function updatePickerValue(trigger, value) {
    const label = trigger.querySelector(".picker-value");
    label.textContent = value || trigger.dataset.placeholder;
    label.classList.toggle("placeholder", !value);
  }
  function choose(trigger, value) {
    const row = current().rows[selected];
    if (trigger.id === "name") {
      if (normalize(row.name) !== normalize(value)) {
        row.specification = "";
        updatePickerValue($("#specification"), "");
      }
      setItemField("name",value);
    } else {
      row.specification = value;
    }
    updatePickerValue(trigger,value);
    save(); updateEstimate();
    trigger.focus({preventScroll:true});
    closeChoices(trigger);
  }
  function pickerKey(e, picker) {
    const trigger = picker.querySelector(".picker-toggle");
    if (e.key === "Escape" && trigger.getAttribute("aria-expanded") === "true") {
      e.preventDefault();
      trigger.focus();
      closeChoices(trigger);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (trigger.getAttribute("aria-expanded") === "false") openChoices(trigger);
      const options = Array.from(picker.querySelectorAll("[data-choice]"));
      const active = options.indexOf(e.target);
      const next = e.key === "ArrowDown" ? Math.min(active + 1, options.length - 1) :
        active < 0 ? options.length - 1 : Math.max(active - 1, 0);
      options[next]?.focus();
    }
  }

  document.addEventListener("click",event => {
    if (!(event.target instanceof Element)) return;
    const choice = event.target.closest("[data-choice]");
    if (choice) {
      choose(choice.closest(".picker").querySelector(".picker-toggle"),choice.textContent);
      return;
    }
    const target = event.target.closest("[data-action]");
    closeMenu();
    if (!(target instanceof HTMLElement)) return;
    if (hosted && staffPage !== "workspace") {
      const action = target.dataset.action;
      if (action === "retry-login" && ["error","pending"].includes(staffPage)) initializeStaff();
      if (action === "sign-out" && staffSignedIn) signOutStaff();
      if (action === "show-signup" || action === "show-login") {
        staffPage = action === "show-signup" ? "signup" : "login";
        staffMessage = globalThis.YKStaffConfig ? "" : "Workspace setup is pending. Sign-in will be available once it’s connected.";
        render();
        $("#staff-username")?.focus();
      }
      return;
    }
    const p = current(), id = Number(target.dataset.id ?? state.active), item = Number(target.dataset.id ?? selected);
    const attrs = `data-id="${id}"`;
    switch (target.dataset.action) {
      case "close": modal.close(); break;
      case "sign-out": if (hosted) signOutStaff(); break;
      case "retry-save": if (hosted) staffWriter?.flush(); break;
      case "account-settings": if (hosted) accountSettings(); break;
      case "help":
        dialog("Working with estimates",`<p>Create a project on Home. Use Materials to save names and details for reuse.</p>
          <p>Add an item to the estimate and choose its material and detail from the dropdowns.</p>
          <p>Type a measuring unit and enter its quantity and rate. Add a material detail to cost another size or gauge under the same item.</p>
          <p>${hosted ? "Projects are saved to the shared workspace." : "Projects are saved in this browser."} Excel exports are separate copies.</p>`);
        break;
      case "pageList": {
        const {list,step} = target.dataset;
        listPages.set(list,(listPages.get(list) ?? 0) + Number(step));
        render();
        const control = main.querySelector(`[data-action="pageList"][data-list="${CSS.escape(list)}"][data-step="${CSS.escape(step)}"]`);
        (control?.disabled ? control.parentElement.querySelector('[role="status"]') : control)?.focus({preventScroll:true});
        break;
      }
      case "projectFilter": dashboardFilter = target.dataset.filter; listPages.delete("home"); render(); main.querySelector('[aria-pressed="true"]')?.focus(); break;
      case "newExpense": projectDialog(-1,"expenses"); break;
      case "openExpensesRegister": resetExpenseFilters(); break;
      case "newExpenseEntry": expenseDialog(); break;
      case "exportExpenses": exportExpenses(); break;
      case "editExpense": if (state.expenses[id]) expenseDialog(id); break;
      case "deleteExpense": {
        const entry = state.expenses[id];
        if (!entry) break;
        dialog("Delete expense?",`<p>Remove the expense for <strong>${esc(entry.company)}</strong>${entry.invoice ? " (invoice " + esc(entry.invoice) + ")" : ""}?</p>`,"Delete expense",() => {
          const index = state.expenses.indexOf(entry);
          modal.close();
          if (index === -1) return;
          state.expenses.splice(index,1);
          save(false);
          render();
          $("#expenses-heading").focus();
        },true);
        break;
      }
      case "linkExpense": linkExpenseDialog(); break;
      case "addToExpenses": openProjectExpenses(id); break;
      case "new": projectDialog(-1,page() === "expenses" ? "expenses" : "estimate"); break;
      case "rename": projectDialog(id); break;
      case "open": {
        const project = state.projects[id];
        const view = page();
        if (project) navigate(id,target.dataset.destination === "expenses" && hasExpenses(project)
          ? "expenses" : Object.hasOwn(projectRoutes,view) && view !== "project-materials" ? view : projectType(project));
        break;
      }
      case "switch": {
        const view = page();
        const candidates = projectsByRecent().filter(({p}) => view === "expenses" ? hasExpenses(p) : projectType(p) === "estimate");
        menu(target,candidates.map(({p,i}) => button("open",esc(p.name),state.active === i ? "check" : "folder","",`data-id="${i}"`)).join("") + button("new","New project","plus","text-button"));
        break;
      }
      case "projectMenu": {
        const project = state.projects[id];
        const inExpenses = page() === "expense-projects" || page() === "home" && dashboardFilter === "expenses";
        const remove = inExpenses && project.expensesEnabled && projectType(project) === "estimate"
          ? button("removeExpenseLink","Remove from Expenses","close","",attrs)
          : button("deleteProject","Delete project","trash","red",attrs);
        menu(target,button("rename","Rename","edit","",attrs) + remove);
        break;
      }
      case "removeExpenseLink": {
        const project = state.projects[id];
        if (!project?.expensesEnabled || projectType(project) !== "estimate") break;
        delete project.expensesEnabled;
        save(false);
        render();
        notify("Removed from Expenses. The cost estimate is still available.");
        break;
      }
      case "deleteProject": {
        const project = state.projects[id];
        const linkedExpenses = project.expenseSiteId ? state.expenses.filter(entry => entry.projectId === project.expenseSiteId) : [];
        dialog("Delete project?",`<p>Remove <strong>${esc(project.name)}</strong> and its estimate from the workspace?</p>
          ${linkedExpenses.length ? "<p>Its expenses stay in the company register with their Site Ref.</p>" : ""}`,"Delete project",() => {
          if (state.projects[id] !== project) return;
          modal.close();
          for (const entry of linkedExpenses) {
            entry.siteRef = project.name;
            delete entry.projectId;
          }
          state.projects.splice(id,1);
          if (id <= state.active) state.active = Math.max(0,state.active-1);
          selected = 0;
          save(false); render();
        },true);
        break;
      }
      case "add": changeRows(p.rows.length,"add"); break;
      case "addVariant":
        if (p.rows[selected].name.trim()) addVariant();
        else { notify("Select the material name first."); focusField("name"); }
        break;
      case "selectVariant":
        selected = item;
        render();
        $(`[data-action=selectVariant][data-id="${selected}"]`).focus();
        break;
      case "selectItem":
        selected = item;
        render();
        $(`[data-action=selectItem][data-id="${selected}"]`).focus();
        break;
      case "addCharge": chargeDialog(target.dataset.chargeType); break;
      case "editCostFields": editCostFields(target.dataset.chargeType); break;
      case "rowMenu":
        {
          const variant = activeGroup(p.rows).length > 1;
          menu(target,button("duplicate",variant ? "Duplicate material detail" : "Duplicate item","copy") +
            button("insert","Insert item below","plus") +
            button("delete",variant ? "Delete material detail" : "Delete item","trash","red"));
        }
        break;
      case "duplicate": changeRows(item+1,"copy"); break;
      case "insert": changeRows(activeGroup(p.rows).at(-1)+1,"add"); break;
      case "delete": {
        const variant = activeGroup(p.rows).length > 1;
        const label = variant ? "material detail" : "item";
        const name = variant ? variantName(p.rows[item],activeGroup(p.rows).indexOf(item)) : itemName(p.rows[item]);
        dialog(`Delete ${label}?`,`<p>Remove ${esc(name)} from this estimate?</p>`,`Delete ${label}`,() => {
          modal.close(); changeRows(item,"delete");
        },true);
        break;
      }
      case "newMaterial": materialDialog(-1); break;
      case "editMaterial": materialDialog(id); break;
      case "addSpec": {
        const field = specificationField();
        $("#spec-fields").append(field);
        field.querySelector("input").focus();
        break;
      }
      case "removeSpec":
        target.closest(".spec-field").remove();
        $("[data-action=addSpec]").focus();
        break;
      case "deleteMaterial":
        modal.close();
        dialog("Delete material?",`<p>Remove <strong>${esc(state.materials[id].name)}</strong> from the library? Items already in estimates retain their details.</p>`,"Delete material",() => {
          modal.close(); state.materials.splice(id,1); save(false); render();
          $("#catalog-search").focus();
        },true);
        break;
      case "clearSearch":
        listPages.delete("materials");
        catalogQuery = ""; $("#catalog-search").value = ""; $("#catalog-list").innerHTML = catalogList(); $("#catalog-search").focus();
        break;
      case "picker": {
        target.focus({preventScroll:true});
        if (target.getAttribute("aria-expanded") === "true") closeChoices(target);
        else openChoices(target);
        break;
      }
      case "settings":
        dialog("Calculations",`<p><b>Unit rates</b><br>Enter the purchase and installation rates in ₹ per unit. Each section’s base cost is its quantity multiplied by its rate.</p>
          <p><b>Charges</b><br>Percentage charges use the base cost in their own section. Rupee charges add once per line. Custom charges are added after margin.</p>
          <fieldset><legend>Percentage margins for this project</legend>
          <label><input type="radio" name="method" value="markup" ${p.method === "markup" ? "checked" : ""}>Markup on cost<span>₹1,000 plus 20% gives ₹1,200</span></label>
          <label><input type="radio" name="method" value="margin" ${p.method === "margin" ? "checked" : ""}>Gross margin<span>₹1,000 divided by (1 − 20%) gives ₹1,250</span></label></fieldset>
          <p>Fixed ₹ margins add directly to the relevant subtotal. Blank charges count as zero.</p>
          <p><b>Selling price</b><br>Material total + installation total, each rounded to the nearest paise. Displayed charge amounts round separately, so adding them by hand can differ slightly.</p>`,"Apply",data => {
            p.method = data.get("method");
            modal.close(); save(); render();
          });
        break;
      case "export": download(p); break;
    }
  });
  main.addEventListener("submit", async event => {
    if (!hosted || !staffClient || !["login","signup"].includes(staffPage) || event.target.id !== `staff-${staffPage}`) return;
    event.preventDefault();
    const fields = new FormData(event.target);
    staffEmail = String(fields.get("username") || "").trim().toLowerCase();
    const credentials = {email:staffEmail + "@users.yk-associates.invalid",password:String(fields.get("password"))};
    const signup = staffPage === "signup";
    if (!/^[a-z0-9_]{3,30}$/.test(staffEmail)) {
      staffMessage = "Use 3–30 letters, numbers or underscores for the username.";
      render();
      $("#staff-username")?.focus();
      return;
    }
    staffPage = "loading";
    render();
    try {
      const {data,error} = signup ? await staffClient.auth.signUp(credentials) : await staffClient.auth.signInWithPassword(credentials);
      if (error) {
        staffPage = signup ? "signup" : "login";
        staffMessage = signup ? "Could not create the account. Check the username and password or try again later." :
            error.status === 400 ? "Check your username and password and try again." : "Could not sign in. Please try again.";
        render();
        $("#staff-password")?.focus();
      } else if (signup) {
        if (data.session) await staffClient.auth.signOut({scope:"local"});
        staffPage = "verify";
        render();
      } else await openStaffWorkspace(data.user);
    } catch {
      staffPage = "error";
      staffMessage = "Could not load the workspace. Check your connection and try again.";
      render();
    }
  });
  main.addEventListener("input", e => {
    const input = e.target;
    if (input instanceof HTMLTextAreaElement && input.id === "item-remarks") {
      const row = current().rows[selected];
      row.remarks = input.value;
      delete row.detailRemarks;
      save();
      return;
    }
    if (!(input instanceof HTMLInputElement)) return;
    if (input.id === "cost-project-search") {
      costProjectQuery = input.value;
      listPages.delete("cost-projects");
      $("#project-list-results").innerHTML = projectList("cost-projects","estimate","Projects");
      return;
    }
    if (input.id === "expense-search") {
      listPages.delete("expenses");
      expenseQuery = input.value;
      $("#expense-results").innerHTML = expenseResults();
      return;
    }
    if (input.classList.contains("picker-search")) {
      showChoices(input.closest(".picker").querySelector(".picker-toggle"));
      return;
    }
    if (input.id === "catalog-search") {
      listPages.delete("materials");
      catalogQuery = input.value;
      $("#catalog-list").innerHTML = catalogList();
      return;
    }
    if (input.id === "project-search") {
      listPages.delete("project-overview");
      projectQuery = input.value;
      $("#project-overview-list").innerHTML = projectOverviewList();
      return;
    }
    if (input.dataset.projectKey) {
      if (input.dataset.projectKey === "name") return;
      current()[input.dataset.projectKey] = input.value;
      save();
      if (input.dataset.projectKey === "overhead") updateEstimate();
      return;
    }
    const key = input.dataset.key;
    if (!key) return;
    const row = current().rows[selected], charge = customCharge(input,row);
    if (key === "make") setItemField(key,input.value);
    else if (charge) charge.value = input.value;
    else row[key] = input.value;
    save(); updateEstimate();
  });
  modal.addEventListener("input",e => {
    if (e.target instanceof HTMLInputElement) e.target.setCustomValidity("");
    const form = e.target.closest(".expense-form");
    if (!form) return;
    if (e.target.name === "siteProject") form.querySelector('[name="siteRef"]').disabled = Boolean(e.target.value);
    const data = new FormData(modal.querySelector("form"));
    const amounts = ExpenseRegister.amounts(Object.fromEntries(data));
    $("#expense-gross").textContent = money(amounts.gross);
    $("#expense-balance").textContent = money(amounts.balance);
    $("#expense-form-error").textContent = "";
  });
  main.addEventListener("change",e => {
    const control = e.target;
    if (control.dataset.listSort === "projects") {
      listSort.projects = control.value;
      listPages.delete("cost-projects");
      $("#project-list-results").innerHTML = projectList("cost-projects","estimate","Projects");
      return;
    }
    if (control.dataset.listSort === "expenses") {
      listSort.expenses = control.value;
      listPages.delete("expenses");
      $("#expense-results").innerHTML = expenseResults();
      return;
    }
    if (control.id === "expense-site-filter") {
      listPages.delete("expenses");
      expenseSiteFilter = control.value;
      $("#expense-results").innerHTML = expenseResults();
      return;
    }
    if (control instanceof HTMLSelectElement && control.id === "item-select") {
      selected = Number(control.value); render(); $("#item-select").focus();
      return;
    }
    if (control instanceof HTMLInputElement && control.dataset.projectKey === "name") {
      const name = control.value.trim();
      if (name) {
        current().name = name;
        save();
      }
      control.value = current().name;
      return;
    }
    if (!(control instanceof HTMLInputElement) || !control.checked) return;
    const key = control.dataset.priceUnit;
    if (!key) return;
    const row = current().rows[selected], charge = customCharge(control,row);
    let value;
    if (charge) {
      charge[charge.unit] = charge.value;
      charge.unit = control.value;
      value = charge.value = charge[charge.unit] ?? "";
    } else {
      const previous = isRate(key,row) ? "pct" : "inr";
      row[key+previous] = row[key] ?? "";
      row[key+"Unit"] = control.value;
      value = row[key] = row[key+control.value] ?? "";
    }
    $(`#${key}`).value = calculate(row,current().method).errors[key] ? value : price(value);
    save(); updateEstimate();
  });
  document.addEventListener("pointerdown",e => {
    const trigger = $(".picker-toggle[aria-expanded=true]");
    if (trigger && !trigger.closest(".picker").contains(e.target)) closeChoices(trigger);
  });
  for (const type of ["focusin","focusout"]) {
    main.addEventListener(type,e => {
      const input = e.target;
      const picker = input.closest(".picker");
      if (type === "focusout" && picker && e.relatedTarget && !picker.contains(e.relatedTarget)) {
        closeChoices(picker.querySelector(".picker-toggle"));
      }
      if (!(input instanceof HTMLInputElement) || !input.dataset.key) return;
      const key = input.dataset.key, row = current().rows[selected];
      const charge = customCharge(input,row);
      if (!charge && !keys.includes(key)) return;
      const value = (charge ? charge.value : row[key]) ?? "";
      if (type === "focusin") { input.value = value; input.select(); }
      else if (input.getAttribute("aria-invalid") !== "true") input.value = price(value);
    });
  }
  document.addEventListener("keydown",e => {
    if (modal.open) {
      if (e.key === "Escape") { e.preventDefault(); modal.close(); }
      return;
    }
    if (!popup.hidden) {
      if (e.key === "Escape") { closeMenu(); popupOwner.focus(); return; }
      if (["ArrowUp","ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const options = Array.from(popup.querySelectorAll("button"));
        options[(options.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length].focus();
      }
    } else if (e.target instanceof Element) {
      const picker = e.target.closest(".picker");
      if (picker) pickerKey(e,picker);
    }
  });
  document.addEventListener("focusin",e => { if (!popup.hidden && !popup.contains(e.target)) closeMenu(); });
  window.addEventListener("resize",closeMenu);
  sidebarCollapse.addEventListener("click", () => {
    const collapsed = document.documentElement.classList.toggle("sidebar-collapsed");
    const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
    sidebarCollapse.setAttribute("aria-expanded", String(!collapsed));
    sidebarCollapse.setAttribute("aria-label", label);
    sidebarCollapse.title = label;
    sidebarCollapse.innerHTML = icon(collapsed ? "right" : "left",16);
  });
  sidebarToggle.addEventListener("click", () => {
    sidebarToggle.setAttribute("aria-expanded", String(sidebarToggle.getAttribute("aria-expanded") !== "true"));
  });
  function resetExpenseFilters() {
    listPages.delete("expenses");
    expenseSiteFilter = "all";
    expenseQuery = "";
    if (location.hash === "#expense-projects") render();
  }
  workspaceNav.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    if (link.getAttribute("href") === "#expense-projects") resetExpenseFilters();
    if (sidebarToggle.getAttribute("aria-expanded") !== "true") return;
    sidebarToggle.setAttribute("aria-expanded","false");
    sidebarToggle.focus();
  });
  $(".app-sidebar").addEventListener("keydown", event => {
    if (event.key !== "Escape" || sidebarToggle.getAttribute("aria-expanded") !== "true") return;
    sidebarToggle.setAttribute("aria-expanded","false");
    sidebarToggle.focus();
  });
  window.addEventListener("hashchange",render);
  window.addEventListener("storage",e => {
    if (hosted || (e.key !== storeKey && e.key !== null) || storagePaused || !storageOK) return;
    try {
      if (e.storageArea !== localStorage) return;
      const snapshot = localStorage.getItem(storeKey);
      if (snapshot === storedSnapshot) return;
      const incoming = readWorkspace(snapshot);
      incoming.materials ??= state.materials;
      if (incoming.active !== state.active) selected = 0;
      state = incoming;
      storedSnapshot = snapshot;
    } catch {
      storagePaused = true;
      showStorageWarning("Browser data changed. This workspace is now only in memory.");
      return;
    }
    selected = Math.min(selected,Math.max(0,(current()?.rows.length || 0)-1));
    modal.close(); render(); notify("Workspace updated in another tab.");
  });
  document.querySelectorAll("[data-icon]").forEach(el => el.insertAdjacentHTML("afterbegin",icon(el.getAttribute("data-icon"),19)));
  if (hosted) {
    window.addEventListener("focus",refreshPending);
    window.addEventListener("beforeunload",event => {
      if (!staffWriter?.isDirty()) return;
      event.preventDefault();
      event.returnValue = true;
    });
    initializeStaff();
  } else {
    save(false);
    render();
  }
})();
