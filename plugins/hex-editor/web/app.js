import { PluginConsole, icon, escapeHTML } from "/plugin-ui.v1.js";

const ROW_HEIGHT = 20;
const BYTES_PER_ROW = 16;

const STYLES = `
  .pc-body { padding: 0; overflow: hidden; }
  :host { background: var(--pc-bg); }
  .hx { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
  .hx-bar { display: flex; align-items: center; gap: 7px; min-height: 37px; padding: 0 9px; border-bottom: 1px solid var(--pc-border); background: color-mix(in srgb, var(--pc-panel) 70%, transparent); }
  .hx-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "JetBrains Mono", monospace; font-size: 11px; }
  .hx-meta { color: var(--pc-muted); font-size: 9px; white-space: nowrap; }
  .hx-tools { display: flex; align-items: center; gap: 2px; margin-left: auto; }
  .hx-status { color: var(--pc-muted); font-size: 9px; white-space: nowrap; }
  .hx-status.dirty { color: var(--pc-warning); }
  .hx-scroll { flex: 1; min-height: 0; overflow: auto; outline: none; font-family: "JetBrains Mono", "SFMono-Regular", Consolas, monospace; }
  .hx-inner { position: relative; min-width: max-content; }
  .hx-row { position: absolute; left: 0; display: flex; align-items: center; height: ${ROW_HEIGHT}px; gap: 13px; padding: 0 10px; white-space: nowrap; font-size: 11px; line-height: ${ROW_HEIGHT}px; }
  .hx-row:hover { background: color-mix(in srgb, var(--pc-accent) 40%, transparent); }
  .hx-offset { flex: none; color: var(--pc-muted); user-select: none; }
  .hx-bytes { display: flex; flex: none; gap: 1px; }
  .hx-byte { display: inline-flex; padding: 0 1px; border-radius: 2px; color: var(--pc-fg); cursor: pointer; }
  .hx-byte.cursor { background: color-mix(in srgb, var(--pc-primary) 35%, transparent); }
  .hx-byte .hi, .hx-byte .lo { border-radius: 1px; }
  .hx-byte .nibble { background: var(--pc-primary); color: var(--pc-primary-fg); }
  .hx-ascii { display: flex; flex: none; gap: 0; color: var(--pc-success); border-left: 1px solid var(--pc-border); padding-left: 10px; cursor: pointer; }
  .hx-ascii span { display: inline-block; width: 7px; text-align: center; }
  .hx-ascii span.cursor { background: color-mix(in srgb, var(--pc-primary) 35%, transparent); color: var(--pc-fg); }
  .hx-ascii span.empty { color: var(--pc-muted); }
  .hx-message { display: grid; height: 100%; place-items: center; padding: 20px; color: var(--pc-muted); font-size: 11px; text-align: center; }
  .hx-message.error { color: var(--pc-danger); }
  .hx-help { color: var(--pc-muted); font-size: 9px; white-space: nowrap; }
`;

export const tagName = "goland-hex-editor";

export default class HexEditor extends PluginConsole {
  static styles = STYLES;

  get consoleEnabled() { return false; }

  render() {
    const name = escapeHTML(this.api?.name ?? "binary");
    return `
      <div class="hx">
        <div class="hx-bar">
          <span class="hx-name" title="${name}">${name}</span>
          <span class="hx-meta" data-hx-meta></span>
          <span class="hx-status" data-hx-status></span>
          <div class="hx-tools">
            <button class="pc-icon-btn" data-hx="undo" title="Undo" aria-label="Undo" disabled>${icon("undo", 13)}</button>
            <button class="pc-icon-btn" data-hx="redo" title="Redo" aria-label="Redo" disabled>${icon("redo", 13)}</button>
            <button class="pc-btn primary" data-hx="save" title="Save (Ctrl/Cmd+S)" disabled>${icon("save", 12)} Save</button>
          </div>
        </div>
        <div class="hx-scroll" data-hx-scroll tabindex="0">
          <div class="hx-inner" data-hx-inner></div>
        </div>
        <div class="hx-bar"><span class="hx-help">Hex digits edit the selected byte. Arrows navigate; Ctrl/Cmd+S saves.</span></div>
      </div>`;
  }

