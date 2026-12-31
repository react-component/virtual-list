import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import { _rs as onLibResize } from '@rc-component/resize-observer/lib/utils/observerUtil';
import { spyElementPrototypes } from '@rc-component/util/lib/test/domHook';
import React from 'react';
import type { ListRef } from '../src';
import List, { type ListProps } from '../src';

const ITEM_HEIGHT = 20;

function genData(count: number) {
  return new Array(count).fill(null).map((_, index) => ({ id: String(index) }));
}

describe('List.scrollWidth', () => {
  let mockElement;
  let mockMouseEvent;
  let pageX: number;

  const holderHeight = 100;
  let holderWidth = 100;

  beforeAll(() => {
    mockElement = spyElementPrototypes(HTMLElement, {
      offsetHeight: {
        get() {
          if (this.classList.contains('rc-virtual-list-holder')) {
            return holderHeight;
          }
          return ITEM_HEIGHT;
        },
      },
      offsetWidth: {
        get() {
          return holderWidth;
        },
      },
      clientHeight: {
        get() {
          return holderHeight;
        },
      },
      getBoundingClientRect() {
        return {
          top: 0,
          bottom: holderHeight,
          left: 0,
          right: holderWidth,
          width: holderWidth,
          height: holderHeight,
        };
      },
    });

    mockMouseEvent = spyElementPrototypes(MouseEvent, {
      pageX: {
        get: () => pageX,
      },
    });
  });

  afterAll(() => {
    mockElement.mockRestore();
    mockMouseEvent.mockRestore();
  });

  beforeEach(() => {
    holderWidth = 100;
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  async function genList(props: Partial<ListProps<any>> & { ref?: any }) {
    const ret = render(
      <List component="ul" itemKey="id" {...(props as any)}>
        {({ id }) => <li>{id}</li>}
      </List>,
    );

    await act(async () => {
      onLibResize([
        {
          target: ret.container.querySelector('.rc-virtual-list-holder')!,
        } as ResizeObserverEntry,
      ]);

      await Promise.resolve();
    });

    return ret;
  }

  it.each(['ltr', 'rtl'] as const)(
    'handles horizontal touch at both edges in %s',
    async (direction) => {
      const ref = React.createRef<ListRef>();
      const { getByText } = await genList({
        ref,
        direction,
        data: genData(1),
        height: 100,
        itemHeight: ITEM_HEIGHT,
        scrollWidth: 1000,
      });
      const target = getByText('0');
      const sign = direction === 'rtl' ? -1 : 1;
      const swipe = (delta: number) => {
        fireEvent.touchStart(target, { touches: [{ pageX: 50, pageY: 50 }] });
        const defaultAllowed = fireEvent.touchMove(target, {
          touches: [{ pageX: 50 - delta, pageY: 50 }],
        });
        fireEvent.touchEnd(target);
        return defaultAllowed;
      };

      expect(swipe(-30 * sign)).toBe(true);
      expect(swipe(30 * sign)).toBe(false);
      expect(ref.current.getScrollInfo().x).toBe(30 * sign);

      act(() => ref.current.scrollTo({ left: 900 }));
      act(() => jest.advanceTimersByTime(100));
      expect(swipe(30 * sign)).toBe(true);
      expect(swipe(-30 * sign)).toBe(false);
      expect(ref.current.getScrollInfo().x).toBe(870 * sign);
    },
  );

  describe.each(['ltr', 'rtl'] as const)('touch past an edge in %s', (direction) => {
    const sign = direction === 'rtl' ? -1 : 1;

    afterEach(() => {
      document.documentElement.scrollLeft = 0;
    });

    // The finger pushes the list past the edge at `left`, so the browser takes over
    async function pushPastEdge(left: number, push: number) {
      const ref = React.createRef<ListRef>();
      const { container, getByText } = await genList({
        ref,
        direction,
        data: genData(100),
        height: 100,
        itemHeight: ITEM_HEIGHT,
        scrollWidth: 1000,
      });
      const target = getByText('0');
      act(() => ref.current.scrollTo({ left }));

      fireEvent.touchStart(target, { touches: [{ pageX: 50, pageY: 50 }] });
      fireEvent.touchMove(target, { touches: [{ pageX: 50 - push * sign, pageY: 50 }] });

      return {
        container,
        moveTo: (x: number, pageY: number) => {
          fireEvent.touchMove(target, {
            touches: [{ pageX: 50 + x * sign, pageY }],
            cancelable: false,
          });
          act(() => jest.advanceTimersByTime(10));
        },
        getOffset: () => {
          act(() => jest.advanceTimersByTime(100));
          const { x, y } = ref.current.getScrollInfo();
          return { x: x * sign, y };
        },
      };
    }

    it('stays at the end while the page or a box around the list follows the finger', async () => {
      const { container, moveTo, getOffset } = await pushPastEdge(900, 30);

      document.documentElement.scrollLeft = 30 * sign;
      moveTo(0, 50);
      moveTo(20, 50);
      container.scrollLeft = -20 * sign;
      moveTo(40, 50);
      // A resting finger trembles
      moveTo(41, 50);
      expect(getOffset()).toEqual({ x: 900, y: 0 });

      // It still scrolls down, and the next move sideways stops the momentum
      moveTo(41, 20);
      moveTo(60, 20);
      expect(getOffset()).toEqual({ x: 900, y: 30 });

      moveTo(80, 20);
      expect(getOffset().x).toBeLessThan(900);
    });

    it('follows a slow finger from the start when nothing around the list moves', async () => {
      const { moveTo, getOffset } = await pushPastEdge(0, -30);

      moveTo(27, 50);
      moveTo(24, 50);
      expect(getOffset().x).toBe(0);

      moveTo(21, 50);
      const { x } = getOffset();
      expect(x).toBeGreaterThan(0);

      // No longer at an edge
      document.documentElement.scrollLeft = 10 * sign;
      moveTo(31, 50);
      expect(getOffset().x).toBeLessThan(x);
    });
  });

  it.each(['ltr', 'rtl'] as const)(
    'keeps a gesture that starts sideways without scrollWidth in %s',
    async (direction) => {
      const ref = React.createRef<ListRef>();
      const { getByText } = await genList({
        ref,
        direction,
        data: genData(100),
        height: 100,
        itemHeight: ITEM_HEIGHT,
      });
      const target = getByText('0');

      fireEvent.touchStart(target, { touches: [{ pageX: 50, pageY: 50 }] });
      expect(fireEvent.touchMove(target, { touches: [{ pageX: 40, pageY: 50 }] })).toBe(false);
      act(() => jest.advanceTimersByTime(1000));
      expect(fireEvent.touchMove(target, { touches: [{ pageX: 40, pageY: 20 }] })).toBe(false);
      act(() => jest.advanceTimersByTime(100));
      fireEvent.touchEnd(target);

      expect(ref.current.getScrollInfo().y).toBeGreaterThan(0);
    },
  );

  it('uses the current direction after rerendering without remounting', async () => {
    const ref = React.createRef<ListRef>();
    const props = {
      ref,
      data: genData(1),
      height: 100,
      itemHeight: ITEM_HEIGHT,
      scrollWidth: 1000,
    };
    const { getByText, rerender } = await genList({ ...props, direction: 'rtl' });
    const target = getByText('0');
    rerender(
      <List component="ul" itemKey="id" {...props} direction="ltr">
        {({ id }) => <li>{id}</li>}
      </List>,
    );
    expect(getByText('0')).toBe(target);
    fireEvent.touchStart(target, { touches: [{ pageX: 50, pageY: 50 }] });
    fireEvent.touchMove(target, { touches: [{ pageX: 20, pageY: 50 }] });
    fireEvent.touchEnd(target);
    expect(ref.current.getScrollInfo().x).toBe(30);
  });

  it('keeps the offset at zero when the holder is wider than the content', async () => {
    const ref = React.createRef<ListRef>();
    await genList({ ref, data: genData(1), height: 100, itemHeight: ITEM_HEIGHT, scrollWidth: 80 });
    expect(ref.current.getScrollInfo().x).toBe(0);
    act(() => ref.current.scrollTo({ left: 30 }));
    expect(ref.current.getScrollInfo().x).toBe(0);
  });

  it('work', async () => {
    const { container } = await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-horizontal')).toBeTruthy();
  });

  it.each(['ltr', 'rtl'] as const)('reports the same x after resizing in %s', async (direction) => {
    const ref = React.createRef<ListRef>();
    const onVirtualScroll = jest.fn();
    const { container } = await genList({
      ref,
      direction,
      onVirtualScroll,
      data: genData(1),
      height: 100,
      itemHeight: 20,
      scrollWidth: 1000,
    });
    act(() => ref.current.scrollTo({ left: 900 }));
    holderWidth = 400;
    await act(async () => {
      onLibResize([
        { target: container.querySelector('.rc-virtual-list-holder')! } as ResizeObserverEntry,
      ]);
      await Promise.resolve();
    });
    expect(ref.current.getScrollInfo().x).toBe(direction === 'rtl' ? -600 : 600);
    expect(onVirtualScroll).toHaveBeenLastCalledWith(ref.current.getScrollInfo());
  });

  describe('trigger offset', () => {
    it('click horizontal track to scroll', async () => {
      const listRef = React.createRef<ListRef>();

      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        ref: listRef,
      });

      pageX = 30;
      fireEvent.mouseDown(container.querySelector('.rc-virtual-list-scrollbar-horizontal')!);

      expect(listRef.current.getScrollInfo()).toEqual({ x: 225, y: 0 });
    });

    it('click horizontal track to scroll in rtl', async () => {
      const listRef = React.createRef<ListRef>();

      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        direction: 'rtl',
        ref: listRef,
      });

      pageX = 30;
      fireEvent.mouseDown(container.querySelector('.rc-virtual-list-scrollbar-horizontal')!);

      expect(listRef.current.getScrollInfo()).toEqual({ x: -675, y: 0 });
    });

    it('drag scrollbar', async () => {
      const onVirtualScroll = jest.fn();
      const listRef = React.createRef<ListRef>();

      const props = {
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        onVirtualScroll,
        ref: listRef,
      };

      const { container, rerender } = await genList(props);

      await act(async () => {
        onLibResize([
          {
            target: container.querySelector('.rc-virtual-list-holder')!,
          } as ResizeObserverEntry,
        ]);

        await Promise.resolve();
      });

      // Drag
      const thumb = container.querySelector(
        '.rc-virtual-list-scrollbar-horizontal .rc-virtual-list-scrollbar-thumb',
      )!;

      pageX = 10;
      fireEvent.mouseDown(thumb);

      pageX = 100000;
      fireEvent.mouseMove(window);

      act(() => {
        jest.runAllTimers();
      });

      fireEvent.mouseUp(window);

      expect(thumb).toHaveStyle({
        left: '80px',
        width: '20px',
      });

      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 900, y: 0 });
      expect(listRef.current.getScrollInfo()).toEqual({ x: 900, y: 0 });

      act(() => {
        rerender(
          <List component="ul" itemKey="id" {...props} scrollWidth={600}>
            {({ id }) => <li>{id}</li>}
          </List>,
        );
      });
      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 500, y: 0 });
      expect(listRef.current.getScrollInfo()).toEqual({ x: 500, y: 0 });
    });

    it('wheel', async () => {
      const onVirtualScroll = jest.fn();

      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        onVirtualScroll,
      });

      // Wheel
      fireEvent.wheel(container.querySelector('.rc-virtual-list-holder')!, {
        deltaX: 123,
      });
      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 123, y: 0 });
    });

    it('trigger event when less count', async () => {
      const onVirtualScroll = jest.fn();

      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(1),
        scrollWidth: 1000,
        onVirtualScroll,
      });

      // Wheel
      fireEvent.wheel(container.querySelector('.rc-virtual-list-holder')!, {
        deltaX: 123,
      });
      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 123, y: 0 });
    });

    it('shift wheel', async () => {
      const onVirtualScroll = jest.fn();

      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        onVirtualScroll,
      });

      // Wheel
      fireEvent.wheel(container.querySelector('.rc-virtual-list-holder')!, {
        deltaY: 123,
        shiftKey: true,
      });
      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 123, y: 0 });
    });
  });

  it('ref scrollTo', async () => {
    const listRef = React.createRef<ListRef>();

    await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
      ref: listRef,
    });

    act(() => {
      listRef.current.scrollTo({ left: 135 });
    });
    expect(listRef.current.getScrollInfo()).toEqual({ x: 135, y: 0 });

    act(() => {
      listRef.current.scrollTo({ left: -99 });
    });
    expect(listRef.current.getScrollInfo()).toEqual({ x: 0, y: 0 });
  });

  it('support extraRender', async () => {
    const { container } = await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
      extraRender: ({ getSize }) => {
        const size = getSize('1', '3');
        return (
          <div className="bamboo">
            {size.top}/{size.bottom}
          </div>
        );
      },
    });

    expect(container.querySelector('.rc-virtual-list-holder-inner .bamboo')).toBeTruthy();
    expect(container.querySelector('.bamboo').textContent).toEqual(
      `${ITEM_HEIGHT}/${4 * ITEM_HEIGHT}`,
    );
  });

  it.each([undefined, 0])(
    'reset the horizontal offset when scrollWidth becomes %s',
    async (width) => {
      const listRef = React.createRef<ListRef>();
      const onVirtualScroll = jest.fn();
      const props = {
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        ref: listRef,
        onVirtualScroll,
      };
      const { container, rerender } = await genList({ ...props, scrollWidth: 1000 });

      fireEvent.wheel(container.querySelector('.rc-virtual-list-holder')!, { deltaX: 123 });
      expect(listRef.current.getScrollInfo().x).toBe(123);
      onVirtualScroll.mockClear();

      rerender(
        <List component="ul" itemKey="id" {...props} scrollWidth={width}>
          {({ id }) => <li>{id}</li>}
        </List>,
      );

      expect(container.querySelector('.rc-virtual-list-holder-inner')).toHaveStyle({
        marginLeft: '0px',
      });
      expect(listRef.current.getScrollInfo().x).toBe(0);
      expect(onVirtualScroll).toHaveBeenCalledTimes(1);
      expect(onVirtualScroll).toHaveBeenCalledWith({ x: 0, y: 0 });
    },
  );

  it('resize should back of scrollLeft', async () => {
    const { container } = await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
    });

    // Wheel
    fireEvent.wheel(container.querySelector('.rc-virtual-list-holder')!, {
      deltaX: 9999999,
    });

    holderWidth = 200;

    await act(async () => {
      onLibResize([
        {
          target: container.querySelector('.rc-virtual-list-holder')!,
        } as ResizeObserverEntry,
      ]);

      await Promise.resolve();
    });

    expect(container.querySelector('.rc-virtual-list-holder-inner')).toHaveStyle({
      marginLeft: '-800px',
    });
  });

  it('touch horizontal', async () => {
    const { container } = await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
    });

    fireEvent.touchStart(container.querySelector('.rc-virtual-list-holder')!, {
      touches: [{ pageX: 100, pageY: 0 }],
    });

    fireEvent.touchMove(container.querySelector('.rc-virtual-list-holder')!, {
      touches: [{ pageX: 0, pageY: 0 }],
    });

    fireEvent.touchEnd(container.querySelector('.rc-virtual-list-holder')!, {
      touches: [{ pageX: 0, pageY: 0 }],
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(container.querySelector('.rc-virtual-list-holder-inner')).toHaveStyle({
      marginLeft: '-900px',
    });
  });
});
