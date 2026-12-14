type Entry<V> = {
  value: V;
  expiresAt: number;
};

export class TtlCache<K, V> {
  readonly #entries = new Map<K, Entry<V>>();
  readonly #ttlMs: number;
  readonly #now: () => number;

  constructor(ttlMs: number, now: () => number = Date.now) {
    this.#ttlMs = ttlMs;
    this.#now = now;
  }

  get(key: K): V | undefined {
    return this.#lookup(key)?.value;
  }

  #lookup(key: K): Entry<V> | undefined {
    const entry = this.#entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    if (entry.expiresAt <= this.#now()) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry;
  }

  set(key: K, value: V): void {
    this.#entries.set(key, { value, expiresAt: this.#now() + this.#ttlMs });
  }

  getOrSet(key: K, load: (key: K) => V): V {
    const cached = this.#lookup(key);
    if (cached !== undefined) {
      return cached.value;
    }
    const value = load(key);
    this.set(key, value);
    return value;
  }

  map<U>(f: (value: V) => U): TtlCache<K, U> {
    const out = new TtlCache<K, U>(this.#ttlMs, this.#now);
    for (const [key, entry] of this.#entries) {
      if (entry.expiresAt > this.#now()) {
        out.#entries.set(key, { value: f(entry.value), expiresAt: entry.expiresAt });
      }
    }
    return out;
  }

  get size(): number {
    return this.#entries.size;
  }
}
