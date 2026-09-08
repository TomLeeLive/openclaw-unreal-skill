# 🦞 OpenClaw Unreal Skill

Unreal Engine 통합을 위한 OpenClaw 스킬. [OpenClaw Unreal Plugin](https://github.com/openclaw/openclaw-unreal-plugin)과 함께 작동합니다.

## 설치

```bash
# OpenClaw workspace에 복제 또는 복사
cp -r openclaw-unreal-skill ~/.openclaw/workspace/skills/unreal-plugin
```

## 구조

```
openclaw-unreal-skill/
├── extension/
│   ├── index.ts       # 도구 정의, 안전 게이트, 인증된 브리지
│   ├── dist/index.js  # 컴파일된 번들
│   ├── openclaw.plugin.json
│   └── package.json   # Extension 메타데이터
├── tests/
│   ├── gate.test.mjs    # 안전 게이트 테스트 (Unreal 불필요)
│   ├── bridge.test.mjs  # 브리지 인증·결과 nonce·세션 격리
│   └── dist.test.mjs    # 배포 번들과 소스 일치 확인
├── SKILL.md           # 스킬 문서 (영문)
├── SKILL_KO.md        # 스킬 문서 (한국어)
├── README.md          # 영문 README
├── README_KO.md       # 한국어 README (이 파일)
└── LICENSE.md         # Apache-2.0
```

## 안전

조회 전용 도구(`level.getCurrent`, `actor.find`, `transform.get*`,
`debug.hierarchy`, `debug.screenshot`, `console.getLogs` 등)는 이전과 동일하게
동작합니다. 프로젝트를 바꾸는 도구는 기본이 거부이며, 두 가지 옵트인이 모두
필요합니다:

```bash
# 1. 운영자가 게이트웨이 프로세스에서 프로젝트 변경을 허용
OPENCLAW_EDITOR_ALLOW_DESTRUCTIVE=1 openclaw gateway restart
```

```
# 2. 사용자에게 확인한 뒤, 호출마다 그 변경을 승인
unreal_execute: actor.delete {name: "Cube_01"}, confirm: true
```

목록에 없는 이름도 막습니다 (1.2.0). 문서화된 카탈로그 밖의 이름은 커스텀 도구이거나
오타이고, 어느 쪽이든 동사만으로는 판단할 수 없어서 `mygame.getScore` 도
`actor.delete` 와 똑같이 게이트에 걸립니다. 구현을 읽어 본 도구를 예외로 두려면:

```bash
OPENCLAW_UNREAL_READONLY_CUSTOM_TOOLS="mygame.getScore" openclaw gateway restart
```

`console.execute`, `execute_code`, `execute_custom_tool`, `manage_tools` 는 예외로
지정할 수 없습니다.

`dryRun: true` 로 전송 없이 미리 볼 수 있고, `openclaw unreal status` 로 브리지 인증
상태와 프로젝트 변경 허용 여부를 확인할 수 있습니다. 자세한 내용은
[SKILL_KO.md 의 안전 및 권한](SKILL_KO.md#안전-및-권한) 참고.

## 브리지 인증

`/unreal/*` 엔드포인트는 에디터 플러그인이 붙는 쪽입니다. 1.2.0 부터 인증을 요구하고
루프백에서만 응답합니다.

```
게이트웨이 시작
  └─ ~/.openclaw/unreal-bridge.token 작성 (랜덤 32바이트, 0600)

Unreal 플러그인                               게이트웨이 익스텐션
  POST /unreal/register
    X-OpenClaw-Bridge-Token: <파일 내용>      ──▶ 없거나 틀리면 401
                                              ◀── { sessionId, sessionToken }

  GET  /unreal/poll?sessionId=…
    X-OpenClaw-Session: <sessionToken>        ──▶ 없거나 틀리면 401
                                              ◀── { toolCallId, tool, arguments, nonce }

  POST /unreal/result
    X-OpenClaw-Session: <sessionToken>
    { sessionId, toolCallId, nonce, result }  ──▶ 이 세션에서 진행 중인 호출의
                                                   nonce 가 아니면 409
```

- `$OPENCLAW_CONFIG_DIR`·`$OPENCLAW_HOME` 로 토큰 디렉터리를 바꿀 수 있습니다.
- `OPENCLAW_BRIDGE_TOKEN` 은 양쪽에서 파일을 대체합니다. 플러그인은 `openclaw.json`
  의 `"secret"` 도 받습니다.
- 루프백이 아닌 상대는 403, `Origin`·`Referer` 헤더가 붙은 요청도 403 입니다.
  CORS 헤더는 보내지 않습니다.
- 토큰은 로그에 남지 않고, 경로만 남습니다.
- `OPENCLAW_UNREAL_ALLOW_LEGACY_UNAUTHENTICATED=1` 은 1.2.0 이전의 인증 없는
  브리지로 되돌리며 경고를 남기고 `GET /unreal/status` 에
  `auth: "legacy-unauthenticated"` 로 보고합니다. 가능하면 플러그인을 업데이트하세요.

에디터 플러그인이 직접 여는 MCP Direct 서버(포트 27184)는
`~/.openclaw/unreal-mcp-bridge.token` 에 별도 토큰을 씁니다. 자세한 내용은
[플러그인 저장소](https://github.com/TomLeeLive/openclaw-unreal-plugin) 참고.

## 개발

```bash
# 안전 게이트 테스트 실행 (Node 22.18+ / 24, Unreal Editor 불필요)
node --test --test-force-exit tests/*.test.mjs

# extension/index.ts 수정 후 번들 재빌드
npx --yes esbuild@0.21.5 extension/index.ts --bundle --format=esm \
  --platform=node --target=esnext --external:openclaw \
  --outfile=extension/dist/index.js
```

## 사용법

설치 후 스킬은 OpenClaw에 의해 자동으로 로드됩니다. 자연어로 Unreal Editor와 상호작용:

- "레벨 계층 구조를 보여줘"
- "위치 100, 200, 50에 큐브 만들어"
- "플레이 모드 시작해"
- "스크린샷 찍어"
- "플레이어 스타트를 원점으로 옮겨"

## 요구 사항

1. OpenClaw Gateway 실행 중
2. OpenClaw Plugin이 설치된 Unreal Engine 프로젝트
3. Gateway에 연결된 플러그인

## 도구

전체 도구 문서는 [SKILL_KO.md](SKILL_KO.md) 참조.

## 라이선스

최초 릴리스부터 [Apache-2.0](LICENSE.md) 입니다.
Copyright 2026 Tom Lee (TomLeeLive)
