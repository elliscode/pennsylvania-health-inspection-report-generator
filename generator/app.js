/* Inspection report generator.
 *
 * Inputs: the form on the left. Output: the report pages on the right, which
 * print (or "Save as PDF") at US Letter size.
 *
 * The whole report is one plain object (see blankReport). It is what Save JSON
 * writes and Load JSON reads, and it matches what
 * tools/extract_field_options.py --dump-json produces from a real report, so a
 * parsed sample can be loaded straight in.
 *
 * Two report layouts exist (templates.js `layout`):
 *   "pda"    - PA Dept. of Agriculture style (standard 57-item, Chester County)
 *   "montco" - Montgomery County Office of Public Health (montco-render.js)
 * The form shows only the fields of the current layout.
 *
 * PDA dates are stored as M/D/YYYY and times as h:mm AM; Montgomery County
 * pads them (MM/DD/YYYY, hh:mm AM), matching how each report prints them.
 */

(() => {
  "use strict";

  const OPTS = Object.assign(
    { fields: {}, agencies: [], itemStatusDefaults: {}, violationsByItem: {}, codeTitles: {} },
    window.FIELD_OPTIONS || {}
  );
  const FIELDS = OPTS.fields;
  const TEMPLATES = window.TEMPLATES;
  const PDA_STATUSES = ["In", "Out", "N/O", "N/A", "Ex"];
  const STORAGE_KEY = "inspection-report-draft-v1";

  // Simple fields: [key, label, options]. list = suggestion list name, which
  // turns the input into "pick a common value or type your own". A list is
  // looked up for the current template first ("montco56.inspReason") and then
  // shared ("inspReason"). Dotted keys ("sanitizer.heat") are nested values.
  const PDA_FACILITY = [
    ["facility", "Facility", { wide: true }],
    ["facilityId", "Facility ID"],
    ["owner", "Owner"],
    ["address", "Address", { wide: true }],
    ["cityState", "City/State", { list: "cityState" }],
    ["zip", "Zip", { list: "zip" }],
    ["county", "County", { list: "county" }],
    ["region", "Region", { list: "region" }],
    ["phone", "Phone"],
  ];
  const PDA_INSPECTION = [
    ["inspId", "Insp. ID"],
    ["inspDate", "Insp. date", { type: "date" }],
    ["inspReason", "Insp. reason", { list: "inspReason" }],
    ["overallCompliance", "Overall compliance", { list: "overallCompliance", auto: true }],
    ["riskFactors", "No. of risk factors", { auto: true }],
    ["repeatRiskFactors", "No. of repeat risk factors", { auto: true }],
  ];
  const PDA_SIGNOFF = [
    ["visitDate", "Visit date", { type: "date" }],
    ["timeIn", "Time in", { type: "time" }],
    ["timeOut", "Time out", { type: "time" }],
    ["personInCharge", "Person in charge"],
    ["personInChargeSignature", "PIC signature", { list: "picSignature" }],
    ["picSigDate", "PIC sig. date", { type: "date" }],
    ["inspector", "Food inspector", { list: "inspector" }],
    ["inspectorSignature", "Inspector signature", { list: "inspectorSignature" }],
    ["inspectorSigDate", "Inspector sig. date", { type: "date" }],
  ];
  const PDA_OUTPUT = [
    ["printedAt", "Printed timestamp (blank = now)", { wide: true }],
    ["watermark", "Watermark text (optional, e.g. DRAFT)", { wide: true }],
  ];

  const MC_FACILITY = [
    ["facility", "Food facility name", { wide: true }],
    ["address", "Address", { wide: true }],
    ["municipality", "Municipality", { list: "municipality" }],
    ["owner", "Owner"],
    ["licenseNumber", "License number"],
    ["licenseExpiration", "License expiration date", { type: "date" }],
  ];
  const MC_INSPECTION = [
    ["inspDate", "Date of inspection", { type: "date" }],
    ["inspReason", "Purpose of inspection", { list: "inspReason" }],
    ["timeIn", "Arrival time", { type: "time" }],
    ["timeOut", "Departure time", { type: "time" }],
    ["reinspectionDate", "Re-inspection on or after", { type: "date" }],
    ["facilityClosure", "Facility closure", { list: "facilityClosure" }],
    ["totalViolations", "Total violations", { auto: true }],
    ["riskViolations", "Risk violations count", { auto: true }],
  ];
  const MC_SANITIZER = [
    ["sanitizer.heat", "Heat", { type: "checkbox" }],
    ["sanitizer.heatTemp", "Heat °F", { list: "heatTemp" }],
    ["sanitizer.chemical", "Chemical", { type: "checkbox" }],
    ["sanitizer.chemicalType", "Chemical type", { list: "chemicalType" }],
    ["sanitizer.ph", "pH", { list: "ph" }],
    ["sanitizer.cfsmName", "CFSM name"],
    ["sanitizer.cfsmNumber", "CFSM number"],
    ["sanitizer.cfsmExp", "CFSM exp. date", { type: "date" }],
  ];
  const MC_OUTPUT = [["watermark", "Watermark text (optional, e.g. DRAFT)", { wide: true }]];

  const LAYOUT_FIELDS = {
    pda: [...PDA_FACILITY, ...PDA_INSPECTION, ...PDA_SIGNOFF, ...PDA_OUTPUT],
    montco: [...MC_FACILITY, ...MC_INSPECTION, ...MC_SANITIZER, ...MC_OUTPUT],
  };

  // Extra suggestion lists that do not come from the sample data.
  const EXTRA_LISTS = {
    picSignature: ["(Signature on File)", "(No Sign Policy)", "(ReportCompOffsite)"],
    inspectorSignature: ["(Signature on File)"],
    overallCompliance: ["IN", "OUT"],
  };

  // ------------------------------------------------------------ helpers

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  // Form rows (item rows, violation cards, ...) as the form orders them. A row
  // open in the edit dialog has a hidden stand-in in its place (see
  // openEditor) that points at it.
  const real = (el) => el?._moved || el;
  const rowsIn = (sel) => $$(sel).map(real).filter((el) => el.isConnected);
  const rowIn = (sel) => real($(sel));
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) {
      if (c == null) continue;
      el.append(c instanceof Node ? c : document.createTextNode(c));
    }
    return el;
  }

  const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  function setPath(obj, path, value) {
    const keys = path.split(".");
    let o = obj;
    for (const k of keys.slice(0, -1)) o = o[k] = o[k] && typeof o[k] === "object" ? o[k] : {};
    o[keys.at(-1)] = value;
  }

  const pad2 = (n) => String(n).padStart(2, "0");
  function mdyToIso(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s || "");
    return m ? `${m[3]}-${pad2(m[1])}-${pad2(m[2])}` : "";
  }
  function isoToMdy(s, pad) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return "";
    return pad ? `${m[2]}/${m[3]}/${m[1]}` : `${+m[2]}/${+m[3]}/${m[1]}`;
  }
  function ampmTo24(s) {
    const m = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(s || "");
    if (!m) return "";
    let hr = +m[1] % 12;
    if (m[3].toUpperCase() === "P") hr += 12;
    return `${pad2(hr)}:${m[2]}`;
  }
  function t24ToAmpm(s, pad) {
    const m = /^(\d{2}):(\d{2})/.exec(s || "");
    if (!m) return "";
    const hr = +m[1];
    const h12 = hr % 12 || 12;
    return `${pad ? pad2(h12) : h12}:${m[2]} ${hr >= 12 ? "PM" : "AM"}`;
  }
  function nowStamp(d = new Date()) {
    const hr = d.getHours();
    return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${hr % 12 || 12}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${hr >= 12 ? "PM" : "AM"}`;
  }
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };

  const layoutOf = (tplKey) => TEMPLATES[tplKey]?.layout || "pda";
  const isMontco = () => layoutOf(state.template) === "montco";

  // Suggestion list for a field: the template's own list first, else shared.
  // Montgomery County fields only suggest values seen on Montgomery County
  // reports; the PDA-style forms share one set of lists.
  function listName(name, tplKey = state.template) {
    if (layoutOf(tplKey) === "montco") return `${tplKey}.${name}`;
    return FIELDS[`${tplKey}.${name}`] ? `${tplKey}.${name}` : name;
  }

  function statusParts(s) {
    const parts = String(s ?? "In").split(",").map((p) => p.trim());
    return { base: parts[0] ?? "", c: parts.includes("C"), r: parts.includes("R") };
  }
  const joinStatus = ({ base, c, r }) => [base, c && "C", r && "R"].filter(Boolean).join(", ");

  // Allowed statuses for an item. Montgomery County items list their own, and
  // may be left uncircled ("" = not assessed).
  function allowedStatuses(tplKey, num) {
    const item = templateItems(tplKey).find(([n]) => String(n) === String(num));
    return item && item[2] ? ["", ...item[2]] : PDA_STATUSES;
  }

  function defaultItems(tplKey) {
    const defaults = OPTS.itemStatusDefaults[tplKey] || {};
    const items = {};
    for (const [num] of templateItems(tplKey)) items[num] = defaults[num] || "In";
    return items;
  }

  // New reports start on this form; the others stay a dropdown pick away.
  const DEFAULT_TEMPLATE = "montco56";

  function agencyForTemplate(tplKey) {
    return OPTS.agencies.find((a) => a.template === tplKey) || { nameLines: [""], addressLines: [], phone: "", template: tplKey };
  }

  function blankReport(tplKey) {
    const agency = agencyForTemplate(tplKey || DEFAULT_TEMPLATE);
    const template = agency.template || tplKey || DEFAULT_TEMPLATE;
    const pad = layoutOf(template) === "montco";
    const reasons = FIELDS[listName("inspReason", template)] || ["Regular"];
    return {
      template,
      agency: {
        nameLines: [...agency.nameLines],
        addressLines: [...agency.addressLines],
        phone: agency.phone || "",
        continuationName: agency.continuationName || "",
      },
      facility: "", facilityId: "", owner: "", address: "", cityState: "", zip: "", county: "", region: "", phone: "",
      inspId: "", inspDate: isoToMdy(todayIso(), pad), inspReason: reasons[0],
      riskFactors: "", repeatRiskFactors: "", overallCompliance: "",
      municipality: "", licenseNumber: "", licenseExpiration: "", reinspectionDate: "", facilityClosure: "",
      totalViolations: "", riskViolations: "",
      sanitizer: { heat: false, heatTemp: "", chemical: false, chemicalType: "", ph: "", cfsmName: "", cfsmNumber: "", cfsmExp: "" },
      items: defaultItems(template),
      visitDate: "", personInCharge: "", personInChargeSignature: "", picSigDate: "",
      inspector: "", inspectorSignature: "", inspectorSigDate: "", timeIn: "", timeOut: "",
      temps: [],
      violations: [],
      comments: [],
      printedAt: "",
      watermark: "",
    };
  }

  // Computed values used whenever the matching field is left blank.
  function computed(r) {
    const max = TEMPLATES[r.template].riskFactorMax;
    let rf = 0, rrf = 0;
    for (const [num, st] of Object.entries(r.items)) {
      if (+num > max) continue;
      const p = statusParts(st);
      if (p.base === "Out") {
        rf++;
        if (p.r) rrf++;
      }
    }
    const withItem = r.violations.filter((v) => v.item);
    return {
      riskFactors: String(rf),
      repeatRiskFactors: String(rrf),
      overallCompliance: rf > 0 ? "OUT" : "IN",
      // Montgomery County: every observation row counts; risk = items 1..29.
      totalViolations: String(withItem.length),
      riskViolations: String(withItem.filter((v) => v.item <= max).length),
    };
  }

  // ------------------------------------------------------------ datalists

  function buildDatalists() {
    const host = $("#datalists");
    const lists = { ...FIELDS };
    for (const [k, extra] of Object.entries(EXTRA_LISTS)) {
      lists[k] = [...new Set([...(lists[k] || []), ...extra])];
    }
    for (const [name, values] of Object.entries(lists)) {
      host.append(h("datalist", { id: `dl-${name}` }, values.map((v) => h("option", { value: v }))));
    }
  }

  // ------------------------------------------------------------ form

  const form = $("#form");
  let state = blankReport();
  let formLayout = null;

  const activeFields = () => LAYOUT_FIELDS[formLayout];

  function simpleField([key, label, opt = {}]) {
    const type = opt.type || "text";
    if (type === "checkbox") {
      return h("label", { class: "field check" }, h("span", {}, ""),
        h("span", {}, h("input", { type, "data-key": key }), ` ${label}`));
    }
    const input = h("input", {
      type,
      "data-key": key,
      list: opt.list ? `dl-${listName(opt.list)}` : null,
    });
    return h("label", { class: `field${opt.wide ? " wide" : ""}` }, h("span", {}, label), input);
  }

  function fieldset(title, ...children) {
    return h("fieldset", {}, h("legend", {}, title), ...children);
  }

  function buildForm(layout) {
    formLayout = layout;
    const mc = layout === "montco";
    const commentLabel = mc ? "Inspection comments" : "Published comments";
    form.replaceChildren(...[
      agencySection(mc),
      fieldset("Facility", h("div", { class: "grid" }, (mc ? MC_FACILITY : PDA_FACILITY).map(simpleField))),
      fieldset(
        "Inspection",
        h("p", { class: "hint" }, mc
          ? "Leave the violation counts blank to count them from the observations below."
          : "Leave the risk-factor counts and overall compliance blank to calculate them from the items below."),
        h("div", { class: "grid" }, (mc ? MC_INSPECTION : PDA_INSPECTION).map(simpleField))
      ),
      fieldset("Items", h("div", { id: "items" })),
      fieldset(
        "Observations and corrective actions (violations)",
        h("p", { class: "hint" }, "Add a violation, choose its item (that marks the item OUT), then pick a suggested code and comment or type your own: every field accepts custom text."),
        h("div", { class: "rows", id: "violations" }),
        h("button", { type: "button", class: "add-violation", onclick: () => {
          const card = addViolation();
          sync();
          $(".item-pick .suggest-input", card).focus();
        } }, "+ Add violation")
      ),
      mc ? fieldset("Disinfectant / sanitizer and CFSM", h("div", { class: "grid" }, MC_SANITIZER.map(simpleField))) : null,
      fieldset(
        "Temperature observations",
        h("div", { class: "rows", id: "temps" }),
        h("button", { type: "button", class: "small", onclick: () => { addTemp(); sync(); } }, "+ Add temperature")
      ),
      fieldset(
        commentLabel,
        h("div", { class: "rows", id: "comments" }),
        h(
          "div",
          { class: "grid" },
          h("label", { class: "field wide" }, h("span", {}, "Add a comment: type to search past comments, or type your own and press Enter"),
            suggestBox({
              placeholder: "e.g. re-inspection, legal action, power outage…",
              getOptions: () => (FIELDS[listName("publishedComment")] || []).map((text) => ({ text })),
              onPick: (text) => { addComment(text); sync(); },
            })),
          h("button", { type: "button", class: "small", onclick: () => { addComment(""); sync(); } }, "+ Add blank comment")
        )
      ),
      mc ? null : fieldset("Sign-off", h("div", { class: "grid" }, PDA_SIGNOFF.map(simpleField))),
      fieldset("Output", h("div", { class: "grid" }, (mc ? MC_OUTPUT : PDA_OUTPUT).map(simpleField)))
    ].filter(Boolean)); // replaceChildren would print a null section as the text "null"
  }

  function agencySection(mc) {
    const preset = h(
      "select",
      { id: "agency-preset", onchange: onAgencyPreset },
      h("option", { value: "" }, "Custom…"),
      // Only agencies that print on the current form layout.
      OPTS.agencies.map((a, i) => (layoutOf(a.template || "standard57") === layoutOf(state.template)
        ? h("option", { value: String(i) }, presetLabel(a)) : null))
    );
    const template = h(
      "select",
      { id: "template", onchange: onTemplateChange },
      Object.entries(TEMPLATES)
        .sort(([a], [b]) => (b === DEFAULT_TEMPLATE) - (a === DEFAULT_TEMPLATE))
        .map(([k, t]) => h("option", { value: k }, t.label))
    );
    return fieldset(
      "Agency & form",
      h(
        "div",
        { class: "grid" },
        h("label", { class: "field wide" }, h("span", {}, "Agency"), preset),
        // Hidden in app.css while Montgomery County is the only form offered.
        h("label", { class: "field wide form-layout" }, h("span", {}, "Form layout"), template),
        h("label", { class: "field" }, h("span", {}, mc ? "Agency heading" : "Agency name (one line each)"), h("textarea", { id: "agency-names", rows: 3 })),
        h("label", { class: "field" }, h("span", {}, mc ? "Office block (one line each)" : "Agency address (one line each)"), h("textarea", { id: "agency-address", rows: 3 })),
        mc
          ? h("label", { class: "field wide" }, h("span", {}, "Heading on pages 2+"), h("input", { id: "agency-cont" }))
          : h("label", { class: "field" }, h("span", {}, "Agency phone"), h("input", { id: "agency-phone" }))
      )
    );
  }

  function presetLabel(a) {
    const name = a.nameLines.join(" / ");
    return a.template === "montco56" ? `${name.replace(/ - Division.*$/, "")} — ${a.addressLines[0] || ""}` : name;
  }

  function onAgencyPreset(e) {
    if (e.target.value === "") {
      // Custom: start the agency fields empty for the user's own text.
      for (const id of ["agency-names", "agency-address", "agency-cont", "agency-phone"]) {
        const el = document.getElementById(id);
        if (el) el.value = "";
      }
      sync();
      $("#agency-names").focus();
      return;
    }
    const a = OPTS.agencies[+e.target.value];
    if (!a) return;
    const next = collect();
    next.agency = { nameLines: [...a.nameLines], addressLines: [...a.addressLines], phone: a.phone || "", continuationName: a.continuationName || "" };
    if (a.template && a.template !== next.template) {
      switchTemplate(next, a.template);
    } else {
      fill(next);
    }
  }

  function onTemplateChange() {
    const next = collect();
    const tplKey = $("#template").value;
    // Switching layouts: bring in that layout's agency too. (collect() already
    // reads the new template from the dropdown, so compare with the old state.)
    if (layoutOf(tplKey) !== layoutOf(state.template)) {
      const a = agencyForTemplate(tplKey);
      next.agency = { nameLines: [...a.nameLines], addressLines: [...a.addressLines], phone: a.phone || "", continuationName: a.continuationName || "" };
    }
    switchTemplate(next, tplKey);
  }

  // Item numbers mean different things on each form, so items, and the
  // violations that point at them, start over.
  function switchTemplate(next, tplKey) {
    next.template = tplKey;
    next.items = defaultItems(tplKey);
    next.violations = next.violations.map((v) => ({ ...v, item: null }));
    if (!(FIELDS[listName("inspReason", tplKey)] || []).includes(next.inspReason)) {
      next.inspReason = (FIELDS[listName("inspReason", tplKey)] || [next.inspReason])[0];
    }
    fill(next);
  }

  function matchAgencyPreset(agency) {
    const key = [...agency.nameLines, ...agency.addressLines].join("|");
    const listed = (a) => layoutOf(a.template || "standard57") === layoutOf(state.template);
    let idx = OPTS.agencies.findIndex((a) => listed(a) && [...a.nameLines, ...a.addressLines].join("|") === key);
    if (idx < 0) idx = OPTS.agencies.findIndex((a) => listed(a) && a.nameLines.join("|") === agency.nameLines.join("|") && a.template !== "montco56");
    $("#agency-preset").value = idx >= 0 ? String(idx) : "";
  }

  // ---- items

  function buildItems(tplKey, items) {
    const host = $("#items");
    const tpl = TEMPLATES[tplKey];
    host.replaceChildren(
      h(
        "div",
        { class: "items-actions" },
        h("button", {
          type: "button",
          class: "small",
          onclick: () => setAllItems(Object.fromEntries(templateItems(tplKey).map(([n]) => [n, "In"]))),
        }, "Set all In"),
        layoutOf(tplKey) === "montco"
          ? h("button", {
            type: "button",
            class: "small",
            title: "For follow-ups and other partial inspections",
            onclick: () => setAllItems(Object.fromEntries(templateItems(tplKey).map(([n]) => [n, ""]))),
          }, "Clear all")
          : null
      )
    );
    const flagNames = layoutOf(tplKey) === "montco" ? ["COS", "R"] : ["C", "R"];
    for (const block of tpl.blocks) {
      const section = h("div", { class: "items-section" });
      let lastTitle = null;
      for (const side of [block.left, block.right]) {
        for (const [title, list] of side) {
          if (title && title !== lastTitle) section.append(h("h4", {}, title));
          lastTitle = title;
          for (const [num, text] of list) section.append(itemRow(tplKey, num, text, items[num], flagNames));
        }
      }
      host.append(section);
    }
  }

  function itemRow(tplKey, num, text, status, [cName, rName]) {
    const p = statusParts(status);
    const row = h(
      "div",
      { class: "item-row", "data-item": num },
      h("span", { class: "label" }, `${num}. ${text}`),
      h("select", { "data-part": "base" }, allowedStatuses(tplKey, num).map((s) => h("option", { value: s }, s || "—"))),
      h(
        "span",
        { class: "flags" },
        h("label", { title: "Corrected on site" }, h("input", { type: "checkbox", "data-part": "c" }), cName),
        h("label", { title: "Repeat violation" }, h("input", { type: "checkbox", "data-part": "r" }), rName)
      )
    );
    setItemRow(row, p);
    return row;
  }

  function setItemRow(row, p) {
    const sel = $("[data-part=base]", row);
    sel.value = p.base;
    if (sel.value !== p.base) sel.value = sel.options[0].value; // status this item does not allow
    $("[data-part=c]", row).checked = p.c;
    $("[data-part=r]", row).checked = p.r;
    row.classList.toggle("is-out", p.base === "Out");
  }

  function setAllItems(items) {
    for (const row of rowsIn("#items .item-row")) setItemRow(row, statusParts(items[row.dataset.item]));
    sync();
  }

  function markItemOut(num, repeat) {
    const row = rowIn(`#items .item-row[data-item="${num}"]`);
    if (!row) return;
    const p = statusParts(joinStatus({
      base: $("[data-part=base]", row).value,
      c: $("[data-part=c]", row).checked,
      r: $("[data-part=r]", row).checked,
    }));
    p.base = "Out";
    if (repeat) p.r = true;
    setItemRow(row, p);
  }

  // ---- repeatable rows

  let uid = 0;

  // A text box that narrows a long list of suggestions as you type: every
  // word typed must appear in a suggestion. Enter or a click picks the
  // highlighted one; Enter with none highlighted uses the typed text as is.
  //   getOptions(): [{ text, note? }] in display order
  //   onPick(text, option): called with the chosen or typed text
  //   current(): with this, the box picks one of the options instead (like a
  //     dropdown you can type in): it shows current()'s text, lists every
  //     option on focus, Enter takes the top match, and typed text that
  //     matches nothing is dropped when the box loses focus. A typed number
  //     lists the option starting "<number>." first.
  function suggestBox({ placeholder, getOptions, onPick, emptyText = "No matches", current = null }) {
    const MAX = 60;
    const input = h("input", { type: "text", class: "suggest-input", placeholder, autocomplete: "off" });
    const list = h("ul", { class: "suggest-list", hidden: true });
    let shown = [];
    let active = -1;
    let typed = false; // choose mode: filter only once the user types

    const matches = () => {
      const words = current && !typed ? [] : input.value.toLowerCase().split(/\s+/).filter(Boolean);
      const found = getOptions().filter((o) => words.every((w) => o.text.toLowerCase().includes(w)));
      if (current && /^\d+$/.test(words[0] || "")) {
        const exact = (o) => o.text.startsWith(`${words[0]}.`);
        return [...found.filter(exact), ...found.filter((o) => !exact(o))];
      }
      return found;
    };
    const highlight = (i) => {
      active = i;
      [...list.children].forEach((li, j) => li.classList.toggle("active", j === i));
      list.children[i]?.scrollIntoView({ block: "nearest" });
    };
    const open = () => {
      const all = matches();
      shown = all.slice(0, MAX);
      const typed = input.value.trim();
      list.replaceChildren(...[
        ...shown.map((o, i) => h("li", {
          onmousedown: (e) => { e.preventDefault(); pick(o.text, o); },
          onmousemove: () => highlight(i),
        }, o.text, o.note ? h("span", { class: "suggest-note" }, o.note) : null)),
        all.length > MAX ? h("li", { class: "suggest-more" }, `${all.length - MAX} more: keep typing to narrow down`) : null,
        !all.length ? h("li", { class: "suggest-more" }, input.value.trim() && !current ? `${emptyText}. Press Enter to add what you typed.` : emptyText) : null,
      ].filter(Boolean)); // replaceChildren would print null as text
      list.hidden = false;
      active = -1;
      if (current && typed && shown.length) highlight(0); // Enter takes the top match
    };
    const close = () => { list.hidden = true; active = -1; };
    function pick(text, option) {
      if (!text.trim()) return;
      onPick(text.trim(), option);
      close();
      if (current) input.blur(); // done choosing; blur shows the choice (and drops a phone keyboard)
      else input.value = "";
    }

    // Choose mode: on focus the choice moves to the placeholder, so typing
    // starts a fresh search (selecting the text instead is undone by the
    // click's mouseup); leaving without a pick puts it back.
    input.addEventListener("focus", () => {
      typed = false;
      if (current) {
        input.placeholder = current() || placeholder;
        input.value = "";
      }
      open();
    });
    input.addEventListener("input", () => { typed = true; open(); });
    input.addEventListener("blur", () => {
      close();
      if (current) {
        input.value = current();
        input.placeholder = placeholder;
      }
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (list.hidden) open();
        const n = shown.length;
        if (n) highlight(e.key === "ArrowDown" ? (active + 1) % n : (active - 1 + n) % n);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (active >= 0) pick(shown[active].text, shown[active]);
        else if (!current) pick(input.value);
      } else if (e.key === "Escape") {
        close();
      }
    });
    return h("div", { class: "suggest" }, input, list);
  }

  function removeButton() {
    return h("button", {
      type: "button",
      class: "remove",
      title: "Remove",
      onclick: (e) => {
        const row = e.target.closest(".row-card, .temp-row, .comment-row");
        if (editing?.el === row) closeEditor();
        const item = row.matches(".row-card") ? $("[data-f=item]", row).value : "";
        row.remove();
        if (item) releaseItem(item);
        sync();
      },
    }, "×");
  }

  function addTemp(t = {}) {
    $("#temps").append(
      h(
        "div",
        { class: "temp-row" },
        h("input", { placeholder: "Item", list: `dl-${listName("tempItem")}`, "data-f": "item", value: t.item || "" }),
        h("input", { placeholder: "Location", list: `dl-${listName("tempLocation")}`, "data-f": "location", value: t.location || "" }),
        h("input", { placeholder: "°F", list: `dl-${listName("tempValue")}`, "data-f": "temp", value: t.temp || "" }),
        removeButton()
      )
    );
  }

  function addComment(text = "") {
    const ta = h("textarea", { rows: Math.min(6, Math.max(1, Math.ceil(text.length / 70))), "data-f": "text" });
    ta.value = text;
    $("#comments").append(h("div", { class: "comment-row" }, ta, removeButton()));
  }

  const violationKey = (num) => `${state.template}:${num}`;

  function addViolation(v = {}) {
    const id = ++uid;
    const mc = isMontco();
    const card = h(
      "div",
      { class: "row-card", "data-id": id },
      removeButton(),
      h(
        "div",
        { class: "grid" },
        // The hidden select holds the item; the box above it searches items.
        h("div", { class: "field wide item-pick" }, h("span", {}, "Item"),
          suggestBox({
            placeholder: "Type a number or words, e.g. 12 or cold holding",
            emptyText: "No items match",
            getOptions: () => templateItems(state.template).map(([n, text]) => ({ text: `${n}. ${text}`, value: String(n) })),
            current: () => itemLabel($("[data-f=item]", card).value),
            onPick: (text, o) => {
              const sel = $("[data-f=item]", card);
              if (sel.value === o.value) return;
              sel.value = o.value;
              sel.dispatchEvent(new Event("change", { bubbles: true }));
            },
          }),
          h("select", { "data-f": "item", hidden: true, onchange: (e) => onViolationItem(e.target.closest(".row-card")) })),
        h("label", { class: "field" }, h("span", {}, "Violation of code"), h("input", { "data-f": "code", list: `dl-vcode-${id}`, value: v.code || "", oninput: (e) => onViolationCode(e.target.closest(".row-card")) })),
        mc
          ? h("label", { class: "field" }, h("span", {}, "Code title"), h("input", { "data-f": "codeTitle", value: v.codeTitle || "" }))
          : h("label", { class: "field" }, h("span", {}, "Correct by (blank if corrected)"), h("input", { type: "date", "data-f": "correctBy", value: mdyToIso(v.correctBy) })),
        h("label", { class: "field wide" }, h("span", {}, "Past comments: type to search, pick one to add it to the comment below"),
          suggestBox({
            placeholder: "e.g. cold holding, hand sink, discarded…",
            emptyText: "No past comments match",
            getOptions: () => violationCommentOptions(card),
            onPick: (text) => appendViolationComment(card, text),
          })),
        h("label", { class: "field wide" }, h("span", {}, "Comment"), h("textarea", { "data-f": "comment", rows: 3 })),
        mc ? null : h("label", { class: "field" }, h("span", {}, ""), h("span", {}, h("input", { type: "checkbox", "data-f": "repeat", checked: !!v.repeat, onchange: (e) => onViolationItem(e.target.closest(".row-card")) }), " Repeat violation"))
      ),
      h("datalist", { id: `dl-vcode-${id}` })
    );
    $("[data-f=comment]", card).value = v.comment || "";
    card.dataset.autoTitle = v.codeTitle && v.codeTitle === OPTS.codeTitles[v.code] ? "1" : "";
    $("#violations").append(card);
    refreshViolationItemOptions(card, v.item);
    refreshViolationSuggestions(card);
    card.dataset.prev = $("[data-f=item]", card).value;
    return card;
  }

  function itemLabel(num) {
    const item = num ? templateItems(state.template).find(([n]) => String(n) === String(num)) : null;
    return item ? `${item[0]}. ${item[1]}` : "";
  }

  function refreshViolationItemOptions(card, selected) {
    const sel = $("[data-f=item]", card);
    const current = selected ?? sel.value;
    sel.replaceChildren(
      h("option", { value: "" }, "Choose item…"),
      ...templateItems(state.template).map(([n, text]) =>
        h("option", { value: String(n) }, `${n}. ${text.length > 70 ? text.slice(0, 67) + "…" : text}`)
      )
    );
    if (current != null && current !== "") sel.value = String(current);
    $(".item-pick .suggest-input", card).value = itemLabel(sel.value);
  }

  function refreshViolationSuggestions(card) {
    const num = $("[data-f=item]", card).value;
    const known = OPTS.violationsByItem[violationKey(num)] || { codes: [], comments: [] };
    const allCodes = FIELDS[listName("violationCode")] || [];
    $("datalist", card).replaceChildren(
      ...[...new Set([...known.codes, ...allCodes])].map((c) =>
        h("option", { value: c }, OPTS.codeTitles[c] ? `${c}: ${OPTS.codeTitles[c]}` : null))
    );
  }

  function onViolationItem(card) {
    refreshViolationSuggestions(card);
    const num = $("[data-f=item]", card).value;
    const prev = card.dataset.prev;
    card.dataset.prev = num;
    if (prev && prev !== num) releaseItem(prev);
    if (num) {
      const code = $("[data-f=code]", card);
      const known = OPTS.violationsByItem[violationKey(num)];
      if (!code.value && known?.codes.length) {
        code.value = known.codes[0];
        onViolationCode(card, true);
      }
      markItemOut(num, $("[data-f=repeat]", card)?.checked);
    }
    sync();
  }

  // Montgomery County prints each code's title; fill it in for known codes
  // unless the inspector has typed their own.
  function onViolationCode(card, quiet) {
    const title = $("[data-f=codeTitle]", card);
    if (!title) return;
    const known = OPTS.codeTitles[$("[data-f=code]", card).value.trim()];
    if (!title.value || card.dataset.autoTitle) {
      title.value = known || "";
      card.dataset.autoTitle = known ? "1" : "";
    }
    if (!quiet) sync();
  }

  // An item no violation points at any more goes back to its default status.
  function releaseItem(num) {
    const stillUsed = rowsIn("#violations .row-card").some((card) => $("[data-f=item]", card).value === num);
    const row = rowIn(`#items .item-row[data-item="${num}"]`);
    if (stillUsed || !row) return;
    setItemRow(row, statusParts(defaultItems(state.template)[num]));
  }

  // Past comments for the card's item first, then every other item's
  // (labelled), so a search still finds wording used under another item.
  function violationCommentOptions(card) {
    const num = $("[data-f=item]", card).value;
    const own = (OPTS.violationsByItem[violationKey(num)]?.comments || []).map((text) => ({ text }));
    const seen = new Set(own.map((o) => o.text));
    const others = [];
    for (const [key, v] of Object.entries(OPTS.violationsByItem)) {
      if (!key.startsWith(`${state.template}:`) || key === violationKey(num)) continue;
      for (const text of v.comments) {
        if (seen.has(text)) continue;
        seen.add(text);
        others.push({ text, note: `item ${key.split(":")[1]}` });
      }
    }
    return [...own, ...others];
  }

  function appendViolationComment(card, text) {
    const ta = $("[data-f=comment]", card);
    ta.value = ta.value ? `${ta.value}\n\n${text}` : text;
    sync();
  }

  // ---- state <-> form

  function collect() {
    // Start from the current state so fields of the other layout survive.
    const r = structuredClone(state);
    r.template = $("#template").value;
    const pad = layoutOf(r.template) === "montco";
    const lines = (id) => ($(id)?.value || "").split("\n").map((s) => s.trim()).filter(Boolean);
    r.agency = {
      ...r.agency,
      nameLines: lines("#agency-names"),
      addressLines: lines("#agency-address"),
    };
    if ($("#agency-phone")) r.agency.phone = $("#agency-phone").value.trim();
    if ($("#agency-cont")) r.agency.continuationName = $("#agency-cont").value.trim();
    for (const [key, , opt = {}] of activeFields()) {
      const el = $(`[data-key="${key}"]`);
      const v = opt.type === "checkbox" ? el.checked
        : opt.type === "date" ? isoToMdy(el.value, pad)
        : opt.type === "time" ? t24ToAmpm(el.value, pad)
        : el.value.trim();
      setPath(r, key, v);
    }
    r.items = {};
    for (const row of rowsIn("#items .item-row")) {
      r.items[row.dataset.item] = joinStatus({
        base: $("[data-part=base]", row).value,
        c: $("[data-part=c]", row).checked,
        r: $("[data-part=r]", row).checked,
      });
    }
    r.temps = rowsIn("#temps .temp-row")
      .map((row) => ({
        item: $("[data-f=item]", row).value.trim(),
        location: $("[data-f=location]", row).value.trim(),
        temp: $("[data-f=temp]", row).value.trim().replace(/°F?$/, ""),
      }))
      .filter((t) => t.item || t.location || t.temp);
    r.violations = rowsIn("#violations .row-card").map((card) => ({
      item: $("[data-f=item]", card).value ? +$("[data-f=item]", card).value : null,
      code: $("[data-f=code]", card).value.trim(),
      codeTitle: $("[data-f=codeTitle]", card)?.value.trim() || "",
      comment: $("[data-f=comment]", card).value.trim(),
      correctBy: isoToMdy($("[data-f=correctBy]", card)?.value || "", pad),
      repeat: $("[data-f=repeat]", card)?.checked ? "Repeat Violation" : "",
    }));
    r.comments = rowsIn("#comments .comment-row").map((row) => $("[data-f=text]", row).value.trim()).filter(Boolean);
    return r;
  }

  function fill(r) {
    // The form is rebuilt: put back what the edit dialog holds, and open the
    // rebuilt copy (picking an agency preset in the dialog lands here).
    const reopen = editing?.what;
    closeEditor();
    const base = blankReport(TEMPLATES[r.template] ? r.template : DEFAULT_TEMPLATE);
    state = { ...base, ...r, agency: { ...base.agency, ...(r.agency || {}) }, sanitizer: { ...base.sanitizer, ...(r.sanitizer || {}) } };
    if (!TEMPLATES[state.template]) state.template = DEFAULT_TEMPLATE;
    state.items = Object.assign(defaultItems(state.template), r.items || {});
    state.temps = state.temps || [];
    state.violations = state.violations || [];
    state.comments = state.comments || [];

    buildForm(layoutOf(state.template));

    $("#template").value = state.template;
    $("#agency-names").value = state.agency.nameLines.join("\n");
    $("#agency-address").value = state.agency.addressLines.join("\n");
    if ($("#agency-phone")) $("#agency-phone").value = state.agency.phone || "";
    if ($("#agency-cont")) $("#agency-cont").value = state.agency.continuationName || "";
    matchAgencyPreset(state.agency);

    for (const [key, , opt = {}] of activeFields()) {
      const el = $(`[data-key="${key}"]`);
      const v = getPath(state, key);
      if (opt.type === "checkbox") el.checked = !!v;
      else el.value = opt.type === "date" ? mdyToIso(v) : opt.type === "time" ? ampmTo24(v) : v ?? "";
    }
    buildItems(state.template, state.items);
    state.temps.forEach(addTemp);
    state.violations.forEach((v) => addViolation(v));
    state.comments.forEach(addComment);
    sync();
    if (reopen) openEditor(reopen);
  }

  function updatePlaceholders(r) {
    const c = computed(r);
    for (const [key, , opt = {}] of activeFields()) {
      const el = $(`[data-key="${key}"]`);
      if (opt.auto) el.placeholder = `auto: ${c[key]}`;
      if (key === "printedAt") el.placeholder = nowStamp();
      if (["visitDate", "picSigDate", "inspectorSigDate"].includes(key)) el.title = "Blank = same as inspection date";
    }
  }

  // ------------------------------------------------------------ render (PDA layout)

  function resolved(r) {
    const c = computed(r);
    const out = { ...r };
    for (const k of ["riskFactors", "repeatRiskFactors", "overallCompliance", "totalViolations", "riskViolations"]) {
      out[k] = r[k] || c[k];
    }
    for (const k of ["visitDate", "picSigDate", "inspectorSigDate"]) out[k] = r[k] || r.inspDate;
    out.printedAt = r.printedAt || nowStamp();
    return out;
  }

  function renderHeader(r) {
    const a = r.agency;
    const single = a.nameLines.length <= 1;
    const names = a.nameLines.map((l, i) => `<div class="${i === 0 ? "first" : ""}">${esc(l)}</div>`).join("");
    const addr = [...a.addressLines, a.phone].filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join("");
    const agency = single
      ? `<div class="r-agency single"><div class="names">${names}</div><div class="addr">${addr}</div></div>`
      : `<div class="r-agency"><div></div><div class="names">${names}</div><div class="addr">${addr}</div></div>`;
    return `${agency}
      <div class="r-title">Retail Food Facility Inspection Report <span class="final">- Final</span></div>
      <div class="r-facility">
        <div>
          <b>Facility:</b> ${esc(r.facility)} <b>Facility ID</b>: ${esc(r.facilityId)}<br>
          <b>Owner:</b> ${esc(r.owner)}<br>
          <b>Address:</b> ${esc(r.address)}<br>
          <b>City/State:</b> ${esc(r.cityState)}<br>
          <b>Zip:</b> ${esc(r.zip)} <b>County:</b> ${esc(r.county)} &nbsp;<b>Region:</b> ${esc(r.region)}<br>
          <b>Phone:</b> ${esc(r.phone)}
        </div>
        <div>
          <b>Insp. ID:</b> ${esc(r.inspId)}<br>
          <b>Insp. Date:</b> ${esc(r.inspDate)}<br>
          <b>Insp. Reason:</b> ${esc(r.inspReason)}<br>
          <b>No. of Risk Factors:</b> ${esc(r.riskFactors)}<br>
          <b>No. of Repeat Risk Factors:</b> ${esc(r.repeatRiskFactors)}<br>
          <b>Overall Compliance:</b> ${esc(r.overallCompliance)}
        </div>
      </div>`;
  }

  function renderColumn(groups, items) {
    let rows = "";
    for (const [title, list] of groups) {
      if (title) rows += `<tr class="sec"><td colspan="2">${esc(title)}</td><td class="st"></td></tr>`;
      for (const [num, text] of list) {
        const st = items[num] || "";
        rows += `<tr class="item${st.startsWith("Out") ? " out" : ""}"><td class="num">${num}.</td><td>${esc(text)}</td><td class="st">${esc(st)}</td></tr>`;
      }
    }
    return `<div><table class="r-items">${rows}</table></div>`;
  }

  function renderPage1(r, wm) {
    const tpl = TEMPLATES[r.template];
    let bands = "";
    tpl.blocks.forEach((b, i) => {
      const sub = (b.subtitle || []).map((s) => `<div class="sub">${esc(s)}</div>`).join("");
      bands += `<div class="r-head${i ? " r-band-head" : ""}">${esc(b.title)}${sub}</div>`;
      if (b.legend) {
        bands += `<div class="r-legend">IN = In Compliance, OUT = Out of Compliance, N/O = Not Observed, N/A = Not Applicable, C = Corrected On Site, R = Repeat Violation</div>`;
      }
      bands += `<div class="r-cols">${renderColumn(b.left, r.items)}${renderColumn(b.right, r.items)}</div>`;
    });
    const sig = (s) => `<span class="${s && !s.startsWith("(") ? "sig" : ""}">${esc(s)}</span>`;
    const signoff = `<table class="r-signoff">
      <tr><th>Visit Date</th><th>Person In Charge</th><th>Person In Charge<br>Signature</th><th>Sig. Date</th><th>Food Inspector</th><th>Sanitarian Signature</th><th>Sig. Date</th><th>Time In</th><th>Time Out</th></tr>
      <tr><td>${esc(r.visitDate)}</td><td>${esc(r.personInCharge)}</td><td>${sig(r.personInChargeSignature)}</td><td>${esc(r.picSigDate)}</td><td>${esc(r.inspector)}</td><td>${sig(r.inspectorSignature)}</td><td>${esc(r.inspectorSigDate)}</td><td>${esc(r.timeIn)}</td><td>${esc(r.timeOut)}</td></tr>
    </table>`;
    return `<div class="page">${wm}${renderHeader(r)}
      <div class="r-box">${bands}${signoff}</div>
      ${footer(r)}
    </div>`;
  }

  const footer = (r) =>
    `<div class="r-foot"><span>${esc(r.printedAt)}</span><span>Page <span class="r-pnum"></span> of <span class="r-ptotal"></span></span></div>`;

  // Everything after page 1, as sections of rows (see paginate).
  function pdaSections(r) {
    const sections = [];
    if (r.temps.length) {
      const cells = [...r.temps];
      while (cells.length % 3) cells.push(null);
      const rows = [];
      for (let i = 0; i < cells.length; i += 3) {
        rows.push("<tr>" + cells.slice(i, i + 3).map((t, j) => {
          const g = j ? ' class="group-start"' : "";
          if (!t) return `<td${g}></td><td></td><td class="temp"></td>`;
          const temp = /\d/.test(t.temp) ? `${esc(t.temp)}°F` : esc(t.temp);
          return `<td${g}>${esc(t.item)}</td><td>${esc(t.location)}</td><td class="temp">${temp}</td>`;
        }).join("") + "</tr>");
      }
      const head = [0, 1, 2].map((j) => `<th${j ? ' class="group-start"' : ""}>Item</th><th>Location</th><th>Temp</th>`).join("");
      sections.push({
        box: `<div class="r-box"><div class="r-head">TEMPERATURE OBSERVATIONS</div>
          <table class="r-grid"><thead><tr>${head}</tr></thead><tbody></tbody></table></div>`,
        target: "tbody",
        rows,
      });
    }
    if (r.violations.length) {
      const rows = r.violations.map((v) => {
        const comment = v.comment.split(/\n\s*\n/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
        return `<tr><td class="c-item">${v.item ? `${v.item}.` : ""}</td><td class="c-code">${esc(v.code)}</td><td class="comment">${comment}</td><td class="c-date">${esc(v.correctBy)}</td><td class="c-rep">${esc(v.repeat)}</td></tr>`;
      });
      sections.push({
        box: `<div class="r-box"><div class="r-head">OBSERVATIONS AND CORRECTIVE ACTIONS
            <div class="sub">Violations cited in this report must be corrected within the timeframes below</div></div>
          <table class="r-grid r-viol"><thead>
            <tr><th class="c-item">Item<br>Number</th><th class="c-code">Violation of<br>Code</th><th>Comment</th><th class="c-date">Correct By Date</th><th class="c-rep">Repeat Violation</th></tr>
          </thead><tbody></tbody></table></div>`,
        target: "tbody",
        rows,
      });
    }
    if (r.comments.length) {
      sections.push({
        box: `<div class="r-box"><div class="r-head">PUBLISHED COMMENTS</div><div class="r-comments"></div></div>`,
        target: ".r-comments",
        rows: r.comments.map((c) => `<p>${esc(c)}</p>`),
      });
    }
    return sections;
  }

  // ------------------------------------------------------------ pagination

  function fragment(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  const rowEl = (html) => fragment(`<table><tbody>${html}</tbody></table>`).querySelector("tr");

  const overflows = (body) => body.scrollHeight > body.clientHeight + 1;

  // Lay sections out into as many Letter pages as they need, measuring as we
  // go. Each section's box (title, column headings) is repeated at the top of
  // every page it continues onto; rows are never split across pages.
  // newPageHtml() returns a page containing an empty .r-body.
  function paginate(pages, sections, newPageHtml) {
    let body = null;
    const newPage = () => {
      const page = fragment(newPageHtml(pages.children.length + 1));
      pages.append(page);
      body = $(".r-body", page);
    };

    for (const section of sections) {
      let target = null;
      const openBox = () => {
        const box = fragment(section.box);
        box.dataset.box = "1";
        body.append(box);
        target = box.matches(section.target) ? box : $(section.target, box);
      };
      for (const html of section.rows) {
        if (!body) newPage();
        if (!target) openBox();
        const row = target.tagName === "TBODY" ? rowEl(html) : fragment(html);
        target.append(row);
        if (!overflows(body)) continue;

        // A row alone on an otherwise empty page cannot go anywhere better.
        const aloneOnPage = target.children.length === 1 && body.children.length === 1;
        if (aloneOnPage) continue;

        row.remove();
        if (!target.children.length) target.closest("[data-box]").remove(); // no orphan headings
        newPage();
        openBox();
        target.append(row);
      }
    }
  }

  // True while the browser prints: render only what belongs on paper.
  let printing = false;

  function render(r) {
    const rr = resolved(r);
    const tpl = TEMPLATES[rr.template];
    const wm = rr.watermark ? `<div class="r-watermark">${esc(rr.watermark)}</div>` : "";
    const pages = h("div", { class: "pages" });
    const old = $("#preview .pages");
    if (old) old.replaceWith(pages);
    else $("#preview").prepend(pages);

    if (tpl.layout === "montco") {
      const M = window.MontcoRender;
      pages.append(fragment(M.page1(rr, tpl, wm)));
      paginate(pages, M.sections(rr, tpl, { showEmpty: !printing }), (n) => M.continuationPage(rr, tpl, wm, n));
    } else {
      pages.append(fragment(renderPage1(rr, wm)));
      paginate(pages, pdaSections(rr), () =>
        `<div class="page">${wm}${renderHeader(rr)}<div class="r-body"></div>${footer(rr)}</div>`);
    }

    const all = $$(".page", pages);
    all.forEach((page, i) => {
      for (const el of $$(".r-pnum", page)) el.textContent = i + 1;
      for (const el of $$(".r-ptotal", page)) el.textContent = all.length;
    });
  }

  // ------------------------------------------------------------ wiring

  function sync() {
    state = collect();
    for (const row of rowsIn("#items .item-row")) row.classList.toggle("is-out", $("[data-part=base]", row).value === "Out");
    updatePlaceholders(state);
    // Re-rendering briefly shortens the page while pagination measures it,
    // which would scroll the preview back up; put the scroll back.
    const preview = $("#preview");
    const [px, py, wy] = [preview.scrollLeft, preview.scrollTop, window.scrollY];
    render(state);
    preview.scrollLeft = px;
    preview.scrollTop = py;
    if (window.scrollY !== wy) window.scrollTo(window.scrollX, wy);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full or disabled */ }
  }

  // ------------------------------------------------------------ edit dialog

  // Tapping part of the preview opens the form field(s) behind it in a
  // dialog. The form's own elements are moved into the dialog, so suggestion
  // boxes, date pickers and violation handling all work as in the form; a
  // hidden stand-in keeps their place (and order) until the dialog closes.
  // `what` is the preview's data-edit value (see montco-render.js).
  let editing = null; // { what, el, stand }

  function editTarget(what) {
    const i = what.indexOf(":");
    const [kind, arg] = i < 0 ? [what, ""] : [what.slice(0, i), what.slice(i + 1)];
    const filled = (row) => $$("input, textarea", row).some((el) => el.value.trim());
    switch (kind) {
      case "field": return $(`[data-key="${arg}"]`)?.closest(".field");
      case "agency": return $("#agency-names")?.closest("fieldset");
      case "sanitizer": return $('[data-key="sanitizer.heat"]')?.closest("fieldset");
      case "section": return $(`#${arg}`)?.closest("fieldset");
      case "item": return rowIn(`#items .item-row[data-item="${arg}"]`);
      case "violation": return rowsIn("#violations .row-card")[+arg];
      // Blank temperature rows and comments are left off the report, so count
      // only filled ones, as collect() does.
      case "temp": return rowsIn("#temps .temp-row").filter(filled)[+arg];
      case "comment": return rowsIn("#comments .comment-row").filter(filled)[+arg];
    }
    return null;
  }

  function editTitle(what, el) {
    const kind = what.split(":")[0];
    if (kind === "field") return $(":scope > span", el)?.textContent || "Edit";
    if (kind === "item") return `Item ${what.split(":")[1]}`;
    if (el.matches("fieldset")) return $("legend", el)?.textContent || "Edit";
    return { violation: "Violation", temp: "Temperature", comment: "Inspection comment" }[kind] || "Edit";
  }

  // el: open this element rather than looking `what` up (a new, still blank
  // row). dropIfEmpty: closing with nothing filled in removes it again.
  function openEditor(what, el = editTarget(what), { dropIfEmpty = false } = {}) {
    closeEditor();
    if (!el) return;
    const stand = el.cloneNode(false); // same tag, class and data-* so the form's queries still find it
    stand.removeAttribute("id");
    stand.dataset.stand = "";
    stand._moved = el;
    el.replaceWith(stand);
    $("#editor-title").textContent = editTitle(what, el);
    $("#editor-body").replaceChildren(el);
    $("#editor").hidden = false;
    document.body.classList.add("editor-open");
    editing = { what, el, stand, dropIfEmpty };
    // A single field: straight into typing. Bigger blocks: let them look first.
    if (what.startsWith("field:")) $("input, textarea, select", el)?.focus();
  }

  function closeEditor() {
    if (!editing) return;
    const { el, stand, dropIfEmpty } = editing;
    editing = null;
    const blank = dropIfEmpty && !$$("input:not([type=checkbox]), textarea, select", el).some((f) => f.value.trim());
    if (el.parentNode === $("#editor-body") && !blank) stand.replaceWith(el);
    else { el.remove(); stand.remove(); } // removed in the dialog, or added and left blank
    $("#editor").hidden = true;
    document.body.classList.remove("editor-open");
    if (blank) sync();
  }

  // "+ Add" in the preview: a new violation or temperature opens on its own;
  // comments open the comments section, with its search of past comments.
  function addFromPreview(kind) {
    if (kind === "violation") {
      const card = addViolation();
      sync();
      openEditor(`violation:${rowsIn("#violations .row-card").length - 1}`, card, { dropIfEmpty: true });
      $(".item-pick .suggest-input", card).focus();
    } else if (kind === "temp") {
      addTemp();
      const row = $("#temps").lastElementChild;
      openEditor("temp:new", row, { dropIfEmpty: true });
      $("input", row).focus();
    } else if (kind === "comment") {
      openEditor("section:comments");
      $("#editor-body .suggest-input")?.focus();
    }
  }

  // ------------------------------------------------------------ zoom, pan, pinch

  // Desktop: the preview pane scrolls and the Zoom box scales the pages.
  // Phones (app.css, max-width 800px): the pages sit in a fixed viewport and
  // are moved by dragging and scaled by pinching or the Zoom box.
  const ZOOM_KEY = "inspection-report-zoom";
  const ZOOM_MIN = 0.25, ZOOM_MAX = 3;
  const phone = window.matchMedia("(max-width: 800px)");
  const view = { x: 0, y: 0, z: 1 };

  function applyView() {
    const preview = $("#preview");
    preview.style.setProperty("--px", `${view.x}px`);
    preview.style.setProperty("--py", `${view.y}px`);
    document.documentElement.style.setProperty("--zoom", view.z);
    const sel = $("#zoom");
    const custom = $("#zoom-custom");
    const listed = [...sel.options].find((o) => o !== custom && Math.abs(+o.value - view.z) < 0.001);
    custom.hidden = !!listed;
    if (listed) sel.value = listed.value;
    else {
      custom.value = String(view.z);
      custom.textContent = `${Math.round(view.z * 100)}%`;
      sel.value = custom.value;
    }
  }

  // Keep at least part of the report on screen.
  function clampView() {
    const preview = $("#preview");
    const pages = $("#preview .pages");
    if (!pages) return;
    const vw = preview.clientWidth, vh = preview.clientHeight;
    const w = pages.offsetWidth * view.z, hgt = pages.offsetHeight * view.z;
    const slack = 60;
    view.x = Math.min(Math.max(view.x, Math.min(0, vw - w) - slack), Math.max(0, vw - w) + slack);
    view.y = Math.min(Math.max(view.y, Math.min(0, vh - hgt) - slack), Math.max(0, vh - hgt) + slack);
  }

  // Zoom to z keeping the point (cx, cy) of the preview pane where it is.
  function zoomAt(z, cx, cy) {
    z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    view.x = cx - ((cx - view.x) * z) / view.z;
    view.y = cy - ((cy - view.y) * z) / view.z;
    view.z = z;
    clampView();
    applyView();
  }

  function saveZoom() {
    try { localStorage.setItem(ZOOM_KEY, String(view.z)); } catch { /* storage disabled */ }
  }

  function initPanZoom() {
    const preview = $("#preview");
    try {
      const z = +localStorage.getItem(ZOOM_KEY);
      if (z >= ZOOM_MIN && z <= ZOOM_MAX) view.z = z;
    } catch { /* storage disabled */ }
    applyView();

    $("#zoom").addEventListener("change", (e) => {
      const z = +e.target.value;
      if (!z) return;
      if (phone.matches) zoomAt(z, preview.clientWidth / 2, 0);
      else { view.z = z; applyView(); }
      saveZoom();
    });

    $("#btn-fit").addEventListener("click", () => {
      const pages = $("#preview .pages");
      if (!pages) return;
      view.z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, preview.clientWidth / pages.offsetWidth));
      view.x = 0;
      view.y = 0;
      applyView();
      saveZoom();
    });

    // Pointers are followed on window, not captured: capturing would retarget
    // the tap's click to the pane and break tapping fields.
    const pointers = new Map();
    let start = null; // gesture start: view, pointer positions
    let moved = false;

    const local = (p) => {
      const r = preview.getBoundingClientRect();
      return { x: p.x - r.left, y: p.y - r.top };
    };
    const restart = () => {
      const pts = [...pointers.values()].map(local);
      start = { view: { ...view }, pts };
    };

    preview.addEventListener("pointerdown", (e) => {
      if (!pointers.size) moved = false; // a new touch: whatever came before is done
      if (!phone.matches || e.target.closest("button")) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      restart();
    });
    window.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...pointers.values()].map(local);
      if (pts.length === 1 && start.pts.length === 1) {
        const dx = pts[0].x - start.pts[0].x, dy = pts[0].y - start.pts[0].y;
        if (!moved && Math.hypot(dx, dy) < 8) return; // still a tap
        moved = true;
        view.x = start.view.x + dx;
        view.y = start.view.y + dy;
        clampView();
        applyView();
      } else if (pts.length >= 2 && start.pts.length >= 2) {
        moved = true;
        const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const m0 = mid(start.pts[0], start.pts[1]), m = mid(pts[0], pts[1]);
        const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, start.view.z * dist(pts[0], pts[1]) / dist(start.pts[0], start.pts[1])));
        // The report point that was under the fingers' midpoint stays under it.
        view.z = z;
        view.x = m.x - ((m0.x - start.view.x) * z) / start.view.z;
        view.y = m.y - ((m0.y - start.view.y) * z) / start.view.z;
        clampView();
        applyView();
      }
    });
    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) restart(); // pinch down to one finger: carry on dragging
      else if (moved) saveZoom();
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    // A drag or pinch is not a tap on whatever it ended over.
    preview.addEventListener("click", (e) => {
      if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; }
    }, true);
    // Mouse wheel and trackpad in the phone layout (a narrow desktop window):
    // scroll pans; a trackpad pinch (sent as Ctrl + wheel) or Ctrl/Cmd + wheel zooms.
    preview.addEventListener("wheel", (e) => {
      if (!phone.matches) return; // desktop layout: the pane scrolls natively
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? preview.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        const at = local({ x: e.clientX, y: e.clientY });
        zoomAt(view.z * Math.exp((-e.deltaY * unit) / 300), at.x, at.y);
      } else {
        view.x -= e.deltaX * unit;
        view.y -= e.deltaY * unit;
        clampView();
        applyView();
      }
      clearTimeout(wheelSave);
      wheelSave = setTimeout(saveZoom, 300);
    }, { passive: false });
    let wheelSave = 0;

    // The phone pane only moves by view.x / view.y. The browser can still
    // scroll it natively (find-in-page, scrollIntoView), which would shift
    // the report and the floating buttons out of place, so undo that.
    preview.addEventListener("scroll", () => {
      if (phone.matches && (preview.scrollTop || preview.scrollLeft)) preview.scrollTo(0, 0);
    });

    // iOS Safari's own page pinch-zoom.
    preview.addEventListener("gesturestart", (e) => e.preventDefault());

    // Moving between phone and desktop widths (rotating a tablet, resizing).
    phone.addEventListener("change", () => {
      view.x = 0;
      view.y = 0;
      applyView();
    });
  }

  // A one-time welcome on the first visit; dismissing it is remembered.
  function initWelcome() {
    const KEY = "inspection-report-welcomed";
    try { if (localStorage.getItem(KEY)) return; } catch { /* storage disabled: show it each visit */ }
    const dlg = $("#welcome");
    const close = () => {
      dlg.hidden = true;
      document.body.classList.remove("editor-open");
      try { localStorage.setItem(KEY, "1"); } catch { /* storage disabled */ }
    };
    $("#welcome-ok").addEventListener("click", close);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !dlg.hidden) close(); });
    dlg.hidden = false;
    document.body.classList.add("editor-open");
    $("#welcome-ok").focus();
  }

  function download(name, text) {
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function init() {
    buildDatalists();
    // The layout and agency dropdowns rebuild the form in their own change
    // handlers; an early sync on their "input" event would record the new
    // choice first and leave those handlers nothing to compare against.
    const onInput = (e) => {
      if (!e.target.matches("#template, #agency-preset, .suggest-input")) sync();
      // Typing in the agency fields: show "Custom…" unless the text still
      // matches a preset. Only these fields, or picking a preset would undo itself.
      if (e.target.matches("#agency-names, #agency-address, #agency-cont, #agency-phone")) matchAgencyPreset(state.agency);
    };
    // The edit dialog holds form elements while open, so it listens the same way.
    for (const host of [form, $("#editor")]) {
      host.addEventListener("input", onInput);
      host.addEventListener("change", sync);
    }
    $("#editor-done").addEventListener("click", closeEditor);
    $("#editor").addEventListener("click", (e) => { if (e.target.id === "editor") closeEditor(); });
    document.addEventListener("keydown", (e) => {
      // Escape in a suggestion box closes its list, not the dialog.
      if (e.key === "Escape" && editing && !e.target.matches(".suggest-input")) closeEditor();
    });

    // Tapping the preview edits the item it shows: a status word circles that
    // status (tapping the circled one again clears it, where the form allows
    // blank), and the COS / R cells toggle their X.
    const addMenu = $("#add-menu");
    const showAddMenu = (on) => {
      addMenu.hidden = !on;
      $("#btn-add").setAttribute("aria-expanded", String(on));
    };
    $("#btn-add").addEventListener("click", (e) => {
      e.stopPropagation();
      showAddMenu(addMenu.hidden);
    });
    document.addEventListener("click", (e) => {
      if (!addMenu.hidden && !e.target.closest("#add-menu")) showAddMenu(false);
    });

    $("#preview").addEventListener("click", (e) => {
      const adder = e.target.closest("[data-add]");
      if (adder) {
        showAddMenu(false);
        addFromPreview(adder.dataset.add);
        return;
      }
      const cell = e.target.closest("[data-tap]");
      if (!cell) {
        const part = e.target.closest("[data-edit]");
        if (part) openEditor(part.dataset.edit);
        return;
      }
      const num = cell.closest("[data-item]")?.dataset.item;
      const row = num && rowIn(`#items .item-row[data-item="${num}"]`);
      if (!row) return;
      const sel = $("[data-part=base]", row);
      if (cell.dataset.tap === "status") {
        const v = cell.dataset.value;
        sel.value = sel.value === v && [...sel.options].some((o) => o.value === "") ? "" : v;
      } else {
        const box = $(`[data-part=${cell.dataset.tap}]`, row);
        box.checked = !box.checked;
      }
      sync();
    });

    $("#btn-new").addEventListener("click", () => {
      if (confirm("Start a new blank report? The current one will be cleared (save it first if you need it).")) {
        fill(blankReport()); // the default form, since the layout picker is hidden
      }
    });
    $("#btn-save").addEventListener("click", () => {
      const r = collect();
      const slug = (r.facility || "report").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
      download(`inspection-${slug}-${(r.inspDate || "").replace(/\//g, "-")}.json`, JSON.stringify(r, null, 2));
    });
    $("#file-load").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        fill(JSON.parse(await file.text()));
      } catch (err) {
        alert(`Could not read that file: ${err.message}`);
      }
    });
    $("#btn-print").addEventListener("click", () => window.print());
    // The preview shows empty sections to tap; the printout leaves them out.
    // Both the button and the browser's own Print (Ctrl/Cmd+P) land here.
    window.addEventListener("beforeprint", () => { printing = true; render(state); });
    window.addEventListener("afterprint", () => { printing = false; render(state); });
    // Hidden JSON save/load buttons: Ctrl+Shift+Alt+J (Cmd+Shift+Option+J on a
    // Mac) shows or hides them, and the choice is remembered. Plain
    // Ctrl/Cmd+Shift+J is taken by browser consoles, which pages can't override.
    const DEV_KEY = "inspection-report-show-json";
    const setDev = (on) => document.body.classList.toggle("show-dev", on);
    try { setDev(localStorage.getItem(DEV_KEY) === "1"); } catch { /* storage disabled */ }
    document.addEventListener("keydown", (e) => {
      if (e.code !== "KeyJ" || !e.shiftKey || !e.altKey || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const on = !document.body.classList.contains("show-dev");
      setDev(on);
      try { localStorage.setItem(DEV_KEY, on ? "1" : "0"); } catch { /* storage disabled */ }
    });

    // Preview zoom is remembered too, like the report itself.
    initPanZoom();

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch { /* ignore */ }
    fill(saved || blankReport());
    initWelcome();
  }

  init();
})();
