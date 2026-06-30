# Agent Spec: save-people Child App (React Native + TypeScript)

You are an expert React Native + TypeScript engineer.

This repository is ONLY the **child app** for the save-gard system.  
Backend and admin panel already exist and are NOT part of this project.  
Your job in this project is to build a premium-quality Android child app that talks to the backend via HTTP and WebSocket, following the spec below.

---

## 1. Project & backend context

Local folders (NOT a monorepo, no shared code):

- C:\projects\main\backend    → backend + admin
- C:\projects\main\dashboard  → admin frontend
- C:\projects\main\childApp   → React Native child app (this repo)

Backend:

- DEV HTTP:  http://localhost:3000
- PROD HTTP: https://save-gard-api.duckdns.org

WebSocket signaling:

- DEV WS:  ws://localhost:4000/ws
- PROD WS: wss://save-gard-api.duckdns.org/ws

Child app must use:

- DEV (Android emulator):
  - API_BASE_URL = "http://10.0.2.2:3000"
  - WS_BASE_URL  = "ws://10.0.2.2:4000"
- PROD (real device):
  - API_BASE_URL = "https://save-gard-api.duckdns.org"
  - WS_BASE_URL  = "wss://save-gard-api.duckdns.org"

Backend responsibility (for reference, do NOT implement here):

- `POST /api/child/pair` → PairDeviceRequest → PairDeviceResponse:
  - Request:
    - pairingCode: string
    - deviceUuid?: string
    - platform?: "android" | "ios" | "web"
    - osVersion?: string
    - appVersion?: string
  - Response:
    - childId: string
    - childToken: string (JWT, role="child", id=childId, exp=30d)
    - deviceUuid: string
- WebSocket `/ws`:
  - Query params:
    - role=child
    - token=CHILD_TOKEN
    - deviceUuid=DEVICE_UUID
  - Messages (Envelope `{ type, payload }`):
    - PING / PONG
    - STATUS_UPDATE
    - LIVE_SCREEN_REQUEST / ACCEPTED / REJECTED / ENDED
    - WEBRTC_OFFER / ANSWER / ICE_CANDIDATE
    - ERROR

You must build the child app to follow this spec; do not change backend logic here.

---

## 2. Tech stack (only for this app)

- React Native CLI (Android focus, community template already created).
- TypeScript for ALL new code.
- Libraries to use:
  - @react-native-async-storage/async-storage
  - @react-navigation/native
  - @react-navigation/native-stack
  - react-native-screens
  - react-native-safe-area-context
  - react-native-webrtc (or equivalent WebRTC screen-share SDK)
  - Optional: react-native-permissions / PermissionsAndroid for runtime permissions.

If these are missing, add them with clear instructions.

---

## 3. Android native setup (minimal)

This app is mostly React Native + TypeScript.  
To support screen sharing correctly on Android, perform **minimal native setup**:

1. In `android/app/src/main/AndroidManifest.xml`, add:

```xml
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```

2. If the WebRTC/screen-share library requires a foreground service class, declare it:

```xml
<service
  android:name="live.videosdk.rnwebrtc.MediaProjectionService"
  android:foregroundServiceType="mediaProjection" />
```

Use the exact class name from the chosen library docs.

3. If the library asks for a small init snippet (1–2 lines) in `MainActivity`, add it with comments.  
Example (adapt to real API):

```java
// Enable MediaProjection foreground service for screen sharing.
WebRTCModuleOptions options = WebRTCModuleOptions.getInstance();
options.enableMediaProjectionService = true;
```

Do NOT build a separate native app; only perform minimal configuration so the library can work.

---

## 4. Code organization

Under project root, create `src` if it does not exist, and organize code as:

```text
src/
  config.ts
  types/
    signaling.ts
  state/
    appState.ts
    useAppLogs.ts
  services/
    apiClient.ts
    wsClient.ts
    liveScreenController.ts
  screens/
    PairScreen.tsx
    OnboardingPermissionsScreen.tsx
    HomeScreen.tsx
  navigation/
    RootNavigator.tsx
  utils/
    logger.ts
```

Update `App.tsx` to render `RootNavigator`.

### 4.1 src/config.ts

Implement environment-aware config:

```ts
export type Environment = "DEV" | "PROD";

export const ENV: Environment = __DEV__ ? "DEV" : "PROD";

export const API_BASE_URL =
  ENV === "DEV"
    ? "http://10.0.2.2:3000"
    : "https://save-gard-api.duckdns.org";

export const WS_BASE_URL =
  ENV === "DEV"
    ? "ws://10.0.2.2:4000"
    : "wss://save-gard-api.duckdns.org";
```

