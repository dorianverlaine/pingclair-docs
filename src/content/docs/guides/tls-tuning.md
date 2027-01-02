---
title: 'TLS: what you can tune'
h1_emoji: '🛡️'
sidebar:
  order: 3
description: Which TLS and protocol settings Pingclair honors, which it refuses by name, and how to require client certificates or move a certificate store between hosts.
---

📌 TLS examples below use `./certs/` in the working directory. Supply your own certificate, matching private key, or client CA file there; validation reads these files too.

Pingclair obtains certificates for site names automatically. This page covers
certificate sources, HTTP/3, and client certificate authentication. Unsupported
TLS options are rejected when the configuration loads.

📌 This page describes **v0.3.0-alpha.8**.

## 🧾 Before you start

- Pingclair installed and running ([Install](/start/install/)).
- For the certificate-authority parts, a name that resolves to the host, or the
  internal authority for a lab machine ([HTTPS](/start/https/)).

## 🌐 Which protocols are served

Configure protocols in the global `servers` block:

```caddyfile
{
    servers {
        protocols h1 h2 h3
    }
}
```

Measured with `sudo ss -lun | grep ':443 '`:

| Configuration | UDP 443 listener |
| --- | --- |
| `protocols h1 h2` | 0 — no HTTP/3 |
| `protocols h1 h2 h3` | 1 — HTTP/3 enabled |

⚠️ The list controls **HTTP/3** only. Listing `h1` alone does not
turn HTTP/2 off: with `protocols h1`, a client that offered `h2` still
negotiated HTTP/2. The only thing the server reads from the list is whether `h3`
is in it, so no setting disables HTTP/2. Without a `protocols` line, HTTP/3 is
on.

The per-site `http3 off` option disables HTTP/3 for that site while the QUIC
listener continues serving other sites:

```caddyfile
https://internal.test {
    tls {
        internal
        http3 off
    }
    file_server /srv/site
}
```

`http3 off` refuses this site's QUIC handshake and removes its HTTP/3 advertisement from `Alt-Svc`. Other sites on the port may continue to use QUIC.

## 🏛️ Certificate sources

Three sources, all shown on the [HTTPS page](/start/https/):

| Source | Configuration | What it is for |
| --- | --- | --- |
| Let's Encrypt | a bare public name | Public names, renewed in the background. |
| Internal authority | `tls internal` | Lab names, private origins, tunnels. |
| Your own files | `tls { cert … key … }` | Certificates issued elsewhere. |

Renewal runs in the background. The global `renewal_window_ratio` option sets
how early it starts, as a fraction of each certificate's lifetime, when no ARI
schedule is available.

## 🔑 ACME External Account Binding and `issuer acme`

On `main` after **v0.3.0-alpha.8**, Pingclair supports RFC 8555 §7.3.4 External
Account Binding (EAB) for ACME authorities such as ZeroSSL or private CAs, as
well as the Caddy-standard `tls { issuer acme { … } }` subset:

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

- Global `acme_eab` accepts a block with `key_id` and `mac_key` only (both
  required, no positional arguments, no duplicates).
- Flat `tls { eab <key_id> <mac_key> }` and `tls { issuer acme { eab <key_id> <mac_key> } }`
  share identical parsing and validation rules.
- `mac_key` must be padded or unpadded base64url (standard `+`/`/` base64,
  empty values, whitespace, malformed padding, non-canonical trailing bits, and
  literal `[redacted]` placeholders are rejected without echoing key material).
- `acme_eab.mac_key` and `tls.eab.mac_key` are masked as `[redacted]` in `Debug`
  output and Admin API reads. Admin updates only restore a redacted `mac_key`
  when `key_id` matches the running `key_id` or is itself `[redacted]`.
- Sites inherit `global.acme_eab` and `global.acme_ca_root` only when staying on
  the global ACME directory. Overriding `tls.ca` to another directory without
  site `eab` or `ca_root` uses no EAB and default WebPKI roots.
