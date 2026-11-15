import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCoalescedCallback } from './useCoalescedCallback';
afterEach(() => vi.useRealTimers());
describe('coalesced analysis display updates', () => {
  it('publishes one display refresh for an engine burst using the latest data', () => {
    vi.useFakeTimers();
    let latest = 0;
    const publish = vi.fn(() => latest);
    const { result } = renderHook(() => useCoalescedCallback(publish));
    act(() => { for (latest = 1; latest <= 300; latest++) result.current.schedule(); latest = 300; });
    expect(publish).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveReturnedWith(300);
  });
  it('flushes completion immediately and cancels deferred work on unmount', () => {
    vi.useFakeTimers();
    const publish = vi.fn();
    const { result, unmount } = renderHook(() => useCoalescedCallback(publish));
    act(() => { result.current.schedule(); result.current.flush(); });
    expect(publish).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(100));
    expect(publish).toHaveBeenCalledOnce();
    act(() => result.current.schedule());
    unmount();
    act(() => vi.runAllTimers());
    expect(publish).toHaveBeenCalledOnce();
  });
});
