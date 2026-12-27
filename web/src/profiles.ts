/** 标签页内锁定学生，避免另一页切换后把设置写到错误的档案。 */
const ACTIVE = 'wvz-student';
const NAME = 'wvz-name:';
const primary = 'default';
const validId = (id: string) => id === primary || /^[a-f0-9]{32}$/.test(id);

function currentId() {
  try {
    const id = sessionStorage.getItem(ACTIVE) ?? localStorage.getItem(ACTIVE) ?? primary;
    if (validId(id) && (id === primary || localStorage.getItem(NAME + id))) {
      sessionStorage.setItem(ACTIVE, id);
      return id;
    }
  } catch {
    /* 禁用浏览器存储时沿用默认档 */
  }
  return primary;
}

export const studentId = currentId();
export const studentKey = (key: string) => (studentId === primary ? key : key + ':' + studentId);

export function studentName(id = studentId) {
  try {
    return localStorage.getItem(NAME + id) || '同学 1';
  } catch {
    return '同学 1';
  }
}
export function students() {
  const ids = new Set([primary]);
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(NAME) && validId(key.slice(NAME.length))) ids.add(key.slice(NAME.length));
  }
  return [...ids].map((id) => ({ id, name: studentName(id) }));
}

export function saveStudent(name: string, rename = false) {
  const next = name.trim();
  if (!next || next.length > 16) throw Error('请输入 1–16 字的昵称');
  if (students().some((s) => s.name === next && (!rename || s.id !== studentId)))
    throw Error('昵称已存在，请换一个');
  const id = rename
    ? studentId
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
  if (!rename && localStorage.getItem(NAME + id) !== null) throw Error('请重试');
  localStorage.setItem(NAME + id, next);
  return id;
}

export function selectStudent(id: string) {
  if (!students().some((s) => s.id === id)) throw Error('未找到该学生');
  localStorage.setItem(ACTIVE, id);
  sessionStorage.setItem(ACTIVE, id);
}
