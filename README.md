# 🦞 OpenClaw Unreal Skill

OpenClaw skill for Unreal Engine integration. Works with the [OpenClaw Unreal Plugin](https://github.com/TomLeeLive/openclaw-unreal-plugin).

## ⚠️ Disclaimer

This software is in **beta**. Use at your own risk.

- Always backup your project before using
- Test in a separate project first
- The authors are not responsible for any data loss or project corruption

See [LICENSE](LICENSE.md) for full terms.

## Installation

There are three parts. All three are needed for the gateway mode.

```bash
git clone https://github.com/TomLeeLive/openclaw-unreal-skill

# 1. The skill (documentation the agent reads)
cp -r openclaw-unreal-skill ~/.openclaw/workspace/skills/unreal-plugin

# 2. The gateway extension (registers unreal_execute / unreal_sessions and
#    serves the /unreal/* bridge). Add --force to replace an earlier install.
openclaw plugins install ./openclaw-unreal-skill/extension
openclaw plugins enable unreal

# 3. Restart the OpenClaw gateway, then check that the extension loaded
openclaw plugins list --enabled
```

Then install the Editor plugin into your Unreal project from the
[plugin repository](https://github.com/TomLeeLive/openclaw-unreal-plugin).
The Editor plugin and this extension are separate installs; one does not bring
the other.

## Troubleshooting

**`plugin must declare contracts.tools before registering agent tools`** —
the installed extension is older than 1.2.1. Its manifest does not list the two
tools, and current OpenClaw releases refuse to register undeclared tools.
Install the extension from this repository (step 2 above) and restart the
gateway.

**`Registration failed with code: 404`** in the Unreal log — the gateway is
running but the extension is not loaded, so `/unreal/register` does not exist.
Run `openclaw plugins list --enabled`; if `unreal` is missing, repeat step 2.

**`No bridge token found`** in the Unreal log — the Editor could not read the
token file the gateway wrote. Both sides look in the same place:
`$OPENCLAW_CONFIG_DIR`, else `$OPENCLAW_HOME`, else `.openclaw` in the home
directory of the user the process runs as. When the gateway and Unreal run as
different OS users (common on Windows with a packaged gateway app), those are
two different folders. Find `unreal-bridge.token` on the gateway side (the
gateway logs its path at startup), set `OPENCLAW_CONFIG_DIR` to that folder for
the Unreal process, and restart Unreal. The Unreal user needs read access to the
file.

**`Plugin path not found` on `openclaw plugins install`** — reported from a
Windows Downloads folder; copying the `extension` folder to another location
worked. The cause has not been identified.

## Structure

```
openclaw-unreal-skill/
├── extension/
│   ├── index.ts       # Tools, safety gate, authenticated bridge
│   ├── dist/index.js  # Compiled bundle
│   ├── openclaw.plugin.json
│   └── package.json   # Extension metadata
├── tests/
│   ├── gate.test.mjs    # Safety-gate tests (no Unreal needed)
│   ├── bridge.test.mjs  # Bridge auth, result nonce, session isolation
│   ├── dist.test.mjs    # The shipped bundle matches the source
│   └── manifest.test.mjs  # Manifest declares every registered tool
├── SKILL.md           # Skill documentation
├── README.md          # This file
└── LICENSE.md         # Apache-2.0
```

## Safety

Read-only tools (`level.getCurrent`, `actor.find`, `transform.get*`,
`debug.hierarchy`, `debug.screenshot`, `console.getLogs`, ...) run as they always
have. Every project-changing tool — `actor.create`/`delete`, `level.save`,
`asset.import`, `console.execute`, `input.simulate*`, PIE control — is **refused
by default** and needs two independent opt-ins:

```bash
# 1. the operator enables project changes on the gateway process
OPENCLAW_EDITOR_ALLOW_DESTRUCTIVE=1 openclaw gateway restart
```

```
# 2. the call confirms that specific change, after asking the user
unreal_execute: actor.delete {name: "Cube_01"}, confirm: true
```

Unrecognised names are gated too (1.2.0). A tool name outside the documented
catalogue is a custom tool or a typo, and its verb proves nothing either way, so
`mygame.getScore` is gated exactly like `actor.delete`. To exempt one you have
read:

```bash
OPENCLAW_UNREAL_READONLY_CUSTOM_TOOLS="mygame.getScore" openclaw gateway restart
```

`console.execute`, `execute_code`, `execute_custom_tool` and `manage_tools` can
never be exempted.

`dryRun: true` previews any call without sending it. `openclaw unreal status`
shows the bridge auth state and whether project changes are enabled. Full details
in [SKILL.md → Safety and permissions](SKILL.md#safety-and-permissions).

## Bridge authentication

The `/unreal/*` endpoints are the Editor plugin's half of the bridge. Since 1.2.0
they are authenticated and loopback-only.

```
gateway starts
  └─ writes ~/.openclaw/unreal-bridge.token  (32 random bytes, mode 0600)

Unreal plugin                                 gateway extension
  POST /unreal/register
    X-OpenClaw-Bridge-Token: <file contents>  ──▶ 401 if missing/wrong
                                              ◀── { sessionId, sessionToken }

  GET  /unreal/poll?sessionId=…
    X-OpenClaw-Session: <sessionToken>        ──▶ 401 if missing/wrong
                                              ◀── { toolCallId, tool, arguments, nonce }

  POST /unreal/result
    X-OpenClaw-Session: <sessionToken>
    { sessionId, toolCallId, nonce, result }  ──▶ 409 unless the nonce matches
                                                   a call in flight for THIS session
```

- `$OPENCLAW_CONFIG_DIR` or `$OPENCLAW_HOME` override the token directory.
- `OPENCLAW_BRIDGE_TOKEN` overrides the file on both sides; the plugin also
  accepts `"secret"` in its `openclaw.json`.
- Non-loopback peers get 403; so does any request with an `Origin` or `Referer`
  header. No CORS headers are sent.
- Tokens are never logged — only the token file's path is.
- `OPENCLAW_UNREAL_ALLOW_LEGACY_UNAUTHENTICATED=1` restores the pre-1.2.0
  unauthenticated bridge for an old plugin, with a loud warning and
  `auth: "legacy-unauthenticated"` in `GET /unreal/status`. Update the plugin
  instead.

The Editor plugin's own MCP Direct server (port 27184) has a separate per-launch
token in `~/.openclaw/unreal-mcp-bridge.token`; see the
[plugin repository](https://github.com/TomLeeLive/openclaw-unreal-plugin).

## Development

```bash
# Run the safety-gate tests (Node 22.18+ / 24 — no Unreal Editor required)
node --test --test-force-exit tests/*.test.mjs

# Rebuild extension/dist/index.js after editing extension/index.ts
npx --yes esbuild@0.21.5 extension/index.ts --bundle --format=esm \
  --platform=node --target=esnext --external:openclaw \
  --outfile=extension/dist/index.js
```

## Usage

Once installed, the skill is automatically loaded by OpenClaw. Use natural language to interact with Unreal Editor:

- "Show me the level hierarchy"
- "Create a cube at position 100, 200, 50"
- "Start play mode"
- "Take a screenshot"
- "Move the player start to the origin"

## Requirements

1. OpenClaw Gateway running
2. Unreal Engine project with OpenClaw Plugin installed
3. Plugin connected to gateway

## Tools

See [SKILL.md](SKILL.md) for complete tool documentation.

## License

This project has been licensed under [Apache-2.0](LICENSE.md) since its initial release.
Copyright 2026 Tom Lee (TomLeeLive)
