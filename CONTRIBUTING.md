# Contributing

Thank you for helping to improve the SapiensML Service Bus Viewer. Bug reports, fixes, documentation and new features are all welcome.

## Before you start

- **Security issues:** never open a public issue. Follow [SECURITY.md](SECURITY.md).
- **Larger changes:** open an issue first, so we can agree on the approach before you write the code.
- **Small fixes:** send a pull request directly.
- **Conduct:** everyone taking part follows our [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

You need Node.js 22.13 or later, and Google Chrome for the browser tests.

```bash
npm ci
npm run build && npm run demo     # the viewer with demo data on http://localhost:8790
npm run dev                       # in a second terminal: the page with hot reload on http://localhost:5173
npm test                          # unit tests
npm run test:e2e                  # browser tests against the demo (needs npm run build first)
```

| Folder | What it holds |
|---|---|
| `bin/` | The command line |
| `server/` | The local server: settings, Azure access, demo data, saved connections |
| `src/` | The page (React and Fluent UI) |
| `tests/`, `e2e/` | Unit tests and browser tests |

To test with a real Service Bus, set `SERVICE_BUS_TEST_CONNECTION_STRING` to a **test** namespace, or to Microsoft's [Service Bus emulator](https://learn.microsoft.com/azure/service-bus-messaging/test-locally-with-service-bus-emulator), that has a queue called `queue.1`. `npm test` then also sends messages, peeks at them and checks that they did not change. Never point it at a queue in use: it receives from the queue, and moves its own messages to the dead-letter queue.

## What we look for in a pull request

- **Tests** for the change.
- **Read-only stays read-only.** The viewer never receives, sends or deletes messages.
- **Keys stay safe:** never in an answer to the page, a log or an error message.
- **Code that reads like the code around it.**
- **Made-up data only.** Never add real messages, namespaces or keys, not even in tests or screenshots.

## Sign your commits (DCO)

We use the [Developer Certificate of Origin](https://developercertificate.org). By signing off, you confirm that you wrote the change, or have the right to submit it, under the project's licence:

```bash
git commit -s -m "Explain what the change does"
```

## Licence

The project is licensed under the [Apache License 2.0](LICENSE). Your contributions are licensed the same way.
