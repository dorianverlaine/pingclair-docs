---
title: Install
h1_emoji: '📦'
sidebar:
  order: 1
description: Install Pingclair on Linux from a release binary, with Docker, or from source, and verify the service.
---

Pingclair is distributed as a single binary. This page describes installation,
installed files, and service verification for the **v0.2.6** stable release and
the **v0.3.0-alpha.8** preview.

## 🧾 What you need

- For the Linux service installer, a Linux host on `x86_64` or `aarch64`.
- `glibc` 2.39 or newer and the GNU C++ runtime (`libstdc++.so.6`,
  `libgcc_s.so.1`, `libm.so.6`, and `libc.so.6`) for the dynamically linked
  Linux release tarballs. Older distributions and minimal containers
  (`FROM scratch` or distroless) cannot run the release tarball binary directly
  and should use the published container image or build from source.
- `sudo` or root: the installer writes to `/usr/local/bin`, `/etc/Pingclair`,
  `/var/lib/pingclair`, and `/etc/systemd/system`.
- `systemd` for the service path. On a host without it, use Docker or run the
  server in the foreground; both are covered below.
- Ports 80 and 443 reachable from the internet if you want public certificates
  ([HTTPS](/start/https/)). On a cloud instance, that usually means opening them
  in the provider's firewall as well.

Starting with **v0.3.0-alpha.8**, GitHub releases publish archives using Rust
target-triple filenames (`pingclair-<version>-<target>.tar.gz`) for five
targets:

| Platform | Archive filename |
| --- | --- |
| Linux `x86_64` | `pingclair-0.3.0-alpha.8-x86_64-unknown-linux-gnu.tar.gz` |
| Linux `aarch64` | `pingclair-0.3.0-alpha.8-aarch64-unknown-linux-gnu.tar.gz` |
| macOS `x86_64` | `pingclair-0.3.0-alpha.8-x86_64-apple-darwin.tar.gz` |
| macOS `aarch64` | `pingclair-0.3.0-alpha.8-aarch64-apple-darwin.tar.gz` |
| FreeBSD `x86_64` | `pingclair-0.3.0-alpha.8-x86_64-unknown-freebsd.tar.gz` |

Each archive and the merged checksum file (`pingclair-<version>-checksums.txt`)
includes detached Cosign keyless OIDC certificate and signature files (`.pem`
and `.sig`, signed by Cosign v2.6.6). Verify a downloaded archive with:

```bash
cosign verify-blob \
  --certificate pingclair-0.3.0-alpha.8-x86_64-unknown-linux-gnu.tar.gz.pem \
  --signature pingclair-0.3.0-alpha.8-x86_64-unknown-linux-gnu.tar.gz.sig \
  --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
  --certificate-identity-regexp "^https://github\.com/dorianverlaine/pingclair/\.github/workflows/release\.yml@refs/tags/v" \
  pingclair-0.3.0-alpha.8-x86_64-unknown-linux-gnu.tar.gz
```

The installer script verifies these detached `.pem` and `.sig` files
automatically when `cosign` is installed on the host. Releases also attach
GitHub Actions build provenance attestations (`gh attestation verify`).

## 📦 Install the latest stable release

```bash
curl -fsSL https://pingclair.com/install.sh | sudo bash
```

The script reads the release channel at `releases.pingclair.com`, prints the tag
it is about to install, and checks the archive against the SHA-256 that channel
publishes for it — an archive that does not match is refused, not extracted. If
that host cannot be reached it falls back to the GitHub releases API and the
checksum file published beside the archive, so the install does not depend on
one provider. It then creates the service user, grants that user the capability
to bind low ports, writes the default configuration, installs the unit, and
starts the service.

## 🔌 Install the preview

The same installer follows the R2 prerelease channel with `--prerelease`:

```bash
curl -fsSL https://releases.pingclair.com/pingclair/install.sh | sudo bash -s -- --prerelease
```

The command reads `channels/prerelease` from `releases.pingclair.com` and
verifies the selected archive against the SHA-256 in that channel. The current
preview is `v0.3.0-alpha.8`. It works on a new host and upgrades an existing
installation while preserving the configuration and TLS store. The preview is
not a production support channel. If the R2 host cannot be reached, the
installer selects the newest GitHub release marked as a prerelease and verifies
its published checksum file.

## 🛠️ Install an unreleased `main` build

To run an unreleased fix, build `main` on the host instead:

```bash
curl -fsSL https://pingclair.com/install.sh | sudo bash -s -- --main
```

`--main` clones and compiles the server on the host. It needs Rust 1.100 or newer
and the C toolchain BoringSSL and jemalloc require: `cmake`, `clang`,
`libclang-dev`, `g++`, and `git`. The script installs those packages itself on
both `apt` and `dnf` systems. The first build takes several minutes because
BoringSSL is compiled from source.

<span id="️-what-the-installer-left-behind"></span>

## 🗂️ Installed files

