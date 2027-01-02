---
title: Route TCP with Layer 4
h1_emoji: '🔌'
sidebar:
  order: 6
description: Route raw TCP connections by TLS ClientHello SNI or ALPN and source IP, relay UDP datagrams with bounded sessions, use dynamic DNS, and observe Layer 4 sessions.
---

Layer 4 routing forwards a raw TCP connection without terminating TLS. Pingclair
reads the beginning of a TLS ClientHello when a route needs SNI or ALPN
metadata, selects one route, replays the bytes it read, and relays both
directions without interpreting the application protocol.

This guide describes the Layer 4 support introduced in **v0.3.0-alpha.1**. The
configuration uses a Caddy-style `layer4` block; forwarding limits use nginx
stream terminology and semantics.

## 🧾 Before you start

- Pingclair `v0.3.0-alpha.1` or newer on Linux
  ([Install](/start/install/)).
- A TCP service that accepts TLS itself. The examples use
  `127.0.0.1:9443`.
- A listener port that is not used by an HTTP site, the Admin API, or another
  process. The examples use port `8443`.
- The service stopped while you edit its configuration:
  `sudo pc service stop`.

## 🧠 How Layer 4 routing works

Pingclair accepts a TCP connection, applies the global and listener source-IP
block lists, prereads a bounded TLS ClientHello when a route requires it,
selects the first matching route, and connects to that route's upstream. The
preread bytes are written to the upstream in their original order before any
unread client bytes are relayed.

TLS is not terminated. The upstream receives the client's ClientHello and
performs the handshake. HTTP headers, HTTP/2 frames, HTTP/3 packets, and other
application-protocol content remain opaque bytes at this layer.

## 📌 Syntax compatibility

The configuration follows the shape of a caddy-l4 `layer4` block. This table
identifies the forms that `v0.3.0-alpha.8` accepts:

