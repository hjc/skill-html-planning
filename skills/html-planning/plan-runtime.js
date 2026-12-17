/* ═══════════════════════════════════════════════════════════
   Plan UI — Component Runtime
   Web Components that transform semantic markup into styled UI.
   Loaded by the inline loader in each plan HTML file.
   ═══════════════════════════════════════════════════════════ */

/* ── Theme ────────────────────────────────────────────── */
// "system" follows prefers-color-scheme, which plan-styles.css answers by
// itself; "light" and "dark" force a palette through data-theme on <html>.
// The page opens on the reader's stored choice, else the data-theme it was
// served with, else the system's. After that the latest word wins: the gear's
// Theme setting, which is stored, or a host page that frames this one:
//
//   frame.contentWindow.postMessage({ type: 'plan-theme', theme: 'light' }, '*')
//
// A message works on a sandboxed frame, whose document the host cannot reach.
// It is accepted only from the direct parent, and never stored.
const PLAN_SETTINGS_KEY = 'plan-view-settings';   // also the view settings' key, below
const THEMES = { system: 'System', light: 'Light', dark: 'Dark' };
const _isTheme = (t) => Object.prototype.hasOwnProperty.call(THEMES, t);
const _systemLight = window.matchMedia('(prefers-color-scheme: light)');
const _themeListeners = [];
let _theme = [_readView().theme, document.documentElement.getAttribute('data-theme')].find(_isTheme) || 'system';

function _resolvedTheme() {
  return _theme === 'system' ? (_systemLight.matches ? 'light' : 'dark') : _theme;
}
function _applyTheme(theme) {
  _theme = theme;
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  _themeListeners.forEach((f) => f());
}
_applyTheme(_theme);
_systemLight.addEventListener('change', () => { if (_theme === 'system') _applyTheme('system'); });
window.addEventListener('message', (e) => {
  if (window.parent === window || e.source !== window.parent) return;
  if (e.data && e.data.type === 'plan-theme' && _isTheme(e.data.theme)) _applyTheme(e.data.theme);
});

/* ── plan-header ──────────────────────────────────────── */
// Header status → tone. A copy of planr's HEADER_STATUS_TONES (a test asserts
// the two agree); a status with no entry draws an uncoloured dot.
const STATUS_TONES = { draft: 'warn', review: 'info', approved: 'ok', implemented: 'final', rejected: 'danger' };

class PlanHeader extends HTMLElement {
  connectedCallback() {
    const title = this.getAttribute('title') || 'Untitled';
    const subtitle = this.getAttribute('subtitle') || '';
    const status = this.getAttribute('status') || 'draft';
    const date = this.getAttribute('date') || '';
    const chips = this.getAttribute('chips') || '';
    const tone = STATUS_TONES[status];

    // Free-text chips are deprecated (planr check warns on them) but still
    // rendered, after the typed metadata, until every document has migrated.
    const legacyChips = chips
      .split('|').filter(Boolean)
      .map(c => `<span class="meta-chip meta-legacy">${c.trim()}</span>`)
      .join('');

    this.innerHTML = `
      <h1>${title}</h1>
      ${subtitle ? `<div class="plan-subtitle">${subtitle}</div>` : ''}
      <div class="meta-row">
        <span class="meta-chip meta-status"><span class="dot${tone ? ` tone-${tone}` : ''}"></span> ${status.charAt(0).toUpperCase() + status.slice(1)}</span>
        ${date ? `<span class="meta-chip">${date}</span>` : ''}
        ${_metaChips()}
        ${legacyChips}
      </div>
    `;
  }
}

/* The document's metadata as header chips: one per <plan-field> in the FIRST
   <plan-meta>, the block planr reads. The page is schema-free — the chip's
   text is the field's stamped `label` (the key when it has none), its colour
   the stamped `tone`, and a field stamped `hidden` is skipped. A field with no
   stamp (written before stamps existed) renders as an untoned chip showing its
   key. A repeated key renders once, the first, as planr reads it. The chip
   always names its field — the hover title carries the key itself — so a
   metadata chip never reads as the status chip. */
function _metaChips() {
  const meta = document.querySelector('plan-meta');
  if (!meta) return '';
  const seen = new Set();
  return [...meta.querySelectorAll('plan-field')].map((f) => {
    const key = (f.getAttribute('key') || '').trim();
    if (!key || seen.has(key)) return '';
    seen.add(key);
    const value = f.textContent.replace(/\s+/g, ' ').trim();
    if (!value || f.hasAttribute('hidden')) return '';
    const tone = f.getAttribute('tone') || '';
    const label = (f.getAttribute('label') || '').trim() || key;
    const dot = /^[a-z]+$/.test(tone) ? `<span class="dot tone-${tone}"></span>` : '';
    return `<span class="meta-chip meta-field" title="${_escapeAttr(`${key}: ${value}`)}">${dot}` +
      `<span class="meta-key">${_escapeHtml(label)}</span><span class="meta-value">${_escapeHtml(value)}</span></span>`;
  }).join('');
}

/* ── plan-nav ─────────────────────────────────────────── */
class PlanNav extends HTMLElement {
  connectedCallback() {
    // Defer to ensure all plan-sections are in the DOM
    requestAnimationFrame(() => this._init());
  }

