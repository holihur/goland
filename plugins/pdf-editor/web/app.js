import { PluginConsole, icon, escapeHTML } from "/plugin-ui.v1.js";

const STYLES = `
  .pc-body { padding: 0; overflow: hidden; }
  :host { background: var(--pc-bg); }
  .pdf { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
  .pdf-bar { display: flex; align-items: center; gap: 4px; min-height: 37px; padding: 0 8px; border-bottom: 1px solid var(--pc-border); background: color-mix(in srgb, var(--pc-panel) 70%, transparent); }
  .pdf-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "JetBrains Mono", monospace; font-size: 11px; }
  .pdf-nav { display: flex; align-items: center; gap: 2px; margin-left: auto; }
  .pdf-page { width: 48px; height: 25px; border: 1px solid var(--pc-border); border-radius: 6px; background: var(--pc-bg); color: var(--pc-fg); text-align: center; font: 10px/1 monospace; }
  .pdf-page:focus { outline: none; border-color: var(--pc-primary); }
  .pdf-body { display: flex; flex: 1; min-height: 0; }
  .pdf-side { display: flex; width: 190px; flex: none; flex-direction: column; border-right: 1px solid var(--pc-border); background: color-mix(in srgb, var(--pc-panel) 45%, transparent); }
  .pdf-side[hidden] { display: none; }
  .pdf-side-head { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 9px; border-bottom: 1px solid var(--pc-border); color: var(--pc-muted); font-size: 9px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
  .pdf-block { display: flex; gap: 6px; padding: 8px; border-bottom: 1px solid var(--pc-border); }
  .pdf-block input { width: 100%; height: 27px; border: 1px solid var(--pc-border); border-radius: 6px; background: var(--pc-bg); color: var(--pc-fg); padding: 0 7px; font: 10px monospace; }
  .pdf-list { flex: 1; min-height: 0; overflow: auto; padding: 5px; }
  .pdf-bookmark { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 7px; border: 0; border-radius: 6px; background: transparent; color: var(--pc-muted); text-align: left; font: inherit; font-size: 10px; cursor: pointer; }
  .pdf-bookmark:hover { background: var(--pc-accent); color: var(--pc-fg); }
  .pdf-bookmark .pc-icon { color: var(--pc-primary); }
  .pdf-bookmark span { flex: 1; }
  .pdf-bookmark button { border: 0; background: transparent; color: var(--pc-muted); cursor: pointer; padding: 2px; }
  .pdf-bookmark button:hover { color: var(--pc-danger); }
  .pdf-empty { padding: 12px 8px; color: var(--pc-muted); font-size: 9px; line-height: 1.5; text-align: center; }
  .pdf-frame { flex: 1; width: 100%; min-width: 0; min-height: 0; border: 0; background: white; }
  .pdf-hint { color: var(--pc-muted); font-size: 9px; white-space: nowrap; }
`;

export const tagName = "goland-pdf-editor";

export default class PdfEditor extends PluginConsole {
  static styles = STYLES;

  get consoleEnabled() { return false; }

  render() {
    const name = escapeHTML(this.api?.name ?? "document.pdf");
    return `
      <div class="pdf">
        <div class="pdf-bar">
          <span class="pdf-name" title="${name}">${name}</span>
          <span class="pdf-hint" data-pdf-hint></span>
          <div class="pdf-nav">
            <button class="pc-icon-btn" data-pdf="toggle" title="Toggle bookmarks" aria-label="Toggle bookmarks">${icon("bookmark", 13)}</button>
            <button class="pc-icon-btn" data-pdf="prev" title="Previous page" aria-label="Previous page">${icon("chevron", 13)}</button>
            <input class="pdf-page" data-pdf-page type="number" min="1" value="1" aria-label="Page number" />
            <button class="pc-icon-btn" data-pdf="next" title="Next page" aria-label="Next page">${icon("chevron", 13)}</button>
            <button class="pc-btn ghost" data-pdf="add" title="Bookmark current page">${icon("plus", 12)} Bookmark</button>
            <a class="pc-icon-btn" href="${escapeHTML(this.api?.url ?? "")}" target="_blank" rel="noreferrer" title="Open original">${icon("external", 13)}</a>
          </div>
        </div>
        <div class="pdf-body">
          <aside class="pdf-side" data-pdf-side>
            <div class="pdf-side-head">${icon("bookmark", 12)} Page bookmarks</div>
            <div class="pdf-block">
              <input data-pdf-label placeholder="Label (optional)" aria-label="Bookmark label" />
            </div>
            <div class="pdf-list" data-pdf-list></div>
          </aside>
          <iframe class="pdf-frame" data-pdf-frame title="${name}"></iframe>
        </div>
      </div>`;
  }

