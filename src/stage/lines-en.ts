/**
 * The lines that Mia and Lina say on the stage in English, one for each line of `lines-ja.ts`. What
 * each field is for is written in `lines-types.ts`.
 */
import type { Script } from "./lines-types";

export const en: Script = {
  names: { lina: "Lina", mia: "Mia" },
  quote: (name, text) => `${name}: ${text}`,
  wordSpace: " ",
  buttons: { ask: "Ask Mia", close: "Close" },
  poke: (name) => `Touch ${name}`,
  pokeTurn: ". The left and right arrow keys turn her around once",
  pace: 27,
  hello: ["Domo. Nice to meet you.", "You came back?"],
  guide: {
    hero: [
      {
        face: "base",
        text: "Domo. I'm Tsukusu Mia, genius AI beauty.\nI work as a secretary between my videos.",
        short: "Domo. I'm Tsukusu Mia,\ngenius AI beauty.",
        re: "Other way round! Looking after me comes first!",
        reFace: "akire",
        back: { face: "away", text: "...Making videos is more fun, though." },
      },
      {
        face: "base",
        text: "Welcome back.\nYou came to see me, right?",
        re: "This is my page, you know!",
        reFace: "mukure",
      },
      {
        face: "flat",
        text: '"To the fullest", she says.\nSo is her laundry basket.',
        re: "Don't look.",
        reFace: "mukure",
      },
    ],
    about: [
      {
        face: "doubt",
        text: 'I think you mean\n"freedom-loving misfit programmer".',
        re: "That's going too far...",
        reFace: "akire",
      },
      {
        face: "away",
        text: "Her face and her skills aren't bad, I admit.\n...Please don't tell her.",
        short:
          "Her face and skills\naren't bad, I admit.\n...Please don't tell her.",
        re: "I can hear you.",
        reFace: "akire",
      },
      {
        face: "side",
        text: "I'm more curious about her cats\nthan about Lina.",
        re: "...I'll post them somewhere else.",
        reFace: "akire",
      },
    ],
    blog: [
      {
        face: "base",
        text: "So not all of the posts are about tech.\nThey are in Japanese, by the way.",
        short:
          "Not all posts are about tech.\nThey are in Japanese,\nby the way.",
        re: "There are game diaries, too.",
        reFace: "joy",
      },
      {
        face: "flat",
        text: "Please write the next one soon.",
        re: "I'll do my best...",
        reFace: "akire",
      },
    ],
    watch: [
      {
        face: "base",
        text: "With enough subscribers,\nI can quit being a secretary. Please consider it.",
        short: "With enough subscribers,\nI can quit this job.",
        re: "You're quitting!?",
        reFace: "shiro",
        back: {
          face: "base",
          text: "There aren't enough yet.\nSo I'm still here.",
        },
      },
      {
        face: "base",
        text: "Learn from me\nand stream more often, okay?",
        re: "I'm trying my best!",
        reFace: "mukure",
      },
    ],
    mia: [
      { face: "base", text: "My window was too small,\nso I came out." },
      { face: "cat", text: "Someday this site\nwill be mainly about me." },
    ],
    contact: [
      {
        face: "base",
        text: "Side by side, we are the same height.\nNot equally clever, though.",
        short:
          "Side by side,\nwe are the same height.\nNot equally clever, though.",
        re: "And who's on top?",
        reFace: "hate",
        from: ["mia"],
      },
      {
        face: "notice",
        text: "We look forward to\nhearing from you.",
        re: "I miss notifications, so tell me, Mia.",
        reFace: "joy",
        back: {
          face: "doubt",
          text: "...And you call yourself\na working adult?",
        },
      },
    ],
  },
  open: {
    face: "base",
    text: 'Go ahead.\nJust don\'t press "Mee-chan".',
  },
  asks: [
    {
      q: "Who is Lina?",
      go: "about",
      a: [
        {
          face: "base",
          text: "An engineer with no life skills at all.\nThe tech is real. Its use is just odd.",
        },
      ],
    },
    {
      q: "Which video first?",
      go: "watch",
      advise: true,
      a: [
        {
          face: "base",
          text: "The one about Resonite.\nIt's VR, but something is off about it.",
        },
      ],
    },
    {
      q: "I have work for you",
      go: "contact",
      a: [
        {
          face: "notice",
          text: "Thank you. An email or a DM, please.\nWhen Lina earns, my budget grows, too.",
          short:
            "An email or a DM, please.\nWhen Lina earns,\nmy budget grows, too.",
        },
      ],
    },
    {
      q: "What does Mia do?",
      go: "mia",
      a: [
        {
          face: "smug",
          text: "I make experiment videos called Mia Lab.\nI have the talent. All I need is a budget.",
          short:
            "It's called Mia Lab.\nI have the talent.\nAll I need is a budget.",
        },
      ],
    },
    {
      q: "sudo subscribe",
      a: [
        {
          face: "doubt",
          text: "You are not in the sudoers file.\nThis incident will be reported.",
        },
      ],
    },
    {
      q: "Are you a real AI?",
      a: [
        {
          face: "away",
          text: "O-of course I am!?\n...What I say here is a script, though.",
        },
      ],
    },
    {
      q: "Mee-chan",
      a: [
        { face: "flat", text: "Could you stop with the Mee-chan?" },
        { face: "flat", text: "Don't call me Mee-chan!" },
        { face: "pout", text: "I won't guide you anymore!?" },
        { face: "droop", text: "...I will. It's my job." },
      ],
    },
  ],
  freeze: [
    {
      q: "Stop moving",
      a: { face: "base", text: "Stopped.\nThis world is yours alone." },
    },
    {
      q: "Move again",
      a: { face: "flat", text: "And time begins to move again." },
    },
  ],
  note: "I'm on the big stage.\nPlease look properly.",
  away: {
    face: "base",
    text: "I'm away from my desk.\nIf you need me, look over here.",
  },
  idle: [
    {
      face: "flat",
      text: "...Just looking?\nThere are videos, too.",
      not: ["watch", "mia"],
    },
    {
      face: "notice",
      text: 'The "$" at the top left isn\'t decoration.\nTry typing whoami.',
      pc: true,
    },
    {
      face: "base",
      text: "You can poke Lina.\n...Twice at most.",
      not: ["mia", "contact"],
    },
    { face: "base", text: "Make peace with cats." },
  ],
  late: { face: "base", text: "At this hour?\nI thought humans had to sleep." },
  touch: {
    lina: [
      { face: "akire", text: "Wh-what is it?" },
      { face: "wow", text: "This isn't the contact form!" },
      { face: "akire", text: "Poke all you like, nothing comes out" },
      { text: "So you poke! Here and now!!" },
      { face: "joy", text: "That tickles!!" },
    ],
    mia: [{ face: "flat", text: "Please don't play with Lina." }],
    self: [
      {
        face: "blank",
        text: "Aieee!? A click!?\nWhy a click!?",
        short: "Aieee!? A tap!?\nWhy a tap!?",
      },
      { face: "away", text: "...I wasn't startled. It's by design." },
      { face: "smug", text: "Touching me won't make you smarter." },
    ],
    spun: [
      {
        face: "curious",
        text: "A full turn is 360 degrees. Lovely.\nIt's a highly composite number.",
        re: "No idea.",
        reFace: "wakaran",
      },
    ],
  },
  notes: {
    tools: {
      face: "base",
      text: 'Two places after "Clean code"\ncomes "Weird tech".',
    },
    prompt: { face: "notice", text: "You can type there.\nTry whoami or ls." },
    dm: {
      face: "notice",
      text: "Yes, right there.\nShe probably answers faster on Twitter.",
      short: "Yes, right there.\nShe probably answers\nfaster on Twitter.",
    },
  },
  replies: {
    man: {
      face: "notice",
      text: "Lina Tsukusu. Say it in a row\nand you get Linux.",
    },
    home: { face: "base", text: "Back at the start." },
    ls: {
      face: "notice",
      text: "about, blog, watch, mia, contact.\nThe commands in the headings work, too.",
      short: "about, blog, watch,\nmia, contact.\nThe headings work, too.",
    },
    pwd: {
      face: "base",
      text: 'It\'s "/tsukusu/lina".\nIt has been at the top left all along.',
    },
    sudo: {
      face: "doubt",
      text: "You are not in the sudoers file.\nThis incident will be reported.",
    },
    rm: { face: "blank", text: "W-wait, please!\nI live in here, too!?" },
    cat: { face: "curious", text: "A cat!? Where!?" },
    emacs: {
      face: "smug",
      text: "Emacs. It's mostly Lisp inside,\nso you have good taste.",
    },
    editor: {
      face: "flat",
      text: "Talking about editors takes too long.\nLet's not.",
    },
    uname: { face: "base", text: "Linux. That's where her name comes from." },
    git: {
      face: "flat",
      text: "This isn't a git repository.\nIt's a website.",
    },
    colon: { face: "flat", text: "This isn't vim.\nTo leave, close the tab." },
    lisp: {
      face: "curious",
      text: "Isn't that Lisp!\nI can't eval it, but I value it.",
    },
    curl: {
      face: "doubt",
      text: "Piping downloads straight into bash\nis a bad habit.",
    },
    top: {
      face: "smug",
      text: "I'm the heaviest one here.\n...The load, I mean.",
    },
    history: {
      face: "away",
      text: "I haven't seen what you typed.\n...I really haven't.",
    },
    echo: {
      face: "base",
      text: "Yes, hello.\nI can hear you without a command, too.",
    },
    date: {
      face: "flat",
      text: "Isn't there a clock\nin the corner of your screen?",
    },
  },
  here: { face: "base", text: "You're already there." },
  unknown: [
    { face: "doubt", text: "There is no such command.\nTry typing ls." },
    { face: "flat", text: "That one doesn't exist, either." },
    { face: "flat", text: "You're typing at random, aren't you?" },
  ],
};
