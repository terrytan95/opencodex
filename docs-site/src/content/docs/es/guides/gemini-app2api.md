---
title: Gemini App2API
description: Conecta y actualiza una pasarela de Gemini App2API alojada por ti para Codex Responses.
---

Conecta una [pasarela de Gemini App2API](https://github.com/ShawTim/gemini-app2api) que se ejecute por
separado como proveedor personalizado `openai-responses`. Usa su URL base `/v1` y una clave de
cliente emitida por la pasarela. Para Codex, establece `statelessResponses` en `true`,
`supportsResponsesOutputEncryptedContent` y `supportsResponsesCustomTools` en `false`, y
`unsupportedHostedTools` en `["web_search", "image_generation"]`. Usa `codexToolMode: "shell"`
para las herramientas de shell habituales. Si el catálogo completo de habilidades de Codex retrasa
la generación, `compactCodexSkillCatalog: true` conserva los nombres y las rutas de las habilidades.

La [pasarela v1.18.0](https://github.com/ShawTim/gemini-app2api/releases/tag/v1.18.0) admite el reenvío
del historial de Responses con fases del asistente, elementos de razonamiento y resultados de
herramientas en texto o imágenes. El límite predeterminado de 24 imágenes por solicitud cuenta las
imágenes reenviadas. Si se supera el límite en la ruta de Responses en streaming, Codex recibe un
evento final `context_length_exceeded`.
La pasarela anuncia una ventana de 256.000 tokens para Gemini Neon, Carbon y Helium. Si una entrada
antigua de Neon tiene una ventana de contexto distinta, actualízala con
`ocx models set gemini-app2api/gemini-neon --context-window 256000` y usa el nombre de tu proveedor.
Gemini 4 Helium es el modelo FAST canónico y Hydrogen se conserva como alias de compatibilidad.
`gemini-helium` usa el nivel de razonamiento 2 y una ventana de contexto orientativa de 256.000
tokens. No se enruta en cuentas Free confirmadas. `gemini-helium-low` es el modelo FAST para el nivel
Free, con razonamiento fijado en 1, una ventana orientativa de 128.000 tokens y sin salida de
razonamiento. Las sugerencias de razonamiento del cliente se ignoran en Helium Low.

Ejecuta estos comandos para añadir ambos modelos a un proveedor local existente.

```bash
ocx models add gemini-app2api gemini-helium --display-name "Gemini 4 Helium" --context-window 256000 --modalities text,image --live
ocx models add gemini-app2api gemini-helium-low --display-name "Gemini 4 Helium Low" --context-window 128000 --modalities text,image --reasoning-efforts "" --live
```

Con v1.18.0, los turnos de modelos explícitos requieren que Gemini History esté activado porque
se guardan en el historial de Gemini. La búsqueda nativa con modelos Neon, Helium o Hydrogen
nombrados se ejecuta mediante Auto y devuelve la respuesta fundamentada. La búsqueda admite
imágenes estáticas PNG, JPEG o WebP en los mensajes del usuario. Envía estas solicitudes sin
herramientas de cliente. La opción independiente `native_youtube` debe activarla quien opera la
pasarela.

Si tu pasarela necesita conservar en líneas separadas las partes de texto de un resultado de
herramienta de Codex, este repositorio incluye
`patches/gemini-app2api/responses-tool-output-newlines.patch`. El parche se aplica a Gemini App2API
v1.18.0. Antes de cambiar de copia de trabajo de la pasarela, ejecuta lo siguiente desde la raíz
del repositorio de OpenCodex y asigna a `gateway_checkout` la ruta de la nueva copia de trabajo.

```bash
tool_output_patch="$PWD/patches/gemini-app2api/responses-tool-output-newlines.patch"
git -C "$gateway_checkout" apply --check "$tool_output_patch" &&
  git -C "$gateway_checkout" apply "$tool_output_patch" &&
  (cd "$gateway_checkout" && node --test test/gateway-image-input.test.mjs)
```

Si el parche ya no se puede aplicar, comprueba si la nueva pasarela conserva esos saltos de línea
o si debes volver a incorporar el cambio. Después, ejecuta la prueba de entrada de imágenes de la
pasarela antes de iniciarla.
