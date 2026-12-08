# Fhra domain invariants

Fhra runs coding-agent sessions across providers and keeps their state durable.
These specs state the invariants that runtime code and migrations must keep,
independently of any provider protocol. They are documentation and checks
only: no code is generated from them (`specs-only`), and the application stays
built with the Bun toolchain.

- [Session lifecycle](./session/)
- [Database migrations](./persistence/)
