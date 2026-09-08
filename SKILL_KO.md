# OpenClaw Unreal Skill

OpenClaw AI 어시스턴트를 통해 Unreal Editor를 제어합니다.

## 안전 및 권한

**이 스킬이 바꿀 수 있는 것:** Unreal Editor가 할 수 있는 모든 것 — 액터와 컴포넌트,
트랜스폼, 열려 있는 레벨, 임포트한 에셋, PIE(Play In Editor), 그리고 콘솔 명령
(`console.execute`)이 닿는 범위 전부입니다.

**확인 없이 실행되는 것:** 조회 전용 도구뿐입니다 — `level.getCurrent`, `level.list`,
`actor.find`, `actor.getAll`, `actor.getData`, `transform.get*`, `component.get`,
`editor.getState`, `asset.list`, `blueprint.list`, `debug.hierarchy`,
`debug.screenshot`, `console.getLogs`, `debug.log`. 동작은 이전과 같습니다.

**런타임에서 차단되는 것:** 프로젝트를 바꾸는 모든 도구 — `actor.create`,
`actor.delete`, `actor.setProperty`, `transform.set*`, `component.add`/`remove`,
`level.open`, `level.save`, `asset.import`, `console.execute`, `input.simulate*`,
`editor.play`/`stop`/`pause`/`resume`, `blueprint.open` — 그리고 이들을 담은 배치
호출입니다. 게이트웨이 익스텐션이 기본적으로 거부합니다.

**모르는 이름도 막습니다 (1.2.0):** 위 목록에 없는 이름은 커스텀 도구이거나 오타이고,
어느 쪽이든 동사만 보고는 무엇을 하는지 알 수 없습니다. 그래서 프로젝트 변경으로
분류합니다. 1.2.0 이전에는 `get`·`list`·`find`로 시작하기만 하면 게이트를 그냥
통과했습니다. 구현을 직접 읽어 본 도구를 예외로 두려면:

```bash
# 정확한 이름만, 콤마로 구분, 게이트웨이 프로세스에
OPENCLAW_UNREAL_READONLY_CUSTOM_TOOLS="mygame.getScore" openclaw gateway restart
```

`console.execute`, `execute_code`, `execute_custom_tool`, `manage_tools`, 그리고
파괴적 동사가 들어간 이름은 예외로 지정할 수 없습니다.

**허용하는 방법** — 두 단계가 모두 필요합니다:

1. 운영자가 게이트웨이를 옵트인 환경 변수와 함께 시작합니다. 게이트웨이 프로세스에서
   읽는 값이므로 모델이 스스로 설정할 수 없습니다:

   ```bash
   OPENCLAW_EDITOR_ALLOW_DESTRUCTIVE=1 openclaw gateway restart
   # 이 스킬에만 적용하려면:
   OPENCLAW_UNREAL_ALLOW_DESTRUCTIVE=1 openclaw gateway restart
   ```

2. 사용자가 그 변경을 승인한 뒤, 호출마다 `confirm: true`를 함께 보냅니다:

   ```
   unreal_execute: actor.delete {name: "Cube_01"}, confirm: true
   ```

둘 중 하나라도 빠지면 거부되며, 무엇이 막혔고 어떻게 허용하는지 함께 응답합니다.
그동안 에디터에는 아무것도 전달되지 않습니다.

**먼저 미리보기:** `dryRun: true`는 호출이 어떻게 분류되는지와 무엇이 전송될지만
알려주고, 아무것도 보내지 않습니다:

```
unreal_execute: level.save, dryRun: true
→ {risk: "project-changing", requiresConfirmation: true, wouldRun: false, executed: false}
```

**현재 상태 확인:** `openclaw unreal status`는 프로젝트 변경이 허용되어 있는지
출력하고, `GET /unreal/status`도 `destructiveOperations: "enabled" | "blocked"`로
같은 값을 보고합니다.

**브리지 인증 (1.2.0):** 이 익스텐션이 서비스하는 `/unreal/*` 엔드포인트는 에디터
플러그인이 붙는 쪽입니다. 이제 실행마다 새로 만드는 비밀값을 요구하고, 루프백에서
들어온 요청만 받습니다.

1. 게이트웨이가 이 익스텐션을 로드할 때 32바이트 토큰을 만들어
   `~/.openclaw/unreal-bridge.token` 에 `0600` 권한으로 씁니다
   (`$OPENCLAW_CONFIG_DIR`·`$OPENCLAW_HOME` 로 디렉터리를 바꿀 수 있습니다).
   토큰은 로그에 남지 않고, 경로만 남습니다.