Use these constants everywhere for HTTP/WS calls.

### 4.2 src/types/signaling.ts

Define types that match backend messages:

- `Envelope<TType extends string, TPayload>`
- `StatusState`:

  `"UNPAIRED" | "IDLE" | "PAIRED_IDLE" | "MONITORING_ACTIVE" | "LIVE_SCREEN_ACTIVE" | "LIVE_SCREEN_ENDING" | "ERROR"`

- Payloads:
  - `StatusUpdatePayload`
  - `LiveScreenRequestPayload`
  - `LiveScreenAcceptedPayload`
  - `LiveScreenRejectedPayload`
  - `LiveScreenEndedPayload`
  - `WebrtcOfferPayload`
  - `WebrtcAnswerPayload`
  - `WebrtcIceCandidatePayload`
  - `ErrorPayload`

Use these types in `wsClient` and `liveScreenController` instead of `any`.

### 4.3 src/state/appState.ts

Global app state:

- `childId: string | null`
- `childToken: string | null`
- `deviceUuid: string | null`
- `connectionStatus: "connecting" | "connected" | "disconnected"`
- `currentState: StatusState`
- `currentSessionId: string | null`

Implement helpers:

- Load/save `childId`, `childToken`, `deviceUuid` via AsyncStorage.
- Update connectionStatus and currentState.

### 4.4 src/state/useAppLogs.ts & src/utils/logger.ts

`useAppLogs`:

- Keep an array of `LogEntry`:
  - `id`, `timestamp`, `level ("info" | "error")`, `message`.
- Expose functions:
  - `logInfo(message)`
  - `logError(message)`
  - `clearLogs()`

`logger.ts`:

- Wrapper functions:
  - Call `console.log` with tags (e.g. `[API]`, `[WS]`, `[LIVE]`).
  - Also push logs into `useAppLogs`.

**Requirement:**  
All important operations must log through these helpers so debugging is easy.

---

## 5. Navigation & screens

### 5.1 navigation/RootNavigator.tsx

Set up stack navigation with routes:

- `Pair`
- `Permissions`
- `Home`

Initial route: `Pair`.

Update `App.tsx`:

```ts
import React from "react";
import RootNavigator from "./src/navigation/RootNavigator";

const App = () => <RootNavigator />;

export default App;
```

### 5.2 screens/PairScreen.tsx

UI:

- Header: “Pair device”.
- Input field:
  - Placeholder: “Enter pairing code”.
  - Nicely styled (padding, rounded border).
- Button: “PAIR”:
  - Primary color, disabled while request is running.
- Error area:
  - Show red card with error text if pairing fails.
- Optional: last log preview.

Logic:

- On press:
  - Use `apiClient.pairDevice(code, optionalDeviceUuid)`.
  - On success:
    - Save `childId`, `childToken`, `deviceUuid` to AsyncStorage.
    - Update appState.
    - Log: `[PAIR] success childId=... deviceUuid=...` (truncate IDs, no full token).
    - Navigate to `OnboardingPermissionsScreen`.
  - On error:
    - Show friendly error.
    - Log error with status and short reason.

Add inline comments explaining what backend endpoint is used and what happens on success/failure.

### 5.3 screens/OnboardingPermissionsScreen.tsx

UI:

- Title: “Permissions & Privacy”.
- Short explanation:
  - Internet is used to connect to save-gard server.
  - Screen capture is used only when admin requests live-screen.
- Button: “Continue”.

Logic:

- On press:
  - Request any needed runtime permissions (e.g. notifications).
  - Log each permission result.
  - Navigate to `HomeScreen`.

### 5.4 screens/HomeScreen.tsx

UI:

- Connection status chip:
  - Show `connectionStatus` in color (connecting = yellow, connected = green, disconnected = red).
- Presence badge:
  - Show current `StatusState`.
- Child info:
  - Short `childId` and `deviceUuid`.
- Live-screen banner:
  - Visible when `currentState` is `LIVE_SCREEN_ACTIVE` or `LIVE_SCREEN_ENDING`.
- Buttons:
  - “Send status”:
    - Sends a `STATUS_UPDATE` with currentState.
    - Logs `[STATUS] update sent state=...`.
  - “Stop live screen”:
    - If session active:
      - Calls `liveScreenController.endSession("manual stop")`.
