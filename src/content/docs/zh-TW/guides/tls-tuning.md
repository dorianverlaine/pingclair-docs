---
title: 'TLS：可以調整什麼'
h1_emoji: '🛡️'
sidebar:
  order: 3
description: Pingclair 遵循哪些 TLS 與協定設定、指名拒絕哪些，以及如何要求用戶端憑證或在主機之間搬移憑證儲存區。
---

📌 下方 TLS 範例使用目前工作目錄的 `./certs/`；請放入自己的憑證、配對金鑰或用戶端 CA 檔案。驗證也會讀取這些檔案。

Pingclair 會為網站名稱自動取得憑證。本頁說明如何設定憑證來源、HTTP/3 與用戶端憑證驗證。不支援的 TLS 選項會在載入時被拒絕。

📌 本頁描述 **v0.3.0-alpha.8**。

## 🧾 開始之前

- 已安裝並執行 Pingclair（[安裝](/zh-TW/start/install/)）。
- 關於憑證授權單位的部分，需要一個解析到這台主機的名稱，或在實驗機上使用內部憑證授權單位（[HTTPS](/zh-TW/start/https/)）。

## 🌐 提供哪些協定

協定集合寫在全域的 `servers` 區塊中：

```caddyfile
{
    servers {
        protocols h1 h2 h3
    }
}
```

以 `sudo ss -lun | grep ':443 '` 實測：

| 設定 | UDP 443 監聽器 |
| --- | --- |
| `protocols h1 h2` | 0 — 沒有 HTTP/3 |
| `protocols h1 h2 h3` | 1 — 已啟用 HTTP/3 |

⚠️ 這份清單決定的是 **HTTP/3**，而且只決定 HTTP/3。只列 `h1` 並不會關閉 HTTP/2：設定 `protocols h1` 時，提出 `h2` 的用戶端仍然協商出了 HTTP/2。伺服器從清單中讀取的唯一資訊是 `h3` 在不在裡面，所以沒有任何設定能停用 HTTP/2。沒有 `protocols` 這一行時，HTTP/3 是開啟的。

在個別網站上，`http3 off` 的用意是把一個名稱排除在 HTTP/3 之外，同時讓 QUIC 監聽器繼續為其他名稱提供服務：

```caddyfile
https://internal.test {
    tls {
        internal
        http3 off
    }
    file_server /srv/site
}
```

`http3 off` 會拒絕該網站的 QUIC 握手，並停止在 `Alt-Svc` 宣告 HTTP/3。同一連接埠的其他網站仍可使用 QUIC。

## 🏛️ 憑證來源

三種來源，都在 [HTTPS 頁面](/zh-TW/start/https/)上示範過：

| 來源 | 設定 | 用途 |
| --- | --- | --- |
| Let's Encrypt | 單純的公開名稱 | 公開名稱，在背景自動續期。 |
| 內部憑證授權單位 | `tls internal` | 實驗用名稱、私有源站、tunnel。 |
| 你自己的檔案 | `tls { cert … key … }` | 在其他地方簽發的憑證。 |

續期在背景執行。沒有可用的 ARI 排程時，全域選項 `renewal_window_ratio` 會以每張憑證有效期的比例，設定續期要提早多久開始。

## 🔑 ACME External Account Binding 與 `issuer acme`

在 **v0.3.0-alpha.8** 之後的 `main`，Pingclair 支援適用於 ZeroSSL 或私有 CA 等 ACME 授權單位的 RFC 8555 §7.3.4 External Account Binding（EAB），以及 Caddy 標準的 `tls { issuer acme { … } }` 子集：

```caddyfile
{
    acme_eab {
        key_id my-key-id
        mac_key <base64url-hmac-key>
    }
}

example.com {
    tls {
        issuer acme {
            dir https://acme.example.test/directory
            email ops@example.test
            eab site-key-id <base64url-hmac-key>
            trusted_roots /etc/ssl/acme-root.pem
            preferred_chains smallest
            disable_http_challenge
            alt_tlsalpn_port 8443
        }
    }
    reverse_proxy 127.0.0.1:8080
}
```

