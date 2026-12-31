import * as React from 'react';
import { raf, useLayoutEffect, warning } from '@rc-component/util';
import type { GetKey, GetSize } from '../interface';
import type CacheMap from '../utils/CacheMap';

const MAX_TIMES = 10;

export type ScrollAlign = 'top' | 'bottom' | 'auto';

export type ScrollPos = {
  left?: number;
  top?: number;
};

export interface ScrollOffsetInfo {
  /**
   * Get item size range by key.
   * 通过 key 获取元素在虚拟列表中的尺寸范围。
   */
  getSize: GetSize;
  /**
   * Resolved align direction. For `auto` this reads `'auto'` on the first
   * measure pass (before the direction is decided) and settles to
   * `'top'`/`'bottom'` on the pass that actually positions the item.
   * To choose the direction, `auto` also calls the offset function with both
   * `'top'` and `'bottom'`, so it can't rely on receiving only the final one.
   *
   * 已解析的对齐方向。auto 在首帧测量时仍是 'auto'，定向后变 'top'/'bottom'。
   * auto 在确定方向前，还会分别以 'top' 和 'bottom' 调用 offset 函数。
   */
  align: ScrollAlign;
}

export type ScrollOffset = number | ((info: ScrollOffsetInfo) => number);

export type ScrollTarget =
  | {
      index: number;
      align?: ScrollAlign;
      offset?: ScrollOffset;
    }
  | {
      key: React.Key;
      align?: ScrollAlign;
      offset?: ScrollOffset;
    };

function getOffset(rawOffset: ScrollOffset, info: ScrollOffsetInfo) {
  const resolvedOffset = typeof rawOffset === 'function' ? rawOffset(info) : rawOffset;

  return Number.isFinite(resolvedOffset) ? resolvedOffset : 0;
}

export default function useScrollTo<T>(
  containerRef: React.RefObject<HTMLDivElement>,
  data: T[],
  heights: CacheMap,
  itemHeight: number,
  getKey: GetKey<T>,
  getSize: GetSize,
  collectHeight: () => void,
  syncScrollTop: (newTop: number) => void,
  triggerFlash: () => void,
): (arg: number | ScrollTarget) => void {
  const scrollRef = React.useRef<number | undefined>(undefined);

  const [syncState, setSyncState] = React.useState<{
    times: number;
    index: number;
    key?: React.Key;
    offset: ScrollOffset;
    originAlign: ScrollAlign;
    targetAlign?: 'top' | 'bottom';
    lastTop?: number;
  }>(null);

  // ========================== Sync Scroll ==========================
  useLayoutEffect(() => {
    if (syncState && syncState.times < MAX_TIMES) {
      if (!containerRef.current) {
        setSyncState(null);
        return;
      }

      collectHeight();

      const { targetAlign, originAlign, offset: rawOffset } = syncState;
      // A data update can move an existing key between measurement passes.
      // Keep the cached index only while it still identifies the target.
      let { index } = syncState;
      const { key } = syncState;
      if (key !== undefined && (index < 0 || index >= data.length || getKey(data[index]) !== key)) {
        index = data.findIndex((item) => getKey(item) === key);
      }
      const mergedAlign = targetAlign || originAlign;
      const offset = getOffset(rawOffset, { getSize, align: mergedAlign });

      const height = containerRef.current.clientHeight;
      let needCollectHeight = index < 0;
      let newTargetAlign: 'top' | 'bottom' | null = targetAlign;
      let targetTop: number | null = null;

      // Go to next frame if height not exist
      if (height && index >= 0) {
        // Get top & bottom
        let stackTop = 0;
        let itemTop = 0;
        let itemBottom = 0;

        const maxLen = Math.min(data.length - 1, index);

        for (let i = 0; i <= maxLen; i += 1) {
          const key = getKey(data[i]);
          itemTop = stackTop;
          const cacheHeight = heights.get(key);
          itemBottom = itemTop + (cacheHeight === undefined ? itemHeight : cacheHeight);

          stackTop = itemBottom;
        }

        // Check if need sync height (visible range has item not record height)
        let leftHeight = mergedAlign === 'top' ? offset : height - offset;
        for (let i = maxLen; i >= 0; i -= 1) {
          const key = getKey(data[i]);
          const cacheHeight = heights.get(key);

          if (cacheHeight === undefined) {
            needCollectHeight = true;
            break;
          }

          leftHeight -= cacheHeight;
          if (leftHeight <= 0) {
            break;
          }
        }

        const getAutoInfo = () => {
          const topOffset = getOffset(rawOffset, { getSize, align: 'top' });
          const bottomOffset = getOffset(rawOffset, { getSize, align: 'bottom' });
          // Both edges can't be clear at once: always use top, or repeated calls would alternate
          const overflow = itemBottom - itemTop + topOffset + bottomOffset > height;

          return { topOffset, bottomOffset, overflow };
        };

        // Scroll to
        switch (mergedAlign) {
          case 'top':
            targetTop = itemTop - offset;
            break;
          case 'bottom': {
            targetTop = itemBottom - height + offset;

            // `auto` may have picked bottom by the estimated height, before the row was measured
            if (originAlign !== 'bottom') {
              const { topOffset, overflow } = getAutoInfo();
              if (overflow) {
                newTargetAlign = 'top';
                targetTop = itemTop - topOffset;
              }
            }
            break;
          }

          default: {
            const { scrollTop } = containerRef.current;
            const scrollBottom = scrollTop + height;
            const { topOffset, bottomOffset, overflow } = getAutoInfo();
            if (overflow || itemTop - topOffset < scrollTop) {
              newTargetAlign = 'top';
            } else if (itemBottom + bottomOffset > scrollBottom) {
              newTargetAlign = 'bottom';
            }
          }
        }

        if (targetTop !== null) {
          syncScrollTop(targetTop);
        }

        // One more time for sync
        if (targetTop !== syncState.lastTop) {
          needCollectHeight = true;
        }
      }

      // Trigger next effect
      if (needCollectHeight) {
        setSyncState((prev) => ({
          ...prev,
          times: prev.times + 1,
          index,
          targetAlign: newTargetAlign,
          lastTop: targetTop,
        }));
      }
    } else if (process.env.NODE_ENV !== 'production' && syncState?.times === MAX_TIMES) {
      warning(
        false,
        'Seems `scrollTo` with `rc-virtual-list` reach the max limitation. Please fire issue for us. Thanks.',
      );
    }
  }, [syncState, containerRef.current]);

  // =========================== Scroll To ===========================
  return (arg) => {
    // When not argument provided, we think dev may want to show the scrollbar
    if (arg === null || arg === undefined) {
      triggerFlash();
      return;
    }

    // Normal scroll logic
    raf.cancel(scrollRef.current);

    if (typeof arg === 'number') {
      syncScrollTop(arg);
    } else if (arg && typeof arg === 'object') {
      let index: number;
      let key: React.Key;
      const { align = 'auto' } = arg;

      if ('index' in arg) {
        ({ index } = arg);
      } else {
        // Resolve against the data committed with this scroll request.
        key = arg.key;
        index = -1;
      }

      const { offset: rawOffset = 0 } = arg;

      setSyncState({
        times: 0,
        index,
        key,
        offset: rawOffset,
        originAlign: align,
      });
    }
  };
}
