import { PluginConsole, icon, escapeHTML } from "/plugin-ui.v1.js";

const STYLES = `
  .pc-body { padding: 0; overflow: hidden; }
  :host { background: var(--pc-bg); }
  .iv { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
  .iv-bar { display: flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 10px; border-bottom: 1px solid var(--pc-border); background: color-mix(in srgb, var(--pc-panel) 70%, transparent); }
  .iv-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "JetBrains Mono", monospace; font-size: 11px; }
  .iv-meta { color: var(--pc-muted); font-size: 9px; white-space: nowrap; }
  .iv-tools { display: flex; align-items: center; gap: 2px; margin-left: auto; }
  .iv-zoom { min-width: 42px; text-align: center; color: var(--pc-muted); font-size: 10px; font-family: monospace; }
  .iv-stage { position: relative; flex: 1; min-height: 0; overflow: auto; background-color: var(--pc-bg); background-image: linear-gradient(45deg, hsl(var(--muted) / .45) 25%, transparent 25%), linear-gradient(-45deg, hsl(var(--muted) / .45) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, hsl(var(--muted) / .45) 75%), linear-gradient(-45deg, transparent 75%, hsl(var(--muted) / .45) 75%); background-position: 0 0, 0 8px, 8px -8px, -8px 0; background-size: 16px 16px; }
  .iv-canvas { display: flex; min-width: 100%; min-height: 100%; align-items: center; justify-content: center; }
  .iv-image { display: block; max-width: none; border-radius: 3px; box-shadow: 0 8px 30px hsl(0 0% 0% / .35); }
  .iv-image.fit { max-width: 100%; max-height: 100%; object-fit: contain; }
  .iv-error { display: grid; height: 100%; place-items: center; padding: 20px; color: var(--pc-danger); font-size: 11px; text-align: center; }
  .iv-link { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 6px; color: var(--pc-muted); text-decoration: none; }
  .iv-link:hover { color: var(--pc-fg); background: var(--pc-accent); }
`;

export const tagName = "goland-image-viewer";

export default class ImageViewer extends PluginConsole {
  static styles = STYLES;

  get consoleEnabled() { return false; }

  render() {
    const name = escapeHTML(this.api?.name ?? "image");
    const url = escapeHTML(this.api?.url ?? "");
    return `
      <div class="iv">
        <div class="iv-bar">
          <span class="iv-name" title="${name}">${name}</span>
          <span class="iv-meta" data-iv-meta></span>
          <div class="iv-tools">
            <button class="pc-icon-btn" data-iv="out" title="Zoom out" aria-label="Zoom out">${icon("minus", 13)}</button>
            <span class="iv-zoom" data-iv-zoom>Fit</span>
            <button class="pc-icon-btn" data-iv="in" title="Zoom in" aria-label="Zoom in">${icon("plus", 13)}</button>
            <button class="pc-icon-btn" data-iv="fit" title="Fit to window" aria-label="Fit to window">${icon("maximize", 13)}</button>
            <a class="iv-link" data-iv="open" href="${url}" target="_blank" rel="noreferrer" title="Open original">${icon("external", 13)}</a>
          </div>
        </div>
        <div class="iv-stage" data-iv-stage>
          <div class="iv-canvas">
            <img class="iv-image fit" data-iv-image alt="${name}" src="${url}" />
          </div>
        </div>
      </div>`;
  }

  bind() {
    this.$stage = this.shadowRoot.querySelector("[data-iv-stage]");
    this.$image = this.shadowRoot.querySelector("[data-iv-image]");
    this.$meta = this.shadowRoot.querySelector("[data-iv-meta]");
    this.$zoom = this.shadowRoot.querySelector("[data-iv-zoom]");
    this.zoom = 1;
    this.fit = true;
    this.shadowRoot.querySelector('[data-iv="in"]').addEventListener("click", () => this.setZoom(this.zoom * 1.25));
    this.shadowRoot.querySelector('[data-iv="out"]').addEventListener("click", () => this.setZoom(this.zoom / 1.25));
    this.shadowRoot.querySelector('[data-iv="fit"]').addEventListener("click", () => this.setFit());
    this.$image.addEventListener("load", () => {
      this.$meta.textContent = `${this.$image.naturalWidth} × ${this.$image.naturalHeight}`;
      this.shadowRoot.querySelector('[data-iv="open"]').href = this.api?.url ?? "";
    });
    this.$image.addEventListener("error", () => {
      this.$stage.innerHTML = `<div class="iv-error">${icon("alert", 20)}<div>Could not load this image.</div></div>`;
    });
  }

  setFit() {
    this.fit = true;
    this.$image.classList.add("fit");
    this.$image.style.width = "";
    this.$zoom.textContent = "Fit";
  }

  setZoom(value) {
    this.fit = false;
    this.zoom = Math.min(8, Math.max(0.1, value));
    this.$image.classList.remove("fit");
    this.$image.style.width = `${Math.round(this.zoom * 100)}%`;
    this.$zoom.textContent = `${Math.round(this.zoom * 100)}%`;
  }
}
