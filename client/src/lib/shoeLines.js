// Shoe lines for "New arrivals in my size" → Only what I pick. Which lines
// exist, what they match and what a store carries all come from the server
// (server/src/utils/shoeLines.js, /users/size-picks/*); this only compares
// picks, which are names ("Kobe", "Jordan 4").
export const samePick = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
