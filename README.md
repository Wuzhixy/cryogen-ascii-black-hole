# CRYOGEN · 引力字符场

用 Three.js、WebGL2 和 GLSL 绘制的全屏动态 ASCII 黑洞。冰蓝色笔画沿吸积盘和引力透镜形成的弧线排列，远处的星点固定在背景中。

![CRYOGEN 动态黑洞的浏览器截图](preview/CRYOGEN-4K-s.png)

## 运行

下载 [CRYOGEN.html](CRYOGEN.html)，用支持 WebGL 2 的浏览器直接打开。离线版已内嵌 Three.js 和全部着色器。

开发时，在仓库根目录运行以下命令，然后打开 [本地预览](http://127.0.0.1:8375/)。

```sh
python -m http.server 8375 --bind 127.0.0.1
```

修改源码后，运行 `node tools/offline.cjs` 重新生成单文件离线版。

## 操作

| 操作 | 功能 |
| --- | --- |
| 拖动 / 滚轮 | 调整视角 / 缩放镜头 |
| H 或长按画面 | 显示或隐藏控制面板 |
| + / − | 放大或缩小字符 |
| 空格 | 暂停或继续 |
| C | 切换配色 |
| F 或双击画面 | 切换全屏 |
| R | 恢复初始设置 |

默认采用 CRYOGEN 配色、纯 ASCII 模式和 6 × 10 像素字符。将面板中的「字符大小」调至 1.00，保留 Ultra 基础网格，即可使用 3 × 5 像素字符。此时 4K 画面包含 552,960 个字符单元。

## 渲染

GPU 预计算光线轨迹，再分层采样吸积盘、次级像和临界光环。每个单元根据亮度和流向，从 16 个方向与 8 档笔重之间插值。场景分辨率随负载调整，最终字形按输出像素绘制。

[查看局部笔画放大图](preview/CRYOGEN-detail.png)

项目包含 Three.js r187，许可见 [Three.js MIT License](vendor/LICENSE)。