  _init() {
    // Top-level sections only, so nested sections don't flatten into the nav.
    const sections = document.querySelectorAll('main > plan-section[id]');
    if (!sections.length) return;

    sections.forEach((sec, i) => {
      // Immediate children only — the nav shows two levels, no deeper.
      const subs = sec.querySelectorAll(':scope > plan-section[id], :scope > plan-subsection[id]');

      if (subs.length === 0) {
        // Simple link — no dropdown
        const a = document.createElement('a');
        a.href = '#' + sec.id;
        a.textContent = sec.getAttribute('title') || sec.id;
        a.dataset.section = sec.id;
        if (i === 0) a.classList.add('active');
        this.appendChild(a);
      } else {
        // Dropdown group
        const group = document.createElement('div');
        group.className = 'nav-group';

        const trigger = document.createElement('a');
        trigger.href = '#' + sec.id;
        trigger.className = 'nav-trigger';
        trigger.innerHTML = `${sec.getAttribute('title') || sec.id}<span class="nav-caret">▾</span>`;
        trigger.dataset.section = sec.id;
        if (i === 0) trigger.classList.add('active');
        group.appendChild(trigger);

        const dropdown = document.createElement('div');
        dropdown.className = 'nav-dropdown';
        subs.forEach(sub => {
          const a = document.createElement('a');
          a.href = '#' + sub.id;
          a.textContent = sub.getAttribute('title') || sub.id;
          a.dataset.subsection = sub.id;
          a.dataset.parent = sec.id;
          dropdown.appendChild(a);
        });
        group.appendChild(dropdown);
        this.appendChild(group);
      }
    });

    // Scroll-aware active state — position-based scrollspy (updates immediately).
    // The active target is the last section/subsection whose top has scrolled
    // above a threshold line just below the sticky nav.
    const allTargets = Array.from(
      document.querySelectorAll('plan-section[id], plan-subsection[id]')
    );

    const setActive = (target) => {
      const id = target.id;
      this.querySelectorAll('a').forEach(a => a.classList.remove('active'));
      document.querySelectorAll('.plan-tree a.active').forEach(a => a.classList.remove('active'));
      const treeLink = document.querySelector(`.plan-tree a[data-tree="${id}"]`);
      if (treeLink) treeLink.classList.add('active');

      // Tag-agnostic: a nested target may be registered as a dropdown item
      // (data-subsection) or a top-level link (data-section).
      const subLink = this.querySelector(`a[data-subsection="${id}"]`);
      if (subLink) {
        subLink.classList.add('active');
        const parentLink = this.querySelector(`a[data-section="${subLink.dataset.parent}"]`);
        if (parentLink) parentLink.classList.add('active');
      } else {
        const link = this.querySelector(`a[data-section="${id}"]`);
        if (link) link.classList.add('active');
      }
    };

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        // Distance from the viewport top at which a heading counts as "reached":
        // just below the sticky nav, or a fixed line when the nav is hidden
        // (side-panel mode, where offsetHeight is 0).
        const threshold = this.offsetHeight ? this.offsetHeight + 24 : 120;
        let current = allTargets[0];
        for (const t of allTargets) {
          if (t.getBoundingClientRect().top <= threshold) current = t;
          else break;
        }
        if (current) setActive(current);
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll(); // set initial state
  }
}

/* ── plan-section ─────────────────────────────────────── */
class PlanSection extends HTMLElement {
  connectedCallback() {
    const title = this.getAttribute('title');
    if (!title) return;

    const status = this.getAttribute('status');
    const pill = status ? ` <span class="plan-status status-${status}">${_statusLabel(status)}</span>` : '';

    // Heading level follows nesting depth (h2 at top level → h6, capped);
    // the number derives from document position (`num` overrides its level).
    let depth = 0;
    for (let p = this.parentElement; p; p = p.parentElement)
      if (_isSectionTag(p)) depth++;

    const h = document.createElement('h' + Math.min(2 + depth, 6));
    h.className = 'plan-heading';   // marks the generated heading (vs authored content headings)
    h.innerHTML = `<span class="section-num">${_sectionNumber(this)}</span> ${title}${pill}`;
    this.prepend(h);
  }
}

/* ── plan-subsection ─────────────────────────────────── */
// Backward-compat alias: a subsection IS a nested section — same depth-derived
// heading + auto-numbering. Retained as a tag so existing plans keep working.
class PlanSubsection extends PlanSection {}

/* ── plan-tabs / plan-tab ─────────────────────────────── */
class PlanTabs extends HTMLElement {
  connectedCallback() {
    requestAnimationFrame(() => this._init());
  }

  _init() {
    const tabs = this.querySelectorAll(':scope > plan-tab');
    if (!tabs.length) return;

    const bar = document.createElement('div');
    bar.className = 'tab-bar';

    tabs.forEach((tab, i) => {
      const btn = document.createElement('button');
      btn.textContent = tab.getAttribute('label') || `Tab ${i + 1}`;
      btn.className = 'tab-btn' + (i === 0 ? ' active' : '');
      btn.addEventListener('click', () => {
        bar.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
      });
      bar.appendChild(btn);

      if (i === 0) tab.classList.add('active');
    });

    this.prepend(bar);
  }
}
class PlanTab extends HTMLElement {} // Styled via CSS, logic in PlanTabs

/* ── plan-card ────────────────────────────────────────── */
class PlanCard extends HTMLElement {
  connectedCallback() {
    const label = this.getAttribute('label');
    const value = this.getAttribute('value');
    const subtitle = this.getAttribute('subtitle');

    // Collect existing children as detail lines
    const details = this.innerHTML;
    let html = '';

    if (label) html += `<div class="card-label">${label}</div>`;
    if (value) html += `<div class="card-value">${value}</div>`;
    if (subtitle) html += `<div class="card-subtitle">${subtitle}</div>`;
    if (details.trim()) html += `<div class="card-details">${details}</div>`;

    this.innerHTML = html;
  }
}
class PlanCards extends HTMLElement {} // CSS grid container only

