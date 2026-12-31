import { clsx } from 'clsx';
import type { ResizeObserverProps } from '@rc-component/resize-observer';
import ResizeObserver, { useResizeObserver } from '@rc-component/resize-observer';
import { useEvent, useLayoutEffect } from '@rc-component/util';
import * as React from 'react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { InnerProps } from './Filler';
import Filler from './Filler';
import useChildren from './hooks/useChildren';
import useDiffItem from './hooks/useDiffItem';
import useFrameWheel from './hooks/useFrameWheel';
import { useGetSize } from './hooks/useGetSize';
import useHeights from './hooks/useHeights';
import useMobileTouchMove from './hooks/useMobileTouchMove';
import useOriginScroll from './hooks/useOriginScroll';
import useDragEdgeScroll from './hooks/useDragEdgeScroll';
import useScrollDrag from './hooks/useScrollDrag';
import type { ScrollOffset, ScrollOffsetInfo, ScrollPos, ScrollTarget } from './hooks/useScrollTo';
import useScrollTo from './hooks/useScrollTo';
import type { ExtraRenderInfo, GetKey, RenderFunc, SharedConfig } from './interface';
import type { ScrollBarDirectionType, ScrollBarRef } from './ScrollBar';
import ScrollBar, { SCROLLBAR_SIZE } from './ScrollBar';
import { getScrollbarVisibility, getSpinSize } from './utils/scrollbarUtil';

const EMPTY_DATA = [];

function getScrollbarSize(size: number | string | undefined) {
  if (typeof size === 'number') {
    return Math.max(size, 0);
  }

  if (typeof size === 'string' && size.trim()) {
    const normalizedSize = size.trim();
    if (normalizedSize === '0') {
      return 0;
    }

    if (
      !/^(auto|initial|inherit|unset|revert|fit-content|max-content|min-content)$/i.test(
        normalizedSize,
      )
    ) {
      return normalizedSize;
    }
  }

  return SCROLLBAR_SIZE;
}

function toCssSize(size: number | string) {
  return typeof size === 'number' ? `${size}px` : size;
}

/** Minimum root height for a percentage gutter, optionally offset by pixels. */
function getPercentageGutterMinHeight(size: number | string, contentHeight: number) {
  if (typeof size !== 'string') {
    return undefined;
  }

  const percentage = /^(\d+(?:\.\d+)?|\.\d+)%$/.exec(size);
  const calculated =
    /^calc\(\s*(\d+(?:\.\d+)?|\.\d+)%\s+([+-])\s+(\d+(?:\.\d+)?|\.\d+)px\s*\)$/i.exec(size);
  const ratio = Number(percentage?.[1] ?? calculated?.[1]) / 100;
  if (!(ratio > 0 && ratio < 1)) {
    return undefined;
  }

  const pixels = calculated ? Number(calculated[3]) * (calculated[2] === '-' ? -1 : 1) : 0;
  // h >= contentHeight + max(0, ratio * h + pixels).
  return Math.max(contentHeight, (contentHeight + pixels) / (1 - ratio));
}

const ScrollStyle: React.CSSProperties = {
  overflowY: 'auto',
  overflowAnchor: 'none',
};

export interface ScrollInfo {
  x: number;
  y: number;
}

export type ScrollConfig = ScrollTarget | ScrollPos;

export type ScrollTo = (arg?: number | ScrollConfig | null) => void;

export type { ScrollOffset, ScrollOffsetInfo };

export type ListRef = {
  nativeElement: HTMLDivElement;
  scrollTo: ScrollTo;
  getScrollInfo: () => ScrollInfo;
};

export interface ListProps<T> extends Omit<React.HTMLAttributes<any>, 'children'> {
  prefixCls?: string;
  children: RenderFunc<T>;
  data: T[];
  height?: number;
  itemHeight?: number;
  /** If not match virtual scroll condition, Set List still use height of container. */
  fullHeight?: boolean;
  itemKey: React.Key | ((item: T) => React.Key);
  component?: string | React.FC<any> | React.ComponentClass<any>;
  /** Set `false` will always use real scroll instead of virtual one */
  virtual?: boolean;
  direction?: ScrollBarDirectionType;
  /**
   * By default `scrollWidth` is same as container.
   * When set this, it will show the horizontal scrollbar and
   * `scrollWidth` will be used as the real width instead of container width.
   * When set, `virtual` will always be enabled.
   */
  scrollWidth?: number;

