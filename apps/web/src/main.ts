// Glot Studio web entry: builds the layout, starts the engine worker, loads the browser
// project, then wires the editor, LSP diagnostics and panels.
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/chart.css";
import "./styles/convert.css";
import "./styles/ai.css";
import "./styles/wait-line.css";
import "./styles/analysis.css";
import "./styles/sidebar.css";
import "./styles/extensions.css";
import "./styles/collapse.css";
import "./styles/watchlist.css";
import "./styles/drawings.css";
import "./styles/chart-tools.css";
import "./styles/roles.css";
import "./styles/check.css";
import "./styles/library.css";
import "./styles/phone.css";
import "./styles/frame.css";
import "./styles/editor.css";
import { mountBrokerDemo } from "./ui/broker/mount";
import { mountNode } from "./ui/node/mount";
import { getLang, t } from "./i18n";
import { chooseLang, syncLanguage } from "./i18n/sync";
import { loadAccount } from "./account/account";
import { loadPartner } from "./partner";
import { startDirect } from "./hub/direct";
import { finishHubSignIn } from "./ui/hub-connect";
import { startEngine, type StartedEngine } from "./engine";
import { CodeEditor, pathOf } from "./editor/editor";
import { startLsp } from "./editor/lsp";
import { mcpTools } from "./ai/mcp-tools";
import { ToolRunner } from "./ai/tools";
import { mountBacktest } from "./backtest/controller";
import type { RunResult } from "./backtest/config";
import { mountConvert } from "./convert/controller";
import { exportButton } from "./convert/export";
import { convertService } from "./convert/service";
import { RunSession } from "@glot-studio/run";
import { BacktestView } from "./ui/backtest-view";
import { AiDrawer } from "./ui/ai-drawer";
import { openSettings } from "./ui/settings-dialog";
import { THEME_KEY, loadPrefs, loadTheme, useThemeSetter } from "./settings/prefs";
import { ChartPanel } from "./ui/chart-panel";
import { ConvertView } from "./ui/convert-view";
import { DebugView } from "./ui/debug-view";
import { h } from "./ui/dom";
import { foldMenu, MENU_ICON, MORE_ICON, placeActions } from "./ui/fold-menu";
import { mountExplorer } from "./ui/explorer";
import { Collapse } from "./ui/collapse";
import { mountRoleSwitch } from "./ui/roles";
import { mountTraderBar } from "./ui/trader-bar";
import { mountTrader } from "./trader/mount";
import { wireMarket } from "./trader/market-wire";
import { mountDrawingRail } from "./ui/drawing-rail";
import { mountChartTools } from "./ui/chart-tools";
import { mountPhone } from "./ui/phone";
import { Resize } from "./ui/resize";
import { buildLayout, icon } from "./ui/layout";
import { OutputView } from "./ui/output";
import { Panel } from "./ui/panel";
import { ProblemsView } from "./ui/problems";
import { TestsView } from "./ui/tests-view";
import { ProfilerView } from "./ui/profiler-view";
import { AlertsView } from "./ui/alerts-view";
import { StatusBar } from "./ui/statusbar";
import { mountErrors } from "./errors/wire";
import { mountTabs } from "./ui/tabs";
import { mountScriptBar } from "./ui/script-bar";
import { mountSnapshot } from "./ui/chart-snapshot";
import { MemoryStore, openStore } from "./workspace/store";
import { decodeShare } from "./workspace/share";
import { openShareDialog, sharedBanner } from "./ui/share";
import { mountAccount } from "./ui/account-menu";
import { mountRecordsNotice } from "./ui/records-notice";
import { mountAppBack } from "./ui/app-back";
import { openPackDialog, pickPackage } from "./ui/package-dialog";
import { GitDialog, syncProject } from "./ui/git-dialog";
import { startExtensions } from "./ui/extensions-wire";
import { Workspace } from "./workspace/workspace";
import { mountCheck } from "./check/controller";
import { watchDisk } from "./desktop/wire";
import { mountLibrary } from "./library/mount";
import { codeActions } from "./ui/assistant/code-card";
import { toChart } from "./library/saved";

const PROJECT = "default";
/** A four-pointed star, for the AI assistant. */
const SPARK = "M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z";

