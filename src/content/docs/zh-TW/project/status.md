---
title: 專案狀態
h1_emoji: '📌'
description: v0.3.0-alpha.8 預覽版支援的內容、刻意拒絕的設定、已知限制，以及升級前的準備。
---

本頁說明 **v0.3.0-alpha.8** 的行為與已知限制。這是 0.3 系列的第八個預覽版，適用於
開發或預備環境；正式環境請先使用最新穩定版。

## 📌 0.3.0-alpha.8 預覽版

`v0.3.0-alpha.8` 是預覽版。最新穩定版仍是 **v0.2.6**；`latest` 安裝與容器標籤
繼續跟隨穩定版。[CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md)
記錄完整變更與升級說明。

0.3 預覽版系列新增：

- 全域 `layer4` 區塊下的原始 TCP 路由，支援 TLS ClientHello 的 SNI 與 ALPN
  比對、來源 IP 比對、靜態與動態 A/AAAA 上游，以及有界轉送（`alpha.1`）；
- Layer 4 連線准入、工作階段記錄與 `l4_*` 指標（`alpha.1`）；
- 更貼近 Caddyfile 的網站位址與 HTTPS 連接埠驗證、`map`、`invoke`、請求範圍存取記錄欄位，以及 `handle_errors` 內的 `reverse_proxy`（`alpha.1`）；
- `trusted_proxies cloudflare` 動態抓取 Cloudflare CIDR、`maxmind_geolocation` 地理比對，以及 `geoip2` 與 `geoip2_vars` 查詢變數（`alpha.2`）；
- Unicode IDN 正規化為小寫 ASCII A-label、經由 `/run/pingclair/control.sock` 同步執行的 `pc service reload`，以及包含 `pingclair adapt --report` 在內的第三方 Caddy 模組診斷（`alpha.2`）；
- 空設定檔預設拒絕與 `{ allow_empty }` 選項、無監聽器終止 TLS 時延後初始化憑證儲存區，以及 HTTP/1.1、HTTP/2 與 HTTP/3 的傳輸層修正；
- 內建的 `jwt` HTTP 驗證處理器：支援 HMAC 密鑰、靜態金鑰或背景輪詢的 JWKS，並把驗證後的 claim 提供給處理器（`alpha.3`）；
- 完整的 DNS-01 供應商家族：Route 53、DigitalOcean、Hetzner、deSEC、DuckDNS、RFC 2136（含 TSIG）與外部掛鉤腳本（`alpha.3`）；以及
- [GHSA-689v-hjff-432m](https://github.com/dorianverlaine/pingclair/security/advisories/GHSA-689v-hjff-432m) 所述 HTTP/1.1 `Connection` 標頭強化（`alpha.3`）；
- 請求路徑安全性強化：涵蓋轉送 IPv4-mapped 位址正規化、`CF-Connecting-IP` 重建、固定 Prometheus `method` 標籤、`jwt { from_header … }` 存取記錄遮罩、FastCGI 編碼分隔符拒絕、`101` hop-by-hop 標頭過濾，以及 `try_files` 與 `file_server { hide … }` 路徑正規化（`alpha.4`）；
- 範本化存取記錄（`format transform`）與路由範圍的有界請求／回應檢查器 `trace`（`alpha.5`）；
- Layer 4 `proxy` 路由與 `reverse_proxy` HTTP 傳輸的出站 HAProxy PROXY protocol v1 與 v2 標頭（`alpha.5`）；以及
- 與壓縮管線在壓縮前融合的有界串流回應本文替換（`replace` 與 `replace_status`），涵蓋 HTTP/1.1、HTTP/2 與 HTTP/3（`alpha.5`）；
- 以簽發者為範圍的公開 ACME 憑證三檔目錄結構（`certificates/<issuer_key>/<site>/<site>.{crt,key,json}`），搭配可重複執行的啟動期遷移（`alpha.6`）；
- 選用的全域 `cert_export_dir <path>` 原子 PEM 成對匯出（`fullchain.pem` 與 `privkey.pem`）（`alpha.6`）；以及
- 透過 `acme_ca`、`acme_ca_root`、`preferred_chains` 與網站層級 `tls { ca; ca_root; preferred_chains }` 支援自訂 ACME CA 目錄、信任根憑證與替代憑證鏈選擇（`alpha.6`）；
- 安全性強化與預設 fail-closed 規則：涵蓋回應快取動態標頭隔離、`proxy_protocol` 搭配 HTTP/3 拒絕、`tls.client_auth` 伺服器拒絕明文監聽器、非 loopback 明文 Admin API 拒絕、JWT 必填 `issuer`／`audience`、單射 `-<16hex>` ACME 簽發者目錄鍵，以及供應鏈建置證明（`alpha.7`）；
- HTTP/3 共用回應快取，與 HTTP/1.1 與 HTTP/2 共用記憶體儲存區、驅逐預算、預測器、鎖定與 `/cache/purge` API（`alpha.8`）；
- 具名唯讀檔案系統後端（`filesystem <name> local|s3`）、路由簡寫 `fs <name>` 與 `file_server { fs <name> }`（`alpha.8`）；
- 共用 S3 與 Redis TLS 儲存後端（`storage s3` 與 `storage redis`），並支援區塊形式 `storage file_system { root <path> }`（`alpha.8`）；
- 透過 `pingclair.socket` 與 `systemd` `LISTEN_FDS` socket activation 實現零中斷行程重新啟動（`alpha.8`）；
- Layer 4 TCP 監聽器的入站 HAProxy PROXY protocol v1 與 v2 解析，並支援 `trusted_proxies cloudflare`（`alpha.8`）；以及
- 出站後量子 TLS 金鑰交換（`X25519MLKEM768`）、macOS 與 FreeBSD `x86_64` 發行封存檔（含 target-triple 檔名與 Cosign `.pem`／`.sig` 簽章）、無 SNI 時提供 IP 字面憑證、TLS 儲存目錄 `0700` 權限、`trust_pool file` 路徑解析、`dns exec` 環境變數封鎖清單、萬用字元標頭刪除、`205` 本文丟棄、`5xx` 錯誤變數、裸 `{name}` `map` 簡寫、`adapt --report` 未知指令回報、`http://` Admin URL、FastCGI `split` 驗證，以及預設 DNS-01 傳播等待（`alpha.8`）。

## ✅ 預覽版支援範圍

| 領域 | 支援 |
| --- | --- |
| HTTP | 以同一份設定提供 HTTP/1.1、HTTP/2 與 HTTP/3，並支援串流 `replace`、`replace_status` 與 HTTP/3 共用回應快取。 |
| TLS | 公開 ACME 憑證、自訂 ACME CA（含信任根憑證與 `preferred_chains`）、三檔簽發者目錄儲存（`0700` 目錄權限與單射簽發者鍵）、共用 `storage s3` 與 `storage redis` 後端、選用 `cert_export_dir` PEM 匯出、無 SNI 時提供 IP 字面憑證、持續保存的內部憑證授權單位、手動憑證檔案，以及 Layer 4 監聽器的 TLS 直通；僅在有監聽器終止 TLS 時才初始化憑證儲存區。 |
| 靜態檔案 | 壓縮、range、條件式請求、預先壓縮檔案、Markdown 協商、具名 `local` 與唯讀 `s3` 檔案系統後端，以及 `fs <name>` 選取。 |
| 反向代理 | 多個上游、負載平衡政策、健康檢查、重試、斷路器、有界過載佇列、共用 H1/H2/H3 回應快取、出站後量子 TLS（`X25519MLKEM768`）、出站 `proxy_protocol` v1/v2，以及 `trusted_proxies cloudflare`。 |
| FastCGI | HTTP/1.1、HTTP/2 與 HTTP/3 上的 `php_fastcgi`。 |
| Layer 4 | 依 TLS SNI、ALPN 或來源位址路由 TCP；搭配靜態範圍或 `cloudflare` 的入站 `proxy_protocol` v1/v2；靜態與動態 DNS 上游；出站 `proxy_protocol` v1/v2；有界准入與轉送；記錄與指標。 |
| 可觀測性 | 結構化 JSON 與 `format transform` 存取記錄、路由範圍 `trace` 記錄、程序記錄，以及 HTTP 與 Layer 4 的 Prometheus 指標。 |
| 管理 | Admin API 讀取、設定載入、重新載入、同步 `pc service reload`，以及透過 `systemd` `LISTEN_FDS` socket activation 的零中斷重新啟動。 |
| 設定 | Caddyfile 結構，涵蓋 `jwt`、`maxmind_geolocation`、`geoip2`/`geoip2_vars`、`filesystem`/`fs`、IDN 正規化、`{ allow_empty }` 選項，以及 Caddy 未定義能力所採用的 nginx 名稱。 |

## 🛡️ 伺服器刻意拒絕的名稱

Pingclairfile 接受[指令參考](/zh-TW/reference/directives/)列出的 Caddyfile 形式。
此建置認得但未實作的名稱會在驗證時被拒絕，錯誤訊息會指出缺少的功能；不會被當成
不執行任何動作的設定接受。

重要邊界：

- 無法載入第三方 Go Caddy 外掛，也不支援原生 Caddy JSON application schema。系統仍會辨識約 40 個常見的第三方模組指令、全域選項與匹配器，並依序回報內建替代寫法、追蹤 issue、程序外方案或明確拒絕原因，不會回報為拼寫錯誤；`pingclair adapt --report` 可一次盤點整份檔案或目錄中的這類項目。
- 按需 TLS（`on_demand_tls` 與 `tls { on_demand }`）仍屬刻意拒絕項目；自訂 ACME 目錄、信任根憑證與 `preferred_chains` 則如指令參考所述提供支援。
- 目前版本不轉送 HTTP request trailers。零中斷的行程重新啟動需要啟用 `pingclair.socket`（`systemd` `LISTEN_FDS` socket activation）；未啟用時會退回一般監聽器綁定。
- `layer4` 是有界的 TCP 與 UDP 子集，不是完整的 caddy-l4 語法相容性。

## 🕒 已合入 `main`、等待下次發行

下列變更已於 `v0.3.0-alpha.8` 之後合入 `main`，尚未包含於已標記的發行版：

- **ACME External Account Binding 與 `issuer acme`（`#456`／`#425`）：**
  全域 `acme_eab { key_id; mac_key }`、平面 `tls { eab … }`，以及
  `tls { issuer acme { … } }` 子集，支援 `[redacted]` 密鑰遮罩與重載時
  `restart_required` 偵測。
- **ACME Renewal Information（ARI，RFC 9773，`#458`／`#426`）：**
  `renewalInfo` 輪詢、`replaces` 訂單關聯與單次無 `replaces` 後備、`Retry-After`
  上下界（`5m` 至 `24h`，預設 `6h`），以及握手期間續期失敗時保留未過期憑證。
- **TLS-ALPN-01 挑戰回應器（RFC 8737，`#461`／`#427`）：** 預設 HTTP-01
  並自動退回 TCP TLS-ALPN-01（`acme-tls/1`），支援 `disable_http_challenge`、
  `disable_tlsalpn_challenge`、嚴格 ALPN 的專屬 `alt_tlsalpn_port` 回應器，
  以及共用儲存鎖定與摘要檢查清理。
- **Layer 4 Linux 透明來源 IP 綁定（`#453`／`#418`）：** 使用
  `IP_TRANSPARENT`／`IPV6_TRANSPARENT` 與 `IP_BIND_ADDRESS_NO_PORT` 的
  `proxy_bind transparent`。
- **Layer 4 多上游集區（`#454`／`#419`）：** 含 `weight` 與 `max_connections`
  的 `upstream` 集區項目、`lb_policy`（`round_robin`、`least_conn`、`ip_hash`、
  `random`），以及僅限連線階段的故障轉移。
- **Layer 4 主動背景健康檢查（`#460`／`#420`）：** TCP 與 64 KiB 上限的
  HTTP/1.1 探測、`rise`、`fall`、`terminate_on_unhealthy`，以及
  `l4_upstream_health`／`l4_health_probes_total` 指標。
- **Layer 4 位元組速率限制與單一來源連線上限（`#455`／`#421`）：**
  `proxy_upload_rate`、`proxy_download_rate`、`max_connections_per_ip`（未啟用
  入站 `proxy_protocol` 時於建立工作階段前遞增 `l4_admission_rejections_total`；
  啟用入站 `proxy_protocol` 時於標頭解析後記錄 `connection_limit`／`429`），
  以及嚴格的 UDP 僅限 TCP 選項驗證。
- **HTTP 與代理修正（`#452`／`#207`、`#457`／`#296`、`#459`／`#257`）：**
  HTTP/2 `103 Early Hints` 轉送、HTTP/1 已知 `Content-Length` 本文逐塊排空串流，
  以及對未宣告的 HTTP/1 分塊請求 trailers 以 `501` fail-closed 拒絕。

## 🔌 Layer 4 邊界

Layer 4 監聽器轉送 TCP 串流，並在 `v0.3.0-alpha.8` 之後的 `main` 支援 UDP 資料包（`udp/` 監聽器）。`v0.3.0-alpha.8` 既有邊界包含：

- UDP 工作階段只支援 `remote_ip` 匹配，不支援 PROXY protocol、動態上游、多上游集區、健康檢查、速率限制、單一 IP 上限或 `proxy_bind transparent`；
- 不支援 TLS termination；
- `layer4` 不提供萬用字元 SNI 匹配器；
- 每個區塊只能有一個監聽位址；以及
- 每條路由只能有一個 `proxy` 處理常式。

多上游集區、`lb_policy`、主動健康檢查、速率限制、單一來源上限與 Linux `proxy_bind transparent` 已合入 `main`，等待下次發行（`#453`、`#454`、`#455`、`#460`）。

## ⚠️ 其他已知限制

- 在 `v0.3.0-alpha.8`，HTTP/1.1 的已知長度回應會在本文完成時才送出（SSE 與
  `flush_interval -1` 路由仍會串流）。已於 `main` 修正，等待下次發行
  （`#457`／`#296`）。
- 在 `v0.3.0-alpha.8`，未宣告的 HTTP/1 請求尾部欄位會被丟棄，可能遺失
  `aws-chunked` 校驗碼。已於 `main` 修正，等待下次發行：改以 `501` 拒絕未宣告的
  分塊請求 trailers（`#459`／`#257`）。
- 在 `v0.3.0-alpha.8`，上游 `103 Early Hints` 會到達 HTTP/1.1 用戶端，HTTP/2
  路徑會丟棄（HTTP/3 依設計略過）。HTTP/2 路徑已於 `main` 修正，等待下次發行
  （`#452`／`#207`）。
- OpenTelemetry tracing 尚未提供，需先完成額外負擔量測
  ([#341](https://github.com/dorianverlaine/pingclair/issues/341))。

<span id="-known-defects-in-023"></span>

## 🔁 升級至此預覽版

預設安裝器仍會選取最新穩定版。安裝精確的 `v0.3.0-alpha.8` 二進位檔或容器標籤、
驗證預備設定及保留回退路徑，見[升級與移除](/zh-TW/start/upgrade/)。

## 🐛 回報問題

請在 [Pingclair issue tracker](https://github.com/dorianverlaine/pingclair/issues)
回報程式或文件問題。疑似安全性漏洞請透過[安全性政策](https://github.com/dorianverlaine/pingclair/blob/main/.github/SECURITY.md)私下回報，不要開公開 issue。

## 📚 相關頁面

- [CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md)：
  發行變更與升級說明。
- [Layer 4 指南](/zh-TW/guides/layer4/)：TCP 路由設定與邊界。
- [架構](/zh-TW/concepts/architecture/)：HTTP 與 Layer 4 的執行路徑。
