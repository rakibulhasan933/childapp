# Release APK Signing

Use this flow for direct APK sharing outside the Play Store.

## 1. Generate a private release keystore

Run from `childApp/android`:

```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore app/release.keystore -alias savegard-release -keyalg RSA -keysize 2048 -validity 10000
```

Choose strong passwords and keep them private. Do not commit `app/release.keystore`.

## 2. Create local signing properties

Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your real values:

```properties
MYAPP_RELEASE_STORE_FILE=app/release.keystore
MYAPP_RELEASE_KEY_ALIAS=savegard-release
MYAPP_RELEASE_STORE_PASSWORD=your-private-store-password
MYAPP_RELEASE_KEY_PASSWORD=your-private-key-password
```

`android/keystore.properties` and `android/app/release.keystore` are ignored by Git.

You can also set the same `MYAPP_RELEASE_*` names as environment variables or Gradle properties.

## 3. Build the release APK

Run from `childApp/android`:

```powershell
.\gradlew.bat assembleRelease
```

The signed APK will be written under:

```text
android/app/build/outputs/apk/release/
```
