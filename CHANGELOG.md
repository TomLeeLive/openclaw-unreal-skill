# Changelog

All notable changes to OpenClaw Unreal Skill will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.1] - 2026-12-01

### Fixed

- **The manifest declares its tools.** `extension/openclaw.plugin.json` now has
  `contracts.tools: ["unreal_execute", "unreal_sessions"]`. Current OpenClaw
  releases refuse to register a tool the manifest does not declare
  (`plugin must declare contracts.tools before registering agent tools`), so
  the extension failed to load and the Editor's registration got a 404. (#1)

### Added

- `tests/manifest.test.mjs` fails when a tool registered in
  `extension/index.ts` or the shipped bundle is missing from the manifest, or
  the manifest lists one that is not registered.

### Documentation

- README: how to install the gateway extension, and a Troubleshooting section
  for the `contracts.tools` error, the 404 on registration, and
  `No bridge token found` when the gateway and Unreal run as different OS
  users (`OPENCLAW_CONFIG_DIR`). (#1)

## [1.2.0] - 2026-09-09

### Security

- **The local bridge is authenticated.** `/unreal/*` used to accept any local
  caller. Now the gateway generates a per-launch token when it loads the
  extension, writes it to `~/.openclaw/unreal-bridge.token` with mode `0600`
  (`$OPENCLAW_CONFIG_DIR`/`$OPENCLAW_HOME` override the directory, and
  `OPENCLAW_BRIDGE_TOKEN` overrides the file) and requires it as
  `X-OpenClaw-Bridge-Token` on `POST /unreal/register` — 401 otherwise.
  `register` answers with a per-session token that `poll`, `heartbeat` and
  `result` must carry as `X-OpenClaw-Session`, bound to that session id. Tokens
  are never logged; only the token file's path is.
- **Tool results carry the nonce of their own request.** Every queued command is
  stamped with a nonce that is handed to the Editor on `poll`. A result is
  accepted only for a tool call that is in flight for that session and only with
  that call's nonce; anything else is dropped with 409 and never reaches the
  model. This closes the spoofed-tool-result path: a third local process can no
  longer answer in the Editor's place, and a consumed result cannot be replayed.
- **Loopback only, and no browser.** Requests whose peer is not on 127.0.0.0/8 or
  ::1 are refused with 403, as is any request carrying an `Origin` or `Referer`
  header. The wildcard `Access-Control-Allow-Origin: *` header is gone.
- **Unrecognised tool names are project-changing.** A name outside the documented
  catalogue is a custom tool or a typo; its verb proves nothing either way, so it
  now needs the operator opt-in and `confirm: true`. Exempt a tool you have read
  with `OPENCLAW_UNREAL_READONLY_CUSTOM_TOOLS="exact.name"` on the gateway
  process; `console.execute`, `execute_code`, `execute_custom_tool`,
  `manage_tools` and any name containing a destructive verb can never be
  exempted.
- **Sessions are isolated.** Each connected Editor has its own session token,
  command queue and in-flight table; one session cannot poll another's queue or
  answer another's tool call. Session ids are random instead of
  timestamp-derived, and session tokens are never reported by `unreal_sessions`
  or `GET /unreal/status`.

### Added

- `tests/bridge.test.mjs` — handshake rejection/acceptance, nonce mismatch and
  replay rejection, cross-session rejection, loopback and browser-origin refusal,
  legacy-mode behaviour. Runs without an Unreal Editor.
- `openclaw unreal status` and `GET /unreal/status` report the bridge auth state
  (`token` or `legacy-unauthenticated`) and the token file path.
- `dryRun` output now includes `custom: true|false`.

### Changed

- `unreal_execute` no longer picks "the first connected session" when several
  Editors are attached: it asks for an explicit `sessionId`.
- `GET /unreal/status` requires the bridge token.
- Timed-out tool calls are removed from the in-flight table.
- README/README_KO: the license section no longer claims MIT alongside
  Apache-2.0, and the plugin link points at the real repository.

### Migration

Update the Unreal Editor plugin to **openclaw-unreal-plugin 1.4.0**, which reads
the token file and echoes the nonce. An older plugin cannot register. If you must
run one for now, set `OPENCLAW_UNREAL_ALLOW_LEGACY_UNAUTHENTICATED=1` on the
gateway process — it restores the old unauthenticated behaviour, logs a warning
while it does, and is not a supported end state.

## [1.1.0] - 2026-09-08

### Added
- Runtime confirmation gate in the gateway extension: project-changing tools
  (`actor.create`/`delete`/`setProperty`, `transform.set*`, `component.add`/`remove`,
  `level.open`/`save`, `asset.import`, `console.execute`, `input.simulate*`, PIE
  control) are refused unless the gateway was started with
  `OPENCLAW_EDITOR_ALLOW_DESTRUCTIVE=1` (or `OPENCLAW_UNREAL_ALLOW_DESTRUCTIVE=1`)
  **and** the call passes `confirm: true`. Unknown tool names fail closed.
- `dryRun: true` on `unreal_execute` — reports the classification and what would be
  sent, without sending it
- `destructiveOperations` state reported by `GET /unreal/status` and by
  `openclaw unreal status`
- `tests/gate.test.mjs` and `tests/dist.test.mjs` — gate behaviour, tool wiring and
  compiled-bundle parity, runnable without an Unreal Editor
- SKILL.md / SKILL_KO.md "Safety and permissions" section; README safety and
  development notes

### Changed
- Read-only tools (`level.getCurrent`, `actor.find`, `transform.get*`,
  `component.get`, `editor.getState`, `asset.list`, `blueprint.list`,
  `debug.hierarchy`, `debug.screenshot`, `console.getLogs`, `debug.log`) are
  unaffected — same behaviour as before
- Security & Privacy Disclosure now describes the gate instead of guidance alone

## [1.0.1] - 2026-07-08

### Added
- Frontmatter metadata (name, version, description, `disableModelInvocation: true`)
- Security & Privacy Disclosure section — HTTP server auth limitation, destructive-operation confirmation guidance, screenshot/log data visibility, safety defaults
- License section (Apache-2.0)

### Changed
- Description now discloses full capability surface (actor deletion, console commands, input simulation, captures) and trusted-project guidance

## [1.0.0] - 2026-02-15

### Added
- MCP Direct mode support (embedded HTTP server on port 27184)
- Claude Code / Cursor integration guide (`claude mcp add unreal`)
- Editor Panel documentation (Window → OpenClaw Unreal Plugin)
- MCP connection test cases (Mode A: Gateway, Mode B: Direct)

### Changed
- Synchronized with Unreal Plugin v1.3.0
- Updated tool count to 36 (from 40+)
- actor.create now defaults to StaticMeshActor (Cube, Sphere, Cylinder, Cone)
- actor.setProperty implemented via UE reflection system
- console.getLogs implemented with count/filter params
- editor.play uses RequestPlaySession (UE 5.7)
- editor.stop uses RequestEndPlayMap (fixes TaskGraph crash)

### Fixed
- Transform tools now work on dynamically created actors (StaticMeshActor has RootComponent)
- component.get accepts both `name` and `actor` params

## [0.9.4] - 2026-02-10

### Documentation
- Synchronized with Unreal Plugin v0.9.4
- Added UE 5.7 compatibility notes
- Added macOS Gatekeeper troubleshooting guide

## [0.9.3] - 2026-02-10

### Changed
- Synchronized with Unreal Plugin v0.9.3

## [0.9.2] - 2026-02-10

### Changed
- Rewrote extension to use OpenClaw Gateway SDK pattern
- Changed to `/unreal/*` endpoint structure
- Added toolCallId/arguments pattern (unified with Unity/Godot)
- Added 204 response for empty poll
- Added GetToolCount for registration

## [0.9.1] - 2026-02-10

### Added
- Added `disableModelInvocation` security documentation
- Added Korean documentation (SKILL_KO.md, README_KO.md)

### Fixed
- Added `openclaw.plugin.json` for gateway extension loading

## [0.9.0] - 2026-02-10

### Added
- Initial release
- Extension for OpenClaw Gateway integration
- Support for 40+ Unreal Editor tools
- HTTP endpoint handlers for plugin communication
