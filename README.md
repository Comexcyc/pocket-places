# 🐻 口袋好去处 · Pocket Places

把 Google Maps 上的好地方放进口袋。下次想找「去过、适合看日落的咖啡店」，点一下咖啡分类，选去过，再搜日落。

## 先试一下

下载并解压仓库，用 Chrome 打开 web/index.html。可以先点「试试 3 个示例地点」，或点「＋ 收藏地点」粘贴地图分享文字。点卡片翻面查看位置、分类、到访状态和收藏理由。背面可以编辑地点、打开地图，点「翻回」返回正面。支持系统减少动态效果设置。再次点选中的分类即可取消筛选。

分类、状态、街区、收藏理由都可以编辑。分类数量随搜索和状态筛选更新。分类根据名称关键词推断，可手动改。从 Google Maps 分享（或粘贴短链接）时，应用会展开链接并自动补全店名、地址与分类后直接收藏，默认「想去」；成功时不再打开手工表单。仅对相同链接提示重复。

## 地点介绍与口碑

翻面可阅读三张里斯本示例卡的中文摘记，标注日期和出处，内容为手工整理的快照。自建地点不套用示例评价。配置 **SERPAPI_KEY** 后，翻面在应用内显示 **Google Maps** 评价摘记，并尽量附带 **Tripadvisor / Yelp** 片段（同一密钥；有密钥时不以站外链接为主路径）。缺 `data_id` 时会先用店名+位置查 Maps 再拉评价。无密钥时点「查找百科介绍」查 Wikipedia，可选打开 Tripadvisor / Yelp 网页；不再默认跳到「店名 + reviews」的 Google 网页搜索。同名分店仍可能对错地点。

分享入库时会展开短链并补全店名、地址、分类；评价摘记走 **托管 Places API**（推荐）或构建时注入的 SerpAPI。翻面刷新时再拉 Tripadvisor / Yelp。**手机用户无需配置任何密钥。**

### 发布者一次性配置（Yingcan）

手机端默认不向用户要 `SERPAPI_KEY`。你任选一种方式（做一次即可）：

1. **托管代理（推荐，密钥不进安装包）**
   - 在任意 HTTPS 主机上部署：`SERPAPI_KEY=… PLACE_API_PUBLIC=1 HOST=0.0.0.0 PORT=8080 node server.mjs`
   - 可选：`POCKET_APP_TOKEN=…` 并在客户端请求头带 `X-Pocket-Token`
   - 把该 HTTPS 根地址写入 **`PLACE_API_BASE`**（`ios/Secrets.plist` / `android/secrets.properties` 或 CI 环境变量），然后打 release 包
   - 密钥只留在服务器环境变量；仓库里只提交公开的 API 地址也可以

2. **CI 构建时注入（无独立主机时）**  
   在 GitHub Actions / Xcode Cloud 等设 `SERPAPI_KEY`，release 构建写进 `BuildConfig` / 环境变量。用户仍零配置，但密钥会在二进制里。

| 端 | 发布者配置 |
|----|------------|
| **iOS** | `PLACE_API_BASE=https://…`（优先）或 CI `SERPAPI_KEY` |
| **Android** | 同上（`android/secrets.properties` 已 gitignore） |
| **Web / 代理** | `SERPAPI_KEY=… PLACE_API_PUBLIC=1 node server.mjs` |

可选：网页端再设 `BRAVE_SEARCH_API_KEY` 作简介兜底。不要把真实密钥提交到仓库。查询不包含私人备注。

## 导入 Google Maps 收藏

在 [Google Takeout](https://takeout.google.com/) 选择「已保存」并导出，解压后在首页点「导入」，选择一份或多份地点清单 CSV。每份最多 5 MB。预览时可逐条调整分类，确认后存入本机。不要把个人导出文件提交到公开仓库。

- 按地点名、标签、清单文件名、备注的顺序匹配分类关键词。未识别的地点放进「其他」，状态默认「想去」。可搜索清单名或标签。
- 跳过相同地图链接、非地图记录和没有可识别名称的行。不同链接指向同一地点时仍可能重复。重复导入只追加新链接，不覆盖修改或同步删除。
- 收录日期为在本应用添加或导入的日期，旧记录没有日期时不显示。
- 目前是手动单向导入，未接入 Google 账号。后续可在符合条件的地区使用 [Google Data Portability](https://developers.google.com/data-portability/user-guide/time-based) 和 [saved.collections](https://developers.google.com/data-portability/schema-reference/save) 实现授权后的周期更新。

## 手机端开发预览

这是源码首版，iOS 已通过未签名编译，Android 尚未编译，双方均未真机验证。网页单独打开时支持粘贴，安装原生版本后才有系统分享入口。

- **Android：** 先写好 `android/secrets.properties`（见上）。JDK 17、SDK 35、Gradle 8.11.1，在 `android/` 运行 `gradle :app:assembleDebug`，安装 debug APK。Google Maps → 分享 → 口袋好去处 → 打开应用：应 toast 后直接出现卡片（含地址；有密钥时翻面可见评价摘记）。
- **iPhone：** 先在 `ios/Secrets.plist`（或 Scheme 环境变量）填入 `SERPAPI_KEY`。用 Xcode 打开 `ios/PocketPlaces.xcodeproj`，配置签名与 App Group（`Places.entitlements` 与 Swift 中的 `group.com.comexcyc.pocketplaces` 保持一致）。装主应用后：地图分享 → 打开口袋好去处 → 零填表入库。仅完全无法解析店名时才出表单。
- 两端共享 `web/index.html`。收藏在各自 WebView 本地；卸载/清数据会丢。点地图链接交系统打开。

## 验证

1. `node --test tests/core.test.cjs`
2. **真机（主路径）：** 发布者已设 `PLACE_API_BASE`（或 CI `SERPAPI_KEY`）→ 安装包 → Google Maps 分享到口袋好去处 → toast「已联网补全并收藏」→ 卡片 → 翻面有评价摘记；地图页应出现坐标钉
3. 未部署代理且未注入密钥时：仍应自动收藏店名/地址（Nominatim），评价走百科/外链；分类仍可由店名关键词识别（如 MaMa Chicken → 餐馆）
4. 另查冷启动收分享、连续分享、取消、重启后保留；地图页大陆轮廓可读

## 语言和最新评价

界面随设备语言使用简体中文、英语、葡萄牙语或西班牙语。原生分享与网页服务在配置 **SERPAPI_KEY** 后都会按设备语言拉取 Maps 评价（译文优先）；翻面「载入 / 刷新应用内评价」还会尝试 Tripadvisor 与 Yelp。无密钥时用 Nominatim + Wikipedia。
