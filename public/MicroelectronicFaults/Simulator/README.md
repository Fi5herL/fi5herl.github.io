# 微電子故障教學模擬器

互動模擬 IEC/UL 60730-1 Annex H Table H.1 各組件的微電子故障，以及常用偵測解法抓得到、抓不到什麼。純前端靜態網頁，放在 GitHub Pages 上就能用，不需要建置。

## 功能

以 IEC/UL 60730-1 H.11.12 Table H.1 為主軸，選了就直接出結果，不需要按「執行」。

- **MCU 架構**：常見家電 MCU 的方塊圖，標出每個 Table H.1 組件在 MCU 裡的位置與角色，列出 Cortex-M、RL78、PIC、8051 等常見架構的實例，並用動畫演出單點失效怎麼一路傳到負載、對安全功能造成什麼後果。
- **Class B／Class C 切換**：只列出那一級要求的故障模型；每個解法標明屬於哪一級可接受的手法，不是那一級的手法會變淡。
- **動畫**：點一個故障，就用動畫演出故障實際的樣子（記憶體格被改掉、時脈變快、封包位元翻轉、訊號偏移），以及檢查手法一步步怎麼抓到它，或為什麼漏掉。動畫的每一格都來自同一次模擬，可以換解法、暫停、逐步、調速度、跳到結論。
- **覆蓋矩陣與詳細結果**：那一級所有故障 × 所有解法的偵測率；各解法的偵測時間、在故障反應時間內抓到的比例與一次試驗的文字過程。參數改了會自動重算。
- **RAM March 實驗室**：選演算法或直接改 March 記號，覆蓋率自動重算；選一個故障就停在第一次讀錯的那一步，可以前後翻或自動播放。
- **說明與規格**：使用方式、模擬範圍，以及 Gherkin feature files。手機上用下拉選單選組件。

涵蓋的組件：1.1 暫存器、1.2 指令解碼與執行、1.3 程式計數器、2 中斷、3 時脈、4.1 Flash/ROM、4.2 RAM、4.3 記憶體定址、5 內部資料路徑、6.1～6.3 外部通訊（資料、定址、時序）、7.1 數位 I/O、7.2.1 A/D、7.2.2 類比多工器、8 監控裝置、9 客製晶片。

## 測試驅動開發

行為先寫在 `features/*.feature`（繁體中文 Gherkin），單元測試在 `test/`，再寫 `engine/` 讓它們通過。

```sh
cd public/MicroelectronicFaults/Simulator
npm ci
npm test            # 單元測試 + feature
npm run test:unit   # 只跑 node:test
npm run test:features
```

需要 Node.js 22 以上。GitHub Actions（`.github/workflows/microfault-trainer.yml`）在修改這個資料夾時自動跑測試。

## 結構

```text
index.html, app.js, styles.css   教學介面
player.js                        動畫播放器（grid 快照與時間軸）
mcu-view.js                      MCU 方塊圖與單點失效傳播動畫
engine/
  march.js        March 記號解析與執行
  ram-model.js    位元導向 RAM 故障基元與單故障覆蓋率
  components/     Table H.1 各組件的模型、故障庫、解法庫
  catalog.js      組件目錄
  evaluate.js     單次模擬、多次試驗統計、覆蓋矩陣、動畫腳本
  anim.js         元件送出動畫畫面的小工具
  mcu.js          MCU 方塊圖、組件角色、常見架構實例與傳播路徑
features/         Gherkin 行為規格與 step definitions
test/             單元測試（含用 jsdom 測介面行為）
```

## 新增一個故障或解法

1. 先在對應的 feature file 加一列情境（例如「注入故障 X 並啟用解法 Y，偵測率應介於 …」），跑 `npm test` 確認它失敗。
2. 在 `engine/components/` 對應的檔案加入故障或解法的定義與模擬邏輯。
3. 再跑一次測試，全部通過後再看網頁。

## 模擬的範圍與簡化

- Class B／C 故障模型欄位，以及每個解法屬於哪一級可接受的手法，是依 H.11.12 Table H.1 整理的摘要，請以手上的標準版本核對。
- 每個組件是小型但有實際行為的模型，數字用來說明原理，不是某一顆晶片的實測值。
- RAM 覆蓋率是位元導向的單故障模擬，結果和 van de Goor 的理論一致；字組導向的資料背景與連結故障尚未實作。