- 全域 `acme_eab` 僅接受包含 `key_id` 與 `mac_key` 的區塊（兩者皆必填，不接受位置參數或重複宣告）。
- 平面寫法 `tls { eab <key_id> <mac_key> }` 與 `tls { issuer acme { eab <key_id> <mac_key> } }` 共用相同的解析與驗證規則。
- `mac_key` 必須是含填充或不含填充的 base64url（標準 `+`／`/` base64、空值、空白、格式錯誤的填充、非正規尾端位元與字面 `[redacted]` 預留位置都會被拒絕，且錯誤訊息不回顯金鑰內容）。
- `acme_eab.mac_key` 與 `tls.eab.mac_key` 在 `Debug` 輸出與 Admin API 讀取中會遮罩為 `[redacted]`。透過 Admin 更新設定時，僅在 `key_id` 與執行中的 `key_id` 相符或本身為 `[redacted]` 時才還原被遮罩的 `mac_key`。
- 網站僅在沿用全域 ACME 目錄時才會繼承 `global.acme_eab` 與 `global.acme_ca_root`。若將 `tls.ca` 覆寫為其他目錄而未指定網站層級的 `eab` 或 `ca_root`，則不使用 EAB 並改用預設的 WebPKI 根憑證庫。
- `tls { issuer acme { … } }` 支援的子指令為 `dir`（或 `ca`）、`eab`、`email`、`trusted_roots`（或可重複的 `ca_root`）、`preferred_chains`、`disable_http_challenge`、`disable_tlsalpn_challenge` 與 `alt_tlsalpn_port`。其他 `issuer` 模組與未知子指令會被拒絕。
- 平面 `tls { ca_root … }` 不可與 `issuer acme { trusted_roots … }` 或 `issuer acme { ca_root … }` 混用；平面 `tls` 與 `issuer acme` 之間不可重複宣告 `ca`／`dir`、`eab`、`preferred_chains` 或 `email`／`acme_email`。跨伺服器區塊的重複主機名稱必須具備相同的有效簽發者設定（含挑戰旗標與 `alt_tlsalpn_port`）。
- 透過 Admin `/load` 修改 `ca`、`eab`、`ca_roots`、`preferred_chains`、`disable_http_challenge`、`disable_tlsalpn_challenge` 或 `alt_tlsalpn_port` 會回傳 `409 restart_required`。

## 🔄 ACME Renewal Information（ARI，RFC 9773）

在 **v0.3.0-alpha.8** 之後的 `main`，Pingclair 會在 ACME 目錄提供 `renewalInfo` 端點時，以未經身分驗證的同來源 HTTPS `GET` 請求為公開憑證輪詢 ARI 資訊：

- 憑證識別碼遵循 RFC 9773 §4.1（`base64url(AKI).base64url(serial)`）。
- 回應內容以 `suggestedWindow`、選用的 `explanationURL`、`_uniqueIdentifier`、`_selectedTime` 與 `_retryAfter` 欄位儲存於 `<site>.json` 的 `issuer_data.renewal_info`。`explanationURL` 永遠不會被連線抓取；控制字元會被移除、userinfo 會被遮罩，長度上限為 512 位元組。
- Pingclair 會在 `suggestedWindow` 內均勻隨機選取續期時間（若 `suggestedWindow.start` 已過則立即續期）。後續輪詢若視窗未變，會保留既有的 `_selectedTime`。缺少或無效的 ARI 中繼資料會退回使用 `renewal_window_ratio`。
- `Retry-After` 接受秒數或 HTTP-date 格式，限制於 `5m` 至 `24h`（省略或無效時預設 `6h`）。
- 當目錄提供 `renewalInfo` 時，續期訂單會帶入 RFC 9773 §5 的 `replaces` 欄位。若伺服器因 `replaces` 拒絕訂單（例如 `alreadyReplaced`、HTTP `409` 或缺少／不相符的回顯），Pingclair 會記錄警告並省略 `replaces` 重試一次。儲存新憑證後會清除過期的 `renewal_info`。
- 在 TLS 握手期間若續期或取鎖失敗，Pingclair 會繼續提供尚未過期的既有憑證；背景續期常駐程式不使用此後備機制，讓失敗原因能正常記錄於日誌。
- 設定 `auto_https off` 時，續期與 ARI 輪詢常駐程式會完全停用，不產生任何對外 ACME 或 ARI 流量。

