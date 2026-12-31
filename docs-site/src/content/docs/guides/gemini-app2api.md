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

[Gateway v1.24.0](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.24.0) supports optional
account restrictions per client key. Existing keys still use the accounts allowed by the gateway
unless you restrict them in the admin panel.

[Gateway v1.20.1](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.20.1) accepts
Responses replay with assistant phases, reasoning items and text or image tool outputs. Its
default 24-image request limit counts replayed images. An image-count refusal on the streaming
Responses route surfaces to Codex as a terminal `context_length_exceeded` event.
The gateway advertises a 256,000-token window for Gemini Neon, Carbon, and Helium. If an older
Neon entry has a different context window, refresh it with
`ocx models set gemini-app2api/gemini-neon --context-window 256000` using your provider name.
For ordinary Responses turns, use `gemini-helium` (FAST) or `gemini-neon` (PRO).
Both require Gemini History to be on. The gateway sends non-temporary chats so Google
honors the selected model. The gateway enables automatic cleanup of retired conversations
by default. Set `GATEWAY_AUTO_DELETE_CONVERSATIONS=0` before starting it to keep them
unless an explicit setting in the admin panel overrides this default.

`gemini-hydrogen` still selects Helium. Since v1.19.0, `gemini-helium-low` and
`gemini-flash-lite` select `gemini-auto`, which uses temporary chats. To add Helium to an
existing provider, run the following command.

```bash
ocx models add gemini-app2api gemini-helium --display-name "Gemini 4 Helium" --context-window 256000 --modalities text,image --live
```

Native search with named Neon, Helium, or Hydrogen models runs through
Auto and returns the grounded answer. Search accepts static PNG, JPEG, or WebP images in user
messages. Send these requests without caller tools. The separate `native_youtube` option requires
a gateway operator opt-in.

For a self-hosted gateway that needs to keep separate text parts in a Codex tool result on separate
lines, this repository tracks `patches/gemini-app2api/responses-tool-output-newlines.patch`.
It applies to [Gemini App2API v1.24.0](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.24.0). Before switching to a new gateway checkout, run from the
OpenCodex repository root with `gateway_checkout` set to the new checkout's path:

```bash
tool_output_patch="$PWD/patches/gemini-app2api/responses-tool-output-newlines.patch"
git -C "$gateway_checkout" apply --check "$tool_output_patch" &&
  git -C "$gateway_checkout" apply "$tool_output_patch" &&
  (cd "$gateway_checkout" && node --test test/gateway-image-input-*.test.mjs test/gateway-prefix-cache-delta.test.mjs)
```

If the patch no longer applies, check whether the new gateway already preserves these line breaks
or needs the change reapplied, then run the gateway image-input test before starting it.
