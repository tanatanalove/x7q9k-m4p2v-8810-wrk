import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import {
  AgentRunner,
  type ApprovalDecision,
  type EditorContextInfo,
  type PlanStep,
  type TimelineEntry,
  compactTaskForPersistence,
  findFirstChangedLine,
} from "./agentRunner";
import {
  type AgentMode,
  type GatewayConfig,
  readCliFallbackConfig,
  resolveEffectiveConfig,
} from "./config";
import { fetchGatewayModels, type GatewayChatMessage } from "./gatewayClient";
import { renderSidebarHtml } from "./webviewHtml";

interface SavedHistoryTask {
  id: string;
  title: string;
  mode: string;
  model: string;
  updatedAt: string;
  plan: PlanStep[];
  timeline: TimelineEntry[];
  conversation: GatewayChatMessage[];
}

const HISTORY_KEY = "bebasAgent.taskHistory";
const ACTIVE_TASK_KEY = "bebasAgent.activeTaskId";
const SESSION_MODE_KEY = "bebasAgent.activeModeModel";
const SECRET_API_KEY = "bebasAgent.apiKey";

class DiffContentProvider implements vscode.TextDocumentContentProvider {
  private readonly contents = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  public readonly onDidChange = this.emitter.event;

  public set(uri: vscode.Uri, text: string): void {
    this.contents.set(uri.toString(), text);
    this.emitter.fire(uri);
  }

  public provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.toString()) ?? "";
  }
}

class BebasAgentViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "bebasAgent.rightView";

  private view: vscode.WebviewView | undefined;
  private editorPanel: vscode.WebviewPanel | undefined;
  private panelReadyResolver: (() => void) | null = null;
  private runner: AgentRunner;
  private activeTaskId: string | null = null;
  private activeMode: AgentMode = "auto";
  private activeModel = "bebas/auto";
  private cachedSecretKey = "";
  private secretsInitialized = false;
  private restoredOnBoot = false;
  private persistQueue: Promise<void> = Promise.resolve();
  private readonly pendingApprovals = new Map<string, (d: ApprovalDecision) => void>();
  private readonly diffPayloads = new Map<
    string,
    { absPath: string; relPath: string; before: string; after: string }
  >();
  private readonly revertPayloads = new Map<
    string,
    { absPath: string; relPath: string; before: string; existed: boolean }
  >();
  private readonly editHighlightType = vscode.window.createTextEditorDecorationType({
    backgroundColor: "rgba(46, 160, 67, 0.18)",
    isWholeLine: true,
    borderWidth: "0 0 0 2px",
    borderStyle: "solid",
    borderColor: "rgba(63, 185, 80, 0.75)",
  });
  private lastUserPrompt = "";

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly diffProvider: DiffContentProvider,
  ) {
    const wsRoot = this.getWorkspaceRoot();
    this.runner = new AgentRunner(wsRoot, {
      getConfig: () => this.buildEffectiveConfig(),
      getDiagnostics: async (relPath) => this.readDiagnosticsText(relPath),
      getEditorContext: async () => this.collectEditorContext(),
      requestApproval: (entry, diffPayload) => {
        if (diffPayload) {
          this.diffPayloads.set(entry.id, diffPayload);
          this.openDiffInLeftColumn(entry.id, diffPayload, true).catch(() => {});
        }
        return new Promise<ApprovalDecision>((resolve) => {
          this.pendingApprovals.set(entry.id, resolve);
          const snippet = entry.text ? ` — ${entry.text.slice(0, 75)}` : "";
          vscode.window
            .showInformationMessage(
              `Bebas Agent: ${entry.title || "Confirmation"}${snippet}`,
              "Confirm",
              "Always Allow",
              "Cancel",
            )
            .then((picked) => {
              const res = this.pendingApprovals.get(entry.id);
              if (!res) return;
              this.pendingApprovals.delete(entry.id);
              if (picked === "Confirm") res("approve");
              else if (picked === "Always Allow") res("approve_session");
              else res("reject");
            });
        });
      },
      onFileWritten: (entryId, payload) => {
        this.diffPayloads.set(entryId, {
          absPath: payload.absPath,
          relPath: payload.relPath,
          before: payload.before,
          after: payload.after,
        });
        this.revertPayloads.set(entryId, {
          absPath: payload.absPath,
          relPath: payload.relPath,
          before: payload.before,
          existed: payload.existed,
        });
        this.revealEditedFileOnLeft(payload).catch(() => {});
      },
      onStatus: (running, text) => {
        this.post({ type: "status", running, text });
      },
      onPlan: (steps) => {
        this.post({ type: "plan", steps });
      },
      onEntry: (entry) => {
        this.post({ type: "entry", entry });
        this.persistActiveTask().catch(() => {});
      },
      onEntryUpdate: (id, patch) => {
        this.post({ type: "entryUpdate", id, patch });
        if (patch.status === "done" || patch.status === "failed" || patch.status === "rejected") {
          this.persistActiveTask().catch(() => {});
        }
      },
    });
  }

  public refreshWorkspaceRoot(): void {
    this.runner.setWorkspaceRoot(this.getWorkspaceRoot());
  }

  public async initializeSecrets(): Promise<void> {
    this.cachedSecretKey = (await this.context.secrets.get(SECRET_API_KEY)) || "";
    const vsCfg = vscode.workspace.getConfiguration("bebasAgent");
    if (!this.secretsInitialized) {
      this.secretsInitialized = true;
      const store = this.getStateStore();
      const savedMode = store.get<{ mode?: string; model?: string }>(SESSION_MODE_KEY);
      this.activeMode = ((savedMode?.mode || vsCfg.get<string>("defaultMode") || "auto")) as AgentMode;
      this.activeModel = savedMode?.model || vsCfg.get<string>("defaultModel") || "bebas/auto";
    }
    if (!this.restoredOnBoot) {
      this.restoredOnBoot = true;
      await this.restoreLastActiveSession();
    }
  }

  private getStateStore(): vscode.Memento {
    return vscode.workspace.workspaceFolders?.length
      ? this.context.workspaceState
      : this.context.globalState;
  }

  private restoreTaskIntoRunner(found: SavedHistoryTask): void {
    this.activeTaskId = found.id;
    this.activeMode = (found.mode || this.activeMode || "auto") as AgentMode;
    this.activeModel = found.model || this.activeModel || "bebas/auto";
    this.runner.restoreState({
      plan: found.plan,
      timeline: found.timeline,
      conversation: found.conversation,
    });
    const lastUser = [...found.timeline].reverse().find((t) => t.kind === "user");
    this.lastUserPrompt = lastUser?.text || "";
  }

  private async restoreLastActiveSession(): Promise<void> {
    if (this.runner.getState().timeline.length > 0) return;
    const store = this.getStateStore();
    const activeId = store.get<string>(ACTIVE_TASK_KEY);
    if (activeId === "") return; // User explicitly started a fresh +New task before reload
    const hist = store.get<SavedHistoryTask[]>(HISTORY_KEY) ?? [];
    if (hist.length === 0) return;
    const target = (activeId ? hist.find((h) => h.id === activeId) : undefined) ?? hist[0];
    if (target) {
      this.restoreTaskIntoRunner(target);
    }
  }

  private getWorkspaceRoot(): string {
    const folder = vscode.workspace.workspaceFolders?.[0];
    return folder ? folder.uri.fsPath : process.cwd();
  }

  private buildEffectiveConfig(): GatewayConfig & { keySource: string } {
    const vsCfg = vscode.workspace.getConfiguration("bebasAgent");
    const settingKey = (vsCfg.get<string>("apiKey") || "").trim();
    const secretKey = this.cachedSecretKey.trim();
    const cliCfg = readCliFallbackConfig();

    const chosenKey = settingKey || secretKey || (cliCfg.apiKey || "").trim();
    const keySource = settingKey
      ? "Pengaturan VS Code"
      : secretKey
        ? "SecretStorage"
        : cliCfg.apiKey
          ? "~/.bebas-ai.json"
          : "Kosong";

    const eff = resolveEffectiveConfig({
      baseUrl: vsCfg.get<string>("baseUrl") || undefined,
      apiKey: chosenKey,
      mode: this.activeMode,
      model: this.activeModel,
      autoApproveWrites: vsCfg.get<boolean>("autoApproveWrites") ?? false,
      autoApproveCommands: vsCfg.get<boolean>("autoApproveCommands") ?? false,
    });
    return { ...eff, keySource };
  }

  private post(msg: Record<string, unknown>): void {
    this.view?.webview.postMessage(msg);
    this.editorPanel?.webview.postMessage(msg);
  }

  public async attachRestoredPanel(panel: vscode.WebviewPanel): Promise<void> {
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };
    const nonce = crypto.randomBytes(16).toString("hex");
    panel.webview.html = renderSidebarHtml(nonce, panel.webview.cspSource);
    panel.webview.onDidReceiveMessage((msg) => {
      this.handleWebviewMessage(msg).catch((err) => {
        const m = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Bebas Agent error: ${m}`);
      });
    });
    panel.onDidDispose(() => {
      if (this.editorPanel === panel) this.editorPanel = undefined;
    });
    this.editorPanel = panel;
    await this.initializeSecrets();
    await this.sendInitPayload();
  }

  private getLeftEditorColumn(): vscode.ViewColumn {
    // Keep modified files & diffs on the left side away from the agent panel on the right
    if (this.editorPanel && this.editorPanel.viewColumn === vscode.ViewColumn.One) {
      return vscode.ViewColumn.Two;
    }
    return vscode.ViewColumn.One;
  }

  private async openDiffInLeftColumn(
    id: string,
    payload: { absPath: string; relPath: string; before: string; after: string },
    preserveFocus = false,
  ): Promise<void> {
    const leftUri = vscode.Uri.parse(`bebas-diff:/before/${encodeURIComponent(payload.relPath)}?id=${id}`);
    const rightUri = vscode.Uri.parse(`bebas-diff:/after/${encodeURIComponent(payload.relPath)}?id=${id}`);
    this.diffProvider.set(leftUri, payload.before);
    this.diffProvider.set(rightUri, payload.after);
    await vscode.commands.executeCommand(
      "vscode.diff",
      leftUri,
      rightUri,
      `Preview Agen: ${payload.relPath}`,
      { viewColumn: this.getLeftEditorColumn(), preserveFocus, preview: true },
    );
  }

  private async revealEditedFileOnLeft(payload: {
    absPath: string;
    relPath: string;
    before: string;
    after: string;
    existed: boolean;
  }): Promise<void> {
    if (!fs.existsSync(payload.absPath)) return;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(payload.absPath));
    const editor = await vscode.window.showTextDocument(doc, {
      viewColumn: this.getLeftEditorColumn(),
      preserveFocus: true,
      preview: false,
    });
    const changedLine = findFirstChangedLine(payload.before, payload.after);
    const pos = new vscode.Position(Math.min(changedLine, Math.max(0, doc.lineCount - 1)), 0);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
    const endLine = Math.min(doc.lineCount - 1, changedLine + 2);
    const hiRange = new vscode.Range(pos, new vscode.Position(endLine, doc.lineAt(endLine).text.length));
    editor.setDecorations(this.editHighlightType, [hiRange]);
    setTimeout(() => {
      try {
        editor.setDecorations(this.editHighlightType, []);
      } catch {
        // Editor may already be closed
      }
    }, 4500);
  }

  public async focusRightSidebar(): Promise<void> {
    try {
      await vscode.commands.executeCommand("workbench.view.extension.bebas-agent-right");
      await vscode.commands.executeCommand("bebasAgent.rightView.focus");
      return;
    } catch {
      await this.openAsRightPanel();
    }
  }

  public async openAsRightPanel(): Promise<void> {
    if (this.editorPanel) {
      this.editorPanel.reveal(vscode.ViewColumn.Beside, false);
      this.sendInitPayload().catch(() => {});
      return;
    }
    const targetCol = vscode.window.activeTextEditor
      ? vscode.ViewColumn.Beside
      : vscode.ViewColumn.Two;
    const panel = vscode.window.createWebviewPanel(
      "bebasAgent.panel",
      "Bebas AI Agent",
      targetCol,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [this.context.extensionUri] },
    );
    const readyPromise = new Promise<void>((resolve) => {
      this.panelReadyResolver = resolve;
      setTimeout(resolve, 1200);
    });
    const nonce = crypto.randomBytes(16).toString("hex");
    panel.webview.html = renderSidebarHtml(nonce, panel.webview.cspSource);
    panel.webview.onDidReceiveMessage((msg) => {
      this.handleWebviewMessage(msg).catch((err) => {
        const m = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Bebas Agent error: ${m}`);
      });
    });
    panel.onDidDispose(() => {
      if (this.editorPanel === panel) this.editorPanel = undefined;
    });
    this.editorPanel = panel;
    await readyPromise;
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    const nonce = crypto.randomBytes(16).toString("hex");
    webviewView.webview.html = renderSidebarHtml(nonce, webviewView.webview.cspSource);

    webviewView.webview.onDidReceiveMessage((msg) => {
      this.handleWebviewMessage(msg).catch((err) => {
        const m = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Bebas Agent error: ${m}`);
      });
    });
  }

  private async sendInitPayload(): Promise<void> {
    const cfg = this.buildEffectiveConfig();
    const st = this.runner.getState();
    this.post({
      type: "init",
      config: {
        baseUrl: cfg.baseUrl,
        hasApiKey: Boolean(cfg.apiKey),
        keySource: cfg.keySource,
        mode: this.activeMode,
        model: this.activeModel,
        autoApproveWrites: cfg.autoApproveWrites,
        autoApproveCommands: cfg.autoApproveCommands,
      },
      running: st.running,
      timeline: st.timeline,
      plan: st.plan,
    });
    const models = await fetchGatewayModels(cfg);
    this.post({ type: "models", models });
  }

  private async handleWebviewMessage(msg: Record<string, unknown>): Promise<void> {
    const type = String(msg.type || "");

    if (type === "ready") {
      await this.initializeSecrets();
      await this.sendInitPayload();
      if (this.panelReadyResolver) {
        const r = this.panelReadyResolver;
        this.panelReadyResolver = null;
        r();
      }
      return;
    }

    if (type === "openAsPanel") {
      await this.openAsRightPanel();
      return;
    }

    if (type === "refreshModels") {
      const cfg = this.buildEffectiveConfig();
      const models = await fetchGatewayModels(cfg);
      this.post({ type: "models", models });
      return;
    }

    if (type === "setModeModel") {
      if (typeof msg.mode === "string") this.activeMode = msg.mode as AgentMode;
      if (typeof msg.model === "string") this.activeModel = msg.model;
      await this.getStateStore().update(SESSION_MODE_KEY, {
        mode: this.activeMode,
        model: this.activeModel,
      });
      return;
    }

    if (type === "setAutoRun") {
      const enabled = Boolean(msg.enabled);
      const vsCfg = vscode.workspace.getConfiguration("bebasAgent");
      await vsCfg.update("autoApproveWrites", enabled, vscode.ConfigurationTarget.Global);
      await vsCfg.update("autoApproveCommands", enabled, vscode.ConfigurationTarget.Global);
      return;
    }

    if (type === "newTask") {
      await this.startNewTaskAsync();
      return;
    }

    if (type === "stopAgent") {
      this.rejectAllPending();
      this.runner.stop();
      return;
    }

    if (type === "runPrompt") {
      const prompt = typeof msg.prompt === "string" ? msg.prompt : "";
      const image = typeof msg.image === "string" ? msg.image : undefined;
      if (prompt.trim()) this.lastUserPrompt = prompt;
      if (typeof msg.mode === "string") this.activeMode = msg.mode as AgentMode;
      if (typeof msg.model === "string") this.activeModel = msg.model;
      await this.runner.runTurn(prompt, image);
      await this.persistActiveTask();
      return;
    }

    if (type === "continueTurn") {
      await this.runner.runTurn("Continue completing the remaining steps concisely.");
      await this.persistActiveTask();
      return;
    }

    if (type === "retryTurn") {
      const p = this.lastUserPrompt || "Continue and fix any issue cleanly.";
      await this.runner.runTurn(p);
      await this.persistActiveTask();
      return;
    }

    if (type === "revertChange") {
      const id = String(msg.id || "");
      const rev = this.revertPayloads.get(id);
      if (!rev) return;
      if (rev.existed) {
        fs.writeFileSync(rev.absPath, rev.before, "utf8");
      } else if (fs.existsSync(rev.absPath)) {
        fs.unlinkSync(rev.absPath);
      }
      this.revertPayloads.delete(id);
      this.post({
        type: "entryUpdate",
        id,
        patch: { status: "reverted", canRevert: false, text: `Reverted: ${rev.relPath}` },
      });
      vscode.window.showInformationMessage(`Reverted ${rev.relPath}`);
      return;
    }

    if (type === "openFile") {
      const raw = String(msg.filePath || "").replace(/^file:\/\/\/?/i, "");
      const lineMatch = raw.match(/^(.*?)(?:#L(\d+)(?:-L?\d+)?|:(\d+))$/i);
      const cleanRaw = (lineMatch ? lineMatch[1] : raw).replace(/^\/+([a-zA-Z]:)/, "$1");
      const lineNum = Number(lineMatch?.[2] || lineMatch?.[3] || 0);
      if (!cleanRaw) return;
      const target = path.isAbsolute(cleanRaw)
        ? cleanRaw
        : path.resolve(this.getWorkspaceRoot(), cleanRaw);
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        const editor = await vscode.window.showTextDocument(doc, {
          viewColumn: this.getLeftEditorColumn(),
          preserveFocus: false,
          preview: false,
        });
        if (lineNum > 0) {
          const pos = new vscode.Position(Math.max(0, lineNum - 1), 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
        }
      } else if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(target));
      }
      return;
    }

    if (type === "openExternalUrl") {
      const targetUrl = String(msg.url || "").trim();
      if (/^https?:\/\//i.test(targetUrl)) {
        await vscode.env.openExternal(vscode.Uri.parse(targetUrl));
      }
      return;
    }

    if (type === "approval") {
      const id = String(msg.id || "");
      const dec = String(msg.decision || "reject") as ApprovalDecision;
      const resolver = this.pendingApprovals.get(id);
      if (resolver) {
        this.pendingApprovals.delete(id);
        resolver(dec);
      }
      return;
    }

    if (type === "openDiff") {
      const id = String(msg.id || "");
      const payload = this.diffPayloads.get(id);
      if (!payload) return;
      await this.openDiffInLeftColumn(id, payload, false);
      return;
    }

    if (type === "insertCode") {
      const code = typeof msg.code === "string" ? msg.code : "";
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage("Buka file di editor terlebih dahulu untuk menyisipkan kode.");
        return;
      }
      await editor.edit((eb) => {
        eb.replace(editor.selection, code);
      });
      return;
    }

    if (type === "requestEditorContext") {
      const ctx = await this.collectEditorContext();
      const chunks: string[] = [];
      if (ctx.activeFile) chunks.push(`File: ${ctx.activeFile}`);
      if (ctx.selectionText) chunks.push(`\`\`\`\n${ctx.selectionText}\n\`\`\``);
      if (ctx.diagnosticsText) chunks.push(`Problems:\n${ctx.diagnosticsText}`);
      if (chunks.length === 0) {
        vscode.window.showInformationMessage("Tidak ada file aktif atau error di editor saat ini.");
        return;
      }
      this.post({ type: "insertPromptContext", text: chunks.join("\n\n") });
      return;
    }

    if (type === "openSettingsModal") {
      await this.sendInitPayload();
      return;
    }

    if (type === "saveSettings") {
      const vsCfg = vscode.workspace.getConfiguration("bebasAgent");
      if (typeof msg.baseUrl === "string" && msg.baseUrl.trim()) {
        await vsCfg.update("baseUrl", msg.baseUrl.trim(), vscode.ConfigurationTarget.Global);
      }
      if (typeof msg.apiKey === "string" && msg.apiKey.trim()) {
        await this.context.secrets.store(SECRET_API_KEY, msg.apiKey.trim());
        this.cachedSecretKey = msg.apiKey.trim();
      }
      await vsCfg.update(
        "autoApproveWrites",
        Boolean(msg.autoApproveWrites),
        vscode.ConfigurationTarget.Global,
      );
      await vsCfg.update(
        "autoApproveCommands",
        Boolean(msg.autoApproveCommands),
        vscode.ConfigurationTarget.Global,
      );
      vscode.window.showInformationMessage("Pengaturan Bebas Agent tersimpan.");
      await this.sendInitPayload();
      return;
    }

    if (type === "listHistory") {
      const hist = this.getStateStore().get<SavedHistoryTask[]>(HISTORY_KEY) ?? [];
      this.post({
        type: "historyList",
        items: hist.map((h) => ({ id: h.id, title: h.title, mode: h.mode, updatedAt: h.updatedAt })),
      });
      return;
    }

    if (type === "loadHistory") {
      const id = String(msg.id || "");
      const store = this.getStateStore();
      const hist = store.get<SavedHistoryTask[]>(HISTORY_KEY) ?? [];
      const found = hist.find((h) => h.id === id);
      if (!found) return;
      this.rejectAllPending();
      this.restoreTaskIntoRunner(found);
      await store.update(ACTIVE_TASK_KEY, found.id);
      await this.sendInitPayload();
      return;
    }

    if (type === "deleteHistory") {
      const id = String(msg.id || "");
      const store = this.getStateStore();
      const hist = store.get<SavedHistoryTask[]>(HISTORY_KEY) ?? [];
      const next = hist.filter((h) => h.id !== id);
      await store.update(HISTORY_KEY, next);
      if (this.activeTaskId === id) {
        this.activeTaskId = null;
        await store.update(ACTIVE_TASK_KEY, "");
      }
      this.post({
        type: "historyList",
        items: next.map((h) => ({ id: h.id, title: h.title, mode: h.mode, updatedAt: h.updatedAt })),
      });
    }
  }

  private rejectAllPending(): void {
    for (const [id, resolver] of this.pendingApprovals.entries()) {
      this.pendingApprovals.delete(id);
      resolver("reject");
    }
  }

  public async flushPersistence(): Promise<void> {
    await this.persistActiveTask();
  }

  private persistActiveTask(): Promise<void> {
    const job = this.persistQueue.then(async () => {
      const st = this.runner.getState();
      if (st.timeline.length === 0) return;
      if (!this.activeTaskId) {
        this.activeTaskId = `tsk_${crypto.randomUUID().slice(0, 8)}`;
      }
      const store = this.getStateStore();
      const firstUser = st.timeline.find((t) => t.kind === "user");
      const title = (firstUser?.text || "Tugas Bebas Agent").replace(/\s+/g, " ").slice(0, 48);
      const hist = store.get<SavedHistoryTask[]>(HISTORY_KEY) ?? [];
      const compacted = compactTaskForPersistence(st.timeline, st.conversation);
      const entry: SavedHistoryTask = {
        id: this.activeTaskId,
        title,
        mode: this.activeMode,
        model: this.activeModel,
        updatedAt: new Date().toISOString(),
        plan: st.plan,
        timeline: compacted.timeline,
        conversation: compacted.conversation,
      };
      const next = [entry, ...hist.filter((x) => x.id !== entry.id)].slice(0, 20);
      await store.update(HISTORY_KEY, next);
      await store.update(ACTIVE_TASK_KEY, this.activeTaskId);
    });
    this.persistQueue = job.catch(() => {});
    return job;
  }

  private async readDiagnosticsText(relPath?: string): Promise<string> {
    const wsRoot = this.getWorkspaceRoot();
    const lines: string[] = [];
    const all = vscode.languages.getDiagnostics();
    for (const [uri, diags] of all) {
      if (uri.scheme !== "file" || diags.length === 0) continue;
      const rel = path.relative(wsRoot, uri.fsPath).replace(/\\/g, "/");
      if (relPath && rel !== relPath.replace(/\\/g, "/")) continue;
      for (const d of diags) {
        if (d.severity > vscode.DiagnosticSeverity.Warning) continue;
        const sev = d.severity === vscode.DiagnosticSeverity.Error ? "ERROR" : "WARN";
        lines.push(`${rel}:${d.range.start.line + 1}: [${sev}] ${d.message}`);
        if (lines.length >= 60) break;
      }
      if (lines.length >= 60) break;
    }
    return lines.length > 0 ? lines.join("\n") : "Tidak ada error atau warning aktif di Problems.";
  }

  private async collectEditorContext(): Promise<EditorContextInfo> {
    const wsRoot = this.getWorkspaceRoot();
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.scheme !== "file") {
      return { diagnosticsText: await this.readDiagnosticsText() };
    }
    const rel = path.relative(wsRoot, editor.document.uri.fsPath).replace(/\\/g, "/");
    const sel = editor.selection;
    const selectionText = !sel.isEmpty ? editor.document.getText(sel) : undefined;
    const selectionRange = !sel.isEmpty
      ? `L${sel.start.line + 1}-L${sel.end.line + 1}`
      : undefined;
    const diagnosticsText = await this.readDiagnosticsText(rel);
    return {
      activeFile: rel,
      selectionText,
      selectionRange,
      diagnosticsText: diagnosticsText.startsWith("Tidak ada") ? undefined : diagnosticsText,
    };
  }

  public async triggerPromptFromEditor(prompt: string): Promise<void> {
    await this.focusRightSidebar();
    await this.runner.runTurn(prompt);
    await this.persistActiveTask();
  }

  public async startNewTaskAsync(): Promise<void> {
    await this.persistActiveTask();
    this.rejectAllPending();
    this.runner.reset();
    this.activeTaskId = null;
    this.lastUserPrompt = "";
    await this.getStateStore().update(ACTIVE_TASK_KEY, "");
    await this.sendInitPayload();
  }

  public startNewTask(): void {
    this.startNewTaskAsync().catch(() => {});
  }
}

