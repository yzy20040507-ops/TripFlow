# TripFlow 上海步行行程

TripFlow 用于有固定到场时间的城市步行行程。选定起终点、日期和出发时间后，应用查询实际步行路网。旅途中可以用自由文本描述迟到、步行上限或想增加的停留。模型负责理解文字，路线计算依据真实地点、步行时间和到场限制。候选路线可以先预览，再采用或撤销。

## 在线体验

[打开 TripFlow](https://yzy20040507-ops.github.io/TripFlow/)

- **行程**支持搜索上海地点、使用浏览器定位、在地图选点，或者填入武康大楼和上海图书馆两个实地点位。可加一个中途停留并指定时长。
- **改线**接受自由文本，如“想在路上喝杯咖啡，停 10 分钟，步行不超过 40 分钟”。地图对比当前路线与备选路线，采用前会重新查询完整的步行路径。
- **旅行衣橱**按出发地和行程时段匹配天气预报。可以替换样衣、上传自己的衣物并勾选清单。照片保存在浏览器里。
- **项目说明**记录数据来源和设计参考。

当前支持上海范围内的同日步行行程，统一使用上海当地时间。步行到达时间是路网估算。地图未记录的费用、实时排队和场地可用性需要核对，路线不保证这些条件。天气为时段预报。

## 数据与依赖

- 地点搜索使用 [Photon](https://github.com/komoot/photon)，沿途地点使用 [Private.coffee Overpass](https://overpass.private.coffee/) 或 Photon。仅在用户主动查询时请求，地点数据属 [OpenStreetMap contributors / ODbL](https://www.openstreetmap.org/copyright)。
- 步行使用 [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html)。路由请求间隔至少一秒，页面保留最近的查询结果。公共服务有使用限制，适用于当前作品集的小流量使用。
- 天气使用 [Open-Meteo](https://open-meteo.com/)。地图使用 [Leaflet](https://leafletjs.com/)，营业时段解析使用未经修改的 [opening_hours.js](https://github.com/opening-hours/opening_hours.js) 和 [SunCalc](https://github.com/mourner/suncalc)。发布目录包含第三方许可证，也可以从上述项目获取源代码。
- 样衣来源为 [AIWardrobe](https://github.com/yzy20040507-ops/AIWardrobe/tree/main/backend/uploads/demo)，MIT 许可证见 `assets/wardrobe/LICENSE`。运动鞋照片来自 [Wikimedia Commons · CC0](https://commons.wikimedia.org/wiki/File:Sports_shoes.jpg)。

## 启动与模型

```powershell
npm ci --ignore-scripts
npm start
```

浏览器打开 `http://127.0.0.1:4173/`。不连接模型也能查真实路线，并使用本地规则解析常见描述。

- **本机模型**在改线页启用通义千问。需要支持 WebGPU，首次下载约 300 MB 的模型文件，输入在设备上处理。
- **云模型**可通过 [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth) 授权当前标签页。网页只使用免费模型路由。
- 本地服务可用 `TRIPFLOW_API_KEY`、`TRIPFLOW_MODEL` 和可选的 `TRIPFLOW_API_BASE` 接入支持 JSON 输出的 Chat Completions 服务。`TRIPFLOW_WARDROBE_URL` 可接入单独运行的 AIWardrobe 服务。

GitHub Pages 使用 `.github/workflows/pages.yml` 自动发布。浏览器公共版可使用本机或用户授权的云模型，无需配置站点共享密钥。
