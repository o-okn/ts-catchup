export function portWithOr(port?: number): number {
  return port || 8080;
}

export function portWithNullish(port?: number): number {
  return port ?? 8080;
}

export type Config = {
  server?: {
    port?: number;
  };
};

export function portOf(config: Config): number | undefined {
  return config.server?.port;
}
