// The small signs of the shop, all drawn on a field of 24 x 24.

export const shapes = {
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM16 16l4 4',
  cart: 'M3 4.5h2.3l2 10.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.3L20.5 8H6M10 20h.01M17 20h.01',
  person: 'M12 11.5a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4ZM5 20c.6-3.4 3.4-5.2 7-5.2s6.4 1.8 7 5.2',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  spark: 'M12 3.5c.9 4.9 3.6 7.6 8.5 8.5-4.9.9-7.6 3.6-8.5 8.5-.9-4.9-3.6-7.6-8.5-8.5 4.9-.9 7.6-3.6 8.5-8.5Z',
  chat: 'M5.5 4.5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H12l-4.5 3.7V16.5h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM8 10.5h.01M12 10.5h.01M16 10.5h.01',
  window: 'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM3.5 9.2h17',
  book: 'M12 6.5c-2.5-1.5-5.5-1.7-8.5-1v12.7c3-.7 6-.5 8.5 1 2.5-1.5 5.5-1.7 8.5-1V5.5c-3-.7-6-.5-8.5 1ZM12 6.5v12.7',
  badge:
    'M5.5 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM14 10h3.5M14 14h3.5M8.7 11.5a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM6 15.7c.4-1.5 1.4-2.2 2.7-2.2s2.3.7 2.7 2.2',
  box: 'M12 3.5 4 7.7v8.6l8 4.2 8-4.2V7.7ZM4 7.7l8 4.2 8-4.2M12 11.9v8.6',
  parts: 'M4 4h6.5v6.5H4ZM13.5 4H20v6.5h-6.5ZM4 13.5h6.5V20H4ZM13.5 13.5H20V20h-6.5Z',
  wheel: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8',
  pulse: 'M3 12h4l2.7-6.5L14 18l2.6-6H21',
  command:
    'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM7.5 9.5l2.7 2.5-2.7 2.5M13 15h3.5',
};

export type IconName = keyof typeof shapes;

/** Only decoration: the words are always there, too, or in the name of the control. */
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d={shapes[name]} />
  </svg>
);