/* ── plan-callout ─────────────────────────────────────── */
class PlanCallout extends HTMLElement {
  connectedCallback() {
    const type = this.getAttribute('type') || 'info';
    const icons = { info: '\u2139', warn: '\u26A0', success: '\u2713', danger: '\u2717' };
    const content = this.innerHTML;
    this.innerHTML = `<span class="callout-icon">${icons[type] || icons.info}</span><div>${content}</div>`;
  }
}

/* ── plan-formula ─────────────────────────────────────── */
class PlanFormula extends HTMLElement {
  connectedCallback() {
    const expr = this.getAttribute('expr') || '';
    const note = this.getAttribute('note') || this.innerHTML;
    this.innerHTML = `
      <div class="formula-expr">${expr}</div>
      ${note ? `<div class="formula-note">${note}</div>` : ''}
    `;
  }
}

/* ── plan-principle ───────────────────────────────────── */
class PlanPrinciple extends HTMLElement {
  connectedCallback() {
    const label = this.getAttribute('label') || '';
    const content = this.innerHTML;
    this.innerHTML = `
      <div class="principle-label">${label}</div>
      <div class="principle-desc">${content}</div>
    `;
  }
}
class PlanPrinciples extends HTMLElement {} // CSS grid container only

/* ── plan-phase ───────────────────────────────────────── */
class PlanPhase extends HTMLElement {
  connectedCallback() {
    const num = this.getAttribute('num') || '';
    const title = this.getAttribute('title') || '';
    const weeks = this.getAttribute('weeks') || '';
    const content = this.innerHTML;

    this.innerHTML = `
      <div class="phase-marker">${num}</div>
      <div class="phase-body">
        <div class="phase-title-row">
          <h4>${title}</h4>
          ${weeks ? `<span class="phase-weeks">${weeks}</span>` : ''}
        </div>
        ${content}
      </div>
    `;
  }
}
class PlanTimeline extends HTMLElement {} // Container only

/* ── plan-badge ───────────────────────────────────────── */
class PlanBadge extends HTMLElement {
  connectedCallback() {
    const type = this.getAttribute('type') || 'open';
    const labels = {
      decided: 'Decided', open: 'Open', deferred: 'Deferred',
      high: 'High', medium: 'Medium', low: 'Low'
    };
    // The tone each type colours with — a copy of planr's BADGE_TONES (a test
    // asserts the two agree). CSS styles the class; an unknown type gets none.
    const tones = {
      decided: 'ok', open: 'warn', deferred: 'muted',
      high: 'ok', medium: 'warn', low: 'danger'
    };
    if (!this.textContent.trim()) {
      this.textContent = labels[type] || type;
    }
    if (tones[type]) this.classList.add('tone-' + tones[type]);
  }
}

/* ── plan-table ───────────────────────────────────────── */
class PlanTable extends HTMLElement {} // Pure CSS wrapper

/* ── plan-meta / plan-field ───────────────────────────── */
// The document's metadata STORE. planr reads it; PlanHeader renders its fields
// as chips (_metaChips). The block itself shows nothing (display: none).
class PlanMeta extends HTMLElement {}  // store only — rendered by PlanHeader
class PlanField extends HTMLElement {} // store only — rendered by PlanHeader

/* ── plan-defs / plan-def ─────────────────────────────── */
// A sub-record of name → value pairs. Pure CSS: plan-styles.css lays the pairs
// out as table rows and renders each key from its `key` attribute via ::before.
class PlanDefs extends HTMLElement {} // CSS container only
class PlanDef extends HTMLElement {}  // key rendered by CSS attr(key)

/* ── Helpers ──────────────────────────────────────────── */
// Human labels for the section/subsection `status` attribute. Unknown values
// pass through verbatim so a new status shows *something* rather than nothing.
function _statusLabel(status) {
  const labels = { 'todo': 'To Do', 'in-progress': 'In Progress', 'done': 'Done', 'blocked': 'Blocked' };
  return labels[status] || status;
}

// Section-like = a <plan-section> or its <plan-subsection> alias.
function _isSectionTag(n) {
  return !!n && (n.tagName === 'PLAN-SECTION' || n.tagName === 'PLAN-SUBSECTION');
}
// Dotted number from document position: index among section-like siblings,
// joined down the ancestor chain. A `num` attribute overrides its level; a
// DOTTED override (e.g. "5.1") is taken as the complete number for that node so
// it isn't re-prefixed by its ancestors — otherwise "5" + "5.1" renders "5.5.1".
function _sectionNumber(el) {
  const parts = [];
  for (let n = el; _isSectionTag(n); n = n.parentElement && n.parentElement.closest('plan-section, plan-subsection')) {
    const override = n.getAttribute('num');
    if (override != null) {
      parts.unshift(override);
      if (override.includes('.')) break;   // complete dotted number — stop climbing
    } else {
      parts.unshift(Array.from(n.parentElement.children).filter(_isSectionTag).indexOf(n) + 1);
    }
    if (!n.parentElement) break;
  }
  return parts.join('.');
}

