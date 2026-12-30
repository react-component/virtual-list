import { render } from '@testing-library/react';
import React from 'react';
import List from '../src';
import { spyElementPrototypes } from './utils/domHook';

// `useLayoutEffect` from `@rc-component/util` runs as `useEffect` in tests.
// Load the version that browsers run, because this bug depends on the order of effects.
jest.mock('@rc-component/util/lib/hooks/useLayoutEffect', () => {
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = 'development';
  try {
    return jest.requireActual('@rc-component/util/lib/hooks/useLayoutEffect');
  } finally {
    process.env.NODE_ENV = NODE_ENV;
  }
});

describe('List.KeyRepeat', () => {
  let mockElement;

  beforeAll(() => {
    mockElement = spyElementPrototypes(HTMLElement, {
      offsetHeight: { get: () => 20 },
      clientHeight: { get: () => 100 },
      offsetParent: { get: () => document.body },
    });
  });

  afterAll(() => {
    mockElement.mockRestore();
  });

  it('follows an arrow key that repeats faster than the list renders', async () => {
    const data = Array.from({ length: 100 }, (_, id) => ({ id }));

    const Demo = () => {
      const ref = React.useRef(null);
      const [active, setActive] = React.useState(0);

      const onKeyDown = () => {
        ref.current.scrollTo({ index: active + 1 });
        setActive(active + 1);
      };

      return (
        <>
          <input onKeyDown={onKeyDown} />
          <List ref={ref} data={data} height={100} itemHeight={20} itemKey="id">
            {({ id }) => <div>{id}</div>}
          </List>
        </>
      );
    };

    const { container } = render(<Demo />);
    const onError = jest.fn((event) => event.preventDefault());
    const { IS_REACT_ACT_ENVIRONMENT } = global;
    window.addEventListener('error', onError);

    try {
      // Without `act`, the effects of one key press are still pending at the next one.
      global.IS_REACT_ACT_ENVIRONMENT = false;
      for (let i = 0; i < 80; i += 1) {
        container
          .querySelector('input')
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await Promise.resolve();
      }
    } finally {
      global.IS_REACT_ACT_ENVIRONMENT = IS_REACT_ACT_ENVIRONMENT;
      window.removeEventListener('error', onError);
    }

    expect(onError).not.toHaveBeenCalled();
    expect(container.querySelector('.rc-virtual-list-holder').scrollTop).toBe(1520);
  });
});
