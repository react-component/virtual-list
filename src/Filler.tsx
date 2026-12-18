import * as React from 'react';
import ResizeObserver from '@rc-component/resize-observer';
import { clsx } from 'clsx';

export type InnerProps = Pick<React.HTMLAttributes<HTMLDivElement>, 'role' | 'id'>;

interface FillerProps {
  prefixCls?: string;
  /** Virtual filler height. Should be `count * itemMinHeight` */
  height: number;
  /** Set offset of visible items. Should be the top of start item position */
  offsetY?: number;
  offsetX?: number;

  scrollWidth?: number;

  children: React.ReactNode;

  onInnerResize?: () => void;

  innerProps?: InnerProps;

  rtl: boolean;

  extra?: React.ReactNode;

  /**
   * Native dual-axis scroll: outer filler provides real size for the scrollport;
   * horizontal offset uses container scrollLeft instead of marginLeft.
   */
  nativeScroll?: boolean;
}

/**
 * Fill component to provided the scroll content real height.
 */
const Filler = React.forwardRef(
  (
    {
      height,
      offsetY,
      offsetX,
      children,
      prefixCls,
      onInnerResize,
      innerProps,
      rtl,
      extra,
      scrollWidth,
      nativeScroll,
    }: FillerProps,
    ref: React.Ref<HTMLDivElement>,
  ) => {
    let outerStyle: React.CSSProperties = {};

    let innerStyle: React.CSSProperties = {
      display: 'flex',
      flexDirection: 'column',
    };

    if (offsetY !== undefined) {
      // Not set `width` since this will break `sticky: right` (simulated x-scroll)
      outerStyle = {
        height,
        position: 'relative',
        overflow: 'hidden',
      };

      if (nativeScroll && scrollWidth) {
        outerStyle.width = scrollWidth;
        outerStyle.overflow = 'visible';
      }

      innerStyle = {
        ...innerStyle,
        transform: `translateY(${offsetY}px)`,
        position: 'absolute',
        left: 0,
        top: 0,
      };

      if (nativeScroll) {
        if (scrollWidth) {
          innerStyle.width = scrollWidth;
        } else {
          innerStyle.right = 0;
        }
      } else {
        // Legacy path: simulate horizontal offset with margin
        innerStyle[rtl ? 'marginRight' : 'marginLeft'] = -offsetX || 0;
        innerStyle.right = 0;
      }
    }

    return (
      <div style={outerStyle}>
        <ResizeObserver
          onResize={({ offsetHeight }) => {
            if (offsetHeight && onInnerResize) {
              onInnerResize();
            }
          }}
        >
          <div
            style={innerStyle}
            className={clsx({ [`${prefixCls}-holder-inner`]: prefixCls })}
            ref={ref}
            {...innerProps}
          >
            {children}
            {extra}
          </div>
        </ResizeObserver>
      </div>
    );
  },
);

Filler.displayName = 'Filler';

export default Filler;