function _escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
// For a value interpolated into a double-quoted attribute.
function _escapeAttr(s) { return _escapeHtml(s).replace(/"/g, '&quot;'); }

// Trim the blank leading/trailing lines that come from authoring a
// component across multiple HTML lines, WITHOUT touching the indentation
// of the first real content line. (Plain .trim() strips the first line's
// leading whitespace, flushing indented code to the left.)
function _trimEdgeBlankLines(s) {
  const lines = s.split('\n');
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return lines.join('\n');
}

// Inverse of the entity-escaping the HTML serializer applies to text nodes when
// innerHTML is read. ONE pass over all six entities: decoding `&amp;` in a
// separate pass would turn an authored `&amp;lt;` into `<` instead of `&lt;`.
const _ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' };
function _decodeEntities(s) {
  return s.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => _ENTITIES[m]);
}

const _extLangMap = {
  py: 'python', js: 'javascript', ts: 'typescript', tsx: 'typescript',
  jsx: 'javascript', sh: 'bash', yml: 'yaml', yaml: 'yaml',
  json: 'json', html: 'html', css: 'css', sql: 'sql', md: 'markdown',
  rb: 'ruby', rs: 'rust', go: 'go', java: 'java', kt: 'kotlin',
};

/* ── plan-file ───────────────────────────────────────── */
class PlanFile extends HTMLElement {
  connectedCallback() {
    const path = this.getAttribute('path') || '';
    const lines = this.getAttribute('lines') || '';
    const lang = this.getAttribute('lang') || '';
    const isNew = this.hasAttribute('new');
    const isAdd = this.hasAttribute('add');

    // Only treat `lines` as a range if it parses to a real number.
    const parsedStart = parseInt((lines.split('-')[0] || '').trim(), 10);
    const hasRange = !isNaN(parsedStart);
    const startLine = hasRange ? parsedStart : 1;

    // Grab raw text before any transformation. Use _trimEdgeBlankLines (not
    // .trim()) so the first content line keeps its leading indentation.
    const raw = _trimEdgeBlankLines(this.textContent);

    // Detect language from extension or explicit attr
    const ext = path.split('.').pop();
    const langId = lang || _extLangMap[ext] || ext;
    const canHighlight = typeof hljs !== 'undefined' && langId && hljs.getLanguage(langId);

    // Render each source line as its own [gutter][code] row (like plan-diff)
    // so the line number stays aligned with its code even when the line
    // soft-wraps. Gutter shows "+N" for additions, else the line number.
    const bodyLines = raw.split('\n').map((line, i) => {
      const numCls = isAdd ? 'line-num line-add' : 'line-num';
      const label = isAdd ? `+${startLine + i}` : `${startLine + i}`;
      const highlighted = canHighlight
        ? hljs.highlight(line, { language: langId, ignoreIllegals: true }).value
        : _escapeHtml(line);
      return `<div class="file-line"><span class="${numCls}">${label}</span><span class="file-line-text">${highlighted}</span></div>`;
    }).join('');

    // Header badge: NEW > ADD > a valid line range.
    let badge = '';
    if (isNew) {
      badge = `<span class="file-badge file-new">NEW</span>`;
    } else if (isAdd) {
      badge = `<span class="file-badge file-add">ADD</span>`;
    } else if (hasRange) {
      badge = `<span class="file-lines">L${_escapeHtml(lines)}</span>`;
    }

    this.innerHTML = `
      <div class="file-header">
        <span class="file-path">${_escapeHtml(path)}</span>
        ${badge}
      </div>
      <div class="file-body"><div class="file-inner">${bodyLines}</div></div>
    `;
  }
}

/* ── plan-diff ───────────────────────────────────────── */
class PlanDiff extends HTMLElement {
  connectedCallback() {
    const path = this.getAttribute('path') || '';
    const lang = this.getAttribute('lang') || '';
    const raw = _trimEdgeBlankLines(this.textContent);
    const diffLines = raw.split('\n');

    // Detect language from extension or explicit attr
    const ext = path.split('.').pop();
    const langId = lang || _extLangMap[ext] || ext;
    const canHighlight = typeof hljs !== 'undefined' && langId && hljs.getLanguage(langId);

    let oldNum = parseInt(this.getAttribute('old-start') || '1', 10);
    let newNum = parseInt(this.getAttribute('new-start') || '1', 10);

    // Strict gutter: column 0 is always the marker and is always stripped —
    // ' ' = context, '+' = added, '-' = removed. This is what lets a code line
    // that genuinely begins with '-'/'+' survive (author it as ` -x`). A line
    // with no gutter char is rendered as context WITHOUT stripping and flagged,
    // so the authoring slip is loud instead of silently mis-colored/truncated.
    let lintCount = 0;
    const bodyLines = diffLines.map(line => {
      let cls = 'diff-ctx';
      let oldCol = '';
      let newCol = '';
      let unguttered = false;

      if (line === '') {
        // Blank context line — advance both gutters; no marker to strip.
        oldCol = oldNum++;
        newCol = newNum++;
      } else if (line.startsWith('+')) {
        cls = 'diff-add';
        newCol = newNum++;
        line = line.substring(1);
      } else if (line.startsWith('-')) {
        cls = 'diff-del';
        oldCol = oldNum++;
        line = line.substring(1);
      } else if (line.startsWith(' ')) {
        // Context line — strip the gutter space.
        oldCol = oldNum++;
        newCol = newNum++;
        line = line.substring(1);
      } else {
        // Missing gutter — render as context, keep the full line intact, flag it.
        cls = 'diff-ctx diff-ungutter';
        oldCol = oldNum++;
        newCol = newNum++;
        unguttered = true;
        lintCount++;
      }

      const highlighted = canHighlight
        ? hljs.highlight(line, { language: langId, ignoreIllegals: true }).value
        : _escapeHtml(line);

      const title = unguttered
        ? ' title="No diff gutter on this line. Prefix every line with a space (context), \'+\' (added), or \'-\' (removed); the first character is always consumed as the marker."'
        : '';

      return `<div class="${cls}"${title}><span class="diff-num">${oldCol}</span><span class="diff-num">${newCol}</span><span class="diff-text">${highlighted}</span></div>`;
    }).join('');

    if (lintCount > 0 && typeof console !== 'undefined') {
      console.warn(`<plan-diff${path ? ` path="${path}"` : ''}>: ${lintCount} line(s) have no diff gutter and were rendered as context. Prefix every line with ' ', '+', or '-'.`);
    }

    this.innerHTML = `
      <div class="file-header">
        <span class="file-path">${_escapeHtml(path)}</span>
      </div>
      <div class="diff-body"><div class="diff-inner">${bodyLines}</div></div>
    `;
  }
}

/* ── plan-diagram (Mermaid) ──────────────────────────── */
// Mermaid is heavy (~1MB), so it is lazy-loaded from cdnjs the first time a
// <plan-diagram> appears — plans without diagrams pull nothing, and existing
// skeletons gain the feature with no generator change. _ensureMermaid()
// injects + initialises the library once and caches the promise.
const MERMAID_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/mermaid/11.12.0/mermaid.min.js';
let _mermaidPromise = null;
let _diagramSeq = 0;

// Every diagram type mermaid accepts a per-type `useMaxWidth` for. At its
// default (true) mermaid emits width="100%" plus an inline max-width, so a wide
// diagram SHRINKS to the column and its labels become illegible. Off, the SVG
// keeps its natural size and .diagram-body's overflow scrolls it instead.
const _MERMAID_DIAGRAM_TYPES = [
  'flowchart', 'sequence', 'gantt', 'journey', 'timeline', 'class', 'state',
  'er', 'pie', 'quadrantChart', 'xyChart', 'requirement', 'mindmap', 'kanban',
  'gitGraph', 'c4', 'sankey', 'packet', 'block', 'radar', 'architecture',
];

// Theme the diagrams from the plan's own CSS custom properties so they match
// the design system instead of mermaid's stock palette. Mermaid bakes colours
// into each SVG, so a theme change means initialising again and re-rendering.
function _initMermaid() {
  const css = getComputedStyle(document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    ...Object.fromEntries(_MERMAID_DIAGRAM_TYPES.map((t) => [t, { useMaxWidth: false }])),
    themeVariables: {
      darkMode: _resolvedTheme() === 'dark',
      // Canvas matches the panel; nodes use a distinctly *elevated* gray with a
      // strong border so boxes clearly stand off it (the design-system surfaces
      // are too close to one another to separate).
      background: v('--surface'),
      mainBkg: v('--node'),
      primaryColor: v('--node'),
      primaryBorderColor: v('--node-border'),
      primaryTextColor: v('--text'),
      secondaryColor: v('--node-2'),
      secondaryBorderColor: v('--node-border'),
      tertiaryColor: v('--node-3'),
      tertiaryBorderColor: v('--node-border'),
      lineColor: v('--text-muted'),
      fontFamily: v('--font'),
      fontSize: '14px',
    },
  });
}

