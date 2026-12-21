# 验证记录与发布检查

测试环境为 macOS、Node 22.14、Chrome 和 Playwright。浏览器测试只开一个 worker，关闭自动重试。用例、样本和断言随源码提供。

## 2026-12-21 发布实测

[源码版本 0ac02c1](https://github.com/kobe148/sprout-studio/commit/0ac02c112a59acb93bd8a927ab55c1ebcbd7aada) 对应 [Pages 产物 e1949da](https://github.com/kobe148/sprout-studio/commit/e1949daaceca1f4615e324c795a01e7128e1eec1)。匿名克隆、npm ci 和重新构建通过，dist 与发布目录的 6 个线上文件逐字节一致。

- 本地检查通过 27 项单测、11 项隔离运行时测试和 8 项整站测试。
- 使用公开 URL 再跑整站的 8 项测试及 1 项真实 Qwen 测试，9 项通过，未自动重试。线上是同一组用例的复验。
- 从点击到预览 iframe 出现，真实 Qwen 路径单次 19,482 ms，包括网络与模型初始化。测试继续断言标题、字段、录入、续改和刷新后的记录。快速模式的植物应用从点击到标题可见且显示已保存为 58 ms。导入 214 条记录后从点击到渲染全部卡片为 112 ms。三者任务、终点不同，不作等效性能对比。

![公网实测。Qwen 首版的四个字段、继续修改增加的喂食人、刷新后保存的黑豆记录](live-qwen.png)

## 从干净目录复跑

```sh
npm ci
npm run check
npm audit --audit-level=high
```

默认使用本机 Chrome。如果只安装了 Playwright Chromium，在 macOS 或 Linux 上可以执行 `npx playwright install chromium` 后用 `PW_CHANNEL=chromium npm run check`。实际 GPU 支持取决于设备和驱动。

```sh
LIVE_QWEN=1 npm run e2e -- tests/qwen.spec.ts --trace off
TEST_URL=https://kobe148.github.io/sprout-studio/ npm run e2e -- tests/studio.spec.ts
```

前一条在本地生产构建上测试真实推理，需先运行 build，首次需下载模型。后一条用全新浏览器上下文验证线上静态部署。配置 TEST_URL 会跳过本地预览服务器。

## 验收标准

| 层次 | 验证内容 | 通过条件 |
| --- | --- | --- |
| 构建 | TypeScript 严格模式、Vite、运行时打包 | 编译无错误，默认入口按需加载推理模块 |
| 27 项单测 | 规划、结构校验、版本迁移、CSV、可选服务端 | 全部通过。服务器测试注入模型替身，验证超时、取消、限流和单次修复 |
| 11 项运行时测试 | 320 px 宽的沙箱 iframe | 记录可增删改查，控件可用，金额、分类、打卡和计时符合预期 |
| 8 项整站测试 | 桌面端和 390 px 移动视口 | 新建、预览、持久化、分支恢复、导出重开、多标签冲突、删除确认和不支持 GPU 时的错误处理 |
| 独立模型测试 | 真实 WebGPU、Qwen3 0.6B | 用户选择后才请求权重。模型应生成宠物应用与食物字段，可输入记录并继续加列，刷新后两者仍在 |

## 证据与局限

- **真实推理**。本地生产构建单次从点击到出现预览框 12,608 ms，随后验证应用标题与字段。实际字段为宠物名、食物名称、食物克数、喂食日期。初期探测中自驾花销曾被推断成清单，现对账本和首个金额字段加了约束。下载网络与硬件差异显著，此单次时间不代表分位数。
- **公开数据**。从 [USGS Past Day CSV](https://earthquake.usgs.gov/earthquakes/feed/v1.0/csv.php) 选取 place、id、time、mag、depth、status 并映射成中文表头，保留 [214 条快照](../tests/fixtures/earthquakes.csv)。时间覆盖 2026-12-20 09:46 至 2026-12-21 09:33 UTC，状态为 174 条 automatic、40 条 reviewed。整站测试在独立副本中将 ci41593008 改为 reviewed，刷新后计数 41，导出再解析并比较全部单元格。测试修改对原始数据无影响。
- **人工编写的测试数据**。分类器的 11 组中英文留出提示共 22 条，另有 6 条拒识输入。该小样本用于回归，不是线上用户准确率。账本和冲突测试也使用构造数据。
- **覆盖边界**。移动视口只在桌面 Chrome 模拟，未测 iOS Safari 或 Android 真机。未连接付费模型、未做外部并发压测、未验证多地区下载成功率。CSV 面向数据分析，可能追加完成或打卡列，不保证可还原应用状态，尤其当原表已含 8 列时。

## 对抗复核与回归

| 复核 | 反例和处理 | 回归位置 |
| --- | --- | --- |
| 第一轮 | 只给脚本权限时原生表单提交被拦截。改用按钮直接校验并提交 | runtime.spec.ts |
| 第一轮 | 恢复旧版本后新列读到旧值。分配字段 ID 时避开整个历史；金额不合法时拒绝恢复到账本 | project.test.ts、studio.spec.ts |
| 第一轮 | “收入 ”末尾的空格导致收支倒置。规范化方向，未知项报错，核对 10,000 减 120 得 9,880 | csv.test.ts、studio.spec.ts |
| 第一轮 | 分类选项可携带 CSV 真实值。禁止 CSV 项目调用云端，HTML 导出明确列出分享范围 | project.test.ts |
| 第一轮 | 浏览器历史可能重新挂载旧记录。等待前次事务，重新读取，冲突后冻结旧页，允许导出 | studio.spec.ts |
| 第二轮 | 按负责人分组的八列看板改名时意外多加一列。保留分组键，已有看板不补状态列 | project.test.ts |
| 第二轮 | 看板导出时完成列与任务状态矛盾。已有明确完成选项时只导出业务状态；切换视图同步勾选值 | project.test.ts、studio.spec.ts |
| 发布复测 | 后台标签点击新增时一次未出现表单。改为等标题加载并像用户一样显式切换标签，连续跑 8 次双标签场景，均通过 | studio.spec.ts |

[移动端截图](mobile.png) · [实现说明](design.md) · [返回首页](../README.md)
