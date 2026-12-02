# Providers and models

Connect a built-in or plugin-provided model service, select a model, and configure provider-specific behavior.

## Built-in providers

Built-in provider IDs are `anthropic`, `google`, `openai`, `openai-chatgpt`, `openrouter`, `github-copilot`, `xai`, `deepseek`, `alibaba-cloud`, `minimax`, `minimax-coding-plan`, `kimi-code-plan-global`, `kimi-code-plan-cn`, `opencode-go`, `ollama`, `lmstudio`, `openai-compatible`, and `typesafe`. `claude` is an alias for `anthropic`, `gemini` is an alias for `google`, `openai-api` is an alias for `openai`, `chatgpt` is an alias for `openai-chatgpt`, `copilot` is an alias for `github-copilot`, `grok` is an alias for `xai`, `dashscope` is an alias for `alibaba-cloud`, `kimi` is an alias for `kimi-code-plan-global`, `kimi-cn` is an alias for `kimi-code-plan-cn`, and `lm-studio` is an alias for `lmstudio`.

The only built-in UI ID is `tui`. Plugins may register more providers, aliases, and UIs.

Each provider connection is stored as a named profile. Profile names are globally unique and case-insensitive, while an internal immutable ID keeps sessions, background workers, token refreshes, and caches bound to the same account after a rename.

- Run `/connect`, or `xal connect <provider> [profile]`, to authenticate and name a new profile. A successful text-generation connection becomes the default for new sessions. Decision-provider connections leave the harness model unchanged.
- Run `/profiles` to rename a profile. The CLI equivalents are `xal profiles` and `xal profiles rename <name> <new-name>`.
- Run `/logout`, or `xal logout [profile]`, to select and remove one connection without affecting other profiles for that provider.
- Run `/model` (or `/models`) to choose from the cached model catalogs. Run `/model refresh` or `xal models [provider]` to refresh account-visible models first. Every model belongs to one profile, so choosing a model also chooses the profile and credentials the turn uses. Every model choice shows its display name, API ID when different, provider, and profile name. Search matches both model names and IDs, with exact API ID matches ranked ahead of shared display names.

The profile behind the selected model is stored as `profile` alongside `provider` and `model` in [Configuration](/docs/configs). For a one-off headless run, use `xal run --connection <profile>`. If `--provider` identifies a provider with multiple profiles and no selected profile resolves the ambiguity, Xal requires `--connection`.

## Model discovery

The active profile's catalog is loaded into the process cache when a session starts. When the interactive UI launches, Xal also refreshes every connected text-generation profile's catalog in the background: each profile's stored catalog is served immediately, live discovery runs asynchronously, and nothing waits on the network — while a refresh is pending, readers get the last resolved catalog. `/model` reuses the process cache and requests each other connected profile's non-refresh catalog at most once, so reopening the picker does not reload successful or failed catalogs. A provider may perform initial live discovery when it has no persistent or bundled catalog. `/model refresh` and `xal models` explicitly refresh every connected text-generation profile. A provider that fails or returns an invalid catalog is reported without hiding models from the other providers or preventing the session from starting. If a refresh fails after that profile supplied a valid catalog, Xal keeps the previous in-process catalog available. Catalogs supply the model picker, context-window tracking, input modalities, and the choices shown by `/thinking`.

Automatic context compaction starts at 80% of the model's active context window by default. A limit saved with `/compaction-limit` for the canonical provider/model takes precedence over provider metadata. Without a saved value, Xal honors a lower provider-advertised limit. Saved, stale, and provider-advertised values are all capped at the 80% safety ceiling. The command is available only when the active model has a known context window. The full request is checked again after compaction, and Xal never samples a normal request at or beyond the model's hard context window.

When a response stops at the model output limit, any tool call it cut off does not run. Xal reports the stop, tells the model its previous response was truncated, and asks it to continue in smaller tool calls. A second consecutive output-limit stop fails the turn. This applies to providers that report the stop: Anthropic Messages, Chat Completions, Gemini, and the OpenAI Responses API. xAI currently treats an incomplete response as finished, so its truncated responses end the turn as if they were complete.

