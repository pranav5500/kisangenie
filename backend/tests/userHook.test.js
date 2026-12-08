import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import User from '../models/User.js';

const runPreSaveHooks = (doc) =>
  new Promise((resolve, reject) => {
    User.schema.s.hooks.execPre('save', doc, [], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });

describe('User model schema & password pre-save hook', () => {
  it('lowercases and trims email in the schema', () => {
    const user = new User({
      name: 'Kisan',
      email: '  Farmer.One@Example.COM  ',
      password: 'password123',
    });

    assert.equal(user.email, 'farmer.one@example.com');
  });

  it('hashes password on initial save and does NOT re-hash when password is unmodified', async () => {
    const user = new User({
      name: 'Kisan',
      email: 'kisan@example.com',
      password: 'password123',
    });

    await runPreSaveHooks(user);
    const firstHash = user.password;

    assert.notEqual(firstHash, 'password123');
    assert.equal(await user.matchPassword('password123'), true);

    // Simulate subsequent save updating only name without modifying password
    user.unmarkModified('password');
    user.name = 'Kisan Updated';
    await runPreSaveHooks(user);

    assert.equal(user.password, firstHash);
    assert.equal(await user.matchPassword('password123'), true);
  });

  it('re-hashes password when password is explicitly modified', async () => {
    const user = new User({
      name: 'Kisan',
      email: 'kisan2@example.com',
      password: 'password123',
    });

    await runPreSaveHooks(user);
    const firstHash = user.password;

    user.unmarkModified('password');
    user.password = 'newPassword456';
    await runPreSaveHooks(user);

    assert.notEqual(user.password, firstHash);
    assert.equal(await user.matchPassword('newPassword456'), true);
    assert.equal(await user.matchPassword('password123'), false);
  });
});
