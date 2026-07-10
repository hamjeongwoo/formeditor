# Drag & Drop Form Editor — Design Spec

Date: 2026-07-09
Status: Approved by user

## Purpose

A single-page, pure HTML/CSS/JavaScript (no libraries, no build step) visual form
editor. Users drag components from a palette onto a row/column grid canvas,
edit properties, preview the result, and export clean HTML/CSS/JS source code
for the form they built.

## User-confirmed decisions

- Layout model: **row/column grid** (not free absolute positioning)
- Component scope: **full form element set**
- Export: **code viewer with HTML/CSS/JS tabs + per-tab copy + single-file HTML download**
- Extras: **property edit panel, preview mode, undo/redo** (no localStorage save/load)

## File structure

```
index.html        Editor shell: toolbar, palette, canvas, property panel, modals
css/editor.css    Editor UI styles (editor chrome only; generated form CSS lives in codegen)
js/components.js  Component registry: defaults, property schemas, canvas renderers
js/editor.js      State, canvas rendering, drag & drop, selection, property panel, undo/redo
js/codegen.js     Generates exported HTML / CSS / JS strings and the preview document
```

Load order: components.js → codegen.js → editor.js (plain script tags, shared
via a single global namespace `FormEditor`).

## Data model

Single JSON state tree; the canvas is a pure render of this state.

```js
state = {
  rows: [
    { id, cols: [ { id, width /* fraction e.g. "1/2" */, elements: [element] } ] }
  ],
  selectedId: string | null
}
element = { id, type, props: { ...per-type properties } }
```

Undo/redo: snapshot stack (deep-cloned state pushed before each mutation),
capped at 50 entries. Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) keyboard shortcuts
plus toolbar buttons.

## Components (palette)

Inputs: text, email, number, password, date, file
Multi: textarea, select, checkbox-group, radio-group
Other: button, heading, paragraph, divider

Each registry entry defines: display name, icon (inline SVG/emoji), default
props, property schema (drives the property panel), and export renderer.

Property schema field kinds: text, textarea, checkbox, select, options-list
(add/remove/edit option rows for select/radio/checkbox groups).

Common props: label, name, placeholder, required, helpText where applicable.
Heading: text + level (h1–h4). Button: text + type (submit/button/reset).

## Canvas & rows

- "행 추가" button opens a column-layout picker: 1, 2 (1/2+1/2), 3, 4,
  1/3+2/3, 2/3+1/3.
- Rows can be deleted (with their contents) and reordered via drag handle.
- Empty columns show a dashed drop hint.

## Drag & drop

HTML5 native DnD API.

- Palette item → column: inserts new element with default props at drop index.
- Canvas element → any column: moves the element (reorder within or across columns).
- Drop indicator: a horizontal insertion line inside the target column showing
  the exact insert position; column highlights while dragged over.
- Row drag handle reorders rows with an analogous row-level indicator.
- dataTransfer carries `{kind: "palette"|"element"|"row", type?, id?}` as JSON.

## Selection & property panel

Click an element on canvas → selected (visible outline), property panel shows
its schema-driven form. Edits apply immediately to state and re-render.
Element toolbar on hover/selection: duplicate, delete. Clicking empty canvas
deselects. Deleting the selected element clears selection.

## Toolbar

Undo · Redo · Preview toggle · 코드 보기 (export modal) · 초기화 (confirm dialog).

## Preview

Toggle replaces canvas with an `<iframe srcdoc>` containing the exact
codegen output (HTML+CSS+JS inlined), so preview always matches export.

## Code generation

- **HTML**: semantic `<form>`; rows become `<div class="form-row">`, columns
  `<div class="form-col" style="--col: <fraction>">`; labels tied to inputs via
  `for`/`id`; fieldset/legend for radio/checkbox groups; required attributes.
- **CSS**: clean standalone stylesheet for the generated form — flex-based rows
  with column fractions, responsive collapse to single column under 640px,
  neutral modern styling.
- **JS**: form submit handler skeleton: preventDefault, HTML5 validity check,
  collects values into an object via FormData, `console.log`s it, with a
  clearly marked TODO for the user's own submit logic.
- Export modal: tabs (HTML / CSS / JS), per-tab 복사 button, "HTML 파일 다운로드"
  button producing one self-contained .html file (CSS in `<style>`, JS in
  `<script>`), generated via Blob + anchor download.

## Error handling / edge cases

- Empty form export: allowed, generates an empty form scaffold.
- Deleting a row/element while selected: selection cleared safely.
- Options list must keep ≥1 option (delete disabled on last one).
- Duplicate `name` values are the user's responsibility (no validation in v1).
- Reset asks for confirmation via `confirm()`.

## Non-goals (v1)

Free positioning, localStorage persistence, nested rows, custom themes for
generated code, server integration, mobile editing UI (editor targets desktop;
the *generated form* is responsive).

## Testing / verification

Manual verification via local preview: drag each component type in, edit
properties, reorder within/across columns, reorder rows, undo/redo chains,
preview matches export, download produces a working standalone file.