The OpenAI provider discovers models from the API key's `/models` endpoint, keeps GPT-4o and later, o-series, and Codex models that use the Responses API, and stores the last successful result in `<app-home>/cache/openai-models-<profile-id>.json`. The endpoint does not report context windows, input modalities, or reasoning controls, so Xal applies the configured context cap, lowers it for families with smaller documented windows, and marks the discovered agent models as image-capable. It layers model-family reasoning controls over the result, including the full `none` through `max` range for GPT-5.6 and the narrower ranges accepted by earlier GPT-5 models. If live discovery is unavailable, Xal uses that profile's cache or fails when no cache exists.

The ChatGPT provider discovers the account-visible catalog from the authenticated Codex service and stores the last successful result in `<app-home>/cache/openai-chatgpt-models-<profile-id>.json`, including an optional provider-declared auto-compaction limit. The limit is clamped after Xal applies its context-window cap. If live discovery is unavailable, Xal reports the failure and uses that profile's cache, then its bundled catalog.

ChatGPT reuses a WebSocket within a session and profile. When request options match and the input extends the previous request and response, only new items are uploaded. A changed history or a new connection sends full input. If the socket is unavailable before output starts, Xal sends the full request over HTTP. When a transient error arrives before output, Xal honors the provider's `Retry-After` delay before retrying. It does not restart a partially streamed response. HTTP proxies use HTTP streaming directly.

GitHub Copilot discovers the models enabled for each connected subscription and stores the compatible subset in `<app-home>/cache/github-copilot-models-<profile-id>.json`, bound to the token and GitHub domain that produced it. It exposes tool-capable models that advertise `/chat/completions`, `/responses`, or omit endpoint metadata, and routes each model through its advertised protocol. Models that explicitly advertise only Anthropic Messages remain hidden. Personal catalogs include both picker-visible and policy-enabled compatible models, which preserves enabled models whose picker flag is unset; if all visibility metadata is absent, every compatible model is used. Enterprise endpoints keep strict picker visibility. If live discovery is unavailable, only that profile's matching validated cache is used; without one, model discovery fails.

Anthropic discovers models from its authenticated `/models` endpoint and layers bundled context windows, output limits, and thinking options over the result because that endpoint reports none of them. Google Gemini discovers models from `/models`, keeps the ones that support `generateContent`, and reads each context window from the reported input token limit. OpenRouter discovers its full catalog from `/models` and reads context window, input modalities, and reasoning support directly from the response, so no bundled metadata is layered over it. Each of the three falls back to a small bundled catalog and reports the failure when live discovery is unavailable.

xAI discovers models from its authenticated `/models` endpoint, hides the image, speech, and voice models that the chat endpoint rejects, and layers bundled context windows and thinking options over the result because that endpoint reports neither. The account's credential decides what the endpoint returns, so a Grok subscription and an API key each see their own catalog. DeepSeek discovers models from its authenticated `/models` endpoint and reports when it must use bundled model metadata. Alibaba Cloud uses a bundled catalog of Qwen models shared by Model Studio and Coding Plan. MiniMax and MiniMax Coding Plan use the bundled minimax.io catalog. OpenCode Go discovers the account-visible catalog from its `/models` endpoint, which reports only IDs, so bundled metadata supplies names, context windows, input modalities, thinking controls, and each model's wire protocol; unknown IDs are served over Chat Completions with conservative defaults. It falls back to its bundled catalog and reports the failure when live discovery is unavailable.

## Local models

Ollama, LM Studio, and other OpenAI-compatible servers are built in; no additional plugin or cloud account is required. Xal connects to a server you run. It does not install servers, download models, or manage their processes.

| Provider ID         | Default `baseUrl`           | Use case                                      |
| ------------------- | --------------------------- | --------------------------------------------- |
| `ollama`            | `http://localhost:11434/v1` | Ollama's OpenAI-compatible API.               |
| `lmstudio`          | `http://localhost:1234/v1`  | LM Studio's local server.                     |
| `openai-compatible` | `http://localhost:8080/v1`  | llama.cpp, vLLM, and similar compatible APIs. |