2. Unreal 플러그인이 그 파일(또는 `OPENCLAW_BRIDGE_TOKEN`, 또는 `openclaw.json`의
   `"secret"`)을 읽어 `POST /unreal/register` 에 `X-OpenClaw-Bridge-Token` 헤더로
   보냅니다. 없으면 **401**, 세션도 만들어지지 않습니다.
3. `register` 응답에 세션 토큰이 들어옵니다. `poll`·`heartbeat`·`result` 는 그것을
   `X-OpenClaw-Session` 으로 실어야 하고, 요청의 `sessionId` 와 짝이 맞아야 합니다.
   아니면 **401**.
4. 큐에 넣는 모든 명령에는 nonce 가 붙습니다. `POST /unreal/result` 는 그 세션에서
   실제로 진행 중인 호출에 대해, 그 호출의 nonce 와 함께 왔을 때만 받습니다. 나머지는
   **409** 로 버리고 모델에 전달하지 않습니다. 이것이 제3의 로컬 프로세스가 에디터
   대신 대답하는 구멍(위조된 도구 결과)을 막습니다.
5. 루프백이 아닌 상대의 요청은 **403**, `Origin`·`Referer` 헤더가 붙은 요청도
   **403** 입니다. CORS 헤더는 보내지 않습니다(1.2.0 이전에는
   `Access-Control-Allow-Origin: *` 를 보냈습니다).

레거시 동작은 기본으로 꺼져 있습니다. `OPENCLAW_UNREAL_ALLOW_LEGACY_UNAUTHENTICATED=1`
(또는 `OPENCLAW_EDITOR_ALLOW_LEGACY_UNAUTHENTICATED=1`) 을 주면 1.2.0 이전의 인증 없는
브리지로 돌아가고, 그 사실을 경고 로그로 남깁니다. 켜져 있는 동안
`openclaw unreal status` 와 `GET /unreal/status` 가 `auth: "legacy-unauthenticated"`
로 보고합니다. 가능하면 플러그인을 업데이트하세요.

**토큰이 지켜주는 범위:** 파일 권한이 `0600` 이라 같은 기기의 다른 사용자는 읽을 수
없습니다. **나와 같은 계정으로 돌아가는 프로세스는 읽을 수 있고**, 이것은 SSH 키나
게이트웨이 설정 파일과 같은 경계입니다.

**세션 격리 (1.2.0):** 접속한 에디터마다 세션 ID·세션 토큰·명령 큐·진행 중 목록을
따로 가집니다. 한 세션이 다른 세션의 큐를 폴링하거나 다른 세션의 호출에 답할 수
없습니다. 에디터가 둘 이상 붙어 있으면 `unreal_execute` 는 짐작하지 않고 명시적인
`sessionId` 를 요구합니다. 세션 토큰은 `unreal_sessions` 나 `GET /unreal/status` 에
절대 나오지 않습니다.

**게이트의 적용 범위:** 이 게이트는 스킬에 함께 들어 있는 게이트웨이 익스텐션
(`extension/index.ts`)에 있습니다. 따라서 OpenClaw 게이트웨이를 거치는 모든 호출
(텔레그램, 디스코드 등)에 적용됩니다. Unreal Editor 플러그인이 직접 여는 MCP Direct
서버(포트 27184, 아래 Mode B)는 플러그인 저장소에서 따로 설치하는 것입니다. 플러그인
1.4.0 부터는 그쪽도 실행마다 만드는 자체 토큰(`~/.openclaw/unreal-mcp-bridge.token`,
0600)을 요구하지만, 이 확인 게이트의 적용 대상은 아닙니다. 그 토큰을 가진 MCP
클라이언트는 에디터와 직접 이야기합니다.

영문 `SKILL.md`의 Safety and permissions 와 동일한 기준입니다. 두 문서가 어긋나면
영문 `SKILL.md`가 우선합니다.

## 개요

이 스킬은 OpenClaw Unreal Plugin을 통해 AI 지원 Unreal Engine 개발을 가능하게 합니다. 플러그인은 HTTP 폴링 (`/unreal/*` 엔드포인트)을 통해 OpenClaw Gateway와 통신합니다.

## 아키텍처

