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

  it('work', async () => {
    const { container } = await genList({
      itemHeight: ITEM_HEIGHT,
      height: 100,
      data: genData(100),
      scrollWidth: 1000,
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-horizontal')).toBeTruthy();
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

  describe.each(['ltr', 'rtl'] as const)('horizontal scrollTo in %s', (direction) => {
    const sign = direction === 'rtl' ? -1 : 1;

    async function setup() {
      const ref = React.createRef<ListRef>();
      const onScroll = jest.fn();
      const onVirtualScroll = jest.fn();
      const { container } = await genList({
        itemHeight: ITEM_HEIGHT,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        direction,
        ref,
        onScroll,
        onVirtualScroll,
      });
      const holder = container.querySelector('.rc-virtual-list-holder')!;
      const wheel = (delta: number) => fireEvent.wheel(holder, { deltaX: sign * delta });
      return { ref, onScroll, onVirtualScroll, holder, wheel };
    }

    it('notifies again when wheeling back to the last reported position', async () => {
      const { ref, onVirtualScroll, wheel } = await setup();
      wheel(225);
      act(() => ref.current.scrollTo({ left: 610 }));
      expect(ref.current.getScrollInfo()).toEqual({ x: sign * 610, y: 0 });
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 225, y: 0 }]]);

      wheel(-385);
      expect(ref.current.getScrollInfo()).toEqual({ x: sign * 225, y: 0 });
      expect(onVirtualScroll).toHaveBeenCalledTimes(2);
      expect(onVirtualScroll).toHaveBeenLastCalledWith({ x: sign * 225, y: 0 });
    });

    it('notifies once when wheeling back to zero', async () => {
      const { ref, onVirtualScroll, wheel } = await setup();
      act(() => ref.current.scrollTo({ left: 410 }));
      expect(onVirtualScroll).not.toHaveBeenCalled();
      wheel(-410);
      wheel(-1);
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 0, y: 0 }]]);
    });

    it('deduplicates against the final clamped position in a batch', async () => {
      const { ref, onVirtualScroll, wheel } = await setup();
      act(() => {
        ref.current.scrollTo({ left: 410 });
        ref.current.scrollTo({ left: -1 });
      });
      wheel(-1);
      act(() => ref.current.scrollTo({ left: 1200 }));
      expect(ref.current.getScrollInfo().x).toBe(sign * 900);
      wheel(1);
      expect(onVirtualScroll).not.toHaveBeenCalled();
      wheel(-1);
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 899, y: 0 }]]);
    });

    it('keeps the position set inside onVirtualScroll', async () => {
      const { ref, onVirtualScroll, wheel } = await setup();
      onVirtualScroll.mockImplementationOnce(() => ref.current.scrollTo({ left: 610 }));
      wheel(225);
      expect(ref.current.getScrollInfo().x).toBe(sign * 610);
      wheel(-385);
      expect(onVirtualScroll.mock.calls).toEqual([
        [{ x: sign * 225, y: 0 }],
        [{ x: sign * 225, y: 0 }],
      ]);
    });

    it('keeps scrollTo silent through a nested scroll inside onScroll', async () => {
      const { ref, onScroll, onVirtualScroll, holder, wheel } = await setup();
      wheel(225);
      onScroll.mockImplementationOnce(() => {
        ref.current.scrollTo({ left: 610 });
        fireEvent.scroll(holder);
      });
      fireEvent.scroll(holder);
      expect(onScroll).toHaveBeenCalledTimes(2);
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 225, y: 0 }]]);

      wheel(-385);
      expect(onVirtualScroll).toHaveBeenCalledTimes(2);
      expect(onVirtualScroll).toHaveBeenLastCalledWith({ x: sign * 225, y: 0 });
    });

    it('uses the latest left for reads, scroll and wheel in the same batch', async () => {
      const { ref, onVirtualScroll, holder, wheel } = await setup();
      act(() => {
        ref.current.scrollTo({ left: 610 });
        fireEvent.scroll(holder);
        expect(ref.current.getScrollInfo().x).toBe(sign * 610);
        wheel(-385);
      });
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 225, y: 0 }]]);
      expect(ref.current.getScrollInfo().x).toBe(sign * 225);
    });

    it('reports a pending top once when both callbacks scroll horizontally', async () => {
      const { ref, onScroll, onVirtualScroll, holder, wheel } = await setup();
      act(() => ref.current.scrollTo({ top: 60 }));
      onScroll.mockImplementationOnce(() => ref.current.scrollTo({ left: 610 }));
      onVirtualScroll.mockImplementationOnce(() => ref.current.scrollTo({ left: 410 }));
      fireEvent.scroll(holder);
      fireEvent.scroll(holder);
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 610, y: 60 }]]);
      expect(ref.current.getScrollInfo()).toEqual({ x: sign * 410, y: 60 });

      wheel(200);
      expect(onVirtualScroll).toHaveBeenCalledTimes(2);
      expect(onVirtualScroll).toHaveBeenLastCalledWith({ x: sign * 610, y: 60 });
    });

    it('preserves a pending vertical notification', async () => {
      const { ref, onVirtualScroll, holder } = await setup();
      act(() => ref.current.scrollTo({ top: 60 }));
      act(() => ref.current.scrollTo({ left: 410 }));
      expect(onVirtualScroll).not.toHaveBeenCalled();
      fireEvent.scroll(holder);
      expect(onVirtualScroll.mock.calls).toEqual([[{ x: sign * 410, y: 60 }]]);
    });

    it('keeps a same-position scrollTo silent across resizes', async () => {
      const { ref, onVirtualScroll, holder, wheel } = await setup();
      async function resize(width: number) {
        holderWidth = width;
        await act(async () => {
          onLibResize([{ target: holder } as ResizeObserverEntry]);
          await Promise.resolve();
        });
      }

      wheel(900);
      await resize(200);
      expect(ref.current.getScrollInfo().x).toBe(sign * 800);
      expect(onVirtualScroll).toHaveBeenCalledTimes(2);
      expect(onVirtualScroll).toHaveBeenLastCalledWith({ x: sign * 800, y: 0 });
      act(() => ref.current.scrollTo({ left: 800 }));
      await resize(100);
      expect(onVirtualScroll).toHaveBeenCalledTimes(2);

      await resize(1100);
      expect(ref.current.getScrollInfo().x).toBe(sign * 0);
      expect(onVirtualScroll).toHaveBeenCalledTimes(3);
      expect(onVirtualScroll).toHaveBeenLastCalledWith({ x: sign * 0, y: 0 });
    });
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