Start your server and download or load a **tool-capable chat model**, then connect:

```bash
xal connect ollama local-ollama
xal connect lmstudio local-studio
xal connect openai-compatible local-server
```

Each command creates a separate named profile. Choose **No authentication** for an ordinary local server, or **API key** if your server requires a bearer token. Keyless profiles store an explicit no-authentication credential and send no `Authorization` header; API keys are stored in the existing protected credentials file, not in configuration. `/connect` offers the same choices in the TUI, and `/profiles` and `/logout` work normally.

Connection validates `GET <baseUrl>/models` without running inference. The first returned model becomes the default; use `/model` to choose another, and `/model refresh` or `xal models ollama` to discover newly available models. These providers use only the server's catalog, with no bundled model list or persistent disk cache. Unreachable servers and invalid or empty catalogs fail visibly. A failed refresh retains the previous in-process catalog with a warning. The standard models endpoint does not reliably distinguish embeddings from chat models or advertise tool support, so select a chat model that supports tools; model names alone are not treated as proof of compatibility.

Requests use streamed Chat Completions, including tool calls, tool-result replay, reasoning text when supplied, and token usage when reported by the server. The server and model must support OpenAI-compatible tool calling for coding tasks. Some servers need a tool parser or a suitable chat template enabled. Xal does not send provider-specific sampling, caching, or thinking-effort parameters; `/thinking` is unavailable for these connections.

### Local provider configuration

Configure each provider independently under `pluginConfig.ollama`, `pluginConfig.lmstudio`, or `pluginConfig.openai-compatible`:

| Option          | Type             | Default                  | Description                                                                                          |
| --------------- | ---------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `baseUrl`       | string           | Provider default above   | Full HTTP or HTTPS API base, including `/v1` or any reverse-proxy prefix.                            |
| `contextWindow` | Positive integer | Unknown                  | Context budget Xal uses for every model on this provider; must not exceed the server's actual limit. |
| `imageInput`    | boolean          | `false`                  | Enable image input only when the models you use support it.                                          |
| `clientName`    | string           | Package application name | Non-empty client name used in the request user agent.                                                |

For example, connect vLLM on port 8000 and track a 32K context budget for an Ollama model already configured with at least that much context:

```json
{
  "pluginConfig": {
    "ollama": {
      "contextWindow": 32768
    },
    "openai-compatible": {
      "baseUrl": "http://localhost:8000/v1",
      "contextWindow": 32768
    }
  }
}
```

The standard `/models` response does not reliably report the active context window or image support, so Xal does not guess them. Set `contextWindow` to enable context tracking and automatic compaction. This setting does **not** change the server's context allocation: configure Ollama's `num_ctx`, LM Studio's loaded context, or your server's equivalent separately. Use a context budget large enough for the harness instructions, tool definitions, and task. With `imageInput: true`, every model on that provider is treated as image-capable; leave it off for mixed or text-only catalogs.

All four options are startup-only and apply to every profile of that provider. Restart Xal after editing them. Changing `baseUrl` redirects those profiles, including any stored API key, to the new server. Use only trusted endpoints and prefer HTTPS outside loopback or a trusted local network. URLs with embedded credentials, query strings, or fragments are rejected, and HTTP redirects are not followed. Unknown settings and invalid values report a plugin registration failure rather than silently using defaults.

## Stream timeouts

Xal bounds waits for text-generation events in primary sessions, task agents, compaction, and goal evaluation, including plugin-provided text models. Each attempt allows 10 minutes for its first provider event and 5 minutes between later events. These are inactivity limits, not a total response deadline: a long response can continue while events keep arriving. The timer runs only while Xal is waiting for the provider, not while it processes an event or executes tools.

