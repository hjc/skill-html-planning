# The design bench

Read this when you build a **design review page** — a page where a person judges a design before it is built: a
component's catalogue page, a specimen, a mockup page — or when you extend the bench with an overlay or a knob type.
SKILL.md → "The design bench" says what it is and how to load it.

The bench is one control bar every design review page shares. A page declares what can vary; the bench draws the
controls, keeps every setting in the URL, and drives the page. Never hand-roll a page-local control bar: a control
every page needs belongs in the bench, or in an extension registered through its API.

## Loading it

The bench is two files in the skill folder, `bench/bench.js` (a classic script) and `bench/bench.css`. It is
**not** part of `plan-runtime.js`: a page loads it only when it uses it.

| The page is | Load it with |
|---|---|
| a plan document (it has the inline loader) | `<link rel="stylesheet" data-planr-href="~/skills/<skill>/bench/bench.css">` above the first section and `<script data-planr-src="~/skills/<skill>/bench/bench.js"></script>` below the last (template-authoring.md → Linking code) |
| any other page | a relative `<link rel="stylesheet" href="…/bench/bench.css">` and `<script src="…/bench/bench.js"></script>` |
| an ES module | `import '…/bench/bench.js'` for its side effect; it defines its elements and exports nothing |

`examples/design-bench.html` is a plan document that writes the bench's tags in its own HTML; `planr check` knows
them (`plan-bench`, `plan-variant`, `plan-knob`, `plan-stage`), so a page may write them directly, or from a script.

## The elements

```html
<plan-bench widths="320 480" overlays="rulers outline">
  <plan-variant key="a" label="A" props="--gap: 8px"></plan-variant>
  <plan-variant key="b" label="B" props="--gap: 12px"></plan-variant>
  <plan-knob name="size" label="Body size" type="choice" options="16 17 18" prop="--size" unit="px"></plan-knob>
  <plan-stage label="Default">…what is judged…</plan-stage>
</plan-bench>
```

| Element | What it is | Attributes |
|---|---|---|
| `<plan-bench>` | the control bar and the state. Slots: `head` (above the bar), default | `widths`, `overlays` (default `rulers outline`), `label`, `isolate` |
| `<plan-variant>` | one option; digit keys pick one, compare shows any two side by side | `key` (in the URL), `label` (its button), `props` (custom properties set on every frame that shows it), `props-light` / `props-dark` (only while that scheme is in force), `attrs` (`option=b; tone=warm`, set on every element matching `target` inside the frame, default its children), `default` |
| `<plan-knob>` | one shared tweak | `name` (in the URL), `label`, `type` (`choice`, `range`, `toggle`, `fixture`, or a registered type), `key` (its shortcut), `when` (the variant keys it applies to), `prop` (+ `unit`) or `attr` (+ `target`). `choice` takes `options="a b"` or `<option value>` children, `default`, `multiple`; `range` takes `min`, `max`, `step`, `default`; `toggle` takes `default="on"`; `fixture` takes `<script type="application/json" data-value data-label>` children and `property` |
| `<plan-stage>` | the frame around what is judged | `label` (caption, anchor and Isolate link), `height`, `bare`, `widths` |

Built in: the variant switcher (1–9), compare (c), scheme (s), motion (System, Reduced, Off or Preview; m cycles,
p toggles Preview), widths, replay, isolate (`?state=<slug>`; Escape or the corner link returns), and the rulers (r)
and outline (o) overlays, which reach into same-origin iframes. Every setting is in the URL. A change fires
`plan-bench-change` (bubbles, composed) with `{ state, changed }`. The bench sets `data-theme` and `data-motion`
(`reduce`, `off`, or `preview`) on `<html>`; the page decides what each means. One bench per page owns the URL and the
keys; it leaves its keys alone while the keyboard is inside a stage.

## Traps

- **A stage moves its content into a frame when it first connects**, so an element in it connects twice.
- **Compare copies the first frame's content with none of its state** — listeners, canvas pixels, an iframe's
  document. A page that draws per variant, or shows a stateful surface, redraws each frame on `plan-bench-change`;
  the bench warns on the console when it copies a canvas or an iframe.
- **A knob may not take a URL key the bench owns, or set an attribute the stage owns.**
- **The overlays' layer is hidden from assistive technology**, and the live region speaks only for a pin, an unpin, a
  walk or Escape. Alt+click clicks through while the rulers are on.
- **The control bar lives in `<plan-bench>`'s shadow root**, so no page stylesheet restyles it. Theme it through the
  custom properties below.

## Theming

The bench reads only `--plan-bench-*` custom properties (`ink`, `muted`, `line`, `raise`, `panel`, `accent`,
`accent-ink`, `pin`, `pin-ink`, `font`, `mono`, `text`, `body`), then html-planning's own names (`--text`,
`--text-muted`, `--border`, `--surface`, `--surface-2`, `--font`), then system colors. A project maps its own tokens
onto `--plan-bench-*` in a stylesheet of its own; the bench never names a project's tokens.

## Extensions

An extension is a project's own overlay or knob type: a classic script, safe over `file://`, linked explicitly by the
pages that use it, with no manifest.

```js
PlanBench.registerOverlay(name, { label, key, description, start(ctx) })
PlanBench.registerKnobType(type, { parse, format, attr, prop, apply, control, sync, next })
```

An extension that may load before the bench queues itself, and the bench runs the queue when it loads:

```js
(window.PlanBenchQueue = window.PlanBenchQueue || []).push((PlanBench) => { /* register here */ });
```

A page offers an overlay by naming it: `<plan-bench overlays="rulers outline my-overlay">`.