- Logs list:
  - Scrollable, newest log on top.

Use SafeAreaView, card-style components, consistent spacing and colors for a premium feel.

---

## 6. Services

### 6.1 src/services/apiClient.ts

Implement HTTP calls to backend:

- `pairDevice(pairingCode: string, deviceUuid?: string): Promise<PairDeviceResponse>`

Behaviour:

- Use `API_BASE_URL + "/api/child/pair"`.
- Log before request: `[API] POST /api/child/pair started`.
- On success: log `[API] PairDeviceResponse childId=...`.
- On error: log status + brief message.
- Do not log full JWT.

### 6.2 src/services/wsClient.ts

Implement WebSocket client for signaling:

- Build URL:

```ts
const url = `${WS_BASE_URL}/ws?role=child&token=${encodeURIComponent(
  childToken,
)}&deviceUuid=${encodeURIComponent(deviceUuid)}`;
```

- `connectWebSocket(childId, childToken, deviceUuid)`:
  - Create WebSocket.
  - `onopen`:
    - Log `[WS] open url=...`.
    - Set `connectionStatus = "connected"`.
    - Send initial `STATUS_UPDATE` (MONITORING_ACTIVE).
  - `onmessage`:
    - Parse JSON safely.
    - Switch by `msg.type`:
      - PING → send PONG.
      - LIVE_SCREEN_REQUEST → `liveScreenController.handleLiveScreenRequest`.
      - WEBRTC_* → forward to `liveScreenController`.
      - ERROR → log + update UI state if needed.
  - `onerror`:
    - Log error.
  - `onclose`:
    - Log code + reason.
    - Apply rules:
      - 4000 → old socket replaced, reconnect if needed.
      - 4001 / 4002 → auth invalid/expired → stop reconnect, force re-pair.
      - 1011 → internal error, may reconnect.

- Implement heartbeat:
  - Timer every 30–60 seconds to send `STATUS_UPDATE` with current state.
  - Comment: backend uses 120s window to determine presence.

### 6.3 src/services/liveScreenController.ts

Implement live-screen flow:

- `handleLiveScreenRequest(payload)`:
  - Log `[LIVE] request sessionId=... childId=...`.
  - Start MediaProjection permission via WebRTC library.
  - If denied:
    - Send `LIVE_SCREEN_REJECTED`.
    - Set state `MONITORING_ACTIVE`.
    - Send `STATUS_UPDATE`.
    - Log reason.
  - If granted:
    - Start screen capture + foreground service.
    - Create RTCPeerConnection (child answerer).
    - Send `LIVE_SCREEN_ACCEPTED`.
    - Set state `LIVE_SCREEN_ACTIVE`.
    - Send `STATUS_UPDATE`.

- Handle `WEBRTC_OFFER`:
  - Set remoteDescription.
  - Create/send `WEBRTC_ANSWER`.
  - Log each step.

- Handle ICE candidates:
  - Queue if remoteDescription not yet set.
  - Add when ready.
  - Comment why queueing is needed.

- Enforce `maxDurationSec`:
  - Start timeout on active session.
  - On timeout: call `endSession("timeout")`.

- `endSession(reason?: string)`:
  - If child ends:
    - Send `LIVE_SCREEN_ENDED` with reason.
  - State: `LIVE_SCREEN_ENDING` → stop capture/peer → `MONITORING_ACTIVE`.
  - Send `STATUS_UPDATE` on state changes.
  - Log `[LIVE] session ended reason=...`.

---

## 7. Comments & debugging style

Throughout the code:

- Add short comments near non-trivial logic, e.g.:

```ts
// WebSocket closed; 4001/4002 mean auth problems, so require re-pair instead of reconnect.
```

- For each network action (HTTP / WS):
  - Log before doing it.
  - Log on success (with IDs).
  - Log on error (status + summary, no secrets).

Goal:  
I should be able to read code + logs later and easily debug any pairing / signaling / live-screen issue.

---

## 8. Final expectations

When I run this agent on the `childApp` project:

- I expect:
  - All files above to be created/updated under `src/`.
  - Clean, strongly-typed TypeScript implementation.
  - Premium UI for Pair / Permissions / Home.
  - Working pairing with backend, WebSocket signaling, presence, and live-screen flow.
  - Good comments and logging everywhere.
  - A short README (e.g. `README-child-app.md`) explaining:
    - How to install dependencies.
    - How to run on emulator (DEV).
    - How to point to live backend (`save-gard-api.duckdns.org`).