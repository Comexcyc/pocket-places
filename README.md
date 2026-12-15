# 🐻 口袋好去处 · Pocket Places

把 Google Maps 上的好地方放进口袋。下次想找「去过、适合看日落的咖啡店」，点一下咖啡分类，选去过，再搜日落。

## 先试一下

下载并解压仓库，用 Chrome 打开 web/index.html。可以先点「试试 3 个示例地点」，或点「＋ 收藏地点」粘贴地图分享文字。点卡片翻面查看位置、分类、到访状态和收藏理由。背面可以编辑地点、打开地图，点「翻回」返回正面。支持系统减少动态效果设置。再次点选中的分类即可取消筛选。

分类、状态、街区、收藏理由都可以编辑。分类数量随搜索和状态筛选更新。分类根据名称关键词推断，可手动改。从 Google Maps 分享（或粘贴短链接）时，应用会展开链接并自动补全店名、地址与分类后直接收藏，默认「想去」；成功时不再打开手工表单。仅对相同链接提示重复。

## 地点介绍与口碑

翻面可阅读三张里斯本示例卡的中文摘记，标注日期和出处，内容为手工整理的快照。自建地点不套用示例评价。网页、iOS 和 Android 打开卡片时不联网，点击「查找百科介绍」才会向 Wikipedia 查询名称与位置。也可以点链接在 Google 搜索近一个月的评价网页。搜索可能出现同名分店，网页时间不等于评论时间。

分享/粘贴地图链接时，原生端与 `node server.mjs` 会用 OpenStreetMap Nominatim（无需密钥）补全名称与地址；网页端还会尝试 Wikipedia 简介。若要在收藏时写入 Google Maps 最新评价与评分，只需在运行本地服务的环境配置 **SERPAPI_KEY**（这是评价能力唯一必需的密钥）。可选再配置 `BRAVE_SEARCH_API_KEY` 作为网页简介兜底。用 Node 22 运行 `node server.mjs` 并访问 http://127.0.0.1:8413/ 。密钥只放在服务端，切勿写进客户端或提交到仓库。查询不包含私人备注。各浏览器来源的收藏独立。

## 导入 Google Maps 收藏

在 [Google Takeout](https://takeout.google.com/) 选择「已保存」并导出，解压后在首页点「导入」，选择一份或多份地点清单 CSV。每份最多 5 MB。预览时可逐条调整分类，确认后存入本机。不要把个人导出文件提交到公开仓库。

- 按地点名、标签、清单文件名、备注的顺序匹配分类关键词。未识别的地点放进「其他」，状态默认「想去」。可搜索清单名或标签。
- 跳过相同地图链接、非地图记录和没有可识别名称的行。不同链接指向同一地点时仍可能重复。重复导入只追加新链接，不覆盖修改或同步删除。
- 收录日期为在本应用添加或导入的日期，旧记录没有日期时不显示。
- 目前是手动单向导入，未接入 Google 账号。后续可在符合条件的地区使用 [Google Data Portability](https://developers.google.com/data-portability/user-guide/time-based) 和 [saved.collections](https://developers.google.com/data-portability/schema-reference/save) 实现授权后的周期更新。

## 手机端开发预览

这是源码首版，iOS 已通过未签名编译，Android 尚未编译，双方均未真机验证。网页单独打开时支持粘贴，安装原生版本后才有系统分享入口。

- Android 用 JDK 17、Android SDK 35 和 Gradle 8.11.1，在 android 目录运行 `gradle :app:assembleDebug`，安装 app/build/outputs/apk/debug/app-debug.apk。Google Maps 选择地点 → 分享 → 口袋好去处 → 打开应用后应直接出现已收藏卡片（需联网展开短链 / Nominatim）。
- iPhone 用 Xcode 打开 ios 目录的  PocketPlaces.xcodeproj。为两个 target 配置签名团队和同一个 App Group。按自己的开发者账号修改工程设置 中的 Bundle ID，以及 Places.entitlements 和两个 Swift 文件中的 group.com.comexcyc.pocketplaces。project.yml 供 XcodeGen 重新生成工程时使用，如使用请同步配置。安装主应用后，从地图分享至口袋好去处，再打开主应用；成功解析时直接入库，无需填表。仅在完全无法解析店名时才会打开表单。
- 两端共享 web/index.html。收藏存于各自的本地 WebView，网页预览与手机端之间没有同步。清理应用数据或卸载可能丢失收藏。点击地图会将链接或搜索词交给地图应用或浏览器。

## 验证

用 Node.js 22 运行 `node --test tests/core.test.cjs`。真机还需检查冷启动、运行中接收、连续分享、取消、重启后保留收藏和返回地图。

## 语言和最新评价

界面随浏览器或设备语言使用简体中文、英语、葡萄牙语或西班牙语，其他界面语言回退到英语。启用本地搜索服务后，翻面会按设备语言查询。Web 搜索没有同语言结果时会放开语言筛选。配置服务端 SERPAPI_KEY 后，含地点 data ID 的 Google Maps 链接可查询按时间排序的评价，优先使用可用译文，其次显示原文。短链接或没有地点 ID 的记录仍可通过搜索链接查看评价。原生应用当前使用百科和外部搜索入口，本地服务的卡内评价功能在网页端使用。
