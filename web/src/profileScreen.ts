import './profiles.css';
import { flushStorage } from './persistence';
import { saveStudent, selectStudent, studentId, studentName, students } from './profiles';
import { $, actions, app, button, downloadBackup, esc, head, show, store } from './ui';

export function profileScreen(back: () => void) {
  let roster: ReturnType<typeof students> = [];
  try {
    roster = students();
  } catch {
    /* 禁用存储时只能导出 */
  }
  const available = roster.length && store.storageOk;
  show(
    'study',
    `<section class="paper profiles">
    ${head('本机学生')}
    <p>当前为 <b>${esc(studentName())}</b>。词包、成绩和练习记录按学生分开保存。</p>
    <p>请使用昵称，避免填写真名。共用设备上的其他人也能切换档案。</p>
    ${
      available
        ? `<div class="student-list">${roster
            .map(
              ({ id, name }) =>
                `<div><b>${esc(name)}</b>${id === studentId ? '当前学生' : button('use-' + id, '切换')}</div>`,
            )
            .join('')}</div>
      <label>学生昵称 <input name="nickname" maxlength="16" autocomplete="off" placeholder="输入昵称"></label>
      <footer>${button('add', '添加并切换', 'green')}${button('rename', '修改当前昵称')}</footer>`
        : ''
    }
    <p role="status">${available ? '' : '当前无法安全切换，请先导出备份。'}</p>
    ${button('save', '导出当前学生备份', 'link')}</section>`,
  );
  let busy = false;
  actions(app, async (action) => {
    if (busy) return;
    if (action === 'back') return back();
    if (action === 'save') return downloadBackup();
    const status = $('.profiles [role=status]');
    busy = true;
    try {
      if (!(await flushStorage(store))) throw Error('进度尚未保存，已停止切换。请先导出备份。');
      const input = $<HTMLInputElement>('[name=nickname]');
      if (action === 'rename') {
        saveStudent(input.value, true);
        return profileScreen(back);
      }
      const id = action === 'add' ? saveStudent(input.value) : action.slice(4);
      selectStudent(id);
      // 重新启动以释放旧学生的数据库连接、语音、题目和输入监听。
      location.reload();
    } catch (e) {
      status.textContent =
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : '本机暂时无法保存学生信息，请导出备份。';
      busy = false;
    }
  });
}