```
┌──────────────────┐     HTTP      ┌─────────────────────┐
│  OpenClaw        │ ←──────────→  │  Unreal Editor      │
│  Gateway:18789   │  /unreal/*    │  (C++ Plugin)       │
└──────────────────┘               └─────────────────────┘
         ↑
         │ Extension
┌──────────────────┐
│  extension/      │
│  index.ts        │
└──────────────────┘
```

## 사전 요구 사항

1. Unreal Engine 5.x 프로젝트
2. 프로젝트에 OpenClaw Unreal Plugin 설치
3. OpenClaw Gateway 실행 중 (기본 포트: 18789)

## 설치

### 플러그인 설치

1. `openclaw-unreal-plugin` 폴더를 프로젝트의 `Plugins` 디렉토리에 복사
2. Unreal Editor 재시작
3. Edit → Plugins → OpenClaw에서 플러그인 활성화
4. Window → OpenClaw에서 연결 상태 확인

### 스킬 설치

```bash
# 스킬을 OpenClaw workspace에 복사
cp -r openclaw-unreal-skill ~/.openclaw/workspace/skills/unreal-plugin
```

## 사용 가능한 도구

### Level 관리
- `level.getCurrent` - 현재 레벨 정보 가져오기
- `level.list` - 모든 레벨 나열
- `level.open` - 경로로 레벨 열기
- `level.save` - 현재 레벨 저장

### Actor 조작
- `actor.find` - 이름으로 Actor 찾기
- `actor.getAll` - 모든 Actor 가져오기
- `actor.create` - 새 Actor 스폰 (Cube, PointLight, Camera 등)
- `actor.delete` / `actor.destroy` - Actor 제거
- `actor.getData` - Actor 상세 정보 가져오기
- `actor.setProperty` - Actor 속성 수정

### Transform
- `transform.getPosition` / `setPosition`
- `transform.getRotation` / `setRotation`
- `transform.getScale` / `setScale`

### Component
- `component.get` - Actor 컴포넌트 가져오기
- `component.add` - 컴포넌트 추가
- `component.remove` - 컴포넌트 제거

### Editor 제어
- `editor.play` - PIE (Play In Editor) 시작
- `editor.stop` - PIE 중지
- `editor.pause` / `resume` - 게임플레이 일시정지/재개
- `editor.getState` - 플레이 중인지 에디팅 중인지 확인

### Debug
- `debug.hierarchy` - World Outliner 트리
- `debug.screenshot` - 뷰포트 캡처
- `debug.log` - Output에 메시지 로그

### Input 시뮬레이션
- `input.simulateKey` - 키보드 입력 (W, A, S, D, Space 등)
- `input.simulateMouse` - 마우스 클릭/이동/스크롤
- `input.simulateAxis` - 게임패드/축 입력

### 에셋
- `asset.list` - 콘텐츠 브라우저 탐색
- `asset.import` - 외부 에셋 임포트

### 콘솔
- `console.execute` - 콘솔 명령 실행
- `console.getLogs` - Output 로그 메시지 가져오기

### Blueprint
- `blueprint.list` - 프로젝트의 블루프린트 나열
- `blueprint.open` - 에디터에서 블루프린트 열기

## 사용 예제

```
사용자: 위치 (100, 200, 50)에 큐브 만들어
AI: [unreal_execute tool="actor.create" parameters={type:"Cube", x:100, y:200, z:50} 사용]

사용자: 플레이어 스타트를 센터로 옮겨
AI: [unreal_execute tool="actor.find" parameters={name:"PlayerStart"} 사용]
    [unreal_execute tool="transform.setPosition" parameters={name:"PlayerStart", x:0, y:0, z:0} 사용]

사용자: 스크린샷 찍어
AI: [unreal_execute tool="debug.screenshot" 사용]

사용자: 게임 시작해
AI: [unreal_execute tool="editor.play" 사용]
```

## 설정

프로젝트 루트에 `openclaw.json` 생성 (선택사항):

```json
{
  "host": "127.0.0.1",
  "port": 18789,
  "autoConnect": true
}
```

또는 `~/.openclaw/unreal-plugin.json`에 전역 설정.

## HTTP 엔드포인트

Extension이 OpenClaw Gateway에 등록하는 엔드포인트:

| 엔드포인트 | 메서드 | 설명 |
|-----------|--------|------|
| `/unreal/register` | POST | 새 세션 등록 |
| `/unreal/poll` | GET | 대기 중인 명령 폴링 |
| `/unreal/heartbeat` | POST | 세션 유지 |
| `/unreal/result` | POST | 도구 실행 결과 전송 |
| `/unreal/status` | GET | 모든 세션 상태 조회 |