  bind() {
    this.$scroll = this.shadowRoot.querySelector("[data-hx-scroll]");
    this.$inner = this.shadowRoot.querySelector("[data-hx-inner]");
    this.$meta = this.shadowRoot.querySelector("[data-hx-meta]");
    this.$status = this.shadowRoot.querySelector("[data-hx-status]");
    this.$undo = this.shadowRoot.querySelector('[data-hx="undo"]');
    this.$redo = this.shadowRoot.querySelector('[data-hx="redo"]');
    this.$save = this.shadowRoot.querySelector('[data-hx="save"]');
    this.bytes = new Uint8Array();
    this.etag = "";
    this.cursor = 0;
    this.nibble = 0;
    this.dirty = false;
    this.undoStack = [];
    this.redoStack = [];
    this.$scroll.addEventListener("scroll", () => this.renderVisible(), { passive: true });
    this.$scroll.addEventListener("keydown", (event) => this.onKey(event));
    this.$inner.addEventListener("click", (event) => {
      const target = event.target.closest("[data-offset]");
      if (!target) return;
      this.cursor = Math.min(this.bytes.length - 1, Number(target.dataset.offset));
      this.nibble = 0;
      this.$scroll.focus();
      this.renderVisible();
    });
    this.$undo.addEventListener("click", () => this.undo());
    this.$redo.addEventListener("click", () => this.redo());
    this.$save.addEventListener("click", () => void this.save());
    void this.load();
  }

  onApi(api) {
    if (!this.$scroll || this._path === api.path) return;
    this._path = api.path;
    void this.load();
  }

  async load() {
    if (!this.api?.read) return;
    this.$inner.innerHTML = `<div class="hx-message">Loading binary…</div>`;
    try {
      const result = await this.api.read();
      this.bytes = result.data;
      this.etag = result.etag;
      this.cursor = 0;
      this.nibble = 0;
      this.dirty = false;
      this.undoStack = [];
      this.redoStack = [];
      this.$meta.textContent = `${this.bytes.length.toLocaleString()} bytes`;
      this.renderVisible();
      this.updateButtons();
      this.setStatus("Ready", "");
    } catch (error) {
      this.$inner.innerHTML = `<div class="hx-message error">${icon("alert", 20)}<div>${escapeHTML(error?.message || "Could not read this file.")}</div></div>`;
    }
  }

  setStatus(text, tone = "") {
    if (!this.$status) return;
    this.$status.textContent = text;
    this.$status.className = `hx-status ${tone}`;
  }

  updateButtons() {
    this.$undo.disabled = this.undoStack.length === 0;
    this.$redo.disabled = this.redoStack.length === 0;
    this.$save.disabled = !this.dirty;
    this.setStatus(this.dirty ? "Unsaved changes" : "Saved", this.dirty ? "dirty" : "");
    this.$meta.textContent = `${this.bytes.length.toLocaleString()} bytes · offset 0x${this.cursor.toString(16).toUpperCase()}`;
  }

  renderVisible() {
    if (!this.$scroll || !this.$inner || this.bytes.length === 0) {
      if (this.$inner && this.bytes.length === 0) this.$inner.innerHTML = `<div class="hx-message">This file is empty.</div>`;
      return;
    }
    const top = Math.max(0, this.$scroll.scrollTop - ROW_HEIGHT);
    const start = Math.floor(top / ROW_HEIGHT);
    const end = Math.min(Math.ceil(this.bytes.length / BYTES_PER_ROW), start + Math.ceil(this.$scroll.clientHeight / ROW_HEIGHT) + 4);
    this.$inner.style.height = `${Math.ceil(this.bytes.length / BYTES_PER_ROW) * ROW_HEIGHT}px`;
    const rows = [];
    for (let row = start; row < end; row += 1) {
      rows.push(this.rowHTML(row));
    }
    this.$inner.innerHTML = rows.join("");
    this.updateButtons();
  }

