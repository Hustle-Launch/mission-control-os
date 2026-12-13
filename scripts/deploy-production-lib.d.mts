export type DeployOptions = {
  dryRun: boolean;
  withConvex: boolean;
  allowDirty: boolean;
  allowBranch: boolean;
  help: boolean;
};

export type ParseDeployArgsResult =
  | { ok: true; options: DeployOptions }
  | { ok: false; error: string };

export function parseDeployArgs(argv: readonly string[]): ParseDeployArgsResult;
export function extractViteEnvVars(raw: string): Record<string, string>;
export function validateProdViteEnv(
  viteEnv: Record<string, string | undefined>,
): { ok: true } | { ok: false; error: string };
export function findUnoverriddenLocalViteKeys(
  localEnvRaw: string,
  pulledViteEnv: Record<string, string>,
): string[];
export function buildIsolatedViteBuildEnv(
  baseEnv: Record<string, string | undefined>,
  pulledViteEnv: Record<string, string>,
): Record<string, string>;
export function buildDeployPlan(opts: {
  dryRun: boolean;
  withConvex: boolean;
}): string[];
