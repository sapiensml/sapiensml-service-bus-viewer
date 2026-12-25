# Changelog

All notable changes to the SapiensML Service Bus Viewer. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org).

## [1.0.0] - 2026-12-24

First public release.

### Added

- **Namespaces:** queues, topics and subscriptions with their message counts, sizes and settings.
- **Message explorer:** peek at the newest active and dead-letter messages first, load older ones, or start from the beginning or a sequence number; sort, filter, refresh automatically and export to JSON.
- **Message details:** JSON, XML, text and binary bodies, custom and system properties, dead-letter reason.
- **Connections** with a connection string or a policy name and key, over port 443 or AMQP. They can be remembered on Windows and macOS, protected by the operating system.
- **Demo mode** with made-up data.
- **Packages:** a Node.js package and a Docker image.
