// 常見家電 MCU 的方塊圖，以及 Table H.1 各組件在其中的位置、角色、實例與單點失效的傳播路徑。
// 方塊圖是通用的示意（類似 Cortex-M、RL78、PIC、8051 這類 MCU 的共同結構），不是某一顆晶片。

const blocks = [
  // MCU 外部
  {
    id: "crystal",
    name: "石英振盪器",
    ext: true,
    x: 640,
    y: 20,
    w: 120,
    h: 44,
    role: "外接的石英或陶瓷振盪器，提供準確的時脈來源；也有很多家電 MCU 不接石英，只用內部 RC。",
  },
  {
    id: "sensor",
    name: "感測器",
    ext: true,
    x: 640,
    y: 300,
    w: 120,
    h: 44,
    role: "溫度（NTC）、電流、水位等感測器，把物理量變成電壓送進 MCU。",
  },
  {
    id: "load",
    name: "負載",
    ext: true,
    x: 640,
    y: 420,
    w: 120,
    h: 44,
    role: "繼電器、加熱器、馬達、閥門等被控制的對象，也是危險真正發生的地方。",
  },
  {
    id: "remote",
    name: "其他控制板",
    ext: true,
    x: 640,
    y: 360,
    w: 120,
    h: 44,
    role: "面板、顯示板或另一顆 MCU，透過 UART、SPI、CAN 等和主控 MCU 交換設定與狀態。",
  },
  {
    id: "asic",
    name: "客製晶片",
    ext: true,
    x: 640,
    y: 180,
    w: 120,
    h: 56,
    role: "馬達驅動、閘極驅動、觸控 IC 等專用晶片（ASIC），接收 MCU 的命令再驅動負載。",
  },
  // MCU 內部
  {
    id: "clock",
    name: "時脈系統",
    x: 30,
    y: 30,
    w: 150,
    h: 64,
    role: "振盪器、內部 RC、PLL 與分頻器，產生 CPU、匯流排與周邊用的時脈；所有計時都以它為準。",
  },
  {
    id: "regs",
    name: "暫存器",
    x: 215,
    y: 50,
    w: 90,
    h: 40,
    role: "CPU 內部最快的儲存格，放運算元、指標、堆疊指標與狀態旗標。",
  },
  {
    id: "alu",
    name: "指令解碼／ALU",
    x: 315,
    y: 50,
    w: 110,
    h: 40,
    role: "把指令解碼並執行運算、比較與跳躍；控制程式的每一個判斷都在這裡完成。",
  },
  {
    id: "pc",
    name: "程式計數器",
    x: 215,
    y: 100,
    w: 90,
    h: 40,
    role: "記住下一個要執行的指令位址，決定程式往哪裡走。",
  },
  {
    id: "nvic",
    name: "中斷控制器",
    x: 315,
    y: 100,
    w: 110,
    h: 40,
    role: "收集周邊送來的中斷請求，依優先權打斷主程式去執行中斷服務程式。",
  },
  {
    id: "wdt",
    name: "看門狗",
    x: 460,
    y: 30,
    w: 130,
    h: 50,
    role: "獨立計時器，程式要定時去「餵」它；沒有餵就把 MCU 重置，是程式跑飛時的最後防線。",
  },
  {
    id: "mon",
    name: "電壓監控／比較器",
    x: 460,
    y: 95,
    w: 130,
    h: 50,
    role: "低電壓偵測、欠壓重置與類比比較器，用硬體直接監看電壓或溫度訊號並觸發動作。",
  },
  {
    id: "bus",
    name: "匯流排（內部資料路徑）",
    x: 30,
    y: 175,
    w: 560,
    h: 34,
    role: "CPU、記憶體與周邊之間傳遞位址和資料的通道（例如 AHB／APB 匯流排矩陣、DMA）。",
  },
  {
    id: "flash",
    name: "Flash（程式記憶體）",
    x: 30,
    y: 235,
    w: 150,
    h: 70,
    role: "存放程式碼與常數表（例如溫度上限、馬達參數），斷電也不會消失。",
  },
  {
    id: "addr",
    name: "位址解碼器",
    x: 200,
    y: 235,
    w: 110,
    h: 70,
    role: "把 CPU 送出的位址轉成要選哪一格記憶體或哪一個周邊暫存器。",
  },
  {
    id: "sram",
    name: "SRAM（資料記憶體）",
    x: 330,
    y: 235,
    w: 150,
    h: 70,
    role: "存放執行中的變數、堆疊與緩衝區，例如量到的溫度、目前的設定值。",
  },
  {
    id: "gpio",
    name: "GPIO 數位輸入輸出",
    x: 30,
    y: 345,
    w: 130,
    h: 64,
    role: "數位腳位：輸出驅動繼電器、LED、閘極，輸入讀取開關與門鎖狀態。",
  },
  {
    id: "adc",
    name: "ADC 類比轉數位",
    x: 180,
    y: 345,
    w: 120,
    h: 64,
    role: "把感測器電壓轉成數字，需要參考電壓 VREF 當量尺。",
  },
  {
    id: "mux",
    name: "類比多工器",
    x: 320,
    y: 345,
    w: 110,
    h: 64,
    role: "讓一個 ADC 輪流量多個通道，由選擇線決定現在接哪一路。",
  },
  {
    id: "comm",
    name: "通訊介面",
    x: 450,
    y: 345,
    w: 140,
    h: 64,
    role: "UART、SPI、I²C、CAN 等通訊周邊，負責把位元組變成線路上的訊號並收回來。",
  },
];

