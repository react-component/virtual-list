import React from 'react';
import { render, fireEvent, act } from '@testing-library/react';
import { _rs as onLibResize } from '@rc-component/resize-observer/lib/utils/observerUtil';
import List, { type ListRef } from '../src';
import { spyElementPrototypes } from '@rc-component/util/lib/test/domHook';

function genData(count: number) {
  return new Array(count).fill(null).map((_, index) => ({ id: String(index) }));
}

describe('List.nativeScroll', () => {
  let mock: ReturnType<typeof spyElementPrototypes>;
  const scrollMock = { scrollTop: 0, scrollLeft: 0 };
  let clientWidthValue = 100;
  let clientHeightValue = 100;
  let offsetWidthValue = 100;
  let offsetHeightValue = 100;

  beforeAll(() => {
    mock = spyElementPrototypes(HTMLElement, {
      offsetHeight: {
        get: () => offsetHeightValue,
      },
      offsetWidth: {
        get: () => offsetWidthValue,
      },
      clientHeight: {
        get: () => clientHeightValue,
      },
      clientWidth: {
        get: () => clientWidthValue,
      },
      scrollHeight: {
        get: () => 2000,
      },
      scrollWidth: {
        get: () => 500,
      },
      scrollTop: {
        get: () => scrollMock.scrollTop,
        set: (v: number) => {
          scrollMock.scrollTop = v;
        },
      },
      scrollLeft: {
        get: () => scrollMock.scrollLeft,
        set: (v: number) => {
          scrollMock.scrollLeft = v;
        },
      },
    });
  });

  afterAll(() => {
    mock.mockRestore();
  });

  beforeEach(() => {
    scrollMock.scrollTop = 0;
    scrollMock.scrollLeft = 0;
    clientWidthValue = 100;
    clientHeightValue = 100;
    offsetWidthValue = 100;
    offsetHeightValue = 100;
  });

  it('uses native overflow and syncs scrollTop/scrollLeft', () => {
    const onVirtualScroll = jest.fn();
    const { container } = render(
      <List
        nativeScroll
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
        onVirtualScroll={onVirtualScroll}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    const holder = container.querySelector('.rc-virtual-list-holder') as HTMLElement;
    expect(holder.style.overflowY).toBe('auto');
    expect(holder.style.overflowX).toBe('auto');
    // Native mode does not mount custom scrollbars
    expect(container.querySelector('.rc-virtual-list-scrollbar')).toBeFalsy();

    act(() => {
      scrollMock.scrollTop = 40;
      scrollMock.scrollLeft = 30;
      fireEvent.scroll(holder);
    });

    expect(onVirtualScroll).toHaveBeenCalled();
    const last = onVirtualScroll.mock.calls[onVirtualScroll.mock.calls.length - 1][0];
    expect(last.y).toBe(40);
    expect(last.x).toBe(30);
  });

  it('skips horizontal clamp while viewport width is 0', () => {
    clientWidthValue = 0;
    offsetWidthValue = 0;
    const listRef = React.createRef<ListRef>();

    render(
      <List
        nativeScroll
        ref={listRef}
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    act(() => {
      listRef.current?.scrollTo({ left: 120 });
    });

    expect(listRef.current?.getScrollInfo().x).toBe(120);
  });

  it('scrollTo({ left }) writes DOM scrollLeft', () => {
    const listRef = React.createRef<ListRef>();

    render(
      <List
        nativeScroll
        ref={listRef}
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    act(() => {
      listRef.current?.scrollTo({ left: 80 });
    });

    expect(scrollMock.scrollLeft).toBe(80);
    expect(listRef.current?.getScrollInfo().x).toBe(80);
  });

  it('writes negative scrollLeft in RTL', () => {
    const listRef = React.createRef<ListRef>();

    render(
      <List
        nativeScroll
        ref={listRef}
        direction="rtl"
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    act(() => {
      listRef.current?.scrollTo({ left: 60 });
    });

    expect(scrollMock.scrollLeft).toBe(-60);
    expect(listRef.current?.getScrollInfo().x).toBe(-60);
  });

  it('keeps bottom scrollTop aligned with clientHeight', async () => {
    // Horizontal scrollbar: clientHeight smaller than props.height / offsetHeight
    clientHeightValue = 94;
    offsetHeightValue = 100;
    const onVirtualScroll = jest.fn();
    const { container } = render(
      <List
        nativeScroll
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
        onVirtualScroll={onVirtualScroll}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    const holder = container.querySelector('.rc-virtual-list-holder') as HTMLElement;
    // scrollHeight mock 2000 -> max = 2000 - 94
    const bottomTop = 2000 - 94;

    await act(async () => {
      onLibResize([{ target: holder } as ResizeObserverEntry]);
      await Promise.resolve();
    });

    act(() => {
      scrollMock.scrollTop = bottomTop;
      fireEvent.scroll(holder);
    });

    const last = onVirtualScroll.mock.calls[onVirtualScroll.mock.calls.length - 1][0];
    expect(last.y).toBe(bottomTop);
  });

  it('simulated mode does not reset offsetLeft on vertical scroll', () => {
    const onVirtualScroll = jest.fn();
    const listRef = React.createRef<ListRef>();
    const { container } = render(
      <List
        nativeScroll={false}
        ref={listRef}
        data={genData(100)}
        height={100}
        itemHeight={20}
        itemKey="id"
        scrollWidth={500}
        onVirtualScroll={onVirtualScroll}
      >
        {(item) => <div>{item.id}</div>}
      </List>,
    );

    act(() => {
      listRef.current?.scrollTo({ left: 90 });
    });
    expect(listRef.current?.getScrollInfo().x).toBe(90);

    const holder = container.querySelector('.rc-virtual-list-holder') as HTMLElement;
    act(() => {
      scrollMock.scrollTop = 40;
      scrollMock.scrollLeft = 0;
      fireEvent.scroll(holder);
    });

    expect(listRef.current?.getScrollInfo().x).toBe(90);
  });
});
