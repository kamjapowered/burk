// keyboard.ts: media shortcuts for the active viewer without taking keys from controls.
export function handleViewerKey(e: KeyboardEvent, root: Document = document): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return;
  const target = e.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), button, a:not(.tile), [role="listbox"], [role="option"]')) return;
  if (root.querySelector('.dropdown-trigger[aria-expanded="true"]') !== null) return;
  if (e.key === " ") {
    const play = root.querySelector<HTMLButtonElement>('.asset .viewer-toolbar button.play, .chosen [data-part="toolbar"] button.play');
    if (play !== null && !play.disabled) { play.click(); e.preventDefault(); }
  } else if (e.key === "Enter" && !root.querySelector('.asset')) {
    const chosen = root.querySelector<HTMLElement>(".chosen");
    if (chosen !== null) { chosen.dispatchEvent(new Event("expand-asset")); e.preventDefault(); }
  }
}