| Path | What it holds |
| --- | --- |
| `/usr/local/bin/pingclair` | The server binary. |
| `/usr/local/bin/pc` | A symlink to the same binary, for the short form. |
| `/etc/Pingclair/Pingclairfile` | The configuration the service runs. |
| `/etc/Pingclair/Pingclairfile.example` | A commented example, never overwritten by an upgrade. |
| `/var/lib/pingclair/.local/share/pingclair` | The certificate store: the service user's data directory, which is where the binary looks by default. |
| `/var/lib/pingclair/html` | The placeholder site served on port 80. |
| `/var/log/pingclair` | Where a `log` sink writes once you configure one. |
| `/etc/systemd/system/pingclair.service` | The service unit, enabled and running. |
| `/etc/systemd/system/pingclair.socket` | The socket-activation unit (`LISTEN_FDS`) for zero-drop restarts (`v0.3.0-alpha.8`). |

After installation, the service uses this default configuration to serve the
welcome page:

```caddyfile
# 🦀 Pingclair default configuration file
# Management commands: pc service <start|stop|reload|status>

:80 {
    # Welcome page
    file_server /var/lib/pingclair/html
}
```

The service user and the certificate store are created only if they are missing,
and an existing `/etc/Pingclair/Pingclairfile` is never replaced. Re-running the installer upgrades the service while preserving these files
([Upgrading and removing](/start/upgrade/)).

## ✅ Verify the installation

Check the installed version:

```bash
pingclair version
```

A stable installation reports `v0.2.6`; `--prerelease` currently reports
`v0.3.0-alpha.8`. `pc version` reports the same version. Check the service
status next:

```bash
pc service status
```

```text
● pingclair.service - Pingclair High-Performance Web Server
     Loaded: loaded (/etc/systemd/system/pingclair.service; enabled; preset: enabled)
     Active: active (running) since Tue 2026-09-22 03:21:55 UTC; 42s ago
       Docs: https://pingclair.com/start/service/
   Main PID: 27630 (pingclair)
     Status: "Serving"
      Tasks: 12 (limit: 627)
     Memory: 8.2M (peak: 8.5M)
```

The server reports `Status: "Serving"` through the unit's `notify` mechanism
only after every listener is bound.

Send an HTTP request to the server:

```bash
curl -i http://localhost/
```

A `200` with `ETag` and `Last-Modified` means the file server answered, and the
body is the placeholder page in `/var/lib/pingclair/html`.

## 🐳 Docker

The published image runs config-file mode: its entrypoint is `pingclair` and its
default command is `run /etc/pingclair/Pingclairfile`. The image declares
`/etc/pingclair` and `/var/lib/pingclair` as volumes, and exposes ports 80 and 443.

```yaml
services:
  pingclair:
    image: ghcr.io/dorianverlaine/pingclair:v0.2.6
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp" # HTTP/3
    volumes:
      - ./conf:/etc/pingclair:ro
      - ./site:/srv:ro
      - pingclair_tls:/var/lib/pingclair

volumes:
  pingclair_tls:
```

```bash
mkdir -p conf site
printf ':80 {\n    file_server /srv\n}\n' > conf/Pingclairfile
echo '<h1>hello from the container</h1>' > site/index.html
docker compose up -d
curl -i http://localhost/
```

Three points require attention:

- **Do not add `command:`.** The image default is already
  `run /etc/pingclair/Pingclairfile`, and overriding it replaces that command.
- **Mount all of `/var/lib/pingclair`, not only the certificate directory.**
  The store keeps state beside the certificates, and a container recreated
  with only part of it mounted loses that state.
- **Pin a released tag.** `latest` follows the newest stable release; production
  should name the version, as the example does. Use `v0.3.0-alpha.8` to test the
  current preview. Published tags are listed on the
  [package page](https://github.com/dorianverlaine/pingclair/pkgs/container/pingclair).

On a host where your user is not in the `docker` group, prefix the commands with
`sudo`, or join the group once with `sudo usermod -aG docker "$USER"` and start a
new login session. On Ubuntu, the `docker compose` plugin comes from the
`docker-compose-v2` package.

## 🛠️ Build from source

```bash
git clone https://github.com/dorianverlaine/pingclair
cd pingclair
cargo build --release
```

Requirements: Rust 1.100.1 (the version CI pins), `cmake`, `clang`,
`libclang-dev`, `g++`, and `git`. BoringSSL is compiled from source as part of
the build, so the first build takes several minutes.

## ⚠️ When the install fails

- **`This script must be run as root`.** The script writes outside your home
  directory and installs a unit. Re-run it with `sudo`.
- **`setcap: command not found` on Fedora.** That is the `libcap` package. The
  installer adds it, but a hand-built host may lack it, and without the
  capability the service cannot bind ports 80 and 443.
- **`Job for pingclair.service failed` right after the install.** Read
  `journalctl -u pingclair -n 20`. Common causes are a configuration that does
  not validate, or something already listening on port 80.
- **The service is running but nothing answers from outside.** Check the provider's firewall or security
  group first, then the host's own rules.
- **The host has no `systemd`.** The binary is installed and usable, but the
  installer's service step cannot run. Use Docker, or `pingclair run`.

<span id="-removing-it-again"></span>

## 🧹 Removing Pingclair

[Upgrading and removing](/start/upgrade/) describes removal commands and the
directories retained for reinstall or rollback.

## 🧭 Next steps

- [Quickstart](/start/quickstart/): replace the placeholder with your own
  configuration and serve a real site.
- [HTTPS](/start/https/): certificates for a public name.
- [Run it as a service](/start/service/): what the unit does and how to reload
  it safely.
