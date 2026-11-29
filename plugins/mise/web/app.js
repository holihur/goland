import { PluginConsole, icon } from "/plugin-ui.v1.js";

const STYLES = `
  .mise-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .mise-grid .pc-action { min-height: 40px; }
  .mise-grid .pc-action span { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .mise-grid .pc-action small { color: var(--pc-muted); font-size: 8px; font-weight: 400; }
  .mise-card[hidden] { display: none; }
  .mise-actions { display: flex; gap: 6px; align-items: center; margin-top: 11px; }
  .mise-actions .pc-btn.primary { margin-left: auto; }
  .mise-tip { display: flex; gap: 7px; align-items: flex-start; color: var(--pc-muted); font-size: 9px; line-height: 1.5; }
  .mise-tip .pc-icon { color: var(--pc-primary); margin-top: 1px; }
`;

const ACTIONS = [
  { id: "tasks", label: "Tasks", hint: "List workspace tasks", icon: "list", simple: true },
  { id: "tools", label: "Tools", hint: "Installed tool versions", icon: "package", simple: true },
  { id: "outdated", label: "Outdated", hint: "Available updates", icon: "arrow-up", simple: true },
  { id: "version", label: "Version", hint: "mise CLI version", icon: "server", simple: true },
  { id: "run", label: "Run task", hint: "Execute a mise task", icon: "play", form: true },
  { id: "install", label: "Install tools", hint: "Resolve mise.toml", icon: "download", simple: true },
];

export const tagName = "goland-mise-console";

export default class MiseConsole extends PluginConsole {
  static styles = STYLES;
  static storageKey = "mise-console";

  get consoleTitle() { return "mise output"; }
  get emptyText() { return "List tasks or run a dev task through mise. Output appears here."; }
  get emptyIcon() { return "package"; }

  render() {
    return `
      <div class="pc-stack">
        <div class="pc-card">
          <div class="pc-card-head">${icon("package", 13)} <span>mise</span><span class="pc-badge"><span class="pc-dot"></span> workspace</span></div>
          <div class="mise-grid">
            ${ACTIONS.map((action) => `
              <button class="pc-action" data-plugin-action data-mise-action="${action.id}" aria-pressed="false">
                ${icon(action.icon, 14)}
                <span><strong>${action.label}</strong><small>${action.hint}</small></span>
              </button>`).join("")}
          </div>
        </div>
        <div class="pc-card mise-card" data-mise-form-card hidden>
          <div class="pc-card-head">${icon("play", 13)} <span>Run a task</span></div>
          <div class="pc-grid">
            <label class="pc-field"><span>Task</span><input class="pc-input" data-mise-input="task" placeholder="dev" spellcheck="false" /></label>
            <label class="pc-field"><span>Arguments</span><input class="pc-input" data-mise-input="args" placeholder="--watch" spellcheck="false" /></label>
          </div>
          <div class="mise-actions">
            <button class="pc-btn primary" data-plugin-action data-mise-run>${icon("play", 12)} Run task</button>
          </div>
        </div>
        <div class="mise-tip">${icon("package", 13)}<span>Commands run in the workspace root with the workspace Unix user. Long output is capped and can be copied or cleared from the console.</span></div>
      </div>`;
  }

  bind() {
    this.$active = "tasks";
    this.$formCard = this.shadowRoot.querySelector("[data-mise-form-card]");
    this.shadowRoot.querySelector("[data-mise-run]").addEventListener("click", () => this.runActive());
    for (const button of this.shadowRoot.querySelectorAll("[data-mise-action]")) {
      button.addEventListener("click", () => this.choose(button.dataset.miseAction));
    }
    for (const input of this.shadowRoot.querySelectorAll("[data-mise-input]")) {
      this.remember(input, `field.${input.dataset.miseInput}`);
    }
    this.choose("tasks", false);
  }

  choose(action, run = true) {
    const definition = ACTIONS.find((item) => item.id === action);
    if (!definition) return;
    for (const button of this.shadowRoot.querySelectorAll("[data-mise-action]")) {
      button.setAttribute("aria-pressed", String(button.dataset.miseAction === action));
    }
    this.$active = action;
    this.$formCard.hidden = !definition.form;
    if (definition.form) {
      if (run) this.shadowRoot.querySelector('[data-mise-input="task"]').focus();
      return;
    }
    if (run) void this.runAction(action, definition);
  }

  primaryAction() { void this.runActive(); }

  async runActive() {
    const action = this.$active === "run" ? "run" : this.$active;
    return this.runAction(action, ACTIONS.find((item) => item.id === action));
  }

  async runAction(action, definition = ACTIONS.find((item) => item.id === action)) {
    const inputs = { action };
    for (const input of this.shadowRoot.querySelectorAll("[data-mise-input]")) {
      inputs[input.dataset.miseInput] = input.value;
    }
    if (action === "run" && !String(inputs.task || "").trim()) {
      this.notify("warning", "Task name is required.");
      return;
    }
    const command = action === "run" ? "mise.run.task" : "mise.run";
    const label = definition?.label ?? action;
    await this.run(command, inputs, {
      label: `${label}…`,
      successLabel: action === "run" ? "Task finished" : `${label} finished`,
      errorLabel: `${label} failed`,
    });
  }
}
