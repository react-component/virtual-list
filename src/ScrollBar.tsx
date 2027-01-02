import { clsx } from 'clsx';
import { raf, useEvent, useLayoutEffect } from '@rc-component/util';
import * as React from 'react';
import { getPageXY } from './hooks/useScrollDrag';

export type ScrollBarDirectionType = 'ltr' | 'rtl';

export interface ScrollBarProps {
  prefixCls: string;
  scrollOffset: number;
  scrollRange: number;
  rtl: boolean;
  onScroll: (scrollOffset: number, horizontal?: boolean) => void;
  onStartMove: () => void;
  onStopMove: () => void;
  horizontal?: boolean;
  style?: React.CSSProperties;
  thumbStyle?: React.CSSProperties;
  spinSize: number;
  containerSize: number;
  showScrollBar?: boolean | 'optional';
}

export interface ScrollBarRef {
  delayHidden: () => void;
}

function getScrollOffsetByThumbTop(
  thumbTop: number,
  enabledScrollRange: number,
  enabledOffsetRange: number,
) {
  if (enabledScrollRange <= 0 || enabledOffsetRange <= 0) {
    return 0;
  }

  const mergedThumbTop = Math.max(Math.min(thumbTop, enabledOffsetRange), 0);
  const ptg: number = mergedThumbTop / enabledOffsetRange;

  let nextScrollOffset = Math.ceil(ptg * enabledScrollRange);
  nextScrollOffset = Math.max(nextScrollOffset, 0);
  nextScrollOffset = Math.min(nextScrollOffset, enabledScrollRange);

  return nextScrollOffset;
}

