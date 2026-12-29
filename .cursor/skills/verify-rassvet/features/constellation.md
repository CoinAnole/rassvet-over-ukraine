# Constellation

Constellation counts catalogued objects and plots approximate altitude against days since launch. The chart starts on production batches, with a legend from the launch-group config. Reentered objects stay off the chart until the visitor asks to show them. The launch-group selector limits the chart and the table to one group.

## Sub-features

- `constellation-counts` shows on-orbit, raised, climbing, low-not-climbing, rate-pending, reentered, and launch-group counts. The raised tile also splits production and experimental.
- `constellation-experimental` keeps experimental satellites off the default chart until `Include experimental satellites` is checked.
- `constellation-show-reentered` keeps reentered rows off the table until the checkbox is checked.
- `constellation-group` filters the chart and the table to one launch group.
- `constellation-table` lists name, NORAD, status, altitude, rate, and element-set epoch for the visible rows. Each header is a button. The first click sorts ascending and the next click sorts descending. `aria-sort` is on the header cell. The table keeps catalog order until a header is used.

## How to get to it (user POV)

- Choose `Constellation` in the Primary navigation.
- Open `/constellation` directly.
- Check `Show reentered satellites` or `Include experimental satellites`, or choose a launch group in `Launch group`.

## Driving it with verify-rassvet

Preconditions:

- Doctor reports the verification origin and an `objectCount` greater than 0.
- English profile.

- **Open.** Choose Constellation. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser open /` and `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser click --role link --name "Constellation"`. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --url-includes "/constellation"`.
- **Counts.** Confirm the summary. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --text "Catalogued on orbit"` and `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --text "Raised (≥ 450 km)"` and `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --text "Low, not climbing"`.
- **Reentered filter.** The checkbox starts unchecked. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --role checkbox --name "Show reentered satellites"`. Click it. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser click --role checkbox --name "Show reentered satellites"`. Reentered rows may appear in the table; the on-orbit count label stays on screen.
- **Launch group.** Choose Experimental, Rassvet-1. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser select --label "Launch group" --option "Experimental, Rassvet-1"`. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser expect --text "Experimental, Rassvet-1"`.
- **Direct entry.** Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser open /constellation`. The counts return, and `Show reentered satellites` is unchecked again because a new document load resets the control. The launch-group choice is not in the URL.
- **Proof.** Capture the filtered page in the same sequence as the select. A later screenshot command reloads `/constellation` and the group is gone. Run `.cursor/skills/verify-rassvet/scripts/verify-rassvet.mjs browser sequence --file .cursor/skills/verify-rassvet/sequences/constellation.json`. Checking Show reentered satellites shows `RASSVET-3 4` before the group filter. The snapshot then shows `Experimental, Rassvet-1` selected and `Show reentered satellites` checked. Both captures show `Constellation` in the navigation and the heading `Rassvet over Ukraine`.

## Gotchas

- Show-reentered and the launch group are not written to the URL or to `localStorage`. Reloading `/constellation` restores the checkbox to unchecked and the group to `All groups`. A separate browser command is that reload.
- `lang=uk` or `lang=ru` on `/constellation` selects that language. English omits `lang`. See the language map.
- The chart is a plot, not a table. Prove a filter with the table text or the select, not with a pixel in the plot.
- Counts come from the catalog doctor already loaded. Do not assert a hardcoded population.
