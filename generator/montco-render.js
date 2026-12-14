/* Montgomery County (MCOPH) report layout: page 1 (header grid and the two
 * columns of circled compliance statuses) and the continuation pages
 * (sanitizer / CFSM block, temperatures, observations, inspection comments).
 *
 * app.js owns pagination: this file only builds HTML strings. Page numbers are
 * filled into .r-pnum / .r-ptotal after all pages exist.
 */

window.MontcoRender = (() => {
  "use strict";

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const br = (s) => esc(s).replace(/\n/g, "<br>");
  const pageNo = `Page <span class="mc-u r-pnum"></span> of <span class="mc-u r-ptotal"></span>`;

  function statusParts(s) {
    const parts = String(s ?? "").split(",").map((p) => p.trim());
    return { base: parts[0] || "", c: parts.includes("C"), r: parts.includes("R") };
  }

  // ---- page 1

  function header(r, tpl) {
    const a = r.agency;
    const office = a.addressLines.map(esc).join("<br>");
    const grid = [
      ["Total Violations", r.totalViolations, "Date of Inspection", r.inspDate],
      ["Risk Violations Count", r.riskViolations, "License Number", r.licenseNumber],
      ["Arrival Time", r.timeIn, "Expiration Date", r.licenseExpiration],
      ["Departure Time", r.timeOut, "Facility Closure", r.facilityClosure],
    ];
    const rows = grid.map(([l1, v1, l2, v2], i) => `<tr>
        ${i === 0 ? `<td rowspan="4" class="mc-office">${office}</td>` : ""}
        <th>${l1}</th><td class="mc-v">${esc(v1)}</td><th>${l2}</th><td class="mc-v">${esc(v2)}</td>
      </tr>`).join("");
    return `
      <table class="mc-t mc-head">
        <tr>
          <td colspan="4" class="mc-title"><div class="mc-agency">${esc(a.nameLines.join(" "))}</div><div class="mc-h2">${esc(tpl.text.agencyTitle)}</div></td>
          <td class="mc-pg">${pageNo}</td>
        </tr>
        ${rows}
      </table>
      ${facilityStrip(r)}
      <table class="mc-t mc-fac">
        <tr>
          <td style="width:19.25%"><b>Owner</b><br>${esc(r.owner)}</td>
          <td style="width:19.25%"></td>
          <td style="width:21%"><b>Purpose of Inspection</b><br>${esc(r.inspReason)}</td>
          <td><b>Re-inspection on or after</b><br>${esc(r.reinspectionDate)}</td>
        </tr>
      </table>`;
  }

  function facilityStrip(r) {
    return `<table class="mc-t mc-fac">
        <tr>
          <td style="width:38.5%"><b>Food Facility Name</b><br>${esc(r.facility)}</td>
          <td style="width:42%"><b>Address</b><br>${esc(r.address)}</td>
          <td><b>Municipality</b><br>${esc(r.municipality)}</td>
        </tr>
      </table>`;
  }

  function column(groups, items) {
    let rows = `<tr class="mc-colhead"><td colspan="6">Compliance Status</td><td class="mc-x">COS</td><td class="mc-x">R</td></tr>`;
    for (const [title, list] of groups) {
      if (title) rows += `<tr class="mc-sec"><td colspan="8">${esc(title)}</td></tr>`;
      for (const [num, text, allowed = []] of list) {
        const p = statusParts(items[num]);
        const slots = [...allowed, "", "", "", ""].slice(0, 4).map((s) => {
          const word = s === "In" ? "IN" : s === "Out" ? "OUT" : s;
          if (!word) return `<td class="mc-s"></td>`;
          const circled = s === p.base ? ` mc-c${s === "Out" ? " out" : ""}` : "";
          return `<td class="mc-s"><span class="mc-w${circled}">${esc(word)}</span></td>`;
        }).join("");
        rows += `<tr class="mc-item"><td class="mc-n">${num}</td>${slots}<td class="mc-txt">${esc(text)}</td><td class="mc-x">${p.c ? "X" : ""}</td><td class="mc-x">${p.r ? "X" : ""}</td></tr>`;
      }
    }
    return `<table class="mc-items">${rows}</table>`;
  }

  function page1(r, tpl, wm) {
    const [risk, grp] = tpl.blocks;
    const t = tpl.text;
    return `<div class="page mc">${wm}
      ${header(r, tpl)}
      <div class="mc-band">${esc(risk.title)}</div>
      <table class="mc-t mc-legend">
        <tr><td>${esc(t.statusLegend)}</td><td>${esc(t.markLegend)}</td></tr>
        <tr><td><b>IN</b>=in compliance&nbsp; <b>OUT</b>=not in compliance&nbsp; <b>N/O</b>=not observed&nbsp; <b>N/A</b>=not applicable</td>
            <td><b>COS</b>=corrected on site during inspection&nbsp; <b>R</b>=repeat violation</td></tr>
      </table>
      <div class="mc-cols">
        <div>${column(risk.left, r.items)}</div>
        <div>${column(risk.right, r.items)}<div class="mc-note">${esc(t.riskNote)}</div></div>
      </div>
      <div class="mc-band">${esc(grp.title)}</div>
      <table class="mc-t mc-legend">
        <tr><td colspan="2">${esc(t.grpSubtitle)}</td></tr>
        <tr><td>${esc(t.markLegend)}</td><td><b>COS</b>=corrected on site during inspection&nbsp; <b>R</b>=repeat violation</td></tr>
      </table>
      <div class="mc-cols">
        <div>${column(grp.left, r.items)}</div>
        <div>${column(grp.right, r.items)}</div>
      </div>
      <div class="mc-emergency">${esc(t.emergency)}</div>
    </div>`;
  }

  // ---- continuation pages

  // Page 2 opens with the sanitizer block; pages 3+ carry a facility strip.
  function continuationPage(r, tpl, wm, n = 2) {
    const name = r.agency.continuationName || r.agency.nameLines.join(" ");
    return `<div class="page mc">${wm}
      <table class="mc-t mc-head">
        <tr>
          <td class="mc-title"><div class="mc-agency">${esc(name)}</div><div class="mc-h2">${esc(tpl.text.agencyTitle)}</div></td>
          <td class="mc-pg" style="width:111px">${pageNo}</td>
        </tr>
      </table>
      ${n > 2 ? facilityStrip(r) : ""}
      <div class="r-body"></div>
    </div>`;
  }

  // Sections in the shape app.js paginates: box (repeated on each page the
  // section reaches), target selector inside it, and row HTML strings.
  function sections(r, tpl) {
    const s = r.sanitizer || {};
    const box = (on) => `<span class="mc-box">${on ? "&#10003;" : ""}</span>`;
    const out = [{
      box: `<div></div>`,
      target: "div",
      rows: [`<table class="mc-t mc-san">
        <tr>
          <td style="width:51%"><b>Disinfectant/Sanitizer</b><br>
            ${box(s.heat)} Heat <span class="mc-line" style="width:3.1in">${esc(s.heatTemp)}</span> °F<br>
            ${box(s.chemical)} Chemical <span class="mc-line" style="width:3.1in">${esc(s.chemicalType)}</span></td>
          <td style="width:10%"><b>pH</b><br>${esc(s.ph)}</td>
          <td><br><b>CFSM Name:</b> <span class="mc-line" style="width:2.2in">${esc(s.cfsmName)}</span><br><br>
            <b>CFSM Number:</b> <span class="mc-line" style="width:.9in">${esc(s.cfsmNumber)}</span>&nbsp;
            <b>Exp. Date:</b> <span class="mc-line" style="width:.65in">${esc(s.cfsmExp)}</span></td>
        </tr>
      </table>`],
    }];

    if (r.temps.length) {
      const cells = [...r.temps];
      while (cells.length % 3) cells.push(null);
      const rows = [];
      for (let i = 0; i < cells.length; i += 3) {
        rows.push("<tr>" + cells.slice(i, i + 3).map((t) => {
          if (!t) return "<td></td><td></td>";
          const label = t.item || t.location ? `${t.item}/${t.location}` : "";
          const temp = /\d/.test(t.temp) ? `${t.temp}°F` : t.temp;
          return `<td>${esc(label)}</td><td>${esc(temp)}</td>`;
        }).join("") + "</tr>");
      }
      out.push({
        box: `<div><div class="mc-band">TEMPERATURE OBSERVATIONS</div>
          <table class="mc-t mc-temps"><thead><tr>${'<th class="mc-tl">Item/Location</th><th>Temp</th>'.repeat(3)}</tr></thead><tbody></tbody></table></div>`,
        target: "tbody",
        rows,
      });
    }

    if (r.violations.length || r.comments.length) {
      const rows = r.violations.map((v) => {
        const head = v.code ? `${esc(v.code)}${v.codeTitle ? `: ${esc(v.codeTitle)}` : ""}<br>` : "";
        return `<tr><td class="mc-num">${v.item ?? ""}</td><td>${head}${br(v.comment)}</td></tr>`;
      });
      if (r.comments.length) {
        rows.push(`<tr><td class="mc-num">Inspection Comments</td><td>${r.comments.map((c) => `<p>${br(c)}</p>`).join("")}</td></tr>`);
      }
      out.push({
        box: `<div><div class="mc-band">OBSERVATIONS AND CORRECTIVE ACTIONS</div>
          <table class="mc-t mc-obs"><thead><tr><th class="mc-num">Item<br>Number</th>
            <th>${esc(tpl.text.observationsNotice)}<br>${esc(tpl.text.emergency)}</th></tr></thead><tbody></tbody></table></div>`,
        target: "tbody",
        rows,
      });
    }
    return out;
  }

  return { page1, continuationPage, sections };
})();
