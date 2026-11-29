import { PluginConsole, icon } from "/plugin-ui.v1.js";

const STYLES = `
  .mongo-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
  .mongo-js { min-height: 92px; font-family: "JetBrains Mono", monospace; }
  .mongo-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .mongo-actions .pc-btn.primary { margin-left: auto; }
  .mongo-tip { display: flex; gap: 7px; align-items: flex-start; color: var(--pc-muted); font-size: 9px; line-height: 1.5; }
  .mongo-tip .pc-icon { color: var(--pc-primary); margin-top: 1px; }
  .mongo-grid { display: grid; grid-template-columns: 1fr 150px; gap: 8px; }
  @media (max-width: 380px) { .mongo-grid { grid-template-columns: 1fr; } }
`;

const PRESETS = [
  "db.runCommand({ ping: 1 })",
  "db.getCollectionNames()",
  "db.stats()",
  "db.adminCommand({ listDatabases: 1 })",
];

export const tagName = "goland-mongodb-console";

export default class MongoConsole extends PluginConsole {
  static styles = STYLES;
  static storageKey = "mongodb-console";

  get consoleTitle() { return "MongoDB output"; }
  get emptyText() { return "Ping the server, list collections or evaluate mongosh JavaScript."; }
  get emptyIcon() { return "database"; }

  attr(value) { return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"); }

  render() {
    return `
      <div class="pc-stack">
        <div class="pc-card">
          <div class="pc-card-head">${icon("database", 13)} <span>mongosh</span><span class="pc-badge"><span class="pc-dot"></span> workspace CLI</span></div>
          <div class="mongo-grid">
            <label class="pc-field"><span>JavaScript</span><textarea class="pc-textarea mongo-js" data-mongo-script placeholder="db.users.find().limit(20)" spellcheck="false"></textarea></label>
            <label class="pc-field"><span>Database</span><input class="pc-input" data-mongo-database placeholder="use default" spellcheck="false" /></label>
          </div>
          <div class="mongo-toolbar" style="margin-top:7px">
            ${PRESETS.map((script) => `<button class="pc-chip" data-mongo-preset="${this.attr(script)}">${this.attr(script)}</button>`).join("")}
          </div>
          <div class="mongo-actions">
            <button class="pc-btn ghost" data-plugin-action data-mongo-action="ping">${icon("server", 12)} Ping</button>
            <button class="pc-btn ghost" data-plugin-action data-mongo-action="databases">${icon("files", 12)} Databases</button>
            <button class="pc-btn ghost" data-plugin-action data-mongo-action="collections">${icon("table", 12)} Collections</button>
            <button class="pc-btn ghost" data-plugin-action data-mongo-action="stats">${icon("files", 12)} Stats</button>
            <button class="pc-btn primary" data-plugin-action data-mongo-action="eval">${icon("play", 12)} Run</button>
          </div>
        </div>
        <div class="mongo-tip">${icon("database", 13)}<span>The connection URI and default database are configured in the MongoDB plugin settings. The eval result is printed as relaxed Extended JSON. Ctrl/Cmd+Enter runs the script.</span></div>
      </div>`;
  }

  bind() {
    this.$script = this.shadowRoot.querySelector("[data-mongo-script]");
    this.$database = this.shadowRoot.querySelector("[data-mongo-database]");
    this.$script.value = this.restore("script", "db.runCommand({ ping: 1 })");
    this.$database.value = this.restore("database", "");
    this.$script.addEventListener("input", () => this.persist("script", this.$script.value));
    this.$database.addEventListener("input", () => this.persist("database", this.$database.value));
    for (const button of this.shadowRoot.querySelectorAll("[data-mongo-action]")) {
      button.addEventListener("click", () => this.runAction(button.dataset.mongoAction));
    }
    for (const button of this.shadowRoot.querySelectorAll("[data-mongo-preset]")) {
      button.addEventListener("click", () => {
        this.$script.value = button.dataset.mongoPreset;
        this.persist("script", this.$script.value);
        this.$script.focus();
      });
    }
  }

  primaryAction() { void this.runAction("eval"); }

  async runAction(action) {
    const script = this.$script.value.trim();
    if (action === "eval" && !script) {
      this.notify("warning", "JavaScript is required.");
      return;
    }
    const label = action === "eval" ? "Script" : action === "collections" ? "Collections" : action === "databases" ? "Databases" : action === "stats" ? "Stats" : "Ping";
    await this.run("mongodb.run", { action, script, database: this.$database.value.trim() }, {
      label: `${label}…`,
      successLabel: `${label} finished`,
      errorLabel: `${label} failed`,
    });
  }
}
