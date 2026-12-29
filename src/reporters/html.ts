import type { ScanReport } from "../types.js";

/**
 * Generates a zero-dependency, self-contained HTML report for Design System
 * Agent-Readiness audits. Works offline and in CI artifacts.
 */
export function generateHtmlReport(report: ScanReport): string {
  const score = report.score.total;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);
  const accent =
    score >= 85 ? "#10b981" : score >= 65 ? "#6366f1" : score >= 40 ? "#f59e0b" : "#ef4444";

  const errorsCount = report.issues.filter((i) => i.severity === "error").length;
  const warningsCount = report.issues.filter((i) => i.severity === "warning").length;

  const pillarsHtml = report.score.pillars
    .map((p) => {
      const pct = Math.round((p.score / p.maxScore) * 100);
      const barColor = pct >= 80 ? "#10b981" : pct >= 50 ? "#6366f1" : "#f59e0b";
      const items = [
        ...p.highlights.map((h) => `<li class="ok">✓ ${esc(h)}</li>`),
        ...p.gaps.map((g) => `<li class="gap">• ${esc(g)}</li>`),
      ].join("");

      return `
        <article class="card pillar-card">
          <div class="pillar-head">
            <h3>${esc(p.label)}</h3>
            <span class="pillar-score">${p.score}<span>/${p.maxScore}</span></span>
          </div>
          <div class="bar-track" role="progressbar" aria-valuenow="${p.score}" aria-valuemin="0" aria-valuemax="${p.maxScore}">
            <div class="bar-fill" style="width:${pct}%;background:${barColor}"></div>
          </div>
          <ul class="pillar-list">${items}</ul>
        </article>`;
    })
    .join("\n");

  const actionsHtml =
    report.score.topActions.length > 0
      ? report.score.topActions
          .map(
            (a, idx) => `
          <div class="action-card">
            <div class="action-rank">#${idx + 1}</div>
            <div class="action-body">
              <div class="action-title">${esc(a.title)}</div>
              <p>${esc(a.rationale)}</p>
            </div>
            <span class="pts-pill">+${a.estimatedPoints} pts</span>
          </div>`
          )
          .join("")
      : `<p class="muted">No high-priority gaps detected — keep maintaining DESIGN.md via CI.</p>`;

  const parityHtml =
    report.platformsDetected.length >= 2
      ? `
      <section class="section">
        <div class="section-head">
          <h2>Multi-platform Parity</h2>
          <span class="muted">${report.platformsDetected.map(esc).join(" · ")}</span>
        </div>
        <div class="table-wrap card">
          <table>
            <thead>
              <tr>
                <th>Component</th>
                ${report.platformsDetected.map((p) => `<th>${esc(p)}</th>`).join("")}
                <th>Variant parity notes</th>
              </tr>
            </thead>
            <tbody>
              ${report.platformParity
                .map(
                  (row) => `
                <tr>
                  <td><code>${esc(row.component)}</code></td>
                  ${report.platformsDetected
                    .map((p) =>
                      row.platforms[p]
                        ? `<td><span class="pill ok">Included</span></td>`
                        : `<td><span class="pill muted">—</span></td>`
                    )
                    .join("")}
                  <td>${row.variantMismatch ? `<span class="warn-text">${esc(row.variantMismatch)}</span>` : `<span class="muted">Aligned</span>`}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>`
      : "";

  const issuesHtml =
    report.issues.length > 0
      ? report.issues
          .map(
            (i) => `
          <div class="issue-row" data-severity="${esc(i.severity)}" data-category="${esc(i.category)}">
            <div class="issue-main">
              <span class="sev sev-${esc(i.severity)}">${esc(i.severity.toUpperCase())}</span>
              <span class="cat-tag">${esc(i.category)}</span>
              ${i.file ? `<code class="loc">${esc(i.file)}${i.line ? `:${i.line}` : ""}</code>` : ""}
              <p class="issue-msg">${esc(i.message)}</p>
              <p class="issue-tip">→ ${esc(i.suggestion)}</p>
            </div>
          </div>`
          )
          .join("")
      : `<div class="empty-ok">✓ Zero drift issues detected. Your Design System is aligned with DESIGN.md.</div>`;

  const componentsHtml = report.components
    .map((comp) => {
      const states = [
        comp.states.disabled ? "disabled" : null,
        comp.states.loading ? "loading" : null,
        comp.states.error ? "error" : null,
        comp.states.focusVisible ? "focus-visible" : null,
        comp.states.ariaOrA11y ? "a11y" : null,
      ].filter((s): s is string => Boolean(s));

      return `
        <article class="card comp-card">
          <div class="comp-head">
            <code>${esc(comp.name)}</code>
            <span class="pill platform">${esc(comp.platform)}</span>
          </div>
          <div class="comp-meta">${esc(comp.file)}</div>
          ${comp.variants.length ? `<div class="comp-row"><span>Variants:</span> ${comp.variants.map((v) => `<code>${esc(v)}</code>`).join(" ")}</div>` : ""}
          ${comp.sizes.length ? `<div class="comp-row"><span>Sizes:</span> ${comp.sizes.map((s) => `<code>${esc(s)}</code>`).join(" ")}</div>` : ""}
          <div class="comp-states">${states.length ? states.map((s) => `<span class="state-chip">${esc(s)}</span>`).join("") : `<span class="muted">No explicit states detected</span>`}</div>
        </article>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Design System Doctor — ${esc(report.designSystemName)}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --subtle: #f1f5f9;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --accent: ${accent};
      --ok-bg: #ecfdf5; --ok-fg: #047857;
      --warn-bg: #fffbeb; --warn-fg: #b45309;
      --err-bg: #fef2f2; --err-fg: #b91c1c;
    }
    [data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --subtle: #1e293b;
      --text: #f8fafc;
      --muted: #94a3b8;
      --border: #1e293b;
      --ok-bg: #052e16; --ok-fg: #6ee7b7;
      --warn-bg: #451a03; --warn-fg: #fcd34d;
      --err-bg: #450a0a; --err-fg: #fca5a5;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 32px 20px 64px; }
    header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
      flex-wrap: wrap; margin-bottom: 28px;
    }
    .eyebrow { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
    h1 { margin: 4px 0 6px; font-size: 28px; letter-spacing: -0.02em; }
    h2 { margin: 0; font-size: 18px; letter-spacing: -0.01em; }
    h3 { margin: 0; font-size: 15px; }
    .muted { color: var(--muted); font-size: 13px; }
    .theme-btn {
      border: 1px solid var(--border); background: var(--surface); color: var(--text);
      padding: 8px 12px; border-radius: 8px; font-size: 13px; cursor: pointer; font-weight: 500;
    }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 20px;
    }
    .hero {
      display: grid; grid-template-columns: 180px 1fr; gap: 28px; align-items: center; margin-bottom: 24px;
    }
    @media (max-width: 680px) { .hero { grid-template-columns: 1fr; text-align: center; } }
    .gauge-wrap { display: flex; justify-content: center; position: relative; }
    .gauge-label {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
    }
    .gauge-num { font-size: 32px; font-weight: 700; line-height: 1; }
    .gauge-max { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .stats-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
    .stat-pill {
      background: var(--subtle); padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 500;
    }
    .pillars-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 28px; }
    @media (max-width: 960px) { .pillars-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 540px) { .pillars-grid { grid-template-columns: 1fr; } }
    .pillar-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; min-height: 44px; margin-bottom: 10px; }
    .pillar-score { font-size: 20px; font-weight: 700; }
    .pillar-score span { font-size: 13px; color: var(--muted); font-weight: 500; }
    .bar-track { height: 8px; background: var(--subtle); border-radius: 999px; overflow: hidden; margin-bottom: 12px; }
    .bar-fill { height: 100%; border-radius: 999px; }
    .pillar-list { margin: 0; padding: 0; list-style: none; font-size: 13px; display: flex; flex-direction: column; gap: 6px; }
    .pillar-list .ok { color: var(--ok-fg); }
    .pillar-list .gap { color: var(--muted); }
    .section { margin-bottom: 28px; }
    .section-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
    .actions-list { display: flex; flex-direction: column; gap: 10px; }
    .action-card {
      display: flex; align-items: center; gap: 14px; background: var(--surface);
      border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px;
    }
    .action-rank {
      width: 28px; height: 28px; border-radius: 8px; background: var(--subtle);
      display: grid; place-items: center; font-weight: 700; font-size: 13px; flex-shrink: 0;
    }
    .action-body { flex: 1; }
    .action-title { font-weight: 600; font-size: 14px; }
    .action-body p { margin: 2px 0 0; font-size: 13px; color: var(--muted); }
    .pts-pill {
      background: var(--ok-bg); color: var(--ok-fg); font-weight: 600; font-size: 12px;
      padding: 4px 10px; border-radius: 999px; white-space: nowrap;
    }
    .filters { display: flex; gap: 8px; flex-wrap: wrap; }
    .filter-btn {
      border: 1px solid var(--border); background: var(--surface); color: var(--text);
      padding: 5px 11px; border-radius: 999px; font-size: 12px; cursor: pointer; font-weight: 500;
    }
    .filter-btn.active { background: var(--text); color: var(--surface); border-color: var(--text); }
    .issues-box { padding: 0; overflow: hidden; }
    .issue-row { padding: 14px 18px; border-bottom: 1px solid var(--border); }
    .issue-row:last-child { border-bottom: none; }
    .sev { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; margin-right: 6px; }
    .sev-error { background: var(--err-bg); color: var(--err-fg); }
    .sev-warning { background: var(--warn-bg); color: var(--warn-fg); }
    .sev-info { background: var(--subtle); color: var(--muted); }
    .cat-tag { font-size: 11px; color: var(--muted); background: var(--subtle); padding: 2px 7px; border-radius: 6px; margin-right: 6px; }
    .loc { font-size: 12px; color: var(--muted); }
    .issue-msg { margin: 6px 0 3px; font-size: 14px; font-weight: 500; }
    .issue-tip { margin: 0; font-size: 13px; color: var(--muted); }
    .empty-ok { padding: 20px; color: var(--ok-fg); font-weight: 500; }
    .table-wrap { padding: 0; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 11px 16px; border-bottom: 1px solid var(--border); }
    th { font-size: 12px; color: var(--muted); font-weight: 600; background: var(--subtle); }
    tr:last-child td { border-bottom: none; }
    .pill { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
    .pill.ok { background: var(--ok-bg); color: var(--ok-fg); }
    .pill.muted { background: var(--subtle); color: var(--muted); }
    .pill.platform { background: var(--subtle); color: var(--text); }
    .warn-text { color: var(--warn-fg); font-weight: 500; }
    .comp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
    .comp-card { padding: 14px 16px; }
    .comp-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
    .comp-head code { font-weight: 700; font-size: 14px; }
    .comp-meta { font-size: 11px; color: var(--muted); margin-bottom: 8px; word-break: break-all; }
    .comp-row { font-size: 12px; margin-bottom: 6px; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    .comp-row span { color: var(--muted); margin-right: 2px; }
    .comp-row code { background: var(--subtle); padding: 1px 6px; border-radius: 4px; font-size: 11px; }
    .comp-states { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
    .state-chip { font-size: 11px; background: var(--ok-bg); color: var(--ok-fg); padding: 2px 7px; border-radius: 999px; }
    footer { margin-top: 40px; font-size: 12px; color: var(--muted); text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <div class="eyebrow">Design System Doctor · v${esc(report.toolVersion)}</div>
        <h1>${esc(report.designSystemName)}</h1>
        <div class="muted">Scanned ${esc(new Date(report.scannedAt).toLocaleString())} · 100% deterministic local audit</div>
      </div>
      <button class="theme-btn" id="themeToggle" type="button">Toggle dark mode</button>
    </header>

    <section class="card hero">
      <div class="gauge-wrap">
        <svg width="136" height="136" viewBox="0 0 136 136" aria-label="Agent-Readiness Score ${score} out of 100">
          <circle cx="68" cy="68" r="${radius}" fill="none" stroke="var(--subtle)" stroke-width="11" />
          <circle cx="68" cy="68" r="${radius}" fill="none" stroke="${accent}" stroke-width="11"
            stroke-linecap="round" stroke-dasharray="${circumference.toFixed(1)}"
            stroke-dashoffset="${dashOffset.toFixed(1)}" transform="rotate(-90 68 68)" />
        </svg>
        <div class="gauge-label">
          <span class="gauge-num">${score}</span>
          <span class="gauge-max">/ 100</span>
        </div>
      </div>
      <div>
        <div class="eyebrow">Agent-Readiness Maturity</div>
        <h2 style="font-size:22px;margin:4px 0 6px;">${esc(report.score.maturityLabel)}</h2>
        <p class="muted" style="margin:0;">
          Measures how accurately AI coding agents can consume your Design System without hallucinating props, breaking tokens, or ignoring governance rules.
        </p>
        <div class="stats-row">
          <span class="stat-pill">${report.components.length} components</span>
          <span class="stat-pill">${report.tokens.tokens.length} tokens (${report.tokens.semanticCount} semantic)</span>
          <span class="stat-pill">${report.platformsDetected.length || 1} platform(s)</span>
          <span class="stat-pill">${report.governance.adrs.length} ADR(s)</span>
          <span class="stat-pill">${errorsCount} error(s) · ${warningsCount} warning(s)</span>
        </div>
      </div>
    </section>

    <section class="pillars-grid">
      ${pillarsHtml}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>Top Priority Actions</h2>
        <span class="muted">Highest-impact improvements first</span>
      </div>
      <div class="actions-list">${actionsHtml}</div>
    </section>

    ${parityHtml}

    <section class="section">
      <div class="section-head">
        <h2>Findings (${report.issues.length})</h2>
        <div class="filters" role="group" aria-label="Filter findings">
          <button class="filter-btn active" data-filter="all" type="button">All (${report.issues.length})</button>
          <button class="filter-btn" data-filter="error" type="button">Errors (${errorsCount})</button>
          <button class="filter-btn" data-filter="warning" type="button">Warnings (${warningsCount})</button>
        </div>
      </div>
      <div class="card issues-box" id="issuesBox">
        ${issuesHtml}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>Detected Component Inventory (${report.components.length})</h2>
        <span class="muted">Extracted directly via TypeScript Compiler API</span>
      </div>
      <div class="comp-grid">${componentsHtml}</div>
    </section>

    <footer>
      Generated locally by <strong>design-system-doctor</strong> · No source code left this machine.
    </footer>
  </div>

  <script>
    const root = document.documentElement;
    document.getElementById("themeToggle").addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "" : "dark";
    });
    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const f = btn.dataset.filter;
        document.querySelectorAll(".issue-row").forEach((row) => {
          row.style.display = f === "all" || row.dataset.severity === f ? "" : "none";
        });
      });
    });
  </script>
</body>
</html>`;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
