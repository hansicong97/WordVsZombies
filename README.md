# 单词保卫战（Word vs Zombies）

**[在线玩「萌芽守卫队」](https://hansicong97.github.io/WordVsZombies/)** · [玩法与存档指南](web/README.md) · [单元词包样例](web/public/course.example.json)

在三章九关里，用英语单词守住校门。第一次玩，点「开始冒险」选择第一关，用「经典支援」暂停战斗、慢慢读题。熟悉后可以试试边布阵边答题的「阳光连答」。

![萌芽守卫队的校园](web/public/art/cover.webp)

## 保存进度

- 直接用浏览器打开游戏，无需注册或安装。可按学生切换档案，导入单元词包，复习错词，查看近七天的学习记录。
- 进度保存在当前浏览器中。同一浏览器的使用者可以切换档案，请使用昵称。换设备、换浏览器或从本机版迁移时，先在原地址逐个学生导出 JSON，再到新地址的「导入与备份」恢复。
- 首次联网打开游戏后，在设置中等到「离线版已就绪」，即可在支持离线缓存的浏览器中从原网址重开。清除站点数据可能同时清除存档，请定期备份。

## 本地运行

开发环境使用 Node.js 22。在仓库根目录执行下列命令。

```powershell
Set-Location web
npm ci
npm test
npm run build
npm run play
```

看到启动提示后打开 [本机游戏](http://localhost:51527/)。已有本地成品也可直接运行 `web/Play.cmd`。

## 网站更新

推送到 GitHub 的 `main` 分支后，[发布工作流](.github/workflows/pages.yml) 会运行测试、构建并校验离线文件，最后将 `web/dist/` 发布到 GitHub Pages。请勿将个人词包或学生备份放进 `web/public/`。