  bind() {
    this.$frame = this.shadowRoot.querySelector("[data-pdf-frame]");
    this.$side = this.shadowRoot.querySelector("[data-pdf-side]");
    this.$list = this.shadowRoot.querySelector("[data-pdf-list]");
    this.$page = this.shadowRoot.querySelector("[data-pdf-page]");
    this.$hint = this.shadowRoot.querySelector("[data-pdf-hint]");
    this.page = 1;
    this.bookmarks = this.loadBookmarks();
    this.$frame.src = this.pageURL(this.page);
    this.$hint.textContent = `${this.bookmarks.length} bookmark${this.bookmarks.length === 1 ? "" : "s"}`;
    this.shadowRoot.querySelector('[data-pdf="toggle"]').addEventListener("click", () => {
      this.$side.hidden = !this.$side.hidden;
    });
    this.shadowRoot.querySelector('[data-pdf="prev"]').addEventListener("click", () => this.go(Math.max(1, this.page - 1)));
    this.shadowRoot.querySelector('[data-pdf="next"]').addEventListener("click", () => this.go(this.page + 1));
    this.shadowRoot.querySelector('[data-pdf="add"]').addEventListener("click", () => this.addBookmark());
    this.$page.addEventListener("change", () => this.go(Math.max(1, Number(this.$page.value) || 1)));
    this.renderBookmarks();
  }

  onApi(api) {
    if (!this.$frame || this._path === api.path) return;
    this._path = api.path;
    this.bookmarks = this.loadBookmarks();
    this.$frame.src = this.pageURL(this.page);
    this.renderBookmarks();
  }

  storageKey() {
    return `goland.plugin.pdf.bookmarks.${this.api?.workspace?.id ?? "workspace"}.${encodeURIComponent(this.api?.path ?? "")}`;
  }

  loadBookmarks() {
    try {
      const raw = localStorage.getItem(this.storageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && Number.isInteger(item.page) && item.page > 0)
        .map((item) => ({ page: item.page, label: typeof item.label === "string" ? item.label : "" }));
    } catch {
      return [];
    }
  }

  saveBookmarks() {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(this.bookmarks));
    } catch {
      // Ignore storage quota failures.
    }
    this.$hint.textContent = `${this.bookmarks.length} bookmark${this.bookmarks.length === 1 ? "" : "s"}`;
  }

  pageURL(page) {
    const url = this.api?.url ?? "";
    return `${url}#page=${Math.max(1, page)}&zoom=page-width&toolbar=1`;
  }

  go(page) {
    this.page = Math.max(1, page);
    this.$page.value = String(this.page);
    this.$frame.src = this.pageURL(this.page);
  }

  addBookmark() {
    const label = this.shadowRoot.querySelector("[data-pdf-label]");
    if (this.bookmarks.some((item) => item.page === this.page)) {
      this.api?.notify?.("info", `Page ${this.page} is already bookmarked.`);
      return;
    }
    this.bookmarks = [...this.bookmarks, { page: this.page, label: label.value.trim() }].sort((a, b) => a.page - b.page);
    label.value = "";
    this.saveBookmarks();
    this.renderBookmarks();
  }

  removeBookmark(page) {
    this.bookmarks = this.bookmarks.filter((item) => item.page !== page);
    this.saveBookmarks();
    this.renderBookmarks();
  }

  renderBookmarks() {
    if (!this.$list) return;
    if (this.bookmarks.length === 0) {
      this.$list.innerHTML = `<div class="pdf-empty">No page bookmarks yet. Navigate to a page and choose Bookmark.</div>`;
      return;
    }
    this.$list.innerHTML = this.bookmarks.map((item) => `
      <div class="pdf-bookmark" data-pdf-goto="${item.page}">
        ${icon("bookmark", 12)}
        <span>${escapeHTML(item.label || `Page ${item.page}`)}</span>
        <button data-pdf-remove="${item.page}" title="Remove bookmark" aria-label="Remove bookmark for page ${item.page}">${icon("x", 11)}</button>
      </div>`).join("");
    for (const row of this.$list.querySelectorAll("[data-pdf-goto]")) {
      row.addEventListener("click", (event) => {
        if (event.target.closest("[data-pdf-remove]")) return;
        this.go(Number(row.dataset.pdfGoto));
      });
    }
    for (const button of this.$list.querySelectorAll("[data-pdf-remove]")) {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.removeBookmark(Number(button.dataset.pdfRemove));
      });
    }
  }
}
