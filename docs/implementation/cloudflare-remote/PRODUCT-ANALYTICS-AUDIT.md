# Product analytics retirement

Fhra removed product analytics end to end. This file replaces the former
implementation audit so historical references do not point at deleted code.

- Client: web announcements, tracking helpers, desktop sender/IPC, host-usage relay
  and the Settings switch are gone.
- Contracts/shared: `productAnalytics` and `hostUsage` exports are removed.
- Server: the host-usage snapshot job is gone.
- Receiver: `/v1/product-events`, `/api/product`, the Product dashboard and the
  product tables are gone. Migration `0016_drop_product_analytics.sql` deletes the
  retired tables and product-sourced usage rows.

Diagnostics remain in two lanes: Beta release diagnostics (automatic) and Remote
release diagnostics (controlled by **Share usage and diagnostics**). The anonymous
reliability lane and public installer-download observations remain. See
[diagnostics](../../diagnostics.md) for the current contract.
