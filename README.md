# 🐻 口袋好去处 · Pocket Places

把 Google Maps 上的好地方放进口袋。下次想找「去过、适合看日落的咖啡店」，点一下咖啡分类，选去过，再搜日落。

## 先试一下

下载并解压仓库，用 Chrome 打开 web/index.html。可以先点「试试 3 个示例地点」，或点「＋ 收藏地点」粘贴地图分享文字。点卡片翻面查看位置、分类、到访状态和收藏理由。背面可以编辑地点、打开地图，点「翻回」返回正面。支持系统减少动态效果设置。再次点选中的分类即可取消筛选。

分类、状态、街区、收藏理由都可以编辑。分类数量随搜索和状态筛选更新。分类根据名称关键词推断，可手动改。从 Google Maps 分享（或粘贴短链接）时，应用会展开链接并自动补全店名、地址与分类后直接收藏，默认「想去」；成功时不再打开手工表单。分享时会核对链接和可用的地点标识，避免重复收藏。

## 今日与附近收藏

- 「今日」从自己的收藏中推荐。点「换一个」依次浏览，点「挑一挑」按分类、初访或重访和距离筛选。同行偏好会优先展示备注、标签或清单名称中有相关文字的地点。点候选地点可把它选为首页推荐。
- 点「使用当前位置」获取一次位置，按直线距离展示附近 3 公里内的收藏。没有符合范围的地点时会标明并展示最近的地点。「查看全部」可切换 1、3、10 公里或全部。未开启定位也可按城市或街区搜索。
- 用户当前位置仅用于设备内计算，最多使用十分钟，重启后清除。城市估位不参与距离排序。地点分享、地图地址补全及在线评价仍可能按需查询外部服务。
- 首页、收藏和地球共用同一份本地收藏。网页版请一并保留 `web/today.js`、`web/today.css` 和 `web/daytrip.svg`。

## 地点介绍与口碑

iPhone 打开任一地点的背面，点「配置在线评价」，通过「获取密钥」登录 SerpApi。回到应用粘贴密钥并验证，成功后保存在本机钥匙串。可通过「管理评价密钥」替换或移除。

仓库跟踪了 `ios/Secrets.plist`，请勿把真实密钥提交到 GitHub。

收藏时补全地点信息，配置 SerpAPI 后可能消耗一次地点搜索。评价推迟到首次翻面才按系统语言查询 Google Maps，缺少地点标识时需要额外搜索一次。已获得的摘记在本机显示，点平台名称可刷新。Tripadvisor 和 Yelp 仅在点选时分别查询。无密钥时也可以查看百科介绍和来源网页。

## 截图摘记

从相册将单张截图分享给 Pocket Places，iPhone 上再打开应用。iOS 用 Vision，Android 用随应用打包的 ML Kit 模型。识别在本机完成。核对推荐地点、修改文字后点「保存摘记」，也可以手动选择或新建地点。同名分店无法区分时需手选。原图不写入收藏，摘记与线上评价分开显示。iOS 共享目录会临时保留待确认文字，保存或取消后清除。

## 可选的在线评价设置

手动收藏、地图浏览和截图摘记都可以在没有密钥时使用。

| 端 | 一次配置 |
|----|----------|
| **iOS** | 在地点卡片背面点「配置在线评价」，开发时也可使用本机未共享的 Xcode Scheme 环境变量 `SERPAPI_KEY` |
| **Android** | `cp android/secrets.properties.example android/secrets.properties`，填入 `SERPAPI_KEY=…`（该文件已 gitignore） |
| **Web 本地服务** | 环境变量 `SERPAPI_KEY=… node server.mjs` → http://127.0.0.1:8413/ |

可选：网页端再设 `BRAVE_SEARCH_API_KEY` 作简介兜底。不要把真实密钥提交到仓库。查询不包含私人备注。

## 导入 Google Maps 收藏

在 [Google Takeout](https://takeout.google.com/) 选择「已保存」并导出，解压后在首页点「导入」，选择一份或多份地点清单 CSV。每份最多 5 MB。预览时可逐条调整分类，确认后存入本机。不要把个人导出文件提交到公开仓库。

- 按地点名、标签、清单文件名、备注的顺序匹配分类关键词。未识别的地点放进「其他」，状态默认「想去」。可搜索清单名或标签。
- 跳过相同地图链接、非地图记录和没有可识别名称的行。不同链接指向同一地点时仍可能重复。重复导入只追加新链接，不覆盖修改或同步删除。
- 收录日期为在本应用添加或导入的日期，旧记录没有日期时不显示。
- 目前是手动单向导入，未接入 Google 账号。后续可在符合条件的地区使用 [Google Data Portability](https://developers.google.com/data-portability/user-guide/time-based) 和 [saved.collections](https://developers.google.com/data-portability/schema-reference/save) 实现授权后的周期更新。

## 手机端开发预览

iOS 已在 iPhone 上安装并启动，Android 构建和真机测试待验证。网页版支持手动粘贴，手机端还提供系统分享入口。

- **Android：** 需要在线评价时再配置 `android/secrets.properties`。JDK 17、SDK 35、Gradle 8.11.1，在 `android/` 运行 `gradle :app:assembleDebug`，安装 debug APK。Google Maps → 分享 → 口袋好去处 → 打开应用：应 toast 后直接出现卡片（含地址，配置密钥后翻面查询评价摘记）。
- **iPhone：** 用 Xcode 打开 `ios/PocketPlaces.xcodeproj`，配置签名与 App Group（`Places.entitlements` 与 Swift 中的 `group.com.comexcyc.pocketplaces` 保持一致）。装主应用后：地图分享 → 打开口袋好去处 → 零填表入库。仅完全无法解析店名时才出表单。
- 两端共享 `web/index.html`、`web/atlas.js` 和 `web/cities.js`。收藏在各自 WebView 本地；卸载/清数据会丢。点地图链接交系统打开。

## 验证

1. `node --test tests/*.cjs`
2. **真机（主路径）：** 配置 `SERPAPI_KEY` → 安装 debug 包 → 在 Google Maps 打开一家店 → 分享到口袋好去处 → 打开应用 → 约数秒内 toast「已联网补全并收藏」→ 列表出现卡片 → 翻面后检查 Google Maps 评价，再分别点选其他来源（有密钥时）或至少有店名与地址
3. 无密钥时：仍应自动收藏店名/地址（Nominatim），评价为空
4. 另查冷启动收分享、连续分享、取消、重启后保留

## 语言和最新评价

界面支持简体中文、英语、葡萄牙语和西班牙语。Google Maps 优先展示可用译文，缺少译文时显示原文。

## 地图定位

地图优先显示地点坐标。旧收藏只有地址时，应用会尝试离线匹配城市，标为「城市估位」，并在地图打开时逐个补全位置。点「对准收藏」可以在本轮结束后重试。仍然缺少位置的收藏可在地球下方点选编辑。

离线城市索引源自 [GeoNames cities15000](https://download.geonames.org/export/dump/)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），保留部分别名，按人口排序并将坐标取至小数点后三位。使用 `python3 scripts/build-cities.py cities15000.zip` 生成 `web/cities.js`。

## 国家浮雕和城市标签

全球视图按筛选后的收藏数抬升国家轮廓，点击国家放大到城市，点击城市标签浏览当地地点。城市使用地址和附近城市推算，边境、郊区和离岸地点可能存在偏差。应用离线使用 [Natural Earth 1:50m 国家边界](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/) 和 d3-geo。生成步骤见 `scripts/build-atlas.cjs`，依赖许可随 `web/atlas.js` 分发。
