# Digital Twin Dashboard

基于 Vue 3、TypeScript 和 Three.js 的车间数字孪生看板。通过三维仿真观察 CNC 机床、机械臂和 AGV 的协同作业。页面中的设备状态与生产数据来自本地模拟。

## 本地运行

准备 Node.js 24 和 pnpm 11.25.0，在项目根目录执行：

```sh
pnpm install
pnpm dev
```

打开终端输出的地址。Vite 默认使用 5173 端口。

| 入口 | 功能 |
| --- | --- |
| [全厂视角](http://localhost:5173/) | 查看车间布局、设备状态和物流路网，暂停或继续仿真 |
| [单元特写](http://localhost:5173/?cell) | 观察单个生产单元的作业过程和数据趋势 |

两个视图各自运行独立的仿真时钟。如果端口变化，在实际地址末尾添加 `?cell` 即可打开单元特写。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm test` | 运行 Vitest 测试 |
| `pnpm check` | 检查代码格式和 TypeScript 类型 |
| `pnpm build` | 检查类型并生成生产文件到 `dist/` |
| `pnpm preview` | 在本地预览构建结果 |
| `pnpm models` | 重新生成 `public/models/` 中的 GLB 模型，会覆盖同名文件 |

项目已包含 GLB 模型，首次启动可直接使用。

## 代码导航

- [页面入口](src/main.ts) 根据 URL 参数加载全厂看板或单元特写。
- [全厂看板](src/factory/Dashboard.vue) 提供设备信息和视角控制。[车间布局](src/factory/layout.ts) 和[仿真逻辑](src/factory/simulation.ts) 分别定义空间配置与运行过程。
- [单元特写](src/App.vue) 组合了[三维场景](src/scene.ts)、[产线逻辑](src/line.ts) 和[趋势图](src/Trend.vue)。
- [模型导出脚本](tools/export.mjs) 用于生成场景所需的模型资源。
