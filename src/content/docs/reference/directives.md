---
title: Directives
h1_emoji: '🧾'
description: Syntax, defaults, context, refusals, and Caddy differences for the Pingclairfile directives and global options this reference covers.
---

📌 TLS examples below use `./certs/` in the working directory. Supply your own certificate, matching private key, or client CA file there; validation reads these files too.

Each entry opens with a fixed header: the syntax, the default when the
directive is absent, and where the directive may appear. It then describes what the
directive does, what it refuses, and where it differs from Caddy.

📌 This page describes **v0.3.0-alpha.8**. Behavior that changed from the 0.1.x line
and the 0.2.0 release candidates is marked **Changed in 0.2.0**;
[Upgrading](/start/upgrade/#️-what-changes-in-020) collects those changes in one
place.

📖 The page covers a subset of the language. A directive that is not listed here
is still checked by `pingclair validate`, and a directive the server does not
implement is refused by name rather than accepted and ignored.

Five recognized Caddy standard directive tokens remain refused at site scope:
`tracing` (OpenTelemetry spans), `push` (HTTP/2 server push, which major
browsers removed), the deprecated `skip_log` token (replaced by `log_skip`), and
top-level `copy_response` and `copy_response_headers` (accepted inside
`reverse_proxy`'s `handle_response` block). `map`, `invoke`, `log_append`, and
`log_name` have been supported since `v0.3.0-alpha.1` (`map` destinations also
resolve the bare `{name}` shorthand since `v0.3.0-alpha.8`), and `fs` since
`v0.3.0-alpha.8`. Each refusal names the
directive, so a migration receives a concrete explanation rather than a silent
no-op.

Third-party Caddy module directives follow a separate diagnostic path rather
than failing as spelling mistakes (`Unknown directive`) or generic unimplemented
features. Roughly 40 common module directives, global options, and matchers
identify the module's Go package and return a specific answer: the built-in
capability or alternative syntax, an open tracking issue, an out-of-process
pattern, or an explicit refusal with its reason. Running
`pingclair adapt --report` scans a configuration file, directory, or stdin
stream without stopping on the first error and prints the full module
inventory.

## basic_auth

```text
Syntax:   basic_auth [<matcher>] [bcrypt|argon2id [<realm>]] {
              <username> <hashed_password>
              ...
          }
Default:  no authentication
Context:  site block, handle, route
```

Requires HTTP Basic credentials before the request goes further. Each block line
is one account: a username and a password hash, never the password itself.
`pingclair hash-password` produces the hash
([Command line](/reference/command-line/#pingclair-hash-password)).

The algorithm on the directive line is the one every hash in the block is checked
against, and it defaults to `bcrypt`. Any other algorithm name is refused, and so
is a `basic_auth` without a block. A line whose hash is not a valid hash of the
declared algorithm, including a plaintext password, is refused at load.

A `basic_auth` written with a matcher protects every route that answers the
requests it matches, including a `respond` or `reverse_proxy` that the directive
order ranks ahead of it. A `redir` still answers before it, as in Caddy.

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

Restricts every listener of the site to one host address. The host replaces the
host part of each address the site listens on, for TCP, TLS, and HTTP/3, and
`pingclair adapt` shows the resulting addresses. An IPv6 host is written with or
without brackets and is bracketed in the listener: `bind ::1` listens on
`[::1]:443`.

The automatic HTTP redirect listener of an HTTPS site also listens on the
`bind` host, so it is not reachable through other interfaces.

Two site blocks may share a port when each binds a different interface. The
bound interface is part of what makes a site distinct, so
`http://:8080 { bind 127.0.0.1 }` and `http://:8080 { bind [::1] }` are two
sites, each reachable only on its own interface.

Refusals:

- More than one address is refused:
  `` `bind 127.0.0.1 ::1` names 2 addresses, and this build binds one ``.
  Use one address, `[::]` for every interface, or one site per interface.
- A bound site that shares its port with a site listening on every interface is
  refused, because one port is one socket and the bound site would become
  reachable on interfaces `bind` excluded. Bind every site on that port to the
  same address, or move one of them to another port.

Differences from Caddy: Caddy binds every listed address. Pingclair puts each
listener on one interface and refuses the second address instead of ignoring it.

**Changed in 0.2.0:** `bind` applies to a site with an explicit address or port,
such as `http://example.test:8080`. Before, it applied only to a site without
an address of its own, and the site listened on every interface.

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

This Pingclair option enables the HTTP/1.1, HTTP/2, and HTTP/3 proxy response
cache (`v0.3.0-alpha.8` extends the shared cache to HTTP/3). `ttl` is required
and supplies a fallback lifetime; `max_size` is a positive integer byte budget
shared by all caching routes. Conflicting budgets, zero, and unknown options
are refused. Reload resizes the store, evicts immediately when shrinking, and
drains it when caching is removed.

Since `v0.3.0-alpha.7`, routes with `cache` enabled refuse non-static
`header_up` placeholders (including `{header.*}` and `{http.vars.*}`),
`headers_up_replace`, `subrequest.copy_headers`, and preceding `request_header`
or `copy_headers` mutations in the same route so distinct tenants cannot share
cached responses.

Freshness includes upstream `Age`, apparent age from `Date`, and response delay.
`Expires` is measured relative to `Date`. Every `Vary` field line and the request
fields it names participate in variants; invalid `Vary` and `Vary: *` prevent
storage. Request `no-cache` and `no-store` are recognized by directive name
across all field lines. SSE and `flush_interval -1` bypass admission.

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

Without a usable origin lifetime, `ttl` applies only to `200`. Silent `404`
and `410` responses live for at most ten seconds or the shorter TTL; silent
server errors are not stored. `206`, `428`, `429`, `431`, and `511` are never
stored. The cache keeps origin bytes and compresses per client afterward.
Hits and misses both apply `header_down`. HTTP/1.1, HTTP/2, and HTTP/3 share
the same in-memory store, single-flight lock, predictor, and `/cache/purge` API
(`v0.3.0-alpha.8`).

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

Compresses responses. Formats are listed in preference order: when a client
accepts several with the same quality, the first listed format is selected. The supported
formats are `zstd` and `gzip`, and a bare `encode` means `gzip`. `encode off`
turns compression off for the site.

- `gzip <level>` sets the gzip level, 1 to 9. The default level is 5. `zstd`
  uses level 3.
- `minimum_length` is the smallest body that is compressed; the default is
  512 bytes.
- `match` limits compression to responses with these statuses or headers. An
  explicit `match` block replaces the default content-type list.

What compression does to a response:

- Responses on a site with `encode` carry `Vary: Accept-Encoding`, including
  the ones sent uncompressed. Compression adds `Accept-Encoding` to an existing
  `Vary` field instead of replacing it.
- A proxied response with a strong `ETag` receives a weak validator when it is
  re-encoded, because the encoded bytes differ from the origin's.
- `Cache-Control: no-transform` on the request or on the response disables
  compression for that response.
- `Accept-Encoding: *` does not select a coding; the client receives the
  uncompressed body unless it names `gzip` or `zstd`.
- A static file larger than 8 MiB is sent uncompressed. Use a precompressed
  sidecar (`file_server { precompressed }`) to serve a large file compressed.

Static and proxy encoding use the same default content-type allow-list.
`identity` participates in quality negotiation. Partial and bodiless proxy
responses are not compressed; transformed responses drop obsolete digest
fields and H3 integrity trailers. A compression failure aborts the response
rather than appending plaintext.

Refusals:

- `encode br` is refused at load time. The proxy has no streaming Brotli
  encoder, and the server does not automatically substitute gzip:
  `` `encode br`: Brotli is not implemented for proxied responses; use `encode zstd gzip` ``.
- An unknown format, or an unknown setting inside the block, is refused.
- `encode off` with a block is refused.
- A matcher is refused: `encode` is configured per server here, not per route,
  so `encode @compressed gzip` has no meaning to honour. Move those paths into
  their own site block, or drop the matcher.
- A path or named matcher is refused, because compression is set per site, not
  per route. The `*` matcher, which matches everything, is accepted.

**Changed in 0.2.0:** a site compresses responses only when `encode` is configured, as in Caddy.
A site that relied on the earlier gzip default must add `encode gzip` or
`encode zstd gzip`. The block settings take effect; earlier releases compiled
every block as plain gzip.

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

Serves files from disk. It detects the MIME type, answers byte-range and
conditional requests, and sends `ETag` and `Last-Modified`. The files come from
the site root set by `root`, or from a root given to this directive alone.

The `ETag` is Caddy's: `"<mtime in base36>-<size in base36>"`, from the file's
nanosecond modification time and its size, so a site moved between the two
servers keeps the validators its clients and CDN already hold. Each
representation carries its own tag — a gzip sidecar's ends `-sidecar-gzip`, a
live-compressed body's `-gzip-<level>` — because their bytes differ. A file
with an `.etag` sidecar (see `etag_file_extensions` in the file-server options)
is validated by that value instead.

- `fs` selects a named backend declared with the global `filesystem` option
  (`local` or read-only `s3`), defaulting to `{http.vars.fs}` when set by the
  route-level `fs <name>` shorthand (`v0.3.0-alpha.8`). General placeholders
  other than `{http.vars.fs}` are refused.
- `index` names the files tried for a directory; the default is `index.html`.
  An index must be a relative filename.
- `browse` renders a listing for a directory that has no index file.
  `file_limit` caps the entries shown; the default ceiling is 10,000.
- `compress off` exempts this file server on a site that otherwise compresses.
- `precompressed` serves a sidecar such as `app.js.gz` when the client accepts
  that coding. With no arguments, the order is `br zstd gzip`. Sidecars are
  served only when this option is present. While the client accepts the coding,
  a range request is served from the sidecar's bytes, so `Content-Range` and
  `ETag` describe the compressed representation.
- `hide` keeps the named paths from being served or listed. A pattern without
  a `/` hides any path component of that name (`.git` hides `/a/.git/b`); a
  pattern with a `/` is a path under the root. Repeated lines are combined.
- `status` answers every file with this status, for a maintenance page.
- `pass_thru` passes a missing file request to the next handler instead of answering
  `404`.
- `disable_canonical_uris` stops the redirect that adds a trailing slash to a
  directory.

Conditional requests follow RFC 9110: a matching `If-None-Match` or a current
`If-Modified-Since` receives `304`, a failed `If-Match` or `If-Unmodified-Since`
receives `412`, and a `Range` with an `If-Range` that no longer matches receives the
whole file with `200`. Methods other than `GET` and `HEAD` are answered `405`
with `Allow: GET, HEAD`. Static responses carry `Vary: Accept-Encoding` whether
or not the site compresses.

Refusals: unknown `fs` backend names, a `status` outside 100–599, an unknown
subdirective, an index that is absolute or contains `..`, a browse template,
`reveal_symlinks`, `sort`, and a `hide` pattern whose `[` set never closes are
refused.

Differences from Caddy: the positional `<root>` argument is a Pingclair
addition. In Caddy, a bare path after `file_server` is a path matcher. Prefer
`root` when the configuration must also load in Caddy.

**Changed in 0.2.0:** `ETag` values are built from the nanosecond modification
time and differ per content coding, so every static `ETag` changes once on
upgrade and caches revalidate each file one time.

```caddyfile
localhost:8080 {
    file_server ./public
}
```

Precompressed sidecars use their own size and modification time for ETags and
take precedence over cached live compression; gzip validators include quality.
Ranges stream in bounded identity chunks. Static body caches share byte budgets
and a 16,384-entry ceiling, including empty files. Canonical redirects clean
the path, escape backslashes, and preserve the query rather than forming a
reference to another host. A configured `ETag` header is the validator
revalidation compares against.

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

Makes a bodyless GET subrequest to the authentication service with the original
method and URI. A 2xx copies the configured identity headers before continuing;
other responses stream to the client. Each destination header is removed before
copying, even when renamed. `transport http` accepts only the listed TLS
options. Unsupported options, missing client key pairs, and combining custom
CAs with skipped verification are refused. Keep certificate verification enabled
unless disabling it is an explicit requirement.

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
Default:  not configured (editionID defaults to GeoLite2-City when databaseDirectory is set alone)
Context:  global options
```

Configures the MaxMind DB (`.mmdb`) files used by site-level [`geoip2_vars`](#geoip2_vars) lookups, using the `zhangjiayin/caddy-geoip2` global option spelling.

- `databaseDirectory` (also accepted as `database_directory`) sets the base directory searched for `<edition>.mmdb` files.
- `editionID` (also accepted as `edition_id`) lists one or more editions in lookup priority order, space-separated or comma-separated (for example, `editionID GeoLite2-City,GeoLite2-ASN`). When `databaseDirectory` is set without `editionID` or `db_path`, Pingclair defaults to `GeoLite2-City`.
- `db_path` adds explicit `.mmdb` file paths for non-standard filenames such as `IP2LOCATION-LITE-DB1.MMDB` or `ipinfo_plus.mmdb`, and may appear multiple times.

When multiple files are configured, lookups merge fields in declaration order so earlier databases take precedence and later databases fill missing attributes (for example, `GeoLite2-City.mmdb` followed by `GeoLite2-ASN.mmdb`). Opened files are validated at load, startup, `validate`, and Admin `/load`, and share the process-wide in-memory `.mmdb` cache with [`maxmind_geolocation`](#maxmind_geolocation).

Automatic download and update-lock options (`accountId`, `licenseKey`, `updateUrl`, `updateFrequency`, and `lockFile`), path-traversal `editionID` values, `editionID` without `databaseDirectory`, missing files, empty files, files larger than 512 MiB, and invalid `.mmdb` headers are refused at compile or validation time.

## geoip2_vars

```text
Syntax:   geoip2_vars [trusted_proxies|strict]
Default:  disabled (trusted_proxies when omitted as an argument)
Context:  site
```

Exposes `{geoip2.*}` request placeholders and `vars {geoip2.*}` matchers on a site from the databases configured in the global [`geoip2`](#geoip2) block across HTTP/1.1, HTTP/2, and HTTP/3. Global [`order`](#global-options) accepts `{ order geoip2_vars first }`.

- `trusted_proxies` (or bare `geoip2_vars`): resolves the geolocation lookup against `{client_ip}` after `trusted_proxies` processing.
- `strict`: always looks up the direct socket peer address (`remote_ip`), ignoring forwarded headers even when `trusted_proxies` is configured.
- `wild`: refused explicitly, because reading unverified forwarding headers lets any client spoof its geolocation identity.

Lookups execute lazily once per request on the first `{geoip2.*}` placeholder or `vars {geoip2.*}` matcher evaluation; requests on routes that never reference `{geoip2.*}` perform no database lookups or allocations. Missing or unmapped records resolve to `""`. The lookup decodes standard MaxMind GeoLite2/GeoIP2, DB-IP, IP2Location LITE, and IPinfo (Lite, Core, Plus, `country_asn`) `.mmdb` schemas:

- Country and continent: `{geoip2.country_code}`, `{geoip2.country_name}`, `{geoip2.country_geoname_id}`, `{geoip2.country_is_eu}` (and `{geoip2.is_in_european_union}`), `{geoip2.continent_code}`, `{geoip2.continent_name}`, `{geoip2.continent_geoname_id}`.
- Subdivision, city, and postal: `{geoip2.subdivisions_1_iso_code}`, `{geoip2.subdivisions_1_name}`, `{geoip2.subdivisions_1_geoname_id}`, `{geoip2.city_name}`, `{geoip2.city_geoname_id}`, `{geoip2.postal_code}`.
- Location and ASN: `{geoip2.location_latitude}`, `{geoip2.location_longitude}`, `{geoip2.location_time_zone}`, `{geoip2.location_accuracy_radius}`, `{geoip2.location_metro_code}`, `{geoip2.autonomous_system_number}`, `{geoip2.autonomous_system_organization}`, `{geoip2.as_domain}`.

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

Groups directives into one route. Sibling `handle` blocks are mutually
exclusive: only the first matching block runs, even when that block writes no
response. Blocks with a path sort the way routes do (see
[Which route answers](/reference/pingclairfile/#-which-route-answers)), and a
`handle` with no matcher is the fallback. Every directive inside one block runs,
in directive order.

The matcher token is `*`, a path that starts with `/`, or a named matcher
(`@name`). Anything else is refused:
``expected at most one matcher (`*`, a path starting with `/`, or `@name`) before the block, got `*.php` ``.

**Changed in 0.2.0:** an unrecognized token used to be dropped, so
`handle *.php { … }` answered every request on the site. Write
`@php path *.php` and `handle @php { … }`.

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

Runs a route when the request ended in an error status. The arguments are exact
three-digit statuses or `Nxx` ranges, combined with OR; with no arguments the
block catches every error. Inside the block, `{err.status_code}` and the other
`{err.*}` placeholders describe the error.

Errors reach the block when a handler raises them (`error`, or `file_server`
with a missing file) and when the server produces them itself: a
`reverse_proxy` that cannot reach its upstream (`502`, `503`, `504`), a body
over the `request_body` limit (`413`), and a body that stops arriving (`408`).
A request refused before routing — an oversized header block, today — never
reaches the block; it is answered with the built-in refusal, which names the
field that was too large. `error_page <status> …` still supplies that body.

- `root` inside the block sets the error route's own document root; it may
  appear anywhere in the block. A matcher-scoped `root @name …` is refused.
- A `file_server` inside the block serves from the error route's
  configuration. The page is returned with the error status, and the failed
  request's `Range` and validators are ignored, so an error never becomes a
  `206` or a `304`.
- An error raised inside an error route is answered directly instead of
  running the error routes again.
- `reverse_proxy` works inside `handle_errors` (since `v0.3.0-alpha.1`).
  Since `v0.3.0-alpha.8`, upstream `5xx` responses populate `RequestVars` error
  fields (`{err.status_code}` and related variables) before `handle_errors`
  runs. Everything else in the block is an ordinary route body: directives run
  in Caddy's order, `@name` matchers work, and `rewrite` uses the block's own
  compiled patterns.

**Changed in 0.2.0:** gateway and body-size errors reach `handle_errors`, and a
`file_server` in an error route serves its page instead of the error text. A
catch-all `handle_errors { … }` therefore also answers `502`, `504`, and `413`;
Specify status codes to restrict the errors handled. Its gateway
answers carry no `Proxy-Status` field, which the built-in gateway error does.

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

Works like `handle`, and also removes the matched path prefix before the
directives inside run: `handle_path /api/*` forwards `/api/users` as `/users`.
The prefix comparison ignores ASCII letter case, like the route that chose the
block, so `handle_path /API/*` also strips `/api` from `/api/users`. The same
matcher-token rule as `handle` applies.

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

Changes response headers. A bare field name sets the header, a `+` prefix
appends a value, and a `-` prefix removes the field (case-insensitive wildcard
deletes such as `-X-*` work across `header`, `header_down`, `header_up`,
FastCGI `headers_up_remove`, `handle_response`, and HTTP/3 since
`v0.3.0-alpha.8`, while preserving pseudo-headers and framing fields). A `?`
prefix sets the value only when the response does not already carry the field.
With three arguments, the second is a regular expression and the third replaces
what it matches.

Headers are always applied to the finished response, so `defer` and the `>`
prefix are accepted and change nothing. A `match` block inside a `header` block
makes the whole block conditional on the finished response's status (`404`,
`2xx`) or headers.

Refusals:

- A directive that has both arguments and a block is refused.
- `header X-Name` with no value is refused. Caddy would set an empty value, but
  an empty response header is ambiguous with an intended header removal.
- A field value containing CR, LF, or NUL, or a field name that is not a valid
  token, is refused at load (RFC 9110 §5.5).
- A `match` block inside `handle_response { header { … } }` is refused.

⚠️ There is no `set` keyword. A block line `set X-Name value` is read as a
regular-expression replace on a header named `set`.

Differences from Caddy: a bare field name replaces the value the response
already carries, while Caddy's `header X-Name value` without `defer` adds a
field line beside it. nginx does the same — `add_header` pushes a field onto
the response without touching the upstream's — and has no general replace
directive either: replacing an upstream field there is `proxy_hide_header`
plus `add_header`. An upstream that answered with `X-Name: from-upstream`
therefore keeps that line under both servers and loses it here. Write
`+X-Name` to keep both field lines, or `?X-Name` to set the value only when
the response has none.

`Strict-Transport-Security` is sent only on encrypted responses and is removed
from every plaintext one, as RFC 6797 requires. Writing
`header Strict-Transport-Security "max-age=…"` is the way to turn HSTS on.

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

Verifies JSON Web Tokens (JWTs) in-process on HTTP/1.1, HTTP/2, and HTTP/3
requests and rejects unauthenticated or invalid requests with
`401 Unauthorized` and a `WWW-Authenticate` challenge before later handlers run.
Unlike `forward_auth`, signature verification and claim checks use preloaded or
background-polled keys and make no network call on the request path.

When `from_header` is `Authorization`, the handler requires the `Bearer` scheme.
When `from_header` names another header, a leading `Bearer` prefix is stripped if
present and a bare token value is also accepted.

After verification succeeds, scalar and scalar-array claims are exposed as
`{http.auth.claims.<name>}` placeholders across downstream directives and
matchers, including `header`, `request_header`, `reverse_proxy`, `respond`, and
`@vars {http.auth.claims.<name>}`. Nested JSON objects are flattened with `.` up
to four levels deep and at most 128 entries, with direct literal dotted keys
taking precedence over nested paths. `{http.auth.user.id}` falls back to the
`sub` claim when unset, and `php_fastcgi` exports that value as `REMOTE_USER`.

Remote `jwks_url` snapshots are fetched by a bounded background task with positive
jitter. If an identity provider returns an error or times out after a valid
snapshot has been loaded, the previously validated key set stays in service up to
`jwks_max_staleness`, after which verification fails closed with `401 Unauthorized`.

Refusals:

- Missing blocks, empty blocks, and positional arguments after `jwt` are
  refused.
- Every `jwt` block must configure either `jwks_url` or static keys
  (`jwks_file`, `public_key`, `public_key_file`, or `secret`), never neither
  and never both.
- Allowed JWA algorithms are `HS256`, `HS384`, `HS512`, `RS256`, `RS384`,
  `RS512`, `PS256`, `PS384`, `PS512`, `ES256`, `ES384`, and `EdDSA`. `none` is
  always refused, tokens declaring an unlisted algorithm are rejected before any
  key lookup, and symmetric (`HS*`) and asymmetric algorithms cannot share one
  allowlist or be paired with `jwks_url`.
- `jwks_url` requires `https://` for non-loopback hosts, forbids `#` fragments
  and embedded credentials, and requires `jwks_max_staleness` to exceed
  `jwks_refresh_interval`.
- `clock_skew` is capped at `5m`. Tokens missing an `exp` claim are rejected.
  Since `v0.3.0-alpha.7`, `issuer` and `audience` are required unless
  `allow_any_issuer` or `allow_any_audience` is set explicitly. Since
  `v0.3.0-alpha.8`, a single unnamed static signer accepts tokens that carry a
  `kid` header hint.
- `public_key` and `public_key_file` accept public PEM blocks (`PUBLIC KEY`,
  `RSA PUBLIC KEY`, or X.509 `CERTIFICATE`) and refuse private keys at load.
- `from_cookies` and `from_query` are refused so bearer tokens do not expose
  credentials in URLs or logs or bypass CSRF protections; use `forward_auth` for
  cookie-backed portals. Legacy `github.com/ggicci/caddy-jwt` subdirectives
  (`sign_key`, `sign_alg`, `jwk_url`, `issuer_whitelist`, and
  `audience_whitelist`) fail with migration messages naming their Pingclair
  equivalents.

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

Sets the resource limits of a site's connections and requests. `limits` is a
Pingclair directive; Caddy has no equivalent.

- `header_timeout` bounds the whole request header, from the moment the
  connection is accepted, or the previous keepalive request ends, to its last
  byte. The default is 60 seconds. An idle HTTP/1 keepalive connection is
  therefore closed after 60 seconds without a request, and an HTTP/3 request
  stream whose header is incomplete after that time is reset with
  `H3_REQUEST_INCOMPLETE`.
- `body_timeout` is the longest pause allowed between two reads of a request
  body. Without it, the pause is bounded at 60 seconds. A client that stops
  sending is answered `408`; an HTTP/2 upload through `reverse_proxy` has its
  stream reset instead. WebSocket and immediate-flush routes keep only a
  configured value.
- `long_connections` overrides `idle_timeout` and `request_timeout` for
  WebSocket and streaming routes; `off` removes the deadline.

**Changed in 0.2.0:** both 60-second defaults are new. A client that is quiet
for longer on purpose, such as a gRPC client stream, needs an explicit
`body_timeout`, or `flush_interval -1` on its route.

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

Starts a raw TCP listener that forwards TLS or other byte streams without
terminating them. An address with the caddy-l4 `udp/` prefix starts a UDP
listener that relays datagrams instead (on `main` after **v0.3.0-alpha.8**). This is the bounded Layer 4 support introduced in
**v0.3.0-alpha.1**. The block uses a Caddy-style `layer4` structure and nginx
stream semantics for limits and forwarding.

Each listener block names one address. A route names zero or more matcher sets
and contains one `proxy` handler. Routes are evaluated in declaration order; an
empty matcher list is unconditional. Matchers within one set are combined with
AND, and several matcher sets on one route are combined with OR.

Supported matchers:

| Matcher | Form |
| --- | --- |
| TLS presence | `@name tls` |
| TLS SNI and ALPN | `@name tls sni <name> ... alpn <id> ...` or a `tls { … }` block |
| Source address | `@name remote_ip <address-or-cidr> ...` |

Listener options:

| Option | Default | Behavior |
| --- | --- | --- |
| `max_connections` | `1024` | Concurrent sessions for this listener, from 1 through 4096. A process-wide ceiling of 4096 also applies. |
| `max_connections_per_ip` | disabled | Concurrent sessions per canonicalized client IP on TCP listeners (`1`–`4096`, at most `max_connections`; `main` after `v0.3.0-alpha.8`). Without inbound `proxy_protocol`, refusals increment `l4_admission_rejections_total` before session spawn (no `connection_limit` record); with inbound `proxy_protocol`, refusals record `connection_limit` (status `429`) without incrementing `l4_admission_rejections_total`. |
| `preread_timeout` | `30s` | Maximum time to classify a connection before closing it. |
| `preread_buffer_size` | `16k` | Maximum retained ClientHello bytes. |
| `proxy_connect_timeout` | `60s` | Total upstream connection budget. |
| `proxy_timeout` | `600s` | Maximum inactivity between reads or writes. |
| `proxy_buffer_size` | `16k` | Capacity of each relay direction. |
| `proxy_half_close` | `off` | Permit independent EOF propagation with `on`. |
| `proxy_upload_rate` | disabled | Client-to-upstream byte rate limit on TCP listeners (bytes/s, optional binary `k`/`m`/`g`; `main` after `v0.3.0-alpha.8`). |
| `proxy_download_rate` | disabled | Upstream-to-client byte rate limit on TCP listeners (bytes/s, optional binary `k`/`m`/`g`; `main` after `v0.3.0-alpha.8`). |
| `proxy_protocol` | disabled | Enable inbound HAProxy PROXY protocol v1/v2 parsing on TCP listeners (`v0.3.0-alpha.8`). Accepts `allow`, `timeout` (default `5s`), and `fallback_policy require`. |
| `trusted_proxies` | none | Trusted peer ranges for inbound `proxy_protocol`: `[static] <ip\|cidr\|private_ranges>...` or `cloudflare [{ interval <d>; timeout <d> }]` (`v0.3.0-alpha.8`). Layer 4 never inherits HTTP `global.trusted_proxies`. |
| `log` | disabled | One unnamed session-access logger. |

Durations use nginx stream syntax, including a bare integer in seconds.
Buffer sizes use binary `k` and `m` units; byte rates also accept binary `g`.

`proxy` accepts one static host and port (positional or via `upstream`), a
multi-upstream pool of static `upstream <addr> [weight <n>] [max_connections <n>]`
entries (or block form) with `lb_policy` (`round_robin`, `least_conn`,
`ip_hash`, or `random`) and optional active `health_check` (`main` after
`v0.3.0-alpha.8`), or one `dynamic a` source. It also accepts optional
`proxy_protocol v1|v2` to emit HAProxy PROXY v1/v2 headers before replaying
preread client bytes (excluding PROXY headers from `l4_bytes_total` and
`upstream_bytes_sent`), and `proxy_bind transparent` on Linux TCP listeners
(`IP_TRANSPARENT`/`IPV6_TRANSPARENT`, `IP_BIND_ADDRESS_NO_PORT` on IPv4,
`CAP_NET_ADMIN`/`CAP_NET_RAW`, and policy routing; `main` after
`v0.3.0-alpha.8`). Pool failover is connect-only. A dynamic source accepts
`name`, `port`, `resolvers`, `versions`, `valid`, `stale`, and `allow_ip`. A
static hostname is resolved at load or reload; `dynamic a` refreshes DNS in the
background. `tls sni`, static `proxy` hostnames, and `dynamic a` `name` fields
normalize valid Unicode IDNs to lowercase ASCII A-labels (`xn--...`) at load
time while still refusing wildcards, regular expressions, and malformed IDNA
labels.

Invalid addresses, unknown `proxy_protocol` values, missing or duplicate
sources, duplicate options, undefined matchers, malformed durations or sizes,
more than one listener address in a block, and unsupported caddy-l4 handlers or
proxy options are refused.

UDP listeners (`udp/:5353 { … }`) route on `remote_ip` only, require
`proxy udp/<host>:<port>` upstreams, and use `max_connections` as the live
session cap, `proxy_timeout` as the per-client idle timeout, and
`proxy_buffer_size` as the datagram size limit (at most 65507 bytes). UDP listeners share a separate process-wide ceiling of 4096 sessions, and both
the Pingclairfile and JSON default `proxy_timeout` to `30s` on them. Validation refuses `tls`
matchers, `preread_timeout`, `preread_buffer_size`, `proxy_connect_timeout`,
`proxy_half_close`, `proxy_upload_rate`, `proxy_download_rate`,
`max_connections_per_ip`, `proxy_protocol`, `trusted_proxies`,
`proxy_bind transparent`, `dynamic a`, upstream pools, `lb_policy`, and
`health_check` on a UDP listener, in both the Pingclairfile and JSON
(`validate_udp_options` and `PreparedUdp::prepare`). See
[Relay UDP datagrams](/guides/layer4/#-relay-udp-datagrams).

Boundaries: no TLS termination or wildcard SNI matching. UDP relay,
`proxy_bind transparent`, upstream pools with `lb_policy`, active
`health_check`, `proxy_upload_rate`, `proxy_download_rate`, and
`max_connections_per_ip` are on `main` after `v0.3.0-alpha.8`. This is not
full caddy-l4 syntax compatibility.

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

See [Route TCP with Layer 4](/guides/layer4/) for dynamic DNS, logging,
metrics, verification, and reload behavior.

## listen

```text
Syntax:   listen [http://|https://]<address> [proxy_protocol]
Default:  the listeners named by the site address
Context:  site block
```

Adds a listener to the site. `listen` is a Pingclair directive, read the way
nginx reads its own: `listen 127.0.0.1:8080` and `listen [::1]:8080` bind that
address; `listen :8080`, `listen 8080`, and `listen *:8080` bind every
interface; and an address without a port takes the HTTP port, or the HTTPS port
with `https://`. `proxy_protocol` requires a PROXY protocol header on that
listener. A site whose `listen` names an address does not inherit
`default_bind`.

Refusals: a hostname (`listen` binds and never resolves), an IPv6 address
without brackets, a port that is not a number from 0 to 65535, an unknown flag,
and an address that disagrees with the site's `bind`.

**Changed in 0.2.0:** `listen` keeps the address it names. Earlier releases kept
only the port, so `listen 127.0.0.1:8080` listened on every interface. Write
`listen :<port>` to keep listening everywhere.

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

Writes an access log. The site-level forms mean different things:

- `log` enables the default access log for the site, on standard output.
- `log { … }` configures the site's access log.
- `log <name> { … }` adds a named logger to the site, with its own output.
- `log <name>` sends the site's records to a channel of that name declared in
  the global options with `log <name> { … }`.

In the global options block, an unnamed `log { … }` configures the server's
own process log instead: `output file <path>`, `output stdout`,
`output stderr`, `format json|text`, and `level`. A file sink is created with
mode `0600` if it is missing. `RUST_LOG` takes precedence over a configured `level`,
and the startup banner stays on standard output.

Access logging is a property of the listener, as it is in Caddy: one site's
`log` turns records on for every request that listener serves, and a listener
whose sites never mention `log` writes none. A request whose `Host` matches no
site — or one refused before routing — is written to the process log, which is
where the default access logger goes.

Block options include `output` (`stdout`, `stderr`, or `file <path>`), `format`
(`json`, `console`, `transform <template> [{ time_format <format>; time_local }]`,
or `filter { wrap transform <template> ... }`), `level`, the `hostnames`
selector, `include` and `exclude` filters, `sampling`, and file rotation
(`roll_size`, `roll_keep`, `roll_keep_for`, `mode`, `dir_mode`, and the other
`roll_*` options). Each JSON access record carries a `ts` field: seconds since
the Unix epoch at which the request began.

`format transform` precompiles the template once when configuration loads rather
than evaluating dynamic expressions per request. Named presets `COMMON_LOG` /
`{common_log}` and `COMBINED_LOG` / `{combined_log}` expand Apache Common and
Combined Log Format; field placeholders accept `{request>method}`,
`{request>uri}`, `{request>proto}`, `{request>client_ip}`, `{request>host}`,
`{request>headers><Name>[>0]}`, `{resp_headers><Name>[>0]}`, `{status}`,
`{bytes}`/`{size}`, `{duration}`, `{duration_ms}`, `{ts}`, `{request_id}`, and
`{extra.<key>}`. Sensitive headers, URL query secrets, and `Referer` query
secrets remain masked as `REDACTED`, and control bytes and quotes are escaped to
prevent log injection. Available `time_format` values are
`unix_seconds_float`, `unix_seconds`, `unix_milli`, `unix_nano`, `wall`,
`wall_milli`, `common_log`, `iso8601`, and `rfc3339`. Since `v0.3.0-alpha.8`,
`format filter` enforces header deletion and validates filter paths, and
`format transform` accepts literal JSON braces and `>0` header suffixes.

The JSON record's shape is this server's own, not Caddy's envelope, so a
pipeline written against a Caddy deployment reads different keys. The two are
one table:

| Caddy | Here | Note |
| --- | --- | --- |
| `ts` | `ts` | the same value and shape: Unix seconds with a fraction, at request start |
| `.request.uri` | `.path` | the same value, hoisted |
| `.request.method` | `.method` | hoisted |
| `.request.host` | `.host` | hoisted |
| `.request.proto` | `.protocol` | renamed |
| `.request.client_ip` | `.client_ip` | hoisted; the trusted-proxy policy decides it |
| `.request.headers` | `.request_headers` | hoisted; field names are lower-cased |
| `.resp_headers` | `.response_headers` | renamed |
| `.size` | `.bytes` | the same quantity: response body bytes |
| `.duration` | `.duration_ms` | this one is **milliseconds**, the unit is in the name, and sub-millisecond requests keep their fraction |
| `.status` | `.status` | the only key the two schemas already share |
| — | `.ttfb_ms` | time to first byte in milliseconds; no Caddy equivalent |
| `.bytes_read` | — | request-body bytes are not logged |
| `.level`, `.logger`, `.msg` | — | Caddy's log envelope; here the record is the whole object |

Refusals: a global channel may not use `hostnames`, because it is not attached
to a site. A channel declared twice is refused. `format transform` is refused on
the unnamed global process log and when a template contains an empty or unknown
placeholder or invalid syntax.

Records are batched before they are written. A sink that cannot keep up drops
records and counts them in `pingclair_access_log_dropped_total`.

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

Matches requests by country code or numeric Autonomous System Number (ASN)
against an operator-supplied MaxMind DB (`.mmdb`) file, following
`porech/caddy-maxmind-geolocation` syntax and polarity. Lookups query
`client_ip` after `trusted_proxies` is applied and canonicalize IPv4-mapped
IPv6 addresses for both IPv4 and IPv6 traffic.

Boolean polarity matches upstream permit-list semantics: `allow_*` and `deny_*`
return `true` when the client is permitted by the rule, `deny_*` takes
precedence over `allow_*`, missing or empty country records map to `UNK`, and
missing ASN records map to `0`. Wrap the matcher in
`not { maxmind_geolocation … }` when guarding a blocking handler such as
`respond 403`. ASN rules accept bare integers (`64496`) and case-insensitive
`AS` prefixes (`AS64496`).

Pingclair decodes records by standard MMDB field paths rather than filenames or
vendor metadata, reading `country.iso_code`, `country_code`, or flat two-letter
`country` for countries and `autonomous_system_number` or `asn` (`AS...`) for
ASNs. MaxMind GeoLite2, IP2Location LITE, IPinfo (Lite, Core, Plus, and
`country_asn`), DB-IP, and custom `.mmdb` databases load with the same
configuration. Pingclair does not bundle or download geolocation databases; when
using IP2Location LITE files under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), include the
required attribution (*"Pingclair uses the IP2Location LITE database for IP
geolocation. https://www.ip2location.com"* and *"Pingclair uses the IP2Location
ASN LITE database for autonomous system lookup. https://www.ip2location.com"*).

`db_path` is inspected and buffered in memory (regular files up to 512 MiB,
without `mmap`) during `validate`, startup, reload, and Admin `/load`, and shared
across listeners and unchanged reloads so request evaluation performs no disk
I/O. There is no live file watcher: replacing an `.mmdb` file on disk requires a
configuration reload or process restart.

Refusals: missing `db_path`, an empty rule set, invalid country codes (outside
two ASCII letters or `UNK`), non-numeric ASN tokens (such as `AS-EXAMPLE`),
missing/empty/corrupt `.mmdb` files (naming `db_path`), schema mismatches such
as pairing ASN rules with a country-only database, and unsupported subdirectives
(`allow_subdivisions`, `deny_subdivisions`, `allow_metro_codes`,
`deny_metro_codes`, `allow_cities`, `deny_cities`). For city, subdivision, location, and `{geoip2.*}` placeholders, use global [`geoip2`](#geoip2) with site-level [`geoip2_vars`](#geoip2_vars).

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

Combined `.mmdb` files that carry both country and ASN fields (such as
`ipinfo_lite.mmdb`) accept country and ASN rules together in a single
`maxmind_geolocation` block.

## metrics

```text
Syntax:   metrics [<matcher>] [{ disable_openmetrics }]
Default:  no metrics route
Context:  site block, handle, route
```

Serves the Prometheus scrape endpoint from a site route, so a scraper can read
the numbers without access to the Admin API. The route has the same access restrictions as the site; on a public site,
restrict it with a matcher or `basic_auth`.

The route serves the numbers only while collection is on, which the global
`metrics` option controls (see [Global options](#global-options)). With
collection off, it answers `200` with an empty body.

The exposition is Prometheus text (`text/plain; version=0.0.4; charset=utf-8`)
and stays that whatever the client's `Accept` header says: this build does not
negotiate OpenMetrics, so `disable_openmetrics` is accepted and describes the
behaviour already in force rather than turning something off. A scraper that
asks for OpenMetrics receives the Prometheus text, which such scrapers read.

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

Expands file matching and rewriting into a FastCGI proxy. The upstream is a
FastCGI service such as PHP-FPM. Reverse-proxy options are also accepted where
supported. Request-body buffering policy reaches the FastCGI transport; script
paths retain non-UTF-8 filename bytes, and repeated Cookie lines are combined.
HEAD sends no body, download pacing applies, parameters too large for a FastCGI
record return `431`, and truncated or malformed bodies abort the response.
Since `v0.3.0-alpha.8`, `split` values share strict validation between
Pingclairfile compilation and JSON `validate_config`.

A request that declares no body length — a chunked upload, or a bodyless `POST`
— is read and measured here, up to the route's `request_buffers` and this
server's own buffering ceiling when the route set none; a lengthless body above
that ceiling receives `413`.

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

Performs streaming search-and-replace over identity response bodies across HTTP/1.1, HTTP/2, and HTTP/3. Rules execute sequentially in written order while holding only a bounded trailing carry window (`pattern_len - 1` bytes for literals and at most 4 KiB per regular-expression rule) so multi-chunk matches that cross chunk boundaries rewrite cleanly without buffering the full body.

`replace` runs after `encode` compression negotiation so rewrites apply to plaintext bytes before `encode` compresses the output stream. `stream` is accepted as a compatible flag for configurations written for Caddy's `replace-response` module because every `replace` rule in Pingclair streams by default.

- `max_size` limits the byte count processed per response before abandoning replacement, logging once, and forwarding the rest of the body untouched.
- `compressed` controls responses that already carry a non-identity `Content-Encoding` from an upstream origin: `before_encode` (or `skip`, the default) passes those bodies through untouched, while `refuse` rejects them with `502`.
- When static `file_server` routes carry `replace`, Pingclair serves the uncompressed representation so rewrites see plaintext and applies configured `encode` compression to the rewritten output.
- Equal-length literal rewrites preserve `Content-Length`; length-changing rewrites remove `Content-Length`, add `Transfer-Encoding: chunked` on HTTP/1.1, weaken strong `ETag` validators, and strip stale digest headers.
- Server-Sent Events (`text/event-stream`) flush completed event frames immediately when regular-expression rules do not span `\n\n` or `\r\n\r\n`.

Refusals:

- Empty search patterns, invalid regular expressions, duplicate `max_size`, `compressed`, or `match` subdirectives, `max_size 0`, and literal patterns longer than 64 KiB are refused at load.
- Placing `replace` ahead of `encode` with the global `order` option is refused at load.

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

Holds outgoing response headers and scans at most `max_size` bytes of the initial identity body prefix before sending headers downstream. When `search` matches (literally or as a regular expression with `re`), the server replaces the response status code with `code` (`200..=599`) and releases the buffered prefix followed by the remaining body stream. When `max_size` is reached without a match, the server releases the original headers and buffered prefix immediately and streams the rest of the body without inspecting further bytes.

- Response cache hits and `text/event-stream` responses are bypassed so event streams never stall on prefix scanning.
- `compressed` follows the same `before_encode` / `skip` and `refuse` (`502`) rules as `replace`.

Refusals:

- Status codes outside `200..=599`, empty patterns, invalid regular expressions, `max_size` outside `1B..=8MiB`, and `order` rules placing `replace_status` before `encode` are refused at load.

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

Bounds or replaces the request body.

- `max_size` refuses a larger body with `413`, whether its length was declared
  or it streamed past the limit. Sizes follow the SI/IEC split: `10MB` is
  10,000,000 bytes and `10MiB` is 10,485,760.
- `read_timeout` and `write_timeout` bound reading the body and writing the
  response for this route. A stalled upload is answered `408`.
- `set` replaces the body with the given text, after placeholders are expanded.
  The client's own bytes are discarded as they arrive rather than buffered.

A site-level `request_body` without a matcher applies to every request in the
site, including requests answered inside `handle` blocks. A `request_body`
inside a `handle` overrides it for that route.

**Changed in 0.2.0:** there is no request-body limit unless one is configured.
Earlier releases refused proxied bodies over 1 MiB by default.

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

Forwards requests to one or more upstreams. `lb_policy` chooses how requests
are spread over them; the default is `random`, which is Caddy's default.
`lb_policy first` sends every request to the first available upstream.

A hostname upstream is resolved again on the interval set by the global
`dns_refresh`, so a backend that restarts on a new address is followed without
a reload. A failed lookup keeps the previous address in rotation.

`header_up` and `header_down` edit the request on its way to the upstream and
the response on its way back. Both take the same four shapes as the `header`
directive, with the same meaning: `X-Name value` sets, `+X-Name value` appends,
`-X-Name` removes, `?X-Name value` sets only when the field is absent, and
`>X-Name find replacement` rewrites an existing value by regular expression.
Values are templates, so `header_up X-Real-IP {client_ip}` forwards the address
the trusted-proxy policy resolved.

The origin's own `Server` field line reaches the client unchanged: Caddy sets
its own before the handler chain and the proxy's copy of the upstream headers
replaces it, and this server follows that rule, adding `Server: Pingclair`
only to responses it generates itself. `Via` is appended, not replaced, and
names this intermediary (`1.1 Pingclair`) after whatever chain the response
already crossed. Responses also carry `X-Request-Id`, which the server
generates for every request it handles.

Active health checks probe each upstream out of band. A failed upstream leaves
rotation before a user request reaches it, and rejoins after the configured
number of successful probes. A `backup` upstream is used only when every
primary upstream is unavailable. An upstream weight of `0` drains it: it
receives no requests.

Configure timeouts in a `transport http` block: `connect_timeout` (Caddy's
`dial_timeout`), `first_byte_timeout` (Caddy's `response_header_timeout`),
`read_timeout`, and `write_timeout`. Inside `transport http`,
`proxy_protocol v1|v2` writes an HAProxy PROXY protocol header immediately
after the upstream dial, before TLS negotiation and before any HTTP request
bytes, using the accepted downstream client address as source and listener
address as destination. When `proxy_protocol` is configured, upstream
connection reuse is disabled so pooled HTTP/1.1 or HTTP/2 sessions never
carry an earlier client's identity. `lb_try_duration` limits how long after the
request arrived a new attempt may start; it does not terminate an active response.

An upstream `103 Early Hints` reaches an HTTP/1.1 client before the final
response. On `v0.3.0-alpha.8`, the HTTP/2 path drops interim responses inside
`pingora-core 0.9.0`; on `main` after `v0.3.0-alpha.8`, a vendored
`pingora-core` patch forwards HTTP/2 `1xx` responses (ignoring `101` and late
`1xx`, stripping connection-specific headers). The HTTP/3 path skips them by
design. On `main` after `v0.3.0-alpha.8`, HTTP/1 `Content-Length` proxied
bodies also flush after every chunk while preserving `Content-Length`, and
undeclared HTTP/1 chunked request trailers fail closed with `501` and close
the connection.

A `502` or `504` that Pingclair generates itself carries
`Proxy-Status: pingclair; error=…`, on the built-in error path. Custom `handle_errors` responses omit it too;
absence alone does not identify a backend response. Once the upstream may have seen a request, an automatic retry repeats only
idempotent methods.

Refusals:

- An unknown option is refused with its full name, such as
  `Unknown directive 'reverse_proxy: dial_timeout'`.
- A weight above 100 is refused, and so is a pool in which every primary
  upstream has weight 0.
- The `transport http` options without an equivalent in this build
  (`read_buffer`, `write_buffer`, `max_conns_per_host`, `keepalive_interval`,
  and the others Caddy inherits from Go's HTTP client) are refused by name.
- `transport http { proxy_protocol … }` accepts only a single `v1` or `v2`
  argument with no block and no duplicates; writing `proxy_protocol` directly
  inside `reverse_proxy` is refused.

**Changed in 0.2.0:**

- The default `lb_policy` is `random`; write `lb_policy round_robin` to keep
  the earlier alternation.
- `lb_try_duration` no longer terminates a slow response or a long event stream. Bound
  a slow backend with `first_byte_timeout` or `read_timeout` instead.
- Behind `trusted_proxies`, `{remote_host}` is the connection's peer and
  `{client_ip}` is the client. `header_up X-Real-IP {client_ip}` forwards the
  client.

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

The [reverse proxy guide](/guides/reverse-proxy/) explains each option.

`request_buffers <size|unlimited>` and `response_buffers <size|unlimited>`
buffer before forwarding, then stream the remainder after the ceiling. Here
`unlimited` still has an 8 MiB memory ceiling. Sizes use SI/IEC units, so
`1MB` and `1MiB` differ. Request buffering also reaches FastCGI.
A FastCGI request that never declared a `Content-Length` — a chunked upload,
or an HTTP/2 or HTTP/3 body — is read so its length can be measured before
PHP-FPM sees it, which makes the ceiling a hard limit for that shape: a body
past it is answered `413` instead of being forwarded as a body PHP-FPM would
read as empty.
`flush_interval -1` flushes immediately and bypasses response-cache admission.

## root

```text
Syntax:   root [<matcher>] <path>
Default:  none
Context:  site block, handle_errors
```

Sets the site root: the directory that `file_server`, `try_files`, and the
other file-handling directives resolve paths against. `file_server` can take a
root of its own, but setting it here keeps every directive pointed at one
location. Inside `handle_errors`, `root` sets the error route's own root.

```caddyfile
example.com {
    root * /srv/public
    file_server
}
```

Refusals: `root` inside an ordinary `handle` or `route` is not supported.
Path-scoped and named-matcher roots are also refused. Use `root * <path>`
at site level or inside `handle_errors`.

## route

```text
Syntax:   route [<matcher>] {
              <directives...>
          }
Default:  none
Context:  site block, handle, route
```

Runs the directives inside in the order they are written, instead of the
directive order. Use it when a narrower directive must run ahead of a broader
one that the directive order ranks first. The same matcher-token rule as
`handle` applies.

```caddyfile
example.com {
    route {
        file_server /assets/*
        respond "fallback" 200
    }
}
```

Each `handle` inside a `route` that holds its own `reverse_proxy` is its own
route, with its own upstream pool and proxy policy, and the blocks are still
tried in the order they are written. Before 0.2.3 every proxied request in the
block reached the first block's upstream. A `route` that puts shared
directives in front of several proxying `handle` blocks cannot be split that
way and is refused at load; give each `reverse_proxy` its own top-level
`handle` instead.

## tls

```text
Syntax:   tls internal
          tls <cert_file> <key_file>
          tls <email>
          tls { <options> }
Default:  automatic HTTPS for public names
Context:  site block
```

Controls where the site's certificate comes from. Without a `tls` line, a public
hostname receives a certificate from Let's Encrypt automatically.

| Form | Behavior |
| --- | --- |
| `tls internal` | Issues from a persistent local certificate authority: a root, and an intermediate that signs the 90-day leaves. Clients must trust its root; `pingclair trust` installs it. |
| `tls <cert> <key>`, or `cert` and `key` in the block | Uses certificate and key files issued elsewhere. `validate` reads both files and refuses a pair that does not match. |
| `tls <email>` | Sets the ACME account email and keeps automatic issuance. |
| `tls { auto }` | Obtains a public certificate over ACME and renews it, which is also the default for a public name (including `tls { dns … }` and blocks that only tune options like `http3 off`). |

The block also accepts `acme_email` (or `email`), `ca`, `eab`, `ca_root`,
`preferred_chains`, `issuer acme`, `http3`, `default_sni`, `client_auth`,
`renewal_window_ratio`, and the DNS-01 options (`dns`, `resolvers`, `dns_ttl`,
`propagation_delay`, `propagation_timeout`, `dns_challenge_override_domain`).

On `main` after **v0.3.0-alpha.8**, `eab <key_id> <mac_key>` configures
RFC 8555 §7.3.4 External Account Binding (padded or unpadded base64url
`mac_key`, masked as `[redacted]` in Admin reads and `Debug` output). The
Caddy-standard `issuer acme { … }` block accepts `dir` (or `ca`), `email`,
`eab`, `trusted_roots` (or repeatable `ca_root`), `preferred_chains`,
`disable_http_challenge`, `disable_tlsalpn_challenge`, and `alt_tlsalpn_port`
(`1`–`65535`). Challenge options (`disable_http_challenge`,
`disable_tlsalpn_challenge`, `alt_tlsalpn_port`) belong inside `issuer acme`
only. Bare `tls { issuer acme }` enables automatic public issuance when no
`cert`/`key` or `internal` is set. Public ACME uses HTTP-01 with TCP
TLS-ALPN-01 (`acme-tls/1`) fallback by default (`*.` wildcards still require
DNS-01). See [TLS: what you can tune](/guides/tls-tuning/#-acme-external-account-binding-and-issuer-acme)
for ARI (RFC 9773), TLS-ALPN-01, and `alt_tlsalpn_port` behavior.

`ca <directory_url>` overrides the global `acme_ca` directory URL for this site,
and `ca_root <pem_file>` (repeatable) overrides the global `acme_ca_root`
bundle with custom PEM trust anchors that replace the default WebPKI roots when
connecting to the ACME server. `preferred_chains` overrides the global chain
preference for this site. Setting `ca`, `ca_root`, or `preferred_chains`
without `cert`/`key` or `internal` keeps automatic ACME issuance enabled.

ACME accounts and issued certificates are stored per directory URL under
`<store>/acme/<issuer_key>/account.json` (mode `0600`) and
`<store>/certificates/<issuer_key>/<site>/`, so switching to staging or a
private CA does not reuse another authority's account. Since `v0.3.0-alpha.7`,
`acme_issuer_key` appends a 16-hex-character SHA-256 suffix
(`<host_port>-<trimmed_path>-<16hex>`, or `<host_port>-<16hex>` for root paths;
Let's Encrypt yields `<host>-directory-<16hex>`) so distinct directory URLs
cannot collide on disk,
and since `v0.3.0-alpha.8`, TLS store directories are restricted to mode `0700`
on Unix and IP-literal certificates are served even when clients omit SNI.
Existing Let's Encrypt accounts at `<store>/acme/account.json` and
`<store>/acme/account.staging.json` remain readable as legacy fallbacks for
their matching built-in directories.

When an ACME server offers alternate certificate chains via RFC 8555
`Link: <...>; rel="alternate"` headers, Pingclair downloads same-origin HTTPS
alternates and selects the first matching chain according to `preferred_chains`
(`smallest` by PEM byte length, `any_common_name`, or `root_common_name`). When
no offered chain matches, Pingclair logs a warning and uses the authority's
default chain.

Every address of a site has a certificate: `tls internal` issues one leaf per
name, and a `tls <cert> <key>` pair answers for each of the site's names. A
`*.example.com` site orders one wildcard certificate, which covers exactly one
label. Valid Unicode domain names and `*.` wildcards in site addresses,
`default_sni`, and `dns_challenge_override_domain` normalize to lowercase ASCII
A-labels (`xn--...`) at load time, stripping a single trailing root dot;
repeated trailing dots, empty labels, and malformed IDNA labels are refused
during validation.

`http3 off` takes this site out of HTTP/3: its QUIC handshake is refused and
its responses do not advertise HTTP/3 in `Alt-Svc`, while other sites on the
port keep it. It does not create or remove the QUIC listener; the global
`servers { protocols … }` list decides that
([TLS: what you can tune](/guides/tls-tuning/#-which-protocols-are-served)).

`client_auth` follows the most specific site for the name the client sent, as
the certificate does: an exact site without `client_auth` does not request a client
certificate even when a wildcard site on the same port does. A client
certificate whose usage extensions exclude client authentication is refused.

`client_auth` also accepts `trust_pool inline|file|combined|system` (`trust_pool file`
accepts positional paths or a `{ pem_file ... }` block, never both; duplicate
`trust_pool` directives and empty pools fail closed since `v0.3.0-alpha.8`),
`verifier leaf file <paths...>`, `verifier leaf folder <directory>`, or a block
containing leaf loaders. It pins the presented leaf after chain verification.
Folders are scanned recursively for `.pem` files and rescanned on reload; other
verifier modules are refused. Since `v0.3.0-alpha.7`, any server declaring
`tls.client_auth` is rejected if any listener it binds is plaintext.

Refusals:

- A bare `tls` — no argument and no block — is refused, as Caddy refuses it: it
  names nothing, and a site address with a hostname already gets automatic
  HTTPS. Write `tls internal`, `tls <cert> <key>`, `tls <email>` or a
  `tls { … }` block.
- `dns` accepts `cloudflare`, `alidns`, `dnspod`, `route53`, `digitalocean`,
  `hetzner`, `desec`, `duckdns`, `rfc2136`, and `exec`. Each takes its own
  positional or block settings; see
  [DNS-01 providers](https://github.com/dorianverlaine/pingclair/blob/main/docs/dns01-providers.md)
  for credentials and limits. Since `v0.3.0-alpha.8`, DNS-01 waits for
  propagation by default (`2s` initial delay, `120s` timeout, querying `1.1.1.1`
  and `8.8.8.8`; set `propagation_timeout 0s` to opt out), and `dns exec`
  blocks `PINGCLAIR_DNS01_*`, `CERTBOT_*`, `PATH`, dynamic-linker (`LD_*`,
  `DYLD_*`, `GLIBC_TUNABLES`), shell/loader/resolver/OpenSSL, and
  interpreter-injection environment variables. An unknown provider name is
  refused by name.
- `protocols`, `ciphers`, `curves`, `alpn`, `on_demand`, `key_type`,
  `issuer` modules other than `acme`, and the other Caddy options not listed
  above are refused by name. On-demand issuance is a non-goal: certificate names
  are fixed when configuration loads, and client handshakes never trigger
  issuance for unconfigured hostnames.
- `acme_ca` and `tls { ca }` require an HTTPS URL with no embedded userinfo
  credentials.
- `tls internal` cannot be combined with `auto`, an ACME email, `ca`, `eab`,
  `ca_root`, `preferred_chains`, `issuer`, `disable_http_challenge`,
  `disable_tlsalpn_challenge`, `alt_tlsalpn_port`, DNS-01 options, or
  certificate files.
- Flat `ca_root` cannot be mixed with `issuer acme { trusted_roots … }` or
  `issuer acme { ca_root … }`; duplicate `ca`/`dir`, `eab`,
  `preferred_chains`, or `email`/`acme_email` across flat `tls` and
  `issuer acme` are refused; disabling both HTTP-01 and TLS-ALPN-01 without
  DNS-01 is refused; and duplicate hostnames must agree on effective ACME issuer
  and challenge settings.
- A TLS site with no usable certificate source (including `tls.auto` under
  global `auto_https off`, or `tls.auto` without a valid public DNS hostname) is
  refused.
- Certificate files on a site with no name, or on the `_` site, are refused.

**Changed in 0.2.0:** the internal authority's files moved to
`<store>/pki/authorities/local/`, the layout Caddy uses. The old
`<store>/internal/` tree is not migrated: a new authority is created, and
clients must trust its root again.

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

Captures matched requests, response metadata, and optional bounded streaming
body prefixes, writing structured records under target `http.handlers.trace` to
the process log across HTTP/1.1, HTTP/2, and HTTP/3.

Setting `level` (such as `debug`) opens `http.handlers.trace` in the process log
filter to the lowest active severity configured across all routes unless `RUST_LOG`
explicitly sets `http.handlers.trace`. Requests on unmatched routes remain
untraced.

Body capture records only up to `body` bytes (`1024` when omitted on bare `body`,
capped at `65536` bytes) without buffering full request or response streams.
Sensitive headers (`Authorization`, `Cookie`, `Set-Cookie`, API keys), `Referer`
query strings, and sensitive URL query parameters are masked as `REDACTED` when
formatted.

Refusals: invalid option names, unknown log levels, non-integer `body` sizes,
`body` values above `65536`, and unclosed arguments are refused at load time and
on Admin `/load`.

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

Selects a file candidate and rewrites the request to it. Every positional
argument is a candidate, including the first path; this directive takes no
matcher token. Candidates use the configured root, support placeholders and
globs, and retain non-UTF-8 filename bytes. `=404` is an error fallback.
Unknown policies and unsafe paths are refused.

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

Changes the request path. Prefix and suffix removal ignore ASCII letter case,
matching path routing and `handle_path`. Operands resolve placeholders before
the operation; regular-expression replacements use `$1` for a capture.
`${1}` is read as the placeholder `{1}`, so it does not preserve the capture.
Unknown operations, wrong argument counts, blocks, and invalid regular
expressions are refused.

Two Caddy operations are refused by name rather than approximated: `replace`
substitutes a substring of the path while the `rewrite` here replaces the whole
path, and `query` edits the query string, which nothing here rewrites yet. The
message names the operation and the reason, so the refusal is not read as a
typo.

```caddyfile
http://:8080 {
    uri path_regexp ^/old/(.*)$ /new/$1
    reverse_proxy 127.0.0.1:3000
}
```

## Global options

Global options go in the unnamed block at the top of the file. Options that
Caddy nests under `servers { … }` are accepted there.

| Option | Syntax | Notes |
| --- | --- | --- |
| `acme_ca` | `acme_ca <directory_url>` | Default HTTPS ACME directory URL (defaults to Let's Encrypt production). Accounts and certificates are isolated per directory URL. |
| `acme_ca_root` | `acme_ca_root <pem_file>` | PEM bundle of root certificates that replaces the default WebPKI trust store when connecting to the ACME server. |
| `acme_eab` | `acme_eab { key_id <id>; mac_key <key> }` | Default RFC 8555 §7.3.4 External Account Binding credentials (`main` after `v0.3.0-alpha.8`). `mac_key` is padded or unpadded base64url and masked as `[redacted]`. Inherited only by sites staying on the global ACME directory. |
| `acme_dns` | `acme_dns <provider> …` | Global DNS-01 credentials; the same providers as a site `tls { dns … }` block ([DNS-01 providers](https://github.com/dorianverlaine/pingclair/blob/main/docs/dns01-providers.md)). |
| `preferred_chains` | `preferred_chains smallest \| { root_common_name <names...> \| any_common_name <names...> }` | Selects a preferred alternate chain when the ACME server returns `Link: <...>; rel="alternate"` headers; falls back to the default chain when none matches. |
| `client_ip_headers` | `client_ip_headers <field> ...` | Ordered client-identity sources, also supported inside `servers`; only trusted peers may supply them. |
| `default_sni` | `default_sni <name>` | Certificate name for a client without SNI, including HTTP/3; an explicit unknown name is still refused. |
| `ocsp_stapling` | `ocsp_stapling off` | Accepted because this build does not staple OCSP. Bare and `on` forms are refused. |
| `renewal_window_ratio` | `renewal_window_ratio <ratio>` | Renewal window as a fraction of certificate lifetime; a site may override it in `tls`. |
| `admin` | `admin [<address> [<token>]] [{ origins …; enforce_origin }] \| off` | Enables the Admin API; the default address is `127.0.0.1:2019`. With a token, requests must send `Authorization: Bearer <token>`; without one, only loopback clients are admitted. Without this option, there is no Admin API ([Admin API](/reference/admin-api/)). |
| `allow_empty` | `allow_empty` | Permits an idle configuration with no HTTP site, `layer4` listener, or Admin API; without it, validation and startup refuse empty files. |
| `auto_https` | `auto_https on \| off \| disable_redirects \| ignore_loaded_certs` | Controls automatic HTTPS and the port 80 redirect. `disable_redirects` leaves the automatic HTTP port unbound. `disable_certs` is refused by name. |
| `cert_export_dir` | `cert_export_dir <path>` | Optional directory that receives atomic copies at `<path>/<domain>/fullchain.pem` (`0644`) and `privkey.pem` (`0600`). Off by default; refuses paths overlapping `storage`. |
| `default_bind` | `default_bind <host>` | The `bind` host for every site that names none and whose `listen` entries name no address. One address only. |
| `dns_refresh` | `dns_refresh <duration> \| off` | Interval for resolving hostname upstreams again. The default is `30s`. `off` keeps the addresses resolved at startup. A bare number is refused. |
| `email` | `email <address>` | ACME account email. |
| `filesystem` | `filesystem <name> local\|s3 [<arg>] [{ … }]` | Declares a named filesystem backend selectable by `fs <name>` or `file_server { fs <name> }` (`v0.3.0-alpha.8`). The `s3` backend is read-only and accepts `bucket`, `region`, `endpoint`/`host`, `prefix`, `access_key`/`access_id`/`access_key_id`, `secret_key`/`secret_access_key`, `session_token`, `use_path_style`/`force_path_style`, `insecure`, `ca_root`, and `timeout`. |
| `geoip2` | `geoip2 { databaseDirectory <dir>; editionID <ids>; db_path <paths...> }` | Configures `.mmdb` databases for site-level [`geoip2_vars`](#geoip2_vars) `{geoip2.*}` lookups. Auto-download and lock options are refused. See [`geoip2`](#geoip2). |
| `grace_period` | `grace_period <duration>` | How long a graceful stop lets running requests finish. The default is `30s`. The process exits as soon as the last request ends. |
| `http_port`, `https_port` | `http_port <port>` | The ports that scheme-only addresses (`http://example.com`, `https://example.com`) and automatic HTTPS use. The defaults are 80 and 443. |
| `layer4` | `layer4 { <address> { … } }` | Raw TCP listeners (with TLS SNI or ALPN and source-IP matchers) and `udp/` listeners (with source-IP matchers). See [`layer4`](#layer4). |
| `log` | `log [<name>] { … }` | An unnamed block configures the process log; a named block declares an access-log channel ([`log`](#log)). |
| `metrics` | `metrics [{ per_host; observe_catchall_hosts }]` | Turns metrics collection on. Without it, nothing is collected and the scrape endpoints answer empty. `per_host` adds a `host` label for the hosts the configuration serves. |
| `order` | `order <directive> first\|last\|before <d>\|after <d>` | Moves a directive in the directive order. |
| `servers` | `servers [<address>] { … }` | Listener options: `protocols`, `trusted_proxies static \| cloudflare …`, `client_ip_headers`, `expected_underscore_headers`, `listener_wrappers { proxy_protocol }`, and `metrics`. An addressed block applies to that one listener and may set only those options. |
| `storage` | `storage file_system <path> \| { root <path> }` / `storage s3 [<bucket>] { … }` / `storage redis [<host:port>] { … }` | Configures TLS and ACME storage (`v0.3.0-alpha.8` adds `s3`, `redis`, and block-form `file_system`). Takes precedence over `PINGCLAIR_TLS_STORE`. `s3` accepts `bucket`, `region`, `endpoint`/`host`, `prefix`, `access_key`/`access_id`/`access_key_id`, `secret_key`/`secret_access_key`, `session_token`, `use_path_style`/`force_path_style`, `insecure`, `ca_root`, and `timeout`. `redis` accepts `address` or `host`/`port`, `username`, `password`, `db`, `key_prefix`/`prefix`, `tls_enabled`, `tls_ca_root`, and `timeout`. Other storage modules are refused. |
| `trusted_proxies` | `trusted_proxies [static] <cidr \| private_ranges> ...` or `trusted_proxies cloudflare` | Peers allowed to state the client address in forwarding headers. Inside `servers { … }`, name an `ip_source` module (`static` or `cloudflare`). One line per scope. |

Inside `servers`, `client_ip_headers <field> ...` lists the headers that may
name the client, in order. Without it, the client comes from `X-Forwarded-For`
and `Forwarded`, with `X-Real-IP` when neither was sent.

Inside `servers`, `expected_underscore_headers <name> ...` allowlists request
fields whose names contain an underscore; a trailing `*` matches a prefix.
Without the option, nothing with an underscore reaches a handler, which is
Caddy's default. An addressed `servers <address> { … }` block replaces the
unnamed list for that one listener.

`trusted_proxies cloudflare` accepts an optional `{ interval <duration>; timeout <duration> }`
block (`1h` interval and `15s` per-request timeout by default). Before binding
listeners, Pingclair fetches Cloudflare's IPv4 and IPv6 CIDR lists over HTTPS,
waiting up to `timeout`, and then refreshes both feeds on a jittered interval.
If the initial fetch fails, the server starts with an empty dynamic set
(ignoring forwarded client headers and rejecting `proxy_protocol` connections
for that source until a retry succeeds on a `5s`–`60s` backoff capped by `interval`). Once a valid snapshot is
loaded, any failed refresh keeps the previous CIDR set active, sets
`pingclair_trusted_proxy_source_stale{provider="cloudflare"}` to `1`, and logs
one warning line per failed refresh.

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

A few of Caddy's global options are refused by name rather than accepted and
ignored: `on_demand_tls` (issuance driven by a client handshake, which is an
explicit non-goal because certificate names are fixed at configuration load
time) and unsupported `storage` or `filesystem` modules. Each refusal names
the option. `servers { timeouts { … } }` is refused as well: the spelling for
the same limits here is the site-level [`limits`](#limits) block.

**Changed in 0.2.0:**

- `CF-Connecting-IP` names the client only when `client_ip_headers` lists it.
- Metrics are collected only when `metrics` is set.
- `trusted_proxies` inside `servers` requires the `static` module name, and a
  second `trusted_proxies` line in the same scope is refused.
- `bind` and `default_bind` with more than one address are refused.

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

📚 The [CHANGELOG](https://github.com/dorianverlaine/pingclair/blob/main/CHANGELOG.md) records the evidence and complete 0.2.0 upgrade list.

⚠️ Restart the service after changing global `metrics`. Applying this change
through `/load` returns `409 restart_required`. See
[runtime_listeners.rs](https://github.com/dorianverlaine/pingclair/blob/main/pingclair/src/runtime_listeners.rs).
