import assert from "node:assert/strict";
import { test } from "node:test";
import { client, json } from "./fixture";

test("visitors can read and set their own unverified profile", async () => {
  const writes: { url: string; body: unknown }[] = [];
  const sdk = client(async (url, options) => {
    if (options.method === "PUT") {
      writes.push({ url: url.pathname, body: JSON.parse(String(options.body)) });
      return json({
        display_name: "Amara",
        email: "amara@example.test",
        email_verified: false,
        identified: false,
      });
    }
    return json({
      display_name: null,
      email: null,
      email_verified: false,
      identified: false,
    });
  });
  assert.equal((await sdk.profile()).identified, false);
  const saved = await sdk.setProfile({
    displayName: "  Amara ",
    email: " amara@example.test ",
  });
  assert.deepEqual(writes, [
    {
      url: "/support/native/v1/profile",
      body: {
        display_name: "Amara",
        email: "amara@example.test",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    },
  ]);
  assert.equal(saved.email_verified, false);
  await assert.rejects(sdk.setProfile({ displayName: " " }));
  sdk.destroy();
});

test("session start and refresh send the device timezone", async () => {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const bodies: Record<string, unknown> = {};
  const sdk = client(async (url, options) => {
    bodies[url.pathname] = JSON.parse(String(options.body));
    return json({ access_token: "access", refresh_token: "refresh" });
  });
  await sdk.startAnonymous();
  await sdk.refresh();
  assert.deepEqual(bodies["/support/native/v1/sessions/anonymous"], {
    publishable_key: "pk",
    timezone,
  });
  assert.deepEqual(bodies["/support/native/v1/sessions/refresh"], {
    refresh_token: "refresh",
    timezone,
  });
  sdk.destroy();
});