Text, reasoning, completed items, and completion events count as progress. Transport-only heartbeats do not, because this watchdog operates on the shared provider event interface rather than individual HTTP or WebSocket transports. Models that reason silently for longer need higher [provider timeouts](/docs/configs#provider-timeouts).

A timeout cancels the attempt and reports which limit expired. Before any provider event, normal turns retain their existing exponential-backoff retry policy, with at most six attempts. After any event, a timeout fails the turn without automatically replaying the partial response or executing its tool calls. Auxiliary requests retain their own retry policies, and a failed summary does not replace session history. User cancellation remains an interruption, not a timeout or an automatic retry.

Xal stops waiting even if a plugin ignores cancellation, discards late events, and requests iterator cleanup without blocking recovery on it. Cleanup failures are reported on stderr. This cannot forcibly stop a plugin's own background work; provider implementations must honor the request's abort signal and release their resources. Model discovery and authentication outside the streaming request are not covered by these limits.

## Anthropic

`pluginConfig.anthropic.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. Anthropic currently has no other configuration options.

Connect with an API key from the Anthropic Console. Reasoning controls depend on the model generation, because the two families accept different request shapes. Claude 4.6 and later take adaptive thinking with summarized reasoning plus an effort level; Claude 4.5 and earlier reject both and take an explicit thinking token budget instead, so Xal maps the selected effort onto a budget for them and omits the effort field. `none` disables thinking on either family. Xal never sends sampling parameters, because current Claude models reject them. Reasoning blocks are replayed to the same model with their signatures intact, so a thinking turn stays valid across later requests, and a response that stops at the model output limit is never returned as a short answer.

## Google Gemini

`pluginConfig.google.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. Google Gemini currently has no other configuration options.

Connect with an API key from Google AI Studio. Effort maps onto the reasoning control each model family accepts: Gemini 3 Pro takes only the low and high thinking levels, other Gemini 3 models take the full minimal-to-high range, and Gemini 2.x takes a thinking token budget instead of a level. `none` requests the lowest level each family allows, with thought summaries hidden, because Gemini 3 cannot disable thinking outright. Gemini 2.5 Pro also requires thinking and uses its 128-token minimum for `none`; other Gemini 2.x models disable it with a zero budget. Auxiliary output caps reduce thinking budgets while respecting model minimums: optional thinking is disabled when it cannot fit, and a cap too small for Pro's mandatory thinking plus an answer fails before sending the request. Thought signatures are carried across streamed parts and replayed to the same model, so multi-step tool use keeps its reasoning context, and a response that stops for any reason other than normal completion is reported as an error.

## OpenRouter

`pluginConfig.openrouter.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. OpenRouter currently has no other configuration options.

Connect with an API key from openrouter.ai. Models are addressed by their OpenRouter IDs, such as `anthropic/claude-opus-5`. Efforts above `high` are clamped to `high`, which is the highest level OpenRouter accepts.

## Alibaba Cloud

Configure options under `pluginConfig.alibaba-cloud`:

| Option       | Type   | Default                                                  | Description                                                                           |
| ------------ | ------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `baseUrl`    | string | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | HTTPS OpenAI-compatible endpoint for the API key's region, workspace, or Coding Plan. |
| `clientName` | string | Package application name                                 | Client name used in the provider request user agent.                                  |

Alibaba Cloud Model Studio API keys are region-specific. Set `baseUrl` to the OpenAI-compatible API Host shown when the key is created. Coding Plan keys use `https://coding-intl.dashscope.aliyuncs.com/v1`. `/connect` stores the key without making a billable model request; the first turn validates that the key, endpoint, and selected model are compatible.

## MiniMax

`pluginConfig.minimax.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. MiniMax currently has no other configuration options.

Use `minimax` for standard minimax.io API billing and `minimax-coding-plan` for a minimax.io Coding Plan. Both providers use the official Anthropic-compatible endpoint at `https://api.minimax.io/anthropic/v1` and have separate connection profiles. Run `xal connect minimax` or `xal connect minimax-coding-plan`, then paste the matching API key. Connection stores the key without making a billable model request.

The bundled catalog includes MiniMax M3, M78 Early Access, and the M2 family, including the high-speed M2.5 and M2.7 variants. M3 remains the default. M3 supports image input and exposes a thinking on/off control. Its Anthropic-compatible interface defaults thinking off, so Xal explicitly requests adaptive thinking unless `none` is selected. M2 models reason natively without an effort dial and use MiniMax's recommended sampling values.

For M78 early access, connect `minimax` with an international API key associated with an allowlisted Group ID, then select **MiniMax M78 (Early Access)** (`MiniMax-M78`) in `/model`. Catalog visibility does not grant access, and a Coding Plan subscription alone does not establish early-access eligibility. Requests use the existing Anthropic-compatible endpoint; no Group ID is sent separately.

M78 uses the M3.1 Flash request protocol with adaptive thinking and `output_config.effort`. `/thinking` offers `low`, `medium`, `high`, `xhigh`, and `max`, defaulting to `max`. Thinking cannot be disabled; an unsupported `none` preference falls back to `max`. Xal requests up to 131,072 output tokens, following the protocol's recommended value. M78's context window and image support are not specified in the early-access guide, so Xal leaves the context window unknown and accepts text input only; automatic context-window-based compaction is unavailable.

Early-access material and results remain subject to MiniMax's embargo. Do not publish them without MiniMax's approval.

## Kimi For Coding

The `kimi` plugin registers both Kimi For Coding services with separate connection profiles:

| Provider ID             | Name                       | Alias     | Endpoint                         |
| ----------------------- | -------------------------- | --------- | -------------------------------- |
| `kimi-code-plan-global` | Kimi For Coding (kimi.ai)  | `kimi`    | `https://api.kimi.ai/coding/v1`  |
| `kimi-code-plan-cn`     | Kimi For Coding (kimi.com) | `kimi-cn` | `https://api.kimi.com/coding/v1` |

Run `xal connect kimi` for kimi.ai or `xal connect kimi-cn` for kimi.com, then enter the API key from the matching Kimi Coding subscription. Both services also appear in `/connect`. Xal validates the key against that service's `/models` endpoint before storing it, without making a billable model request. These connections do not use Moonshot's pay-as-you-go platform API.

Both providers discover account-visible models from `/models`, using reported context windows and image capabilities when present and bundled metadata for known models. A failed refresh reports a warning and falls back to the bundled catalog: `kimi-for-coding`, `kimi-for-coding-highspeed`, `k3`, `k3-256k`, `k3.1-pro`, and `k3.1-pro-highspeed`. The default is `kimi-for-coding`.

Requests use OpenAI-compatible Chat Completions with streaming, tool calls, image input, reasoning replay, and prompt caching. `/thinking` offers `none`, `low`, `high`, and `max` for `kimi-for-coding` and K3; K3.1 Pro models always think and offer only `low`, `high`, and `max`. The coding high-speed model reasons without an effort dial. Xal does not send sampling overrides.

`pluginConfig.kimi.clientName` is a non-empty string used in both services' request user agent. It defaults to the package application name. Kimi currently has no other configuration options.

## GitHub Copilot

Configure options under `pluginConfig.github-copilot`:

| Option             | Type   | Default                  | Description                                                  |
| ------------------ | ------ | ------------------------ | ------------------------------------------------------------ |
| `enterpriseDomain` | string | `github.com`             | GitHub Enterprise domain or HTTPS URL used for device login. |
| `clientName`       | string | Package application name | Client name used in the provider request user agent.         |

Run `xal connect copilot`, open the displayed GitHub device-login URL, and enter its one-time code. Xal uses the resulting GitHub OAuth token directly with the Copilot API and validates that the account returns at least one compatible agent model before storing the token. Personal catalogs that omit endpoint, picker, or policy metadata are accepted unless a model is explicitly incompatible or disabled. Models advertising Responses use that protocol, including newer GPT families, while chat-compatible Claude and other models continue using Chat Completions. Image input is enabled per model from the vision capability advertised by Copilot, so vision-capable models accept PNG and JPEG attachments while text-only models continue to reject them. For GitHub Enterprise, configure `enterpriseDomain` before connecting.

## xAI

Configure options under `pluginConfig.xai`:

| Option       | Type   | Default                  | Description                                                        |
| ------------ | ------ | ------------------------ | ------------------------------------------------------------------ |
| `baseUrl`    | string | `https://api.x.ai/v1`    | HTTPS OpenAI-compatible endpoint used for inference and discovery. |
| `clientName` | string | Package application name | Client name used in the provider request user agent.               |

Run `xal connect xai` and choose how to authenticate:

- **SuperGrok or X Premium subscription.** Xal starts an OAuth device authorization at `auth.x.ai`, prints a verification URL and a one-time code, and polls until you approve it. Nothing listens on a local port, so this works over SSH, in containers, and on machines with no browser. Access tokens refresh automatically five minutes before they expire, and a refresh that xAI does not rotate keeps the existing refresh token.
- **xAI API key.** Paste a key created at `console.x.ai`. Xal validates it against the models endpoint before storing it.

Both credential types stream over the OpenAI Responses API, where Grok models expose `low`, `medium`, `high`, and `xhigh` thinking effort. `max` maps to `xhigh`, the highest level xAI accepts. The model catalog is the single source of truth for that dial, so `/thinking` and the wire never disagree. A few Grok reasoners — the `grok-build` and `grok-4.20-0309` families and `grok-composer` — think natively but reject the effort parameter, so `/thinking` does not offer it for them and no effort is sent.

## OpenAI

The `openai` plugin registers both OpenAI providers: `openai` for OpenAI Platform API keys and `openai-chatgpt` for ChatGPT subscriptions. They authenticate and bill separately, but stream over the same OpenAI Responses API and share options under `pluginConfig.openai`:

| Option          | Type             | Default        | Description                                                                  |
| --------------- | ---------------- | -------------- | ---------------------------------------------------------------------------- |
| `contextWindow` | Positive integer | `260000`       | Context-window cap for ChatGPT and assumed context window for OpenAI models. |
| `clientName`    | string           | `codex_cli_rs` | Client name used in both providers' request user agent.                      |

GPT-5.6 Sol, Terra, and Luna support configurable context windows. Select one of those models, then run `/context-window` to choose its default 2xxK window, 400K, 600K, 800K, or the provider-advertised maximum. The maximum is 872K for ChatGPT profiles and 1M for OpenAI API profiles. Xal remembers the choice separately for each provider and model and uses it for context tracking and hard request admission. Automatic compaction starts at 80% unless `/compaction-limit` saves an earlier limit or the provider advertises a lower limit; a saved limit takes precedence over provider metadata. Other providers can expose the context-window command by advertising multiple options for a model.

### OpenAI API

Run `xal connect openai`, name the profile, and paste an API key created in the OpenAI Platform. Xal validates the key against `https://api.openai.com/v1/models` before storing it. Requests stream through `https://api.openai.com/v1/responses` with response storage disabled. API profiles are independent from ChatGPT subscription profiles and use the `openai` provider ID in configuration, thinking preferences, and replay data.

### OpenAI ChatGPT

Run `xal connect chatgpt` and choose browser login, pasted callback, or headless device login for a ChatGPT Pro or Plus subscription. ChatGPT subscription requests use the authenticated Codex service and remain separate from OpenAI API billing and API keys.

## DeepSeek

`pluginConfig.deepseek.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. DeepSeek currently has no other configuration options.

The bundled catalog defaults to **DeepSeek V4.1 Flash** (`deepseek-flash`) and also includes **DeepSeek V4 Pro** (`deepseek-v4-pro`). The direct DeepSeek API routes the legacy IDs `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` to V4.1 Flash. Xal recognizes both as aliases of `deepseek-flash`, preserving model lookup for existing selections and showing one Flash entry even when discovery returns multiple aliases. Flash retains its 1M context window and `none`, `low`, `high`, and `max` thinking choices. Saved thinking preferences and compaction limits under a legacy Flash ID remain effective unless a value is configured for `deepseek-flash`. Without a canonical value, the requested alias takes precedence over other aliases; configuration files are not rewritten. Image input through the direct DeepSeek provider remains unsupported.

## OpenCode Go

`pluginConfig.opencode-go.clientName` is a non-empty string used in the provider request user agent. It defaults to the package application name. OpenCode Go currently has no other configuration options.

All OpenCode Go model requests send `x-opencode-session` with Xal's conversation ID across Chat Completions, Responses, and Messages. The ID stays the same across turns, retries, and resumed sessions; new or forked conversations get a new ID. No configuration is required.

OpenCode Go is opencode's low-cost subscription for popular open coding models, served from `https://opencode.ai/zen/go/v1`. Run `xal connect opencode-go`, then paste the API key from [opencode.ai/auth](https://opencode.ai/auth). Connection stores the key without making a billable model request; the first turn validates that the key and subscription cover the selected model.

DeepSeek V4.1 Flash uses OpenCode Go's own ID, `deepseek-v4.1-flash`, rather than the direct API's `deepseek-flash`. It replaces the older Flash choices in the bundled catalog; V4 Pro remains `deepseek-v4-pro`. Saved `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` selections retain their original lookup metadata and compaction limits, including when discovery fails or omits them, without appearing as extra bundled choices. Requests keep the selected API ID; continued availability of retired IDs depends on OpenCode Go.

Each model streams over the protocol its family advertises: Grok 4.5, GPT-5.6 Luna, and Muse Spark use OpenAI Responses; MiniMax M3/M2.x and Qwen3.x use an Anthropic-compatible endpoint; GLM, Kimi, MiMo, Hy3, DeepSeek, and Ox Alpha Free use Chat Completions. GPT-5.6 Luna exposes the full `none` through `max` effort range and Grok 4.5 `low` through `xhigh`; MiniMax M3 offers a thinking on/off control that Xal maps onto adaptive or disabled thinking. DeepSeek V4.1 Flash exposes `low`, `high`, and `max`, defaults to `high`, and forwards the selected value as `reasoning_effort`. Other models reason natively without a dial.

## TypeSafe AI

TypeSafe's Jev is a **decision model**, not a text generator. It evaluates shared state against typed Noul (yes/no probability), Choice, and Score questions using `POST https://api.typesafe.ai/v1/systemone`. It cannot run the coding harness and never appears in `/model`, `/models`, or `xal models`.

Get an API key from [TypeSafe settings](https://console.typesafe.ai/settings/keys), then run `/connect` and choose TypeSafe AI, or run `xal connect typesafe <profile>`. Xal validates the bearer token with `GET /v1/models` before storing it in the existing protected credentials file. Connecting does not select Jev or replace your harness profile. `/profiles` and `/logout` manage TypeSafe profiles normally. Xal does not automatically connect using an environment variable.

Decision requests have a 60-second timeout, support cancellation, and retry transient HTTP/network failures up to twice with backoff and `Retry-After`. Authentication and malformed responses fail without retry. Model discovery has a 15-second timeout. Plugins use the shared [decision service](/docs/plugins#decision-models), not another plugin's implementation or credentials.

After connecting, open `/config`, choose **Use TypeSafe AI**, and select **On**. This is the single switch for Jev compaction, [Jev read-ahead](/docs/configs#jev-read-ahead), and the general-purpose [classify tool](/docs/configs#classification-tool). **Off** uses ordinary summary compaction, prefetches nothing, and blocks TypeSafe inference. Search and thinking effort are unchanged by this setting. Connecting alone does not enable compaction. See [TypeSafe AI configuration](/docs/configs#typesafe-ai) for privacy, profile selection, migration, and fallback details.

API contract: [TypeSafe API reference](https://docs.typesafe.ai/api), [models](https://docs.typesafe.ai/models), and [structured question descriptions](https://docs.typesafe.ai/primitives/advanced).
