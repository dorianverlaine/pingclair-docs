---
title: Run it as a service
h1_emoji: '🔁'
sidebar:
  order: 4
description: The systemd unit settings, service commands, reload behavior, log locations, and troubleshooting procedures.
---

The installer creates and enables a `systemd` unit. This page explains its
settings, service commands, and procedures for investigating startup failures
and rejected configuration reloads.

## 🧾 What the unit does

```bash
systemctl cat pingclair
```

The relevant unit settings are:

```text
[Unit]
After=network-online.target pingclair.socket
Wants=network-online.target pingclair.socket

[Service]
Type=notify
NotifyAccess=main
User=pingclair
Group=pingclair
RuntimeDirectory=pingclair
RuntimeDirectoryMode=0700
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
Environment="RUST_LOG=info"
ExecStart=/usr/local/bin/pingclair run /etc/Pingclair/Pingclairfile
ExecReload=/usr/local/bin/pingclair service apply-reload
Sockets=pingclair.socket
WorkingDirectory=/var/lib/pingclair
Restart=on-failure
RestartPreventExitStatus=1
RestartSec=5s
LimitNOFILE=1048576
LimitNPROC=512
ProtectSystem=full
PrivateTmp=true
NoNewPrivileges=true
```

These settings control readiness, permissions, reloads, and restarts:

- `Type=notify` and `NotifyAccess=main`: the server notifies `systemd` when its
  listeners are bound, so `systemctl start` waits for listener readiness.
- `User=pingclair` with `AmbientCapabilities=CAP_NET_BIND_SERVICE`: the server
  runs unprivileged and can still bind ports 80 and 443.
- The unit does not set `PINGCLAIR_TLS_STORE`. The service account's home
  is `/var/lib/pingclair`, so certificates resolve to
  `/var/lib/pingclair/.local/share/pingclair` — the binary's default, created by
  the installer and printed by `pingclair environ`. Setting the variable here
  would duplicate what the home directory already determines.
- The unit does not run `validate` through `ExecStartPre`. `systemd` applies
  `RestartPreventExitStatus=` to the main process, not to a pre-command, so a
  failing pre-command would be retried every five seconds instead of leaving the
  unit failed. The server compiles the file itself before binding listeners and
  exits 1 on a refused configuration — the exit code the restart policy
  prevents.
