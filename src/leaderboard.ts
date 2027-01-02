import { LEVELS } from "./levels";
import { PENALTY, RANKED_RIGS, type Run } from "./run";

/** Fingerprint of the driving rules, set by the build; see server/rules.js. */
declare const __RULES__: string;

interface Entry { name: string; time: number; omtag: number; collisions: number; stars: number }
type Boards = Record<string, Entry[]>;
interface Saved { time: number; best: number; improved: boolean; rank: number | null; boards: Boards }

const NAME_KEY = "backa-lastbil-3d:name";

const PROBLEMS: Record<string, string> = {
  version: "Spelet har uppdaterats sedan du öppnade sidan, så den här tiden går inte att spara. Ladda om sidan före nästa försök.",
  busy: "För många tider skickades på kort stund. Vänta en minut och spara igen.",
  long: "Bara körningar under 10 minuter kan sparas.",
  name: "Skriv ett namn med minst ett synligt tecken.",
  unfinished: "Servern kunde inte bekräfta körningen, så tiden sparades inte.",
};
const OFFLINE = "Topplistan gick inte att nå. Kontrollera anslutningen och försök igen.";

/** "0:41.27": hundredths, rounded down, so that nobody sees a better time than was driven. */
function exactTime(seconds: number): string {
  const all = Math.floor(seconds * 100 + 1e-6);
  return `${Math.floor(all / 6000)}:${((all % 6000) / 100).toFixed(2).padStart(5, "0")}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Talks to the server, and shows the lists in the menu and after a finished level. */
export class Leaderboard {
  private boards: Boards | null = null;
  private readonly dialog = el("dialog", "scores-dialog");
  private level = 1;
  private rig = RANKED_RIGS[0].id;
  /** The entry just saved, to point it out. */
  private mine: { board: string; rank: number } | null = null;

  constructor(root: HTMLElement) {
    root.append(this.dialog);
    // Letters typed here must not drive the truck, and taps must not reach the game behind.
    for (const type of ["keydown", "keyup", "pointerdown"]) this.dialog.addEventListener(type, (event) => event.stopPropagation());
    this.dialog.addEventListener("click", (event) => {
      if (event.target === this.dialog) this.dialog.close();
    });
  }

  get name(): string {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  }

  private async call(options: RequestInit = {}): Promise<{ boards: Boards }> {
    const response = await fetch("/api/scores", { signal: AbortSignal.timeout(15000), ...options });
    const data = (await response.json()) as { boards: Boards; error?: string };
    if (!response.ok) throw new Error(data.error);
    this.boards = data.boards;
    return data;
  }

  private problem(error: unknown): string {
    return PROBLEMS[error instanceof Error ? error.message : ""] ?? OFFLINE;
  }

  /** Best time per level for the menu; stays empty when the server cannot be reached. */
  async best(rig: string | null): Promise<Map<number, Entry>> {
    try {
      const { boards } = await this.call();
      const board = rig ?? RANKED_RIGS[0].id;
      return new Map(LEVELS.flatMap((level) => (boards[`${level.id}-${board}`]?.[0] ? [[level.id, boards[`${level.id}-${board}`][0]] as const] : [])));
    } catch {
      return new Map();
    }
  }

  async save(run: Run, rig: string, name: string): Promise<Saved> {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      // Private browsing: the name has to be written again next time.
    }
    const recording = run.recording();
    if (!recording) throw new Error("long");
    const saved = (await this.call({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ level: run.level.id, rig, name, rules: __RULES__, recording }),
    })) as Saved;
    this.mine = saved.rank ? { board: `${run.level.id}-${rig}`, rank: saved.rank } : null;
    return saved;
  }

  /** One line for the headset's menu. */
  async saveInVr(run: Run, rig: string): Promise<string> {
    try {
      return this.verdict(await this.save(run, rig, this.name));
    } catch (error) {
      return this.problem(error);
    }
  }

  private verdict({ improved, rank, best }: Saved): string {
    if (!improved) return `Din tidigare tid ${exactTime(best)} är bättre och står kvar${rank ? ` på plats ${rank}` : ""}.`;
    return rank ? `Sparat! Du ligger på plats ${rank}.` : "Sparat, men tiden räckte inte till topp 100.";
  }

  private table(board: string): HTMLElement {
    const list = this.boards?.[board] ?? [];
    if (!list.length) return el("p", "scores-empty", "Ingen tid sparad ännu. Bli först!");
    const table = el("table", "scores");
    const head = table.createTHead().insertRow();
    for (const text of ["", "Namn", "Omtag", "Koll.", "Tid"]) head.append(el("th", "", text));
    const body = table.createTBody();
    list.forEach((entry, i) => {
      const row = body.insertRow();
      if (this.mine?.board === board && this.mine.rank === i + 1) row.className = "mine";
      for (const text of [`${i + 1}`, entry.name, `${entry.omtag}`, `${entry.collisions}`, exactTime(entry.time)]) row.insertCell().textContent = text;
    });
    return table;
  }

  /** The part of the result card that saves the time. `rig` is null when the rig has been changed. */
  mountResult(panel: HTMLElement, run: Run, rig: string | null): void {
    const section = el("section", "save-score");
    for (const type of ["keydown", "keyup"]) section.addEventListener(type, (event) => event.stopPropagation());
    panel.append(section);
    if (!rig) {
      section.append(el("p", "scores-empty", "Topplistan gäller bara standardekipagen, för att tiderna ska gå att jämföra. Välj ett under Ekipage."));
      return;
    }
    if (!run.recording()) {
      if (run.finished) section.append(el("p", "scores-empty", PROBLEMS.long));
      return;
    }
    const board = `${run.level.id}-${rig}`;
    this.mine = null;
    const form = el("form");
    const name = el("input");
    name.maxLength = 20;
    name.placeholder = "Ditt namn";
    name.setAttribute("aria-label", "Ditt namn på topplistan");
    name.setAttribute("autocomplete", "nickname");
    name.value = this.name;
    const button = el("button", "", "Spara på topplistan");
    form.append(name, button);
    const status = el("p", "scores-status");
    status.setAttribute("role", "status");
    const lists = el("div");
    section.append(form, status, lists);
    const show = (): void => lists.replaceChildren(this.table(board));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!name.value.trim()) {
        status.textContent = PROBLEMS.name;
        name.focus();
        return;
      }
      button.disabled = true;
      status.textContent = "Sparar …";
      this.save(run, rig, name.value.trim()).then(
        (saved) => {
          form.remove();
          status.textContent = this.verdict(saved);
          show();
        },
        (error) => {
          button.disabled = false;
          status.textContent = this.problem(error);
        },
      );
    });
    this.call().then(show, () => undefined);
  }

  open(level: number, rig: string | null): void {
    this.level = level;
    this.rig = rig ?? this.rig;
    this.render("");
    if (!this.dialog.open) this.dialog.showModal();
    this.call().then(
      () => this.render(""),
      (error) => this.render(this.problem(error)),
    );
  }

  private render(problem: string): void {
    const tabs = <T>(items: { value: T; label: string }[], chosen: T, pick: (value: T) => void): HTMLElement => {
      const row = el("div", "scores-tabs");
      for (const { value, label } of items) {
        const tab = el("button", value === chosen ? "selected" : "", label);
        tab.setAttribute("aria-pressed", String(value === chosen));
        tab.addEventListener("click", () => {
          pick(value);
          this.render("");
        });
        row.append(tab);
      }
      return row;
    };
    const close = el("button", "ghost", "Stäng");
    close.addEventListener("click", () => this.dialog.close());
    const card = el("div", "scores-card");
    card.append(
      el("h2", "", "Topplista"),
      tabs(LEVELS.map((item) => ({ value: item.id, label: `Bana ${item.id}` })), this.level, (value) => (this.level = value)),
      tabs(RANKED_RIGS.map((item) => ({ value: item.id, label: item.name })), this.rig, (value) => (this.rig = value)),
      el("p", "scores-level", LEVELS.find((item) => item.id === this.level)?.name),
      problem ? el("p", "scores-empty", problem) : this.boards ? this.table(`${this.level}-${this.rig}`) : el("p", "scores-empty", "Hämtar …"),
      el("p", "scores-note", `I tiden ingår ${PENALTY.omtag} sekunder per omtag och ${PENALTY.collision} sekunder per kollision.`),
      close,
    );
    this.dialog.replaceChildren(card);
  }

  static label(entry: Entry): string {
    return `Snabbast: ${entry.name} ${exactTime(entry.time)}`;
  }
}
