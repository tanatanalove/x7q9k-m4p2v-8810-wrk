import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type AgentMode =
  | "codex"
  | "beli"
  | "auto"
  | "coding"
  | "android"
  | "web"
  | "security"
  | "browse"
  | "reasoning"
  | "bebas";

export interface GatewayConfig {
  baseUrl: string;
  apiKey: string;
  mode: AgentMode;
  model: string;
  autoApproveWrites: boolean;
  autoApproveCommands: boolean;
}

export interface CliBebasConfig {
  baseUrl?: string;
  apiKey?: string;
  defaultMode?: string;
}

export const CLI_CONFIG_PATH = path.join(os.homedir(), ".bebas-ai.json");
export const DEFAULT_GATEWAY_URL = "https://ai.falahw.my.id";

export function readCliFallbackConfig(configPath = CLI_CONFIG_PATH): CliBebasConfig {
  try {
    if (!fs.existsSync(configPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8")) as CliBebasConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function normalizeBaseUrl(raw?: string): string {
  const clean = (raw || DEFAULT_GATEWAY_URL).trim().replace(/\/+$/, "");
  return clean || DEFAULT_GATEWAY_URL;
}

export function resolveEffectiveConfig(
  overrides: Partial<GatewayConfig>,
  cliFallbackPath = CLI_CONFIG_PATH,
): GatewayConfig {
  const cliCfg = readCliFallbackConfig(cliFallbackPath);
  const baseUrl = normalizeBaseUrl(overrides.baseUrl || cliCfg.baseUrl);
  const apiKey = (overrides.apiKey || cliCfg.apiKey || "").trim();
  const mode = (overrides.mode || "auto") as AgentMode;
  const model = (overrides.model || "bebas/auto").trim() || "bebas/auto";

  return {
    baseUrl,
    apiKey,
    mode,
    model,
    autoApproveWrites: Boolean(overrides.autoApproveWrites),
    autoApproveCommands: Boolean(overrides.autoApproveCommands),
  };
}
