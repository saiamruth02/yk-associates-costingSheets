"use strict";
(() => {
  const {icon} = globalThis.Art;
  const {Costing, EstimateExcel} = globalThis;
  const {keys, materialKeys, installationKeys, isUnitPrice, calculate, totals, isRate, quantityKeys, quantity, measure, numberText} = Costing;
  const $ = selector => document.querySelector(selector);
  const main = $("#screen"), modal = $("dialog"), popup = $("#popup");
  const hosted = document.documentElement?.hasAttribute("data-staff");
  const storeKey = "yk.cost-estimates.v1";
  const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;").replaceAll(">", "&gt;");
  const formats = [0, 2].map(digits => new Intl.NumberFormat("en-IN", {minimumFractionDigits: digits, maximumFractionDigits: digits}));
  const format = n => formats[Number(!Number.isInteger(n))].format(n);
  const money = p => p == null ? "—" : "₹" + format(p / 100);
  function price(row, key) {
    const input = row[key] ?? "";
    const value = Number(numberText(input));
    return input !== "" && Number.isFinite(value) ? format(value) : input;
  }
  const labels = {cost:"Purchase rate", labour:"Labour", transport:"Transport", materialRate:"Margin", install:"Installation rate", accessories:"Accessories", crew:"Labour", miscellaneous:"Miscellaneous", installRate:"Margin"};
  let state, storedSnapshot = null, storageOK = true, storagePaused = false;
  let timer, popupOwner, focusNewItem = false, selected = 0, catalogQuery = "";
  let staffPage = hosted ? "loading" : "workspace", staffMessage = "", staffEmail = "";
  let staffClient, staffWriter, staffProfile, staffPoll, staffAttempt = 0, cloudStatus = "saved";
  let staffSignedIn = false, staffLoggingOut = false;
  const superAdmin = () => staffProfile?.approved && staffProfile.role === "super_admin";

  function readWorkspace(snapshot) {
    const workspace = JSON.parse(snapshot);
    const isText = value => typeof value === "string";
    const fieldKeys = ["specification", "materialMeasure", "installationMeasure", "remarks"];
    const numericKeys = [...keys, ...quantityKeys];
    const isRow = row => row && isText(row.name) &&
      fieldKeys.every(key => row[key] == null || isText(row[key])) &&
      numericKeys.every(key => row[key] == null || isText(row[key]) || typeof row[key] === "number");
    const isProject = project => project && isText(project.name) &&
      Array.isArray(project.rows) && project.rows.every(isRow);
    const isMaterial = material => material && isText(material.name) &&
      Array.isArray(material.specifications) && material.specifications.every(isText);
    if (!workspace || !Array.isArray(workspace.projects) || !workspace.projects.every(isProject) ||
      (workspace.materials != null && (!Array.isArray(workspace.materials) || !workspace.materials.every(isMaterial)))) {
      throw new Error("Invalid workspace data");
    }
    if (!Number.isInteger(workspace.active) || !workspace.projects[workspace.active]) workspace.active = 0;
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
  const current = () => state.projects[state.active];
  const normalize = value => value.trim().toLocaleLowerCase("en-IN");
  const demoSpecifications = [
    ["14 HP · 3 phase", "18 HP · 3 phase"], ["2 TR · 4-way"], ["15.88 mm OD · 1 mm wall", "19.05 mm OD · 1 mm wall"],
    ["22 gauge · 600 × 400 mm", "24 gauge · 400 × 250 mm"], ["19 mm · closed cell"], ["300 × 300 mm · 4-way"]
  ];
  state.materials ??= hosted ? [] : Costing.demo().rows.map((row, index) => ({name:row.name, specifications:demoSpecifications[index]}));
  const page = () => location.hash === "#materials" ? "materials" : location.hash === "#home" || !current() ? "home" : "estimate";
  const catalogMatch = name => state.materials.find(material => normalize(material.name) === normalize(name));
  const results = p => p.rows.map(r => calculate(r, p.method));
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
      staffWriter?.queue({projects:state.projects,materials:state.materials});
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
  function heading(title, isSheet) {
    return `<div class="heading"><div class="inline"><h1>${title}</h1><span id="status" role="status">${status()}</span></div>
      <div class="actions">${button("new","New project","plus",isSheet ? "outline" : "primary")}
      ${isSheet ? button("export","Export Excel","download","primary") : ""}</div></div>`;
  }
  function homeView() {
    const projects = state.projects.map((p, i) => ({p,i})).sort((a,b) => b.p.updated-a.p.updated);
    return heading("Home", false) + `<section class="panel"><div class="toolbar"><h2>Projects <span class="count">${projects.length}</span></h2></div>
      ${projects.map(({p,i}) => `<div class="project">
      <button class="open" data-action="open" data-id="${i}"><span class="tile">${icon("folder",22)}</span>
        <span><strong>${esc(p.name)}${p.sample ? ' <em>Sample</em>' : ""}</strong><small>${p.rows.length} line item${p.rows.length === 1 ? "" : "s"} · ${new Date(p.updated).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}</small></span>
        <b>${money(totals(results(p))?.selling)}</b>${icon("right")}</button>
      ${small("projectMenu","Project actions","more",`data-id="${i}"`)}</div>`).join("") ||
      '<div class="empty">Create a project to start your first cost estimate.</div>'}</section>
      <p class="footnote">${icon("info",16)} ${hosted ? "Projects and materials are saved to the shared YK Associates workspace." : "Projects are stored in this browser only. Clearing site data removes them."}</p>`;
  }
  function navigate(index) {
    if (state.active !== index || page() !== "estimate") selected = 0;
    state.active = index;
    save(false);
    if (location.hash !== "#estimate") location.hash = "estimate";
    else render();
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
    popup.style.left = Math.max(10,Math.min(innerWidth-popup.offsetWidth-12, pos.left + (pos.left > innerWidth/2 ? pos.width-popup.offsetWidth : 0))) + "px";
    popup.style.top = (pos.bottom+popup.offsetHeight+12 > innerHeight ? Math.max(10,pos.top-popup.offsetHeight-4) : pos.bottom+4) + "px";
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
  function projectDialog(index) {
    const p = state.projects[index];
    dialog(p ? "Rename project" : "New project",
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
          state.projects.push({name, rows:[], method:"markup", updated:Date.now()});
          focusNewItem = true;
          navigate(state.projects.length-1);
        }
      });
  }
  function download(p) {
    if (!p.rows.length) return notify("Add at least one material before exporting.");
    for (const [i,row] of p.rows.entries()) {
      const key = Object.keys(calculate(row,p.method).errors)[0];
      if (!row.name.trim() || key) {
        selected = i;
        render();
        focusField(row.name.trim() ? key : "name");
        return notify(row.name.trim() ? "Correct the highlighted value before exporting." : "Enter a material name for row " + (i+1) + ".");
      }
    }
    const list = results(p);
    if (!totals(list)) return notify("Project total exceeds the supported range.");
    try {
      const url = URL.createObjectURL(EstimateExcel.build(p,list,totals(list)));
      const a = document.createElement("a");
      a.href = url;
      a.download = p.name.replace(/[\\/:*?"<>|]/g,"-") + " - Cost Estimate.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url),30000);
      notify("Excel file prepared.");
    } catch { notify("Could not create the Excel file. Your estimate is unchanged."); }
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
  function summary(total) {
    return `<section class="estimate-summary" aria-label="Project totals">
      <dl><div><dt>Project material total</dt><dd data-sum="material">${money(total?.material)}</dd></div>
      <div><dt>Project installation total</dt><dd data-sum="installation">${money(total?.installation)}</dd></div>
      <div><dt>Project selling price</dt><dd class="grand-price" data-sum="selling">${money(total?.selling)}</dd></div></dl>
      <p id="error" role="status"></p></section>`;
  }
  function costField(row, key, result, section) {
    const error = result.errors[key];
    const percent = isRate(key,row);
    const fixed = isUnitPrice(key);
    const fieldType = fixed ? " rate-field" : "";
    const field = `<div class="input-shell">
      <input id="${key}" data-key="${key}" inputmode="decimal" autocomplete="off" aria-invalid="${!!error}" aria-describedby="${key}-error" placeholder="0" value="${esc(error ? row[key] : price(row,key))}">
      ${fixed ? '<span class="fixed-unit">₹</span>' : ""}</div>`;
    return `<div class="field price-field${fieldType}">
      <label for="${key}">${labels[key]}</label>
      ${field}${fixed ? "" : pricingToggle(key,section,percent)}
      <output class="calculated-cost" for="${key}" data-amount="${key}" aria-label="${section} ${fixed ? "base cost" : labels[key].toLowerCase() + " amount"}" aria-live="off">${money(result.amounts[key])}</output>
      <p class="field-error" id="${key}-error">${esc(error || "")}</p></div>`;
  }
  function pricingToggle(key, section, percent) {
    return `<div class="margin-toggle" role="radiogroup" aria-label="${section} ${labels[key].toLowerCase()} unit">
      <input type="radio" id="${key}-pct" name="${key}-unit" data-price-unit="${key}" value="pct" aria-label="Percentage" ${percent ? "checked" : ""}>
      <label for="${key}-pct">%</label>
      <input type="radio" id="${key}-inr" name="${key}-unit" data-price-unit="${key}" value="inr" ${!percent ? "checked" : ""} aria-label="Rupees">
      <label for="${key}-inr">₹</label>
      <span class="margin-thumb" aria-hidden="true"></span>
      </div>`;
  }
  function measureField(key, label, value, accessibleLabel = label) {
    return `<div class="field"><label for="${key}">${label}</label><div class="input-shell">
      <input id="${key}" name="${key}" data-key="${key}" aria-label="${accessibleLabel}" autocomplete="off" maxlength="40" placeholder="e.g. sq ft" value="${esc(value)}">
      </div></div>`;
  }
  function costSection(row, result, type, title, symbol, fields) {
    const group = type === "installation" ? "Installation" : "Material";
    const key = type + "Quantity";
    const error = result.errors[key];
    return `<section class="cost-section ${type}" aria-label="${title}">${costHead(title,symbol,type)}
      <div class="fields measurement-fields">
      <div class="field"><label for="${key}">Quantity</label><div class="input-shell"><input id="${key}" data-key="${key}" aria-label="${group} quantity" inputmode="decimal" autocomplete="off" aria-invalid="${!!error}" aria-describedby="${key}-error" value="${esc(quantity(row,type))}"></div>
      <p class="field-error" id="${key}-error">${esc(error || "")}</p></div>
      ${measureField(type + "Measure","Unit",measure(row,type),group + " measuring unit")}</div>
      <div class="pricing-fields"><div class="pricing-heading" aria-hidden="true"><span>Calculated cost</span></div>
        ${fields.map(key => costField(row,key,result,group)).join("")}</div>
      <div class="section-total"><span>${group} total</span><b data-result="${type}">${money(result[type])}</b></div></section>`;
  }

  function picker(id, label, value, placeholder) {
    const subject = id === "name" ? "materials" : "material details";
    const maxLength = id === "name" ? 100 : 180;
    return `<div class="field"><label for="${id}">${label}</label>
      <div class="picker"><div class="input-shell">
      <input id="${id}" data-key="${id}" data-picker role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-choices" maxlength="${maxLength}" autocomplete="off" placeholder="${placeholder}" value="${esc(value)}">
      <button type="button" class="picker-toggle" data-action="picker" data-for="${id}" tabindex="-1" aria-label="Show ${subject}">${icon("down",16)}</button>
      </div><ul class="choices" id="${id}-choices" role="listbox" aria-label="${label} suggestions" hidden></ul>
      <p class="choice-message" hidden></p></div></div>`;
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
    const list = results(project), total = totals(list), groups = groupItems(project.rows);
    const group = groups.find(indexes => indexes.includes(selected)) || [];
    const row = project.rows[selected], result = list[selected];
    const itemList = groups.map(indexes => {
      const index = indexes[0], item = project.rows[index];
      return `<button class="item-entry" data-action="selectItem" data-id="${index}" aria-pressed="${indexes.includes(selected)}"><span><strong>${esc(itemName(item))}</strong><small>${esc(indexes.length > 1 ? indexes.length + " material details" : item.specification || "")}</small></span><span class="item-amount">${money(groupTotal(list,indexes))}</span></button>`;
    }).join("");
    return `<div class="project-page-head">
      <div class="breadcrumb"><a href="#home">Back</a></div>
      <div class="heading"><div><h1>Cost Estimate</h1>
      <div class="project-meta">${project.sample ? '<span class="sample">Sample project</span>' : ""}<span id="status" role="status">${status()}</span></div></div>
      <div class="actions">${button("switch","Switch project","down","outline")}${button("settings","Calculations","sliders","outline")}${button("export","Export Excel","download","primary")}</div></div>
      </div>
      ${projectHeader(project)}
      <div class="estimate-layout${row ? "" : " empty-estimate"}">
      ${row ? `<aside class="panel item-rail" aria-label="Estimate items"><div class="rail-heading"><h2>Items <span class="count">${groups.length}</span></h2></div>
      <div class="item-list">${itemList}</div>
      <label class="mobile-items">Editing item<select id="item-select">${groups.map(indexes => `<option value="${indexes[0]}" ${indexes.includes(selected) ? "selected" : ""}>${esc(itemName(project.rows[indexes[0]]))}</option>`).join("")}</select></label>
      ${button("add","Add item","plus","outline add-item")}</aside>` : ""}
      <div class="item-editor">
      ${row ? `<article class="panel costing-sheet"><section class="editor-card details">
        <div class="editor-title">${costHead("Item details","box")}<div class="actions">${button("addVariant","Add material detail","plus","outline")}${small("rowMenu","Item actions","more")}</div></div>
        <div class="detail-fields">${picker("name","Material name",row.name,"Search materials or enter a name")}
        ${picker("specification","Material detail",row.specification || "","e.g. 24 gauge")}</div>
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
          <label id="remarks-label" for="item-remarks">Remarks</label>
          <textarea id="item-remarks" rows="2" placeholder="e.g. Confirm delivery date">\n${esc(row.remarks ?? "")}</textarea>
        </section>` : `<section class="panel empty"><span class="tile">${icon("box",24)}</span><h2>Add your first item</h2><p>Select a material or enter a name to start costing.</p>${button("add","Add item","plus","primary")}</section>`}
      ${summary(total)}</div></div>`;
  }

  function catalogList() {
    const query = normalize(catalogQuery);
    const entries = state.materials.map((material,index) => ({material,index})).filter(({material}) =>
      [material.name,...material.specifications].some(value => normalize(value).includes(query))).sort((a,b) => a.material.name.localeCompare(b.material.name));
    if (!entries.length) return `<div class="empty"><span class="tile">${icon(query ? "search" : "box",24)}</span>
      <h2>${query ? "No matching materials" : "Add your first material"}</h2>${query ? button("clearSearch","Clear search","","outline") : button("newMaterial","Add material","plus","primary")}</div>`;
    return entries.map(({material,index}) => `<button class="catalog-entry" data-action="editMaterial" data-id="${index}">
      <span class="tile">${icon("box",18)}</span><span class="catalog-text"><strong>${esc(material.name)}</strong>
      <small>${material.specifications.length ? material.specifications.length + " material detail" + (material.specifications.length === 1 ? "" : "s") : "No material details"}</small></span>
      <span class="spec-tags">${material.specifications.slice(0,2).map(value => `<span>${esc(value)}</span>`).join("")}${material.specifications.length > 2 ? `<span>+${material.specifications.length - 2}</span>` : ""}</span>${icon("right",18)}</button>`).join("");
  }

  function catalogView() {
    return `<div class="heading catalog-heading"><div><h1>Materials</h1><p>Save the materials and their details you reuse in estimates.</p><span id="status" role="status">${status()}</span></div>${button("newMaterial","Add material","plus","primary")}</div>
      <section class="panel catalog-panel"><div class="catalog-toolbar"><h2>Material library <span class="count">${state.materials.length}</span></h2>
      <div class="search-box">${icon("search",18)}<input id="catalog-search" type="search" aria-label="Search materials and their details" placeholder="Search materials" value="${esc(catalogQuery)}"></div></div>
      <div id="catalog-list">${catalogList()}</div></section>`;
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
    main.innerHTML = `<section class="panel staff-card">${content[staffPage]}</section>`;
  }

  function closeStaffWorkspace() {
    const wasSignedIn = staffSignedIn;
    ++staffAttempt;
    clearInterval(staffPoll);
    staffWriter?.close();
    staffWriter = null;
    staffProfile = null;
    staffSignedIn = false;
    state = {projects:[],materials:[],active:0};
    selected = 0;
    catalogQuery = "";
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
    document.querySelectorAll("nav a").forEach(a => a.getAttribute("href") === "#" + view ? a.setAttribute("aria-current","page") : a.removeAttribute("aria-current"));
    document.title = (view === "estimate" ? "Cost Estimate" : view === "home" ? "Home" : "Materials") + " | YK Associates";
    main.innerHTML = view === "estimate" ? estimateView(current()) : view === "home" ? homeView() : catalogView();
    if (view === "estimate") updateEstimate();
    if (focusNewItem) {
      focusNewItem = false;
      $('[data-action="add"]')?.focus();
    }
  }
  const focusField = (key, options) => $(`[data-key="${key}"]`)?.focus(options);
  function updateEstimate() {
    const project = current(), row = project.rows[selected], list = results(project), total = totals(list);
    document.querySelectorAll("[data-sum]").forEach(el => { el.textContent = money(total?.[el.getAttribute("data-sum")]); });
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
      [...keys,...quantityKeys].forEach(key => {
        const error = list[selected].errors[key] || "";
        $(`#${key}`).setAttribute("aria-invalid", String(!!error));
        $(`#${key}-error`).textContent = error;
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
    } else rows.splice(index,0,operation === "copy" ? {...rows[index-1]} : Costing.blank());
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
      ...Costing.blank(), groupId:id, name:row.name, remarks:row.remarks,
      materialMeasure:row.materialMeasure, installationMeasure:row.installationMeasure
    });
    save(); render(); focusField("specification");
  }
  function setItemField(key, value) {
    const rows = current().rows;
    activeGroup(rows).forEach(index => { rows[index][key] = value; });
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
        modal.close();
        const saved = save(false);
        render();
        const savedIndex = material ? index : state.materials.length-1;
        $(`[data-action=editMaterial][data-id="${savedIndex}"]`)?.focus();
        if (saved) notify("Material saved.");
      });
    const fields = $("#spec-fields");
    (material?.specifications.length ? material.specifications : [""]).forEach(value => fields.append(specificationField(value)));
  }

  function closeChoices(input) {
    input.setAttribute("aria-expanded","false");
    input.removeAttribute("aria-activedescendant");
    const picker = input.closest(".picker");
    picker.querySelector(".choices").hidden = true;
    picker.querySelector(".choice-message").hidden = true;
  }
  function showChoices(input, showAll = false) {
    const row = current().rows[selected];
    const choices = input.id === "name" ? state.materials.map(item => item.name).sort((a,b) => a.localeCompare(b)) :
      catalogMatch(row.name)?.specifications || [];
    const query = showAll ? "" : normalize(input.value);
    const values = choices.filter(value => normalize(value).includes(query));
    const picker = input.closest(".picker");
    const list = picker.querySelector(".choices"), message = picker.querySelector(".choice-message");
    input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-expanded",String(!!values.length));
    list.innerHTML = values.map((value,index) => `<li id="${input.id}-choice-${index}" role="option" aria-selected="false" data-choice>${esc(value)}</li>`).join("");
    list.hidden = !values.length;
    message.hidden = !!values.length;
    message.textContent = query ? "No matches. You can keep the value you typed." : input.id === "name" ?
      "Add materials in the Materials tab or enter a name here." : "Enter a material detail for this item.";
  }
  function choose(input, option) {
    const row = current().rows[selected], nameChanged = input.id === "name" && normalize(row.name) !== normalize(option.textContent);
    if (input.id === "name") setItemField("name",option.textContent);
    else row.specification = option.textContent;
    input.value = option.textContent;
    if (nameChanged) {
      row.specification = "";
      $("#specification").value = "";
    }
    save(); updateEstimate();
    input.focus({preventScroll:true}); closeChoices(input);
  }
  function pickerKey(e, input) {
    const list = input.closest(".picker").querySelector(".choices");
    if (e.key === "Escape") {
      closeChoices(input);
      return;
    }
    if (e.key === "Enter" && input.hasAttribute("aria-activedescendant")) {
      e.preventDefault();
      choose(input,document.getElementById(input.getAttribute("aria-activedescendant")));
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) showChoices(input,true);
      const options = Array.from(list.children);
      if (!options.length) return;
      const active = options.findIndex(option => option.getAttribute("aria-selected") === "true");
      const next = e.key === "ArrowDown" ? Math.min(active+1,options.length-1) : active < 0 ? options.length-1 : Math.max(active-1,0);
      options[active]?.setAttribute("aria-selected","false");
      options[next].setAttribute("aria-selected","true");
      input.setAttribute("aria-activedescendant",options[next].id);
      options[next].scrollIntoView({block:"nearest"});
    } else if (e.key === "Enter") {
      closeChoices(input);
    }
  }

  document.addEventListener("click",event => {
    if (!(event.target instanceof Element)) return;
    const choice = event.target.closest("[data-choice]");
    if (choice) {
      choose(choice.closest(".picker").querySelector("input"),choice);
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
          <p>Add an item to the estimate and search for its material. Choose a saved material detail or enter one for this project.</p>
          <p>Type a measuring unit and enter its quantity and rate. Add a material detail to cost another size or gauge under the same item.</p>
          <p>${hosted ? "Projects are saved to the shared workspace." : "Projects are saved in this browser."} Excel exports are separate copies.</p>`);
        break;
      case "new": projectDialog(-1); break;
      case "rename": projectDialog(id); break;
      case "open": navigate(id); break;
      case "switch":
        menu(target,state.projects.map((project,i) => button("open",esc(project.name),state.active === i ? "check" : "folder","",`data-id="${i}"`)).join("") + button("new","New project","plus","text-button"));
        break;
      case "projectMenu":
        menu(target,button("rename","Rename","edit","",attrs) + button("deleteProject","Delete project","trash","red",attrs));
        break;
      case "deleteProject":
        dialog("Delete project?",`<p>Remove <strong>${esc(state.projects[id].name)}</strong> and its items from this browser?</p>`,"Delete project",() => {
          modal.close();
          state.projects.splice(id,1);
          if (id <= state.active) state.active = Math.max(0,state.active-1);
          selected = 0;
          save(false); render();
        },true);
        break;
      case "add": changeRows(p.rows.length,"add"); break;
      case "addVariant":
        if (p.rows[selected].name.trim()) addVariant();
        else { notify("Enter the material name first."); focusField("name"); }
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
        catalogQuery = ""; $("#catalog-search").value = ""; $("#catalog-list").innerHTML = catalogList(); $("#catalog-search").focus();
        break;
      case "picker": {
        const input = document.getElementById(target.dataset.for);
        const picker = input.closest(".picker");
        const wasOpen = Boolean(picker.querySelector(".choices:not([hidden]),.choice-message:not([hidden])"));
        input.focus();
        if (wasOpen) closeChoices(input);
        else showChoices(input,true);
        break;
      }
      case "settings":
        dialog("Calculations",`<p><b>Unit rates</b><br>Enter the purchase and installation rates in ₹ per unit. Each section’s base cost is its quantity multiplied by its rate.</p>
          <p><b>Charges</b><br>Percentage charges use the base cost in their own section. Rupee charges add once per line. Margins apply after charges.</p>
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
      setItemField("remarks",input.value);
      save();
      return;
    }
    if (!(input instanceof HTMLInputElement)) return;
    if (input.id === "catalog-search") {
      catalogQuery = input.value;
      $("#catalog-list").innerHTML = catalogList();
      return;
    }
    if (input.dataset.projectKey) {
      if (input.dataset.projectKey === "name") return;
      current()[input.dataset.projectKey] = input.value;
      save();
      return;
    }
    const key = input.dataset.key;
    if (!key) return;
    if (key === "name") setItemField("name",input.value);
    else current().rows[selected][key] = input.value;
    if (input.hasAttribute("data-picker")) showChoices(input);
    save(); updateEstimate();
  });
  modal.addEventListener("input",e => {
    if (e.target instanceof HTMLInputElement) e.target.setCustomValidity("");
  });
  main.addEventListener("change",e => {
    const control = e.target;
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
    const row = current().rows[selected];
    const previous = isRate(key,row) ? "pct" : "inr";
    row[key+previous] = row[key] ?? "";
    row[key+"Unit"] = control.value;
    row[key] = row[key+control.value] || "";
    $(`#${key}`).value = calculate(row,current().method).errors[key] ? row[key] : price(row,key);
    save(); updateEstimate();
  });
  main.addEventListener("pointerdown",e => {
    if (e.target instanceof Element && e.target.closest("[data-choice],.picker-toggle")) e.preventDefault();
  });
  for (const type of ["focusin","focusout"]) {
    main.addEventListener(type,e => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement) || !input.dataset.key) return;
      if (input.hasAttribute("data-picker")) {
        if (type === "focusout") closeChoices(input);
        return;
      }
      const key = input.dataset.key, row = current().rows[selected];
      if (!keys.includes(key)) return;
      if (type === "focusin") { input.value = row[key] ?? ""; input.select(); }
      else if (input.getAttribute("aria-invalid") !== "true") input.value = price(row,key);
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
    } else if (e.target instanceof HTMLInputElement && e.target.hasAttribute("data-picker")) pickerKey(e,e.target);
  });
  document.addEventListener("focusin",e => { if (!popup.hidden && !popup.contains(e.target)) closeMenu(); });
  window.addEventListener("resize",closeMenu);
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
