import { describe, expect, it } from 'vitest';
import {
  ScanCancelledError,
  ScanControl,
  getScanControl,
  registerScan,
  unregisterScan,
} from './scanControl.service.js';

describe('ScanControl', () => {
  it('resolves checkpoint immediately when running normally', async () => {
    const control = new ScanControl('user-1');

    await expect(control.checkpoint()).resolves.toBeUndefined();
  });

  it('blocks checkpoint while paused and resumes when resume is called', async () => {
    const control = new ScanControl('user-1');
    let resumed = false;

    control.pause();
    const pendingCheckpoint = control.checkpoint().then(() => {
      resumed = true;
    });

    await Promise.resolve();
    expect(resumed).toBe(false);

    control.resume();
    await pendingCheckpoint;

    expect(resumed).toBe(true);
  });

  it('rejects checkpoint with ScanCancelledError after cancel', async () => {
    const control = new ScanControl('user-1');

    control.cancel();

    await expect(control.checkpoint()).rejects.toBeInstanceOf(ScanCancelledError);
  });

  it('unblocks a paused checkpoint and rejects when cancelled', async () => {
    const control = new ScanControl('user-1');

    control.pause();
    const pendingCheckpoint = control.checkpoint();

    control.cancel();

    await expect(pendingCheckpoint).rejects.toThrow('Scan cancelled');
  });

  it('does not re-enter paused state if pause is called after cancel', async () => {
    const control = new ScanControl('user-1');

    control.cancel();
    control.pause();

    await expect(control.checkpoint()).rejects.toBeInstanceOf(ScanCancelledError);
  });
});

describe('scan control registry', () => {
  it('returns the control handle only to the owning user and removes it on unregister', () => {
    const control = registerScan('owner-user');

    expect(getScanControl(control.id, 'owner-user')).toBe(control);
    expect(getScanControl(control.id, 'other-user')).toBeUndefined();

    unregisterScan(control.id);

    expect(getScanControl(control.id, 'owner-user')).toBeUndefined();
  });
});