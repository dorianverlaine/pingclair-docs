---
title: Admin API
h1_emoji: '🩺'
description: The Admin API endpoints, how requests are authenticated, how configuration reads and writes behave, and the metric names it exports.
---

The Admin API is an HTTP endpoint on the server process for reading and
replacing the running configuration, checking readiness, and scraping metrics.
`pingclair reload` and `pingclair stop` use it. This page describes
**v0.3.0-alpha.8**.

<span id="-turning-it-on"></span>

## 🔌 Enable the Admin API

The API exists only when the global `admin` option is present, or when
`pingclair run` starts without any configuration file. The default address is
`127.0.0.1:2019`.

```caddyfile
{
    admin 127.0.0.1:2019
}

http://:8080 {
    respond "ok"
}
```

An occupied admin port prevents startup with `failed to bind admin API on ADDR`.
`admin off` disables the Admin API listener. Since `v0.3.0-alpha.7`, binding the
Admin API to a non-loopback address over plaintext HTTP (including bare `:2019`)
is refused by default unless `insecure_allow_plaintext_remote_admin: true` is
set in JSON; bind loopback and tunnel remote access over SSH or TLS. Since
`v0.3.0-alpha.8`, CLI `--address` flags also accept `http://host:port` URLs.

## 🔐 Who may call it

- **With a token**, written as `admin <address> <token>`, every request must
  send `Authorization: Bearer <token>`. A missing or incorrect token receives `401` with
  `WWW-Authenticate: Bearer`.
- **Without a token**, the server logs a warning and admits loopback clients
  only. Other clients receive `403`.
- **`origins` and `enforce_origin`** in an `admin { … }` block restrict which
  browser origins may call the API. A request without an `Origin` header is
  admitted unless `enforce_origin` is set.

Every endpoint below, `/live` and `/ready` included, is behind these checks.

## 🧭 Endpoints

| Method and path | What it does |
| --- | --- |
| `GET /live` | `200` while the process runs, draining included. |
| `GET /ready` | `200` once every listener is bound; `503` before that and from the moment a stop begins. |
| `GET /metrics` | Prometheus text exposition. Empty when metrics collection is off. |
| `GET /config/[path]` | Read the running configuration, or one value inside it. |
| `POST`, `PUT`, `PATCH`, `DELETE /config/[path]` | Change one value and apply the result. |
| `GET` … `DELETE /id/<id>` | The same, addressed by an `@id` field in the document. |
| `POST /load` | Replace the whole configuration. |
| `POST /adapt` | Convert a Pingclairfile to the JSON document, without applying it. |
| `POST /stop` | Stop the process gracefully. |
| `GET /reverse_proxy/upstreams` | The upstream addresses the configuration names, including those inside `handle` blocks. |
| `GET /cache` | Response-cache size against its ceiling. |
| `POST /cache/purge` | Purge one cached URL. The body is `{"host": "…", "path": "…"}`. |

The configuration document is Pingclair's own JSON schema, the one
`pingclair adapt` prints. A Caddy document (`{"apps": …}`) is refused with a
message that names the schema this endpoint takes, and that refusal is a
deliberate boundary rather than a missing adapter: the two documents share no
top-level key and no handler name, so accepting Caddy's JSON would mean a
second configuration surface kept in step with Caddy's module tree. What
`POST /load` does accept besides its own JSON is a **Caddyfile**, sent with
`Content-Type: text/caddyfile` — the format operators keep in git.

## 📄 Reading and writing configuration

- **A missing path reads as `null`.** `GET /config/<path>` for a key or index
  that does not exist answers `200` with the JSON value `null`. Writes to a
  missing path still fail, and the error names the nearest parent.
- **Reads carry a path-qualified `Etag`.** A config write that sends `If-Match` with the value read from the same path is
  applied only if the document has not changed since; otherwise it receives `412`
  and the running document stays unchanged. A write without `If-Match` is
  unconditional. This does not extend conditional writes to `/load` or `/adapt`.