async function main(): Promise<void> {
  document.documentElement.lang = getLang();
  // The AI analytics partner, if this Studio is set up with one; screens read its name in t().
  await loadPartner();
  // Without a partner from the hosting (self-hosted): the person's own TradeGlot connection, if any.
  await finishHubSignIn();
  await startDirect();
  // The account's language (or the network's country hint) may differ from this browser's: reload once.
  void loadAccount()
    .then((s) => syncLanguage(s))
    .then((reload) => reload && location.reload());
  const theme = loadTheme();
  const layout = buildLayout();
  document.querySelector("#app")!.append(layout.root);
  mountAppBack(layout.root.querySelector<HTMLElement>("header")!);
  const status = new StatusBar(layout.status);
  const output = new OutputView();
  const panel = new Panel(layout.panelTabs, layout.panelBody, layout.panelBar);
  const showError = (message: string) => {
    layout.banner.hidden = false;
    layout.banner.textContent = message;
    output.log(message);
  };

  let engine: StartedEngine | null = null;
  try {
    engine = await startEngine();
    const label = engine.mock ? "engine.mock" : "engine.ready";
    status.set({ engine: t(label, { version: engine.version }), engineOk: true });
    output.log(t(label, { version: engine.version }));
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    status.set({ engine: t("engine.failed", { reason }), engineOk: false });
    showError(`${t("engine.failed", { reason })} ${t("engine.failed.fix")}`);
  }

  // A `#share=` link opens a read-only memory copy; the user's own project is untouched.
  const shared = await decodeShare(location.hash);
  if (location.hash.startsWith("#share=") && !shared) showError(t("share.broken"));
  const store = shared ? new MemoryStore() : await openStore(PROJECT);
  const ws = new Workspace(`browser://${PROJECT}`, store, engine?.client ?? null);
  await ws.load(shared ?? undefined);
  const saved = { opfs: t("status.saved"), disk: t("desktop.saved"), memory: "" };
  status.set({ storage: saved[store.kind] });
  ws.onSaveError((reason) => showError(t("desktop.saveFailed", { reason })));
  if (shared) layout.banner.after(sharedBanner(shared, PROJECT));
  void mountRecordsNotice(layout.banner);

  const editor = new CodeEditor(layout.editor, ws, (line, col) => status.set({ line, col }));
  editor.setTheme(theme);
  watchDisk(store, ws, (path, content) => editor.setContent(path, content));
  // Read only for a shared link and on a phone (`ui/phone.ts`).
  const setReadOnly = (phone: boolean) =>
    editor.editor.updateOptions({
      readOnly: Boolean(shared) || phone,
      readOnlyMessage: { value: t(shared ? "share.readOnly" : "phone.notice") },
    });
  setReadOnly(false);
  const problems = new ProblemsView(pathOf, (p, l, c) => editor.reveal(p, l, c));
  problems.onUpdate(() => {
    status.set(problems.counts());
    panel.render();
  });
  panel.add(problems);
  let fixWithAi: (report: string) => void = () => undefined;
  const errors = mountErrors({
    ws,
    output,
    reveal: (p, l, c) => editor.reveal(p, l, c),
    quickFix: (p, l, c) => {
      editor.reveal(p, l, c);
      editor.editor.trigger("errors", "editor.action.quickFix", {});
    },
    fixWithAi: (r) => fixWithAi(r),
  });
  panel.add(errors.view);
  errors.view.onUpdate = () => panel.render();
  const backtest = new BacktestView();
  panel.add(backtest);
  panel.add(output);
  const session = engine ? new RunSession(engine.client) : null;
  const chart = new ChartPanel(layout.chart, ws, session, (p) => problems.hasErrors(p));
  const collapse = new Collapse(layout, panel);
  const roles = mountRoleSwitch(layout.roles, collapse);
  mountBrokerDemo(layout, roles);
  mountNode(layout, roles);
  const traderBar = mountTraderBar({ toolbar: chart.toolbar, header: layout.roles }, chart, ws);
  const showDesk = () => roles.role() === "trader" && trader.rail.show("market");
  const onChart = toChart({
    ws,
    chart,
    collapse,
    engine: engine?.client ?? null,
    backtest: () => backtestRun.quick(),
    show: showDesk,
  });
  const openCode = (path: string) => {
    ws.open(path);
    showDesk();
    collapse.set("editor", true);
  };
  const code = codeActions({
    ws,
    chart,
    toChart: onChart,
    openCode,
    showSaved: (path) => library.showSaved(path),
  });
  const trader = mountTrader(layout, roles, chart, code, traderBar);
  const { watchlist } = wireMarket({ layout, trader, chart, ws });
  const drawingRail = mountDrawingRail(chart, layout.chart, ws);
  new Resize(layout);
  ws.onEdit(() => chart.edited());
  const debug = new DebugView(session, {
    record: () => chart.renderNow(),
    mark: (b) => chart.chart.mark(b),
  });
  panel.add(debug);
  const convert = new ConvertView((p, line) => editor.reveal(p, line, 1));
  panel.add(convert);
  chart.onRun = (entry, error) => errors.ran("run", entry, error);
  const alerts = new AlertsView();
  panel.add(alerts);
  const tests = new TestsView(engine?.client ?? null, ws, (p, l) => editor.reveal(p, l, 1));
  panel.add(tests);
  tests.onUpdate = () => panel.render();
  panel.add(new ProfilerView(engine?.client ?? null, ws, (p, l) => editor.reveal(p, l, 1)));
  alerts.onUpdate = () => panel.render();
  chart.onAlerts = (events, conditions) => alerts.set(events, conditions);
  chart.onBarClick = (bar) => {
    panel.show(debug.id);
    void debug.gotoBar(bar);
  };
  alerts.onPick = (bar) => chart.chart.mark(bar);
  const alertAction = trader.alertAction(() => collapse.openView(alerts.id));
  traderBar.setActions({
    watch: (value) => watchlist.addFromSearch(value),
    alert: alertAction,
    hline: () => drawingRail.selectTool("hline"),
  });
  let lastRun: { entry: string; result: RunResult } | null = null;
  const backtestRun = mountBacktest({
    host: layout.editorActions,
    ws,
    engine: engine?.client ?? null,
    view: backtest,
    panel,
    output,
    shown: () => chart.dataset,
    onError: (entry, message) => errors.ran("backtest", entry, message),
    onResult: (entry, r) => {
      errors.ran("backtest", entry, null);
      lastRun = { entry, result: r };
      chart.setReport(entry, r.report);
    },
  });

  mountConvert({
    host: layout.editorMore,
    ws,
    service: convertService,
    view: convert,
    panel,
    output,
    onAccepted: (path, input, result) =>
      errors.converted(path, input.language, input.source, result),
  });

  const ai = new AiDrawer(
    {
      activePath: () => ws.active,
      fileText: (p) => ws.files.get(p),
      problems: (p) => problems.describe(p),
      lastBacktest: () => (lastRun ? summarizeRun(lastRun.entry, lastRun.result) : null),
      setContent: (p, text) => editor.setContent(p, text),
      createFile: (p, text) => ws.create(p, text),
      toChart: (p) => (chart.studies.isPinned(p) ? null : () => onChart(p)),
    },
    (propose) =>
      new ToolRunner({
        ws,
        engine: engine?.client ?? null,
        propose,
        external: mcpTools,
        onBacktest: (entry, result) => {
          lastRun = { entry, result };
          backtest.show(result, false);
          chart.setReport(entry, result.report);
        },
      }),
    engine?.client ?? null,
  );
  layout.root.querySelector(".workbench")!.append(ai.root);
  document.body.append(ai.dock.pill);
  fixWithAi = (r) => ai.fixError(r);
  mountChartTools(chart, drawingRail, ws, {
    alert: alertAction,
    ask: (text, shown) => void ai.ask(text, shown, true),
  });
  const checkButton = mountCheck({
    ws,
    engine: engine?.client ?? null,
    ai,
    onData: (file) => chart.selectData(file),
    onResult: (entry, r) => {
      lastRun = { entry, result: r };
      chart.setReport(entry, r.report);
    },
    openReport: (r) => {
      backtest.show(r, false);
      panel.show(backtest.id);
    },
  });
  ai.onToggle = () => chart.chart.refresh();
  mountPhone(layout, panel, ws, {
    readOnly: setReadOnly,
    run: () => chart.refresh(0),
    backtest: () => backtestRun.run(),
    explain: () => void ai.ask(t("phone.explainPrompt"), t("phone.explain"), true),
    send: () => void openShareDialog(ws),
    chartShown: () => chart.chart.refresh(),
    account: (on) => trader.rail.hold(on ? "account" : null),
  });

  const script = mountScriptBar({
    layout,
    ws,
    editor,
    chart,
    collapse,
    readOnly: Boolean(shared),
    hasErrors: (p) => problems.hasErrors(p),
    backtest: () => backtestRun.quick(),
    newFile: () => layout.explorer.querySelector<HTMLElement>("[data-action=new-file]")?.click(),
    showErrors: () => panel.show(problems.id),
    onError: showError,
  });
  mountSnapshot(chart, ws);
  const extensions = shared
    ? null
    : startExtensions(ws, editor, chart, panel, (m) => output.log(m));
  const explorer = mountExplorer(
    layout.explorer,
    ws,
    showError,
    (path, bars) => {
      chart.selectData(path);
      output.log(t("prices.loaded", { bars: bars.toLocaleString("en-US"), file: path }));
    },
    (p, l, c) => editor.reveal(p, l, c),
    extensions?.view ?? null,
    shared ? null : (p) => script.rename(p),
  );
  extensions?.start(explorer);
  layout.explorer.querySelector(".explorer-head")?.append(
    h(
      "button",
      {
        class: "btn btn-small",
        "data-action": "open-package",
        onclick: () => pickPackage(ws, showError),
      },
      t("package.open"),
    ),
  );
  layout.editorMore.append(
    exportButton({
      ws,
      service: convertService,
      reveal: (p, line) => editor.reveal(p, line, 1),
    }),
    h(
      "button",
      {
        class: "btn btn-small",
        "data-action": "pack",
        onclick: () => openPackDialog(ws, engine?.client ?? null),
      },
      t("package.button"),
    ),
  );
  mountTabs(layout.tabs, ws, () => script.rename());
  const syncEmpty = () => (layout.editorEmpty.hidden = ws.active !== null);
  ws.onChange(syncEmpty);
  syncEmpty();

  editor.applyPrefs(loadPrefs());
  mountHeaderActions(
    layout.headerActions,
    editor,
    () => chart.chart.refresh(),
    () => ai.toggle(true),
  );
  checkButton.hidden = Boolean(shared);
  const shareButton = h(
    "button",
    { class: "btn btn-ghost", "data-action": "share", onclick: () => void openShareDialog(ws) },
    t("share.button"),
  );
  layout.headerActions.prepend(
    h(
      "button",
      {
        class: "btn btn-ghost",
        "data-action": "git",
        hidden: Boolean(shared),
        onclick: () => void new GitDialog(PROJECT, syncProject(ws, editor)).open(),
      },
      t("git.button"),
    ),
  );
  const aiButton = h(
    "button",
    { class: "btn btn-ghost", "data-action": "ai-toggle", onclick: () => ai.toggle() },
    icon(SPARK),
    h("span", {}, t("ai.open")),
  );
  const library = mountLibrary({
    layout,
    ws,
    chart,
    collapse,
    backtest,
    roles,
    toChart: onChart,
    openCode,
  });
  placeActions(layout, {
    main: [checkButton, shareButton],
    rail: [library.button, aiButton],
    row: [library.button, checkButton, shareButton, aiButton],
  });
  foldMenu(layout.headerActions, {
    id: "header-actions",
    label: t("header.menu"),
    className: "header-menu",
    path: MENU_ICON,
  });
  foldMenu(layout.editorMore, {
    id: "editor-more",
    label: t("editor.more"),
    className: "editor-more-button",
    path: MORE_ICON,
  });
  mountAccount(
    layout.headerAccount,
    (message, error) => (error ? showError(message) : output.log(message)),
    shared ? null : ws,
  );

  if (engine) {
    const lsp = await startLsp(engine.client);
    lsp.onDiagnostics((e) => {
      const path = pathOf(e.uri);
      const before = problems.hasErrors(path);
      problems.update(e);
      errors.compile(path, e.markers);
      // The chart may have drawn with the answer for the text before this one.
      if (problems.hasErrors(path) !== before) chart.refresh(0);
    });
    chart.refresh(0);
  }
  document.body.dataset.ready = "true";
}