| Form | Support |
| --- | --- |
| `layer4 { … }` in global options | Supported. |
| An address block such as `:8443 { … }` | Supported with one numeric IP address and port per block. |
| `@name tls`, `sni`, `alpn`, and `remote_ip` | Supported for TLS presence, exact SNI values, case-sensitive ALPN identifiers, and IP or CIDR peer matches. |
| `route [@name …] { proxy … }` | Supported. Routes follow declaration order and the first match wins. |
| `proxy host:port` | Supported with one static source. A static hostname is resolved at load or reload. |
| `proxy { upstream host:port; proxy_protocol v1\|v2 }` / `proxy host:port { proxy_protocol v1\|v2 }` | Supported for outbound HAProxy PROXY protocol v1 or v2 headers on static `upstream` or `dynamic a` routes. |
| `proxy { proxy_bind transparent }` | Supported on Linux TCP listeners on `main` after `v0.3.0-alpha.8`. Refused on non-Linux hosts and `udp/` listeners. See [Bind the client source address on Linux](#-bind-the-client-source-address-on-linux). |
| `proxy { upstream <addr> [weight <n>] [max_connections <n>]; lb_policy …; health_check { … } }` | Supported for static TCP upstream pools on `main` after `v0.3.0-alpha.8`. Refused on `udp/` listeners. See [Balance traffic across upstream pools](#balance-traffic-across-upstream-pools) and [Run active health checks](#-run-active-health-checks). |
| `proxy_upload_rate`, `proxy_download_rate`, `max_connections_per_ip` | Supported on TCP listeners on `main` after `v0.3.0-alpha.8`. Refused on `udp/` listeners. See [Limit byte rates and per-source connections](#-limit-byte-rates-and-per-source-connections). |
| `:8443 proxy_protocol { … }` / `trusted_proxies` | Supported on TCP listeners for inbound HAProxy PROXY protocol v1 and v2 headers, with static ranges, `private_ranges`, or `cloudflare`. |
| An address block such as `udp/:5353 { … }` | Supported for UDP on `main` after `v0.3.0-alpha.8`. The `udp/` prefix follows caddy-l4; `tcp/` is accepted and is the default. See [Relay UDP datagrams](#-relay-udp-datagrams). |
| `proxy udp/host:port` | Required on a `udp/` listener. A `udp/` upstream on a TCP listener, and an upstream without the prefix on a `udp/` listener, are refused. |
| `proxy { dynamic a { … } }` | A Pingclair extension for background DNS refresh. It is not a general caddy-l4 handler. |
| Other caddy-l4 matchers, handlers, and proxy options | Refused during validation. |

Each listener block owns one prebound socket and its own admission count,
forwarding limits, and logger. When the same policy is needed on more than one
address, declare one listener block for each address. Several routes can still
share a single listener.

## 📨 Relay UDP datagrams

A listener whose address starts with `udp/` binds a UDP socket and relays
datagrams in both directions. It is available on `main` after **v0.3.0-alpha.8**. The
relay does not interpret the payload, so it carries DNS, syslog, WireGuard, or
any other datagram protocol.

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

Pingclair keeps one session for each client address and port. The first
datagram from a client selects the first matching route, opens one UDP socket
connected to that route's upstream, and records the session. Later datagrams
from the same client use the same upstream socket, so the upstream sees one
stable source address for the client. The session ends after `proxy_timeout`
without a datagram in either direction; the next datagram from that client
opens a new session and a new upstream socket.

| Option | UDP meaning |
| --- | --- |
| `max_connections` | Maximum live client sessions on this listener. UDP listeners share a separate process-wide ceiling of 4096 sessions, so a flood of spoofed sources cannot exhaust TCP admission. A datagram from a new client beyond either limit is dropped. |
| `proxy_timeout` | Idle timeout of one session. The value must be positive. A `udp/` listener defaults to `30s` in a Pingclairfile and in JSON. |
| `proxy_buffer_size` | Largest datagram relayed, at most 65507 bytes. Larger datagrams, from a client or from the upstream, are dropped rather than truncated. |
| `log` | One stream access record for each ended session. |

Memory is bounded by the session limits: each session holds one upstream socket
and one reply buffer of `proxy_buffer_size + 1` bytes (the extra byte detects
truncated replies), and Pingclair does not queue datagrams. When a socket cannot
accept a datagram immediately, Pingclair drops it, as UDP permits. Only
`remote_ip` matchers apply, because UDP has no ClientHello. Each session uses
one file descriptor, each listener holds two (a receive socket and a cloned reply
handle), and the startup descriptor warning counts them.

UDP source addresses are unauthenticated, and replies go to the source address.
A relay in front of an amplifying service such as DNS can be used for
reflection, so restrict the listener with `remote_ip` routes. One listener
configured with `max_connections 4096` can fill the process-wide UDP ceiling and
starve other UDP listeners, though TCP admission remains isolated. Shutdown ends
UDP sessions without draining them, recording them as `cancelled` with their
final byte counts before exit.

Pingclair refuses TCP-only options on a `udp/` listener by name instead of
ignoring them: `tls` matchers (including unused definitions in a
Pingclairfile), `preread_timeout`, `preread_buffer_size`,
`proxy_connect_timeout`, `proxy_half_close`, `proxy_upload_rate`,
`proxy_download_rate`, `max_connections_per_ip`, inbound and outbound
`proxy_protocol`, `trusted_proxies`, `proxy_bind transparent`, `dynamic a`
upstreams, multi-upstream pools, `lb_policy`, and `health_check`. JSON
configurations receive the same validation (`validate_udp_options` and
`PreparedUdp::prepare`), except that explicit TCP-only scalar fields equal to
their TCP defaults (such as `proxy_half_close: false`) are accepted so
serialized configurations remain round-trippable. An upstream that resolves to
the listener's own address is refused at load time because it would relay each
datagram back to itself. Loops through two or more UDP listeners are refused as
well, and because UDP upstreams resolve only at load or reload, any external hop
that forwards back to a listener is bounded by the session limits.

Replies leave from the listener's own socket. On a host with several addresses,
bind the listener to a specific address (`udp/192.0.2.10:5353`) so that replies
carry the address the client contacted. A UDP listener and a TCP listener can
use the same port number. A UDP listener cannot share its address with another
UDP listener or with the UDP socket of an HTTP/3 site; validation refuses both.

A reload applies route changes to new sessions; established sessions keep their
upstream socket. Changing a UDP listener's address or limits requires a
restart. The `l4_*` metric families (including
`l4_upstream_connect_failures_total` for dial failures) and stream access
records (`protocol: "UDP"`) also cover UDP sessions; their `listener` label
uses the normalized address `udp/<address>` (for example, `udp/[::]:5353`).

## 🔌 Route TLS by SNI

The following configuration sends TLS connections for
`app.example.com` to a backend that terminates TLS:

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

`tls sni` compares the complete Server Name Indication value without regard to
ASCII letter case. Valid Unicode IDNs configured in `tls sni`, static `proxy`
hostnames, or `dynamic a` normalize to canonical lowercase ASCII A-labels
(`xn--...`) at load and validation time while still requiring exact names
without wildcards or regular expressions. A connection with another SNI value
does not match this route.

An `alpn` condition is case-sensitive:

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

Conditions in one matcher block are combined with AND. A route that names
several matcher sets combines those sets with OR.

## 🧭 Add a source-address route and fallback

`remote_ip` matches the TCP peer. It does not use forwarding headers:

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

Routes are evaluated in declaration order. The unconditional final route
matches every connection that earlier routes did not claim. When no route
matches, Pingclair closes the connection.

Do not treat a preread timeout as a fallback. A connection that does not send a
complete ClientHello within `preread_timeout` is closed.

## ⏱️ Set forwarding limits

Listener settings appear before the routes:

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

| Setting | Default | Behavior |
| --- | --- | --- |
| `max_connections` | `1024` | Concurrent sessions admitted on this listener. The accepted range is 1 through 4096. A process-wide limit of 4096 also applies. |
| `max_connections_per_ip` | disabled | Concurrent sessions per canonicalized client IP on TCP listeners (`1`–`4096`, at most `max_connections`). Available on `main` after `v0.3.0-alpha.8`. |
| `preread_timeout` | `30s` | Maximum time to classify one connection. A timeout closes the connection. |
| `preread_buffer_size` | `16k` | Maximum ClientHello bytes retained for classification. |
| `proxy_connect_timeout` | `60s` | Total time allowed for upstream connection attempts. |
| `proxy_timeout` | `600s` | Maximum inactivity between reads or writes in either direction. |
| `proxy_buffer_size` | `16k` | Capacity of each relay direction. |
| `proxy_half_close` | `off` | When enabled, EOF shuts down only the corresponding write direction. |
| `proxy_upload_rate` | disabled | Client-to-upstream byte rate limit on TCP listeners (bytes/s, optional binary `k`/`m`/`g`). Available on `main` after `v0.3.0-alpha.8`. |
| `proxy_download_rate` | disabled | Upstream-to-client byte rate limit on TCP listeners (bytes/s, optional binary `k`/`m`/`g`). Available on `main` after `v0.3.0-alpha.8`. |

Layer 4 sizes use binary `k` and `m` units; byte rates also accept binary `g`.
A duration without a suffix is a number of seconds.

<span id="balance-traffic-across-upstream-pools"></span>

## ⚖️ Balance traffic across upstream pools

On `main` after **v0.3.0-alpha.8**, a TCP `proxy` block can declare multiple
static `upstream` entries with per-member `weight` and `max_connections`,
paired with `lb_policy`:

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

Each `upstream` entry accepts inline options or a block (never both). `weight`
must be `1` through `10000` (default `1`), and `max_connections` is optional
(`1` through `4096`). Upstream pools are mutually exclusive with a positional
`proxy <addr>` and with `dynamic a`.

| `lb_policy` | Selection behavior |
| --- | --- |
| `round_robin` | Default. Weighted round-robin rotation across healthy members with capacity. |
| `least_conn` | Weighted least active connections, compared without floating point. |
| `ip_hash` | Keyed SipHash over the canonicalized client IP across eligible members. |
| `random` | Weighted pseudo-random selection across eligible members. |

When a TCP `connect()` attempt fails, Pingclair fails over to another eligible
healthy member within `proxy_connect_timeout`, trying at most 4 distinct pool
members (`MAX_FAILOVER_MEMBERS = 4`) and at most 4 addresses per member.
Non-final member attempts (and multi-address attempts inside a member) are
capped at `2s` each so one unreachable peer leaves time for failover. Failover
is connect-only: once bytes are forwarded to an upstream, Pingclair never
replays the stream onto a different backend.

## 🩺 Run active health checks

On `main` after **v0.3.0-alpha.8**, static TCP upstream pools support active
background probes inside a `health_check` block:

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

| Subdirective | Default | Bounds and behavior |
| --- | --- | --- |
| `interval` | `10s` | Delay between probe attempts per member (`500ms`–`1h`). |
| `timeout` | `2s` | Total timeout per probe (`100ms`–`interval`). Capped at `interval` when omitted. |
| `rise` | `2` | Consecutive successes required to mark an unhealthy member healthy (`1`–`100`). |
| `fall` | `3` | Consecutive failures required to mark a healthy member unhealthy (`1`–`100`). |
| `http_path` | none | Switches from a TCP connect probe to HTTP/1.1 `GET <path> HTTP/1.1` with `Connection: close`. Must start with `/`, max 2048 bytes, no whitespace or controls. |
| `http_host` | member socket address | Optional `Host` header (1–255 bytes, no whitespace or controls). Requires `http_path`. |
| `http_status` | `200` | Expected HTTP status code (`100`–`599`). Requires `http_path`. |
| `http_body` | none | Substring required in the response body (1–4096 bytes). Requires `http_path`. |
| `terminate_on_unhealthy` | disabled | Bare flag. Closes established sessions connected to a member when it transitions to unhealthy. |

Members start healthy with zero active connections. HTTP probes buffer at most
64 KiB of the HTTP response (status line, headers, and body), and the process
runs at most 32 active health probes concurrently across active and retiring
reload generations. Health checks are refused on `udp/` listeners, positional
single upstreams, and `dynamic a` sources.

Active health checks export two bounded-cardinality Prometheus metrics using
listener addresses and one-based `route` and `member` ordinals (never IPs,
ports, or hostnames):

- `l4_upstream_health{listener, route, member}`: `1` when healthy, `0` when
  unhealthy.
- `l4_health_probes_total{listener, route, member, outcome}`: counter with
  `outcome` set to `ok`, `timeout`, `io_error`, `status_mismatch`, or
  `body_mismatch`.

## 🎭 Bind the client source address on Linux

On `main` after **v0.3.0-alpha.8**, set `proxy_bind transparent` inside a TCP
`proxy` block so the upstream observes the downstream client's source IP:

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

On Linux, Pingclair enables `IP_TRANSPARENT` for IPv4 or `IPV6_TRANSPARENT` for
IPv6 (plus `SO_REUSEADDR`) and sets `IP_BIND_ADDRESS_NO_PORT` on IPv4 (ignoring
`ENOPROTOOPT`) to defer ephemeral port reservation until `connect()`. The host
requires `CAP_NET_ADMIN` or `CAP_NET_RAW` and policy routing (`ip rule` and
`ip route local`) so backend return traffic routes back through Pingclair.

Pingclair probes transparent socket support at load and reload time, refuses
`proxy_bind transparent` on non-Linux hosts and `udp/` listeners, rejects
non-unicast client addresses and cross-family binds (IPv4 client to IPv6
upstream or the reverse), and never falls back to a non-transparent connect.

## 🚦 Limit byte rates and per-source connections

On `main` after **v0.3.0-alpha.8**, TCP listeners support direction-specific
byte-rate pacing and per-source concurrent session caps:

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

- `proxy_upload_rate` and `proxy_download_rate` use a zero-allocation token
  bucket per direction with burst capped at `min(buffer_size, rate, max(rate / 10, 1))`.
  Suffixes `k`, `m`, and `g` denote binary powers of 1024 bytes per second.
- `max_connections_per_ip` keys counters by canonicalized IP (so
  `::ffff:192.0.2.1` and `192.0.2.1` share one bucket) and removes empty entries
  when the last session guard drops. On listeners with inbound
  `proxy_protocol`, the cap applies after header parsing using the trusted
  PROXY-asserted client IP.
- **Without inbound `proxy_protocol`**, `max_connections_per_ip` rejects excess
  connections in the accept loop before spawning a session task: Pingclair
  increments `l4_admission_rejections_total` and does not record
  `connection_limit` / `429` in `l4_connections_total` or the access log.
- **With inbound `proxy_protocol`**, the cap runs inside `serve_admitted`
  after header parsing using the trusted PROXY-asserted client IP: refusals
  record stream outcome `connection_limit` (status `429`) in
  `l4_connections_total` and the access log, and do not increment
  `l4_admission_rejections_total`.
- All three options are TCP-only and are refused on `udp/` listeners.

## 🌐 Use a dynamic DNS source

A `proxy` normally names one static address. A `dynamic a` block resolves an
A or AAAA source in the background and publishes a bounded address pool:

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

`valid` overrides the DNS answer's freshness lifetime. `stale` permits a
previously published snapshot to remain available for at most 300 seconds.
The address policy rejects the complete answer if any address is outside the
allowed set.

A static hostname is resolved only at load or reload. Use `dynamic a` when a
DNS record changes without a configuration reload. Without `allow_ip`, a
dynamic source accepts public unicast destinations only; an internal DNS
source requires an explicit CIDR.

## 🪪 Accept inbound PROXY protocol headers

On a Layer 4 TCP listener, enable inbound HAProxy PROXY protocol v1 and v2
parsing with the `proxy_protocol` listener modifier or block (`v0.3.0-alpha.8`).
Pingclair never inherits HTTP `global.trusted_proxies` on Layer 4 listeners;
every trusted source must be declared on the listener itself:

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

Trusted peers can also be configured using `trusted_proxies [static] <ip|cidr|private_ranges>...`
or a `proxy_protocol { allow <ip|cidr|private_ranges>...; timeout 5s; fallback_policy require }`
block (default header timeout is `5s`). Pingclair drops untrusted transport
peers before acquiring `max_connections` permits or spawning session tasks,
strips the PROXY header before TLS ClientHello preread (excluding it from
`bytes_received` and `l4_bytes_total`), and feeds the canonicalized client
address into `blocked_ips`, `remote_ip` matchers, access logs, and outbound
`proxy_protocol` chaining. Header parse errors and timeouts are recorded under
`l4_preread_failures_total{reason="proxy_protocol"}`.

When `trusted_proxies cloudflare` is used, Layer 4 shares the single
deduplicated `ArcSwap` CIDR feed with HTTP and fails closed while the initial
snapshot is empty.

## 🪪 Forward client addresses with PROXY protocol

To preserve client IP addresses when forwarding TCP traffic to backends such as
Stalwart Mail Server, set `proxy_protocol` to `v1` or `v2` inside a `proxy`
block:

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

Pingclair writes the HAProxy PROXY header once immediately after the upstream
TCP connection succeeds and before replaying any preread TLS `ClientHello` bytes
or client payload. The header encodes the accepted socket's canonicalized peer
and local destination endpoints, supports both IPv4 and IPv6 addresses, and
combines with static `upstream` (written inside the block or after `proxy`) or
`dynamic a` sources.

Proxy-generated PROXY headers are bounded by `proxy_connect_timeout`, are
reported under connect failures/timeouts if writing the header fails, and are
excluded from `l4_bytes_total` and `upstream_bytes_sent`.

## 📊 Observe Layer 4 sessions

Global `metrics` enables Layer 4 collection. The existing HTTP `metrics`
endpoint exposes those counters. A listener can also write one access record
when a session ends:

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

The `l4_*` metric families report connections, active sessions, bytes,
durations, preread failures, upstream connection failures, DNS refreshes,
address attempts, and (on `main` after `v0.3.0-alpha.8`) active pool health
gauges and probe counters (`l4_upstream_health` and `l4_health_probes_total`).
See the [directive reference](/reference/directives/#layer4) for the listener
options and matcher forms.

## 🧪 Validate and test

Validate the file before replacing the running configuration:

```bash
pingclair validate /etc/Pingclair/Pingclairfile
```

Start Pingclair with that file:

```bash
sudo pingclair run -c /etc/Pingclair/Pingclairfile
```

When a configuration defines only `layer4` listeners (or plaintext HTTP sites)
and no listener terminates TLS, startup logs `🔐 No listener terminates TLS;
certificate store, ACME, and renewal are not initialized` and skips opening
the certificate store, allowing a pure Layer 4 relay to run with a read-only
filesystem.

With a TLS backend listening on `127.0.0.1:9443`, request the routed name:

```bash
openssl s_client \
  -connect 127.0.0.1:8443 \
  -servername app.example.com \
  -quiet </dev/null
```

The output shows the certificate chain presented by the backend. Pingclair
forwards the encrypted bytes and does not present its own certificate on this
listener. Stop the foreground process and run `sudo pc service start` when the
test is complete.

## 🔁 Reloads and listener changes

A reload applies route changes to new Layer 4 connections. Established tunnels
keep the route, upstream socket, buffers, and limits with which they started.

Changing a listener address, its HTTP or Admin port overlap, its
`max_connections` value, or (on `main` after `v0.3.0-alpha.8`)
`max_connections_per_ip`, `proxy_upload_rate`, or `proxy_download_rate`
requires a restart (`409 restart_required`). A failed reload leaves the previous
Layer 4 configuration in service.

## ⚠️ Failure modes

- **No matching route:** Pingclair closes the TCP connection.
- **Preread timeout or overflow:** Pingclair closes the connection and does not
  use a fallback upstream.
- **No address in a dynamic pool:** new connections to that route are refused.
- **Local descriptor or memory exhaustion:** a healthy backend is not marked
  unavailable merely because the local proxy could not create a socket.
- **Listener already in use:** startup fails instead of moving the listener to
  another port.

## 🚫 Alpha boundaries

Layer 4 does not support TLS termination or wildcard SNI matching through
`layer4`. UDP relay, Linux `proxy_bind transparent`, multi-upstream pools with
`lb_policy`, active `health_check`, `proxy_upload_rate`, `proxy_download_rate`,
and `max_connections_per_ip` are on `main` after `v0.3.0-alpha.8` pending the
next release.

Each listener block names one address, and each route body contains one `proxy`
handler. The syntax follows the structure of a caddy-l4 `layer4` block, but
this is a deliberately bounded subset rather than full caddy-l4 compatibility.
Unsupported options are refused during validation.

## 🧭 Related pages

- [Pingclairfile](/reference/pingclairfile/): the file structure around global
  options and site blocks.
- [Directive reference](/reference/directives/#layer4): listener options,
  matchers, logging, and metrics.
- [Project status](/project/status/): known limitations in this preview.
