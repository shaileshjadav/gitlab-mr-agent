# Merge request review

Reviewed 10 prompts over 10 files, 7 with comments.

## docGenerator/socket/asyncapiDefinition.yml

Line 123 — Inconsistent channel casing (lowercase 'f' vs uppercase 'F' in other newly added channels) — Capitalize to `FolderRuInvitationRoleChanged:` to maintain consistent naming convention and prevent case-sensitive WebSocket event routing failures.

## docGenerator/socket/channels/channelItems.json

Line +345 — Bug: Copy-paste error in the `$ref` path for `folderRuInvitationRevoked`. It incorrectly references `#/folderInvitationAccepted` instead of `#/folderRuInvitationRevoked`. — Suggested fix: Change the `$ref` value to `./project/subscriber/operation.json#/folderRuInvitationRevoked`.

## src/components/folder/WsEventEmitter/events/folderInvitationAccepted.js

+10 — async function lacks `await` on the `add` calls (+38, +63), meaning the synchronous `try/catch` block will not handle promise rejections if those room methods operate asynchronously. Suggested fix: Add `await` before both `add` calls to properly catch and log errors, or remove `async` if the room methods are strictly synchronous.

+10 — Missing validation for `currentUserId` and `folderId` parameters before passing them to downstream room methods. Suggested fix: Add a guard clause at the start of `emit` (e.g., `if (!currentUserId || !folderId) return;`) to prevent `undefined`/`null` values from causing runtime errors or invalid socket broadcasts.

## src/components/folder/WsEventEmitter/events/folderNruInvitationRevoked.js

Line 8 — Typo in variable declaration (`folderNruInvitationRevited` instead of `folderNruInvitationRevoked`) — Rename to `folderNruInvitationRevoked` so it matches the `module.exports` statement and prevents the file from exporting `undefined`.

Line 9 — `emit` is marked `async` but contains no `await` or `return` — If `folderRoom.folderCollaborators.remove` is synchronous, remove the `async` keyword. If it returns a Promise, add `await` before the method call so the `try/catch` block correctly intercepts promise rejection errors.

## src/components/folder/WsEventEmitter/events/folderNruInvitationRoleChanged.js

Line 20 — Missing `await` for the asynchronous `folderRoom.folderCollaborators.update` call inside the `try/catch` block. Without `await`, rejected promises from the async operation will bypass the `catch` block, causing unhandled promise rejections. — Suggested fix: Add `await` before the call: `await folderRoom.folderCollaborators.update(...);`

Line 9 — Missing input validation for `folderId`, `invitationId`, and `roleCode`. Passing invalid or undefined parameters could cause runtime errors or inconsistent state in downstream room/helper modules. — Suggested fix: Add validation checks at the beginning of the `emit` function to ensure parameters are present and valid before proceeding.

## src/components/folder/WsEventEmitter/events/folderRuInvitationRevoked.js

Line 9 — Missing input validation: The `emit` function accepts `inviteeId` and `folderId` without validating them. Passing `undefined`, `null`, or invalid types could cause runtime errors downstream in the room module or backend service. — Add validation at the start of the function (e.g., `if (!inviteeId || !folderId) throw new Error('inviteeId and folderId are required');`).

Line 20 — Missing `await` on async operation: The `emit` method is declared `async`, but `folderRoom.folderCollaborators.remove()` is called without `await`. If `remove` returns a Promise, any rejections will bypass the `try/catch` block, and the function will return immediately without proper error handling. — Add `await` before `folderRoom.folderCollaborators.remove(...)` to ensure proper execution flow and error catching, or explicitly handle the promise with `.catch()` if a fire-and-forget pattern is intentionally intended.

## src/components/folder/WsEventEmitter/events/folderRuInvitationRoleChanged.js

line 6-12 — Missing input validation — The `emit` function accepts `folderId`, `inviteeId`, and `roleCode` without validating types or expected values. Passing malformed or invalid data could result in downstream WebSocket message formatting errors or invalid state updates in the collaborators list. Suggested fix: Add validation checks at the start of the function to ensure identifiers are present/correctly typed and `roleCode` matches the allowed enum values before proceeding.

line 20 — Missing `await` for async operation — The `emit` method is declared `async` but does not `await` the `folderRoom.folderCollaborators.update` call. If `update` returns a Promise, the synchronous `try/catch` will not intercept rejections, leading to unhandled promise rejections at runtime. Suggested fix: Add `await` before the `update` call, or remove the `async` keyword if the operation is intentionally fire-and-forget and callers don't need completion guarantees.