// The theme the diagrams on the page were last drawn in. A change that leaves
// it alone ("system" to the theme the system already has) redraws nothing.
let _mermaidTheme = null;
_themeListeners.push(() => {
  if (_mermaidTheme === null || _mermaidTheme === _resolvedTheme()) return;
  _mermaidTheme = _resolvedTheme();
  _initMermaid();
  document.querySelectorAll('plan-diagram').forEach((d) => { if (d._draw) d._draw(); });
});

function _ensureMermaid() {
  if (_mermaidPromise) return _mermaidPromise;
  _mermaidPromise = new Promise((resolve, reject) => {
    const init = () => {
      if (!window.mermaid) { reject(new Error('mermaid unavailable')); return; }
      _mermaidTheme = _resolvedTheme();
      _initMermaid();
      resolve(window.mermaid);
    };
    if (window.mermaid) { init(); return; }
    const s = document.createElement('script');
    s.src = MERMAID_SRC;
    s.onload = init;
    s.onerror = () => reject(new Error('mermaid failed to load'));
    document.head.appendChild(s);
  });
  return _mermaidPromise;
}

class PlanDiagram extends HTMLElement {
  connectedCallback() {
    const caption = this.getAttribute('caption') || '';
    // Read the source ONCE and keep it: this callback replaces innerHTML, so a
    // second connect (the element moved in the DOM) would otherwise read back
    // the rendered SVG instead of the source.
    //
    // innerHTML, not textContent: the parser has already turned a label's
    // literal <br/> into an element, which textContent drops. innerHTML keeps
    // the tag and escapes text (`-->` reads back as `--&gt;`), which one
    // _decodeEntities pass undoes. Mermaid source is whitespace-sensitive, so
    // only the authoring blank edge lines are stripped.
    if (this._source === undefined) {
      this._source = _trimEdgeBlankLines(_decodeEntities(this.innerHTML));
    }
    const src = this._source;

    this.innerHTML = `
      <div class="diagram-body"><div class="diagram-render" aria-busy="true"></div></div>
      ${caption ? `<div class="diagram-caption">${caption}</div>` : ''}
    `;
    const target = this.querySelector('.diagram-render');

    const fail = (msg) => {
      target.removeAttribute('aria-busy');
      target.innerHTML =
        `<div class="diagram-error">${_escapeHtml(msg)}</div>` +
        `<pre class="diagram-source">${_escapeHtml(src)}</pre>`;
    };

    // Registration waits for the parse to finish (_boot), so an element always
    // has its children here. An empty source therefore means the runtime read
    // it at the wrong time, and saying so saves a reader from debugging their
    // Mermaid syntax.
    if (src.trim() === '') {
      fail('Diagram source was empty when the component initialised. This is a plan-runtime.js bug, not a content error.');
      return;
    }

    // Called again on a theme change. The old drawing stays until the new one
    // is ready, and a drawing overtaken by a later one is dropped.
    let latest = 0;
    this._draw = () => {
      const mine = ++latest;
      return _ensureMermaid().then((mermaid) => mermaid.render('plan-mmd-' + (_diagramSeq++), src)
        .then(({ svg }) => {
          if (mine !== latest) return;
          target.removeAttribute('aria-busy');
          target.innerHTML = svg;
        })
        .catch((err) => { if (mine === latest) fail('Diagram failed to render: ' + (err && err.message || err)); }),
      () => fail('Could not load the diagram library (offline?).'));
    };
    this._draw();
  }
}

