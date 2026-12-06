# TripFlow 旅中改线助手

TripFlow 是一个旅中自由输入改线原型。访问者可以描述出发时间改变、预算变少、想找座位等变化。模型将文本转成结构化约束，行程引擎在上海衡复街区的演示地点中筛选和排序，再把路线、预计到场时间和入场缓冲放到同一张地图上。用户可以预览、采用或撤销草案。16:30 的摄影展及 10 分钟入场缓冲是固定条件。

旅行衣橱沿用 [AIWardrobe](https://github.com/yzy20040507-ops/AIWardrobe) 的样衣和天气感知搭配思路。改线后可以看到更新的目的地和步行时长，雨天带来不同的裤装推荐和随身清单。支持换装、上传衣物照片、勾选清单。照片和衣橱选择保存在当前浏览器中。

## 本地体验

直接打开 `index.html` 可以体验文本规则。使用 Node.js 20+ 安装本机模型运行库并启动完整预览。

```powershell
npm ci --ignore-scripts
npm start
```

浏览器打开 `http://127.0.0.1:4173/`。场所名、预约、花费、开放时间及通勤耗时均是演示设定。地图底图使用上海衡复街区道路数据，路线为演示连线。

## 自由文本与模型

- **本机模型**。通过「启用模型」选择通义千问。需要支持 WebGPU 的浏览器，首次会下载和编译模型；文字在本机运行。 [WebLLM](https://webllm.mlc.ai/)
- **云模型**。在同一处使用 OpenRouter OAuth 授权自己的账号。公开版调用 `openrouter/free`，授权在当前浏览器标签页保存。 [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth)
- **文字试用**。无需安装或授权，按规则读取常见表达和显式数值。模型调用失败时会标注规则回退。适用于预览交互和预约校验。

用自己的 OpenAI 兼容服务时，将 `TRIPFLOW_API_KEY` 和 `TRIPFLOW_MODEL` 配置为服务端环境变量。`TRIPFLOW_API_BASE` 可选，默认 `https://api.openai.com/v1/`。通过本机环境配置或 Node.js 的 `--env-file` 传入密钥。模型需支持 JSON 模式。 [Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)

```powershell
node --env-file=.env server.cjs
```

自由输入始终可见。任一模型返回的时间、预算、步行条件和场景偏好均经字段验证。路线引擎根据固定地点的时间、花费和预约缓冲独立计算。服务端默认监听本机。

如需调用原 AIWardrobe 服务，将 `TRIPFLOW_WARDROBE_URL` 设为其后端地址，例如 `http://127.0.0.1:8000`。旅行衣橱会显示「使用 AIWardrobe 推荐」，把当前城市、场景和停留点传给它的 `/api/recommendation`。原服务独立读取自己的衣橱和天气配置。公开版默认可直接试用样衣、手动录入和规则搭配。

## 发布投递版

1. 将项目推到本人 GitHub 仓库的 `main` 分支。
2. 在仓库 **Settings → Pages → Build and deployment** 将 Source 设为 **GitHub Actions**。启用后运行一次 **Deploy TripFlow to GitHub Pages**。
3. 打开 Actions 部署结果给出的 `https://账号.github.io/仓库名/`。投递前，从未登录的浏览器和国内手机流量试一次，确认核心操作走得通。 [GitHub Pages 官方发布说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

GitHub Pages 版本可使用文字试用，也可在浏览器启用本机模型或授权 OpenRouter。要默认提供共享模型，需要单独部署服务端和管理调用配额。浏览器端模型运行库随网页一并发布，模型权重由 WebLLM 下载。

## 作品陈述

> TripFlow 是一个旅中改线助手。用户可以输入“我迟到了半小时，预算只剩 30 元，想找室内坐会儿”。模型读取这个变化，行程引擎排除赶不上预约的路线，再把调整后的路线、开销和预计到场时间一起展示。用户看过草案后确认是否更新。

当前状态为个人作品原型。网页包含针对小红书、携程的产品切入点，以及后续可用性验证计划。

## 设计参考与素材

- 地图与站点联动参考 [Wanderlog](https://wanderlog.com/travel-maps)，路线图预览和替换参考 [Trip.Planner](https://www.trip.com/newsroom/trip-com-launches-trip-planner-smart-itineraries-tailored-to-your-travel-style-with-real-time-recommendations/)。
- 武康大楼摄影 [Suicasmo · CC0](https://commons.wikimedia.org/wiki/File:Wukang_Mansion_20250504-3.jpg)，运动鞋摄影 [Wikimedia Commons · CC0](https://commons.wikimedia.org/wiki/File:Sports_shoes.jpg)。
- 样衣来源为 [AIWardrobe demo](https://github.com/yzy20040507-ops/AIWardrobe/tree/main/backend/uploads/demo)。原项目的 MIT 许可证附于 `assets/wardrobe/LICENSE`。
- `assets/map-data.js` 是上海衡复街区 `[31.2008, 121.4268, 31.2190, 121.4477]` 内的道路和公园数据，经简化坐标及样式分组后以 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。数据来自 [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。
