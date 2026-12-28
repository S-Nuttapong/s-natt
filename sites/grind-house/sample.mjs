// Fictional test set. The answer key is never sent to the model.
export const profile = `I repaired flat tyres and adjusted brakes on bicycles.
I taught children how to ride bikes safely.
I used spreadsheets to track workshop stock.
I answered customer questions in Spanish and English.
I packed online orders for dispatch.
I drew maps of local cycling routes.`;

export const jobs = [
  ['Tour guide', 'Lead overnight hikes', 'Speak Spanish and French', 'Map cycle routes'],
  ['Shop assistant', 'Answer questions in English', 'Pack orders', 'Operate a forklift'],
  ['Bike mechanic', 'Fix punctures', 'Adjust bicycle brakes', 'Keep track of stock'],
  ['Dispatch clerk', 'Pack and ship orders', 'Use spreadsheets', 'Drive a truck'],
  ['Riding coach', 'Teach children to cycle', 'Teach first aid', 'Plan routes and book hotels'],
  ['Travel writer', 'Draw cycling maps', 'Write travel articles', 'Take photographs'],
  ['Parts buyer', 'Monitor inventory in spreadsheets', 'Negotiate supplier contracts', 'Repair bikes and cars'],
  ['Camp leader', 'Teach children to swim', 'Speak English and Spanish', 'Cook for groups'],
  ['Wheel builder', 'Build wheels from scratch', 'Repair flat tyres', 'Adjust brakes and gears'],
  ['Stockroom helper', 'Track stock', 'Prepare online orders for dispatch', 'Use a spreadsheet'],
  ['Museum interpreter', 'Translate legal contracts', 'Speak German', 'Restore paintings'],
  ['Cycle courier', 'Draw route maps', 'Pack orders and collect payment', 'Ride a motorcycle'],
].map(([title, ...points]) => ({ title, points }));

export const key = [
  ['missing', 'partly', 'met'],
  ['met', 'met', 'missing'],
  ['met', 'met', 'met'],
  ['partly', 'met', 'missing'],
  ['met', 'missing', 'partly'],
  ['met', 'missing', 'missing'],
  ['met', 'missing', 'partly'],
  ['missing', 'met', 'missing'],
  ['missing', 'met', 'partly'],
  ['met', 'met', 'met'],
  ['missing', 'missing', 'missing'],
  ['met', 'partly', 'missing'],
];
