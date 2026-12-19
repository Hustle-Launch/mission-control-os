export type BoaRouteRule = {
  src?: string;
  dest?: string;
  status?: number;
  handle?: string;
  continue?: boolean;
  caseSensitive?: boolean;
  methods?: string[];
  headers?: Record<string, string>;
  [key: string]: unknown;
};

export type BoaConfig = {
  version?: number;
  routes?: BoaRouteRule[];
  [key: string]: unknown;
};

export declare const STATIC_SECURITY_RULE: Readonly<{
  src: string;
  headers: Readonly<Record<string, string>>;
  continue: true;
}>;

export declare function normalizeBoaConfig(
  config: BoaConfig,
  options?: { ogFiles?: ReadonlyArray<string> },
): {
  config: BoaConfig & { routes: BoaRouteRule[] };
  injectedSecurityRule: boolean;
  normalizedHeaderRules: number;
  changed: boolean;
};
