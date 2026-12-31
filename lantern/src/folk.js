// Who lives in the village. A moth is known by its land and by the watch it was lost in.
// Their tales are one story, told out of order: where the ink came from, and who is at the bottom of the well.
export const FOLK = {
  orchard: {
    moths: [
      { name: 'Pim', size: 0.72, wing: '#ffd9cf', under: '#d9504a', spot: '#fffaf0', tale: 'I pick the apples. The ink came up through the roots before anyone saw it. For a week, every apple tasted of words.' },
      { name: 'Odile', size: 0.82, wing: '#fff6e2', under: '#5f9a88', spot: '#2b5560', tale: 'I fold the paper. We made this whole world by hand, every hill of it, and left one corner blank for later. That is where the ink came in.' },
      { name: 'Old Bram', size: 0.98, wing: '#e8c48a', under: '#8a5a3c', spot: '#3a2340', tale: 'I kept the lanterns. Somebody came to borrow one, the night it began. She said she had something long to write, and she never brought it back.' },
    ],
    lantern: { id: 'orchard', name: 'The apple lantern', tale: 'Bram made it from the first good apple of the year.' },
  },
  snow: {
    moths: [
      { name: 'Tuva', size: 0.8, wing: '#ffffff', under: '#dc4a5c', spot: '#ffb84d', tale: 'I mind the fires. She stopped at mine to thaw her ink. Four bottles of it, and she told me that was only the beginning.' },
      { name: 'Nils', size: 0.74, wing: '#cfe0ff', under: '#5d86a6', spot: '#dc4a5c', tale: 'I carry the letters. She gave me one with no address and no ending. I still have it. I never knew where to take it.' },
      { name: 'Granny Rime', size: 0.96, wing: '#dfe6f2', under: '#8a93b8', spot: '#4a587c', tale: 'I count the winters. In all of them, I never saw the same night fall twice. That one did. The second time, it was wet.' },
    ],
    lantern: { id: 'snow', name: 'The snow lantern', tale: 'Tuva packed it around a coal that has never once gone out.' },
  },
  marsh: {
    moths: [
      { name: 'Fen', size: 0.76, wing: '#e6f0b8', under: '#2c7363', spot: '#f28ba0', tale: 'I fold the boats. I sent one after her with her supper in it. It came back full of ink, but the supper was gone. So I knew she was alive.' },
      { name: 'Lila', size: 0.8, wing: '#ffd3df', under: '#d9708c', spot: '#fff6e2', tale: 'I sing with the frogs. They stopped first. Then the water went black, and if you put your ear to it you could hear a pen, scratching.' },
      { name: 'Doctor Mire', size: 0.94, wing: '#c9d6a8', under: '#5a7a4c', spot: '#24505a', tale: 'I put the ink under a glass. It is not poison. It is words, thousands of them, all trying to leave by the same small door.' },
    ],
    lantern: { id: 'marsh', name: 'The lotus lantern', tale: 'Lila says it opens a little wider when somebody hums.' },
  },
  city: {
    moths: [
      { name: 'Tam', size: 0.72, wing: '#ffe2a4', under: '#94668f', spot: '#ffb84d', tale: 'I light the windows. Hers was the top one, on the left. It shone every night for a month. Then it went dark, and stayed dark, and the ink came down the stairs.' },
      { name: 'Madame Quill', size: 0.92, wing: '#f3e3ff', under: '#6f5196', spot: '#ffb84d', tale: 'I taught her to write. She was the best I ever had, and the only one who was afraid of a last page.' },
      { name: 'Corvo', size: 0.86, wing: '#b9a6c9', under: '#4a3270', spot: '#ffe2a4', tale: 'I was going to print it. Every week I asked her if it was finished. I wish I had asked her if she was all right.' },
    ],
    lantern: { id: 'city', name: 'The window lantern', tale: 'Four small panes, and somebody always home.' },
  },
  well: {
    moths: [
      { name: 'Drip', size: 0.68, wing: '#ffd2a0', under: '#c4585a', spot: '#4d1838', tale: 'I work the bucket. Each night she asked for a little more ink. Nobody ever asks what it costs the well.' },
      { name: 'Sister Blot', size: 0.88, wing: '#d9b8d0', under: '#5a2145', spot: '#ffb04a', tale: 'I have seen what lives at the bottom. It has wings like yours. It turns from your lantern, but not because it hates the light. Because it remembers it.' },
      { name: 'Wick', size: 0.9, wing: '#fff3d0', under: '#e07a4a', spot: '#c79bff', tale: 'I was down there the longest. She is not wicked. Her light went out halfway through a sentence, and she kept writing in the dark. Somebody should bring her lantern back.' },
    ],
    lantern: { id: 'well', name: 'The inkpot lantern', tale: 'Drip scrubbed it for a week. A little of the dark would not come out, so they lit it anyway.' },
  },
};