## 문제 해결

### 플러그인 연결 안됨
- `[OpenClaw]` 메시지에 대해 Output Log 확인
- Gateway 실행 확인: `openclaw gateway status`
- 포트 18789 접근 가능 확인
- Window → OpenClaw에서 연결 상태 확인 시도

### 세션 만료
- 플러그인이 세션 만료 시 자동 재연결
- Gateway 재시작 여부 확인

### 도구 작동 안함
- 플러그인 활성화 확인 (Edit → Plugins)
- 레벨 Actor 수정 시 PIE 상태가 아닌지 확인
- Actor 이름이 정확히 일치하는지 확인 (대소문자 구분)

## 🔐 보안: 모델 호출 설정

ClawHub에 퍼블리시할 때 `disableModelInvocation`을 설정할 수 있습니다:

| 설정 | AI 자동 호출 | 사용자 명시적 요청 |
|------|-------------|------------------|
| `false` (기본값) | ✅ 허용 | ✅ 허용 |
| `true` | ❌ 차단 | ✅ 허용 |

### 권장: **`true`**

**이유:** 이 스킬은 Actor 삭제·레벨 저장·콘솔 명령 실행·입력 시뮬레이션처럼
프로젝트 상태를 바꾸는 동작을 노출합니다. 조회만 하는 도구가 아니므로 모델이
스스로 시작해서는 안 됩니다.

v1.1.0 기준 이 스킬은 `disableModelInvocation: true` 로 배포되며, **사용자가
명시적으로 요청할 때만 실행됩니다.** 그 위에 프로젝트를 바꾸는 호출은 런타임에서
따로 차단됩니다 — [안전 및 권한](#안전-및-권한) 참고. 영문 `SKILL.md` 의
Security & Privacy Disclosure 와 동일한 기준입니다.

## 보안 및 개인정보 공시

이 스킬은 실행 중인 Unreal Editor 를 제어합니다. 기능과 한계를 그대로 공개합니다.

- **로컬 HTTP 서버 강화 (플러그인 v1.3.1+)**: 내장 서버(포트 27184)는 브라우저에서
  온 요청(`Origin` 헤더가 있으면 403)을 거부하고, 공유 비밀키 인증을 선택적으로
  지원합니다 — Unreal Editor 프로세스와 MCP 클라이언트 양쪽에 `OPENCLAW_BRIDGE_TOKEN`
  을 설정하면 모든 요청에 `X-OpenClaw-Token` 이 필요합니다. 토큰을 설정하지 않으면
  신뢰할 수 있는 기기에서만 포트를 여세요 — 로컬의 어떤 프로세스든 에디터 명령을
  보낼 수 있습니다.
- **파괴적 동작은 런타임에서 차단됩니다 (v1.1.0+)**: Actor 삭제, 레벨 저장, 에셋
  임포트, 콘솔 명령 실행(`console.execute`), 키보드/마우스 입력 시뮬레이션은
  게이트웨이를 `OPENCLAW_EDITOR_ALLOW_DESTRUCTIVE=1` 로 시작하고 **동시에** 호출이
  `confirm: true` 를 담고 있을 때만 실행됩니다. 설정하기 전에 사용자에게 확인하세요
  — [안전 및 권한](#안전-및-권한) 참고. 모호한 요청에서 암묵적으로 실행되어서는
  안 됩니다.
- **데이터 노출**: `debug.screenshot` 과 `console.getLogs` 는 화면에 있거나 로그에
  남은 것을 그대로 담습니다 — 자격증명·토큰·로컬 경로가 포함될 수 있습니다. 기기
  밖으로 공유하기 전에 확인하세요.
- **트리거 범위**: "정리해줘", "다 저장해" 같은 평범한 요청도 상태를 바꾸는 에디터
  작업으로 이어집니다 — 세션에서 **상태를 바꾸는 첫 호출 전에 한 번 확인**하세요.
- **안전 기본값**: `disableModelInvocation: true`. 프로젝트를 바꾸는 도구는 기본이
  거부이고, `dryRun: true` 로 전송 없이 미리 볼 수 있습니다. 자동화 세션 전에
  프로젝트를 버전 관리에 올려두세요.

## CLI 명령

```bash
# Unreal 연결 상태 확인
openclaw unreal status
```

## 라이선스

MIT 라이선스 - LICENSE 파일 참조
