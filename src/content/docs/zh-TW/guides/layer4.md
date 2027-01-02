---
title: 使用 Layer 4 路由 TCP
h1_emoji: '🔌'
sidebar:
  order: 6
description: 依 TLS ClientHello 的 SNI、ALPN 與來源 IP 路由原始 TCP 連線，轉送有界的 UDP 資料包，設定動態 DNS，並觀察 Layer 4 工作階段。
---

Layer 4 路由會轉送原始 TCP 連線，不終止 TLS。當路由需要 SNI 或 ALPN
中繼資料時，Pingclair 會讀取 TLS ClientHello 的開頭、選取一條路由、重播已讀取的
位元組，再以不解析應用程式協定的方式轉送兩個方向。

本指南說明 **v0.3.0-alpha.1** 首次提供的 Layer 4 支援。設定使用 Caddy 形式的
`layer4` 區塊；轉送限制沿用 nginx stream 的名稱與語意。

## 🧾 開始之前

- Linux 上的 Pingclair `v0.3.0-alpha.1` 或更新版本
  ([安裝](/zh-TW/start/install/))。
- 自行完成 TLS 的 TCP 服務。範例使用 `127.0.0.1:9443`。
- 未供 HTTP 網站、Admin API 或其他程序使用的監聽連接埠。範例使用
  `8443`。
- 編輯設定時先停止服務：`sudo pc service stop`。

## 🧠 Layer 4 路由如何運作

Pingclair 接受 TCP 連線、套用全域與監聽器的來源 IP 封鎖清單；路由需要時，先讀取
有界的 TLS ClientHello，選取第一條符合的路由，再連接該路由的上游。已預讀的位元組
會依原順序寫入上游，之後才轉送尚未讀取的用戶端位元組。

TLS 不會在此終止。上游收到用戶端的 ClientHello 並執行握手。HTTP 標頭、HTTP/2
訊框、HTTP/3 封包與其他應用程式協定內容，在這一層都只是不透明的位元組。

## 📌 語法相容性

設定沿用 caddy-l4 `layer4` 區塊的結構。下表列出 `v0.3.0-alpha.8` 接受的
形式：

