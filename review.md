# Merge request review

Reviewed 10 prompts over 10 files, 3 with comments.

## docGenerator/socket/asyncapiDefinition.yml

`115, 125 — Inconsistent casing convention (PascalCase vs camelCase) — The existing channels (`FolderDeleted`, `FolderRestored`) and newly added lines 115-119 use PascalCase (e.g., `FolderInvitationAccepted`). However, lines 120-125 (`FolderRuInvitationRevoked` and `folderRuInvitationRoleChanged`) switch to `FolderRu...` (capital F) and then `folderRu...` (lowercase f). This breaks the naming consistency established in the file. Suggested fix: Rename `folderRuInvitationRoleChanged` to `FolderRuInvitationRoleChanged` to match the PascalCase convention used by all other entries.`

## docGenerator/socket/channels/channelItems.json

343-346 — Bug: Incorrect JSON reference for `folderRuInvitationRevoked`. The `subscribe` property currently references `./project/subscriber/operation.json#/folderInvitationAccepted` instead of the expected `#/folderRuInvitationRevoked`. This mismatch will likely cause runtime errors or incorrect event handling for revoked invitations. — Change the `subscribe` value to `"./project/subscriber/operation.json#/folderRuInvitationRevoked"` to match the key name.

## src/components/folder/service.js

1138 — Inconsistent parameter order in `folderRuInvitationRoleChanged.emit` — suggested fix: Review the implementation of `WsEventEmitter.folderRuInvitationRoleChanged` to ensure the parameter order `(folderId, inviteeId, roleCode)` matches the expected signature. If other calls use a different order (e.g., `inviteeId` first), align them for consistency.

1141 — Inconsistent parameter order in `folderRuInvitationRevoked.emit` — suggested fix: The order `(inviteeId, folderId)` differs from the `roleChanged` event `(folderId, inviteeId)`. Standardize the order across similar events (e.g., always `folderId` then `inviteeId`) to prevent frontend handling bugs.

1188 — Inconsistent parameter order in `folderInvitationAccepted.emit` — suggested fix: The order `(currentUserId, folderId)` differs from `roleChanged` `(folderId, ...)` and `revoked` `(inviteeId, folderId)`. Ensure this matches the event handler expectations on the client side. If `currentUserId` is the invitee, consider renaming or reordering for clarity.

1191 — Missing `projectUnlocked` event emission — suggested fix: The diff removes `await wsEventEmitter.projectUnlocked();`. If unlocking projects is a required real-time update for clients, ensure it is now emitted in the `unlockProjectsIfRoleLowerThanEditor` service function or handled elsewhere. If intentionally removed, add a comment explaining why it is no longer needed.

1246 — Inconsistent parameter order in `folderNruInvitationRoleChanged.emit` — suggested fix: The order `(folderId, invitationId, roleCode)` is inconsistent with other `ru` events. Ensure the frontend handler expects this order. If `invitationId` replaces `inviteeId` for NRUs, document this distinction.

1256 — Inconsistent parameter order in `folderNruInvitationRevoked.emit` — suggested fix: The order `(invitationId, folderId)` differs from `ru` revoked `(inviteeId, folderId)`. Verify that the frontend distinguishes between RU and NRU events correctly based on these parameters.
