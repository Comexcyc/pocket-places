# 🐻 口袋好去处 · Pocket Places

把 Google Maps 上的好地方放进口袋。下次想找「去过、适合看日落的咖啡店」，点一下咖啡分类，选去过，再搜日落。

## 先试一下

下载并解压仓库，用 Chrome 打开 web/index.html。可以先点「试试 3 个示例地点」，或点「＋ 收藏地点」粘贴地图分享文字。点卡片翻面查看位置、分类、到访状态和收藏理由。背面可以编辑地点、打开地图，点「翻回」返回正面。支持系统减少动态效果设置。再次点选中的分类即可取消筛选。

分类、状态、街区、收藏理由都可以编辑。分类数量随搜索和状态筛选更新。分类根据名称关键词推断，可手动改。从 Google Maps 分享（或粘贴短链接）时，应用会展开链接并自动补全店名、地址与分类后直接收藏，默认「想去」；成功时不再打开手工表单。仅对相同链接提示重复。

## 地点介绍与口碑

翻面可阅读三张里斯本示例卡的中文摘记（手工快照）。自建地点走**无密钥**路径：

| 能显示 | 不能显示（无 API 时） |
|--------|------------------------|
| 地图分享文案里的**评分**（如 `4.5 ★`） | Google / Tripadvisor / Yelp **评价正文摘记**（不抓取、不违反服务条款） |
| 能匹配到的 **Wikipedia** 简介（同名分店可能对错） | 实时「最新评价」流 |
| 打开 Tripadvisor / Yelp / 网页搜索的**链接** | 需要付费 Places / SerpAPI 才能拿到的结构化点评 |

分享入库会展开短链并补全店名、地址、分类；地图页用自带大陆轮廓 + 地址自动定位钉点。**不要求任何人配置 SerpAPI / Google Places 密钥。** 若发布者自行部署了可选 Places API，应用内才会多显示评价摘记；那是增强项，不是核心体验。

## 导入 Google Maps 收藏

在 [Google Takeout](https://takeout.google.com/) 选择「已保存」并导出，解压后在首页点「导入」，选择一份或多份地点清单 CSV。每份最多 5 MB。预览时可逐条调整分类，确认后存入本机。不要把个人导出文件提交到公开仓库。

- 按地点名、标签、清单文件名、备注的顺序匹配分类关键词。未识别的地点放进「其他」，状态默认「想去」。可搜索清单名或标签。
- 跳过相同地图链接、非地图记录和没有可识别名称的行。不同链接指向同一地点时仍可能重复。重复导入只追加新链接，不覆盖修改或同步删除。
- 收录日期为在本应用添加或导入的日期，旧记录没有日期时不显示。
- 目前是手动单向导入，未接入 Google 账号。后续可在符合条件的地区使用 [Google Data Portability](https://developers.google.com/data-portability/user-guide/time-based) 和 [saved.collections](https://developers.google.com/data-portability/schema-reference/save) 实现授权后的周期更新。

## 手机端开发预览

这是源码首版，iOS 已通过未签名编译，Android 尚未编译，双方均未真机验证。网页单独打开时支持粘贴，安装原生版本后才有系统分享入口。

- **Android：** JDK 17、SDK 35、Gradle 8.11.1，在 `android/` 运行 `gradle :app:assembleDebug`，安装 debug APK。Google Maps → 分享 → 口袋好去处 → 打开应用：应 toast 后直接出现卡片（含地址）。
- **iPhone：** 用 Xcode 打开 `ios/PocketPlaces.xcodeproj`，配置签名与 App Group（`Places.entitlements` 与 Swift 中的 `group.com.comexcyc.pocketplaces` 保持一致）。装主应用后：地图分享 → 打开口袋好去处 → 零填表入库。仅完全无法解析店名时才出表单。
- 两端共享 `web/index.html`。收藏在各自 WebView 本地；卸载/清数据会丢。点地图链接交系统打开。

## 验证

1. `npm test`（或 `node --test tests/core.test.cjs`）
2. **真机（主路径，无密钥）：** 安装包 → Google Maps 分享 → toast 收藏 → 卡片分类正确（如 MaMa Chicken → 餐馆）→ 翻面见分享评分（若有）/ 百科或外链 → 地图页有大陆轮廓与坐标钉
3. 另查冷启动收分享、连续分享、取消、重启后保留

## 语言

界面随设备语言使用简体中文、英语、葡萄牙语或西班牙语。无密钥时用 Nominatim（地址）+ Wikipedia（介绍）+ 分享文案评分。
