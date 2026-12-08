# Stackshift Support calls for React Native

In-app voice calls for [`@stackshift-cloud/support-react-native`](https://www.npmjs.com/package/@stackshift-cloud/support-react-native). This package bridges the native Stackshift Support call engines: the `StackshiftSupportCalls` CocoaPod on iOS and `cloud.stackshift:support-calls` on Android. It autolinks.

Add these two lines to the top of `ios/Podfile` (the iOS call engine is served from the StackShift spec repo):

```ruby
source 'https://github.com/stackshiftCloud/stackshift-podspecs.git'
source 'https://cdn.cocoapods.org/'
```

```sh
npm install @stackshift-cloud/support-react-native @stackshift-cloud/support-calls
cd ios && pod install
```

```tsx
import { StackshiftSupportClient } from "@stackshift-cloud/support-react-native";
import { StackshiftSupportCalls } from "@stackshift-cloud/support-calls";

const client = new StackshiftSupportClient(apiOrigin, publishableKey);
await client.startAnonymous();
await StackshiftSupportCalls.configureClient(client, { displayName: "My App" });
```

`configureClient` hands the client's access token to the native engine, sets `client.callMedia` and routes system call taps to `client.openCall`. The messenger then shows the call button when the workspace has calls enabled. `SupportCalls.handlePush(data)` passes call pushes to the native engine, and `SupportCalls.capabilities()` reports whether system call UI, VoIP push and full-screen call alerts are available on the device.

Host setup:

- iOS 16 or later. Add `NSMicrophoneUsageDescription` to `Info.plist`.
- Android `minSdk` 24 or later, with `mavenCentral()` in the app's repositories. Add `<uses-permission android:name="android.permission.RECORD_AUDIO" />` to `AndroidManifest.xml`.

Licensed under the MIT licence. Copyright (c) 2026 Stackshift Cloud Limited.