/* ── Register all components ──────────────────────────── */
const components = {
  'plan-header':     PlanHeader,
  'plan-nav':        PlanNav,
  'plan-section':    PlanSection,
  'plan-subsection': PlanSubsection,
  'plan-tabs':       PlanTabs,
  'plan-tab':        PlanTab,
  'plan-cards':      PlanCards,
  'plan-card':       PlanCard,
  'plan-callout':    PlanCallout,
  'plan-formula':    PlanFormula,
  'plan-principles': PlanPrinciples,
  'plan-principle':  PlanPrinciple,
  'plan-timeline':   PlanTimeline,
  'plan-phase':      PlanPhase,
  'plan-badge':      PlanBadge,
  'plan-table':      PlanTable,
  'plan-meta':       PlanMeta,
  'plan-field':      PlanField,
  'plan-defs':       PlanDefs,
  'plan-def':        PlanDef,
  'plan-file':       PlanFile,
  'plan-diff':       PlanDiff,
  'plan-diagram':    PlanDiagram,
};

/* Nearly every component reads its OWN children in connectedCallback
   (this.textContent / this.innerHTML) and replaces them. That is only correct
   once the parser has appended those children.

   plan-runtime.js is injected dynamically from <head>, so it is async: it can
   execute WHILE the body is still parsing. An element whose start tag has been
   parsed but whose children have not then upgrades against an EMPTY body: the
   component injects its markup, and the parser afterwards appends the raw
   source as trailing text. plan-diagram hands mermaid an empty string, and
   plan-file / plan-diff render nothing.

   Registering after parsing completes fixes every component at once. */

/* ── Template assets ──────────────────────────────────── */
// A template links an on-disk file instead of inlining code:
//   <link rel="stylesheet" data-planr-href="…">   <script data-planr-src="…"></script>
// A path starting `~/` resolves against the `.claude` directory this runtime
// was loaded from; any other path resolves against the page. `{page}` expands
// to the page's file name without `.html`. Stylesheets apply in place; scripts
// run in document order after parsing. A missing file is skipped. A URL
// already loaded once is not loaded again.
const _RUNTIME_SRC = document.currentScript ? document.currentScript.src : '';
function _assetUrl(raw) {
  const page = decodeURIComponent(location.pathname.split('/').pop()).replace(/\.html?$/i, '');
  const p = raw.split('{page}').join(page);
  if (!p.startsWith('~/')) return new URL(p, location.href).href;
  const at = _RUNTIME_SRC.indexOf('/.claude/');
  const root = at === -1 ? new URL('.claude/', location.href).href : _RUNTIME_SRC.slice(0, at + 9);
  return new URL(p.slice(2), root).href;
}
function _loadAssets() {
  const seen = new Set();
  document.querySelectorAll('link[data-planr-href], script[data-planr-src]').forEach(el => {
    const isLink = el.tagName === 'LINK';
    const url = _assetUrl(el.getAttribute(isLink ? 'data-planr-href' : 'data-planr-src'));
    if (seen.has(url)) { el.remove(); return; }
    seen.add(url);
    if (isLink) { el.onerror = () => el.remove(); el.href = url; return; }
    const s = document.createElement('script');
    s.src = url;
    s.async = false;   // dynamic scripts run in insertion order
    s.onerror = () => s.remove();
    el.replaceWith(s);
  });
}

function _boot() {
  Object.entries(components).forEach(([tag, cls]) => {
    if (!customElements.get(tag)) {
      customElements.define(tag, cls);
    }
  });
  _loadAssets();

  /* ── Syntax highlighting (highlight.js) ────────────── */
  // Defer one frame to let the components transform their innerHTML first.
  requestAnimationFrame(() => {
    if (typeof hljs !== 'undefined') {
      hljs.highlightAll();
    }
  });
  requestAnimationFrame(() => _initPlanTree());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', _boot, { once: true });
} else {
  _boot();
}

