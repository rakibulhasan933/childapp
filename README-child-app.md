# save-gard Child App

React Native CLI Android child app for save-gard pairing, presence, WebSocket signaling, and live-screen sharing.

## Install

Install dependencies after pulling these changes:

```sh
npm install
```

Required app libraries are declared in `package.json`:

- `@react-native-async-storage/async-storage`
- `@react-navigation/native`
- `@react-navigation/native-stack`
- `react-native-screens`
- `react-native-safe-area-context`
- `react-native-webrtc`
- `react-native-permissions`

## Run on Android Emulator

Start the backend locally first:

- HTTP: `http://localhost:3000`
- WebSocket: `ws://localhost:4000/ws`

Then run:

```sh
npm start
npm run android
```

In development builds, the app uses Android emulator host routing:

- `API_BASE_URL = http://10.0.2.2:3000`
- `WS_BASE_URL = ws://10.0.2.2:4000`

## Production Backend

Release builds use:

- `API_BASE_URL = https://save-gard-api.duckdns.org`
- `WS_BASE_URL = wss://save-gard-api.duckdns.org`

The switch is controlled by `__DEV__` in `src/config.ts`.

## Live Screen Notes

The app uses `react-native-webrtc` for MediaProjection screen capture and WebRTC answerer signaling. Android will show a screen-capture prompt when the admin requests live-screen. If the child denies the prompt, the app sends `LIVE_SCREEN_REJECTED` and returns to monitoring.
