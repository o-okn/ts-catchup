export const defaultConfig = {
  port: 8080,
  host: "localhost",
  debug: false,
};

export type Config = typeof defaultConfig;

export type ConfigKey = keyof Config;

export type PortType = Config["port"];

export type ConfigValue = Config[ConfigKey];

export function getConfig<K extends keyof Config>(config: Config, key: K): Config[K] {
  return config[key];
}

export const methods = ["GET", "POST", "PUT", "DELETE"] as const;

export type Method = (typeof methods)[number];