| 形式 | 支援 |
| --- | --- |
| 全域選項中的 `layer4 { … }` | 支援。 |
| 例如 `:8443 { … }` 的位址區塊 | 支援，但每個區塊只能有一個數字 IP 位址與連接埠。 |
| `@name tls`、`sni`、`alpn` 與 `remote_ip` | 支援 TLS 存在、完整 SNI 值、區分大小寫的 ALPN 識別碼，以及 IP 或 CIDR 對端比對。 |
| `route [@name …] { proxy … }` | 支援。路由依宣告順序評估，第一條符合的路由優先。 |
| `proxy host:port` | 支援一個靜態來源。靜態主機名稱只在載入或重新載入時解析。 |
| `proxy { upstream host:port; proxy_protocol v1\|v2 }`／`proxy host:port { proxy_protocol v1\|v2 }` | 支援在靜態 `upstream` 或 `dynamic a` 路由輸出 HAProxy PROXY protocol v1 或 v2 標頭。 |
| `proxy { proxy_bind transparent }` | 在 `v0.3.0-alpha.8` 之後的 `main` 支援 Linux TCP 監聽器。非 Linux 主機與 `udp/` 監聽器會被拒絕。見[在 Linux 上綁定用戶端來源位址](#-在-linux-上綁定用戶端來源位址)。 |
| `proxy { upstream <addr> [weight <n>] [max_connections <n>]; lb_policy …; health_check { … } }` | 在 `v0.3.0-alpha.8` 之後的 `main` 支援靜態 TCP 上游集區。`udp/` 監聽器會被拒絕。見[跨上游集區平衡流量](#跨上游集區平衡流量)與[執行主動健康檢查](#-執行主動健康檢查)。 |
| `proxy_upload_rate`、`proxy_download_rate`、`max_connections_per_ip` | 在 `v0.3.0-alpha.8` 之後的 `main` 支援 TCP 監聽器。`udp/` 監聽器會被拒絕。見[限制位元組速率與單一來源連線數](#-限制位元組速率與單一來源連線數)。 |
| `:8443 proxy_protocol { … }`／`trusted_proxies` | 支援在 TCP 監聽器解析入站 HAProxy PROXY protocol v1 與 v2 標頭，可搭配靜態範圍、`private_ranges` 或 `cloudflare`。 |
| `udp/:5353 { … }` 形式的位址區塊 | 在 `v0.3.0-alpha.8` 之後的 `main` 支援 UDP。`udp/` 前綴沿用 caddy-l4；`tcp/` 可接受，且為預設。見[轉送 UDP 資料包](#-轉送-udp-資料包)。 |
| `proxy udp/host:port` | `udp/` 監聽器必須使用。TCP 監聽器上的 `udp/` 上游，以及 `udp/` 監聽器上沒有前綴的上游，都會被拒絕。 |
| `proxy { dynamic a { … } }` | Pingclair 用於背景 DNS 重新整理的擴充形式，不是通用的 caddy-l4 處理常式。 |
| 其他 caddy-l4 匹配器、處理常式與 proxy 選項 | 驗證時拒絕。 |

每個監聽器區塊各自擁有一個預先綁定的 socket、連線准入數、轉送限制與記錄器。
同一套政策需要用於多個位址時，請為每個位址宣告一個監聽器區塊；多條路由仍可共用
同一個監聽器。

## 📨 轉送 UDP 資料包

位址以 `udp/` 開頭的監聽器會綁定 UDP 通訊端，並雙向轉送資料包。此功能在 **v0.3.0-alpha.8** 之後的 `main` 上提供。轉送不解讀酬載，因此可承載 DNS、syslog、WireGuard 或其他資料包協定。

```caddyfile
{
    layer4 {
        udp/:5353 {
            max_connections 512
            proxy_timeout 30s
            proxy_buffer_size 4k

            @lan remote_ip 10.0.0.0/8
            route @lan {
                proxy udp/10.0.0.53:53
            }
        }
    }
}
```

Pingclair 為每個用戶端位址與連接埠維護一個工作階段。用戶端的第一個資料包會選出第一條符合的路由，
開啟一個連到該路由上游的 UDP 通訊端，並記錄工作階段。同一用戶端之後的資料包使用同一個上游通訊端，
因此上游看到的是該用戶端固定的來源位址。工作階段在 `proxy_timeout` 內雙向都沒有資料包時結束；
該用戶端的下一個資料包會開啟新的工作階段與新的上游通訊端。

| 選項 | UDP 的意義 |
| --- | --- |
| `max_connections` | 此監聽器同時存在的用戶端工作階段上限。UDP 監聽器共用另一個獨立的全程序 4096 個工作階段上限，因此大量偽造來源無法耗盡 TCP 的准入。超過任一上限時，來自新用戶端的資料包會被丟棄。 |
| `proxy_timeout` | 單一工作階段的閒置逾時，必須為正值。`udp/` 監聽器在 Pingclairfile 與 JSON 中預設為 `30s`。 |
| `proxy_buffer_size` | 可轉送的最大資料包，上限 65507 位元組。更大的資料包（無論來自用戶端或上游）會被丟棄，而不是被截斷後轉送。 |
| `log` | 每個結束的工作階段產生一筆串流存取記錄。 |

記憶體由工作階段上限界定：每個工作階段持有一個上游通訊端與一個 `proxy_buffer_size + 1` 位元組的回覆緩衝區
（多出的 1 位元組用來偵測被截斷的回覆），Pingclair 不會為資料包排隊。通訊端無法立即接受資料包時，
Pingclair 會丟棄它，這是 UDP 允許的行為。由於 UDP 沒有 ClientHello，只有 `remote_ip` 匹配器適用。
每個工作階段使用一個檔案描述元，每個監聽器持有兩個（接收通訊端與複製的回覆控制代碼），啟動時的描述元警告會計入它們。

UDP 來源位址未經驗證，而回覆會送往該來源位址。位於 DNS 等放大型服務前方的轉送可能被用於反射攻擊，
因此請以 `remote_ip` 路由限制監聽器。單一設定 `max_connections 4096` 的 UDP 監聽器可耗盡全程序 UDP 上限並排擠其他 UDP 監聽器，
但 TCP 准入仍保持隔離。關閉時 UDP 工作階段不會排空，會直接結束並以 `cancelled` 與最終位元組數寫入記錄。

在 `udp/` 監聽器上，Pingclair 會依名稱拒絕僅限 TCP 的選項，而不是忽略它們：`tls` 匹配器（包含 Pingclairfile 中未被引用的定義）、
`preread_timeout`、`preread_buffer_size`、`proxy_connect_timeout`、`proxy_half_close`、
`proxy_upload_rate`、`proxy_download_rate`、`max_connections_per_ip`、
入站與出站 `proxy_protocol`、`trusted_proxies`、`proxy_bind transparent`、`dynamic a` 上游、
多上游集區、`lb_policy` 與 `health_check`。JSON 設定使用相同的驗證（`validate_udp_options` 與 `PreparedUdp::prepare`），
但為了讓序列化後的設定可以來回載入，等於 TCP 預設值的明確純量欄位（例如 `proxy_half_close: false`）仍會被接受。
解析到監聽器自身位址的上游會在載入時被拒絕，因為它會把每個資料包轉回自己。經過兩個以上 UDP 監聽器的迴圈同樣會被拒絕；由於 UDP 上游只在載入或重新載入時解析，若由外部跳點轉回監聽器，則由工作階段上限約束。

回覆由監聽器自己的通訊端送出。主機有多個位址時，請把監聽器綁定到特定位址
（`udp/192.0.2.10:5353`），讓回覆帶有用戶端所連線的位址。UDP 監聽器與 TCP 監聽器可以使用相同的連接埠號碼；
UDP 監聽器不能與另一個 UDP 監聽器或 HTTP/3 站台的 UDP 通訊端共用位址，驗證時兩者都會被拒絕。

重新載入會把路由變更套用到新的工作階段；既有工作階段保留其上游通訊端。變更 UDP 監聽器的位址或限制需要重新啟動。
`l4_*` 指標系列（撥號失敗計入 `l4_upstream_connect_failures_total`）與串流存取記錄（`protocol: "UDP"`）也涵蓋 UDP 工作階段，
其 `listener` 標籤為正規化位址 `udp/<address>`（例如 `udp/[::]:5353`）。

## 🔌 依 SNI 路由 TLS

下列設定將 `app.example.com` 的 TLS 連線送到自行終止 TLS 的後端：

```caddyfile
{
    admin off
    auto_https off
    layer4 {
        :8443 {
            @app tls sni app.example.com
            route @app {
                proxy 127.0.0.1:9443
            }
        }
    }
}
```

`tls sni` 比對完整的 Server Name Indication 值，ASCII 大小寫不影響結果。`tls sni`、
靜態 `proxy` 主機名稱與 `dynamic a` 中設定的有效 Unicode IDN 會在載入與驗證時統一轉為小寫 ASCII A-label（`xn--...`），同時仍要求精確名稱並拒絕萬用字元或正規表示式。其他
SNI 值的連線不會符合這條路由。

`alpn` 條件區分大小寫：

```caddyfile
{
    layer4 {
        :8443 {
            @api tls {
                sni api.example.com
                alpn h2
            }
            route @api {
                proxy 127.0.0.1:9444
            }
        }
    }
}
```

同一個匹配器區塊內的條件以 AND 組合。路由列出多組匹配器時，各組之間以 OR
組合。

## 🧭 加入來源位址路由與後備路由

`remote_ip` 比對 TCP 對端，不使用轉送標頭：

```caddyfile
{
    layer4 {
        :8443 {
            @local remote_ip 127.0.0.1/8 ::1
            route @local {
                proxy 127.0.0.1:9443
            }

            route {
                proxy 127.0.0.1:9444
            }
        }
    }
}
```

路由依宣告順序評估。沒有條件的路由會符合先前路由未選取的所有連線。沒有路由符合時，
Pingclair 關閉連線。

預讀逾時不是後備路由的觸發條件。連線未在 `preread_timeout` 內送出完整
ClientHello 時，Pingclair 會關閉連線。

## ⏱️ 設定轉送限制

監聽器設定寫在路由之前：

```caddyfile
{
    layer4 {
        :8443 {
            max_connections 2048
            preread_timeout 10s
            preread_buffer_size 16k
            proxy_connect_timeout 5s
            proxy_timeout 10m
            proxy_buffer_size 16k
            proxy_half_close on

            @app tls sni app.example.com
            route @app {
                proxy 127.0.0.1:9443
            }
        }
    }
}
```

| 設定 | 預設值 | 行為 |
| --- | --- | --- |
| `max_connections` | `1024` | 此監聽器允許的並行工作階段數。可設定 1 至 4096，另受行程上限 4096 限制。 |
| `max_connections_per_ip` | 停用 | TCP 監聽器上每個正規化用戶端 IP 的並行工作階段上限（`1` 至 `4096`，不得超過 `max_connections`）。在 `v0.3.0-alpha.8` 之後的 `main` 提供。 |
| `preread_timeout` | `30s` | 分類單一連線的最長時間。逾時會關閉連線。 |
| `preread_buffer_size` | `16k` | 分類時保留的 ClientHello 位元組上限。 |
| `proxy_connect_timeout` | `60s` | 嘗試連接上游的總時間。 |
| `proxy_timeout` | `600s` | 任一方向兩次讀寫之間的最長閒置時間。 |
| `proxy_buffer_size` | `16k` | 每個轉送方向的緩衝容量。 |
| `proxy_half_close` | `off` | 啟用時，EOF 只關閉對應的寫入方向。 |
| `proxy_upload_rate` | 停用 | TCP 監聽器用戶端往上游的位元組速率上限（位元組／秒，選用二進位 `k`／`m`／`g`）。在 `v0.3.0-alpha.8` 之後的 `main` 提供。 |
| `proxy_download_rate` | 停用 | TCP 監聽器上游往用戶端的位元組速率上限（位元組／秒，選用二進位 `k`／`m`／`g`）。在 `v0.3.0-alpha.8` 之後的 `main` 提供。 |

Layer 4 大小使用二進位的 `k` 與 `m` 單位；位元組速率另支援二進位的 `g`。沒有接尾字元的時間是秒數。

<span id="跨上游集區平衡流量"></span>

## ⚖️ 跨上游集區平衡流量

在 **v0.3.0-alpha.8** 之後的 `main`，TCP `proxy` 區塊可宣告多筆靜態 `upstream` 項目，各自設定 `weight` 與 `max_connections`，並搭配 `lb_policy`：

```caddyfile
{
    layer4 {
        :8443 {
            route {
                proxy {
                    lb_policy least_conn
                    upstream 10.0.0.10:9443 weight 3 max_connections 256
                    upstream 10.0.0.11:9443 {
                        weight 1
                        max_connections 128
                    }
                }
            }
        }
    }
}
```

每個 `upstream` 項目接受行內選項或區塊形式（兩者不可混用）。`weight` 範圍為 `1` 至 `10000`（預設 `1`），`max_connections` 為選用（`1` 至 `4096`）。上游集區與位置參數 `proxy <addr>` 及 `dynamic a` 互斥。

| `lb_policy` | 選取行為 |
| --- | --- |
| `round_robin` | 預設值。對健康且有容量的成員執行加權輪詢。 |
| `least_conn` | 加權最少作用中連線數，以無浮點運算比較。 |
| `ip_hash` | 針對正規化用戶端 IP 計算帶金鑰 SipHash，在符合條件的成員間選取。 |
| `random` | 對符合條件的成員執行加權偽隨機選取。 |

TCP `connect()` 失敗時，Pingclair 會在 `proxy_connect_timeout` 內故障轉移至其他符合條件的健康成員，最多嘗試 4 個不同的集區成員（`MAX_FAILOVER_MEMBERS = 4`），且每個成員最多嘗試 4 個位址；非最後一個成員的嘗試（以及單一成員內的多位址嘗試）每次上限為 `2s`，避免單一無法連線的對端耗盡故障轉移預算。故障轉移僅限連線階段：一旦資料已送往上游，Pingclair 不會將串流重播到其他後端。

## 🩺 執行主動健康檢查

在 **v0.3.0-alpha.8** 之後的 `main`，靜態 TCP 上游集區支援在 `health_check` 區塊設定背景主動探測：

```caddyfile
{
    layer4 {
        :8443 {
            route {
                proxy {
                    lb_policy round_robin
                    upstream 10.0.0.10:9443
                    upstream 10.0.0.11:9443
                    health_check {
                        interval 10s
                        timeout 2s
                        rise 2
                        fall 3
                        http_path /healthz
                        http_host backend.internal
                        http_status 200
                        http_body ok
                        terminate_on_unhealthy
                    }
                }
            }
        }
    }
}
```

| 子指令 | 預設值 | 範圍與行為 |
| --- | --- | --- |
| `interval` | `10s` | 每個成員兩次探測之間的間隔（`500ms` 至 `1h`）。 |
| `timeout` | `2s` | 單次探測的總逾時時間（`100ms` 至 `interval`）。未指定時上限為 `interval`。 |
| `rise` | `2` | 將不健康成員標記為健康所需的連續成功次數（`1` 至 `100`）。 |
| `fall` | `3` | 將健康成員標記為不健康所需的連續失敗次數（`1` 至 `100`）。 |
| `http_path` | 無 | 由 TCP 連線探測切換為 HTTP/1.1 `GET <path> HTTP/1.1`（附 `Connection: close`）。必須以 `/` 開頭，上限 2048 位元組，不可含空白或控制字元。 |
| `http_host` | 成員通訊端位址 | 選用 `Host` 標頭（1 至 255 位元組，不可含空白或控制字元）。須搭配 `http_path`。 |
| `http_status` | `200` | 預期的 HTTP 狀態碼（`100` 至 `599`）。須搭配 `http_path`。 |
| `http_body` | 無 | 回應本文必須包含的子字串（1 至 4096 位元組）。須搭配 `http_path`。 |
| `terminate_on_unhealthy` | 停用 | 裸旗標。成員轉為不健康時，關閉已連向該成員的既有工作階段。 |

成員啟動時預設為健康且作用中連線數為零。HTTP 探測最多緩衝 64 KiB 的 HTTP 回應（狀態列、標頭與本文），全行程在作用中與汰換中的重載世代間最多同時執行 32 個主動健康探測。`udp/` 監聽器、單一位置參數上游與 `dynamic a` 來源會拒絕 `health_check`。

主動健康檢查匯出兩個有界基數的 Prometheus 指標，僅使用監聽器位址與從 1 開始的 `route`、`member` 序號標籤（不包含 IP、連接埠或主機名稱）：

- `l4_upstream_health{listener, route, member}`：健康為 `1`，不健康為 `0`。
- `l4_health_probes_total{listener, route, member, outcome}`：計數器，`outcome` 為 `ok`、`timeout`、`io_error`、`status_mismatch` 或 `body_mismatch`。

## 🎭 在 Linux 上綁定用戶端來源位址

在 **v0.3.0-alpha.8** 之後的 `main`，於 TCP `proxy` 區塊設定 `proxy_bind transparent`，讓上游看見下游用戶端的來源 IP：

```caddyfile
{
    layer4 {
        :8443 {
            route {
                proxy {
                    upstream 10.0.0.10:9443
                    proxy_bind transparent
                }
            }
        }
    }
}
```

在 Linux 上，Pingclair 會為 IPv4 啟用 `IP_TRANSPARENT`、為 IPv6 啟用 `IPV6_TRANSPARENT`（並搭配 `SO_REUSEADDR`），且在 IPv4 上設定 `IP_BIND_ADDRESS_NO_PORT`（忽略 `ENOPROTOOPT`）以延後至 `connect()` 才保留暫時連接埠。主機必須具備 `CAP_NET_ADMIN` 或 `CAP_NET_RAW`，並設定策略路由（`ip rule` 與 `ip route local`），讓後端回程流量導回 Pingclair。

Pingclair 會在載入與重新載入時探測透明通訊端支援；在非 Linux 主機與 `udp/` 監聽器拒絕 `proxy_bind transparent`；拒絕非單播來源位址與跨位址家族綁定（IPv4 用戶端連往 IPv6 上游或反之）；且絕不退回非透明連線。

## 🚦 限制位元組速率與單一來源連線數

在 **v0.3.0-alpha.8** 之後的 `main`，TCP 監聽器支援分方向的位元組速率控制與單一來源 IP 並行工作階段上限：

```caddyfile
{
    layer4 {
        :8443 {
            max_connections 1024
            max_connections_per_ip 16
            proxy_upload_rate 512k
            proxy_download_rate 2m

            route {
                proxy 127.0.0.1:9443
            }
        }
    }
}
```

- `proxy_upload_rate` 與 `proxy_download_rate` 在每個方向使用零配置權杖桶（token bucket），突發容量上限為 `min(buffer_size, rate, max(rate / 10, 1))`。尾碼 `k`、`m`、`g` 代表 1024 的冪次（位元組／秒）。
- `max_connections_per_ip` 以正規化後的 IP 為鍵（因此 `::ffff:192.0.2.1` 與 `192.0.2.1` 共用同一個計數桶），並在最後一個工作階段 guard 釋放時移除空項目。有入站 `proxy_protocol` 的監聽器會在標頭解析後，改以受信任 PROXY 標頭宣告的用戶端 IP 套用上限。
- 被 `max_connections_per_ip` 拒絕的連線依是否啟用入站 `proxy_protocol` 分為兩條互斥路徑：
  - **未啟用入站 `proxy_protocol`：** 在 accept 迴圈、建立工作階段任務前拒絕；遞增 `l4_admission_rejections_total`，不會在 `l4_connections_total` 或存取記錄寫入 `connection_limit`／`429`。
  - **啟用入站 `proxy_protocol`：** 在標頭解析後於 `serve_admitted` 內拒絕；在 `l4_connections_total` 與存取記錄寫入結果 `connection_limit`（狀態碼 `429`），不會遞增 `l4_admission_rejections_total`。
- 這三個選項皆僅限 TCP，`udp/` 監聽器會拒絕它們。

## 🌐 使用動態 DNS 來源

`proxy` 通常指定一個靜態位址。`dynamic a` 區塊會在背景下解析 A 或 AAAA
來源，並發布有界的位址池：

```caddyfile
{
    layer4 {
        :8443 {
            @app tls sni app.example.com
            route @app {
                proxy {
                    dynamic a {
                        name backend.example.com
                        port 9443
                        versions ip
                        valid 30s
                        stale 60s
                        allow_ip 10.0.0.0/8
                    }
                }
            }
        }
    }
}
```

`valid` 會覆寫 DNS 回應的新鮮度期限。`stale` 最多允許先前發布的快照再使用 300
秒。只要回應中的任一位址不在允許範圍內，整份回應都會被拒絕。

靜態主機名稱只在載入或重新載入時解析。DNS 記錄會在不重新載入設定的情況下變更時，
請使用 `dynamic a`。未設定 `allow_ip` 時，動態來源只接受公網單播目的地；內部 DNS
來源必須明確列出 CIDR。

## 🪪 接受入站 PROXY protocol 標頭

在 Layer 4 TCP 監聽器上，使用 `proxy_protocol` 監聽器修飾字或區塊啟用入站 HAProxy PROXY protocol v1 與 v2 解析（`v0.3.0-alpha.8`）。Layer 4 監聽器永遠不會繼承 HTTP `global.trusted_proxies`；所有受信任來源都必須在該監聽器上明確宣告：

```caddyfile
{
    layer4 {
        :8443 proxy_protocol {
            trusted_proxies cloudflare {
                interval 1h
                timeout 15s
            }

            @app tls sni app.example.com
            route @app {
                proxy 127.0.0.1:9443
            }
        }
    }
}
```

受信任的對端也可透過 `trusted_proxies [static] <ip|cidr|private_ranges>...` 或 `proxy_protocol { allow <ip|cidr|private_ranges>...; timeout 5s; fallback_policy require }` 設定（預設標頭逾時為 `5s`）。Pingclair 會在取得 `max_connections` 許可或建立工作階段任務前拒絕未受信任的傳輸對端，在 TLS ClientHello 預讀前移除 PROXY 標頭（不計入 `bytes_received` 與 `l4_bytes_total`），並將正規化後的用戶端位址傳給 `blocked_ips`、`remote_ip` 匹配器、存取記錄與出站 `proxy_protocol` 串接。標頭解析錯誤與逾時會記錄於 `l4_preread_failures_total{reason="proxy_protocol"}`。

使用 `trusted_proxies cloudflare` 時，Layer 4 會與 HTTP 共用同一個去重後的 `ArcSwap` CIDR 來源，且在初始快照為空時維持 fail closed。

## 🪪 以 PROXY protocol 轉送用戶端位址

若要在轉送原始 TCP 流量到 Stalwart 等後端伺服器時保留用戶端來源 IP，請在
`proxy` 區塊中將 `proxy_protocol` 設為 `v1` 或 `v2`：

```caddyfile
{
    layer4 {
        0.0.0.0:25 {
            route {
                proxy {
                    proxy_protocol v2
                    upstream 127.0.0.1:10025
                }
            }
        }
    }
}
```

Pingclair 會在連接上游成功後、重播任何預讀的 TLS `ClientHello` 或用戶端資料
之前，恰好寫入一次 HAProxy PROXY 標頭。標頭使用已接受 socket 正規化後的對端
與本機目的端點，同時支援 IPv4 與 IPv6 位址，並可搭配靜態 `upstream`（寫在區塊
內或 `proxy` 後方）或 `dynamic a` 來源。

代理產生的 PROXY 標頭受 `proxy_connect_timeout` 上限控制，寫入失敗時會回報為
連線階段失敗或逾時，且不計入 `l4_bytes_total` 與 `upstream_bytes_sent`。

## 📊 觀察 Layer 4 工作階段

全域 `metrics` 會啟用 Layer 4 收集；既有的 HTTP `metrics` 端點會提供這些計數器。
監聽器也可以在工作階段結束時寫入一筆存取記錄：

```caddyfile
{
    metrics
    layer4 {
        :8443 {
            log {
                output file /var/log/pingclair/layer4-access.log
                format json
            }

            route {
                proxy 127.0.0.1:9443
            }
        }
    }
}

http://127.0.0.1:9090 {
    metrics /metrics
}
```

`l4_*` 指標系列報告連線、作用中工作階段、位元組、持續時間、預讀失敗、上游連線失敗、
DNS 重新整理、位址嘗試，以及（在 `v0.3.0-alpha.8` 之後的 `main`）主動集區健康度
量表與探測計數器（`l4_upstream_health` 與 `l4_health_probes_total`）。監聽器選項與
匹配器形式見[指令參考](/zh-TW/reference/directives/#layer4)。

## 🧪 驗證與測試

替換執行中的設定之前，先驗證檔案：

```bash
pingclair validate /etc/Pingclair/Pingclairfile
```

以此檔案啟動 Pingclair：

```bash
sudo pingclair run -c /etc/Pingclair/Pingclairfile
```

當設定只包含 `layer4` 監聽器（或純明文 HTTP 網站）而沒有任何監聽器終止 TLS 時，
啟動程序會記錄 `🔐 No listener terminates TLS; certificate store, ACME, and renewal are not initialized`，
並略過開啟憑證儲存區，使純 Layer 4 轉送服務可在唯讀檔案系統環境下執行。

後端 TLS 服務在 `127.0.0.1:9443` 監聽時，使用下列命令要求路由名稱：

```bash
openssl s_client \
  -connect 127.0.0.1:8443 \
  -servername app.example.com \
  -quiet </dev/null
```

輸出會顯示後端提供的憑證鏈。Pingclair 轉送加密位元組，不會在此監聽器提供自己的
憑證。測試完成後，停止前景程序並執行 `sudo pc service start`。

## 🔁 重新載入與監聽器變更

重新載入會對新的 Layer 4 連線套用路由變更。已建立的通道保留開始時使用的路由、
上游 socket、緩衝與限制。

變更監聽位址、HTTP 或 Admin 連接埠重疊、`max_connections` 值，或（在 `v0.3.0-alpha.8`
之後的 `main`）`max_connections_per_ip`、`proxy_upload_rate`、`proxy_download_rate` 時，
需要重新啟動（`409 restart_required`）。重新載入失敗時，先前的 Layer 4 設定會繼續服務。

## ⚠️ 失敗模式

- **沒有符合的路由：** Pingclair 關閉 TCP 連線。
- **預讀逾時或超出上限：** Pingclair 關閉連線，不會改用後備上游。
- **動態位址池沒有可用位址：** 該路由的新連線會被拒絕。
- **本機 descriptor 或記憶體耗盡：** 本機代理無法建立 socket 時，不會因此把健康的
  後端標記為不可用。
- **監聽器已被占用：** 啟動失敗，不會把監聽器移到其他連接埠。

## 🚫 Alpha 邊界

Layer 4 不支援 TLS 終止，也不支援透過 `layer4` 的萬用字元 SNI 比對。UDP 轉送、Linux
`proxy_bind transparent`、搭配 `lb_policy` 的多上游集區、主動 `health_check`、
`proxy_upload_rate`、`proxy_download_rate` 與 `max_connections_per_ip` 已合入
`v0.3.0-alpha.8` 之後的 `main`，等待下次發行。

每個監聽器區塊指定一個位址，路由區塊內只有一個 `proxy` 處理常式。語法沿用 caddy-l4
`layer4` 區塊的結構，但這是刻意限定範圍的子集，不是完整的 caddy-l4 相容性。不支援的
選項會在驗證時被拒絕。

## 🧭 相關頁面

- [Pingclairfile](/zh-TW/reference/pingclairfile/)：全域選項與網站區塊的檔案結構。
- [指令參考](/zh-TW/reference/directives/#layer4)：監聽器選項、匹配器、記錄與指標。
- [專案狀態](/zh-TW/project/status/)：此預覽版的已知限制。
