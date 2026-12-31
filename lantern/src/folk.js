// Who lives in the village. A moth is known by its land and by the watch it was lost in.
// Lands without an entry here still count their moths; their houses are not built yet.
export const FOLK = {
  orchard: {
    house: 'The apple house',
    moths: [
      { name: 'Pim', size: 0.72, wing: '#ffd9cf', under: '#d9504a', spot: '#fffaf0', tale: 'I pick the apples. The ink came up through the roots before anyone saw it. For a week, every apple tasted of words.' },
      { name: 'Odile', size: 0.82, wing: '#fff6e2', under: '#5f9a88', spot: '#2b5560', tale: 'I fold the paper. We made this whole world by hand, every hill of it, and left one corner blank for later. That is where the ink came in.' },
      { name: 'Old Bram', size: 0.98, wing: '#e8c48a', under: '#8a5a3c', spot: '#3a2340', tale: 'I kept the lanterns. Somebody came to borrow one, the night it began. She said she had something long to write, and she never brought it back.' },
    ],
    lantern: { id: 'orchard', name: 'The apple lantern', tale: 'Bram made it from the first good apple of the year.' },
  },
};

export const LANTERNS = Object.values(FOLK).map((f) => f.lantern.id);
