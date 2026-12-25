# CatCursorWin

以 [cat-cursor-xi.vercel.app](https://cat-cursor-xi.vercel.app/#sheet) 的 3D 貼紙骨架引擎為基礎打造的 **Windows 桌面懸浮互動寵物程式（方案 A）**，支援全螢幕透明點擊穿透（DirectComposition + WebView2）、全域滑鼠互動、系統匣常駐選單，並**新增全新鳥類物種（3 種鳥類）**。

## 下載（GitHub Releases）

前往 [Releases](https://github.com/virgil724/cat-cursor-win/releases/latest) 下載，**兩個版本皆為單一 `.exe`（免附資料夾，網頁資源已內嵌）**：

| 版本 | 檔案 | 大小 | 說明 |
| --- | --- | --- | --- |
| **Standalone（免安裝版，推薦）** | `CatCursorWin-win-x64-standalone.exe` | 約 50 MB | 內含 .NET 10 Runtime，任何 Windows 10/11 電腦直接雙擊即可執行 |
| **Lite（輕量版）** | `CatCursorWin-win-x64-lite.exe` | 約 2 MB | 檔案超小，需先安裝 [.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) |

> 兩個版本皆需 Windows 內建的 **Microsoft Edge WebView2 Runtime**（Windows 11 預設已內建）。首次啟動會自動將內嵌網頁資源解壓至 `%LocalAppData%\CatCursorWin\web`。

## 內建角色（共 10 種）

- **鳥類（新增）**：
  - **玄鳳鸚鵡 (Cockatiel)**（預設）— 黃色冠羽、橘色腮紅、珍珠灰翅膀與白翅斑、吹口哨啾啾音效
  - **藍知更鳥 (Bluebird)** — 寶藍羽色、杏橘胸腹、清亮雙音啾叫
  - **肥麻雀 (Sparrow)** — 栗褐背羽、黑腮點與喉斑、圓滾滾毛球造型、清脆麻雀叫聲
- **貓咪**：黑貓、橘條紋貓
- **其他動物**：棕狗、巴哥犬、臘腸狗、黃金鼠、灰兔

### 鳥類專屬動作
共 16 種動作片段，包含：**待機點頭歪頭**、**雙腳跳躍前進**、**展翅飛行（追滑鼠加速時）**、**蹲坐縮毛**、**毛球鳥睡覺（ZZZ）**、**啄 + 單翅展開**、**開心拍翅跳**、**伸翅拉腿**、**360° 啾啾舞**、**抬頭 `CHIRP!` 叫聲**、**暈頭轉向**、**空中翻滾** 等。

## 使用方式

啟動後會在 Windows 右下角系統匣出現玄鳳鸚鵡小圖示：
- **右鍵點擊系統匣圖示**：切換角色、觸發互動動作、顯示/隱藏毛線球、切換載入中圖示、調整大小（`0.75x` ~ `1.7x`）、切換跟隨模式（桌面寵物跟隨 / 貼身游標模式）、開關音效、開機自動啟動、暫停/隱藏、結束程式。
- **左鍵雙擊系統匣圖示**（或選「動作預覽 / 角色表」）：開啟互動式 `#sheet` 動作預覽視窗，可逐幀播放、切換方向、調整速度、顯示骨架、試聽叫聲並一鍵套用到桌面。

## 自行建置 / 打包單一執行檔

```powershell
# Standalone（免裝 .NET，單檔約 50 MB）
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -p:DebugSymbols=false -o publish\standalone

# Lite（需 .NET 10 Desktop Runtime，單檔約 2 MB）
dotnet publish -c Release -r win-x64 --self-contained false -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:DebugType=none -p:DebugSymbols=false -o publish\lite
```

## 設定檔與快取位置

- 使用者設定：`%AppData%\CatCursorWin\settings.json`
- 內嵌網頁解壓目錄：`%LocalAppData%\CatCursorWin\web`
- WebView2 快取：`%LocalAppData%\CatCursorWin\WebView2`