- Supported `tls { issuer acme { … } }` subdirectives are `dir` (or `ca`),
  `eab`, `email`, `trusted_roots` (or repeatable `ca_root`), `preferred_chains`,
  `disable_http_challenge`, `disable_tlsalpn_challenge`, and `alt_tlsalpn_port`.
  Other `issuer` modules and unknown subdirectives are refused.
- Flat `tls { ca_root … }` cannot be mixed with `issuer acme { trusted_roots … }`
  or `issuer acme { ca_root … }`. Duplicate `ca`/`dir`, `eab`,
  `preferred_chains`, or `email`/`acme_email` across flat `tls` and `issuer acme`
  are refused. Duplicate hostnames across server blocks must share the same
  effective issuer settings (including challenge flags and `alt_tlsalpn_port`).
- Changing `ca`, `eab`, `ca_roots`, `preferred_chains`, `disable_http_challenge`,
  `disable_tlsalpn_challenge`, or `alt_tlsalpn_port` through Admin `/load`
  returns `409 restart_required`.

## 🔄 ACME Renewal Information (ARI, RFC 9773)

On `main` after **v0.3.0-alpha.8**, Pingclair polls the ACME directory's
`renewalInfo` endpoint (when advertised) for public certificates using
unauthenticated same-origin HTTPS `GET` requests:

- Certificate identifiers follow RFC 9773 §4.1 (`base64url(AKI).base64url(serial)`).
- Responses are stored under `issuer_data.renewal_info` in `<site>.json` using
  `suggestedWindow`, optional `explanationURL`, `_uniqueIdentifier`,
  `_selectedTime`, and `_retryAfter`. `explanationURL` is never fetched;
  control characters are stripped, userinfo is redacted, and length is capped
  at 512 bytes.
- Pingclair chooses a uniformly random renewal time inside `suggestedWindow`
  (or renews immediately when `suggestedWindow.start` is in the past). If the
  window has not changed on a subsequent poll, the existing `_selectedTime` is
  preserved. When ARI metadata is absent or invalid, renewal falls back to
  `renewal_window_ratio`.
- `Retry-After` accepts delta-seconds or HTTP-date values, clamped to `5m`–`24h`
  (defaulting to `6h` when omitted or invalid).
- Replacement orders include RFC 9773 §5 `replaces` when the directory
  advertises `renewalInfo`. If the server rejects `replaces` (for example,
  `alreadyReplaced`, HTTP `409`, or a missing/mismatched echo), Pingclair logs
  a warning and retries once without `replaces`. Storing a replacement clears
  stale `renewal_info`.
- During TLS handshakes, if renewal or lock acquisition fails, Pingclair
  continues serving an existing unexpired certificate. The background renewal
  daemon does not mask failures with that fallback so renewal errors remain
  visible in logs.
- Setting `auto_https off` disables the renewal and ARI polling daemon with zero
  outbound ACME or ARI requests.

## 🔒 TLS-ALPN-01 challenge responder (RFC 8737)

On `main` after **v0.3.0-alpha.8**, public ACME issuance tries **HTTP-01**
first and falls back to **TLS-ALPN-01** (`acme-tls/1`) automatically:

- TLS-ALPN-01 runs on TCP TLS listeners only (port 443 or `alt_tlsalpn_port`),
  never on QUIC/HTTP/3. Wildcard names (`*.`) cannot use TLS-ALPN-01 and still
  require DNS-01.
- Inside `tls { issuer acme { … } }`, `disable_http_challenge` selects
  TLS-ALPN-01 only, and `disable_tlsalpn_challenge` selects HTTP-01 only.
  Disabling both without configuring DNS-01 is refused during validation.
- Ephemeral validation certificates are self-signed with the critical
  `id-pe-acmeIdentifier` extension (`1.3.6.1.5.5.7.1.31`). Session tickets are
  disabled on `acme-tls/1` handshakes via `select_certificate_cb`.
- `alt_tlsalpn_port <port>` (`1`–`65535`) starts a dedicated strict-ALPN
  responder listener when no HTTPS listener already binds an overlapping scope on
  that port. Startup fails if `alt_tlsalpn_port` overlaps a plaintext HTTP
  listener. It accepts `acme-tls/1` only (rejecting missing or non-`acme-tls/1`
  ALPN and malformed framing), sends no mTLS `CertificateRequest`, skips
  `default_sni`, writes zero HTTP bytes, closes with TLS `close_notify` (5 s
  timeout), and caps concurrency at 256 connections.
