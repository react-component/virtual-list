import React from 'react';
import { render, fireEvent, act } from '@testing-library/react';
import List from '../src';
import { spyElementPrototypes } from '@rc-component/util/lib/test/domHook';

function genData(count: number) {
  return new Array(count).fill(null).map((_, index) => ({ id: String(index) }));
}

describe('List.nativeScroll', () => {
  let mock: ReturnType<typeof spyElementPrototypes>;
  const scrollMock = { scrollTop: 0, scrollLeft: 0 };

  beforeAll(() => {
    mock = spyElementPrototypes(HTMLElement, {
      offsetHeight: {
        get: () => 20,
      },
      clientHeight: {
        get: () => 100,
      },
      clientWidth: {
        get: () => 100,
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
});
