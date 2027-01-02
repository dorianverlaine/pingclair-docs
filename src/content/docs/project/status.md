---
title: Project status
h1_emoji: '📌'
description: What the v0.3.0-alpha.8 preview supports, what it refuses by design, which limitations remain, and how to prepare for an upgrade.
---

This page identifies the behavior and known limitations of
**v0.3.0-alpha.8**, the eighth preview of the 0.3 line. Read it before using the
preview outside a development or staging deployment.

## 📌 The 0.3.0-alpha.8 preview

`v0.3.0-alpha.8` is a prerelease. The latest stable release remains
**v0.2.6**, and `latest` installation and container tags continue to follow
stable releases. The [changelog](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md)
records the complete changes and upgrade notes.

The 0.3 preview series adds:

- raw TCP routing under a global `layer4` block, with TLS ClientHello SNI and
  ALPN matching, source-IP matching, static and dynamic A/AAAA upstreams, and
  bounded forwarding (`alpha.1`);
- Layer 4 connection admission, session logs, and `l4_*` metrics (`alpha.1`);
- mirrored Caddyfile behavior for site-address and HTTPS-port validation,
  `map`, `invoke`, request-scoped access-log fields, and `reverse_proxy` inside
  `handle_errors` (`alpha.1`);
- dynamic `trusted_proxies cloudflare` CIDR fetching, GeoIP matching
  (`maxmind_geolocation`), and GeoIP variables (`geoip2` and `geoip2_vars`)
  (`alpha.2`);
- Unicode IDN normalization to lowercase ASCII A-labels, synchronous
  `pc service reload` over `/run/pingclair/control.sock`, and third-party Caddy
  module diagnostics including `pingclair adapt --report` (`alpha.2`);
- `allow_empty` validation for empty configurations, lazy TLS certificate store
  initialization when no listener terminates TLS, and transport fixes across
  HTTP/1.1, HTTP/2, and HTTP/3;
- the in-process `jwt` HTTP authentication handler, with HMAC secrets, static
  keys, or a background-polled JWKS, and verified claims exposed to handlers
  (`alpha.3`);
- the complete DNS-01 driver family: Route 53, DigitalOcean, Hetzner, deSEC,
  DuckDNS, RFC 2136 with TSIG, and external hook scripts (`alpha.3`); and
