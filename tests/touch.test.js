import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import List from '../src';
import useMobileTouchMove from '../src/hooks/useMobileTouchMove';
import { spyElementPrototypes } from './utils/domHook';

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

function genData(count) {
  return new Array(count).fill(null).map((_, index) => ({ id: String(index) }));
}

describe('List.Touch', () => {
  let mockElement;

  beforeAll(() => {
    mockElement = spyElementPrototypes(HTMLElement, {
      offsetHeight: {
        get: () => 20,
      },
      clientHeight: {
        get: () => 100,
      },
    });
  });

  afterAll(() => {
    mockElement.mockRestore();
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function genList(props) {
    const node = (
      <List component="ul" itemKey="id" {...props}>
        {({ id }) => <li>{id}</li>}
      </List>
    );

    return render(node);
  }

  describe('touch content', () => {
    it('touch scroll should work', () => {
      const { container, unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });

      function getElement() {
        return container.querySelector('.rc-virtual-list-holder');
      }

      act(() => {
        // start
        const touchEvent = new Event('touchstart');
        touchEvent.touches = [{ pageY: 100 }];
        getElement().dispatchEvent(touchEvent);

        // move
        const moveEvent = new Event('touchmove');
        moveEvent.touches = [{ pageY: 90 }];
        getElement().dispatchEvent(moveEvent);

        // end
        const endEvent = new Event('touchend');
        getElement().dispatchEvent(endEvent);

        // smooth
        jest.runAllTimers();
      });
      expect(container.querySelector('ul').scrollTop > 10).toBeTruthy();

      unmount();
    });

    it('recover touch scroll after multi-touch', () => {
      const { container, unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const element = container.querySelector('.rc-virtual-list-holder');

      // 1. Initial touch start with 1 finger
      const touchStart1 = new Event('touchstart');
      touchStart1.touches = [{ pageY: 100 }];
      element.dispatchEvent(touchStart1);

      // 2. Second finger touches down (multi-touch gesture)
      const multiTouchStart = new Event('touchstart');
      multiTouchStart.touches = [{ pageY: 100 }, { pageY: 120 }];
      element.dispatchEvent(multiTouchStart);

      // 3. User releases fingers and performs normal single-finger touch
      act(() => {
        const touchStart2 = new Event('touchstart');
        touchStart2.touches = [{ pageY: 100 }];
        element.dispatchEvent(touchStart2);

        const moveEvent = new Event('touchmove');
        moveEvent.touches = [{ pageY: 90 }];
        element.dispatchEvent(moveEvent);

        const endEvent = new Event('touchend');
        element.dispatchEvent(endEvent);

        jest.runAllTimers();
      });

      expect(container.querySelector('ul').scrollTop > 10).toBeTruthy();

      unmount();
    });

    it('recover touch scroll after touchcancel', () => {
      const { container, unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const element = container.querySelector('.rc-virtual-list-holder');

      // 1. Touch start with 1 finger
      const touchStart1 = new Event('touchstart');
      touchStart1.touches = [{ pageY: 100 }];
      element.dispatchEvent(touchStart1);

      // 2. Browser fires touchcancel (e.g. system gesture)
      const cancelEvent = new Event('touchcancel');
      element.dispatchEvent(cancelEvent);

      act(() => {
        const cancelledMove = new Event('touchmove');
        cancelledMove.touches = [{ pageY: 90 }];
        element.dispatchEvent(cancelledMove);
        jest.runAllTimers();
      });
      expect(container.querySelector('ul').scrollTop).toBe(0);

      // 3. User touches again
      act(() => {
        const touchStart2 = new Event('touchstart');
        touchStart2.touches = [{ pageY: 100 }];
        element.dispatchEvent(touchStart2);

        const moveEvent = new Event('touchmove');
        moveEvent.touches = [{ pageY: 90 }];
        element.dispatchEvent(moveEvent);

        const endEvent = new Event('touchend');
        element.dispatchEvent(endEvent);

        jest.runAllTimers();
      });

      expect(container.querySelector('ul').scrollTop > 10).toBeTruthy();

      unmount();
    });

    it('not call when not scroll-able', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

      function getElement() {
        return container.querySelector('.rc-virtual-list-holder');
      }

      // start
      const touchEvent = new Event('touchstart');
      touchEvent.touches = [{ pageY: 500 }];
      getElement().dispatchEvent(touchEvent);

      // move
      const preventDefault = jest.fn();
      const moveEvent = new Event('touchmove', { cancelable: true });
      moveEvent.touches = [{ pageY: 0 }];
      moveEvent.preventDefault = preventDefault;
      getElement().dispatchEvent(moveEvent);

      // Call preventDefault
      expect(preventDefault).toHaveBeenCalled();

      // ======= Not call since scroll to the bottom =======
      act(() => {
        jest.runAllTimers();
      });
      preventDefault.mockReset();

      // start
      const touchEvent2 = new Event('touchstart');
      touchEvent2.touches = [{ pageY: 500 }];
      getElement().dispatchEvent(touchEvent2);

      // move
      const moveEvent2 = new Event('touchmove', { cancelable: true });
      moveEvent2.touches = [{ pageY: 0 }];
      moveEvent2.preventDefault = preventDefault;
      getElement().dispatchEvent(moveEvent2);

      expect(preventDefault).not.toHaveBeenCalled();
    });

    it('registers a non-passive touchmove listener on the list before any touch starts', () => {
      // Browsers decide at touchstart whether the touch sequence is cancelable, so a
      // blocking touchmove listener must already be present on the list at that point.
      const addEventListener = jest.spyOn(HTMLElement.prototype, 'addEventListener');
      const { container, unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const element = container.querySelector('.rc-virtual-list-holder');

      const listTouchMove = addEventListener.mock.instances
        .map((instance, index) => [instance, addEventListener.mock.calls[index]])
        .find(([instance, [type]]) => instance === element && type === 'touchmove');
      addEventListener.mockRestore();

      expect(listTouchMove).toBeTruthy();
      expect(listTouchMove[1][2]).toEqual(expect.objectContaining({ passive: false }));

      unmount();
    });

    it('does not preventDefault a non-cancelable touchmove', () => {
      const { container, unmount } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const element = container.querySelector('.rc-virtual-list-holder');

      const touchStart = new Event('touchstart');
      touchStart.touches = [{ pageY: 100 }];
      element.dispatchEvent(touchStart);

      // The browser already started a native scroll, so the move cannot be cancelled
      const preventDefault = jest.fn();
      const moveEvent = new Event('touchmove', { cancelable: false });
      moveEvent.touches = [{ pageY: 90 }];
      moveEvent.preventDefault = preventDefault;
      act(() => {
        element.dispatchEvent(moveEvent);
        element.dispatchEvent(new Event('touchend'));
        jest.runAllTimers();
      });

      expect(preventDefault).not.toHaveBeenCalled();

      unmount();
    });
  });

  it('should container preventDefault', () => {
    const preventDefault = jest.fn();
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

    const touchEvent = new Event('touchstart', { cancelable: true });
    touchEvent.preventDefault = preventDefault;
    container.querySelector('.rc-virtual-list-scrollbar').dispatchEvent(touchEvent);

    expect(preventDefault).toHaveBeenCalled();
  });

  it('releases the scrollbar thumb when a touch is cancelled', () => {
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
    const thumb = container.querySelector('.rc-virtual-list-scrollbar-thumb');
    const holder = container.querySelector('.rc-virtual-list-holder');

    const touch = { identifier: 0, pageY: 0 };
    fireEvent.touchStart(thumb, { touches: [touch], changedTouches: [touch] });
    expect(holder.style.pointerEvents).toBe('none');

    const other = { identifier: 1 };
    fireEvent.touchCancel(document.body, { touches: [touch], changedTouches: [other] });
    expect(holder.style.pointerEvents).toBe('none');

    fireEvent.touchCancel(thumb, { changedTouches: [touch] });
    expect(holder.style.pointerEvents).toBe('');
    expect(thumb).not.toHaveClass('rc-virtual-list-scrollbar-thumb-moving');

    fireEvent.mouseMove(window, { clientY: 50 });
    act(() => {
      jest.runAllTimers();
    });
    expect(holder.scrollTop).toBe(0);
  });

  it.each(['touchEnd', 'touchCancel'])('keeps the other axis dragging after %s', (release) => {
    const { container } = genList({
      itemHeight: 20,
      height: 100,
      scrollWidth: 1000,
      data: genData(100),
    });
    const holder = container.querySelector('.rc-virtual-list-holder');
    const getThumb = (axis) =>
      container.querySelector(
        `.rc-virtual-list-scrollbar-${axis} .rc-virtual-list-scrollbar-thumb`,
      );
    const vertical = getThumb('vertical');
    const horizontal = getThumb('horizontal');
    const first = { identifier: 0, pageY: 0 };
    const second = { identifier: 1, pageX: 0 };

    fireEvent.touchStart(vertical, { touches: [first], changedTouches: [first] });
    fireEvent.touchStart(horizontal, { touches: [first, second], changedTouches: [second] });
    fireEvent[release](vertical, { touches: [second], changedTouches: [first] });
    expect(horizontal.classList.contains('rc-virtual-list-scrollbar-thumb-moving')).toBe(true);
    expect(holder.style.pointerEvents).toBe('none');

    fireEvent.touchEnd(horizontal, { changedTouches: [second] });
    expect(holder.style.pointerEvents).toBe('');
  });

  it('releases the holder when the dragged scrollbar is removed', () => {
    const props = { itemHeight: 20, height: 100, data: genData(100) };
    const { container, rerender } = genList({ ...props, scrollWidth: 1000 });
    const thumb = container.querySelector(
      '.rc-virtual-list-scrollbar-horizontal .rc-virtual-list-scrollbar-thumb',
    );
    const holder = container.querySelector('.rc-virtual-list-holder');

    fireEvent.mouseDown(thumb);
    expect(holder.style.pointerEvents).toBe('none');
    rerender(
      <List component="ul" itemKey="id" {...props}>
        {({ id }) => <li>{id}</li>}
      </List>,
    );
    expect(holder.style.pointerEvents).toBe('');
  });

  it.each([0, 1])(
    'only releases a two-touch drag when its owner is cancelled (cancel %i)',
    (index) => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
      const thumb = container.querySelector('.rc-virtual-list-scrollbar-thumb');
      const holder = container.querySelector('.rc-virtual-list-holder');
      const first = { identifier: 0, pageY: 0 };
      const second = { identifier: 1, pageY: 5 };

      fireEvent.touchStart(thumb, { touches: [first], changedTouches: [first] });
      fireEvent.touchStart(thumb, { touches: [first, second], changedTouches: [second] });
      fireEvent.touchCancel(thumb, {
        touches: [index === 0 ? second : first],
        changedTouches: [index === 0 ? first : second],
      });
      expect(holder.style.pointerEvents).toBe(index === 0 ? '' : 'none');

      if (index === 1) {
        fireEvent.touchEnd(thumb, { changedTouches: [first] });
        expect(holder.style.pointerEvents).toBe('');
      }
    },
  );

  it('tracks the thumb touch even when it is not first in the touch list', () => {
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
    const thumb = container.querySelector('.rc-virtual-list-scrollbar-thumb');
    const holder = container.querySelector('.rc-virtual-list-holder');
    thumb.parentElement.getBoundingClientRect = () => ({ height: 100 });

    const other = { identifier: 1, pageY: 80 };
    const start = { identifier: 2, pageY: 0 };
    const moved = { ...start, pageY: 40 };
    fireEvent.touchStart(thumb, { touches: [other, start], changedTouches: [start] });
    fireEvent.touchMove(thumb, { touches: [other, moved], changedTouches: [moved] });
    act(() => {
      jest.runAllTimers();
    });
    // Moving halfway along the 80px track scrolls halfway through the 1900px range.
    expect(holder.scrollTop).toBe(950);
  });

  it('keeps a mouse drag active when an unrelated touch is cancelled', () => {
    const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });
    const thumb = container.querySelector('.rc-virtual-list-scrollbar-thumb');

    fireEvent.mouseDown(thumb);
    fireEvent.touchCancel(document.body, { changedTouches: [{ identifier: 0 }] });
    expect(thumb).toHaveClass('rc-virtual-list-scrollbar-thumb-moving');

    fireEvent.mouseUp(window);
    expect(thumb).not.toHaveClass('rc-virtual-list-scrollbar-thumb-moving');
  });

  describe('scrollbar touch during a momentum scroll', () => {
    // While a fling is running the browser dispatches touchstart with cancelable=false
    function dispatchUncancelableTouchStart(element) {
      const preventDefault = jest.fn();
      const touchEvent = new Event('touchstart', { bubbles: true, cancelable: false });
      touchEvent.touches = [{ pageX: 0, pageY: 0 }];
      touchEvent.preventDefault = preventDefault;
      act(() => {
        element.dispatchEvent(touchEvent);
      });
      return preventDefault;
    }

    it('does not preventDefault on the track', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

      const preventDefault = dispatchUncancelableTouchStart(
        container.querySelector('.rc-virtual-list-scrollbar'),
      );

      expect(preventDefault).not.toHaveBeenCalled();
    });

    it('does not preventDefault on the thumb but still starts dragging', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

      const preventDefault = dispatchUncancelableTouchStart(
        container.querySelector('.rc-virtual-list-scrollbar-thumb'),
      );

      expect(preventDefault).not.toHaveBeenCalled();
      expect(container.querySelector('.rc-virtual-list-scrollbar-thumb-moving')).toBeTruthy();
    });

    it('disables native panning on the scrollbar', () => {
      const { container } = genList({ itemHeight: 20, height: 100, data: genData(100) });

      expect(container.querySelector('.rc-virtual-list-scrollbar').style.touchAction).toBe('none');
    });
  });

  it('nest touch', async () => {
    const { container } = render(
      <List component="ul" itemHeight={20} height={100} data={genData(100)}>
        {({ id }) =>
          id === '0' ? (
            <li>
              <List component="ul" itemKey="id" itemHeight={20} height={100} data={genData(100)}>
                {({ id }) => <li>{id}</li>}
              </List>
            </li>
          ) : (
            <li />
          )
        }
      </List>,
    );

    const targetLi = container.querySelector('ul ul li');

    fireEvent.touchStart(targetLi, {
      touches: [{ pageY: 0 }],
    });

    fireEvent.touchMove(targetLi, {
      touches: [{ pageY: -1 }],
    });

    await act(async () => {
      jest.advanceTimersByTime(1000000);
      await Promise.resolve();
    });

    // inner not to be 0
    expect(container.querySelectorAll('[data-dev-offset]')[0]).toHaveAttribute('data-dev-offset');
    expect(container.querySelectorAll('[data-dev-offset]')[0]).not.toHaveAttribute(
      'data-dev-offset',
      '0',
    );

    // outer
    expect(container.querySelectorAll('[data-dev-offset]')[1]).toHaveAttribute(
      'data-dev-offset',
      '0',
    );
  });

  describe('smooth scroll ease out', () => {
    function setupProbe(impl = () => true) {
      const callback = jest.fn(impl);

      function Probe() {
        const listRef = React.useRef(null);
        useMobileTouchMove(true, listRef, callback);
        return (
          <div ref={listRef} className="holder">
            <span className="item">item</span>
          </div>
        );
      }

      const { container } = render(<Probe />);
      return { container, callback };
    }

    function dispatchTouch(el, type, pageY) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      ev.touches = [{ pageY, pageX: 0 }];
      el.dispatchEvent(ev);
    }

    // Offset is `start - current`, so moving the finger DOWN gives a negative
    // offset (content scrolls up). `Math.floor` never returns 0 for a negative
    // value (-0.9 -> -1), which used to keep the interval running forever.
    [200, -200].forEach((move) => {
      it(`stops easing out when the finger moved ${move > 0 ? 'down' : 'up'}`, () => {
        const { container, callback } = setupProbe();
        const item = container.querySelector('.item');

        act(() => {
          dispatchTouch(item, 'touchstart', 100);
        });
        act(() => {
          dispatchTouch(item, 'touchmove', 100 + move);
        });

        // Let the smooth interval run longer than the easing needs.
        act(() => {
          jest.advanceTimersByTime(5000);
        });
        const settledCalls = callback.mock.calls.length;
        expect(settledCalls).toBeGreaterThan(0);

        // Nothing may happen after it settled.
        act(() => {
          jest.advanceTimersByTime(5000);
        });
        expect(callback.mock.calls.length).toBe(settledCalls);
      });
    });

    it('keeps easing after release until another finger touches the list', () => {
      const { container, callback } = setupProbe();
      const item = container.querySelector('.item');
      dispatchTouch(item, 'touchstart', 200);
      dispatchTouch(item, 'touchmove', 100);
      dispatchTouch(item, 'touchend', 100);
      act(() => {
        jest.advanceTimersByTime(32);
      });
      expect(callback.mock.calls.length).toBeGreaterThan(1);

      dispatchTouch(item, 'touchstart', 100);
      callback.mockClear();
      act(() => {
        jest.advanceTimersByTime(160);
      });
      expect(callback).not.toHaveBeenCalled();
      dispatchTouch(item, 'touchmove', 90);
      expect(callback).toHaveBeenCalledWith(false, 10, false, expect.anything());
    });

    it('stops easing when the browser cancels the gesture', () => {
      const { container, callback } = setupProbe();
      const item = container.querySelector('.item');
      dispatchTouch(item, 'touchstart', 200);
      dispatchTouch(item, 'touchmove', 100);
      dispatchTouch(item, 'touchcancel', 100);
      act(() => {
        jest.advanceTimersByTime(160);
      });
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('stops as soon as the list reports it cannot scroll further', () => {
      // First call (the touchmove itself) reports handled, then the list is at
      // its limit, so the interval must give up right away.
      let handled = true;
      const { container, callback } = setupProbe(() => {
        const result = handled;
        handled = false;
        return result;
      });
      const item = container.querySelector('.item');

      act(() => {
        dispatchTouch(item, 'touchstart', 100);
      });
      act(() => {
        dispatchTouch(item, 'touchmove', 300);
      });

      act(() => {
        jest.advanceTimersByTime(5000);
      });
      // touchmove + a single interval frame, then it bailed out.
      expect(callback.mock.calls.length).toBe(2);

      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(callback.mock.calls.length).toBe(2);
    });

    it('ignores a touchmove that never had a touchstart', () => {
      const { container, callback } = setupProbe();
      const item = container.querySelector('.item');

      act(() => {
        dispatchTouch(item, 'touchmove', 300);
      });

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