- With shared storage (`storage s3` or `storage redis`), active challenges are
  written to `acme/tls-alpn/<sha256>.json` (15-minute TTL, 15 s positive cache,
  1 s negative cache, max 16 concurrent remote lookups) under a per-domain lock.
  Cleanup verifies the stored SHA-256 digest of `keyAuthorization` under that
  lock before deleting so an overlapping newer challenge is preserved.

## 🔐 Client certificates

`client_auth` configures the server to request a client certificate. Create a small
authority and a client certificate with `openssl`, then point the site at the
authority's certificate **file**:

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

Measured: a request without a client certificate fails the handshake, and the
same request with `--cert client.crt --key client.key` answers `200`.

The modes are `request`, `require`, `verify_if_given`, and
`require_and_verify`. A misspelled mode is refused with the whole list
`(expected request, require, verify_if_given or require_and_verify)`.

⚠️ `trusted_ca_cert` takes the certificate itself, base64-encoded on one line,
and `trusted_ca_cert_file` takes a path. Giving a path to the first compiles,
then fails at startup with `trusted_ca_cert is not a certificate: not valid base64: Invalid symbol 45`
— the `-` of `-----BEGIN`. The file also has to be readable by the `pingclair`
user.

An exact site's `client_auth` policy takes precedence over a wildcard on the same port. An exact site with no block requires no client certificate; add its own block if it must require one. Certificates whose usage extensions exclude client authentication are refused.

Starting with **v0.3.0-alpha.8**, `trust_pool file` accepts either positional
paths (`trust_pool file ./certs/ca-a.pem ./certs/ca-b.pem`) or a
`{ pem_file ... }` block (never both), duplicate `trust_pool` directives are
refused, and empty trust pools fail closed at load time.

Starting with **v0.3.0-alpha.8**, servers that hold an IP-literal certificate
also serve that certificate when a client connects without SNI, and outbound
TLS handshakes enable hybrid post-quantum key exchange (`X25519MLKEM768` with
`X25519` fallback in one RTT).

## 🗄️ Shared TLS storage (`storage s3` and `storage redis`)

Starting with **v0.3.0-alpha.8**, multi-node deployments can share ACME
account credentials, HTTP-01 challenges, three-file certificates, and internal CA
material using `storage s3` or `storage redis` in the global options block:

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

