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

    it.each([{ deltaX: 30 }, { deltaY: 30, shiftKey: true }])(
      'only scrolls one nested list per wheel event %p',
      (event) => {
        const outer = React.createRef<ListRef>();
        const inner = React.createRef<ListRef>();
        const props = {
          data: genData(1),
          itemKey: 'id',
          itemHeight: ITEM_HEIGHT,
          height: 100,
          scrollWidth: 1000,
        };
        const { getByText } = render(
          <List {...props} ref={outer}>
            {() => (
              <div>
                <List {...props} ref={inner}>
                  {() => <div>Nested item</div>}
                </List>
              </div>
            )}
          </List>,
        );

        fireEvent.wheel(getByText('Nested item'), event);
        expect(inner.current.getScrollInfo().x).toBe(30);
        expect(outer.current.getScrollInfo().x).toBe(0);

        // At the inner edge the parent can take over.
        act(() => inner.current.scrollTo({ left: 1000 }));
        fireEvent.wheel(getByText('Nested item'), event);
        expect(outer.current.getScrollInfo().x).toBe(30);
      },
    );

    it('keeps the parent still when a pending scrollTo moves the nested list off its edge', () => {
      const outer = React.createRef<ListRef>();
      const inner = React.createRef<ListRef>();
      const props = {
        data: genData(1),
        itemKey: 'id',
        itemHeight: ITEM_HEIGHT,
        height: 100,
        scrollWidth: 1000,
      };
      const { getByText } = render(
        <List {...props} ref={outer}>
          {() => (
            <div>
              <List {...props} ref={inner}>
                {() => <div>Nested item</div>}
              </List>
            </div>
          )}
        </List>,
      );
      act(() => inner.current.scrollTo({ left: 1000 }));

      act(() => {
        React.startTransition(() => inner.current.scrollTo({ left: 500 }));
        fireEvent.wheel(getByText('Nested item'), { deltaX: 30 });
      });
      expect(inner.current.getScrollInfo().x).toBe(530);
      expect(outer.current.getScrollInfo().x).toBe(0);
    });

    it.each([
      { direction: 'ltr', left: 0, scrollWidth: 100, delta: 30, innerLeft: 0, parentLeft: 30 },
      { direction: 'ltr', left: 390, scrollWidth: 500, delta: 30, innerLeft: 400, parentLeft: 0 },
      { direction: 'ltr', left: 900, scrollWidth: 500, delta: 30, innerLeft: 400, parentLeft: 30 },
      { direction: 'rtl', left: 900, scrollWidth: 500, delta: 30, innerLeft: 400, parentLeft: 30 },
      { direction: 'ltr', left: 900, scrollWidth: 500, delta: -30, innerLeft: 370, parentLeft: 0 },
      { direction: 'rtl', left: 900, scrollWidth: 500, delta: -30, innerLeft: 370, parentLeft: 0 },
      { direction: 'ltr', left: 900, scrollWidth: 2000, delta: 30, innerLeft: 930, parentLeft: 0 },
    ] as const)(
      'moves the nested $direction list from $left to $innerLeft and the parent to $parentLeft when scrollWidth becomes $scrollWidth',
      async ({ direction, left, scrollWidth, delta, innerLeft, parentLeft }) => {
        const sign = direction === 'rtl' ? -1 : 1;
        const outer = React.createRef<ListRef>();
        const inner = React.createRef<ListRef>();
        const props = {
          data: genData(1),
          itemKey: 'id',
          itemHeight: ITEM_HEIGHT,
          height: 100,
          direction,
        };
        const Demo = () => {
          const [width, setWidth] = React.useState(1000);
          return (
            <List {...props} scrollWidth={1000} ref={outer}>
              {() => (
                <div>
                  <button onClick={() => setWidth(scrollWidth)}>Resize</button>
                  <List {...props} scrollWidth={width} ref={inner}>
                    {() => <div>Nested item</div>}
                  </List>
                </div>
              )}
            </List>
          );
        };
        const { container, getByText } = render(<Demo />);
        await act(async () => {
          container.querySelectorAll('.rc-virtual-list-holder').forEach((target) => {
            onLibResize([{ target } as ResizeObserverEntry]);
          });
          await Promise.resolve();
        });
        act(() => {
          inner.current.scrollTo({ left });
        });

        act(() => {
          fireEvent.click(getByText('Resize'));
          fireEvent.wheel(getByText('Nested item'), { deltaX: sign * delta });
        });
        expect(inner.current.getScrollInfo().x).toBe(sign * innerLeft);
        expect(outer.current.getScrollInfo().x).toBe(sign * parentLeft);
      },
    );

    it.each([
      { direction: 'ltr', left: 100, scrollWidth: undefined, deltaX: -30, parentDelta: -30 },
      { direction: 'rtl', left: 100, scrollWidth: undefined, deltaX: 30, parentDelta: 30 },
    ] as const)(
      'scrolls the $direction parent by $parentDelta when the scrollWidth of the nested list at $left becomes $scrollWidth',
      ({ direction, left, scrollWidth, deltaX, parentDelta }) => {
        const outer = React.createRef<ListRef>();
        const inner = React.createRef<ListRef>();
        const props = {
          data: genData(1),
          itemKey: 'id',
          itemHeight: ITEM_HEIGHT,
          height: 100,
          direction,
        };
        const Demo = () => {
          const [width, setWidth] = React.useState<number>(1000);
          return (
            <List {...props} scrollWidth={1000} ref={outer}>
              {() => (
                <div>
                  <button onClick={() => setWidth(scrollWidth)}>Change</button>
                  <List {...props} scrollWidth={width} ref={inner}>
                    {() => <div>Nested item</div>}
                  </List>
                </div>
              )}
            </List>
          );
        };
        const { getByText } = render(<Demo />);
        act(() => {
          outer.current.scrollTo({ left: 400 });
          inner.current.scrollTo({ left });
        });
        const { x } = outer.current.getScrollInfo();

        act(() => {
          fireEvent.click(getByText('Change'));
          fireEvent.wheel(getByText('Nested item'), { deltaX });
        });
        expect(outer.current.getScrollInfo().x).toBe(x + parentDelta);
      },
    );

    it('takes the step from where an effect scrolls the nested list when scrollWidth changes', () => {
      const outer = React.createRef<ListRef>();
      const inner = React.createRef<ListRef>();
      const props = { data: genData(1), itemKey: 'id', itemHeight: ITEM_HEIGHT, height: 100 };
      const Demo = () => {
        const [width, setWidth] = React.useState(1000);
        React.useEffect(() => {
          inner.current.scrollTo({ left: 200 });
        }, [width]);
        return (
          <List {...props} scrollWidth={1000} ref={outer}>
            {() => (
              <div>
                <button onClick={() => setWidth(500)}>Resize</button>
                <List {...props} scrollWidth={width} ref={inner}>
                  {() => <div>Nested item</div>}
                </List>
              </div>
            )}
          </List>
        );
      };
      const { getByText } = render(<Demo />);
      act(() => {
        outer.current.scrollTo({ left: 400 });
        inner.current.scrollTo({ left: 900 });
      });

      act(() => {
        fireEvent.click(getByText('Resize'));
        fireEvent.wheel(getByText('Nested item'), { deltaX: -30 });
      });
      expect(inner.current.getScrollInfo().x).toBe(170);
      expect(outer.current.getScrollInfo().x).toBe(400);
    });

    it('scrolls the parent sideways over a nested list without scrollWidth', () => {
      const outer = React.createRef<ListRef>();
      const inner = React.createRef<ListRef>();
      const props = { itemKey: 'id', height: 100, itemHeight: ITEM_HEIGHT };
      const { getByText } = render(
        <List {...props} data={genData(1)} scrollWidth={1000} ref={outer}>
          {() => (
            <div>
              <List {...props} data={genData(100)} ref={inner}>
                {({ id }) => <div>Nested {id}</div>}
              </List>
            </div>
          )}
        </List>,
      );

      fireEvent.wheel(getByText('Nested 0'), { deltaX: 30 });
      expect(outer.current.getScrollInfo().x).toBe(30);

      // Each list follows its own axis when the next event is diagonal
      fireEvent.wheel(getByText('Nested 0'), { deltaX: 10, deltaY: 30 });
      act(() => jest.advanceTimersByTime(100));
      expect(outer.current.getScrollInfo().x).toBe(40);
      expect(inner.current.getScrollInfo().y).toBe(30);
    });

    it('reports the position when a wheel event reaches the edge after scrollTo', async () => {
      const ref = React.createRef<ListRef>();
      const onVirtualScroll = jest.fn();
      const { getByText } = await genList({
        ref,
        data: genData(1),
        height: 100,
        itemHeight: ITEM_HEIGHT,
        scrollWidth: 1000,
        onVirtualScroll,
      });
      act(() => ref.current.scrollTo({ left: 1000 }));
      fireEvent.wheel(getByText('0'), { deltaX: 30 });
      expect(onVirtualScroll).toHaveBeenLastCalledWith(ref.current.getScrollInfo());
      expect(ref.current.getScrollInfo().x).toBeGreaterThan(0);
    });

    it('keeps a queued horizontal scroll before a synchronous wheel event', async () => {
      const ref = React.createRef<ListRef>();
      const { getByText } = await genList({
        ref,
        data: genData(1),
        height: 100,
        itemHeight: ITEM_HEIGHT,
        scrollWidth: 1000,
      });
      act(() => {
        ref.current.scrollTo({ left: 500 });
        fireEvent.wheel(getByText('0'), { deltaX: 30 });
      });
      expect(ref.current.getScrollInfo().x).toBe(530);
    });

    it('keeps the horizontal axis when a diagonal wheel reaches the parent', () => {
      const outer = React.createRef<ListRef>();
      const inner = React.createRef<ListRef>();
      const props = { itemKey: 'id', height: 100, itemHeight: ITEM_HEIGHT, scrollWidth: 1000 };
      const { getByText } = render(
        <List {...props} data={genData(100)} ref={outer}>
          {({ id }) => (
            <div>
              {id === '0' && (
                <List {...props} data={genData(1)} ref={inner}>
                  {() => <div>Nested item</div>}
                </List>
              )}
            </div>
          )}
        </List>,
      );
      const target = getByText('Nested item');
      fireEvent.wheel(target, { deltaX: 1000 });
      fireEvent.wheel(target, { deltaX: 10, deltaY: 30 });
      act(() => jest.advanceTimersByTime(100));
      expect(outer.current.getScrollInfo()).toEqual({ x: 10, y: 0 });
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