let activeProviderRef: BebasAgentViewProvider | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const diffProvider = new DiffContentProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider("bebas-diff", diffProvider),
  );

  const provider = new BebasAgentViewProvider(context, diffProvider);
  activeProviderRef = provider;
  await provider.initializeSecrets();

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      provider.refreshWorkspaceRoot();
    }),
    vscode.window.registerWebviewViewProvider(BebasAgentViewProvider.viewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerWebviewPanelSerializer("bebasAgent.panel", {
      async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel) {
        await provider.attachRestoredPanel(webviewPanel);
      },
    }),
  );

  const statusBtn = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 1000);
  statusBtn.text = "$(sparkle) Bebas Agent";
  statusBtn.tooltip = "Buka Bebas AI Agent di Sidebar Kanan seperti Antigravity (Ctrl+Alt+B)";
  statusBtn.backgroundColor = new vscode.ThemeColor("statusBarItem.prominentBackground");
  statusBtn.command = "bebasAgent.focus";
  statusBtn.show();
  context.subscriptions.push(statusBtn);

  context.subscriptions.push(
    vscode.commands.registerCommand("bebasAgent.focus", () => {
      provider.focusRightSidebar().catch(() => {});
    }),
    vscode.commands.registerCommand("bebasAgent.openAsPanel", () => {
      provider.openAsRightPanel().catch(() => {});
    }),
    vscode.commands.registerCommand("bebasAgent.newTask", () => {
      provider.startNewTask();
    }),
    vscode.commands.registerCommand("bebasAgent.sendSelection", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      const sel = editor.document.getText(editor.selection).trim();
      if (!sel) {
        vscode.window.showInformationMessage("Pilih blok kode terlebih dahulu.");
        return;
      }
      await provider.triggerPromptFromEditor(
        `Analisa kode terpilih pada file aktif dan jelaskan / perbaiki jika ada bug:\n\`\`\`\n${sel}\n\`\`\``,
      );
    }),
    vscode.commands.registerCommand("bebasAgent.fixDiagnostics", async () => {
      const editor = vscode.window.activeTextEditor;
      const wsRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
      const rel = editor ? path.relative(wsRoot, editor.document.uri.fsPath).replace(/\\/g, "/") : ".";
      await provider.triggerPromptFromEditor(
        `Periksa semua error compiler/linter (get_diagnostics) pada '${rel}', baca kode terkait, lalu perbaiki hingga bersih.`,
      );
    }),
    vscode.commands.registerCommand("bebasAgent.configure", async () => {
      const key = await vscode.window.showInputBox({
        prompt: "Masukkan API Key Bebas AI (sk-bebas-...) dari https://ai.falahw.my.id/",
        password: true,
        ignoreFocusOut: true,
      });
      if (key && key.trim()) {
        await context.secrets.store(SECRET_API_KEY, key.trim());
        await provider.initializeSecrets();
        vscode.window.showInformationMessage("API Key Bebas Agent disimpan.");
      }
    }),
  );

  // Auto-open Bebas Agent in the right sidebar (like Antigravity) on startup
  provider.focusRightSidebar().catch(() => {});

  // Check ~/.bebas-ai.json quietly so first launch notices missing config if needed
  const cliCfg = readCliFallbackConfig();
  const hasSecret = Boolean(await context.secrets.get(SECRET_API_KEY));
  const hasSetting = Boolean(vscode.workspace.getConfiguration("bebasAgent").get<string>("apiKey"));
  if (!hasSecret && !hasSetting && !cliCfg.apiKey && !fs.existsSync(path.join(process.cwd(), ".bebas-ai.json"))) {
    // User can paste API key in sidebar Settings anytime
  }
}

export async function deactivate(): Promise<void> {
  await activeProviderRef?.flushPersistence();
}
