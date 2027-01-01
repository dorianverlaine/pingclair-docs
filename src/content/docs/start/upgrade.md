---
title: Upgrading and removing
h1_emoji: '🧹'
sidebar:
  order: 5
description: Install the v0.3 alpha preview without replacing the stable channel, validate an existing configuration, preserve the certificate store, and plan rollback.
---

Version **v0.3.0-alpha.8** is a preview of the 0.3 line. The latest stable
release remains **v0.2.6**, and the default installer and `latest` container
tag continue to follow stable releases.

Read the complete
[Before you upgrade list](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md#️-before-you-upgrade)
before replacing a binary. Use a staging deployment first, keep the current
binary and complete TLS store, and retain a configuration that the stable
binary can load.

## ⚠️ What changes in the preview

| Area | What to review |
| --- | --- |
| Empty configurations | Configurations without HTTP sites, `layer4` listeners, or an enabled Admin API are refused during validation unless `{ allow_empty }` is explicitly set. |
| Trusted proxies & GeoIP | `trusted_proxies cloudflare` fetches Cloudflare CIDR ranges dynamically, and `maxmind_geolocation`, `geoip2`, and `geoip2_vars` add offline `.mmdb` matching and lookup variables without third-party Go modules. |
| Unicode IDNs & module diagnostics | Valid internationalized domain names normalize to lowercase ASCII A-labels, `adapt --report` inventories unimplemented third-party Caddy modules, and `list-modules` emits `caddy_module` counterparts. |
| Lazy certificate storage | Deployments where no listener terminates TLS skip opening `PINGCLAIR_TLS_STORE`, constructing ACME managers, and starting background renewal. |
| Service reload & DNS-01 | `pc service reload` runs synchronous `pingclair service apply-reload` over `/run/pingclair/control.sock`, and `tls { dns <provider> … }` supports Cloudflare, Alibaba Cloud, DNSPod, Route 53, DigitalOcean, Hetzner, deSEC, DuckDNS, RFC 2136, and `exec` without a separate `auto` option. |
| Authentication & observability | Native `jwt` verifies HMAC/RSA/EC/EdDSA tokens in-process, `format transform` writes redacted template access logs, and `trace` logs bounded request/response prefixes. |
| Outbound PROXY protocol | `layer4` `proxy` routes and `reverse_proxy { transport http { proxy_protocol v1\|v2 } }` emit HAProxy PROXY v1 or v2 headers before TLS ClientHello or HTTP bytes. |
| Streaming body replacement | `replace` and `replace_status` rewrite bounded plaintext streams ahead of compression across HTTP/1.1, HTTP/2, and HTTP/3; handlers configured before `encode` are refused at load time. |
| TLS storage & PEM export | Public ACME certificates automatically migrate at startup into `certificates/<issuer_key>/<site>/<site>.{crt,key,json}` (keeping `.json.migrated` backups), and optional `cert_export_dir <path>` writes plain `fullchain.pem`/`privkey.pem` copies. |
| Custom ACME CAs & toolchain | Global `acme_ca`, `acme_ca_root`, and `preferred_chains` plus per-site `tls { ca; ca_root; preferred_chains }` support private and custom ACME directories; building from source now requires Rust `1.100+`. |
| Linux tarball requirements | Release tarballs are dynamically linked on Ubuntu 24.04 (`glibc` 2.39+ and GNU C++ runtime). Older hosts and minimal containers should use the container image or build from source. |
| Security hardening (`alpha.7`, breaking) | `reverse_proxy { cache }` rejects non-static `header_up` placeholders, `headers_up_replace`, `subrequest.copy_headers`, and preceding `request_header`/`copy_headers` mutations; `proxy_protocol` listeners reject `h3`; `tls.client_auth` rejects plaintext listeners on the same server; non-loopback plaintext Admin API binding is refused unless `insecure_allow_plaintext_remote_admin: true` is set in JSON; `jwt` requires `issuer` and `audience` unless opted out; and `64:ff9b::/96` is removed from the default Layer 4 dynamic DNS public unicast policy. |
| ACME issuer directory keys (`alpha.7`, migration) | `acme_issuer_key` appends a 16-hex-character SHA-256 suffix (`<host>-directory-<16hex>`). Existing on-disk ACME account and certificate directories without that suffix do not match automatically; rename them or allow re-issuance on upgrade. |
| HTTP/3 response cache (`alpha.8`) | `reverse_proxy { cache { … } }` shares the in-memory store, eviction budget, predictor, lock, and `/cache/purge` API across HTTP/1.1, HTTP/2, and HTTP/3. |
| Named filesystems & shared TLS storage (`alpha.8`) | Global `filesystem <name> local\|s3` and `fs <name>` / `file_server { fs <name> }` serve named local and read-only S3 backends; `storage s3` and `storage redis` persist ACME and TLS state across nodes. |
| Zero-drop restarts & Layer 4 PROXY protocol (`alpha.8`) | `pingclair.socket` enables `systemd` `LISTEN_FDS` socket activation for zero-drop restarts; Layer 4 TCP listeners accept inbound `proxy_protocol` v1/v2 with static ranges or `trusted_proxies cloudflare`. |
| Outbound PQ TLS & release expansion (`alpha.8`) | Outbound TLS peers enable `X25519MLKEM768` hybrid post-quantum key exchange; releases publish target-triple archives for Linux, macOS, and FreeBSD `x86_64` with Cosign `.pem`/`.sig` signatures; TLS store directories are restricted to `0700`. |
| Layer 4 | A global `layer4` block adds raw TCP routing by TLS SNI, ALPN, and source address, with static or dynamic DNS upstreams. Existing HTTP configurations do not need a Layer 4 block. |
| Caddyfile validation | Site addresses and TLS placement follow the current Caddyfile rules more closely. A configuration that places plaintext on the HTTPS port, or combines a scheme and port inconsistently, is refused at load. |
| Error routes | `reverse_proxy` can now serve from `handle_errors`. Review an error route that previously relied on a static `respond`. |
| Variables and logs | `map`, `invoke`, `log_append`, and `log_name` add request-scoped values and access-log fields. Existing routes continue to use their previous configuration. |
| Route proxies | Each `reverse_proxy` in a `route` block reaches the upstream named by that block. A configuration that appeared to use several upstreams but always reached the first now behaves as written. |
| Formatting | `pingclair fmt` preserves comments and formats the source text. Review its output before overwriting a production file. |
| HTTP/3 | Malformed transport and HTTP/3 inputs receive protocol close messages instead of waiting for timeout. No configuration change is required. |
| Lifecycle | Stalled request-body writes and upgraded half-closes now end at their configured boundary. A complete upstream response that already arrived remains valid. |

The alpha adds Layer 4; existing HTTP directives are not removed. Always run the
new binary's `validate` against the deployment's actual configuration.

## 📦 Install the preview

The installer follows the R2 prerelease channel when passed `--prerelease`.
It verifies the selected archive against the SHA-256 in that channel:

```bash
curl -fsSL https://releases.pingclair.com/pingclair/install.sh | sudo bash -s -- --prerelease
```

The current channel names `v0.3.0-alpha.8`. The installer preserves the existing
configuration and TLS store. [Install](/start/install/#-install-the-preview)
describes the shared installer behavior. If R2 is unavailable, the installer
falls back to the newest GitHub prerelease and verifies its checksum file.

For containers, pin the exact prerelease tag:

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

`latest` does not advance to an alpha, beta, or release candidate.

## 📦 Preserve the previous installation

Back up the configuration, current binary, and complete TLS store before
installing the preview. Preserve ownership and protect backups containing
private keys.

The installer preserves `/etc/Pingclair/Pingclairfile`, the certificate store
under `/var/lib/pingclair/.local/share/pingclair`, and the site files. A
configured `storage file_system` path takes precedence over the default store.

Keep the stable `v0.2.6` binary and its matching configuration. A preview
configuration may use directives that the stable binary cannot load.

## 🛡️ Check before switching

Run the preview binary's `validate` against the production file while the old
binary remains installed:

```bash
./pingclair validate /etc/Pingclair/Pingclairfile
```

The validating user must be able to read every certificate and key named by the
file. A successful validation opens no listeners and does not prove the
deployment's DNS, firewall, or Layer 4 backend routing.

In staging, test the HTTP protocols used by the deployment and every new Layer
4 listener. For Layer 4, confirm that the intended SNI or source address selects
the expected upstream and that the upstream performs the TLS handshake.

## ⏪ Roll back

Stop the preview service, restore the previous binary, configuration, and TLS
store with their original ownership, then validate with the restored binary
before starting it.

Do not overwrite a running certificate store with a partial backup. Keep the
preview's configuration separate from the stable configuration until the
rollback decision is complete.

## 🧹 Remove the installation

```bash
sudo pc service stop
sudo systemctl disable pingclair
sudo rm /etc/systemd/system/pingclair.service
sudo systemctl daemon-reload
sudo rm /usr/local/bin/pingclair /usr/local/bin/pc
```

These commands preserve `/etc/Pingclair`, `/var/lib/pingclair`, and
`/var/log/pingclair`, including certificates and site files. Delete retained
data only when it is no longer needed for reinstall or rollback.

<span id="️-what-changes-in-020"></span>

## 🕰️ Upgrading from 0.1.x or 0.2

The [0.2.0 Before you upgrade section](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md#️-before-you-upgrade)
remains the reference for routing order, path normalization, listener binding,
client identity, compression, cache, Admin API, metrics, TLS, upstream, and
lifecycle changes introduced by the 0.2 line. Validate the existing file with
the preview binary and keep a stable rollback before applying those changes.

## 🧭 Next steps

- [Install](/start/install/): stable and preview installation paths.
- [Layer 4 guide](/guides/layer4/): TCP routing configuration and boundaries.
- [Project status](/project/status/): known limitations in the preview.
