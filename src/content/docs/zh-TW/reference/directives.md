---
title: 指令
h1_emoji: '🧾'
description: 本參考涵蓋的 Pingclairfile 指令與全域選項：語法、預設值、適用位置、拒絕條件，以及與 Caddy 的差異。
---

📌 下方 TLS 範例使用目前工作目錄的 `./certs/`；請放入自己的憑證、配對金鑰或用戶端 CA 檔案。驗證也會讀取這些檔案。

每個條目都以固定的表頭開始：語法、沒寫這個指令時的預設值，以及它可以出現的位置。接著說明指令做什麼、拒絕什麼，以及與 Caddy 的不同之處。

📌 本頁描述的是 **v0.3.0-alpha.8**。與 0.1.x 系列及 0.2.0 候選版不同的行為，會以 **0.2.0 變更** 標示；[升級](/zh-TW/start/upgrade/#️-020-的變更) 把這些變更集中在同一處。

📖 本頁只涵蓋語言的一部分。沒有列在這裡的指令仍會由 `pingclair validate` 檢查，而伺服器沒有實作的指令會被指名拒絕，而不是接受後忽略。

目前仍有五個已辨識的 Caddy 標準指令名稱會在網站層級被指名拒絕：`tracing`（OpenTelemetry span）、`push`（主要瀏覽器已移除的 HTTP/2 伺服器推送）、已棄用的 `skip_log`（已由支援的 `log_skip` 取代），以及寫在網站頂層的 `copy_response` 與 `copy_response_headers`（這兩個指令僅在 `reverse_proxy` 的 `handle_response` 區塊內接受）。先前標為未實作的 `map`、`invoke`、`log_append` 與 `log_name` 則自 `v0.3.0-alpha.1` 起已支援（`map` 目的端自 `v0.3.0-alpha.8` 起也支援裸 `{name}` 簡寫），`fs` 自 `v0.3.0-alpha.8` 起已支援。每個拒絕都會指名該指令，因此搬遷時遇到的是具體說明，而不是靜默失效。

第三方 Caddy 模組的指令不會被視為拼寫錯誤（`Unknown directive`）或籠統的未實作錯誤。約 40 個常見外掛指令、全域選項與匹配器會點出所屬 Go 套件並給出明確回答：內建替代寫法（`Native`）、追蹤中的 issue（`Tracked`）、程序外架構建議（`OutOfProcess`）或附帶理由的明確拒絕（`Refused`）。執行 `pingclair adapt --report` 可以在不在第一個錯誤停下的情況下，一次列出整份設定檔案、目錄或標準輸入中的所有模組項目。

## basic_auth

```text
Syntax:   basic_auth [<matcher>] [bcrypt|argon2id [<realm>]] {
              <username> <hashed_password>
              ...
          }
Default:  no authentication
Context:  site block, handle, route
```

在請求繼續往下之前，要求 HTTP Basic 認證。區塊中的每一行是一個帳號：使用者名稱與密碼雜湊，絕不是密碼本身。雜湊由 `pingclair hash-password` 產生（[命令列](/zh-TW/reference/command-line/#pingclair-hash-password)）。

指令那一行上的演算法，就是區塊中每個雜湊要比對的演算法，預設為 `bcrypt`。其他演算法名稱都會被拒絕，沒有區塊的 `basic_auth` 也一樣。雜湊不是所宣告演算法的有效雜湊時（包括明文密碼），該行會在載入時被拒絕。

帶有匹配器的 `basic_auth` 會保護所有回應它所匹配請求的路由，包括指令順序排在它前面的 `respond` 或 `reverse_proxy`。`redir` 仍會在它之前回應，與 Caddy 相同。

```caddyfile
http://:8080 {
    basic_auth /admin/* {
        alice $2b$04$aKz8E/FgvYZuyOZpoHXKJuenUlormXHm8m7WJff0S8hMu7ehuMY7i
    }
    respond "ok"
}
```

## bind

```text
Syntax:   bind <host>
Default:  every interface ([::]), or the global default_bind
Context:  site block
```

把網站的每個監聽器限制在一個主機位址上。這個主機會取代網站所監聽的每個位址的主機部分，TCP、TLS 與 HTTP/3 皆然，`pingclair adapt` 會顯示結果位址。IPv6 主機可以加或不加方括號，在監聽器中一律加上方括號：`bind ::1` 會監聽 `[::1]:443`。

HTTPS 網站的自動 HTTP 重新導向監聽器也會監聽 `bind` 主機，因此從其他介面無法到達。

當每個網站綁定不同介面時，兩個網站區塊可以共用同一個連接埠。綁定的介面是網站身分的一部分，因此 `http://:8080 { bind 127.0.0.1 }` 與 `http://:8080 { bind [::1] }` 是兩個網站，各自只能從自己的介面到達。

拒絕條件：

- 超過一個位址會被拒絕：`` `bind 127.0.0.1 ::1` names 2 addresses, and this build binds one ``。請只寫一個位址、用 `[::]` 代表所有介面，或每個介面寫一個網站。
- 受 `bind` 限制的網站，若與監聽所有介面的網站共用連接埠，會被拒絕：一個連接埠就是一個 socket，受限的網站會變得可以從 `bind` 排除的介面到達。請讓該連接埠上的每個網站綁定相同位址，或把其中一個移到別的連接埠。

與 Caddy 的差異：Caddy 會綁定列出的每個位址。Pingclair 讓每個監聽器只在一個介面上，並拒絕第二個位址，而不是忽略它。

**0.2.0 變更**：`bind` 也適用於有明確位址或連接埠的網站，例如 `http://example.test:8080`。先前它只適用於沒有自身位址的網站，這類網站會監聽所有介面。

```caddyfile
http://example.test:8080 {
    bind 127.0.0.1
    respond "loopback only"
}
```

## cache

```text
Syntax:   reverse_proxy <upstream> {
              cache {
                  ttl       <duration>
                  max_size  <bytes>
              }
          }
Default:  disabled; max_size 134217728 when enabled
Context:  reverse_proxy block
```

此 Pingclair 選項啟用 HTTP/1.1、HTTP/2 與 HTTP/3 代理回應快取（`v0.3.0-alpha.8` 將共用快取擴充至 HTTP/3）。`ttl` 必填，提供後備有效期限；`max_size` 是所有快取路由共用的正整數位元組容量。容量不一致、零或未知選項會被拒絕。重載調整儲存容量，縮小時立即逐出項目，移除快取時清空。

自 `v0.3.0-alpha.7` 起，啟用 `cache` 的路由會拒絕非靜態 `header_up` 佔位符（包含 `{header.*}` 與 `{http.vars.*}`）、`headers_up_replace`、`subrequest.copy_headers`，以及同路由前方的 `request_header` 或 `copy_headers` 修改，避免不同租戶共用快取回應。

新鮮度包含上游 `Age`、依 `Date` 推算的年齡及回應延遲；`Expires` 相對於 `Date` 計算。所有 `Vary` 行與指定的請求欄位皆參與變體；無效 `Vary` 或 `Vary: *` 不會儲存。請求的 `no-cache` 與 `no-store` 在所有欄位行依指令名稱辨識。SSE 與 `flush_interval -1` 不納入快取。

```caddyfile
http://:8080 {
    reverse_proxy 127.0.0.1:3000 {
        cache {
            ttl 30s
            max_size 134217728
        }
    }
}
```

沒有可用的來源有效期限時，`ttl` 僅供 `200` 使用；未指定期限的 `404` 與 `410` 最長快取十秒或較短的 ttl，未指定期限的伺服器錯誤不儲存。`206`、`428`、`429`、`431` 與 `511` 永不儲存。快取保留來源位元組，輸出時依各用戶端壓縮，且命中與未命中都套用 `header_down`。HTTP/1.1、HTTP/2 與 HTTP/3 共用同一份記憶體儲存區、single-flight 鎖定、預測器與 `/cache/purge` API（`v0.3.0-alpha.8`）。

## encode

```text
Syntax:   encode [*] [<format> ...]
          encode [*] {
              gzip            [<level>]
              zstd
              minimum_length  <bytes>
              match {
                  status  <codes...>
                  header  <field> [<value>]
              }
          }
          encode off
Default:  no compression
Context:  site block
```

壓縮回應。格式依偏好順序列出：用戶端以相同權重接受多種格式時，列在最前面的勝出。支援的格式是 `zstd` 與 `gzip`，單獨寫 `encode` 代表 `gzip`。`encode off` 會關閉該網站的壓縮。

- `gzip <level>` 設定 gzip 等級，1 到 9，預設為 5。`zstd` 使用等級 3。
- `minimum_length` 是會被壓縮的最小本文；預設為 512 位元組。
- `match` 只壓縮符合這些狀態碼或標頭的回應。明確寫出的 `match` 區塊會取代預設的內容類型清單。

壓縮對回應的影響：

- 有 `encode` 的網站，其回應都帶有 `Vary: Accept-Encoding`，未壓縮送出的也一樣。壓縮會把 `Accept-Encoding` 加進既有的 `Vary` 欄位，而不是取代它。
- 帶有強 `ETag` 的代理回應被重新編碼時，會改成弱 `ETag`，因為編碼後的位元組與來源不同。
- 請求或回應上的 `Cache-Control: no-transform` 會停用該回應的壓縮。
- `Accept-Encoding: *` 不會選出任何編碼；除非用戶端寫出 `gzip` 或 `zstd`，否則收到的是未壓縮的本文。
- 大於 8 MiB 的靜態檔案會以未壓縮方式送出。要以壓縮形式提供大檔案，請使用預先壓縮檔（`file_server { precompressed }`）。

靜態與代理編碼使用相同的預設內容類型清單，`identity` 也參與品質協商。部分或沒有本文的代理回應不壓縮；轉換後移除過期 digest 欄位與 H3 完整性 trailers。壓縮失敗會中止回應，不會接上明文。

拒絕條件：

- `encode br` 會在載入時被拒絕。代理未實作串流式 Brotli 編碼器，也不會自動改用 gzip：`` `encode br`: Brotli is not implemented for proxied responses; use `encode zstd gzip` ``。
- 未知的格式，或區塊內未知的設定，會被拒絕。
- 帶有區塊的 `encode off` 會被拒絕。
- 路徑匹配器或具名匹配器會被拒絕，因為壓縮是以網站為單位設定，而不是以路由為單位。匹配所有請求的 `*` 匹配器則可以接受。

**0.2.0 變更**：網站只在 `encode` 要求的地方壓縮，與 Caddy 相同。依賴先前 gzip 預設值的網站必須加上 `encode gzip` 或 `encode zstd gzip`。區塊中的設定現在會生效；先前的版本會把每個區塊都編譯成單純的 gzip。

```caddyfile
example.com {
    encode {
        zstd
        gzip 6
        minimum_length 1024
    }
    file_server
}
```

## file_server

```text
Syntax:   file_server [<matcher>] [<root>] [browse]
          file_server [<matcher>] [<root>] {
              fs                    <name|{http.vars.fs}>
              root                  <path>
              index                 <filenames...>
              browse {
                  file_limit <n>
              }
              compress              [off|false]
              precompressed         [br|zstd|gzip ...]
              hide                  <paths...>
              status                <code>
              pass_thru
              disable_canonical_uris
              etag_file_extensions  <extensions...>
          }
Default:  disabled
Context:  site block, handle, route
```

從磁碟提供檔案。它會判斷 MIME 類型、回應位元組範圍請求與條件式請求，並送出 `ETag` 與 `Last-Modified`。檔案來自 `root` 設定的網站根目錄，或只給這個指令用的根目錄。

`ETag` 採用 Caddy 的寫法：`"<以 36 進位表示的修改時間>-<以 36 進位表示的大小>"`，取自檔案的奈秒修改時間與大小，因此在兩台伺服器之間搬移網站時，用戶端與 CDN 已保存的驗證器仍然有效。每種表示各自帶有標籤——gzip 預先壓縮檔以 `-sidecar-gzip` 結尾、即時壓縮的內容以 `-gzip-<level>` 結尾——因為它們的位元組不同。若檔案旁有 `.etag` 側檔（見檔案伺服器選項中的 `etag_file_extensions`），則以該值為驗證器。

- `fs` 選取以全域 `filesystem` 選項宣告的具名後端（`local` 或唯讀 `s3`）；未指定時預設使用路由層級 `fs <name>` 簡寫所設定的 `{http.vars.fs}`（`v0.3.0-alpha.8`）。拒絕 `{http.vars.fs}` 以外的一般佔位符。
- `index` 指定目錄要嘗試的檔案；預設為 `index.html`。索引必須是相對檔名。
- `browse` 為沒有索引檔的目錄產生列表。`file_limit` 限制顯示的項目數；預設上限是 10,000。
- `compress off` 讓這個檔案伺服器在原本會壓縮的網站上免於壓縮。
- `precompressed` 在用戶端接受該編碼時，提供像 `app.js.gz` 這樣的預先壓縮檔。沒有參數時，順序是 `br zstd gzip`。只有寫了這個選項才會提供預先壓縮檔。用戶端接受該編碼時，範圍請求會從預先壓縮檔的位元組提供，`Content-Range` 與 `ETag` 描述的是壓縮後的表示。
- `hide` 讓指定的路徑不被提供，也不出現在列表中。不含 `/` 的模式會隱藏任何同名的路徑元件（`.git` 會隱藏 `/a/.git/b`）；含 `/` 的模式是根目錄下的路徑。重複的行會累加。
- `status` 讓每個檔案都以這個狀態碼回應，適合維護頁面。
- `pass_thru` 把不存在的檔案交給下一個處理器，而不是回應 `404`。
- `disable_canonical_uris` 停用為目錄補上結尾斜線的重新導向。

條件式請求依照 RFC 9110：相符的 `If-None-Match` 或仍然有效的 `If-Modified-Since` 得到 `304`，不成立的 `If-Match` 或 `If-Unmodified-Since` 得到 `412`，而 `If-Range` 已不相符的 `Range` 會以 `200` 得到整個檔案。`GET` 與 `HEAD` 以外的方法會得到附帶 `Allow: GET, HEAD` 的 `405`。不論網站是否壓縮，靜態回應都帶有 `Vary: Accept-Encoding`。

拒絕條件：未知的 `fs` 後端名稱、超出 100–599 的 `status`、未知的子指令、絕對路徑或含 `..` 的索引、列表模板、`reveal_symlinks`、`sort`，以及 `[` 集合沒有關閉的 `hide` 模式，都會被拒絕。

與 Caddy 的差異：位置參數 `<root>` 是 Pingclair 自己加的。在 Caddy 中，`file_server` 後面單獨的路徑是路徑匹配器。如果設定也必須能在 Caddy 中載入，請優先使用 `root`。

**0.2.0 變更**：`ETag` 改由奈秒精度的修改時間組成，並依內容編碼而不同，所以升級後每個靜態 `ETag` 會改變一次，快取會對每個檔案重新驗證一次。

```caddyfile
localhost:8080 {
    file_server ./public
}
```

預先壓縮 sidecar 使用自身的大小與修改時間產生 ETag，優先於即時壓縮快取；gzip 驗證值包含等級。範圍回應使用 identity 編碼並以有界區塊串流傳送。靜態本文快取共用位元組容量與 16,384 項上限，包含空檔案。標準重新導向清理路徑、跳脫反斜線並保留查詢字串，避免變成其他主機的參照。設定的 `ETag` 標頭就是重新驗證時比對的驗證器。

## forward_auth

```text
Syntax:   forward_auth <upstream> {
              uri <path>
              copy_headers <fields...>
              transport http {
                  tls
                  tls_server_name <name>
                  tls_trusted_ca_certs <files...>
                  tls_client_auth <cert> <key>
                  tls_insecure_skip_verify
              }
          }
Default:  no authentication subrequest
Context:  site block, handle, route
```

先以不帶本文的 GET 向驗證服務發出子請求，並附上原始方法與 URI。2xx 會複製指定的身分標頭再繼續，其他回應串流傳給用戶端。複製前先移除目的標頭，即使目的名稱被改名也一樣。`transport http` 只接受列出的 TLS 選項；未知選項、缺少配對金鑰，或同時設定自訂 CA 與略過驗證會被拒絕。只有明確需要時才停用憑證驗證。

```caddyfile
http://:8080 {
    forward_auth https://auth.example.com {
        uri /check
        copy_headers Remote-User
        transport http {
            tls_server_name auth.example.com
        }
    }
    reverse_proxy 127.0.0.1:3000
}
```

## geoip2

```text
Syntax:   geoip2 {
              databaseDirectory <dir>
              editionID         <id[,id...]>
              db_path           <path...>
          }
Default:  未設定（僅指定 databaseDirectory 時，editionID 預設為 GeoLite2-City）
Context:  global options
```

設定供網站層級 [`geoip2_vars`](#geoip2_vars) 查詢使用的 MaxMind DB（`.mmdb`）資料庫檔案，語法對齊 `zhangjiayin/caddy-geoip2` 全域選項。

- `databaseDirectory`（亦可寫作 `database_directory`）指定搜尋 `<edition>.mmdb` 檔案的基礎目錄。
- `editionID`（亦可寫作 `edition_id`）依查詢優先順序指定一個或多個版本名稱，支援空白或逗號分隔（例如 `editionID GeoLite2-City,GeoLite2-ASN`）。設定了 `databaseDirectory` 但省略 `editionID` 與 `db_path` 時，預設載入 `GeoLite2-City`。
- `db_path` 指定非標準檔名的 `.mmdb` 路徑（例如 `IP2LOCATION-LITE-DB1.MMDB` 或 `ipinfo_plus.mmdb`），可重複出現或傳入多個路徑。

當設定多個資料庫時，查詢會依宣告順序合併欄位：較早出現的資料庫優先採用，後續資料庫補齊缺失欄位（例如先 `GeoLite2-City.mmdb` 再 `GeoLite2-ASN.mmdb`）。所有檔案會在載入、啟動、`validate` 與 Admin `/load` 時驗證，並與 [`maxmind_geolocation`](#maxmind_geolocation) 共用處理程序內的 `.mmdb` 記憶體快取。

系統會在編譯與驗證階段拒絕自動下載與更新鎖定選項（`accountId`、`licenseKey`、`updateUrl`、`updateFrequency`、`lockFile`）、含路徑穿越的 `editionID`、未搭配 `databaseDirectory` 的 `editionID`、遺失或空白檔案、超過 512 MiB 的檔案，以及無效的 `.mmdb` 標頭。

## geoip2_vars

```text
Syntax:   geoip2_vars [trusted_proxies|strict]
Default:  未啟用（省略參數時預設為 trusted_proxies）
Context:  site
```

為網站啟用 `{geoip2.*}` 請求佔位符與 `vars {geoip2.*}` 匹配器，資料來自全域 [`geoip2`](#geoip2) 所設定的 `.mmdb` 資料庫，於 HTTP/1.1、HTTP/2 與 HTTP/3 路徑一致生效，並接受全域 `{ order geoip2_vars first }`。

- `trusted_proxies`（或單寫 `geoip2_vars`）：以套用 `trusted_proxies` 後解析出的 `{client_ip}` 進行查詢。
- `strict`：固定以直接連線的對端位址（`remote_ip`）查詢，即使設定了 `trusted_proxies` 也不采信轉送標頭。
- `wild`：明確拒絕，因未驗證轉送標頭會讓任何用戶端偽造地理資訊身分。

查詢採惰性計算，僅在請求第一次評估 `{geoip2.*}` 佔位符或 `vars {geoip2.*}` 匹配器時執行一次；未引用 `{geoip2.*}` 的路由不會執行資料庫查詢或配置記憶體。找不到的位址或欄位展開為 `""`。同時支援 MaxMind GeoLite2/GeoIP2、DB-IP、IP2Location LITE 與 IPinfo（Lite、Core、Plus、`country_asn`）結構：

- 國家與洲別：`{geoip2.country_code}`、`{geoip2.country_name}`、`{geoip2.country_geoname_id}`、`{geoip2.country_is_eu}`（與 `{geoip2.is_in_european_union}`）、`{geoip2.continent_code}`、`{geoip2.continent_name}`、`{geoip2.continent_geoname_id}`。
- 一級行政區、城市與郵遞區號：`{geoip2.subdivisions_1_iso_code}`、`{geoip2.subdivisions_1_name}`、`{geoip2.subdivisions_1_geoname_id}`、`{geoip2.city_name}`、`{geoip2.city_geoname_id}`、`{geoip2.postal_code}`。
- 座標與 ASN：`{geoip2.location_latitude}`、`{geoip2.location_longitude}`、`{geoip2.location_time_zone}`、`{geoip2.location_accuracy_radius}`、`{geoip2.location_metro_code}`、`{geoip2.autonomous_system_number}`、`{geoip2.autonomous_system_organization}`、`{geoip2.as_domain}`。

```caddyfile
{
    order geoip2_vars first
    servers {
        trusted_proxies static 10.0.0.0/8
    }
    geoip2 {
        databaseDirectory "/var/lib/GeoIP"
        editionID GeoLite2-City,GeoLite2-ASN
    }
}

example.com {
    geoip2_vars
    header X-Geo-Country {geoip2.country_code}
    header X-Geo-City {geoip2.city_name}

    @us_west {
        vars {geoip2.country_code} US
        vars {geoip2.subdivisions_1_iso_code} CA
    }
    reverse_proxy @us_west 127.0.0.1:8080 {
        header_up X-Client-ASN {geoip2.autonomous_system_number}
    }
    respond "country={geoip2.country_code}" 200
}
```

## handle

```text
Syntax:   handle [<matcher>] {
              <directives...>
          }
Default:  none
Context:  site block, handle, route, handle_errors
```

把多個指令組成一條路由。同層的 `handle` 區塊彼此互斥：只有第一個匹配的區塊會執行，即使該區塊沒有寫出回應。有路徑的區塊會依路由的方式排序（見[哪條路由回應](/zh-TW/reference/pingclairfile/#-哪一條路由回應)），沒有匹配器的 `handle` 則是後備。同一個區塊內的每個指令都會依指令順序執行。

匹配器記號只能是 `*`、以 `/` 開頭的路徑，或具名匹配器（`@name`）。其他任何記號都會被拒絕：``expected at most one matcher (`*`, a path starting with `/`, or `@name`) before the block, got `*.php` ``。

**0.2.0 變更**：先前無法辨識的記號會被丟棄，所以 `handle *.php { … }` 會回應網站上的每個請求。請寫成 `@php path *.php` 與 `handle @php { … }`。

```caddyfile
example.com {
    @php path *.php
    handle @php {
        respond "PHP" 200
    }
    handle {
        respond "Not PHP" 200
    }
}
```

## handle_errors

```text
Syntax:   handle_errors [<status|Nxx> ...] {
              <directives...>
          }
Default:  the built-in error text, or the site's error_page
Context:  site block
```

當請求以錯誤狀態結束時執行一條路由。參數是三位數的確切狀態碼或 `Nxx` 範圍，彼此以「或」結合；沒有參數時，區塊會接下所有錯誤。區塊內的 `{err.status_code}` 與其他 `{err.*}` 預留位置描述這個錯誤。

錯誤在兩種情況下會進入這個區塊：處理器引發錯誤時（`error`，或檔案不存在的 `file_server`），以及伺服器自己產生錯誤時：無法連上上游的 `reverse_proxy`（`502`、`503`、`504`）、超過 `request_body` 上限的本文（`413`），以及停止傳送的本文（`408`）。在路由之前就被拒絕的請求——目前是超過上限的標頭區塊——不會進入這個區塊：它會以內建拒絕回應，並指出過大的欄位名稱；`error_page <status> …` 仍可提供該回應主體。

- 區塊內的 `root` 設定錯誤路由自己的文件根目錄，可以寫在區塊的任何位置。以匹配器限定的 `root @name …` 會被拒絕。
- 區塊內的 `file_server` 依錯誤路由的設定提供檔案。頁面會以錯誤的狀態碼送出，失敗請求的 `Range` 與驗證欄位會被忽略，所以錯誤絕不會變成 `206` 或 `304`。
- 在錯誤路由內引發的錯誤會直接回應，不會再次執行錯誤路由。
- `reverse_proxy` 可在 `handle_errors` 區塊內使用（自 `v0.3.0-alpha.1` 起）。自 `v0.3.0-alpha.8` 起，上游回傳 `5xx` 時會先寫入 `RequestVars` 錯誤欄位（`{err.status_code}` 等變數），再執行 `handle_errors`。區塊內的其他內容都是一般路由主體：指令依 Caddy 的順序執行、`@name` 匹配器可用、`rewrite` 使用區塊自己的已編譯樣式。

**0.2.0 變更**：閘道錯誤與本文大小錯誤會進入 `handle_errors`，錯誤路由中的 `file_server` 會提供它的頁面，而不是錯誤文字。因此，接下所有錯誤的 `handle_errors { … }` 也會回應 `502`、`504` 與 `413`；若只想處理原本設想的錯誤，請為它加上狀態碼。它對閘道錯誤的回應不帶 `Proxy-Status` 欄位，而內建的閘道錯誤會帶。

```caddyfile
example.com {
    reverse_proxy 127.0.0.1:3000
    handle_errors 502 503 504 {
        root * /srv/errors
        rewrite * /{err.status_code}.html
        file_server
    }
}
```

## handle_path

```text
Syntax:   handle_path <path-matcher> {
              <directives...>
          }
Default:  none
Context:  site block, handle, route
```

作用與 `handle` 相同，另外會在區塊內的指令執行前移除匹配到的路徑前綴：`handle_path /api/*` 會把 `/api/users` 以 `/users` 轉送。前綴比對與選中該區塊的路由一樣忽略 ASCII 字母大小寫，所以 `handle_path /API/*` 也會從 `/api/users` 移除 `/api`。匹配器記號的規則與 `handle` 相同。

```caddyfile
example.com {
    handle_path /api/* {
        reverse_proxy 127.0.0.1:3000
    }
}
```

## header

```text
Syntax:   header [<matcher>] <field> [<value> [<replacement>]]
          header [<matcher>] {
              <field> <value>                  # set
              +<field> <value>                 # append
              -<field>                         # remove
              ?<field> <value>                 # set only if absent
              <field> <search> <replacement>   # regular-expression replace
              match {
                  status  <codes...>
                  header  <field> [<value>]
              }
              defer
          }
Default:  none
Context:  site block, handle, route
```

修改回應標頭。直接寫欄位名稱會設定該標頭，加上 `+` 前綴會附加一個值，加上 `-` 前綴會移除該欄位（自 `v0.3.0-alpha.8` 起，不分大小寫的萬用字元刪除如 `-X-*` 同時適用於 `header`、`header_down`、`header_up`、FastCGI `headers_up_remove`、`handle_response` 與 HTTP/3，並保留 pseudo-headers 與 framing 欄位）。`?` 前綴只在回應還沒有該欄位時才設定值。有三個參數時，第二個是正規表示式，第三個會取代它匹配到的內容。

標頭永遠套用在完成的回應上，所以 `defer` 與 `>` 前綴會被接受，但不會改變任何事。`header` 區塊內的 `match` 區塊，會讓整個區塊依完成回應的狀態碼（`404`、`2xx`）或標頭決定是否套用。

拒絕條件：

- 同時有參數與區塊的指令會被拒絕。
- 沒有值的 `header X-Name` 會被拒絕。Caddy 會設定一個空值，但空的回應標頭幾乎總是打錯的移除操作。
- 含有 CR、LF 或 NUL 的欄位值，或不是有效記號的欄位名稱，會在載入時被拒絕（RFC 9110 §5.5）。
- `handle_response { header { … } }` 內的 `match` 區塊會被拒絕。

⚠️ 沒有 `set` 關鍵字。區塊中的 `set X-Name value` 這一行，會被解讀成對一個名為 `set` 的標頭進行正規表示式取代。

與 Caddy 的差異：單寫欄位名稱會取代回應已有的值，而 Caddy 的 `header X-Name value` 在不加 `defer` 時會在其旁新增一行欄位。nginx 也是如此——`add_header` 只把欄位加進回應，不會動到上游的——且同樣沒有通用的取代指令：在那裡取代上游欄位要寫 `proxy_hide_header` 加 `add_header`。因此上游以 `X-Name: from-upstream` 回應時，兩者都會保留該行，這裡則不會。要同時保留兩行請寫 `+X-Name`；只在回應沒有該欄位時設定，請寫 `?X-Name`。

`Strict-Transport-Security` 只會在加密的回應上送出，並依 RFC 6797 的要求從每個明文回應中移除。開啟 HSTS 的方法是寫 `header Strict-Transport-Security "max-age=…"`。

```caddyfile
example.com {
    header {
        X-Frame-Options "DENY"
        X-Content-Type-Options "nosniff"
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        -X-Powered-By
    }
}
```

## jwt

```text
Syntax:   jwt [<matcher>] {
              from_header            <field>
              jwks_url               <url>
              jwks_file              <path>
              public_key             <pem> [<kid>]
              public_key_file        <path> [<kid>]
              secret                 <HS256|HS384|HS512> <base64_secret> [<kid>]
              algorithms             <alg...>
              issuer                 <iss...>
              audience               <aud...>
              allow_any_issuer
              allow_any_audience
              clock_skew             <duration>
              jwks_refresh_interval  <duration>
              jwks_timeout           <duration>
              jwks_max_staleness     <duration>
          }
Default:  no JWT verification; from_header Authorization; clock_skew 30s;
          jwks_refresh_interval 15m; jwks_timeout 5s; jwks_max_staleness 24h
Context:  site block, handle, route
```

在處理行程內驗證 HTTP/1.1、HTTP/2 與 HTTP/3 請求攜帶的 JSON Web Token（JWT），並在後續處理器執行前，對未經驗證或無效的請求直接回應 `401 Unauthorized` 與 `WWW-Authenticate` 質詢。與 `forward_auth` 不同，簽章與聲明檢查使用載入時讀取或背景輪詢的金鑰，不在請求路徑上發起任何網路呼叫。

當 `from_header` 為 `Authorization` 時，請求必須採用 `Bearer` 驗證配置。若 `from_header` 指定其他標頭名稱，前導的 `Bearer` 前綴（若存在）會被剝除，直接寫在標頭中的權杖字串同樣會被接受。

驗證成功後，純量與純量陣列聲明會透過 `{http.auth.claims.<name>}` 佔位符公開給後續指令與匹配器使用，包括 `header`、`request_header`、`reverse_proxy`、`respond` 與 `@vars {http.auth.claims.<name>}`。巢狀 JSON 物件會以 `.` 攤平至多四層、最多 128 筆項目，且原本即包含點號的鍵名優先於巢狀路徑。當 `{http.auth.user.id}` 未被其他認證方式設定時會回退讀取 `sub` 聲明，`php_fastcgi` 亦會將該值寫入 `REMOTE_USER`。

遠端 `jwks_url` 快照由帶有正向抖動（jitter）的有界背景任務定期抓取。一旦已有有效快照且身分驗證伺服器之後回傳錯誤或逾時，先前已驗證的金鑰組會繼續服務至多 `jwks_max_staleness`，超過該期限後會採失敗關閉策略並回應 `401 Unauthorized`。

拒絕條件：

- 缺少設定區塊、空區塊，以及 `jwt` 後方的多餘位置參數都會被拒絕。
- 每個 `jwt` 區塊必須設定 `jwks_url` 或靜態金鑰（`jwks_file`、`public_key`、`public_key_file` 或 `secret`），不得兩者皆無，亦不得混用。
- 支援的 JWA 演算法為 `HS256`、`HS384`、`HS512`、`RS256`、`RS384`、`RS512`、`PS256`、`PS384`、`PS512`、`ES256`、`ES384` 與 `EdDSA`。系統一律拒絕 `none`，宣告非允許演算法的權杖會在任何金鑰查詢前遭到拒收；對稱式（`HS*`）與非對稱式演算法不可混用於同一份允許清單，對稱演算法亦不可搭配 `jwks_url`。
- 非回環主機的 `jwks_url` 必須使用 `https://`，禁止 `#` 片段與內嵌認證資訊，且 `jwks_max_staleness` 必須大於 `jwks_refresh_interval`。
- `clock_skew` 上限為 `5m`。缺少 `exp` 聲明的權杖一律遭拒絕。自 `v0.3.0-alpha.7` 起，除非明確設定 `allow_any_issuer` 或 `allow_any_audience`，否則必須設定 `issuer` 與 `audience`。自 `v0.3.0-alpha.8` 起，單一未命名的靜態簽章器會接受攜帶 `kid` 標頭提示的權杖。
- `public_key` 與 `public_key_file` 只接受公開金鑰 PEM 區塊（`PUBLIC KEY`、`RSA PUBLIC KEY` 或 X.509 `CERTIFICATE`），私鑰會在載入時拒絕。
- 為避免權杖外洩於 URL 或日誌並防止繞過 CSRF 防護，系統拒絕 `from_cookies` 與 `from_query`；Cookie 式登入入口應維持使用 `forward_auth`。沿用 `github.com/ggicci/caddy-jwt` 的舊選項名稱（`sign_key`、`sign_alg`、`jwk_url`、`issuer_whitelist` 與 `audience_whitelist`）時，錯誤訊息會直接說明對應的 Pingclair 寫法。

```caddyfile
api.example.com {
    header X-Tenant {http.auth.claims.tenant}

    jwt {
        from_header Authorization
        jwks_url https://id.example.com/.well-known/jwks.json
        algorithms RS256 ES256 EdDSA
        issuer https://id.example.com/
        audience my-api
    }

    @admin vars {http.auth.claims.role} admin
    handle @admin {
        reverse_proxy 127.0.0.1:3000 {
            header_up X-User {http.auth.claims.sub}
        }
    }
    handle {
        respond "Forbidden" 403
    }
}
```

## limits

```text
Syntax:   limits {
              header_timeout          <duration>
              body_timeout            <duration>
              idle_timeout            <duration>
              request_timeout         <duration>
              max_headers             <count>
              max_header_bytes        <bytes>
              max_connections         <count>
              upload_bytes_per_sec    <bytes>
              download_bytes_per_sec  <bytes>
              long_connections {
                  idle_timeout     <duration|off>
                  request_timeout  <duration|off>
              }
          }
Default:  header_timeout 60s; a body may pause 60s between reads
Context:  site block
```

設定網站連線與請求的資源上限。`limits` 是 Pingclair 自己的指令，Caddy 沒有對應的指令。

- `header_timeout` 限制整個請求標頭的時間：從連線被接受（或前一個 keepalive 請求結束）起，到標頭最後一個位元組為止。預設為 60 秒。因此，閒置的 HTTP/1 keepalive 連線在 60 秒內沒有請求就會被關閉，而標頭在這段時間後仍不完整的 HTTP/3 請求串流會以 `H3_REQUEST_INCOMPLETE` 重設。
- `body_timeout` 是請求本文兩次讀取之間允許的最長停頓。沒有設定時，停頓上限是 60 秒。停止傳送的用戶端會得到 `408`；經由 `reverse_proxy` 的 HTTP/2 上傳則改為重設串流。WebSocket 與立即刷新的路由只採用明確設定的值。
- `long_connections` 為 WebSocket 與串流路由覆寫 `idle_timeout` 與 `request_timeout`；`off` 會移除期限。

**0.2.0 變更**：兩個 60 秒的預設值都是新的。刻意長時間不傳資料的用戶端，例如 gRPC 用戶端串流，需要明確設定 `body_timeout`，或在其路由上設定 `flush_interval -1`。

```caddyfile
example.com {
    limits {
        header_timeout 30s
        body_timeout 2m
    }
    reverse_proxy 127.0.0.1:3000
}
```

## layer4

```text
Syntax:   layer4 {
              [tcp/|udp/]<address> {
                  <listener-option> <value>
                  @name <matcher> ...
                  route [@name ...] {
                      proxy [<address>] [{
                          upstream <address> [weight <n>] [max_connections <n>]
                          lb_policy round_robin|least_conn|ip_hash|random
                          health_check {
                              interval <duration>
                              timeout <duration>
                              rise <count>
                              fall <count>
                              http_path <path>
                              http_host <host>
                              http_status <code>
                              http_body <substr>
                              terminate_on_unhealthy
                          }
                          proxy_protocol v1|v2
                          proxy_bind transparent
                      }]
                  }
              }
          }
Default:  disabled
Context:  global options
```

啟動原始 TCP 監聽器，轉送 TLS 或其他位元組串流而不終止它們。帶有 caddy-l4 `udp/` 前綴的位址
則啟動 UDP 監聽器，改為轉送資料包（**v0.3.0-alpha.8** 之後的 `main`）。這是
**v0.3.0-alpha.1** 首次提供的有限 Layer 4 支援。區塊沿用 Caddy 形式的
`layer4` 結構；限制與轉送使用 nginx stream 語意。

每個監聽器區塊指定一個位址。路由可指定零或多組匹配器，且只有一個 `proxy`
處理常式。路由依宣告順序評估；空匹配器清單沒有條件。同一組匹配器內的條件以 AND
組合，同一路由的多組匹配器以 OR 組合。

支援的匹配器：

| 匹配器 | 形式 |
| --- | --- |
| TLS 存在 | `@name tls` |
| TLS SNI 與 ALPN | `@name tls sni <name> ... alpn <id> ...` 或 `tls { … }` 區塊 |
| 來源位址 | `@name remote_ip <address-or-cidr> ...` |

監聽器選項：

| 選項 | 預設值 | 行為 |
| --- | --- | --- |
| `max_connections` | `1024` | 此監聽器的並行工作階段，範圍 1 至 4096；另受行程上限 4096 限制。 |
| `max_connections_per_ip` | 停用 | TCP 監聽器上每個正規化用戶端 IP 的並行工作階段上限（`1` 至 `4096`，不得超過 `max_connections`；`v0.3.0-alpha.8` 之後的 `main`）。未啟用入站 `proxy_protocol` 時，於建立工作階段前拒絕並遞增 `l4_admission_rejections_total`（不記錄 `connection_limit`）；啟用入站 `proxy_protocol` 時，於標頭解析後記錄結果 `connection_limit`（狀態碼 `429`），不遞增 `l4_admission_rejections_total`。 |
| `preread_timeout` | `30s` | 分類連線的最長時間，逾時後關閉。 |
| `preread_buffer_size` | `16k` | 保留的 ClientHello 位元組上限。 |
| `proxy_connect_timeout` | `60s` | 連接上游的總時間。 |
| `proxy_timeout` | `600s` | 讀寫之間允許的最長閒置時間。 |
| `proxy_buffer_size` | `16k` | 每個轉送方向的緩衝容量。 |
| `proxy_half_close` | `off` | 設為 `on` 時，兩個方向可獨立傳播 EOF。 |
| `proxy_upload_rate` | 停用 | TCP 監聽器用戶端往上游的位元組速率上限（位元組／秒，選用二進位 `k`／`m`／`g`；`v0.3.0-alpha.8` 之後的 `main`）。 |
| `proxy_download_rate` | 停用 | TCP 監聽器上游往用戶端的位元組速率上限（位元組／秒，選用二進位 `k`／`m`／`g`；`v0.3.0-alpha.8` 之後的 `main`）。 |
| `proxy_protocol` | 停用 | 在 TCP 監聽器啟用入站 HAProxy PROXY protocol v1/v2 解析（`v0.3.0-alpha.8`）。接受 `allow`、`timeout`（預設 `5s`）與 `fallback_policy require`。 |
| `trusted_proxies` | 無 | 入站 `proxy_protocol` 的受信任對端範圍：`[static] <ip\|cidr\|private_ranges>...` 或 `cloudflare [{ interval <d>; timeout <d> }]`（`v0.3.0-alpha.8`）。Layer 4 不會繼承 HTTP `global.trusted_proxies`。 |
| `log` | 停用 | 一個未命名的工作階段存取記錄器。 |

時間使用 nginx stream 語法，單獨整數代表秒數。緩衝大小使用二進位的 `k` 與
`m` 單位；位元組速率另支援二進位的 `g`。

`proxy` 接受一個靜態 host 與 port（寫在位置參數或 `upstream`）、由靜態
`upstream <addr> [weight <n>] [max_connections <n>]`（或區塊形式）組成並搭配
`lb_policy`（`round_robin`、`least_conn`、`ip_hash` 或 `random`）與選用主動
`health_check` 的多上游集區（`v0.3.0-alpha.8` 之後的 `main`），或一個 `dynamic a`
來源。此外支援選用的 `proxy_protocol v1|v2` 在重播預讀用戶端位元組前送出
HAProxy PROXY v1／v2 標頭（代理產生的標頭不計入 `l4_bytes_total` 與
`upstream_bytes_sent`），以及在 Linux TCP 監聽器上使用 `proxy_bind transparent`
（`IP_TRANSPARENT`／`IPV6_TRANSPARENT`、IPv4 上的 `IP_BIND_ADDRESS_NO_PORT`、
`CAP_NET_ADMIN`／`CAP_NET_RAW` 與策略路由；`v0.3.0-alpha.8` 之後的 `main`）。
集區故障轉移僅限連線階段。動態來源接受 `name`、`port`、`resolvers`、`versions`、
`valid`、`stale` 與 `allow_ip`。靜態主機名稱在載入或重新載入時解析；`dynamic a`
會在背景重新整理 DNS。`tls sni`、靜態 `proxy` 主機名稱與 `dynamic a` 的
`name` 會將有效的 Unicode IDN 在載入時正規化為小寫 ASCII A-label（`xn--...`），
同時仍拒絕萬用字元、正規表示式與格式錯誤的 IDNA 標籤。

無效位址、未知的 `proxy_protocol` 值、缺少或重複的來源、重複選項、未定義匹配器、
格式錯誤的時間或大小、同一區塊內多個監聽位址，以及不支援的 caddy-l4 處理常式或
proxy 選項，都會被拒絕。

UDP 監聽器（`udp/:5353 { … }`）只依 `remote_ip` 路由，上游必須是 `proxy udp/<host>:<port>`，
並以 `max_connections` 作為同時工作階段上限、`proxy_timeout` 作為每個用戶端的閒置逾時、
`proxy_buffer_size` 作為資料包大小上限（最大 65507 位元組）。UDP 監聽器共用另一個獨立的全程序 4096 個工作階段上限，Pingclairfile 與 JSON 中其 `proxy_timeout` 預設為 `30s`。
在 UDP 監聽器上，無論 Pingclairfile 或 JSON，驗證都會拒絕 `tls` 匹配器、`preread_timeout`、
`preread_buffer_size`、`proxy_connect_timeout`、`proxy_half_close`、
`proxy_upload_rate`、`proxy_download_rate`、`max_connections_per_ip`、
`proxy_protocol`、`trusted_proxies`、`proxy_bind transparent`、`dynamic a`、
多上游集區、`lb_policy` 與 `health_check`（`validate_udp_options` 與
`PreparedUdp::prepare`）。見[轉送 UDP 資料包](/zh-TW/guides/layer4/#-轉送-udp-資料包)。

邊界：不支援 TLS 終止或萬用字元 SNI 比對。UDP 轉送、`proxy_bind transparent`、搭配
`lb_policy` 的多上游集區、主動 `health_check`、`proxy_upload_rate`、
`proxy_download_rate` 與 `max_connections_per_ip` 位於 `v0.3.0-alpha.8` 之後的
`main`。這不是完整的 caddy-l4 語法相容性。

```caddyfile
{
    layer4 {
        :8443 {
            preread_timeout 10s
            proxy_timeout 10m

            @app tls sni app.example.com
            route @app {
                proxy 127.0.0.1:9443
            }

            route {
                proxy 127.0.0.1:9444
            }
        }
    }
}
```

動態 DNS、記錄、指標、驗證與重新載入行為見[使用 Layer 4 路由 TCP](/zh-TW/guides/layer4/)。

## listen

```text
Syntax:   listen [http://|https://]<address> [proxy_protocol]
Default:  the listeners named by the site address
Context:  site block
```

為網站加上一個監聽器。`listen` 是 Pingclair 自己的指令，讀法與 nginx 的同名指令相同：`listen 127.0.0.1:8080` 與 `listen [::1]:8080` 綁定該位址；`listen :8080`、`listen 8080` 與 `listen *:8080` 綁定所有介面；沒有連接埠的位址使用 HTTP 連接埠，加上 `https://` 時則使用 HTTPS 連接埠。`proxy_protocol` 要求該監聽器收到 PROXY protocol 標頭。`listen` 指定了位址的網站不會繼承 `default_bind`。

拒絕條件：主機名稱（`listen` 只綁定、從不解析名稱）、沒有方括號的 IPv6 位址、不是 0 到 65535 的連接埠、未知的旗標，以及與網站 `bind` 不一致的位址。

**0.2.0 變更**：`listen` 會保留它寫出的位址。先前的版本只保留連接埠，所以 `listen 127.0.0.1:8080` 會監聽所有介面。要繼續監聽所有介面，請寫 `listen :<port>`。

```caddyfile
http://:8080 {
    listen 127.0.0.1:9090
    respond "two listeners"
}
```

## log

```text
Syntax:   log [<name>] [{ <options> }]
Default:  no access log
Context:  site block; global options
```

寫入存取日誌。網站層級的幾種寫法意義各不相同：

- `log` 為網站開啟預設的存取日誌，輸出到標準輸出。
- `log { … }` 設定網站的存取日誌。
- `log <name> { … }` 為網站加上一個具名的日誌記錄器，有自己的輸出。
- `log <name>` 把網站的紀錄送到在全域選項中以 `log <name> { … }` 宣告的同名通道。

在全域選項區塊中，沒有名稱的 `log { … }` 改為設定伺服器自己的程序日誌：`output file <path>`、`output stdout`、`output stderr`、`format json|text` 與 `level`。檔案輸出端不存在時會以 `0600` 權限建立。`RUST_LOG` 仍然優先於設定的 `level`，啟動橫幅則留在標準輸出。

JSON 記錄的形狀是本伺服器自己的，不是 Caddy 的外層信封，因此針對 Caddy 部署寫的管線會讀到不同的鍵。兩者的對照如下：

| Caddy | 這裡 | 說明 |
| --- | --- | --- |
| `ts` | `ts` | 值與形狀相同：請求開始時的 Unix 秒數，含小數 |
| `.request.uri` | `.path` | 同一個值，提升到最上層 |
| `.request.method` | `.method` | 提升到最上層 |
| `.request.host` | `.host` | 提升到最上層 |
| `.request.proto` | `.protocol` | 改名 |
| `.request.client_ip` | `.client_ip` | 提升到最上層；由 trusted-proxy 政策決定 |
| `.request.headers` | `.request_headers` | 提升到最上層；欄位名轉為小寫 |
| `.resp_headers` | `.response_headers` | 改名 |
| `.size` | `.bytes` | 同一個量：回應主體位元組數 |
| `.duration` | `.duration_ms` | 這裡是**毫秒**，單位寫在名稱裡，且低於 1 毫秒的請求保留小數 |
| `.status` | `.status` | 兩邊唯一原本就同名的鍵 |
| — | `.ttfb_ms` | 首字節時間（毫秒）；Caddy 沒有對應欄位 |
| `.bytes_read` | — | 不記錄請求主體位元組數 |
| `.level`、`.logger`、`.msg` | — | Caddy 的日誌信封；這裡記錄本身就是整個物件 |

存取日誌是監聽器的屬性，與 Caddy 相同：任一網站的 `log` 會為該監聽器服務的每個請求開啟紀錄，而所有網站都沒寫 `log` 的監聽器一行都不寫。`Host` 未匹配任何網站、或在路由前就被拒絕的請求，會寫進程序日誌，也就是預設存取記錄器的位置。

區塊選項包括 `output`（`stdout`、`stderr` 或 `file <path>`）、`format`（`json`、`console`、`transform <template> [{ time_format <format>; time_local }]` 或 `filter { wrap transform <template> ... }`）、`level`、`hostnames` 選擇器、`include` 與 `exclude` 過濾器、`sampling`，以及檔案輪替（`roll_size`、`roll_keep`、`roll_keep_for`、`mode`、`dir_mode` 與其他 `roll_*` 選項）。每筆 JSON 存取紀錄都帶有 `ts` 欄位：請求開始時距 Unix 紀元的秒數。

`format transform` 會在設定載入時一次預先編譯模板，不會在每次請求時動態求值表達式。預設名稱 `COMMON_LOG`／`{common_log}` 與 `COMBINED_LOG`／`{combined_log}` 會展開為 Apache Common 與 Combined Log Format；欄位佔位符支援 `{request>method}`、`{request>uri}`、`{request>proto}`、`{request>client_ip}`、`{request>host}`、`{request>headers><Name>[>0]}`、`{resp_headers><Name>[>0]}`、`{status}`、`{bytes}`／`{size}`、`{duration}`、`{duration_ms}`、`{ts}`、`{request_id}` 與 `{extra.<key>}`。敏感標頭、URL 查詢密鑰與 `Referer` 查詢密鑰維持遮罩為 `REDACTED`，控制字元與引號也會轉義以防止日誌注入。可用的 `time_format` 值包含 `unix_seconds_float`、`unix_seconds`、`unix_milli`、`unix_nano`、`wall`、`wall_milli`、`common_log`、`iso8601` 與 `rfc3339`。自 `v0.3.0-alpha.8` 起，`format filter` 會強制執行標頭刪除並驗證過濾路徑，而 `format transform` 支援字面 JSON 大括號與 `>0` 標頭後綴。

拒絕條件：全域通道不能使用 `hostnames`，因為它不屬於任何網站。宣告兩次的通道會被拒絕。沒有名稱的全域程序日誌不接受 `format transform`，包含空佔位符、未知欄位或語法錯誤的模板也會被拒絕。

紀錄在寫入前會先批次累積。跟不上的輸出端會丟棄紀錄，並在 `pingclair_access_log_dropped_total` 中計數。

```caddyfile
example.com {
    log {
        output file /var/log/pingclair/access.log
        format transform "{common_log}"
    }
}
```

## maxmind_geolocation

```text
Syntax:   maxmind_geolocation {
              db_path         <path>
              allow_countries <code...>
              deny_countries  <code...>
              allow_asn       <asn...>
              deny_asn        <asn...>
          }
Default:  disabled
Context:  named matcher block (@name)
```

依照管理者提供的 MaxMind DB（`.mmdb`）檔案，依國家代碼或數字型自治系統編號（ASN）比對請求，語法與布林極性對齊 `porech/caddy-maxmind-geolocation`。查詢使用套用 `trusted_proxies` 後解析出的 `client_ip`，並會將 IPv4-mapped IPv6 位址正規化後同時涵蓋 IPv4 與 IPv6 流量。

極性採上游允許清單語意：規則允許該用戶端時 `allow_*` 與 `deny_*` 回傳 `true`，`deny_*` 優先於 `allow_*`，缺失或空白的國家紀錄對映為 `UNK`，缺失的 ASN 紀錄對映為 `0`。若要搭配 `respond 403` 等阻擋動作，請外包 `not { maxmind_geolocation … }`。ASN 清單同時接受純數字（`64496`）與不分大小寫的 `AS` 前綴（`AS64496`）。

Pingclair 依標準 MMDB 欄位路徑解碼，不檢查檔名或廠商中繼資料：國家讀取 `country.iso_code`、`country_code` 或兩字母純文字 `country`，ASN 讀取 `autonomous_system_number` 或 `asn`（`AS...`）。MaxMind GeoLite2、IP2Location LITE、IPinfo（Lite、Core、Plus 與 `country_asn`）、DB-IP 及自訂 `.mmdb` 檔案皆可使用相同設定載入。Pingclair 本身不隨附也不會自動下載任何資料庫；若採用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 授權的 IP2Location LITE 檔案，請依授權要求保留署名（*"Pingclair uses the IP2Location LITE database for IP geolocation. https://www.ip2location.com"* 與 *"Pingclair uses the IP2Location ASN LITE database for autonomous system lookup. https://www.ip2location.com"*）。

設定檔載入、`validate`、重載與 Admin `/load` 期間會檢查並將 `db_path` 緩衝至記憶體（一般檔案上限 512 MiB，不使用 `mmap`），並在多監聽器與資料庫未變動的重載之間共用，使請求路徑不進行磁碟 I/O。此版本不監看磁碟檔案異動，替換 `.mmdb` 後需重新載入或重啟程序才會切換。

拒絕條件：缺少 `db_path`、規則清單全空、無效國家代碼（非兩位 ASCII 字母或 `UNK`）、非數字 ASN（例如 `AS-EXAMPLE`）、遺失／空白／損毀的 `.mmdb`（錯誤會標出 `db_path`）、結構不相容（例如以僅含國家資料的檔案搭配 ASN 規則），以及不支援的子指令（`allow_subdivisions`、`deny_subdivisions`、`allow_metro_codes`、`deny_metro_codes`、`allow_cities`、`deny_cities`）。若要使用城市、行政區、座標或 `{geoip2.*}` 佔位符，請改用全域 [`geoip2`](#geoip2) 搭配網站層級 [`geoip2_vars`](#geoip2_vars)。

```caddyfile
example.com {
    @country_denied {
        not {
            maxmind_geolocation {
                db_path "/var/lib/GeoIP/GeoLite2-Country.mmdb"
                deny_countries KP RU
            }
        }
    }

    @allowed_asn {
        maxmind_geolocation {
            db_path "/var/lib/GeoIP/GeoLite2-ASN.mmdb"
            allow_asn 64496 AS64512
        }
    }

    respond @country_denied 403
    reverse_proxy @allowed_asn 127.0.0.1:8080
    respond 403
}
```

同時包含國家與 ASN 欄位的合併 `.mmdb` 檔案（例如 `ipinfo_lite.mmdb`）可在同一個 `maxmind_geolocation` 區塊內混用國家與 ASN 規則。

## metrics

```text
Syntax:   metrics [<matcher>] [{ disable_openmetrics }]
Default:  no metrics route
Context:  site block, handle, route
```

從網站路由提供 Prometheus 抓取端點，讓抓取程式不必存取 Admin API 就能讀取數據。這條路由和它所在的網站一樣開放；在公開網站上，請在它前面加上匹配器或 `basic_auth`。

只有在收集開啟時，這條路由才會提供數據，而收集由全域 `metrics` 選項控制（見[全域選項](#global-options)）。收集關閉時，它會以空的本文回應 `200`。

輸出格式是 Prometheus 文字（`text/plain; version=0.0.4; charset=utf-8`），且不隨用戶端的 `Accept` 標頭改變：這個建置不協商 OpenMetrics，因此 `disable_openmetrics` 會被接受，並描述已經生效的行為，而不是關掉某個功能。要求 OpenMetrics 的抓取程式會收到 Prometheus 文字，這類抓取程式都能讀取。

```caddyfile
{
    metrics
}

http://:9180 {
    bind 127.0.0.1
    metrics /metrics
}
```

## php_fastcgi

```text
Syntax:   php_fastcgi [<matcher>] <upstream...> {
              root                  <path>
              split                 <suffix...>
              index                 <filename|off>
              try_files             <candidates...>
              env                   <name> <value>
              resolve_root_symlink
              dial_timeout          <duration>
              read_timeout          <duration>
              write_timeout         <duration>
              capture_stderr
          }
Default:  disabled; split .php; index index.php
Context:  site block, handle, route
```

將檔案匹配與重寫展開為 FastCGI 代理，上游可為 PHP-FPM。也接受已支援的反向代理選項。請求本文緩衝政策會到達 FastCGI 傳輸層；腳本路徑保留非 UTF-8 檔名字元的原始位元組，多行 Cookie 會合併。HEAD 不傳本文，下載速率限制會生效；參數超過 FastCGI record 容量回應 `431`，截斷或格式錯誤的本文會中止回應。自 `v0.3.0-alpha.8` 起，`split` 值在 Pingclairfile 編譯與 JSON `validate_config` 共用嚴格驗證規則。

沒有宣告本文長度的請求——chunked 上傳，或沒有本文的 `POST`——會在這裡讀取並量測長度，上限為路由的 `request_buffers`；路由未設定時，則以本伺服器的緩衝上限為準。超過上限的無長度本文會得到 `413`。

```caddyfile
http://:8080 {
    root * /srv/php
    php_fastcgi 127.0.0.1:9000 {
        read_timeout 30s
        write_timeout 30s
    }
    file_server
}
```

## replace

```text
Syntax:   replace [<matcher>] [stream] [re] <search> <replacement> [{
              max_size    <size>
              compressed  <before_encode|skip|refuse>
              match {
                  status <code...>
                  header <field> [<value>]
              }
          }]
          replace [<matcher>] [stream] {
              <search> <replacement>
              literal <search> <replacement>
              re <search> <replacement>
              stream
              max_size <size>
              compressed <before_encode|skip|refuse>
              match { ... }
          }
Default:  disabled; unbounded stream; compressed before_encode
Context:  site block, handle, route
```

對 HTTP/1.1、HTTP/2 與 HTTP/3 的未壓縮回應本文執行串流搜尋與替換。規則會依撰寫順序逐一執行，每條規則僅保留有界尾端視窗（字面搜尋為 `pattern_len - 1` 位元組，正規表示式規則每條上限 4 KiB），因此跨 chunk 邊界的比對可直接改寫，不會把整份回應暫存進記憶體。

`replace` 會在 `encode` 壓縮協商之後、壓縮編碼之前執行，讓改寫永遠作用在明文位元組上，再由 `encode` 壓縮輸出串流。因為 Pingclair 預設即以串流處理所有 `replace` 規則，來自 Caddy `replace-response` 外掛的 `stream` 旗標會被相容接受。

- `max_size` 限制單一回應最多處理多少位元組；超過上限後會停止替換、記錄一次警告，並將後續本文原樣直通。
- `compressed` 控制上游已帶有非 `identity` `Content-Encoding` 標頭的回應：`before_encode`（或 `skip`，預設）會跳過替換並原樣直通，`refuse` 則以 `502` 拒絕。
- 當靜態 `file_server` 路由啟用 `replace` 時，伺服器會讀取未壓縮版本以利明文改寫，並在改寫後重新套用 `encode` 壓縮。
- 等長字面替換會保留 `Content-Length`；可能改變長度的替換會移除 `Content-Length`、在 HTTP/1.1 加上 `Transfer-Encoding: chunked`、將強 `ETag` 轉為弱標籤並移除摘要標頭。
- Server-Sent Events（`text/event-stream`）在正規表示式規則不會跨越多行事件分隔符（`\n\n` 或 `\r\n\r\n`）時，會於每個完整事件抵達後立即沖出。

拒絕條件：

- 空的搜尋樣式、無效正規表示式、重複的 `max_size` / `compressed` / `match` 子指令、`max_size 0`，以及超過 64 KiB 的字面搜尋樣式都會在載入時被拒絕。
- 使用全域 `order` 把 `replace` 排在 `encode` 之前會在載入時被拒絕。

```caddyfile
example.com {
    encode gzip
    replace {
        re "http://internal\.example" "https://cdn.example"
        "old-token" "new-token"
        max_size 10MiB
    }
    reverse_proxy 127.0.0.1:3000
}
```

## replace_status

```text
Syntax:   replace_status [<matcher>] [re] <search> <code> [{
              max_size    <size>
              compressed  <before_encode|skip|refuse>
              match {
                  status <code...>
                  header <field> [<value>]
              }
          }]
Default:  disabled; max_size 64KiB; compressed before_encode
Context:  site block, handle, route
```

在把回應標頭送給用戶端之前，先暫扣標頭並掃描最多 `max_size` 位元組的未壓縮回應本文前綴。一旦 `search` 在上限內比對成功（字面比對或搭配 `re` 的正規表示式），伺服器會將回應狀態碼改為 `code`（`200..=599`），隨即送出新標頭、已暫存的前綴與後續串流本文；若超過 `max_size` 仍未比對成功，則立即放行原狀態碼與前綴，後續本文直接串流不再掃描。

- 回應快取命中與 `text/event-stream` 串流會略過此掃描，避免事件串流因等待前綴而延遲。
- `compressed` 與 `replace` 共用相同的 `before_encode` / `skip` 與 `refuse`（`502`）規則。

拒絕條件：

- 不在 `200..=599` 的狀態碼、空樣式、無效正規表示式、超出 `1B..=8MiB` 的 `max_size`，以及把 `replace_status` 排在 `encode` 之前的 `order` 設定都會在載入時被拒絕。

```caddyfile
example.com {
    replace_status "FATAL_ERROR" 500 {
        max_size 64KiB
        match {
            status 200
        }
    }
    reverse_proxy 127.0.0.1:3000
}
```

## request_body

```text
Syntax:   request_body [<matcher>] {
              max_size       <size>
              read_timeout   <duration>
              write_timeout  <duration>
              set            <body>
          }
Default:  no size limit
Context:  site block, handle, route
```

限制或取代請求本文。

- `max_size` 以 `413` 拒絕更大的本文，不論長度是事先宣告的，還是串流中途超過上限。大小依 SI/IEC 區分：`10MB` 是 10,000,000 位元組，`10MiB` 是 10,485,760 位元組。
- `read_timeout` 與 `write_timeout` 限制這條路由讀取本文與寫出回應的時間。停滯的上傳會得到 `408`。
- `set` 以展開預留位置後的文字取代本文。用戶端自己傳來的位元組會在抵達時丟棄，而不是暫存起來。

網站層級、沒有匹配器的 `request_body` 適用於網站中的每個請求，包括在 `handle` 區塊內回應的請求。`handle` 內的 `request_body` 會為該路由覆寫它。

**0.2.0 變更**：除非有設定，否則請求本文沒有大小上限。先前的版本預設會拒絕超過 1 MiB 的代理本文。

```caddyfile
example.com {
    request_body {
        max_size 10MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

## reverse_proxy

```text
Syntax:   reverse_proxy [<matcher>] <upstream> [<upstream> ...]
          reverse_proxy [<matcher>] [<upstream> ...] { ... }
Default:  none
Context:  site block, handle, route
```

把請求轉送到一個或多個上游。`lb_policy` 決定請求如何分配給它們；預設為 `random`，也就是 Caddy 的預設值。`lb_policy first` 會把每個請求都送到第一個可用的上游。

以主機名稱指定的上游，會依全域 `dns_refresh` 設定的間隔重新解析，所以換了位址重新啟動的後端不需要重新載入就能跟上。解析失敗時，先前的位址會繼續留在輪替中。

`header_up` 與 `header_down` 分別在前往上游的請求、以及回程的回應上編輯標頭。兩者與 `header` 指令一樣有四種寫法，意義相同：`X-Name value` 設定、`+X-Name value` 附加、`-X-Name` 移除、`?X-Name value` 僅在欄位不存在時設定，`>X-Name find replacement` 以正規表示式改寫既有值。值可以是模板，因此 `header_up X-Real-IP {client_ip}` 會轉送經 trusted-proxy 政策解析後的位址。

上游自己的 `Server` 欄位行會原樣到達用戶端：Caddy 在處理鏈之前先設定自己的 `Server`，接著代理把上游標頭複製上去而覆蓋它，本伺服器遵循同一規則，只對自己產生的回應加上 `Server: Pingclair`。`Via` 是附加而非取代，並在回應原本經過的鏈之後標示這個中間節點（`1.1 Pingclair`）。回應也會帶著伺服器為每個請求產生的 `X-Request-Id`。

主動健康檢查會在請求之外探測每個上游。失敗的上游會在使用者請求到達之前離開輪替，並在達到設定的成功探測次數後重新加入。`backup` 上游只有在所有主要上游都無法使用時才會被使用。權重為 `0` 的上游會被排空：它不會收到任何請求。

逾時設定寫在 `transport http` 區塊中：`connect_timeout`（Caddy 的 `dial_timeout`）、`first_byte_timeout`（Caddy 的 `response_header_timeout`）、`read_timeout` 與 `write_timeout`。在同一個 `transport http` 區塊內，`proxy_protocol v1|v2` 會在每次建立上游 TCP 連線之後、進入 TLS 交握與任何 HTTP 資料之前送出 HAProxy PROXY 協定標頭，並以接受連線的下游客戶端與監聽器位址作為來源與目的欄位。啟用 `proxy_protocol` 時會停用上游連線池複用，確保後續請求不會沿用前一個客戶端的連線身分。`lb_try_duration` 限制請求抵達後多久之內還能開始新的嘗試；它不會切斷已在進行中的回應。

上游的 `103 Early Hints` 會在最終回應之前送達 HTTP/1.1 用戶端。在 `v0.3.0-alpha.8`，HTTP/2 路徑會由代理程式庫（`pingora-core 0.9.0`）丟棄過渡回應；在 `v0.3.0-alpha.8` 之後的 `main`，內建修補的 `pingora-core` 會轉送 HTTP/2 `1xx` 回應（忽略 `101` 與遲到的 `1xx`，並移除連線專屬標頭）。HTTP/3 路徑依設計略過。在 `v0.3.0-alpha.8` 之後的 `main`，HTTP/1 `Content-Length` 代理本文也會在每個區塊寫入後立即排空並保留 `Content-Length`，且未宣告的 HTTP/1 分塊請求 trailers 會以 fail-closed 方式回應 `501` 並關閉連線。

Pingclair 自己產生的 `502` 或 `504` 會帶有 `Proxy-Status: pingclair; error=…`，因此可以與後端送出的回應區分。一旦上游可能已經看到請求，自動重試只會重複冪等的方法。

拒絕條件：

- 未知的選項會以完整名稱被拒絕，例如 `Unknown directive 'reverse_proxy: dial_timeout'`。
- 大於 100 的權重會被拒絕，所有主要上游權重都是 0 的上游池也會被拒絕。
- 在這個建置中沒有對應實作的 `transport http` 選項（`read_buffer`、`write_buffer`、`max_conns_per_host`、`keepalive_interval`，以及其他 Caddy 從 Go HTTP 用戶端沿用的選項）會被指名拒絕。
- `transport http { proxy_protocol … }` 僅接受單一引數 `v1` 或 `v2`，不接受區塊與重複宣告；將 `proxy_protocol` 直接寫在 `reverse_proxy` 頂層同樣會被拒絕。

**0.2.0 變更**：

- 預設的 `lb_policy` 是 `random`；要保留先前的輪流分配，請寫 `lb_policy round_robin`。
- `lb_try_duration` 不再切斷慢速回應或長時間的事件串流。請改用 `first_byte_timeout` 或 `read_timeout` 限制慢速後端。
- 在 `trusted_proxies` 後方，`{remote_host}` 是連線的對端，`{client_ip}` 才是用戶端。`header_up X-Real-IP {client_ip}` 會轉送用戶端位址。

```caddyfile
:80 :8080 {
    reverse_proxy {
        lb_policy least_conn
        to 10.0.0.1:8080 {
            weight 3
        }
        to 10.0.0.2:8080
        to 10.0.0.3:8080 {
            backup
        }
        health_check {
            path /health
            interval 5s
            timeout 2s
            status 200 204
            consecutive_failure 3
            consecutive_success 2
        }
    }
}
```

[反向代理指南](/zh-TW/guides/reverse-proxy/)會逐一說明每個選項。

`request_buffers <size|unlimited>` 與 `response_buffers <size|unlimited>` 在轉送前先緩衝，達上限後串流傳送其餘資料；`unlimited` 在此仍有 8 MiB 的記憶體上限。使用 SI／IEC 單位，`1MB` 與 `1MiB` 不同。FastCGI 會套用請求緩衝政策；未宣告 `Content-Length` 的 FastCGI 請求（分塊上傳，或 HTTP/2、HTTP/3 的內容）必須先讀取才能量出長度，因此對這種請求而言上限是硬限制：超過上限會回應 `413`，不會以 PHP-FPM 讀成空內容的形式轉送。`flush_interval -1` 立即排出回應，不納入回應快取。

## root

```text
Syntax:   root [<matcher>] <path>
Default:  none
Context:  site block, handle_errors
```

設定網站根目錄：`file_server`、`try_files` 與其他處理檔案的指令解析路徑時所依據的目錄。`file_server` 可以有自己的根目錄，但在這裡設定，可以讓所有指令都指向同一個位置。在 `handle_errors` 內，`root` 設定錯誤路由自己的根目錄。

```caddyfile
example.com {
    root * /srv/public
    file_server
}
```

拒絕條件：一般 `handle` 或 `route` 內的 `root` 不受支援；帶路徑或具名匹配器的 root 也會被拒絕。網站或錯誤路由請使用 `root * <path>`。

## route

```text
Syntax:   route [<matcher>] {
              <directives...>
          }
Default:  none
Context:  site block, handle, route
```

依撰寫順序執行區塊內的指令，而不是依指令順序。當較窄的指令必須在指令順序排在前面的較寬指令之前執行時，就使用它。匹配器記號的規則與 `handle` 相同。

```caddyfile
example.com {
    route {
        file_server /assets/*
        respond "fallback" 200
    }
}
```

`route` 裡每個各自含有 `reverse_proxy` 的 `handle` 都是一條獨立的路由，有自己的上游池與代理政策，區塊仍依撰寫順序嘗試。0.2.3 之前，區塊裡所有被代理的請求都會送到第一個區塊的上游。若 `route` 在多個代理 `handle` 前面放了共用指令，就無法這樣拆開，載入時會被拒絕；請讓每個 `reverse_proxy` 各自放在頂層的 `handle` 裡。

## tls

```text
Syntax:   tls internal
          tls <cert_file> <key_file>
          tls <email>
          tls { <options> }
Default:  automatic HTTPS for public names
Context:  site block
```

控制網站憑證的來源。沒有 `tls` 這一行時，公開名稱會自動從 Let's Encrypt 取得憑證。

| 形式 | 行為 |
| --- | --- |
| `tls internal` | 由持久的本機憑證授權單位簽發：一個根憑證，以及簽發 90 天葉憑證的中繼憑證。用戶端必須信任它的根憑證；`pingclair trust` 會安裝它。 |
| `tls <cert> <key>`，或區塊中的 `cert` 與 `key` | 使用在別處簽發的憑證與金鑰檔。`validate` 會讀取兩個檔案，並拒絕不相符的一對。 |
| `tls <email>` | 設定 ACME 帳號的電子郵件，並保留自動簽發。 |
| `tls { auto }` | 透過 ACME 取得公開憑證並續期，這也是公開名稱的預設行為（包含 `tls { dns … }`，以及只調整 `http3 off` 等選項的區塊）。 |

區塊也接受 `acme_email`（或 `email`）、`ca`、`eab`、`ca_root`、`preferred_chains`、`issuer acme`、`http3`、`default_sni`、`client_auth`、`renewal_window_ratio`，以及 DNS-01 選項（`dns`、`resolvers`、`dns_ttl`、`propagation_delay`、`propagation_timeout`、`dns_challenge_override_domain`）。

在 **v0.3.0-alpha.8** 之後的 `main`，`eab <key_id> <mac_key>` 設定 RFC 8555 §7.3.4 External Account Binding（含或不含填充的 base64url `mac_key`，在 Admin 讀取與 `Debug` 輸出中遮罩為 `[redacted]`）。Caddy 標準的 `issuer acme { … }` 區塊接受 `dir`（或 `ca`）、`email`、`eab`、`trusted_roots`（或可重複的 `ca_root`）、`preferred_chains`、`disable_http_challenge`、`disable_tlsalpn_challenge` 與 `alt_tlsalpn_port`（`1` 至 `65535`）。挑戰選項（`disable_http_challenge`、`disable_tlsalpn_challenge`、`alt_tlsalpn_port`）僅可寫在 `issuer acme` 區塊內。未設定 `cert`／`key` 或 `internal` 時，裸 `tls { issuer acme }` 會自動啟用公開 ACME 簽發。公開 ACME 預設使用 HTTP-01，並自動退回 TCP TLS-ALPN-01（`acme-tls/1`）；`*.` 萬用字元仍須使用 DNS-01。ARI（RFC 9773）、TLS-ALPN-01 與 `alt_tlsalpn_port` 細節見 [TLS：可以調整什麼](/zh-TW/guides/tls-tuning/#-acme-external-account-binding-與-issuer-acme)。

`ca <directory_url>` 會為此網站覆寫全域 `acme_ca` 目錄 URL；`ca_root <pem_file>`（可重複指定）會以自訂 PEM 信任根覆寫全域 `acme_ca_root`，在連線至 ACME 伺服器時取代預設的 WebPKI 根憑證庫。`preferred_chains` 會覆寫此網站的全域憑證鏈偏好。未設定 `cert`/`key` 或 `internal` 時，指定 `ca`、`ca_root` 或 `preferred_chains` 會自動保持 ACME 簽發啟用。

ACME 帳號與已簽發憑證會依目錄 URL 分開存放於 `<store>/acme/<issuer_key>/account.json`（權限 `0600`）與 `<store>/certificates/<issuer_key>/<site>/`，因此切換至 staging 或私有 CA 時不會重複使用另一個授權單位的帳號。自 `v0.3.0-alpha.7` 起，`acme_issuer_key` 會附加由正規化目錄 URL 計算出的 16 個十六進位字元 SHA-256 後綴（`<host_port>-<trimmed_path>-<16hex>`，根路徑則為 `<host_port>-<16hex>`；Let's Encrypt 會產生 `<host>-directory-<16hex>`），避免不同目錄 URL 在磁碟上碰撞；自 `v0.3.0-alpha.8` 起，Unix 上的 TLS 儲存目錄會限制為 `0700` 權限，且用戶端未提供 SNI 時也會提供 IP 字面憑證。既有的 `<store>/acme/account.json` 與 `<store>/acme/account.staging.json` 仍可作為對應內建 Let's Encrypt 目錄的舊版讀取後備。

當 ACME 伺服器透過 RFC 8555 `Link: <...>; rel="alternate"` 標頭提供備選憑證鏈時，Pingclair 會下載同來源的 HTTPS 備選鏈，並依 `preferred_chains`（依 PEM 位元組長度取最小值的 `smallest`、`any_common_name` 或 `root_common_name`）選擇第一條符合的鏈。若沒有任何提供的憑證鏈符合條件，Pingclair 會記錄警告並使用授權單位的預設鏈。

網站的每個位址都有憑證：`tls internal` 為每個名稱簽發一張葉憑證，`tls <cert> <key>` 這一對則為網站的每個名稱回應。`*.example.com` 網站會申請一張萬用字元憑證，它恰好涵蓋一層標籤。網站位址、`default_sni` 與 `dns_challenge_override_domain` 中的有效 Unicode 網域名稱與 `*.` 萬用字元會在載入時正規化為小寫 ASCII A-label（`xn--...`）並移除單一尾端根點；重複尾點、空標籤與格式錯誤的 IDNA 標籤會在驗證時被拒絕。

`http3 off` 讓這個網站退出 HTTP/3：它的 QUIC 交握會被拒絕，它的回應也不會在 `Alt-Svc` 中宣告 HTTP/3，而同一連接埠上的其他網站保持不變。它不會建立或移除 QUIC 監聽器；由全域 `servers { protocols … }` 清單決定（[TLS：可以調整什麼](/zh-TW/guides/tls-tuning/#-提供哪些協定)）。

`client_auth` 和憑證一樣，依用戶端送出的名稱選擇最具體的網站：沒有 `client_auth` 的確切網站不會要求用戶端憑證，即使同一連接埠上的萬用字元網站會要求。用途擴充欄位排除用戶端驗證的用戶端憑證會被拒絕。

`client_auth` 也接受 `trust_pool inline|file|combined|system`（`trust_pool file` 接受位置路徑或 `{ pem_file ... }` 區塊，兩者不可混用；自 `v0.3.0-alpha.8` 起，重複的 `trust_pool` 指令與空白集區會 fail closed）、`verifier leaf file <paths...>`、`verifier leaf folder <directory>` 或含葉憑證載入器的區塊，在鏈驗證後固定允許的葉憑證。資料夾遞迴掃描 `.pem`，重載時重新掃描；其他 verifier 模組被拒絕。自 `v0.3.0-alpha.7` 起，宣告 `tls.client_auth` 的伺服器若綁定任何明文監聽器，會在載入時被拒絕。

拒絕條件：

- 裸的 `tls`——沒有參數也沒有區塊——會被拒絕，Caddy 也拒絕它：它什麼都沒有指名，而帶主機名稱的站台位址本來就會自動取得 HTTPS。請寫 `tls internal`、`tls <cert> <key>`、`tls <email>` 或 `tls { … }` 區塊。
- `dns` 接受 `cloudflare`、`alidns`、`dnspod`、`route53`、`digitalocean`、`hetzner`、`desec`、`duckdns`、`rfc2136` 與 `exec`。每個供應商有自己的位置參數或區塊設定；憑證與限制見 [DNS-01 供應商](https://github.com/dorianverlaine/pingclair/blob/main/docs/dns01-providers.md)。自 `v0.3.0-alpha.8` 起，DNS-01 預設會等待傳播（初始延遲 `2s`、逾時 `120s`，查詢 `1.1.1.1` 與 `8.8.8.8`；設定 `propagation_timeout 0s` 可關閉輪詢），且 `dns exec` 會封鎖 `PINGCLAIR_DNS01_*`、`CERTBOT_*`、`PATH`、動態連結器（`LD_*`、`DYLD_*`、`GLIBC_TUNABLES`）、shell／loader／resolver／OpenSSL 與直譯器注入環境變數。未知的供應商名稱會以名稱拒絕。
- `protocols`、`ciphers`、`curves`、`alpn`、`on_demand`、`key_type`、`acme` 以外的 `issuer` 模組，以及上面沒有列出的其他 Caddy 選項，都會被指名拒絕。隨需（on-demand）簽發並非本專案目標：憑證名稱在載入設定時即固定，用戶端握手不會為未設定的主機名稱觸發簽發。
- `acme_ca` 與 `tls { ca }` 必須使用 HTTPS URL，且不得內嵌 userinfo 憑證資訊。
- `tls internal` 不能與 `auto`、ACME 電子郵件、`ca`、`eab`、`ca_root`、`preferred_chains`、`issuer`、`disable_http_challenge`、`disable_tlsalpn_challenge`、`alt_tlsalpn_port`、DNS-01 選項或憑證檔一起使用。
- 平面 `ca_root` 不可與 `issuer acme { trusted_roots … }` 或 `issuer acme { ca_root … }` 混用；平面 `tls` 與 `issuer acme` 之間不可重複宣告 `ca`／`dir`、`eab`、`preferred_chains` 或 `email`／`acme_email`；未設定 DNS-01 時不可同時停用 HTTP-01 與 TLS-ALPN-01；重複主機名稱必須具備相同的有效 ACME 簽發者與挑戰設定。
- 沒有可用憑證來源的 TLS 網站（包含在全域 `auto_https off` 下使用 `tls.auto`，或缺少合法公開 DNS 主機名稱的 `tls.auto`）會被拒絕。
- 沒有名稱的網站或 `_` 網站上的憑證檔會被拒絕。

**0.2.0 變更**：內部授權單位的檔案移到 `<store>/pki/authorities/local/`，與 Caddy 的配置相同。舊的 `<store>/internal/` 目錄不會被搬移：伺服器會建立新的授權單位，用戶端必須重新信任它的根憑證。

```caddyfile
example.com {
    tls {
        cert ./certs/example.com.pem
        key ./certs/example.com.key
    }
    reverse_proxy localhost:3000
}
```

## trace

```text
Syntax:   trace [<matcher>] [tag=<label>] [level=<level>] [body=<bytes>]
          trace [<matcher>] {
              tag   <label>
              level trace|debug|info|warn|error
              body  [<bytes>]
          }
Default:  disabled; level info; body 0 (bare `body` inside block defaults to 1024)
Context:  site block, handle, handle_path, handle_errors, route
```

擷取符合路由的請求、回應中繼資料與選用的有限串流主體前綴，並透過目標 `http.handlers.trace` 在 HTTP/1.1、HTTP/2 與 HTTP/3 寫入結構化記錄到程序日誌。

指定 `level`（例如 `debug`）時，會自動將程序日誌過濾器的 `http.handlers.trace` 開啟到所有路由中最低的等級，除非環境變數 `RUST_LOG` 已明確指定 `http.handlers.trace`。未符合的路由不會產生追蹤記錄。

主體擷取只保留最多 `body` 個位元組（區塊內僅寫 `body` 時預設 `1024`，上限 `65536` 位元組），不會完整緩衝請求或回應串流。敏感標頭（`Authorization`、`Cookie`、`Set-Cookie`、API 金鑰）、`Referer` 查詢字串與 URL 查詢密鑰在格式化輸出時一律遮罩為 `REDACTED`。

拒絕條件：未知選項名稱、不支援的日誌等級、非整數的 `body` 大小、超過 `65536` 的 `body` 上限與格式錯誤的參數會在載入設定與 Admin `/load` 時被拒絕。

```caddyfile
example.com {
    route /api/* {
        trace {
            tag origin-debug
            level debug
            body 1024
        }
        reverse_proxy localhost:3000
    }
}
```

## try_files

```text
Syntax:   try_files <candidates...> {
              policy first_exist|first_exist_fallback|smallest_size|largest_size|most_recently_modified
          }
Default:  no rewrite; policy first_exist
Context:  site block, handle, route
```

選出檔案候選並重寫請求。每個位置參數都是候選，包括第一個路徑；此指令不接受匹配器 token。候選依設定的根目錄解析，支援佔位符與 glob，保留非 UTF-8 檔名的原始位元組。`=404` 是錯誤後備。未知政策與不安全路徑會被拒絕。

```caddyfile
http://:8080 {
    root * /srv/site
    try_files {path} /index.html
    file_server
}
```

## uri

```text
Syntax:   uri [<matcher>] strip_prefix <prefix>
          uri [<matcher>] strip_suffix <suffix>
          uri [<matcher>] path_regexp <pattern> <replacement>
Default:  unchanged URI
Context:  site block, handle, route
```

修改請求路徑。移除前綴與後綴忽略 ASCII 大小寫，與路徑路由及 `handle_path` 相同。運算前先展開運算元佔位符；正規表示式取代以 `$1` 引用擷取群組。`${1}` 會被視為佔位符 `{1}`，無法保留擷取值。未知操作、錯誤參數數量、區塊與無效正規表示式會被拒絕。

兩個 Caddy 運算會被指名拒絕，而不是勉強近似：`replace` 取代路徑中的子字串，而這裡的 `rewrite` 取代整條路徑；`query` 編輯查詢字串，這裡目前沒有任何東西會改寫它。訊息會指名運算與原因，因此拒絕不會被讀成打錯字。

```caddyfile
http://:8080 {
    uri path_regexp ^/old/(.*)$ /new/$1
    reverse_proxy 127.0.0.1:3000
}
```

## Global options

全域選項寫在檔案最上方的未命名區塊中。Caddy 巢狀放在 `servers { … }` 下的選項，在那裡也可以使用。

| 選項 | 語法 | 說明 |
| --- | --- | --- |
| `acme_ca` | `acme_ca <directory_url>` | 預設 HTTPS ACME 目錄 URL（預設為 Let's Encrypt 正式環境）。帳號與憑證依目錄 URL 隔離。 |
| `acme_ca_root` | `acme_ca_root <pem_file>` | PEM 根憑證組合檔案，連線至 ACME 伺服器時取代預設的 WebPKI 信任根庫。 |
| `acme_eab` | `acme_eab { key_id <id>; mac_key <key> }` | 預設的 RFC 8555 §7.3.4 External Account Binding 憑證（`v0.3.0-alpha.8` 之後的 `main`）。`mac_key` 為含或不含填充的 base64url，並遮罩為 `[redacted]`；僅供沿用全域 ACME 目錄的網站繼承。 |
| `acme_dns` | `acme_dns <provider> …` | 全域 DNS-01 憑證；供應商與網站的 `tls { dns … }` 區塊相同（[DNS-01 供應商](https://github.com/dorianverlaine/pingclair/blob/main/docs/dns01-providers.md)）。 |
| `preferred_chains` | `preferred_chains smallest \| { root_common_name <names...> \| any_common_name <names...> }` | 當 ACME 伺服器回傳 `Link: <...>; rel="alternate"` 標頭時選擇偏好的備選憑證鏈；無符合項目時退回預設鏈。 |
| `client_ip_headers` | `client_ip_headers <field> ...` | 依序查詢的用戶端身分來源，也可放在 `servers`；只有受信任對端可提供。 |
| `default_sni` | `default_sni <name>` | 沒有 SNI 時選用的憑證名稱，包含 HTTP/3；明確但未知的名稱仍被拒絕。 |
| `ocsp_stapling` | `ocsp_stapling off` | 本建置不附 OCSP 回應，因此接受 off；裸指令與 on 被拒絕。 |
| `renewal_window_ratio` | `renewal_window_ratio <ratio>` | 憑證生命週期中的續期比例，可由網站的 `tls` 覆寫。 |
| `admin` | `admin [<address> [<token>]] [{ origins …; enforce_origin }] \| off` | 啟用 Admin API；預設位址為 `127.0.0.1:2019`。有權杖時，請求必須送出 `Authorization: Bearer <token>`；沒有權杖時，只接受迴路用戶端。沒有這個選項就沒有 Admin API（[Admin API](/zh-TW/reference/admin-api/)）。 |
| `allow_empty` | `allow_empty` | 允許沒有 HTTP 網站、`layer4` 監聽器與 Admin API 的空設定；未設定時，驗證與啟動會拒絕空設定檔。 |
| `auto_https` | `auto_https on \| off \| disable_redirects \| ignore_loaded_certs` | 控制自動 HTTPS 與 80 連接埠的重新導向。`disable_redirects` 不會綁定自動的 HTTP 連接埠。`disable_certs` 會被指名拒絕。 |
| `cert_export_dir` | `cert_export_dir <path>` | 選用目錄，會原子性地在 `<path>/<domain>/fullchain.pem`（`0644`）與 `privkey.pem`（`0600`）匯出一般檔案複本。預設關閉，且拒絕與 `storage` 重疊的路徑。 |
| `default_bind` | `default_bind <host>` | 為沒有寫 `bind`、且 `listen` 沒有指定位址的每個網站提供 `bind` 主機。只能寫一個位址。 |
| `dns_refresh` | `dns_refresh <duration> \| off` | 重新解析主機名稱上游的間隔。預設為 `30s`。`off` 會保留啟動時解析到的位址。單獨的數字會被拒絕。 |
| `email` | `email <address>` | ACME 帳號的電子郵件。 |
| `filesystem` | `filesystem <name> local\|s3 [<arg>] [{ … }]` | 宣告可由 `fs <name>` 或 `file_server { fs <name> }` 選取的具名檔案系統後端（`v0.3.0-alpha.8`）。`s3` 後端為唯讀，接受 `bucket`、`region`、`endpoint`／`host`、`prefix`、`access_key`／`access_id`／`access_key_id`、`secret_key`／`secret_access_key`、`session_token`、`use_path_style`／`force_path_style`、`insecure`、`ca_root` 與 `timeout`。 |
| `geoip2` | `geoip2 { databaseDirectory <dir>; editionID <ids>; db_path <paths...> }` | 設定供網站層級 [`geoip2_vars`](#geoip2_vars) 查詢 `{geoip2.*}` 使用的 `.mmdb` 資料庫，並拒絕自動下載與鎖定選項。另見 [`geoip2`](#geoip2)。 |
| `grace_period` | `grace_period <duration>` | 平順停止時讓進行中的請求完成的時間。預設為 `30s`。最後一個請求結束後，程序就會立即結束。 |
| `http_port`、`https_port` | `http_port <port>` | 只寫配置方式的位址（`http://example.com`、`https://example.com`）與自動 HTTPS 所使用的連接埠。預設為 80 與 443。 |
| `layer4` | `layer4 { <address> { … } }` | 依 TLS SNI 或 ALPN 與來源 IP 匹配器轉送原始 TCP，並支援以來源 IP 匹配器轉送的 `udp/` 監聽器。另見 [`layer4`](#layer4)。 |
| `log` | `log [<name>] { … }` | 未命名的區塊設定程序日誌；具名區塊宣告一個存取日誌通道（[`log`](#log)）。 |
| `metrics` | `metrics [{ per_host; observe_catchall_hosts }]` | 開啟指標收集。沒有它就不收集任何指標，抓取端點會回應空的內容。`per_host` 為設定中提供服務的主機加上 `host` 標籤。 |
| `order` | `order <directive> first\|last\|before <d>\|after <d>` | 調整某個指令在指令順序中的位置。 |
| `servers` | `servers [<address>] { … }` | 監聽器選項：`protocols`、`trusted_proxies static \| cloudflare …`、`client_ip_headers`、`expected_underscore_headers`、`listener_wrappers { proxy_protocol }` 與 `metrics`。指定位址的區塊只套用到那一個監聽器，且只能設定這些選項。 |
| `storage` | `storage file_system <path> \| { root <path> }`／`storage s3 [<bucket>] { … }`／`storage redis [<host:port>] { … }` | 設定 TLS 與 ACME 儲存後端（`v0.3.0-alpha.8` 新增 `s3`、`redis` 與區塊形式 `file_system`）。優先於 `PINGCLAIR_TLS_STORE`。`s3` 接受 `bucket`、`region`、`endpoint`／`host`、`prefix`、`access_key`／`access_id`／`access_key_id`、`secret_key`／`secret_access_key`、`session_token`、`use_path_style`／`force_path_style`、`insecure`、`ca_root` 與 `timeout`。`redis` 接受 `address` 或 `host`／`port`、`username`、`password`、`db`、`key_prefix`／`prefix`、`tls_enabled`、`tls_ca_root` 與 `timeout`。其他儲存模組會被拒絕。 |
| `trusted_proxies` | `trusted_proxies [static] <cidr \| private_ranges> ...` 或 `trusted_proxies cloudflare` | 可以在轉送標頭中陳述用戶端位址的對端。在 `servers { … }` 內請指定 `ip_source` 模組名稱（`static` 或 `cloudflare`）。每個範圍只能寫一行。 |

在 `servers` 內，`client_ip_headers <field> ...` 依序列出可以指出用戶端的標頭。沒有它時，用戶端取自 `X-Forwarded-For` 與 `Forwarded`，兩者都沒送時才取 `X-Real-IP`。

有幾個 Caddy 的全域選項會被指名拒絕，而不是接受後忽略：`on_demand_tls`（由用戶端握手驅動的簽發；因憑證名稱在載入設定時即固定，此功能明確不在目標範圍內）以及不支援的 `storage` 或 `filesystem` 模組。每個拒絕都會指名該選項。`servers { timeouts { … } }` 同樣被拒絕：這裡表達同一組限制的寫法是網站層級的 [`limits`](#limits) 區塊。

**0.2.0 變更**：

- 只有 `client_ip_headers` 列出 `CF-Connecting-IP` 時，它才會指出用戶端。
- 只有設定 `metrics` 才會收集指標。
- `servers` 內的 `trusted_proxies` 必須寫出 `static` 模組名稱，同一範圍內的第二行 `trusted_proxies` 會被拒絕。
- 有多個位址的 `bind` 與 `default_bind` 會被拒絕。

在 `servers` 內，`expected_underscore_headers <name> ...` 允許名稱含底線的請求欄位，結尾的 `*` 代表前綴比對。沒有這個選項時，任何含底線的欄位都不會到達處理常式，這也是 Caddy 的預設行為。指定位址的 `servers <address> { … }` 區塊會以該監聽器的清單取代未指定位址的清單。

`trusted_proxies cloudflare` 可選擇加上 `{ interval <duration>; timeout <duration> }` 區塊（預設間隔為 `1h`，單次請求逾時為 `15s`）。在綁定監聽器之前，Pingclair 會先透過 HTTPS 抓取 Cloudflare 的 IPv4 與 IPv6 CIDR 清單（最多等待 `timeout`），之後再依含抖動的間隔定時重新抓取兩份清單。若首次抓取失敗，伺服器會以空的動態受信任集合啟動（忽略轉送標頭中的用戶端位址，且僅依賴 `cloudflare` 的 `proxy_protocol` 監聽器會拒絕連線，直到以 `5s`–`60s` 的退避間隔並以 `interval` 為上限重試成功為止）。一旦已載入有效快照，後續任何抓取失敗都會保留上一份有效的 CIDR 集合繼續服務，將 `pingclair_trusted_proxy_source_stale{provider="cloudflare"}` 設為 `1`，並在每次失敗時記錄一行警告日誌。

```caddyfile
{
    servers {
        trusted_proxies cloudflare {
            interval 1h
            timeout 15s
        }
        client_ip_headers CF-Connecting-IP
    }
}
```

```caddyfile
{
    email admin@example.com
    admin 127.0.0.1:2019
    dns_refresh 30s
    servers {
        trusted_proxies static 173.245.48.0/20
        client_ip_headers CF-Connecting-IP
    }
}
```

📚 上述 0.2.0 變動的依據與完整升級清單請見[CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md)。

⚠️ 變更全域 `metrics` 後需要重啟服務。透過 `/load` 套用此變更會收到 `409 restart_required`。詳見：[runtime_listeners.rs](https://github.com/dorianverlaine/pingclair/blob/main/pingclair/src/runtime_listeners.rs)。
