function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  const methods: Record<string, unknown> = {
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(String(key)) ? store.get(String(key))! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };

  return new Proxy({} as Storage, {
    get(_target, prop) {
      if (prop === "length") return store.size;
      if (typeof prop === "string" && prop in methods) return methods[prop];
      if (typeof prop === "string" && store.has(prop)) return store.get(prop);
      return undefined;
    },
    set(_target, prop, value) {
      if (typeof prop === "string" && prop !== "length" && !(prop in methods)) {
        store.set(prop, String(value));
        return true;
      }
      return false;
    },
    deleteProperty(_target, prop) {
      if (typeof prop === "string") {
        store.delete(prop);
      }
      return true;
    },
    has(_target, prop) {
      return typeof prop === "string" && (store.has(prop) || prop in methods || prop === "length");
    },
    ownKeys() {
      return Array.from(store.keys());
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === "string" && store.has(prop)) {
        return {
          enumerable: true,
          configurable: true,
          writable: true,
          value: store.get(prop),
        };
      }
      return undefined;
    },
  });
}

// Node v26+ exposes a `localStorage` getter returning `undefined` unless
// `--localstorage-file` is passed, which shadows happy-dom's Storage in Vitest.
if (typeof globalThis.localStorage === "undefined") {
  const storage =
    typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : createMemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
}
