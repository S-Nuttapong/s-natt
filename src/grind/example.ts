/** The example the page starts with. The bread day and the person are made up. */
export const ASKED = `Our village bread day needs a stall:
- Sourdough made by hand
- Set up by 7 in the morning
- Someone to serve the visitors
- Iced cakes for the children
- Pizza from a wood-fired oven
- Food kept clean and safe
- A van to carry the tables
- Music in the afternoon
- A tent in case it rains
- Within 5 miles of the village
- An oven checked in the last two years`;

export const HAVE = `I make sourdough at home and sell ten loaves a week at the church market.
I get up before dawn every day to let the hens out.
I poured tea for the guests at the flower show.
I iced the cupcakes for my sister’s wedding.
I built a clay oven that burns oak logs, and I cook pizza in it most weekends.
I have a food hygiene certificate.
I ride a bicycle everywhere, because I never learned to drive.
I play the trumpet in the village band.`;

/** The line of HAVE that really answers each point, counted from 0. Undefined: none does. Written before the run was recorded. */
export const FITS: Record<string, number | undefined> = {
  'Sourdough made by hand': 0,
  'Set up by 7 in the morning': 1,
  'Someone to serve the visitors': 2,
  'Iced cakes for the children': 3,
  'Pizza from a wood-fired oven': 4,
  'Food kept clean and safe': 5,
  'A van to carry the tables': undefined,
  'Music in the afternoon': 7,
  'A tent in case it rains': undefined,
};
