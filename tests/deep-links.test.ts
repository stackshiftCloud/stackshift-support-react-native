import assert from "node:assert/strict";
import { test } from "node:test";
import { StackshiftSupportClient } from "../src/client";
import { client, json } from "./fixture";

const id = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";

test("push data prefers conversation_id and opens the conversation", () => {
  const sdk = client(async () => json({}));
  assert.equal(sdk.handlePush({ conversation_id: id }), true);
  assert.equal(sdk.navigationIntent?.id, id);
  assert.equal(
    sdk.conversationIdFromPush({
      conversation_id: "not-a-uuid",
      deep_link: `stackshift-support://conversation/${id}`,
    }),
    id,
  );
  assert.equal(sdk.handlePush({ conversation_id: "a" }), false);
  assert.equal(sdk.handlePush({}), false);
  sdk.destroy();
});

test("custom and legacy schemes are accepted, foreign schemes and non-UUIDs rejected", () => {
  const sdk = client(async () => json({}), 30000, {
    deepLinkScheme: "AcmeSupport",
  });
  assert.equal(sdk.deepLink(id), `acmesupport://conversation/${id}`);
  assert.equal(sdk.conversationId(`ACMESUPPORT://conversation/${id}`), id);
  assert.equal(sdk.conversationId(`stackshift-support://conversation/${id}`), id);
  assert.equal(sdk.conversationId(`https://conversation/${id}`), undefined);
  assert.equal(sdk.conversationId(`other://conversation/${id}`), undefined);
  assert.equal(sdk.conversationId("acmesupport://conversation/a"), undefined);
  assert.equal(
    sdk.conversationId(`acmesupport://conversation/${id}?x=1`),
    undefined,
  );
  assert.equal(
    sdk.handlePush({ deep_link: `acmesupport://conversation/${id}` }),
    true,
  );
  assert.equal(sdk.navigationIntent?.id, id);
  assert.throws(
    () =>
      new StackshiftSupportClient("https://api.example.test", "pk", fetch, 1, {
        deepLinkScheme: "bad scheme",
      }),
  );
  sdk.destroy();
});
