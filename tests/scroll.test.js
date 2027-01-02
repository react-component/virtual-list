import '@testing-library/jest-dom';
import { act, createEvent, fireEvent, render } from '@testing-library/react';
import { _rs as onLibResize } from '@rc-component/resize-observer/lib/utils/observerUtil';
import { resetWarned } from '@rc-component/util/lib/warning';
import React from 'react';
import List from '../src';
import { spyElementPrototypes } from './utils/domHook';

function genData(count) {
  return new Array(count).fill(null).map((_, index) => ({ id: String(index) }));
}

function genNode(props) {
  const mergedProps = {
    component: 'ul',
    itemKey: 'id',
    children: ({ id }) => <li>{id}</li>,
    ...props,
  };

  return <List {...mergedProps} />;
}

function getHolder(container) {
  return container.querySelector('.rc-virtual-list-holder');
}

function getScrollOffset(container) {
  return Number(container.querySelector('[data-dev-offset]')?.getAttribute('data-dev-offset'));
}

// Mock ScrollBar
jest.mock('../src/ScrollBar', () => {
  const OriScrollBar = jest.requireActual('../src/ScrollBar').default;
  const React = jest.requireActual('react');
  return React.forwardRef((props, ref) => {
    const { scrollOffset } = props;

    return (
      <div data-dev-offset={scrollOffset}>
        <OriScrollBar {...props} ref={ref} />
      </div>
    );
  });
});

