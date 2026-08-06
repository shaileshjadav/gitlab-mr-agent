# Merge request review

Reviewed 10 prompts over 10 files, 7 with comments.

## docGenerator/socket/asyncapiDefinition.yml

Line 126 (`folderRuInvitationRoleChanged`) — Inconsistent casing compared to other channels in this block (all others use PascalCase, e.g., `FolderRuInvitationRevoked`). This breaks naming conventions and can cause breaking changes in auto-generated SDKs or client bindings that rely on uniform naming. — Suggested fix: Standardize to PascalCase: `FolderRuInvitationRoleChanged:` and ensure the `$ref` JSON pointer matches exactly.

Lines 117-127 — Potential validation/runtime failure if the corresponding JSON pointers do not exist in `./channels/channelItems.json`. AsyncAPI static validators will fail if any of these `$ref` paths are missing or misspelled. — Suggested fix: Verify that `channelItems.json` has been updated with all 5 referenced definitions (`#folderInvitationAccepted`, `#folderNruInvitationRevoked`, etc.) before merging.

## docGenerator/socket/channels/channelItems.json

350 — The `$ref` for `"folderRuInvitationRevoked"` incorrectly points to `#/folderInvitationAccepted`. This is a copy-paste error that breaks the contract mapping and will cause incorrect documentation indexing or socket event routing for this event. — Change line 350 to `"$ref": "./project/subscriber/operation.json#/folderRuInvitationRevoked"`

## src/components/folder/WsEventEmitter/events/folderInvitationAccepted.js

15 — The `emit` function is declared `async` but does not `await` the internal `userRoom` and `folderRoom` `add` calls. If these methods are asynchronous, errors will bypass the `try/catch` block and the function will resolve immediately, potentially leaving events in an unprocessed state. Suggest removing `async` if the calls are synchronous, or adding `await` and ensuring the `add` methods return proper Promises if asynchronous.
15 — Missing validation for `currentUserId` and `folderId`. Emitting socket events with undefined or invalid IDs can cause downstream UI crashes or silent failures. Suggest adding an early validation check (e.g., `if (!currentUserId || !folderId) return;` or throwing a descriptive error) at the start of the function.

## src/components/folder/WsEventEmitter/events/folderNruInvitationRevoked.js

27 — Missing `await` on an asynchronous `folderRoom.folderCollaborators.remove` call inside a `try/catch` block, which prevents proper error handling and may cause unhandled promise rejections — Add `await` before the method call: `await folderRoom.folderCollaborators.remove(folderId, eventName, { folderId, invitationId });`

## src/components/folder/WsEventEmitter/events/folderNruInvitationRoleChanged.js

8 — `emit` is declared `async` but does not `await` the `folderRoom.folderCollaborators.update` call. If `update` is asynchronous, the `try/catch` block will only catch synchronous errors, resulting in unhandled promise rejections. Suggested fix: Add `await` before the call if `update` is async, or remove `async` from the signature if it's synchronous.

25 — Missing input validation for `folderId`, `invitationId`, and `roleCode`. Passing `undefined`, `null`, or invalid types could crash downstream logic or emit malformed WebSocket events. Suggested fix: Add validation at the start of `emit` (e.g., `if (!folderId || !invitationId || !roleCode) throw new Error('Missing required parameters');`) before calling `update`.

## src/components/folder/WsEventEmitter/events/folderRuInvitationRevoked.js

Line 10 — Missing input validation — `inviteeId` and `folderId` are passed directly without checking for null, undefined, or invalid types. Add early validation at the start of `emit` to throw or return early if IDs are missing, preventing downstream errors or malformed event payloads.

Line 32 — Silent error swallowing in async function — The `catch` block only logs the error but doesn't re-throw or return a status. If callers `await emit()`, they will receive `undefined` and won't know the emission failed. Consider returning a status object (e.g., `{ success: false }`) or re-throwing to allow proper upstream UI handling.

Line 30 — Missing authorization verification — The function accepts `inviteeId` and `folderId` but doesn't verify the current user's permissions to revoke this specific invitation. Pass the requesting user's ID or session context to `folderCollaborators.remove` to enforce ownership checks and prevent unauthorized revocations (IDOR risk).

## src/components/folder/WsEventEmitter/events/folderRuInvitationRoleChanged.js

18 — Payload key mismatch between documented `EventBody` and implementation — suggested fix: Change the payload to `{ folder: folderId, inviteeId, roleCode }` to align with the documented structure and prevent downstream consumers from failing to parse the event data.

18 — Unhandled Promise rejection due to missing `await` — suggested fix: Add `await` before `folderRoom.folderCollaborators.update(...)` so the `try/catch` block properly handles async rejections and avoids unhandled promise errors.

9 — Missing input validation for event parameters — suggested fix: Add validation at the start of `emit` to verify `folderId`, `inviteeId`, and `roleCode` are provided and valid (e.g., correct type/format) before emission to prevent silent failures or invalid data propagation.