const edges = [
  ["crystal", "clock"],
  ["clock", "alu"],
  ["clock", "bus"],
  ["clock", "comm"],
  ["regs", "alu"],
  ["alu", "pc"],
  ["pc", "bus"],
  ["regs", "bus"],
  ["alu", "bus"],
  ["nvic", "alu"],
  ["nvic", "bus"],
  ["wdt", "alu"],
  ["mon", "alu"],
  ["bus", "flash"],
  ["bus", "sram"],
  ["bus", "addr"],
  ["addr", "sram"],
  ["addr", "flash"],
  ["bus", "gpio"],
  ["bus", "adc"],
  ["bus", "comm"],
  ["mux", "adc"],
  ["sensor", "mux"],
  ["sensor", "mon"],
  ["mon", "gpio"],
  ["gpio", "load"],
  ["comm", "remote"],
  ["comm", "asic"],
  ["gpio", "asic"],
  ["asic", "load"],
];

const path = (...steps) => steps.map(([block, text]) => ({ block, text }));

const components = {
  1.1: {
    blocks: ["regs"],
    role: "CPU 每做一次運算，運算元和結果都先放在暫存器；堆疊指標、連結暫存器、狀態旗標也都在這裡。",
    examples: [
      {
        family: "Arm Cortex-M（STM32、NXP、Renesas RA 等）",
        text: "R0–R12 通用暫存器，加上 SP（MSP／PSP）、LR、PC（R15）與 xPSR。",
      },
      {
        family: "8051 系列",
        text: "累加器 A、B、R0–R7（有 4 組 bank，由 PSW 的 RS1:RS0 切換）、DPTR、PSW。",
      },
      {
        family: "Renesas RL78",
        text: "通用暫存器 AX、BC、DE、HL，共 4 組 bank，加上 PSW 與 SP。",
      },
      {
        family: "Microchip PIC16",
        text: "工作暫存器 WREG 與 STATUS，其他暫存器都映射在資料記憶體裡。",
      },
    ],
    path: path(
      ["regs", "放溫度差的暫存器有一個位元卡 0，值從 12 變成 8。"],
      ["alu", "比較指令用錯的值判斷「溫度還不到上限」。"],
      ["bus", "CPU 把「繼續加熱」寫到 GPIO 的輸出暫存器。"],
      ["gpio", "加熱器的控制腳位維持導通。"],
      ["load", "加熱器該關沒關，溫度一路往上。"]
    ),
    impact:
      "暫存器是所有運算的必經之路，一個位元錯就可能讓安全判斷整個反過來，例如過溫保護不動作。",
  },
  1.2: {
    blocks: ["alu"],
    role: "把 Flash 裡的指令解碼、執行運算與比較，決定條件分支往哪裡走。",
    examples: [
      {
        family: "Arm Cortex-M0+／M3／M4",
        text: "Thumb／Thumb-2 指令集，M4 另有 DSP 與浮點指令；大部分指令一個時脈完成。",
      },
      {
        family: "8051 系列",
        text: "CISC 指令集，MUL、DIV 等指令要多個機器週期。",
      },
      {
        family: "功能安全等級 MCU（例如 TI Hercules 的 Cortex-R4F／R5F）",
        text: "兩個核心鎖步執行同樣的指令，硬體逐週期比較結果。",
      },
    ],
    path: path(
      ["alu", "比較指令被解碼錯，「溫度 > 上限」永遠判斷為否。"],
      ["regs", "錯的判斷結果寫進暫存器。"],
      ["bus", "CPU 送出「保持輸出」的命令。"],
      ["gpio", "輸出腳位不會切斷。"],
      ["load", "負載在過溫時仍持續運轉。"]
    ),
    impact:
      "指令執行錯誤會讓程式「看起來照常在跑」卻做錯事，一般看門狗完全看不出來。",
  },
  1.3: {
    blocks: ["pc", "wdt"],
    role: "決定下一個要執行的指令；程式計數器卡住或跑飛，整個程式流程就失控，要靠看門狗與流程監控攔下來。",
    examples: [
      {
        family: "Arm Cortex-M",
        text: "PC 就是 R15；STM32 有獨立看門狗 IWDG（用自己的 LSI 時脈）和視窗看門狗 WWDG。",
      },
      {
        family: "8051 系列",
        text: "16 位元 PC；不少衍生型號內建看門狗計時器。",
      },
      {
        family: "Microchip PIC",
        text: "看門狗用獨立的低頻內部振盪器，部分型號支援視窗模式。",
      },
    ],
    path: path(
      ["pc", "程式計數器跑飛，跳到一段不相干的迴圈。"],
      ["alu", "安全檢查那段程式不再被執行。"],
      ["bus", "最後一次寫出的輸出命令就這樣留著。"],
      ["gpio", "腳位維持跑飛前的狀態。"],
      ["load", "負載停在「開」的狀態，沒有人去關它。"]
    ),
    impact:
      "程式跑飛時所有軟體保護一起失效；如果剛好還會餵狗，連看門狗也救不了，必須有流程簽章或視窗看門狗。",
  },
  2: {
    blocks: ["nvic"],
    role: "收集計時器、ADC、通訊等周邊的中斷請求，依優先權打斷主程式；很多控制迴圈的節拍都來自計時器中斷。",
    examples: [
      {
        family: "Arm Cortex-M",
        text: "NVIC 巢狀向量中斷控制器，向量表放在 Flash 開頭，每個中斷有可設定的優先權。",
      },
      { family: "8051 系列", text: "固定的中斷向量位址，兩級優先權。" },
      { family: "Renesas RL78", text: "中斷優先權分 4 級，可用指令遮蔽。" },
    ],
    path: path(
      ["nvic", "計時器中斷不再觸發（或暴增成中斷風暴）。"],
      ["alu", "以 1 ms 中斷為節拍的控制迴圈停住或被擠爆。"],
      ["bus", "PWM 更新、輸出切換的時機全亂了。"],
      ["gpio", "輸出的開關節奏錯誤。"],
      ["load", "馬達轉速或加熱功率失控。"]
    ),
    impact:
      "中斷是時間基準；中斷遺失或風暴會讓計時、保護時間和控制頻率一起出錯。",
  },
  3: {
    blocks: ["clock", "crystal"],
    role: "提供 CPU、匯流排與所有周邊的時脈；逾時判斷、PWM、通訊鮑率、ADC 取樣全都依賴它。",
    examples: [
      {
        family: "STM32",
        text: "外部石英 HSE、內部 RC（HSI、給看門狗用的 LSI）、PLL；時脈安全系統 CSS 在 HSE 停振時切回 HSI。",
      },
      {
        family: "Renesas RL78",
        text: "內建高速 RC 振盪器，許多家電設計不接石英；另有低速振盪器給看門狗。",
      },
      {
        family: "Microchip PIC／AVR",
        text: "內部 RC 振盪器加可選的外部石英，看門狗用獨立的低頻振盪器。",
      },
    ],
    path: path(
      ["crystal", "石英振在三倍諧波，頻率變了。"],
      ["clock", "PLL 把錯的頻率放大，系統時脈跟著錯。"],
      ["alu", "程式裡所有用計時器算的時間都變短。"],
      ["bus", "通訊鮑率、PWM 頻率一起偏掉。"],
      ["gpio", "輸出的時間長度錯誤（例如加熱 10 秒變 3 秒或 30 秒）。"],
      ["load", "負載運轉時間或功率錯誤。"]
    ),
    impact:
      "時脈錯是共因故障：所有計時同時錯，而且如果監控用的時脈和被測的同源，誰也發現不了。",
  },
  4.1: {
    blocks: ["flash"],
    role: "存放程式碼和常數（溫度上限、馬達參數、校正值）；CPU 每個指令都從這裡取。",
    examples: [
      {
        family: "STM32",
        text: "內建 Flash，部分系列有 ECC；另有硬體 CRC 單元可以快速算整區 CRC-32。",
      },
      {
        family: "Renesas RL78",
        text: "程式 Flash 與資料 Flash 分開，內建 CRC 運算器方便做週期性檢查。",
      },
      {
        family: "8051／PIC 等小型 MCU",
        text: "多半沒有硬體 ECC，靠軟體在啟動和運轉中計算檢查碼。",
      },
    ],
    path: path(
      ["flash", "常數表裡「溫度上限 85 °C」的一個位元翻轉，變成 213 °C。"],
      ["bus", "CPU 從匯流排讀到這個常數。"],
      ["alu", "拿 213 °C 當上限做比較。"],
      ["bus", "判斷「還沒過溫」，送出繼續加熱。"],
      ["gpio", "加熱輸出保持導通。"],
      ["load", "加熱器過熱。"]
    ),
    impact: "Flash 一個位元錯可能改掉指令或安全常數，程式照樣執行卻失去保護。",
  },
  4.2: {
    blocks: ["sram"],
    role: "存放執行中的變數、堆疊和緩衝區；量到的溫度、目前狀態、計時器計數都在這裡。",
    examples: [
      {
        family: "STM32",
        text: "內建 SRAM，部分系列的 SRAM 有同位檢查或 ECC。",
      },
      {
        family: "Renesas RL78",
        text: "提供 RAM 同位錯誤偵測、RAM 防護等功能安全相關硬體。",
      },
      {
        family: "8051／PIC",
        text: "內部 RAM 很小，通常靠軟體 March 測試與重要變數的反相雙重存放。",
      },
    ],
    path: path(
      ["sram", "放「目前溫度」變數的那一格卡住，一直是 40 °C。"],
      ["bus", "CPU 每次讀回的都是 40 °C。"],
      ["regs", "錯的溫度進到暫存器。"],
      ["alu", "判斷溫度正常，繼續加熱。"],
      ["bus", "送出加熱命令。"],
      ["gpio", "加熱輸出保持導通。"],
      ["load", "實際溫度早已超過上限。"]
    ),
    impact:
      "RAM 錯會讓控制程式拿錯的數字做決定；暫時性翻轉還會在兩次測試之間悄悄發生。",
  },
  4.3: {
    blocks: ["addr"],
    role: "把 CPU 送出的位址對應到正確的記憶體格或周邊暫存器。",
    examples: [
      {
        family: "Arm Cortex-M",
        text: "匯流排矩陣做位址解碼；存取不存在的位址會觸發 HardFault／BusFault，MPU 可以限制存取範圍。",
      },
      { family: "Renesas RL78", text: "有非法記憶體存取偵測功能。" },
      {
        family: "外接記憶體的設計",
        text: "位址線焊接不良或短路，會讓一半的位址互相重疊。",
      },
    ],
    path: path(
      ["addr", "位址線 A3 卡 0，位址 0x08 和 0x00 重疊。"],
      ["sram", "寫「加熱時間」時蓋掉了「安全上限」。"],
      ["bus", "CPU 讀回被蓋掉的值。"],
      ["alu", "用錯的上限做判斷。"],
      ["bus", "送出錯誤的輸出命令。"],
      ["gpio", "輸出狀態錯誤。"],
      ["load", "負載超出安全範圍運轉。"]
    ),
    impact:
      "位址錯會讓兩個不相干的變數互相覆蓋，症狀看起來很隨機，只做填充測試抓不到。",
  },
  5: {
    blocks: ["bus"],
    role: "CPU、記憶體與周邊之間傳遞位址與資料的內部通道，所有取指令、讀寫變數、存取周邊都經過它。",
    examples: [
      {
        family: "Arm Cortex-M",
        text: "AHB 高速匯流排接 Flash、SRAM、DMA，APB 接周邊，由匯流排矩陣仲裁。",
      },
      {
        family: "8051 系列",
        text: "8 位元內部資料匯流排，外部記憶體用多工的位址／資料線。",
      },
      {
        family: "有 DMA 的 MCU",
        text: "DMA 和 CPU 共用匯流排，ADC 結果可能直接搬進 RAM。",
      },
    ],
    path: path(
      ["bus", "資料線 D5 卡 1，經過的每個位元組這一位都變成 1。"],
      ["alu", "取到的指令、讀到的變數都可能被改掉。"],
      ["bus", "寫到周邊的命令也一起被改。"],
      ["gpio", "輸出暫存器被寫成錯的值。"],
      ["load", "負載收到錯誤的開關命令。"]
    ),
    impact:
      "匯流排是共用的路，一條線壞掉會同時影響程式、資料和周邊，單一同位位元也不一定抓得到。",
  },
  6.1: {
    blocks: ["comm"],
    role: "把設定值、狀態、命令在 MCU 與其他控制板之間傳送；資料在線路上可能被雜訊改掉。",
    examples: [
      {
        family: "UART",
        text: "每個字元可加一個同位位元（漢明距離只有 2），安全相關資料通常再加 CRC。",
      },
      {
        family: "CAN",
        text: "協定本身有 CRC-15、位元填充與 ACK，硬體自動檢查。",
      },
      { family: "Modbus RTU（RS-485）", text: "每一框附 CRC-16。" },
    ],
    path: path(
      ["remote", "面板送出「溫度設定 60 °C」。"],
      ["comm", "雜訊改掉一個位元，收到的是 188 °C。"],
      ["bus", "通訊中斷把資料搬進 RAM。"],
      ["alu", "控制程式把 188 °C 當成目標溫度。"],
      ["bus", "一直送出加熱命令。"],
      ["gpio", "加熱輸出保持導通。"],
      ["load", "加熱器過熱。"]
    ),
    impact:
      "通訊資料錯會把錯的設定值直接送進控制迴圈；檢查碼的漢明距離不夠就會漏掉。",
  },
  6.2: {
    blocks: ["comm"],
    role: "封包要送對對象：每個節點只能接受給自己的命令，也要確認命令來自該來的節點。",
    examples: [
      {
        family: "CAN",
        text: "用訊息 ID 區分內容與優先權，硬體濾波器決定要收哪些 ID。",
      },
      {
        family: "Modbus RTU",
        text: "每一框開頭是從站位址，位址也包含在 CRC 內。",
      },
      { family: "I²C", text: "7 位元從機位址，位址本身沒有 CRC 保護。" },
    ],
    path: path(
      ["remote", "面板送出「停止馬達」給 3 號節點。"],
      ["comm", "目的位址被改成 2，命令送到別的節點，3 號沒收到。"],
      ["bus", "2 號節點把命令搬進 RAM。"],
      ["alu", "2 號執行了不該執行的命令，3 號則繼續原本的動作。"],
      ["bus", "兩邊都送出錯的輸出命令。"],
      ["gpio", "該停的沒停、不該動的動了。"],
      ["load", "負載動作錯誤。"]
    ),
    impact:
      "定址錯誤讓正確的命令跑到錯的地方：一邊多做、一邊漏做，光靠資料 CRC 看不出來。",
  },
  6.3: {
    blocks: ["comm"],
    role: "週期性的訊息要準時、照順序到；收不到、重複或亂序都會讓控制用到錯的或過時的資料。",
    examples: [
      {
        family: "UART 自訂協定",
        text: "常見做法是在框裡加序號，接收端再設逾時。",
      },
      {
        family: "CAN",
        text: "週期訊息通常搭配逾時監控與 alive counter（輪轉計數器）。",
      },
      {
        family: "SPI 主從架構",
        text: "由主機決定時序，從機要監控多久沒被讀取。",
      },
    ],
    path: path(
      ["remote", "面板當機，不再送出新的狀態。"],
      ["comm", "接收端一直沒有新封包。"],
      ["bus", "RAM 裡留著最後一次收到的舊資料。"],
      ["alu", "控制程式繼續用舊的「門已關」狀態。"],
      ["bus", "送出運轉命令。"],
      ["gpio", "馬達輸出導通。"],
      ["load", "門其實已經打開，馬達仍在轉。"]
    ),
    impact:
      "時序錯誤讓系統拿過時的資料做決定；沒有逾時監控時，傳送端停止是完全看不出來的。",
  },
  7.1: {
    blocks: ["gpio"],
    role: "數位腳位：輸出驅動繼電器、閘極、LED，輸入讀開關、門鎖、過熱開關。",
    examples: [
      {
        family: "STM32",
        text: "輸出資料暫存器 ODR、輸入資料暫存器 IDR；把輸出腳位設成也能讀 IDR，就能回讀實際電位。",
      },
      {
        family: "Microchip PIC",
        text: "LAT 暫存器是寫出去的值，PORT 暫存器讀的是腳位實際電位，兩者比對就是腳位回讀。",
      },
      {
        family: "一般家電電路",
        text: "腳位後面接電晶體或光耦再驅動繼電器，所以腳位對了不代表負載有動作。",
      },
    ],
    path: path(
      ["alu", "程式判斷過溫，命令加熱器關閉。"],
      ["bus", "把 0 寫到輸出暫存器。"],
      ["gpio", "驅動電晶體短路，腳位寫 0 但繼電器仍吸合。"],
      ["load", "加熱器持續通電。"]
    ),
    impact:
      "輸出級是軟體命令和真實世界之間的最後一段；腳位回讀只看得到驅動器之前，看不到之後。",
  },
  "7.2.1": {
    blocks: ["adc"],
    role: "把感測器電壓轉成數字給程式判斷；轉換結果的準確度取決於參考電壓 VREF。",
    examples: [
      {
        family: "STM32",
        text: "12 位元 SAR ADC，內部有 VREFINT（約 1.2 V）通道和溫度感測器通道，可以用來檢查 ADC 本身。",
      },
      {
        family: "Renesas RL78",
        text: "ADC 可以量內部參考電壓，常用來做 ADC 自我診斷。",
      },
      {
        family: "小型 8 位元 MCU",
        text: "常直接用電源當 VREF，電源變動會讓所有讀值一起偏掉。",
      },
    ],
    path: path(
      ["sensor", "NTC 感測器送出代表 95 °C 的電壓。"],
      ["mux", "多工器把這一路接到 ADC。"],
      ["adc", "VREF 漂移 −10%，讀值偏了 11%，換算成 80 °C。"],
      ["bus", "CPU 讀到 80 °C。"],
      ["alu", "判斷還沒過溫，繼續加熱。"],
      ["bus", "送出加熱命令。"],
      ["gpio", "加熱輸出保持導通。"],
      ["load", "實際已經過熱。"]
    ),
    impact:
      "ADC 錯誤讓程式「看錯世界」；VREF 漂移這種共因故障會讓所有通道一起錯，雙通道比對也看不出來。",
  },
  "7.2.2": {
    blocks: ["mux"],
    role: "讓一個 ADC 輪流量多個感測器；選錯通道時，程式會把 A 感測器的值當成 B 的。",
    examples: [
      {
        family: "MCU 內建",
        text: "ADC 前面的內部多工器，由通道選擇暫存器決定量哪一腳。",
      },
      {
        family: "外接多工器",
        text: "家電常用 74HC4051 這類 8 選 1 類比多工器擴充通道，選擇線由 GPIO 控制。",
      },
      { family: "STM32 等", text: "可以安排掃描序列，一次自動量好幾個通道。" },
    ],
    path: path(
      ["sensor", "加熱器溫度 95 °C、環境溫度 25 °C 各接一路。"],
      ["mux", "選擇線卡住，要量加熱器卻接到環境溫度。"],
      ["adc", "轉換出 25 °C。"],
      ["bus", "CPU 以為加熱器只有 25 °C。"],
      ["alu", "繼續加熱。"],
      ["bus", "送出加熱命令。"],
      ["gpio", "加熱輸出保持導通。"],
      ["load", "加熱器過熱。"]
    ),
    impact:
      "多工器錯誤讓每個讀值都「合理」卻張冠李戴，範圍檢查看不出來，要靠已知電壓的參考通道。",
  },
  8: {
    blocks: ["mon", "wdt"],
    role: "用硬體獨立監看電壓、溫度或程式是否活著（比較器、欠壓偵測、看門狗），是軟體之外的另一道保護。",
    examples: [
      {
        family: "STM32",
        text: "可程式電壓偵測 PVD、欠壓重置 BOR，部分系列有內建類比比較器 COMP。",
      },
      { family: "Renesas RL78", text: "低電壓偵測 LVD 與看門狗計時器。" },
      {
        family: "外接電路",
        text: "家電常用獨立的過溫比較器或溫度保險絲，直接切斷負載。",
      },
    ],
    path: path(
      ["sensor", "溫度真的升到 90 °C。"],
      ["mon", "過溫比較器輸出卡在「正常」，沒有跳脫。"],
      ["gpio", "硬體切斷路徑沒有動作。"],
      ["load", "最後一道保護失效，加熱器持續加熱。"]
    ),
    impact:
      "監控器平常不動作，壞了也沒人知道；等到真的需要它的那一刻才發現它早就失效。",
  },
  9: {
    blocks: ["asic"],
    role: "馬達驅動、閘極驅動、觸控 IC 等客製晶片，接收 MCU 的命令再直接驅動負載。",
    examples: [
      {
        family: "BLDC 馬達驅動 IC",
        text: "接收 MCU 的 PWM 或 SPI 命令，內建過電流、過溫保護。",
      },
      {
        family: "閘極驅動器",
        text: "放大 MCU 的 PWM 去推功率開關，常有欠壓鎖定與故障輸出腳。",
      },
      {
        family: "觸控按鍵 IC",
        text: "自己掃描觸控電極，再把按鍵狀態透過 I²C 或腳位告訴 MCU。",
      },
    ],
    path: path(
      ["alu", "程式決定馬達電流 2 A。"],
      ["bus", "把命令寫進通訊周邊。"],
      ["comm", "透過 SPI 送到驅動晶片。"],
      ["asic", "驅動晶片內部故障，實際輸出 2.6 A。"],
      ["load", "馬達電流與轉矩超出設計。"]
    ),
    impact:
      "客製晶片在 MCU 之外，MCU 的自我測試管不到它，要看晶片本身的診斷和外部合理性比對。",
  },
};

const byId = Object.fromEntries(blocks.map(b => [b.id, b]));

export const MCU = {
  blocks,
  edges,
  components,
  block: id => byId[id] ?? null,
  connected: (a, b) =>
    edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a)),
};
