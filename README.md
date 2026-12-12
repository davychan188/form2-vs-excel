# Form 2 vs Excel 對比工具

網頁工具（[GitHub Pages](https://davychan188.github.io/form2-vs-excel/)）：

1. **Form 2 vs Excel** — 用 Tree ID 對比 Height／Crown Spread／Aggregated DBH／樹種／分流顏色（Excel 有對應欄才一併對比；沒有仍顯示 PDF 值）
2. **舊／新 Form 2 多棵對比＋Review** — 左邊舊、右邊新（各可多份 PDF），按 Dept. Tree ID 一次對晒；**有冇改以「樹木資料＋目標物／風險摘要＋已勾選」為準**（樹種、樹高、樹冠闊度、Aggregated DBH 總胸徑、樹木類別已選、目標物評估、風險類別、緩減措施、綜合樹木風險／剩餘風險、下次檢查日期、備註、已勾選項目），主對比會顯示相片說明（舊｜新）同「相片說明與已剔一致性」；其他欄位（巡查日期等）收喺摺疊「其他欄位」；可另上載／貼上 Review 表（樹木號碼＋說明）睇 Form 2 有冇改，同 Review 片語有冇出現喺新 Form 抽出文字。仍可揀單對深入對比。
3. **巡查時間間隔** — 同一人員同日 ≥ 20 分鐘；同一巡查人員每日最多 15 份 Form 2（按巡查人員 + 巡檢日期計算，超出會標紅並列出摘要）；另檢查 Last Inspection Date；表格同 Excel 匯出亦顯示樹高、樹冠闊度、Aggregated DBH、分流顏色，並附「每日份數」工作表
4. **目標物／風險摘要＋已勾選／相片說明** — 一次上載、一次分析，同時抽出 Target Assessment、Risk Categorisation、Mitigation Measures、Notes、綜合風險評級、下次檢查日期、已勾選（☑）項目（按章節分組）同相片說明，並檢查相片說明與已剔項目是否一致（例如 Wound on root ↔ 根部狀況 Wounds or mechanical injury；無相片說明則顯示未能對比）。可匯出 Word（.docx）、目標物 Excel（`Form2_Target_Assessment_Summary.xlsx`；摘要、Target Assessment、Risk Categorisation、Mitigation Measures）同已勾選／相片 Excel（`Form2_Checked_Items_and_Photo_Captions.xlsx`；摘要、已勾選項目、相片說明）。

舊／新對比結果表顯示每個樹木號碼狀態（兩邊都有／只有舊／只有新）同「樹木資料＋目標物／風險摘要＋已勾選」有冇改動，可展開舊｜新並排對照；單對深入對比仍然可用。

## 每日份數上限

同一巡查人員（Inspection Officer／巡查人員，頁首姓名，不是簽署欄）於同一**巡檢日期**（Date and Time of Inspection／巡查日期及時間）最多可完成 15 份 Form 2；不以「完成表格2日期」計算。姓名只做輕微正規化（首尾空白同連續空白），顯示第一次抽出嘅寫法。缺少人員或日期嘅記錄會另外以「未能提取」列出，不計入配額，亦不會標為超限。分析完成後，三個可上載多份 Form 2 嘅分頁都會顯示摘要（巡查人員、巡檢日期、份數、是否超限），超限列同對應結果列會標紅。

## Form 2 數值提取

Housing Department Form 2 版面中，pdf.js 常把數值排在英文標籤**之前**；若用 `Crown Spread[^\d]*(\d+)` 會誤抓 Height。  
現改為以文字座標（標籤右側／附近數字）提取，見 `form2_extract.mjs`。  
Date and Time of Inspection、Last Inspection Date 亦以座標提取（日期 `dd/mm/yyyy`、時間由 (hr)(min) 格組成 `HH:MM`）；扁平文字後備同時支援「標籤後數值」同「數值後標籤」。
Triage Colour／分流顏色以標籤右側座標提取，接受 Black／Red／Orange／Yellow／NIL，以及「No Triage colour」（或中文「沒有／無／不分流顏色」）。
Tree Species／樹種以標籤右側座標提取（截於分流顏色欄之前），扁平文字後備同時支援「標籤後樹種」同「樹種後標籤」，並避免誤抓 Tree ID、分流顏色、人員或地點。
與 Excel 對比時以學名為準：會忽略「學名/中文名」（或全形斜線 ／）後面嘅中文俗名，並正規化空白、標點同雜交符號 ×／x；畫面仍顯示 Excel 原文字。學名相同就不標紅。


## 已勾選項目同相片說明

Form 2（JasperReports）文字層直接包含 Unicode 勾選符號 `☑`／`☐`（通常不是 AcroForm widget）。工具報告 `☑`（以及 ✔／✓）同填滿圓點 `⚫` 對應嘅選項標籤（空心 `⚪`／`☐` 不當成已選），並按最近章節標題分組。畫面同「已勾選／相片 Excel」會隱藏整個 Site changes 場地改變、Soil conditions 土壤情況、Soil crack or crack behind lean、Tree failure record 樹木倒塌記錄、Brown Root Rot disease record 褐根病記錄、Wildlife or nesting site 野生動物或鳥巢、Cable or brace 鋼索或支架、Advanced assessment 進一步檢查、Inspection limitations 檢查限制；Tree vigor、Wind exposure、Crown density、Crown load、Foliage、Leaf size 若選咗 Normal 亦唔顯示；Lean 若只係 None／沒／沒有就唔顯示，Yes 或其他非 None 嘅傾斜選項先顯示。相片說明取自「Attached Information 附夾資料」之後、Declaration 之前各頁嘅說明文字（例如 `Wholeview`、`Restricted root`）；無文字說明嘅附夾頁會得到空清單。畫面同 Excel 會隱藏一般性相片說明（Tree location plan、Crown condition、Trunk condition、Root condition、Whole view／Wholeview），除非該份 Form 2 冇其他更具體嘅相片說明；如果過濾後會變成空清單，就保留呢啲一般性說明。另設「相片說明與已剔一致性」：會將具體相片說明（例如 Wound on root／trunk／branch、Co-dominant branches、Girdling roots、Exposed root、Leaning trunk、Epiphytic plants）對應已剔項目；Restricted root／Root restriction 同一般性說明唔標示；無任何相片說明時顯示「沒有相片說明，未能對比」，唔會將已剔缺陷一律標成不一致。 另外有「匯出相片說明 Excel」掣，下載 `Form2_TreeID_Photo_Captions.xlsx`：一個工作表「樹木號碼＋相片說明」，欄位只有 樹木號碼 (Dept. Tree ID) 同 相片說明；每個樹木號碼只有一行，同一 Tree ID 喺多份 PDF 嘅（過濾後）相片說明會合併入同一個儲存格，以換行分隔，相同嘅相片說明只保留一次；冇可顯示相片說明嘅樹木號碼會略過（唔留空白行）；記錄按 Dept. Tree ID 排序；冇檔名同 File Ref. 欄。

## 驗證

```bash
npm install pdfjs-dist@4.8.69   # 若本機尚未安裝
node verify_sample.mjs
# 預期：FTA-T0012 / Height 18 / Spread 6 / Aggregated DBH 230 / Species Michelia x alba / Triage Orange
#       Date 27/12/2025 / Time 09:30 / Last Inspection Date 22/10/2024
```

樣本：`fixtures/sample-FTA-T0012.pdf`（目標物／風險摘要另用 `/workspace/form2-sample-OT-T0015.pdf` 作第二樣本，該檔不納入 git）。

目標物評估等欄位以座標抽出（與 Height／樹種／人員相同做法），風險表會喺矩陣（Matrix 1）同註腳之前停下，下次檢查日期唔會同「預算完成日期」混淆。