describe('List.Scroll', () => {
  let mockElement;
  let boundingRect = {
    top: 0,
    bottom: 0,
    width: 100,
    height: 100,
  };

  beforeAll(() => {
    mockElement = spyElementPrototypes(HTMLElement, {
      offsetHeight: {
        get() {
          const height = this.getAttribute('data-height');
          return Number(height || 20);
        },
      },
      clientHeight: {
        get() {
          const height = this.getAttribute('data-height');
          return Number(height || 100);
        },
      },
      getBoundingClientRect: () => boundingRect,
      offsetParent: {
        get: () => document.body,
      },
    });
  });

  afterAll(() => {
    mockElement.mockRestore();
  });

  beforeEach(() => {
    boundingRect = {
      top: 0,
      bottom: 0,
      width: 100,
      height: 100,
    };
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function genList(props) {
    return render(genNode(props));
  }

  it('scrollTo null will show the scrollbar', () => {
    jest.useFakeTimers();
    const listRef = React.createRef();
    const { container } = genList({
      itemHeight: 20,
      height: 100,
      data: genData(100),
      ref: listRef,
    });
    act(() => {
      jest.runAllTimers();
      listRef.current.scrollTo(null);
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-thumb').style.display).not.toEqual(
      'none',
    );
    jest.useRealTimers();
  });

  describe('scrollTo number', () => {
    it('value scroll', () => {
      const listRef = React.createRef();
      const { container, unmount } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(100),
        ref: listRef,
      });
      act(() => {
        listRef.current.scrollTo(903);
        jest.runAllTimers();
      });
      expect(container.querySelector('ul').scrollTop).toEqual(903);

      unmount();
    });

    it('passes current scrollTop to extraRender', () => {
      const listRef = React.createRef();
      const extraRender = jest.fn(() => null);
      const { unmount } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(100),
        ref: listRef,
        extraRender,
      });

      act(() => {
        listRef.current.scrollTo(80);
        jest.runAllTimers();
      });

      expect(extraRender).toHaveBeenLastCalledWith(
        expect.objectContaining({
          scrollTop: 80,
        }),
      );

      unmount();
    });
  });

  describe('scroll to object', () => {
    function presetList() {
      const ref = React.createRef();

      const result = genList({ itemHeight: 20, height: 100, data: genData(100), ref });

      return {
        ...result,
        ref,
        scrollTo: (...args) => {
          act(() => {
            ref.current.scrollTo(...args);
            jest.runAllTimers();
          });
        },
      };
    }

    describe('index scroll', () => {
      it('work in range', () => {
        const { scrollTo, container } = presetList();

        scrollTo({ index: 30, align: 'top' });

        expect(container.querySelector('ul').scrollTop).toEqual(600);
      });

      it('out of range should not crash', () => {
        expect(() => {
          const { scrollTo } = presetList();
          scrollTo({ index: 99999999999, align: 'top' });
        }).not.toThrow();
      });
    });

    it('scroll top should not out of range', () => {
      const { scrollTo, container } = presetList();
      scrollTo({ index: 0, align: 'bottom' });
      jest.runAllTimers();
      expect(container.querySelector('ul').scrollTop).toEqual(0);
    });

    it('key scroll', () => {
      const { scrollTo, container } = presetList();
      scrollTo({ key: '30', align: 'bottom' });
      expect(container.querySelector('ul').scrollTop).toEqual(520);
    });

    it.each([{ index: 30 }, { key: '30' }])(
      'discards a scroll request when the holder ref detaches (%o)',
      (target) => {
        const ref = React.createRef();
        const forward = jest.fn(() => true);
        const Holder = React.forwardRef((props, holderRef) => (
          <ul {...props} ref={forward() ? holderRef : null} />
        ));
        const props = { component: Holder, itemHeight: 20, height: 100, data: genData(100), ref };
        const { container, rerender } = genList(props);

        // Detach for one render so an unbounded retry cannot hang the test.
        forward.mockReturnValueOnce(false);
        act(() => {
          ref.current.scrollTo({ ...target, align: 'top' });
        });

        rerender(genNode(props));
        expect(getHolder(container).scrollTop).toBe(0);

        act(() => {
          ref.current.scrollTo({ index: 10, align: 'top' });
        });
        expect(getHolder(container).scrollTop).toBe(200);
      },
    );

    it('retries key scroll when data changes after layout', () => {
      const ref = React.createRef();

      function Demo() {
        const [data, setData] = React.useState(genData(1));
        const [update, setUpdate] = React.useState(false);

        React.useLayoutEffect(() => {
          if (update) {
            setData(genData(100));
          }
        }, [update]);

        return (
          <>
            <button
              onClick={() => {
                setUpdate(true);
                ref.current.scrollTo({ key: '30', align: 'top' });
              }}
            />
            {genNode({ itemHeight: 20, height: 100, data, ref })}
          </>
        );
      }

      const { container } = render(<Demo />);
      fireEvent.click(container.querySelector('button'));

      expect(container.querySelector('ul').scrollTop).toEqual(600);
    });

    it('supports function offset with getSize info', () => {
      const { scrollTo, container } = presetList();
      const offset = jest.fn(({ getSize }) => getSize('2').bottom);

      scrollTo({ key: '30', align: 'top', offset });

      expect(offset).toHaveBeenCalledWith({
        getSize: expect.any(Function),
        align: 'top',
      });
      expect(offset).toHaveBeenCalledTimes(2);
      expect(container.querySelector('ul').scrollTop).toEqual(540);
    });

    it('auto align exposes resolved direction to offset callback', () => {
      const { scrollTo, container } = presetList();

      // Target below viewport → auto pins to bottom
      scrollTo(0);
      const belowAligns = [];
      scrollTo({
        index: 30,
        offset: ({ align }) => {
          belowAligns.push(align);
          return 0;
        },
      });
      expect(belowAligns[0]).toBe('auto');
      expect(belowAligns).toContain('bottom');
      expect(container.querySelector('ul').scrollTop).toEqual(520);

      // Target above viewport → auto pins to top
      scrollTo(800);
      const aboveAligns = [];
      scrollTo({
        index: 30,
        offset: ({ align }) => {
          aboveAligns.push(align);
          return 0;
        },
      });
      expect(aboveAligns[0]).toBe('auto');
      expect(aboveAligns).toContain('top');
      expect(container.querySelector('ul').scrollTop).toEqual(600);
    });

    it('auto align scrolls when the target is inside the offset area', () => {
      const { scrollTo, container } = presetList();
      const ul = container.querySelector('ul');
      const offset = ({ align }) => (align === 'top' ? 30 : 0);

      // Row 30 starts at 600, 10px below the viewport top, so 20px of it is covered
      scrollTo(590);
      scrollTo({ index: 30, offset });
      expect(ul.scrollTop).toEqual(570);

      // Already clear of the covered area
      scrollTo(560);
      scrollTo({ index: 30, offset });
      expect(ul.scrollTop).toEqual(560);
    });

    it('auto align keeps the bottom offset for a visible target', () => {
      const { scrollTo, container } = presetList();
      const ul = container.querySelector('ul');

      // Row 30 ends at 620, right at the viewport bottom
      scrollTo(520);
      scrollTo({ index: 30, offset: 10 });
      expect(ul.scrollTop).toEqual(530);
    });

    it('auto align is stable when the target does not fit with its offsets', () => {
      const { scrollTo, container } = presetList();
      const ul = container.querySelector('ul');

      // 45 + 20 + 45 is more than the 100px viewport, so both edges can't be clear at once
      [590, 0].forEach((from) => {
        scrollTo(from);

        for (let i = 0; i < 3; i += 1) {
          scrollTo({ index: 30, offset: 45 });
          expect(ul.scrollTop).toEqual(555);
        }
      });
    });

    describe('auto align with a row taller than the viewport', () => {
      function presetTallRow() {
        const listRef = React.createRef();
        const { container } = genList({
          itemHeight: 20,
          height: 100,
          data: genData(100),
          ref: listRef,
          children: ({ id }) => <li data-height={id === '30' ? 120 : 20}>{id}</li>,
        });

        return {
          ul: container.querySelector('ul'),
          scrollTo: (arg) => {
            act(() => {
              listRef.current.scrollTo(arg);
              jest.runAllTimers();
            });
          },
        };
      }

      it('keeps a measured row at the top', () => {
        const { ul, scrollTo } = presetTallRow();

        // Render row 30 first so that it is measured: it takes 600 to 720
        scrollTo(550);
        for (let i = 0; i < 3; i += 1) {
          scrollTo({ index: 30 });
          expect(ul.scrollTop).toEqual(600);
        }
      });

      it('settles at the top when the row is measured during the scroll', () => {
        const { ul, scrollTo } = presetTallRow();

        // By its estimated 20px the row fits, so the first direction is bottom
        for (let i = 0; i < 3; i += 1) {
          scrollTo({ index: 30 });
          expect(ul.scrollTop).toEqual(600);
        }
      });

      it('uses the top offset when the row is measured during the scroll', () => {
        const { ul, scrollTo } = presetTallRow();

        scrollTo({ index: 30, offset: ({ align }) => (align === 'top' ? 30 : 10) });
        expect(ul.scrollTop).toEqual(570);
      });

      it('still goes to the bottom when asked to', () => {
        const { ul, scrollTo } = presetTallRow();

        scrollTo({ index: 30, align: 'bottom' });
        expect(ul.scrollTop).toEqual(620);
      });
    });

    it('fallbacks invalid function offset to zero', () => {
      const { scrollTo, container } = presetList();
      const offset = jest.fn(() => NaN);

      scrollTo({ key: '30', align: 'top', offset });

      expect(container.querySelector('ul').scrollTop).toEqual(600);
    });

    it('smart', () => {
      const { scrollTo, container } = presetList();
      scrollTo(0);
      scrollTo({ index: 30 });
      expect(container.querySelector('ul').scrollTop).toEqual(520);

      scrollTo(800);
      scrollTo({ index: 30 });
      expect(container.querySelector('ul').scrollTop).toEqual(600);
    });

    it('exceed should not warning', () => {
      resetWarned();
      const errSpy = jest.spyOn(console, 'error');

      const { scrollTo } = presetList();
      scrollTo({ index: 9999999999, align: 'top' });

      errSpy.mock.calls.forEach((msgs) => {
        expect(msgs[0]).not.toContain('max limitation');
      });

      errSpy.mockRestore();
    });
  });

  it('inject wheel', () => {
    const preventDefault = jest.fn();
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
    const ulElement = container.querySelector('ul');

    act(() => {
      const wheelEvent = new Event('wheel');
      wheelEvent.deltaY = 3;
      wheelEvent.preventDefault = preventDefault;
      ulElement.dispatchEvent(wheelEvent);

      jest.runAllTimers();
    });

    expect(preventDefault).toHaveBeenCalled();
  });

  it.each([
    ['auto', 0, 10, true],
    ['scroll', 100, -10, true],
    ['auto', 100, 10, false],
    ['auto', 0, -10, false],
    ['hidden', 0, 10, false],
    ['auto', 0, 10, true, { writingMode: 'vertical-rl', flexDirection: 'column-reverse' }],
    ['auto', 0, -10, false, { writingMode: 'vertical-rl', flexDirection: 'column-reverse' }],
    ['auto', 0, -10, true, { writingMode: 'vertical-lr', flexDirection: 'row-reverse' }],
    [
      'auto',
      0,
      10,
      true,
      { writingMode: 'vertical-lr', flexDirection: 'row-reverse', direction: 'rtl' },
    ],
    ['auto', 0, 10, false, { flexDirection: 'column-reverse' }],
    ['auto', 0, -10, true, { flexDirection: 'column-reverse' }],
    ['auto', -50, 10, true, { flexDirection: 'column-reverse' }],
    ['auto', -100, -10, false, { flexDirection: 'column-reverse' }],
  ])('overflow %s at %i, wheel %i', async (overflowY, top, deltaY, native, style = {}) => {
    const { container } = genList({
      itemHeight: 20,
      height: 100,
      data: genData(100),
      children: ({ id }) => (
        <li style={{ overflowY, display: style.flexDirection ? 'flex' : undefined, ...style }}>
          <span>{id}</span>
        </li>
      ),
    });
    const holder = getHolder(container);
    fireEvent.scroll(holder, { target: { scrollTop: 10 } });
    const inner = holder.querySelector('li');
    Object.defineProperty(inner, 'scrollHeight', { value: 200 });
    inner.scrollTop = top;
    const target = inner.querySelector('span');
    const event = createEvent.wheel(target, { deltaY });
    const pixelEvent = new CustomEvent('MozMousePixelScroll', {
      bubbles: true,
      cancelable: true,
      detail: deltaY,
    });

    await act(async () => {
      fireEvent(target, event);
      fireEvent(target, pixelEvent);
      jest.runAllTimers();
    });

    expect(event.defaultPrevented).toBe(!native);
    expect(pixelEvent.defaultPrevented).toBe(!native);
    expect(holder.scrollTop).toBe(native ? 10 : 10 + deltaY);
  });

  it('keeps a queued wheel scroll when a nested list handles the next event', async () => {
    const { container } = genList({
      itemHeight: 20,
      height: 100,
      data: genData(100),
      children: ({ id }) => (
        <li>{id === '0' ? genNode({ itemHeight: 20, height: 40, data: genData(20) }) : id}</li>
      ),
    });
    const [outer, inner] = container.querySelectorAll('.rc-virtual-list-holder');

    await act(async () => {
      fireEvent.wheel(outer, { deltaY: 13 });
      fireEvent.wheel(inner, { deltaY: 11 });
      jest.runAllTimers();
    });

    expect(outer.scrollTop).toBe(13);
    expect(inner.scrollTop).toBe(11);

    await act(async () => {
      fireEvent.wheel(outer, { deltaY: 7 });
      jest.runAllTimers();
    });

    expect(outer.scrollTop).toBe(20);
    expect(inner.scrollTop).toBe(11);
  });

  describe('scrollbar', () => {
    it('moving', () => {
      const listRef = React.createRef();
      const { container } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(100),
        ref: listRef,
      });

      // Mouse down
      act(() => {
        const thumb = container.querySelector('.rc-virtual-list-scrollbar-thumb');
        const mouseDownEvent = createEvent.mouseDown(thumb);
        Object.defineProperty(mouseDownEvent, 'pageY', { value: 0 });
        fireEvent(thumb, mouseDownEvent);
      });

      // Mouse move
      act(() => {
        const mouseMoveEvent = new MouseEvent('mousemove');
        Object.defineProperty(mouseMoveEvent, 'pageY', { value: 10 });
        window.dispatchEvent(mouseMoveEvent);
      });

      expect(getHolder(container).style.pointerEvents).toEqual('none');

      act(() => {
        jest.runAllTimers();
      });

      // Mouse up
      act(() => {
        const mouseUpEvent = new Event('mouseup');
        window.dispatchEvent(mouseUpEvent);
      });

      expect(container.querySelector('ul').scrollTop > 0).toBeTruthy();
    });

    it('scrolls on track clicks only when a page coordinate is available', () => {
      const { container } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(100),
      });
      const scrollbar = container.querySelector('.rc-virtual-list-scrollbar-vertical');

      fireEvent.mouseDown(scrollbar, { clientY: 50 });
      expect(getHolder(container).scrollTop).toBe(950);

      const event = createEvent.mouseDown(scrollbar);
      Object.defineProperty(event, 'pageY', { value: undefined });
      fireEvent(scrollbar, event);
      expect(getHolder(container).scrollTop).toBe(950);
    });

    it('should show scrollbar when element has showScrollBar prop set to true', () => {
      jest.useFakeTimers();
      const listRef = React.createRef();
      const { container } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(100),
        ref: listRef,
        showScrollBar: true,
      });
      act(() => {
        jest.runAllTimers();
      });
      const scrollbarElement = container.querySelector('.rc-virtual-list-scrollbar-visible');
      expect(scrollbarElement).not.toBeNull();
    });

    it('should hide three seconds after the last scroll and show again on the next one', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const scrollbar = container.querySelector('.rc-virtual-list-scrollbar');
      const scrollTo = (scrollTop) =>
        fireEvent.scroll(getHolder(container), { target: { scrollTop } });
      const wait = (ms) => act(() => jest.advanceTimersByTime(ms));

      scrollTo(100);
      wait(2000);
      scrollTo(200);
      wait(2999);
      expect(scrollbar).toBeVisible();
      wait(1);
      expect(scrollbar).not.toBeVisible();

      scrollTo(300);
      expect(scrollbar).toBeVisible();
      wait(3000);
      expect(scrollbar).not.toBeVisible();
    });

    it('syncs scrollbar visibility when showScrollBar changes', async () => {
      const props = {
        itemHeight: 20,
        height: 100,
        data: genData(100),
        showScrollBar: false,
      };
      const { container, rerender } = genList(props);
      const getScrollbar = () => container.querySelector('.rc-virtual-list-scrollbar-vertical');

      expect(getScrollbar()).not.toHaveClass('rc-virtual-list-scrollbar-visible');

      rerender(genNode({ ...props, showScrollBar: true }));
      expect(getScrollbar()).toHaveClass('rc-virtual-list-scrollbar-visible');

      rerender(genNode(props));
      expect(getScrollbar()).not.toHaveClass('rc-virtual-list-scrollbar-visible');

      rerender(genNode({ ...props, showScrollBar: 'optional' }));
      expect(getScrollbar()).toHaveClass('rc-virtual-list-scrollbar-visible');

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(getScrollbar()).not.toHaveClass('rc-virtual-list-scrollbar-visible');
    });

    it.each([false, true])(
      'restarts optional visibility after showScrollBar is set to %s',
      async (showScrollBar) => {
        const props = {
          itemHeight: 20,
          height: 100,
          data: genData(100),
          showScrollBar: 'optional',
        };
        const { container, rerender } = genList(props);
        const scrollbar = container.querySelector('.rc-virtual-list-scrollbar-vertical');
        const isVisible = () => scrollbar.classList.contains('rc-virtual-list-scrollbar-visible');
        const wait = (ms) => act(async () => jest.advanceTimersByTime(ms));

        await wait(1000);
        expect(scrollbar).toBeVisible();
        rerender(genNode({ ...props, showScrollBar }));
        expect(isVisible()).toBe(showScrollBar);

        await wait(3000);
        expect(isVisible()).toBe(showScrollBar);
        fireEvent.scroll(getHolder(container), { target: { scrollTop: 100 } });
        expect(isVisible()).toBe(showScrollBar);

        rerender(genNode(props));
        expect(scrollbar).toBeVisible();
        await wait(2999);
        expect(scrollbar).toBeVisible();
        await wait(1);
        expect(scrollbar).not.toBeVisible();
      },
    );

    it('shows a hidden optional scrollbar when showScrollBar becomes true', async () => {
      const props = { itemHeight: 20, height: 100, data: genData(100), showScrollBar: 'optional' };
      const { container, rerender } = genList(props);
      const scrollbar = container.querySelector('.rc-virtual-list-scrollbar-vertical');

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(scrollbar).not.toBeVisible();

      rerender(genNode({ ...props, showScrollBar: true }));
      expect(scrollbar).toBeVisible();

      rerender(genNode(props));
      expect(scrollbar).toBeVisible();
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(scrollbar).not.toBeVisible();
    });

    it('clears the optional scrollbar hide timer on unmount', () => {
      const schedule = jest.spyOn(window, 'setTimeout');
      const cancel = jest.spyOn(window, 'clearTimeout');
      try {
        const { unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });
        const index = schedule.mock.calls.findIndex(([, delay]) => delay === 3000);
        expect(index).toBeGreaterThanOrEqual(0);

        cancel.mockClear();
        unmount();
        expect(cancel).toHaveBeenCalledWith(schedule.mock.results[index].value);
      } finally {
        schedule.mockRestore();
        cancel.mockRestore();
      }
    });

    describe('not show scrollbar when disabled virtual', () => {
      [
        { name: '!virtual', props: { virtual: false } },
        {
          name: '!height',
          props: { height: null },
        },
        {
          name: '!itemHeight',
          props: { itemHeight: null },
        },
      ].forEach(({ name, props }) => {
        it(name, () => {
          const { container } = genList({
            itemHeight: 20,
            height: 100,
            data: genData(5),
            ...props,
          });
          expect(container.querySelector('.rc-virtual-list-scrollbar-thumb')).toBeFalsy();
        });
      });
    });
  });

  it('no bubble', () => {
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

    // Mouse down
    const preventDefault = jest.fn();
    const stopPropagation = jest.fn();
    const event = createEvent.mouseDown(container.querySelector('.rc-virtual-list-scrollbar'));
    event.preventDefault = preventDefault;
    event.stopPropagation = stopPropagation;
    fireEvent(container.querySelector('.rc-virtual-list-scrollbar'), event);

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
  });

  it('onScroll should trigger on correct target', () => {
    // Save in tmp variable since React will clean up this
    let currentTarget;
    const onScroll = jest.fn((e) => {
      ({ currentTarget } = e);
    });
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100), onScroll });
    const holder = getHolder(container);
    fireEvent.scroll(holder);

    expect(currentTarget).toBe(holder);
  });

  describe('scroll should in range', () => {
    it('less than 0', () => {
      const { container, rerender } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const ulElement = container.querySelector('ul');

      act(() => {
        const wheelEvent = new Event('wheel');
        wheelEvent.deltaY = 9999999;
        ulElement.dispatchEvent(wheelEvent);

        jest.runAllTimers();
      });

      rerender(genNode({ itemHeight: 20, height: 100, data: genData(1) }));
      act(() => {
        getHolder(container).scrollTop = 0;
        fireEvent.scroll(getHolder(container));
      });

      rerender(genNode({ itemHeight: 20, height: 100, data: genData(100) }));

      expect(getScrollOffset(container)).toEqual(0);
    });

    it('over max height', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const ulElement = container.querySelector('ul');

      act(() => {
        const wheelEvent = new Event('wheel');
        wheelEvent.deltaY = 9999999;
        ulElement.dispatchEvent(wheelEvent);

        jest.runAllTimers();
      });

      expect(getScrollOffset(container)).toEqual(1900);
    });

    it('dynamic large to small', () => {
      const { container, rerender } = genList({
        itemHeight: 20,
        height: 100,
        data: genData(1000),
      });
      const ulElement = container.querySelector('ul');

      // To bottom
      act(() => {
        const wheelEvent = new Event('wheel');
        wheelEvent.deltaY = 9999999;
        ulElement.dispatchEvent(wheelEvent);

        jest.runAllTimers();
      });

      // Cut data len
      rerender(genNode({ itemHeight: 20, height: 100, data: genData(20) }));

      expect(container.querySelectorAll('li').length).toBeLessThan(10);
    });
  });

  it('scrollbar should be left position with rtl', () => {
    jest.useFakeTimers();
    const listRef = React.createRef();
    const { container } = genList({
      itemHeight: 20,
      height: 100,
      data: genData(100),
      ref: listRef,
      direction: 'rtl',
    });
    act(() => {
      jest.runAllTimers();
      listRef.current.scrollTo(null);
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-thumb').style.display).not.toEqual(
      'none',
    );
    expect(container.querySelector('.rc-virtual-list-scrollbar').style.left).toEqual('0px');
    jest.useRealTimers();

    expect(container.querySelector('.rc-virtual-list-rtl')).toBeTruthy();
  });

  it('wheel horizontal', () => {
    const { container } = genList(
      {
        itemHeight: 20,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
      },
      render,
    );

    const holder = container.querySelector('ul');

    const event = createEvent.wheel(holder, {
      deltaX: -100,
    });
    const spyPreventDefault = jest.spyOn(event, 'preventDefault');

    fireEvent(holder, event);

    expect(spyPreventDefault).toHaveBeenCalled();
  });

  it('scroll to end should not has wrong extraRender', () => {
    const extraRender = jest.fn(({ start, end }) => {
      return null;
    });

    jest.useFakeTimers();
    const { container } = genList(
      {
        itemHeight: 20,
        height: 100,
        data: genData(100),
        extraRender,
      },
      render,
    );

    const holder = container.querySelector('ul');

    const event = createEvent.wheel(holder, {
      deltaY: 1e20,
    });
    fireEvent(holder, event);

    act(() => {
      jest.runAllTimers();
    });

    expect(extraRender).toHaveBeenCalledWith(expect.objectContaining({ end: 99 }));
  });

  it('scrollbar styles should work', () => {
    const { container } = genList(
      {
        itemHeight: 20,
        height: 100,
        data: genData(100),
        scrollWidth: 1000,
        styles: {
          horizontalScrollBar: { background: 'red' },
          horizontalScrollBarThumb: { background: 'green' },
          verticalScrollBar: { background: 'orange' },
          verticalScrollBarThumb: { background: 'blue' },
        },
      },
      render,
    );

    expect(
      container.querySelector('.rc-virtual-list-scrollbar-horizontal').style.background,
    ).toEqual('red');
    expect(
      container.querySelector(
        '.rc-virtual-list-scrollbar-horizontal .rc-virtual-list-scrollbar-thumb',
      ).style.background,
    ).toEqual('green');
    expect(container.querySelector('.rc-virtual-list-scrollbar-vertical').style.background).toEqual(
      'orange',
    );
    expect(
      container.querySelector(
        '.rc-virtual-list-scrollbar-vertical .rc-virtual-list-scrollbar-thumb',
      ).style.background,
    ).toEqual('blue');
  });

  it('scrollbar size should correct', async () => {
    boundingRect = {
      width: 0,
      height: 0,
    };

    const { container } = genList(
      {
        itemHeight: 20,
        height: 100,
        data: genData(100),
      },
      render,
    );

    await act(async () => {
      onLibResize([
        {
          target: container.querySelector('.rc-virtual-list-holder'),
        },
      ]);

      await Promise.resolve();
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-thumb')).toHaveStyle({
      height: `20px`,
    });
  });

  it('show scrollbar when actual height is larger than container height', async () => {
    jest.useRealTimers();
    const { container } = genList(
      // set itemHeight * data.length < height, but sum of actual height > height
      {
        itemHeight: 8,
        height: 100,
        data: genData(10),
      },
      render,
    );

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });

    expect(container.querySelector('.rc-virtual-list-scrollbar-thumb')).toBeVisible();
  });

  it('nest scroll', async () => {
    const { container } = genList(
      {
        itemHeight: 20,
        height: 100,
        data: genData(100),
        children: ({ id }) =>
          id === '0' ? (
            <li>
              <List component="ul" itemKey="id" itemHeight={20} height={100} data={genData(100)}>
                {({ id }) => <li>{id}</li>}
              </List>
            </li>
          ) : (
            <li />
          ),
      },
      render,
    );

    fireEvent.wheel(container.querySelector('ul ul li'), {
      deltaY: 10,
    });

    await act(async () => {
      jest.advanceTimersByTime(1000000);
      await Promise.resolve();
    });

    // inner
    expect(container.querySelectorAll('[data-dev-offset]')[0]).toHaveAttribute(
      'data-dev-offset',
      '10',
    );

    // outer
    expect(container.querySelectorAll('[data-dev-offset]')[1]).toHaveAttribute(
      'data-dev-offset',
      '0',
    );
  });

  describe('mouse down drag', () => {
    function dragDown(container, mouseY, button = 0) {
      fireEvent.mouseDown(container.querySelector('li'), {
        button,
      });

      fireEvent.mouseMove(container.querySelector('li'), {
        clientY: mouseY,
        buttons: button === 0 ? 1 : 2,
      });

      act(() => {
        jest.advanceTimersByTime(100);
      });

      fireEvent.mouseUp(container.querySelector('li'));
    }

    function getScrollTop(container) {
      const innerEle = container.querySelector('.rc-virtual-list-holder-inner');
      const { transform } = innerEle.style;
      return Number(transform.match(/\d+/)[0]);
    }

    it('can move', () => {
      const onScroll = jest.fn();
      const { container } = render(
        <List
          component="ul"
          itemKey="id"
          itemHeight={20}
          height={100}
          data={genData(100)}
          onScroll={onScroll}
        >
          {({ id }) => <li>{id}</li>}
        </List>,
      );

      // Drag down
      dragDown(container, 100);
      expect(getScrollTop(container)).toBeGreaterThan(0);

      // Drag up
      dragDown(container, -100);
      expect(getScrollTop(container)).toBe(0);
    });

    it('right click should not move', () => {
      const onScroll = jest.fn();
      const { container } = render(
        <List
          component="ul"
          itemKey="id"
          itemHeight={20}
          height={100}
          data={genData(100)}
          onScroll={onScroll}
        >
          {({ id }) => <li>{id}</li>}
        </List>,
      );

      // Drag down
      dragDown(container, 100, 2);
      expect(getScrollTop(container)).toBe(0);
    });

    it('can not move when item add draggable', () => {
      const onScroll = jest.fn();
      const { container } = render(
        <List
          component="ul"
          itemKey="id"
          itemHeight={20}
          height={100}
          data={genData(100)}
          onScroll={onScroll}
        >
          {({ id }) => <li draggable>{id}</li>}
        </List>,
      );

      // Initial scroll should be 0
      expect(getScrollTop(container)).toEqual(0);
      // Simulate drag action
      dragDown(container, 100);
      // Assert that scroll did not change after drag
      expect(getScrollTop(container)).toEqual(0);
    });

    it('can not move when dragging a child of a draggable item', () => {
      const onScroll = jest.fn();
      const { container } = render(
        <List
          component="ul"
          itemKey="id"
          itemHeight={20}
          height={100}
          data={genData(100)}
          onScroll={onScroll}
        >
          {({ id }) => (
            <li draggable>
              <span className="drag-child">{id}</span>
            </li>
          )}
        </List>,
      );

      // Initial scroll should be 0
      expect(getScrollTop(container)).toEqual(0);

      // Mousedown / mousemove happen on the inner child, while `draggable`
      // is set on the <li> ancestor. The child's own `draggable` is false,
      // so the fix must walk up to the ancestor to skip the drag scroll.
      const child = container.querySelector('.drag-child');
      fireEvent.mouseDown(child, { button: 0 });
      fireEvent.mouseMove(child, { clientY: 100, buttons: 1 });
      act(() => {
        jest.advanceTimersByTime(100);
      });
      fireEvent.mouseUp(child);

      // Should not scroll because an ancestor is draggable
      expect(getScrollTop(container)).toEqual(0);
    });

    it('can not move when dragging a child of an implicitly draggable item', () => {
      const onScroll = jest.fn();
      const { container } = render(
        <List
          component="ul"
          itemKey="id"
          itemHeight={20}
          height={100}
          data={genData(100)}
          onScroll={onScroll}
        >
          {({ id }) => (
            <li>
              <a href="#">
                <span className="drag-child">{id}</span>
              </a>
            </li>
          )}
        </List>,
      );

      expect(getScrollTop(container)).toEqual(0);

      // `a[href]` is draggable by default and carries no `draggable` attribute,
      // so matching on the attribute would miss it.
      const child = container.querySelector('.drag-child');
      fireEvent.mouseDown(child, { button: 0 });
      fireEvent.mouseMove(child, { clientY: 100, buttons: 1 });
      act(() => {
        jest.advanceTimersByTime(100);
      });
      fireEvent.mouseUp(child);

      expect(getScrollTop(container)).toEqual(0);
    });
  });

  it('not scroll jump for item height change', async () => {
    jest.useFakeTimers();

    const onScroll = jest.fn();

    const listRef = React.createRef();
    const { container } = genList(
      {
        itemHeight: 10,
        height: 100,
        data: genData(100),
        ref: listRef,
        children: ({ id }) => <li data-id={id}>{id}</li>,
        onScroll,
      },
      render,
    );

    // first render refresh
    await act(async () => {
      onLibResize([
        {
          target: container.querySelector('.rc-virtual-list-holder-inner'),
        },
      ]);

      await Promise.resolve();
    });

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    container.querySelector('li[data-id="0"]').setAttribute('data-height', '30');

    // Force change first row height
    await act(async () => {
      boundingRect.height = 110;

      onLibResize([
        {
          target: container.querySelector('.rc-virtual-list-holder-inner'),
        },
      ]);

      await Promise.resolve();
    });

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    expect(onScroll).not.toHaveBeenCalled();

    jest.useRealTimers();
  });

  it('should not scroll after dropping selected list text', () => {
    const selectElementText = (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    };

    const onScroll = jest.fn();
    const onDragStart = jest.fn();
    const onDragEnd = jest.fn();
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragend', onDragEnd);

    const { container } = render(
      <List
        component="ul"
        itemKey="id"
        itemHeight={20}
        height={100}
        data={genData(200)}
        onScroll={onScroll}
      >
        {({ id }) => <li className="fixed-item">{id}</li>}
      </List>,
    );
    const fixedItems = container.querySelectorAll('.fixed-item');
    const targetItem = fixedItems[0];
    if (targetItem) {
      selectElementText(targetItem);
    }
    const listHolder = container.querySelector('.rc-virtual-list-holder');
    if (targetItem && listHolder) {
      selectElementText(targetItem);

      fireEvent.scroll(listHolder, { target: { scrollTop: 100 } });
      expect(onScroll).toHaveBeenCalled();
      const scrollCallCountBeforeDrop = onScroll.mock.calls.length;

      const dragStartEvent = new Event('dragstart', { bubbles: true, cancelable: true });
      targetItem.ownerDocument.dispatchEvent(dragStartEvent);

      const rect = listHolder.getBoundingClientRect();
      fireEvent.dragOver(listHolder, {
        clientY: rect.bottom + 10,
        bubbles: true,
      });

      fireEvent.drop(listHolder, {
        clientY: rect.bottom + 10,
        bubbles: true,
      });

      const dragEndEvent = new Event('dragend', { bubbles: true, cancelable: true });
      targetItem.ownerDocument.dispatchEvent(dragEndEvent);

      const afterRect = listHolder.getBoundingClientRect();
      const mouseMoveEvent = new MouseEvent('mousemove', {
        bubbles: true,
        clientY: afterRect.top - 10,
      });
      listHolder.dispatchEvent(mouseMoveEvent);
      act(() => {
        jest.advanceTimersByTime(100);
      });
      expect(onScroll.mock.calls.length).toBe(scrollCallCountBeforeDrop);
    }
    expect(onDragStart).toHaveBeenCalled();
    expect(onDragEnd).toHaveBeenCalled();

    const sel = window.getSelection();
    sel && sel.removeAllRanges();

    document.removeEventListener('dragstart', onDragStart);
    document.removeEventListener('dragend', onDragEnd);
  });
});
