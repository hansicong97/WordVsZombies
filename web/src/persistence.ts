import { normalizeProfile, validProfile, type Attempt, type Profile, type Store } from './store';

// wvz-web-v1 始终保持原样。每个学生独立的库内，题次和摘要在同一事务里提交。
const SNAPSHOT = 'snapshot';
const ATTEMPTS = 'attempts';
const CURRENT = 'current';
const writes = new WeakMap<Store, Promise<boolean>>();

/** 切换学生或更新页面前，等同一个库里排队的最后一笔写入真正完成。 */
export async function flushStorage(store: Store) {
  while (store.storageOk) {
    const last = writes.get(store);
    if (!last) return true;
    if (!(await last)) return false;
    if (last === writes.get(store)) return store.storageOk;
  }
  return false;
}
interface Snapshot {
  revision: number;
  writer?: string;
  count: number;
  data: Omit<Profile, 'history'>;
}

function snapshot(profile: Profile, revision: number): Snapshot {
  const { history, ...data } = profile;
  return { revision, count: history?.length ?? 0, data: structuredClone(data) };
}

function openDatabase(studentId: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('wvz-web-v2:' + studentId, 1);
    let stopped = false;
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      reject(new Error('本机存储未就绪'));
    };
    const timer = setTimeout(stop, 4000);
    request.onerror = request.onblocked = stop;
    request.onupgradeneeded = () => {
      if (stopped) return request.transaction!.abort();
      const db = request.result;
      db.createObjectStore(SNAPSHOT);
      const attempts = db.createObjectStore(ATTEMPTS, { keyPath: 'key' });
      attempts.createIndex('day', 'day');
      attempts.createIndex('id', 'id');
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (stopped) request.result.close();
      else resolve(request.result);
    };
  });
}

interface Loaded {
  profile: Profile;
  revision: number;
  writer?: string;
}

function readOrMigrate(db: IDBDatabase, store: Store) {
  return new Promise<Loaded>((resolve, reject) => {
    // 读写锁覆盖检查与首次迁移，两个标签同时启动时只允许第一个写入。
    const tx = db.transaction([SNAPSHOT, ATTEMPTS], 'readwrite');
    const meta = tx.objectStore(SNAPSHOT);
    const attempts = tx.objectStore(ATTEMPTS);
    let result: Loaded;
    const timer = setTimeout(() => {
      try {
        tx.abort();
      } catch {
        /* 已结束 */
      }
      reject(new Error('存档读取超时'));
    }, 12000);
    tx.onabort = () => {
      clearTimeout(timer);
      reject(tx.error);
    };
    tx.oncomplete = () => {
      clearTimeout(timer);
      resolve(result);
    };
    function readBack() {
      const header = meta.get(CURRENT);
      const history = attempts.getAll();
      history.onsuccess = () => {
        try {
          const { revision, count, data, writer } = header.result as Snapshot;
          const profile: Profile = { ...data, history: history.result };
          if (
            !Number.isSafeInteger(revision) ||
            revision < 1 ||
            count !== profile.history!.length ||
            !validProfile(profile)
          )
            return tx.abort();
          result = { revision, writer, profile: normalizeProfile(profile) };
        } catch {
          tx.abort();
        }
      };
    }
    const request = meta.getKey(CURRENT);
    request.onsuccess = () => {
      if (request.result !== undefined) return readBack();
      // 不用空白档替换损坏的旧档。add 和读回校验也会拒绝残缺的数据库。
      if (!store.storageOk) return tx.abort();
      try {
        const seed = store.raw;
        meta.add(snapshot(seed, 1), CURRENT);
        for (const attempt of seed.history ?? []) attempts.add(attempt);
        readBack();
      } catch {
        tx.abort();
      }
    };
  });
}

/** 连接失败时继续使用内存里的原档，允许导出，绝不把临时进度写回旧键。 */
export async function connectStorage(store: Store, onFailure: (reason: string) => void) {
  let db: IDBDatabase | undefined;
  let active = true;
  function stop(reason = '存档不可写') {
    if (!active) return;
    active = false;
    db?.close();
    store.failStorage();
    onFailure(reason);
  }
  try {
    const connection = (db = await openDatabase(store.studentId));
    connection.onversionchange = () => stop('请刷新版本');
    connection.onclose = () => stop();
    const {
      profile,
      revision: initialRevision,
      writer: initialWriter,
    } = await readOrMigrate(connection, store);
    if (!active) return;
    const writer = crypto.getRandomValues(new Uint32Array(4)).join('-');
    let revision = initialRevision;
    store.attach(profile, (data: Profile, append: Attempt[]) => {
      if (!active) return;
      try {
        // 保存时立即固定这次的摘要，不能在异步回调里再读取可变的 data。
        // 连续排队的写入也要验证前一笔确实来自本页，防止与其他标签的序号碰撞。
        const previousWriter = revision === initialRevision ? initialWriter : writer;
        const next = snapshot(data, ++revision);
        next.writer = writer;
        const tx = connection.transaction([SNAPSHOT, ATTEMPTS], 'readwrite');
        const meta = tx.objectStore(SNAPSHOT);
        const current = meta.get(CURRENT);
        let reason = '存档不可写';
        writes.set(
          store,
          new Promise<boolean>((resolve) => {
            tx.oncomplete = () => resolve(true);
            tx.onabort = () => {
              resolve(false);
              stop(reason);
            };
          }),
        );
        current.onsuccess = () => {
          const previous = current.result as Snapshot | undefined;
          if (
            !active ||
            previous?.revision !== next.revision - 1 ||
            previous.writer !== previousWriter
          ) {
            reason = '其他页面已更新';
            return tx.abort();
          }
          if (previous.count + append.length !== next.count) return tx.abort();
          try {
            const attempts = tx.objectStore(ATTEMPTS);
            for (const attempt of append) attempts.add(attempt);
            meta.put(next, CURRENT);
          } catch {
            tx.abort();
          }
        };
      } catch {
        stop();
      }
    });
  } catch {
    stop();
  }
}