/* ── View: side-panel navigation tree ────────────────── */
// Runtime-injected full-depth section tree (like the settings gear). Shown by
// default; the `.plan-sidebar` gear toggle swaps between it and the top nav.
function _initPlanTree() {
  const rail = document.createElement('div');   // also the gear's place, so a plan with no sections has it
  rail.className = 'plan-rail';
  document.body.appendChild(rail);

  // Per-item collapse: a right-aligned caret on every row that has children
  // toggles `.collapsed` on its <li> (CSS hides the child <ul>). The initial
  // state honors the "Start sections collapsed" view setting.
  const startCollapsed = !!_viewSetting('navCollapsed');
  const CARET_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  const build = (container) => {
    const kids = container.querySelectorAll(':scope > plan-section[id], :scope > plan-subsection[id]');
    if (!kids.length) return null;
    const ul = document.createElement('ul');
    kids.forEach(sec => {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'tree-row';
      const sub = build(sec);
      const a = document.createElement('a');
      a.href = '#' + sec.id; a.dataset.tree = sec.id;
      a.innerHTML = `<span class="tree-num">${_sectionNumber(sec)}</span> ${sec.getAttribute('title') || sec.id}`;
      row.appendChild(a);
      if (sub) {
        li.classList.add('has-children');
        if (startCollapsed) li.classList.add('collapsed');
        const caret = document.createElement('button');
        caret.className = 'tree-caret';
        caret.setAttribute('aria-label', 'Toggle children');
        caret.setAttribute('title', 'Expand / collapse');
        caret.innerHTML = CARET_SVG;
        caret.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          li.classList.toggle('collapsed');
        });
        row.appendChild(caret);
      }
      li.appendChild(row);
      if (sub) li.appendChild(sub);
      ul.appendChild(li);
    });
    return ul;
  };
  const tree = build(document.querySelector('main'));
  if (!tree) { document.documentElement.classList.add('tree-collapsed'); return; }   // the rail alone, no empty column
  const aside = document.createElement('aside');
  aside.className = 'plan-tree';
  const scroll = document.createElement('div');
  scroll.className = 'tree-scroll';
  scroll.appendChild(tree);
  aside.appendChild(scroll);
  document.body.appendChild(aside);
  _initTreePanel(aside, rail);   // open/collapse + resize
}

function _readView() {
  try { return JSON.parse(localStorage.getItem(PLAN_SETTINGS_KEY)) || {}; } catch (e) { return {}; }
}
function _writeView(patch) {
  const s = Object.assign(_readView(), patch);
  try { localStorage.setItem(PLAN_SETTINGS_KEY, JSON.stringify(s)); } catch (e) {}
}
// Resolve one setting: an explicitly stored choice always wins, otherwise the
// `default` declared in PLAN_SETTINGS. Stored and default are kept separate so
// a reader who has never touched the gear picks up a changed default, while a
// reader who deliberately turned something off keeps it off.
function _viewSetting(key) {
  const stored = _readView();
  if (Object.prototype.hasOwnProperty.call(stored, key)) return stored[key];
  const declared = PLAN_SETTINGS.flatMap(g => g.settings).find(s => s.key === key);
  return declared ? declared.default : undefined;
}

// Wide, the panel is a column the reader may collapse, and the choice is stored.
// Narrow, it starts closed and opens over the page only while it is in use:
// nothing about it is stored, so a narrow window never changes a wide one.
const TREE_NARROW = window.matchMedia('(max-width: 900px)');   // the same width as in plan-styles.css

function _initTreePanel(aside, rail) {
  const doc = document.documentElement;
  if (_viewSetting('treeCollapsed')) doc.classList.add('tree-collapsed');

  // Icons mirror the gear's stroke style so the panel chrome feels of a piece.
  const COLLAPSE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"></polyline><polyline points="18 17 13 12 18 7"></polyline></svg>';
  const PANEL_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg>';

  const head = document.createElement('div');
  head.className = 'tree-head';
  head.innerHTML = `<button class="tree-toggle" aria-label="Close contents" title="Close contents">${COLLAPSE_SVG}</button><span class="tree-head-title">Contents</span>`;
  aside.prepend(head);
  const foot = document.createElement('div');
  foot.className = 'tree-foot';
  aside.appendChild(foot);

  const opener = document.createElement('button');   // on the rail, under the open panel's own toggle
  opener.className = 'tree-opener';
  opener.setAttribute('aria-label', 'Contents');
  opener.setAttribute('title', 'Contents');
  opener.innerHTML = PANEL_SVG;
  rail.appendChild(opener);

  const toggle = head.querySelector('.tree-toggle');
  const setOpen = (open, focus) => {
    if (TREE_NARROW.matches) {
      doc.classList.toggle('tree-open', open);
    } else {
      doc.classList.toggle('tree-collapsed', !open);
      _writeView({ treeCollapsed: !open });
    }
    if (focus) (open ? toggle : opener).focus();   // the button just used is now hidden
  };
  opener.addEventListener('click', () => setOpen(true, true));
  toggle.addEventListener('click', () => setOpen(false, true));

  // Over the page: picking a section, clicking outside or Escape closes it.
  const isOver = () => TREE_NARROW.matches && doc.classList.contains('tree-open');
  aside.addEventListener('click', (e) => { if (isOver() && e.target.closest('a')) setOpen(false); });
  document.addEventListener('click', (e) => {
    if (isOver() && !e.target.closest('.plan-tree, .plan-rail, .plan-settings')) setOpen(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOver()) setOpen(false, true); });
  TREE_NARROW.addEventListener('change', () => doc.classList.remove('tree-open'));

  _initTreeResize(aside);
}

