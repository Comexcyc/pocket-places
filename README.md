# 🐻 口袋好去处 · Pocket Places

把 Google Maps 上的好地方放进口袋。下次想找「去过、适合看日落的咖啡店」，点一下咖啡分类，选去过，再搜日落。

## 先试一下

下载并解压仓库，用 Chrome 打开 web/index.html。可以先点「试试 3 个示例地点」，或点「＋ 收藏地点」粘贴地图分享文字。点卡片文字修改或删除，点地图箭头回到 Google Maps。再次点选中的分类即可取消筛选。

分类、状态、街区、收藏理由都可以编辑。分类数量随搜索和状态筛选更新。分类根据名称关键词推断，可手动改。纯短链接不会联网展开，请补上名称。仅对相同链接提示重复。

## 手机端开发预览

这是源码首版，iOS 已通过未签名编译，Android 尚未编译，双方均未真机验证。网页单独打开时支持粘贴，安装原生版本后才有系统分享入口。

- Android 用 JDK 17、Android SDK 35 和 Gradle 8.11.1，在 android 目录运行 `gradle :app:assembleDebug`，安装 app/build/outputs/apk/debug/app-debug.apk。Google Maps 选择地点 → 分享 → 口袋好去处 → 确认并保存。
- iPhone 用 Xcode 打开 ios 目录的  PocketPlaces.xcodeproj。为两个 target 配置签名团队和同一个 App Group。按自己的开发者账号修改工程设置 中的 Bundle ID，以及 Places.entitlements 和两个 Swift 文件中的 group.com.comexcyc.pocketplaces。project.yml 供 XcodeGen 重新生成工程时使用，如使用请同步配置。安装主应用后，从地图分享至口袋好去处，再打开主应用确认待收地点。关闭表单会丢弃该条待收内容。
- 两端共享 web/index.html。收藏存于各自的本地 WebView，网页预览与手机端之间没有同步。清理应用数据或卸载可能丢失收藏。点击地图会将链接或搜索词交给地图应用或浏览器。

## 验证

用 Node.js 22 运行 `node --test tests/core.test.cjs`。真机还需检查冷启动、运行中接收、连续分享、取消、重启后保留收藏和返回地图。