## 🔒 TLS-ALPN-01 挑戰回應器（RFC 8737）

在 **v0.3.0-alpha.8** 之後的 `main`，公開 ACME 簽發預設先嘗試 **HTTP-01**，失敗時自動退回 **TLS-ALPN-01**（`acme-tls/1`）：

- TLS-ALPN-01 僅適用於 TCP TLS 監聽器（連接埠 443 或 `alt_tlsalpn_port`），絕不用於 QUIC／HTTP/3。萬用字元名稱（`*.`）無法使用 TLS-ALPN-01，仍須使用 DNS-01。
- 在 `tls { issuer acme { … } }` 內，`disable_http_challenge` 代表僅使用 TLS-ALPN-01，`disable_tlsalpn_challenge` 代表僅使用 HTTP-01。若未設定 DNS-01 卻同時停用兩者，驗證時會被拒絕。
- 暫時性驗證憑證為自簽憑證，帶有關鍵的 `id-pe-acmeIdentifier` 擴充欄位（`1.3.6.1.5.5.7.1.31`）。`acme-tls/1` 握手會透過 `select_certificate_cb` 停用 session ticket。
- `alt_tlsalpn_port <port>`（`1` 至 `65535`）會在該連接埠沒有既有 HTTPS 監聽器重疊綁定範圍時，啟動專屬的嚴格 ALPN 回應監聽器；若與明文 HTTP 監聽器重疊則啟動失敗。它僅接受 `acme-tls/1`（拒絕缺少、非 `acme-tls/1` 或格式錯誤的 ALPN），不送出 mTLS `CertificateRequest`、略過 `default_sni`、輸出零個 HTTP 位元組、以 TLS `close_notify`（5 秒逾時）關閉連線，並將並行連線數限制在 256。
- 使用共用儲存後端（`storage s3` 或 `storage redis`）時，作用中挑戰會透過個別網域鎖定寫入 `acme/tls-alpn/<sha256>.json`（15 分鐘 TTL、15 秒正向快取、1 秒負向快取，最多 16 個並行遠端查詢）。清理時會在鎖定下驗證 `keyAuthorization` 的 SHA-256 摘要後才刪除，避免誤刪重疊的新挑戰。

## 🔐 用戶端憑證

`client_auth` 會讓伺服器向用戶端要求憑證。先用 `openssl` 建立一個小型憑證授權單位與一張用戶端憑證，再把網站指向該憑證授權單位的憑證 **檔案**：

```caddyfile
https://internal.test {
    tls {
        internal
        client_auth {
            mode require_and_verify
            trusted_ca_cert_file ./certs/client-ca.crt
        }
    }
    file_server /srv/site
}
```

實測：沒有用戶端憑證的請求會在握手時失敗，同一個請求加上 `--cert client.crt --key client.key` 則回應 `200`。

模式有 `request`、`require`、`verify_if_given` 與 `require_and_verify`。拼錯的模式會被拒絕，並附上完整清單 `(expected request, require, verify_if_given or require_and_verify)`。

⚠️ `trusted_ca_cert` 接受的是憑證本身，以 base64 編碼寫成一行；`trusted_ca_cert_file` 接受的則是路徑。把路徑傳給前者可以通過編譯，但會在啟動時以 `trusted_ca_cert is not a certificate: not valid base64: Invalid symbol 45` 失敗——45 就是 `-----BEGIN` 裡的 `-`。這個檔案也必須讓 `pingclair` 使用者讀得到。

精確名稱網站的 `client_auth` 優先於萬用字元網站；精確網站沒有此區塊時，不要求用戶端憑證。若仍需要驗證，請在精確網站明確加入 `client_auth`。憑證用途擴充欄位若排除用戶端驗證，握手會被拒絕。

自 **v0.3.0-alpha.8** 起，`trust_pool file` 接受位置路徑（`trust_pool file ./certs/ca-a.pem ./certs/ca-b.pem`）或 `{ pem_file ... }` 區塊（兩者不可混用），重複的 `trust_pool` 指令會被拒絕，空白信任集區也會在載入時 fail closed。

