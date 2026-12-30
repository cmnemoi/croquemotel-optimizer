import type { PlanDisplay } from "./plan-presenter.ts";

const STYLE = `
#cmo-toggle { position: fixed; right: 16px; bottom: 16px; z-index: 99999; padding: 8px 14px; border-radius: 8px;
  border: 0; background: #6b3fa0; color: #fff; font: 600 14px system-ui, sans-serif; cursor: pointer; }
#cmo-panel { position: fixed; right: 16px; bottom: 64px; z-index: 99999; box-sizing: border-box; width: min(388px, calc(100vw - 32px)); max-height: 70vh; overflow: auto;
  padding: 14px; border-radius: 10px; background: #fffdf8; color: #2b2233; box-shadow: 0 8px 30px rgba(0,0,0,.35);
  font: 14px/1.45 system-ui, sans-serif; }
#cmo-panel[hidden] { display: none; }
.cmo-off #cmo-toggle, .cmo-off #cmo-panel { display: none; }
#cmo-panel h2 { margin: 0 0 8px; font-size: 16px; }
#cmo-panel .cmo-total { font-weight: 600; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
#cmo-panel p { margin: 0 0 6px; }
#cmo-panel ol { margin: 12px 0 6px; padding-left: 20px; }
#cmo-panel li + li { margin-top: 4px; }
#cmo-panel .cmo-status { color: #6b5a7a; font-size: 12px; }
#cmo-panel .cmo-warning { color: #a3261c; }
#cmo-panel button { margin: 8px 0; padding: 6px 12px; border-radius: 6px; border: 1px solid #6b3fa0; background: #6b3fa0;
  color: #fff; cursor: pointer; font: inherit; }
#cmo-panel button:disabled { opacity: .5; cursor: wait; }
#cmo-panel .cmo-settings { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e4dcea; font-size: 12px; color: #6b5a7a; }
#cmo-panel summary { cursor: pointer; font-weight: 600; }
#cmo-panel details[open] summary { margin-bottom: 6px; }
#cmo-panel details a { color: #6b3fa0; text-decoration: underline; }
#cmo-panel .cmo-settings label { display: block; }
#cmo-panel .cmo-settings label + label { margin-top: 4px; }
#cmo-panel .cmo-settings input { width: 5em; margin: 0 4px; font: inherit; }
#cmo-panel .cmo-settings input[type="checkbox"] { width: auto; margin: 0 4px 0 0; vertical-align: middle; }
`;

/** A line of the panel: something to read, or something to worry about. */
export type Line = { content: string; isWarning: boolean };

export function note(content: string): Line {
  return { content, isWarning: false };
}

export function warning(content: string): Line {
  return { content, isWarning: true };
}

/** A number the player types in the panel, with where it is read and saved. */
export type NumberField = { id: string; label: string; unit: string; min: number; step: number; setting: { value(): number; save(value: number): boolean } };

/** A choice the player ticks in the panel, with where it is read and saved. */
export type SwitchField = { id: string; label: string; setting: { value(): boolean; save(value: boolean): void } };

export type SettingFields = { numbers: readonly NumberField[]; switches: readonly SwitchField[] };

/** What the player does on the panel. */
export type PanelEvents = { onOpen(): void; onSettingChanged(): void };

/**
 * The panel on the game's page: a button to open it, and what it shows.
 * Draws only; decides nothing.
 *
 * @spec panel.open
 */
export class PanelView {
  readonly #page: Document;
  readonly #panel: HTMLElement;
  readonly #fields: SettingFields;
  readonly #events: PanelEvents;
  /** Kept when the panel shows something else. */
  readonly #serviceStatus: HTMLElement;

