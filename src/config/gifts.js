// What he gives back.
(function () {
  const G = window.G;

  // The king burps up three of these between courses. Touch one to keep it.
  // icon: an image in assets/, or the name of a drawing in ui/icons.js.
  G.GIFTS = {
    skull:  { name: 'THICK SKULL', desc: 'Stronger thunks', icon: 'p1/hat', max: 2 },
    feet:   { name: 'QUICK FEET', desc: 'Run faster', icon: 'icons/swift', max: 2 },
    spring: { name: 'SPRINGY KNEES', desc: 'Jump and bounce higher', icon: 'spring', max: 2 },
    after:  { name: 'AFTERSHOCK', desc: 'Every thunk sends a second wave', icon: 'waves', max: 1 },
    echo:   { name: 'LOUD LOGS', desc: 'Waves bounce back at full strength', icon: 'world/log', max: 1 },
    bubble: { name: 'BITTER BUBBLE', desc: 'The first swallow each course is free', icon: 'icons/shield', max: 1 },
    float:  { name: 'LIGHT LUNCH', desc: 'Tossed critters hang in the air longer', icon: 'balloon', max: 1 },
    heart:  { name: 'EXTRA HEART', desc: 'One more chance', icon: 'heart', max: 9 },
  };
})();