自 **v0.3.0-alpha.8** 起，持有 IP 字面憑證的伺服器在用戶端未送出 SNI 時也會提供該憑證，而出站 TLS 握手會啟用混合後量子金鑰交換（`X25519MLKEM768`，不支援時於一個 RTT 內退回 `X25519`）。

## 🗄️ 共用 TLS 儲存（`storage s3` 與 `storage redis`）

自 **v0.3.0-alpha.8** 起，多節點部署可在全域選項區塊使用 `storage s3` 或 `storage redis` 共用 ACME 帳號憑證、HTTP-01 挑戰、三檔憑證與內部 CA 內容：

```caddyfile
{
    storage s3 my-cert-bucket {
        region us-east-1
        prefix pingclair-tls
    }
}
```

```caddyfile
{
    storage redis 127.0.0.1:6379 {
        key_prefix pingclair-tls
        tls_enabled true
    }
}
```

兩種後端皆會在啟動時測試連線、失敗時 fail closed 而不會退回本機 `$PINGCLAIR_TLS_STORE`、停用本機 `autosave.json`、在 `Debug` 輸出與 Admin `/config` 讀取中遮罩憑證，並使用有界分頁（`MAX_LIST_PAGE_SIZE = 256`、`MAX_LIST_TOTAL_KEYS = 65,536`）與 30 秒 TTL 鎖定。完整選項見[全域選項](/zh-TW/reference/directives/#global-options)。

## 📦 搬移憑證儲存區

儲存區存放已簽發的憑證、ACME 帳號，以及內部憑證授權單位。以套件安裝時，它位於 `/var/lib/pingclair/.local/share/pingclair`，也就是服務帳號家目錄底下的資料目錄。以其他使用者身分執行的命令，會去找該使用者自己的資料目錄，所以範例都設定了 `PINGCLAIR_TLS_STORE`；少了它，root 會使用 `/root/.local/share/pingclair`。`storage-export` 與 `storage-import` 負責搬移儲存區：

```bash
sudo PINGCLAIR_TLS_STORE=/var/lib/pingclair/.local/share/pingclair pingclair storage-export -o /tmp/store.tar
sudo systemctl stop pingclair
sudo rm -rf /var/lib/pingclair/.local/share/pingclair
sudo mkdir -p /var/lib/pingclair/.local/share/pingclair && sudo chown pingclair:pingclair /var/lib/pingclair/.local/share/pingclair
sudo PINGCLAIR_TLS_STORE=/var/lib/pingclair/.local/share/pingclair pingclair storage-import -i /tmp/store.tar
sudo systemctl start pingclair
```

```text
✅ Store exported to /tmp/store.tar
✅ Store imported into /var/lib/pingclair/.local/share/pingclair
```

這次執行中有三個細節。不論檔名是什麼，封存檔都是 **單純的 tar**，以 `600` 權限寫入，所以要讀回來需要 root。匯入會還原封存檔中記錄的擁有者。此外，儲存區裡還有 `autosave.json`，也就是 Admin API 最後套用的設定，所以匯入也會把它還原。

📌 **0.2.0** : 內部憑證授權單位會照 Caddy 的方式存放在 `pki/authorities/local/` 底下。舊的 `internal/` 目錄不會被遷移：伺服器會建立新的憑證授權單位，每個用戶端都必須再次信任新的根憑證（`pingclair trust`）。全域的 `storage file_system <path>` 選項也能在設定中指定儲存區的位置。

📌 **v0.3.0-alpha.6 / alpha.7：**公開 ACME 憑證也與 `tls internal` 相同，改用三檔目錄結構，存放在
`certificates/<issuer_key>/<site>/<site>.{crt,key,json}`（例如
`certificates/acme-v02.api.letsencrypt.org-directory-<16hex>/example.com/example.com.{crt,key,json}`）。自 `v0.3.0-alpha.7` 起，`acme_issuer_key` 會附加由正規化目錄 URL 計算出的 16 個十六進位字元 SHA-256 後綴，避免不同 URL 在磁碟上碰撞。目錄名稱保留 `.`，因此
`example.com` 與 `example_com` 不再共用同一個檔案；`<site>.json` 僅包含 `sans`
與 `issuer_data`（`url`、`ca`、`account` 與選用的 `renewal_info`），不包含私鑰。
舊版位於儲存區根目錄的 `<site_underscored>.json` 檔案會在啟動時自動驗證、寫入新的三檔目錄，並改名為
`<name>.json.migrated` 而非直接刪除；無關的 JSON 檔案（例如 `acme-challenges.json`
與 `autosave.json`）會維持不變。自 `v0.3.0-alpha.8` 起，Unix 上的 TLS 儲存目錄會以 `0700` 權限建立與限制。

如果之後服務以 `Internal CA I/O error: Permission denied` 拒絕啟動，代表服務帳號無法寫入儲存區的檔案；執行 `sudo chown -R pingclair:pingclair /var/lib/pingclair/.local/share/pingclair` 即可修正，網站也會恢復回應。

## 📤 為其他常駐程式匯出固定路徑的 PEM 憑證組

全域的 `cert_export_dir <path>` 選項會在每張受管理憑證寫入、續期或於啟動時載入後，額外產生一組固定路徑的純 PEM 檔案：

```caddyfile
{
    cert_export_dir /etc/pingclair/exported-certs
}
```

每張憑證會依照儲存區既有的網域名稱正規化規則，寫入 `<path>/<safe_domain>/`（例如 `*.example.com` 會寫入 `wildcard_.example.com`）：

- `fullchain.pem` 包含葉節點憑證與中繼憑證，權限為 `0644`。
- `privkey.pem` 包含對應的私鑰，權限為 `0600`。
- 兩個檔案皆為一般檔案複本而非符號連結，容器只需掛載匯出目錄即可讀取，不必一併掛載 TLS 儲存區。
- 更新時會先寫入同目錄的暫存檔、同步資料並設定目標權限，再原子性地重新命名覆蓋。內容與權限未變更的檔案會保留原本的 inode 與修改時間。
- 憑證從儲存區移除時，對應的 `<path>/<safe_domain>/` 目錄也會一併刪除。

這個選項預設關閉，因為啟用後會在磁碟上額外保留一份所有受管理私鑰的複本。Pingclair 會拒絕空白路徑、符號連結，或與 `storage file_system`（及其 `certificates`、`pki`、`acme` 子目錄）重疊的設定。若其他常駐程式需要在憑證續期後重新載入，請搭配 `systemd.path` unit 監看該目錄。

## 🚫 無法調整的部分

下列 Caddy TLS 選項尚未支援，載入時會被明確拒絕：

```text
Caddy-compatible directive 'tls ciphers' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls curves' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls alpn' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls on_demand' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
```

因此，加密套件、曲線、ALPN 清單與隨需簽發都由建置決定，而不是由設定決定。伺服器也不做 OCSP stapling。如果其中哪一項對你很重要，那是功能請求，而不是設定錯誤。

## ⚠️ 無法運作時

- **`client_auth` 以 `not valid base64` 拒絕啟動。** 你把路徑傳給了 `trusted_ca_cert`；檔案的寫法是 `trusted_ca_cert_file`。
- **持有有效憑證的用戶端被拒絕。** 請確認簽發它的 CA 就是 `trusted_ca_cert_file` 裡的那一個，而且憑證沒有過期。
- **`tls ciphers`／`tls curves`／`tls alpn`／`tls on_demand` 讓檔案被拒絕。** 它們沒有實作；請見上一節。
- **設定 `protocols h1 h2` 後 HTTP/3 仍在執行。** 這不應該發生，因為那份清單控制的就是它。如果 UDP 443 仍在監聽，代表正在執行的檔案不是你編輯的那一份（[重載意味著什麼](/zh-TW/start/service/#-重載意味著什麼)）。
- **搬移儲存區後服務無法啟動。** 是擁有者的問題，如上所述。

## 🧭 下一步

- [HTTPS](/zh-TW/start/https/)：取得憑證的四種方式，以及它們確切的日誌內容。
- [HTTP/3](/zh-TW/guides/http3/)：設定 HTTP/3，並確認用戶端使用的協定版本。
- [`tls`](/zh-TW/reference/directives/#tls)：指令參考。