- `RuntimeDirectory=pingclair` (`0700`) and
  `ExecReload=/usr/local/bin/pingclair service apply-reload`: instead of sending
  an asynchronous `kill` signal that always exits `0` before the server compiles
  the file, `ExecReload` connects to the `0600` Unix control socket at
  `/run/pingclair/control.sock`, runs the disk-reload path synchronously, updates
  the unit's status line (`Serving (reloaded …)`,
  `Reload rejected (restart required): …`, `Reload rejected: …`, or
  `Reload failed: …`), and exits non-zero whenever the new configuration was
  not applied ([issue #349](https://github.com/dorianverlaine/pingclair/issues/349)).
  Direct `SIGUSR1` continues to run the same reload path, and `SIGHUP` stays
  ignored ([issue #66](https://github.com/dorianverlaine/pingclair/issues/66)). The
  [reload section](#-what-a-reload-means) below covers this in detail.
- `Wants=pingclair.socket` and `Sockets=pingclair.socket` (`v0.3.0-alpha.8`):
  when `pingclair.socket` is active, `systemd` holds TCP 80, TCP 443, and
  UDP 443 open across `systemctl restart pingclair` and passes those file
  descriptors to the new process through `LISTEN_FDS` (`sd_listen_fds(3)`),
  eliminating connection refusals during changeover. Pingclair harvests and
  unsets `LISTEN_PID`, `LISTEN_FDS`, and `LISTEN_FDNAMES` before spawning
  threads, matches inherited sockets by parsed `SocketAddr`, applies
  `FD_CLOEXEC` and `O_NONBLOCK`, and closes unclaimed descriptors before
  announcing readiness. The socket unit deliberately omits `PartOf=pingclair.service`
  so restarting the service does not restart the sockets. Because `Wants=` is a
  weak dependency, installations without `pingclair.socket` keep the normal
  bind behavior.
- `Restart=on-failure` with `RestartPreventExitStatus=1` and `RestartSec=5s`:
  exit code 1 means the configuration or the certificate store could not be
  loaded, so the unit remains `failed` for investigation without repeated
  restart attempts. Any other failure is restarted. While `pingclair.socket`
  remains active, incoming traffic on 80/443 can still socket-activate the
  service until `StartLimitBurst=` trips; use `pc service stop` (or stop both
  `pingclair.socket` and `pingclair.service`) to keep a broken unit stopped.
- `ProtectSystem=full`, `PrivateTmp`, `NoNewPrivileges`, `LimitNPROC`, and
  `LimitNOFILE`: these settings restrict filesystem access,
  privilege escalation, and process resources.

Both installation methods write the same unit. The installer embeds an exact
copy of `scripts/pingclair.service`, and `just repo-lint` fails when the two
drift. A fresh `curl | bash` install and a checkout install produce the same
unit, and `systemd-analyze verify` reports no warnings for it on either path.

<span id="️-driving-the-service"></span>

## 🎛️ Service commands

`pc service` wraps `systemctl` for this unit, so the two are interchangeable:

| Task | With `pc` | With `systemctl` |
| --- | --- | --- |
| Start | `sudo pc service start` | `sudo systemctl start pingclair` |
| Stop | `sudo pc service stop` | `sudo systemctl stop pingclair` |
| Reload the configuration | `sudo pc service reload` | `sudo systemctl reload pingclair` |
| Restart, after a listener or a process-wide change | `sudo pc service restart` | `sudo systemctl restart pingclair` |
| State | `pc service status` | `systemctl status pingclair` |
| Follow the log | — | `journalctl -u pingclair -f` |

`pc service status` displays the unit state and the server's readiness status:

```text
● pingclair.service - Pingclair High-Performance Web Server
     Loaded: loaded (/etc/systemd/system/pingclair.service; enabled; preset: enabled)
     Active: active (running) since Tue 2026-09-22 05:57:21 UTC; 18s ago
       Docs: https://pingclair.com/start/service/
   Main PID: 27630 (pingclair)
     Status: "Serving"
```

## 🔁 What a reload means

An edited `/etc/Pingclair/Pingclairfile` reaches the running server through one
disk-reload path, driven either synchronously by `systemd` or asynchronously by
`SIGUSR1`.

`pc service reload` — or `sudo systemctl reload pingclair`, which runs the same
unit command — invokes `pingclair service apply-reload` against the `0600`
Unix control socket at `/run/pingclair/control.sock`. Unlike an async `kill`, it
waits for the server's verdict and exits non-zero if the reload was rejected,
failed validation, or ignored (for example after an Admin API `/load` took
ownership).

`SIGUSR1` remains available when you want to signal the process directly
without the control socket (for example outside `systemd` when no control
socket is configured):

```bash
sudo kill -USR1 "$(systemctl show -p MainPID --value pingclair)"
```

`pingclair reload` reaches the same publisher through the Admin API and reports
whether the server accepted the file. This path requires the `admin` option from
the global options block:

```text
✅ Configuration reloaded successfully
```

```text
Error: ❌ Reload failed (400): HTTP/1.1 400 Bad Request
```

When `pc service reload` succeeds, it reports the updated status directly:

```text
$ sudo pc service reload
✅ Service reloaded successfully — Serving (reloaded 1 listener(s) in 323.341µs)
```

If the server cannot apply the new configuration, both `systemctl reload
pingclair` and `pc service reload` fail with a non-zero exit status while
leaving the previous configuration active, and `pc service reload` prints the
rejection reason right away (adding restart guidance only when a restart is
required). Moving the site from `:80` to `:8080`, or changing a global option
such as `email`, requires a restart:

```text
$ sudo pc service reload
Job for pingclair.service failed.
See "systemctl status pingclair.service" and "journalctl -xeu pingclair.service" for details.
Error: ❌ Reload rejected (restart required): global options changed; restart Pingclair so every process-wide policy is rebuilt
💡 Previous configuration remains active, unchanged.
🔁 Restart required: run `sudo systemctl restart pingclair` (or `sudo pc service restart`)
```

A configuration that fails compilation leaves the previous configuration
active. Validate the file before reloading:

```bash
sudo pingclair validate /etc/Pingclair/Pingclairfile
```

Changes to startup-fixed global policies, such as `trusted_proxies`, are refused
by reload and take effect after a restart. Process-log settings can reload. Use
`sudo pc service restart`. A configuration that adds or moves a listener is
refused the same way — the status line names the addresses that were added and
removed — because reload applies policy, not a new listening socket.

## 🛑 What a stop means

`systemctl stop pingclair` sends `SIGTERM`. The server makes `/ready` return
`503`, stops accepting new requests, and lets active requests finish within
`grace_period` (30 seconds by default). Remaining QUIC connections close when
the drain ends. When `pingclair.socket` is active, `systemctl restart pingclair`
hands the open TCP and UDP sockets to the replacement process with zero refused
connections; new TCP connections wait in the kernel backlog (`Backlog=65535`)
and UDP/QUIC datagrams wait in the socket buffer during changeover. Without
`pingclair.socket`, a restart briefly refuses new connections until the new
process binds. Prefer reload for supported site policy changes. Use
`pc service stop` (or `sudo systemctl stop pingclair.socket pingclair.service`)
to prevent incoming traffic from socket-activating the service after stopping
it.

## 📜 Logs

The unit sets `RUST_LOG=info` and sends everything to the journal:

```bash
sudo journalctl -u pingclair -f
sudo journalctl -u pingclair --since '10 min ago'
```

Startup, reloads, certificate operations, and one access line per request appear
there:

```text
INFO pingclair::run: 📄 Loaded configuration from: /etc/Pingclair/Pingclairfile
INFO pingclair::run: 🔔 Received SIGUSR1, reloading configuration from: /etc/Pingclair/Pingclairfile
INFO pingclair::run: ✅ Configuration reload completed successfully in 323.341µs
INFO pingclair::run:    📊 1 listener(s) updated
INFO pingclair_proxy::server: 📝 Access request_id="65c09fa25d457-6" method="GET" host="localhost" path="/" status=200 bytes=18747 duration_ms=0 remote_ip=::1 user_agent="curl/8.18.0"
```

A reload the server refuses is logged the same way, with the reason and a note
that nothing changed:

```text
ERROR pingclair::run: ❌ Configuration reload rejected after 414.491µs: listener topology changed (added: ["[::]:8080"], removed: ["[::]:80"]); restart Pingclair to rebuild H1, H2, H3, and TLS together kind=RestartRequired
ERROR pingclair::run:    💡 Previous configuration remains active, unchanged
```

For a log of its own, with rotation, configure a `log` sink and write it under
`/var/log/pingclair`, which the installer creates and gives to the service user.

<span id="️-when-the-service-will-not-come-up"></span>

## ⚠️ Service startup failures

- **`is-active` reports `activating` and `NRestarts` continues to increase.** The unit
  was written by an older installer, which had two faults. It carried
  `Restart=always` with no `RestartPreventExitStatus`, and it ran `validate` as
  an `ExecStartPre` command, which `RestartPreventExitStatus` does not cover —
  so a configuration the compiler refuses was retried every five seconds and
  left the unit repeatedly attempting startup. The
  installed unit carries `Restart=on-failure` + `RestartPreventExitStatus=1` and
  no pre-command, and a refused start leaves `is-active` at `failed` with
  `NRestarts` at zero. On an older install, stop the loop before debugging:
  `sudo systemctl stop pingclair`, fix the file, then
  `sudo systemctl reset-failed pingclair`.
- **`Job for pingclair.service failed because the control process exited with
  error code`.** The server refused the configuration before it bound anything,
  and the compiler's reason is in the journal, for example
  ``Error: ❌ Configuration Error: Compile error: Unsupported feature: `encode br`: Brotli is not implemented for proxied responses; use `encode zstd gzip` ``.
- **`TLS store /var/lib/pingclair/.local/share/pingclair is not writable: Permission denied`.** The
  store belongs to the service account. Check
  `sudo ls -ld /var/lib/pingclair/.local/share/pingclair`; it should be owned by `pingclair`.
- **`systemd-analyze verify` reports `Missing '=', ignoring line` for the
  installed unit.** An older installer wrote a unit whose comments had
  been expanded by the shell — 25 lines of `--help` output, which `systemd`
  ignores. Reinstalling from the current installer writes the unit verbatim and
  resolves the invalid unit contents.
- **The unit is running but external requests fail.** Check the provider's
  firewall and then the host's,
  as on the [install page](/start/install/).

## 🧭 Next steps

- [Upgrading and removing](/start/upgrade/): files retained during an upgrade
  or removal.
- [HTTPS](/start/https/): certificates, including where the store lives and why
  `pingclair trust` needs `PINGCLAIR_TLS_STORE`.
- [`log`](/reference/directives/#log): the access-log sink this page reads from
  the journal.
