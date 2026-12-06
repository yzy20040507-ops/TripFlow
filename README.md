# TripFlow 旅中改线助手

TripFlow 是一份可交互的产品作品集。访问者可以在上海半日游工作台里点击地图标记、缩放、拖动地图，模拟下雨、排队或走累，比较替代路线并确认行程。16:30 的预约及 10 分钟入场缓冲是固定约束。

旅行衣橱沿用 [AIWardrobe](https://github.com/yzy20040507-ops/AIWardrobe) 的样衣和天气感知搭配思路。改线后可以看到更新的目的地和步行时长，雨天带来不同的裤装推荐和随身清单。支持换装、上传衣物照片、勾选清单。照片和衣橱选择保存在当前浏览器中。

## 本地体验

直接打开 `index.html`，或用 Node.js 20+ 启动本地预览。

```powershell
node server.cjs
```

浏览器打开 `http://127.0.0.1:4173/`。默认走规则演示。场所名、预约、花费、开放时间及通勤耗时均是演示设定。地图底图使用上海衡复街区道路数据，路线为演示连线。

## 模型接入

可使用已授权的 OpenAI 或兼容 Chat Completions 的模型服务。将 `TRIPFLOW_API_KEY` 和 `TRIPFLOW_MODEL` 配置为服务端环境变量。`TRIPFLOW_API_BASE` 可选，默认 `https://api.openai.com/v1/`。通过本机环境配置或 Node.js 的 `--env-file` 传入密钥，提交前确认仓库没有包含密钥。模型需支持 JSON 模式。 [Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)

```powershell
node --env-file=.env server.cjs
```

启用后，偏好区会显示自然语言输入。规则先按开放时间、步行时间和预约缓冲筛选。模型只返回现有候选 ID 的排序，浏览器与服务器都会核验。调用失败时回到原有规则排序。服务器默认只监听本机。

如需调用原 AIWardrobe 服务，将 `TRIPFLOW_WARDROBE_URL` 设为其后端地址，例如 `http://127.0.0.1:8000`。旅行衣橱会显示「使用 AIWardrobe 推荐」，把当前城市、场景和停留点传给它的 `/api/recommendation`。原服务独立读取自己的衣橱和天气配置。公开版默认可直接试用样衣、手动录入和规则搭配。

## 发布投递版

1. 将项目推到本人 GitHub 仓库的 `main` 分支。
2. 在仓库 **Settings → Pages → Build and deployment** 将 Source 设为 **GitHub Actions**。启用后运行一次 **Deploy TripFlow to GitHub Pages**。
3. 打开 Actions 部署结果给出的 `https://账号.github.io/仓库名/`。投递前，从未登录的浏览器和国内手机流量试一次，确认核心操作走得通。 [GitHub Pages 官方发布说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

GitHub Pages 部署的是静态演示版本。演示无需外部地图服务、字体 CDN 或模型密钥。要对外提供模型模式，需要部署服务端并设置限流、访问控制和费用上限。

## 作品陈述

> TripFlow 是一个旅中改线助手。比如人在上海玩，临时下雨，傍晚还有展览预约。原型会先排除赶不上的候选，然后把每条可行路线的步行时间、开销和预计到场时间摆在一起，最后由用户确认。在接入模型后，用户可以直接说想怎么逛，模型在可行候选里做排序。

当前状态为个人作品原型。网页包含针对小红书、携程的产品切入点，以及后续可用性验证计划。

## 设计参考与素材

- 地图与站点联动参考 [Wanderlog](https://wanderlog.com/travel-maps)，路线图预览和替换参考 [Trip.Planner](https://www.trip.com/newsroom/trip-com-launches-trip-planner-smart-itineraries-tailored-to-your-travel-style-with-real-time-recommendations/)。
- 武康大楼摄影 [Suicasmo · CC0](https://commons.wikimedia.org/wiki/File:Wukang_Mansion_20250504-3.jpg)，运动鞋摄影 [Wikimedia Commons · CC0](https://commons.wikimedia.org/wiki/File:Sports_shoes.jpg)。
- 样衣来源为 [AIWardrobe demo](https://github.com/yzy20040507-ops/AIWardrobe/tree/main/backend/uploads/demo)。原项目的 MIT 许可证附于 `assets/wardrobe/LICENSE`。
- `assets/map-data.js` 是上海衡复街区 `[31.2008, 121.4268, 31.2190, 121.4477]` 内的道路和公园数据，经简化坐标及样式分组后以 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。数据来自 [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。
