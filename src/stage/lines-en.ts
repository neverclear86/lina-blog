/**
 * The lines that Mia and Lina say on the stage in English, one for each line of `lines-ja.ts`. What
 * each field is for is written in `lines-types.ts`.
 */
import type { Script } from "./lines-types";

export const en: Script = {
  names: { lina: "Lina", mia: "Mia" },
  quote: (name, text) => `${name}: ${text}`,
  wordSpace: " ",
  buttons: { ask: "Ask", askMia: "Ask Mia", close: "Close" },
  poke: (name) => `Touch ${name}`,
  pokeTurn: ". The left and right arrow keys turn her around once",
  pace: 27,
  hello: ["Oh, you came.", "Oh, you're back."],
  guide: {
    hero: [
      {
        face: "base",
        text: "Hello. I'm Tsukusu Mia, genius AI beauty.\nI work as a secretary between my videos.",
        short: "Hello. I'm Tsukusu Mia,\ngenius AI beauty.",
        re: "You said it yourself.",
        reFace: "akire",
        back: { face: "away", text: "...W-well, it's a fact." },
      },
      {
        face: "base",
        text: "Welcome back.\nLina has been standing there the whole time.",
        re: "Can I sit down?",
        reFace: "akire",
        back: { face: "base", text: "No." },
      },
      {
        face: "flat",
        text: '"For real", she says.\nShe is still just playing.',
        re: "Picky.",
        reFace: "mukure",
      },
    ],
    about: [
      {
        face: "doubt",
        text: "Linux is an OS, you know.\nWho names a person after it?",
        re: "Good name, right?",
      },
      {
        face: "away",
        text: "I do trust her skills.\n...Please don't tell her.",
        re: "I can hear you.",
        reFace: "akire",
      },
      {
        face: "side",
        text: "No photos of her room here.\nWise.",
        re: "Don't look for them.",
        reFace: "akire",
      },
    ],
    blog: [
      {
        face: "base",
        text: "Newest first.\nThey are in Japanese, by the way.",
        re: "Go on, read.",
        reFace: "joy",
      },
      {
        face: "doubt",
        text: "By the way, there isn't\na single post about Lisp.",
        re: "Too many parens.",
        reFace: "mukure",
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
        text: "The farming one is four and a half hours long.\nHumans get sleepy halfway, right?",
        short: "The farming one is\nfour and a half hours long.",
        re: "Stay awake and watch.",
        reFace: "mukure",
      },
    ],
    mia: [
      { face: "base", text: "My window was too small,\nso I came out." },
      { face: "cat", text: "With this much room,\nwe could keep a cat." },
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
        text: "Is it about work? Please, go ahead.\nI can't offer you tea.",
        short: "Is it about work?\nPlease, go ahead.\nI can't offer you tea.",
        re: "I'll make some.",
        reFace: "joy",
        back: { face: "doubt", text: "...Can you even boil water?" },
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
          text: "Thank you. The form or a DM, please.\nWhen Lina earns, my budget grows, too.",
          short:
            "The form or a DM, please.\nWhen Lina earns,\nmy budget grows, too.",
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
        { face: "flat", text: "I did ask you to stop, didn't I?" },
        { face: "pout", text: "I won't guide you anymore!?" },
        { face: "droop", text: "...I will. It's my job." },
      ],
    },
  ],
  freeze: [
    {
      q: "Stop moving",
      a: { face: "base", text: "Stopped.\nI'm holding my breath, too." },
    },
    {
      q: "Move again",
      a: { face: "flat", text: "...Phew.\nSay so a little sooner next time." },
    },
  ],
  note: "I've stepped out.\nPlease ask me on the stage.",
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
      { face: "wow", text: "Whoa, what!?" },
      { face: "akire", text: "I'm in the middle of a build." },
      { face: "joy", text: "Likes go to the videos." },
      { face: "mukure", text: "Hit the servers, not me." },
      { face: "shiro", text: "...Kernel panic." },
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
    resonite: {
      face: "base",
      text: 'Start with this one.\nIt has a chapter called "Fatal flaw".',
    },
    farm: {
      face: "base",
      text: 'Four and a half hours, and the title\nsays "wanted to". Past tense.',
    },
    piet: {
      face: "flat",
      text: "Three hours just to print a name.\nPlease let it end.",
    },
    lt: {
      face: "base",
      text: "That one is from 2018.\nWhat she does hasn't changed.",
    },
    tools: {
      face: "base",
      text: "VR, social, languages, music, languages again.\nThere is no pattern.",
    },
    prompt: { face: "notice", text: "You can type there.\nTry whoami or ls." },
    dm: { face: "notice", text: "Yes, right there.\nIt reaches Lina, not me." },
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
