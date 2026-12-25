# Security policy

The viewer handles keys that open your message queues, so we treat security reports as our first priority.

## Supported versions

| Version | Security fixes |
|---|---|
| 1.x (latest release) | Yes |
| Earlier releases | No: upgrade to the latest 1.x |

## Reporting a vulnerability

**Please do not open a public issue.** Report privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. If you can't use GitHub, email [sapiensmltech@gmail.com](mailto:sapiensmltech@gmail.com) with "Security" in the subject.

Please include the viewer version, your operating system, the steps to reproduce, and what an attacker could gain. Never include real keys, connection strings or messages.

- We acknowledge a report within 3 business days.
- We aim to confirm and assess it within 10 business days, and we keep you informed until it is fixed.
- We fix confirmed issues in a new release and publish a GitHub security advisory. We credit you unless you prefer otherwise.

## How the viewer protects you

- **It listens on your computer only** (127.0.0.1), unless you change `VIEWER_HOST`.
- **Other web sites cannot use it.** Requests with an unknown host name or another origin are refused, and so are changes without the page's own header. This also stops DNS rebinding.
- **Keys go to Azure only.** The host must be an Azure Service Bus name (public, US Government or China cloud), or the emulator on this computer.
- **Keys never come back.** No answer contains a key, and keys are removed from error messages.
- **Saved keys are protected by the operating system** (Windows DPAPI, macOS Keychain). Other systems never save them.
- **Messages cannot run code.** Message content is shown as text, under a strict content security policy.
- **There is no call that changes a queue.** The code only peeks and reads properties.

## What it does not protect against

- The viewer has no sign-in. Anyone who can open the page can read the messages of its connections. If you make it reachable for others, put it behind a proxy that signs people in.
- Programs that run under your own user account can read what you can read, including saved keys.

Vulnerabilities in Azure Service Bus itself belong with Microsoft.