- **Secrets are masked.** Reads show `[redacted]` in place of the admin token,
  DNS provider credentials, ACME EAB `mac_key` values (`acme_eab` and `eab`,
  `main` after `v0.3.0-alpha.8`), basic-auth hashes, FastCGI `env` entries with
  credential-like names, and header values named `Authorization`,
  `Proxy-Authorization`, `Cookie`, `Set-Cookie`, or containing `api-key`,
  `token`, `secret`, or `password`. The stored configuration keeps the real
  values, and a traversal write (`PATCH /config/…`) edits them in place. For
  `acme_eab` and `eab`, placeholder restoration preserves `mac_key` only when
  `key_id` matches the running value or is itself `[redacted]`.
- **A document carrying `[redacted]` as a secret is refused** by `/load` and
  `POST /config`. Restore the original secret values before loading an exported
  document.
- **Reads keep working during a reload.** Each request is answered from one
  published generation of the document. A write concurrent with another reload may
  receive `409`, or `412` for a conditional write; read again and retry.

## 🔁 What a load can change

A load swaps the configuration atomically: a request sees either the old one or
the new one, and a configuration that fails to compile leaves the old one
serving. Changes that need new sockets or a new process-wide policy are refused
with `409` and `restart_required`, and nothing is applied:

- adding or removing a listen address;
- adding a TLS hostname;
- changing a startup-fixed global policy, `metrics` and `trusted_proxies` included;
- changing ACME issuer or challenge options (`ca`, `eab`, `ca_roots`, `preferred_chains`, `disable_http_challenge`, `disable_tlsalpn_challenge`, `alt_tlsalpn_port`) or Layer 4 `proxy_upload_rate`, `proxy_download_rate`, or `max_connections_per_ip` (`main` after `v0.3.0-alpha.8`);
- enabling mutual TLS on a listener that allows session resumption.

A process started without a configuration file is the exception: on Unix, its
first `/load` may add plaintext HTTP listeners. TLS and HTTP/3 listeners need a
file at startup. Reloadable process-log settings are not subject to those startup-policy restrictions.

## 📊 Metrics

Nothing is collected unless the global `metrics` option is set; without it,
`/metrics` and a site's `metrics` route answer `200` with an empty body.
`metrics { per_host }` adds a `host` label for the hosts the configuration
serves, and folds every other `Host` into `other`.

The standard request families use Caddy's names. The families renamed in 0.2.0:

| Before 0.2.0 | From 0.2.0 |
| --- | --- |
| `pingclair_requests_total` | `caddy_http_requests_total` |
| `pingclair_request_duration_seconds` | `caddy_http_request_duration_seconds` |
| `pingclair_request_size_bytes` | `caddy_http_request_size_bytes` |
| `pingclair_response_size_bytes` | `caddy_http_response_size_bytes` |
| `pingclair_response_duration_seconds` | `caddy_http_response_duration_seconds` |
| `pingclair_request_errors_total` | `caddy_http_request_errors_total` |
| `pingclair_admin_http_requests_total` | `caddy_admin_http_requests_total` |
| `pingclair_reverse_proxy_upstreams_healthy` | `caddy_reverse_proxy_upstreams_healthy` |

Histogram `_bucket`, `_sum`, and `_count` series follow their family. The old
names are no longer exported. Metrics without a Caddy equivalent keep their
`pingclair_` names: connections, overload, cache, access-log drops, upstream
timing, errors and retries, dynamic trusted-proxy feed refreshes and staleness
(`pingclair_trusted_proxy_source_refreshes_total`,
`pingclair_trusted_proxy_source_stale`, `pingclair_trusted_proxy_source_ranges`,
and `pingclair_trusted_proxy_source_last_success_timestamp_seconds`), TLS and
HTTP/3 counters, readiness, configuration version, queue occupancy, circuit
state, and process resources. The labels are Pingclair's; the names do not imply
Caddy's full label schema.

## 🧭 Related pages

- [Command line](/reference/command-line/): `reload` and `stop`, which call this
  API.
- [Configuration model](/concepts/configuration/#-a-reload-swaps-the-configuration-without-a-restart):
  what a reload can and cannot apply.
- [Directives: global options](/reference/directives/#global-options): `admin`
  and `metrics`.

📚 The [CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md) records these changes and their upgrade consequences.
