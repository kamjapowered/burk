import { packs, settings, type PackRow, type Settings } from "./api";
import type { Grid } from "./grid";
import { queryOfPacks } from "./packs_query";
import type { PacksView } from "./packs_view";
import type { SearchPanel } from "./search";
import { applyTheme } from "./settings_view";
import type { Side } from "./side";
import { createTrimDefault, DEFAULT_TRIM_DB } from "./trim_default";

// The saved settings apply across routes. A filter change invalidates views
// that may still hold assets or packs from the previous index.
export function createSavedSettings(filterChanged: () => void) {
  const initialTheme = document.documentElement.dataset.theme;
  let theme = initialTheme === "dark" || initialTheme === "light" ? initialTheme : "system";
  const trim = createTrimDefault();
  let hideDotfiles: boolean | undefined;
  let revision = 0;
  function remember(s: Settings): void {
    revision++;
    theme = s.theme;
    trim.set(s.strip_audio_silence ?? false, s.audio_trim_db ?? DEFAULT_TRIM_DB);
    const hide = s.hide_dotfiles ?? true;
    const changed = hideDotfiles !== undefined && hideDotfiles !== hide;
    hideDotfiles = hide;
    if (changed) filterChanged();
  }
  function apply(): void {
    if (location.pathname !== "/settings") applyTheme(theme);
  }
  function load(): void {
    const current = revision;
    void settings().then((s) => {
      if (current !== revision) return;
      remember(s);
      apply();
    }).catch(() => undefined);
  }
  return { trim, remember, apply, load };
}

// Cache the last pack listing and the results and counts held by the grid.
export function createIndexedViews(grid: Grid, results: SearchPanel, packsView: PacksView, side: Side, failed: (e: unknown) => void) {
  const state = {
    listing: packs(),
    listed: [] as PackRow[],
    gridPage: "",
    gridCounts: {} as Record<string, number>,
    gridTagCounts: {} as Record<string, number>,
    gridTotal: 0,
    // Distinct all-tab totals, since an asset can hold several kind tags.
    allTotals: new Map<string, number>(),
    forget(): void {
      state.gridPage = "";
      state.gridCounts = {};
      state.gridTagCounts = {};
      state.gridTotal = 0;
      state.allTotals.clear();
      const empty = { total: 0, counts: {}, hits: [] };
      grid.show(empty, async () => empty);
      results.showResults({ q: "" }, {}, {}, 0);
      state.listed = [];
      packsView.show([], queryOfPacks(""));
      state.listing = packs();
      void state.listing.catch(failed);
      side.forgetPacks();
    },
  };
  return state;
}
