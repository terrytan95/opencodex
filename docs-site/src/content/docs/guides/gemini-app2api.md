---
title: Gemini App2API
description: Connect and update a self-hosted Gemini App2API gateway for Codex Responses.
---

Connect a separately running [Gemini App2API gateway](https://github.com/ShawTim/gemini-app2api)
as a custom `openai-responses` provider. Use its `/v1` base URL and a gateway-issued client key.
Set `statelessResponses` to `true`, `supportsResponsesOutputEncryptedContent` and
`supportsResponsesCustomTools` to `false`, and
`unsupportedHostedTools` to `["web_search", "image_generation"]` for Codex. Use
`codexToolMode: "shell"` for the regular shell tools. If the full Codex skills catalog delays
generation, `compactCodexSkillCatalog: true` keeps the skill names and paths.

[Gateway v1.14.1](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.14.1) accepts
Responses replay with assistant phases, reasoning items and text or image tool outputs. Its
default 24-image request limit counts replayed images. An image-count refusal on the streaming
Responses route surfaces to Codex as a terminal `context_length_exceeded` event.
The gateway advertises a 512,000-token window for Gemini Neon and Hydrogen. If an older
Neon entry still shows 128,000 tokens, refresh it with
`ocx models set gemini-app2api/gemini-neon --context-window 512000` using your provider name.
Gemini 4 Carbon is available to eligible Google AI Pro and Ultra accounts as of v1.13.2.
With v1.14.1, Responses callers can set `native_search: true` with `thinking_level` 0, 1, or 2
on Neon and Hydrogen. Search accepts static PNG, JPEG, or WebP images in user messages. Send
these requests without caller tools. The separate `native_youtube` option requires a gateway
operator opt-in. Neon YouTube requests still require thinking level 2.

For a self-hosted gateway that needs to keep separate text parts in a Codex tool result on separate
lines, this repository tracks `patches/gemini-app2api/responses-tool-output-newlines.patch`.
It applies to [Gemini App2API v1.15.0](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.15.0). Before switching to a new gateway checkout, run from the
OpenCodex repository root with `gateway_checkout` set to the new checkout's path:

```bash
tool_output_patch="$PWD/patches/gemini-app2api/responses-tool-output-newlines.patch"
git -C "$gateway_checkout" apply --check "$tool_output_patch" &&
  git -C "$gateway_checkout" apply "$tool_output_patch" &&
  (cd "$gateway_checkout" && node --test test/gateway-image-input.test.mjs)
```

If the patch no longer applies, check whether the new gateway already preserves these line breaks
or needs the change reapplied, then run the gateway image-input test before starting it.
