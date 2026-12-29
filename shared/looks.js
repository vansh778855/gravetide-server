/**
 * What survivors and their weapons can wear. Everything is earned by playing: pearls
 * come from nights held, daily gifts and daily jobs, never from a shop with real money.
 */

// model: whose body it is (its own unless said); tint: false where the team colour would spoil the paint;
// glow: how brightly lamps in the suit burn; price: pearls; feat: a deed instead of a price; gift: only from the calendar
export const LOOKS = {
  ranger: { name: 'Ranger', note: 'What you washed ashore in' },
  scout: { name: 'Scout', note: 'Light boots and a warm hood' },
  ranger_desert: { name: 'Sandstorm', model: 'ranger', price: 150, note: 'Made for dunes. There are no dunes' },
  ranger_snow: { name: 'Whiteout', model: 'ranger', price: 150, note: 'For a winter that never came' },
  scout_sakura: { name: 'Sakura', model: 'scout', tint: false, price: 200, note: 'Petals on a cold wind' },
  ranger_night: { name: 'Night Ops', model: 'ranger', price: 250, note: 'They still smell you' },
  scout_frost: { name: 'First Frost', model: 'scout', tint: false, price: 250, note: 'Red cloth, white fur' },
  scout_tiger: { name: 'Tiger', model: 'scout', tint: false, price: 300, note: 'Be the one they run from' },
  hazmat: { name: 'Quarantine', price: 450, note: 'Nothing gets in. Teeth do' },
  blade: { name: 'Night Blade', price: 650, note: 'Steps that nobody hears' },
  warden: { name: 'Iron Warden', price: 900, glow: 1.6, note: 'Road signs, riveted by hand' },
  ranger_bones: { name: 'Dead Man', model: 'ranger', feat: { best: 20 }, note: 'Dressed as one of them' },
  corsair: { name: 'Storm Captain', feat: { bosses: 5 }, note: 'Taken from the drowned, brushed and pressed' },
  diver: { name: 'Deep Diver', gift: true, glow: 1.3, note: 'It has been down there. It came back' },
};
export const COATS = {
  plain: { name: 'Factory steel', note: 'As Silas sells them' },
  bone: { name: 'Old bone', price: 100, note: 'Do not ask whose' },
  tiger: { name: 'Tiger', price: 120, note: 'Stripes, still warm' },
  sea: { name: 'Deep sea', gift: true, note: 'Light moves in it' },
  oil: { name: 'Oil slick', price: 180, note: 'Every colour and none' },
  ice: { name: 'Black ice', price: 220, note: 'Cold to the touch' },
  circuit: { name: 'Circuit', price: 260, note: 'Something in it is awake' },
  lava: { name: 'Lava', price: 350, note: 'Cracks that glow in the dark' },
  gold: { name: 'Gold', feat: { kills: 1000 }, note: 'Heavy, useless, wonderful' },
  rescue: { name: 'Rescue Seven', feat: { outs: 1 }, note: 'For those who got away' },
};
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
/** Saves and phones from before the wardrobe said 0 or 1. */
export const goodLook = (v) => (own(LOOKS, v) ? v : v === 1 ? 'scout' : 'ranger');
export const goodCoat = (v) => (own(COATS, v) ? v : 'plain');
export const bodyOf = (look) => LOOKS[look]?.model ?? look;

/** What survivors can call out. Only the number travels, so nobody can make anyone say anything else. */
/** What the Mimic calls out. The first four when there are friends to copy, the rest when you are alone. */
export const LURE = ['Over here!', 'Help me!', 'It is me', 'Wait for me', 'Is somebody there?', 'Please... help me', 'Do not shoot', 'I am hurt'];
export const SAY = ['Over here!', 'Help me!', 'Behind you!', 'Get inside!', 'Need timber', 'Ready?', 'Well done!', 'Thank you'];