function summarizeRun(entry: string, r: RunResult): string {
  const s = r.report.segments;
  const line = (name: string, m: typeof s.full) =>
    `${name}: trades ${m.trades}, net ${m.netProfit.amount} ${m.netProfit.currency}, max drawdown ${m.maxDrawdownPct}%`;
  return [
    `${entry}, ${r.bars} bars`,
    line("in-sample", s.inSample),
    line("out-of-sample", s.outOfSample),
  ].join("\n");
}

// Knowledge base and language reference on tradeglot.com (the reference is generated from glot-spec).
const DOCS_URL = "https://tradeglot.com/docs/";

function mountHeaderActions(
  host: HTMLElement,
  editor: CodeEditor,
  onTheme: () => void,
  openAi: () => void,
): void {
  const theme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  const toggleTheme = () => setTheme(theme() === "dark" ? "light" : "dark");
  const setTheme = useThemeSetter((next: "dark" | "light") => {
    document.documentElement.dataset.theme = next;
    editor.setTheme(next);
    onTheme();
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  });
  const toggleLang = () => {
    void chooseLang(getLang() === "vi" ? "en" : "vi").then(() => location.reload());
  };
  host.append(
    h(
      "a",
      {
        class: "btn btn-ghost",
        href: DOCS_URL,
        target: "_blank",
        rel: "noopener",
        title: t("help.docs.title"),
      },
      t("help.docs"),
    ),
    h("button", { class: "btn btn-ghost", onclick: toggleLang }, t("language.toggle")),
    h(
      "button",
      {
        class: "btn btn-ghost",
        "data-action": "settings",
        onclick: () =>
          openSettings({
            applyEditor: (p) => editor.applyPrefs(p),
            theme,
            setTheme,
            openAi,
            project: PROJECT,
          }),
      },
      t("settings.title"),
    ),
    h(
      "button",
      { class: "btn btn-ghost", onclick: toggleTheme, "aria-label": t("theme.toggle") },
      t("theme.toggle"),
    ),
  );
}

void main();