- the HTTP/1.1 `Connection`-header hardening described in
  [GHSA-689v-hjff-432m](https://github.com/dorianverlaine/pingclair/security/advisories/GHSA-689v-hjff-432m)
  (`alpha.3`);
- request-path security hardening across forwarded IPv4-mapped client
  addresses, `CF-Connecting-IP` rebuilding, fixed Prometheus `method` labels,
  `jwt { from_header … }` access-log redaction, FastCGI encoded-separator
  refusal, `101` hop-by-hop filtering, and `try_files` / `file_server { hide … }`
  path normalization (`alpha.4`);
- template-formatted access logs (`format transform`) and the bounded
  route-scoped `trace` request/response inspector (`alpha.5`);
- outbound HAProxy PROXY protocol v1 and v2 headers on Layer 4 `proxy` routes
  and `reverse_proxy` HTTP transports (`alpha.5`); and
- bounded streaming response-body replacement (`replace` and `replace_status`)
  fused ahead of compression across HTTP/1.1, HTTP/2, and HTTP/3 (`alpha.5`);
- issuer-scoped three-file public ACME certificate layout
  (`certificates/<issuer_key>/<site>/<site>.{crt,key,json}`) with idempotent
  startup migration (`alpha.6`);
- optional global `cert_export_dir <path>` atomic PEM pair export
  (`fullchain.pem` and `privkey.pem`) (`alpha.6`); and
- custom ACME CA directories, trust roots, and alternate chain selection via
  `acme_ca`, `acme_ca_root`, `preferred_chains`, and per-site
  `tls { ca; ca_root; preferred_chains }` (`alpha.6`);
- security hardening and fail-closed defaults covering response-cache dynamic
  header isolation, `proxy_protocol` with HTTP/3, plaintext listeners on
  `tls.client_auth` servers, plaintext remote Admin API binding, required JWT
  `issuer`/`audience` rules, injective `-<16hex>` ACME issuer directory keys,
  and supply-chain attestations (`alpha.7`);
- shared response caching on HTTP/3 reusing the in-memory store, eviction
  budget, predictor, lock, and `/cache/purge` API (`alpha.8`);
- named read-only filesystem backends (`filesystem <name> local|s3`), route
  shorthand `fs <name>`, and `file_server { fs <name> }` (`alpha.8`);
- shared S3 and Redis TLS storage backends (`storage s3` and `storage redis`)
  alongside block-form `storage file_system { root <path> }` (`alpha.8`);
- zero-drop process restarts with `systemd` `LISTEN_FDS` socket activation via
  `pingclair.socket` (`alpha.8`);
- inbound HAProxy PROXY protocol v1 and v2 parsing on Layer 4 TCP listeners,
  including `trusted_proxies cloudflare` (`alpha.8`); and
- outbound post-quantum TLS key exchange (`X25519MLKEM768`), macOS and FreeBSD
  `x86_64` release artifacts with target-triple filenames and Cosign
  `.pem`/`.sig` signatures, IP-literal certificates without SNI, `0700` TLS
  store directories, `trust_pool file` path parsing, `dns exec` environment
  blocking, wildcard header deletion, `205` body stripping, `5xx` error
  variables, bare `{name}` `map` shorthand, `adapt --report` unknown directive
  reporting, `http://` Admin URL handling, FastCGI `split` validation, and
  default DNS-01 propagation waiting (`alpha.8`).

## ✅ What the preview supports

| Area | Support |
| --- | --- |
| HTTP | HTTP/1.1, HTTP/2, and HTTP/3 from one configuration, including streaming `replace`, `replace_status`, and shared HTTP/3 response caching. |
| TLS | Public ACME certificates, custom ACME CAs with trust roots and `preferred_chains`, three-file issuer-scoped storage (`0700` directories, injective issuer keys), shared `storage s3` and `storage redis` backends, optional `cert_export_dir` PEM export, IP-literal certificates without SNI, a persistent internal authority, manual certificate files, and TLS passthrough on Layer 4 listeners; certificate storage is initialized only when a listener terminates TLS. |
| Static files | Compression, ranges, conditional requests, precompressed files, Markdown negotiation, named `local` and read-only `s3` filesystem backends, and `fs <name>` selection. |
| Reverse proxy | Multiple upstreams, load-balancing policies, health checks, retries, circuit breakers, bounded overload queues, shared H1/H2/H3 response caching, outbound post-quantum TLS (`X25519MLKEM768`), outbound `proxy_protocol` v1/v2, and `trusted_proxies cloudflare`. |
| FastCGI | `php_fastcgi` on HTTP/1.1, HTTP/2, and HTTP/3. |
| Layer 4 | TCP routing by TLS SNI, ALPN, or source address; inbound `proxy_protocol` v1/v2 with static or `cloudflare` trusted peers; static and dynamic DNS upstreams; outbound `proxy_protocol` v1/v2; bounded admission and relay; logs and metrics. |
| Observability | Structured JSON and `format transform` access logs, route-scoped `trace` logs, process logs, and Prometheus metrics for HTTP and Layer 4. |
| Administration | Admin API reads, configuration loading, reload, synchronous `pc service reload`, and zero-drop restarts via `systemd` `LISTEN_FDS` socket activation. |
| Configuration | Caddyfile structure, with `jwt`, `maxmind_geolocation`, `geoip2`/`geoip2_vars`, `filesystem`/`fs`, IDN normalization, `{ allow_empty }` opt-in for idle configs, and nginx names where Caddy has no equivalent. |

## 🛡️ Names the server refuses by design

The Pingclairfile accepts the Caddyfile forms listed in the
[directive reference](/reference/directives/). A recognized name that this
build does not implement is refused during validation, with the missing feature
named in the error. It is not accepted as a no-op.

Important boundaries:

- Third-party Go Caddy modules cannot be loaded, and the native Caddy JSON
  application schema is not available. Roughly 40 common third-party module
  directives, global options, and matchers are recognized and answered
  with a built-in equivalent or alternative, tracking issue, out-of-process
  pattern, or refusal reason instead of an unknown-directive error;
  `pingclair adapt --report` lists every matching directive across a file or
  directory in one pass.
- On-demand TLS (`on_demand_tls` and `tls { on_demand }`) remains refused by
  design. Custom ACME directories, trust roots, and `preferred_chains` are
  supported as listed in the directive reference.
- The current release does not forward HTTP request trailers. Zero-drop
  process restarts require `pingclair.socket` (`systemd` `LISTEN_FDS` socket
  activation); installations without it fall back to normal listener binding.
- The Layer 4 block is a bounded TCP and UDP subset. It is not full caddy-l4
  syntax compatibility.

## 🕒 On `main` pending the next release

The changes below merged on `main` after `v0.3.0-alpha.8` and are not yet part
of a tagged release:

- **ACME External Account Binding and `issuer acme` (`#456` / `#425`):**
  global `acme_eab { key_id; mac_key }`, flat `tls { eab … }`, and the
  `tls { issuer acme { … } }` subset with `[redacted]` secret masking and
  `restart_required` reload detection.
- **ACME Renewal Information (ARI, RFC 9773, `#458` / `#426`):** `renewalInfo`
  polling, `replaces` order linking with one-shot fallback, `Retry-After`
  clamping (`5m`–`24h`, default `6h`), and unexpired-certificate fallback
  during handshake renewal failures.
- **TLS-ALPN-01 challenge responder (RFC 8737, `#461` / `#427`):** default
  HTTP-01 with TCP TLS-ALPN-01 (`acme-tls/1`) fallback, `disable_http_challenge`,
  `disable_tlsalpn_challenge`, dedicated strict-ALPN `alt_tlsalpn_port`
  responder, and shared-storage locked digest-checked cleanup.
- **Layer 4 Linux transparent source-IP binding (`#453` / `#418`):**
  `proxy_bind transparent` using `IP_TRANSPARENT`/`IPV6_TRANSPARENT` and
  `IP_BIND_ADDRESS_NO_PORT`.
- **Layer 4 multi-upstream pools (`#454` / `#419`):** `upstream` pool entries
  with `weight` and `max_connections`, `lb_policy` (`round_robin`,
  `least_conn`, `ip_hash`, `random`), and connect-only failover.
- **Layer 4 active background health checks (`#460` / `#420`):** TCP and
  bounded 64 KiB HTTP/1.1 probes, `rise`, `fall`, `terminate_on_unhealthy`, and
  `l4_upstream_health` / `l4_health_probes_total` metrics.
- **Layer 4 byte-rate limits and per-source caps (`#455` / `#421`):**
  `proxy_upload_rate`, `proxy_download_rate`, `max_connections_per_ip`
  (`l4_admission_rejections_total` before spawn without inbound
  `proxy_protocol`, or `connection_limit` / `429` after header parsing with
  inbound `proxy_protocol`), and strict TCP-only UDP validation.
- **HTTP and proxy fixes (`#452` / `#207`, `#457` / `#296`, `#459` / `#257`):**
  HTTP/2 `103 Early Hints` forwarding, HTTP/1 known-`Content-Length` per-chunk
  streaming flush, and fail-closed `501` rejection for undeclared HTTP/1
  chunked request trailers.

## 🔌 Layer 4 boundaries

Layer 4 listeners relay TCP streams and, on `main` after `v0.3.0-alpha.8`, UDP
datagrams (`udp/` listeners). Limits that remain on `v0.3.0-alpha.8` include:

- UDP sessions use `remote_ip` matching only, with no PROXY protocol, dynamic
  upstreams, pools, health checks, rate limits, per-IP caps, or `proxy_bind transparent`;
- no TLS termination;
- no wildcard SNI matcher in `layer4`;
- one listener address per block; and
- one `proxy` handler per route.

Multi-upstream pools, `lb_policy`, active health checks, rate limits, per-source
caps, and Linux `proxy_bind transparent` are on `main` pending the next release
(`#453`, `#454`, `#455`, `#460`).

## ⚠️ Other known limitations

- In `v0.3.0-alpha.8`, a response body with a declared length is flushed at
  completion on HTTP/1.1 (SSE and `flush_interval -1` routes stream). Fixed on
  `main` pending the next release (`#457` / `#296`).
- In `v0.3.0-alpha.8`, an undeclared HTTP/1 request trailer is discarded, which
  can lose an `aws-chunked` checksum. Fixed on `main` pending the next release
  by rejecting undeclared chunked request trailers with `501` (`#459` / `#257`).
- In `v0.3.0-alpha.8`, an upstream `103 Early Hints` reaches HTTP/1.1
  clients while the HTTP/2 path drops it (HTTP/3 skips interim responses by
  design). Fixed on HTTP/2 on `main` pending the next release (`#452` / `#207`).
- OpenTelemetry tracing remains unshipped pending an overhead measurement
  ([#341](https://github.com/dorianverlaine/pingclair/issues/341)).

<span id="-known-defects-in-023"></span>

## 🔁 Upgrading to the preview

The default installer keeps selecting the latest stable release. Follow
[Upgrading and removing](/start/upgrade/) to install the exact
`v0.3.0-alpha.8` binary or container tag, validate a staged configuration, and
retain a rollback path.

## 🐛 Reporting a defect

Report defects and documentation errors on the
[Pingclair issue tracker](https://github.com/dorianverlaine/pingclair/issues).
Report suspected security vulnerabilities privately through the
[security policy](https://github.com/dorianverlaine/pingclair/blob/main/.github/SECURITY.md);
do not open a public issue for them.

## 📚 Related pages

- [CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md):
  release changes and upgrade notes.
- [Layer 4 guide](/guides/layer4/): TCP routing configuration and boundaries.
- [Architecture](/concepts/architecture/): HTTP and Layer 4 execution paths.