  constructor(page: Document, fields: SettingFields, events: PanelEvents) {
    this.#page = page;
    this.#fields = fields;
    this.#events = events;
    this.#serviceStatus = this.#text("", "cmo-status");
    this.#serviceStatus.id = "cmo-service-status";
    const style = page.createElement("style");
    style.textContent = STYLE;
    const toggle = this.#button("Optimiser");
    toggle.id = "cmo-toggle";
    this.#panel = page.createElement("section");
    this.#panel.id = "cmo-panel";
    this.#panel.hidden = true;
    this.#panel.setAttribute("aria-live", "polite");
    page.body.append(style, toggle, this.#panel);
    toggle.addEventListener("click", () => {
      this.#panel.hidden = !this.#panel.hidden;
      if (!this.#panel.hidden) this.#events.onOpen();
    });
  }

  showLines(...lines: Line[]): void {
    this.#show(...lines.map(line => this.#line(line)));
  }

  /** A line above everything the panel already shows. */
  warnAbove(content: string): void {
    this.#panel.prepend(this.#line(warning(content)));
  }

  /** @spec service.status */
  showServiceStatus(content: string | null): void {
    this.#serviceStatus.textContent = content ?? "";
  }

  /**
   * The plan, and the button that applies it when it sends something now;
   * once clicked, the button waits for the panel to show what happened.
   *
   * @spec panel.content
   * @spec apply.confirm
   * @spec apply.single-run
   * @spec oracle.show-gaps
   */
  showPlan(display: PlanDisplay, onApply?: () => void): void {
    const summary: Node[] = [
      this.#text(display.revenue, "cmo-total"),
      ...(display.departureCosts ? [this.#text(display.departureCosts, "cmo-total")] : []),
      this.#text(display.status, "cmo-status"),
      ...(display.gaps.length > 0 ? [this.#gaps(display.gaps)] : []),
    ];
    const advice = [
      this.#text(display.parcelAdvice, "cmo-status"),
    ];
    if (display.steps.length === 0) return this.#show(...summary, this.#text("Rien à faire : l'hôtel est déjà au mieux."), ...advice);
    const steps = this.#list("ol", display.steps);
    if (!onApply || display.applyLabel === null) return this.#show(...summary, steps, ...advice);
    const apply = this.#button(display.applyLabel);
    apply.addEventListener("click", () => {
      apply.disabled = true;
      apply.textContent = "Application en cours…";
      onApply();
    });
    this.#show(...summary, steps, apply, ...advice);
  }

  /** @spec panel.diagnostic */
  showDiagnostic(report: { lines: string[]; json: () => string }): void {
    const details = this.#page.createElement("details");
    details.className = "cmo-settings";
    const summary = this.#page.createElement("summary");
    summary.textContent = "Diagnostic du calcul";
    const download = this.#page.createElement("a");
    download.textContent = "Télécharger le diagnostic (.json)";
    download.download = "croquemotel-diagnostic.json";
    download.href = "#";
    download.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([report.json()], { type: "application/json" }));
      download.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
    details.append(summary, ...report.lines.map(line => this.#text(line)), download);
    this.#panel.append(details);
  }

  #show(...content: Node[]): void {
    this.#panel.replaceChildren(this.#heading("Optimiseur CroqueMotel"), ...content, this.#settings(), this.#serviceStatus);
  }

  /**
   * @spec panel.token-rate
   * @spec panel.settings
   * @spec panel.buys
   */
  #settings(): Node {
    const block = this.#page.createElement("div");
    block.className = "cmo-settings";
    block.append(...this.#fields.numbers.map(field => this.#numberField(field)), ...this.#fields.switches.map(field => this.#switchField(field)));
    return block;
  }

  /** A value that is not one puts the saved one back. */
  #numberField(field: NumberField): Node {
    const label = this.#page.createElement("label");
    const input = this.#page.createElement("input");
    input.id = field.id;
    input.type = "number";
    input.min = String(field.min);
    input.step = String(field.step);
    input.value = String(field.setting.value());
    input.addEventListener("change", () => {
      if (field.setting.save(input.valueAsNumber)) this.#events.onSettingChanged();
      else input.value = String(field.setting.value());
    });
    label.append(field.label, input, field.unit);
    return label;
  }

  #switchField(field: SwitchField): Node {
    const label = this.#page.createElement("label");
    const input = this.#page.createElement("input");
    input.id = field.id;
    input.type = "checkbox";
    input.checked = field.setting.value();
    input.addEventListener("change", () => {
      field.setting.save(input.checked);
      this.#events.onSettingChanged();
    });
    label.append(input, field.label);
    return label;
  }

  #gaps(gaps: readonly string[]): Node {
    const box = this.#page.createElement("div");
    box.append(this.#line(warning("Écart avec le serveur : les règles du jeu ont peut-être changé. Le plan peut être faux.")), this.#list("ul", gaps));
    return box;
  }

  #list(tag: "ol" | "ul", contents: readonly string[]): Node {
    const list = this.#page.createElement(tag);
    for (const content of contents) {
      const element = this.#page.createElement("li");
      element.textContent = content;
      list.append(element);
    }
    return list;
  }

  #heading(content: string): Node {
    const element = this.#page.createElement("h2");
    element.textContent = content;
    return element;
  }

  #line(line: Line): HTMLElement {
    return this.#text(line.content, line.isWarning ? "cmo-warning" : undefined);
  }

  #text(content: string, className?: string): HTMLElement {
    const element = this.#page.createElement("p");
    element.textContent = content;
    if (className) element.className = className;
    return element;
  }

  #button(label: string): HTMLButtonElement {
    const element = this.#page.createElement("button");
    element.type = "button";
    element.textContent = label;
    return element;
  }
}
