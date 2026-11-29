import { PluginConsole, icon } from "/plugin-ui.v1.js";

const STYLES = `
  .mysql-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
  .mysql-sql { min-height: 92px; font-family: "JetBrains Mono", monospace; }
  .mysql-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .mysql-actions .pc-btn.primary { margin-left: auto; }
  .mysql-tip { display: flex; gap: 7px; align-items: flex-start; color: var(--pc-muted); font-size: 9px; line-height: 1.5; }
  .mysql-tip .pc-icon { color: var(--pc-primary); margin-top: 1px; }
  .mysql-grid { display: grid; grid-template-columns: 1fr 120px; gap: 8px; }
  @media (max-width: 380px) { .mysql-grid { grid-template-columns: 1fr; } }
`;

const PRESETS = ["SELECT VERSION();", "SHOW DATABASES;", "SHOW TABLES;", "SELECT NOW();"];

export const tagName = "goland-mysql-console";

export default class MySQLConsole extends PluginConsole {
  static styles = STYLES;
  static storageKey = "mysql-console";

  get consoleTitle() { return "MySQL output"; }
  get emptyText() { return "Run SQL, list databases or inspect tables. Results stream into the output below."; }
  get emptyIcon() { return "database"; }

  render() {
    return `
      <div class="pc-stack">
        <div class="pc-card">
          <div class="pc-card-head">${icon("database", 13)} <span>Query</span><span class="pc-badge"><span class="pc-dot"></span> workspace CLI</span></div>
          <div class="mysql-grid">
            <label class="pc-field"><span>SQL</span><textarea class="pc-textarea mysql-sql" data-mysql-sql placeholder="SELECT * FROM users LIMIT 20;" spellcheck="false"></textarea></label>
            <label class="pc-field"><span>Database</span><input class="pc-input" data-mysql-database placeholder="use default" spellcheck="false" /></label>
          </div>
          <div class="mysql-toolbar" style="margin-top:7px">
            ${PRESETS.map((sql) => `<button class="pc-chip" data-mysql-preset="${this.attr(sql)}">${this.attr(sql.replace(";", ""))}</button>`).join("")}
          </div>
          <div class="mysql-actions">
            <button class="pc-btn ghost" data-plugin-action data-mysql-action="databases">${icon("files", 12)} Databases</button>
            <button class="pc-btn ghost" data-plugin-action data-mysql-action="tables">${icon("table", 12)} Tables</button>
            <button class="pc-btn ghost" data-plugin-action data-mysql-action="version">${icon("server", 12)} Version</button>
            <button class="pc-btn primary" data-plugin-action data-mysql-action="query">${icon("play", 12)} Run query</button>
          </div>
        </div>
        <div class="mysql-tip">${icon("database", 13)}<span>Host, port, user and password are configured in the MySQL plugin settings. Password is passed via MYSQL_PWD. Ctrl/Cmd+Enter runs the current query.</span></div>
      </div>`;
  }

  attr(value) { return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"); }

  bind() {
    this.$sql = this.shadowRoot.querySelector("[data-mysql-sql]");
    this.$database = this.shadowRoot.querySelector("[data-mysql-database]");
    this.$sql.value = this.restore("sql", "SELECT VERSION();");
    this.$database.value = this.restore("database", "");
    this.$sql.addEventListener("input", () => this.persist("sql", this.$sql.value));
    this.$database.addEventListener("input", () => this.persist("database", this.$database.value));
    for (const button of this.shadowRoot.querySelectorAll("[data-mysql-action]")) {
      button.addEventListener("click", () => this.runAction(button.dataset.mysqlAction));
    }
    for (const button of this.shadowRoot.querySelectorAll("[data-mysql-preset]")) {
      button.addEventListener("click", () => {
        this.$sql.value = button.dataset.mysqlPreset;
        this.persist("sql", this.$sql.value);
        this.$sql.focus();
      });
    }
  }

  primaryAction() { void this.runAction("query"); }

  async runAction(action) {
    const sql = this.$sql.value.trim();
    const inputs = { action, sql, database: this.$database.value.trim() };
    if (action === "query" && !sql) {
      this.notify("warning", "SQL is required.");
      return;
    }
    if (action === "tables" && !inputs.database) {
      this.notify("warning", "Enter a database or configure a default database.");
      return;
    }
    const label = action === "query" ? "Query" : action === "tables" ? "Tables" : action === "databases" ? "Databases" : "Version";
    await this.run("mysql.run", inputs, {
      label: `${label}…`,
      successLabel: `${label} finished`,
      errorLabel: `${label} failed`,
    });
  }
}
