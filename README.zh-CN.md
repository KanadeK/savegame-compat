<p align="center">
  <img src="docs/assets/hero.svg" alt="savegame-compat——让每一段玩家旅程都能继续读取" width="920">
</p>

# savegame-compat

> 在游戏更新破坏玩家存档之前，让 CI 先失败。

`savegame-compat` 是一个零运行时依赖的 Node.js CLI 与 GitHub Action。它会把
仓库中保留的真实旧存档依次送入实际迁移链，在每一步校验对应 schema，再检查
玩家 ID、进度、物品数量、经济数值等游戏不变量。每个 fixture 会执行两次，
因此使用随机数、当前时间或不稳定遍历顺序的迁移也会被发现。

[English](README.md) ·
[配置说明](docs/configuration.md) ·
[迁移操作](docs/migrations.md) ·
[失败修复手册](docs/repair-guide.md)

## 一分钟验收

```bash
git clone https://github.com/KanadeK/savegame-compat.git
cd savegame-compat
npm ci
node bin/savegame-compat.js verify \
  --config examples/skyfarer/savegame.config.json \
  --json artifacts/report.json \
  --html artifacts/report.html
```

预期输出：

```text
PASS Skyfarer: 3/3 fixtures compatible with save version 3
  [ok] v1-veteran.json  1->3  2 steps
  [ok] v2-early-access.json  2->3  1 step
  [ok] v3-current.json  3->3  0 steps
Migration executions: 3; fixture versions: 1, 2, 3
```

这不是固定输出。v1→v2 的声明式迁移会移动货币字段并逐项重塑背包；v2→v3
会执行 JavaScript 迁移，把玩家和世界状态拆成新结构。每一个中间结果都会先
通过对应版本 schema，才进入下一步。

## 能抓住什么

- 字段改名或删除，但没有迁移。
- 已发布版本之间存在迁移断层。
- 中间结果或最终结果不符合 schema。
- 玩家 ID、等级、背包数量等在迁移中丢失。
- 重塑背包后出现重复物品 ID。
- `Date.now()`、`Math.random()` 等造成非确定性输出。
- 缺少某一个已配置版本的真实 fixture。
- 当前版本存档已经和当前 schema 不一致。
- 试图通过 JSON Pointer 或深合并键污染对象原型。

## 接入自己的游戏

```bash
npm install --save-dev github:KanadeK/savegame-compat#v0.1.0
npx savegame-compat init
npx savegame-compat verify
```

当存档格式升级时：

1. 不要修改旧 fixture。
2. 新增当前版本 schema 与至少一个当前 fixture。
3. 新增上一版本到当前版本的迁移。
4. 增加 `currentVersion`。
5. 为 schema 无法表达的业务规则增加 invariant。
6. 运行 `npx savegame-compat verify`。

完整三代示例见 [examples/skyfarer](examples/skyfarer)。

## GitHub Action

```yaml
- uses: actions/checkout@v4
- uses: KanadeK/savegame-compat@v0.1.0
  with:
    config: savegame.config.json
```

Action 不需要安装依赖，会把摘要写入 GitHub Actions 的 Job Summary，并生成
不包含玩家字段内容的 JSON/HTML 报告。

## 命令

| 命令 | 实际行为 |
| --- | --- |
| `init [dir]` | 创建可立即验证的配置、schema 和 fixture；默认拒绝覆盖。 |
| `verify` | 两次执行全部真实迁移，逐步校验 schema、不变量和版本覆盖。 |
| `inspect save.json` | 校验源存档并显示准确迁移路线。 |
| `migrate save.json` | 输出经过校验的迁移副本；默认拒绝覆盖已有文件。 |

## 边界

- 输入必须是 JSON 对象。二进制、压缩、加密或引擎原生存档需要先做确定性
  JSON 导出/导入适配。
- JavaScript 迁移模块属于仓库代码，会拥有与 CLI 相同的本地权限；不可信
  输入应使用声明式 JSON 迁移。
- 只支持向前迁移，明确拒绝降级。
- 没有遥测、网络请求、账号、云服务或运行时依赖。

## 验收与修复

```bash
npm ci
npm run verify
```

完整门禁包括 47 个单元/集成测试、健康迁移、必须失败的坏存档、隐私报告检查、
密钥扫描、确定性打包、SHA-256 以及从 `.tgz` 全新安装后的再次验收。

失败时不要把旧 fixture 直接改成新格式。按照
[失败修复手册](docs/repair-guide.md) 找到错误码，修复迁移后先定点验证，再跑
全量门禁。

MIT © KanadeK。
