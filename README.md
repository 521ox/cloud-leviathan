# 云海巨兽 · 破晓航线 (Cloud Leviathan)

一款运行在浏览器中的 3D 空中巨兽移动要塞冒险游戏。玩家驾驭 60 米长的生物机械巨兽航行于云海群岛之上，在巨兽背甲建造炮台与工坊、深入生物机械动力舱检修跳动的心脏、操控重炮与防空炮进行弹道交锋，并利用滑索登岛或接舷敌方要塞。

## 技术栈

- **渲染引擎**：Three.js (`three/webgpu` + TSL 节点着色器，自动回退 WebGL 2)，含 CSM 级联阴影、GTAO、Bloom、ACES 色调映射、动态分辨率缩放（DRS）、室内外独立 PMREM 反射、Web Worker 天空生成、SSS 生物心脏与体积光柱。
- **物理引擎**：`@dimforge/rapier3d` 90Hz 固定步长（移动甲板参考系角色控制器、滑索动力学、抛物线炮弹与防空真弹道拦截）。
- **声场系统**：纯 Web Audio 程序化合成（环境风浪、呼吸/心跳、进舱船体低通闷响、多普勒炮弹呼啸、齐射与命中音效）。
- **前端与状态**：React 19 + TypeScript + Zustand + Vite 8。
- **美术管线**：Blender 4.5 LTS 程序化建模 + Cycles 烘焙 + `gltf-transform` / Meshopt / KTX2 (Basis Universal) 3 级 LOD（详见 [art/README.md](art/README.md)）。

## 快速开始

> 运行期压缩模型 `public/models/*.glb` 由 **Git LFS** 托管，克隆仓库前请确保已安装 `git-lfs`。

```bash
git lfs install
git clone https://github.com/521ox/cloud-leviathan.git
cd cloud-leviathan
git lfs pull
npm ci
npm run dev
```

### 常用命令

```bash
npm run dev          # 启动本地开发服务器
npm run typecheck    # TypeScript 类型检查
npm test             # 运行资产契约与战斗物理单测
npm run build        # 类型检查并构建生产包
npm run preview      # 本地预览生产构建
npm run assets       # （可选，需 Blender 4.5 LTS）从 art/blender 重新烘焙并压缩模型
```

## 操作说明

- `W / S`：航行加减档 / 甲板与舱内移动，`A / D`：转向或左右移动，`Shift`：奔跑，`Space`：停船或跳跃
- `Tab`：宏观掌舵 / 甲板漫游切换，`B`：要塞建造，`F`：操控主炮，`T`：切换瞄准部位
- `E`：采矿 / 进出动力舱 / 长按检修 / 开炮 / 开箱，`Q`：滑索登岛或接舷夺宝
- `M`：静音切换，`R`：视角复位，`F3`：开关实时性能面板（FPS / Draw Calls / Triangles）
- 访问 `/?study=starfall` 可进入星陨遗迹展示视角（`1–4` 切换机位，`H` 隐藏界面，`Esc` 进入探索）

### 航海图与巨兽技能

- `N` 或点击雷达打开全域航海图。点选海域设置航标，再点一次取消；顶部罗盘显示转向、方位和距离。键盘可在海图上用方向键移动、回车标记。
- 掌舵或操炮时按 `C` 潜云避炮（22 体力），按 `V` 向前冲撞（30 体力），命中敌舰可破甲并使其僵直。触屏可直接点技能按钮。
- 破晓号动力舱内按 `G` 或点击「心脏超频」拉闸，30 秒内航速和主炮装填效率加倍，锅炉与齿轮故障加速，注意检修。

航程自动保存在当前浏览器的 `localStorage`。刷新或切换画质后，在标题页点「继续航程」从母舰出发；滑索、接舷操作和在途炮弹不会保留。无有效存档时点「开始破晓航程」。标题页的「新航程」和设置里的「重新开始航程」经确认后清除本地进度。展示模式独立于存档。

## 协作与升级流程

本项目采用 **Issue 驱动 + PR 审查** 的长期迭代协作模式，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
