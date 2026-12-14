import type { Method } from "./keyof.ts";

type RouteDef = {
  method: Method;
  path: `/${string}`;
};

export const annotated: Record<string, RouteDef> = {
  getUser: { method: "GET", path: "/users/:id" },
  createUser: { method: "POST", path: "/users" },
};

export const routes = {
  getUser: { method: "GET", path: "/users/:id" },
  createUser: { method: "POST", path: "/users" },
} satisfies Record<string, RouteDef>;

export const routesConst = {
  getUser: { method: "GET", path: "/users/:id" },
  createUser: { method: "POST", path: "/users" },
} as const satisfies Record<string, RouteDef>;

export type RouteName = keyof typeof routesConst;