function _initTreeResize(aside) {
  const doc = document.documentElement;
  const w = _viewSetting('treeWidth');
  if (w) doc.style.setProperty('--tree-width', w + 'px');

  const handle = document.createElement('div');
  handle.className = 'tree-resize';
  aside.appendChild(handle);
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const move = (ev) => doc.style.setProperty('--tree-width', Math.min(480, Math.max(160, ev.clientX)) + 'px');
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      _writeView({ treeWidth: parseInt(getComputedStyle(doc).getPropertyValue('--tree-width'), 10) });
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

/* ── View settings (gear) ────────────────────────────── */
// A small, extensible control panel for runtime view preferences, bucketed by
// area. `PLAN_SETTINGS` is an array of groups ({title, settings}); each setting
// `apply`s by flipping a class on <html> (CSS does the rest) or, for the nav
// toggles, by acting on the tree. `default` is the value used until the reader
// makes a choice; choices persist to localStorage so they stick across reloads
// and other plans on the same origin. Read them through _viewSetting().
// A setting with `options` ({value: label}) is a choice, drawn as a select; its
// `apply` takes the value, and `current` reads the one in force.
const PLAN_SETTINGS = [
  {
    title: 'View',
    settings: [
      { key: 'theme', label: 'Theme', options: THEMES, default: 'system',
        current: () => _theme, apply: _applyTheme },
      { key: 'wrap', label: 'Wrap long lines', default: false,
        apply: (on) => document.documentElement.classList.toggle('plan-wrap', !!on) },
      { key: 'fullWidth', label: 'Full-width content', default: false,
        apply: (on) => document.documentElement.classList.toggle('plan-full-width', !!on) },
    ],
  },
  {
    title: 'Navigation',
    settings: [
      // On by default: plans are long and deeply sectioned, and the full-depth
      // tree navigates them far better than the two-level top bar.
      { key: 'sidebar', label: 'Side-panel navigation', default: true,
        apply: (on) => document.documentElement.classList.toggle('plan-sidebar', !!on) },
      { key: 'navCollapsed', label: 'Start sections collapsed', default: false,
        apply: (on) => document.querySelectorAll('.plan-tree li.has-children')
                         .forEach(li => li.classList.toggle('collapsed', !!on)) },
    ],
  },
];

function _initPlanSettings() {
  if (document.querySelector('.plan-settings')) return; // guard double-init

  const allSettings = PLAN_SETTINGS.flatMap(g => g.settings);
  // Current value per setting: the reader's stored choice, else the declared
  // default. Only the toggled key is persisted (see the change handler), so an
  // untouched setting keeps tracking its default rather than freezing it.
  const current = {};
  const toggles = allSettings.filter(s => !s.options);
  toggles.forEach(s => { current[s.key] = !!_viewSetting(s.key); });

  // Apply up front (before any UI) so there's no flash. The theme was applied
  // as this file loaded.
  toggles.forEach(s => s.apply(current[s.key]));

  const GEAR_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';

  // One titled group per bucket; each row is a labeled checkbox or select.
  const row = (s) => s.options
    ? `<label class="plan-settings-row">
            <span>${s.label}</span>
            <select data-setting="${s.key}">${Object.entries(s.options).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select>
          </label>`
    : `<label class="plan-settings-row">
            <input type="checkbox" data-setting="${s.key}"${current[s.key] ? ' checked' : ''}>
            <span>${s.label}</span>
          </label>`;
  const groups = PLAN_SETTINGS.map(g =>
    `<div class="plan-settings-group">
       <div class="plan-settings-title">${g.title}</div>
       ${g.settings.map(row).join('')}
     </div>`
  ).join('');

  const root = document.createElement('div');
  root.className = 'plan-settings';
  root.innerHTML = `
    <button class="plan-settings-gear" aria-label="View settings" aria-expanded="false" title="View settings">${GEAR_SVG}</button>
    <div class="plan-settings-panel" role="menu" hidden>
      ${groups}
    </div>`;
  document.body.appendChild(root);

  const gear = root.querySelector('.plan-settings-gear');
  const panel = root.querySelector('.plan-settings-panel');

  const setOpen = (open) => {
    panel.hidden = !open;
    root.dataset.open = String(open);
    gear.setAttribute('aria-expanded', String(open));
  };
  setOpen(false);

  gear.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(panel.hidden);
  });
  root.querySelectorAll('input[data-setting]').forEach(input => {
    input.addEventListener('change', () => {
      const key = input.dataset.setting;
      const setting = allSettings.find(s => s.key === key);
      current[key] = input.checked;
      if (setting) setting.apply(input.checked);
      _writeView({ [key]: input.checked });
    });
  });
  root.querySelectorAll('select[data-setting]').forEach(select => {
    const setting = allSettings.find(s => s.key === select.dataset.setting);
    const show = () => { select.value = setting.current(); };
    show();
    _themeListeners.push(show);   // a host page can change it too
    select.addEventListener('change', () => {
      setting.apply(select.value);
      _writeView({ [setting.key]: select.value });
    });
  });
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  });

  // Vertically center the gear within the sticky nav (when present). The nav
  // has no fixed height and populates its links a frame later, so we measure
  // its real height with a ResizeObserver rather than guessing. Falls back to
  // the CSS `top` when there's no nav.
  const nav = document.querySelector('plan-nav');
  if (nav) {
    const centerInNav = () => {
      const navH = nav.getBoundingClientRect().height;
      const gearH = gear.offsetHeight || 36;
      if (navH > gearH) root.style.top = ((navH - gearH) / 2) + 'px';
      else root.style.top = '';   // nav hidden (sidebar mode) → CSS top
    };
    centerInNav();
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(centerInNav).observe(nav);
    }
    window.addEventListener('resize', centerInNav);
  }
}

_initPlanSettings();
