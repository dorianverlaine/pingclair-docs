---
title: 升級與移除
h1_emoji: '🧹'
sidebar:
  order: 5
description: 安裝 v0.3 alpha 預覽版、保留穩定通道、驗證既有設定、保存憑證儲存區，並規劃回退。
---

**v0.3.0-alpha.8** 是 0.3 系列的預覽版。最新穩定版仍是 **v0.2.6**；預設安裝器
與 `latest` 容器標籤繼續跟隨穩定版。

替換二進位檔之前，請閱讀完整的
[升級前清單](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md#️-before-you-upgrade)。
先在預備環境測試，保留目前二進位檔與完整 TLS store，並保留穩定版能載入的設定。

## ⚠️ 預覽版的變更

| 領域 | 需要檢查的內容 |
| --- | --- |
| 空設定檔 | 沒有 HTTP 網站、`layer4` 監聽器或啟用中的 Admin API 之設定會在驗證時被拒絕，除非明確寫入 `{ allow_empty }`。 |
| 受信任代理與 GeoIP | `trusted_proxies cloudflare` 會動態抓取 Cloudflare IP 清單；`maxmind_geolocation`、`geoip2` 與 `geoip2_vars` 內建離線 `.mmdb` 比對與查詢變數，不需要第三方 Go 外掛。 |
| IDN 與外掛診斷 | 有效的國際化網域名稱會正規化為小寫 ASCII A-label；`adapt --report` 可盤點尚未實作的第三方 Caddy 模組，`list-modules` 也會附上 `caddy_module` 對照名稱。 |
| 延後初始化憑證儲存區 | 沒有任何監聽器終止 TLS 的部署，啟動時不會開啟 `PINGCLAIR_TLS_STORE`、建立 ACME 管理員或啟動背景續期。 |
| 服務重載與 DNS-01 | `pc service reload` 改由 `/run/pingclair/control.sock` 同步執行 `pingclair service apply-reload`；`tls { dns <provider> … }` 支援 Cloudflare、AliDNS、DNSPod、Route 53、DigitalOcean、Hetzner、deSEC、DuckDNS、RFC 2136 與 `exec`，不再需要額外寫 `auto`。 |
| 驗證與可觀測性 | 內建 `jwt` 可在行程內驗證 HMAC／RSA／EC／EdDSA token；`format transform` 輸出經遮罩的範本存取記錄；`trace` 記錄有界的請求／回應前綴。 |
| 出站 PROXY protocol | `layer4` `proxy` 路由與 `reverse_proxy { transport http { proxy_protocol v1\|v2 } }` 會在 TLS ClientHello 或 HTTP 位元組前送出 HAProxy PROXY v1 或 v2 標頭。 |
| 串流回應替換 | `replace` 與 `replace_status` 會在 HTTP/1.1、HTTP/2 與 HTTP/3 的壓縮之前改寫有界純文字串流；若排列在 `encode` 之前會在載入時被拒絕。 |
| TLS 儲存與 PEM 匯出 | 公開 ACME 憑證會在啟動時自動遷移至 `certificates/<issuer_key>/<site>/<site>.{crt,key,json}`（並保留 `.json.migrated` 備份）；選用的 `cert_export_dir <path>` 會寫出純文字 `fullchain.pem`／`privkey.pem` 複本。 |
| 自訂 ACME CA 與工具鏈 | 全域 `acme_ca`、`acme_ca_root`、`preferred_chains` 以及網站層級 `tls { ca; ca_root; preferred_chains }` 支援私有與自訂 ACME 目錄；從原始碼編譯現需 Rust `1.100+`。 |
| Linux 發行版執行環境 | 預先建置的 Linux 壓縮檔在 Ubuntu 24.04 上動態連結（需 `glibc` 2.39+ 與 GNU C++ 執行期函式庫）。較舊主機與極簡容器請改用容器映像檔或從原始碼編譯。 |
| 安全性強化（`alpha.7`，破壞性變更） | `reverse_proxy { cache }` 拒絕非靜態 `header_up` 佔位符、`headers_up_replace`、`subrequest.copy_headers` 與同路由前方的 `request_header`／`copy_headers` 修改；`proxy_protocol` 監聽器拒絕 `h3`；`tls.client_auth` 拒絕同伺服器上的明文監聽器；非 loopback 明文 Admin API 預設拒絕（除非在 JSON 設定 `insecure_allow_plaintext_remote_admin: true`）；`jwt` 必填 `issuer` 與 `audience`（除非明確停用）；Layer 4 動態 DNS 預設公開單播政策移除 `64:ff9b::/96`。 |
| ACME 簽發者目錄鍵（`alpha.7`，需遷移） | `acme_issuer_key` 會附加 16 個十六進位字元的 SHA-256 後綴（`<host>-directory-<16hex>`）。磁碟上既有無後綴的 ACME 帳號與憑證目錄不會自動對應；請重新命名或於升級時重新簽發。 |
| HTTP/3 回應快取（`alpha.8`） | `reverse_proxy { cache { … } }` 在 HTTP/1.1、HTTP/2 與 HTTP/3 之間共用記憶體儲存區、驅逐預算、預測器、鎖定與 `/cache/purge` API。 |
| 具名檔案系統與共用 TLS 儲存（`alpha.8`） | 全域 `filesystem <name> local\|s3` 與 `fs <name>`／`file_server { fs <name> }` 提供具名本機與唯讀 S3 後端；`storage s3` 與 `storage redis` 可在多節點間共用 ACME 與 TLS 狀態。 |
| 零中斷重新啟動與 Layer 4 PROXY protocol（`alpha.8`） | `pingclair.socket` 啟用 `systemd` `LISTEN_FDS` socket activation 以支援零中斷重新啟動；Layer 4 TCP 監聽器支援入站 `proxy_protocol` v1/v2，並可搭配靜態範圍或 `trusted_proxies cloudflare`。 |
| 出站後量子 TLS 與發行擴充（`alpha.8`） | 出站 TLS 連線啟用 `X25519MLKEM768` 混合後量子金鑰交換；發行版改以 target-triple 命名發布 Linux、macOS 與 FreeBSD `x86_64` 封存檔並附上 Cosign `.pem`／`.sig` 簽章；TLS 儲存目錄權限限制為 `0700`。 |
| Layer 4 | 全域 `layer4` 區塊新增依 TLS SNI、ALPN 與來源位址路由原始 TCP，並支援靜態或動態 DNS 上游。既有 HTTP 設定不需要加入 Layer 4。 |
| Caddyfile 驗證 | 網站位址與 TLS 位置更貼近目前的 Caddyfile 規則。把明文放在 HTTPS 連接埠，或 scheme 與連接埠組合不一致的設定，會在載入時被拒絕。 |
| 錯誤路由 | `handle_errors` 現在可使用 `reverse_proxy`。請檢查原先依賴靜態 `respond` 的錯誤路由。 |
| 變數與記錄 | `map`、`invoke`、`log_append` 與 `log_name` 新增請求範圍值與存取記錄欄位。既有路由維持原設定。 |
| 路由代理 | `route` 區塊中的每個 `reverse_proxy` 會連到該區塊指定的上游。先前看似設定多個上游、實際全部連到第一個的設定，現在會照原意運作。 |
| 格式化 | `pingclair fmt` 會保留註解並格式化原始文字。覆寫正式檔案前，先檢查輸出。 |
| HTTP/3 | 格式錯誤的 transport 與 HTTP/3 輸入會收到 protocol close，不再等待逾時。設定不需要變更。 |
| 生命週期 | 停滯的請求本文寫入與升級連線半關閉會在設定的邊界結束；已完整抵達的上游回應仍會保留。 |

Alpha 新增 Layer 4；既有 HTTP 指令沒有移除。務必以新二進位檔驗證部署實際使用的設定。

## 📦 安裝預覽版

在安裝器加上 `--prerelease` 後，它會跟隨 R2 上的預先發行頻道，並用該頻道公布的
SHA-256 驗證選取的封存檔：

```bash
curl -fsSL https://releases.pingclair.com/pingclair/install.sh | sudo bash -s -- --prerelease
```

目前頻道指定 `v0.3.0-alpha.8`。安裝器會保留既有設定與 TLS store。
[安裝](/zh-TW/start/install/#-install-the-preview)說明共用的安裝器行為。無法連到
R2 時，安裝器會改用 GitHub 上最新的預先發行版，並驗證其校驗和檔案。

容器請固定精確的預先發行版標籤：

```yaml
services:
  pingclair:
    image: ghcr.io/dorianverlaine/pingclair:v0.3.0-alpha.8
```

```bash
docker compose pull
docker compose up -d
docker compose logs pingclair
```

`latest` 不會前進到 alpha、beta 或 release candidate。

## 📦 保留先前的安裝

安裝預覽版前，備份設定、目前二進位檔與完整 TLS store。保留擁有權，並保護含私密金鑰的
備份。

安裝器會保留 `/etc/Pingclair/Pingclairfile`、`/var/lib/pingclair/.local/share/pingclair`
下的憑證儲存區與網站檔案。設定了 `storage file_system` 時，該路徑優先於預設儲存區。

保留穩定版 `v0.2.6` 二進位檔與對應設定。預覽版設定可能使用穩定版無法載入的指令。

## 🛡️ 切換前檢查

舊二進位檔仍在時，先以預覽版二進位檔驗證正式設定：

```bash
./pingclair validate /etc/Pingclair/Pingclairfile
```

執行驗證的使用者必須能讀取檔案中的每個憑證與金鑰。驗證成功不會開啟監聽器，也不代表
部署的 DNS、防火牆或 Layer 4 後端路由已正確。

在預備環境測試部署使用的 HTTP 協定，以及每個新增的 Layer 4 監聽器。Layer 4 應確認
目標 SNI 或來源位址會選取預期上游，且 TLS 握手由上游完成。

## ⏪ 回退

停止預覽版服務，以原始擁有權還原先前的二進位檔、設定與 TLS store，再以還原的二進位檔
驗證後啟動。

不要以不完整的備份覆寫執行中的憑證儲存區。完成回退決策之前，預覽版設定應與穩定版設定
分開保存。

## 🧹 移除安裝

```bash
sudo pc service stop
sudo systemctl disable pingclair
sudo rm /etc/systemd/system/pingclair.service
sudo systemctl daemon-reload
sudo rm /usr/local/bin/pingclair /usr/local/bin/pc
```

這些命令會保留 `/etc/Pingclair`、`/var/lib/pingclair` 與 `/var/log/pingclair`，
包括憑證與網站檔案。只有重新安裝或回退不再需要時，才刪除保留資料。

<span id="️-020-的變更"></span>

## 🕰️ 從 0.1.x 或 0.2 升級

[0.2.0 升級前章節](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md#️-before-you-upgrade)
仍是 0.2 系列對路由順序、路徑正規化、監聽器綁定、用戶端識別、壓縮、快取、Admin API、
指標、TLS、上游與生命週期變更的參考。套用這些變更前，先以預覽版驗證既有檔案並保留
穩定版回退路徑。

## 🧭 後續步驟

- [安裝](/zh-TW/start/install/)：穩定版與預覽版安裝路徑。
- [Layer 4 指南](/zh-TW/guides/layer4/)：TCP 路由設定與邊界。
- [專案狀態](/zh-TW/project/status/)：預覽版的已知限制。
