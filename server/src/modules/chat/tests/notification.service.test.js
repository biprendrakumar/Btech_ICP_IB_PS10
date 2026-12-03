import { describe, expect, it } from 'vitest';
import { emitToUsers } from '../notification.service.js';

describe('notification recipient validation', () => {
  it('requires a recipient list and event name', async () => {
    await expect(emitToUsers(null, 'notify', {})).rejects.toThrow(
      'emitToUsers requires an array of user IDs'
    );
    await expect(emitToUsers(['user-1'], '', {})).rejects.toThrow(
      'emitToUsers requires a non-empty event name'
    );
  });

  it('rejects empty recipient identities instead of addressing an invalid room', async () => {
    await expect(emitToUsers([''], 'notify', {})).rejects.toThrow(
      'emitToUsers received an invalid user ID'
    );
  });
});
