import { useLayoutEffect } from '@rc-component/util';
import type * as React from 'react';
import { useRef } from 'react';

const SMOOTH_PTG = 14 / 15;

// A resting finger trembles by a pixel or two, which does not show whether the page follows it
const MIN_UNFOLLOWED_OFFSET = 5;

// Handling stays on the touch target (see `onTouchStart`): virtualized items can be unmounted
// mid-gesture, and events on a detached target never bubble up to the list.
const onListTouchMove = () => {};

export default function useMobileTouchMove(
  inVirtual: boolean,
  listRef: React.RefObject<HTMLDivElement>,
  callback: (
    isHorizontal: boolean,
    offset: number,
    smoothOffset: boolean,
    e?: TouchEvent,
  ) => boolean,
  atHorizontalEdge = false,
) {
  const touchedRef = useRef(false);
  const touchXRef = useRef(0);
  const touchYRef = useRef(0);
  const parentLeftRef = useRef(0);
  const unfollowedOffsetRef = useRef(0);

  // Pass to ref since the touch listeners are in closure
  const atHorizontalEdgeRef = useRef(atHorizontalEdge);
  atHorizontalEdgeRef.current = atHorizontalEdge;

  const elementRef = useRef<HTMLElement>(null);

  // Smooth scroll
  const intervalRef = useRef(null);

  /* eslint-disable prefer-const */
  let cleanUpEvents: () => void;

  // How far the page and the boxes around the list are scrolled sideways
  const getParentLeft = () => {
    let left = 0;
    for (let ele: Element = listRef.current; ele; ele = ele.parentElement) {
      left += ele.scrollLeft;
    }
    return left;
  };

  const onTouchMove = (e: TouchEvent) => {
    if (touchedRef.current) {
      const currentX = Math.ceil(e.touches[0].pageX);
      const currentY = Math.ceil(e.touches[0].pageY);
      let offsetX = touchXRef.current - currentX;
      let offsetY = touchYRef.current - currentY;
      const isHorizontal = Math.abs(offsetX) > Math.abs(offsetY);
      if (isHorizontal) {
        touchXRef.current = currentX;
      } else {
        touchYRef.current = currentY;
      }

      // At an edge the browser takes over and can pan the page, which follows the finger one move
      // later. The list only follows once the page has not followed a move in this direction.
      const parentLeft = getParentLeft();
      const parentMoved = parentLeft !== parentLeftRef.current;
      parentLeftRef.current = parentLeft;
      if (parentMoved || offsetX * unfollowedOffsetRef.current < 0) {
        unfollowedOffsetRef.current = 0;
      }
      const keepAtEdge =
        isHorizontal &&
        !e.cancelable &&
        atHorizontalEdgeRef.current &&
        Math.abs(unfollowedOffsetRef.current) < MIN_UNFOLLOWED_OFFSET;
      if (isHorizontal && !parentMoved) {
        unfollowedOffsetRef.current += offsetX;
      }

      const scrollHandled =
        !keepAtEdge && callback(isHorizontal, isHorizontal ? offsetX : offsetY, false, e);
      // Once the browser has started a native scroll (e.g. passed through at the list edge),
      // the rest of the sequence is not cancelable and `preventDefault` only logs a warning.
      if (scrollHandled && e.cancelable) {
        e.preventDefault();
      }

      // Smooth interval
      clearInterval(intervalRef.current);

      if (scrollHandled) {
        intervalRef.current = setInterval(() => {
          if (isHorizontal) {
            offsetX *= SMOOTH_PTG;
          } else {
            offsetY *= SMOOTH_PTG;
          }
          const offset = Math.trunc(isHorizontal ? offsetX : offsetY);
          if (!callback(isHorizontal, offset, true) || Math.abs(offset) <= 0.1) {
            clearInterval(intervalRef.current);
          }
        }, 16);
      }
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (e.type === 'touchcancel') {
      clearInterval(intervalRef.current);
    }
    cleanUpEvents();
  };

  const onTouchStart = (e: TouchEvent) => {
    // A stationary touch should interrupt the previous gesture's momentum.
    clearInterval(intervalRef.current);
    cleanUpEvents();

    if (e.touches.length === 1 && !touchedRef.current) {
      touchedRef.current = true;
      touchXRef.current = Math.ceil(e.touches[0].pageX);
      touchYRef.current = Math.ceil(e.touches[0].pageY);

      elementRef.current = e.target as HTMLElement;
      elementRef.current.addEventListener('touchmove', onTouchMove, { passive: false });
      elementRef.current.addEventListener('touchend', onTouchEnd, { passive: true });
      elementRef.current.addEventListener('touchcancel', onTouchEnd, { passive: true });
    }
  };

  cleanUpEvents = () => {
    touchedRef.current = false;

    if (elementRef.current) {
      elementRef.current.removeEventListener('touchmove', onTouchMove);
      elementRef.current.removeEventListener('touchend', onTouchEnd);
      elementRef.current.removeEventListener('touchcancel', onTouchEnd);
    }
  };

  useLayoutEffect(() => {
    const listEle = listRef.current;

    if (inVirtual) {
      listEle.addEventListener('touchstart', onTouchStart, { passive: true });
      // Browsers decide whether a touch sequence is cancelable by hit-testing for blocking
      // touch listeners at `touchstart`. The real `touchmove` listener is only attached to the
      // target inside `onTouchStart`, which is too late, so every `touchmove` would arrive with
      // `cancelable=false` and the page would scroll along with the list. A persistent
      // non-passive listener on the list marks its area as blocking up front.
      listEle.addEventListener('touchmove', onListTouchMove, { passive: false });
    }

    return () => {
      listEle?.removeEventListener('touchstart', onTouchStart);
      listEle?.removeEventListener('touchmove', onListTouchMove);
      cleanUpEvents();
      clearInterval(intervalRef.current);
    };
  }, [inVirtual]);
}
