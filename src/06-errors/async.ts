export async function failLater(message: string): Promise<never> {
  await Promise.resolve();
  throw new Error(message);
}

export async function withoutAwait(): Promise<string> {
  try {
    return failLater("not caught here");
  } catch {
    return "caught";
  }
}

export async function withAwait(): Promise<string> {
  try {
    return await failLater("caught here");
  } catch {
    return "caught";
  }
}
