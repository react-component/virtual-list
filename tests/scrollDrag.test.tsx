import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import useScrollDrag from '../src/hooks/useScrollDrag';

describe('useScrollDrag', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function setup() {
    const onScrollOffset = jest.fn();
    function Probe() {
      const ref = React.useRef<HTMLDivElement>(null);
      useScrollDrag(true, ref, onScrollOffset);
      return <div ref={ref}>Item</div>;
    }

    const { getByText } = render(<Probe />);
    const holder = getByText('Item');
    jest.spyOn(holder, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 100,
    } as DOMRect);

    function beginDrag() {
      fireEvent.mouseDown(holder, { button: 0, buttons: 1 });
      fireEvent.mouseMove(document, { clientY: 125, buttons: 1 });
      act(() => jest.advanceTimersByTime(100));
      expect(onScrollOffset).toHaveBeenCalledWith(5);
      onScrollOffset.mockClear();
    }

    return { onScrollOffset, beginDrag };
  }

  it('stops scrolling on blur and resumes only after a new drag', () => {
    const { onScrollOffset, beginDrag } = setup();
    beginDrag();

    fireEvent.blur(window);
    act(() => jest.advanceTimersByTime(100));
    expect(onScrollOffset).not.toHaveBeenCalled();

    fireEvent.mouseMove(document, { clientY: 125, buttons: 0 });
    act(() => jest.advanceTimersByTime(100));
    expect(onScrollOffset).not.toHaveBeenCalled();

    beginDrag();
  });

  it('recovers when the primary-button release did not reach the document', () => {
    const { onScrollOffset, beginDrag } = setup();
    beginDrag();

    fireEvent.mouseMove(document, { clientY: 125, buttons: 2 });
    act(() => jest.advanceTimersByTime(100));
    expect(onScrollOffset).not.toHaveBeenCalled();

    beginDrag();
  });

  it('continues while the primary button and another button are pressed', () => {
    const { onScrollOffset, beginDrag } = setup();
    beginDrag();

    fireEvent.mouseMove(document, { clientY: 125, buttons: 3 });
    act(() => jest.advanceTimersByTime(100));
    expect(onScrollOffset).toHaveBeenCalledWith(5);
  });
});
