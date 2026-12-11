# Pilot sync and device policy

Operational deployment remains on dedicated, assigned devices until a sponsor approves a shared-device recovery process. IndexedDB owner filtering is not encryption and does not make a shared browser profile safe for multiple people with local access.

Clean sign-out removes downloaded report snapshots, assigned-task snapshots, configuration and sync cursors. Unsent work is retained until its author explicitly confirms discarding it; another account cannot submit it. Lost-device registration revocation blocks future reports from that registration but does not remotely erase an offline browser. Clear the browser profile through the device's administrator if the device is recovered.

The report feed uses a serialized per-tenant counter held through commit. Allocation sequence `change_log.id` is never a cursor. Signed cursors are bound to the actor and active site roles and expire after seven days; an access mismatch or expiry starts a bounded, keyset full refresh. Each refresh downloads at most twenty pages and resumes from its saved cursor. Media state changes emit feed entries, including worker validation. The feed refreshes own reports; task preparation remains an authorized full task refresh.

Odia operational and safety strings require fluent review before launch. No fluent review, stakeholder acceptance, physical-device acceptance, or supervised-pilot result is asserted by this implementation.