Both backends probe reachability at startup, fail closed without falling back
to local `$PINGCLAIR_TLS_STORE`, disable local `autosave.json`, mask credentials
in `Debug` output and Admin `/config` reads, and use bounded pagination
(`MAX_LIST_PAGE_SIZE = 256`, `MAX_LIST_TOTAL_KEYS = 65,536`) with 30-second TTL
locks. See [Global options](/reference/directives/#global-options) for every
option.

## 📦 Moving the certificate store

The store contains the issued certificates, the ACME account, and the internal
authority. For a package install it is `/var/lib/pingclair/.local/share/pingclair`,
the data directory under the service account's home. A command run as another
user looks in that user's own data directory, so the examples set
`PINGCLAIR_TLS_STORE`; without it, root would use `/root/.local/share/pingclair`.
`storage-export` and `storage-import` move the store:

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

The archive is an **uncompressed tar**, regardless of its filename,
written with mode `600`, so reading it back needs root. The import restores the
ownership recorded in the archive. The store also contains `autosave.json`, the
configuration the Admin API last applied, so an import restores that too.

📌 **0.2.0:** the internal authority uses Caddy's directory layout, under
`pki/authorities/local/`. The old `internal/` directory is not migrated: the
server creates a new authority, and every client must trust the new root
again (`pingclair trust`). A global `storage file_system <path>` option can also
name the store in the configuration.

📌 **v0.3.0-alpha.6 / alpha.7:** public ACME certificates use the same three-file layout as
`tls internal` leaves, under
`certificates/<issuer_key>/<site>/<site>.{crt,key,json}` (for example
`certificates/acme-v02.api.letsencrypt.org-directory-<16hex>/example.com/example.com.{crt,key,json}`).
Since `v0.3.0-alpha.7`, `acme_issuer_key` appends a 16-hex-character SHA-256
suffix derived from the canonical directory URL so distinct URLs cannot collide
on disk. Dots are preserved so `example.com` and `example_com` map to distinct
directories, and `<site>.json` contains only `sans` and `issuer_data` (`url`,
`ca`, `account`, and optional `renewal_info`) with no private key. Legacy flat
`<site_underscored>.json` bundles in the store root are migrated automatically
on startup and renamed to `<name>.json.migrated` rather than deleted; unrelated
JSON files such as `acme-challenges.json` and `autosave.json` are left
untouched. Starting with `v0.3.0-alpha.8`, TLS store directories are created
and restricted with mode `0700` on Unix.

If the service refuses to start afterwards with
`Internal CA I/O error: Permission denied`, the store's files are not writable by
the service account; `sudo chown -R pingclair:pingclair /var/lib/pingclair/.local/share/pingclair`
restores the required ownership.

## 📤 Publishing stable PEM pairs for other daemons

The global `cert_export_dir <path>` option writes a plain PEM pair for every
managed certificate when it is stored, renewed, or loaded at startup:

```caddyfile
{
    cert_export_dir /etc/pingclair/exported-certs
}
```

Each certificate is written under `<path>/<safe_domain>/` using the store's
domain sanitization rule (for example, `wildcard_.example.com` for
`*.example.com`):

- `fullchain.pem` holds the leaf certificate followed by its intermediates with
  mode `0644`.
- `privkey.pem` holds the matching private key with mode `0600`.
- Both files are regular-file copies, not symlinks, so containers can bind-mount
  the export directory without mounting the TLS store.
- Replacements write to a same-directory temporary file, synchronize it, set
  the final mode, and rename it into place. Unchanged pairs keep their existing
  inode and modification time.
- Removing a certificate from the store deletes `<path>/<safe_domain>/`.

This option is off by default because enabling it places a second copy of every
managed private key on disk. Pingclair refuses `cert_export_dir` values that
are empty, point through a symlink, or overlap `storage file_system` (or its
`certificates`, `pki`, and `acme` directories). Pair the directory with a
`systemd.path` unit when another daemon needs to reload after renewal.

<span id="-what-cannot-be-tuned"></span>

## 🚫 Unsupported TLS options

The following Caddy TLS options are recognized but rejected during
configuration loading:

```text
Caddy-compatible directive 'tls ciphers' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls curves' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls alpn' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
Caddy-compatible directive 'tls on_demand' is not supported by Pingclair yet: Pingclair does not implement this TLS option yet
```

Cipher suites, curves, the ALPN list, and on-demand issuance are therefore
fixed by the build, not by the configuration. OCSP stapling is not performed
either. These settings cannot be enabled through configuration.

<span id="️-when-it-does-not-work"></span>

## ⚠️ Troubleshooting

- **`client_auth` refuses to start with `not valid base64`.** A path was given to
  `trusted_ca_cert`; the file spelling is `trusted_ca_cert_file`.
- **A client with a valid certificate is rejected.** Check the CA that signed it
  is the one in `trusted_ca_cert_file`, and that the certificate has not expired.
- **`tls ciphers` / `tls curves` / `tls alpn` / `tls on_demand` refuse the
  file.** They are not implemented; see the section above.
- **HTTP/3 still runs after `protocols h1 h2`.** It should not, because that list
  controls it. If UDP 443 is still listening, the file that is running is
  not the file you edited ([what a reload means](/start/service/#-what-a-reload-means)).
- **The service will not start after moving a store.** Ownership, as above.

## 🧭 Next steps

- [HTTPS](/start/https/): the four certificate sources, with their exact
  log lines.
- [HTTP/3](/guides/http3/): configuration and client-side protocol verification.
- [`tls`](/reference/directives/#tls): the directive reference.
