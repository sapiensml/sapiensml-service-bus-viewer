# SapiensML Service Bus Viewer

[![CI](https://github.com/sapiensml/sapiensml-service-bus-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/sapiensml/sapiensml-service-bus-viewer/actions/workflows/ci.yml)
[![Licence: Apache 2.0](https://img.shields.io/badge/licence-Apache%202.0-6747e8.svg)](LICENSE)

See what is inside your Azure Service Bus queues, topics and dead-letter queues, without changing anything. A web page that runs on your own computer, with the layout you know from the Azure portal. By [SapiensML](https://sapiensml.com), open source under the Apache License 2.0.

![Message explorer with a message open](docs/images/explorer-light.png)

- **Read-only.** Messages are peeked: never received, locked, completed or deleted. Your applications still get every message.
- **Works without portal access.** All you need is a shared access policy. A policy with only the **Listen** permission is enough to look into one queue or subscription.
- **Every detail of a message:** formatted JSON, XML, text or binary body, custom properties, system properties, and why it was dead-lettered.
- **Find messages:** the newest come first; load older ones, start from any sequence number, sort, filter by ID, label, property or body, refresh automatically, export to JSON.
- **Private.** The viewer runs on your computer and connects only to Service Bus. No telemetry, no cloud service, no account.
- **Light and dark themes,** and keyboard use of the message list.

## Try it in a minute

You need [Node.js](https://nodejs.org) 22.13 or later. No Azure account is needed for the demo.

```bash
npx https://github.com/sapiensml/sapiensml-service-bus-viewer/releases/download/v1.0.0/sapiensml-service-bus-viewer-1.0.0.tgz --demo
```

Your browser opens http://localhost:8790 with a made-up namespace.

## Install

**With Node.js**

```bash
npm install -g https://github.com/sapiensml/sapiensml-service-bus-viewer/releases/download/v1.0.0/sapiensml-service-bus-viewer-1.0.0.tgz
sapiensml-service-bus-viewer
```

**With Docker**

```bash
docker run --rm -p 127.0.0.1:8790:8790 ghcr.io/sapiensml/sapiensml-service-bus-viewer:1
```

Then open http://localhost:8790. Keep the `127.0.0.1:` part: the viewer has no sign-in of its own, so it should only be reachable from your computer.

**From source**

```bash
git clone https://github.com/sapiensml/sapiensml-service-bus-viewer.git
cd sapiensml-service-bus-viewer
npm ci
npm run build
npm start
```

## Connect to your namespace

1. In the Azure portal, open your Service Bus namespace, or one queue or topic, and go to **Shared access policies**.
2. Choose a policy and copy its **connection string**.
3. In the viewer, choose **Connect**, paste it, and choose **Connect** again.

| The policy has | You can see |
|---|---|
| **Listen** | The messages of the queue or subscription you name when you connect |
| **Manage** | All queues, topics and subscriptions, with their message counts and settings |

The viewer uses port 443, which works through most company firewalls. You can choose AMQP (port 5671) instead.

## Your keys

- The key stays between the viewer and Azure Service Bus. It is sent only to Azure host names, and the page never gets it back.
- By default it is kept in memory and is gone when the viewer stops.
- With **Remember on this computer**, it is protected by your user account: encrypted with DPAPI on Windows, stored in the Keychain on macOS. On Linux and in Docker, keys are never written to disk.
- **Remove connection** also deletes the saved key.

[SECURITY.md](SECURITY.md) describes the protections and how to report a problem.

## Options

| Option | Environment variable | Meaning |
|---|---|---|
| `--demo` | | Add a namespace with made-up data |
| `--port <n>` | `VIEWER_PORT` | Port of the page, 8790 by default |
| `--no-open` | | Do not open the browser |
| | `SERVICE_BUS_CONNECTION_STRING` | Connect at start. The key is kept in memory only |
| | `SERVICE_BUS_ENTITY` | The queue, or `topic/subscriptions/name`, for a policy without Manage |
| | `SERVICE_BUS_TRANSPORT` | `websocket` (default) or `amqp` |
| | `VIEWER_HOST` | Address to listen on, `127.0.0.1` by default |
| | `VIEWER_ALLOWED_HOSTS` | Extra host names the page may be opened with, such as `viewer.example.com` |

Only change `VIEWER_HOST` inside a container or behind a proxy that signs people in: everyone who can open the page can read the messages.

## Good to know

- Sign-in with Microsoft Entra ID is not supported yet. Namespaces with shared access keys turned off cannot be used.
- The viewer does not send, resubmit or delete messages. That is on purpose.
- A message that an application has already received is gone, so it cannot be shown.
- Bodies over 1 MB are cut in the page.
- Lists show the first 1,000 queues, topics or subscriptions.

## More screenshots

| Namespace | Dark theme |
|---|---|
| ![Namespace overview](docs/images/overview-light.png) | ![Message properties in the dark theme](docs/images/properties-dark.png) |

All screenshots show the built-in demo data.

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). For help with an integration project, contact [SapiensML](https://www.sapiensml.com/contact).

## Licence

[Apache License 2.0](LICENSE). Copyright 2026 SapiensML Technologies.

This is an independent project, not affiliated with or endorsed by Microsoft. Azure is a trademark of the Microsoft group of companies.
