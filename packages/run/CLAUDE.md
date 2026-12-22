# @glot-studio/run

One recorded indicator run, and how it is drawn. No DOM, no app state.

- Public entry: `src/index.ts`
- `session.ts`: `RunSession` over `debug/dap` (launch lists plot kinds including `alert`, and the `drawings` left after the last bar; `inspectAtBar` per bar with `plotColors`), `RecordedPlot`, `datasetName`
- `drawing.ts`: plot columns to chart series by kind (`drawing()`: styles, `hline`, shapes, candle groups, gradient fills, backgrounds, merged bar colors; `classify` sends far-from-price lines to the lower pane)
- `objects.ts`: engine drawings to chart objects (`bar_time` x to bar indexes; polylines, cell spans); lists `alertcondition` and `alert` events
- `studies.ts`: `mergeStudies` puts several indicators on one chart, renaming clashing plot names; `studyTitle`
- `symbols.ts`: `importSymbols` imports every other `.csv` of a project as another symbol (from the file name: `data/tvc_dxy_60.csv` is `TVC:DXY`), so `data.series("TVC:DXY", H4)` reads it
- Test: `pnpm --filter @glot-studio/run test`
- Depends on: chart, engine-client (tests use engine-mock). Used by: apps/web, apps/extension.
