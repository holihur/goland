import { PluginConsole, icon } from "/plugin-ui.v1.js";

const STYLES = `
  .redis-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .redis-grid .pc-action { min-height: 40px; }
  .redis-grid .pc-action span { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .redis-grid .pc-action small { color: var(--pc-muted); font-size: 8px; font-weight: 400; }
  .redis-form[hidden] { display: none; }
  .redis-actions { display: flex; gap: 6px; align-items: center; margin-top: 11px; }
  .redis-actions .pc-btn.primary { margin-left: auto; }
  .redis-tip { display: flex; gap: 7px; align-items: flex-start; color: var(--pc-muted); font-size: 9px; line-height: 1.5; }
  .redis-tip .pc-icon { color: var(--pc-primary); margin-top: 1px; }
  .redis-presets { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
`;

const ACTIONS = [
  { id: "ping", label: "Ping", hint: "Check connectivity", icon: "server", simple: true },
  { id: "info", label: "Server info", hint: "INFO output", icon: "files", form: true },
  { id: "dbsize", label: "DBSIZE", hint: "Keys in current DB", icon: "table", simple: true },
  { id: "scan", label: "Scan keys", hint: "Pattern match", icon: "search", form: true },
  { id: "get", label: "Get key", hint: "Fetch one value", icon: "database", form: true },
  { id: "command", label: "Command", hint: "Run redis-cli", icon: "terminal", form: true },
];

const FORMS = {
  info: [["section", "Section (optional)", "server"]],
  scan: [["pattern", "Match pattern", "*"]],
  get: [["key", "Key", "session:"]],
  command: [["command", "redis-cli command", "GET session:1"]],
};

const PRESETS = {
  info: ["server", "memory", "clients", "stats", "keyspace"],
  scan: ["*", "user:*", "session:*"],
  command: ["DBSIZE", "KEYS *", "INFO keyspace", "TTL session:1"],
};

export const tagName = "goland-redis-console";

export default class RedisConsole extends PluginConsole {
  static styles = STYLES;
  static storageKey = "redis-console";

  get consoleTitle() { return "Redis output"; }
  get emptyText() { return "Choose an action to inspect Redis, or run a redis-cli command."; }
  get emptyIcon() { return "database"; }

  render() {
    return `
      <div class="pc-stack">
        <div class="pc-card">
          <div class="pc-card-head">${icon("database", 13)} <span>Redis</span><span class="pc-badge"><span class="pc-dot"></span> workspace CLI</span></div>
          <div class="redis-grid">
            ${ACTIONS.map((action) => `
              <button class="pc-action" data-plugin-action data-redis-action="${action.id}" aria-pressed="false">
                ${icon(action.icon, 14)}
                <span><strong>${action.label}</strong><small>${action.hint}</small></span>
              </button>`).join("")}
          </div>
        </div>
        <div class="pc-card redis-form" data-redis-form-card hidden>
          <div class="pc-card-head">${icon("settings", 13)} <span data-redis-form-title>Options</span></div>
          <div class="pc-grid" data-redis-form></div>
          <div class="redis-actions">
            <button class="pc-btn primary" data-plugin-action data-redis-run>${icon("play", 12)} Run</button>
          </div>
        </div>
        <div class="redis-tip">${icon("database", 13)}<span>Connection settings and credentials are managed in the Redis plugin settings. Passwords are passed via REDISCLI_AUTH and never appear in command arguments.</span></div>
      </div>`;
  }

  bind() {
    this.$active = "ping";
    this.$formCard = this.shadowRoot.querySelector("[data-redis-form-card]");
    this.$form = this.shadowRoot.querySelector("[data-redis-form]");
    this.$formTitle = this.shadowRoot.querySelector("[data-redis-form-title]");
    this.shadowRoot.querySelector("[data-redis-run]").addEventListener("click", () => this.runActive());
    for (const button of this.shadowRoot.querySelectorAll("[data-redis-action]")) {
      button.addEventListener("click", () => this.choose(button.dataset.redisAction));
    }
    this.choose("ping", false);
  }

  choose(action, run = true) {
    const definition = ACTIONS.find((item) => item.id === action);
    if (!definition) return;
    for (const button of this.shadowRoot.querySelectorAll("[data-redis-action]")) {
      button.setAttribute("aria-pressed", String(button.dataset.redisAction === action));
    }
    this.$active = action;
    this.$formCard.hidden = !definition.form;
    if (definition.form) {
      this.renderForm(action);
      if (run) this.$form.querySelector("input")?.focus();
      return;
    }
    if (run) void this.runAction(action, definition);
  }

  renderForm(action) {
    const fields = FORMS[action] ?? [];
    this.$form.innerHTML = fields.map(([key, label, placeholder]) => {
      const value = this.restore(`field.${action}.${key}`, placeholder);
      return `<label class="pc-field span-2"><span>${label}</span><input class="pc-input" data-redis-input="${key}" value="${this.attr(value)}" placeholder="${this.attr(placeholder)}" spellcheck="false" /></label>`;
    }).join("");
    const presets = PRESETS[action] ?? [];
    if (presets.length) {
      this.$form.insertAdjacentHTML("beforeend", `<div class="redis-presets">${presets.map((preset) => `<button class="pc-chip" data-redis-preset="${this.attr(preset)}">${this.attr(preset)}</button>`).join("")}</div>`);
      for (const button of this.$form.querySelectorAll("[data-redis-preset]")) {
        button.addEventListener("click", () => {
          const input = this.$form.querySelector("input");
          if (!input) return;
          input.value = button.dataset.redisPreset;
          this.persist(`field.${action}.${input.dataset.redisInput}`, input.value);
          input.focus();
        });
      }
    }
    for (const input of this.$form.querySelectorAll("[data-redis-input]")) {
      input.addEventListener("input", () => this.persist(`field.${action}.${input.dataset.redisInput}`, input.value));
    }
  }

  attr(value) { return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"); }

  primaryAction() { void this.runActive(); }

  async runActive() {
    return this.runAction(this.$active, ACTIONS.find((item) => item.id === this.$active));
  }

  async runAction(action, definition = ACTIONS.find((item) => item.id === action)) {
    const inputs = { action };
    for (const input of this.shadowRoot.querySelectorAll("[data-redis-input]")) {
      inputs[input.dataset.redisInput] = input.value;
    }
    if (action === "get" && !String(inputs.key || "").trim()) {
      this.notify("warning", "Key is required.");
      return;
    }
    if (action === "command" && !String(inputs.command || "").trim()) {
      this.notify("warning", "Command is required.");
      return;
    }
    const label = definition?.label ?? action;
    await this.run("redis.run", inputs, {
      label: `${label}…`,
      successLabel: `${label} finished`,
      errorLabel: `${label} failed`,
    });
  }
}
