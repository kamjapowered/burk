import { clearThumbs, putSettings, rebuildIndex, settings, type Settings } from "./api";
import { h } from "./dom";
import { DEFAULT_TRIM_DB, trimGroup, trimThreshold } from "./trim_default";

// applyTheme selects an explicit theme or follows the system.
export function applyTheme(theme: string): void {
  if (theme === "system" || theme === "") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

// createSettingsView edits the saved settings and runs cache actions.
export function createSettingsView(saved: (s: Settings) => void, failed: (text: string) => void): { panel: HTMLElement; side: HTMLElement; load: () => void } {
  let value: Settings = { roots: [], games: "", theme: "system", hide_dotfiles: true, audio_trim_db: DEFAULT_TRIM_DB };
  let generation = 0;
  const roots = h("ul", { role: "list", "aria-label": "asset roots", class: "settings-roots" });
  const addInput = h("input", { "aria-label": "add root", placeholder: "~/more-assets" });
  const games = h("input", { "aria-label": "games folder", placeholder: "~/games" });
  const status = h("p", { role: "status" });
  const cacheStatus = h("p", { role: "status" });
  const group = h("div", { role: "group", "aria-label": "theme", class: "settings-themes" });
  const buttons = ["system", "dark", "light"].map((name) => h("button", {
    type: "button", class: "frame", onclick: () => {
      value.theme = name as Settings["theme"];
      applyTheme(name);
      drawTheme();
    },
  }, name));
  group.append(...buttons);
  const strip = h("button", {
    type: "button", class: "frame", onclick: () => {
      value.strip_audio_silence = !value.strip_audio_silence;
      drawStrip();
    },
  }, "strip audio silence");
  function drawStrip(): void {
    strip.setAttribute("aria-pressed", String(value.strip_audio_silence ?? false));
  }
  const threshold = trimThreshold(DEFAULT_TRIM_DB, (db) => { value.audio_trim_db = db; });
  const hideDotfiles = h("button", {
    type: "button", class: "frame", onclick: () => {
      value.hide_dotfiles = !(value.hide_dotfiles ?? true);
      drawHideDotfiles();
    },
  }, "hide dotfiles");
  function drawHideDotfiles(): void {
    hideDotfiles.setAttribute("aria-pressed", String(value.hide_dotfiles ?? true));
  }
  function drawTheme(): void {
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(["system", "dark", "light"][i] === value.theme)));
  }
  function drawRoots(): void {
    roots.replaceChildren(...value.roots.map((root, index) => h("li", {}, h("span", {}, root),
      h("button", { type: "button", "aria-label": "remove", class: "frame", onclick: () => {
        value.roots.splice(index, 1);
        drawRoots();
      } }, "×"))));
  }
  const add = h("button", { type: "button", class: "frame", onclick: () => {
    const root = addInput.value.trim();
    if (root !== "") {
      value.roots.push(root);
      addInput.value = "";
      drawRoots();
    }
  } }, "add");
  const save = h("button", { type: "button", class: "frame settings-save", disabled: "", onclick: () => {
    status.textContent = "";
    value.games = games.value;
    void putSettings(value).then((result) => {
      value = result;
      saved(result);
      status.textContent = "saved (restart for root or games changes)";
    }).catch((e: unknown) => { failed(e instanceof Error ? e.message : String(e)); });
  } }, "save");
  const panel = h("div", { class: "panel frame settings-panel" },
    h("div", { class: "settings-fields" }, h("h2", {}, "asset roots"), roots,
      h("div", { class: "settings-add" }, addInput, add),
      h("h2", {}, "games folder"), games, h("h2", {}, "theme"), group,
      h("h2", {}, "defaults"), h("div", { role: "group", "aria-label": "defaults", class: "settings-defaults" }, trimGroup(strip, threshold), hideDotfiles)),
    h("div", { class: "settings-bottom" }, save, status));
  const rebuild = h("button", { type: "button", class: "frame", onclick: () => {
    cacheStatus.textContent = "";
    void rebuildIndex().then((r) => {
      cacheStatus.textContent = `${r.packs} packs ${r.assets} assets`;
    }).catch((e: unknown) => { failed(e instanceof Error ? e.message : String(e)); });
  } }, "rebuild index");
  const clear = h("button", { type: "button", class: "frame", onclick: () => {
    cacheStatus.textContent = "";
    void clearThumbs().then((r) => {
      cacheStatus.textContent = `${r.removed} thumbnails cleared`;
    }).catch((e: unknown) => { failed(e instanceof Error ? e.message : String(e)); });
  } }, "clear thumbnails");
  const side = h("aside", { class: "side frame settings-side", "data-zone": "sidebar" },
    h("h2", {}, "cache"), rebuild, clear, cacheStatus,
    h("section", { class: "settings-credits" }, h("h2", {}, "credits"),
      h("p", {}, "1-bit pixel icons (cc0)"),
      h("p", {}, "monogram — vinícius menézio (cc0)"),
      h("p", {}, "karla — the karla project authors (ofl 1.1)"),
      h("p", {}, "three.js (mit)")));
  function load(): void {
    const current = ++generation;
    save.disabled = true;
    status.textContent = "";
    cacheStatus.textContent = "";
    void settings().then((s) => {
      if (current !== generation) return;
      value = s;
      saved(s);
      applyTheme(s.theme);
      games.value = s.games;
      drawRoots();
      drawTheme();
      drawStrip();
      threshold.value = String(s.audio_trim_db ?? DEFAULT_TRIM_DB);
      drawHideDotfiles();
      save.disabled = false;
    }).catch((e: unknown) => { if (current === generation) failed(e instanceof Error ? e.message : String(e)); });
  }
  return { panel, side, load };
}