  styles?: {
    horizontalScrollBar?: React.CSSProperties;
    horizontalScrollBarThumb?: React.CSSProperties;
    verticalScrollBar?: React.CSSProperties;
    verticalScrollBarThumb?: React.CSSProperties;
  };
  showScrollBar?: boolean | 'optional';
  onScroll?: React.UIEventHandler<HTMLElement>;

  /**
   * Given the virtual offset value.
   * It's the logic offset from start position.
   */
  onVirtualScroll?: (info: ScrollInfo) => void;

  /** Trigger when render list item changed */
  onVisibleChange?: (visibleList: T[], fullList: T[]) => void;

  /** Inject to inner container props. Only use when you need pass aria related data */
  innerProps?: InnerProps;

  /** Render extra content into Filler */
  extraRender?: (info: ExtraRenderInfo) => React.ReactNode;
}

export function RawList<T>(props: ListProps<T>, ref: React.Ref<ListRef>) {
  const {
    prefixCls = 'rc-virtual-list',
    className,
    height,
    itemHeight,
    fullHeight = true,
    style,
    data,
    children,
    itemKey,
    virtual,
    direction,
    scrollWidth,
    component: Component = 'div',
    onScroll,
    onVirtualScroll,
    onVisibleChange,
    innerProps,
    extraRender,
    styles,
    showScrollBar = 'optional',
    ...restProps
  } = props;

  // =============================== Item Key ===============================
  const getKey = React.useCallback<GetKey<T>>(
    (item: T) => {
      if (typeof itemKey === 'function') {
        return itemKey(item);
      }
      return item?.[itemKey as string];
    },
    [itemKey],
  );

  // ================================ Height ================================
  const [setInstanceRef, collectHeight, heights, heightUpdatedMark] = useHeights(
    getKey,
    null,
    null,
  );

  // ================================= MISC =================================
  const useVirtual = !!(virtual !== false && height && itemHeight);
  const containerHeight = React.useMemo(
    () => Object.values(heights.maps).reduce((total, curr) => total + curr, 0),
    [heights.id, heights.maps],
  );
  const inVirtual =
    useVirtual &&
    data &&
    (Math.max(itemHeight * data.length, containerHeight) > height || !!scrollWidth);
  const isRTL = direction === 'rtl';

  const mergedClassName = clsx(prefixCls, { [`${prefixCls}-rtl`]: isRTL }, className);
  const mergedData = data || EMPTY_DATA;
  const componentRef = useRef<HTMLDivElement>(null);
  const fillerInnerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ width: 0, height });
  const [containerWidth, setContainerWidth] = React.useState<number>();
  const viewportHeight = size.height || height;

  // =============================== Item Key ===============================

  const [offsetTop, setOffsetTop] = useState(0);
  const [offsetLeft, setOffsetLeft] = useState(0);
  const [scrollMoving, setScrollMoving] = useState(false);

  const onScrollbarStartMove = () => {
    setScrollMoving(true);
  };
  const onScrollbarStopMove = () => {
    setScrollMoving(false);
  };

  const sharedConfig: SharedConfig<T> = {
    getKey,
  };

  // ================================ Scroll ================================
  function syncScrollTop(newTop: number | ((prev: number) => number)) {
    setOffsetTop((origin) => {
      let value: number;
      if (typeof newTop === 'function') {
        value = newTop(origin);
      } else {
        value = newTop;
      }

      const alignedTop = keepInRange(value);

      componentRef.current.scrollTop = alignedTop;
      return alignedTop;
    });
  }

  // ================================ Legacy ================================
  // Put ref here since the range is generate by follow
  const rangeRef = useRef({ start: 0, end: mergedData.length });

  const diffItemRef = useRef<T | undefined>(undefined);
  const [diffItem] = useDiffItem(mergedData, getKey);
  diffItemRef.current = diffItem;

  // ========================== Visible Calculation =========================
  const {
    scrollHeight,
    start,
    end,
    offset: fillerOffset,
  } = React.useMemo(() => {
    if (!useVirtual) {
      return {
        scrollHeight: undefined,
        start: 0,
        end: mergedData.length - 1,
        offset: undefined,
      };
    }

    // Always use virtual scroll bar in avoid shaking
    if (!inVirtual) {
      return {
        scrollHeight: fillerInnerRef.current?.offsetHeight || 0,
        start: 0,
        end: mergedData.length - 1,
        offset: undefined,
      };
    }

    let itemTop = 0;
    let startIndex: number;
    let startOffset: number;
    let endIndex: number;

    const dataLen = mergedData.length;
    for (let i = 0; i < dataLen; i += 1) {
      const item = mergedData[i];
      const key = getKey(item);

      const cacheHeight = heights.get(key);
      const currentItemBottom = itemTop + (cacheHeight === undefined ? itemHeight : cacheHeight);

      // Check item top in the range
      if (currentItemBottom >= offsetTop && startIndex === undefined) {
        startIndex = i;
        startOffset = itemTop;
      }

      // Check item bottom in the range. We will render additional one item for motion usage
      if (currentItemBottom > offsetTop + viewportHeight && endIndex === undefined) {
        endIndex = i;
      }

      itemTop = currentItemBottom;
    }

    // When scrollTop at the end but data cut to small count will reach this
    if (startIndex === undefined) {
      startIndex = 0;
      startOffset = 0;

      endIndex = Math.ceil(viewportHeight / itemHeight);
    }
    if (endIndex === undefined) {
      endIndex = mergedData.length - 1;
    }

    // Give cache to improve scroll experience
    endIndex = Math.min(endIndex + 1, mergedData.length - 1);

    return {
      scrollHeight: itemTop,
      start: startIndex,
      end: endIndex,
      offset: startOffset,
    };
  }, [inVirtual, useVirtual, offsetTop, mergedData, heightUpdatedMark, viewportHeight, itemHeight]);

  rangeRef.current.start = start;
  rangeRef.current.end = end;

  // When scroll up, first visible item get real height may not same as `itemHeight`,
  // Which will make scroll jump.
  // Let's sync scroll top to avoid jump
  React.useLayoutEffect(() => {
    const changedRecord = heights.getRecord();
    if (changedRecord.size === 1) {
      const recordKey = Array.from(changedRecord.keys())[0];
      const prevCacheHeight = changedRecord.get(recordKey);

      // Quick switch data may cause `start` not in `mergedData` anymore
      const startItem = mergedData[start];
      if (startItem && prevCacheHeight === undefined) {
        const startIndexKey = getKey(startItem);
        if (startIndexKey === recordKey) {
          const realStartHeight = heights.get(recordKey);
          const diffHeight = realStartHeight - itemHeight;
          syncScrollTop((ori) => {
            return ori + diffHeight;
          });
        }
      }
    }

    heights.resetRecord();
  }, [scrollHeight]);

  // ================================= Size =================================
  const updateContainerWidth = (element: HTMLElement) => {
    const computedStyle = window.getComputedStyle(element);
    const padding = parseFloat(computedStyle.paddingLeft) + parseFloat(computedStyle.paddingRight);
    const nextWidth = Math.max(element.clientWidth - (Number.isFinite(padding) ? padding : 0), 0);
    setContainerWidth((currentWidth) => (currentWidth === nextWidth ? currentWidth : nextWidth));
  };

  const onHolderResize: ResizeObserverProps['onResize'] = (sizeInfo) => {
    setSize({
      width: sizeInfo.offsetWidth,
      height: sizeInfo.offsetHeight,
    });

    if (containerRef.current) {
      updateContainerWidth(containerRef.current);
    }
  };

  const onContainerResize: ResizeObserverProps['onResize'] = (_sizeInfo, element) => {
    updateContainerWidth(element);
  };

  useResizeObserver(true, () => containerRef.current!, undefined, onContainerResize);

  // Hack on scrollbar to enable flash call
  const verticalScrollBarRef = useRef<ScrollBarRef>(null);
  const horizontalScrollBarRef = useRef<ScrollBarRef>(null);

  const horizontalScrollBarSpinSize = React.useMemo(
    () => getSpinSize(size.width, scrollWidth),
    [size.width, scrollWidth],
  );
  const verticalScrollBarSpinSize = React.useMemo(
    () => getSpinSize(size.height, scrollHeight),
    [size.height, scrollHeight],
  );

  // =============================== In Range ===============================
  const maxScrollHeight = scrollHeight - viewportHeight;
  const maxScrollHeightRef = useRef(maxScrollHeight);
  maxScrollHeightRef.current = maxScrollHeight;

  function keepInRange(newScrollTop: number) {
    let newTop = newScrollTop;
    if (!Number.isNaN(maxScrollHeightRef.current)) {
      newTop = Math.min(newTop, maxScrollHeightRef.current);
    }
    newTop = Math.max(newTop, 0);
    return newTop;
  }

  const isScrollAtTop = offsetTop <= 0;
  const isScrollAtBottom = offsetTop >= maxScrollHeight;
  const isScrollAtLeft = offsetLeft <= 0;
  const isScrollAtRight = offsetLeft >= scrollWidth;

  const originScroll = useOriginScroll(
    isScrollAtTop,
    isScrollAtBottom,
    isScrollAtLeft,
    isScrollAtRight,
  );

  // ================================ Scroll ================================
  const getVirtualScrollInfo = () => ({
    x: isRTL ? -offsetLeft : offsetLeft,
    y: offsetTop,
  });

  const lastVirtualScrollInfoRef = useRef(getVirtualScrollInfo());

  const triggerScroll = useEvent((params?: { x?: number; y?: number }) => {
    if (onVirtualScroll) {
      const nextInfo = { ...getVirtualScrollInfo(), ...params };

      // Trigger when offset changed
      if (
        lastVirtualScrollInfoRef.current.x !== nextInfo.x ||
        lastVirtualScrollInfoRef.current.y !== nextInfo.y
      ) {
        onVirtualScroll(nextInfo);

        lastVirtualScrollInfoRef.current = nextInfo;
      }
    }
  });

  function onScrollBar(newScrollOffset: number, horizontal?: boolean) {
    const newOffset = newScrollOffset;

    if (horizontal) {
      flushSync(() => {
        setOffsetLeft(newOffset);
      });
      triggerScroll();
    } else {
      syncScrollTop(newOffset);
    }
  }

  // When data size reduce. It may trigger native scroll event back to fit scroll position
  function onFallbackScroll(e: React.UIEvent<HTMLDivElement>) {
    const { scrollTop: newScrollTop } = e.currentTarget;
    if (newScrollTop !== offsetTop) {
      syncScrollTop(newScrollTop);
    }

    // Trigger origin onScroll
    onScroll?.(e);
    triggerScroll();
  }

  const keepInHorizontalRange = (nextOffsetLeft: number) => {
    let tmpOffsetLeft = nextOffsetLeft;
    const max = !!scrollWidth ? scrollWidth - size.width : 0;
    tmpOffsetLeft = Math.max(tmpOffsetLeft, 0);
    tmpOffsetLeft = Math.min(tmpOffsetLeft, max);

    return tmpOffsetLeft;
  };

  const onWheelDelta: Parameters<typeof useFrameWheel>[6] = useEvent((offsetXY, fromHorizontal) => {
    if (fromHorizontal) {
      flushSync(() => {
        setOffsetLeft((left) => {
          const nextOffsetLeft = left + (isRTL ? -offsetXY : offsetXY);

          return keepInHorizontalRange(nextOffsetLeft);
        });
      });

      triggerScroll();
    } else {
      syncScrollTop((top) => {
        const newTop = top + offsetXY;

        return newTop;
      });
    }
  });

  // Since this added in global,should use ref to keep update
  const [onRawWheel, onFireFoxScroll] = useFrameWheel(
    useVirtual,
    isScrollAtTop,
    isScrollAtBottom,
    isScrollAtLeft,
    isScrollAtRight,
    !!scrollWidth,
    onWheelDelta,
  );

  // Mobile touch move
  useMobileTouchMove(useVirtual, componentRef, (isHorizontal, delta, smoothOffset, e) => {
    const event = e as TouchEvent & {
      _virtualHandled?: boolean;
    };

    if (originScroll(isHorizontal, delta, smoothOffset)) {
      return false;
    }

    // Fix nest List trigger TouchMove event
    if (!event || !event._virtualHandled) {
      if (event) {
        event._virtualHandled = true;
      }

      onRawWheel({
        preventDefault() {},
        deltaX: isHorizontal ? delta : 0,
        deltaY: isHorizontal ? 0 : delta,
      } as WheelEvent);

      return true;
    }

    return false;
  });

  // MouseDown drag for scroll
  useScrollDrag(inVirtual, componentRef, (offset) => {
    syncScrollTop((top) => top + offset);
  });

  // Native HTML5 drag (e.g. a draggable Tree node) toward the edge: the
  // `mousemove` path above is not fired during a native drag, and the native
  // drag-to-edge autoscroll is disabled by `overflow: hidden`, so drive it from
  // the drag events here instead.
  useDragEdgeScroll(inVirtual, componentRef, viewportHeight, itemHeight, (offset) => {
    syncScrollTop((top) => top + offset);
  });

  useLayoutEffect(() => {
    // Firefox only
    function onMozMousePixelScroll(e: WheelEvent) {
      // scrolling at top/bottom limit
      const scrollingUpAtTop = isScrollAtTop && e.detail < 0;
      const scrollingDownAtBottom = isScrollAtBottom && e.detail > 0;
      if (useVirtual && !scrollingUpAtTop && !scrollingDownAtBottom) {
        e.preventDefault();
      }
    }

    const componentEle = componentRef.current;
    componentEle.addEventListener('wheel', onRawWheel, { passive: false });
    componentEle.addEventListener('DOMMouseScroll', onFireFoxScroll as any, { passive: true });
    componentEle.addEventListener('MozMousePixelScroll', onMozMousePixelScroll, { passive: false });

    return () => {
      componentEle.removeEventListener('wheel', onRawWheel);
      componentEle.removeEventListener('DOMMouseScroll', onFireFoxScroll as any);
      componentEle.removeEventListener('MozMousePixelScroll', onMozMousePixelScroll as any);
    };
  }, [useVirtual, isScrollAtTop, isScrollAtBottom]);

  // Sync scroll left, including a reset when horizontal scrolling is removed.
  useLayoutEffect(() => {
    if (scrollWidth || offsetLeft) {
      const newOffsetLeft = keepInHorizontalRange(offsetLeft);
      setOffsetLeft(newOffsetLeft);
      triggerScroll({ x: newOffsetLeft });
    }
  }, [size.width, scrollWidth]);

  // ================================= Ref ==================================
  const delayHideScrollBar = () => {
    verticalScrollBarRef.current?.delayHidden();
    horizontalScrollBarRef.current?.delayHidden();
  };

  const getSize = useGetSize(mergedData, getKey, heights, itemHeight);

  const scrollTo = useScrollTo<T>(
    componentRef,
    mergedData,
    heights,
    itemHeight,
    getKey,
    getSize,
    () => collectHeight(true),
    syncScrollTop,
    delayHideScrollBar,
  );

  React.useImperativeHandle(ref, () => ({
    nativeElement: containerRef.current,
    getScrollInfo: getVirtualScrollInfo,
    scrollTo: (config) => {
      function isPosScroll(arg: any): arg is ScrollPos {
        return arg && typeof arg === 'object' && ('left' in arg || 'top' in arg);
      }

      if (isPosScroll(config)) {
        // Scroll X
        if (config.left !== undefined) {
          setOffsetLeft(keepInHorizontalRange(config.left));
        }

        // Scroll Y
        scrollTo(config.top);
      } else {
        scrollTo(config);
      }
    },
  }));

  // ================================ Effect ================================
  /** We need told outside that some list not rendered */
  useLayoutEffect(() => {
    if (onVisibleChange) {
      const renderList = mergedData.slice(start, end + 1);

      onVisibleChange(renderList, mergedData);
    }
  }, [start, end, mergedData]);

  // ================================ Extra =================================
  const extraContent = extraRender?.({
    start,
    end,
    virtual: inVirtual,
    offsetX: offsetLeft,
    scrollTop: offsetTop,
    offsetY: fillerOffset,
    rtl: isRTL,
    getSize,
  });

  // ================================ Render ================================
  const listChildren = useChildren(
    mergedData,
    start,
    end,
    scrollWidth,
    offsetLeft,
    setInstanceRef,
    children,
    sharedConfig,
  );

  const verticalScrollbarSize = getScrollbarSize(styles?.verticalScrollBar?.width);
  const horizontalScrollbarSize = getScrollbarSize(styles?.horizontalScrollBar?.height);
  const verticalScrollbarStyle = styles?.verticalScrollBar;
  const horizontalScrollbarStyle = styles?.horizontalScrollBar;
  const verticalScrollbarStyleInSlot =
    typeof verticalScrollbarStyle?.width === 'string' && verticalScrollbarStyle.width.includes('%')
      ? { ...verticalScrollbarStyle, width: '100%' }
      : verticalScrollbarStyle;
  const horizontalScrollbarStyleInSlot =
    typeof horizontalScrollbarStyle?.height === 'string' &&
    horizontalScrollbarStyle.height.includes('%')
      ? { ...horizontalScrollbarStyle, height: '100%' }
      : horizontalScrollbarStyle;
  const { hasVerticalScrollBar, hasHorizontalScrollBar } = getScrollbarVisibility({
    scrollWidth,
    scrollHeight,
    containerWidth: containerWidth ?? size.width,
    containerHeight: height ?? viewportHeight ?? 0,
    viewportWidth: size.width || containerWidth || 0,
    viewportHeight: viewportHeight || height || 0,
  });
  const shouldShowVerticalScrollBar =
    showScrollBar !== false && !!inVirtual && hasVerticalScrollBar;
  const shouldShowHorizontalScrollBar =
    showScrollBar !== false && !!inVirtual && hasHorizontalScrollBar;
  const hasScrollBar = shouldShowVerticalScrollBar || shouldShowHorizontalScrollBar;

  const rootHeightKey = fullHeight ? 'height' : 'maxHeight';
  // When the root can shrink under maxHeight, a percentage gutter also shrinks
  // its content track. Keep enough intrinsic height for the content to fit,
  // without overriding styles supplied by the caller.
  const maxRootHeight = style?.maxHeight ?? height;
  const intrinsicRootHeight =
    !fullHeight &&
    shouldShowHorizontalScrollBar &&
    typeof maxRootHeight === 'number' &&
    typeof scrollHeight === 'number' &&
    style?.height === undefined &&
    style?.minHeight === undefined
      ? getPercentageGutterMinHeight(horizontalScrollbarSize, scrollHeight)
      : undefined;
  const rootMinHeight =
    typeof maxRootHeight === 'number' && intrinsicRootHeight !== undefined
      ? Math.min(maxRootHeight, intrinsicRootHeight)
      : undefined;

  const rootGridStyle: React.CSSProperties = hasScrollBar
    ? {
        display: 'grid',
        gridTemplateColumns: shouldShowVerticalScrollBar
          ? `minmax(0, 1fr) ${toCssSize(verticalScrollbarSize)}`
          : 'minmax(0, 1fr)',
        gridTemplateRows: shouldShowHorizontalScrollBar
          ? `minmax(0, 1fr) ${toCssSize(horizontalScrollbarSize)}`
          : undefined,
        ...(shouldShowHorizontalScrollBar && height && style?.[rootHeightKey] === undefined
          ? { [rootHeightKey]: height }
          : {}),
        ...(rootMinHeight === undefined ? {} : { minHeight: rootMinHeight }),
      }
    : {};

  let componentStyle: React.CSSProperties = null;
  if (height) {
    // The grid track already excludes the horizontal scrollbar gutter. Size
    // the holder against that track so percentage gutters use the same basis.
    const holderHeight = shouldShowHorizontalScrollBar ? '100%' : height;
    componentStyle = { [fullHeight ? 'height' : 'maxHeight']: holderHeight, ...ScrollStyle };

    if (hasScrollBar) {
      componentStyle.minWidth = 0;
      componentStyle.minHeight = 0;
      componentStyle.gridColumn = 1;
      componentStyle.gridRow = 1;
    }

    if (useVirtual) {
      componentStyle.overflowY = 'hidden';

      if (scrollWidth) {
        componentStyle.overflowX = 'hidden';
      }

      if (scrollMoving) {
        componentStyle.pointerEvents = 'none';
      }
    }
  }

  const containerProps: React.HTMLAttributes<HTMLDivElement> = {};
  if (isRTL) {
    containerProps.dir = 'rtl';
  }

  return (
    <div
      ref={containerRef}
      style={{
        ...style,
        ...rootGridStyle,
        position: 'relative',
      }}
      className={mergedClassName}
      {...containerProps}
      {...restProps}
    >
      <ResizeObserver onResize={onHolderResize}>
        <Component
          className={`${prefixCls}-holder`}
          style={componentStyle}
          ref={componentRef}
          onScroll={onFallbackScroll}
          onMouseEnter={delayHideScrollBar}
        >
          <Filler
            prefixCls={prefixCls}
            height={scrollHeight}
            offsetX={offsetLeft}
            offsetY={fillerOffset}
            scrollWidth={scrollWidth}
            onInnerResize={collectHeight}
            ref={fillerInnerRef}
            innerProps={innerProps}
            rtl={isRTL}
            extra={extraContent}
          >
            {listChildren}
          </Filler>
        </Component>
      </ResizeObserver>

      {shouldShowVerticalScrollBar && (
        <div
          className={`${prefixCls}-scrollbar-slot ${prefixCls}-scrollbar-slot-vertical`}
          style={{
            position: 'relative',
            gridColumn: 2,
            gridRow: 1,
          }}
        >
          <ScrollBar
            ref={verticalScrollBarRef}
            prefixCls={prefixCls}
            scrollOffset={offsetTop}
            scrollRange={scrollHeight}
            rtl={isRTL}
            onScroll={onScrollBar}
            onStartMove={onScrollbarStartMove}
            onStopMove={onScrollbarStopMove}
            spinSize={verticalScrollBarSpinSize}
            containerSize={size.height}
            style={verticalScrollbarStyleInSlot}
            thumbStyle={styles?.verticalScrollBarThumb}
            showScrollBar={showScrollBar}
          />
        </div>
      )}

      {shouldShowHorizontalScrollBar && (
        <div
          className={`${prefixCls}-scrollbar-slot ${prefixCls}-scrollbar-slot-horizontal`}
          style={{
            position: 'relative',
            gridColumn: 1,
            gridRow: 2,
          }}
        >
          <ScrollBar
            ref={horizontalScrollBarRef}
            prefixCls={prefixCls}
            scrollOffset={offsetLeft}
            scrollRange={scrollWidth}
            rtl={isRTL}
            onScroll={onScrollBar}
            onStartMove={onScrollbarStartMove}
            onStopMove={onScrollbarStopMove}
            spinSize={horizontalScrollBarSpinSize}
            containerSize={size.width}
            horizontal
            style={horizontalScrollbarStyleInSlot}
            thumbStyle={styles?.horizontalScrollBarThumb}
            showScrollBar={showScrollBar}
          />
        </div>
      )}
    </div>
  );
}

const List = React.forwardRef<ListRef, ListProps<any>>(RawList);

List.displayName = 'List';

export default List as <Item = any>(
  props: ListProps<Item> & { ref?: React.Ref<ListRef> },
) => React.ReactElement;
