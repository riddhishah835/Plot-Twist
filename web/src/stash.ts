/** The player's own GIFs, kept on their phone so they can be thrown again at the next party. */
export interface Stashed {
  id: number;
  data: ArrayBuffer;
}

const MOST = 24;

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open('plot-twist', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('gifs', { keyPath: 'id', autoIncrement: true });
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise((done, fail) => {
      const request = work(db.transaction('gifs', mode).objectStore('gifs'));
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  } finally {
    db.close();
  }
}

export const stash = {
  /** Newest first. Empty when private browsing refuses storage. */
  all: () => run('readonly', (s) => s.getAll() as IDBRequest<Stashed[]>).then((list) => list.reverse(), (): Stashed[] => []),
  async add(data: ArrayBuffer): Promise<void> {
    await run('readwrite', (s) => s.add({ data })).catch(() => {});
    for (const old of (await stash.all()).slice(MOST)) await stash.remove(old.id);
  },
  remove: (id: number) => run('readwrite', (s) => s.delete(id)).catch(() => {}),
};