  rowHTML(row) {
    const offset = row * BYTES_PER_ROW;
    const hex = [];
    const ascii = [];
    for (let index = 0; index < BYTES_PER_ROW; index += 1) {
      const at = offset + index;
      const byte = this.bytes[at];
      const empty = at >= this.bytes.length;
      const value = empty ? 0 : byte;
      const high = value.toString(16).padStart(2, "0")[0];
      const low = value.toString(16).padStart(2, "0")[1];
      const cursor = at === this.cursor && !empty;
      const cursorClass = cursor ? " cursor" : "";
      hex.push(`<span class="hx-byte${cursorClass}" data-offset="${at}"><span class="hi${cursor && this.nibble === 0 ? " nibble" : ""}">${high}</span><span class="lo${cursor && this.nibble === 1 ? " nibble" : ""}">${low}</span></span>`);
      const char = empty ? " " : value >= 32 && value <= 126 ? String.fromCharCode(value) : ".";
      ascii.push(`<span class="${cursor ? "cursor" : ""}${empty ? " empty" : ""}" data-offset="${at}">${escapeHTML(char)}</span>`);
    }
    return `<div class="hx-row" style="top:${row * ROW_HEIGHT}px">
      <span class="hx-offset">${offset.toString(16).padStart(8, "0").toUpperCase()}</span>
      <span class="hx-bytes">${hex.join("")}</span>
      <span class="hx-ascii">${ascii.join("")}</span>
    </div>`;
  }

  onKey(event) {
    if (event.defaultPrevented) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      void this.save();
      return;
    }
    if (this.bytes.length === 0) return;
    let next = this.cursor;
    if (event.key === "ArrowLeft") next -= 1;
    else if (event.key === "ArrowRight") next += 1;
    else if (event.key === "ArrowUp") next -= BYTES_PER_ROW;
    else if (event.key === "ArrowDown") next += BYTES_PER_ROW;
    else if (event.key === "Home") next = this.cursor - (this.cursor % BYTES_PER_ROW);
    else if (event.key === "End") next = this.cursor - (this.cursor % BYTES_PER_ROW) + BYTES_PER_ROW - 1;
    else if (event.key === "PageUp") next -= BYTES_PER_ROW * 20;
    else if (event.key === "PageDown") next += BYTES_PER_ROW * 20;
    else if (/^[0-9a-f]$/i.test(event.key)) {
      event.preventDefault();
      const digit = Number.parseInt(event.key, 16);
      const current = this.bytes[this.cursor];
      const updated = this.nibble === 0 ? (current & 0x0f) | (digit << 4) : (current & 0xf0) | digit;
      this.applyByte(this.cursor, updated);
      this.nibble = this.nibble === 0 ? 1 : 0;
      if (this.nibble === 0) this.cursor = Math.min(this.bytes.length - 1, this.cursor + 1);
      this.ensureVisible();
      this.renderVisible();
      return;
    } else {
      return;
    }
    event.preventDefault();
    this.cursor = Math.max(0, Math.min(this.bytes.length - 1, next));
    this.nibble = 0;
    this.ensureVisible();
    this.renderVisible();
  }

  applyByte(offset, value) {
    if (offset < 0 || offset >= this.bytes.length || this.bytes[offset] === value) return;
    const before = this.bytes[offset];
    this.bytes[offset] = value;
    this.undoStack.push({ offset, before, after: value });
    if (this.undoStack.length > 500) this.undoStack.shift();
    this.redoStack = [];
    this.dirty = true;
  }

  undo() {
    const action = this.undoStack.pop();
    if (!action) return;
    this.bytes[action.offset] = action.before;
    this.redoStack.push(action);
    this.cursor = action.offset;
    this.nibble = 0;
    this.dirty = true;
    this.ensureVisible();
    this.renderVisible();
  }

  redo() {
    const action = this.redoStack.pop();
    if (!action) return;
    this.bytes[action.offset] = action.after;
    this.undoStack.push(action);
    this.cursor = action.offset;
    this.nibble = 0;
    this.dirty = true;
    this.ensureVisible();
    this.renderVisible();
  }

  ensureVisible() {
    const rowTop = Math.floor(this.cursor / BYTES_PER_ROW) * ROW_HEIGHT;
    if (rowTop < this.$scroll.scrollTop) this.$scroll.scrollTop = rowTop;
    else if (rowTop + ROW_HEIGHT > this.$scroll.scrollTop + this.$scroll.clientHeight) {
      this.$scroll.scrollTop = rowTop + ROW_HEIGHT - this.$scroll.clientHeight;
    }
  }

  async save() {
    if (!this.dirty || !this.api?.save) return;
    this.$save.disabled = true;
    this.setStatus("Saving…", "");
    try {
      const result = await this.api.save(this.bytes, this.etag);
      this.etag = result.etag;
      this.dirty = false;
      this.updateButtons();
      this.api.notify?.("info", `Saved ${this.api.name}`);
    } catch (error) {
      this.updateButtons();
      this.api.notify?.("error", error?.message || "Could not save binary file");
    }
  }
}