const ScrollBar = React.forwardRef<ScrollBarRef, ScrollBarProps>((props, ref) => {
  const {
    prefixCls,
    rtl,
    scrollOffset,
    scrollRange,
    onStartMove,
    onStopMove,
    onScroll,
    horizontal,
    spinSize,
    containerSize,
    style,
    thumbStyle: propsThumbStyle,
    showScrollBar,
  } = props;

  const [dragging, setDragging] = React.useState(false);
  const [pageXY, setPageXY] = React.useState<number | null>(null);
  const [startTop, setStartTop] = React.useState<number | null>(null);

  const isLTR = !rtl;

  // ========================= Refs =========================
  const scrollbarRef = React.useRef<HTMLDivElement>(null);
  const thumbRef = React.useRef<HTMLDivElement>(null);

  // ======================= Visible ========================
  const isOptional = typeof showScrollBar !== 'boolean';
  const [optionalVisible, setOptionalVisible] = React.useState(true);
  const visible = isOptional ? optionalVisible : showScrollBar;
  const visibleRef = React.useRef(optionalVisible);
  const visibleTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const delayHidden = React.useCallback(() => {
    if (!isOptional) {
      return;
    }
    clearTimeout(visibleTimeoutRef.current);
    // Setting `true` again on every scroll would still make React schedule an update.
    if (!visibleRef.current) {
      visibleRef.current = true;
      setOptionalVisible(true);
    }
    visibleTimeoutRef.current = setTimeout(() => {
      visibleRef.current = false;
      setOptionalVisible(false);
    }, 3000);
  }, [isOptional]);

  // ======================== Range =========================
  const enableScrollRange = scrollRange - containerSize || 0;
  const enableOffsetRange = containerSize - spinSize || 0;

  // ========================= Top ==========================
  const top = React.useMemo(() => {
    if (scrollOffset === 0 || enableScrollRange === 0) {
      return 0;
    }
    const ptg = scrollOffset / enableScrollRange;
    return ptg * enableOffsetRange;
  }, [scrollOffset, enableScrollRange, enableOffsetRange]);

  // ====================== Container =======================
  const isThumbTarget = (target: EventTarget | null) => {
    return !!target && thumbRef.current?.contains(target as Node);
  };

  const scrollToTrackPosition = (e: React.MouseEvent | MouseEvent) => {
    const scrollbarEle = scrollbarRef.current;

    if (!scrollbarEle) {
      return;
    }

    const rect = scrollbarEle.getBoundingClientRect();
    const pagePosition = getPageXY(e, horizontal);
    let nextTop: number;

    if (!Number.isFinite(pagePosition)) {
      return;
    }

    if (horizontal) {
      const horizontalStart = isLTR ? rect.left : rect.right;

      if (!Number.isFinite(horizontalStart)) {
        return;
      }

      nextTop =
        (isLTR ? pagePosition - horizontalStart : horizontalStart - pagePosition) - spinSize / 2;
    } else {
      if (!Number.isFinite(rect.top)) {
        return;
      }

      nextTop = pagePosition - rect.top - spinSize / 2;
    }

    onScroll(getScrollOffsetByThumbTop(nextTop, enableScrollRange, enableOffsetRange), horizontal);
  };

  const onContainerMouseDown: React.MouseEventHandler = (e) => {
    e.stopPropagation();
    e.preventDefault();

    if (e.button !== 0 || isThumbTarget(e.target)) {
      return;
    }

    scrollToTrackPosition(e);
  };

  // ======================== Thumb =========================
  const stateRef = React.useRef({ top, dragging, pageY: pageXY, startTop });
  stateRef.current = { top, dragging, pageY: pageXY, startTop };

  const dragSource = React.useRef<number | 'mouse' | null>(null);

  const onThumbMouseDown = useEvent((e: React.MouseEvent | TouchEvent) => {
    e.stopPropagation();
    if (e.cancelable) {
      e.preventDefault();
    }

    // A second contact must not take over an active drag.
    if (dragSource.current !== null && ('touches' in e || dragSource.current !== 'mouse')) {
      return;
    }

    const point = 'touches' in e ? (e.changedTouches?.[0] ?? e.touches[0]) : e;
    dragSource.current = 'identifier' in point ? point.identifier : 'mouse';
    setDragging(true);
    setPageXY(getPageXY(point, horizontal));
    setStartTop(stateRef.current.top);

    onStartMove();
  });

  // ======================== Effect ========================

  // React make event as passive, but we need to preventDefault
  // Add event on dom directly instead.
  // ref: https://github.com/facebook/react/issues/9809
  React.useEffect(() => {
    const onScrollbarTouchStart = (e: TouchEvent) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const scrollbarEle = scrollbarRef.current;
    const thumbEle = thumbRef.current;
    scrollbarEle.addEventListener('touchstart', onScrollbarTouchStart, { passive: false });
    thumbEle.addEventListener('touchstart', onThumbMouseDown, { passive: false });

    return () => {
      scrollbarEle.removeEventListener('touchstart', onScrollbarTouchStart);
      thumbEle.removeEventListener('touchstart', onThumbMouseDown);
    };
  }, [onThumbMouseDown]);

  // Pass to effect
  const enableScrollRangeRef = React.useRef<number | undefined>(undefined);
  enableScrollRangeRef.current = enableScrollRange;
  const enableOffsetRangeRef = React.useRef<number | undefined>(undefined);
  enableOffsetRangeRef.current = enableOffsetRange;

  React.useEffect(() => {
    if (dragging) {
      let moveRafId: number;

      const getDragPoint = (e: MouseEvent | TouchEvent) => {
        if (!('changedTouches' in e)) {
          return dragSource.current === 'mouse' ? e : null;
        }
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const touch = e.changedTouches[i];
          if (touch.identifier === dragSource.current) {
            return touch;
          }
        }
        return null;
      };

      const onMouseMove = (e: MouseEvent | TouchEvent) => {
        const point = getDragPoint(e);
        if (!point) {
          return;
        }

        const {
          dragging: stateDragging,
          pageY: statePageY,
          startTop: stateStartTop,
        } = stateRef.current;
        raf.cancel(moveRafId);

        const rect = scrollbarRef.current.getBoundingClientRect();
        const scale = containerSize / (horizontal ? rect.width : rect.height);

        if (stateDragging) {
          const offset = (getPageXY(point, horizontal) - statePageY) * scale;
          let newTop = stateStartTop;

          if (!isLTR && horizontal) {
            newTop -= offset;
          } else {
            newTop += offset;
          }

          const tmpEnableScrollRange = enableScrollRangeRef.current;
          const tmpEnableOffsetRange = enableOffsetRangeRef.current;

          const newScrollTop = getScrollOffsetByThumbTop(
            newTop,
            tmpEnableScrollRange,
            tmpEnableOffsetRange,
          );

          moveRafId = raf(() => {
            onScroll(newScrollTop, horizontal);
          });
        }
      };

      const onDragEnd = (e: MouseEvent | TouchEvent) => {
        if (getDragPoint(e)) {
          dragSource.current = null;
          setDragging(false);
          onStopMove();
        }
      };

      window.addEventListener('mousemove', onMouseMove, { passive: true });
      window.addEventListener('touchmove', onMouseMove, { passive: true });
      window.addEventListener('mouseup', onDragEnd, { passive: true });
      window.addEventListener('touchend', onDragEnd, { passive: true });
      window.addEventListener('touchcancel', onDragEnd, { passive: true });

      return () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('touchmove', onMouseMove);
        window.removeEventListener('mouseup', onDragEnd);
        window.removeEventListener('touchend', onDragEnd);
        window.removeEventListener('touchcancel', onDragEnd);

        // The scrollbar can disappear before the drag ends.
        if (dragSource.current !== null) {
          onStopMove();
        }

        raf.cancel(moveRafId);
      };
    }
  }, [dragging]);

  useLayoutEffect(() => {
    delayHidden();
    return () => {
      clearTimeout(visibleTimeoutRef.current);
    };
  }, [scrollOffset, delayHidden]);

  // ====================== Imperative ======================
  React.useImperativeHandle(ref, () => ({
    delayHidden,
  }));

  // ======================== Render ========================
  const scrollbarPrefixCls = `${prefixCls}-scrollbar`;

  const containerStyle: React.CSSProperties = {
    position: 'absolute',
    visibility: visible ? null : 'hidden',
    // Touches on the scrollbar must never pan the page. Unlike `preventDefault` on touchstart,
    // this also holds when the touchstart is not cancelable (e.g. during a momentum scroll).
    touchAction: 'none',
  };

  const thumbStyle: React.CSSProperties = {
    position: 'absolute',
    borderRadius: 99,
    background: 'var(--rc-virtual-list-scrollbar-bg, rgba(0, 0, 0, 0.5))',
    cursor: 'pointer',
    userSelect: 'none',
  };

  if (horizontal) {
    Object.assign(containerStyle, {
      height: 8,
      left: 0,
      right: 0,
      bottom: 0,
    });

    Object.assign(thumbStyle, {
      height: '100%',
      width: spinSize,
      [isLTR ? 'left' : 'right']: top,
    });
  } else {
    Object.assign(containerStyle, {
      width: 8,
      top: 0,
      bottom: 0,
      [isLTR ? 'right' : 'left']: 0,
    });

    Object.assign(thumbStyle, {
      width: '100%',
      height: spinSize,
      top,
    });
  }

  return (
    <div
      ref={scrollbarRef}
      className={clsx(scrollbarPrefixCls, {
        [`${scrollbarPrefixCls}-horizontal`]: horizontal,
        [`${scrollbarPrefixCls}-vertical`]: !horizontal,
        [`${scrollbarPrefixCls}-visible`]: visible,
      })}
      style={{ ...containerStyle, ...style }}
      onMouseDown={onContainerMouseDown}
      onMouseMove={delayHidden}
    >
      <div
        ref={thumbRef}
        className={clsx(`${scrollbarPrefixCls}-thumb`, {
          [`${scrollbarPrefixCls}-thumb-moving`]: dragging,
        })}
        style={{ ...thumbStyle, ...propsThumbStyle }}
        onMouseDown={onThumbMouseDown}
      />
    </div>
  );
});

if (process.env.NODE_ENV !== 'production') {
  ScrollBar.displayName = 'ScrollBar';
}

export default ScrollBar;
